# Decisions and features log

Every change and every feature gets an entry here, in the same commit or pull request as the change (the user's rule, 29 Oct 2026).
Newest first. Each entry says **what** changed, **why** (the decision and who made it), **where** (files), and **status** (branch / PR, on `main`, live or not).
Technical detail for continuing the work lives in `docs/HANDOFF.md`; this file is the plain record.

Live game: https://haarklous-online.no · Source: https://github.com/jonatsl/haarklous-online · Unreal version: https://github.com/jonatsl/haarklous-ue5

## Features (what the game has now)

In pull requests (not merged yet):
- More map, part 1 (issue #245, branch `feat/map-circles`): the north and north-west: Sognsvann, Tryvann with its tower and winter park, Frognerseteren, Bogstad, Voksen, Kringsjå, Nordberg, Tåsen; lit ski tracks at night; line 1 to Frognerseteren and line 5 to Sognsvann.
- Ball courts, pub games and quiz night (issue #256, PR #274, branch `feat/courts-pub-games`): football on 5 real pitches and basketball on 4 real courts with a real ball (alone against the clock, or teams with the players on the same field); darts, bowling and shuffleboard in four real pubs with proper scoring and turns; quiz night every 4 minutes at two pubs with 145 Oslo questions, the same for everyone in the pub, and a small money prize.
- Driver jobs (issue #248, PR #273, branch `feat/driving-jobs`): bike courier on a bicycle or a moped (tips for speed, no need to get off), a taxi rank at Oslo S, and bus and tram driver on the real Ruter lines: stop at the stops, open the doors, keep the timetable; on the job boards, the phone and the big map.
- Fix: the flat no longer goes black after a long walk (found after #267, PR #271, branch `fix/black-textures`): pictures that cannot be painted again keep their canvas.
- Fewer draw calls (issue #242, part, PR #270, branch `perf/draw-calls`): shadows are drawn again only when something moves; still things are not worked out again every frame; still meshes merged. At home about 3,760 → 850–1,490 draw calls; nothing looks different.
- Face pictures (issue #246, pull request #269): with an account, put your own picture on your player's face (My look → Face picture): choose a picture (or the camera on a phone), move and zoom it in a face frame, save; others in the lobby see it. A setting to show or hide other players' pictures; hide or report one player's picture in the pause menu; 5 new pictures a day.
- Less memory for buildings and still meshes (issue #242, part, branch `perf/buildings`): the game tab keeps far fewer numbers in memory after the city is built; nothing looks or plays differently.
- Continuous sound (issue #244, PR #268, branch `fix/sound`): the music is planned 8 s ahead, so a page that stands still makes no hole; a sound device that comes or goes makes no cut; silent sounds are taken off; less sound work.
- Less memory (issue #242, PR #267, branch `perf/textures`): pictures drawn on canvases are kept only on the graphics card; a district's ground is at full size only near you; far ground, hall signs and city bike signs are painted when first seen; several modules let go of their build lists. About 870 MB less at home (page and graphics process together), near things look the same.
- Less memory: the walking collision world packed into numbers (issue #242 step "Memory 2", PR #266): about 195 MB less, nothing plays differently.
- An fps display (issue #243, branch `feat/fps-display`): a small "60 fps · 16.7 ms" in the top-right corner, off at first; the box on the start screen or in the pause menu, the I key, or Share in the pause menu switches it; remembered on this PC.

On `main`:
- The view from Grefsenkollen, round 2 (issue #237, PR #240, merged and live 3 Dec 2026): night lights that follow the streets, the north-west (Vinderen, Slemdal, Holmen) filled in, towers and landmarks lit.
- Streets through buildings (issue #231, PR #238, merged and live 3 Dec 2026): 85 streets that run through or under a building get a real opening (Edvard Griegs allé, Mastrups gate, Tore Hunds vei and more); streets that really end at a building end there; no fence where two map parts meet; shop slabs no longer trip; the metro at Storo goes into a real tunnel mouth; Helsfyr's metro entrance is off the service road.
- A more detailed view from Grefsenkollen (issue #228, PR #236, merged and live 3 Dec 2026): the ground uses the drawn map by default (aerial photos only if you switch them on, and never far away); from high up (the Grefsenkollen viewpoint, Holmenkollen's platform, a helicopter, the top of a tall building) the west's streets, blocks and parks are drawn sharp enough to read single streets, its buildings stand as boxes with hip roofs out to 5.5 km, and the far buildings have rows of windows. In snow the streets stay dark lines and the forests dark; at night the villas below the rock have warm windows, the offices and towers in the centre are lit, the far city is a finer and dimmer dust of lights and the west's streets are lit too.
- Realistic trees everywhere (issue #229, PR #233, merged and live 3 Dec 2026): every tree in the game comes from one tree library: Norway spruces, Scots pines, birches, limes, maples and chestnuts, each in 2-4 shapes, with a real trunk and branches, painted needles and leaves, and its own size, lean and turn. Near you the full trees sway in the wind; further away pictures of the same trees. Snow lies on the conifers; with the real time of year the leaves turn in autumn and the broadleaf trees are bare in winter.
- Odd jobs (issue #225, PR #232, merged and live 3 Dec 2026): job boards round the city (paper posters, poster columns, park notice boards and digital screens at 16 real places; □ opens the list, ✕ takes a job) with fifteen small jobs: a rat hunt by Akerselva with an air rifle, a rat catcher with a shovel and a sack (delivered to Rotte-Ragnar's cargo bike), bottle collecting, dog walking, a paper round, parking warden, graffiti cleaning, flyers, Christmas trees (December), snow or leaves, river clean-up by kayak, removal boxes, a lost cat, street music and a hot dog stand. Paid in game money; best shifts saved; four badges.
- No invisible walls across streets (issue #226, PR #230, merged and live 3 Dec 2026): Vogts gate is open end to end (its old wall went on 4 Nov); the metro tunnel mouths no longer stand across Trondheimsveien by Sinsen and Grefsenveien at Storo; street lamps that hang over the street on a wire no longer stand as poles in the lanes; a test walks every street of the map and fails on a wall across one.
- Ice skating, ice hockey and badminton (issue #227, PR #234, merged and live 3 Dec 2026): skate on 9 real rinks and pitches with made ice (Spikersuppa, Frogner stadion, Voldsløkka, Jar, Tøyen, Storo, three bandy pitches) from November to March, and on 14 real ponds and dams (Frognerdammen, Smestaddammen, Holmendammen, Trollvann, Nydalsdammen and more) only when the real Oslo weather has been cold enough; a sign at each skate hut says open or closed and why. Glide, turn on the edges, hockey stops with an ice spray, backwards, a spin and a small jump; thin ice cracks and you can fall through by the red flags. Ice hockey at Frogner stadion, Voldsløkka and Jar: a stick, a puck that slides and bounces off the boards, AI goalies, a shoot-out (5 pucks) and pick-up matches with other players (teams by lobby colour, first to 3). Badminton in two real halls you walk into (Grefsenhallen, Hovseterhallen): against Ingrid at three levels or another player, first to 11. Badges, saved records, map markers; the rinks are floodlit at night.
- More of Bygdøy and the fjord (issue #219, last part, PR #223, merged and live 3 Dec 2026): most of the north and middle of Bygdøy, the land by Bygdøynes and one piece in the south of Bygdøy now have their streets and buildings (about 630 more). The parked vehicles in the west were planned again on the new map.
- Bridges, flats and landmarks in the west (issue #219 part 3, PR #222, merged and live 3 Dec 2026): the streets that cross over a cut or another road in the west are real bridge decks you can drive over and walk under (Bekkestua centre over the metro, Lysaker, Ring 3 and more: 112 bridge pieces from OpenStreetMap). Five flats for sale in the west (Majorstuen, Frogner, Skøyen, Jar, Bekkestua). Better models of the Royal Palace (three pale yellow wings, the columned front with the balcony, the flag, Slottsplassen with the Karl Johan statue), Bislett stadion and Colosseum, and new ones of the National Theatre, the City Hall (two brown brick towers), the Vigeland bridge and the fountain. No hitch when a west tile is painted, and a faster start.
- Traffic in the west (issue #219, PR #221, merged and live 3 Dec 2026): about 3,000 parked cars, vans, taxis and motorcycles and 330 bicycles and mopeds in the west that you can take, most in the centres (Majorstuen, Frogner, Skøyen, Lysaker, Jar, Bekkestua). The metro runs on through the west (line 3 through Jar and Bekkestua, line 2 to Røa and Østerås, lines 1 and 5 through Majorstuen), tram 13 through Skøyen to Lilleaker and the Frogner and Majorstuen trams, with stops, names on the map, timetables and rides. No moving car traffic.
- Walk-in places in the west (issue #219 part 1, PR #220, merged and live 3 Dec 2026): 41 shops, cafés, pubs, a church and other places at their real addresses at Majorstuen and Bogstadveien, Frogner, Vika, Skøyen, Røa, Lysaker, Jar and Bekkestua, on the big map like the others; six clothes shops and five barbers work with your look.
- The west of Oslo (issue #192, PR #218, merged and live 3 Dec 2026): the map goes on west from St. Hanshaugen and Bislett over Majorstuen, Frogner, Skøyen, Ullern and Lysaker to Jar and Bekkestua, with real ground, streets, buildings, parks and trees, and simple models of the Royal Palace, Bislett stadion, Colosseum, NRK Marienlyst and the Monolith. Walk, drive or fly in with no wall. Parked cars and the metro and trams there come with issue #219 (traffic in the west).
- Skiing and slalom in Grefsenkleiva (issue #194, PR #217, merged 3 Dec 2026): the pistes of Oslo Skisenter Grefsenkleiva on Grefsenkollen are white all year (the ski centre makes its own snow) and you can ski them: □ on the snow puts on skis, □ at the bottom of a lift takes the T-bar up (you ride it; hold ✕ to go faster). Easy carving turns with the left stick, R2 or L3 to tuck, L2 for a snow-plough or, fast, a hockey stop with a snow spray, ✕ to hop, small jumps off three rollers, and you fall when you hit a tree, a pylon or a hut. A slalom on Grefsenkleiva (21 red and blue gates) and a giant slalom on Familieløypa (17 gates) with a start hut and a start wand, a clock, two split times, +5 s for each missed gate, a finish banner, a result board (your time, your best, your top 10, the best today in your lobby), four badges and a little prize money. The pistes are floodlit at night. Other players see you ski.
- Grefsenkollen polish (issue #212, PR #215, merged and live 3 Dec 2026): the night view from the rock reads like the owner's photo (a small snowy rock in the lower left, young spruces on the slope, the houses of Grefsen dark with warm windows, soft lines of street light, blue-white lights at Storo and Nydalen, red and green traffic lights), no dark smudges on the snow, spruces with stacked ragged crowns, and the restaurant is a walk-in café you enter from the terrace.
- Holmenkollen and ski jumping (issue #193, PR #214, merged 3 Dec 2026): Holmenkollen is in the map (a new patch of about 2.2 × 2.7 km north-west of the city with real ground, roads and houses, the spruce forest, Holmenkollen kapell and Holmenkollen Park hotel in dark timber). Holmenkollbakken stands at its real place: the steel in-run on its tower with the wind screens, the viewing platform, the landing hill with the K and HS lines and distance boards, wind nets, floodlights (a bright landmark at night), stands, the judges' tower and flags; green mats in summer, white with snow. Take the lift from the ski museum up to the platform (or the stairs), sit on the start bar and jump: crouch in the in-run, time the take-off, hold the V and the balance in the air, land in a Telemark. Distance, five judges, wind and gate points, your best and your top 10, the longest jump today in your lobby, badges and a little prize money. First person, chase and TV cameras, a replay from the judges' tower. Others in the lobby see you jump.
- 50 more flats you can buy round the city (issue #199, PR #213, merged 3 Dec 2026): most in central Oslo (Grünerløkka, Storgata and the streets round Youngstorget, Grønland, Tøyen, Kampen, Gamlebyen, Vulkan, Bjørvika and Sørenga), ten further out (Sagene, Rodeløkka, Løren, Økern, Hasle, Ensjø, and on the new Grefsenkollen map Nydalen, Storo, Grefsen and Grefsenkollveien). Each is in a real building at its real address: a street door with its number sign and the TIL SALGS plate (or the owner's name), a small entrance hall with post boxes and a lift or the stair door; □ there takes you up to the flat on its real floor, whose windows show the real street. Studios of 18 m² to the Barcode penthouse (144 m², 18th floor, roof terrace, 44 100 kr); five styles (Scandinavian light, industrial loft, old bourgeois with stucco and a tiled stove, student flat, luxury); balconies on some; a bed in every bedroom. Green ⌂ icons for flats for sale on the map (price when you point at one or put the cross on it), a gold one for yours, and a list of all flats for sale (cheapest first) that sets a waypoint.
- Clothes shops, barbers and your look (issue #197, PR #211, merged 3 Dec 2026): eight of the walk-in clothes shops sell clothes (a cheap chain, a sports shop, second-hand, street wear and one dear designer shop, each with its own range and prices): □ at a rail or the counter, try things on and see them on your figure at once, ✕ buys; leave and what you did not buy goes back. Six barbers: □ sits you in a free chair, you see yourself in the mirror, choose a haircut (13 styles), hair colour, beard (7), moustache (5), beard colour or just a trim, ✕ pays and the barber cuts with a snip sound. Your wardrobe at home (17A, and a flat you own) and **My look** in the pause menu (R2 / L) put on what you own and choose your skin tone (6); the first time, the hair is free too. Other players see your look; your first-person sleeves and hands take the top's colour. Saved in the browser and the account.
- Grefsenkollen (issue #189, PR #210, merged and live 3 Dec 2026): the hill north-east of Torshov is in the map with Storo, Nydalen, Grefsen and Kjelsås below it (a new map patch, about 3 × 3 km: real ground, 8,000 buildings with villas and row houses in wood, roads, paths, trees). Drive, cycle or walk up Grefsenkollveien to the top (380 m): dense dark spruce forest, the dark-timber restaurant from 1927 with a terrace you can walk on, benches, a signpost, the 45 m radio mast with red lights, Trollvann, and Oslo Skisenter Grefsenkleiva (the cleared pistes, the lifts' pylons and cables, a base hut, floodlights that light the snow at night). The rock where the owner took his night photo is a viewpoint (⛰ on the map) with a bench and a clear view of the whole city; a badge "Oslo at your feet" for getting there and a photo-hunt place (the restaurant). The land beyond the map is now the real ground (the fjord with its islands, Bygdøy, Nesodden, Holmenkollen, Nordmarka), so the far view is right; at night the far towns follow it, Holmenkollbakken and the Tryvann slopes are floodlit and Tryvannstårnet has red lights. Nights are a little darker (the ground between the lights), and houses have fewer lit windows than blocks.
- Controls you can see and choose (issue #198, PR #209, merged 3 Dec 2026): "I play with" in the start screen and the pause menu – Automatic (the device you used last), Controller, or Keyboard and mouse – and every prompt, hint, menu and notice shows that device's buttons (E instead of □, left mouse instead of R2, shown as small key caps). A drawn DualShock 4 and a drawn keyboard and mouse: click a button or key (or move to the picture with the controller and press ✕) to see what it does on foot, in a vehicle, in the air, in the kayak, in each game, in menus and on the map. The long "How to play" lists are tidied into parts (on foot, vehicles, aircraft, each game, places, online …) that are all closed until you open one. The start and pause screens now have a cursor for the controller: ↑↓ move, ✕ presses or opens, ←→ change sliders and choices.
- The game's own address, https://haarklous-online.no (PR #187, merged and live 3 Dec 2026): the old workers.dev link sends you there.
- Walk into 87 shops, cafés, pubs, churches and other places at their real addresses (issue #200, PR #207, merged and live 3 Dec 2026): mostly in the centre, some near home. Glass fronts with signs, opening hours, goods, staff; order at the counter, take from the shelves and pay in grocery shops, pubs and Vinmonopolet with the real alcohol rules, sit at tables and in pews. Icons on the map, a visit counter and badges. Clothes shops and barbers have nothing to buy yet (issue #197).
- The streets at the foot of Torshovdalen and south of it lie on the ground again (issue #183, PR #206, merged and live 3 Dec 2026): Mailundveien, Fagerheimgata, Christian Michelsens gate, Trondheimsveien, Carl Berners plass, Hasleveien, Grenseveien and the side streets stood 9–17 m above the ground with walls beside them; now they are within about 0.5 m of it, with the normal kerb. The old square's ground also meets the ground around it with no step.
- Tunnels closer to the owner's photo and video (issue #188, PR #205, merged and live 3 Dec 2026): round cables in the trays, the round black district-heating pipe with straps and the white elbow, a snaking walkway, the main corridor evenly lit and light grey, the shaft's boards running in to the hatch ring, grey stair rails, a small alarm box, the hatch in paving with no tree beside it.
- Ride every bike in the streets, and the pink pennyboard (issue #195, PR #204, merged 3 Dec 2026): every parked bicycle (about 25 km/h pedalling, no licence) and moped (45 km/h, class B) can be ridden with □; it stays where you leave it, online too. An 18-inch pink pennyboard lies by the street door of 17A and one at Schous plass: pick one up and it is yours, in your bag. Use it from the bag to ride: R2 / W push (about 18 km/h on the flat, faster downhill), lean to carve, L2 / S foot brake, ✕ / Space ollie; □ step off, hold □ pick it up. A kerb or wall hit fast, or stairs, throw you off. Others see you ride. Badge 🛹 Pink cruiser (500 m).
- Car drifting (issue #196, PR #204, merged 3 Dec 2026): ✕ / Space is the handbrake. Pull it in a turn and the back slides out; keep the throttle and the steering to hold the slide, let go of the steering (or steer the other way) to catch it. Strong cars can slide on the throttle alone. Rain, snow and ice give less grip. Tyre squeal, smoke, skid marks that fade, a little camera turn and controller rumble. A drift scores points (🌀 on the speedometer); a long one pays a few kroner. Lorries hardly slide. Badge 🌀 Sideways.
- Real light and snow on the ground (issues #190, #191, PR #203 (https://github.com/jonatsl/haarklous-online/pull/203), merged 3 Dec 2026): in the pause menu, **Real light** (off by default: always day, as before) makes the game follow the real time in Oslo, whatever the PC's clock zone: the sun and the moon where they really are, dawn, dusk and dark nights. At night the windows are lit (fewer after midnight), the shop fronts, street lamps light pools on the ground, cars have head and tail lights and your own lights the road ahead; from above or far away the city is thousands of warm dots out to the horizon, with stars or a warm grey city-lit cloud cover. **Snow on the ground**: none, when it snows (it lands while it snows and melts slowly above 0 °C; the default) or always; it lies on the ground, roofs, trees, benches and parked cars, less on the roads, and your steps crunch. In snow you now see much farther (thin haze; fog stays foggy).
- Tunnels under Oslo (issue #188, PR #202, merged and live 3 Dec 2026; made closer to the photo and the video in PR #205): an open hatch with a railing and a warning sign in the paving outside the 7-Eleven in Storgata (⊙ on the map) leads down a round board-marked concrete shaft (the boards run in toward the steel hatch ring) with a steel stair into the service tunnel under Storgata: steel cable trays full of round black, red and orange cables (yellow and red end caps, the lime front edge), the big black foam-covered district-heating pipe with steel straps, a smaller pipe, the white pipe that comes down in an elbow, brown drain pipes with collars and a Y branch, a grating walkway that snakes a little over a wet floor with a pale pipe under it, evenly lit by tube lamps every 9 m, red numbers on the wall and green signs with the distance to the nearest way out; at the foot of the stair an old stone sewer arch and a red alarm box; a wide, darker room to the north-east. From there about 7 km of tunnels run under the real streets of the centre (Storgata, Torggata, Youngstorget, Møllergata, Grønland, Grünerløkka): junctions, stairs between levels, darker old side tunnels, an old brick sewer by Akerselva, a district heating hall, pump, valve and transformer rooms, a break room with a radio, a graffiti hall and a store room; 11 more hatches with ladders that open from below. The map is blank underground and draws the tunnels you have seen (north up, ways out in green); the HUD says which street you are under and which way you face; L1 / Q is a head torch; twelve rubber ducks to find (a badge), valves that let off steam, rats.
- Beds: your spawn point (issue #185, PR #201, merged and live 3 Dec 2026): □ beside your bed (17A, a flat you own, Rathkes gate 501) to sleep there; you start there and wake there after a knock-out in a mission; □ again resets it; 🛏 on the map.
- Camouflage covers the whole body (issue #182, PR #201, merged and live 3 Dec 2026): arms, legs, body, gloves and a balaclava; also the team clothes in team deathmatch.
- No enemies on the map (issue #181, PR #201, merged and live 3 Dec 2026): in the arena games, paintball and prop hunt the minimap and the big map do not show your enemies; team mates stay.
- The feed (issue #184, 24 Nov 2026, PR #180, merged 3 Dec 2026): a social media place in the pause menu (button Feed, R3 on the controller, O on the keyboard). Write a post (up to 280 characters) and add one picture, from your photo album in the game or from the device. Your posts are seen by you and by your friends in the game (the Friends list); you see theirs, newest first, and can like them. You can delete your own posts. Needs an account.
- More seats (24 Nov 2026, PR #180, merged 3 Dec 2026): a car seats five (the driver, the front passenger, three on the back seat), the helicopter four (a bench behind the two front seats). Vans, pickups and lorries keep two seats, the motorcycle its pillion. □ beside a friend's vehicle takes the next free seat.
- Weapons, missions and the arena (issue #179, PR #180 (https://github.com/jonatsl/haarklous-online/pull/180), merged 3 Dec 2026; live since 24 Nov 2026): **Arsenalet**, a concrete building beside Johan Svendsens gate below Torshovparken, with 18 weapons on the wall (pistols, submachine guns, shotguns, rifles, a machine gun, sniper rifles, a crossbow, a knife – real calibres, magazines, rates of fire and muzzle speeds; little recoil, the magazine reloads itself), camouflage clothes and a mission board. **Missions**, each as a robber or as the police: the bank (Torshov Sparebank, a room in the brick building on Sandakerveien: guards, the vault drill, police, the getaway / or stop the robbers and save the staff), the money transport (an escort car and two armoured trucks from Haarklous plass to the bank: stop it, blow the doors, take the bags / or clear two road blocks), dealing (five customers and police patrols that must not see it / or arrest three dealers), and the old hostage rescue from the same board. **The arena** on the park's south slope: a fenced 72 × 48 m in six zones of plants (pine wood, birch grove, rocks and heather, tall grass, thicket, reeds), steel targets to practise on, and games from the yellow ring inside the gate: **gun game** (every kill gives the next weapon, the last one is the knife), free for all, team deathmatch – against bots and together online. Weapons only come out in the arena and in a mission. **Missions together** (24 Nov 2026, PR #180, merged 3 Dec 2026): the one who starts a mission leads it, the others in the lobby join it at the same board; everybody sees the same guards, police, robbers and transport, everybody's shots count, the pay goes to everybody; a shot player is down until a friend helps them up (□) or half a minute has gone; all down at once and the mission is lost.
- Rathkes gate flat 501 looks more like the owner's photos (issue #177, PR #178 (https://github.com/jonatsl/haarklous-online/pull/178); live once merged): the TV bench tiles are dark glossy oxblood, all nearly one shade, with thin dark grout; the plants are real plants – the variegated monstera on the left speaker (big split leaves, green with cream patches, on stems from a black pot), small monsteras on the shelf section and by the receiver, the trailing plant hanging from the top shelf, three tiny succulents; the bathroom floor is blue-grey vinyl, clearly darker than the white walls, with the dark green bath mat in the middle.
- More climbing gyms at their real places (issue #168, PR #176 (https://github.com/jonatsl/haarklous-online/pull/176); live once merged): Klatreverket Løkka (bouldering, the door on the river side), Klatreverket Løren in Kanonhallen (autobelays, two bouldering islands with the Moonwall, Kilter and Tension Board on top), Vulkan klatresenter (top rope and lead, three bouldering rooms) and Brak Buldring (bouldering on three floors, café) in their real buildings, with their real prices and opening hours; the same climbing as at Torshov, a day ticket per gym, one brattkort for all; 🧗 on the map. Klatreverket Bryn is outside the map.
- Rathkes gate flat 501 like the real rooms (issues #166 and #167, PR #175 (https://github.com/jonatsl/haarklous-online/pull/175); live once merged): the TV stands on a tiled oxblood bench with a speaker at each end; the teak wall system is rebuilt from the owner's photos, with the lava lamp standing free beside the records on show; the TV can be muted (hold □); the record wall has the owner's ten LP covers over the small black cabinet with the espresso machine; the canvas print from the owner's photo hangs over the sofa; the bathroom is furnished as in the photos, and the dehumidifier on the washing machine hums through the whole flat when you turn it on.
- Akerselva – turvei (issue #147, PR #172 (https://github.com/jonatsl/haarklous-online/pull/172); live once merged): one path along the river from Bjølsen to Vaterland for walking and cycling, on the real OpenStreetMap ways – a 3 m band of its own (asphalt or gravel as in real life), flat across and gentle along, kept off the water, under the Torggata and Storgata bridges with room for your head (bikes and e-scooters ride under them too), over the river on the game's bridge decks, lamps every 30 m and benches beside it, trees and bushes kept off it, and drawn on the map and the minimap with its name.
- Kerbs are a small bump, not a jump (issue #169, PR #171 (https://github.com/jonatsl/haarklous-online/pull/171); live once merged): driving up or down a kerb, onto a pavement or over a road edge gives one short bump with a thump you hear, the nose tips up first and then the rear, and the view dips a little; the car stays on the ground at any speed; motorcycles, bicycles and e-scooters feel it a bit more but never fly; real jumps over crests and ramps stay.
- Skydiving: jump any time, see out, open the door (issue #165, PR #170 (https://github.com/jonatsl/haarklous-online/pull/170); live once merged): in the jump flight and the Caravan you can now jump at any height once the plane is in the air (below 300 m the game warns that the parachute may not open in time, but lets you); the cabin has real windows on both sides and in the cockpit, so you see the city from the benches; a roll-up jump door on the left behind the wing is closed for take-off and the climb – go to it (✕ / □), open it (□ / E: it rolls up under the roof, and you hear the wind), look out and down, and jump (✕ / Space); everyone in the plane sees it open and close and anyone may use it; the green light stays as a hint with a beep.
- Metro stations you can find and walk into (issue #143, PR #164 (https://github.com/jonatsl/haarklous-online/pull/164); live once merged): every underground station (Jernbanetorget, Grønland, Tøyen, Helsfyr, Løren, Carl Berners plass) has an entrance on the street with a 7 m mast carrying a lit blue T cube and the station's name, seen from far off; the stairs go down to the platforms and back up with no invisible walls; on the map and minimap the T is at the entrance, and a waypoint put on a station leads to its entrance.
- Politihuset can be entered (issue #158, PR #163; live once merged): the glass doors of Oslo politihus open by themselves as you walk up from the lane behind the low front buildings on Grønlandsleiret; a lit POLITI pylon on the footway at each of the two gaps shows the way, and the POLITI sign over the door is brighter. The way into Oslo fengsel (the two gates, the yard, wing A and its cells) works too.
- Disc golf together online (issue #148, PR #161; live once merged): players in the same lobby play a round together at Muselunden and in Torshovdalen – □ at a tee joins their round, you see their discs fly and lie in their colour, a shared scorecard shows everyone's throws per hole and the total against par and who is away (throws next, nobody waits); join or leave at any time; 100 kr for winning a round against others; alone it plays as before.
- Grey Volvo V70s (issue #149, PR #160; live once merged): about 750 of the parked estate cars are now grey, dark grey or silver Volvo V70s (the 2000–2007 model), all over the city like in Oslo, one by Haarklous plass; drive them like the other cars.
- Cars that crash no longer get stuck in each other (issue #145, PR #159; live once merged): you can always back away or drive off from a car you are in; your car is pushed gently out of another one; a crash still bounces you back with the sound; the same for motorcycles, parked cars and site machines.
- Jumping (issue #144, PR #157; live once merged): a real jump with gravity – tap ✕ / Space for a small hop, hold it for about 1 m; you keep your speed in the air and steer a little; you land on benches, crates, walls and car roofs (and walk off their edges); fences and railings up to about 1.2 m you jump over; jump at a ledge up to chest height (1.6 m) and you pull yourself up; a landing dip and sounds; other players see you jump.
- Paddle faster (issue #146, PR #156; live once merged): the kayak cruises about 25 % faster, and holding R2 / Shift while paddling forward sprints at about twice the old top speed (about 15 km/h through the water), with quicker strokes, louder splashes and SPRINT on the HUD; it still turns well at sprint speed.
- Real bridges where car streets cross over roads, railways and water (issue #139, PR #155; live once merged): a deck of their own with room under it, ramps up to it, parapets and piers; walk and drive on it or under it (Storo, Sinsenkrysset, Trondheimsveien over the railway, Østre Aker vei, Ulven, Kværner, Nylandsveien and the rest).
- Walk through the tram, the bus and the metro (issue #142, PR #154; live once merged): on board, move the left stick / WASD to stand up and walk the whole length of the tram while it drives – through open gangways with a floor and bellows between the sections, also in curves; the same in the articulated buses and inside each three-car metro set; □ by a free seat sits you down, □ when the doors open gets you off through the nearest door; others online see you standing where you are.
- The police on Grønland (issue #140, PR #152; live once merged): Oslo politihus at its real place (Grønlandsleiret 44) with a POLITI sign – walk in to the reception (an officer at the desk, a queue-ticket machine) and through the steel door to the arrest with eight glattceller (bare concrete, a thin mattress, a drain, a steel door with a hatch that opens); Oslo fengsel (Botsen) right behind it with its high walls, two sliding gates and the OSLO FENGSEL sign, the yard and cell wing A (a prison officer, cells with bed, table, toilet and a barred window); 13 police cars (white with POLITI and black and yellow fields, a blue light bar) outside the police station and round the city – drive them with class B, L3 / H for blue lights and siren, which other players see and hear; both places on the map.
- Oslo S and Jernbanetorget (issue #141, PR #153; live once merged): Tigeren, the 4.5 m bronze tiger, at its real place on a paved Jernbanetorget; Østbanehallen as a plastered 14 m station with OSLO S over the doors and clocks on the Trafikanten tower; eleven people who hang around there (stone seats, the station wall, the tiger), and one who asks for a few kroner (□ gives him 10 kr).
- Steadier sound (issue #150, PR #151; live once merged): the sound no longer crackles or drops out when the game runs slowly, comes back by itself after the browser or a new sound device (a PS4 controller on USB, a headset) paused it, and has one limiter for everything.
- Walk up to every floor of Klatreverket Torshov (issue #137, PR #138, live since 23 Nov 2026): the stairs from the ground floor to Discorommet, the inner bouldering room and the training room, and sloped mat edges onto the crash mats, so every wall upstairs can be climbed.
- Smooth rides with other players (issue #135, PR #136, live since 23 Nov 2026): as a passenger (car, motorcycle back seat, aircraft) the ride and the view are smooth, and other players' vehicles move smoothly when you watch them, also when an update is lost on the way.
- Camera zoom on its own controls, and binoculars (issue #133, PR #134, live since 21 Nov 2026): with the camera raised, zoom with D-pad ↑↓, the mouse wheel or + −, while the right stick / mouse only looks and you walk; binoculars in the △ gear menu, raised with L2 / right mouse to the classic two-circle view, zoom 4–12×.
- Vans you can see out of (issue #131, PR #132, live since 21 Nov 2026): the parked vans have a real glass cab like the cars – windscreen and front side windows, a roof, a painted wall behind the seats and the closed load space behind it.
- Prop hunt – hide and seek (issue #124, PR #125, live since 15 Nov 2026): hiders become benches, bins, bushes, bikes, lamps and more at Haarklous plass, Olaf Ryes plass and the backyard of Rathkes gate 1; hunters with a paint marker; rounds, fair turns, points, whistles; alone against the game's players or with friends online.
- Third person in every vehicle (issue #129, PR #130, live since 21 Nov 2026): R3 / V changes between first person and a camera behind and above in cars, vans, lorries, motorcycles, bicycles, e-scooters, the excavator, the kayak, the FPV drone and as a passenger; you see yourself in the seat; the camera turns with the right stick / mouse and comes closer instead of going into walls or ceilings; the choice stays for the next vehicle.
- Minigolf at the real courses (issue #114, PR #122): Torshov and Grünerløkka minigolf parks (18 Eternit lanes each, kiosk, 90 kr), the free course in Jordal park, and Oslo Camping in Møllergata – the minigolf bar, with its bar and bartender (drinks by the Norwegian serving rules), 11 holes upstairs and 7 in the basement; real ball physics, windmill, loop, bridge, volcano; scorecard, best rounds, badges; others online see your ball.

- Metro, bus and tram (issue #111, PR #120): Ruter's real trams, buses and metro lines on a timetable as often as the real ones – the same vehicles for everyone in a lobby; a timetable and a live board at every stop, every line and stop on the map; get on (46 kr, 60 minutes) and ride; the metro stations near home are underground with real entrances, stairs and platforms.
- Open world around Haarklous plass 17A, Torshov: real buildings and streets (OpenStreetMap), real ground heights (Kartverket), optional aerial photos; walkable out to about 760 m (540 m before PR #13), drawn properly everywhere you can walk.
- Your 4th-floor apartment (your kitchen + bedroom design) and stairwell; the street door and stairs work without the mission; eight neighbouring stairwells.
- Flats you can buy: the 64 flats in the eight neighbouring stairwells are for sale (4 600–11 100 kr); each is a real flat you walk into, with windows to the street and the courtyard; a bought flat has one owner – your name on the door, only you unlock it, it is on your map and saved with your account; one flat each, sell for 80 % (issue #106).
- Walking (2.5 m/s), running (6 m/s), crouch (tap ○), prone (hold ○), jump (✕); PS4 controller (USB / Bluetooth) plus keyboard and mouse; look sensitivity setting.
- Vehicles: Honda CBF600S motorcycle and 7 more motorcycles, 30 cars near home and 367 more parked all over the city – by the kerb and in car parks, in every part of town (issue #105), and about 7,500 more parked cars, vans, SUVs, taxis, lorries and motorcycles in every street and car park, all drivable, plus bicycles and mopeds at the bike racks (issue #113, PR #119, merged), excavator, eleven helicopters (one by Haarklous plass and ten on helipads in parks all over the city, each marked H on the map, issue #126), two-seat plane, Caravan jump plane; hands on bars / wheel / sticks.
- Cars and motorcycles follow gravity (9.81 m/s²) and fly over crests and bumps taken fast (PR #5).
- FPV drone (hold △), photo camera with gallery (tap △), wristwatch (D-pad ↑), map (touchpad).
- A waypoint you set on the map (✕ or a click) and a purple pin on screen that leads you there until you are within 7 m (issue #41); an optional round minimap in the bottom-left corner like GTA IV's, turned on in the pause menu (issue #42).
- Minigames: the real Muselunden DiscGolfPark (12 holes, PR #13) and two disc golf holes in Torshovdalen (you walk from hole to hole, and the minimap shows the course, your lie and the way to the next tee, issue #60), petanque against Arne; hostage-rescue mission (start at the red ring by the entrance); stay home after the mission.
- Firepit with benches, beer crate and woodpile (fire size shared online); beer and aquavit in the apartment (30 s drunk each).
- Joker and Kiwi shops at their real places with a cashier; money in kroner (start 500 kr, earned from the mission, minigames and bottle deposit), Norwegian beer hours, a bag of bought items (PR #6).
- Three hidden stashes with 30-second boosts: 3× running speed, 3× jump height or bullet time.
- Torshovoksen, the bull on Oksefontenen at Hegermanns plass, at its real place (issue #20).
- Real weather from MET Norway: clouds, fog, rain, sleet and snow, wind (issue #23).
- Skydiving: a jump flight to 3000 m every 8 minutes for the whole lobby, or the Caravan jump plane flown by a player or by the game's pilot (alone too: fly it up and jump); cabin windows you see out of, a roll-up jump door that riders open (shared online), jump at any height once in the air (issue #165); freefall (lean forward to track, back to back-slide, and three tricks: front loop, back loop, barrel roll), canopy (front risers dive it, one riser for a diving turn), landing (issues #22 and #102).
- HODET N.N., Marianne Heske's 7 m bronze doll's head, at its real place at the north end of Torshovdalen, with its stone steps (PR #12).
- Construction site (140 × 90 m, two gates, in the south-west of Torshovdalen since PR #12) with seven machines: dozer, 30 t excavator, wheel loader, articulated hauler, 8x4 tipper, mobile crane, tower crane; diggable soil that keeps its volume; R3 / V changes the machine view (PR #8).
- Paintball course on the valley floor between the sculpture and the site (since PR #12): lobby, admin, teams up to 6 v 6, team deathmatch with respawns or in rounds, capture the flag, paint or reball (PR #8).
- Multiplayer on Cloudflare (lobby codes, up to 12 players), passengers in motorcycle / cars / helicopter / plane, text chat with quick chat, lobby-wide voice chat.
- Player accounts (optional): create an account or log in with email and password in the pause menu; your account name is your lobby name (PR #34, Better Auth + Supabase).
- Account emails (issue #55): a "confirm your email" link after sign-up and *Forgot password?* with a reset link that opens the game; both links work for an hour, the reset link once. Sent through Brevo once the user has added its key (until then the button is hidden).
- Soundtrack: 2.5-minute open-world loop plus one loop per minigame and the mission; ambient sound by location.
- Gamle Oslo, Ensjø and the way there: real streets, ground heights and about 7,900 buildings south of the old world (3.4 × 3.4 km, down Trondheimsveien to Bjørvika); churches, MUNCH, the Opera (walkable roof) and tall chimneys modelled; a timed Ensjø → Rathkes gate run (PR #48, issue #38).
- Construction City at Ulven (Standardveien 1) at its real place, with its inside: six wings round the 35 m glass hall (sloped glass wall, timber wall, a stair in the hall, galleries), 8–11 floors of offices, the auditorium, café, canteen, restaurant, gym, bike room, the sky bar and boardroom on the 10th floor and the roof terrace; a stair and a lift in every wing; a two-level garage under it (P1, P2) with a car ramp from the street, about 250 parked cars and 8 you can drive (issue #85).
- The whole way from Torshov to Construction City and on to Ensjø: two new map patches north and east of Gamle Oslo (Sinsen / northern Økern, and Økern / Ulven) join the old world and the Gamle Oslo patch without a gap (issue #85).
- Kayaking down Akerselva from three put-ins (Bjølsen, Sagene, Grünerløkka) to Vaterland: the real river, its falls and bridges (issue #45). Its water shows along the whole river, close up and from far away (issue #63).
- Nothing invisible stops you: you walk over the Akerselva bridges and along the banks under them, from Myrens on to Grünerløkka along the river, across the lawn over the catacomb, up to the trees in Torshov's corners and to the water's edge in Bjørvika; a low wooden fence marks the edge of the walkable world (issue #64).
- Schous plass: playable table tennis against Ola; Deichman Grünerløkka with thousands of books, *The Inner Game of Tennis* and a readable *Moby-Dick*, and a librarian who shushes runners and loud voices (issues #44, #47).
- Rathkes gate 1C, flat 501 – a second place to go besides the home at 17A: through the gate, the passage and the backyard, door 1C, up a winding stair to the 5th floor and into the user's real flat from their video – the hall, four bedrooms, the kitchen and living room and a small bathroom; every door opens (shared online), every room has its light; on the map (issues #44 and #72). In its living room you put on records (four pieces of the game's own music, heard from the record player), sit on the sofa and watch TV (news, football, a nature film, the real weather), carry the chairs where you like or sit on them, and turn on the lava lamp – all shared online (issue #116, PR #118, merged).
- Klatreverket Torshov at its real place (Myrens verksted 3K) in its real building: 14 m hall, 7 m overhanging competition wall, Galleriet, autobelay tower, bouldering on three floors, the training room with the Moonwall; reception with the real day-ticket price (shoes, harness and chalk included, issue #91); climb with L2 / R2 (bouldering, top rope with Siri belaying, lead with clips, autobelay), pump, falls on the rope, the brattkort test and belaying Siri.
- The ground round Myrens verksted and Akerselva (district patch 'myrens').
- Jobs that earn money, from a phone (D-pad → / P) or the JOBB signs by Joker and Kiwi: food delivery from real cafés, restaurants and the shops to real street doors, and taxi with passengers who tip for smooth, fast driving; a friend riding along gets half (issue #56).
- E-scooters on the pavements (10 kr + 3 kr a minute, 20 km/h, left where you get off – for everyone online) and Oslo city bikes and e-bikes in the 40 real Oslo Bysykkel docks around Torshov, Myrens and Grünerløkka, at the real prices; the map shows the free bikes at each dock (issue #57).
- A large catacomb under Torshovdalen with three entrances about 100 m apart (marked ☠ on the map): torch-lit bone galleries with real-looking skulls, dark quarry tunnels where you use your torch (□ / L1 / Q), and a map that is wiped underground and fills in with what you see (PR #50, issue #43).
- Logged in, your progress is your account's and is there on any PC or browser: money and bottles, the bag, photos (an album of up to 60), badges, best scores, Klatreverket ticks, the catacomb map and your settings; it saves by itself. The first log-in on a browser with its own progress asks whether to move it into the account. Without an account it stays in the browser as before (issue #54, PR #70).
- Badges and a photo hunt in the pause menu (R1 / B): 20 badges from playing (plus secret ones, not shown until found) and ten places to photograph (Torshovoksen, HODET N.N., Deichman Grünerløkka, Klatreverket, the catacomb's rotunda, Muselunden, MUNCH, the Opera, Rathkes gate 1, your street door); each new badge pays 50–300 kr; best scores for the minigames, the mission, skydiving and the runs; an orange landing target for skydivers at the airstrip (issue #58, PR #70).
- Helicopter and drone flight closer to the real thing: the rotor's lift tilts with pitch and bank, so tilting takes lift away from climbing and turns it into speed; add collective or thrust to keep your height (issue #73, PR #75).
- Kniwi Storgata 33 (the real Kiwi Storgata 33, called KNIWI in the game since issue #173) at its real place in the city centre, with a hot-food counter; the regulars outside give small tasks (bottles for the deposit, a harmonica on the Opera roof, coffee and a hot dog, a note for Rolf at Schous plass, a photo of Grønland kirke), in Norwegian with English below; Sopp-Sigvald the mushroom wizard teaches four magic powers after mushroom hunts in Torshovdalen, along Akerselva, in the catacomb and at MUNCH: levitation, blink, a gust and a light orb (R1 / X, D-pad ← chooses, keys 1–4); saved with your progress (issue #65).
- Licences for every vehicle, each won by a test with a theory part and a practical part (rings, the speed limit, no crash, park or land): førerkort B and A at Soria Moria Trafikkskole on Vogts gate (a school car and motorcycle, a test route on the real streets), class C, the machine certificate and the crane certificate at the site office, PPL(A) and PPL(H) at the airstrip, the drone certificate A1/A3 on the phone (free); a part you fail is free to take again; bikes, e-scooters, the kayak and riding along need none; saved with your progress (issue #59).
- Streets you can read: dark asphalt roads, a light granite kerb, and asphalt or slab pavements by part of town, with or without the aerial photo (issue #98).
- Flat, smooth streets with sharp edges: flat across, smooth along (still following the real hills), pavements on a real 12 cm granite kerb, a white edge line on big roads; what you see is what you drive and walk on (issue #112, PR #121).
- Ground with real detail up close (grass, asphalt, paving slabs, gravel, pavements and kerbs) with or without the aerial photo, and buildings that look like their part of town – Torshov brick and Harald Hals' plastered blocks, Grünerløkka's tenements with shop fronts, buff brick, wooden houses, new blocks – chosen from OpenStreetMap and Street View notes (issues #67 and #68, PR #81, merged).
- Friends (needs an account): add a friend by their player name, they accept or decline; see which friends are online and in which lobby; Join goes straight into a friend's lobby, Invite asks them into yours (a message in their game, Options then ✕ to come); "friends can join my lobby" can be turned off; pause menu → Friends (L1 / N), with a red count of new requests and invites (issue #115, PR #117, merged).

Live site: runs `main` (Worker version 3766909d, deployed 23 Nov 2026 after PR #138; `main` builds byte-for-byte to the live page), so everything above is online. Account emails (issue #55) wait for the user's Brevo key.

## Log

### 2026-12-04 · More map, part 1: the north and the north-west (issue #245)
- **What:**
  - The map now goes north to Tryvann, Frognerseteren, Sognsvann and the south end of Maridalsvannet, and north-west to Eiksmarka, Voksen, Bogstad and the mouth of Sørkedalen (areas 1 and 2 the owner circled). Streets, paths, houses, forests, lakes, parks, the ground's real heights, street names and place names, like the west.
  - Exact extent (game metres, x east and s south of Haarklous plass 17A; tiles of 800 m cut round the map that was already there):
    - x -11200 .. -800, s -6400 .. -1200: Eiksmarka, Voksen, Bogstad, Sørkedalen's mouth, Tryvann, Frognerseteren, Vettakollen, Sognsvann (all of it, with the path round it), Kringsjå, Nordberg, Korsvoll, Tåsen, Sogn (the Holmenkollen part stays as it was).
    - x -800 .. 2304, s -4800 .. -3504: north of the Grefsen part: the Kjelsås side and the south end of Maridalsvannet.
    - x -8800 .. -4800, s -7200 .. -6400: the foot of Tryvann's winter park (the lifts start there).
    - 99 tiles, 14,031 buildings, 340 street names, 25 place names, 17 stations.
  - Tryvannstårnet (the TV tower, 118 m with its aerial) stands on the hill; Tryvann's winter park has its 8 lifts (Wyllerløypa's included) (pylons, cables, chairs and T-bars, huts) and its slopes (open, no trees). The first lit ski tracks of Nordmarka (round Sognsvann, from Frognerseteren and Tryvann) have lamps at night; other forest paths are dark (they used to get street lamps like a town path).
  - Korketrekkeren (the toboggan run) runs from Frognerseteren down to Midtstuen (its lower part was already in the Holmenkollen part). Line 1 runs on to Frognerseteren and line 5 to Sognsvann; the bus to Tryvann and the buses of the north run where the map now has streets. Nydalen metro station has its entrance (it is under the Grefsen part, which the lines now go through).
  - 761 parked vehicles in the north (727 cars, 34 bicycles and mopeds), numbers 12,606-13,366, after the west's and the driver jobs' buses and trams (the old numbers did not move).
  - The big map zooms out further (to see all of it), and the north is on it. The old picture of the north-west in the far view (`nw-view.js`, 635 kB) is gone: the real map is there now.
  - The machinery: the west's tile system takes more regions (`map-regions.js`, `tools/map_regions.py`), each made on its own and joined in the page. Far tiles hold only their packed data (their heights are decoded when needed and given back, their far ground is made when you come within about 3 km and dropped again), so more map does not cost memory far away.
- **Why:** the owner circled three areas on a map and asked for the map to go "all the way over" to them (issue #245). This is part 1 (areas 1 and 2); the east (area 3) and the fjord fill come in parts 2 and 3.
- **Sizes:** north-data.js 1,684 kB (heights 807, buildings 354, roads 310, areas 159, trees 10, lamps 12), north-parking-data.js 14 kB, transit data +124 kB; the old far picture of the north-west -635 kB. The game file: 15,591 kB on main → 16,794 kB (+1,203 kB; under the 6 MB budget for all new map data, and the file stays under 25 MB).
- **Numbers:** memory (headless Chrome, at home, after a forced clean-up): main at b57fc91 332 MB script objects and 374 MB raw buffers (one run); this branch 349-351 MB and 448-449 MB (two runs), and 336 / 435 MB after the last merge of main (13,366 vehicles); this branch without the north's tiles 331 / 412 MB, with main's transit data 362 / 453 MB. So the north's tiles cost about +18 MB of script objects and +37 MB of buffers at home (not traced further), and about +38 MB of buffers come from the rest (parked vehicles, the Holmenkollen and Grefsen parts' transit); runs move by ±30 MB. At home no north tile holds a far ground, a painting or a build list (`west.held()`: 12 far tiles, all the west's). Draw calls / triangles in the new part: Sognsvann 306 / 1.27 M, Nordberg 630 / 3.83 M, Bogstad 360 / 1.32 M, Tryvann 495 / 1.67 M, Frognerseteren (beside Holmenkollen) 1,110 / 6.08 M; the Grefsenkollen view 555-771 / 5.9-6.7 M; the helicopter over Sogn 945-1,097 / 4.4-4.5 M; 20-34 fps in the headless browser.
- **Checked:** the whole suite after the last merge of main (645 tests pass); tests (new `tests/map-regions.test.cjs`: joining, street names, heights decoded and given back, the west alone unchanged, vehicle numbers, tiles inside the region and not over the old map, no step in the ground at any seam (worst under 6 cm), the places the owner named, dark forest paths and lit tracks, lifts and slopes; the metro test now has Nydalen); the whole test suite; the load check; pictures at Sognsvann (day and night), Nordberg, Bogstad, Tryvann, Frognerseteren, the seam at Gaustad, the Grefsenkollen view day and night, the helicopter, the big map.
- **Not checked:** walking every new street end to end; how it looks on the owner's PC; the winter look of the slopes; whether every lamp-lit track in OpenStreetMap is really lit.
- **Where:** `tools/map_regions.py` (new), `tools/fetch-west.py`, `tools/make-west.py`, `tools/make-west-parking.cjs`, `tools/fetch-transit.py`, `tools/make-transit.cjs`, `map-regions.js` (new), `north-data.js` (new), `north-parking-data.js` (new), `west-world.js`, `west-tiles.js`, `west-landmarks.js`, `night-lights.js`, `game-fleet.js`, `game-main.js`, `game-map.js`, `surroundings.js`, `index.html`, `transit-data.js`, `assets/osm/north-*`, `assets/osm/transit-osm.json.gz`, tests; removed `nw-view.js`, `nw-view-data.js`, `tools/fetch-nw-view.py`, `tools/make-nw-view.py`, `assets/osm/nw-view-osm.json.gz`.
- **Status:** PR #276, branch `feat/map-circles`, not merged. Part of issue #245.

### 2026-12-04 · Ball courts, pub games and quiz night (issue #256, ideas 33, 34 and 35)
- **What was there already:** minigolf, disc golf, petanque, table tennis, badminton halls, ice hockey, paintball, prop hunt, climbing and about 130 walk-in places. Nothing for football, basketball, bowling, darts, shuffleboard or a quiz: the pitches were only painted green on the ground.
- **What:**
  - **Football and basketball** (`game-courts.js`, rules and the ball in `ball-games.js`, places in `courts-data.js` from `tools/make-courts.py`, OpenStreetMap):
    - Football (5): Haarklous plass fotballbane, Muselunden minibane, Dælenenga kunstgressbane, Grünerhagen kunstgressbane, Caltexløkka. Basketball (4): by Mailundveien (Torshov), Grünerhagen, Jordal basketballbane, by Caltexløkka. Each is laid on its real outline and turned the real way (the smallest rectangle round the OSM shape).
    - A court is built when you come within 170 m and freed beyond 250 m: one slab with the lines painted on (one texture), goals with nets or hoops with boards, rims and nets (merged), the ball, a walking floor and the posts as obstacles. No lights.
    - □ on the field starts. Run onto the ball and it is yours (football: at your feet, basketball: you bounce it). Hold □, let go to shoot (football: the longer, the harder, a little help toward the goal you face, L2 held: a chip; basketball: a meter, let go in the green). ✕ passes. R2 runs. ○ quits.
    - Alone: first to 5 before 3 minutes are up, your best time is kept (△ a new game). With players on the same field: two teams (red and blue), the newcomer joins the smaller one, first to 5 or the most after 3 minutes, a win pays 60 kr.
    - The ball is real physics (gravity, drag, bounces, rolling, posts and bar, the net, the rim and the board) and is shared with players at the same court like the hockey puck: the newest touch wins and everyone moves the ball on from it; only the last toucher's game counts a goal.
  - **Pub games** (`game-pubgames.js`, rules in `pub-games.js`, the rooms in `game-places.js`):
    - Billy Bob's in Torggata (a real bar with a bowling alley in OSM) gets two lanes with gutters, the foul line, the pit and a ball return. Oche (a real darts bar) gets three boards. Lincoln Sports Bar (Vogts gate) and Den Glade Munk (Storgata) get a dart board, a shuffleboard table and a quiz screen. Billy Bob's and Oche were added as walk-in places for this.
    - Darts: 301, three darts a turn, a bust counts nothing, exactly 0 wins. Aim with the right stick, the hand sways a little (more when drunk), hold R2 and let go in the green of the meter (too hard goes high, too soft drops).
    - Bowling: ten frames with strikes, spares and the 10th frame's extra balls. Left stick: where you stand, right stick: aim, hold R2 for speed, L2 held as you let go: a hook. The pins fall by a small physics simulation. The lanes are 14.5 m (the real 18.3 m did not fit the room).
    - Shuffleboard: four weights a round, zones 1, 2, 3 and 4 hanging over the edge, weights knock each other off, first to 15.
    - Players at the same board, lane or table take turns (the one with the fewest turns goes; a player who does nothing for 45 s is passed over) and see each other's throws.
    - Bests are kept (darts: fewest darts; bowling: highest game; shuffleboard: fewest weights to 15). Money: 40 kr for finishing 301, a bowling game pays its score / 4 (at most 80 kr), 30 kr for 15 at shuffleboard.
  - **Quiz night** at Lincoln Sports Bar and Den Glade Munk: a round starts every 4 minutes. □ by the screen joins. Eight questions, 20 seconds each, then the answer for 5 seconds, then the scores. D-pad ↑ → ↓ ← (or keys 1–4) answers, the first answer counts. 145 questions (`quiz-data.js`, 17 KB) about Oslo's places, history, transport, food, sport and the game's own map; each has four different answers and one right one. Everyone in the same pub and lobby gets the same round (picked from the lobby code, the pub and the clock, no server change); others only see your answers after they are shown. 20 kr a right answer, 100 kr more for all eight.
  - Map: ⚽ 🏀 markers and 🎯 🎳 ❓ markers with a legend line each. Controls: every button in `controls-data.js` (two new situations and "How to play" sections, and a line in "Places to visit") and the help line on the game card. Records in `haarklous-courts-v1` and `haarklous-pubgames-v1`, also in the account progress.
- **Why:** issue #256 (the owner's ideas 33, 34 and 35: ball courts, pub games, quiz night).
- **Speed and memory:** counted with `renderer.info` in headless Chrome (1280 × 720, all passes), the new things hidden and shown at the same spot: Haarklous plass fotballbane 723 → 738 draw calls, 709,749 → 712,533 triangles; the basketball court by Mailundveien 538 → 551 calls, 1,259,894 → 1,261,138 triangles; Oche (three boards) 84 → 89 calls, 179,081 → 198,193 triangles; Billy Bob's (two lanes) 170 → 174 calls, 280,263 → 286,545 triangles. Courts and pub things are only made near you or inside the pub and freed after; no new lights; textures 1024 or smaller, the board and table pictures shared.
- **Not done:** no AI players on the courts (alone you play against the clock); others see your ball and your figure but not your shot meter; no bowling at Oslo Bar & Bowling (it is a basement, the places system has no rooms under the ground); the quiz has no voice or music.
- **Where:** `ball-games.js`, `game-courts.js`, `courts-data.js`, `tools/make-courts.py`, `assets/osm/courts-osm-2026-12-04.json.gz`, `pub-games.js`, `game-pubgames.js`, `quiz-data.js`, `game-places.js`, `places-data.js`, `tools/make-places.cjs`, `game-main.js` (small hooks), `game-progress.js`, `controls-data.js`, `index.html`, `tests/ball-games.test.cjs`, `tests/pub-games.test.cjs`. No Worker change, no new library, no vehicle change.
- **Checked:** the whole suite after the last merge of main (see the PR); new `tests/ball-games.test.cjs` (10) and `tests/pub-games.test.cjs` (8). Load check in headless Chrome, no page errors, played by script: a goal at Haarklous plass fotballbane ("GOAL! 1 of 5"), a basket at Mailundveien ("Basket! 1 of 5"), three darts at Oche (treble 20, treble 20, 11: 170 left), a strike at Billy Bob's, three shuffleboard weights at Lincoln, a quiz answer at Lincoln shown as wrong in the reveal. Screenshots looked at: the pitch with ball and goal, a basketball shot, the lane, the dart board, the shuffleboard, the quiz screen. Not checked: two real players together (the sharing is the same pattern as hockey, with Node tests for the shared state), a real controller, frame rate (the PC was shared).
- **Status:** branch `feat/courts-pub-games`, PR #274 (https://github.com/jonatsl/haarklous-online/pull/274), closes #256, not merged.
### 2026-12-04 · Driver jobs: bike courier, taxi from the rank, bus driver and tram driver (issue #248, ideas 16–18)
- **What was there already (idea 16 and part of 17):** food delivery (issue #56) from real cafés, restaurants, Joker and Kiwi round Torshov to real street doors, on foot or in any vehicle, handed over on foot with □; pay 35 kr + 7 kr per 100 m, up to +50 % for speed. Taxi (issue #56) in any car from the phone: a passenger figure waits at a real door, fare 65 kr + about 20 kr/km, a tip for smooth and quick driving, less for crashes, wrong way and hard driving; others see the roof light. Both were on some job boards (issue #225). Parked bicycles and mopeds were already free to ride (issue #195). The scheduled trams and buses (issue #111) could only be ridden as a passenger.
- **What is new:**
  - **Bike courier** (`courier` on the boards and the phone): a delivery shift for a bicycle or a moped. A turquoise MATBUD box sits on the rack. Stop at the café and at the door (under 1.2 m/s, within 8 m): the order is picked up and handed over without getting off. Pay by distance (a moped gets less time and 10 % less pay); a tip up to 45 % of the pay for a fast ride, none when late. More pickups: every walk-in café, bakery, fast food place and kiosk in the middle of the city (the old square ±740 m) besides the old list. Others see the box on your bike.
  - **Taxi:** a taxi rank at Jernbanetorget by Oslo S. Sitting in a parked taxi as the driver starts the taxi shift by itself (the phone still turns it off); the taxi job on a board sends you to the rank. Passengers now also go to the walk-in places and to bus and tram stops (real names), not only the street doors near Torshov.
  - **Bus driver** (`bus`): start at a bus terminus inside the map (read from the transit data: Helsfyr T, Jernbanetorget, Økern T, Majorstuen, Bislett, Kværnerbyen, Nationaltheatret, Tjuvholmen, Skøyen, Vippetangen, Huk, Lysakerlokket, Ullerntoppen). □ at the blue ring; where several lines start, the phone lists them. A red 12 m Ruter bus with the line number and destination on its sign. Drive the real line stop by stop (6 stops, fewer where the line leaves the map), stop with the front door by the pole, ✕ opens the doors (they hold the bus), people get off and on, ✕ closes, go. Pay per stop when you leave: 50 kr inside ±30 s of the timetable, less when late, even less when early (never under a quarter); +50 kr at the end with no missed stop and no crash; a crash costs 10–40 kr; a stop driven past pays nothing. △ is the horn.
  - **Tram driver** (`tram`): start at a tram terminus (Grefsen stasjon for 17 and 18, Majorstuen, Lilleaker, Universitetet Blindern). A blue SL18 on the real line's rails: R2 power, L2 brake (a hard pull is the emergency brake), no steering. It stops behind a timetable tram ahead. Same stop routine as the bus; the window is ±15 s (55 kr); +5 kr for ringing the bell (△) in the 8 s before leaving.
  - **The timetable** is the real line's running times from the transit data × 1.12 (a little slack) plus 30 s at the first stop. Lines and stops are read from the data, so longer lines give longer routes by themselves.
  - **Where to find them:** the job boards (courier on 4 boards, bus on 5, tram on 6; all of them on the screen at Jernbanetorget), the phone's job list, the big map (a blue 🚌 / 🚋 mark at each terminus and 🚕 at the rank, with a legend line). Best shifts are saved with the odd jobs' best results (`delivery`, `courier`, `taxi`, `bus`, `tram`).
  - **Online:** the bus or tram is a normal vehicle: others see it move, its line number and its doors; they hear the bell and the horn. The passengers are only on your own screen. No Worker change.
- **Why:** the owner's ideas 16–18 (issue #248). Decisions taken here: the bus and the tram need driving licence class B (the game has no bus licence); four job buses and four job trams are kept, hidden until used and hidden again 40 s after nobody drives them (8 s when you are more than 60 m away); a timetable tram or bus that would stand inside a job vehicle is not drawn; the bus and tram use the transit models already in the game (no new models).
- **Where:** new `driving-jobs.js` (rules, Node-tested) and `game-driving-jobs.js` (the vehicles, the shift, the passengers, the marker); `game-jobs.js` (courier, taxi places), `oddjobs.js` and `game-oddjobs.js` (the boards), `game-transit.js` (`skip`, `models`, `stopSide` in its API), `game-audio.js` (`tramBell`, `horn`), `controls-data.js`, `game-main.js` (wiring), `index.html`, `tests/driving-jobs.test.cjs`, `tests/oddjobs.test.cjs`.
- **Vehicle numbers:** the 8 job vehicles get numbers 12,598–12,605, after every older vehicle (12,606 in all now); no older number moved.
- **Checked:** the whole test suite (620 tests; 8 new ones in `tests/driving-jobs.test.cjs`: courier terms and tips, termini and routes read from the transit data, the pay per stop, the tram and bus driving steps, the passengers, the boards); the load check (12,606 vehicles, no page error). In the test browser, driven by a script with a fake controller (R2, L2, ✕, △): tram 17 from Grefsen stasjon: doors at the first stop, people got on, drove on the rails to Sinsenkrysset and stopped 1 m from the stop, doors, bell, paid (50 kr, then 16 kr early + 5 kr for the bell). Bus 71 from Jernbanetorget: steered along the line to Bjørvika, stopped with the front door at the pole, doors, paid (50 kr on time, 37 kr early). Courier on a moped: picked up at a café and handed over at a street door without getting off (55 kr + 25 kr tip); the MATBUD box on the moped. Taxi: sitting in a parked taxi at the rank by Oslo S started the taxi; a call from Narvessen Vaterland to Vitaapotek Youngstorget (walk-in places), paid 76 kr + 18 kr tip (the car was moved by the script). The board at Jernbanetorget lists the five driver jobs; taking the tram job sets the waypoint to Grefsen stasjon; the big map shows the marks and the legend line. Pictures: the bus at a stop from the front ("85 Ulvøya", doors open), the tram on its line ("17 Rikshospitalet"), the moped with the box, the board, the map. Draw calls: nothing is drawn while no job is on (the pool is hidden); a job tram is 24 meshes (5 cars), a job bus 5, the waiting people 2 instanced meshes, the ring 2. Whole frames at the stop: Grefsen stasjon 419 on foot, 395 in the tram's cab; Jernbanetorget 168 on foot, 354 in the bus (the bus looks down the street; most of that is the view), 169 after the job when the bus was hidden.
- **Not checked:** a real PS4 controller; two players online (others seeing the job bus or tram, the bell and horn, the courier box); a whole shift to the end of a line (two stops driven); a person driving the bus through narrow streets; a crash and the stop behind a timetable tram; a bicycle as courier (the moped was used). A taxi does not start by itself while you are on a delivery or courier shift (stop it on the phone first).
- **Status:** branch `feat/driving-jobs`, PR #273 (https://github.com/jonatsl/haarklous-online/pull/273), closes #248, not merged.

### 2026-12-04 · Fix: the flat black after a long walk (found after #267, part of #242)
- **What:** after a long walk (home → a district street → Majorstuen → Grefsenkollen → the flat) the flat's walls, ceiling and wood floor were black, with WebGL errors "texSubImage2D: Overload resolution failed" (on `main` and live). Now a picture is let go from memory only if it can be painted again; every other picture keeps its canvas.
- **Why it happened:** `texture-memory.js` (PR #267) let every canvas picture go once it was on the graphics card and gave three.js a stand-in in its place. The shared wall, ceiling and wood pictures (`materials.js`) are also used by far places; when a far place is taken away it disposes its pictures (`game-places.js`, `game-homes.js`), the graphics-card copy goes, and the next time the flat is drawn three.js sends the picture again: the stand-in, which fails, so black. A copy of a picture (clone), a change of a picture's settings and a lost graphics context need the pixels again the same way.
- **The fix:** `texture-memory.js` no longer changes every canvas picture (the `install` step is gone). A picture can be let go only if it has a painter, a function that makes it again; three.js then gets a new painting whenever it needs the pixels (the same frame). Painters: the old square's ground paintings, the district ground (near and far), the places' sign atlas, the climbing halls' signs and boards, the city bike signs. An aerial photo keeps its picture (it cannot be painted again). Black cannot happen: without a painter nothing is let go.
- **Numbers:** MEMNUM
- **Where:** `texture-memory.js`, `game-main.js` (the install line gone), `surroundings.js` (painters for the ground paintings), `game-places.js` (the sign atlas has a painter), `tests/texture-memory.test.cjs`, `docs/HANDOFF.md`, `haarklous-game.html`.
- **Checked:**
  - `tests/texture-memory.test.cjs`: a picture without a painter is sent whole after dispose and use again, for a copy and after new settings (the black flat); a picture with a painter is painted again in each of those cases. The whole suite passes (612 tests).
  - The same long walk in headless Chrome, `main` against this branch: `main` 9 errors after the first walk and 14 after a second walk through the west (three spots) and back, the flat black, 144 pictures in the scene whose pixels were gone for good; this branch 0 errors at every step of both walks, the flat looks right (pictures after each walk), no picture without pixels or a painter.
- **Not checked:** a real graphics card; a lost graphics context (only by the rule: the same path as dispose); a real PS4 controller.
- **Status:** PR #271 (https://github.com/jonatsl/haarklous-online/pull/271), branch `fix/black-textures`, not merged.

### 2026-12-04 · Fewer draw calls, shadows drawn only when needed, still things keep their matrices (issue #242, speed 1–3)
- **What:**
  - **Shadows drawn only when needed** (`shadow-cache.js`, new): before, every frame drew every thing that casts a shadow into the sun's shadow map again (about 1,300 draw calls at home). Now the shadow box moves in steps of 2 m, and the still things are drawn into their own map only when something about them changes (a thing comes, goes, starts or stops moving, the sun turns, the box moves, or every 2 s). Moving things (cars, people, doors, the crane) are drawn into a second map whenever one of them moves, and the two maps are joined. So moving shadows follow every frame, and shadows near you look as before.
  - **Still things keep their matrices** (`scene-matrices.js`, new): before, three.js worked out the position matrix of every one of about 43,000 things every frame. Now a thing's matrix is worked out again only when its position, turn or size changed.
  - **Merged meshes:** the flat (alike materials share one mesh: 186 → 124 meshes), the neighbours' six stair towers (one mesh per material), the locked flat doors, the panels and handles of the flat doors that open, the construction site (soil in blocks of 4 × 4 tiles; fence, cabins, signs, lights and tracks in one mesh per material), the firepit, HODET N.N., the far landmark copies, a car's steering wheel, the Honda's wheels, forks and bars. Moving and colour-changing parts stay apart.
  - **Shared materials:** alike materials in the stairwells and the flat are one material.
  - Not done: hidden things are not taken out of the scene (aiming and positions of hidden things could break); parked cars are still about 25 draw calls each; shop price tags have a texture each.
- **Why:** issue #242 (the owner: the game is slow; speed 1–3: fewer draw calls, shadows only when needed, still things not recomputed). The owner's rule: near things look exactly as today.
- **Numbers:** headless Chrome on this shared PC, 1280 × 720, pixel ratio fixed at 1; `main` at 8fbcdd0 against this branch. Draw calls in one frame (main view / sun shadow / far view). The frame counted is one where the shadow map is drawn, because the check places the player again every 30 ms; standing still, the map was drawn in 1 of 39 frames, so at home most frames are about 850 calls.
  - Home (the square): 3,758 → 1,487 draw calls (2,244 / 1,336 / 185 → 778 / 648 / 67); triangles 2.24 M → 1.98 M; 162 → 71 ms a frame.
  - A district street (Olaf Ryes plass): 442 → 396 (248 / 89 / 112 → 256 / 90 / 56); 0.95 M → 0.99 M triangles; 112 → 62 ms.
  - Majorstuen: 281 → 266 (116 / 61 / 111 → 140 / 66 / 67); 0.61 M → 0.69 M; 108 → 52 ms.
  - Grefsenkollen viewpoint: 280 → 178 (74 / 19 / 193 → 69 / 17 / 97); 2.10 M → 1.93 M; 104 → 49 ms.
  - The flat: 1,400 → 902 (732 / 629 / 46 → 461 / 402 / 46); 1.62 M → 1.71 M; 126 → 87 ms.
  - Flat 501: 388 → 293 (194 / 61 / 140 → 190 / 53 / 57); 0.93 M → 0.93 M; 105 → 55 ms.
  - The whole scene: things 46,475 → 43,117; meshes 33,600 → 30,172; shadow casters 24,138 → 20,964; materials 1,934 → 1,729.
  - Working out matrices: 66 → 38 ms a frame in this pair of runs (earlier, with the PC less busy: 12–26 → 11–14 ms).
  - The ms a frame are only a rough guide: other builders loaded the PC (2–13 fps in both runs). An earlier pair of runs gave the same picture (home 3,760 → 1,610 calls).
  - Triangles change little: this work is about draw calls. The street and flat figures move with the people and cars in view.
- **Where:** `shadow-cache.js` (new), `scene-matrices.js` (new), `materials.js` (`mergeStatic` share option, `mergeInto`, `materialKey`), `game-main.js` (the cache and the matrices wired in, stair towers merged, `haarklousGame.shadowCache`), `game-apartment.js`, `stairwell.js`, `game-sculpture.js`, `game-site.js`, `game-fire.js`, `game-landmarks.js`, `game-vehicles.js`, `index.html`, `tests/draw-calls.test.cjs` (new), `haarklous-game.html`.
- **Checked:**
  - `tests/draw-calls.test.cjs` (9 tests): the shadow cache's choices, the two maps joined, merging, shared materials, matrices, the firepit, meshes that let go of their numbers are not merged.
  - The cached shadow map against three.js's own drawing of all casters, texel by texel: home 0.16 % of texels differ, a district street 1.7 %, Majorstuen 0.16 % (things that moved between the two reads).
  - Moving things: 42,920 things checked after each frame, no wrong matrix; the flat's door turns 90°; a car driven 8.3 m, its wheels follow, the hands on the wheel show; the shadow map was drawn in 29 of 31 frames while driving.
  - Pictures by day and night at the six spots, main and this branch side by side: home, the flat and flat 501 the same (mean difference 0.02–0.5 of 255). Grefsenkollen by day: only a badge pop-up in one of them. Majorstuen by day and the district street at night: in the main run the tram wire and the lamp light on the ground were missing; this branch matches the earlier main runs (timing of what is built near you, not this work).
- **Not checked:**
  - A real graphics card's fps (only headless Chrome on a busy PC); a real PS4 controller.
  - The lifts, the tram and flags were only checked by the general matrix check, not one by one.
- **Found, not from this work:** after a long walk (home → a district → Majorstuen → Grefsenkollen → the flat) the flat's walls, ceiling and wood floor are black, with 18 WebGL errors "texSubImage2D: Overload resolution failed". The same happens on `main` without this branch (at 1222a95 and 8fbcdd0); a short walk home → flat does not show it. It looks like `texture-memory.js` (PR #267): a picture whose canvas was let go is sent to the graphics card again.
- **Status:** PR #270 (https://github.com/jonatsl/haarklous-online/pull/270), branch `perf/draw-calls`, not merged. Part of #242.

### 2026-12-04 · Face pictures: your own picture as your player's face (issue #246)
- **What:**
  - Logged in, in My look (R2 / L in the pause menu, or a wardrobe at home) there is a new section "Face picture". Click or tap "Choose a picture" (on a phone also "Take a photo"), then move and zoom the picture in a face-shaped frame (left stick or drag to move; right stick ↑↓, L2 / R2, the wheel or + − to zoom; your eyes on the line). Your figure shows it at once, close up, turning from side to side. ✕ saves, ○ cancels. "Remove my face picture" takes it off again.
  - The picture is made small in the browser before it is sent: 128 × 128 pixels, a JPEG of about 2-5 kB. The file itself is never sent.
  - It is saved with the account on the server and other players in the lobby see it. On the head it is painted on the front and wraps round the cheeks; outside a soft oval it fades into the skin colour, so no square shows. The drawn eyes and nose hide while a picture shows. Hair, beards, moustaches, hats and glasses stay on top.
  - Safety: only logged-in accounts can upload (guests see the lines greyed with the reason); a line says other players see it and to use only a picture you have the right to use; a setting "Show other players' face pictures" (on at first; off = the drawn face on everyone); in the pause menu's lobby list each player with a picture has "Hide their face picture" (for you only) and "Report the picture" (asks first; stored on the server with who, whom and when); at most 5 new pictures a day (the server counts); the server checks the bytes are a real JPEG of 32-320 pixels and at most 40 kB and refuses anything else; after reports from 3 different accounts a picture is hidden for everyone until its owner chooses a new one.
- **Why:** the owner: "Allow players to upload an image (intended to be their own face) which will be their player's face." Choices made here: 128 × 128 (192 was tried in thought, not needed: the head is about 20 cm and at 2 m 128 pixels are already more than the screen shows; it keeps each picture about 5 kB); JPEG only, like the feed (every browser can make it, the server can read its size); the picture is painted by the head's own material (no extra mesh in front of the head, so no flicker and no edge from the side); a random key per account in the player state, not the account id; reports hide a picture after 3 accounts, so one person cannot hide someone's picture alone.
- **Server change:** yes, in the Worker (no new binding, no new secret, no `wrangler.toml` change). New tables in the Friends object (beside the feed's posts): `faces`, `face_changes`, `face_reports`. New routes: `GET/POST/DELETE /api/face`, `POST /api/face/report`, `GET /api/face/img/<key>?v=<n>`. Deploy the Worker with the game.
- **Checked:** `tests/face.test.cjs` (6 tests: the server's JPEG check and refusals, keys and versions, 5 a day, remove, reports and hiding, a reporter's limit, the crop maths, the player-state tag, the settings, the wiring); the whole test suite; the load check; pictures in a headless Chrome against `wrangler dev` with two test accounts (see the PR).
- **Not checked:** a real phone and its camera; a real DualShock 4 (the controls were driven by a test script); two full game windows at once (the second player was a plain lobby client from the same page, see the PR); the live server.
- **Where:** `game-face.js` (new), `cloud/src/face-rules.js` (new), `cloud/src/friends.js`, `cloud/src/index.js`, `game-avatars.js`, `game-wardrobe.js`, `game-multiplayer.js`, `game-main.js`, `controls-data.js`, `style.css`, `index.html`, `tests/face.test.cjs` (new).
- **Status:** branch `feat/face-upload`, pull request #269, not merged.
### 2026-12-04 · Less memory: building lists and still mesh data (issue #242, steps "Memory 1" and "Memory 3")
- **What:**
  - **Building lists go after the mesh is made** (`surroundings.js` `finish`): the number lists used to build walls and roofs (district patches, the old square, the west's tiles) are dropped once the mesh exists. Why they stayed: each district patch is built inside one function, and the ground tiles' build functions made there keep that function's variables alive for the whole game, the tile builders with them (about 300 MB of plain number arrays). The tile maps are cleared too. Same fix in `road-bridges.js` (its lists were kept alive by the deck look-up functions).
  - **Still meshes drop the page's copy of their data** once it is on the graphics card: `lib.freeAfterUpload(root)` in `materials.js` (next to `mergeStatic`): each attribute's array becomes an empty array of the same kind right after its first upload; the bounds are worked out first (camera and shadow culling need them). Used for: building tiles near and far (old square, districts, west), the street-surface ground tiles (near terrain of the old square, the districts and the west), the far terrain grids, the edge fence, the road bridges, the construction site's soil (made again when you dig a tile), the night light fields, the badminton halls (their merged meshes) and the minigolf courses.
  - **Meshes out of view get sent too** (`lib.uploadStill`, called every 10 frames from `renderFrame`): three.js only uploads what the camera has seen, so the meshes still waiting are drawn once into a 1 × 1 picture with one plain material (about 12 MB at a time) and their page copy goes. Meshes under a hidden group (minigolf courses far away) wait until they are shown. Cost in a test run: 26 steps of about 33 ms (52 ms at most) in the first 15 seconds, then nothing.
  - Meshes whose numbers are refilled later (not static, like the vehicles' night lights) keep their page copy.
- **Why:** issue #242 (the game tab used 2.4 GB). The owner's rule for this run: keep no build-time lists after a mesh is made.
- **Not freed on purpose:** meshes that are read or changed later: the west's coarse far land (its UVs change when the high view is painted), vehicles, anything raycast (the apartment, doors, the case game), instanced meshes.
- **Measured** (headless Chrome, standing at home, after a forced clean-up, `perf/memcheck.mjs --wait 25`): main (811755c, the coordinator's numbers from issue #242, not measured again here) 1,058 MB script objects and 507 MB buffers; this branch (one run) 770 MB script objects (−288 MB) and 384 MB buffers (−123 MB). The page copies of mesh data in both scenes are now 138.6 MB in all (main: 326 MB in the near scene alone), spread over many small meshes; the biggest left are the minigolf courses far from home (about 5 MB each, freed when you come near), the far land and apron terrain (8 MB, read again by the west's high view) and the Grefsenkollen / Holmenkollen forests. The targets (−300 MB, −200 MB) were missed by a little: the rest of the buffers is not mesh data (map and collision data, textures' pixels).
- **Pictures** at home, a district street (Grünerløkka), the Grefsenkollen viewpoint by day and night, and a helicopter 250 m over the city, before and after: the same picture (the camera sits a few pixels higher or lower with its bob at home and in the street; the night view differs in 0.04 % of the pixels, the day view and the helicopter in 0.3–0.4 %).
- **A difference found on the way, and fixed:** the first version sent 48 MB at a time and its 1 × 1 picture did not see the scene's lights (so every lit material checked its program again). Frames at the start got slow, the game's clock (at most 50 ms a frame) fell behind, and pictures taken at a fixed time were a moment behind: once a street block without its window grid, once the night view without lit windows on the near blocks, a different picture in each run. The mesh data was not lost. Now the lights are in that picture and the steps are small (12 MB), and all five pictures match main.
- **Where:** `materials.js`, `surroundings.js`, `west-world.js`, `road-bridges.js`, `game-site.js`, `game-badminton.js`, `game-minigolf.js`, `game-main.js` (two lines).
- **Checked:** the whole test suite; the load check; the pictures above.
- **Not checked:** a WebGL context loss (the graphics card dropping the game's data): the freed meshes would come back empty, as the textures already do; a real PS4 controller; digging the soil in a browser (the code path that refills a freed soil tile was read, not run).
- **Status:** branch `perf/buildings`, PR #265 (https://github.com/jonatsl/haarklous-online/pull/265), part of #242, not merged.

### 2026-12-04 · Continuous sound: no holes in the music, no cut when a sound device changes (issue #244)
- **What:**
  - The music is planned 8 s ahead on the sound card's own clock (it was 1.2 s). A page that stands still for up to about 8 s (map pieces loading, a busy moment) no longer makes a hole in the music. After a longer stand-still the music goes on at once, without a burst of missed notes. The record player keeps its bar lines (in step with the lobby). The plan is a small pure function `due()` in `game-music.js`.
  - A sound device that comes or goes (a USB controller, headphones, Bluetooth) no longer stops and starts the sound (that made a cut of 0.1-0.5 s each time). The game only wakes the sound up if it is not running. The stop-and-start is kept only for a sound card error, with a 3 s guard.
  - Every second the game checks that the sound is running (while the tab is in front) and wakes it if not.
  - Sounds that loop forever but are silent (fire, water, rush, hiss, siren, room tone, kitchen hum, rain) are taken off the output after 3 s of silence and come back at once when they sound. A music part that has faded out is taken off too. Less sound work every moment.
  - Glides of engines, wind, filters and the music's instruments are worked out once per 128 samples instead of once per sample ("k-rate"). It sounds the same; it costs less (about 10-15 % less for the music alone).
- **Why:** the owner: the sound "lags/jitters" and "disappears completely for longer periods". Found with a listening test (`scratchpad/sound/`): a tap on the game's sound output, the page's stand-stills, the sound clock against the wall clock, notes started late, and the music's own counters.
  - The page stood still for 1.3-6.2 s at times (loading, building). With 1.2 s planned ahead the music ran out: holes of 2.7 s (city walk) and 3.7 s (going west), and notes 11 ms late.
  - Each device change stopped and started the sound: 4 cuts in one run.
  - The sound clock fell behind the wall clock by up to 4-7 s over 80 s while the game was busy (sound work not done in time = crackle and drop-outs); a page with only the sound did not fall behind. The game's CPU load is the main part, and less sound work helps.
  - Ruled out: a second sound context (all sound shares one), wrong numbers (no NaN seen), sounds piling up (20-240 live, they fall back), a volume stuck at 0, the context suspended in normal play.
- **Numbers** (headless Chrome, muted, on the owner's busy PC; several short runs of 60-90 s):
  - City walk + car + a place + pause: music holes 1 (2.68 s) -> 0; late notes 4 -> 0; clock behind 3.95 s -> 1.32 s.
  - The same walk without the tap (final code): sound clock behind at the end 7.7 s -> 0.11 s; on `main` it fell behind from the walk-in place on (3.4 s there), now 0.08 s there.
  - Going west: hole 3.69 s -> 0 (with a 4.35 s stand-still in the run).
  - Device changes: 4 stop-and-starts -> 0.
  - Engines and filters for 30 s: clock behind 3.4-4.4 s -> 0-1.5 s (noisy: it changes with what else the PC does).
  - The output was never fully silent in any run, before or after (0 gaps under -80 dB).
- **Checked:** new test `tests/sound.test.cjs` (6 tests: the music plan with stand-stills, the old 1.2 s plan's holes, a long stand-still, the record player's bar lines, silent beds off and back, a device change makes no cut); the listening test before and after; the whole test suite; the load check.
- **Not checked:** real ears on real speakers; a real controller or headset plugged in and out; a tab in the background for a long time; sessions longer than a few minutes; weather changes. The check after the other memory and speed steps of issue #242 is still to come.
- **Where:** `game-music.js` (`due`, `AHEAD`, `stats`, `wire`, k-rate), `game-audio.js` (device change, `wake`, beds, k-rate), `game-main.js` (`haarklousGame.audio` for tests), `tests/sound.test.cjs` (new).
- **Status:** PR #268 (https://github.com/jonatsl/haarklous-online/pull/268), branch `fix/sound`, not merged.

### 2026-12-04 · Less memory: pictures kept once, the far ground smaller, build lists let go (issue #242, steps 4 and 5)
- **What:**
  - **Pictures are kept once** (`texture-memory.js`, new): the game draws most of its pictures (ground, signs, shop fronts, boards) on canvases. three.js kept each canvas after sending it to the graphics card, so every picture was in memory twice. Now a canvas is let go once the graphics card has it; pictures that are drawn again (scoreboards, the map) keep working.
  - **Painted when first seen:** the climbing halls' signs and boards, the city bike signs and the district ground far away are painted the first time they are on screen, not at the start. A hall's signs and a far bike dock's sign give their graphics-card copy back when you walk away (they are painted again when you come back).
  - **The district ground:** a district's ground map is at full size (up to 4096 × 4096) only while you are within about 600 m of it; further away it is half size. The full size is painted in small steps while you walk in (no stop), and given back beyond 900 m. The home square, the ground you stand on, is unchanged.
  - **The old square:** no spare copies of its ground paintings (they are painted again if you switch the aerial photo off).
  - **Data packing:** the night lights, the road surface, the transit lines, the road bridges and the catacomb let go of their build-time lists once they are built; the road surface's and transit's look-up tables are packed in typed arrays.
- **Why:** issue #242: the tab used 2.4 GB and the graphics process 1.9 GB more. The owner's rule: near things look exactly as today, far things more or less the same.
- **Numbers** (headless Chrome, standing at home after the start, after a forced clean-up; main at 811755c against this branch; the process numbers are a median of 7 samples and move by ±100 MB between runs):
  - Script objects: 1,059 MB → 909 MB (−150 MB; two earlier runs of the branch: 916 and 937).
  - Raw buffers: 507 MB → 515 MB (unchanged; that is the buildings builder's part).
  - Canvases still in memory: 622 MB → 97 MB (on main also 96 MB of spare ground copies not counted in the 622).
  - Pictures on the graphics card at home: 390 MB → 474 MB (the full-size ground near home is now sent at once instead of when first seen; the far patches that are never seen are no longer painted at all).
  - Page process: 2,212 MB → 2,006 MB (−206 MB); graphics process: 1,998 MB → 1,332 MB (−666 MB). Together about −870 MB (Chrome keeps 2D canvases in the graphics process, so most of the saving shows there). Two earlier runs of the branch: 2,171 / 1,522 and 2,198 / 1,463 MB.
- **Where:** `texture-memory.js` (new), `tests/texture-memory.test.cjs` (new), `index.html`, `game-main.js` (one line), `materials.js` (`lib.skipRand`), `surroundings.js` (ground paintings only), `game-climbing.js`, `game-rentals.js`, `game-places.js`, `night-lights.js`, `road-surface.js`, `game-transit.js`, `road-bridges.js`, `game-catacomb.js`, `haarklous-game.html`. No building walls or roofs, no collision, no shadow map, no sound changed.
- **Checked:** pictures from main and this branch at the same spots (home street close to the ground, an Økern street, the sign of Blomsterpikene, the Grefsenkollen viewpoint by day, in snow and at night, a helicopter 250 m over north Oslo by day, in snow and at night): the home street, the district street, the sign and the helicopter views match (mean pixel difference 0.1–1.4 of 255, the noise of the ground's grain); the Grefsenkollen day and snow views match apart from a small turn of the camera. The Grefsenkollen night view first looked dimmer on the branch; with the same date and the same render size on both (pixel ratio held at 1) it is the same (mean pixel difference 0.9 of 255; the middle band 63.1 against 62.9). The difference came from the game's own resolution drop (game-main.js lowers the pixel ratio after 90 frames under 22 fps): main had dropped it during its slower start, which blurs the far lights into a brighter haze. So on a slow PC the night city can look brighter than on a fast one; that is older than this change. The whole test suite (590 of 590); the load check.
- **Not checked:** a real PS4 controller; a slow PC (the full-size ground is painted in 4 ms steps; on the test PC Økern's took a few seconds of walking); the aerial photo switched on (the photo goes into whichever painting is current); a climbing hall from inside after walking away and back (its signs are painted again).
- **Could use later** the buildings builder's `lib.freeAfterUpload` / `lib.uploadStill` (perf/buildings, not merged yet): the shop fronts, the metro masts, the facades of 1C and the catacomb's pictures (canvas textures that are made at the start and never drawn, so their canvases stay until they are first seen).
- **Status:** PR #267 (https://github.com/jonatsl/haarklous-online/pull/267), branch `perf/textures`, not merged.

### 2026-12-03 · Memory: the walking collision world packed into numbers (issue #242, step "Memory 2")
- **What:**
  - The collision world (`walk-collision.js`) kept one script object per solid (about 65,000 buildings, trees, lamps, walls), its own copy in each of the four worlds made at the start (walking, and the vehicle worlds of radius 0.6, 1.25 and 7 m), and a Map of 200,000 cells of lists in each. Now the solids are packed numbers in typed arrays (corners, box, heights, width, flags) and each world has a grid of index lists in typed arrays.
  - The three vehicle worlds share one packed list (`packSolids(list, like)` gives the earlier list back when the solids are the same); the case game's spawn world shares the walking world's.
  - Solids that come and go (the west's tiles, the ice rinks), vehicles, parked cars and trams stay objects, as before.
  - The questions do the same sums in the same order, so every answer is the same to the last bit. Only change for other code: standing on top of a packed solid gives its number as `solid` (nothing reads it).
- **Why:** issue #242 (the game tab used 2.4 GB); the profile showed about 230 MB of script objects made in `createWorld`.
- **Numbers** (headless Chrome on the owner's PC, standing at home, after a forced clean-up; `scratchpad/perf/memcheck.mjs`):
  - Script objects: 1,058 MB on `main` -> 863 MB (195 MB less; a second run with the heap profile read 821 MB).
  - Raw buffers: 507 MB -> 539 MB (the packed numbers live here now: about 32 MB more).
  - Heap profile by source file: `walk-collision.js` 166.7 MB -> 9.0 MB, and the `push` lists 340 MB -> 283 MB (the collision's cell lists were about 57 MB of them); sampled total 1,041 MB -> 820 MB. What is left in `walk-collision.js` is the moving vehicles' cells (`hashed`, 4.4 MB) and the floors.
  - Speed of the questions (Node, real map data of the through-streets test, 92,000 solids, 790,000 questions: canStand, hitsSolid, move, supportAt): old 6.7 s, new 5.0 s (best of 5 runs; 25 % faster); in the game page the same questions took about 30 % less time (for example 833 ms -> 585 ms for 14,000 questions at home). Making a world: 308 ms -> 138 ms (Node, same data).
- **Checked:**
  - New test `tests/collision-packed.test.cjs`: the old module (kept only in `tests/fixtures/walk-collision-old.cjs`) and the new one get the same made-up town (floors on a hill, rooms, storeys, ramps, a step slab, 2,000 solids of every kind: thin walls, lintels, slanted, water, no-jump, hollowed rooms, huge ones) plus added, moving and parked solids and added floors; about 6,000 random places and moves at radius 0.18, 0.6, 1.25 and 7 m, every question (supportAt, canStand, hitsSolid, overlapDepth, groundBelow, headroom, ceilingAt, roofAt, floorAt, clampEyeHeight, canPass, move, walk, airMove, climbAt, findSafeSpawn) and 120 long walks with jumps step by step: all the same. Shared lists, west tiles removed and added again, decks added and removed: the same.
  - Real map data in Node (the through-streets world, 197,503 places along every street, walk + stand + hits + pass): all the same.
  - In the game page: the walking world was rebuilt with the old code from the packed numbers (68,348 solids, 3,025 floors, 904 moving and 11,890 parked solids) and 196,000 questions (supportAt, canStand, hitsSolid, canPass, walk, clampEyeHeight, groundBelow) were asked at 14 places: home, Edvard Griegs allé at (-126, 116), the stairs of 1C, the Storgata tunnel, the Construction City office and cafe, the Trondheimsveien and Sinsenkrysset bridges, two bedrooms. All the same (9 answers differed only in how the test script wrote down a parked car it stood on).
  - The whole test suite (584 of 584 after merging main); the load check.
- **Not checked:** a person walking or driving with a real controller (the answers are the same, so nothing should feel different); the vehicle worlds inside the page (only the walking world was rebuilt with the old code there; the vehicle worlds use the same code, tested in Node).
- **Where:** `walk-collision.js`, `game-main.js` (`worldFor`: one shared packed list), `tests/collision-packed.test.cjs` (new), `tests/fixtures/walk-collision-old.cjs` (the old module, for the test only).
- **Status:** PR #266, part of #242, not merged.

### 2026-12-03 · An optional fps display (issue #243)
- **What:** a small number in the top-right corner: frames per second and the time of one frame in ms (for example "58 fps · 17.2 ms"), written 4 times a second.
  - Off at first. Switched by the "Show fps" box on the start screen and in the pause menu, the I key (anywhere), or Share in the pause menu (on the controller; Y on the keyboard there too).
  - Remembered on this PC (`haarklous-fps-v1` = on / off in localStorage); not in the account, like the controller choice (a PC has its own speed).
  - It measures the real time between frames, not the game's own `fpsAvg` (that one never goes under 20, because a frame step is capped at 50 ms).
  - When it is off it costs nothing: the frame calls `tick()`, which returns at once (no clock read, no page change).
  - It sits above the wallet (top 2 px, 11 px text), so it covers nothing.
- **Why:** issue #243 (the owner wants to see the fps while the game is being made faster, issue #242).
- **Where:** `game-fps.js` (new), `game-main.js` (3 lines), `index.html` (the box, two check boxes, the script), `style.css` (`#fpsBox`), `controls-data.js` (KeyI → `fps`, `ALIAS.fps = share`, Share's pause-menu use, a line in "Real light, snow and the fps display"), `tests/fps.test.cjs` (new).
- **Checked:** `tests/fps.test.cjs`, `tests/keynames.test.cjs`; the whole test suite (580 of 580); the load check: the I key turned it on (box shown, both check boxes ticked, saved "on"), the number showed in the corner by day and behind the pause menu, a second press turned it off; with a fake controller Share in the game opened quick chat (not the fps), Share in the pause menu turned it on and off.
- **Not checked:** a real PS4 controller.
- **Status:** branch `feat/fps-display`, pull request open, not merged.

### 2026-12-03 · The view from Grefsenkollen, round 2: lights that follow the streets, the north-west filled in (issue #237)
- **What:**
  - **Night lights follow the map** (`night-lights.js`): far away whole streets go dark, not single lamps (each street has its own number), so the lit streets stay rows of points with dark between; parks, forest and water have no lights. Far street lamps are small, dim points (they were white blobs), main roads fade too (they were white bands), and fewer side streets stay lit (kept (1 km / distance)^1.6 of them, main roads (2.5 km / distance)^1.2). A building's windows go dark as a whole far away too, a little sooner than before. The lamp colour is white-warm LED (10 % old sodium orange).
  - **The villa streets below the rock:** their lamp lines are rows of white-warm points; the soft orange band along the street is much fainter and narrower (`game-grefsen.js`, the glow only).
  - **Far walls at night** (`game-light.js`): fewer windows lit far away, dimmer, and some whole 61 m squares dark, so the far city is not one even carpet.
  - **The west's far windows** go dark by whole buildings like the rest (they made a bright yellow patch at the horizon).
  - **The big blocks just below the rock** have rows of windows by day like the far walls (`WL_DISTWIN` on the near city's buildings, seen from above and 200 m or more away; up close the facade pictures stay).
  - **The north-west** (Vinderen, Slemdal, Holmen, Gaustad, between the old square, Holmenkollen and the west; `nw-view.js`, `nw-view-data.js`, new): view only, from new OpenStreetMap data (`tools/fetch-nw-view.py`, `tools/make-nw-view.py`, `assets/osm/nw-view-osm.json.gz`). When you are high up its map (streets, forest, parks, pitches, water) is painted once onto the far land, and its 6,688 buildings stand as boxes (4,660 villas with hip roofs) in two instanced meshes; at night its windows and street lamps are lit like the rest. Nothing to walk on there. The data is 620 KB; the game file is 15.5 MB.
  - **Towers and landmarks at night:** towers of 50 m or more (Oslo Plaza, Postgirobygget, the Barcode row) have more lit windows, more of them cool white-blue, and a ring of light round the top; the Opera's glass foyer and MUNCH's leaning slab have their own lights (`NightLights.landmarkLights`, from the landmark data the existing models in `game-landmarks.js` use; no second landmark system).
  - **Cost** at the photo camera (headless Chrome, one run): by day 728 draw calls / 5.45 M triangles, at night 691 / 4.86 M (round 1: about 770 / 5.6 M). The north-west adds 2 draw calls and about 85,000 triangles while you are high up.
- **Why:** issue #237 (the owner: the view does not look detailed enough; it should look like his photo).
- **Still different from the photo:**
  - The far city at night is still brighter and more even than in the photo; the photo is darker overall, with bigger dark areas (the river valley, parks, roofs) and dimmer, more orange far lights.
  - The villas just below the rock (within about 450 m) are darker in the game; in the photo they are the brightest part, full of lit windows and street lamps.
  - The centre: the towers now stand out as white-blue strokes with lit tops, but the photo's bright cluster (Oslo S, Bjørvika) is broader and bluer, and sits further right in the frame than ours (the camera's heading was set in round 1 and not checked again).
  - Shapes: Oslo Plaza, Postgirobygget and the Barcode row are the map's outlines raised to their real heights (flat tops: no Plaza glass top, no Postgiro slanted top); the Opera and MUNCH keep the models they had.
  - The north-west's houses are coloured boxes with hip roofs and no trees of their own (the forest is painted); no street lamp poles there, only the lights.
- **Where:** `night-lights.js`, `game-light.js`, `game-grefsen.js` (glow only), `west-world.js` (far window numbers, lamp sizes), `surroundings.js` (the north-west overlay on the far land, `distWindows`), `nw-view.js`, `nw-view-data.js`, `tools/fetch-nw-view.py`, `tools/make-nw-view.py`, `assets/osm/nw-view-osm.json.gz` (new), `game-main.js` (one line), `index.html`, `tests/grefsen-view.test.cjs`, `tests/grefsen-view-2.test.cjs` (new), `haarklous-game.html`. No tree code changed, no new controls, no Worker change, vehicles unchanged (12,598).
- **Checked:** the whole test suite after the last merge of `main` (577 of 577); the load check; day and night pictures from the photo camera next to the photo (not in the repo).
- **Not checked:** a real PS4 controller; the north-west from a helicopter or Holmenkollen's platform (it is built the first time you are high anywhere); a slow PC (the paint takes 7 short steps).
- **Status:** PR #240 (https://github.com/jonatsl/haarklous-online/pull/240), merged and live 3 Dec 2026. The night view is still brighter and more even than the photo (see the list above).

### 2026-12-03 · Streets through buildings, and the other streets that ended in a wall (issue #231)
- **What:**
  - **Streets through buildings** (`building-passages.js`, new): where a car street, a service road or a pedestrian street runs on through a building in the map (a gateway, a building over the road), the building gets a real opening: the walls are cut 4.5 m high along the street, the opening has side walls and a ceiling, and the solid has an empty space there (walkers and cars go through). 85 openings in the whole map (82 built in the game), among them Edvard Griegs allé under its two houses (near home), Mastrups gate through its gateway, Tore Hunds vei, Innspurten, Eikenga, Møllergata and Karvesvingen. 6 small sheds (under 40 m²) that stood on a street are taken away.
  - **Real ends:** a street that stops inside a building (a garage door, a loading bay, the bus bays under the Bjørvika bus terminal) stays a stop; the scan lists these as real ends, not faults (42).
  - **Map seams:** where two map parts meet at a corner, a fill closes the gap so no fence stands across the street (the Holmenkollen / west seam at (−4840, −1221), and four corners at Myrens / Gamle Oslo, Økern and Møllergata).
  - **Shop entrance slabs** on pavements (Vogts gate and elsewhere): their edges are low steps you walk and ride over (they stopped walkers and bikes).
  - **Storo:** the tool that makes the transit data (`tools/make-transit.cjs`) took the first half of each way's first piece of track as the way before, so a tunnel started up to 60 m late; the data is made again (only the tunnel places change). The metro now goes into the ground where the map says, under the Grefsenveien bridge, and has a real tunnel mouth there (its front walls are 8 m long, so they stay out of the street). Open track no longer counts the hill over the tunnel next to it, and where it crosses a street at the same level the rails are at the street (they were 1.1 m over Grefsenveien). The two directions of a line now share one mouth: 11 mouths with 2 left out (they were 16 with 5 left out).
  - **Helsfyr:** a metro entrance building keeps off service roads; Helsfyr's moved 8 m, off the service road onto the grass beside it (the other 7 entrances are where they were).
  - **Parked cars:** no parked car, city car or moved transit car is put inside a street opening or on a taken-away shed, so the vehicles are the same as before: 12,598, every number in its place.
- **Why:** issue #231 (the owner: no street where a walker or a car hits something they cannot see or that should not be there).
- **Still listed, with the reason (tests/through-streets.test.cjs and the scan in the browser):** the real ends above; the fences at the edges of the world (26); the two closed gates in Oslo prison's wall at (−131, 2934) and (−70, 2965), where service roads meet the wall (kept: it is a prison); the Bjørvika trunk road at (−1140, 2704): its bridge deck (OSM layer 1) ends at the bus terminal, a step up from the opening under it (not fixed); two Storo-like metro mouths still left out at (1467, 2687) and (1393, 1046) (the mouth would stand in a street); two walker stops with no reason found at Landstads gate (−1460, 813) and (−6247, −2073). Cars also stop at trees, bridge railings and building corners beside narrow streets (249 places in the browser scan, down from 367).
- **Where:** `building-passages.js` (new), `surroundings.js` (cut walls, side walls, ceilings, solids with voids, seam fills, `world.passageAt`), `walk-collision.js` (steppable floor edges), `game-places.js` (slab edges), `game-main.js` (voids, no parked cars in openings), `game-transit.js` (mouths, rail heights, entrance road test), `transit-stations.js`, `tools/make-transit.cjs`, `transit-data.js`, `tools/make-parking.cjs` (leaves the seam fills out, so the stored parking plan stays), `index.html`, `tests/through-streets.test.cjs`, `tests/invisible-walls.test.cjs`, `tests/places.test.cjs` (finds the slab's outer edge by its corners).
- **Checked:** the whole suite once after the last merge of main; `tests/through-streets.test.cjs` (every opening walked both ways and driven by a car; without the openings Edvard Griegs allé, Mastrups gate and Tore Hunds vei are blocked; Storo's tunnel start within 6 m of the map; the real ends listed). In headless Chrome: walking with W through Edvard Griegs allé, Mastrups gate and Tore Hunds vei (stuck at −7, −4.2 and −4.8 m before; through after) and a car along each with no stop; the Storo mouth and the Helsfyr entrance seen from above; vehicles 12,598 with the same numbers and places as `main`. Pictures before and after (not in the repo).
- **Not checked:** a real PS4 controller; online with two players; driving a bus or tram through the new openings.
- **Status:** PR #238 (https://github.com/jonatsl/haarklous-online/pull/238), merged and live 3 Dec 2026. The whole test suite was run on `main` after the merge.

### 2026-12-03 · A more detailed view from Grefsenkollen; the drawn map by default (issue #228)
- **What:**
  - **The drawn map is the default ground** (the owner: it looks better than the aerial photo). The "Aerial imagery" box in the start and pause screens is now off unless you tick it (the label says "off: the drawn map"). With it on, only the ground near you (the old square's near and outer paintings) gets the photo; what you see far away stays the drawn map. Nothing else of the near street-level look was changed.
  - **The high view** (`west-world.js`): when you are high up (55 m over the ground under you, or 150 m over the home square; it switches back at 35 m / 110 m) the west of Oslo is drawn for a view from above: every west tile's map (streets, blocks, parks, water, railway) is painted once into one 3,328 × 1,792 texture at 3.125 m a pixel on the shared coarse ground (single streets and blocks read from the hill), and the west's buildings stand as boxes with hip roofs in two instanced meshes: all of them within 2.5 km, all but sheds and garages (under 90 m²) out to 5.5 km, the big ones beyond. Built a few ms a frame the first time you are high (about 30 s in a headless Chrome), kept after.
  - **Far buildings have rows of windows** (`game-light.js`, `WL_FAR`): 3.2 m bays and 3 m storeys on every far wall, the glass a little darker by day and about a quarter lit at night; where a bay is under a pixel it fades to its average (no shimmer).
  - **Snow seen from far** (`WL_FARGROUND`): on the far map paintings the streets stay dark lines, forests (alpha .95) and the far land's forests (Nordmarka, the ridges) stay dark, the blocks keep a little grey (walls and shadows), and kilometres away the map shows through the snow a little: no pale flat land. At night snowy ground keeps a little more light (the photo's grey roofs and gardens).
  - **Night** (`night-lights.js`): the far city is a finer, dimmer dust (windows thin out from 500 m and more from 1.5 km, side-street lamps are thinned at random by distance, all but the main roads' lamps and the red aviation lights fade beyond 2 km), main roads (bigger lamps) stay bright so Ring 3 and the big roads read as ribbons; offices and towers in the centre (24 m and up) get cool-white lit window rows; the west's streets get their lamps in the high view; the villas below the rock keep their warm windows in the near pass too. Haze is thinner the higher you are.
  - **Cost:** the ground apron round the map is drawn in 9 pieces so the ones behind you are skipped (fewer triangles everywhere). At the photo camera by day (one run, after the trees PR): high view on 768 draw calls / 5.60 M triangles, off 765 / 5.50 M; by the mesh count the high view adds about 37,000 triangles in view (70k boxes, 7k roofs, less the 40k of the old far boxes it hides). The issue's limit was about 774 / 6.3 M. The map texture is painted in about 12–30 s the first time (headless Chrome).
- **What the high places get:** the Grefsenkollen viewpoint, Holmenkollen's platform (over 150 m), a helicopter and the Barcode's top floor (over 55 m above the street) all switch the high view on: the painted west map, the west boxes and roofs, the west street lamps at night and thinner haze. Below that nothing of it is built or drawn.
- **Why:** issue #228 (the owner: the view from Grefsenkollen is not detailed enough; use the drawn map, not the satellite photo, as the base).
- **Where:** `west-world.js` (`highNow`, `atlasLayout`, the high view, the west street lamp and office fields), `surroundings.js` (imagery near only, `paintPatchSteps` options `grain` and `wood`, far ground flags, the apron pieces, the high flag), `game-light.js` (`WL_FARGROUND`, window rows, haze by height), `night-lights.js` (`officeLights`, thinning), `game-grefsen.js` (near villa windows), `game-main.js` (default imagery off, haze by height), `index.html` (label), new test `tests/grefsen-view.test.cjs`, `haarklous-game.html`; docs. No new map data (all from the OpenStreetMap data already in the game), no Worker change, no new controls, vehicles unchanged (12,598).
- **Still different from the photo (not fixed in this round):**
  - The far city at night is still denser and more even than in the photo (the photo has more dark gaps and a brighter, whiter centre cluster round Oslo S and Bjørvika).
  - North-west of the view (Vinderen, Slemdal, Holmen, beyond the west tiles' north edge at s −1200) the map has no streets or buildings: only the far land's town tint. By day in snow it is a plain grey-white slope; at night it is dark. Filling it needs new OpenStreetMap tiles.
  - The streets' lamp lines in the villas below are soft orange bands; in the photo they are rows of white points.
  - Landmarks are as they were (no new models of the Opera, Munch, Barcode, Plaza or Postgirobygget); they read as boxes with window rows.
  - Not checked in the game: Holmenkollen's platform and the Barcode's top floor (by the switch rule both get the high view).
- **Status:** PR #236 (https://github.com/jonatsl/haarklous-online/pull/236), merged and live 3 Dec 2026. What still differs from the photo is issue #237 (round 2).

### 2026-12-03 · Ice skating, ice hockey and badminton at real places (issue #227)
- **What:**
  - **Skating places, from OpenStreetMap** (`tools/make-sports.py` → `sports-data.js`; only places inside our map patches):
    - Made ice (9): Spikersuppa (by Karl Johans gate; tagged a fountain in OSM, a rink in winter), Frogner stadion, Voldsløkka kunstisbane, Jar (the outdoor rink), the skating rinks at Tøyen and Storo, and the bandy pitches Gressbanen, Bergbanen and Stabekkbanen.
    - Ponds and dams (14): Øvre Frognerdammen, Nedre and Øvre Smestaddammen, Holmendammen, Trollvann (Grefsenkollen), Nydalsdammen (the only still Akerselva dam drawn as water), Svanedammen, Hovindammen, Teglverksdammen, Slottsdammen, Dronningdammen, Kværnerdammen, Tjernsrudtjernet, Egerdammen. Each gets a cleared oval (the biggest that fits, up to 90 m) with snow banks round it.
    - Not used: the indoor ice halls (Grünerhallen, Jordal, Lørenhallen, Sonja Henie ishall, Jar Isforum: you cannot see in, and the places system has no rooms that big), Valle Hovin (a stadium with stands that would need its own model) and Ullernbanen (only a sports-centre outline, far bigger than the rink). Torshovdalen has no pond in the map data.
  - **When the ice is open (the rule, `IceRules.status` in `ice-rules.js`):** made ice is open from November to March (Oslo's month), or whenever the "snow on the ground" setting is on. A pond is safe when it has been cold: the real temperature −4 °C or colder, or snow on the ground. From 0 to −4 °C a pond is open but thin (red flags round a thin spot: the ice cracks near it and you fall through on it, climb out and shiver; a badge). Above 0 °C it is closed ("The ice is not safe yet: +3 °C"); with no weather report it is closed too. `?ice=1` forces safe ice everywhere (for tests).
  - **Skating** (`game-ice.js`, built within 550 m, freed at 850 m): a hut at each place lends skates (□ there or at the edge). Left stick ↑ strides, ←→ turns on the edges, ↓ or L2 slows (fast: a hockey stop with an ice spray), L3 sprint, L1 backwards, ✕ a small jump, △ a spin, hit the boards fast and you fall, ○ skates off, R3 first person. Ice on ponds is a little see-through with snow round the oval; rinks have low boards; each place has floodlight poles that glow at night (night lights through `nightLights.addField`, no new lights). Other players see you skate.
  - **Ice hockey** at the three rinks with goals (Frogner stadion 60 × 30 m, Voldsløkka 60 × 30 m, Jar 34 × 17 m): boards, lines, goals, AI goalies with pads, a puck that slides, bounces off the boards and posts and can be lifted. Skate onto the puck to carry it, hold R2 and let go to shoot (aim with your heading). □ starts a shoot-out: 5 pucks against the goalie, your best and badges. Two or more players with sticks on the same rink play a match: teams by lobby slot (odd / even), first to 3; the puck is shared the cheap way (each player sends the newest touch, the newest one wins), with no Worker change.
  - **Badminton** (`badminton.js` rules, `game-badminton.js` halls): no `sport=badminton` place is inside our map, so two real multi-sport halls are used: Grefsenhallen and Hovseterhallen. Their plain blocks become halls with walls on the real outline, a door, a roof, a sports floor with as many courts as fit (lines, posts, nets, lamps) and a racket rack. □ by a court: play against Ingrid (Easy, Club player, Elite; △ before the first point) or another player on the same court. R2 swings (timing matters), the stick picks the shot (↑ clear, ↓ drop, nothing a drive, L2 on a high shuttle a smash), you run to the shuttle with a little help. The shuttle has real drag (it slows to about 6.7 m/s and falls steeply). Rally points to 11, two clear, 15 at most; the serve goes from the right court on an even score, diagonally. No outdoor badminton net is drawn in the map data, so there is none.
  - 11 badges (On thin blades, Pond skater, Through the ice, Top shelf, Hat trick, Perfect shoot-out, Pick-up champions, Shuttle time, Elite smash, Eleven–love, Over the net). Records in `haarklous-ice-v1` and `haarklous-badminton-v1`, also in the account progress. Map markers and legend lines (rinks, ponds, badminton). Controls and a "How to play" part for each in `controls-data.js` (keyboard keys shown through the usual key names).
- **Why:** issue #227 (the owner: "Possible to go ice skating in realistic places including ponds, when the weather conditions allow it. Including ice hockey. Play badminton in real locations.").
- **Not built (suggestions for later, from the issue, only a list):** sledging, table tennis in more places, beach volleyball, tennis, basketball, football / running, swimming / sauna, outdoor gyms, bandy / curling, cross-country skiing.
- **Not done:** a 1-on-1 against an AI skater (only the shoot-out against the goalie when you are alone); other players do not see Ingrid (they see the shuttle and you); no outdoor badminton (none in the map data).
- **Where:** `ice-rules.js`, `game-ice.js`, `badminton.js`, `game-badminton.js`, `sports-data.js`, `tools/make-sports.py`, `assets/osm/sports-osm-2026-12-03.json.gz`, `game-main.js`, `index.html`, `game-audio.js`, `game-badges.js`, `game-progress.js`, `game-map.js`, `style.css`, `controls-data.js`, `tests/ice.test.cjs`, `tests/badminton.test.cjs`, `tests/badges.test.cjs`. No Worker change, no new vehicles (12,598).
- **Checked:** the whole suite once after the last merge of main (561 tests pass; new: `tests/ice.test.cjs` 15, `tests/badminton.test.cjs` 9). Load check of the merged build in headless Chrome (no page errors, vehicles 12,598, the file 14.8 MB; run again after merging the tree work), with the test ice forced (`?ice=1` switch through the test handle): at Frogner stadion a skater with a stick skated onto the puck, carried it, shot (the puck went 23 m toward the goal) and one shoot-out puck was saved by the goalie; the rink by day and at night (floodlit); skating on Trollvann and Øvre Frognerdammen (the Pond skater badge came); in Grefsenhallen a walk in through the door from 7 m outside, and matches against Ingrid (Club player) with rallies, points and a won game (11–5, an automatic player pressing R2). Looked at the screenshots: rink by day and night, Trollvann, Frognerdammen, hockey and the shoot-out, both halls from inside, the doors. **Not checked:** a real DualShock 4; two players online (the hockey match and badminton between players are only tested as pure functions); the real weather turning a pond to thin ice in the browser (the rule is tested, the thin-ice fall was not tried in the browser); frame rate (the PC was shared); keyboard play
- **Status:** PR #234 (https://github.com/jonatsl/haarklous-online/pull/234), merged and live 3 Dec 2026.

### 2026-12-03 · Realistic trees everywhere (issue #229)
- **What:**
  - One tree library, `tree-models.js`, for every tree in the game: the old square, the district patches, the west tiles, the river path and the parks, the Grefsenkollen and Holmenkollen forests, the arena in Torshovparken (its cone spruces and ball birches), the garden bushes and prop hunt's trees.
  - 15 tree models: Norway spruce (forest, tall, open-grown, young), Scots pine (3), birch (3), lime (2), maple (2), horse chestnut, and a bush. Each has a real trunk and branches (bark textures), needle sprays or leaf clusters on alpha-tested cards painted on a canvas at start, bent normals, and darker leaves inside the crown. Every tree gets its own size, lean and turn from where it stands.
  - Levels of detail: the full models within 60 m (shadows within 46 m) (one instanced mesh a model, refilled when you move 4 m); pictures of the same models (impostors, baked at start into one texture) from 60 m to the clip distance and in the far pass; a dithered hand-over, no pop.
  - Wind sway in the vertex shader (stronger in strong wind), not on the far pictures.
  - Snow on the conifers' branches; broadleaf trees bare when snow lies; with real light on, autumn colours from 20 Sep and bare trees from 8 Nov to 28 Apr. Bushes keep their leaves.
  - Mixes: city streets and parks mostly broadleaf and birch; villa districts and gardens more birch and conifers; woods mostly spruce; the Grefsenkollen and Holmenkollen forests 85 % spruce with pines and birches at the edges, only spruces in the photo's view.
- **Kept as they were:** every tree's position, the tree solids, the Grefsenkollen photo-view rule (trees cut under the eye; the low ones are now real young spruces), the tests about trees on roads and in buildings.
- **Why:** the owner: the trees at Grefsenkollen do not look real enough; all trees must look quite realistic.
- **Where:** new `tree-models.js` (and its `<script>` line in `index.html`), `surroundings.js` (old square, districts, west adapter, bushes, `treeKit` / `treeField`), `game-grefsen.js` (forest code only), `holmenkollen-model.js` (forest), `west-world.js`, `west-tiles.js` (a `mix` on seeded trees; positions unchanged), `game-prophunt.js`, `game-arsenal.js` (the arena's plants), `game-main.js` (one tick line), new `tests/tree-models.test.cjs`, `haarklous-game.html`.
- **Cost (headless Chrome, 1280 × 720; draw calls / triangles, before -> after):**
- Home: 6,430 / 6.46 M -> 6,258 / 5.13 M. Torshovparken: 5,268 / 8.18 M -> 5,229 / 5.76 M. Birkelunden: 1,164 / 5.78 M -> 1,140 / 4.49 M. Vogts gate: 1,476 / 5.21 M -> 1,296 / 3.65 M. Majorstuen: 1,521 / 6.28 M -> 1,506 / 4.76 M.
  - Grefsenkollen photo view: 741 / 6.35 M -> 822 / 5.7-6.2 M. At night: 780 / 6.42 M -> 861 / 5.80 M. Ski slope: 345 / 3.33 M -> 450 / 3.2-3.5 M. Holmenkollen: 294 / 3.14 M -> 303 / 2.36 M. The hill from the city: 819 / 3.95 M -> 798 / 3.80 M.
  - Costs more: inside the forest 333 / 2.59 M -> 438 / 3.2 M, and over the forest in a helicopter 675 / 2.64 M -> 698 / 3.67 M (the full trees near you and the pictures of every tree within 230 m). The headless frame rate did not drop anywhere (20-28 fps).
  - The trees alone (the frame with the trees shown minus hidden): home 1.65 M -> 1.76 M (before the far-forest tiles), Torshovparken 3.33 M -> 1.81 M, Majorstuen 2.39 M -> 0.89 M. The numbers vary by about ± 0.4 M from run to run.
  - The "before" build is main before PR #230 (lamps on wires).
- **Checked:** screenshots at home, Torshovparken, Birkelunden (day, snow, night), Grefsenkollen (photo view, night with snow), the ski slope, inside the forest, the hill from the city, Majorstuen, Holmenkollen and from a helicopter (the real date is December, so the broadleaf trees are bare there), and every model in a small test page (summer leaves, winter, night, 2 km away, from the air); the whole suite after merging main (537 tests pass); the load check (vehicles 12,598).
- **Not done:** no summer picture inside the game itself (summer only in the test page); trees cost more triangles inside the forest and from a helicopter over it; the arena's own tree solids and the prop hunt trees' hit boxes are as before.
- **Status:** PR #233 (https://github.com/jonatsl/haarklous-online/pull/233), merged and live 3 Dec 2026.

### 2026-12-03 · Odd jobs: job boards round the city and fifteen jobs (issue #225)
- **What:**
  - Job boards at 16 real places: paper posters on walls (Haarklous plass, Schous plass, Youngstorget), poster columns (Sandaker, Birkelunden, Sofienbergparken, Nydalen), notice boards in parks (Torshovparken, Akerselva by Nedre Foss) and digital screens (Torshov and Olaf Ryes plass tram stops, Carl Berners plass, Storo, Majorstuen, Bekkestua, and a big one at Jernbanetorget that shows every job). Each board shows only some jobs.
  - □ at a board opens its list (pay, place, how far, a funny text, your best shift). ✕ takes a job: a waypoint to the job's sign. □ at the sign starts it. The boards are on the big map (📋 / 📺, one line in the legend).
  - The fifteen jobs:
    1. Rat hunt with an air rifle (Akerselva by Nedre Foss): 2 minutes, 25 kr a rat, 50 kr more for ten. Rats come out of holes and bushes on both banks and run when you come close.
    2. Rat catcher with a shovel (Akerselva by Vulkan): swing the shovel at a rat (it is knocked out, stars, no blood), □ puts it in the sack (10 fit), bring the sack to Rotte-Ragnar's cargo bike at the start: 40 kr a rat.
    3. Bottle collector (Sofienbergparken): pick up 18 empties, feed them to the bottle machine; a park keeper collects them too.
    4. Dog walker (Bamse, from Johan Svendsens gate 1 round Torshovparken): four smelly spots, he pulls on the lead, a squirrel, pick up his poo; 150 kr + a tip from his mood.
    5. Paper round (Torshov): ten doors; ride past on a bike or scooter and the paper flies, or □ on foot; 15 kr, 10 kr more on the doorstep.
    6. Parking warden (Thorvald Meyers gate): six parked cars have parked too long; the device beeps faster when close; □ at a car: 60 kr a ticket (a wrong car is just awkward).
    7. Graffiti cleaner (Schous plass): six grey boxes with tags; hold □ to scrub; 45 kr a box.
    8. Flyer hand-out (Youngstorget): 30 flyers; □ next to people; most say "nei takk"; 12 kr a flyer taken.
    9. Christmas tree seller (Birkelunden, 1–24 December only): customers ask for a small, medium or big tree; take it from the right rack and hand it over; a share of the price.
    10. Snow shoveller / leaf sweeper (by Haarklous plass): snow when snow lies, else leaves; hold R2 and walk over it; up to 200 kr.
    11. River clean-up by kayak (from the Sagene rack): ten pieces of rubbish on Akerselva (bottles, bags, a cone, a tyre, a crate, an e-scooter); paddle into them; 30 kr a piece, 100 kr more for all.
    12. Removal helper (Sandaker): eight boxes to a door round the corner; do not run or jump with the GLASS box.
    13. Find the lost cat (Pusur, Torshov): listen for meows, he runs the first time, □ picks him up, bring him home; 300 kr.
    14. Street musician (Olaf Ryes plass): one song, press ✕ ○ □ △ in time; coins in the guitar case.
    15. Hot dog stand (Majorstuen): customers order in Norwegian (with English); ← lompe, → bread, □ ketchup, ○ mustard, △ onions, ✕ serve; 20 kr + tips for fast service.
  - The old food delivery and taxi jobs are on some boards too.
  - Pay comes when the job ends (as game money). Best shifts and jobs done are saved (`haarklous-oddjobs-v1`, part of the account's progress). Four badges: the first job, five different jobs, all fifteen, 50 rats.
  - Online: others see your tool (air rifle, shovel, snow shovel, broom, box, tree, cat …) and your sack. Each player has their own rats.
- **Why:** issue #225 (the owner: job offers on posters or screens round the city, a rat hunt by Akerselva with a rifle and one with a shovel where you deliver the rats, about 15 jobs).
- **Choices:**
  - The rats are delivered to Rotte-Ragnar's pest control cargo bike at the shovel job's start (a real place on the river path by Vulkan), so the sack trip is short and clear.
  - The air rifle reuses the weapons code (`GameWeapons.Gun` and `buildGun`), no second gun system. R2 is the tool while you hold one, so you run with L3 / Shift.
  - Own rats per player (not shared): no Worker change.
  - No blood: a hit rat goes in a puff with a squeak; a shovel hit knocks it out with stars.
- **Where:** `oddjobs.js`, `oddjobs-data.js`, `tools/make-oddjobs.cjs`, `game-oddjobs.js`, `game-oddjobs-more.js`, `game-main.js` (small hooks), `game-weapons.js` (`buildGun` takes an own weapon object), `game-audio.js` (new small sounds), `controls-data.js`, `game-progress.js`, `game-badges.js`, `style.css`, `index.html`, `tests/oddjobs.test.cjs`, `tests/badges.test.cjs`; docs.
- **Controls:** no new keys. New uses (situation "Odd jobs"): □ board / sign / pick up / hold to scrub / reload, ✕ take the job, ○ close, R2 the tool (shoot, swing, hold to shovel or sweep), L2 aim the air rifle, L3 run with a tool, R reload, D-pad ← → ↓ and ✕ ○ □ △ at the hot dog stand and for the street musician. "Odd jobs" in How to play.
- **Checked:**
  - The whole suite once after merging `main` (529 tests pass; 14 new in `tests/oddjobs.test.cjs`, also that every board and job place is inside the map and not in a building). Load check: the game starts, vehicles 12,598, the file 15.0 MB.
  - In headless Chrome with a faked DualShock 4: the home poster and its prompt; □ opened the board list, ↓ moved, ○ closed it; the Torshov screen; ✕ on the Akerselva board set the waypoint; □ at the sign started the rat hunt; 3 rats shot with R2 and paid (75 kr).
  - Shovel: 2 rats knocked out with R2, □ put them in the sack, □ at the cargo bike delivered them, 80 kr paid. Leaves cleared to 98 % (200 kr). Graffiti: 6 boxes scrubbed by holding □ (270 kr). Street musician: 85 notes (519 kr). Hot dog stand: one order made with ← and □, served with ✕ (30 kr).
  - Not tried in the browser: bottles, dog, papers, warden, flyers, Christmas trees, river, removal, cat.
- **Status:** PR #232 (https://github.com/jonatsl/haarklous-online/pull/232), merged and live 3 Dec 2026.

### 2026-12-03 · No invisible walls across streets (issue #226)
- **What the wall was:** the owner's wall across Vogts gate stood where the gamle-oslo district (south) met the Myren piece (north): from 4 Nov 2026 back, there was no walk floor between them (local s 520 … 600, around (-844, 599) on Vogts gate, just south of Sandaker), so walkers and cars stopped at a straight line from building to building while trams ran through. It went with PR #80 (4 Nov 2026, the gamle-oslo / Myren seam, commit 9c96a94). A rebuilt game from before #80 still shows it: the new test stops at s 520 going south and s 600 going north, and finds walls on Holsts gate, Sandakerveien and Valdresgata at the same seam.
- **Still on today's main (found while checking and fixed here):**
  - Driving Vogts gate: the car stopped about every 25 m on street lamps that OpenStreetMap puts in the middle of the street (they hang on wires there in real life, e.g. (-733, 326) about 1 m off the centre line). Lamps inside a carriageway now hang 6.4 m up on a span wire between the two pavements, with no pole and no solid.
  - Metro tunnel mouths drawn across streets: on Trondheimsveien by Sinsen (297, -17) a white tunnel roof and walls stood across the road with the tram running through it, and on Grefsenveien at Storo (82, -975) the side walls stood in the lanes. A tunnel mouth whose roof would stand out of a carriageway is now not built (5 of 21: Sinsen, two at Storo, and two on the east lines at (1390, 1049) and (1470, 2689)); the trains still run there. The solid walls of the other mouths are now exactly as high as the drawn walls (they were up to 1.2 m higher).
- **Why:** issue #226 (the owner: an invisible wall across Vogts gate where the tram goes; walking and driving cannot pass).
- **Where:** `game-transit.js` (`portalWalls`, `portalInStreet`, skipped mouths in `portals.skipped`), `surroundings.js` (hung lamps, `streetLamps`), `night-lights.js` (lamp lights at the hung height), new test `tests/through-streets.test.cjs` (walks Vogts gate on the centre line, both tram lines and both pavements, both ways; walks every car street on the map and fails on a wall across one; checks the old seam gap is found; checks the tunnel mouth solids), `haarklous-game.html`; docs. No Worker change, no new controls, vehicles unchanged (12,598).
- **Left as it is (the map-wide scan, listed in HANDOFF):** streets that run into buildings (e.g. Edvard Griegs allé, Mastrups gate, Tore Hunds vei, Eikenga, the Bjørvika trunk roads under a building), streets at the fenced edges of the districts, prison and other walls on service roads, the Helsfyr station entrance on a service road, the Darres gate bridge railing (walkers pass), and the 10–30 cm steps of some places' entrance slabs on pavements (Lincoln Sports Bar, Sushi Thai, Frida on Vogts gate). The metro at Grefsenveien now goes into the ground there without a tunnel mouth (its height was not changed).
- **Checked:** in headless Chrome on the built game: Vogts gate walked 1,164 m on the centre line and both tram lines in both directions with no stop, and driven in all lanes with no stop; W-key walks through the old Trondheimsveien and Grefsenveien mouths; the scan of 6,634 streets (579 km) finds no wall across a street except the list above; screenshots before and after. The whole suite once after the last change (515 tests pass); load check (vehicles 12,598, the file 14.1 MB).
- **Status:** PR #230 (https://github.com/jonatsl/haarklous-online/pull/230), merged and live 3 Dec 2026.

### 2026-12-03 · More of Bygdøy and the fjord (issue #219, last part)
- **What:**
  - 13 more fjord pieces from OpenStreetMap are in the map: most of the north and middle of Bygdøy, the land by Bygdøynes (26 buildings) and one piece in the south of Bygdøy, east of Huk. About 630 more buildings with their streets, paths and trees (west buildings: 39,957 → 40,586).
  - 11 of them came in the background during part 3; 2 more came in a last 30-minute try today (Bygdøy first, all four mirrors; the servers refused the rest).
  - The west's parked vehicles were planned again on the new map: 3,038 motor vehicles and 327 bicycles and mopeds (were 3,079 and 326). **All vehicles now: 12,598** (were 12,638). The older vehicles (numbers 0 … 9232) are unchanged; the west's are now 9233 … 12597.
  - The transit data was made again: it looks at the west's buildings beside the stops, and one bus stop pole on Bygdøy now stands by a building (no shelter there). Nothing else in it changed.
- **Not checked:** which museum building is which at Bygdøynes (the buildings are plain city buildings, no museum models).
- **Why:** issue #219 (the owner: the rest of the west); the coordinator allowed renumbering the west's own vehicles (one day old, nothing saved depends on them).
- **Did not move (checked):** the 41 west places and the 5 west flats (their tools were run again and wrote the same files), the 112 bridge decks (the same decks; only the order of the ways under some of them changed), the 9 landmarks (the same data).
- **Still empty (196 pieces of 218 × 236 m, ground and sea but no streets or buildings):**
  - Fornebu east and Lysakerfjorden: 62.
  - Snarøya and the west of Fornebu: 48.
  - The east of Bygdøy and the water off Bygdøynes: 46.
  - The west and south of Bygdøy with Huk: 40.
  - To fill them later: `python tools/fetch-west.py --osm-only` (run it more than once; the servers often refuse), then `python tools/fetch-west.py --osm-only --from-cache`, `python tools/make-west.py`, `node tools/make-west-places.cjs`, `node tools/make-homes.cjs`, `node tools/make-west-parking.cjs`, `node tools/make-transit.cjs`, and the tests. The west's vehicle numbers may change again; the older ones must not.
- **Where:** `assets/osm/west-osm.json.gz`, `west-data.js`, `west-parking-data.js`, `transit-data.js`, `haarklous-game.html`; docs. No code change, no Worker change, no new controls.
- **Checked:** the whole suite once after the last change (510 tests pass; no test pins the vehicle total, the west traffic test checks the plan is up to date and that no vehicle stands in a building or the water); load check (vehicles 12,598, the file 14.2 MB); Bygdøy from the air in headless Chrome (streets and houses on the north and middle of Bygdøy).
- **Status:** branch `feat/west-fjord`, PR #223 (https://github.com/jonatsl/haarklous-online/pull/223), merged and live 3 Dec 2026 (the live file was compared with the build); issue #219 is closed.

### 2026-12-03 · Bridges, flats and landmarks in the west; no paint hitch (issue #219, part 3)
- **What:**
  - **Bridges:** in the west a street that is held up over a cut or another road is now a real bridge deck: a flat deck with sides, a kerb, railings and piers where it is high. You drive over it and walk or ride under it; the ground under it is the real ground (no more steep wedges of street). The decks come from the OpenStreetMap `bridge` / `layer` tags (112 bridge pieces, 183 ways under them). Bekkestua centre (Bekkestua bru over the metro cut and Bekkestua station), Lysaker, the Ring 3 crossings (Slemdalsveien, Sognsveien at Ullevål stadion) are among them.
  - **Flats for sale in the west (5):** Neuberggata 26 at Majorstuen (74 m², old bourgeois, 12 100 kr), Gyldenløves gate 13 at Frogner (118 m², grand, 20 800 kr), Nedre Skøyen vei 2 at Skøyen (39 m², Scandinavian, balcony, 5 400 kr), Jarveien 6A at Jar (74 m², 8 500 kr) and Bærumsveien 222 at Bekkestua (46 m², luxury, balcony, 7 800 kr). They work like the 50 of #213: street door with its number and TIL SALGS plate, the hall, □ takes you up to the flat on its real floor, green ⌂ on the big map, in the list of flats for sale.
  - **Landmarks:** the Royal Palace is now three pale yellow wings with the columned front and the balcony, the flag on the roof, Slottsplassen with the Karl Johan statue (it was a plain white box). Bislett stadion has its oval stands and the field; Colosseum its dome. New: the National Theatre, the City Hall (dark red-brown brick, two towers with the clock), the Vigeland bridge (you can walk on it) and the fountain in Vigelandsparken. Each is a few merged meshes: about 1,000 to 4,200 triangles (palace 1,002, Bislett 4,226, City Hall 1,349, theatre 1,454, Vigeland bridge 3,296, fountain 804, Colosseum 932).
  - **No hitch when a tile is painted:** the 1024² painting of a near west tile (and the far 512² ones) is now done in small steps over many frames (areas, paths, streets, roads, buildings, the grain in strips, the street bands). In a quiet run every step of building a west tile took at most 20 to 55 ms (painting at most 26 ms); before, the painting was one block of 0.2 to 0.5 s.
  - **Faster start:** every walk world (yours and one for each kind of vehicle) found the open edges of all floors by testing every edge against every other one; with the west's ground that took seconds. Now a grid is used (the same result, about 4 times faster), and the neighbourhood's obstacles are made once, not for every vehicle.
- **Why:** issue #219 (the owner: the rest of the west), the coordinator's round 3 list.
- **Start time (measured, headless Chrome on this busy PC, two runs each):** `main` before the west (#217): 55.7 s and 69.8 s; `main` now (#221): 70.0 s and 71.6 s; this branch before the start fixes: 68.2 s and 74.0 s. The runs on the same file differ by up to 14 s, so the PC's load is most of the difference. A profile shows: about 30 to 45 s is the first frame compiling the shaders (the same before the west), the west's own start work (far ground and boxes) is 0.1 to 0.2 s, and the west's ground made the walk worlds about 7 s slower (fixed here: in the profile after the fix the walk worlds and obstacles take about 4 s, was about 14 s).
- **Choices made (the owner can change them):**
  - A deck is drawn and walked on by one tile only: the tile that holds the point halfway along it (so a deck across a tile edge is never drawn twice or left out).
  - A way that ends where it meets the bridge (the next piece of the same street) is not a way under the bridge, so no trench is dug for it.
  - Bekkestua bru is 8.6 m over the natural ground; the metro track and the platform of Bekkestua station run under it, clear (no pier on them). No parked car stands on any deck (0 of 3,405).
  - The flats are picked by the same rules as #213's (a real address in a block of flats, a wall on a street, the hall notched into the building), at least 25 m inside their tile, and never in a building a walk-in place already uses. They come after every older flat (ids w01 … w05), so saved flats do not move.
  - The palace's front faces Slottsplassen and Karl Johans gate (the theatre's front faces Karl Johans gate too; the City Hall's towers face the theatre, the city side).
- **Not done (said clearly):**
  - The fjord boxes: 11 more pieces came in the background (the north of Bygdøy and Frognerkilen, about 580 buildings), but they are not in this pull request: with them the west's parked-car plan changes (3,363 instead of 3,405 vehicles), and the number of vehicles must stay 12,638. They are in the download cache; `python tools/fetch-west.py --osm-only --from-cache`, `python tools/make-west.py`, `node tools/make-west-parking.cjs` adds them in a change that may renumber the west's vehicles. 200 pieces are still empty (Fornebu, Snarøya, most of Bygdøy).
  - In a fast headless test (about 3 frames a second, 40 m/s) the game built a tile all at once when you came within 60 m of it before it was ready (`buildGround` → `ensure`): two pauses of about 6 s. At normal frame rates the tiles are ready long before that.
  - The Lysaker and Ring 3 decks were looked at from the air and the ground, not driven; Smestad was not looked at.
- **Where:** `tools/make-west.py` (the bridge pass: `bridge`, `layer`, ways under; new landmarks theatre, City Hall, fountain, Vigeland bridge; the statue and the fronts), `west-data.js`, `road-surface.js` (`bridges`: decks, `decksAt`, `deckTop`, trench corridors), `road-bridges.js` (deck meshes, floors, obstacles), `west-world.js` (decks per tile, `deckAt`, paint in steps, step times by name), `surroundings.js` (`paintPatchSteps`, `streetClassSteps`, obstacles made once), `walk-collision.js` (`addFloors` / `removeFloors`, voids' bounds, the grid in `exposedBoundary`), `west-landmarks.js` (rewritten), `game-homes.js` (west flats: `prepare` with the west, `create`), `game-main.js` (deck floors and `deckAt` in the ground height, hollowed west buildings for flats), new tool `tools/make-west-flats.cjs` (`--fetch` downloads `assets/osm/west-flats-osm-2026-12-03.json.gz`), `tools/make-homes.cjs`, `homes-data.js` (119 flats), tests `tests/west.test.cjs`, `tests/west-flats.test.cjs` (new), `tests/homes.test.cjs`, `tests/west-places.test.cjs`.
- **Checked:** in headless Chrome on the built file: stood on Bekkestua bru and drove a car over it (it follows the deck); looked at Bekkestua station under the bridge (the platform and track clear); Lysaker, Slemdalsveien and Sognsveien decks; walked into the halls of w01, w03, w05 and stood in the flats; the palace, theatre, City Hall, Bislett, Colosseum, Vigeland bridge and fountain; the big map shows the west flats. Vehicles 12,638; the file is 14.1 MB. Node tests: the whole suite (510 tests) passes.
- **Worker:** no code change; it reads `homes-data.js`, so the Worker must be redeployed for the five west flats to be sold online.
- **Status:** PR #222 (https://github.com/jonatsl/haarklous-online/pull/222), merged and live 3 Dec 2026; part of #219.

### 2026-12-03 · Parked cars, the metro and trams in the west (issue #219)
- **What:** the west of Oslo now has traffic.
  - About 3,000 parked cars, vans, taxis and motorcycles and about 330 bicycles and mopeds in the west's streets, car parks and taxi ranks. Most stand at Majorstuen, Frogner, Skøyen, Lysaker, Jar and Bekkestua; villa streets are quiet. You can take any of them and drive, like the cars in the city.
  - The metro runs on through the west: line 3 (Kolsåsbanen) through Majorstuen, Smestad, Montebello, Jar and Bekkestua to Gjønnes (the last stop in the map; signs say Kolsås), line 2 (Røabanen) through Borgen, Smestad and Røa to Østerås, and lines 1 and 5 from the common tunnel through Majorstuen to Vinderen, Gaustad, Blindern and Ullevål stadion.
  - Trams in the west: line 13 (Lilleakerbanen) through Skøyen to Lilleaker, and the Frogner and Majorstuen trams (11, 12, 19).
  - The bus lines in the west came along too (the same data).
  - Every stop has its real place, its name on the big map and the minimap, a timetable and a live board. You can ride.
  - Nationaltheatret and Stortinget are underground stations with entrances in the west's ground; the other west stations are open air.
- **Why:** the owner's issue #219: make the new west alive (part 2 of the west).
- **How it stays fast:**
  - A parked vehicle's model is made only when its tile is built (within 650 m); far ones cost nothing. They are drawn with the same shared instanced meshes as the city cars.
  - Trains, trams and buses are the same system as before; no new lights.
  - Checked (headless, after merging main): about 100 draw calls and 0.2 M triangles on the platform at Bekkestua, about 250 draw calls and 0.37 M triangles driving at Majorstuen.
- **Choices made (the owner can change them):**
  - The west's vehicles get numbers after every older vehicle (the old ones keep their numbers). Total vehicles in the game: 12,638 (3,405 new).
  - How many: a fixed share of the places OpenStreetMap gives (streets, car parks), more in the centres. The plan is made by a tool and stored, so it is the same on every computer.
- **Not done (said clearly):**
  - No moving car traffic in the west: the game has no driving traffic anywhere yet (all city cars are parked). Buses, trams and trains do move.
  - Tram 13 ends at Lilleaker: there is no tram line to Jar or Bekkestua in the real data (Kolsåsbanen is metro line 3).
  - Line 1 (Holmenkollbanen) runs only to the west's edge: the Holmenkollen patch is not part of the transit's walkable map yet.
  - The station roofs at open west stations stand on the natural ground; where the built tile lifts the street a little there can be a small step.
- **Where:** `tools/make-west-parking.cjs` (new: fetch and plan) → `west-parking-data.js` (new) and `assets/osm/west-parking-osm.json.gz`; `game-fleet.js` (`extra`, `ready`, `touch`); `game-main.js` (fleet and transit hooks); `tools/fetch-transit.py` (box over the west) → `assets/osm/transit-osm.json.gz`; `tools/make-transit.cjs` (west rects, west walls) → `transit-data.js`; `transit-timetable.js`, `game-transit.js` (west ground and holes); `west-world.js` (small hook: honours `WEST.cuts`); `index.html`; tests `tests/west-traffic.test.cjs` (new), `tests/metro-entrances.test.cjs`.
- **Checked:** Node tests; in headless Chrome on the built file: took a parked Volvo at Majorstuen and drove it; stood on the platform at Bekkestua, saw line 3 come in and open its doors, got on (□ Get on metro 3 to Kolsås), rode one stop to Gjønnes and got off; the big map and the minimap at Majorstuen.
- **Status:** PR #221 (https://github.com/jonatsl/haarklous-online/pull/221), merged and live 3 Dec 2026; part of issue #219.

### 2026-12-03 · Walk-in places in the west of Oslo (issue #219, part 1)
- **What:** 41 shops, cafés, pubs, a church and other places in the west you can walk into, at their real addresses (OpenStreetMap), like the 87 in the centre (chain names in the game's own spelling, as there): glass front with a sign, opening hours, goods, staff, order at the counter. They show on the big map like the others.
  - Majorstuen and Bogstadveien (13): The Lovely Trap, Volt and Hunkemöller (clothes), Tony Barbershop & Gala Studio (barber), Kaffebrenneriet Valkyriegata, Espresso Huset Valkyriegatan, Spillbaren, Baker Hansen, Norlie Majorstuen, Narvessen Majorstuen, Jokker Arbosgate, Deichman Majorstuen (library), Misjonskirken (church).
  - Frogner (6): Kafé Albin, Remo 1000 Briskeby, Vitaapotek Briskeby, Skovveien, Cathrine Hammel (clothes), Floww (barber).
  - Vika (6): Espresso Huset Continental, The Old Irish Pub, Bergans (clothes), Narvessen Olav Vs gate, Norlie Universitetsgata, Smoothie Xchange.
  - Skøyen (4): Co-op Megga Sjølyst, Fjær Konfekt, Japo shusi, Blade studio (barber).
  - Røa (2): Kniwi Røa, Deichman Røa (library). Lysaker (3): 45 Kaffebar, Narvessen Lysaker, Pepes Pizza. Jar (1): Studio Classic (barber).
  - Bekkestua (6): Co-op Extro Bekkestua, Steam kaffebar, Bekkestua Sko (clothes), Vinmonopolet Bekkestua, Lille Speil Frisør (barber), Onkel Blaa.
  - The six clothes shops and five barbers work with your look (#197): look at the clothes, try on, buy; sit in the barber's chair.
- **Why:** issue #219 (the owner: the rest of Oslo in the west, with the places in it); the hook was the "Not done" of #192.
- **How (the hook):** the west's buildings are made only when you come near (#192), so `GamePlaces.prepareWest` cuts each room into its building's outline at the start and keeps the cut outline in `WEST.placeCuts[tile]`; `west-world.js` uses that outline every time it builds the tile, and draws the wall above the shop front with the tile. The rooms themselves (floor, counter, staff) are made at the start like the others; their tiles' street surfaces are made once at the start so floors and steps meet the street (about 0.5 s more at the start).
- **Choices made (the owner can change them):**
  - Places are only picked at least 30 m inside their tile (no blending with the next tile there), on a wall that faces a street, 8 m from other doors, with the floor at most 0.85 m over the street as the game builds it.
  - The west rows come after every older place (and after the Grefsenkollen café), so saved visits and the places' numbers do not move.
  - A west church is a room in its building (no church model), like Misjonskirken in its block.
  - Bekkestua's steep "wedges": the terrain model (Kartverket's bare ground) has the metro's open cut there, and the streets over it are held up on their smoothed profile (bridges are not marked in the west's data). This is real terrain, not a broken mesh. Now in the west the ground beside a street eases back to the terrain from the kerb (before: a flat 4 m shelf, then a steep bank), so the banks are gentler. The rest of the map is unchanged. (A picture taken from inside a building, where the ground is not drawn, looked like dark wedges: that was the camera, not the ground.)
- **Fixed on the way:** the grey wall behind the tower at Lysaker was the plain far-away box of a big L-shaped office block (one box over its whole outline). Each near tile was meant to switch its share of the shared far-away boxes off, but the switch was the wrong way round (near tiles showed them, far tiles did not). Now near tiles hide them and far tiles show their big buildings as meant (`west-world.js` `setDetail`).
- **Not done (said clearly):**
  - Flats for sale in the west (step 4): the flats of #213 are cut into district patches' buildings by `game-homes.js` before the world is made, the same problem the places had, and the flat needs its stairwell and its own rooms in a building made later. That is a bigger hook than the places: left for part 2.
  - The empty fjord boxes (#192): the OpenStreetMap servers still refuse most of them. In about two hours, 10 of 221 came (Frognerkilen and the north of Bygdøy: 240 more buildings with their streets). 211 are still empty: Fornebu, Snarøya and most of Bygdøy have ground and sea but no streets or buildings. `python tools/fetch-west.py --osm-only` then `python tools/make-west.py` fills them later.
  - Bridges in the west are still not lifted decks (Bekkestua's streets over the metro, Lysakerelva).
- **Also:** 10 more fjord boxes filled (see Not done); the README's places line says the west too.
- **Where:** `game-places.js` (`prepareWest`; `decode` reads `PLACES.west`; `createRooms` asks the west for its street surface and roof height), `west-world.js` (`placeCuts` in `decode`, the front walls, `surfaceTiles`, `buildingTop`, `easeFrom: 0`, the far-box switch), `road-surface.js` (option `easeFrom`, default as before), `surroundings.js` (`facadeFills` in the west's kit), `game-main.js` (passes the west to `GamePlaces.prepare`), `places-data.js` (`west`, `westSource`), `west-data.js` and `assets/osm/west-osm.json.gz` (the 10 boxes), new tool `tools/make-west-places.cjs` (`--fetch` downloads the places to `assets/osm/west-places-osm-2026-12-03.json.gz`), `tools/make-places.cjs` (exports `gameName`, `kindOf`), tests `tests/west-places.test.cjs` (3), `tests/places.test.cjs` and `tests/grefsen.test.cjs` (the café is last before the west's rows). No change to the Worker or to the vehicle numbers (still 9232).
- **Checked:** in the browser (built single file, headless Chrome): all 41 west rooms are made (129 places, 126 signs; places start work about 0.5–0.8 s); every floor is within the tool's limits of the street in front as built; inside Bekkestua Sko, Steam kaffebar, Lille Speil Frisør, Blade studio, Misjonskirken, The Lovely Trap and Tony Barbershop & Gala Studio you stand on the floor and the game knows the place ("New place: … 1 of 129 places visited"); at Studio Classic (Jar) the counter shows "Talk to the barber" (the look system); the big map shows the west places at Majorstuen and Bekkestua; the Lysaker tower view has no grey wall now; Bekkestua's street view before and after the gentler banks. Vehicles 9232; file 14.1 MB. Node tests: `tests/west-places.test.cjs` (3, walks into all 41 rooms), `tests/places.test.cjs`, `tests/west.test.cjs` and the whole suite (503 tests).
- **Status:** PR #220 (https://github.com/jonatsl/haarklous-online/pull/220), merged and live 3 Dec 2026; part of #219.

### 2026-12-03 · The west of Oslo, all the way to Jar and Bekkestua (issue #192)
- **What:** the map now goes west from St. Hanshaugen and Bislett over Majorstuen, Frogner, Skøyen, Ullern, Smestad and Lysaker to Jar and Bekkestua (about 54 km², 89 tiles of about 800 m). Real ground (Kartverket), real streets, buildings, parks, water and trees (OpenStreetMap), the same look as the other districts: flat streets with kerbs, painted ground, facades, trees, the fjord. You walk, drive and fly in from today's map with no wall or step at the seams.
- Landmarks with a simple model each: the Royal Palace (Det kongelige slott), Bislett stadion, Colosseum kino with its dome, NRK Marienlyst with its mast, and the Monolith in Frognerparken on its steps (you can walk up them). Their names, and the names of the suburbs, are on the big map.
- The big map and the minimap show the west; the big map zooms out further (to see the whole west).
- With Real light on, the west has lit windows and street lamps at night like the rest of the city (far away: warm dots).
- **Why:** the owner's wish: "Implement the rest of Oslo in the west all the way to, and including, Jar and Bekkestua."
- **How it stays fast:** the west is not built at the start. At the start every tile gets only its far ground and one box per building (0.1–0.5 s of work). Beyond 2 km a tile shows only a shared coarse ground and its big buildings (one shared mesh for the whole west), so the old map does not get slower. The terrain model had bad values over the fjord (spikes up to 194 m); the tool sets them to sea level. In the background each tile's far ground gets its own painting. Within about 650 m of you (1 km when flying) a tile is built in small steps, one or two a frame: its streets, ground, buildings with facades, trees, sea, landmarks and the solids you bump into. Tiles far behind you are dropped again.
- **Choices made (the owner can change them):**
  - Trees: OpenStreetMap maps few trees in gardens, so trees are also planted in woods, parks and gardens on a fixed pattern (the same on every computer).
  - Building looks: Bislett, St. Hanshaugen, Majorstuen and Frogner get mostly 1890s tenements; further west the small low buildings are wooden villas (the look Grefsen got) and the bigger ones newer blocks.
  - No parked cars in the west (see "Not done").
- **Not done (said clearly):**
  - No parked cars in the west: the parked-vehicle system keeps one layer of vehicles for the whole game, numbered before the helicopters and police cars, so new ones could not be added at the end without a bigger change.
  - No city cars, buses, trams or metro trains in the west (the transit tools plan routes only inside the old map). Stations and the lines' tracks are drawn on the ground.
  - Bridges in the west are not lifted decks: a road over a river follows the ground down to it (for example over Lysakerelva).
  - No aerial photo option in the west (only the painted ground).
  - No walk-in shops and cafés (issue #200's places) in the west yet: `GamePlaces.prepare` cuts the rooms into the district patches' buildings before the world is made, and the west's buildings are only made when you come near. It needs a hook into `west-world.js`'s tile building.
  - The Royal Palace park, Frognerparken and the rest are their OSM parks and paths; only the landmarks above have their own model.
  - Thin spots: the OpenStreetMap servers were overloaded for two days, so some small boxes along the fjord (about 220 pieces of 220 × 240 m: Fornebu, Snarøya, Bygdøy, the Frognerkilen shore) have ground and sea but no streets or buildings yet. Lysaker, Jar, Bekkestua and the whole land west to them are complete. `python tools/fetch-west.py --osm-only` then `python tools/make-west.py` fills them later.
  - Holmenkollen (#193) is still built at the start like the other patches; it is not in the west's build-when-near scheme. The west's north edge copies its ground, so there is no step at s −1200.
  - Far land (#210): there is no double ground in the west. The apron, the far land and its sea leave out the west's tiles.
- **Where:** `west-data.js` (made by `tools/make-west.py` from `tools/fetch-west.py`'s download in `assets/osm/`), `west-tiles.js` (reads the data), `west-world.js` (builds and drops the tiles), `west-landmarks.js`, `surroundings.js` (the west's ground in the world; fence; walkable boxes), `walk-collision.js` (`addStatic` / `removeStatic`), `city-textures.js` (zones `frogner` and `vest`), `game-map.js` (zoom, many buildings), `game-main.js` (solids, map, night lights, handle `haarklousGame.west`), `tests/west.test.cjs`. New tools: `tools/fetch-west.py`, `tools/make-west.py`. No change to the Worker or to the vehicle numbers.
- **Checked:** in the browser (built single file, headless Chrome) at street level: the seam at St. Hanshaugen (the street goes on with no step), Majorstuen, Bislett, the Colosseum dome, the Royal Palace, Frognerparken with the Monolith on its plateau, Lysaker, Jar and Bekkestua; the seam to Holmenkollen; one view from the air over Frogner to the west (no spikes in the fjord after the fix); the big map over the whole west and over Frogner; night lights (an earlier build). File 14.4 MB (11.6 MB without the west); the west's start work 0.1–0.5 s; draw calls at home about the same as without the west (3727 against 3708). Node tests: `tests/west.test.cjs` (9) and the whole suite.
- **Status:** branch `feat/west-oslo`, PR #218 (https://github.com/jonatsl/haarklous-online/pull/218), merged and live 3 Dec 2026.

### 2026-12-03 · Skiing and slalom in Grefsenkleiva (issue #194)
- **What:** you can ski down the pistes of Oslo Skisenter Grefsenkleiva on Grefsenkollen and race a slalom and a giant slalom.
  - **Skis and lifts:** □ on the snow puts on skis (free); □ at the bottom of a lift (or, on skis and slow, near it) hooks you on the T-bar and it pulls you up the real lift line (the hangers go round on the cable; hold ✕ six times faster, ○ lets go); at the top you face the nearest piste. ○ standing still takes the skis off.
  - **Skiing:** left stick ←→ carving turns (quick at any speed, you keep your speed through a turn); hold R2 or L3 to tuck (less air drag, wider turns); L2 or left stick ↓ brakes: slow a snow-plough, fast a hockey stop with a snow spray; left stick ↑ skates on the flat; ✕ hops; three rollers on Grefsenkleiva throw you into the air; a hard or sideways landing or a tree, pylon or hut at speed is a fall (you get up after 2 s). Chase camera or first person (R3).
  - **Slalom:** a start hut with a START sign and a swinging start wand at the top of Grefsenkleiva (slalom, 21 gates of red and blue poles 14 m apart) and Familieløypa (giant slalom, 17 gates with panels 32 m apart); the finish stays 45 m before the buildings at the bottom of the pistes; the clock starts at the wand and stops at the finish banner ("MÅL · FINISH"); two split times (compared with your best); poles you hit bend away. **A missed gate is +5 s (a time penalty, not a disqualification)** — chosen so that a run always ends with a time to beat. Leaving the course, going back up the hill or taking over 4 minutes is "did not finish". The result board shows the time, the missed gates, your best, your top 10, the best today in your lobby and the prize money (5 kr for finishing, a clean run up to 60 kr); ✕ again, ○ ski on.
  - **Badges:** Through the gates (finish a run, 50 kr), Clean slalom (100 kr), Under par (a clean slalom in 25 s or less, 200 kr), Giant slalom (clean, 100 kr).
  - **Snow:** **the pistes are white and skiable all year, with or without snow on the rest of the map** (the ski centre makes artificial snow; fun beats realism here, as the issue asks). With snow lying on the map (`?snow=1`, issue #191) the ground next to the pistes is skiable too (more friction, as powder).
  - **At night:** the snow glows under Grefsenkollen's floodlights; skiing works the same.
  - **Online:** others see you ski (your avatar with alpine skis, poles, a yellow suit and a helmet, through the shared `SkiKit` net field); your best times today go out as `slb` / `gsb` for the lobby's "best today".
- **Why:** the owner asked: "It should be possible to slalom in the ski hills that are included in the map."
- **Which hills:** the OpenStreetMap data has downhill pistes (`piste:type=downhill`) only at Grefsenkleiva: none in the Holmenkollen patch (Holmenkollbakken is a ski jump). Of Grefsenkleiva's pistes the five named ones (Grefsenkleiva, Familieløypa and the others in `GREFSEN.pistes`) are groomed here; the short unnamed connectors and Akebakken (a toboggan run) are not.
- **Where:** `ski-slope.js` (new, `SkiSlope`: the pure parts — piste lines, skiing physics, courses, the clock, records, badges, prize, merge, lifts), `game-ski.js` (new, `GameSki`: the snow on the pistes, gates, start huts, finish, T-bar hangers, rollers, the ski mode, cameras, HUD, board, net), `ski-kit.js` (alpine skis and poles, kind 2 in `poseRemote`), `game-audio.js` (`skiSpray`, `pole` sounds), `game-main.js` (the 'ski' mode wiring), `controls-data.js` (situation 'ski' and a How to play section), `game-badges.js`, `game-progress.js` (`haarklous-slalom-v1`), `index.html`, `tests/slalom.test.cjs`. `game-grefsen.js` is not changed (its pistes, lifts and floodlights are read, not reshaped).
- **Status:** branch `feat/slalom`, PR #217 (https://github.com/jonatsl/haarklous-online/pull/217), merged and live 3 Dec 2026.

### 2026-12-03 · Grefsenkollen polish: the night view like the photo, a café in the restaurant (issue #212)
- **What:** the view from the rock at night now reads more like the owner's photo: a small snowy rock under you (a low knob, the bench just behind it), the slope falls away with low young spruces on it and the tall dark spruces on the left; the houses of Grefsen below are dark with warm lit windows; soft warm lines of street light run through the villa streets; Storo and Nydalen have blue-white lights on the big buildings and red and green traffic lights at the main junctions. The near spruces have stacked, ragged crowns. The dark smudges on the snow by the restaurant are gone. The restaurant is a walk-in café (the places system): its glass front with the door opens onto the terrace, its floor is the terrace's, so you walk from the terrace straight in; order at the counter and sit at the tables with the view through the windows.
- **Why:** the owner asked to "make it that image is from night, but make it equally good looking" (issue #212: the rock was too big and bright and hid the villas, near houses were pale grey boxes, smudges on the snow, cone-like trees, the restaurant had no inside, and the terrace walk had to be checked).
- **How (short):** the smudges were holes in the snow pattern at the night's snow cover (not shadows): the snow now covers fully from 0.6 on. At night the ground, walls and snow 20 m and more from you are darker (only the lit windows and lamps stay), night snow is grey, lamp pools on walls far off are fainter, and far building walls glow less (city-textures.js). Spruces in the photo's view are cut to a line 36° under the eye (9° on the left). The café is appended at the end of the places list (`PLACES.extra`), so the order of every other place and all saved things stay as they were; vehicle numbers unchanged (1–9232).
- **Where:** `game-grefsen.js`, `game-light.js`, `city-textures.js`, `game-places.js` (`PLACES.extra`, `prep.floorAt`), `tools/make-places.cjs`, `places-data.js`, `game-main.js`, `tests/grefsen.test.cjs`, `docs/HANDOFF.md`.
- **Status:** branch `feat/grefsen-polish`, PR #215 (https://github.com/jonatsl/haarklous-online/pull/215), merged 3 Dec 2026 and live (the live file was compared with the build).
### 2026-12-03 · Holmenkollen and ski jumping (issue #193)
- **What:**
  - **Holmenkollen in the map:** a new map patch north-west of the city (x −7008…−4800, s −3904…−1200, about 2.2 × 2.7 km): real ground (Kartverket), roads, paths and 5,000 buildings (OpenStreetMap), the spruce forest (planted like Grefsenkollen's), Holmenkollen kapell and Holmenkollen Park hotel as dark timber houses with dragon heads, place names. ⛷ on the map.
  - **Holmenkollbakken (2010):** at its real place, on the real ground. The steel in-run on its tower (cantilevered out over the hill on a box girder, steel mesh wind screens, ice tracks, 20 start bars, a stair beside the track), the start house, the viewing platform with a glass railing, the lift (a glass cabin from the ski museum's lobby; the museum stands on the sloping ground with a flight of steps up to its door), the take-off table, the landing hill with the red K line (120 m), the blue HS line (134 m), the green fall line, marks every 5 m and number boards on both sides, wind nets, 22 m floodlight masts, stands along the hill and round the out-run, the judges' tower, flags. At night the hill is floodlit and shows as a bright stripe on the ridge from the city. Green mats in summer, white when there is snow (follows the snow on the ground; no separate season).
  - **Ski jumping:** □ in the start house sits you on the bar in a suit, helmet and skis (L1 / R1 choose the gate, the wind is shown); ✕ pushes off; left stick ↓ crouches (about 93 km/h at the table), ←→ keeps the balance; ✕ at the edge jumps (early or late costs metres, a perfect take-off is shown); in the air the left stick leans (too far forward dives, too far back stalls) and rolls, R2 (or the right stick ↑) holds the V, gusts push you; ✕ Telemark or □ two feet just before the snow (too late, too hard or leaning is a fall); L2 / ○ brakes in the out-run.
  - **Points and records:** distance (60 at K, 1.8 a metre), five judges (highest and lowest struck), wind and gate points; a result board with your best, your top 10 and the longest jump today in your lobby; four badges (first jump, K, HS, a Telemark with 19+ marks) and prize money; saved in the browser and with your account.
  - **Cameras and replay:** first person (default), chase or TV cameras along the hill (R3 / V); △ on the board replays the jump from the judges' tower.
  - **Online:** other players see you on the bar, in the in-run, in the air in a V and landing (a skier with skis, suit and helmet); no server change.
  - **Sound:** the air by speed, the skis' hiss, the landing thump, the crowd (louder for longer jumps).
  - **Grefsen:** its far night line for Holmenkollbakken is removed (the jump has its own lights now).
- **Why:** the owner asked for it (issue #193: “Create holmenkollen ski jump and make it possible to skijump there”). Chosen by the builder: the landing hill is a certified-style profile fitted to the terrain model (the terrain alone flattens too early below K, which made landings too hard); the reference gate is 16 (93 km/h); the wind blows along the hill so a head wind also lifts (about 5.5 m per m/s, as the real wind points suggest); the hill turns white with the snow on the ground rather than by season (simpler, and the mats are green in summer); the skiing kit (figure, gear, poses, snow physics, the `st.ski` field) is its own module for the slalom (#194); no vehicles were added.
- **Where:** `holmenkollen-data.js`, `holmenkollen-extra-data.js` and `tools/make-holmenkollen.py` (new), `assets/osm/holmenkollen-*` (new source data), `ski-kit.js`, `ski-jump.js`, `holmenkollen-model.js`, `game-skijump.js` (new), `game-main.js` (prepare, create, floors, solids, the mode, prompt, own figure, net), `game-avatars.js` (joints for the skier, a suit over the clothes only), `game-audio.js` (ski hiss, landing, crowd), `game-progress.js`, `game-badges.js`, `controls-data.js`, `game-grefsen.js`, `index.html`, `tests/skijump.test.cjs` (new), `tests/badges.test.cjs`.
- **Status:** branch `feat/holmenkollen-skijump`, PR #214 (https://github.com/jonatsl/haarklous-online/pull/214), merged 3 Dec 2026 and live (the live file was compared with the build). The west builder (#192) joins at s −1200 (see HANDOFF).

### 2026-12-03 · 50 more flats you can buy round the city (issue #199)
- **What:**
  - **50 city flats** besides the 64 in the stairwells: 40 in central Oslo and 10 further out, 4 of them on the Grefsenkollen map (see the feature list). Each is in a real building of the map at its real address (OpenStreetMap), on a real floor of that building.
  - **The way in:** a street door (a game door) with the white-on-blue house number over it and the plate beside it: "TIL SALGS", floor, rooms, m², the price, or the owner's name. Behind it a small entrance hall (2.2 × 3 m) with post boxes, a lamp and a lift (tall or modern buildings) or the stair door. □ on the lift / stair door takes you up with a short fade; inside the flat □ on its door takes you down again. A flat that somebody else owns is locked at the lift; a flat for sale is open for a look; your own opens for you.
  - **The flats:** plan types in the pure `GameHomes.plan`: the stair-tower plan made general (1–3 bedrooms: "one", "two", "grand", and the open "loft") and a new studio plan (one room with a kitchen corner, bed and table, and a bathroom). Sizes 18–144 m², 1–4 rooms. Five seeded styles with their own walls, floors, colours and things: Scandinavian light (plants, a floor lamp, an armchair), industrial loft (brick wall, concrete floor, steel beams, higher ceiling), old bourgeois (dark coloured walls, stucco cornices and ceiling roses, a tiled stove, piano, bookcase, 3 m ceiling), student flat (beer crates, a bean bag, posters, a clothes rack, pizza boxes), luxury (stone floor, kitchen island, wine cabinet, sculpture). 9 have a balcony and the Barcode penthouse a roof terrace, walkable, with a railing you cannot jump over. A bed in every bedroom (beds are spawn points, issue #185).
  - **Prices** with the same rule as the stairwell flats (m² × 115 kr × the floor's factor) times the place (Bjørvika 1.5 … Grønland 0.9) and the style (luxury 1.15, student 0.85), +5 % with a balcony, +10 % on the top floor: 1 600 kr (a student studio at Grønland) to 44 100 kr (the Barcode penthouse). The dearest stairwell flat costs 11 100 kr, so the penthouse is a real goal.
  - **The map:** a green ⌂ for each flat for sale (the stairwell flats: one icon a stair with "N flats for sale from …"), and a gold 🏠 for yours. Point at one with the mouse, or put the cross on it, and a box shows its price, size, floor and address. Two new legend lines. The flat sign's menu has "All flats for sale…": a list, cheapest first; pick one and it gets a waypoint.
- **Why:** the owner asked for "50 more apartments you can buy, which are mainly scattered in central Oslo, but some very few other places around too" (issue #199). Chosen by the builder:
  - **Ownership rule: still one flat for each player**, city or stairwell (the server's rule does not change; selling gives 80 % back). The Worker's code does not change, but its list of flats (`homes-data.js`, read by `cloud/src/homes-rules.js`) gets the 50 new ids, so **the Worker must be deployed again** with the game. Old ids (`b0-1L` …) are unchanged.
  - The flat is drawn only while you are in it or its hall, and dropped 8 s after you leave; the hall and the balcony are built when you are within 180 m (one a frame) and dropped beyond 200 m; the plates within 40 m. Only the 50 door leaves and one mesh of roofs over the halls are always there. No new lights: the flat's lamp is the one light the stairwell flats already use.
  - The hall is cut into the ground floor like the shops (`GameShops.notchFor`), after every other feature's rooms, so no building that a shop, gym, the police, a place, Construction City or the metro uses gets a flat; the street door keeps 6 m from every OpenStreetMap shop and 8 m from the walk-in places' doors.
  - The 50 are chosen by a data tool from a list of wishes (a street, plan, style and floor each) so the list can be made again: `tools/make-flats.cjs` (the address and shop points are kept in `assets/osm/flats-osm-2026-12-03.json.gz`, 0.3 MB).
  - Grefsenkollen's map (issue #189) came into `main` while this was built, so 4 of the 50 went there (Nydalen, Storo, Grefsen, Grefsenkollveien 20E with a balcony on the top floor) in place of 4 central ones. West Oslo is not in the map yet.
- **Where:** `game-homes.js` (plans, styles, city flats, halls, `prepare`), `homes-data.js` (generated), `tools/make-flats.cjs` (new), `tools/make-homes.cjs`, `assets/osm/flats-osm-2026-12-03.json.gz` (new), `game-main.js` (the halls are cut in before the world is made; the lift prompt, the menu, the list, the map icons), `game-map.js` (the info box when pointing at an icon or with the cross on it, the legend), `surroundings.js` (a patch building's solid knows its id, so a flat can be hollowed out of it), `style.css`, `controls-data.js` (the Flats help text), `tests/homes.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test tests/homes.test.cjs`: 50 city flats with their own ids; each on a real building no other feature uses, inside its outline with the street wall on the facade, clear of other buildings, the balcony outside every building, the door away from shops, places, the tunnel hatch and the metro; every plan type has its rooms, beds, wide enough doorways and furniture out of the way; in the game's own walk world (game-homes in Node): from the street the shut door stops you, the open one lets you in to the lift, and upstairs every room (and the balcony) can be walked to and nothing outside the flat; the server rules for the new ids (one flat each across stairwells and city). The 64 stairwell flats' plans are the same as before (compared with a saved copy). In the browser (headless Chrome, the built file): the Storgata 43 street door with its plate, in through the door to the stairs, the prompt, up into the studio; the Barcode penthouse's view out over the terrace and the fjord; the grand old flat and the Grünerløkka loft (Seilduksgata 10A) at 22:30; the loft's street door; the map with the flats and the price box.
- **Not checked:** buying and selling a city flat on the live server (the rules are tested in Node; the Worker needs its redeploy first); a real DualShock 4; the frame rate on the owner's PC.
- **Status:** branch `feat/fifty-flats`, PR #213 (https://github.com/jonatsl/haarklous-online/pull/213), merged 3 Dec 2026 and live (the live file was compared with the build).

### 2026-12-03 · Clothes shops, barbers and your look (issue #197)
- **What:**
  - **Your look:** hair (13 styles, 16 colours), beard (none, stubble, goatee, short, long, chin strap, mutton chops), moustache (none, pencil, classic, handlebar, walrus), skin tone (6), top (14: plain, tee, stripes, logo, sweater, Nordic sweater, hoodie, shirt, flannel, zip jacket, track top, puffer, coat, bunad), bottoms (trousers, jeans, chinos, shorts, joggers, skirt), shoes (sneakers, boots, dress shoes), hats (beanie, bobble hat, cap, bucket hat, top hat) and glasses (glasses, round, sunglasses), each in colours. With nothing chosen you look as before: the plain top in your lobby colour.
  - **Clothes shops:** the eight clothes places of the walk-in shops (#200). Each has a kind (chain: cheap, sports, second-hand: cheap and odd, street, designer: dear – the designer shop is on Karl Johans gate or in Grünerløkka), its own range and its own prices (the same every time). □ at a rail or the counter opens the shop screen: your figure in a frame turns slowly, ↑↓ choose, ←→ colour, L1 / R1 section, ✕ buys (or wears what you already own), ○ leaves – what you tried on and did not buy goes back. You can buy only while the shop is open. The shop people wear the shop's clothes.
  - **Barbers:** the six barbers. □ at a free chair sits you down; the camera is the mirror, the barber stands behind you. Haircut, hair colour, beard, moustache, beard colour, or "Just a trim"; every change shows at once with its price; ✕ pays, the barber's arm works and you hear scissors or clippers for about 3 seconds, then it is done. Prices differ a little per barber.
  - **Wardrobe and My look:** □ at the wardrobe or the hall cupboard in 17A (and the wardrobe in a flat you own), or **My look** in the pause menu (R2 / L): put on what you own and choose your skin tone; the first time also your hair style and colour, free.
  - **Others see it:** your look goes with your position to the other players (one small list of numbers, `lk`); an older game version just shows the old figure. Your first-person sleeves and hands take your top's colour (or bare skin with a tee); camouflage and mission gloves still cover everything.
  - **Vehicle numbers back to before #207:** the walk-in places' doors had removed one parked car (9232 → 9231), so every later vehicle number moved by one. Now a parked vehicle in front of a door keeps its number and is just not there; a test keeps it so.
- **Why:** the owner asked for it (issue #197). Chosen by the builder: the look is a short list of small numbers (cheap to send and save); one shared set of shapes and cached materials for every figure (no extra draw calls per look beyond the parts shown); shops and prices seeded per place so they stay the same; the barber uses the mirror as the camera so you see the change on your own face.
- **Where:** `game-look.js` (new, pure: items, colours, shops, prices, saving; tested in `tests/look.test.cjs`), `game-avatars.js` (the figures), `game-wardrobe.js` (new: the shop, barber and wardrobe screens), `game-places.js` (the places' public face for the shops: staff, layout, open), `game-multiplayer.js` (others' looks), `game-progress.js` (the account), `materials.js` and `viewmodel.js` (sleeves and hands), `game-homes.js` (wardrobes in owned flats), `game-audio.js` (snip, clipper), `controls-data.js` (the controls), `game-main.js`, `index.html`, `style.css`.
- **Status:** branch `feat/clothes-barber`, PR #211 (https://github.com/jonatsl/haarklous-online/pull/211), merged 3 Dec 2026 and live (the live file was compared with the build).

### 2026-12-03 · Grefsenkollen: the hill, the road up and the view over Oslo (issue #189)
- **What:**
  - **A new map patch, "grefsen"** (x −800…2304, s −3504…−400 in the local frame: north of the old square and east of x −800): Storo, Nydalen, Grefsen, Kjelsås, Grefsenåsen and Grefsenkollen with the real ground (Kartverket 2 m), 8,191 buildings, 5,362 roads and paths, parks, water and 1,659 mapped trees. Kjelsåsveien, Grefsenveien and Grefsenkollveien up to the top are drivable. Villas and row houses get their own look (wooden walls, hip roofs, tile or metal), near and far.
  - **The top:** a dense spruce forest (up to two trees in every 8 m of OpenStreetMap's woods, never on a road or path, darker than the city's trees; detailed with trunks near you, one cheap cone each farther away; trunks near you are solid); Grefsenkollen restaurant on its real footprint, dark-stained logs with white windows, steep slate roofs with crossed dragon boards, lit windows at night, and a terrace with railing and steps on the side toward the city; benches, a signpost (restaurant, viewpoint, Trollvann, Grefsenkleiva), the 45 m radio mast with red lights.
  - **Oslo Skisenter Grefsenkleiva:** the pistes are cleared from the forest (Grefsenkleiva, Familieløypa, Tilbringerbakken, Trollkleiva, Barnebakken), the four lifts have pylons, cables and bull-wheel housings, a red base hut by Grefsenheisen, 15 m floodlight masts along the lit pistes and a glow on the snow at night. No skiing yet (another issue): the geometry is in HANDOFF.
  - **The owner's photo spot** (59.956572 N 10.800142 E, 331 m, looking 248°): a slab of bare rock you stand on, a bench facing the view, no trees in the view (the tall spruces on the left stay and the slope below has low dark crowns, as in the photo). ⛰ on the map; badge "Oslo at your feet" (go up to the viewpoint or the restaurant, 50 kr); photo hunt: Grefsenkollen restaurant.
  - **The real land beyond the map** (far-land.js): Kartverket's terrain model on a 150 m grid over about 35 × 35 km. Before, a flat townscape and a made-up ring of hills stood where the fjord is; now the far view has the fjord with its islands, Bygdøy and Nesodden, Holmenkollen, Nordmarka, Lillomarka and Østmarka, tinted by how built-up the land is and covered with the aerial photo when imagery is on.
  - **Night:** the far towns' lights follow the real land (none at sea, thick by the fjord, thin up the hills; out to 14 km, thinned with distance so the horizon is not a white band); boats on the real fjord; floodlit pitches in the patch; Holmenkollbakken and the Tryvann slopes floodlit and Tryvannstårnet's red lights. A little darker nights overall (the sky light a third lower outdoors, much weaker reflections, darker haze, less snow brightening), and houses light fewer windows than blocks — all to look like the owner's night photo from the spot.
- **Why:** the owner's words: "there's also an image from Grefsenkollen, or Grefsenåsen, I want you to implement Grefsenkollen in the map and make it – that image is from night, but make it equally good looking … at least geographically." Decided here: one patch for the whole hill and the city below it (the view needs Storo and Nydalen); the far land from the real terrain model instead of more patches (cheap: 72 KB); the forest from a mask, not stored trees; no parked cars in the new patch (the parking plan covers the whole game and would have to be made again; vehicle numbers are unchanged).
- **Where:** `grefsen-data.js` (new, tools/make-district.py), `grefsen-extra-data.js` and `tools/make-grefsen.py` (new: forest mask, pistes, lifts, restaurant, viewpoints, mast), `far-land.js`, `far-land-data.js`, `tools/make-far-land.py` (new), `game-grefsen.js` (new), `surroundings.js` (the far land, hip roofs and the 'house' look for far villas, sky band at the horizon on overcast nights), `night-lights.js` (far towns on the real land, kind 5 far-town lights, boats, fewer house windows), `game-light.js` (darker nights), `district.js` and `tools/make-district.py` (style 'house'), `tools/fetch-district.py` (OVERPASS mirror), `game-badges.js`, `game-main.js` (wiring), `index.html`, `tests/grefsen.test.cjs` (new), `tests/badges.test.cjs`, `assets/osm/grefsen-*`, `assets/osm/far-land-dtm-50m.*`.
- **Status:** branch `feat/grefsenkollen`, PR #210 (https://github.com/jonatsl/haarklous-online/pull/210), merged 3 Dec 2026 and live (the live file was compared with the build).

### 2026-12-03 · Controls you can see and choose: keyboard or controller names, a controls picture, collapsed lists (issue #198)
- **What:**
  - **"I play with"** (start screen and pause menu): Automatic (default: the device you used last – a key, a mouse click or moving the mouse in the game switches to the keyboard, a controller button or stick switches to the controller), Controller, Keyboard and mouse. Saved on this PC.
  - **The right button names everywhere:** prompts, notices, HUD hints, menus, minigame and mission texts are written with the controller's names and shown for the chosen device: "□ Open" becomes "E Open" with a small key cap; "R2 / W go" shows "R2 go" or "W go". No □ for a keyboard player, no E for a controller player.
  - **The controls picture:** a drawn DualShock 4 (sticks, D-pad, face buttons, touchpad, Share / Options, the shoulder buttons L1 / L2 / R1 / R2 drawn above it) and a drawn keyboard and mouse (the keys the game uses lit). Click a button or key, or move the cursor onto the picture, press ✕ and choose with the D-pad or the left stick: a panel says what it does in each situation.
  - **Collapsed lists:** the two long control lists are one "How to play" list in 22 parts (on foot, camera and drone, cars and drifting, bicycles, mopeds and the pennyboard, trams, aircraft, skydiving, kayak, construction site, Arsenalet, paintball, prop hunt, disc golf, minigolf, table tennis, climbing, magic, jobs and shops, places (walk-in places, beds, the tunnels), real light and snow, licences, playing together). All are closed at first and open with the mouse, the keyboard or the controller; the game remembers which are open for the session. Nothing was dropped from the old lists (the start screen's and the pause menu's are merged).
  - **A cursor in the start and pause screens for the controller:** ↑↓ or the left stick move it, ✕ presses or opens what it is on, ←→ change a slider, the graphics choice or "I play with", the right stick scrolls. The start button is first, so ✕ still starts the game at once.
- **Why:** the owner asked for it (issue #198). Chosen by the builder: one bindings table (`controls-data.js`) that the picture, the lists and the prompts all use, and one translation (`game-keynames.js`) that works on every text in the page, so a new control needs one table entry and a prompt written with the controller's names. The setting stays on this PC (not in the account), since the controller belongs to the PC. The picture is open at first in both screens (it is the new thing); every list part is closed. Signs in the world (the mission, the JOBB signs, the Moonwall box) now say their text without a button: the prompt names the button.
- **Small fixes on the way:** D-pad ↓ and D-pad ↑ in the pause menu no longer toggle the minimap and real light (the cursor moves with them; both checkboxes are reached with it and ✕; L2 still changes the snow setting); on the keyboard X now works the excavator's right track (as R1) and the arrow keys its boom and bucket (as on the site machines), so the excavator can be driven with a keyboard; the text "Share link" is now "Link to share".
- **Where:** `controls-data.js`, `game-keynames.js`, `game-controls-menu.js` (new), `index.html`, `style.css`, `game-main.js` (the key map from the table, the cursor, the prompt), texts in `case-game.js`, `game-badges.js`, `game-catacomb.js`, `game-climbing.js`, `game-feed.js`, `game-friends.js`, `game-jobs.js`, `game-kayak.js`, `game-minigames.js`; `tests/keynames.test.cjs` and `tests/string-literals.cjs` (new); `README.md`, `docs/HANDOFF.md` ("How to add a control").
- **Checked:** `node --test tests/keynames.test.cjs`: every button has an entry, every key does what its button does, and the translation of every string literal of the game that names a button leaves no controller name for the keyboard and no keyboard name for the controller. In the browser (headless Chrome, 1280 × 720, a simulated controller): the start screen with the lists closed, the pause menu where the D-pad moved the cursor to "Cars, motorcycles and police cars" and ✕ opened it, the controller picture chosen with ✕ and the D-pad with its panel, the keyboard picture with E's panel, and the mission prompt as "□ Start mission" and as "E Start mission" (and a notice) after switching; Automatic switched back to the controller on a button press.
- **Not checked:** a real DualShock 4 and a real mouse and keyboard (only simulated input); every single prompt in the game by eye (the test covers the texts, not how they look); the hostage mission's own panel has no cursor (its buttons work as before).
- **Status:** branch `feat/menu-controls`, PR #209 (https://github.com/jonatsl/haarklous-online/pull/209), merged 3 Dec 2026 and live (the live file was compared with the build).
### 2026-12-03 · The game's own address: haarklous-online.no
- **What:** the game is at https://haarklous-online.no.
  - The old link (https://haarklous-online.server-smoke.workers.dev) and www.haarklous-online.no still work and send you to the new address.
  - Lobbies, accounts, friends, saved progress and the weather work on the new address; offline copies of the game talk to it too.
  - If you were logged in on the old address, log in once more on the new one. Your account and progress are the same.
  - The sign-up emails and the map tools name the new address.
- **Why:** the user bought the domain at one.com and asked for the game to use it. The domain stays at one.com; its DNS moved to Cloudflare (nameservers changed in one.com on 3 Dec 2026), because a Cloudflare Worker can only use a domain whose DNS Cloudflare runs.
- **Where:** `cloud/wrangler.toml` (the two custom domains), `cloud/src/index.js` (sends the old address and www. to the new one), `game-account.js`, `game-friends.js`, `game-net.js`, `game-main.js`, `cloud/src/mail.js`, `tools/*`, `tests/account.test.cjs`, `README.md`, `AGENTS.md`, `docs/HANDOFF.md`.
- **Checked:** `node --test` (396 pass, new cases for the new address); the Worker builds with the domain settings (`wrangler deploy --dry-run`).
- **Fix on the day (3 Dec 2026):** Cloudflare served the page as a static file before the Worker ran, so the old link did not redirect. `run_worker_first = true` under `[assets]` in `cloud/wrangler.toml` lets the Worker see every request first.
- **Rolled out in two steps:** first a deploy with the redirect switched off, to attach the two custom domains and wait for the certificates; then the real code once https://haarklous-online.no served the game.
- **Status:** PR #187 merged 3 Dec 2026 and live. Checked on the live site: https://haarklous-online.no serves the game (same hash as the build), `/health`, `/weather` and `/api/account-features` answer 200, the old workers.dev link and www. answer 302 to the new address and keep `?lobby=CODE`, `/weather` still answers on the old address. Not checked: logging in on the new address, an email link.
### 2026-12-03 · Walk into many more shops and buildings, at their real places (issue #200)
- **What:**
  - 87 real places you can walk into, each at its real address, cut into the ground floor of its real building behind the street wall (as Joker, Kiwi and the climbing gyms). Most are in the centre (Storgata, Torggata, Youngstorget, Grønland, Grünerløkka, Tøyen, Bjørvika); some near home (Torshov, Sandaker).
  - Kinds: 9 grocery shops, 9 kiosks (the 7-Eleven in Storgata by the tunnel hatch is one), 4 bakeries, 7 cafés, 7 fast food places, 7 pubs, 2 Vinmonopolet, 4 pharmacies, book, sports, flower, hardware and record shops, 8 clothes shops, 6 barbers, three churches (Paulus, Grønland, Sofienberg), a cinema lobby, Tøyenbadet's lobby, a library branch, 3 post offices and a bank.
  - Each has a glass front (wood for pubs, stone for the bank) with a door that opens as you come, a sign with the name over it (lit at night), an opening-hours plate by the door, furniture and goods for its kind, and a person behind the counter.
  - Big chains get look-alike names (Kniwi, Remo 1000, Co-op Extro, Mini Bunnpris, 7-Elleven, Narvessen, Apotek 11, Burger Kong …); small places keep their real names.
  - □ / E at the counter: order from a menu (cafés, kiosks, bakeries, fast food, pubs, Vinmonopolet, shops); food and drink is eaten at once, other things go into your bag. In grocery shops □ at a shelf or fridge takes it; pay at the till (the door alarm as in Joker and Kiwi).
  - Pubs follow Oslo Camping's alcohol rules (opening hours, beer and wine from 06, spirits from 13, nothing 03–06, no serving when you are drunk). Vinmonopolet: weekdays to 18, Saturdays to 16, never Sundays, not to a drunk person. A wine bottle goes into the bag.
  - Sit at café tables, pub stools, the barber's bench and church pews. The bank has a cash machine that shows your money. The post office may have a parcel for you. Light a candle in a church.
  - The map shows every place with an icon for its kind (✓ once visited; a line in the legend). A new place gives a notice "n of 87 places visited"; badges for 10, 30 and every place.
- **Why:** issue #200, the owner: "Make it possible to walk inside many more stores and buildings, and for stores and public stuff you implement, they should be at their actual location."
- **Decisions:**
  - The list comes from OpenStreetMap (`tools/make-places.cjs`, the download kept in `assets/osm/places-osm-2026-12-03.json.gz`). One place per building. A place is left out when its building is already cut by something else (shops, gyms, police, metro halls, flats, Arsenalet's bank), when no street wall fits a room, or when the door would block a metro entrance, a bike dock, the tunnel hatch, a job door or another door.
  - Clothes shops and barbers have racks, mirrors, chairs and staff but nothing to buy yet: issue #197 builds that on the hook (see HANDOFF).
  - The room's floor is the street at the door + 5 cm; the patch's ground under the room is lowered (a level strip in front, never higher than the door). On the old square the floor follows the highest ground in the room, as Joker and Kiwi.
  - A church gets a short passage cut through its thick wall to its door, with the wall over it; the nave is hollow.
  - The fronts, rooms, signs and lamps of all places are a handful of merged meshes; the furniture, goods (instanced), doors and boards are built only within 60 m (dropped beyond 90 m), the staff within 28 m. No lights of their own: inside a place the stairwell lamp follows you, as in the shops and gyms. At night the rooms and signs glow.
  - Not open = you can still walk in and look; the staff says it is closed.
  - Online: nothing new is sent; you see other players walk in, and sitting uses the usual seat.
  - West of the centre: the west-of-Oslo map was not on `main` yet, so no places there; left for later.
- **Where:** `game-places.js` (new), `places-data.js` (new, generated), `tools/make-places.cjs` (new), `assets/osm/places-osm-2026-12-03.json.gz` (new), `game-main.js` (wiring), `surroundings.js` (`facadeFills`, the old square's buildings get their look for it), `game-landmarks.js` (the churches' doors), `game-badges.js`, `game-progress.js` (`haarklous-places-v1`), `index.html`, `tests/places.test.cjs` (new), `tests/badges.test.cjs`, `README.md` (one bullet).
- **Cost** (headless Chrome): building the places at start 109 ms (the room plan in Node about 50 ms). In front of the 7-Eleven in Storgata, by day: 213 draw calls and 316,000 triangles with the places, 196 and 301,000 with them hidden; at night 240 calls. Inside a place 106–352 draw calls.
- **Checked:**
  - `node --test tests/places.test.cjs` (the list, opening hours, the alcohol rules, every room inside its own building with the front on the street wall and no overlaps, and a walk from the street to every counter and back) and the whole suite.
  - Load check in headless Chrome: walked into a kiosk, a grocery shop, a café, a pub, a church, a barber, Vinmonopolet and a clothes shop; looked at the screenshots (inside, from the street by day and night, the map); the counter prompt, the staff, the visit notice and the floor height (the feet on the floor) were right.
  - Not checked: frames per second on a real PC; a real DualShock 4; two players online; every one of the 87 rooms by eye.
- **Status:** branch `feat/more-places`, PR #207 (https://github.com/jonatsl/haarklous-online/pull/207), merged 3 Dec 2026 and live (the live file was compared with the build).

### 2026-12-03 · The streets at the foot of Torshovdalen and south of it lie on the ground (issue #183)
- **What:**
  - The road at the bottom of Torshovdalen (Mailundveien where it meets Fagerheimgata) and the streets south of it to Carl Berners plass stood high above the ground beside them, with a wall along the edge. Measured: Hasleveien 17 m, Trondheimsveien 15 m, Carl Berners plass and Grenseveien 14.5 m, Rosenhoffgata and Sinsenveien 13.4 m, Fagerheimgata 11.8 m, Christian Michelsens gate and Askergata 11.5 m, Mailundveien 11 m, Konghellegata 10 m, Olaf Schous vei 10 m. Walls up to about 7 m.
  - Now all of them lie within about 0.5 m of the real ground, with the normal 12 cm kerb, and the ground beside them eases in with no wall.
  - Also fixed on the way: where the old square's 4 m ground grid meets the 8 m grid of the map patches (|x| or |s| = 760 m from 17A), the ground had a step (on average 8–42 cm, up to 2.3 m beside streets). Now it meets with no step (on average under 1 cm).
- **Why:** the owner asked for it (issue #183): level the road, no wall or step between the road and the ground.
- **Cause:** a street that runs under or onto a bridge is lifted to the bridge with a ramp at a fixed grade (5–12 %). Where the ground falls away from the bridge faster than that, the ramp never came down to the ground, and the lift was handed on to the next streets at their ends. From the Sinsen bridge on Trondheimsveien this ran down Trondheimsveien and Mailundveien and spread over the whole area. The step at the old square's edge came from the two grids easing the ground beside a street over different distances.
- **Fix (general code, `road-surface.js`):**
  - A ramp's rise now also shrinks by at least half its grade per metre away from the bridge (a rounded cone), so it always comes down to the ground. The deck itself, and 30 m each side of a crossing under a bridge, keep the rise they need, so the bridges, the room under them and the crests stay as they were.
  - Near the old square's edge (24 m) the ground beside the streets eases over the patch's distances, and the old grid's corners on the edge line take the patch's height there.
- **Whole map:** 133 of 3,657 street profiles changed by more than 1 cm; outside this area at most about 1.2 m (Grensesvingen, Kong Håkon 5.s gate, Kværnerveien), mostly lower. Streets more than 1 m over the ground further than 150 m from a bridge: 45 → 1 (a service road at Mølleparken, 1.0 m, not lifted); more than 8 m anywhere: 37 → 0. `node tools/road-roughness.cjs` gives the same numbers before and after for all its streets.
- **Where:** `road-surface.js` (`liftDeck`: `LIFT_FADE`, `LIFT_KEEP`; `seamOf`, `easeStep`, `side`, `vertex`; `world()` and `create` pass `playHalf`), `tests/road-ramps.test.cjs` (new).
- **Checked:**
  - `tests/road-ramps.test.cjs` (new, 4 tests: the streets in the area lie on the ground; no wall beside them; nowhere on the map a street stands over 1.5 m above the ground far from a bridge; the old square meets the patches with no step). All four fail with the old code and pass now.
  - `roads`, `bridges`, `river-path`, `kerb-bump`, `city-cars` (the parking plan is unchanged, vehicle numbers stay) and the whole suite.
  - Before and after pictures from the same camera spots (headless Chrome).
  - Not checked: driving through the area with a controller; frames per second on a real PC.
  - Not fixed (seen while measuring): a small pit about 2 m deep and 4 × 4 m in the road at about (30, 758) from 17A, caused by a service road with a hairpin; the real ground beside Mailundveien at the bottom of the park drops about 3.8 m within 7 m (a real bank, kept).
- **Status:** branch `fix/torshovdalen-road`, PR #206 (https://github.com/jonatsl/haarklous-online/pull/206), merged 3 Dec 2026 and live (the live file was compared with the build).

### 2026-12-03 · Tunnels: closer to the owner's photo and video (issue #188, polish)
- **What:**
  - **Cables:** real bundles of round cables (thick black ones, a few red and orange) lying in thin steel trays on the brackets, slightly wavy and not quite parallel; the lime-yellow strip is the main tray's front edge. Before, they were flat coloured bands.
  - **Right wall:** one big black district-heating pipe (0.5 m, a rough foam look, steel straps every 1.2 m), a smaller pipe under it, the white pipe near the ceiling that now and then comes down in a 90° elbow (one always 13 m south-west of the stair, where the photo was taken), thin brown drain pipes with collar joints, some with a Y branch; all round, on steel brackets, with a shine that shows the roundness.
  - **Walkway and size:** the grating snakes gently left and right on a low frame over a wet-looking floor, with a pale pipe under its left edge. The tunnel is now 2.6 m wide and 2.5 m high (was 3.0 × 2.75), with chamfered haunches at every ceiling beam.
  - **Light:** the main Storgata corridor is evenly lit, light grey concrete, by tube lamps every 9 m (a soft fill light is baked in as well); the old side tunnels and the brick sewer stay dark. A few lamps had been put in the alarm box's blink group by mistake and were dark most of the time.
  - **Shaft:** the board marks run in toward the round hatch at the top like a cone, with a ring of steel segments round the opening and daylight and the street railing above. The stair rails are galvanised grey: the work lamp was so bright that every colour washed out to white (lamp turned down, the light capped). The red alarm box is now small (25 cm), darker red, with a BRANNALARM label and a little lamp.
  - **Street:** the hatch stands in paving (a paved patch round it, like the pavement next to it), not on grass, and no tree trunk stands within 3.5 m of it.
- **Why:** the coordinator compared the screenshots with the owner's photo (IMG_0822) and the video and listed what a person would notice.
- **Where:** `game-underground.js` (cables, trays, pipes, elbows, walkway, beams, shaft roof, alarm box, materials, the baked fill light and shine, the paved patch and the tree check in `prepare`), `underground-layout.js` (the utility tunnel's size, lamp spacing and strength, flicker groups), `surroundings.js` (a district's `areas` of kind `pavement` are painted as pavement and count as paved), `tests/underground.test.cjs` (new test: the hatch is in paving, no tree beside it, the ground cut round it).
- **Frame cost** (headless Chrome, standing in the corridor, the triangles drawn): at the stair foot 120,900 → 138,100 a frame (the tunnel's own part 45,500 → 80,300), 10 m along 136,400 → 163,700 (60,900 → 107,000); draw calls 212 → 219 and 228 → 233. Still all merged per chunk; no new lights.
- **Checked:**
  - `node --test tests/underground.test.cjs` (7 tests) and the whole suite.
  - Screenshots side by side with the photo and the video frame (corridor, shaft, street).
  - Played with a simulated DualShock 4 in the browser: walked to a rubber duck (found 0 → 1, the notice came), □ at a valve (steam), L1 in a dark tunnel (the head torch came on), □ at a ladder (climbed up and out at a side hatch, the lid opened; on the street the hatch then offers the way down).
  - Not checked: frames per second on a real PC; two players online.
- **Status:** branch `feat/underground-polish`, PR #205 (https://github.com/jonatsl/haarklous-online/pull/205), merged 3 Dec 2026 and live (the live file was compared with the build).

### 2026-12-03 · Ride every bike in the map, and a pink pennyboard (issue #195)
- **What:**
  - **Bicycles and mopeds:** all 1061 parked bicycles and mopeds (the ones in bike racks and by the kerbs) can now be ridden. Before, □ said "locked".
    - Bicycle: R2 / W pedal, about 25 km/h on the flat (a little less on a real street), faster downhill. No licence.
    - Moped: R2 / W throttle, 45 km/h at most (governed), its own engine sound. Needs class B (B includes AM).
    - L2 / S brake, left stick steer, R3 / V first / third person, □ get off. It stays where you leave it, also for the others in the lobby.
    - The bicycle you ride has the same shape as the parked one, in its own colour, with turning wheels, pedals and bars and your hands on the bars.
  - **The pennyboard:** an 18-inch (46 cm) pink plastic board with a waffle top, a kicktail, silver trucks and turquoise wheels.
    - One lies by the street door of 17A (on the path), one at Schous plass by the table tennis table. □ picks it up; it is yours and goes in your bag.
    - Bag (D-pad ↓ / ↓) → use it: you put it down and step on.
    - R2 / W push: each push is a kick of about 1 m/s; hold the button and you push in a steady rhythm, up to about 18 km/h on the flat.
    - Left stick / A D: lean to carve (a tight turn, about 1.6 m radius slow; wider when fast). Standing still it turns on the spot.
    - L2 / S: foot brake (from 18 km/h to a stop in about 1.5 s).
    - ✕ / Space: ollie, about 34 cm high – enough for a kerb.
    - Smooth and fast on asphalt; gravel and grass slow it down a lot. Downhill it rolls faster and faster; over 35 km/h it starts to wobble.
    - A kerb hit at more than about 4 km/h, a wall hit fast, stairs or a very hard landing: a short tumble and you are off. Slowly into a kerb, the wheels just stop.
    - □ step off: the board stays there (□ beside it steps on again). Hold □: step off and pick it up.
    - First person: standing or slow you look down at the board and your shoes; pushing off the view comes up. Third person: you stand side-on, left foot forward, and push with the right foot.
    - The rolling sound changes with the speed and the ground; push, ollie, landing and fall sounds.
    - Online: others see you on the board, side-on, with your lean and your pushes.
    - Badge 🛹 Pink cruiser (100 kr): ride it 500 m.
- **Why:** issue #195, the owner: "Any bike in the map that isn't a bicycle? Any normal bike? Should be possible to ride. Also, you should be able to ride an 18-inch pink pennyboard."
- **Decisions:** the parked bikes are lazy vehicles like the parked cars (instances until somebody rides one), and their vehicle numbers come after every older vehicle (after the police cars: 8171–9231), so older numbers do not change. The city bikes and e-scooters are unchanged (the docks only count the rental bikes now). The pennyboard is not a vehicle: it is a mode of its own (`player.mode === 'board'`) on the walking collision, so it goes where you can walk (paths, squares, indoors) and needs no Worker change. Hold □ picks it up because □ alone is step off.
- **Where:** `game-bikes.js` (new: Bicycle, Moped), `game-fleet.js` (the parked ones are riders now; the parked bicycle model matches), `game-pennyboard.js` (new: the physics, the model, the bag item, the found boards, the lobby pose), `game-main.js` (wiring: vehicle numbers, the bag, the board mode, camera, prompt, the lobby), `game-avatars.js` (stance `board`), `game-multiplayer.js` (hooks `afterPose`, `onDrop`), `game-licences.js` (moped = B), `game-rentals.js` (docks count rental bikes only), `game-audio.js` (moped engine, board sounds), `game-badges.js` (badge), `game-progress.js` (key `haarklous-pennyboard-v1`), `index.html` (controls), `tests/bikes.test.cjs`, `tests/pennyboard.test.cjs`.
- **Checked:** `node --test tests/pennyboard.test.cjs tests/bikes.test.cjs` (push, rhythm, top speed, coasting by surface, downhill, carve radius, kick turn, brake, kerb fall / stop / ollie / drop, stairs, wall, hard landing, saved state; bike and moped speeds; licences). In the browser (headless Chrome, a fake controller): a parked green bicycle – the prompt "□ Ride the green bicycle", ridden in first and third person, left 10 m away, it went back to an instance and stayed there; a moped ridden (Licensed badge after granting B); on a long flat street the bicycle reached 23.8 km/h and the moped 44.3 km/h. The pennyboard: the prompt by 17A, picked up, used from the bag, pushed to 17.3 km/h in 6 s on a flat street, an ollie, tap □ (it stays, the prompt to step on), hold □ (back in the bag); downhill without pushing on a real 5 % street (local x −244, z 68): 0.9 → 13.2 km/h in 8 s. Screenshots of the board by 17A and at Schous plass, first person looking down at the board and the shoes, third person pushing and side-on, and another player on a board (posed by the lobby's hook).
- **Not checked:** two real players online (the lobby pose was checked with a stand-in avatar); a real DualShock 4; the speed wobble and a fall on real stairs in the browser (Node-tested).
- **Status:** PR #204 (branch `feat/drift-bikes-pennyboard`), merged 3 Dec 2026 and live.

### 2026-12-03 · Car drifting is easier (issue #196)
- **What:** a slide model on top of the old car model. Normal driving is exactly as before (Node test: same numbers).
  - **Handbrake:** ✕ on the controller, Space on the keyboard (it was free in a car). In a turn above about 18 km/h the back steps out at once. Hold the throttle and the steering to keep the slide; it does not spin out. Let go of the steering or steer the other way and the car straightens within about a second.
  - **Throttle and lift-off:** strong cars (sedans, pickups, police cars) slide on full throttle with full steering. Lifting off the throttle hard in a fast turn gives a small kick.
  - **Weather:** rain, sleet, snow and ice lower the grip (dry 1, rain about 0.7, snow about 0.5, ice 0.32). Snow lying on the ground (the pause menu's Snow on the ground, game-light.js) also lowers the grip.
  - **Feedback:** tyre squeal, white tyre smoke, black skid marks that fade in 45 s, the third-person camera turns a little into the slide, rumble on the controller.
  - **Which cars:** all cars (the fleet, the city cars, taxis, police cars). Each fleet type has its own feel; lorries hardly slide. Site machines, motorcycles and bikes are not changed.
  - **Online:** other players see your car at its slip angle and see the smoke and the marks (the slip rides in the vehicle state; no Worker change).
  - **Score:** the speedometer shows 🌀 and the points while you slide. A drift ends after about a second of driving straight. 500 points or more pays 5–60 kr. A crash during a drift loses the points. Badge 🌀 Sideways (one drift of 2000 points).
- **Why:** issue #196, the owner: "Make car drifting easier."
- **Decisions:** the handbrake is the free ✕ / Space button. The slide model only starts when you ask for it (handbrake, full throttle in a strong car, lift-off, or low grip), so normal city driving does not change. Smoke is one Points object and the marks are one mesh (a ring of 1400 quads), so there are no new draw calls per car.
- **Where:** `game-drift.js` (new: the model, the grip, the score, the smoke and marks), `game-vehicles.js` (`Car.update` calls it, slip in the net state, the squeal), `game-fleet.js` and `game-police.js` (the feel per type), `game-audio.js` (the squeal), `game-badges.js` (record `drift`, badge `drift`), `game-main.js` (the handbrake button, the camera, the score, the rumble), `index.html` (the controls), `tests/drift.test.cjs`.
- **Checked:** `node --test tests/drift.test.cjs` (straight and normal driving unchanged, handbrake slide and recovery, a 5 s held drift, counter-steer, power oversteer, lift-off, lorries, wet and snow grip, 60 s of random input, the score). In the browser (headless Chrome, a fake controller): a hatchback at the airstrip, handbrake in a turn, slip about 40° held for several seconds, skid marks and smoke behind it, "🌀" points on the speedometer, "Drift lost" when it hit a wall.
- **Not checked:** a real DualShock 4 (rumble only with a fake pad); the drift seen by a second player online.
- **Status:** PR #204 (branch `feat/drift-bikes-pennyboard`), merged 3 Dec 2026 and live.
### 2026-12-03 · Real light, night and snow on the ground (issues #190, #191)
- **What:**
  - **Real light** (pause menu, D-pad ↑; off by default = the game exactly as before, always day). On: the light follows the real time in Oslo (Europe/Oslo summer and winter time by the EU rule, whatever the PC's time zone). The sun and the moon are where they really are (their height and compass direction, the moon's phase); the sun's light, the sky, the haze colour, the camera's exposure and the soft sky light change from day through dawn and dusk to night.
  - **Night:** a dark blue sky with stars and the moon when it is clear; a warm grey-brown cloud cover lit by the city when it is cloudy (like the owner's photo from above Oslo). Lit windows (a stable random share, warm, some cooler, a few coloured; fewer after midnight, more from 05:30), the shop fronts nearly all lit, street lamps over every car street (every 28 m) and beside every path (every 38 m) with a soft pool of light on the ground (the 16 nearest), cars' head and tail lights, your own headlights light the road ahead, red lights blink on roofs over 40 m and on the highest hill. You can still see to walk and drive; indoors the flats keep a warm, nearly day-bright light; the HUD and the watch are unchanged.
  - **The city from above:** about 345,000 window lights and 16,000 street lamps from the map data of every area (the old square and every district patch, with no extra data), plus towns out to the horizon, houses up the hills and boats on the fjord. Far away the windows thin out so the city is a carpet of single dots, not a white blur. A hook for more far light fields: `nightLights.addField(...)` (for Grefsenkollen later).
  - **Snow on the ground** (pause menu, L2): "No snow on the ground", "Snow lands when it snows" (the default) or "Always snow on the ground". With the middle one, snow builds up while it snows (about half white after ten minutes of normal snow, faster in heavy snow, not above 2.5 °C) and melts slowly when it is above 0 °C (faster in rain); it is saved, so it is still there next time (melted for the time you were away). It shows on the ground, the roofs, the tree tops, benches and parked cars; the roads keep the least (grey slush), the pavements a little less than the grass. Steps on snow crunch.
  - **Snow and the view:** falling snow no longer hides the city: a thin haze, far buildings stay visible (heavy snow shortens it a little; fog is still foggy).
- **Why:** the owner's issues #190 (real light, dark when it is dark outside, as an option; see farther when it snows) and #191 (snow on the ground, as an option). Decided here: real light is off by default (the game stays as everyone knows it until you turn it on); snow "when it snows" is the default (it only matters when the real weather snows); everything is drawn without real three.js lights (points and a small shader change on the existing materials) to keep the frame rate.
- **Where:** `game-light.js` (new: Oslo time, sun and moon, the light of the hour, the snow model, the material patch and the director that sets the game's lights), `night-lights.js` (new: windows, street lamps, the land beyond, vehicle lights as points; the lamp list for the pools), `game-weather.js` (`haze`: the view distance in rain, snow and fog), `surroundings.js` (the sky shader's night, stars and moon; far lights; the hills kept for the far lights), `city-textures.js` (lit windows and shop fronts on the textured facades), `game-main.js` (wiring, the pause settings, snow steps), `game-audio.js` (snow steps), `game-fleet.js` (its material for the lamp light), `game-progress.js` (the two settings go with the account), `index.html`, `tests/light.test.cjs` (new), `tests/weather.test.cjs`.
- **Online:** nothing new is sent; every player has their own setting. Other players' cars get lights when they drive.
- **Checked:** `node --test` (the new light tests: Oslo's clock, the sun's height on midsummer and on 3 December, sunrise and sunset, the moon's phase and the 2024 eclipse, the light weights, the snow model, the window and lamp lists; the weather test: snow no longer shortens the view to a few hundred metres). In the headless browser (screenshots): noon unchanged; dusk at 15:24 with the lamps coming on; 22:00 at street level near home (lamp pools on the pavement and grass, lit windows); 22:00 from 300 m above the city with clouds and with a clear sky (stars), compared with the owner's photo; full snow at street level and from above; heavy snow falling; the flat at night (warm and bright inside). Draw calls and triangles at home and in the high view are the same by day as on `main` (2291 / 1.89 M, 2657 / 2.89 M); at night the lights add 3–4 draws of points (414,000 points on foot, 759,000 flying).
- **Not checked:** the frame rate on the owner's PC (the headless browser draws in software); a DualShock 4 in the pause menu (D-pad ↑, L2); the catacomb at night (it keeps its own light; the code skips it); two players online at night; snow on parked cars' roofs and on benches was not looked at up close (they get the same patch as the ground). Not done: the outside seen through a window from a lit flat at night looks lighter than it should (one sky light for the whole scene); far buildings beyond 1.6 km get only a little snow on their roofs.
- **Status:** branch `feat/real-light-snow`, PR #203 (https://github.com/jonatsl/haarklous-online/pull/203), merged 3 Dec 2026 and live.

### 2026-12-03 · Tunnels under Oslo: the service tunnel under Storgata and a network under the centre (issue #188)
- **What:**
  - **The way in:** an open round hatch in the pavement outside the 7-Eleven in Storgata (OSM node 10911462668), with a collar, the lid standing open, a railing round it (a gap where the stair starts) and a small warning sign. Below: a round shaft of board-marked concrete with a steel stair in four flights (galvanised handrails, a work lamp on the wall), the old stone sewer arch with a grate at the foot, a red alarm box, cables up the wall.
  - **The long corridor (the owner's photo):** a concrete box with ceiling beams and haunches, a grating walkway down the middle, cable racks on the left wall (posts every metre, brackets with yellow and red end caps, black, red, grey and orange cables, the lime edge strip), on the right the black district-heating pipe, brown drain pipes with collars, the white pipe near the ceiling (now and then it comes down beside the walkway with an elbow); tube lamps and conduits on the ceiling; red numbers sprayed on the wall at each beam (254 a few metres south-west of the stair, counting up to the south-west); green signs every 30 m with the way and the distance to the nearest exit. The other way from the stair: the wide, darker room from the end of the video (racks along both walls, big sacks, round hatches in the ceiling).
  - **The network:** made from the real street graph of the Gamle Oslo patch with a fixed seed, so it is the same for everyone: about 7 km under the streets of the centre (Storgata, Torggata, Youngstorget, Møllergata, Hausmanns gate, Grønland, Grünerløkka, Markveien, Schous plass …), each tunnel piece named after the street over it. Junction rooms; stairs where the street climbs; darker older side tunnels with few lamps; an old brick sewer (vaulted, a gutter) under the streets by Akerselva; rooms off the tunnels: a district heating hall 4.4 m deeper down a stair, a pump room, a valve room, a transformer room, a break room, a graffiti hall, an old store room. It keeps 10 m and more from the metro tunnels and 60 m from the metro stations, and has at least 1.4 m of ground over every ceiling.
  - **11 more hatches** at street places (Youngstorget, Torggata, Brugata, Grønland, Hausmanns gate, Møllergata, Christian Krohgs gate, Schous plass, Markveien, Storgata by Jernbanetorget and by Nybrua): a closed lid in the pavement over a ladder shaft at the end of a short side passage. □ at the ladder climbs up and out; after that □ on that hatch in the street takes you down again. Until you have opened it from below it is locked.
  - **Its own map:** underground the map is blank and draws the tunnels you have seen (with line of sight; farther with lamps or your torch), coloured by kind, the rooms and streets named, found ways out marked green ↑, your arrow and other players who are underground too; north is up (an N on the big map, the minimap's rim has its N). Saved in the browser and in your account (`haarklous-underground-v1`, joined like the catacomb map).
  - **Where am I:** the HUD line says the street you are under (or the room) and which way you face (north, south-west …).
  - **A little fun:** twelve rubber ducks hidden in dead ends, the rooms, the sewer and the wide room (a counter in the map's heading, a badge for all twelve); valves (□) that let off a puff of steam with a hiss; the break room's radio (□ plays a little tune); the graffiti hall; rats that run off ahead of you in the darker tunnels; drips with an echo.
  - **Light:** the tube lamps' light is baked into the tunnel's vertices (no three.js lights; a few lamps flicker; the alarm box blinks), the dark tunnels are dark: L1 / Q is a head torch. Deep down the world above is not drawn (like the catacomb).
  - **Badges:** "Under the streets" (go down the hatch, 50 kr), "Twelve rubber ducks" (200 kr).
- **Why:** the owner's issue #188 with a photo and a video from the real tunnel under Storgata: "Implement those exact things that I provided you with, and also create extensive underground networks for Oslo in a similar fashion. But make it a little fun. It should be a separate map that you build as you discover. Make it possible to navigate: at least see the north direction in the minimap."
- **How it is built:** `underground-layout.js` (pure, Node-tested) turns the streets into chains between junctions, drops dual carriageways, crossings, too-sharp arms and what is near the metro, thins side streets with the seed, keeps the network joined to Storgata, cuts it into straight pieces (≤ 8 m) and polygon hubs, and gives the heights, the stair, the lamps, the walk floors and solids. `game-underground.js` builds the geometry in 40 m chunks when you come near (one a frame), shows them only when you are down there and throws far ones away.
- **Where:** `underground-layout.js`, `game-underground.js` (new), `tools/fetch-underground.py` and `assets/osm/underground-osm-2026-12-03.json` (the 7-Eleven, manholes and squares from OpenStreetMap), `game-main.js` (small wiring: the catacomb's tick now handles both places, the ladder climb mode `hatch`), `game-progress.js`, `game-badges.js`, `index.html` (scripts, controls), `tests/underground.test.cjs` (new), `tests/badges.test.cjs`.
- **Controls added:** L1 / Q head torch in the tunnels (□ too, where it is dark); □ at a ladder, a valve, the radio, an opened hatch. Shown on the start and pause screens.
- **Not changed:** the Worker; no vehicles.
- **Checked:**
  - `node --test tests/underground.test.cjs`: the network is the same on every build, every way out reaches every other, the tunnels lie under streets with 1.2 m or more of ground over every ceiling, 10 m or more from the metro, the hatch is next to the 7-Eleven, and the game's walk code takes you from the pavement down all four flights to the corridor floor (walls and the railing hold).
  - Screenshots in headless Chrome compared with the owner's photo and video: the hatch with its lid, railing and sign; the corridor (walkway, racks, pipes, red numbers); the shaft and stair; the wide room with sacks and ceiling hatches; the map drawn as you go, with N and the scale.
  - Not checked here: frames per second on a real PC (headless Chrome is too slow to judge), two players online together, the ladder climb by hand with a controller.
- **Status:** PR #202 (https://github.com/jonatsl/haarklous-online/pull/202, branch `feat/underground`), merged 3 Dec 2026 and live. A polish round followed (see the entry above).

### 2026-12-03 · Sleep in a bed: your spawn point (issue #185)
- **What:** like in Minecraft, a bed you may sleep in becomes your spawn point.
  - **Which beds:** the bed in your own flat (Haarklous plass 17A), the beds in a flat you own ("Flats you can buy"), and the three beds in Rathkes gate flat 501 (its door is open to everybody, so its beds are too). In somebody else's flat (or one for sale) the prompt says it is not your bed.
  - **Use:** stand beside the bed (within 0.9 m of it, on its floor, with no wall between) and look at it: "□ Sleep here – set spawn point". The screen fades, "You slept", and a notice says where your spawn point is now. The time of day does not change.
  - **From then on:** you start the game in the bed (beside it, where you stood), and you wake up there after being shot in a mission (the hostage rescue, or an Arsenalet mission that is lost while you are down). Without a bed the game works as before (start by the street door of 17A; a lost Arsenalet mission puts you at its door; after the hostage rescue you stay where you are).
  - **Reset:** □ at the same bed again ("Your spawn point · □ Reset it").
  - **Map:** a 🛏 marker on the map and the minimap (its label when you zoom in).
  - **Sold the flat:** the next time the game would use that bed, it forgets it, says so, and you start by 17A again.
- **Why:** issue #185 (from Henrik): "click on beds to change spawn point similarly to Minecraft".
- **Decisions:** no pause-menu button (another builder is reworking the menus; the same bed resets it). A flat's bed only counts as yours when you are logged in and the server's list of flats says it is yours; while that is not known yet, the bed is neither used nor forgotten (you start at 17A that time). There is no general "knocked out in the street" in the game, so only the missions' knock-outs wake you in your bed; the arena, paintball and prop hunt keep their own respawns. Falling out of the world was not changed.
- **Where:** `game-beds.js` (new: the beds, the rules, the fade), `game-homes.js` (`bedsOf`), `game-main.js` (`beds`, `bedPrompt`, `wakeInBed`, the start, the map marker), `game-arsenal-ops.js` (a lost mission while down wakes you in your bed), `case-game.js` (`onFinish` says if you were down), `game-progress.js` (the key `haarklous-spawn-v1` is part of the account progress), `index.html` (the script and the controls), `tests/beds.test.cjs`.
- **Checked:** `node --test tests/beds.test.cjs` (the fallback rules, set / reset, the bed prompt's distance and direction, the saved text, the progress key). In the browser: beside the 17A bed the prompt shows; □ fades to "You slept" and saves the spawn; the prompt then says "Your spawn point"; the 🛏 is on the map; the prompt shows at the Rathkes gate 501 double bed; no prompt from the hall behind the wall the 17A bed stands against (it did show there before the wall check was added); a wake from far away puts you beside the bed; a new start of the game (same browser profile) starts beside the bed; □ at the bed again resets it.
- **Not checked:** a real knock-out in the hostage rescue or an Arsenalet mission (the wake itself was checked); a bed in a bought flat with a real account online (the rules for it are Node-tested).
- **Status:** PR #201 (https://github.com/jonatsl/haarklous-online/pull/201, branch `fix/issues-181-182-185`), merged 3 Dec 2026 and live.

### 2026-12-03 · Camouflage covers the whole body (issue #182)
- **What:** the camouflage clothes from Arsenalet now cover the whole figure: jacket and sleeves, trousers, gloves, the neck and a balaclava over the head and face. Only a band round the eyes, the eyes and the boots stay as they are. The vest is still worn over the suit; the separate hood is gone (the balaclava does its work).
  - **Team deathmatch:** the team clothes (Green = woodland, Sand = desert) are the same whole suit.
  - **Who:** other players in the arena who wear camouflage, and the arena's bots. When a player leaves the arena or takes the camouflage off, their own clothes come back.
- **Why:** the owner's issue #182: with only a vest and a hood the arms, legs and face stayed in the player's own colours, so a player in the right pattern was easy to see in the plants.
- **Where:** `game-avatars.js` (`wear(material)` on every figure: the suit material on all jacket, trouser, skin and hair parts; the eye band), `game-arsenal.js` (`dress` / `undress` use it).
- **Not changed:** your own first-person view in the arena shows only the weapon (no arms are drawn there), so there is nothing to dress. The mission people (guards, police, robbers, dealers) do not wear camouflage.
- **Checked:** the game starts without errors (load check). Screenshots of a team deathmatch bot standing in the pine wood, before and after: before, teal sleeves, dark trousers and a bare face; after, the whole figure in the woodland pattern, close up the eye opening shows.
- **Not checked:** a real second player online wearing it (the same `dress` code runs for remote players as for bots).
- **Status:** PR #201 (https://github.com/jonatsl/haarklous-online/pull/201, branch `fix/issues-181-182-185`), merged 3 Dec 2026 and live.

### 2026-12-03 · No enemies on the map in shooting games and prop hunt (issue #181)
- **What:** while you play a game against other players, the minimap and the big map no longer show your enemies (no arrow, no name).
  - **Gun game and free for all:** everybody else in the game is hidden.
  - **Team deathmatch (the arena) and paintball:** the other team is hidden; your team mates stay on the map.
  - **Prop hunt:** hunters no longer see hiders (as before) and hiders no longer see hunters. Hiders now see the other hiders (team mates), and hunters see the other hunters.
  - **Outside a game** the map is as before. Players who are not in your game are shown as before (prop hunt's hiders stay hidden from people outside the game, as before).
- **Why:** the owner's issue #181: the minimap must not show where your enemies are.
- **Where:** `game-map.js` (`hiddenOnMap`, pure), `game-main.js` (`mapSide`: which game, game id and team each player is in; `lobbyArrows` uses both), `tests/map.test.cjs`.
- **Checked:** `node --test tests/map.test.cjs` (the rule for every mode: who is hidden for whom). The game starts without errors (load check) and `mapSide()` gives your side in an arena game.
- **Not checked:** two real players online in one game (the hiding of a real remote player's arrow was not seen on screen).
- **Status:** PR #201 (https://github.com/jonatsl/haarklous-online/pull/201, branch `fix/issues-181-182-185`), merged 3 Dec 2026 and live.

### 2026-11-24 · Doors open again, and a jump no longer goes through a closed door
- **What was wrong:**
  - **No door in a building opened with □** (flat doors, street doors, the doors of the library, Rathkes gate and the police house). The skydiving update (issue #165, 23 Nov) added a second function called `toggleDoor`, for the jump plane's door, to `game-main.js`. Two functions of one name in the same place: the later one silently replaces the earlier one. So □ at a door opened or closed the jump plane's door (and showed its notice) instead.
  - **A jump could take you through a closed door.** When a jump is stopped by something, the game looks for a ledge to pull you up onto or a low fence to vault (`climbAt`). It looked at the landing spot and at one point half way, and a door leaf (2–6 cm) is thinner than the gap between those two looks. So jumping against a closed door pulled you through it to the floor on the other side. The same held for any thin, tall solid (a pane of glass, a thin wall).
- **Fix:** the plane's door function is now `toggleJumpDoor`; `climbAt` checks the whole way over at that height (`freeWay`, a look every half body radius).
- **Where:** `game-main.js`, `walk-collision.js`, `tests/main-names.test.cjs` (new: no function is declared twice in game-main.js), `tests/jumping.test.cjs` (new: a jump never goes through a thin, tall solid; a 1.1 m fence is still got over).
- **Checked:** `node --test` (396 pass; both new tests fail on the old code). In the browser: the flat's entrance and bathroom doors, a flat door in the stairwell and the street door open with □ and can be walked through. Before the second fix, held jumps went through 4 of the first 30 closed doors tried (the flat's entrance door, a street door, the two Rathkes gates); after it, the same four did not let me through.
- **Status:** merged with PR #180 (https://github.com/jonatsl/haarklous-online/pull/180) on 3 Dec 2026. Live since 3 Dec 2026 (deployed from the branch, Worker version 550977b2).

### 2026-11-24 · The feed: posts and pictures for your friends (issue #184)
- **What:** a new panel, **Feed**, opened from the pause menu (the button, R3, or O; O also opens it straight from the game).
  - **Write:** a text of up to 280 characters, typed with the keyboard, or with the controller's on-screen keyboard (✕ on "Write").
  - **A picture:** "Photo from your album" takes the photos you have taken with the camera in the game, newest first (each press takes the next one; after the oldest: no picture). "Picture from this device" opens the device's file chooser. The picture is made a JPEG of at most 960 pixels on its long side before it is sent.
  - **Who sees it:** you, and the players who are your friends in the game (the Friends list) when they look. A player who is no longer your friend no longer sees your posts. Nobody else can fetch a post or its picture.
  - **Reading:** your own and your friends' posts together, newest first, 15 at a time ("Older posts"). ♡ likes a post; Delete (press twice) removes your own.
  - **News:** when a friend posts while you play, a toast says so and the Feed button shows a red number.
- **Why:** the user's issue #184: a social media place where you can write posts and post images, shared with the friends you have in the game.
- **Limits (to keep it small and free to run):** 280 characters; a picture of at most 300 kB after shrinking; 40 posts a day and the newest 200 posts kept for each player; one picture a post; no comments.
- **Where:** `cloud/src/feed-rules.js` (the rules, on the Friends object's own database, beside its `users` and `friends` tables), `cloud/src/friends.js` (`handleFeed`, `feedFetch`, the `post` toast), `cloud/src/index.js` (the `/api/feed` routes), `game-feed.js` (the panel), `game-friends.js` (the keyboard takes a longer text and a post's capitals; the toast), `game-main.js`, `index.html`, `tests/feed.test.cjs`.
- **Simulated / not real:** nothing is checked for what people write or post: it is a place for friends, and only friends see it.
- **Checked:** `node --test` (394 pass; 4 new: who sees a post and its picture, what a post may be, likes and deleting, the panel's rows and the keyboard). The panel was opened once in the browser with made-up posts. After the deploy the live `/api/feed` answers "Not logged in" without an account.
- **Not checked:** a real post from a logged-in account on the live site (I have no account to log in with): the first real post is the test. Two friends seeing each other's posts live.
- **Status:** merged with PR #180 (https://github.com/jonatsl/haarklous-online/pull/180) on 3 Dec 2026. Live since 24 Nov 2026 (deployed from the branch, Worker version bdd9bc7b).

### 2026-11-24 · Five in a car, four in the helicopter
- **What:** a friend's car now has a back seat for three (behind the driver, behind the front passenger, the middle), so five people ride in it. The helicopter has a bench behind the two front seats: four on board. □ beside the vehicle ("Ride along with …") gives you the next free seat: the front passenger's first, then the back seats; when all are taken the prompt says so. You see out from your own seat, the others see you sit there, and you get out on your own side of the car.
- **Which vehicles:** the hatchbacks and every parked car type with a back seat (small, hatchback, saloon, estate, SUV, the Volvo V70, the taxi). Vans, pickups and lorries keep their two front seats, the motorcycle its pillion, the planes are as they were (the Caravan has its jump seats).
- **Why:** the user asked for it: as many people as there normally would be in a car.
- **Where:** `cloud/src/index.js` (the lobby's seats: `SEATS` d, p, p2, p3, p4 – a server change, so it needs a deploy), `game-vehicles.js` / `game-fleet.js` / `game-aircraft.js` (`hips.p2…p4`, the helicopter's bench), `game-multiplayer.js` (`occupied(i)`), `game-main.js` (`PASSENGER_SEATS`, `freeSeat`, `player.seat`, the eye and the exit side of your seat).
- **Checked:** `node --test` (390 pass). Not looked at in the browser (the user asked for less checking): whether a head touches the roof or the rear window in the lower cars, and the view from the helicopter's bench.
- **Status:** merged with PR #180 (https://github.com/jonatsl/haarklous-online/pull/180) on 3 Dec 2026. Live since 24 Nov 2026 (deployed from the branch, Worker version bdd9bc7b).

### 2026-11-24 · The Arsenalet missions can be played together
- **What:**
  - The player who starts a mission at the board in Arsenalet **leads** it. The others in the same lobby get a notice ("… started “Bank robbery”. Join at the mission board in Arsenalet.") and find it first in the board's list: **JOIN name: mission**. Joining works at any time while the mission runs. The board also has **LEAVE** when you are on a mission (the leader leaving ends it for everybody).
  - Everybody on the mission sees the same people (guards, police, robbers, staff, customers, dealers), the same transport and road blocks, the same objective, timer, bags and police attention, hears the same alarms and sees the others' shots. Everybody's shots count. The people in the mission shoot at whoever of you they see; the police who come split between you.
  - Any of you can press the mission's buttons: start the drill, take a bag, set a charge, hand over the goods, arrest. One of you at the garage is enough to get away. The pay goes to everybody, the full amount each.
  - **Down:** a player who is shot with friends on the mission lies down and cannot move or shoot. A friend beside them helps them up with □ (back at 60), or they get up alone after 30 seconds (at 35). If all of you are down at the same time the mission is lost. Alone, a shot player has lost at once, as before.
  - The friends on your mission are named under the objective, with "(down)". They hold their weapon.
  - The old hostage rescue stays a one-player mission.
- **Why:** the user asked for it after the weapons update ("make the missions you just added possible to do in multiplayer"). The issue's own words were missions "one can start" with friends.
- **How it works:** the leader's computer runs the mission (people, transport, script) and sends it in its own lobby state, `st.op`, ten times a second; the members' computers draw it and send back what they did, in their `st.op`. Damage and shots are running totals, so a lost message loses nothing. No change to the lobby server (the Worker only relays `st`). The largest state seen was about 1 000 characters (the server's limit is 16 000).
- **Decisions made here:** together means on the same side (no robbers against police between players yet); no hits between players; the pay is not shared out but given whole to each; the mission follows its leader (if the leader's game is closed or in a hidden browser tab, the people stop and after four seconds the mission ends for the others).
- **Where:** `game-arsenal-ops.js` (leader and member, `muster`, `intake`, `pack`, `apply`, `follow`, `join`, down and help), `game-arsenal.js` (the board's JOIN / LEAVE, the HUD lines, friends' weapons), `game-main.js` (`arsenal.ctx.mates` and `stance`, `s.op`), `index.html`, `style.css`, `tests/missions-together.test.cjs`.
- **Checked:** `node --test` (390 pass; 7 new, with two or three mission instances wired together like the lobby wires them: the bank from joining to the pay-out for both, down / helped up / up alone / all down, the money transport with a member's shots, charges and bags, the road blocks, dealing and arresting by a member, the leader or a member leaving). In the browser, two game tabs in one lobby on a local lobby server (`wrangler dev`, never the live one), simulated controller: the notice and the JOIN line on the board, the bank robbery from joining to +4 500 kr (the member is shot at and goes down, the member shoots the three guards with the controller, starts the drill, the police come and split between the two, both take bags, the member reaches the garage), "Everybody is down" when both were shot, helping the friend up with □, and the money transport stopped by the member standing in its road (the guards get out on both computers).
- **Not checked:** more than two players in the browser (three in Node); two real people on two computers over the internet; a real controller; dealing and the police sides together in the browser (Node only).
- **Status:** merged with PR #180 (https://github.com/jonatsl/haarklous-online/pull/180) on 3 Dec 2026 with the weapons update. Live since 24 Nov 2026 (deployed from the branch, Worker version bdd9bc7b).

### 2026-11-24 · Weapons, missions and the arena (issue #179)
- **What:**
  - **Arsenalet:** a low concrete building beside Johan Svendsens gate, on the level corner below Torshovparken (local x −312…−288, s 178…190; the door on the north side, toward the footway and the arena). Inside: all 18 weapons on a board with their names, a counter (□: the weapon menu with calibre, magazine, kind of fire, muzzle speed, reload time and four bars; ✕ takes it as your main weapon or your pistol; the knife is always with you), the camouflage rail (□: seven sets of clothes) and the mission board (□). The weapons are lent: they cost nothing. Your choice is kept in this browser (`haarklous-arsenal-v1`).
  - **Weapons:** Glock 17, Colt M1911, Desert Eagle, S&W Model 29; H&K MP5, Uzi, FN P90; Remington 870, Benelli M4; AK-47, M4A1, HK416, AG-3; FN Minimi; Remington 700, Barrett M82; a crossbow; a combat knife. Real: calibre, magazine size, rate of fire, muzzle speed, automatic or one shot a pull, eight pellets a shell. Easy: a body has 100 and gets it back when nobody has hit it for five seconds; little recoil that settles by itself; an empty magazine reloads itself; the shot goes where the sights are (damage falls with the distance, no bullet drop); with a controller a shot that is almost on somebody goes on them. R2 fires, L2 aims (the scoped rifles zoom 4–5×), □ reloads when there is nothing to use, △ changes weapon (mouse: left, right, wheel; R reloads).
  - **Missions** (one player at first; together since the entry above; the people in them are the leader's computer's): bank robbery / bank alarm, money transport / convoy escort, dealing / narcotics patrol, and the old hostage rescue started from the board. Pay goes to the wallet. Shot or caught: the mission is over and you stand outside Arsenalet again.
  - **Torshov Sparebank:** a 14 × 9 m room cut into the brick building on Sandakerveien (building 758, wall 9) like the grocery shops: glass front, counter, vault.
  - **The arena:** the grass slope south of the music pavilion (local x −380…−308, s 118…166), fenced, the gate in the south side. Six zones of plants, each with the camouflage that suits it; trunks, rocks, logs, bales, crates and sandbags stop shots, bushes, grass and reeds only hide you. Inside the fence your weapons are live: 12 steel targets fall when hit. Stand in the yellow ring inside the gate to choose (←→ game, ↑↓ bots 0–7, hold ✕): gun game (12 weapons, the last kill with the knife), free for all (first to 15), team deathmatch (Green against Sand, first to 25); 8 minutes at most. Alone there is always at least one bot. Walking out through the gate leaves the game. Winning pays 150 kr + 20 a kill.
  - **Camouflage:** the bots notice you later in clothes that match the plants round you, later still crouching, lying or still (a ghillie suit lying in the grass: under a third of the distance). Other players see your clothes; in team deathmatch the teams wear green and sand.
- **Why:** the user's issue #179 (a friend's wish, and the user's comment): a building with a big arsenal of realistic weapons that are easy to control; missions with them – bank heists, hostage rescue, armoured money transports, dealing without being caught – as police or robber; a PvP arena with different vegetation and camouflage clothes; a gun game. Decisions made here: weapons only in the arena and in missions (the user's first rule for this game was a peaceful world with the pistol only in the mission); the weapons are free; missions are single-player for now; the bank and the arena stand in the old square near Torshov, at places found free of buildings, car roads and the other places.
- **Where:** `game-weapons.js` (the weapons, damage, spread, `Gun`, `rayFigure`, camouflage, the arena's rules `Arena`, `buildGun`), `game-arsenal.js` (the building, the arena, the bank, the weapon in your hands, HUD and menus), `game-arsenal-ops.js` (the missions and their people), `arsenal-data.js` (made by `tools/make-arsenal.cjs`), `game-main.js` (hooks), `index.html`, `style.css`, `tests/weapons.test.cjs`.
- **Simulated / not real:** Torshov Sparebank is made up (no bank is there); Arsenalet and the arena stand in Torshovparken, where there is grass. The weapon models are a few boxes and tubes each in the real length. Damage numbers are a game's. No bullet drop, no penetration.
- **Checked:** `node --test` (383 pass; 9 new: the weapon list, damage, the gun, a shot against a body, camouflage, the arena data, gun game with two computers wired together to the knife kill and the win, a team deathmatch alone against bots for a minute). In the browser (simulated controller, offline): the building and the weapon wall, the three menus, the arena's ring and a gun game against three bots (a kill at 36 m, the next weapon, the HUD, the bots' avatars), the bank robbery from the door to the pay-out (guards, drill, six police, three bags, the garage: +4 500 kr), the money transport (the convoy drives the streets, stops when you stand in its way, six guards get out, both trucks blown and emptied: +4 800 kr), a hand-over, the chase and being caught, an arrest, and the start of the four police missions. About 31–39 fps in the arena in the browser pane (50 at the building).
- **Not checked:** two real players in the arena online (the rules are tested with two instances in Node; the wire is the players' own `st.ar`, no Worker change); a real controller; the sound by ear; the police sides of the bank and the convoy beyond their start; the dealers' flight.
- **Status:** branch `feat/weapons-missions`, PR #180 (https://github.com/jonatsl/haarklous-online/pull/180), merged 3 Dec 2026. Live since 24 Nov 2026: first deployed from the branch at the user's request (Worker version 3e4b5888; the live page is this branch's build byte for byte), so the live site was ahead of `main` until the merge.

### 2026-11-24 · Rathkes gate flat 501: tile colour, plants and bathroom floor like the photos (issue #177)
- **What:**
  - **TV bench tiles:** dark glossy oxblood like the owner's close-up photo: every tile nearly the same shade (at most ±3 % apart, no light/dark chequer), 3 mm darker grout lines on 10 cm tiles, a faint lighter edge on each tile, a soft gloss (roughness 0.25, no metal).
  - **Plants:** one helper builds every plant in the flat (`plant()`): a pot with soil, stems rising from it and bending outward, and at the end of each stem a leaf with a real outline – a heart-shaped monstera leaf with cut slits, tilted outward and drooping a little, sizes varied. The variegated monstera on the left speaker (big leaves, green with cream patches, black pot), the small monsteras on the shelf section (white pot) and by the receiver, the floor plant by the TV corner and the one on the hall trolley; the trailing plant on the top shelf: strands over the shelf edge hanging down with small round marbled leaves along them; three tiny succulents as rosettes. Every plant is the same each time (seeded).
  - **Bathroom floor:** blue-grey vinyl, matte, clearly darker than the white wall boards; the dark green bath mat (0.9 × 0.5 m, fluffy, a little raised) in the middle of the floor between the vanity and the washing machine.
- **Why:** the user's issue #177: the tiles came out bright red and chequered, the plants were loose flat leaf shapes, the bathroom floor was pale blue. The cause of the light colours: the flat is lit by the sky light and the bright daylight environment map (reflections and soft light from a light-blue sky) as well as its lamp, so dark, glossy and bluish surfaces were washed out (the tiles' strong per-tile variation made the chequer). The tiles and the vinyl now take less of the environment map, and their colours are measured against the photos.
- **Where:** `game-rathkes-501.js` (materials `tilesRed`, `vinyl`, `bathMat`, the leaf texture and `leafM`; `rod`, `leafOutline`, `leaf`, `plant`; the `speaker`, `plant`, `trolley` and `wallUnit` kinds use `plant()`; the mat), `rathkes-501-data.js` (the mat 0.9 × 0.5 m).
- **Checked:** `node --test` (all pass). Headless screenshots side by side with the photos; measured colours (sRGB, average over a patch): bench front tiles photo #542420–#572a23, game #572724 (was #773e3a); bathroom floor photo #515657–#5a5d5e (a darker, warmer photo; the issue's target #6f8496–#7d90a0), game #768a99 (was #ced7df); bath mat photo #181f1d, issue target #2f4a40, game #274638. The flat has about 4,700 more triangles (36.5 k) and two more draw calls.
- **Not perfect:** the monsteras are fuller and more even than the real ones; the trailing plant's strands are straighter and thinner than the real plant; the tiles look a little redder than the photo in some light, and their top shows the room's bluish reflections.
- **Status:** PR #178 (https://github.com/jonatsl/haarklous-online/pull/178); live once merged.
### 2026-11-23 · More climbing gyms at their real places (issue #168)
- **Gyms found** (the gyms' own pages: klatreverket.no, kolsaas.no for Vulkan, brakbuldring.no; OpenStreetMap: Nominatim and the OSM API, `sport=climbing`; the Overpass servers were down that day):
  - **Klatreverket Løkka**, Thorvald Meyers gate 9 (building OSM way 69095529, "inngang fra elvesiden"): bouldering only, about 100 problems, two long walls of varying steepness, the mushroom with many angles, a short end wall (vertical, overhang, system wall), Grasshopper (tilting system wall), Moonwall 40°, Kilterboard, Kaosvegg, campus board, hangboards. Open. **Built.**
  - **Klatreverket Løren**, Peter Møllers vei 4 (Kanonhallen, way 64605833): bouldering and autobelays; an autobelay room with more than ten lines (7.5 m, some for children), two big bouldering islands with training walls on top (Moonwall 40°, Kilter, Tension Board 2), 8 m from floor to ceiling. Open. **Built.**
  - **Vulkan klatresenter**, Vulkan 13 (Vulkan flerbrukshall, way 112306686; run by Kolsås klatreklubb): top rope and lead, 10 m beginner walls (mostly vertical), walls up to 14.5 m at 5–30°, three bouldering rooms; the brattkort is needed to belay. Open. **Built.**
  - **Brak Buldring**, Østerdalsgata 7A (way 111654034, opened 2026): bouldering on three floors (1500 m²), lower walls on the 2nd floor, steep walls and a large overhang on the 3rd, a Quantum Board and a Tension Board, problems graded 1–9, café / bar. Open. **Built.**
  - **Klatreverket Bryn**, Brynsveien 3: open, but outside the map (local x 1900, s 2912: east of the Gamle Oslo patch and south of Økern). **Left out.**
  - Outside the map too: Oslo Klatresenter (Skullerud) and Athletica Blindern. No gym in the map area was found closed; no others were found.
- **What:**
  - Each gym is a room cut into its real building (like the shops and the police station), with a front wall, glass doors that open by themselves, the gym's sign and opening hours, a slab down to the street, and the building's own walls and roof above it. The roofs are at Kartverket's real height, so the walls fit (Vulkan's high walls are 13.7 m: the roof over the room is about 14.3 m above its floor in the game).
  - Inside: the reception (the real day-ticket prices: Klatreverket 155 / 175 kr, Vulkan 130 / 155 kr, Brak 160 / 170 kr), the walls and boards above, crash mats with sloped edges, ropes and quickdraws at Vulkan (Siri belays you), autobelays with gates at Løren, stairs up to Løren's island tops and to Brak's 2nd and 3rd floors, Brak's café and bar.
  - The same climbing as at Torshov: the same controls, grades (Brak's own 1–9), and routes from the same generator with each gym's own seed, so everyone in a lobby has the same holds.
  - A day ticket is for one gym and one day; the brattkort (the test at Torshov or Vulkan) is one for all gyms. Climbing ticks are kept per gym and saved with your account.
  - 🧗 on the map for every gym; the place name says which gym and which room you are in.
  - Klatreverket Torshov is unchanged (its tests pass as they were).
- **Why:** the user's issue #168: "you should put in new climbing gyms. Now there is one at Torshov. I believe there's a klatreverket a bit further down, Akerselva. Løkka. And then implement some more climbing gyms … Put them at real locations, if there are any more."
- **Where:** `tools/make-climbing.py gyms` → `climbing-gyms-data.js` (OSM rings and points, the room on each wall, Kartverket ground and roof); `game-climbing.js` (the shared parts made from Torshov's code: `Store`, `kit`, `buildFaces`, `buildHolds`, `buildMats`, `runtime`; `GYM_FACTS`, `hallSpec`, `prepareHalls`, `createHall`; `makeRoutes(seed, walls, opt)`); `game-main.js` (a list of gyms, the gym you are in or nearest, menus and prompts per gym); `game-progress.js` (merging every gym's ticks); `game-badges.js` (Top out at any gym); `index.html` (the controls text, the new data file); `tests/climbing-gyms.test.cjs`.
- **Checked:** `node --test` (all pass); the new test cuts the rooms into the real patches, builds each gym and walks (a flood fill in 0.5 m steps with the game's walk collision) from the street through the door to the reception and to the foot of every line on every floor, and back out; every route is climbed to the top by the test robot; the walls fit in the room and under the roof; tickets per gym and one brattkort. The built game starts with no errors; a short headless look inside Løkka, Vulkan, Løren and Brak.
- **Not perfect:** the rooms' layouts and most wall angles are the game's (the pages name the walls but give few numbers); Løkka's door is on the river side as its page says, but its exact place on that wall is a guess; Brak's storey heights are estimated from the roof height and its outdoor wall and sauna are not built; Vulkan's walls are 13.7 m, not 14.5 m (the room starts at the street level of its door). Climbing, the menus and the stairs were not played in the browser.
- **Status:** PR #176 (https://github.com/jonatsl/haarklous-online/pull/176); live once merged.
### 2026-11-23 · Rathkes gate flat 501: tiled TV bench, the wall system with the lava lamp, record wall, canvas print, mute the TV; the bathroom and its dehumidifier (issues #166, #167)
- **What:**
  - **TV corner:** a new TV bench of glossy oxblood tiles (about 10 cm, thin grout, each tile a little different): thick top, base and ends, open through the middle, a small tiled upright at the right end with two books in the compartment. The big TV (now 1.45 m wide) stands on it on its low, wide foot. A tall wooden speaker with a dark front at each end (the left one with the variegated monstera), the thin brass floor lamp with a bare globe bulb, the guitar in the corner by the wall system. The TV now stands straight against the hall wall, facing the sofa.
  - **The wall system (hylleseksjonen)** rebuilt from the owner's photos: two rows of rails, five uprights that lean out at the foot, four bays – the wall cabinet with two sliding patterned glass doors, the shelf with the red table lamp and books, the low desk with the receiver; the top shelf with a flat book and a trailing plant, the two-drawer unit with records on show and the **lava lamp standing free beside them** (silver base and cap, pink-red glow, about 40 cm, 6 cm of air to the shelf above; before it went through a shelf), the three-drawer chest with the record player; two mountain books and three succulents, a plant in a white pot and books, the low cabinet with a candle and a clock; the cabinet with wooden sliding doors and a woven-shade lamp, a ledge with two record covers, the lamp with the terracotta shade.
  - **Mute the TV:** hold □ / E at the TV or on the sofa mutes it (hold again: sound on); the picture keeps playing; a note says 🔇 TV muted / 🔊 TV sound on; shared with the others in the lobby like the TV itself.
  - **Record wall** (the kitchen side, the hall wall between the doorway and the kitchen, as in the photo): the owner's ten LP covers in a loose grid (one, one higher up, four, four), cut out of the owner's photo and straightened (not redrawn, nothing downloaded), each a thin cover a little off the wall, tipped forward at the top; a galvanised conduit along the top of the wall; under them the small black cabinet on thin legs with open compartments and a tambour door, the steel espresso machine and the grinder on top. (The issue says eleven covers; the photo and the issue's own grid have ten.)
  - **The canvas print above the living-room table** (the owner's photo, shown as it is: straightened from the photo, its real proportions 1.48 : 1, nothing cropped or retouched): 0.9 × 0.61 m on the street wall over the sofa, centred on the table (the table stands free in the room, so the wall over the sofa is the one above it); the picture wraps round its edges like a stretched canvas.
  - **Bathroom** (issue #167, from the owner's two photos): white wall boards with an oak trim under the ceiling, blue-grey vinyl floor, an oak vanity with a white basin and an oak mirror cabinet with a lit edge, a towel ladder against the far wall, the rounded glass corner shower cabin, the toilet with a black seat (lid up), a roll stand and a brush, the washing machine by the door with the dehumidifier and two woven baskets on it, a dark green mat, the egg-shaped ceiling lamp.
  - **The dehumidifier:** □ on it turns it on and off (a small light on its top); on, it hums – a steady low mains hum with a soft fan noise and a very slow slight wobble – clear in the bathroom, about a third of that (muffled a little) everywhere else in the flat, nothing on the stair or outside; quieter than the TV and the record player. Shared with the others in the lobby like the lava lamp. In the pause menu the flat's record, TV and dehumidifier go quiet.
- **Why:** the user's issue #166 ("get a new TV bench in, which is tiled, and fix the shelf section with the lava lamp – right now the lava lamp goes through the shelf. Make it possible to mute the television … the records above the jalousie cabinet … the picture above our living room table, exactly like it is, 1-to-1") and issue #167 ("implement the dehumidifier on top of the washing machine … it has to hum and you have to be able to hear it in the whole apartment. Kind of annoying, but still bearable"), with the owner's photos.
- **Where:** `rathkes-501-data.js` (the TV corner, the record wall, the print, the bathroom), `game-rathkes-501.js` (pure `wallUnitLayout(f)`; the kinds `wallUnit`, `tvBench`, `tv`, `speaker`, `globeLamp`, `coffeeCabinet`, `records`, `canvasPrint`; the bathroom; materials for the tiles, wall boards, vinyl, the covers and the print), `game-rathkes-living.js` (record player and lava lamp placed from the layout, TV mute, the dehumidifier's light, switch and hum, `humHearing`, `mute()` for the pause menu), `game-main.js` (one line: `living.mute()` while paused), `tools/make-rathkes-images.py` + `assets/rathkes/*.jpg` + `rathkes-501-images.js` (the covers and the print as data URLs, so the single-file game and the Worker have them), `index.html` (controls), `tests/rathkes501.test.cjs`.
- **Checked:** `node --test` (see the PR); three new tests: everything on the wall system stands on its own surface, inside its bay, and nothing sticks through anything (the lava lamp has air above it); the TV corner, the record wall and the bathroom keep clear of each other, the walls, the chimney breast and the bathroom door's swing; the hum is heard in the whole flat and not outside. Headless screenshots of the TV corner, the wall system, the record wall, the print and the bathroom.
- **Not perfect:** the plants are simple leaf shapes; the espresso machine and the grinder are simple boxes; the speakers' and lamps' lighting is the room's usual light (the lamps glow, they do not light the room). The hum was not listened to (headless browser).
- **Status:** PR #175 (https://github.com/jonatsl/haarklous-online/pull/175); live once merged.

### 2026-11-23 · Kiwi Storgata is now Kniwi Storgata (issue #173)
- **What:** the shop in Storgata is called Kniwi Storgata 33 in the game, and its sign says KNIWI. The map label, the regulars' lines, the badge text and the controls text say Kniwi too. The other Kiwi shop (Torshov) keeps its name.
- **Why:** the owner's wish (23 Nov 2026): "Rename Kiwi Storgata ... KNIWI".
- **Where:** `game-shops.js` (the shop's `name` and `brand`; its id stays `kiwi-storgata`, so saved progress is untouched), `game-storgata.js`, `game-main.js`, `game-badges.js`, `index.html`.
- **Status:** PR #174; live once merged.
### 2026-11-23 · Akerselva – turvei: a proper path along the river (issue #147)
- **What was there before:** along Akerselva the OSM footways and cycleways were only painted on the ground texture: no surface of their own, so they followed the raw 4 / 8 m height grid (bumpy, tilted across, sometimes down the bank), with trees, lamps and bushes standing on them; under the river's bridges a bike could not pass (a deck was the ground for vehicles wherever you were under it, and its railings stopped you).
- **What:**
  - **The route** (`tools/make-river-path.cjs` → `river-path-data.js`): a shortest path over the OSM ways near the river (cycleways cost least, footways that allow bikes a little more, sidewalks and streets much more, far from the river more again; steps and tunnels left out), inside the walkable world, from where the game's river starts (Bjølsen) to Vaterland (by Brugata, 140 m above the culvert): 5.2 km, of it 3.8 km band, 1.0 km along street sidewalks and 0.3 km on the river's bridge decks. The game's straight bridge decks are the way over the river (OSM's curved bridge lines are not); under a bridge the route only goes where there is room for 2.4 m of headroom over a band at least 0.5 m over the water, else over the bridge or round its end. Corners are rounded, the line kept 2.5 m from the water's edge.
  - **The band** (`road-surface.js`, `river-path.js`): a third kind of chain in the one ground surface (no second ground, nothing coplanar): 3 m wide, no kerb, no traffic, flat across; its line follows the ground the streets make, smoothed like a street's, no steeper than 10 % (a cutting at the top of a slope, an embankment at its foot), at least 0.5 m over the water near the river, dipping under a bridge with 6 % ramps, bending to meet every street it crosses and ending at a bridge deck's own height. On the band the car streets keep their say only on their own carriageway and pavement; where it crosses one it takes the street's level (a kerb cut through the pavement). Drawn light asphalt or warm gravel (OSM `surface`), so its edge shows on the grass.
  - **Bridges** (`game-kayak.js`): the Akerselva decks are laid out on the ground without the path (`RoadSurface.heightBase`), so a deck never ends in the band's cutting; `groundAt(x, z, y)` gives a vehicle the deck only when it is near the deck's height, and the vehicles' worlds have the decks as floors of their own (as walking has since issue #64): a bike rides on under a bridge.
  - **Lamps and benches** (`surroundings.js`): 131 lamps (every 30 m, on the side away from the water; two instanced meshes) and 8 benches (merged), all solid; the trees, bushes and street lamps that stood on the band are left out.
  - **Map** (`game-map.js`): an orange line with a light edge and the name "Akerselva – turvei" along it, on the big map and in the minimap, and a line in the legend.
- **Why:** the user's issue #147: "Få en ordentlig gangsti langs elva, så man kan sykle på og gå langs."
- **Where:** `tools/make-river-path.cjs` (new; downloads once into `assets/osm/akerselva-paths-osm.json.gz`), `river-path-data.js` (new), `river-path.js` (new), `road-surface.js`, `city-textures.js` (ground shader), `surroundings.js`, `game-kayak.js`, `game-main.js`, `game-map.js`, `style.css`, `index.html`, `README.md`, `tests/river-path.test.cjs` (new).
- **Which real ways:** mostly the cycleways along the river (OSM 3236544 Bentsebrua–Myra, 532768341 and 3236543 by Nedre Foss and Sagene, 4826561 and 118142434 by Sagene, 70054775 / 553639426 / 511229550 Rigmor Luihns vei by Grünerløkka) and the footways that allow bikes (186935260, 511229549 (gravel), 3236546, 1299263393, 1136218955 / 1136218954 down to Vaterland); the full list is `RIVER_PATH.ways`.
- **Where it leaves the real path, and why:** between Bjølsen and Myra the riverside path runs outside the walkable world (the old ±760 m square ends at x −760 m and the Myrens patch starts at s −136 m) and the high footbridge at the Bjølsen falls lands on a slope, so the route goes east along Sandakerveien's sidewalk for about 600 m; at Treschows gate, Bentsebrugata, Marcus Thranes gate, Sannergata and Hausmanns bru it uses the street's sidewalk or crossing where the path under the bridge has too little room or meets a street too steeply; at Torggata and Storgata (with the tram bridge beside it) it goes under the bridges.
- **Checked:** `node --test` (349 pass); `tests/river-path.test.cjs` follows the whole route at 1 m steps on the game's ground: unbroken and on drawn, walkable ground, the band at least 1 m from the water and above it, steps at most 20 cm, grades at most 12 %, flat across within 6 % (bends), no tree, lamp, bench, bush, building or bridge railing at handlebar height, at least 2.2 m headroom under the bridges; the places worse than that are listed in the test (`KNOWN`, it fails if one gets worse). A short headless look at three places on the band (the band, the lamps, no page errors).
- **Not perfect:** the places in `KNOWN`: the climb from the Bjølsen footbridge to Sandakerveien (27 %) and a turn there where the band lies beside itself, the slopes down from Bentsebrugata (21 %), Nedre Foss (25 %) and Sannergata's sidewalk ramp (55 %, the street's own ground), a steep service-road ramp by Grüners gate (34 %), the crossing of Hausmanns gate east of the bridge (50 %, the street dips toward the bridge there), and a few bends with a 7–16 % cross-fall. The detour between Bjølsen and Myra runs on a street sidewalk, not by the river. Not ridden in the browser (no bike run).
- **Status:** PR #172 (https://github.com/jonatsl/haarklous-online/pull/172); live once merged.

### 2026-11-23 · Kerbs are a small bump, not a jump (issue #169)
- **What:**
  - A kerb (12 cm), the 4 cm road edge or any other small step up to 35 cm is taken by the car's suspension: the body rises over about a tenth of a second, front first and then the rear, with a short thump (louder at speed) and a small dip of the view in first person.
  - The car never leaves the ground on a kerb: at most about 1 cm of hop at 90 km/h, and it rests on the pavement half a second after the rear wheels are up. Going down a kerb is a small dip.
  - The same for vans, lorries, police cars, taxis and parked cars you drive; motorcycles, bicycles and e-scooters feel it about a third more, still without flying.
  - Crests and ramps taken fast still lift the car off the ground as before; flat streets drive exactly as before.
- **Why:** the user: "fix this when I drive and hit the curb. The car bounces and jumps very much. It shouldn't be super smooth, but it shouldn't jump. It should be just a small, like a small bump." **Cause:** the car's height came from the ground under its front and rear. When the front point crossed the 12 cm kerb face, the ground under the car rose 6 cm in one frame, and the code took that as the ground moving up at 6 cm per frame (3.6 m/s at 60 fps) and gave the car that upward speed: it flew about 60 cm up at 60 fps (16 cm at 30 fps) at any speed, landed, and did it again for the rear.
- **Where:** `game-vehicles.js` (`Vehicle.settle`, `stepBetween`, `STEP_MAX`, `BUMP`, `bumpFeel` on the motorcycle), `game-rentals.js` (`bumpFeel` on bicycles and e-scooters), `tests/kerb-bump.test.cjs`.
- **Status:** PR #171 (https://github.com/jonatsl/haarklous-online/pull/171); live once merged. 360 Node tests pass. Not checked by playing (the user's instruction: build and deploy); the built game starts with no errors.
### 2026-11-23 · Skydiving: jump any time, see out of the plane, a jump door to open (issue #165)
- **What was there before:** in the jump seats you could only jump at the green light (the jump flight) or above 300 m (the Caravan); ✕ put you straight out of the door. The cabin's side walls were solid painted slabs, and the "windows" were thin glass strips stuck on the outside of them, so from the benches you saw only the white wall. The door opening was only 0.25 m wide (a slip in the old model) and had no door.
- **What:**
  - **Jump any time:** once the plane is in the air you may jump at any height, from both planes, as a rider and after handing the Caravan to the game's pilot (✕ in the cockpit in the air now hands over and takes you to the door). Below 300 m above the ground a notice says the parachute may not open in time (once per ride at the door, and again as you jump), but nothing stops you; a very low jump ends in a hard landing or a crash, and you get up as before. On the ground with the plane stopped, □ (or ✕ at the door) gets you off.
  - **See out:** the cabin walls are built round real openings with glass in them: four cabin windows on the left and six on the right, low enough to see the ground from the benches (0.14–0.58 m over the model origin; the eye in a seat is at 0.46 m), and a side window on each side of the cockpit. The jump flight uses the same Caravan model.
  - **The jump door:** a roll-up door, 1.2 × 1.27 m, on the left behind the wing (six slats that run up the wall and along under the roof, animated over about 1.4 s; one draw call). It is open while the plane stands on the ground for boarding and closed from take-off on, until a rider opens it. In the plane: ✕ / Space or □ / E takes you from your seat to the door (one press), □ / E opens or closes it, ✕ / Space jumps (with the door closed it says "Open the door first: □ / E"), ○ / C goes back to your seat. At the door you kneel and look out and down (free look). When the door is open you hear the wind (louder at the door and the faster the plane flies).
  - **Shared:** the door's last change is a lobby object (`skydoor0` the jump flight, `skydoor1` the Caravan: the time on the lobby clock and open or closed), so everyone in the lobby sees it open and close, riders hear it, players who join later get it, and anyone aboard may use it; the game's pilot never touches it. No Worker change.
  - **Green light:** still shown on the jump run (with a beep and a notice now) as the best moment; you may jump before and after it. When the plane lands with you still aboard, things work as before.
- **Why:** the user's issue #165: "make it possible to jump whenever you want from the plane when you go skydiving, and make it possible to see out of the plane, and have a door that you need to open on the side of the plane to jump out."
- **Where:** `game-skydive.js` (pure: `riderAction`, `tooLow` / `LOW_AGL`, `doorEncode` / `doorDecode` / `doorOpenNow`, `doorTrack` / `DOOR`), `game-aircraft.js` (`JumpPlane.build`: the side walls with openings and glass, the door slats `doorSlats`, cheat lines and belly stripe moved off the windows and the door; `setDoor(k)`, `doorEyeWorld()`, `doorZ`), `game-main.js` (`skyd.doors`, `updateDoors`, `applySkyDoor`, `toggleDoor`, `goToDoor`, `updateJumpseat`, `seatCamera` at the door, `jump`, `handOver(toDoor)`, `pilotHud`, AIR_HELP, `applyObj`), `game-audio.js` (`rush(level)`: the wind at the open door), `index.html` (Skydiving controls), `tests/skydive.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test` (344 pass); new tests for the rules (jump only at the open door in the air, getting off on the ground), the door state and its track, a 30 m exit (no NaN, lands), and the built Caravan (a ray from a bench eye goes out through a window and is stopped by the wall between two windows; the door slats move up under the roof). The built game starts with no errors (load check). Not played in the browser (the user asked to skip browser tests for this run).
- **Not perfect:** other players still see you on your bench while you are at the door (only your own view moves).
- **Status:** PR #170 (https://github.com/jonatsl/haarklous-online/pull/170); live once merged.

### 2026-11-23 · Metro: the underground stations can be found and entered (issue #143)
- **What was wrong** (found with a Node walk through a world built like the game's, from the street down to each platform; six underground stations have trains: Jernbanetorget, Grønland, Tøyen, Helsfyr, Løren, Carl Berners plass):
  - **Carl Berners plass:** the entrance pavilion stood 4.2 m under the street. The stations were planned on the raw terrain model, but the street you walk on is the road surface, which there is 4–6 m higher (Ring 2's cutting is in the terrain model). You could not see it, and the way in was a 4 m drop.
  - **Jernbanetorget:** the nearest OpenStreetMap entrance is inside the 6 m entrance building on the square, so the pavilion stood hidden inside that building's walls.
  - **Grønland:** the pavilion's door faced the front wall of a block 1 m away (no way in).
  - **Løren** (no entrance in OSM; the game places one): the corridor at the bottom turned back under the stair, and its floor edge was an invisible wall across the stair's last metres, so you could go down but not back up. Its pavilion also stood on the old square's ground, which cannot have a hole cut in it (the grass was drawn over the stair).
  - **Tøyen:** lines 1–4 towards the city stop on a third track that had no platform, so you could not get on or off them there.
  - **Everywhere:** the only sign was a 0.4 m T on a 3.6 m post by the pavilion, built only when you came within 260 m of the hall, and the map's T was drawn at the middle of the hall (underground), not at the entrance; a waypoint on it led you to a street over the platforms. Helsfyr was walkable but just as hard to find.
- **What:**
  - Each entrance now has a mast by the door: a 7.2 m pole with a lit cube (a white T in a blue ring on all four sides, Oslo's T-bane sign) and a name board, built at the start for all six, so you see it from far off. The pavilion has the name over the door and a T on each side of the roof. The T signs in the game are blue now (also on the map and the departures panel).
  - The pavilion stands on the street at its real height (the station is laid out again on the game's own ground, with the same hole).
  - The entrance is the nearest OSM entrance that is not inside a building; it moves out onto the street a few metres if it stands at a wall; the door must face open street; the stair only goes under a building once it is deep enough for your head; a corridor that has to go back the way the stair came first leaves the stair foot sideways and runs beside the stair; an entrance the game places itself keeps off the old square's ground.
  - A track between the two outer ones gets a side platform of its own (Tøyen), with its own stair from the mezzanine.
  - Map and minimap: the T is at the entrance, the hall is a faint dashed outline; a waypoint put on a station's T or over its hall goes to the entrance.
  - No parked vehicle stands in front of an entrance door (they are moved aside, the same way as out of the bus lanes).
  - The game's "underground" look (the world above hidden) starts once you are under the street on the stair, not as soon as you step into the pavilion.
- **Why:** the user's issue #143: "make it possible to take the metro. right now its not possible to find the metro stations, at least the ones underground. there is no entrance."
- **Where:** `transit-stations.js` (`spec`: entrance not in a building, `mid` tracks; `platforms`, `trackList`; `layout(sp, ground, built, {fix, avoid})`: door approach and stair head-room scoring, nudging off a wall, the side-step corridor, the sign mast `kiosk.mast` and its solid, the stair's `inside` from under the street), `game-transit.js` (`settle`, `walkParts`, `oldSquare`, `snapStation`, `stationMark` (pure, exported); the masts (`beacons`, merged); blue T signs; open stair foot toward the corridor; map overlay; `keepClear` door zones; the tunnel tube is left out across the whole hall), `game-map.js` (`map.snap` hook in `markAt`), `game-main.js` (`map.snap = transit.snap`), `tests/metro-entrances.test.cjs` (new).
- **Checked:** `node --test` (all pass); the new test walks from the street in front of each of the six doors down to the platform (and the other platform), and back up to the street, in a walk world with the game's road-surface ground, the cut holes, the buildings and the trees; it checks the pavilion is at street height, the hole is in a district patch, every door of a stopped train that stands at a platform lets you off onto it, and that a waypoint on a station goes to its entrance. A short headless look: Tøyen's mast seen from 50 m, Carl Berners plass's pavilion and mast from 8 m, the map with Løren's T at its entrance; no page errors. Not played in the browser otherwise (the user's instruction).
- **Not perfect:** at Tøyen one direction of line 5 (towards Sognsvann) stops 45 m on from the others and bends away from the straight platform, so only its front cars are at the platform (you get off through one of those). Some entrances are in narrow places between buildings (Carl Berners plass); the mast is seen over the roofs nearby but not from every street.
- **Status:** PR #164 (https://github.com/jonatsl/haarklous-online/pull/164); live once merged.

### 2026-11-23 · Politihuset can be entered (issue #158)
- **What:**
  - You can walk into Oslo politihus again. The cause: the short slab from the glass doors down to the street sloped the wrong way – up instead of down – so its outer edge hung about 0.55 m above the street. A floor edge that does not meet the ground is an invisible wall, so you could not reach the door. The same mistake blocked the door of cell wing A in Oslo fengsel. The slab now goes down to the street and meets it.
  - The steel door to the glattceller now opens into the reception: opened into the cell corridor, it and an open door of cell 1 left only 5 cm to pass.
  - Easier to find: the entrance is in the lane behind the low front buildings on Grønlandsleiret. A lit POLITI pylon (Oslo politihus · Publikumsmottak ↓) stands on the footway at each of the two gaps that lead down to it, and the POLITI sign and the POLITIHUSET letters over the door glow brighter.
  - The glass doors already opened by themselves when you walk up (no button).
- **Why:** the user found in the live game that it was not possible to enter Politihuset at Grønland and asked to make it possible.
- **Where:** `game-police.js` (`entrance()`: the slope's direction; the arrest door's side; the pylons and brighter signs), `tests/police.test.cjs` (a walk test: from the footway into the reception, past the steel door into glattcelle 1 and out; from the street round the station to the prison gates, across the yard into wing A and cell 1 and back).
- **Checked:** `node --test tests/*.cjs`; one headless run: walked from the lane through the doors into the reception and back out (screenshots of the front, the reception and a pylon).
- **Status:** PR #163; live once merged.

### 2026-11-23 · Disc golf together online (issue #148)
- **What:**
  - Players in the same lobby can play disc golf together on both courses (Muselunden's 12 holes and the two holes in Torshovdalen).
  - At a tee where others are playing, the prompt says "□ Join <name>'s round". Alone, or with nobody on the course, it is the same game as before.
  - You see the others' throws: their disc (in their jacket colour) flies the same way and lands where they threw it; a small pole marks their lie.
  - The disc golf card shows a shared scorecard: everyone in the round, their throws per hole and the total against par. The one furthest from the basket on your hole is shown as "away" (throws next), but nobody has to wait.
  - Someone can join or leave in the middle of a round; the card is built from what each player sends, so it does not depend on the one who started.
  - Money and badges stay per player; winning a round against at least one other player gives 100 kr.
- **Why:** the user asked: "Gjør Disc golf mulig til multiplayer."
- **Where:** `game-minigames.js` (pure `dgEncode` / `dgDecode` / `dgJoinable` / `dgCard` / `dgAway` / `dgWinner`; the shared `flight` step; `remotePose`, `netTick`, `dgNet`), `game-main.js` (the `net` hooks, `st.dg`, the other players' discs, `discCard` in the disc golf card), `style.css`, `index.html` (start and pause screens), `tests/minigames.test.cjs`, `docs/HANDOFF.md`.
- **Status:** PR #161; live once merged. 335 Node tests pass. Not checked in the browser (the user's instruction: build and deploy, he says if something does not work).
### 2026-11-23 · Grey Volvo V70s (issue #149)
- **What:**
  - A new parked car: the Volvo V70 estate (the 2000–2007 "P2", 4.71 × 1.80 × 1.49 m), in mid grey, dark grey metallic or silver only (three in four grey).
  - Its own model, near and far: a long flat roof, a nearly upright tailgate, the tall rear lights running up the D pillars, the shoulder line along the sides, roof rails, and the grille with its diagonal bar and badge.
  - About 754 of the 7,609 parked vehicles are V70s (60 % of the estate cars in the city, 50 % in Økern / Ulven / Løren / Ensjø; 547 ordinary estates are left). One grey V70 always stands about 31 m from 17A (on Haarklous plass), another dark grey one about 42 m away.
  - Drive it like the other cars (class B); its name is "grey Volvo V70" (or dark grey / silver) where a car's name is shown.
  - No other parked vehicle moved or changed, and the number of vehicles is the same, so the vehicle numbers online stay as they were (a V70 stands up to 2 cm nearer the kerb than the estate it replaced).
- **Why:** the user asked (Norwegian): "Få inn grå Volvo V70er." (Add grey Volvo V70s.) They should be common, like in Oslo.
- **Where:** `game-parking.js` (type `v70`, the colour dark grey, the V70 colour weights, `V70` share, the pass at the end of `plan`), `game-fleet.js` (`SHAPES.v70` and the V70's parts in `carBody`), `parking-data.js` (made again), `tests/city-cars.test.cjs`, `docs/HANDOFF.md`.
- **Status:** PR #160; live once merged. Node tests pass. Not checked in the browser (the user's instruction: build and deploy, he says if something does not work). Nothing new is sent online.

### 2026-11-23 · Cars that crash no longer get stuck in each other (issue #145)
- **What:**
  - When your car is inside another car (after a crash, or because the other player's car is drawn a little late), you can always back away or drive off: any move that does not take you deeper is allowed.
  - If you are inside another vehicle, your own vehicle is gently pushed out (up to 3 m/s), never through a wall. Each player's game moves only their own car, so both cars come apart.
  - A crash into another car still feels like one: the crash sound, most of the speed is lost and the car bounces back a little. Walls, buildings, trees, bridge piers and parapets stop you as before; you cannot drive through a car at speed.
  - The cars other players drive are now solids that follow them every frame (before: every 0.4 s, so their car jumped metres into yours).
  - The same for motorcycles, parked cars, police cars, e-scooters and bikes, the excavator and the construction-site machines.
- **Why:** the user reported: "Når man krasjer med en annen bil, så noen andre kjører, så setter de seg fast i hverandre. Og da er det ikke mulig å kjøre og komme seg løs." **Cause:** a vehicle could only move to a place free of every solid (a yes/no test), so once two cars overlapped, every move in every direction was blocked and both froze; and another player's car was a solid only refreshed every 0.4 s, so it jumped into yours while driving.
- **Where:** `game-vehicles.js` (`Vehicle.clear(x, z, staticOnly)`, `overlap`, `blockedAt`, `unstick`, `crash`, `move`; footprints carry `owner`), `walk-collision.js` (`overlapDepth`, `hitsSolid(..., staticOnly)`), `game-main.js` (remote-driven vehicles as moving solids every frame in `transitDynamic`), `game-site.js` (wheel loader and dump trucks), `tests/vehicle-crash.test.cjs`.
- **Status:** PR #159; live once merged. 331 Node tests pass. Not checked in the browser (the user's instruction: build and deploy, he says if something does not work).
### 2026-11-23 · Jumping: higher, onto ledges and over fences (issue #144)
- **What:**
  - The jump is real now: before, it only lifted the camera, so you could not land on anything. Now your feet go up with gravity (9.81 m/s²). A tap of ✕ / Space lifts you about 0.5 m, holding it (up to 0.2 s) about 1.0 m. The stash's 3× jump boost still works (about 3 m).
  - In the air you keep the speed you had (a running jump goes about 5 m) and can steer a little.
  - You land on whatever is under you: floors, and the tops of solid things – benches, crates, low walls, car roofs, tables. You can walk on them, and walking off the edge drops you down. Walking into a low thing still stops you as before; you jump onto it.
  - Fences, railings and hedges up to about 1.2 m: you jump over them (a short vault when the jump alone is not high enough).
  - A ledge up to chest height (1.6 m over your feet when you jumped) that you cannot jump onto: jump at it and you pull yourself up in half a second, if there is room to stand on top and no low ceiling over you.
  - Over a railing you can drop to the ground below, but only when there is ground within 6 m: high balconies and roofs stay closed, and walking (not jumping) still never takes you over an edge.
  - Clearer: a soft whoosh when you jump, a thud and a small dip of the view when you land (bigger after a bigger fall). Other players see you rise and fall, with a jump pose (knees up, arms up).
  - Places that stay closed: the till and the hot-food counter in the shops, the police reception desk, the minigolf bar's counter, the water (they are marked `noJump`); walls higher than your reach (the prison, the paintball net, buildings, locked doors).
- **Why:** the user asked (Norwegian): make jumping clearer, jump higher and better, and be able to jump up onto edges and over fences.
- **Where:** `walk-collision.js` (solid tops as support, `groundBelow`, `headroom`, `canPass`, `airMove`, `climbAt`, `startJump`, `stepAir`, `walk`), `game-main.js` (`startAir`, `airStep`, falling when nothing is under you, the landing dip, `st.j`), `game-avatars.js` (jump pose), `game-multiplayer.js`, `game-audio.js` (`jump`, `jumpLand`), `game-shops.js`, `game-police.js`, `game-minigolf.js` (`noJump` counters), `index.html` (start and pause screens), `tests/jumping.test.cjs` (new).
- **Online:** your height was already sent; a new flag `j: 1` while you are in the air gives the jump pose (older clients ignore it). No Worker change.
- **Checked:** `node --test` (all pass; new tests: tap and full height, the boost, landing on a 0.5 m ledge and walking off it, clearing a 1.1 m fence, stopped by a 2 m wall, climbing a 1.5 m ledge, no climb under a low ceiling or onto 1.9 m, vaulting a 1.2 m railing, a `noJump` counter, dropping over a railing but not off a 10 m deck). A short headless run of the built game: no page errors, a full jump rises about 1 m, walking and running jumps work. Not checked: how it looks and feels, landing on real benches and cars, climbing, the sounds by ear, two players.
- **Status:** branch `feat/jumping`, PR #157 (https://github.com/jonatsl/haarklous-online/pull/157); live once merged.

### 2026-11-23 · Kayak: paddle faster and sprint (issue #146)
- **What:**
  - Normal paddling is about 25 % faster: about 2.5 m/s through the water (9 km/h; before about 2 m/s, 7 km/h), plus the current.
  - Hold R2 (keyboard: Shift) while paddling forward to sprint: about 4.2 m/s through the water (15 km/h, about twice the old top speed). Let go and the boat slows back to cruising speed by itself.
  - Sprinting looks and sounds like it: quicker and longer paddle strokes, splashes more often and louder, and SPRINT on the HUD (otherwise the HUD says "R2 / Shift sprint").
  - The boat turns a little more and answers the stick a little faster above cruising speed, so a sprinting boat does not run wide into the banks.
  - Falls, weirs, bank bumps, the boom at Vaterland and getting out (slow beside a bank) work as before; old best times are kept (they are easier to beat now).
- **Why:** the user asked (Norwegian): "Gjør det mulig å padle fortere i kajakk." (Make it possible to paddle faster in the kayak.)
- **Where:** `game-kayak.js` (`Boat.step` takes `sprint`; thrust, turn, stroke rate; `update` reads R2 / Shift, paddle animation, splash sound; `hud`; the start notice), `index.html` (the Kayak line in the pause screen), `tests/grunerlokka.test.cjs` (one new test), `docs/HANDOFF.md`.
- **Status:** PR #156; live once merged. Node tests pass. Not checked in the browser (the user's instruction: build and deploy, he says if something does not work). Nothing new is sent online.

### 2026-11-23 · Walk between the tram's sections (issue #142)
- **What:**
  - On a tram, bus or metro train you can now stand up and walk. Move the left stick / WASD (after letting go of the stick you walked in with) and you stand in the aisle beside your seat; walk with the left stick, look with the right stick / mouse. You move with the vehicle, so you can walk from the front of the tram to the back while it drives, also in curves.
  - The joints between the sections are open gangways: the end walls have a 1.4–1.6 m wide opening, and between two sections there is a floor and bellows (dark grey, inside and outside) that bend with the vehicle in a curve.
  - The same for the articulated buses (the joint between the two parts) and the metro: inside each three-car MX3000 set you walk through all three cars; between the two coupled sets there is no way through (as in real life). A 12 m bus has no joint; you can walk in it too.
  - You cannot walk through seats, out through the walls, into the driver's cab or through the wall beside a gangway opening; a little off the middle you are steered into the opening.
  - □ / E by a free seat sits you down; □ / E when the doors open at a stop gets you off through the door nearest to where you are (at an open door that wins over a seat). The HUD says what □ does.
  - Other players see you standing where you are in the vehicle, in the right section, facing where you look.
- **Why:** the user asked: "Make it possible to walk between wagons on the tram". **Cause:** a rider was always fixed to a seat (mode `transit` put the camera at the seat, the left stick did nothing), and every section's end was a closed dark wall with an empty gap and no floor to the next section. So there was nothing to walk on, and nothing open to walk through.
- **Where:** `transit-models.js` (pure walk plan: `walkPlan`, `locate`, `walkable`, `walkMove`, `pointAt`, `secPoint`, `seatU`; `KINDS` get `pass`, `cab` and the metro's `closed: [2]`; open end walls with a gangway opening; the per-vehicle gangway mesh `setJoints(secs)`), `game-transit.js` (standing and walking in `updateRide`, sit down / get off from where you stand, the HUD hint, `localState` / `pose` for standing riders, `setJoints` every frame), `game-main.js` (others see you standing, not sitting), `index.html` (controls), `tests/transit.test.cjs` (two new tests).
- **Status:** PR #154; live once merged. 312 Node tests pass. Not checked in the browser (the user's instruction: build and deploy, he says if something does not work).
### 2026-11-23 · Bridges over roads, railways and water (issue #139)
- **What was wrong:** only Akerselva had bridge decks. Every other bridge was laid on the ground, and the height data (Kartverket) has no bridges, only the ground under them. So a road that goes over another road or a railway went down to it and met it at the same height (Storo, Sinsenkrysset, Østre Aker vei, Ulven, Kværner, Nylandsveien and more), the junction smoothing even bent the two into each other, and where the height data had filled the gap the railway under a bridge ran over a hump through it (Trondheimsveien at Sinsen).
- **What:**
  - Every bridge in the map is now listed with what passes under it (`bridges-data.js`, 415 bridge ways from OpenStreetMap).
  - Car streets on a bridge (122 ways in the old square and every district patch) are a deck of their own: at least 4.7 m over a road or railway, 2.6 m over a path, 1.8 m over a river; the street rises to it smoothly (at most 5 %, up to 12 % where there is no room), the streets it meets at its ends rise with it, and it joins the street at both ends.
  - The deck has asphalt, pavements a kerb higher, concrete parapets, a solid underside and piers where it is high. The road, railway or stream under it keeps its own level, in a cutting where the height data had a hump.
  - You walk and drive on it and under it; vehicles pick the level by their own height (as in Construction City's garage); trams and buses heading along a bridge run on its deck; parked cars are not put on or under a deck.
  - Akerselva's bridges keep their kayak decks. Short street bridges over Hovinbekken (the brook is not drawn) stay on the ground. Foot and cycle bridges and railway bridges are not changed yet.
- **Why:** the user's issue #139 ("Fix bridges over rivers and crossing other roads"): every bridge should be a real bridge.
- **Where:** `tools/make-bridges.py` → `bridges-data.js` (new), `road-surface.js` (bridges marked on the streets, the rise to each deck, trenches under it, streets split into ground and decks, the ground held under the decks), `road-bridges.js` (new: the decks' meshes, floors and solids, `groundAt`, `alongAt`, `over`), `surroundings.js` (`world.bridges`), `game-main.js` (ground by height, walk and vehicle worlds, transit, parked cars), `game-transit.js` (heading to the ground query), `index.html` (two scripts), `tools/road-roughness.cjs` (loads like the game), `tests/bridges.test.cjs` (new), `docs/HANDOFF.md`.
- **Checked:** `node --test`; a few screenshots in the browser (Storo, Sinsenkrysset, Trondheimsveien over the railway, Østre Aker vei) and a scripted car driven onto and over two decks (it follows the deck within 3 cm); draw calls and triangles at home are the same as before (3547 / 2.50 M vs 3596 / 2.51 M). Not played online.
- **Not perfect (listed in the test):** a few short bridges whose crossing is next to an end where the street is at ground level have less room (Hasleveien, St. Halvards gate, Peter Møllers vei, Turbinveien, Fagerlia, Dronning Eufemias gate); in the big interchanges (Storo, Sinsenkrysset, Kværner, Bjørvika, Bryn, Ulven) some deck ends have a corner that does not join or a steep last metres.
- **Status:** branch `fix/bridges`, PR #155 (https://github.com/jonatsl/haarklous-online/pull/155), merged; live once deployed.

### 2026-11-23 · Oslo politihus, the glattceller, Oslo fengsel and police cars (issue #140)
- **What:**
  - **Oslo politihus** (Grønlandsleiret 44, OSM way 31405792, the long 30 m block on Grønland) at its real place: a 24 × 10 m part of its ground floor on the street side is modelled – a glass front with sliding doors and a POLITI sign, POLITIHUSET in big letters on the wall above, the opening hours on the glass. Inside: the reception (terrazzo floor, a desk with a glass screen and an officer who turns to you and talks, in Norwegian with English, a queue-ticket machine, chairs, the POLITIET sign) and, behind a steel door marked ARRESTEN, a corridor with eight **glattceller**: bare concrete, a thin blue mattress on the floor, a drain, a light, and a steel door with a hatch at chest height. □ opens a cell door; □ on the hatch opens or closes it.
  - **Oslo fengsel** (Botsfengselet, Åkebergveien 11, OSM relation 7951550) right behind the police station: its walls from OpenStreetMap (brick, about 6 m outside and 5 m inside, with a coping and piers; the short fences that close the ring too), the outer and the inner gate (steel, they slide open with □, shared online) on the way in from the footpath behind the police station, the OSLO FENGSEL · Kriminalomsorgen sign by the gate, the yard, and **cell wing A** in the 1851 building's north wing: a door from the yard, a prison officer in the hall, a corridor with 13 cells (bed, table and chair, toilet and sink, a barred window to the yard in the front ones) behind doors with a barred window, so you can look in before you open them.
  - **Police cars:** 13 cars (six outside the police station, one each near Grønland T, Tøyen T, Jernbanetorget, Carl Berners plass, Schous plass, Kiwi Storgata and Torshov): the game's car in white with POLITI over black and fluorescent-yellow fields on both sides and a blue light bar on the roof. You drive them like any car (class B, also in third person). **L3 / H** cycles blue lights on → blue lights and siren (the Norwegian two-tone) → off; the siren stops when you get out, the lights stay. Other players see the lights and hear the siren.
  - Map: 🚔 Oslo politihus and 🔒 Oslo fengsel.
- **Why:** the user asked (Norwegian): the police station in Oslo, police cars you can drive in the streets, a glattcelle, and the prison in the middle of town on Grønland.
- **Where:** `game-police.js` (new: the data, the notches, the rooms, the walls and gates, the doors and hatches, the officers, the police cars, their lights and siren), `game-main.js` (prepare before the world is built, the module in the Grünerløkka list, its doors, prompts, tick, the cars after every older vehicle, L3 / H in a car, indoor sound and light, `haarklousGame.police` / `policeCars`), `game-audio.js` (`siren(level, pan)`), `index.html` (controls on the start and pause screens), `tests/police.test.cjs` (new).
- **Facts:** the brief's coordinates were for the wrong building: Politihuset is the long block at about 59.9108 N 10.7707 E (OSM "Politihuset i Oslo"), and Botsen is south of it at about 59.9096 N 10.7717 E. The prison's walls are not in the map data, so they were fetched once from OpenStreetMap (Overpass, 23 Nov 2026) and are kept in `game-police.js`.
- **Online:** a police car's state has one more number (the blue lights: 0 off, 1 lights, 2 lights and siren) after the steering angle; no Worker change. The hatches and the talk are only on your own screen.
- **Not in it:** arrests, chases, a police job (the issue leaves them for later); the rest of the prison buildings and the police station's upper floors are not modelled inside.
- **Checked:** `node --test` (306 pass). One short headless run of the built game (no page errors): the front with the sign, the reception with the officer, the cell corridor, a police car with its livery and blue light bar, the yard door of cell wing A, the hall with the prison officer, the walls and a gate. Not checked: driving, the siren by ear, the doors and hatches by pressing □, two players online.
- **Status:** branch `feat/police`, PR #152 (https://github.com/jonatsl/haarklous-online/pull/152); live once merged.
### 2026-11-23 · Oslo S: Tigeren and the people on Jernbanetorget (issue #141)
- **What:**
  - Tigeren (Elena Engelsen, 2000), the bronze tiger, stands at its real place on Jernbanetorget (OpenStreetMap node 3578576333): 4.5 m from nose to tail, mid-stride, walking north along the station front, on a low granite plinth (solid). On the map as "Tigeren"; Oslo S has its own 🚉 marker.
  - The station front: Oslo Østbanestasjon and Østbanehallen were plain 9.5 m halls (brick look); now they are 14 m plastered station buildings, with a lit OSLO S sign over the middle bay, ØSTBANEHALLEN above glass doors, and four clock faces on the Trafikanten tower that show the real time.
  - Jernbanetorget is paved (it was drawn as grass between the footpaths); the small water feature on it stays. The ring of stone seats south-west of the tiger is there (OSM benches).
  - Eleven people who hang around there, as in real life: two on the stone seats with a can or a bottle and one standing with them, three sitting on the ground against the station wall (a backpack, a bedroll, a plastic bag, a bottle), two standing bent over and swaying slowly, one on the tiger's plinth with a can, one by the Trafikanten tower with a bottle, and one by the tiger who asks for a few kroner when you walk past ("Unnskyld, har du noen kroner?", with the English in the notice). □ / E gives him 10 kr and he thanks you. Two others say a short friendly line when you pass.
  - They are ordinary people: plain names in the code, nothing mocking, they cannot be robbed and are not targets. They only sit, stand and sway; the same places for everyone in a lobby.
- **Why:** the user's issue #141: "improve Oslo S, need the statue outside and alcoholics and narkomane".
- **How it is cheap:** the people are the game's own avatar, posed once and merged (one set of meshes for the eight who do not move, one each for the three who sway); they are built the first time you come within 230 m and drawn only within 200 m. The tiger, plinth, seats, signs and clock rims are one merged group. Nothing new is coplanar (signs and doors stand 0.1–0.3 m off the wall, the clock faces 5 cm in front of their rims).
- **Where:** `game-oslo-s.js` (new: places, `prepare` for the buildings and the paving, the tiger, the station front, the clocks, the people, the prompt and the map markers), `game-main.js` (prepare before the world is made; the module joins the Grünerløkka list for solids and map markers; its tick and □ prompt; the wallet), `index.html` (script tag; the Oslo S line in the controls list), `tests/oslo-s.test.cjs` (new).
- **Checked:** `node --test`; the module was run in Node with three.js (builds, merges, the prompt pays 10 kr). Not checked in the browser (the user asked to skip browser tests): the look of the tiger, the facade and the people are not seen yet.
- **Status:** branch `feat/oslo-s`, PR #153 (https://github.com/jonatsl/haarklous-online/pull/153); live once merged.

### 2026-11-23 · Steadier sound: no drop-outs or crackle (issue #150)
- **What:**
  - The game's sound has a bigger output buffer, so a slow or hitching frame no longer makes it crackle or drop out.
  - All sound goes through one output with one gentle limiter (it only works near full volume, so quiet sounds do not vanish); the music, the catacomb, the record player and TV in flat 501 and the hostage mission's pistol now go through it too (the mission and the voice meters had their own second sound context).
  - The sound starts again by itself when the browser paused it (statechange, back to the tab, focus, any click, key or controller), and after a sound device was connected or removed it restarts on the device Windows plays to now, with a notice that says where to choose the speakers.
  - Turning the microphone on tells you that a Bluetooth headset plays everything in phone quality while its microphone is open (untick it to get the good sound back).
  - Engines glide smoothly at 20–30 fps (the glide is never shorter than one frame) and only send a new value when it changed; at most 40 one-shot sounds play at once (the oldest fades out); nothing that is not a finite number is written to a sound value; the excavator's hydraulics hiss no longer runs on silently after you leave it, and a stopped engine lets go of its nodes.
  - Every sound and the music sound as before.
- **Why:** the user's issue #150: "fix why the sound works bad. Often it disappears and jitters." Causes found by reading all of the sound code:
  1. **Crackle / stutter (most likely):** the sound context used the smallest output buffer (`latencyHint` 'interactive', about 10 ms). On a busy PC at 20–30 fps the browser's audio thread then misses its deadline and the output crackles or drops out. Now 'playback' (a few tens of ms more delay, not audible in play).
  2. **The sound goes away (likely for this player):** a PS4 controller on USB is a sound card (speaker and headset jack) that Windows can make the default output, and a Bluetooth headset switches to its hands-free mode (mono, phone quality) when the voice chat opens its microphone. The game cannot choose the Windows device, but it now restarts its output on the new device, says what happened, and the microphone stays off unless you tick it.
  3. **No limiter:** game sounds went straight to the speakers next to the music (which had its own compressor) and the mission's own context, so loud moments (a crash, shots, a helicopter with music) could clip.
  4. **Engines:** set every frame with a 30–50 ms glide, so at 20 fps (50 ms frames) the pitch moved in steps.
  5. **Only `'suspended'` was handled, and only on a key, click or stick:** now also on statechange, returning to the tab, focus and a new controller.
  The guesses in the issue that did not hold: the music is already scheduled ahead on the audio clock (a 60 ms timer, 1.2 s ahead; after a stall the next bar starts late, there is no burst); the ambience runs from a timer, not the frame loop; no value can become NaN silently (the browser refuses it and throws), the new guards just keep that from ever happening.
- **Where:** `game-audio.js` (context, output and limiter, `wake`/`restart`/`watch`, `glide`, voices, engines), `game-music.js` (`attach(context, output)`), `game-main.js` (passes `audio.output` to the music, the flat, the mission and the multiplayer; the device and microphone notices), `game-voice.js` (meters on the game's context, let go when a player leaves), `game-multiplayer.js`, `case-game.js`, `game-catacomb.js`, `game-rathkes-living.js`, `game-aircraft.js` (a new drone flight stops the old motors).
- **Checked:** `node --test` (303 pass); every effect, footstep, engine, the ambience, the music and a device change run against a fake Web Audio API in Node that throws on non-finite values like the browser (engines send no events when nothing changes). Not checked in the browser or by ear (the user asked to skip browser tests for this run).
- **Status:** branch `fix/sound`, PR #151 (https://github.com/jonatsl/haarklous-online/pull/151); live once merged.

### 2026-11-23 · Klatreverket Torshov: walk up to every floor (issue #137)
- **What:**
  - From the street door you can now walk through the reception and Hula to the stairs, up the three flights to Discorommet (2nd floor), the inner bouldering room (3rd floor) and the training room (4th floor), onto the mats there, and back down the same way.
  - Every crash mat has a sloped edge where you come in: the lobby door into Hula, the hall's opening into Hula, Hula to the stairs, each upstairs landing to its room, and two in the training room.
  - The stairs look like the walkable ones: the steel treads sit where your feet are (the walk slope runs through the middle of every tread, before your feet were up to 18 cm below the treads), a stringer on both sides, a handrail on each flight and a glass balustrade on the open side of the middle flight.
  - A railing at the open edge of the training room over the top flight; the railing that stood 1 cm in front of the stairs' wall behind the campus board is gone.
- **Why:** the user's issue #137: you could not get up to the other floors. The causes, found with a walk-collision flood fill from the street door (Node):
  1. **The crash mats were walls.** In the walk collision two floors only join where they are at the same height (within 5 cm); every other floor edge is a barrier. The mats are walk floors 30 cm above the floor, so all their edges were invisible walls. Hula's mat covers the whole room between the reception and the stairs, so from the reception and the hall you could not reach the stairs at all. Upstairs, each storey is almost all mat, so arriving on a landing you could not step into the room either.
  2. **The campus board's solid reached over the top flight.** Every climbing wall has a walk solid 1.2 m deep behind it; the campus board hangs on the stairs' wall on the 4th floor, so its solid stuck out over the 3rd → 4th flight and stopped you halfway up.
  The stairs themselves, the floors, the head room and the step height were fine.
- **Where:** `game-climbing.js` (the `ramps` list and their walk floors and meshes after the mats; the stair treads, stringers, handrails and glass; `back` on the campus wall and its walk solid; the 4th floor railing), `tests/climbing.test.cjs` (new test: walks from the street to every floor and back).
- **Other players:** are already drawn at the height they send (their feet), so they show on the right floor; nothing changed there.
- **Galleriet:** in the game it is a 10 m top-rope wall in the hall on the ground floor, reached as before.
- **Checked:** `node --test` (303 pass). The flood fill reached a standing spot in front of every lane of all 25 walls (hall and all four floors), and walking back from the training room reaches the street. Not checked in the browser (the user asked to skip browser tests for this run).
- **Status:** PR #138 (https://github.com/jonatsl/haarklous-online/pull/138), merged and deployed 23 Nov 2026 (Worker version 3766909d), live.

### 2026-11-23 · Passenger in a car: a smooth ride (issue #135)
- **What:**
  - Riding with another player (car, van, lorry, motorcycle back seat, helicopter, plane) is smooth now: the car and the view no longer jerk back and forth, at any speed, in turns, on hills and when the driver brakes.
  - Other players' vehicles also move smoothly when you watch them from outside (on foot or from another vehicle).
  - The car you see is at most about 0.2 s behind where the driver has it (the network trip plus a short buffer of 0.08–0.18 s).
  - One or two lost updates do not make the car stop and jump: it keeps going on its last speed for up to 0.2 s, then waits; when updates come back it glides to the right place instead of jumping.
- **Why:** the user's issue #135 ("hakkete" passenger ride). The causes, found in the code:
  1. **The receiver's smoothing followed the network's timing, not the driver's.** Each update was placed at the time it *arrived*, its speed was worked out from the time between two arrivals, and the car was extrapolated from that and chased with an easing. Updates leave the driver evenly but arrive unevenly (Wi-Fi, the internet, Cloudflare): two that come close together made the car look twice as fast for a moment, a late one made it fall back. In a simple model of a car doing 20 m/s with 30–60 ms of jitter, its speed on screen was off by up to 9–20 m/s from frame to frame (the new code: about 1 m/s) – the back-and-forth jerk.
  2. **The passenger's first-person camera was one frame behind the car.** It was placed before the game moved the car for that frame (issue #129 had fixed this only for the third-person camera), so the inside of the car shifted by one frame's travel (about 0.5 m at 50 km/h) every frame, by a different amount each frame.
  The Worker relays every update at once (no batching), so the server was not a cause and is not changed.
- **How it works now:** the driver adds its own clock time (one number) to each vehicle update it sends, still about 12 a second, so the traffic is about the same. The receiver keeps the last few updates for each vehicle and shows the car a short moment in the past, in between the two updates around that moment (position, heading, pitch, roll; aircraft turn smoothly by quaternion). That moment runs at the game's own frame time and is only gently nudged, so uneven arrivals do not show. The car is moved by this one place only, once a frame, before the passenger's camera, the seat avatars and the car's collision shape read it. A game from before this change (no time in its updates) still works: arrival times stand in.
- **Where:** `game-netsmooth.js` (new, pure: the update buffer and its maths), `game-multiplayer.js` (time on each sent update, one buffer per remote-driven vehicle, the old smoothing removed), `game-main.js` (`passengerView` places the first-person eye after `mp.update`; the remote vehicles' collision shapes are refreshed after `mp.update`), `index.html` (the new script), `tests/netsmooth.test.cjs` (new).
- **Checked:** `node --test` (302 pass). The new tests drive a car at 72 km/h with up to 60 ms of jitter and check that it moves the same distance every frame, is never more than about a quarter of a second behind, takes the short way round through ±180°, follows a turn, keeps going over one or two lost updates and glides back after a long gap, slerps an aircraft, snaps a respawn, and works without time stamps. Not checked in the browser or online with two players (the user asked to skip browser tests for this run).
- **Status:** PR #136 (https://github.com/jonatsl/haarklous-online/pull/136), merged into `main` and live (deployed 23 Nov 2026, Worker version d2c8f0f7).

### 2026-11-21 · Camera zoom on its own controls, and binoculars (issue #133)
- **What:**
  - **Camera:** the right stick / mouse only looks now; it no longer zooms. With the camera raised (L2 / right mouse), zoom with **D-pad ↑ / ↓** (hold for a smooth zoom), the **mouse wheel**, or the **+ and − keys** (the keys that type + and −, so it works on a Norwegian keyboard too; the arrow keys ↑ ↓ work as well). Walking, looking and zooming each work alone and together.
  - Looking slows down the more you zoom (1 / zoom), now with the mouse too (before only the controller), so aiming stays steady.
  - **Binoculars:** a new third choice in the △ gear menu, between the camera and the FPV drone. You hold them in your hands; L2 / right mouse raises them to your eyes: the classic binocular view, two round fields joined with black round them, zoom 4×–12× with the same zoom controls, the zoom shown under the fields. You can walk and look around with them; no photos (R2 runs as usual). △ / F or ○ puts them away; they are also put away wherever the camera is (getting into a vehicle, sitting down, climbing, the drone, the mission and so on).
  - The help line under the viewfinder, the start screen (△ / F line), the pause screen's photo-hunt hint and the photo hunt's "too small" message say the new controls.
  - Small fix found on the way: the camera body was drawn over the viewfinder while the camera was raised; now it is hidden then (and the overlay pass is skipped).
- **Why:** the user's issue #133: the right stick both looked and zoomed, so you could not look up or down without zooming; and the user wanted binoculars.
- **Where:** `game-camera.js` (`kind`, `ZOOM`, `toggle(kind)`, the binocular model and the `.bino` mask), `game-main.js` (zoom input, `zoomKeys`, `zoomLook`, `GEAR`, the overlay pass), `index.html` (gear menu item, start screen, pause hint), `style.css` (binocular mask, a wider gear menu), `game-badges.js` (hint text).
- **Cost:** no extra render pass (the binocular view is a CSS mask over the canvas); the binocular model is 12 small meshes in the overlay scene, drawn only while held and lowered, like the camera's.
- **Checked:** `node --test` (292 pass). Not checked in the browser or with a real controller (the user asked to skip browser tests for this run).
- **Not online:** others do not see the binoculars (no server change).
- **Status:** PR #134 (https://github.com/jonatsl/haarklous-online/pull/134), merged into `main` and live (deployed 21 Nov 2026, Worker version 5400ee4c).

### 2026-11-21 · Vans: see-through front window (issue #131)
- **What:**
  - The parked vans (every colour) now have a glass cab like the cars: from the driver's seat you see the road through the windscreen and out through the two front side windows.
  - The cab has a painted roof and A pillars; right behind the front seats is a painted wall, and the load space behind it stays closed and painted.
  - The sliding door's rail now starts behind the wall (it used to run across the driver's side window).
  - The pickup and the box lorry were checked in the code: their cabs are already built like the cars' (the driver's eye is inside the glass), so they were not changed.
- **Why:** the user's issue #131: the van's windscreen was not see-through, so you could not see the road. The cause: the van's upper body was one painted box, with the windscreen and side windows as separate thin glass slabs on the outside of it. From inside you looked at the inner face of those slabs (a front face, so it is drawn). The cars' glass is one closed solid round the driver's eye, so from inside every glass face is a back face and is not drawn – that is why you can see out of the cars. The van now uses the same trick.
- **Where:** `game-fleet.js` (`carBody`, the `s.box` branch; `SHAPES.van.zW`, the wall's place).
- **Cost:** the same draw calls (the van is still one merged geometry and one material, one instanced mesh per level of detail). One near van went from 680 to 736 triangles, the built van body (shell) from 328 to 384. The far model is unchanged.
- **Checked:** `node --test` (build check only). Not checked in the browser (the user asked to skip browser tests for this one). From outside, the glass looks dark like the cars' glass (it is not transparent from outside; neither is the cars').
- **Status:** PR #132 (https://github.com/jonatsl/haarklous-online/pull/132), merged into `main` and live (deployed 21 Nov 2026, Worker version 430a2224).

### 2026-11-21 · Third person in every vehicle (issue #129)
- **What:**
  - **R3 / V** now changes between first person and third person in every vehicle you can drive, ride, paddle or fly: cars, vans, SUVs, taxis, lorries, motorcycles, city bikes and e-bikes, e-scooters, the excavator near home, the kayak, the FPV drone, and as a passenger in a car, on a motorcycle or in an aircraft.
  - In third person the camera is behind and above the vehicle and follows it smoothly. It does not roll when a motorcycle or bike leans, and there is no drunk sway on it.
  - The right stick or the mouse turns the camera round the vehicle; 0.8 s after you let go it goes back behind. Where the right stick is a tool (the excavator, the site machines) only the mouse turns it; on the drone the mouse flies, so hold Shift or the right mouse button to turn the camera.
  - The camera never goes under the ground, into a wall or a building, or up through a ceiling: it comes closer at once and goes back out slowly when there is room. Checked in the Construction City garage (P2) and against a house wall at Haarklous plass.
  - You see yourself in the seat: your own avatar, sitting the way the other players see you (hands on the bars or wheel, pedalling on a bike, standing on an e-scooter, in the kayak's cockpit, in the cab, in the cockpit). The first-person hands are hidden while you are in third person. Behind the drone you see the drone, and your body stands where you launched it.
  - **The choice is remembered while you play:** get into the next vehicle (or the kayak, the drone, a passenger seat) and you have the same view. The aircraft's chase camera and the site machines' outside view use the same choice now (a site machine entered in third person starts in the outside view; the tower crane, which has none, starts above the hook).
  - The site machines' outside view uses the new camera (it comes closer instead of going into a wall); its distances are the same as before.
  - The start screen (a new R3 / V line), the pause screen (car / motorcycle, excavator, drone, passenger, e-scooter, city bike and kayak) and the notes you get when you get in say R3 / V.
- **Why:** the user's issue #129: "Make it possible to operate every vehicle in third person (the camera behind and above the vehicle, you see yourself in the seat)."
- **Decisions (Claude's, say if you want them changed):**
  - The distance comes from the vehicle's size: a car about 6 m behind and 2.7 m up, a lorry 9.6 m and 4.6 m, a motorcycle 4.4 m, a bike 4 m, an e-scooter 3.6 m, the excavator 6.3 m and 4.2 m, the kayak 6.5 m and 3.2 m (as its old outside view), the drone 1.5 m.
  - Under a ceiling the camera stays 0.85 m below the floor above (the garage's ceiling hangs 0.4 m under it, a road bridge's deck is 0.7 m thick).
  - The choice lasts while the game is open (not saved between visits).
  - Mopeds are not in it: they stand locked at the bike racks and cannot be ridden.
  - Skydiving keeps its own R3 / V view (it is not a vehicle).
- **Where:** `game-chase.js` (new: the chase camera's maths), `walk-collision.js` (`roofAt`, `floorAt`), `game-main.js` (the R3 / V choice, the camera in each vehicle, your avatar, hiding the first-person hands, notes), `game-kayak.js` (the game's choice, the paddle's gloves), `game-rentals.js` (notes), `index.html`, `README.md` (one line), `docs/HANDOFF.md`, `tests/chase.test.cjs` (new).
- **Checked:** Node: 292 tests pass (8 new in `tests/chase.test.cjs`). In headless Chrome on the built file with a simulated DualShock 4, third person in each kind: car, lorry, motorcycle (leaning, the horizon stays level), city bike (pedalling), e-scooter, the excavator near home (the right stick still moves the boom, the camera does not turn), the 30 t site excavator (outside view, avatar in the cab), kayak, FPV drone, helicopter, plane, passenger on the motorcycle and in a car. Getting into the next vehicle keeps the view; getting out leaves nothing behind (no avatar, no drone); back in first person the hands are there again. In the garage P2 with the stick held down the camera stays under the ceiling; turned towards the house wall at 17A it came in from 4.4 m to 1.7 m and was never inside the wall. Cost: your avatar is 24 objects, about 40 draw calls with its shadow (about 12 more than the first-person hands it replaces) and 9.5 k triangles; on the motorcycle at home 1,967 draw calls in first person, 2,027 in third (the view is not the same). Not checked: a real controller, the frame rate on the user's PC, two players online (nothing new is sent).
- **Status:** PR #130 (https://github.com/jonatsl/haarklous-online/pull/130), merged into `main` and live (deployed 21 Nov 2026, Worker version a885642e).

### 2026-11-15 · Ten more helicopters around the map, marked on the map (issue #126)
- **What:**
  - Ten more Airbus H125 helicopters, each on its own painted helipad (a white H in a yellow ring) in a park or on a big lawn: Torshov north, Sagene, Refstad, Økern north, Ulven, Sofienberg, Tøyen, Jordal, Etterstad and Gamlebyen. With the one by Haarklous plass there are now eleven.
  - They fly like the old one (the same model and controls, PPL(H) needed). After a crash a helicopter goes back to its own pad.
  - The map marks every new helicopter with a blue **H** labelled *Helicopter*, at the place where it is now (so one somebody flew away and parked is shown where it stands). The map's legend says so. The old pad by Haarklous plass keeps its *Helipad* mark.
  - Online: everybody in a lobby gets the same helicopters on the same pads.
- **Why:** the user (15 Nov 2026): "Place more helicopters (like 10) around the map. Mark where they are on the map".
- **Decisions (Claude's, say if you want them changed):**
  - Ten, one in each part of town, at least 400 m from each other and from Haarklous plass.
  - A pad must be on grass or a pitch at least 8 m in from its edge, out of water, not in a bus or tram lane, flat (under 0.7 m up or down 6 m out) and with nothing within 7 m up to 4 m high (so the 4.6 m rotor is clear of buildings, trees and lamp posts). The game looks outwards from each chosen place until it finds such a spot; seven stand exactly on the chosen place, two within 16 m of it and one (Økern north) 44 m away.
  - The parked cars, scooters and bikes keep off the new pads. The helicopters come after every older vehicle in the list, so the older vehicle numbers online stay the same.
- **Where:** `game-helipads.js` (new: the ten places, the search, the pad picture), `game-main.js` (pads, helicopters, kept-free circles, map marks, `haarklousGame.helis`), `game-map.js` + `style.css` (legend), `index.html`, `tests/helipads.test.cjs` (new), `docs/HANDOFF.md`.
- **Checked:** Node: 284 tests pass (3 new: the ten places spread out; on the real map every place gets a pad on grass, out of water; the game's check and kept-free circles move a pad, and the result is the same every time). In headless Chrome on the built file: all ten helicopters and pads are there, standing on the ground (vehicle numbers 8148–8157); pictures at Torshov north, Ulven, Tøyen and Gamlebyen; the map shows the H marks (Sofienberg and Tøyen in the picture); got into the Tøyen helicopter, climbed to 32 m and landed again without a crash. Not checked: a real controller, the frame rate on the user's PC, two players online.
- **Status:** PR #128, on `main` and live (15 Nov 2026).

### 2026-11-15 · Prop hunt: hide and seek as things in the map (issue #124)
- **What:**
  - A new game mode for friends: **prop hunt**. Hiders turn into things that stand in the place – a bench, a bin, a bush, a small tree, a street lamp, a bicycle, an e-scooter, a moped, a crate, a barrel, a traffic cone, a sign, a pile of logs, a picnic table, a boulder, a planter or a waste container – and hide as well as they can. One or more hunters with a paint marker look for them.
  - Three arenas at real places, each with a purple start ring and a PROP HUNT sign (on the map as 🙈): **Haarklous plass** (the park by the firepit near home), **Olaf Ryes plass** (the park square in Grünerløkka) and **Bakgården, Rathkes gate 1** (the backyard and the passage). Each has 30–70 extra things placed where such things really stand (benches and bins by the paths, bikes against the walls, containers in a row, logs by the firepit) so there is plenty to hide among. During a round a black-and-yellow tape on posts shows the edge, and nobody can leave the arena.
  - The lobby: stand in a ring to join. The first one there is the admin and picks the arena (←→) and 3, 5 or 8 rounds (↑↓), and starts (hold ✕). Hunters are picked fairly and take turns: 1 hunter for up to 4 players, 2 for 5–8, 3 for 9–12. Somebody who comes during a match watches and plays from the next round.
  - A round: 30 s to hide while the hunters wait with a black screen and a countdown, then 2.5–4 minutes of hunting (by arena). The hiders win if any of them is left; the hunters win when all are found.
  - Hiders: look at a thing and press □ / E to become it (as often as you like while hiding, two more times while hunting). You see your prop from behind. Small things are quick and die from two hits, big things are slow and take five. R1 / X locks the prop's heading (it keeps the heading of the thing you copied, so it lines up with the real ones) or lets it turn with the view; D-pad ←/→ turns it. △ / F taunts (a cuckoo or a quack, +1 point). Every 30 s the game makes you whistle anyway (every 12 s in the last 30 s); the hunters hear it from where you stand.
  - Hunters: R2 / left mouse shoots (3 shots a second), L2 / right mouse aims. A hit shows an orange puff and gives 5 health back; a real thing shows a white puff and costs 10 health ("That was a real bench"). At 0 the hunter is out for the round. In the last 30 s the hunter sees *Cold / Cool / Warmer / HOT* for the nearest hider.
  - Found hiders and hunters who are out watch the others from behind (D-pad ←/→ switches). Hold △ for 2 s to leave.
  - Points: a find 2, surviving a round 3, a taunt 1 (3 at most a round), and 1 for everybody on the winning side. A board after every round and at the end of the match; the winner is the one with most points.
  - Alone (or offline) the game's own players join: you hunt four of them, or you hide with three of them while one of them hunts (choose with △ in the lobby); the roles swap every round. They pick a believable place next to a real thing of the same kind, whistle on time, move a little when you are not looking, and their hunter follows the whistles.
  - Its own music ("Tiptoe", a sneaky pizzicato loop), sounds (whistle, taunts, hits, wrong hit, found, the round's horns), three badges (*Hide and seek*, *Just a bench*, *Nothing gets past you*), best scores, and a small reward at the end of a match (20 kr + 5 kr a point, at most 150 kr).
- **Why:** an idea from the user's friend (15 Nov 2026): "Hva med en hide and seek modus? Prop hunt f eks. At man kan bli ting i mappet og prøve å skjule seg så godt som mulig og en jeger som har noe våpen elns for å finne de andre" (issue #124). The user: "Just fill in the gaps yourself."
- **Decisions (Claude's, say if you want them changed):**
  - Three arenas, not four: the construction site was left out because its machines dig the ground under things and drive through them.
  - A hider can become the things the game placed in the arena (and their copies stand exactly like them). The big real trees of the parks are cover, not props: a 10–15 m tree player would be too slow and too easy.
  - To others a hider looks exactly like the real thing: the same model and material, the same shadow, no name tag, no chat bubble, no arrow on the map or the minimap, no footsteps, and other players bump into it like into the real one. At the end of a round everybody shows themselves again (as people), so you see where they were.
  - The weapon is the paintball marker, hit-scan (the shot lands where you aim). Hiders decide whether a shot hit them, like paintball; the hunter's own view decides when it shot a real thing.
  - The hint in the last 30 s is *warmer / colder* for the hunters plus faster whistles, not a reveal: a reveal ends good hiding at once and feels unfair; *warmer / colder* still needs a search.
  - Hiders can change prop as often as they like while hiding and twice more while hunting; a hider who has not chosen when the hunt starts becomes the nearest thing.
  - Lobby voice stays lobby-wide at full volume (it gives no position). Text chat is unchanged (it shows no position either).
  - Alone, roles swap every round (so you both hunt and hide in a match). The game's players only fill a match started alone; in a lobby with others it is real players only.
  - Round times: 3.5 minutes at Haarklous plass, 4 at Olaf Ryes plass, 2.5 in the small backyard.
- **Where:** `game-prophunt.js` (new: rules, the game's players, models, HUD), `prophunt-data.js` + `tools/make-prophunt.cjs` (new: the arenas), `game-main.js` (wiring: lobby, camera, walking as a prop, solids, others' disguises, map, music, badges, reward), `surroundings.js` (`propKit`: the world's bush, tree and lamp models), `game-audio.js` (sounds, a sound from a direction), `game-music.js` ("Tiptoe"), `game-badges.js` (badges, best scores), `index.html` (scripts, help), `README.md`, `docs/HANDOFF.md`, `tests/prophunt.test.cjs` (new), `tests/badges.test.cjs`.
- **Checked:** Node: 281 tests pass (13 new in `tests/prophunt.test.cjs`: the arenas and their things, fair hunters for 2–12 players, the clock and the whistle timer, the bounds, shots against turned boxes, points, a whole round alone as the hunter, two players online (a disguise seen by the other, the forced whistle, a hit decided by the hider, the roles swap in round 2), a hunter or the admin leaving, a hider pushed back into the arena, a late joiner watching, the session on the wire, the game's hunter over 8 rounds, and the places: no carriageway, tram or bus line, paintball yard, minigolf course or other arena in an arena; plus the prop hunt records in `tests/badges.test.cjs`). In headless Chrome with a simulated DualShock 4: alone as the hunter at Haarklous plass, a whole round (the four hiders became two small trees, a boulder and a sign next to real ones; a wrong shot at a real bench cost 10 health with a white puff; all four found, one hit shown with the orange puff; the result board; the badge and kroner paid); alone as a hider at Olaf Ryes plass (a bench next to a real bench; the game's hunter roamed and followed the whistles) and in the backyard (a bicycle in the row of real ones; the camera stops in front of the wall); leaving a match alone ends it at once. Online with two players on a local `wrangler dev` lobby: two whole 3-round matches (Olaf Ryes plass, then the backyard of Rathkes gate 1): the lobby and its admin, the roles taking turns (Ola, Kari, Ola), the hunter seeing the hider as a bench next to a real bench (the same heading to 0.001 rad, no avatar, no name tag), the forced whistle 30 s into the hunt with a ♪ on the hunter's screen, four hits decided by the hider (100 → 75 → 50 → 25 → 0), the find, the same result on both screens, the match result, both back in the ring, the reward (+50 kr) and badges. Cost near an arena, against `main`'s build at the same camera spots (shadow pass included): Haarklous plass 3,778 → 3,793 draw calls and 2.42 → 2.45 M triangles, Olaf Ryes plass 389 → 404 and 894 k → 927 k, the backyard 300 → 308 and 971 k → 994 k. The music's level matches the other tracks (−26 dB RMS, minigolf −22.5). Not checked: a real controller, sound by ear, the frame rate on the user's PC, more than two players online, the game's players seen by somebody who joins a match started alone.
- **Status:** PR #125, on `main` and live (15 Nov 2026, Worker version c4f59555). Checked by the coordinator before the merge: 281 Node tests pass, the built game starts in headless Chrome with no console errors; after the deploy the live page is byte-for-byte the build of the merge commit.

### 2026-11-15 · `main` is live with the six features of 15 Nov (PRs #117–#122)
- **What:** six features, each with its own issue and pull request, are merged into `main` and deployed, one after the other:
  - Friends (issue #115, PR #117).
  - Rathkes gate 1C: records, sofa and TV, chairs, lava lamp (issue #116, PR #118).
  - A lot more parked vehicles (issue #113, PR #119).
  - Flat streets with kerbs (issue #112, PR #121).
  - Metro, bus and tram on a timetable (issue #111, PR #120).
  - Minigolf at the real courses, with the Oslo Camping bar (issue #114, PR #122).
- **Why:** the user's goal (15 Nov 2026): "create issue, build and deploy the following, in separate prs", with the building handed to cheaper subagents (one Opus agent per feature, each in its own worktree; the coordinator reviewed, merged and deployed).
- **How they were joined:** each later pull request merged the newer `main` into its branch and was checked again on the joined build before it went in:
  - Buses and trams against the parked vehicles: 730 of 7,467 parked places that stood in a bus or tram lane are left empty.
  - Parked cars, stops and the bar entrance on the flat streets with the 12 cm kerb.
  - The minigolf courses clear of stops and parked vehicles.
- **Checked:**
  - After every merge: the build from the merge commit in a clean worktree, and the live page byte-for-byte the same as that build.
  - The joined build starts in headless Chrome with no console errors (friends, the parked fleet, the living room, transit and minigolf all present; 8,151 vehicles).
  - Node tests: 267 pass on the last branch before its merge.
  - `/api/friends/ws` answers 401 without a log-in.
- **Not checked:** a real DualShock 4, sound by ear, the frame rate and the start-up time on the user's PC (the ground part of start-up measured 12.5 s against 9.6 s before the flat streets, one run each on a busy PC), friends with real accounts on the live site.
- **Status:** live (Worker version eed5db67).

### 2026-11-15 · Minigolf at the real courses, and the minigolf bar Oslo Camping (issue #114)
- **What:**
  - Four real minigolf courses, each at its real place, playable with the controller or keyboard and mouse:
    - **Torshov minigolfpark** (Hegermanns gate 25, Christiania Minigolf Club): 18 Eternit lanes in its real 45 × 14 m strip, the real kiosk, a fence with a gate and a MINIGOLF sign, benches. A ticket costs 90 kr (children 60) at the table by the kiosk.
    - **Grünerløkka Minigolfpark** (Søndre gate 1, the same club): 18 lanes in its real fenced ground, its hut as the kiosk, 90 kr.
    - **Jordal park**: the small free course in the park (three short holes, no ticket).
    - **Oslo Camping** (Møllergata 12, in Fredshuset): the minigolf bar. You walk in from Møllergata through the shop window front under the OSLO CAMPING sign. Inside: a bar counter with a bartender, taps and a back bar full of bottles, stools, picnic tables by the window, tents and camping chairs, string lights under a black ceiling, 11 felt holes upstairs, and a stair down to 7 more holes in the basement ("SKOGEN", with pine trees). A round costs 155 kr, as on the real price list.
  - At the bar you buy pils, cider, wine, moroslush, a shot, a soda or a toast with the game's money. Drinks make you drunk like the beer at home (+30 s each). The bartender follows the Norwegian serving rules: alcohol only while the bar is open and within Oslo's serving hours (beer and wine 06–03, spirits 13–03), and no alcohol at all for someone who is obviously drunk (you get a soda instead).
  - Playing: buy a ticket, go to any tee and press □ / E. Aim with the right stick or the mouse (the left stick fine-tunes); hold R2 or the left mouse button – the power meter goes up and down – and let go to putt. A dashed aim line shows the way. L2 / right mouse shows the whole lane from above. The camera follows the ball.
  - Real-feeling ball: it rolls and slows, curves on slopes, rolls back down a ramp that is too steep for its speed, bounces off the rails with some speed lost, rattles round the rim and lips out when it is too fast, and drops when it is slow enough. Every lane is different: pyramids, an angle wall, a double wave, a plateau, the lightning zigzag, a windmill whose blades block the gap part of the time, a middle hill, a loop (you need speed), a bridge over water (falling in costs a stroke), a volcano, a tube, a wall with three small gates, a sloping lane, a bowl, bumpers, a bank shot and an uphill finish; at Oslo Camping they are dressed as a tent, a caravan door, a campfire and a canoe over a lake.
  - Par for every hole, at most 7 strokes (after six strokes not holed, 7 is written), a scorecard in the corner and a full scorecard with the total against par at the end. Walk to the next tee after each hole (□ takes you there); the minimap shows the course.
  - A hole in one pays 50 kr, a round at or under par 100 kr. Best rounds per course are saved with your progress. Three new badges: *A round of minigolf*, *Minigolf ace* and *Camping in Møllergata*.
  - Its own music ("Putting Green Swing"), also inside Oslo Camping, and sounds for the putt, the rails, the rim, the cup and the loop.
  - The courses are on the map (⛳). Online, the others in your lobby see you standing at the lane and see your ball (pink) rolling.
  - The world is bigger by a small piece west of Youngstorget (Møllergata, Torggata, Grubbegata), so that Oslo Camping is inside it.
- **Why:** the user (15 Nov 2026): "Create minigolf courses where there actually are minigolf courses. If its in a bar, then create the bar."
- **Research (sources):**
  - OpenStreetMap, Overpass `leisure=miniature_golf` in the Oslo box (15 Nov 2026): Torshov minigolfpark (way 72563100, kiosk way 801539736), Grünerløkka Minigolf park (way 44044598, fenced), a free course in Jordal park (way 1297710953, fee=no), Oslo Camping (node 4958723297, amenity=pub, indoor=yes, inside Fredshuset way 183822363).
  - minigolfparken.no (Christiania Minigolf Club): Grünerløkka Søndregate 1 and Torshov Hegermans gate 25, 18 holes each, 90 kr adults, 60 kr children, every day 12–21 in the season (last start 20:00). A 2015 blog post and VisitOSLO: Grünerløkka is an Eternit competition course approved by the Norwegian Minigolf Federation, open in the summer half-year.
  - campingen.no/oslo: Oslo Camping, Møllergata 12: indoor 18-hole course and bar, 155 kr adults (students 130, children 120), Mon–Tue 13–22, Wed–Thu 13–24, Fri 13–01:30, Sat 12–01:30, Sun 12–22, 20-year limit after 19:00; beer, wine, spirits and "moroslush". Reviews (Tripadvisor via search): 11 holes upstairs, 7 downstairs; "creative" holes.
  - Inside the world but not built: none. Outside the world (not built): Marienlyst minigolfbane (Kirkeveien 92), Underground Golf Club Majorstua, Søylehuset café og minigolf at Ekeberg, the Lindøya course, and an unnamed course at Nydalen.
- **Decisions (Claude's, say if you want them changed):**
  - Oslo Camping was 40–80 m outside the world's west edge. Instead of leaving the bar out (or moving it), the world got a small new map patch there (192 × 288 m, 8 KB), so the bar is in its real building at its real address. The vehicles' places are worked out without the new patch, so no vehicle changed number or place.
  - The real lane plans are not published, so the lanes are laid out in rows inside each real outline, with the standard Eternit obstacle kinds in my order. The outdoor lanes are 5.6 m (real Eternit lanes are about 6.25 m) so two rows fit Torshov's narrow strip.
  - Jordal park's course is a tiny area in OpenStreetMap with nothing more known about it: I made three short free holes.
  - Inside Oslo Camping I kept the real split (11 holes up, 7 down) and made the decor camping-themed (tents, picnic tables, a caravan, a campfire, a canoe); the basement is dressed as SKOGEN (the club that uses it).
  - The courses are open whenever you play (like the shops in the game). The drinks follow the bar's real opening hours and the law. The drink prices are my estimates (no price list found): pils 119 kr, cider 109, wine 145, moroslush 129, shot 135, soda 49, toast 89.
  - Paying for a round: you pay the adult price. The ticket lasts until you finish or quit the round.
  - Playing together in turns is not built: each player plays their own round; the others see you and your ball.
- **Where:** `game-minigolf.js` (new), `minigolf-data.js` + `tools/make-minigolf.py` + `assets/osm/minigolf-osm-2026-11-15.json` (new), `mollergata-data.js` + `assets/osm/mollergata-*` (new map patch), `game-main.js` (wiring, prompts, the shared clock, other players' balls), `game-music.js` (the new track), `game-audio.js` (sounds), `game-badges.js` (records and badges), `index.html` (scripts, help), `README.md`, `docs/HANDOFF.md`, `tests/minigolf.test.cjs` (new), `tests/badges.test.cjs`.
- **Checked:** Node: 267 tests pass (on the build merged with main) (12 new in `tests/minigolf.test.cjs`: a straight putt holes, too fast lips out, the wall bounce angle, slopes, loop / windmill / water, every lane kind holed by a simple player within par + 2 on the outdoor and the indoor lane, the scorecard and max 7, the serving rules, the real OSM places, lanes inside their outlines and apart, no road or building on a course, the bar notch and the rooms, the records and badges). In headless Chrome with a simulated DualShock 4 (the walk, □ at the kiosk / bar, the right stick to aim, R2 held and let go): Torshov holes 1–3 (1, 2, 2) and 7–9 (windmill 1, hill 2, loop 2), Grünerløkka 1–3 (1, 1, 2), Jordal park a full round (1, 1, 1, the end scorecard, the round badge and 100 kr), Oslo Camping 1–3 upstairs (1, 1, 2) and, after walking down the stair, 12–14 in the basement (1, 1, 1); tickets paid (90 / 155 kr), a hole in one paid 50 kr. At the bar: two pils served (119 kr each, +30 s drunk each), the third refused as obviously drunk (§ 8-11). Walking from Møllergata over the 12 cm kerb, up the entrance ramp into the bar. Online with two players on a local `wrangler dev` lobby: the second player saw the first standing at the Jordal lane and the ball (`st.golf`). The vehicle list is the same as on `main` (8,149 vehicles, the same places); no parked vehicle, bike rack, tram / bus stop or shelter on a course, a kiosk or at the bar's door (the nearest stop is 67 m from Torshov). Draw cost of a course when near (hidden beyond 260 m, the bar beyond 450 m): about 41 draw calls (30 in the shadow pass) and 47 k triangles (Torshov, Grünerløkka), 42 / 41 k for Oslo Camping, 4 / 4.5 k for Jordal. Not checked: a real controller, sound by ear, the frame rate on the user's PC.
- **Status:** PR #122, on `main` and live (15 Nov 2026, Worker version eed5db67).

### 2026-11-15 · Metro, bus and tram that run on a timetable (issue #111)
- **What:**
  - Ruter's real trams, buses and metro trains drive through the game world on their real lines and stop at their real stops: trams 11, 12, 13, 17, 18 and 19, metro lines 1–5, 21 city bus lines (20, 21, 23, 24, 26, 28, 30, 31, 34, 37, 54, 58, 60, 68, 70, 71, 74, 81, 83, 85, 89) and 10 night bus lines. 130 stops, 246 stop poles (168 with a shelter), 10 metro stations.
  - They come about as often as the real ones and always at the same times: trams every 10 minutes by day (20 in the evening, 15 on Sundays), each metro line every 15 minutes, bus 31 every 5, buses 20 and 21 every 6, others every 8–30 minutes; fewer early, late and at weekends; none at night (01:00–05:30), except the night buses on Friday and Saturday nights. Oslo time, summer time included.
  - They speed up, drive, slow down for curves and brake, and stand about 20 seconds at every stop with the doors open on the stop's side.
  - The look: the blue SL18 tram (five sections), red Ruter buses (articulated on the busy lines), the white-grey MX3000 metro train (six cars), each with its line number and destination on the front, the back and the side. Rails and the contact wire where the trams run.
  - Every stop has a pole with its name and a glass shelter where there is room, with a live board: the next five departures (line, where it goes, minutes). □ / E at a stop opens its timetable: every line, where it goes, the next four times, and (↑ ↓) all the stops that follow with the minutes to each.
  - The map shows every line in its colour, every stop, the metro stations (orange T) and their entrances; the minimap too.
  - Riding: □ / E at an open door gets you on (a ticket is 46 kr from your money and is valid 60 minutes on everything). You sit inside and look around; the top of the screen shows the line, the next stops and their times. □ / E gets you off when the doors open at a stop. Before a line leaves the map you are told and put off at the last stop.
  - Online, everybody in the lobby sees the same vehicle at the same place, and the others who are riding sit in it.
  - The metro: Carl Berner, Løren, Tøyen, Grønland, Jernbanetorget and Helsfyr are underground: a pavilion with the T sign at the real entrance, a stair down, a corridor to a bridge over the tracks, stairs down to the platforms, a 120 m hall with the name, boards, posters and benches; the trains come in through the tunnel. Riding in a tunnel you see the tunnel. Sinsen, Hasle, Økern and Ensjø (in its cutting) are open stations.
  - Where a train goes from the open into a long tunnel: a concrete tunnel mouth with a dark inside, walls along the track in front of it and a covered stretch that goes on until the ground is over it (13 mouths: by Sinsen, Hasle, Økern, Ensjø and Helsfyr). The train drives into the dark; you cannot walk in.
  - Trams, buses and trains are solid: they push you aside, and a car cannot drive through them. Parked cars that stood in a bus or tram lane were moved to the kerb; the new parked vehicles of issue #113 leave out a place that is in a bus or tram lane.
- **Why:** the user: "implement metro, bus and tram. they should arrive regularly, e.g. similar to their real time tables. doesnt have to be actual real-time. Make a time table at each stop/make it easy to know where they go and when they come."
- **Decisions (Claude's, say if you want them changed):**
  - The lines, stops and directions are OpenStreetMap's (fetched 15 Nov 2026). Where OSM is old, the game is too: line 5's route in OSM still goes round the city twice (via Sinsen and Carl Berner), and lines 4 and 5 meet at Løren the way OSM has them.
  - Left out: express buses (E lines), regional buses (100 and up), the airport bus. The night buses are in, on Friday and Saturday nights.
  - Timetables are not the real minute-by-minute ones: they are regular departures at the real frequency, the same every week. The trams' frequencies are OSM's interval tags; buses' are the usual Ruter frequency, rounded.
  - Lines that share a stop are spread out so two seldom stand at one pole at once (about 1 in 20 arrivals still overlap).
  - A ticket costs 46 kr (Ruter's single ticket for zone 1, 2026) and lasts 60 minutes, like the real one. It is paid from the money you have, when you get on. No ticket inspectors.
  - You ride only inside the game's map. A tram or bus that drives off the map takes no passengers from its last stop on the map.
  - The metro stations' layout is one plan for all (a hall under the street, a bridge with stairs to the platforms), placed at the real place with the real entrance; not the real stations' inside. Løren has no entrance in OSM, so its pavilion stands beside the platforms. Ensjø, half covered in a cutting, is an open station. Where the real entrance is right over the platforms (Helsfyr), the pavilion stands a few metres away at the hall's edge. Depth: 9–20 m under the street, from OSM's layer.
  - Buses and trams are kinematic: they do not stop for you or for cars (they push you aside).
- **Where:** `tools/fetch-transit.py` and `tools/make-transit.cjs` (new), `assets/osm/transit-osm.json.gz` (new), `transit-data.js` (new, generated), `transit-timetable.js` (new: the timetable, pure), `transit-models.js` (new: vehicles and stops), `transit-stations.js` (new: metro stations, pure plan), `game-transit.js` (new: vehicles, stops, boards, timetable panel, riding, map, stations), `game-main.js` (wiring), `game-map.js` (an overlay hook), `index.html`, `README.md`, `tests/transit.test.cjs` (new).
- **Checked:**
  - Node tests 226/226 (9 new in `tests/transit.test.cjs`): the real lines are there with their stops in order; Oslo time and summer time; tram headways 10 / 20 min and none at night, metro 15, bus 20 every 6, night buses only on Friday and Saturday nights; a run speeds up, never goes back and stands 20 s with the doors open; two computers get the same vehicles at the same places; the next departures match the vehicle that comes; lines sharing a stop seldom stand there together (under 12 % of arrivals within 20 s); for every underground station a walk with the game's collision from the pavilion down the stairs, along the corridor, over the bridge and down to the platform.
  - In the browser (headless Chrome, the built single file offline, and two players online on a local `wrangler dev`):
    - Torshov: □ at the stop opened the timetable (11, 12, 18 both ways and bus 20, minutes and times, the stops that follow); the board on the shelter shows the next departures.
    - Got on tram 12 at Torshov (46 kr paid, 500 → 454 kr), rode with the next stops and times at the top of the screen, got off at Olaf Ryes plass with □ / E when the doors opened.
    - Metro: walked onto Carl Berner's platform (the world above hidden, the hall lit), line 5 to Sognsvann came in through the tunnel and stopped at the platform with its floor level with it, got on (46 kr), rode through the tunnel at 45 km/h and got off at Tøyen.
    - Online: player A got on tram 11; player B saw A sitting in it (0.9 m from the section's middle, seated) and the tram leaving with A in it.
    - An articulated bus 30 stood at the kerb with its right-hand doors open next to the pole and shelter; trams run on drawn rails under the contact wire; Sinsen (open station in its cutting) has its platform and canopy; the map and minimap show the lines, stops and T stations, with a line in the legend.
  - Parked vehicles: 63 that stood in a bus or tram lane were moved sideways to the kerb, 1 could not be moved; all 684 vehicles keep their numbers.
  - Draw calls and triangles at five fixed camera spots, the same frame state before → after (the loop stopped, so every parked car near was drawn too): home 2881 → 2894 (2.446 → 2.450 M triangles), Torshov stop 1344 → 1383 (1.483 → 1.489 M), Olaf Ryes plass 1385 → 1418 (1.663 → 1.672 M), Carl Berners plass 1366 → 1430 (1.544 → 1.552 M), Tøyen 1393 → 1418 (1.083 → 1.093 M). The vehicles, stops, rails and stations add 13–64 draw calls and 4–10 k triangles, depending on what is near. The timetable takes about 0.1 s to set up when the game starts.
  - After merging main (friends, the living room, about 7,500 parked vehicles, flat streets with kerbs): Node tests 255/255. In the browser on the merged build: buses and trams drove past parked vehicles for 75 s at each of three places (Torshov, Olaf Ryes plass, Carl Berner) with no overlap (306 + 168 checks; the nearest was bus 20 2.9 m from a parked car); 730 of the 7,467 new parking places (10 %) are left out because they stand in a bus or tram lane (they keep their numbers); the stop pole, shelter and board stand on the raised pavement, the rails lie 2.5 cm over the flat road, Carl Berner's pavilion stands over its stair. A line 1 train was seen driving into the tunnel mouth at Helsfyr.
  - Live, two spots, main → this branch (8 s each, headless, the shared PC): Torshov stop 207 → 298 draw calls (5 trams and buses near), 1.248 → 1.258 M triangles, CPU 26.4 → 29.6 ms a frame; Olaf Ryes plass 239 → 265 calls (no vehicle near; stops, rails), 1.282 → 1.300 M triangles, 26.6 → 27.8 ms. The CPU time moved ±3 ms between runs of the same build (with the transit hidden: 31.3 and 27.7 ms); the transit's own work is about 0.3 ms a frame. Each stop is merged to one mesh per material.
- **Not done / not checked:** real minute-by-minute timetables (the frequencies are); the ground in front of a tunnel mouth is not dug out (the walls stand on the ground and the track stays at ground level up to the mouth); the escalators beside the stairs do not move; trams and buses do not stop for people or cars; a car someone parks on the rails is driven through; not tried with a real DualShock 4; frame rate on a real laptop not measured (the shared PC's GPU is busy).
- **Status:** PR #120, on `main` and live (15 Nov 2026, Worker version eed5db67).


### 2026-11-15 · Flat streets with clear edges (issue #112)
- **What:**
  - Every car street is flat across its width and smooth along its length. It still climbs and falls with the real hill, but the bumps from the height grid are gone, so driving is calm. Where streets meet, the bigger street keeps its line and the smaller one bends to meet it, so junctions have no steps.
  - Pavements stand 12 cm above the road. Between them there is a real granite kerb: an 18 cm light stone strip and a 12 cm vertical face. A car going over it bumps; you step up onto it when walking.
  - The edges are sharp at every distance, with or without the aerial photo. The road is dark asphalt, the kerb light granite, the pavement asphalt or granite slabs by part of town. Big roads with no pavement (Ring 3, Trondheimsveien at Sinsen) have a white edge line.
  - What you see is exactly what wheels and feet stand on: the ground you see is cut from the same surface the game uses for walking, driving and parking.
  - Next to a street the ground goes back to the real terrain over a few metres. Buildings reach down to the new ground, so no gaps open under them.
- **Why:** the user: "FIx the roads, make cleare boundaries of where the road goes along the edges. And make the road less rough (make it flat) - right now its very bumpy."
- **Decisions (Claude's, say if you want them changed):**
  - Kerb 12 cm high and 18 cm wide (typical Oslo granite kerb). Pavement widths as before (issue #67).
  - The street's height along its length is the real ground smoothed over about 8 m. Real hills and crests stay; noise shorter than about 20 m goes.
  - At a junction the street with the higher class (then the longer one) wins. A street with no pavement meets the ground beside it at the same level.
  - Under a bridge (where the real ground drops more than about 1.5 m below the street line) the ground is not filled in; the bridge decks are as before.
  - The district ground is now built when you come within 1 km instead of all at the start, so the start is not slower.
- **Where:** `road-surface.js` (new: the streets, the ground surface and its mesh), `surroundings.js` (uses it for the ground, the ground tiles and building walls), `city-textures.js` (the ground shader draws road, kerb, pavement and edge line from the street geometry), `index.html`, `tools/road-roughness.cjs` (new: the measurements), `tests/roads.test.cjs` (new), `README.md`, `docs/HANDOFF.md`.
- **Checked:**
  - Eleven real streets in all five map patches, before (the raw height grids) → now, measured along the centre line at 1 m steps (`node tools/road-roughness.cjs`):

    | Street (patch) | bumps, mm (RMS of 2nd difference) | cross-fall, % | car at 40 km/h, m/s² (RMS) |
    |---|---|---|---|
    | Vogts gate (Torshov, 354 m) | 9.5 → 2.3 | 1.38 → 0.06 | 2.32 → 0.72 |
    | Sandakerveien (Torshov) | 9.6 → 0.8 | 1.93 → 0.02 | 1.19 → 0.31 |
    | Agathe Grøndahls gate (Torshov) | 8.0 → 1.8 | 2.09 → 0.44 | 1.85 → 0.49 |
    | Hegermanns gate (Torshov) | 7.4 → 1.7 | 1.94 → 0.18 | 1.28 → 0.61 |
    | Trondheimsveien (Gamle Oslo) | 5.0 → 2.0 | 1.31 → 0.23 | 1.07 → 0.59 |
    | Thorvald Meyers gate (Grünerløkka) | 1.7 → 0.8 | 2.66 → 0.09 | 0.52 → 0.36 |
    | Grønlandsleiret (Gamle Oslo) | 4.0 → 0.8 | 2.40 → 0.03 | 1.49 → 0.15 |
    | Økernveien (Gamle Oslo) | 19.1 → 1.4 | 5.36 → 0.12 | 6.16 → 0.41 |
    | Sinsenveien (Sinsen / Løren) | 9.6 → 1.4 | 4.00 → 0.19 | 2.02 → 0.58 |
    | Ulvenveien (Økern / Ulven) | 5.7 → 1.0 | 1.08 → 0.03 | 1.41 → 0.59 |
    | Treschows gate (Myrens) | 4.4 → 1.9 | 0.75 → 0.08 | 1.92 → 1.26 |

    At 60 km/h the car's vertical shaking is 0.07–2.0 m/s² RMS (was 0.9–10.8), and it no longer leaves the ground on Sinsenveien and Økernveien. The side-to-side rocking of the view (roll rate) is 0.2–1.8 °/s (was 1.6–20).
  - Node tests 246/246 after merging `main` (4 new: limits for the sample streets, the 12 cm kerb on both sides, the drawn ground equals the ground you stand on within 5 mm, the real terrain away from streets).
  - The parked vehicles (issue #113): of 6,253 kerb places, 6,021 are fully on the road beside the kerb and 14 have wheels on two levels (junction corners). In the browser in six places (Torshov ×2, Grünerløkka, Grønland, Sinsen, Ulven, 252 cars) the wheels are within 1–5 cm of the surface; 3 cars stand across a level change of 12 cm.
  - Found and fixed on the way: 121 streets near the edge of the old square (Rødstuveien, Schouterrassen, Askergata …) were in the patches' data but not in the old square's, so they had no street surface; now they do.
  - Drawing cost at the same ten camera spots, `main` → this branch (both with the parked vehicles): draw calls the same or +1 to +3 (the old square's ground is now eight tiles the camera can skip); triangles 2–7 % fewer in Torshov, Grünerløkka and Sinsen, 9–10 % more in Grønland, Ulven and Økern (kerb faces and cut pieces), +2 % on Trondheimsveien.
  - Start-up on this (very busy, shared) PC: the ground's part took 9.6 s on `main` and 12.5 s here in one run each; the numbers jump a lot between runs, so it is not measured well. The district ground is no longer built at the start (only when you come within 1 km).
  - Doors of the nine stair towers: the pavement outside is now 12 cm below to 6 cm above the threshold (was 7 cm below to 3.5 cm above).
  - In the browser (headless Chrome): pictures at street level and from the driver's seat in Torshov, Grünerløkka, Grønland, Sinsen, Økern and on Trondheimsveien, before and after, with and without the aerial photo, and in dim evening light.
- **Status:** [PR #121](https://github.com/jonatsl/haarklous-online/pull/121), on `main` and live (15 Nov 2026, Worker version eed5db67).
### 2026-11-15 · A lot more vehicles around the city (issue #113)
- **What:**
  - About 7,500 more parked vehicles you can drive, in every part of the world (planned numbers; a few are left out in the game where it keeps a place free): Torshov 1,246, Sagene / Myrens 112, Grünerløkka 903, Tøyen / Kampen 612, Grønland and the centre 553, Ensjø 373, Sinsen / Løren 274, Økern / Ulven 538. About 6,250 stand by the kerb, 1,350 in real car parks, and taxis wait at the taxi ranks. That is 20 times the 367 cars of issue #105. Grünerløkka has fewer than you might expect because OpenStreetMap marks many of its kerbs as no parking, and its tram streets have none.
  - Many kinds, in Oslo proportions: small cars, electric hatchbacks, electric saloons, estate cars, SUVs (the most), vans, a few pickups and lorries, taxis, and motorcycles. Colours mostly white, black, grey and silver, like Norwegian cars. More vans, pickups and lorries in the industrial parts (Økern, Ulven, Løren, Ensjø).
  - About 800 bicycles and 220 mopeds at the real bike racks (and a few mopeds at the kerb). They are locked: □ next to one says so.
  - The kerbs fill in runs, the way people park: a row of cars, a gap, another row. On a one-way street cars park on both sides, facing the one way; otherwise on the right-hand side, facing the traffic.
  - From OpenStreetMap where it says something: kerbs marked "no parking" stay empty, car parks are filled in rows of bays, parking lanes mapped as areas get a row of cars. Main roads (secondary, primary, trunk) have no parked cars unless the map says so.
  - Never on a crossing street's corner (5 m from its kerb), before a pedestrian crossing (5 m), at a bus or tram stop (20 m), in front of a driveway, gate or entrance, on tram rails, beside a railway, in a building, on a tree or a street lamp, in water, on a job's stopping place (the taxi's ring; the taxi stops beside a parked car), on the driving test's route, on the airstrip, at the bike docks, or on another vehicle.
  - Every car, van, SUV, taxi and pickup drives like the cars we have (førerkort B, passengers, the taxi job, the gust pushes them). A lorry needs class C. A motorcycle needs class A and rides as the Honda CBF600S, in its own colour. Inside you sit behind a wheel with your hands on it, at the right height for the vehicle.
  - Parked vehicles are solid for walkers and for anything you drive, and stand level on the ground with all wheels down.
- **Why:** the user (15 Nov 2026): "Place a lot more vehicles around the city." Issue #105 had put 367 parked cars out, two in every 300 m square.
- **Decisions (Claude's, say if you want them changed):**
  - How many: kerbs 30 % full on average (55 % where OpenStreetMap marks a parking lane), car parks 40 %, bike racks 60 %. That gave about 7,500 motor vehicles, which looks like a parked street without filling every place. More or fewer is one number each (`FILL` in `game-parking.js`, then `node tools/make-parking.cjs`).
  - All motor vehicles can be driven; bicycles and mopeds cannot (they are someone's, and city bikes and e-scooters are for hire).
  - Ordinary streets (residential, tertiary) park on both sides, narrow ones (unclassified) on one side, living streets and main roads on none, unless OpenStreetMap says otherwise. Only 271 streets in the area have parking tags, so this rule decides most streets.
  - The rules come from the Norwegian traffic rules (5 m from a junction and before a crossing, 20 m from a bus stop) and the game's own places.
  - Lorries park only by wide streets and in the industrial parts. They need class C (as the site's tipper).
  - The 367 cars of issue #105 and the 30 near home are as they were.
- **How it is built (performance):**
  - The plan is made once by `tools/make-parking.cjs` and stored in `parking-data.js` (134 KB): the game does not work it out at start.
  - All parked vehicles are drawn as instances: one near model (shaped, within 75 m) and one far model (two boxes, to 650 m) per body type, about 20 draw calls for all of them. A vehicle gets its full model (body, turning wheels, the hatchback's interior with the steering wheel and hands) only when somebody drives it, and goes back to an instance when it has stood still out of the way for 4 seconds.
  - The parked ones are one collision layer, changed one vehicle at a time. Collision floors are now found by area (each step of a walker looked at all ~960 floors before; 5 times faster).
  - Each place is checked against the collision world and set on the ground (taken from the game's ground at run time) when it first comes in sight, a few milliseconds a frame.
- **Online:** the new vehicles come after every older vehicle (numbers 684 onward), so the old numbers stay. Every computer has the same list (it is in the game file); a place that fails the game's own check on a computer keeps its number and stays empty. The lobby server has no limit on vehicle numbers.
- **Where:** `game-parking.js` (new: where they stand, pure), `game-fleet.js` (new: models, drawing, drivable parked vehicles), `parking-data.js` (new, generated), `tools/make-parking.cjs` (new), `assets/osm/parking-osm-2026-11-15.json.gz` (new), `game-main.js`, `game-vehicles.js` (models made on demand, shared interior), `walk-collision.js` (parked layer, floors by area), `game-licences.js` (lorry: class C), `game-jobs.js` (taxi sign height), `index.html`, `README.md`, `tests/city-cars.test.cjs`.
- **Checked:**
  - Node tests 226/226 (9 new): kerb side and direction, one-way streets and "no parking" tags, junctions / crossings / bus stops / gates / trams / buildings / other vehicles, car parks and parking lanes, taxi ranks and bike racks, the real map (7,609 motor vehicles, every district, every kind, none on a carriageway, tram line, building, bus stop, job stop or another vehicle), the stored plan is up to date, the game's kept-free places, the old vehicle numbers.
  - In the browser (headless Chrome, simulated controller): 8,149 vehicles in all (684 before); the first 684 are the same as before (same kinds, names and places); a black estate car in Grünerløkka: "□ Drive the black estate car", you sit inside with the wheel and hands, 42 km/h after 3.5 s, brake, □ gets you out; walking away it went back to an instance within 8 s and stayed solid; walking into a parked SUV stops you at its side (1.14 m from its middle, half its width plus your own); "🔒 Someone's blue bicycle – locked".
  - Draw calls and triangles at five fixed camera places (main, far and shadow passes), before → after: home street 1,950 → 1,974 calls, 1.562 → 1.596 M triangles, Grünerløkka 236 → 262, 0.822 → 0.894 M, Gamle Oslo 216 → 236, 0.617 → 0.659 M, Økern 256 → 250, 0.827 → 0.853 M, 300 m over Grünerløkka 742 → 760, 1.651 → 1.735 M.
  - CPU time per frame (median of 60, the game's own frame function): before 48–51 ms (Grünerløkka), 58–70 ms (home), 44–49 ms (Gamle Oslo); after 32–46, 58–59 and 35–51 ms – no slower on this busy shared PC (the faster floor look-up pays for the rest).
  - Start-up: the fleet takes about 0.3 s (unpack, the kept-free places, 7,500 vehicles made without models, the collision layer). The game file grows by about 200 KB (6.64 → 6.85 MB).
- **Not done:** the parked vehicles stand still (no traffic). Their windows are tinted (you do not see in from outside). Not tried in a live lobby with two players (the list and numbers are the same file on every computer).
- **Status:** PR #119, on `main` and live (15 Nov 2026, Worker version eed5db67).

### 2026-11-15 · Rathkes gate 1C: records, sofa and TV, chairs you can move, lava lamp (issue #116)
- **What:**
  - **Record player** (on the teak wall unit in the living room): □ / E puts a record on. The platter turns, the arm swings in, the needle lands with a crackle, then the music plays. □ again: the next record; after the fourth: stop. The name of each record shows on screen.
  - Four records, each a new piece made with the game's own synth: «Søndagsjazz» (Trio Herslebs, a jazz trio), «Bossa på Løkka» (Akerselva Kvartett, bossa nova), «Lavalampe» (Disko Herslebs, soul and disco), «Fjellvise» (Rathkes Spellemenn, a folk waltz). 69–80 s each; they repeat.
  - The music comes from the record player: loud next to it, softer across the room, faint and muffled in the other rooms, nothing outside the flat. The game's own soundtrack steps back while you hear it.
  - **Sofa:** □ sits you down on one of its three seats, facing the TV. On the sofa □ is the TV's button and ✕ / Space stands you up.
  - **TV:** □ (on the sofa or standing at the TV): on, next channel, off. Four channels with a moving picture: news with a ticker, football (now and then a goal), a nature film, and the weather with the game's real weather from MET Norway. Each has a quiet sound to match, and the screen lights the room.
  - **The chairs:** tap □ on a chair to pick it up; you carry it in front of you. □ puts it down in front of you, turned the way you face. It will not go into a wall, onto furniture or another chair, into a doorway or into another room than yours (the prompt says why). Hold □ on a chair to sit on it. The six dining chairs, the leather sling chair and the folding chair in the navy bedroom can all be moved. A chair that stands blocks your way like other furniture.
  - **Fixed the chairs:** the leather sling chair was built wrong (arms tilted the wrong way, the seat floated between loose legs, the back lay forward like a lid). The dining chairs' backs floated 10 cm over the seats with nothing holding them. The folding chair's back posts stood loose and its cushion floated. All three are rebuilt from joined parts.
  - **Fixed the sofa:** its arm went 27 cm into the wall unit's cabinet. It now stands 25 cm further along the window wall and is 10 cm shorter.
  - **Lava lamp** (on the shelf above the record player): □ on / off. It warms up over a few seconds, the red wax rises and sinks, and a warm light falls on the shelf and the wall.
  - **Online:** the record, the TV channel, the lava lamp and where the chairs stand are shared. Everybody in the flat hears the same record at the same point. Others see a chair you carry in front of you. A player who joins later finds it all as it is.
- **Why:** the user: "Make it possible to put on music on the lp player in rathkes gate. also allow to sit in the sofa and watch tv. fix the chair in the living room, allow to move the chairs around. Make it possible to turn on the lava lamp in the living room shelf."
- **Decisions (Claude's, say if you want them changed):**
  - "The chair in the living room": the leather sling chair was clearly broken, so it is rebuilt; the dining chairs and the folding chair had the same kind of fault and are fixed too.
  - Tap □ carries a chair, hold □ sits on it (like ○: tap crouch, hold prone).
  - A chair goes down in front of you (not where you stand, where it would be in you), turned in 15° steps.
  - The records, band names, channels and news headlines are made up (no copyrighted music, no real TV channel).
  - The record player and the TV play in the world: they do not follow the music volume slider (turning the soundtrack down does not silence a record you put on).
  - Chair places, the record, the TV and the lamp are kept by the lobby while it is open; they are not saved between sessions (the real flat goes back to how it looks in the video).
  - Alone in an empty lobby, what you changed offline is sent up when you come online; joining someone else's lobby, their flat wins.
- **How it is built:** `game-rathkes-living.js` (new); the records in `game-music.js`; the chairs' and the furniture's collision as pure tables in `game-rathkes-living.js` and `game-rathkes-501.js`; a small general "shared thing" message in the lobby server (`cloud/src/index.js` `obj`: an id and a small value, kept for players who join later) – **the Worker changed**, so it must be deployed with the game.
- **Where:** `game-rathkes-living.js`, `game-rathkes-501.js`, `rathkes-501-data.js`, `game-rathkes.js`, `game-music.js`, `game-multiplayer.js`, `game-main.js`, `cloud/src/index.js`, `index.html`, `README.md`, `tests/rathkes501.test.cjs`, `docs/RATHKES-1C.md`, `docs/HANDOFF.md`.
- **Checked:**
  - Node tests: 224 pass (7 new in `tests/rathkes501.test.cjs`: the furniture's collision, every chair stands on the floor in one piece, the chairs start in free places, the rules for putting a chair down, every new thing can be reached on foot, the record and TV cycles and their timing, how loud you hear them where).
  - In the browser (headless Chrome, the simulated PS4 pad): □ on the record player put «Søndagsjazz» on, the arm swung onto the record and the music played (−21 dBFS at the record player, the soundtrack ducked to 10 %); all four records render without a bad sample (peaks 0.21–0.44). □ on the sofa sat me down facing the TV, □ there turned it on and through the four channels (pictures checked one by one), ✕ stood me up. Tap □ picked up a chair, □ put it down in front of me turned my way, walking into it stopped me at the chair; a wall and the dining table were refused with the reason on screen. Hold □ (0.65 s) sat me on a dining chair; standing up put me beside it, not under the table. □ on the lava lamp: it warmed up in 8 s, the wax moved, the light came on.
  - Online with a local `wrangler dev` and two tabs in one lobby: a player who joined later found the record, the TV channel, the lamp and the moved chair as they were; when the second player changed the record and carried the sling chair, the first saw both (the chair in front of the other avatar, not blocking); putting it down sent its new place; both work out the same point in the record from the lobby's clock.
  - Cost, same camera spots before → after: draw calls living room 1490 → 1510, at the shelf 1468 → 1479, hall 1536 → 1555, backyard 1424 → 1443; triangles about +2,200 (+0.2 %). Two point lights added once at the start (off = intensity 0).
  - Not checked: by ear (headless), a real DS4 and real frame rates.
- **Status:** PR #118, on `main` and live (15 Nov 2026, Worker version eed5db67).
### 2026-11-15 · Friends: add friends, see who is online, invite them or join their lobby (issue #115)

- **What:**
  - A new **Friends** list in the pause menu (L1 on the controller, N on the keyboard, or click). It needs an account; without one, or in the offline copy of the game, it says so.
  - **Add a friend** by their player name (the name in the lobby). Type it on the keyboard, or with the controller on an on-screen keyboard (✕ types, □ deletes, △ sends). The other player gets a message and accepts or declines in their list. You can cancel a request you sent and remove a friend (Remove asks once more).
  - The list shows which friends are **online** (green dot) and where they are: "lobby ABCD · 3/12 players", "in your lobby", "full", "playing (invite only)" or "Offline".
  - **Join** takes you straight into a friend's lobby. **Invite** sends a friend a message in their game ("Kari invites you to their lobby"); they press Options and then ✕ to come (the list opens on the invite), or "No thanks".
  - "Friends can join my lobby": on (the start) or off. Off = friends do not see your lobby code and can come only when you invite them.
  - Small messages at the top right: a friend request, a friend accepted, an invite, a friend came online. The pause menu's Friends button shows how many friends are online and a red number for new requests and invites.
  - Clear answers when something cannot be done: the lobby is full, the friend has left that lobby, the friend went offline, the invite ran out (after 2 minutes), the friend only lets people in by invite, no player has that name.
- **Why:** the user: "Allow to add friends, see when they are online and invite to your lobby/join their lobby."
- **Decisions (Claude's, say if you want them changed):**
  - **How a friend is found:** by account name plus a 4-digit number, like "Kari #1024". Account names are not unique, so the number tells two players with the same name apart. Your own number is at the top of your Friends list. The name alone is enough while only one player has it; if several have it, the game asks for the number. Nobody can see anybody's email.
  - **Friends can join you without asking** unless you turn that off. Invites always work.
  - **Limits:** 100 friends; 20 requests waiting for an answer; 50 requests waiting for one player; 20 tries to add a friend an hour (so nobody can test names by the thousand); after a "no", the same person can ask again after a day; an invite lasts 2 minutes.
  - **Online** means the game is open and logged in. Closing the game makes you offline for your friends at once; a game that just disappears (a sleeping laptop, lost network) counts as offline after about 2½–3½ minutes.
  - The "is online" message is not shown when somebody just reconnects (within 2 minutes).
  - Adding friends straight from the players in your lobby is not built: lobby names are not checked against accounts (a guest can call themselves anything), so it could add the wrong person.
- **How it is built:**
  - The server keeps the friends in one place for the whole game (a new Durable Object `Friends`, like the flats' owners). Each logged-in game keeps one connection to it; that connection is how friends see you are online and which lobby you are in, and how invites arrive within a second. Idle connections cost nothing on Cloudflare's free plan (they "hibernate"; the game's keep-alive every 25 s is answered by Cloudflare without waking the server).
  - It deploys with `npx wrangler deploy` alone (new migration v5 in `cloud/wrangler.toml`). No database change and no new secret.
- **Where:** `game-friends.js` (new: the list, the on-screen keyboard, the messages, the connection), `cloud/src/friends.js` and `cloud/src/friends-rules.js` (new), `cloud/src/index.js` (the route), `cloud/wrangler.toml` (binding `FRIENDS`, migration v5), `cloud/src/auth.js` (local tests only: a second test player by cookie), `game-main.js` (pause menu keys, lobby changes, account changes), `index.html` (the Friends button, help on the start and pause screens), `README.md`, `docs/HANDOFF.md`, `tests/friends.test.cjs` (new).
- **Checked:**
  - Node tests 226/226 (9 new): numbers per name, request / accept / decline / cancel / remove, asking back, unknown names, two players with one name, every limit, invites (only friends, only online, run out, left, full, offline), join (friends only, invite only, full, already there, offline), renamed accounts, and the game's list and on-screen keyboard.
  - In the browser (headless Chrome, two test players Kari and Ola on a local copy of the server): Kari typed "Ola" with the simulated controller's on-screen keyboard and sent the request; Ola got the message, opened the list with N and accepted with the mouse; both saw each other online with the lobby code; Kari invited Ola with the controller; Ola pressed Options (the list opened on the invite) and ✕, and was in Kari's lobby with her (both lists said "in your lobby", Ola saw Kari standing there with her name); Kari joined Ola's lobby with Join; with joining turned off Kari had no Join button and was told "invite only"; with 11 more test players in Ola's lobby it showed "full (12/12)" and joining was refused; Ola invited Kari and moved to another lobby before Kari answered: "Ola has left that lobby."; closing Ola's game showed her offline in Kari's list after 0.1 s (navigating her tab to another page: 9.6 s); a game that went silent without closing (no keep-alive) dropped off after 161 s; Ola opening the game again after more than 2 minutes gave Kari the message "Ola is online"; Kari removed Ola (asked twice) and both lists were empty.
  - A connection from another web site is refused.
  - Nothing new is drawn in 3D, so frame rate, draw calls and triangles are as before.
- **Not done / not checked:** a real account on the live site (Claude does not create accounts there), a real DualShock 4, and many players at once on the live server. No blocking of a player (declining and removing are there).
- **For the deploy:** nothing extra: `npx wrangler deploy` creates the new `Friends` object (migration v5). If another PR merged first also adds a migration v5, renumber this one to v6.
- **Status:** PR #117, on `main` and live (15 Nov 2026, Worker version eed5db67).

### 2026-11-15 · Flats you can buy, each owned by one player (issue #106)
- **What:**
  - 64 flats are for sale: the two flats on each of the four floors of the eight neighbouring stair towers round Haarklous plass (Sigurd Lies gate and Edvard Griegs allé). Before, their doors were fixed and "locked".
  - Each flat is a real place you walk into: a hall, a bathroom, one or two bedrooms, and a living room with a kitchen. The windows are real: you look out on the street on one side and the courtyard on the other.
  - Each flat is its own: its building, floor and side, its size (44–83 m², from the real building outline), 2 or 3 rooms, its own wall colour, floor and furniture colours, and its own price (4 600–11 100 kr; bigger and higher up cost more).
  - A green **TIL SALGS** sign hangs beside the door of a flat that is for sale. □ on the door opens it for a look. □ on the sign opens the menu: buy, or open the door.
  - Buying: you pay with the money you have earned. The flat is then yours alone: your name is on a brass plate beside the door, only you unlock it, and it is on your map ("Your flat").
  - Nobody else can buy your flat or open its door (it says "🔒 *name* lives here"). From the inside anybody can open the door, so no visitor is shut in.
  - One flat per player. □ on your own sign: sell it again for 80 % of the price; it goes back on the market.
  - The flat belongs to your account, so it is yours on any PC. You need an account to buy (pause menu → Account); without one, or offline, you can look but not buy.
- **Why:** the user: "At one point the players should be able to purchase an apartment, and that apartment should be unique to, and owned by, that player."
- **Decisions (Claude's, say if you want them changed):**
  - Which flats: the ones behind the doors that were already there, in the eight stair towers you can enter. Real addresses, a short walk from home. The home at 17A and Rathkes gate 1C are untouched.
  - Prices 4 600–11 100 kr (115 kr per m², × 0.9 / 1.0 / 1.08 / 1.16 for floors 1–4): something to save for (a delivery pays about 50–100 kr, the mission 400 kr).
  - One flat per account, and 80 % back when you sell.
  - A flat for sale is open for anybody to look at; it locks when somebody buys it.
  - The flats come furnished (plain furniture). Inner doorways have no doors.
  - The server keeps the list of owners in one place for the whole game, so two players can never own the same flat. The price is paid from the wallet in the game, like in the shops (the wallet is not checked by the server).
- **How it is built:**
  - `tools/make-homes.cjs` works out from the real building outlines how much room there is beside each stair tower, and writes the list `homes-data.js` (size, rooms, price, street).
  - The flats lie inside the buildings' solid outlines. The walk world now lets a solid have rooms hollowed out of it (`voids` in `walk-collision.js`).
  - From inside you see out because a building's outer wall is only drawn from the outside. So the windows need no special trick, and the buildings look the same from the street.
  - A flat's rooms are built when its door opens and thrown away a few seconds after you leave, so 64 flats cost nothing while you are elsewhere.
  - Server: a new Durable Object `Homes` (one for the whole game) with `/api/homes`, `/api/homes/buy`, `/api/homes/sell`.
- **Where:** `game-homes.js` (new), `homes-data.js` (new, generated), `tools/make-homes.cjs` (new), `stairwell.js` (real doorways and doors), `walk-collision.js` (hollow rooms), `surroundings.js` (marks the buildings), `game-main.js` (prompts, menu, buying, light, map), `cloud/src/homes.js` and `cloud/src/homes-rules.js` (new), `cloud/src/index.js`, `cloud/wrangler.toml` (migration v4), `index.html` (pause screen help), `README.md`, `tests/homes.test.cjs` (new).
- **Checked:**
  - Node tests 217/217 (9 new): the list of 64; every flat lies inside its building with its street wall on the facade; from the landing you can walk into every room of every flat and nowhere else; the building stays solid round the flats and between the storeys; doorways and furniture; who may buy; the server's rules (one owner per flat, one flat per account, selling).
  - In the browser (headless Chrome, simulated controller) against a local copy of the server, with two test players:
    - Kari with 500 kr: "You need 7 700 kr – you have 500 kr." With 10 000 kr: bought, 2 300 kr left, the plate says Kari, the door prompt is "Open your door". A second flat is refused by the game and by the server.
    - Ola (the other player): the plate says "Kari lives here", the door is locked, the server answers "Kari owns this flat". Ola bought the flat across the landing, walked in, closed the door from inside, walked through the rooms, and sold it again (6 300 kr back, the sign went back to TIL SALGS).
    - Offline (the single file): every flat shows for sale, you can look, and buying says it needs the online game.
  - Pictures of three flats (a 62 m² one on the 3rd floor, an 83 m² three-room one, a 44 m² one on the 1st floor).
  - Start-up: the walk world takes about 0.1 s longer to build. Frame rate as before.
- **Not done:** a real account on the live site buying a flat (Claude does not create accounts there) – the user's own first purchase is the real test.
- **Status:** on `main` (PR #109, merged 15 Nov 2026) and live (Worker version f8651516; the live page is byte-for-byte the build). Checked on the live site: `/api/homes` answers (no owners yet), buying without logging in is refused (401), and in the live game the sign, the menu ("Log in first") and walking into a flat's living room work.

### 2026-11-14 · Cars all over the city (issue #105)
- **What:**
  - 367 more parked cars you can drive, in every part of the city: the rest of Torshov (48), Sagene / Myrens (8), Grünerløkka, Tøyen, Grønland, Kampen, Ensjø and the centre (261), Sinsen / Løren (22) and Økern / Ulven (28).
  - About two in every 300 m square, at least 45 m apart, so there is a car within a couple of minutes' walk anywhere.
  - A street car stands in the road by the kerb, on the right-hand side, facing the way the traffic goes. About 70 stand in real car parks (OpenStreetMap's parking areas), along the car park's longest side.
  - None at a crossing, on tram rails, beside a railway, in or beside water, on a main road, in Construction City, on the driving test's route, or within 9 m of a vehicle that was there already.
  - They are ordinary cars: the same licence rule (førerkort B), passengers, taxi job, pushing.
  - The 30 cars near home (within 300 m) are as they were.
- **Why:** the user: "place more cars around the entire city". Before, the only cars were within about 330 m of Haarklous plass and in Construction City's garage.
- **Decisions (Claude's, say if you want them changed):**
  - Two cars per 300 m square. More is a one-number change (`per` / `cell` in `GameCityCars.plan`).
  - New cars park in the road at the kerb (the streets have clear roads, kerbs and pavements since issue #98). The 30 old ones still stand on the pavement side, so their places and numbers do not change.
  - All cars now share one model (only the paint differs). Building a car took 15 ms and 0.8 MB each; now 0.6 ms and next to nothing. So the game starts a little faster than before even with 367 more cars (the old 39 cars cost about 590 ms, all 406 now cost about 330 ms including finding the places).
- **Online:** the new cars come after every older vehicle (numbers 317–683), so the old numbers stay. The places are seeded and checked the same way on every computer, so a lobby agrees on them.
- **Where:** `game-city-cars.js` (new: where the cars stand, pure), `game-main.js` (builds them, the game's own check for room and slope), `game-vehicles.js` (one shared car model), `index.html`, `tests/city-cars.test.cjs` (new).
- **Checked:**
  - Node tests 208/208 (6 new: kerb side and direction, crossings / tram / railway / water / kept-free circles, car parks, at most two per square, the real map: 300–450 cars, every part of town, no two within 45 m, the same every time).
  - In the browser (headless Chrome, simulated controller): 367 city cars, 684 vehicles; every one stands on the ground (at most 0.14 m off), the nearest other vehicle is 10.8 m away; pictures in Grünerløkka, Grønland, Ensjø and Økern; a car in Grünerløkka refuses without førerkort B, then drives (45 km/h after 4 s), brakes, and □ gets you out.
  - Cars far away are hidden as before (3 of the 367 were drawn in Grünerløkka), so the frame rate is as before.
- **Status:** on `main` (PR #107, merged 14 Nov 2026) and live (Worker version fd25499f; the live page is byte-for-byte the build, and has the 367 cars).

### 2026-11-14 · Tidying: the live line, two issues and old branches
- **What:**
  - The "Live site" line names the deploy that is live now (Worker version 5a422a55, 7 Nov 2026, after PR #100). It still named the deploy after PR #92, although PRs #94, #96, #101, #103 and #100 were deployed since (their entries say "merged and deployed").
  - Issue #95 (the secret badge) is closed: PR #101 built it and it is live, but the PR did not close the issue.
  - Issue #39 (port the code to Rust or C#) is closed as won't do, as its label already said.
  - The branches of the merged PRs #96, #100, #101 and #103 are deleted on GitHub, and GitHub now deletes a PR's branch by itself when it is merged.
- **Why:** the user asked for the cleanup (14 Nov 2026).
- **Where:** `docs/DECISIONS.md`; GitHub issues, branches and the repository setting.
- **Status:** branch `docs/log-cleanup`.

### 2026-11-06 · Skydiving: lean forward and back, tricks, front risers that dive (issue #102)
- **What:**
  - Freefall: W / S (left stick up / down) lean you forward and back. Forward you track at about 25 m/s (was 19); back you slide backwards at about 7 m/s (was 5). Your view and your body lean with it, and the screen shows "TRACKING 26 m/s forward" or "BACK-SLIDE". A and D bank you into the turn.
  - Three tricks in freefall, one at a time (about 1.5 s each): □ / E front loop, ○ / C back loop, △ / F barrel roll (to the side you steer, else right). Your view turns over with you; others see your body do it. Pulling ends a trick.
  - Canopy: W / stick up pulls both front risers. The canopy pitches nose down and dives (about 15 m/s forward and 12 m/s down, was 12.5 and 7.5). L1 / Q or R1 / E pulls one front riser for a diving turn. Let go and the canopy swings back over a couple of seconds; the speed left from a dive makes the flare stronger, so a dive and a flare low down is a swoop that lands softly. Diving into the ground is a crash. The canopy banks in turns and the screen shows "FRONT RISERS – DIVING".
- **Why:** the user (6 Nov 2026): on keyboard and mouse they "could only turn but could not lean forward or backward"; "it should also be possible to do just a few tricks in air"; and under the canopy "must be possible to pull the front risers to dive down". The keys already worked, but the push was weak and nothing on screen showed it, so it felt like nothing happened.
- **Where:** `game-skydive.js` (`Jumper`: `pose`, `lean`, `startTrick`, `TRICKS`, `dive`, one-riser input `riser`), `game-main.js` (`updateSkydive`: keys, body, canopy and view; the on-screen text; `sk` in the online state and `skyPose`), `index.html` (controls), `tests/skydive.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` pass. In the browser (offline, real key presses): W gave 26–27 m/s forward with the body leaning, S 7 m/s backwards; E, C and F did the three tricks; Space opened the canopy; W dived it to 11 m/s down and 15 m/s across; Q turned it left. Screenshots of the dive, a front loop and a barrel roll looked right.
- **Status:** branch `feat/skydive-controls`, [PR #103](https://github.com/jonatsl/haarklous-online/pull/103), merged and deployed at the user's request.

### 2026-11-06 · A secret badge (issue #95)
- **What:** a new badge that stays secret: it is not in the badge list, its count ("X OF N") or any hint until you have earned it. Then it shows like any other badge and pays kroner. How to get it is in issue #95 only, so it stays a secret.
- **Why:** the user asked for it (issue #95), and asked on 6 Nov 2026 not to write openly about it.
- **Where:** `game-badges.js` (badges can be `hidden`; `shown(got)` is the list that is shown and counted), `game-main.js` (`badgeTick`), `tests/badges.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` pass. In the browser (offline): before, the list said 0 of 30 and had nothing about it; earning it paid the kroner and showed the message; after, the list said 1 of 31 and showed the badge.
- **Status:** branch `feat/hidden-badge`, [PR #101](https://github.com/jonatsl/haarklous-online/pull/101), merged and deployed at the user's request.

### 2026-11-05 · Streets: clear road, kerb and pavement (issue #98)
- **What:**
  - The road, the kerb and the pavement now look different from each other, close up and from above, with the aerial photo on or off.
  - The road is dark asphalt. Torshov's, Sandaker's, Myrens' and Ensjø's pavements are lighter asphalt (they were almost the same grey as the road). Grünerløkka's, Tøyen's, Grønland's, Kampen's and Bjørvika's are granite slabs. A light granite kerb runs between road and pavement, and its edges catch the light.
  - With the aerial photo on (the default), the map's streets are now painted over the photo at 90 %. The photo's blurry roads, with the parked cars on them, used to be all you saw, and every grey in it was drawn as asphalt.
  - Where OpenStreetMap draws a pavement as its own footway, the street's pavement is painted over it now (it showed as light slabs on a Torshov pavement with the photo off).
- **Why:** the user (5 Nov 2026): make streets better, "pavement, and sidewalk/grass/pavement distinguishments". Issue #98.
- **How:** each ground texel says what it is in the ground painting's alpha (1 other ground, .85 pavement, .7 kerb, .55 road). The terrain shader reads it and picks asphalt, slabs or kerb stone; elsewhere it works as before.
- **Where:** `surroundings.js` (`paintStreets`, `streetClasses`, `overlayStreets`, `restore` and `fillShadows` keep the alpha, footpaths painted before pavements), `city-textures.js` (the ground shader), `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` pass. Screenshots before and after (headless Chrome, same camera spots) at home, on a bigger street and in Grünerløkka, photo on and off. Draw calls and triangles are unchanged; start-up about 0.5 s slower on the busy shared PC (27.2–27.7 s before, 27.8–27.9 s after). In the districts the edges are softer than at home (their ground textures are about 0.5 m per pixel).
- **Status:** branch `fix/heli-vanish-and-streets`, [PR #100](https://github.com/jonatsl/haarklous-online/pull/100), merged and deployed at the user's request.

### 2026-11-05 · Mission: the street door always opens (issue #99)
- **What:** in the hostage-rescue mission the street door of 17A sometimes would not open ("Someone is standing in the door's path"). It opens now.
- **Why:** the user (5 Nov 2026): "sometimes the building door at harklous plass wont open when doing the gun mission". The check for someone in the door's way looked only at the floor plan, not the height: a hostile on a landing upstairs, right above where the street door swings, blocked it. That happened in 18 of 300 mission layouts (6 %). Now only someone at the door's own height blocks it.
- **Where:** `game-main.js` (`toggleDoor`), `docs/HANDOFF.md`.
- **Checked:** in the browser, missions until a hostile stood above the door: the old build kept the door shut (hostile 8.5 m above it), the new build opened it (hostile 2.8 m above it).
- **Status:** branch `fix/heli-vanish-and-streets`, [PR #100](https://github.com/jonatsl/haarklous-online/pull/100), merged and deployed at the user's request.

### 2026-11-05 · Helicopter: stays where you park it, and crashes less easily (issue #97)
- **What:**
  - A helicopter you land and get out of stays there. It used to disappear a few seconds later and go back to the helipad.
  - Landings are more forgiving: a crash only when sinking faster than 10 m/s (was 7), sliding faster than 20 m/s (was 14) or tilted more than about 53° (was 37°). A hard but safe landing gives a louder thud.
  - Close to buildings: the rotor check reaches 4.6 m from the mast (the blades are 5.2 m), and under 3 m/s the blades only scrape and slow you down. Faster is still a crash. Bumping the body into something is a crash only above 12 m/s (was 9); slower it bounces off.
- **Why:** the user (5 Nov 2026): "i parked the helicopter, turned around and then it was gone", "increase tolerance for landing the helicopter. right now it crashes too much" and "in general it crashes too easy when close to buildings. give it a little tolerance". Issue #97. The cause of the disappearing: once you got out, the parked helicopter became an obstacle for every vehicle, itself included. While its rotor spun down, it hit its own outline, counted that as a crash, and was put back on its pad 3 s later.
- **Where:** `game-aircraft.js` (outlines carry `owner`, the rotor and body checks skip their own, landing limits, `rotorR`, `rotorSlow`, `crashSpeed`), `walk-collision.js` (`hitsSolid(…, owner)`), `tests/flight.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` pass (new: the parked helicopter fails on the old code, landings, rotor scrape). In the browser: get in, get out, wait 10 s – the old build "crashed" 4 times and was broken, the new build 0 times and stayed put.
- **Status:** branch `fix/heli-vanish-and-streets`, [PR #100](https://github.com/jonatsl/haarklous-online/pull/100), merged and deployed at the user's request.

### 2026-11-05 · Licence tests: a retry after a fail is free
- **What:** if you fail a licence test, taking that part again costs nothing.
  - Failed the theory: the next theory tries are free. The practical test still costs its fee the first time.
  - Failed the practical (driving, machine, crane or flight test): every next practical try is free.
  - The test places and the phone say "free retry", and the fail message says "the next try is free". Stopping a free try pays nothing back.
  - Saves from before this count too: a fail after the theory was passed makes the practical free.
- **Why:** the user (5 Nov 2026): "if i fail the drivers/flying licence, make retries free". Free retries are per part, so failing the cheap theory on purpose does not make the expensive practical free.
- **Where:** `game-licences.js` (`fail(state, id, part)`, `fees(state, licence)`, a new saved count `theoryFails`), `game-main.js` (`licBegin`, `licPractical`, `licFail`, `licEnd`, the test-place list and the phone; `licTest.paid`), `game-progress.js` (two saved copies keep the most theory fails), `tests/licences.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` pass. In the browser (offline): the first class B practical took 200 kr (paid back when stopped before driving); after a fail the retry took 0 kr and paid nothing back; a PPL(H) retry after a fail took 0 kr; class A still costs 100 + 200 kr.
- **Status:** branch `feat/free-licence-retries`, [PR #96](https://github.com/jonatsl/haarklous-online/pull/96), merged and deployed at the user's request.

### 2026-11-05 · Minimap: north up, your arrow turns (issue #93), and the map's places error fixed
- **What:**
  - The minimap now keeps north up and stays still; your arrow turns to where you look (the camera's direction, so it is right in vehicles, with the drone and when skydiving too). Other players' arrows turn with them. The catacomb's map in the minimap is north up as well.
  - Fixed an error from Construction City (PR #86): the map gathers places with `poi()` from every district module, and Construction City's `poi` was a point, not a function, so drawing the map's places threw an error every frame while the minimap or map was open. It is now called `mapPoint`.
- **Why:** the user (5 Nov 2026): "when i turn on minimap and turn around only the minimpa moves, and i dont." Issue #93. The minimap used to turn with the camera (heading up), so your arrow always pointed straight up. The error was found while testing this.
- **Where:** `game-map.js` (`map.guide` draws the minimap with view 0 and your arrow along the camera), `game-construction-city.js` / `game-main.js` (`mapPoint`), `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` pass. In the browser: turning 90° changed no pixel of the minimap's map and only the arrow in its middle (98 pixels); the minimap and the big map draw without errors.
- **Status:** branch `fix/minimap-north-up`, [PR #94](https://github.com/jonatsl/haarklous-online/pull/94), merged and deployed at the user's request.

### 2026-11-05 · Klatreverket: you pay only for entry (issue #91)
- **What:** at Klatreverket the day ticket (155 kr before 16 on weekdays, otherwise 175 kr) is now the only thing you pay for.
  - Climbing shoes, a harness and a chalk bag come with the ticket (they were 50, 50 and 20 kr, or 100 kr for all three).
  - The autobelay introduction comes with the ticket too (it was a separate step at the reception).
  - The brattkort test is free (it was 150 / 100 kr). You still answer the three questions and belay Siri, when the climbing staff is on duty.
  - The reception menu, the prompt at the desk, Siri's lines and the help screen say so.
- **Why:** the user (5 Nov 2026): the climbing centre should be simpler, "should only pay for entrance but not for all the other things, that just takes from the experience". Issue #91.
- **Where:** `game-climbing.js` (`payEntry`, a paid visit always has the gear), `game-main.js` (reception menu, route prompts, Siri, the brattkort test), `index.html` (help), `tests/climbing.test.cjs`, `docs/HANDOFF.md`.
- **Checked:** `node --test tests/*.cjs` 194 pass (one new). In the browser at the reception: the menu shows the day ticket ("shoes, harness, chalk and the autobelays included"), the free brattkort test and the climbing log; ✕ paid 155 kr and gave the shoes, harness, chalk and the autobelay introduction.
- **Status:** on `main` ([PR #92](https://github.com/jonatsl/haarklous-online/pull/92), merged 5 Nov 2026 at the user's request) and live (Cloudflare Worker version 6c660a48, deployed from the merge commit 2ff9555; the live page is byte-for-byte that build).

### 2026-11-05 · Walking 2.5 m/s, running 6 m/s (issue #88)
- **What:** walking (standing) is now 2.5 m/s (was 3.5) and running is 6.0 m/s (was 3.6). Crouching (0.8 m/s), prone (0.4 m/s), the drunk slow-down and the 3× speed boost are unchanged. The run key stays left Shift (hold, or tap to keep running), R2 or L3 on the controller.
- **Why:** issue #88: "Make walk speed 2.5 m/s and run speed 6 m/s." The user had noticed that running was only 0.1 m/s faster than walking (walking was raised to 3.5 m/s on 28 Oct; running was never raised with it). For comparison, a realistic walk is about 1.5–2 m/s and a game run about 5–7 m/s.
  - Delivery jobs still assume about 3.2 m/s on average, so they can be made in time by running or riding.
- **Where:** `game-main.js` (`WALK_SPEED`, `RUN_SPEED`), `docs/HANDOFF.md`, `docs/UE5-PARITY.md` (the web version now differs from the Unreal version's 3.5 m/s).
- **Checked:** `node --test tests/*.cjs` 193 pass. In the browser (headless Chrome, the built file), holding W measured 2.52 m/s and holding W + left Shift 6.01 m/s (against the game's own frame time).
- **Status:** on `main` ([PR #89](https://github.com/jonatsl/haarklous-online/pull/89), merged 5 Nov 2026 at the user's request: "Implement merge and deploy issue 88") and live (Cloudflare Worker version a939a663, deployed from the merge commit 62ae1eb; the live page is byte-for-byte that build).

### 2026-11-04 · Construction City with its inside and garage, and the area from Torshov to it (issue #85)
- **What:**
  - **Construction City**, the office building at Standardveien 1 (Ulven, Oslo; LINK Arkitektur; opened 2025), at its real place with its real outline (OpenStreetMap way 1333507389).
    - Six wings round the glass hall. The floors per wing come from Kartverket's surface model: south-west wing 11 floors, west wing 10, north-west, south and south-east wings 9, east wing 8 (ground floor 4.9 m, upper floors 3.7 m). The roofs come out within 0.4 m of the measured ones.
    - The glass hall (36 m high): a sloped glass wall to the south with the main door, the timber wall opposite, a glass roof on glulam beams, a switchback stair in timber blocks (the reused handrails) from the ground floor to the 9th floor, and galleries along the timber wall on every floor. Reception and a café in the hall, trees and timber benches.
    - Ground floor: café (north-west wing), auditorium with a stage, a sheet-piling wall and eight tiers of seats (west wing), staff restaurant (south-west), restaurant (south wing), the bike room (east wing, half under the street; its street door is on the 2nd floor).
    - Floors 2–3 in the west wings are Collektivet (shared workplaces); the rest are open offices with desks and ceiling lights. 10th floor: the sky bar and boardroom in the south-west wing, with a glass door out to the roof terrace on the north-west wing.
    - Every wing has a core with a switchback stair and a lift from P2 to its top floor. In a lift, □ opens a floor list (↑↓, ✕ / □ go, ○ close).
    - **Garage under the whole building**, two levels (P1, P2): an aisle with bays down each wing, columns, lights, 247 parked cars and 8 drivable cars (4 on each level). Cars drive in by the ramp at the west wing's end (a 2.0 m height bar and a P sign) and down to P2 by a ramp under the hall.
    - Outside: bronze-coloured enamelled panels in six shades, timber fins, glass bands, and CONSTRUCTION CITY in letters on the hall's north wall toward Standardveien. Six entrances, each with a landing or steps down to the street. On the map.
  - **The area between Torshov and Construction City**: two new map patches with real streets, buildings and ground heights.
    - 'loren' (local box x 720–1792, s −400–560): Sinsen and northern Økern, between the old world and the Gamle Oslo patch's north edge.
    - 'okern' (x 1792–2304, s −400–1648): Økern, Ulven and Construction City, east of the Gamle Oslo patch.
    - With the Gamle Oslo patch (which already had Carl Berner, Hasle, Løren, Hovin and Ensjø, issue #38) you can now walk or drive from Torshov to Construction City and on to Ensjø. Where the three patches meet, the 80 × 80 m corner between their walkable boxes is walkable too (it would have been fenced off).
- **Why:** issue #85: "Add the building construction city with interior like it is. Also a parking garage underneath." The user (4 Nov 2026): "Ofc add the area between torshov and construction city And ensjø too."
  - The sources (LINK Arkitektur, AF Gruppen, Glass & Fasade's interview with the architect, Oslo byleksikon, Byggeindustrien) describe the building: six wings, everyone passes through the glass hall, a 35 m atrium with a sloped glass wall and timber opposite, a stair with block flooring from reused handrails, staff restaurants, an auditorium with a sheet-piling wall, Collektivet on floors 2–3, a sky bar and boardroom on the 10th floor and a roof terrace for 300, bronze enamelled glass in six shades with timber, about 25,000 m² in two basement levels (504 parking spaces).
  - They publish no plans, so the rooms, cores and garage layout are ours, drawn on the real outline and the measured roof steps. Ensjø itself was already in the game.
  - Decided here: the ground floor is at 97.3 m (the street on the west side); the ground rises 4 m to the east, so the east wing's street door is on the 2nd floor. The garage ramp is at the west wing's end, where the service road (Standardveien) passes at street level.
- **How it works (short):**
  - `tools/make-construction-city.py` (OpenStreetMap + Kartverket DTM and DOM) and `tools/construction_city_design.py` (the design, with shapely) write `construction-city-data.js`: floors, stair flights and ramps, walls, the facade, entrances, cores and lifts, the hall, parking bays and furniture.
  - `game-construction-city.js` makes walk floors and walls from it, draws it (merged meshes; furniture instanced per floor and shown near your floor) and gives cars the garage floor they are on. Vehicles now pass their own height to the ground lookup, so stacked floors work.
  - The patches drop their own block for the building and leave out their ground under it (cells the outline crosses are drawn in 0.5 m pieces).
- **Where:** `game-construction-city.js`, `construction-city-data.js`, `tools/make-construction-city.py`, `tools/construction_city_design.py` (new); `loren-data.js`, `okern-data.js` and their sources in `assets/osm/` (new, from `tools/fetch-district.py` / `tools/make-district.py`); `game-main.js` (prepare, ground with height, garage cars, lift menu, prompts, place names, map, indoor sound), `game-vehicles.js` (height passed to the ground lookup), `surroundings.js` (ground cuts in the patches; corners where three patches meet), `game-audio.js` (lift chime), `index.html`, `style.css`, `tests/construction-city.test.cjs`, `docs/HANDOFF.md`.
- **Checked:**
  - `node --test tests/*.cjs`: 193 pass, 9 of them new. The new tests walk with the game's collision code from the street through the main door, up the hall stair to the 9th floor, along the gallery into a wing, down a core stair to P2 and up to the roof terrace, and from P1 up the car ramp to the street. They also check that both car ramps have no steps, every lift stops on every floor, the measured floors and the ground cut, and that there is no unwalkable corner.
  - In the browser (headless Chrome, the built file, offline): the building, hall, offices, garage, terrace, auditorium and ramp portal look right. In the real world: walked in through all entrances and up the ramp; the lift prompt shows in a cabin; a garage car can be driven and stays on its level; a car passes both ramps with nothing in the way.
  - Draw calls and triangles: at home unchanged (1,424 / 1.49 M). At Construction City 50–100 more draw calls and 0.2–0.35 M more triangles than before, still below the home view (outside 981 / 0.81 M, in the hall 1,055 / 1.38 M, in an office 1,107 / 1.43 M, in the garage 1,018 / 1.34 M).
  - Not checked: the frame rate on the user's PC (other sessions share the GPU here) and a real controller.
- **Status:** on `main` ([PR #86](https://github.com/jonatsl/haarklous-online/pull/86), merged 4 Nov 2026 at the user's request: implement, merge and deploy issue #85) and live (Cloudflare Worker version a893f1fd, deployed from a clean checkout of the merge commit 2b82bbb; the live page is byte-for-byte that build, and the live game starts with Construction City in it).

### 2026-11-03 · A short README
- **What:** `README.md` is now 42 lines of short bullet points (it was 146 lines): what the project is, how to play, the basic controls, developer commands and the sources.
  - The long feature-by-feature text and the full controls table are gone from the README. The start and pause screens in the game still show all of the controls.
  - The old developer notes and the file-by-file sources moved to the end of `docs/HANDOFF.md`.
  - `AGENTS.md` now says to keep the README short: at most one bullet for a feature.
- **Why:** the user said the README was too long and too complicated; players find things out in the game (3 Nov 2026).
- **Where:** `README.md`, `docs/HANDOFF.md`, `AGENTS.md`.
- **Status:** branch `docs/short-readme`, [PR #74](https://github.com/jonatsl/haarklous-online/pull/74), merged into `main` on 4 Nov 2026 (357c16f). Only documents change, so the live game does not need a new deploy.

### 2026-11-04 · `main` is live (issues #55, #59, #63, #64, #65, #67, #68 and #72)
- **What:** seven pull requests are merged into `main` (a27f7a8) and deployed (Cloudflare Worker version 645c84cc):
  - [PR #76](https://github.com/jonatsl/haarklous-online/pull/76): confirm your email and forgot password (issue #55).
  - [PR #78](https://github.com/jonatsl/haarklous-online/pull/78): Akerselva has water again (issue #63).
  - [PR #79](https://github.com/jonatsl/haarklous-online/pull/79): Kiwi Storgata, its regulars and Sopp-Sigvald's magic (issue #65).
  - [PR #80](https://github.com/jonatsl/haarklous-online/pull/80): no more invisible walls (issue #64).
  - [PR #82](https://github.com/jonatsl/haarklous-online/pull/82): licences for every vehicle (issue #59).
  - [PR #83](https://github.com/jonatsl/haarklous-online/pull/83): Rathkes gate 1C, flat 501 (issue #72).
  - [PR #81](https://github.com/jonatsl/haarklous-online/pull/81): better ground and building textures (issues #67 and #68).
  - Deployed from this session's own clean worktree at the merge commit, with the `cloud/` packages installed by `npm ci`. No database or secret changed.
- **Why:** the user asked to check issues 55, 59, 63–65, 67–68 and 72, build what was missing, then open pull requests, merge and deploy them (3 Nov 2026). None was done yet, so all were built; issues that belong together share a PR (#67 and #68), the others have their own.
- **Decided here (while merging):**
  - Kiwi Storgata and the licences both moved the server's save check into its own file; the one from PR #79 (`cloud/src/progress-check.js`) is kept and the licences test uses it.
  - Kiwi Storgata and the licences both added a small text helper `cap()` to `game-main.js`; two copies stopped the game from starting, so there is one now.
  - With the new textures, Kiwi Storgata's office building keeps its own glass look and the wall above the shop is drawn in that look (`Surroundings.facadeFill`).
  - There are 20 badges now (16 + 2 for Kiwi Storgata + 2 for the licences).
- **Checked:**
  - `node --test tests/*.cjs`: 184 pass on the merged `main`, and every script passes `node --check`.
  - `main` builds byte-for-byte to the committed `haarklous-game.html`, and the live page is byte-for-byte the build.
  - After each merge, in the browser (offline, simulated DualShock 4): talking to Kjell-Arne at Kiwi Storgata and walking into the shop; the water in Akerselva; the licence prompt on the school motorcycle and driving after class B; door 1C, five floors of stairs and the hall of flat 501; the Kiwi front, the river and the Rathkes backyard with the new textures; the reset-password box from a link.
  - The live page starts with every new part in it; the only failed request is `favicon.ico` (as before). `/api/account-features` answers `{"email":false}`.
  - Not checked: a real DualShock 4, two players online, sending a real email.
- **Still to do by the user:** account emails need a Brevo account: add and confirm a sender address, make an API key, then in `cloud/` run `node scripts/set-mail-secret.mjs` (it checks the key and stores the two Cloudflare secrets). No deploy is needed after that.
- **Status:** live.

### 2026-11-04 · Better ground and building textures (issues #67 and #68)
- **What:**
  - **Ground (issue #67):**
    - Up close the ground now has grass blades and clumps, asphalt grain with cracks and repairs, granite paving slabs, gravel and soil, with worn spots and bare rock on steep slopes and a little relief in the sunlight.
    - It works with and without the aerial photo: the game picks the kind of ground from the colour under it, in the old square and in Gamle Oslo, Ensjø and Myrens.
    - Large, slow changes in the colour break up the repeat, and the fine detail fades out with distance.
    - The map painting (no photo) has pavements along the car streets with a granite kerb line, asphalt pavements in Torshov, Sandaker, Myrens and Ensjø and slab pavements in Grünerløkka, Tøyen, Grønland, Kampen and Bjørvika, warmer gravel paths, and each park its own green.
  - **Buildings (issue #68):**
    - Every building gets a look from its type, height, part of town and its OpenStreetMap tags (colour, material, roof colour, roof shape, year, heritage, architect).
    - Torshov: dark red-brown brick blocks with brown or cream window frames and stone or concrete plinths; Harald Hals' pale yellow, cream and pink plastered blocks with small-paned dark green or white windows and red tile roofs; white 1950s blocks.
    - Grünerløkka: 1880–1900 tenements in white, cream, grey, ochre, deep red, pale green and blue, with window surrounds, pediments, rusticated ground floors and cornices.
    - Sandaker, Grønland and Tøyen: buff brick, tenements and 1960s concrete; Kampen and Vålerenga: painted wooden houses; Ensjø and Bjørvika: new blocks in dark or red-brown brick, light render and glass; halls in ribbed metal.
    - Shops and cafés from OpenStreetMap (about 2,000) get shop fronts with big windows and a sign band on the wall they are on.
    - Windows differ: net curtains, blinds, now and then a lit room.
    - The flat's own building and its neighbours are the real dark brick with brown frames and a grey concrete plinth (as on Street View at Haarklous plass 19).
- **Why:** the tester's issues: #67 "The ground texture is completely flat many places and should be improved", #68 "Use more accurate textures on buildings etc by inspecting Google maps streetview".
  - Street View notes (looked at on 3 Nov 2026 only, nothing copied or stored, Google's terms): Haarklous plass 19 dark red-brown brick, brown 2-pane windows, grey concrete plinth, steel balconies; Hegermanns plass and Nordkappgata pale yellow plaster, dark green small-paned windows, red tile hip roofs, arched gates; Edvard Griegs allé brick with a pink stone plinth and cream frames; Torshovgata pink and white plaster and brick; Vogts gate buff-yellow brick and plastered tenements; Thorvald Meyers gate and Schæffers gate coloured tenements, cornices, shops with awnings, granite slab pavements; Grønlandsleiret buff brick, orange plaster, shops on every ground floor, red cycle lanes; Tøyengata 1960s concrete, asphalt with granite kerbs and a cobble gutter; Ensjø dark and red-brown brick, light render, glass, dark granite plazas.
  - Decided here:
    - Textures are painted by the game (no photos), in one shared atlas, so each tile of buildings is one draw call (it was up to seven).
    - OpenStreetMap has few look tags here (79 building colours, 96 roof colours), so the part of town decides the rest; neighbouring buildings share a look more often than not. The town parts are rough boxes, written down in `city-textures.js`.
    - In Torshov, mappers tag the brick blocks reddish and the plastered blocks yellow or pink, so a reddish colour tag means brick.
    - Old halls inside the brick districts are brick, not ribbed metal (that is kept for Ensjø, Bjørvika and Myrens).
    - With the aerial photo, all grey ground gets asphalt detail (a slab pattern on a road would be worse than none on a pavement), and the brightened photo's asphalt is taken down to look like asphalt.
    - Joker, Kiwi and the eight stairwell buildings keep the brick of the shop fill and stair towers; their painted shop fronts are left out because the shops are modelled.
    - Kiwi Storgata (merged in from PR #79) keeps its office building's own look (glass): the building gets no painted shop fronts, and the wall above the shop is drawn in the same atlas look by `facadeFill`, so its storeys line up with the rest of the front.
    - The brick of `lib.brick()` (the flat's facade walls, churches, Klatreverket, stair towers) is a little darker, like Torshov's.
- **Where:**
  - `city-textures.js` (new): town parts, which look a building gets, wall bands, the facade atlas and its shader, the ground detail and its shader.
  - `building-looks-data.js` (new) from `tools/make-building-looks.cjs` (new) and `assets/osm/building-looks-osm-2026-11-03.json.gz` (new, OpenStreetMap).
  - `surroundings.js`: buildings in the atlas (near) and vertex colours (far), shop walls, the ground shader on the terrain, pavements and kerbs in the painting.
  - `materials.js`: `lib.facade()` and `lib.plinth()` use the atlas's brick and plinth cells; darker default brick. `game-shops.js`: the shop fill is no longer darkened.
  - `index.html` (two scripts), `README.md`, `docs/HANDOFF.md`; test `tests/city-textures.test.cjs`.
- **Checked:**
  - Node tests 136/136 (8 new).
  - In the browser, from the same 12 camera spots before and after (street level and from the air in Torshov, Grünerløkka, Grønland, Gamle Oslo and Ensjø), with and without the aerial photo. Screenshots are kept out of the commit.
  - Draw calls fewer at every spot (1–41 %, e.g. Torshovgata 288 → 216, Grønlandsleiret 191 → 136); triangles at most +5 % (+84,000 in the near buildings); near building meshes 682 → 118.
  - Texture memory: building textures 8.1 → 14.6 MB plus 5.3 MB of ground detail (the ground paintings, about 243 MB, are unchanged). Mipmaps and anisotropy on; no faces on top of each other.
  - The game starts and you can walk; Joker's front and fill match the building; no new console errors.
  - Not checked: frame rate (the shared PC's GPU is busy, so only draw calls and triangles were counted), a real DualShock 4, the live server.
- **Status:** merged into `main` ([PR #81](https://github.com/jonatsl/haarklous-online/pull/81), a27f7a8) and live (Worker version 645c84cc, 4 Nov 2026). Issues #67 and #68 are closed.

### 2026-11-04 · Rathkes gate 1C, flat 501 from the user's video (issue #72)
- **What:**
  - Behind door 1C in the backyard of Rathkes gate 1 there is now a stair hall and a winding stair up to the 5th floor, and there the real flat 501 from the user's video.
  - The stair: mailboxes and five steps on the ground floor, then on every floor a flight, a turn round a narrow well and a flight back; brown carpet, black iron scrolls, one curved wooden handrail, landing tiles, a stair window to the yard and a lamp on every landing. Two locked neighbours' doors on floors 1–4 with numbers and names.
  - The top landing: grey-green panelled walls, the brass doorbell, the shoe rack and door 501.
  - The flat: the hall (coats, fuse box, drying rack, fire extinguisher, oak wardrobe, rugs, boxed beam), a bedroom with a double bed and a paper globe lamp, a bedroom with a white metal daybed and a desk, a narrow bedroom with a single bed and a mirror wardrobe, a bedroom with navy curtains, the kitchen and living room (black kitchen with a birch worktop, crates on the wall cabinets, pots on a rail, the sideboard and record sleeves, the black dining table, the grey sofa, the teak shelving, the TV, a guitar) and the small bathroom behind the closed door at the end of the hall.
  - Every door opens with □ and is shared online like other doors. Every room and landing has its light. Walls, furniture and the stair have collision.
  - The building's part around the flat is drawn new: both façades with real windows on all floors, the roof. The map shows the flat (⌂ "Rathkes gate 1C · flat 501"). 17A stays the home.
- **Why:** the user's issue #72: "Use video in my dropbox … to see the apartment and implement it. behind the closed door next to the living room/kitchen is a small bathroom. Implement like haarklous plass 17a is implemented, but make it similar to the video. the video is the real rathkes gate 1C unit 501 apartment."
  - Decided here:
    - The video was watched on Dropbox's own page, frame by frame (not downloaded). Sizes come from the doors (2.05 m), the worktop (0.9 m), beds and the camera's walk; ceiling 2.95 m. The full room-by-room record and what is estimated: `docs/RATHKES-1C.md`.
    - The flat lies across the side wing along Herslebs gate: the hall runs along the wing, the stair is on the yard side (door 1C at the OSM address), the daybed and single-bed rooms and the kitchen and living room look onto Herslebs gate, the other two bedrooms onto the backyard. The video agrees: the living room looks at lit windows across a street.
    - The bathroom (never opened in the video): 2.9 × 2.1 m with white wall tiles, a basin, a wall-hung toilet, a shower corner, a washing machine and a towel radiator.
    - The front door opens in and swings back against the hall wall; at 90° it stood across the 1.35 m hall.
    - The stair is the same on every floor (the video shows only the top two flights); the neighbours' doors and names are made up.
    - The model replaces the building's part around the flat; the other parts now all keep the building's own roof height.
    - The flat's rooms are hidden from 70 m away (the windows then show dark rooms), and only the façades and roof cast sun shadows, to keep the frame cheap.
    - The video is at night; the game shows the flat by day, with the lamps glowing.
- **Where:**
  - `rathkes-501-data.js` (new): the plan, walls, doors, windows, furniture and the stair, in metres.
  - `game-rathkes-501.js` (new): builds the façades, the stair and the flat, collision, lamps, where you are.
  - `game-rathkes.js`: cuts the building, builds the flat, door 1B on the corner, the map's part.
  - `game-main.js`: the room lamp, indoor sound and shadows, the place name, the map, hiding the rooms from far away.
  - `index.html`, `README.md`, `docs/RATHKES-1C.md`, `docs/HANDOFF.md`; tests `tests/rathkes501.test.cjs` (new), `tests/grunerlokka.test.cjs`.
- **Performance:** 36 meshes, 25,800 triangles. Measured in the browser with the flat shown and hidden: +25 to +44 draw calls and about +31,000 triangles per frame (sun shadows included) near the building and inside; from further than 70 m only the façades and roof (a few draw calls).
- **Checked:**
  - Node tests 137/137 (9 new): among them a walk with the game's collision code from the backyard up all five floors into the hall, and a flood fill that reaches every room.
  - In the browser (DevTools Chrome, the built single file, offline): from Rathkes gate through the gate, the passage and the backyard, door 1C, up to the 5th floor (feet at each landing's height), door 501, then into every room with its door; no new script errors. Screenshots of 11 places side by side with the matching video frames (stair from the top, the landing with door 501, the hall both ways, the four bedrooms, the kitchen from the doorway, the kitchen run, the living end).
  - Not checked: two players opening the doors online, a real DualShock 4.
- **Status:** merged into `main` ([PR #83](https://github.com/jonatsl/haarklous-online/pull/83), 5cfad7b) and live (Worker version 645c84cc, 4 Nov 2026). Issue #72 is closed.

### 2026-11-04 · Licences for every vehicle, each won by a test (issue #59)
- **What:**
  - Driving a vehicle now needs its licence, as in Norway. Riding along as a passenger stays free, and so do city bikes, e-scooters, the kayak and a skydive flown by the game's pilot.
    - **Førerkort klasse B** (the 30 cars) and **klasse A** (the 8 motorcycles) at **Soria Moria Trafikkskole**, the real driving school on Vogts gate at Krebs' gate (OpenStreetMap). The practical test is in the school car (white, SKOLE on the roof) or the school motorcycle outside: about 700 m on the real streets – Krebs' gate, Per Kvibergs gate, Hegermanns gate with the roundabout on Hegermanns plass, Vogts gate – and back to park in a green ring by the school, within 4 minutes, at 30 km/h (40 on Vogts gate).
    - **Førerkort klasse C** (the 8x4 tipper; class B first), the **maskinførerbevis** (dozer M1, excavators M2 – the street excavator too –, wheel loader M4, articulated hauler M6) and the **kranførerbevis** (mobile crane G1, tower crane G2) at **the site office** outside the construction site's north gate. Practical: a course of rings on the site at 15 km/h in the tipper or the wheel loader; for cranes, hook a load by the tower crane's mast, carry it through a ring and set it down on a green mark.
    - **PPL(A)** (the sport plane and the Caravan) and **PPL(H)** (the helicopter) at **Torshovdalen flyskole**, a sign beside the sport plane at the airstrip. Practical: take off down the strip, a wide turn over the city to the south and back to land on the strip (the way back towards the plane's spot), below 200 m; the helicopter hovers 5 s over its pad, flies a loop over the airstrip, hovers and lands on the pad, below 120 m.
    - The **drone certificate A1/A3** (the FPV drone) is Luftfartstilsynet's free online test: theory only, on the phone.
  - Each test: five theory questions with real rules (at most one wrong), then the practical part with rings to pass in order (orange = next, a faint one after it, green = stop, land or set the load down there). It fails if you go more than 5 km/h over the limit for 2 seconds, run into anything or crash, get out, fly too high or run out of time; the message says why, the examiner then stops the vehicle and you get out (an aircraft you land first). A passed theory part is kept, so a new try costs only the practical fee.
  - Fees: B and A 100 + 200 kr, C 100 + 300 kr, the machine and crane certificates 100 + 150 kr, PPL(A) and PPL(H) 150 + 450 kr, the drone test free.
  - Next to a vehicle you may not drive, the prompt says which licence it needs and where; □ sets the waypoint there. The phone (D-pad → / P) has a *Licences* page (what you have, the way to each test place, the drone test, stop a test), the pause menu a line with your licences, and the map shows the three places (🪪).
  - Taxi jobs need class B. The examiner will not start a test after a drink (0.2 per mille limit).
  - Licences are saved with your progress (in the browser, or in your account when logged in) and two new badges: *Licensed* (the first licence, 100 kr) and *Every licence* (all eight, 300 kr).
- **Why:** issue #59 (the user, 3 Nov 2026): "Require tests, similar to driving test etc, that gives you licenses for each of the vehicles in the game."
  - Decided here:
    - **Existing players start with no licences**, as the issue says "require". A fresh start (500 kr) can pay for class B (300 kr) at once; the other tests need some money from jobs, minigames or badges.
    - The classes are the real Norwegian ones. The Honda CBF600S gives 57 kW, more than class A2's 35 kW, so motorcycles need class A. The tipper is a lorry, so class C (which needs class B first, as in Norway). The machine classes follow Arbeidstilsynet (M1 dozer, M2 excavator, M4 wheel loader, M6 dumper; crane G1 mobile crane, G2 tower crane); one maskinførerbevis covers all the game's machines and one kranførerbevis both cranes, so the site is not five separate tests. PPL(A) covers the Caravan too (no extra class rating).
    - The drone certificate is free and theory only, as at Luftfartstilsynet (the real test is 40 questions online with 75 % to pass; here five, at most one wrong).
    - E-scooters need no licence in Norway (the age limit is 12 and a helmet is needed under 16); the game has no ages, so nothing is checked. City bikes and the kayak need none either.
    - The test places: the real driving school inside the world (Soria Moria Trafikkskole; the nearest trafikkstasjon, Risløkka, is outside it), the airstrip for flying, the site office for the machines and class C.
    - The test vehicles are a new school car and school motorcycle (added after all older vehicles, so the vehicle numbers online stay the same) and the site's tipper, wheel loader and tower crane, the sport plane and the helicopter. If someone left the test vehicle elsewhere and nobody drives it, it is put back in its place when you pay; if someone else takes it before you sit in it, the test ends and the fee is paid back.
    - Five questions with at most one wrong is close to the real førerprøve's limit (7 wrong of 45).
    - Speed: more than 5 km/h over the limit for more than 2 s fails (a short slip is let off). Any run into something from 5 km/h or more is a crash.
  - Found: some OpenStreetMap street lamps that hang over the street are drawn as posts in the middle of the road (for example on Hegermanns gate by Per Kvibergs gate and on Krebs' gate by the school) and block cars. The driving test's rings are placed so the line from ring to ring keeps 1.5 m from them; the posts themselves are not changed here (a separate fix).
- **Where:**
  - `game-licences.js` (new): the licences, which vehicle needs which, the questions, the courses, the practical part's rules, the rings, the HUD, the menu and the signs.
  - `game-main.js`: the school car and motorcycle, the signs, the checks at every driver's seat (the prompt, `tryDrive`, `enterVehicle`, the Caravan, the drone, taxi), the test flow, the phone page, the pause line, the map icons.
  - `game-progress.js` (the new saved key and how two copies join), `cloud/src/progress-check.js` (the server's save check, shared with Kiwi Storgata's PR #79; the test checks every progress key), `game-badges.js` (two badges), `index.html`, `style.css`, `README.md`, `docs/HANDOFF.md`.
  - Tests: `tests/licences.test.cjs` (new: 10 tests), `tests/badges.test.cjs`.
  - Draw calls: the three signs add 2 each (76 triangles); the rings 2 (896 triangles each) only during a practical test; the school car (43 meshes, about 12,200 triangles) and motorcycle (49 meshes, about 8,900 triangles) are like any parked car and motorcycle and are drawn only within 170 m (they stand 600 m from 17A).
- **Checked:**
  - `node --test tests/*.cjs`: 138 pass (10 new); 148 after merging `main` (the helicopter and drone lift, PR #75, and the account emails, PR #76).
  - In the browser (offline, simulated DualShock 4):
    - Without licences the prompt at the car, motorcycle, street excavator, all seven site machines, the plane, the Caravan and the helicopter names the licence and the place, □ set the waypoint, and the seat stayed closed; the e-scooter and city bike prompts were unchanged; the drone said it needs the A1/A3 certificate.
    - Class B: the theory with one wrong answer passed (300 kr paid). The first practical try, driven at 49 km/h, failed with "Too fast: 49 km/h where the limit is 30 km/h"; the examiner stopped the car and I was out. The second try (theory kept, 200 kr), driven by a simple autopilot on the simulated controller (stick, R2, L2), passed in 1:59 through all 19 rings and parked in the green ring. Then an ordinary parked car could be driven, and taxi was offered in the phone.
    - PPL(H): the theory 5 of 5, then the practical flown programmatically (the helicopter moved along the course: hover, four rings, hover, landing on the pad) passed in 1:27.
    - Maskinførerbevis: getting out of the wheel loader during the practical failed it with "You got out of the test vehicle".
    - The drone test in the phone passed, and then the FPV drone launched.
    - The licences were still there after a reload; no script errors.
  - Not checked: the helicopter course flown by hand with the new lift (PR #75; the programmatic flight above moved the helicopter along the course), the PPL(A), class A, class C and crane practical parts in the browser (their rules are Node-tested and the site courses' lines were checked clear in the browser; the plane's approach over the last ring at 24 m clears the trees by only about 3–7 m, so it needs a steeper descent than usual), two players online, a real DualShock 4, an account on the live server.
- **Status:** merged into `main` ([PR #82](https://github.com/jonatsl/haarklous-online/pull/82), eb45c33) and live (Worker version 645c84cc, 4 Nov 2026). Issue #59 is closed.

### 2026-11-04 · No more invisible walls (issue #64)
- **What:**
  - A survey of the whole walkable world found every place where something stopped you with nothing drawn there: about 85,000 points (every 8 m in Torshov and Myrens, every 16 m in Gamle Oslo), a 1 m step in eight directions from each, what stopped the step, and whether anything is drawn there. These invisible walls are gone:
    1. **Between Myrens and Gamle Oslo** an 80 m strip (west of the old square, where Akerselva runs from Sagene to Grünerløkka) was ground you could see but not enter: each map patch is walkable only to 40 m inside its own edges, and these two meet. A seam joins them now, and its trees and buildings are solid.
    2. **All 46 Akerselva bridges.** The whole rectangle of a bridge counted as the ground, so walking along a bank you hit a wall where the deck was overhead (up to 3.6 m), and 43 of the 46 decks ended in a ledge you could not step onto (the lowered river bed had pulled the ground down at their ends). Now each deck reaches out until it meets the ground at both ends and is a floor of its own: you walk over it, and along the bank under it. Railings, and the underside of a deck too low to walk under, still stop you (you see them).
    3. **The catacomb's three stairs.** Their side walls took the height of the mausoleum's roof along the whole 28–36 m stair, so six walls stood up to 4 m out of the lawn in Torshovdalen. Now each piece of wall follows its own step and never reaches above the ground.
    4. **453 trees in Torshov's corners** (more than 820 m from home; the walkable area is a square out to 760 m), among them trees in Muselunden: they were drawn only for the distance, vanished when you came within 15 m, and still blocked you. They are drawn close up now.
    5. **The edge of the walkable world** (about 16 km) was an invisible line in open ground. A low wooden fence stands on it now.
    6. **Buildings dug into a slope** (37 with the ground next to them at or above the roof, 26 more within 1 m): a building blocked you up to 4 m above its roof, so on the uphill side you stopped in front of a roof at your feet. They block only up to the roof now (an edge under 10 cm high is stepped over).
    7. **The sea in Bjørvika** blocked you up to 0.8 m above the water, so on low shores you stopped on dry ground, metres from the water. It now stops you where the ground goes under the drawn water.
- **Why:** issue #64, "In some places it is impossible to walk/move like an invisible wall even though there is nothing around the user. Fix." (tester, 3 Nov 2026).
- **Decided here:**
  - The walkable world keeps its size; its edge gets a fence you can see (beyond it there is no detailed ground to walk on).
  - Bridge decks run straight between the points where they meet the ground (at the real bridge's height, or the top of the bank, with ramps no steeper than 30 %) and stay at least 1.8 m over the water (2.2 m for roads). Vehicles still drive on the decks as before; walking uses the new deck floors.
  - All bridge decks are one mesh and all railings another (138 meshes before).
- **Where:**
  - `surroundings.js`: `walkRects` and `openEdges` (pure), the seams in `terrainFloors()` and in the obstacles, the edge fence, trees drawn near in the whole walkable square, `buildingTop`, the sea's block height.
  - `game-kayak.js`: `deckProfile` and `box` (pure), bridges as walk floors (`bridge.floor`, `bridge.surface`), railings and decks as 2 m obstacle pieces, merged deck and railing meshes.
  - `game-main.js`: `terrainAt` (the ground without the decks) for walking, plus the deck floors; vehicles keep `groundAt`.
  - `catacomb-layout.js`: stair walls one cell at a time, wall tops kept under the ground (`underGround`).
  - Tests: `tests/invisible-walls.test.cjs` (new).
- **Checked:**
  - `node --test tests/*.cjs`: 143 pass (5 new).
  - The survey, before and after: points where you were stopped with nothing drawn: 37 → 0 (the survey still flags four, but they are things you see: a bench by the fire pit, a roof edge 14 cm high, and the water at knee height on two low shores). The unwalkable strip and the invisible world edge are gone.
  - Bridges: walking from one end to the other works 58 of 71 times (4 of 77 before); the others stop at a building at the far end or at the edge of the world. Walking along a bank under a bridge works 30 of 76 times (5 of 77 before); the others stop at a deck too low to walk under, at a bridge end on the bank, or at a tree.
  - In the game loop (simulated controller): over the Marcus Thranes gate bridge on its deck, and along the bank under a footbridge 6.5 m up. Along Akerselva's right bank from Myrens into Grünerløkka across the old strip.
  - Cost at six test views (home, Muselunden, the north edge, Bjølsen, the seam, Torshovdalen): +2 to +11 draw calls and +19,000 to +49,000 triangles per frame (+1–4 %): the fence (68 pieces, only those within 450 m are drawn), the corner trees and the bridge decks.
  - Not checked: on the user's own PC and controller; online with others.
- **Status:** merged into `main` ([PR #80](https://github.com/jonatsl/haarklous-online/pull/80), 15a1694) and live (Worker version 645c84cc, 4 Nov 2026). Issue #64 is closed.

### 2026-11-04 · Kiwi Storgata: the regulars, their tasks and Sopp-Sigvald's magic (issue #65)
- **What:**
  - **Kiwi Storgata 33** at its real place (OSM node 3111431401), cut into the ground floor of its real office building on Storgata (OSM way 112233122) in the Gamle Oslo patch, the same way as Joker and Kiwi Torshov: glass front, shelves, fridges, the till with a cashier, the bottle machine, prices, beer hours. The facade above it is rebuilt in the building's own glass-band material. It has the real opening hours on the door (OSM `opening_hours` "Mo-Sa 07:00-23:00") and a counter by the window with a hot coffee (30,90 kr) and a hot dog (28,90 kr).
  - **Five regulars** outside, sitting on crates, a stool and a bench or leaning on the wall: Kjell-Arne (retired sailor), Bente (once in the Opera chorus, with her shopping trolley), Tore and his dog Laika, Mona (retired postwoman), Even (retired press photographer). □ talks; the conversation is in Norwegian with the English below, ↑↓ chooses, ✕ answers, ○ leaves. Each gives one task that uses the game:
    - Kjell-Arne: ten empty bottles (twelve lie along Storgata, □ picks one up; a soda also gives one) → his Kvikk Lunsj.
    - Bente: her late husband's harmonica at the top of the Opera roof → 100 kr.
    - Tore: a coffee and a hot dog from the new counter → a Solo.
    - Mona: a note for her brother Rolf, who feeds the pigeons on a bench at Schous plass, and his answer back → 80 kr.
    - Even: a good photo of Grønland kirke with the whole tower (the photo hunt's own check) → 120 kr.
    - Tasks show at the top right and set the waypoint; finished tasks are Storgata's trust (0–5 stars in the wizard's talk box).
  - **Sopp-Sigvald**, the mushroom wizard on the corner: purple robe with stars, wild white hair and beard, a big red-and-white mushroom hat and a staff with a glowing mushroom. He rambles (pigeons are spies, time is a mushroom, never eat a mushroom you don't know). Lesson k needs the trust of k regulars, and each lesson is a mushroom hunt: three star mushrooms in Torshovdalen → **Svev** (levitation), three river mushrooms on the banks of Akerselva → **Glimt** (blink), the bone mushroom in the catacomb's Rotunda → **Vindkast** (gust), the moon mushroom at MUNCH → **Lyskule** (light orb).
  - **Magic**: R1 (X) casts the chosen power, D-pad ← (←) chooses, keys 1–4 cast one directly. Levitation: hold to rise up to 3.2 m (under a ceiling less), let go to sink at most 1.3 m/s. Blink: up to 8 m the way you face, stops in front of walls and drops. Gust: wind streaks, the pigeons fly off, and the nearest free parked car, motorcycle or e-scooter within 14 m in a 40° cone is pushed (a little hop, slides up to about 2 m). Light orb: a glowing ball by your right shoulder with a light, on and off. A mana bar (100, refills 12 per second after a short rest) and a cooldown ring per power at the bottom right. Sounds for each power, the wizard, the harmonica and Laika.
  - The map shows the shop, the regulars, the wizard, and while a task is on, Rolf and the things to find.
  - Two badges: *Friend of Storgata* (all five regulars, 200 kr) and *Mushroom apprentice* (all four powers, 250 kr).
  - The three shops now share one ceiling light that moves to the shop you are near (before: one light per shop), so the new shop and the orb add no light to the scene in total.
- **Why:** the tester's issue #65: "It should be possible to go to KIWI Storgata and talk with NPCs and complete quests given from the somewhat tired people hanging around there. There should be a crazy mushroom wizard that can teach you magic powers. Since the game already implements a KIWI this functionality can be re-used."
  - Decided here:
    - The people, their names and their stories are made up; kind and funny, nothing mocking, no drugs shown (the wizard listens to mushrooms and warns against eating unknown ones).
    - The powers work on foot only, and not during the mission, paintball (lobby or game), the timed run, a conversation or with the photo camera out; the orb goes out in a vehicle. Levitation keeps the walk collision at the ground, so you cannot float over walls or onto roofs.
    - R1 casts because it is free on foot (it opens the badges only in the pause menu); D-pad ← was free on foot. Keyboard: X and 1–4.
    - The gust pushes one vehicle (the nearest): online the vehicle is claimed like a seat while it moves and its final place is sent when it stops, and one player can hold only one seat at a time.
    - Kiwi Storgata gets no JOBB sign: delivery doors exist only in the old square round Torshov, so its orders would be very long.
    - Shops do not close in the game (as before); the real opening hours are on the door.
    - The bottles on the pavement are not saved (there is always more litter); tasks, finds and powers are.
- **Where:** `game-storgata.js` (new: people, tasks, conversations, the scene, pigeons, bottles, finds), `game-magic.js` (new: powers, mana, cooldowns, levitation, blink, gust, particles and the orb), `game-shops.js` (shops in a district patch, the counter, one shared light, `takePant`), `surroundings.js` (building tint and patch materials for the rebuilt facade), `game-catacomb.js` (the orb's light underground), `game-main.js` (wiring, prompts, waypoints, rewards, the HUD, pushing vehicles), `game-audio.js` (sounds), `game-progress.js` (the new saved key), `game-badges.js` (two badges), `cloud/src/progress-check.js` (new: what a save may contain, now testable) and `cloud/src/progress.js` (uses it), `index.html`, `style.css`, `README.md`, `docs/HANDOFF.md`; tests `tests/storgata.test.cjs` (new, 11 tests), `tests/shops.test.cjs` and `tests/badges.test.cjs` (the new shop and badges).
- **Checked:**
  - `node --test tests/*.cjs`: 139 pass (11 new).
  - In the browser (built file, offline, simulated DualShock 4 and keyboard): all five regulars talked to and their tasks finished (12 bottles picked up, coffee and hot dog bought at the counter and paid, the harmonica picked on the Opera roof, the note given to Rolf at Schous plass, a photo of Grønland kirke from 75 m accepted by the check); the wizard's four lessons with all eight mushrooms (Torshovdalen, Akerselva, the Rotunda, MUNCH); both badges awarded (+200 and +250 kr).
  - Levitation rose to 3.2 m in about 1.8 s and sank back in about 2.5 s; under the entrance roof at home it stopped at 0.36 m. Blink went 8.0 m along the pavement and stopped 0.2 m from the wall when aimed at it. The gust sent all 12 pigeons flying and pushed a parked car 1.8 m. The orb lit up a dark catacomb tunnel (pitch black without it). Powers did nothing in a car, in the paintball lobby or during the timed run (with a message); the orb went out in the car.
  - Tasks and powers were still there after a reload; `GameProgress.collect` includes them.
  - Performance at Kiwi Storgata: +58 draw calls (shadow pass included) and +46,000 triangles while you are within 170 m; nothing elsewhere. No light was added in total.
  - Not checked: a real DualShock 4, sounds by ear, the remote players' orb and a pushed vehicle online with two players (no lobby server here), saving to a real account on the live server.
- **Status:** merged into `main` ([PR #79](https://github.com/jonatsl/haarklous-online/pull/79), a4f8638) and live (Worker version 645c84cc, 4 Nov 2026). Issue #65 is closed.

### 2026-11-03 · Akerselva has water again (issue #63)
- **What:**
  - Akerselva's water shows along the whole river, from Bjølsen to Vaterland: from the banks and bridges, from a car, from the air and from far away.
  - Three things hid it:
    1. The water surface was built upside down. Its triangles faced down, so the graphics card skipped all of them when you looked from above. This alone hid all the water. Now they face up.
    2. In about 8 % of the water area the drawn ground was above the water. The ground is drawn with 4 m and 8 m triangles, and the river bed was only lowered at the grid points inside the river and not near buildings, so the triangles between the bed and the bank came up through the water (most near the falls and where buildings stand at the river). Now the game lowers the grid corners just enough that the drawn ground is under the water at about 53,000 points on the water (every metre, nine points across, the banks twice). The walls of buildings by the river now reach down to the lowered ground, so no building floats.
    3. From more than 450 m away (1.6–9 km in the air) only the far ground is drawn, and it had no water. Now the far ground is also lowered along the river and a simple water ribbon lies on it.
  - The water looks like water: dark green-blue with soft sky reflections and smaller ripples (it looked like pale ice before).
  - On a few sharp bends the water strip folded over itself (triangles facing down, two layers that can flicker). There it now stays inside the bend.
- **Why:** issue #63, "There is no water in akerselva, fix that." (tester, 3 Nov 2026). The water was in the code (PR #51) but could not be seen.
- **Decided here:**
  - Lower the ground (never raise it) instead of drawing the water on top of the ground, so there are no two surfaces at the same height (no flicker).
  - Lower only as much as needed and never deeper than the river bed (0.7 m under the water); ground under building walls may now be lowered, and those walls go down with it.
  - Keep the water 1.5 m wider than the river on each side, as before (wider strips folded on sharp bends).
- **Where:**
  - `game-kayak.js`: `waterStrip` (the water surface, facing up, inside sharp bends), `waterSamples`, `cellWeights`, `sinkGrid` (lowers the drawn ground under the water), `prepare` (now also sinks the 4 m and 8 m grids and sets each riverside building's lowest ground `gm`), the far water ribbon and the far ground (`farWater`), the water material.
  - `surroundings.js`: ground meshes record their grid (`userData.grid`), and district buildings honour `gm`.
  - Tests: `tests/akerselva-water.test.cjs` (new).
- **Checked:**
  - `node --test tests/*.cjs`: 131 pass (3 new).
  - With the real map data: 0 of about 144,000 points on the water have drawn ground above them (before: about 8.6 % of the points, and the whole surface faced down). Lowered grid points are all within 12 m of the water.
  - In the browser (offline): pictures from the banks, a bridge, 45 m and 300 m up and from 2 km away along the whole river show the water; from both banks every 40 m along the river (238 sight lines from eye height, 6 m from the water) the middle of the river is never hidden by ground; in the game's real meshes 0 water points are under the near ground.
  - Cost: +1 draw call and +2,400 triangles (the far ribbon); the near water strips were drawn before too (just upside down). The start takes about 50–80 ms longer (the lowering).
  - Not checked: on the user's own PC; with aerial imagery on.
- **Status:** merged into `main` ([PR #78](https://github.com/jonatsl/haarklous-online/pull/78), 84e0efc) and live (Worker version 645c84cc, 4 Nov 2026). Issue #63 is closed.
### 2026-11-03 · Forgot password and the email check (issue #55)
- **What:**
  - After you create an account, the game sends an email with a **"confirm your email"** link. The link opens the game, confirms the email and logs you in on that browser. The Account box in the pause menu says when the email is not confirmed yet, with a button *Send the email again*.
  - **Forgot password?** is a new button under the log-in form in the pause menu. Type your email and press it: the email has a link that opens the game with a box *Choose a new password* (type it twice). After that you log in with the new password, and the account is logged out everywhere else.
  - Both links work for one hour. The reset link works only once; a used or old link opens the game with a short message that says what to do.
  - The answer to *Forgot password?* is the same whether or not the email has an account, so nobody can test addresses with it. Links can only lead back to the game's own address.
  - The token is removed from the address bar at once, so it is not left in the browser's history.
- **Why:** the user's issue #55: "The game should send two kinds of email: a 'confirm your email' link after sign-up, and a 'reset your password' link from a new 'Forgot password?' button on the log-in form in the pause menu. Each link opens the game, lets you finish the step, and works only once and for a short time." The issue says to choose an email service that works without an own domain.
  - Decided here:
    - **Brevo** sends the emails. It can send to anyone from one confirmed sender address (for example a Gmail address), without a domain of our own, 300 emails a day for free, and it has a plain HTTP API that works from a Cloudflare Worker. Resend and most others send only to your own address until you own a domain.
    - Confirming the email is asked for, not required: you can play, log in and save before you confirm it (so a slow or lost email never locks a player out).
    - "A short time" is one hour for both links.
    - Until the Brevo key is set, the game hides *Forgot password?* and the confirm reminder, and accounts work as before.
- **Where:** `cloud/src/mail.js` (new: the two emails and the Brevo call), `cloud/src/auth.js` (Better Auth's email check and password reset, only when mail is set up; emails go out after the answer), `cloud/src/index.js` (`/api/account-features`), `cloud/scripts/set-mail-secret.mjs` (new: the user's setup), `game-account.js` (`forgot`, `resetPassword`, `confirmAgain`, `link`), `game-main.js` (the buttons, the notes and the link box), `index.html`, `style.css`, `README.md`, `docs/HANDOFF.md`; tests `tests/account.test.cjs` (3 new) and `tests/mail.test.cjs` (new, 3). No database change (the email-confirmed column and the table for the links were already there).
- **Checked:**
  - `node --test tests/*.cjs`: 134 pass (6 new).
  - The real Better Auth 1.7.15 with these settings, in memory with a fake Brevo: sign-up sends the confirm email; its link confirms the email, logs in and opens `/?verified=1`; a second click just opens the game; a bad link opens the game with `INVALID_TOKEN`; *Forgot password?* sends the reset email, an unknown address gets the same answer and no email, a link to another site is refused; the reset link opens `/?reset=1&token=…`; the new password is saved, all sessions are logged out, the old password stops working; the same link a second time and an expired link are refused; without the mail settings the reset says it is not enabled.
  - In the browser (built file, account server stubbed): the link box for a new password (two different passwords are refused, then "Password changed ✓"), the box for an expired confirm link (✕ on the controller closes it, the start screen stays), the token gone from the address bar; in the pause menu the not-confirmed line, *Send the email again*, *Forgot password?* with the note and a bad email refused; *Forgot password?* hidden while creating an account.
  - Not checked: a real email (needs the user's Brevo account and key), the live server.
- **Still to do by the user:** make a free Brevo account, add and confirm a sender address, make an API key, then run `node scripts/set-mail-secret.mjs` in `cloud/` (Claude Code may not write Cloudflare secrets).
- **Status:** merged into `main` ([PR #76](https://github.com/jonatsl/haarklous-online/pull/76), dae1ab6) and live (Worker version 645c84cc, 4 Nov 2026). Issue #55 is closed. The emails start once the user has stored the Brevo key (see the `main` is live entry of 4 Nov 2026).

### 2026-11-03 · `main` is live (PR #75, helicopter and drone lift)
- **What:** the helicopter and drone flight change (PR #75, issue #73) is merged into `main` (29057ae) and deployed (Cloudflare Worker version 281119ea).
  - Deployed from this session's own clean worktree at the merge commit, with `cloud/` packages installed by `npm ci`.
- **Why:** the user said "implement issue 73 then merge and deploy" (3 Nov 2026).
- **Checked:**
  - `node --test tests/*.cjs`: 132 pass on the merged `main`.
  - `main` builds byte-for-byte to the committed `haarklous-game.html`, and the live page is byte-for-byte the build. `/weather` answers 200.
  - In the live game: the helicopter at full collective climbs 7.9 m/s level, 3.9 m/s at 30° nose down and −0.2 m/s at 45°. No console errors.
- **Status:** live.

### 2026-11-03 · Helicopter and drone: tilting costs lift (issue #73)
- **What:**
  - **Helicopter:**
    - Full collective now gives 1.4 × the helicopter's weight in rotor thrust, not 1.85 ×. Level, it climbs about 8 m/s (an H125 climbs 8.5–10 m/s); before it was over 16 m/s.
    - The thrust tilts with the helicopter, as before, but now the spare lift is small enough that you feel it. Holding W (full collective), the climb drops as you pitch forward: about half at 30°, none at 45°, and steeper it sinks. The lift goes into speed instead. Banking costs the same as pitching.
    - At centre collective, level, it still hovers; tilted, it sinks unless you add collective.
    - A little more air drag at speed: the top speed flying level is now about 285 km/h, the H125's never-exceed speed. Before it could reach about 430 km/h.
  - **FPV drone (angle mode):**
    - Before, the drone added thrust for the tilt by itself, so it never lost height. Now it doesn't: tilted, only part of the thrust holds it up, so it sinks (about 1.4–1.6 m/s at full tilt) unless you push thrust up. With thrust up it climbs while it flies forward.
    - Centred and level it still holds its height. Acro mode was already like this.
  - Help texts (README, start and pause screens, the ANGLE message) say so.
- **Why:** the user's issue #73: "When changing roll and pitch the helicopter should also lose altitude … when holding down w and pitching forward it should climb less altitude". The user asked to implement it and to merge and deploy (3 Nov 2026).
  - Decided here: no extra lift from forward speed (a real helicopter gets some, "translational lift"), because the issue asks for pitching forward to climb less.
- **Where:** `game-aircraft.js` (helicopter lift and drag, drone thrust), `game-main.js` (ANGLE message), `README.md`, `index.html`, `docs/HANDOFF.md`, new test `tests/flight.test.cjs`.
- **Checked:**
  - Node tests 132/132 (4 new). Run against the old physics the new tests fail (16.6 m/s climb; the drone did not sink at full tilt).
  - In the game (simulated controller, frames stepped by hand): the helicopter climbed 7.8 m/s at full collective level; held about 55° nose down it sank 3.1 m/s at full collective and 7.6 m/s at centre, at about 260 km/h; let go, it levelled and stopped sinking. The drone hovered at 0.0 m/s, sank 1.4 m/s at full tilt (69 km/h) and climbed 3.9 m/s with thrust up while tilted. No script errors.
  - Not checked: a real DualShock 4, mouse flying on the user's PC.
- **Status:** merged into `main` ([PR #75](https://github.com/jonatsl/haarklous-online/pull/75), 29057ae) and live (Worker version 281119ea, 3 Nov 2026). Issue #73 is closed.

### 2026-11-03 · `main` is live (PR #70, saved progress, badges and the photo hunt)
- **What:** saved progress for accounts, badges and the photo hunt (PR #70, issues #54 and #58) are merged into `main` (93d4f27) and deployed (Cloudflare Worker version a75a02dc).
  - Deployed from this session's own clean worktree at the merge commit, with `cloud/` packages installed by `npm ci`.
  - The deploy added the new Durable Object `Profile` (migration v3) that keeps each account's progress and photos. The Supabase database did not change.
- **Why:** the user said "Merge and deploy" (3 Nov 2026).
- **Checked:**
  - `node --test tests/*.cjs`: 128 pass on the merged `main`.
  - `main` builds byte-for-byte to the committed `haarklous-game.html`, and the live page is byte-for-byte the build. `/weather` answers 200.
  - On the live server `/api/progress` and `/api/photos` answer 401 "Not logged in" without a login (so the login check runs and the test login of `wrangler dev` is not there).
  - The live game loads with no console errors; the badges list (26) and the ten photo places are there.
  - Not checked: saving with a real account on the live server (Claude does not log in to real accounts), a real DualShock 4.
- **Status:** live.

### 2026-11-03 · Accounts save your progress; badges and a photo hunt (issues #54 and #58)
- **What:**
  - **Saved progress (issue #54):**
    - Logged in, these are saved to your account: money and empty bottles, the bag, your photos, badges, best scores (disc golf, petanque, table tennis, paintball, the mission, skydiving, kayak, the run, Klatreverket), the catacomb map and your settings (look sensitivity, music volume, minimap).
    - Log in on another PC or browser and everything is there.
    - It saves by itself every 20 s when something changed, when the tab is hidden and when it closes. The account box in the pause menu says when it last saved.
    - The first time you log in on a browser that has progress of its own, the game asks whether to move it into the account. Yes: money, bottles and the bag add up, the better best score wins, and badges, climbing ticks, the catacomb map and photos join. No: it stays in the browser and comes back when you log out, and you are not asked again.
    - Logging out saves once more and brings back the browser's own progress.
    - Photos go to the account's own album, at most 60 per player. A full album says so; delete old photos in the gallery (✕ / Delete twice, which also works without an account).
    - Without an account nothing changes: everything stays in the browser.
  - **Badges and the photo hunt (issue #58):**
    - A list in the pause menu (button *Badges and best scores*, R1 on the controller, B on the keyboard; B while walking opens it directly).
    - 16 badges from playing: the hostage mission, a hole in one, all 12 holes at Muselunden, beating Arne at petanque, winning a paintball game against other players, landing within 10 m of the skydiving target, climbing a route and passing the brattkort at Klatreverket, kayaking down Akerselva, beating Ola at table tennis, the Ensjø → Rathkes gate run, going down into the catacomb, opening Moby-Dick, throwing a log on the firepit, flying 50 m up, and finding every photo-hunt place.
    - The photo hunt: Torshovoksen, HODET N.N., Deichman Grünerløkka, Klatreverket Torshov, the Rotunda of bones in the catacomb, Muselunden (the basket of hole 1), MUNCH, the Opera, Rathkes gate 1 and your own street door. A photo counts when the place is in the picture (not at the very edge), big enough (go closer or zoom in) and nothing solid is in the way; the street door counts only from the front. Otherwise the game says what was wrong. The list shows your photo, or a hint.
    - Each new badge shows a short message with its icon or photo and pays 50–300 kr.
    - Best scores in the same list.
    - A landing target for skydivers (orange and white circles, 21 m across) on the grass 180 m down the airstrip, ◎ on the map. After landing the game says how far from it you were.
- **Why:** the user's issues #54 ("the game should remember your progress on the server … money and bottle deposit, the items in your bag, your photos, your best scores … your settings … asks if you want to move it into your account … Photos … their own storage, with a limit") and #58 ("achievements … photo hunt … the list shows the photo you took, and a hint … short message on screen and some kroner … saved with your account"). The user asked to implement both (3 Nov 2026).
  - Decided here:
    - Photos and progress live in one Cloudflare Durable Object per account (SQLite storage, free plan), not in the Supabase database, so photos do not fill the 500 MB database and no database change is needed.
    - The photo limit is 60 per player.
    - Graphics quality and aerial imagery stay per PC (they depend on the computer).
    - The street door is the tenth photo place; the "On target" badge needed a target, so one was added at the airstrip.
    - Badges are checked from what is saved (best scores, ticks, times), so progress moved into an account gets its badges too.
- **Where:**
  - `game-progress.js` (new): what progress is, how two copies join, the sync with the server, the account's photo album.
  - `game-badges.js` (new): badges, photo hunt places, the photo check, best scores, the list and the message.
  - `cloud/src/progress.js` (new): the server side; `cloud/src/auth.js` (who is logged in); `cloud/src/index.js` (routes); `cloud/wrangler.toml` (Durable Object `Profile`, migration v3).
  - `game-camera.js`: the album can be the browser's or the account's; delete in the gallery.
  - `game-main.js`: wiring, the question box, the badge checks, the photo hunt places and sight line, the skydiving target, the pause menu.
  - `game-shops.js`, `game-music.js`, `game-map.js`, `game-catacomb.js`, `catacomb-layout.js`, `game-climbing.js`, `game-kayak.js`, `game-route.js`: read their saved value again when an account's progress is loaded.
  - `game-minigames.js`, `game-tabletennis.js`, `case-game.js`: report results for the best scores.
  - `index.html`, `style.css`, `README.md`, `docs/HANDOFF.md`; tests `tests/progress.test.cjs`, `tests/badges.test.cjs`.
- **Checked:**
  - Node tests 113/113 (11 new); 128/128 after merging `main` (jobs and bikes, the disc golf minimap). The merged game starts, the phone (D-pad →) and the badges list (R1) open and close, no script errors.
  - On a local copy of the server (`wrangler dev`, logged in as a test user): saving and loading, bad input refused, the 61st photo refused.
  - In the browser: the question and both answers; 900 + 777 = 1677 kr after moving, the photo moved; a newer save from "another PC" loaded on reload; log-out saved the last change and brought the browser's copy back; deleting a photo in the account album; all ten photo places photographed through the game's own camera path (photos checked by eye); the badges list; a real canopy landing 7.8 m from the target gave "On target" and 150 kr.
  - Not checked: the live server (needs the merge and a deploy), a real DualShock 4, two PCs at the same time (the last save wins).
- **Status:** merged into `main` ([PR #70](https://github.com/jonatsl/haarklous-online/pull/70), 93d4f27) and live (Worker version a75a02dc, 3 Nov 2026). Issues #54 and #58 are closed.

### 2026-11-03 · `main` is live (PR #61, the disc golf course on the minimap)
- **What:** the disc golf course on the minimap and the walk to the next tee (PR #61, issue #60) are merged into `main` (4bfcf20) and deployed (Cloudflare Worker version 4a8eab68).
  - Deployed from this session's own clean worktree at the merge commit, with `cloud/` packages installed by `npm ci`.
  - The jobs, e-scooters and city bikes (PR #62) were already live before this deploy; their "live" entry is in PR #66.
- **Why:** the user said "Merge and deploy" (3 Nov 2026).
- **Checked:**
  - `node --test tests/*.cjs`: 117 pass on the merged `main`.
  - `main` builds byte-for-byte to the committed `haarklous-game.html`, and the live page is byte-for-byte the build.
- **Status:** live. Issue #60 is closed (GitHub closed it when PR #61 was merged).

### 2026-11-03 · Disc golf course layout on the minimap (issue #60)
- **What:**
  - During a disc golf round (Muselunden or Torshovdalen) the round minimap shows the course:
    - the course outline (Muselunden's own outline; for Torshovdalen, which has none, a line round its tees and baskets),
    - every hole's tee with its number, its basket (yellow) and a line from tee to basket,
    - the hole you play bright, the other holes faded,
    - your lie (where your last throw landed) as a pink dot with the metres to the basket.
  - The minimap zooms so the whole hole you play fits (tee, basket and your lie).
  - After each hole you now walk (or run) to the next tee. The minimap shows the way there with a dashed line, and the card counts the metres to the tee. The next hole starts when you are within 3 m of its tee. □ takes you straight there, as the old automatic move did. ○ still ends the round.
  - The big map (touchpad) shows the same layout while a round is on. The course's normal map icons are hidden then.
  - If the minimap is switched off in the pause menu, it turns on by itself during the round and off again afterwards. The saved setting does not change.
  - If you keep R2 held from running when you reach the tee, it does not start a throw; let go of R2 first.
- **Why:** issue #60 (the user asked to implement it, 3 Nov 2026). Before, the game moved you to the next tee by itself; the issue says you walk there and the minimap shows the way, so walking was added.
- **Where:**
  - `game-map.js`: `map.course`, `drawCourse` (minimap and big map), `courseOutline`, `courseRange`; the minimap shows during a round.
  - `game-minigames.js`: the walk between holes (`walk`, `beginHole`), `layout()` for the map, `toLocal`.
  - `game-main.js`: `updateMinigame` lets you walk between holes, `updateGuide` gives the map the round's layout, the scorecard text, the course tag on the map icons.
  - `README.md`, `index.html` (controls text and the minimap setting), `docs/HANDOFF.md`.
  - Tests: `tests/map.test.cjs` (outline, zoom) and `tests/minigames.test.cjs` (walk to the next tee, □, ○, the last hole, the layout).
- **Checked:**
  - `node --test tests/*.cjs`: 107 pass (5 new); 117 pass after merging `main` with the jobs and bikes (PR #62). On the big map the course's icons stay hidden during a round, and the city bike docks keep their zoom labels.
  - In the browser (simulated controller, offline): a real throw on Muselunden hole 1 landed 68 m short and showed as the pink dot with "68 m"; after the hole the walk to tee 2 showed the dashed line and "43 m to the tee"; running onto the tee started hole 2 without a throw; the big map showed the layout; ○ ended the round and the minimap went off again (setting off) or stayed on (setting on); Torshovdalen showed its drawn outline. No script errors.
  - Not checked: on the user's own PC and controller.
- **Status:** merged into `main` ([PR #61](https://github.com/jonatsl/haarklous-online/pull/61), 4bfcf20) and live (Worker version 4a8eab68, 3 Nov 2026). Issue #60 is closed.

### 2026-11-03 · `main` is live (PR #62, jobs, e-scooters and city bikes)
- **What:** delivery and taxi jobs, e-scooters and Oslo city bikes (PR #62, issues #56 and #57) are merged into `main` (9bdda69) and deployed (Cloudflare Worker version a218d9f4).
  - Deployed from this session's own worktree at the merge commit, with `cloud/` packages installed by `npm ci`.
- **Why:** the user said "Merge and deploy" (3 Nov 2026).
- **Checked:**
  - `node --test tests/*.cjs`: 112 pass on the merged `main`.
  - The live page is byte-for-byte the build.
  - The live game loads the 40 city bike docks, the 881 street doors and the phone, with no console errors.
- **Status:** live.

### 2026-11-03 · Delivery and taxi jobs; e-scooters and Oslo city bikes (issues #56 and #57)
- **What:**
  - **Phone:** D-pad → (keyboard → or P) opens a phone on foot or in a vehicle: start or stop a delivery shift, turn taxi on or off, and see the nearest e-scooter and city bike dock (✕ sets the waypoint). □ at the *JOBB* signs beside Joker and Kiwi opens it too.
  - **Delivery (#56):**
    - An order comes in from a real café, restaurant or takeaway near Torshov (22 places from OpenStreetMap) or from Joker / Kiwi. The waypoint, the minimap and a yellow ring show where to go.
    - □ there picks up the order. Then it must go to a real street door: one of 881 OpenStreetMap addresses, with the door on the side that faces its own street. A door with the house number appears on the building.
    - Pay: 35 kr + 7 kr per 100 m, up to 50 % more for being fast, 40 % when the time has run out. On foot, running, by bike, scooter, motorcycle or car.
  - **Taxi (#56):**
    - In a car as the driver, turn on taxi: the roof light comes on. A passenger calls from a street address and waits at the kerb; stop beside them and they get in the back seat and ask for an address in the neighbourhood.
    - Fare 65 kr + 20 kr per km. Smooth and fast driving gives a tip up to a quarter of the fare. Crashes, hard braking and swerving, wrong turns (driving 45 m away from the destination) and drunk driving make the passenger angry (a bar on the job card, comments in a speech bubble) and the tip smaller or nothing.
    - Getting out ends the taxi shift; a passenger in the back leaves without paying.
  - **With friends online (#56):** others see your taxi light and your passenger. A friend who rides along (passenger seat or pillion) sees your job, follows your waypoint and gets half of each payment.
  - **E-scooters (#57):** 48 on the pavements around Torshov and Grünerløkka. □ unlocks one: 10 kr, then 3 kr every started minute. Ride standing, alone, at up to 20 km/h. Getting off ends the ride; the scooter stays there, for the other players too.
  - **City bikes and e-bikes (#57):**
    - The 40 real Oslo Bysykkel docks around Torshov, Myrens and Grünerløkka, from the operator's open data (GBFS, 3 Nov 2026), each with up to 10 of its slots, a name totem and about half full (a third e-bikes).
    - The real prices: 8 kr, then 1 kr (e-bike 2 kr) for every started minute after the first.
    - R2 pedals: about 22 km/h on the flat, 13 km/h up a 3.6 % hill, 7 km/h up 8 %; the e-bike keeps 23 km/h up 3.6 % and 16 km/h up 8 % (its motor stops helping at 25 km/h).
    - Return it to any dock with a free slot (□). Elsewhere □ locks it and the trip goes on; after 15 minutes outside a dock you pay a 250 kr fee for not returning it (the game's own rule). Nobody else can take a bike you have locked.
    - The map shows every dock with the number of free bikes; zoomed in, its name and how many are bikes and e-bikes.
  - **A fix for everyone online:** when a player got off a vehicle, the others dropped the last position update, so the vehicle could stand a little wrong for them. Now it stands exactly where it was left.
- **Why:** the user's issues #56 ("Delivery and taxi jobs") and #57 ("E-scooters and city bikes", with the comment "include some e-bikes too"); the user asked to implement both (3 Nov 2026).
  - The e-scooter price is a typical Oslo price, not one company's, and no company names or logos are used. The 250 kr fee and the 15 minutes are the game's own choice (the issue asks that keeping the bike too long or not returning it costs more).
  - The waiting passenger stands at the kerb, not at their door: some buildings stand 20 m back from the street.
- **Where:** `game-jobs.js`, `jobs-data.js`, `game-rentals.js`, `rides-data.js`, `tools/make-jobs-rides.cjs`, `assets/gbfs/oslo-bysykkel-2026-11-03.json`, `assets/osm/jobs-osm-2026-11-03.json`, `game-main.js` (docks and signs, vehicles, prompts, phone, job card, crew share, online state), `game-vehicles.js` (`onHit`, shared model parts), `game-multiplayer.js` (last position on getting off, cycling speed), `game-avatars.js` (scooter and cycling poses), `game-audio.js` (e-motor, unlock, bell), `game-map.js` (dock labels when zoomed in, legend), `index.html`, `style.css`, `README.md`, `docs/HANDOFF.md`, `tests/jobs-rides.test.cjs`.
- **Checked:**
  - Node tests 112/112 (10 new): prices, dock counting, the docks clear of buildings and streets, seeded scooter places, delivery pay, taxi fare / mood / tip, wrong turns, orders, doors on the street side of their building.
  - In the browser (simulated controller): scooter unlocked (10 kr), top speed exactly 20 km/h, ride ended and paid; city bike taken from a dock (count 7 → 6, map label updated), rolled out of the slot, locked outside a dock (250 kr after 15 min), e-bike returned into a free slot with the right price (3:20 → 14 kr); delivery from the phone: order at Kiwi, door with its number on Siloveien 2, paid 103 kr; taxi: call, boarding, a crash (mood 82 → 48, tip 7 kr), payment, getting out ends the shift. No script errors.
  - Online with two players on a local lobby server: a scooter left by one is exactly there for the other (live and after joining); the other sees the taxi light and the passenger in the back seat; the friend riding along got half of the fare (44 of 87 kr); a locked city bike cannot be taken by the other.
  - Cost: about 6 draw calls per scooter or bike in view (with shadows), 3 per dock.
- **Not checked:** a real DualShock 4, the look and sound on a real screen, real players in different homes.
- **Status:** merged into `main` ([PR #62](https://github.com/jonatsl/haarklous-online/pull/62), 9bdda69) and live (Worker version a218d9f4, 3 Nov 2026). Issues #56 and #57 are closed.

### 2026-11-03 · `main` is live (PR #50, the catacomb)
- **What:** the catacomb (PR #50, issue #43) is merged into `main` (85841c8) and deployed (Cloudflare Worker version cfea339d).
  - Deployed from this session's own worktree at the merge commit, with `cloud/` packages installed by `npm ci`.
  - The first deploy try was blocked by Claude Code's permission check until the user asked for it.
- **Why:** the user said "Merge 50", then "All merged things should be deployed now" (3 Nov 2026).
- **Checked:**
  - `node --test tests/*.cjs`: 102 pass on the merged `main`.
  - The live page is byte-for-byte the build, and `/weather` answers 200.
  - The live game loads the catacomb (66 chunks), Klatreverket, the kayak and the Ensjø run, with no console errors.
- **Status:** live.

### 2026-11-03 · `main` is live (PR #49)
- **What:** Klatreverket Torshov (PR #49, issue #40) is merged into `main` and deployed (Cloudflare Worker version 6b288cd0).
  - Deployed from a clean worktree of the merged `main` (102a042), with `cloud/` packages installed by `npm ci`.
- **Why:** the user said "Merge this then" (3 Nov 2026), answering whether to merge and deploy PR #49.
- **Checked:**
  - `node --test tests/*.cjs`: 93 pass on the merged `main`.
  - The live page is byte-for-byte the build (apart from line endings); `/weather` answers 200.
  - The live game loads with Klatreverket (112 routes), the Gamle Oslo and Myrens ground and the kayak.
- **Status:** live.

### 2026-11-03 · A large catacomb with three entrances (issue #43)
- **What:**
  - **Three entrances, about 100 m apart, marked ☠ on the map:**
    - North: the petanque lawn.
    - West: the west side of Torshovdalen.
    - South: the big lawn north of HODET N.N.
    - The doors are 86–111 m apart.
    - Each is a small stone mausoleum (sign *KATAKOMBENE*, a stone skull, an open iron gate). A straight stone stair (27–35 m long, about 30°, with a half landing) goes down 14–19 m to an entrance hall.
  - **The catacomb:** about 1.5 km of galleries on a 2 m grid, 11 rooms and halls, all connected, so every entrance leads everywhere. About half is lit, half dark.
    - **Lit parts** (85 torches on the walls, with real flickering flames):
      - Bone galleries: stacked long bones with two rows of skulls set in them and one on top, as in Paris.
      - The rotunda, with a pillar of bones ringed with skulls.
      - Two chapels with skull altars and candles, and the hall of skulls with columns.
      - The crypt, with a sarcophagus and candles.
      - Carved tablets: *STANS! HER BEGYNNER DØDENS RIKE* in each entrance hall, *MEMENTO MORI*, and the names of the streets above (like the street plaques in Paris).
    - **Dark parts:** old quarry tunnels with timber props, blind side galleries with loose bones and cobwebs, the collapsed quarry, the quarrymen's room and well.
  - **Torch:** where it is dark the prompt says "□ / L1 Switch on your torch". L1 / Q switches it on and off anywhere underground. It goes off when you come back up.
  - **Map:** underground the map is wiped. It shows only the catacomb cells you have seen (line of sight, further where it is lit or your torch is on), the torches you saw, the rooms' names and the three ways out. The minimap shows the same. What you have seen is kept in this browser.
  - **Sound:** no music underground; dripping water with echo, a low hum, torches crackling, footsteps on stone with echo.
- **Why:**
  - The user's issue #43: "a large catacomb with three entrances … 100 meters between the entrances … marked on the map … real-looking skulls … lit up with real fire sticks on the wall, other darker places a button for torch … the map should be wiped, and a new map should form … based on where you have been".
  - Decided here:
    - "Torch" for the dark parts is a hand torch (a beam of light).
    - The explored map is kept between visits.
    - The entrances stand on open lawns that tests keep clear of paths, trees, lamps, buildings and the other places.
- **How (in short):**
  - The torch light is worked out once, at load, for every corner of the walls, with line of sight in the tunnels, and stored in the geometry. The game adds no three.js lights, so nothing changes for the rest of the world's shaders.
  - Deep down, the world above, the far scene and the sun's shadows are not drawn.
  - Skulls are instanced in three levels of detail (the 32 nearest in full detail).
- **Where:**
  - `catacomb-layout.js`: the plan, stairs, collision, map memory; pure, Node-tested.
  - `game-catacomb.js`: geometry, textures, light, torch, map layer, sound.
  - `catacomb-models.js`: skulls, femurs and the bone-wall texture, made by a helper agent.
  - `game-main.js`: holes in the ground, floors and walls, the prompt, the map layer, the underground rendering.
  - `game-map.js`: draws the layer instead of the street map.
  - `index.html`: scripts and the controls text.
  - `tests/catacomb.test.cjs`.
- **Checked:**
  - Node tests 73/73 (9 new). The new tests walk in through each door and down each stair with the game's collision code. They also check the 100 m spacing, rock cover over every gallery, connectivity and the map memory.
  - In the browser (simulated controller): walked down the north stair to the hall; the map switched; the dark tunnel showed the prompt and □ lit the torch; screenshots of the mausoleum, the ossuary, the rotunda, the crypt and the Sacellum.
  - Underground about 100 draw calls and 0.8 M triangles. On the surface by the mausoleums it is 1.2 k calls and 1.6 M triangles, as before.
  - Not checked: frame rate on the user's PC (the browser pane was hidden), and sound by ear.
- **Status:** merged into `main` ([PR #50](https://github.com/jonatsl/haarklous-online/pull/50), 85841c8) and live (Worker version cfea339d, 3 Nov 2026).

### 2026-11-03 · `main` is live (PR #51)
- **What:** Grünerløkka (PR #51: Akerselva kayak, table tennis at Schous plass, Deichman Grünerløkka and its librarian, Rathkes gate 1) is merged into `main` and deployed (Cloudflare Worker version ddf8bd0a). Issues #44, #45 and #47 are closed.
  - Deployed from this session's own worktree at the merge commit (131d8e5). `main` had not moved since PR #48, so the merge holds only PR #51.
- **Why:** the user asked to make a PR and merge it when done (3 Nov 2026); `AGENTS.md` asks for a redeploy after game changes.
- **Other open PRs:** #49 (Klatreverket, the Myrens patch) and #50 (catacomb) need a routine merge of `main`: PR #51 added lines next to theirs in `game-main.js` (right after the districts are decoded, the floor and obstacle lists, findPrompt, the test handle), `index.html`, `README.md` and this log. When #49 is in, the kayak uses its ground on the Sagene stretch by itself.
- **Checked:** the live page is byte-for-byte the build; `/weather` answers 200; the live game loads the library (12,580 books), the table, the gate and the three kayak racks, with no console errors.
- **Status:** live.

### 2026-11-03 · Grünerløkka: Akerselva kayak, Schous plass, Deichman, Rathkes gate 1 (issues #44, #45, #47)
- **What:**
  - **Kayak on Akerselva (#45):** three racks (Bjølsen 4.7 km, Sagene 2.6 km, Grünerløkka 0.9 km to go). Left stick ↑ / W paddle, ↓ / S back, ←→ / A D turn (the user's wish); look with the right stick / mouse; R3 / V view from behind; □ out on a bank. The real river from OpenStreetMap and Kartverket: course, width, water level, 81 m of drop with ten falls (white water, splash, shake), 46 bridges you can paddle under and walk or drive over. The run ends at Vaterland before the culvert; best times kept; 40 kr a finish, 80 kr a new best. Other players see you in your kayak.
  - **Table tennis at Schous plass (#44):** an outdoor concrete table in the park, played against Ola: real rules (to 11, two serves each, win by two, serve bounces on your side first, net, out, double bounce); R2 swings with timing, the camera aims, L2 smashes; 60 kr for a win. OpenStreetMap has no table mapped there, so the place in the park is my choice.
  - **Deichman Grünerløkka (#44):** the 1914 library hall at its real place (white plaster, small-paned windows, black tiled hip roof, entrance gable with steps, after a photo on Wikimedia Commons), with wall shelves, rows of shelves, about 12,600 plain books, reading tables, Serieteket's comics corner and the librarian's desk. *The Inner Game of Tennis* (W. Timothy Gallwey) is the one book with a printed spine; □ shows its front cover and a short summary. *Moby-Dick* lies on a reading table as a green cloth-bound book; □ opens it at chapter 1: "Call me Ishmael." (public domain text).
  - **The librarian (#47):** glasses, curly hair, a scarf. Run inside – or talk loudly on voice chat there – and she comes at you, shushes you ("Hysj! Ikke løp i biblioteket!") and walks back to her desk; after a shush you can only walk for 5 s. Other players' running and voices count too.
  - **Rathkes gate 1C (#44, preparation):** checked on Google Street View: the way into the backyard is the iron gate under the "1" at the east end of the façade. In the game: that gate (□ opens both leaves), the passage under the building, the backyard and the doors 1B and 1C ("5. etg · kommer"). What the photos are needed for is in `docs/RATHKES-1C.md`.
- **Why:** issues #44, #45 and #47 (the user, 2 Nov 2026), done together at the user's request (3 Nov 2026: "implement issue 44-47 … make sure you note the other ongoing workflows to not collude with them"). #46 is not an issue but the waypoint/minimap PR from another session (already merged).
- **Not copied:** the real cover art of *The Inner Game of Tennis* belongs to its publisher, so the game draws a look-alike typographic cover (title, author, a tennis ball). A photo of the user's own copy can replace it.
- **Working beside the other sessions:** all places are in the Gamle Oslo patch (PR #48), so this branch was built on it and uses its prepare hook (drop or change a decoded building, lower the ground) without touching its files. The river also runs through the Myrens patch of the Klatreverket session (PR #49, widened to x −1200…−688, s −176…560 for this, agreed by message); until that patch is on `main` the kayak draws simple banks there. The river bed stays 6 m and more from the climbing hall.
- **Where:** `game-kayak.js`, `akerselva-data.js`, `tools/make-akerselva.py`, `assets/osm/akerselva-*`, `game-library.js`, `game-tabletennis.js`, `game-rathkes.js`, `game-main.js` (prepare step, modules, `kayak` mode, prompts, `grunerTick`, online state), `game-voice.js` (voice levels), `game-audio.js` (new sounds), `index.html`, `README.md`, `docs/HANDOFF.md`, `docs/RATHKES-1C.md`, `tests/grunerlokka.test.cjs`.
- **Checked:**
  - Node tests 84/84 (13 new): all three runs paddled to Vaterland inside the banks, bed lowering, library paths, the librarian's chase / shush / return, serve order and legal serves, the net, the Rathkes split.
  - In the browser: the library outside and inside, both books (cover; "Call me Ishmael."), the librarian chasing and shushing a runner and walking back, a table-tennis rally with Ola, kayaking from Sagene and Grünerløkka (water, banks, bridges, HUD), the gate opening, the passage and the 1C prompt. No script errors.
- **Not checked:** a real DualShock 4, a real microphone for the loudness check, two real players online.
- **Status:** PR #51 (https://github.com/jonatsl/haarklous-online/pull/51), merged into `main` and live (Worker version ddf8bd0a).

### 2026-11-03 · `main` is live (PR #48)
- **What:** Gamle Oslo, Ensjø and the way there (PR #48) is merged into `main` and deployed (Cloudflare Worker version ea397923).
  - Deployed from this session's own worktree at the PR's last commit. `main` had not moved since PR #46, so the merged `main` builds to the same page.
  - Before that the live page was checked to be exactly `main` (PR #46), so nothing else went live with it.
- **Why:** the user asked to merge and deploy "if possible and not colliding with anything else" (3 Nov 2026).
- **Other open PRs:**
  - PR #49 (Klatreverket) is built on PR #48, so it now shows only its own changes.
  - PR #50 (catacomb) and PR #48 both added lines at the same places in `game-main.js`, `index.html`, `README.md` and this log. They are side by side, not overlapping, so #50 needs a routine merge of `main`.
  - The one link to keep when merging #50: its `cutsGround` check goes into the height of every floor in `groundFloors` (`world.terrainFloors().map(...)`), where #48 had replaced the single `groundFloor`.
- **Checked:**
  - The live page is byte-for-byte the build (apart from line endings).
  - `/weather` and `/api/auth/get-session` answer 200.
  - The live game starts, goes online with a lobby code, and has the district (7,938 buildings, 9 key buildings) and the run's prompt at Ensjø.
  - The only console error is the old missing favicon.
- **Status:** live.

### 2026-11-03 · Klatreverket Torshov: bouldering and rope climbing at the real climbing centre (issue #40)
- **What:**
  - Klatreverket Torshov at its real place, Myrens verksted 3K: OSM way 1031709261 (Kartverket building 80554273), shared in real life with Myrens Treningssenter. The OSM node of the gym is inside it.
  - The building's roof heights are Kartverket's surface model (DOM). The hall wing is 60.2 × 19.8 m, with the eaves 14.5 m above the floor (the floor is at street level by the entrance), so the walls are 14 m like the real ones.
  - Inside, after klatreverket.no:
    - Hallen: 14 m walls with different steepness and top-ropes on about half the routes.
    - Konkurranseveggen: 14 m high, 7 m overhanging, lead only.
    - Galleriet and Kursrommet: 10 m walls with a top-rope on every route.
    - The 2026 autobelay tower: six 14 m lines.
    - Bouldering on three floors: Hula (a roof cave, easier grades), Discorommet (3.5 m walls) with the slab corner, the inner room (harder problems).
    - The training room on the 4th floor: Moonwall 40° with LED problems, Vippevegg, system wall, technique corner, campus ladder, hangboard.
    - Reception with Klatresjappa, the price board, the receptionist, and Siri, your climbing partner.
    - 112 routes and problems, 2,406 holds, set by a seeded generator so every computer in a lobby has the same walls.
  - Real rules and prices:
    - Entry 155 kr before 16 on weekdays, 175 kr after 16 and at weekends.
    - Rent shoes 50, harness 50, chalk 20, all three 100 kr.
    - The autobelay introduction is free and needed before the autobelays.
    - You need climbing shoes on the walls and a harness on the ropes.
    - The brattkort test can only be taken when the climbing staff is on duty: after 17 on weekdays, after 11 at weekends.
    - Norwegian grades for routes, Font grades for boulders.
  - Climbing that you do with your hands:
    - Hold L2 / R2 (the mouse buttons) to grip; let go with one hand, look at the next hold and grip again.
    - Feet find footholds by themselves.
    - Reach depends on the other hand, your feet and how steep the wall is.
    - A pump meter (wall angle, hold size, one hand, feet); shaking out, chalk, jumps for far holds.
    - Off-route holds are noted.
    - Bouldering drops you on the mats.
    - Top rope with Siri belaying; lead with clipping every quickdraw and the anchor (falls twice the distance above the last clip, a ground fall when nothing is clipped); the autobelay lowers you.
    - Ticks (flash / sent / top rope / autobelay) and your best hangboard time are saved in the browser.
  - The brattkort test: three questions, then you belay Siri (take in the rope, brake when she falls, lower her). Passed, you can belay Siri whenever you like.
  - Multiplayer: others see you climbing and hanging on the rope (stances `climb`, `hang`, `belay`).
  - The ground round Myrens: a district patch 'myrens' (x -1200..-688, s -176..560) in the format of PR #48. It also closes the gap along Akerselva between the old world and Gamle Oslo, for the kayak work (issue #45). Klatreverket's prepare step drops its building from the patch and lowers the patch's ground under the hall.
  - A ramp from the street to the door (the doorstep is 16 cm up; walk floors only join within 5 cm).
- **Why:** the user's issue #40 ("Implement the climbing center at torshov and make it possible to go bouldering and normal indoor climbing there. It must be proper interactive.") and goal (2 Nov 2026): "it must be like it is in real life and at its real location."
  - The gym is about 980 m from the address, outside the old ±760 m world, so it needed the district patch format of PR #48 (agreed with the Gamle Oslo session: it made the format, this branch adds the Myrens patch).
  - The routes are not the real gym's routes (those change every Tuesday and Thursday); the rooms, heights, rules and prices are the real ones.
- **Fixed on the way:** `tools/make-district.py` set the height reference from rows outside a patch west of the old grid. The Myrens ground came out 17 m wrong; it now uses the old grid inside the patch's box. Gamle Oslo is unchanged, and the fix is on PR #48 too.
- **Where:** `game-climbing.js` (new), `climbing-data.js` and `tools/make-climbing.py` (new), `myrens-data.js` and `assets/osm/myrens-*` (new, from `tools/fetch-district.py` / `tools/make-district.py`), `game-main.js`, `game-avatars.js`, `game-multiplayer.js`, `index.html`, `style.css`, `tools/make-district.py`, `tests/climbing.test.cjs` (new), `README.md`, `docs/HANDOFF.md`.
- **Checked:**
  - `node --test tests/*.cjs`: 80 pass. New tests:
    - the real building, heights and floor;
    - prices, the staff hours and the opening hours;
    - wall heights and that every wall fits in the building;
    - the same routes on every computer;
    - a climbing robot using the game's own climber reaches the top of all 112 lines, clipping every bolt on lead;
    - top-rope, lead, autobelay and boulder falls; lowering;
    - the prepare step;
    - the belay test passes a careful belayer and fails a careless one.
  - In the browser (simulated controller, offline, about 70 fps in the hall):
    - paid and rented at the reception (255 kr);
    - a Hula boulder sent with L2 / R2 and dropped onto the mat;
    - a Galleriet top-rope sent, taken and lowered;
    - Konkurranseveggen led with 11 / 11 clips and the anchor;
    - a lead fall 1.75 m above the last clip caught after 5.5 m, then climbed on from the rope;
    - autobelay;
    - a Moonwall problem lit and sent;
    - the brattkort test passed;
    - walked from the old world over the seam at x -760 into the Myrens patch, and from the street up the ramp into the lobby.
  - Not checked: a real DualShock 4, real frame rate on the user's PC, two real players climbing together online.
- **Status:** on `main` (PR #49, merged 3 Nov 2026 with the user's OK) and live (Worker version 6b288cd0).

### 2026-11-02 · Gamle Oslo, Ensjø and the way there (issue #38)
- **What:**
  - A new "district patch" of the world south of the old ±800 m square: local x −1600…1792, s 560…4000 (3.4 × 3.4 km), walkable to 40 m inside its edges. It runs from Carl Berner down Trondheimsveien to Sofienberg and Schous plass, and through Rodeløkka, Tøyen, Kampen, Vålerenga, Ensjø, the edge of Helsfyr, Grønland, Gamlebyen and Bjørvika to the fjord.
  - Real ground heights: Kartverket's 2 m terrain model on an 8 m grid. Where it overlaps the old 4 m grid it copies its values exactly, so there is no seam (tested). Real steep places such as Kampen's rock face and the Akerselva ravine are kept.
  - Real streets, paths, tram and rail lines, parks, grass, woods, water, pitches and parking from OpenStreetMap, painted on the ground (or the Esri aerial photo, which loads when you come within 700 m) and drawn on the map and minimap.
  - About 7,900 buildings in their real places: OpenStreetMap footprints, heights from their storey counts (about half have them) or a default per building type. Brick blocks get Torshov's facade and hip roofs, other buildings plaster with windows, tall ones glass bands, halls ribbed metal. Shapes are simple, not exact copies, as the user allowed.
  - Key buildings modelled on their real footprints (`game-landmarks.js`): Sofienberg, Paulus, Kampen, Vålerenga, Grønland, Gamlebyen and Tøyen churches (brick nave with arched windows, steep roof, tower with clocks and spire at the narrow end of the footprint), MUNCH (60 m, the top bends toward the fjord, red sign), the Opera (white roof you can walk up from the plaza to 32 m, glass walls, stage tower) and eight tall chimneys (Freiapipa 50 m, Ringnespipa 40 m …). Oslo Plaza (117 m) and Posthuset (111 m) get their real heights. Sizes and colours are estimates (±20 %).
  - Parks are real but light: the ~9,700 mapped trees with lighter crowns (26 leaf cards instead of 70); far away only within 1.1 km.
  - The fjord: a water surface where the terrain model is at sea level, minus every mapped building and land area (the model is older than the newest quays). You stop at the quay.
  - **Ensjø → Rathkes gate run** (`game-route.js`): green ring outside Ensjø T-bane, □ starts the clock; the chequered ring in Rathkes gate stops it. Any way counts. Best time in the browser (`haarklous-route-v1`), 30 kr per finish, 60 kr for a new best, □ at the finish takes you back to the start.
  - Photos taken in the district are named after the nearest neighbourhood (Ensjø, Kampen, Vålerenga …).
- **Why:**
  - Issue #38: "Make Ensjø part of the game … explore my own part of the city, namely Gamle Oslo … practice the most effective way from Ensjø to Ratkhes".
  - The user (2 Nov 2026): real streets, topography and buildings in the correct positions but not exact copies; some key buildings modelled; parks real and light; the area in between lighter but with real topography; at least the buildings down Trondheimsveien.
  - Trondheimsveien does not reach Gamle Oslo itself: from Sinsen it runs through Carl Berner to Schous plass at Grünerløkka. Gamle Oslo and Ensjø lie south of that, so the patch covers both, and every building in between is in (a test checks there is a building within 45 m of every 100 m of Trondheimsveien).
  - Rathkes gate is on Rodeløkka by Sofienbergparken (not in Torshov), 1.5 km from Ensjø as the crow flies and 55 m lower.
- **How it fits in:**
  - `surroundings-data.js` is not changed (1,040 buildings, 1,057 roads), so the seeded parked vehicles and their numbers online stay the same.
  - New data and code: `tools/fetch-district.py` (OpenStreetMap + Kartverket download into `assets/osm/gamle-oslo-*`), `tools/make-district.py` (writes `gamle-oslo-data.js`, 1.2 MB), `district.js` (decoder, Node-tested), `surroundings.js` (district ground tiles, buildings, trees, sea, imagery, collision, footsteps, traffic sound), `game-landmarks.js`, `game-route.js`.
  - `game-main.js`: the patches are decoded, then built; walk and vehicle worlds get one ground floor per patch through `groundAt`; the map gets the district in the same lists as before.
  - The tools take a name and a box, so other places can be added as more patches (the climbing-gym session plans one for Myrens verksted).
- **Also fixed on the way:** the distant hills ring started 2.6 km from home, which is now inside the world; it now starts 400 m beyond the ground data in each direction, from the apron's own height. The flat land far away now lies 2 m below sea level instead of below Torshov's lowest point, so the fjord does not float above the new sea.
- **Tool fix from the climbing-gym session (issue #40):** `make-district.py` took its height reference from the old grid's rows at s 600–800, which a patch elsewhere does not reach (its Myrens patch came out 17 m off). A patch now uses those rows only when they are inside its box, else the old grid's points inside its box, else the old data's door height. Gamle Oslo's data is byte-for-byte the same.
- **Performance:** in the district a frame has 140–210 draw calls and 0.3–1.3 million triangles (home has about 2,800 calls and 1.2–2.3 million). At home the district adds up to 0.35 million triangles when you look toward it. Timing on this PC was too noisy (other sessions share the GPU) for a reliable fps figure.
- **Checked:**
  - Node tests (`tests/district.test.cjs`, 7 new).
  - In a browser: crossing the old edge on foot along Trondheimsveien, buildings block you, the Opera roof climbed 28.7 m, the run started, timed, finished, paid, saved and sent you back to Ensjø, the aerial photo loads in about 5 s, and the map shows the district.
  - Not checked: a real controller, the frame rate on the user's PC, online play with others in the district.
- **Where:** `tools/fetch-district.py`, `tools/make-district.py`, `assets/osm/gamle-oslo-*`, `gamle-oslo-data.js`, `district.js`, `surroundings.js`, `game-landmarks.js`, `game-route.js`, `game-main.js`, `index.html`, `README.md`, `tests/district.test.cjs`, `docs/HANDOFF.md`.
- **Status:** PR #48, merged into `main` and live (Worker version ea397923, 3 Nov 2026).

### 2026-11-02 · Map waypoint and an optional minimap (issues #41 and #42)
- **What:**
  - **Waypoint (#41):** on the map, ✕ / Space sets a waypoint at the cross in the middle, and a left click sets it where you click. ✕ or a click on it again, □ / E or Delete removes it.
    - The map shows it as a purple pin, with a dashed line from you and the distance.
    - Back in the game a purple pin with the distance stays on the place. When the place is off screen or behind you, the pin waits at the screen edge with a small arrow toward it.
    - Within 7 m it goes away and "Waypoint reached." shows.
  - **Minimap (#42):** pause menu → *Minimap* (or D-pad ↓ in the pause menu). Off at first; the choice is saved in the browser.
    - Round, in the bottom-left corner, dark like GTA IV's: grey roads (big roads lighter), dim buildings, your own building orange, parks dark green, water dark blue.
    - It turns with the camera: the way you look is up, and N on the rim shows north. You are the white arrow, places from the map are coloured dots, players in your lobby are arrows in their colour (on the rim when far away), the waypoint is the purple pin (on the rim when out of range).
    - About 90 m around you on foot; it zooms out with speed and height, up to 300 m. It hides while the photo camera is out.
    - Things that sat in that corner move: the chat moves up; the minigame cards, the mission's health, paintball's team line and the drone's flight data move to the right of it.
  - **Faster big map:** it now draws only what is in view, and keeps the picture while you don't pan or zoom. The Gamle Oslo work (issue #38) will make the map data about ten times bigger.
  - **Ready for the catacomb (issue #43):** a `map.layer` switch agreed with that work. Underground the minimap shows the catacomb's own map, and the waypoint can't be set, its pin is hidden and it waits for you on the surface.
- **Why:**
  - The user's issues: #41 "Add waypoint and follow it" (a purple pointer, clear but not too distracting, until you are within 7 m) and #42 "Add optional minimap" (toggled in the menu, round like GTA IV's, in the same corner).
  - The pin is small (20 px, 88 % opacity) and only shows the distance, so it is clear without being in the way.
  - The minimap draws the map data once into 200 m tiles (at most two new tiles a frame, the 64 last used are kept) and only turns the tiles. Measured: about 0.1 ms a frame.
  - Opening the map now frees the mouse pointer so you can click on the map; closing it takes the pointer back.
- **Where:** `game-map.js` (waypoint, on-screen pin, minimap, faster big map), `game-main.js` (✕ / □ on the map, D-pad ↓ in the pause menu, `updateGuide()` once a frame), `index.html` (pause-menu checkbox, start-screen controls), `style.css`, `tests/map.test.cjs`, `README.md`, `docs/HANDOFF.md`.
- **Checked:**
  - Node tests 64/64, 5 of them new (pin on the screen edge, "behind you" points down, the rim, distance text, minimap range).
  - In the browser with a simulated controller and real mouse clicks:
    - ✕ sets the waypoint at the cross; a click sets it where you click; a click on the pin, ✕ again, □ and Delete remove it.
    - Looking at it, the pin sits on the place (76 m); with the place to your left, the pin is at the left edge with an arrow.
    - Walking up to it removed it at 6.7 m and showed "Waypoint reached."
    - Minimap: on and off with D-pad ↓ and with the checkbox (saved), turns with the camera, zooms out in a car, hides with the photo camera, follows the drone. The chat, the disc golf card and the drone's flight data no longer overlap it.
    - Big map: 0.14 ms a frame when still, 2.7 ms while panning. No script errors.
  - Not checked: a real DualShock 4, and a real mouse with pointer lock (the browser pane cannot lock the pointer).
- **Status:** on `main` (PR #46, merged 2 Nov 2026 with the user's OK) and live (Cloudflare Worker version 82250255).
  - Deployed from this branch's clean worktree (the same code as the merge; `main` had not changed since the branch started), with `cloud/` packages installed by `npm ci`.
  - The live page is byte-for-byte the local build. On the live site the game joined a lobby, loaded the real weather, and showed the minimap and the waypoint pin (63 m, at the screen edge), with no console errors.

### 2026-11-01 · `main` is live (PRs #36 and #37)
- **What:** the game's pilot for the Caravan (PR #36) and the sign-up fix (PR #37) are merged into `main` and deployed (Cloudflare Worker version 43457da0).
  - Deployed from a clean worktree of the merged code (not the shared folder), with `cloud/` packages installed by `npm ci`.
  - In Supabase: the 30 s idle-transaction limit for `haarklous_worker` is set, and the hung sign-up's connection was ended.
- **Why:** the user approved merging both, deploying, and the two database steps (1 Nov 2026).
- **Checked:**
  - The live page is byte-for-byte the local build.
  - `/api/auth/get-session` answers 200 in about 0.6 s.
  - The live game starts, joins a lobby, shows the real weather and the account form, and has the game's pilot. No console errors.
  - A real sign-up is the user's own (Claude does not create accounts on the live site).
- **Status:** live.

### 2026-11-01 · Accounts: sign-up no longer hangs on "Wait…"
- **What:**
  - Creating an account works: the Worker now opens two database connections per request instead of one.
  - The pause menu gives up after 20 s with "The account server did not answer – try again in a moment.", so the button can never stay on "Wait…".
  - The database ends a transaction a stuck request leaves open after 30 s (`idle_in_transaction_session_timeout` for `haarklous_worker`, in `cloud/sql/accounts.sql`).
- **Why:**
  - The user: "i put in my email and password and username but it just says wait".
  - Better Auth (1.7.15) runs sign-up inside a database transaction, which holds a connection from the pool. Inside it, it asks for the password hash, which is a query too (Postgres bcrypt).
  - With a pool of one connection, the hash waited for the transaction's connection and the transaction waited for the hash: every sign-up hung.
  - Log-in has no transaction, which is why the earlier live test (an unknown email) answered.
  - The other session (accounts) checked Supabase: 0 users, and one `haarklous_worker` connection "idle in transaction", the hung sign-up. It had only looked up the email, so nothing was saved.
- **Where:** `cloud/src/auth.js` (pool `max: 2`), `game-account.js` (time limit), `cloud/sql/accounts.sql`, `tests/account.test.cjs`.
- **Checked:**
  - Node tests 57/57, including a new one: a server that never answers gives the "did not answer" message and the form is ready again.
  - Better Auth's code (`api/routes/sign-up.mjs` line 144: `runWithTransaction`, line 214: `password.hash`, both inside) confirms the order.
  - The real sign-up can only be tried on the live site, by the user (Claude does not create accounts there).
- **Status:** on `main` (PR #37, merged 1 Nov 2026 with the user's OK) and live (Worker version 43457da0). The SQL change is applied (`haarklous_worker` has `idle_in_transaction_session_timeout=30s`), and the stuck connection (pid 12455, idle in a transaction for 522 s after the email lookup) was ended. There were 0 users, so nothing was lost.

### 2026-11-01 · Skydiving: the game's pilot, jumping out of the plane you fly, and getting off on the ground
- **What:**
  - **Bug fix:** in a jump seat, □ now gets you off while the plane stands still (the prompt showed, but nothing listened to □ there).
  - **The game's pilot:** in the Caravan's jump seats, △ / F calls a pilot from the game.
    - It waits 10 s for others to board and taxis onto the strip, 26 m from its north end.
    - It waits there while the scheduled jump flight is boarding or rolling ahead, so the two planes stay at least about 200 m apart.
    - Then it flies the scheduled flight's climb to 3000 m and jump run with the green light, and flies home.
    - With nobody aboard it is called off on the ground, or flies home after 30 s in the air (the Caravan reappears at its place).
    - A pilot (white shirt) sits in the left seat on every screen.
  - **Jump from the plane you fly:** in the Caravan's cockpit, ✕ / Space above 300 m hands the controls to the game's pilot and you jump. △ / F hands over and sends you to the back.
    - In the air the game's pilot circles level (radius 650 m, toward home, at least 300 m up). So one player alone can fly up and jump.
  - **Multiplayer:**
    - The computer that calls the game's pilot holds the Caravan's driver seat and sends its position, like a player flying it.
    - If the plane has no pilot in the air (that player left), a jumper's computer takes over within about 2 s.
- **Fixes found while testing with two players:**
  - On other players' screens a plane's "on the ground" flag was eased between updates and never reached "in the air", so jumpers in a Caravan flown by someone else could never jump. It is no longer eased.
  - On other players' screens the jump seat camera trailed the plane by a frame (about 1 m at climb speed, behind the cabin wall in the back seats). It is now placed after the plane has moved.
  - Other players in jump seats now face the tail on your screen too.
  - The Caravan stays visible from far away (it vanished 170 m after you jumped).
  - Planes rolling for take-off now follow the slope of the strip (they floated up to 1.3 m above it).
- **Why:** the user (1 Nov 2026):
  - "i cant exit the plane when having entered it as a jumper when its on the ground."
  - "I also want to be able to choose to have the plane flown by a pilot provided by the game."
  - "If only one player, it should be possible to fly the plane and jump out of it as a skydiver."
  - The pilot uses the scheduled flight's path (sped-up climb) so it is predictable and the same for everyone. It taxis to a hold point behind the scheduled flight's boarding place, because both planes have 16 m wings and the Caravan's parking spot has trees straight ahead.
- **Where:**
  - `game-skydive.js` (`pilotGround`, `pilotOrbit`, `pilotFlight`, `clearToRoll`; `plan` follows the ground).
  - `game-main.js` (the game's pilot, hand-over, □ / △ in the jump seat, the pilot in the left seat, HUD, prompts).
  - `game-multiplayer.js` (the on-ground flag, seat facing, a granted seat counts at once).
  - `game-aircraft.js` (the Caravan's view distance and seat facing).
  - `tests/skydive.test.cjs`, `README.md`, `index.html`, `docs/HANDOFF.md`.
- **Checked:**
  - Node tests 59/59 after merging `main` (with the account tests). New tests:
    - the ground flight: waits, taxis, holds behind the jump flight, takes off, climbs to 3000 m without jumps;
    - the wheels stay on a sloping strip;
    - the taxi never passes the scheduled flight's boarding place;
    - the in-air pilot starts where the plane is and circles level at least 300 m up.
  - In the browser, alone:
    - □ gets you off the Caravan and the boarding jump flight;
    - △ calls the game's pilot: it waits, taxis and rolls, climbs to 1180 m, then 2960 m with the green light; ✕ jumps;
    - with nobody aboard it went home after 30 s;
    - flying it yourself at 600 m, ✕ jumped and the pilot circled at about 620 m;
    - △ in the cockpit on the ground sent you to the back;
    - getting off before take-off called it off.
  - With two players in one lobby:
    - the second player boarded, saw the pilot and the countdown, sat facing the tail, and could jump at 1289 m;
    - when the first player's tab closed at about 1300 m, the second player's computer took over and kept circling.
- **Status:** on `main` (PR #36, merged 1 Nov 2026 with the user's OK) and live (Worker version 43457da0).

### 2026-11-01 · Player accounts with email and password (Better Auth + Supabase)
- **What:** an optional **Account** section in the pause menu: create an account (player name, email, password of at least 8 characters), log in, log out. You stay logged in for 30 days. When logged in, your account name becomes your name in the lobbies. Playing still needs no account, and the offline file shows where accounts work.
  - The Worker runs Better Auth at `/api/auth/*`. Accounts are stored in the Supabase project "Haarklous Online" (ref `sxhqirmecalxcnyojjki`, Ireland), in the schema `game_auth` (tables `user`, `session`, `account`, `verification`).
  - The Worker reaches Supabase through Cloudflare Hyperdrive (`haarklous-db`, query cache off). Workers' own network sockets do not accept Supabase's self-signed certificate.
  - The Worker logs in as its own database role `haarklous_worker`, which can use only `game_auth` and bcrypt. Its random password is made by `cloud/scripts/set-db-secret.mjs`; Postgres only ever sees its SCRAM hash, and nobody has to type or see it.
  - Passwords are hashed by Postgres (bcrypt, cost 10), not by Better Auth's scrypt in JavaScript, which uses more CPU than a free Worker gets.
  - Better Auth's rate limit: 30 tries a minute.
- **Why:** the user asked for "login with email and password using betterauth and supabase" (1 Nov 2026). The user made the Supabase organisation and project and logged the Supabase CLI in. Login is optional so the offline file and friends without an account keep working (our choice).
- **Not yet:** no email is sent, so there is no email check and no "forgot password". That needs an email service (e.g. Resend). Accounts do not save anything yet (progress, money, etc.).
- **Where:** `game-account.js` (new), `index.html`, `style.css`, `game-main.js` (pause menu), `cloud/src/auth.js` (new), `cloud/src/index.js`, `cloud/wrangler.toml` (`nodejs_compat`, Hyperdrive), `cloud/package.json` (better-auth 1.7.15, pg), `cloud/sql/accounts.sql` (applied to Supabase), `cloud/scripts/set-db-secret.mjs`, `tests/account.test.cjs`, `README.md`.
- **Checked:**
  - `node --test tests/*.cjs`: 56 pass (3 of them new, for accounts).
  - In the browser with `wrangler dev`: the pause menu shows the form, the sign-up switch works, a short password is caught, and the server answers "not set up yet" cleanly.
  - Live: `/api/auth/get-session` answers in about 0.4 s. A login with an unknown email is checked against Supabase through Hyperdrive and refused ("Wrong email or password").
  - Claude did not create accounts on the live site. The first real sign-up is the user's own.
- **Setup done (1 Nov 2026):** the user ran `node scripts/set-db-secret.mjs` (Claude Code may not write Cloudflare secrets). Hyperdrive `haarklous-db` is `64f1d3facb554856bbc528594b9df0e8`, and `BETTER_AUTH_SECRET` is set. Wrangler and the Supabase CLI are now dev dependencies in `cloud/`, because npx's download cache broke twice on this PC.
- **Mix-up, fixed the same evening:** another session was working on skydiving (the game's pilot for the Caravan) in the same folder.
  - The first deploy (Worker version a8bb1af2) and the commit "Accounts are live" picked up its unfinished changes.
  - The next commit takes them out of this branch; the skydiving work itself stays untouched on disk.
  - The site was redeployed from a clean copy of the branch (Worker version cacad9aa). The live page is byte-for-byte that clean build.
- **Status:** on `main` (PR https://github.com/jonatsl/haarklous-online/pull/34, merged 1 Nov 2026 at the user's request) and live (Worker version cacad9aa).

### 2026-11-01 · `main` is live (PRs #18, #19, #27–#33)
- **What:** the nine PRs for issues #16, #17 and #20–#26 are merged into `main` and deployed to https://haarklous-online.server-smoke.workers.dev (Cloudflare Worker version 1e8ad84e).
  - The Worker now also has the `Weather` Durable Object (migration v2) for the real weather.
- **Why:** the user approved merging all nine and redeploying (1 Nov 2026). `AGENTS.md`: after changing game files, redeploy so the online version matches.
- **Checked:**
  - The live page is byte-for-byte the local build (`cloud/public/index.html`).
  - `/weather` returns MET Norway's forecast (6 hours; 7.4 °C, fair, at the time).
  - The live game starts, shows the real weather on the pause screen, joins a lobby, and has the jump flight, the Caravan and Torshovoksen. No console errors.
- **Status:** live.

### 2026-11-01 · Skydiving (issue #22)
- **What:** you can go skydiving.
  - A Cessna 208 Caravan jump plane stands at the airstrip in Torshovdalen ("Skydiving" on the map).
  - **Jump flight:** every 8 minutes a jump flight leaves from the north end of the strip. Everybody in the lobby sees the same plane, because its path follows the lobby's shared clock.
    - □ boards while it waits (the prompt counts down).
    - It climbs in a spiral to 3000 m (the climb is sped up, about 2.5 minutes), opens the door and gives a 60-second green light: ✕ / Space jumps.
    - Anyone still on board when it flies off is put back at the airstrip.
  - **Or a player flies the Caravan:** it has the plane's flight model with the Caravan's numbers and automatic take-off flaps. Others board at the door (□) and can jump once it is above 300 m.
  - **Places:** 12 places on two benches, facing the tail; in a lobby your place is your player number.
  - **Freefall:** about 54 m/s belly down, drifted by the real wind.
    - Left stick / W A S D: track forward, back-slide, turn.
    - A beep at 1500 m and "PULL!" at 1000 m; ✕ / Space pulls.
    - The reserve opens by itself at 300 m if you are still falling fast.
  - **Canopy:** opens over 3 s, then about 10 m/s forward and 5 m/s down.
    - Toggles steer, front risers dive, and the flare (↓ / S) slows you for about 3 s and then stalls.
    - Landing: under 3.5 m/s down is soft, under 6 m/s hard, more is a crash (you get up again).
  - R3 / V gives a view from behind you.
  - **Online:** other players see you sitting in the plane, falling belly down and under a canopy in your colour.
- **Why:** the user's issue #22: "Implement skydiving in the game. Jumping from an airplane (find the most popular airplane for skydiving)."
  - The Cessna 208 Caravan is the most common jump plane at drop zones worldwide (turbine, 15+ jumpers, big door).
  - Freefall speed (about 200 km/h belly down), the 3000–4000 m jump height, the pull height of about 1000 m and the automatic reserve opener follow normal sport-parachuting practice.
  - The jump flight lets people skydive without a pilot. The flown Caravan keeps it a multiplayer thing.
- **Where:**
  - `game-skydive.js` (new: jumper physics, flight schedule, canopy model).
  - `game-aircraft.js` (`JumpPlane`, take-off flaps `flapsCl`).
  - `game-main.js` (boarding, jump seat, skydive mode, camera, HUD, map marker, Caravan help).
  - `game-multiplayer.js` (others in the jump flight, freefall and canopy poses).
  - `index.html`, `README.md`, `tests/skydive.test.cjs`, `docs/HANDOFF.md`.
- **Checked:**
  - Node tests 53/53. New: terminal speed; tracking; the AAD; the canopy flare gives a soft landing and no flare a hard one; the flight schedule is continuous and banks the right way.
  - In the browser: boarding, the climb, the green light, the jump, freefall, the canopy and a soft landing with a flare.
  - The Caravan takes off from the strip (about 110 km/h).
  - With two players online: the other player sits in the right seat in the jump flight, falls belly down, then hangs under a canopy.
  - Haze from 3000 m fixed (the near fog now thins as the view gets longer). No console errors.
- **Status:** PR #33 (branch `feat/skydiving`, on top of PR #32), closes #22. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/21. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-11-01 · Torshovoksen at its real place (issue #20)
- **What:** Oksefontenen, the fountain with "Torshovoksen" (Asbjørg Borgfelt, unveiled 1929), stands in the middle of Hegermanns plass at OpenStreetMap node 331273417 (local −542.0, 204.3).
  - The bronze bull charges with its head low by a rock, tail curled up, facing SSW (bearing 204°) along Mastrups gate.
  - It stands on a two-tier stone pedestal in a raised basin, inside a larger basin on an octagonal paved island, with four stone lizards spouting water.
  - The island is a low step you can stand on; the basin is solid. It is on the map ("Torshovoksen").
- **Why:**
  - The user's issue #20: "The torshov bull is a popular/well known Landmark. Implement it in its real place."
  - Research (Oslo kommune's art collection OKK.00070, OSM, Wikipedia, photos):
    - the official name is Oksefontenen; "Torshovoksen" is its popular name (OSM alt_name; Skeid's supporters "Oksene" are named after it);
    - bronze bull, larvikite basins and plinth;
    - the facing is inferred from photos;
    - the sizes are estimates (±20 %); there are no published measurements.
  - The sculpture is under copyright until 2047 (Norway has no freedom of panorama for artworks), so the model is a simple likeness, not a copy, and no photos are shipped.
- **Where:** `game-sculpture.js` (`createFountain`), `game-main.js` (place, collision, map), `tests/places.test.cjs`, `README.md`, `docs/HANDOFF.md`.
- **Checked:**
  - In the game: the island sits on the street (0.05 m above the centre's ground), and the bull faces 204.0°.
  - Side and close-up screenshots: the fountain, the basins, the water arcs and the bull with its head down and tail up.
  - Node tests 48/48. New: the place matches the OSM node; the island is clear of buildings; the ring road's edge is more than 6 m from the centre.
  - No console errors.
- **Status:** PR #32 (branch `feat/torshovoksen`, on top of PR #31), closes #20. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/20. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-11-01 · Real weather from MET Norway (yr.no's data) (issue #23)
- **What:** the game shows the real weather at Haarklous plass.
  - Clouds dim the sun and grey the sky (more and greyer clouds in the sky shader).
  - Fog thickens the haze.
  - Rain, sleet or snow falls around you outdoors (not indoors), slanted by the real wind.
  - The wind sounds stronger or weaker with the real wind speed, and rain has its own sound.
  - The pause screen says e.g. "7.9 °C · partly cloudy · wind 4.6 m/s from NNE", credits MET Norway (CC BY 4.0) and shows when it was fetched. A short notice shows it when the game starts.
  - It is fetched when the game starts and every hour plus a random 0–10 minutes, and it steps on to the next hour by itself. Without internet the game keeps its sunny day.
- **Why:**
  - The user's issue #23: "Get real weather in-game from yr.no and use it in-game. Update every hour."
  - yr.no's forecasts come from MET Norway's open API (api.met.no). MET's terms:
    - browsers should not call it directly;
    - every request must identify the app in the User-Agent (which browsers cannot set);
    - never ask again before the answer's Expires time;
    - credit "MET Norway", not "yr".
  - So the game's own Cloudflare Worker fetches it once for everybody (a `Weather` Durable Object keeps the answer), and the game asks the Worker.
  - The Worker sends the User-Agent "haarklous-online/1.0 https://haarklous-online.server-smoke.workers.dev". MET also asks for a contact email or website; none is added yet (the user decides).
- **Where:** `cloud/src/index.js` (`/weather`, `class Weather`), `cloud/wrangler.toml` (binding, migration v2), `game-weather.js` (new), `game-main.js` (`applyWeather`, update, audio), `surroundings.js` (`setOvercast`, sky shader), `game-audio.js` (rain sound, wind by speed), `index.html` (pause-screen line), `tests/weather.test.cjs` (new), `.claude/launch.json` (local Worker), `README.md`, `docs/HANDOFF.md`.
- **Checked:**
  - The local Worker (`wrangler dev`) fetched the real forecast: 7.9 °C, 47 % cloud, partly cloudy, wind 4.6 m/s from 16°. The second request came from the cache (max-age about 1900 s), with CORS.
  - In the game with that data: sun 3.4 → 2.4, sky 49 % overcast, fog a little thicker, the notice and the pause line.
  - Made-up heavy rain (8 m/s wind) and snow: screenshots show slanted rain streaks and soft round snowflakes; none inside the flat.
  - Node tests 47/47 (3 new: MET symbols incl. their odd spellings, picking the hour, the text). No console errors.
  - Not live until the Worker is deployed with the new Durable Object.
- **Status:** PR #31 (branch `feat/real-weather`, on top of PR #30), closes #23. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/19. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-11-01 · Paintball: players no longer look as if they are under the ground (issue #26)
- **What:** the paintball yard's ground mesh is now cut out under the yard, as it is under the construction site's soil, so only the yard's flat floor and its retaining walls are there.
  - Before, the hillside's ground was still drawn through the yard: half the yard had ground above the floor, up to 4.6 m, mostly at the red end.
  - A player standing correctly on the floor there (feet −27.05 m) had the ground drawn 3.8 m above their feet, so opponents seemed to be under the ground.
- **Why:** the user's issue #26: "When playing paintball sometimes the opposing players appear to be under ground. Check through how this works, reproduce and fix."
  - Reproduced with three browser tabs in one online paintball game: positions and the network were right (every player's feet at the floor height on every screen).
  - The yard sits in a slope (its ground goes from 3.9 m below to 5.1 m above the floor), and the old place had the same problem (up to 4.9 m).
- **Where:** `game-main.js` (a `cutGround` hole for the exact yard rectangle; the slightly larger tree-free hole stays).
- **Checked:**
  - 0 ground triangles left inside the yard (near and outer ground).
  - 9 sight lines at 1.2 m across the yard from the blue base to the red base: none blocked by ground.
  - Screenshots from the blue base (flat floor all the way) and from the high corner outside (the hill meets the retaining walls, no gaps).
  - Node tests 44/44.
- **Status:** PR #30 (branch `fix/paintball-ground`, on top of PR #29), closes #26. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/18. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-11-01 · Paintball: only your team-mates' name tags (issue #25)
- **What:** during a paintball game you see the name tags of your own team only. Your opponents' names are hidden, so you have to spot them. In the paintball lobby and everywhere else, all name tags show as before.
- **Why:** the user's issue #25: "See only the same team players' name tags".
- **Where:** `game-avatars.js` (`update(dt, camera, showTag)`), `game-multiplayer.js` (asks `ctx.showTag(id)`), `game-main.js` (`showTag`: hide when you are in a game and they are playing on the other team), `README.md`.
- **Checked:**
  - Three browser tabs in one online lobby joined the paintball lobby; all tags showed.
  - The admin started team deathmatch. On the blue player's screen the blue team-mate's tag showed and the red opponent's was hidden. On the red player's screen both blue players' tags were hidden.
  - Node tests 44/44.
- **Status:** PR #29 (branch `feat/paintball-team-name-tags`, on top of PR #28), closes #25. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/17. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-11-01 · Other players are arrows on your map (issue #24)
- **What:** on the map (touchpad / M) every other player in your lobby is now an arrow in their player colour, pointing the way they face, with their name above it. Before they were round dots without a direction. Your own arrow stays dark blue and is drawn on top. The map legend has an "Other players in your lobby" entry.
- **Why:** the user's issue #24: "See other players' arrows on your own map".
- **Where:** `game-map.js` (`arrow()`, `player.others`, legend), `game-main.js` (the `others` list passed to `map.draw`; the old dots removed from the POI list), `style.css`, `README.md`.
- **Checked:** two browser tabs in one online lobby (T3NU). The second player stood 25 m away facing yaw 1.2. In the first tab the map drew one arrow, "Player 527", in that player's colour (#4d9de0), at their position, with exactly their heading. Screenshot checked. Node tests 44/44.
- **Status:** PR #28 (branch `feat/map-other-players`, on top of PR #27), closes #24. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/16. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-11-01 · The map arrow points the way you face (issue #21)
- **What:** your arrow on the map (touchpad / M) pointed exactly the opposite way: it was turned 180° too far. It now points where you are facing.
- **Why:** the user's issue #21: "Make the mini map arrow point in the true direction the player is facing." The heading was `-(yaw - theta) + π`; the `+ π` was wrong.
- **Where:** `game-main.js` (the `map.draw` call).
- **Checked:** with the map open, facing four different ways (yaw 0, 1, 2.5, −1.2): the arrow is 0.0° from the true facing (it was 180°). Node tests 44/44.
- **Status:** PR #27 (branch `fix/map-arrow-direction`, on top of PR #19), closes #21. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/15. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-10-29 · Fly with the mouse like in Battlefield; hold Shift to look around (issue #16)
- **What:**
  - The helicopter, the plane and the FPV drone fly with keyboard and mouse like Battlefield (2042 / 6 defaults):
    - mouse up = nose down (fly forward), mouse down = nose up, mouse left/right = roll;
    - W/S = collective / throttle / thrust, A/D = yaw.
  - How far you move the mouse is how far the aircraft tilts (the mouse's speed is the stick; 700 px/s is full stick at sensitivity 1), and it keeps that tilt.
    - The helicopter's self-levelling drops to an eighth while you fly by mouse.
    - In the drone's ANGLE mode the mouse moves the tilt directly, up to 0.75 rad; in ACRO mode the mouse is 0.3 × as strong.
  - **Hold Shift or the right mouse button to look around.** The aircraft keeps flying straight, and the view turns back when you let go. The right mouse button no longer brakes while flying (S still brakes the plane).
  - The arrow keys and the controller work as before; using them turns the mouse's "keep the tilt" off.
- **Why:** the user asked (29 Oct 2026) to fly the drone and helicopter with mouse and keyboard "exactly like" Battlefield, with pitch and roll on the mouse instead of the arrow keys, and to hold e.g. Shift to look around. Battlefield's own free look is the right mouse button, so both work.
- **Where:** `game-main.js` (`flightSticks`, `flightLook`, `readInput` free look, help texts), `game-aircraft.js` (`hold` in the helicopter and drone), `README.md`, `index.html` (start and pause screens).
- **Checked (simulated mouse with pointer lock):**
  - Helicopter: 300 px of mouse up tilts the nose 21° down and it stays (flying forward at 59 km/h); 300 px right banks 28° right and it stays.
  - Free look: Shift + 400 px left turns the view 55° left of the nose while the helicopter does not move; let go and it is straight ahead again within a second. The right mouse button does the same.
  - Drone (ANGLE): 250 px up tilts it 32° nose down and it holds; back down levels it; right rolls it right.
  - Plane: mouse down raises the nose.
  - Node tests 44/44.
- **Status:** PR #19 (branch `feat/mouse-flying`, on top of PR #18), closes #16. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/13. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-10-29 · The distant ground no longer floats above the real ground (issue #17)
- **What:**
  - Beyond the terrain data (±800 m) the land is a flat plane with a townscape texture, or the live aerial photo when it is on. That plane was set at the height of the data's south-east corner (+6.7 m in game height), so south and west of home, where the ground is 30–54 m lower, it hung 40–60 m above the real ground. From the air, beyond the detailed ground, you saw that floating sheet.
  - Now the plane sits just below the lowest ground in the data (−56.9 m).
  - A new apron joins the edge of the terrain to it. It starts at exactly the terrain's edge heights, with no gap or cliff, and eases to the plane's level by 3 km out.
  - Also fixed: the live aerial photo for the distance was painted into the townscape texture, which repeats 12 times, so the far imagery was tiled twelve times. It now has its own 2048 px texture over the whole ±9 km, shown once.
- **Why:** the user saw the "flat map imagery" floating about 50–100 m above the ground when flying south, around the construction site and beyond (29 Oct 2026). The site's move and the bigger world (PRs #12, #13) put the action right where the ground is lowest.
- **Where:** `surroundings.js` (`BASE_Y`, the apron mesh "Terrain (apron)", `horizonImg`, `setImagery`).
- **Checked:**
  - The horizon plane is at −56.9 m; the lowest ground on the data's edge is −54.2 m.
  - From the helicopter 60 m up at local (−300, 640), looking south: before, the detailed ground ended at a sharp edge with a flat sheet of photo far above it; after, the ground continues smoothly into the distance.
  - The same 150 m above the construction site.
  - With imagery on, the distant photo is the 2048 px one, shown once.
  - Node tests 44/44; no console errors.
- **Status:** PR #18 (branch `fix/floating-horizon`), closes #17. For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/14. Merged into `main` on 1 Nov 2026 and live (the user approved PRs #18, #19 and #27–#33 together).

### 2026-10-29 · `main` is live
- **What:** the game on `main` (PRs #5–#14: jumps, shops, stashes, the Unreal features, the fixes, HODET N.N., Muselunden and the bigger world) is deployed to https://haarklous-online.server-smoke.workers.dev (Cloudflare Worker version fd96bf7e). Before, the live site ran the older branch `feat/ue5-features`.
- **Why:** `AGENTS.md`: after changing game files, redeploy so the online version matches. `main` now holds everything the old live branch had.
- **Checked:** the live page is byte-for-byte the local build (`cloud/public/index.html`) and contains the shops, paintball, the sculpture, the Muselunden course and the ±760 m world.
- **Status:** live.

### 2026-10-29 · Unreal repo issues brought up to date
- **What:** haarklous-ue5 now has an issue for every web change and fix it lacks, each with the web numbers, files and checks.
  - New: #6 stashes, #7–#9 the three bugs, #10 the site and course move, #11 Muselunden and the bigger world, and #12, a start-here list in working order.
  - Updated with full details: #1 paintball barriers, #2 street lamps, #3 HODET N.N.
- **Why:** the user's goal (29 Oct 2026): both repos should have the same features and fixes, so another agent can be pointed at the Unreal repo.
- **Status:** done on GitHub; no code in this repo.

### 2026-10-29 · Clearer cab views in the wheel loader and the tipper (from the Unreal version)
- **What:**
  - **Wheel loader:** the cab is higher (1.75 m), the front fenders are short and low, and the seat view is at the front glass looking down (seat 0, 3.15, 0.3, pitch −0.36), so you see the bucket's edge and corners.
  - **Tipper:** the mirrors are smaller and out on arms, away from the windscreen.
- **Why:** the Unreal version made these changes after the last parity check (haarklous-ue5 commit aa26d86, 28 Oct 2026, 22:53). The user's goal: the same features and fixes in both games. Its other later commit, 962eded, is an Unreal-only balcony test.
- **Where:** `site-models.js` (loader cab, fenders, lights; tipper mirrors), `game-site.js` (loader seat and view), `docs/UE5-PARITY.md`.
- **Checked:** from the loader seat the bucket lip is in the middle of the view (screen −0.03, −0.21), and the eye is 3.1 m above the ground. Node tests 44/44; no console errors.
- **Status:** PR #14 (branch `fix/site-cab-views-from-ue5`, on top of PR #13). Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · The real Muselunden DiscGolfPark, and a bigger world
- **What:**
  - **Muselunden DiscGolfPark**, the real 12-hole course by Sinsenkrysset, is in the game at its real place, about 470–800 m north-east of home.
    - It is the course's current layout, "Muselunden 12 hull (2022)": all par 3, lengths 106, 53, 68, 63, 35, 50, 65, 64, 76, 77, 52 and 47 m (par 36).
    - Each hole has a tee pad, a sign ("HULL n · Par 3 · length") and a basket. You play it like the Torshovdalen holes; the HUD shows the course name. The holes are on the map.
  - **The world is bigger** so you can reach it: you can walk to ±760 m (was ±540 m), and the ground data reaches ±800 m (was ±600 m). The new ring has its real ground heights, and its OpenStreetMap trees (1,791 more) and street lamps (306 more) are added. Buildings, trees and lamp posts are solid out to the new edge.
  - Nothing inside the old world moved: the old terrain values, trees and lamps are kept as they were, and the street vehicles start where they did.
- **Why:**
  - The user's goal (29 Oct 2026): "implement the real muselunden disc golf park at its real location with all the holes", using UDisc, maps and other sources.
  - UDisc gives the current layout, lengths and par. Its hole map needs a login, so I did not sign in for you; the places come from the club's own map instead.
  - The club's map is muselunden.no "Midlertidig banekart 2021". It has the same 12 holes and is georeferenced to the two football pitches in OpenStreetMap (RMS 2.2 m).
  - The map is a sketch, so each hole is scaled to UDisc's length about its midpoint (ends move up to 8 m). Hole 6's tee then sat on a service road, so that hole slid 3 m along its own line.
  - The club's older 12-hole sign (lengths 107 … 148 m, one par 4) is a previous layout and was not used.
- **Where:**
  - New: `muselunden-data.js`, `tools/make-muselunden.py`, `tools/extend-surroundings.py`, `assets/osm/torshov-nodes-800m.json`, `tests/muselunden.test.cjs`.
  - Changed: `game-minigames.js` (`discGolf(course)` builds any course), `game-main.js` (second course, prompts, map, HUD, music), `surroundings.js` (`PLAY_HALF` 760, `FAR_EXT` 800, obstacles in the square), `surroundings-data.js` (bigger terrain, more trees and lamps), `generate-surroundings.py` (±800 m, reads the new nodes), `index.html`, `README.md`, `docs/HANDOFF.md`.
- **Checked:**
  - Node tests 44/44. New: 12 holes, par 36, UDisc lengths ±0.15 m; every tee and basket is in the OSM course outline (or within 10 m of it), in the walkable world, not in a building and not on a car road.
  - The old terrain grid inside ±600 m is byte-for-byte the same, and the old trees and lamps are unchanged.
  - In the game:
    - the 41 street vehicles start where they did;
    - walked at Muselunden;
    - the prompt shows at the tees;
    - played hole 1 into the basket, and the game moved on to hole 2 with "Muselunden DiscGolfPark · Hull 2/12";
    - no console errors.
  - The frame rate was not measured in a visible window (the test tab is hidden).
- **Status:** PR #13 (branch `feat/muselunden-disc-golf`, on top of PR #12). For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/11. Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · HODET N.N. at its real place; the construction site and the paintball course move
- **What:**
  - **HODET N.N.** (Marianne Heske, 2014), the 7 m bronze doll's head, stands at its real place at the north end of Torshovdalen (OSM node 2965223021, local 9.1, 275.5).
    - It faces south down the valley, as in the photos (checked against a 2014 Wikimedia Commons photo and an aerial photo).
    - It has a short neck and a flat-topped shoulder plate, and the face has lowered eyelids, a small nose, full cheeks and a small mouth.
    - Four rows of stone steps on its east side, like the small amphitheatre there. You can climb and stand on them.
    - It is solid and is on the map.
  - **The construction site** moves 96 m south and 72 m west: fence x −158..−18, s 371..461. Its two gates are where a park footway crosses the fence. Everything inside keeps its place relative to the fence: the pit, stockpiles, offices and machines. The platform is fitted to the new ground.
  - **The paintball course** moves into the valley floor that the site left (yard x −72..−8, s 296..344). It is 17 m west of the sculpture. The gate is where the lawn is level with the yard, and the lobby is on the lawn south of it.
  - The site and course data is now made in this repo by `tools/make-site.py` and `tools/make-paintball.py`. These are the Unreal project's generators, ported. With the old numbers they give the old files exactly.
- **Why:**
  - The Unreal issue #3 asked for the Torshovdalen sculpture.
  - Its real place was on the construction site's north fence, beside the gate. The user chose: the sculpture at its real place, the site about 100 m south, and the paintball course somewhere it does not cross buildings or the sculpture ("remove a block if needed").
  - Straight 100 m south, the site would have crossed the main road along the park and buildings 531 and 539. The nearest clear place is 96 m south and 72 m west (multiples of 8 m, the Unreal far terrain's grid).
  - The paintball course fits in the freed valley floor, so no block had to be removed.
  - Torshovdalen also has a smaller concrete sculpture, "Tors bukker" (Anna Widén, 2017). HODET N.N. was taken as "the sculpture".
- **Where:** `game-sculpture.js` (new), `game-main.js` (place, collision, map), `index.html`, `tools/make-site.py` and `tools/make-paintball.py` (new), `site-data.js` and `paintball-data.js` (regenerated), `tests/places.test.cjs` (new), `README.md`, `docs/HANDOFF.md`, `docs/UE5-PARITY.md`.
- **Checked:**
  - Node tests 42/42. New: the sculpture is at the OSM node; the site, paintball yard, lobby and sculpture overlap neither each other nor any building or car road; the face is symmetric.
  - In the game:
    - the 41 street vehicles start where they did, and the 7 site machines are inside the new site;
    - walked in through the site's north gate, and the fence blocks beside it;
    - paintball lobby, game start in the new yard (floor −27.05), firing, and leaving with △;
    - walking into the sculpture stops you at its shoulder plate; you can stand on the steps; the view from the south matches the photo;
    - every ray at the sculpture hits a front face; no console errors.
  - Not repeated here: digging with the 30 t excavator. In the hidden test tab the simulated stick and bucket did not move. The soil logic does not depend on the place and is covered by `tests/site.test.cjs`.
- **Status:** PR #12 (branch `feat/hodet-nn-sculpture`, on top of PR #11). For the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/3 and https://github.com/jonatsl/haarklous-ue5/issues/10 (the move). Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · Street lamp posts are solid
- **What:** the 82 street lamps (OpenStreetMap `highway=street_lamp`, already drawn as a 5 m grey pole with a round head) now block walkers and vehicles like trees do. Before, you could walk and drive straight through them. The map data has 83; the one at local (51.1, 288) stands inside the construction site and is left out, as before.
- **Why:** the Unreal version has no street lamps yet (haarklous-ue5 issue #2, "Add street lamps", 28 Oct 2026). The user's goal is the same features in both games. The web game already had the lamps, so the only gameplay gap was collision. The look is unchanged (no light at night: neither game has a night).
- **Where:** `surroundings.js` (lamp list and `obstacles()`).
- **Checked:** the 48 vehicles start at exactly the same places (the parked-car seed 1707 is unaffected, which matters for online play with the Unreal version). Walking into a post stops you 0.32 m from its centre. A car at 30 km/h stops with its centre about 2.4 m from the post. Node tests 38/38.
- **Status:** PR #11 (branch `feat/solid-street-lamps`, on top of PR #10). Spec for the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/2. Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · Paintball: the concrete barriers' ends are no longer see-through
- **What:** each end of the concrete (jersey) barriers had a small see-through gap and a thin sliver sticking out past its outline. The barrier's cross-section is narrower above its shoulder (a concave shape), and the end caps were filled as a fan, which only works for convex shapes. One triangle in each cap was wound backwards (so it was not drawn) and one reached outside the outline. The caps are now filled by ear clipping, which works for any simple outline.
- **Why:** the user reported see-through obstacles in the Unreal paintball course (haarklous-ue5 issue #1, 28 Oct 2026). The web course is built from the same Python, and the same fault was found here. The user's goal: the same fixes in both games.
- **Where:** `paintball-models.js` (`capTris`, `prism`), `tests/paintball.test.cjs` (new test: caps cover the outline exactly, every triangle the same way round).
- **Checked:** rays from 384 standing and crouching spots in the course, 15,360 in all, including rings round every barrier end. Before: 9 rays first hit a face from behind (a culled, see-through face), all on the barriers. After: 0. No other cover piece (containers, walls, building shells, car wreck, spools, sandbags, barrels, pallets, tyres) had any. The old fan had one reversed triangle per cap. Node tests 38/38; no console errors.
- **Status:** PR #10 (branch `fix/paintball-see-through`, on top of PR #9). Details for the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/1. Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · Three small bugs fixed (found by the Unreal port)
- **What:**
  - Petanque now ends once a side has 13. Before, the last mène was counted again every frame: the score kept climbing (13–12, 14–12 …), the game only ended with ○, and the 150 kr win reward was paid again every frame.
  - Petanque no longer freezes when every boule in the court has been knocked or thrown out. Whoever still has boules plays on; the mène ends when both sides are out.
  - A vehicle's collision world made during play (for example the motorcycle's, on its first ride) gets the other vehicles at once. Before, it had none until the next door or vehicle change, so the bike could drive through parked cars.
- **Why:** the Unreal port found these three bugs (`docs/GAMEPLAY-IDEAS.md` in haarklous-ue5) and copied them on purpose. The user's goal (29 Oct 2026) is the same features and fixes in both games. For the freeze, "whoever has boules plays on" was chosen over the Unreal note's "end the mène", so the side with boules left still gets to throw them.
- **Where:** `game-minigames.js` (`petanqueNext`, the finish check in the petanque update), `game-main.js` (`worldFor`, `updateDynamic`), `tests/minigames.test.cjs` (new).
- **Checked:** Node tests 37/37. In the game: petanque from 12–12 played to "You win 13–12!"; the score stayed 13–12, the game ended by itself after 4 s, and exactly 150 kr was paid. The motorcycle on its first ride: before the fix 5 of 6 parked cars did not block it, after the fix all 6 do; the spot right in front of the bike is still free.
- **Status:** PR #9 (branch `fix/three-bugs-from-ue5`, on top of PR #8). Same fixes for the Unreal version: haarklous-ue5 issues #7, #8, #9. Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · One version again: the Unreal features join `main`
- **What:** the branch `feat/ue5-features` (construction site, paintball, 12 players per lobby, walking 3.5 m/s, see `docs/UE5-PARITY.md`) is merged with `main` (vehicle jumps, shops, stashes, far-away fix). The two versions had grown apart; now one branch has everything. Small fixes while merging: the cashier keeps their own shirt colour with the 12 slot colours; the map shows the shops, the site and the paintball course; the multiplayer screen says "up to 12 players".
- **Why:** the user's goal (29 Oct 2026): both repos should have the same features and fixes. The fixes for the Unreal issues (paintball, street lamps, sculpture) need the paintball code, which was only on `feat/ue5-features`.
- **Where:** merge of `feat/ue5-features` into `feat/align-with-ue5`; conflicts solved in `game-main.js` (ground, obstacles, map markers, test handle), `game-avatars.js`, `index.html`, `style.css`.
- **Checked:** Node tests 35/35. In the game: walked into Joker and paid for two items (36,80 kr), joined the paintball lobby, started and left a game (hold △), drove a site machine; no console errors.
- **Status:** PR #8 (branch `feat/align-with-ue5`), `feat/ue5-features` is no longer needed. Merged into `main` on 29 Oct 2026 (the user approved PRs #8–#14 together).

### 2026-10-29 · Joker and Kiwi shops, cashier and money
- **What:** the two real grocery shops near Haarklous plass are in the game at their OpenStreetMap places: Joker Torshov (node 1506608498, shop front about 120 m south-west of the flat, in building 888) and Kiwi Torshov (node 2476542841, about 250 m north, in building 156). Each shop is cut into the ground floor of its building (the building outline gets a 10 × 10 m notch, the facade above is rebuilt). Inside: glass front with sliding doors and the brand sign, opening hours on the door, fridges, shelves, firewood sacks, a bottle-return machine and a till with a cashier who greets you and turns toward you. 12 products with real Norwegian prices (Kiwi about 5 % cheaper). □ puts an item in the basket, □ at the till pays. Money in kroner: start 500 kr, shown top right; earn it from the hostage rescue (400), disc golf (par 50, birdie 100, eagle 200), petanque wins (150) and bottle deposit (2 kr per bottle, also for the beers in the flat and the crate). Bought items go in a bag (D-pad ↓ / ↓): drinks, food (sobers you up), Red Bull (15 s of 3× speed), firewood for the firepit (+3 logs).
- **Why:** the user asked for both shops at their real places, buying items, a cashier and a money system. Norwegian rules chosen: beer only Mon–Fri 08–20 and Sat 08–18 (by the PC clock), never on Sunday (the cashier takes it back); 2 kr deposit (every drink sold is 0.5 l or smaller; bigger bottles would be 3 kr). Opening hours are shown but not enforced, so the shops can always be visited. Leaving with unpaid items sets off the alarm and the items go back (no stealing). Money is saved in the browser per player, not shared online.
- **Where:** `game-shops.js` (new: shops, products, notch, wallet), `game-main.js` (prompts, basket, paying, bag, earning, HUD), `game-minigames.js` and `case-game.js` (rewards), `game-avatars.js` (shirt colour), `game-audio.js` (coin, till, alarm, bottle machine, door sounds), `index.html`, `style.css`, `README.md`, `tests/shops.test.cjs`.
- **Checked:** walked in through both doors, took all 8 kinds of shelf, fridge and floor items by aiming and pressing □, paid at the till, beer refused on a Sunday and after 18 on a Saturday, card declined, alarm on leaving, bottle return, bag (open, choose, use, close, long list scrolls), firewood on the firepit (+3), reward notice. Extra frame time in front of the shop about 3 ms. Node tests 28/28.
- **Status:** PR https://github.com/jonatsl/haarklous-online/pull/6, merged into `main` on 29 Oct 2026 (the user approved). Not live yet: the live site runs `feat/ue5-features`. Same feature for the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/5.

### 2026-10-29 · Cars and motorcycles jump over crests (gravity 9.81 m/s²)
- **What:** cars and motorcycles have real up-and-down movement. Where the ground falls away faster than gravity (9.81 m/s²) can pull the vehicle down, it flies on a ballistic path until it lands. No grip, steering or brakes in the air; the nose follows the flight path; landing gives a thud and a short dip of the view (crash sound on hard landings). In the air only obstacles at the vehicle's height block it. The excavator still hugs the ground.
- **Why:** the user's wish: vehicles should jump "when physics says so", with gravity 9.81 m/s². Millimetre hops over the 4 m height grid are ignored for control (more than 0.06 s and 3 cm needed) so steering stays normal on ordinary roads.
- **Where:** `game-vehicles.js` (`Vehicle.settle`, `clear`, `land`; car and motorcycle `update`), `README.md`.
- **Checked:** grass hump at local (392, −392): car 50 km/h stays down; car 90 km/h flies 0.57 s / 14 m (matches a hand calculation); motorcycle 110 km/h flies 0.68 s / 21 m; measured gravity 9.80–9.83 m/s².
- **Status:** PR https://github.com/jonatsl/haarklous-online/pull/5. Same feature for the Unreal version: https://github.com/jonatsl/haarklous-ue5/issues/4.

### 2026-10-29 · This log
- **What:** `docs/DECISIONS.md` records every change and feature; `AGENTS.md` tells every session to keep it up to date.
- **Why:** the user asked to keep track of every change and feature in a decisions file.
- **Status:** PR #5.

### 2026-10-28 · Issues #1 and #2 merged into `main`
- **What:** PR #3 (far-away buildings and ground) and PR #4 (stashes) merged; issues #1 and #2 closed.
- **Why:** the user asked to implement the two issues and approved the merges.
- **Status:** on `main`. The live site runs `feat/ue5-features`, which has the stashes but not yet the far-away fix.

### 2026-10-28 · Features ported from the Unreal version
- **What:** construction site (seven machines, diggable soil that keeps its volume), paintball, 12 players per lobby, walking speed 3.5 m/s.
- **Why:** the user's goal: feature parity with the Unreal project, in the web style (never its graphics). Record: `docs/UE5-PARITY.md` on that branch.
- **Where:** `game-site.js`, `site-models.js`, `site-data.js`, `game-paintball.js`, `paintball-*.js`, `cloud/src/index.js`, `game-main.js`.
- **Status:** branch `feat/ue5-features` (no PR yet), deployed live.

### 2026-10-26 · Hidden stashes with 30-second boosts (issue #2)
- **What:** three crates (a neighbour's top-floor stairwell, the courtyard behind the building, a bush in the park north of the block), each with lines and a syringe; □ gives a random 30 s boost: 3× running speed, 3× jump height or bullet time (the world, including the mission's hostiles, at 0.35× speed). Items come back after 90 s.
- **Why:** issue #2. "Something else" was chosen as bullet time because it also matters in the mission.
- **Where:** `game-stash.js`, `game-main.js`, `case-game.js` (`ctx.timeScale`), `game-audio.js` (`sniff`, `needle`, `muffle`).
- **Status:** PR #4, merged.

### 2026-10-26 · Buildings and ground drawn properly far from home (issue #1)
- **What:** everything you can walk to (±540 m) is drawn in the near pass: buildings and trees in 270 m tiles, ground out to the edge on the same 4 m grid you walk on. The far layer only fills the distance.
- **Why:** issue #1: beyond about 280–300 m the far layer (which clips anything closer than 15 m) made buildings see-through and the ground go missing.
- **Where:** `surroundings.js`. Speed measured about the same as before.
- **Status:** PR #3, merged.

### 2026-10-25 · Voice chat for the whole lobby; GitHub repo
- **What:** voice is no longer by distance: everyone in the lobby hears everyone at full volume. Fixed voice that never arrived when someone turned the mic on after joining (one two-way audio channel per pair; the mic only swaps the track). Source moved to the private repo `jonatsl/haarklous-online`.
- **Why:** the user's wish (voice) and request (repo).
- **Where:** `game-voice.js`, `game-multiplayer.js`.

### 2026-10-24 · Rename to "Haarklous online"; home without the mission
- **What:** the online game is called Haarklous online (Worker `haarklous-online`; the old address was removed). The street door opens normally; the mission starts from a red ring by the entrance; leaving a mission keeps you where you are (at home if you are in the flat).
- **Why:** the user's wishes.
- **Where:** `index.html`, `cloud/wrangler.toml`, `game-net.js`, `game-main.js`.

### 2026-10-24 · Multiplayer, chat, passengers, firepit, more vehicles
- **What:** Cloudflare Worker + Durable Object lobbies (codes in the settings, join by code or `?lobby=CODE`), avatars, text chat and quick chat, voice chat, one passenger in motorcycle / car / helicopter / plane (plane made a two-seater), firepit with benches, beer and logs, 25 more cars and 7 more motorcycles placed the same way for every player.
- **Why:** the user's goal (Cloudflare, no GitHub at the time, no own domain).
- **Where:** `cloud/`, `game-net.js`, `game-multiplayer.js`, `game-avatars.js`, `game-voice.js`, `game-fire.js`, `game-main.js`.

### 2026-10-24 · Soundtrack
- **What:** procedural music: a 2.5-minute calm open-world loop and one loop each for disc golf, petanque and the mission; music volume in the settings.
- **Where:** `game-music.js`.

### 2026-10-24 · Helicopter, plane, FPV drone, wristwatch, gear menu
- **What:** helicopter and plane flown with Mode 2 sticks (Battlefield / RC style), FPV drone (angle and acro modes), hold-△ menu for camera or drone, wristwatch on D-pad ↑.
- **Where:** `game-aircraft.js`, `game-watch.js`, `game-main.js`, `game-audio.js`.

### 2026-10-24 · Fixes from play-testing
- Motorcycle leans into the turn and its bars turn the right way; you can ride again after getting off (a vehicle no longer collides with its own parked outline); L2 reverses the bike.
- Car: open cabin, steering wheel tilted the right way, hands at ten and two that turn with the wheel.
- Disc golf disc always comes to rest; birds less frequent and almost silent indoors.

### 2026-10-24 · Open-world game
- **What:** the apartment viewer became an open-world game: neighbourhood, stairwells, mission, motorcycle, cars, excavator, disc golf, petanque, drinks, camera, map, ambient sound. Old viewer files were moved to `C:\Users\Lenovo\Documents\haarklous-plass-archive-2026-10-24`.
- **Why:** the user's goal.

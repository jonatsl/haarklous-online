/* A day in Oslo (issue #263, idea 50): the story chain for new players, as data. Read by story.js (the rules) and game-story.js.
 * Each chapter sends you to a real place (at: [x, s] local metres, x east, s south of Haarklous plass; r: how near counts as
 * "there") and has you try one thing there. Fields:
 *   id, title, place (its name), at, r, pay (kr), needs (globals of the game modules it uses: 'A|B' = either; a chapter whose
 *   module is not in this build is skipped), intro (the guide, when the chapter starts), task (the one line on screen),
 *   arrive (the guide, when you get there), outro (the guide, when it is done),
 *   done: a list of ways to finish it (any one is enough):
 *     {stay: s}                 be there for s seconds
 *     {grow: [key, path, n]}    a number in your saved progress (localStorage key, path: 'a.b', 'a.*' = the sum, 'a.#' = the
 *                               length) has grown by n since the chapter started (the feature's own save: no hooks needed)
 *     {mark: id}                that badge mark (haarklous-records-v1 marks) is newly set
 *     {hook: name, s}           a state the game reports (story hooks in game-main) for s seconds: transit, minigame, vehicle,
 *                               inside (a walk-in place), swim, glide
 *     {changed: key}            that saved progress changed at all (for features whose save format may change)
 *     {near: true}              (with `hook`) only while within r of `at`
 *   alt: {season | 'night' | 'day' | 'module:<Global>': {fields that replace these}}: seasons are spring, summer, autumn, winter
 *     (christmas counts as winter, 17 May as spring).
 * How to add a chapter: docs/HANDOFF.md, "A day in Oslo".
 */
(function (root) {
  const STORY = {
    guide: 'Mia',
    welcome: 'Hi, I am Mia. I have lived in Oslo all my life, and today I will show you my city, one short stop at a time.',
    chapters: [
      {id: 'coffee', title: 'Coffee first', place: 'Café Teater, Torshov', at: [-476, 427], r: 25, pay: 30, needs: ['GamePlaces'],
        intro: 'We start like every Oslo morning: with coffee. Café Teater is just down the hill from your door, by Torshov tram stop.',
        task: 'Walk into Café Teater (or any café) and look round', arrive: 'Here we are. Go in and order something at the counter.',
        done: [{hook: 'inside', s: 8}, {stay: 60}], outro: 'Ahh. Now we can take the tram.'},
      {id: 'tram', title: 'The tram', place: 'Torshov tram stop', at: [-675, 188], r: 30, pay: 40, needs: ['GameTransit'],
        intro: 'The blue trams are the heart of the city. Trams 11 and 12 stop at Torshov.',
        task: 'Get on a tram (or a bus or the metro) and ride at least one stop', arrive: 'Check the board for the next tram, then hop on. A ticket is 46 kr.',
        done: [{hook: 'transit', s: 25}], outro: 'You can go anywhere this way. Next: the river.'},
      {id: 'graffiti', title: 'Akerselva and the wall at Blå', place: 'Brenneriveien, by Blå', at: [-1347, 1793], r: 25, pay: 40, needs: ['GameGraffiti'],
        intro: 'Akerselva runs right through the city. Follow it down to Blå: there is a legal graffiti wall in Brenneriveien.',
        task: 'Paint something on the legal wall in Brenneriveien', arrive: 'Everyone may paint this wall. Grab a can and leave your mark.',
        done: [{hook: 'minigame', s: 15, near: true}, {mark: 'graffiti'}], outro: 'Nice piece! Let us hear some music.'},
      {id: 'busking', title: 'Music on Karl Johan', place: 'Egertorget, Karl Johans gate', at: [-1920, 2616], r: 25, pay: 50, needs: ['GameBusking'],
        intro: 'Karl Johans gate is the main street, from the station up to the palace. At Egertorget people stop for street music.',
        task: 'Play a tune at the chalk sign on Egertorget', arrive: 'Pick an instrument and a tune. People throw coins if you play well.',
        done: [{grow: ['haarklous-busking-v1', 'n', 1]}, {hook: 'minigame', s: 25, near: true}], outro: 'Bravo! Now down to the fjord.'},
      {id: 'opera', title: 'The Opera roof', place: 'Operahuset, Bjørvika', at: [-1301, 3233], r: 18, pay: 40,
        intro: 'The Opera house looks like a glacier in the fjord, and you are allowed to walk on its roof. Go all the way up.',
        task: 'Walk up to the top of the Opera roof', arrive: 'Look: the fjord, the islands, the new Bjørvika. My favourite view at sea level.',
        done: [{stay: 6}], outro: 'Feeling warm? Time for a swim.',
        alt: {'module:GameHarbour': {title: 'The Opera and a sauna on the fjord', place: 'The sauna raft at Langkaia, by the Opera', at: [-1488, 3129], r: 30, pay: 60,
          intro: 'The Opera house looks like a glacier in the fjord. Just beside it there are saunas that float: warm up, then jump into the fjord. Very Oslo.',
          task: 'Take a sauna on the raft and jump in the fjord', arrive: 'Pay at the raft, sit in the heat, then jump!',
          done: [{mark: 'sauna-dip'}, {stay: 120}], outro: 'Brr! Now you are a real Oslo person. Next: a swim of a different kind.'}}},
      {id: 'swim', title: 'A swim', place: 'Frognerbadet', at: [-3797, 937], r: 30, pay: 50, needs: ['GameWater'],
        intro: 'In summer all of Oslo goes to Frognerbadet: outdoor pools and a 10 m diving tower.',
        task: 'Swim a length or jump from a board at Frognerbadet', arrive: 'Pay at the gate, change, and jump in.',
        done: [{grow: ['haarklous-water-v1', 'swim.m', 25]}, {grow: ['haarklous-water-v1', 'dive.n', 1]}], outro: 'Refreshing! Next: the strangest park in the world.',
        alt: {spring: {place: 'Tøyenbadet', at: [128, 1895], r: 40, intro: 'Frognerbadet only opens in summer, but Tøyenbadet has a big indoor pool hall, open all year.', task: 'Swim a length, dive or take the slide at Tøyenbadet', arrive: 'Pay at the reception and go in.', done: [{grow: ['haarklous-water-v1', 'swim.m', 25]}, {grow: ['haarklous-water-v1', 'dive.n', 1]}, {grow: ['haarklous-water-v1', 'slides', 1]}]},
          autumn: {place: 'Tøyenbadet', at: [128, 1895], r: 40, intro: 'Frognerbadet only opens in summer, but Tøyenbadet has a big indoor pool hall, open all year.', task: 'Swim a length, dive or take the slide at Tøyenbadet', arrive: 'Pay at the reception and go in.', done: [{grow: ['haarklous-water-v1', 'swim.m', 25]}, {grow: ['haarklous-water-v1', 'dive.n', 1]}, {grow: ['haarklous-water-v1', 'slides', 1]}]},
          winter: {place: 'Tøyenbadet', at: [128, 1895], r: 40, intro: 'It is far too cold outside, but Tøyenbadet has a warm indoor pool hall with a water slide.', task: 'Swim a length, dive or take the slide at Tøyenbadet', arrive: 'Pay at the reception and go in.', done: [{grow: ['haarklous-water-v1', 'swim.m', 25]}, {grow: ['haarklous-water-v1', 'dive.n', 1]}, {grow: ['haarklous-water-v1', 'slides', 1]}]}}},
      {id: 'vigeland', title: 'Vigelandsparken', place: 'The Monolith, Vigelandsparken', at: [-4336, 972], r: 35, pay: 40,
        intro: 'Gustav Vigeland made over 200 sculptures for one park. Cross the bridge with the statues and walk up to the Monolith.',
        task: 'Walk up to the Monolith and look at it', arrive: '121 people carved in one block of stone, climbing over each other. What do you think it means?',
        done: [{stay: 10}], outro: 'Now let us get out of the city.',
        alt: {'module:GameMuseums': {task: 'Strike a pose like one of the statues (or look round for a minute)', arrive: 'Find a statue and copy its pose. People do it all the time here.', done: [{mark: 'vigeland-1'}, {grow: ['haarklous-museums-v1', 'vig', 1]}, {stay: 60}]}}},
      {id: 'museums', title: 'Bygdøy museums', place: 'Frammuseet, Bygdøy', at: [-4300, 3678], r: 50, pay: 60, needs: ['GameMuseums'],
        intro: 'On Bygdøy the polar ship Fram and the Kon-Tiki raft sit in their own museums. Brave people, small boats.',
        task: 'Get a stamp in one of the Bygdøy museums', arrive: 'Buy a ticket at the desk and find the stamps.',
        done: [{grow: ['haarklous-museums-v1', 'st.*', 1]}, {stay: 120}], outro: 'History done. Up into the hills!'},
      {id: 'north', title: 'Holmenkollen', place: 'Holmenkollbakken', at: [-6230, -3189], r: 120, pay: 60, needs: ['GameSkiJump'],
        intro: 'The ski jump on the hill is Oslo’s landmark. The lift goes up the tower; you can jump too, on mats in summer.',
        task: 'Take a jump from Holmenkollbakken', arrive: 'Walk into the ski museum (the blue signs), take the lift to the start bar, sit on the bar and go!',
        done: [{grow: ['haarklous-skijump-v1', 'jumps', 1]}], outro: 'What a jump. Next: something with wheels.',
        alt: {winter: {title: 'Korketrekkeren', place: 'Frognerseteren', at: [-5578, -4755], r: 60, needs: ['GameWinter'], intro: 'In winter we take the metro up to Frognerseteren and sled down Korketrekkeren, two kilometres of bends.', task: 'Sled down Korketrekkeren (or ski at Tryvann)', arrive: 'Rent a sled at the hut and push off.', done: [{grow: ['haarklous-winter-v1', 'n.*', 1]}], outro: 'Faster than the metro! Next: something with wheels.'},
          summer: {title: 'Sognsvann', place: 'Sognsvann', at: [-2380, -3421], r: 80, needs: ['GameWater'], intro: 'On a summer day half the city walks round Sognsvann, swims and grills sausages. Take the metro to the end.', task: 'Swim in Sognsvann, grill a sausage or walk round the lake', arrive: 'Jump in from a jetty or light a grill by the shore.', done: [{grow: ['haarklous-water-v1', 'swim.m', 25]}, {grow: ['haarklous-water-v1', 'grill.n', 1]}, {grow: ['haarklous-water-v1', 'lap.n', 1]}], outro: 'Lovely. Next: something with wheels.'}}},
      {id: 'fornebu', title: 'Fornebu', place: 'The drag strip, Fornebu', at: [-9176, 4714], r: 80, pay: 60, needs: ['GameFornebu'],
        intro: 'Planes landed at Fornebu until 1998. Now the old runway is a park, and there is a strip where you may race.',
        task: 'Run the drag strip or take a lesson at the drift school', arrive: 'Bring a car to the start lights.',
        done: [{mark: 'drag-strip'}, {mark: 'drift-diploma'}, {changed: 'haarklous-fornebu-v1'}], outro: 'Burning rubber! Let us slow down a bit.'},
      {id: 'tricks', title: 'Speed or tricks', place: 'Jordal skatepark', at: [431, 3019], r: 40, pay: 50, needs: ['GameSkatepark|GameRaces'],
        intro: 'Jordal has a real skate park. Your pink pennyboard is in your bag (or take one by the door at home). Or race a street race in a car.',
        task: 'Land a trick combo in a skate park, or drive a street race', arrive: 'Kickers, rails, ledges: go for a combo.',
        done: [{grow: ['haarklous-skate-v1', 'combos', 1]}, {grow: ['haarklous-races-v1', 'runs.*', 1]}], outro: 'Sick! Now: home for a moment.'},
      {id: 'drive', title: 'Rush hour', place: 'Storo', at: [103, -987], r: 60, pay: 40, needs: ['GameTraffic'],
        intro: 'Oslo has real traffic now. Take any car or bike and drive out to Storo with the rest of the city.',
        task: 'Drive a car, bike or moped to Storo', arrive: 'Storo, the busy crossing in the north. Park nicely.',
        done: [{hook: 'vehicle', s: 3, near: true}], outro: 'You made it through the traffic.'},
      {id: 'flat', title: 'Make it home', place: 'Haarklous plass 17A', at: [10, 2], r: 40, pay: 50, needs: ['GameFurnish'],
        intro: 'A home needs your own things. Buy something for your flat and put it where you like.',
        task: 'Buy or move a piece of furniture at home', arrive: 'Up the stairs to your flat.',
        done: [{changed: 'haarklous-furnish-v1'}], outro: 'Cosy. Tonight: the pub.'},
      {id: 'quiz', title: 'Quiz night', place: 'Lincoln Sports Bar, Torshov', at: [-722, 322], r: 25, pay: 60, needs: ['GamePubGames'],
        intro: 'Quiz night is a Norwegian tradition. Lincoln at Torshov has one every few minutes. Bring friends if you can.',
        task: 'Join a pub quiz (or a game of darts) at Lincoln', arrive: 'Go in, find the quiz screen and join the next round.',
        done: [{grow: ['haarklous-pubgames-v1', 'played', 1]}, {hook: 'minigame', s: 40, near: true}, {stay: 180}], outro: 'Smart! One more place, and it is the best one.'},
      {id: 'ekeberg', title: 'Ekebergparken', place: 'Ekebergparken', at: [-949, 4208], r: 50, pay: 50, needs: ['GameMuseums'],
        intro: 'Above the city on the east side there is a forest full of sculptures, and a famous view to the fjord.',
        task: 'Walk the sculpture trail (or look round for a minute)', arrive: 'Follow the trail between the trees.',
        done: [{mark: 'ekeberg-trail'}, {grow: ['haarklous-museums-v1', 'eke', 1]}, {stay: 60}], outro: 'Beautiful. One last view.'},
      {id: 'grefsen', title: 'Oslo at your feet', place: 'Grefsenkollen viewpoint', at: [1309, -2245], r: 20, pay: 60, needs: ['GameGrefsen'],
        intro: 'My favourite place: Grefsenkollen. Go up the hill (drive, cycle or walk Grefsenkollveien) to the rock with the view.',
        task: 'Stand on the rock and look at the city', arrive: 'There it is: all of Oslo, from the hills to the fjord.',
        done: [{stay: 15}], outro: 'Thank you for spending the day with me.',
        alt: {night: {intro: 'My favourite place, at its best after dark: Grefsenkollen. Go up the hill to the rock with the view.', arrive: 'Look at the lights. All of Oslo, glittering, from the hills to the fjord.'}}},
      {id: 'glide', title: 'Fly down', place: 'The launch at Grefsenkollen', at: [1306, -2249], r: 15, pay: 80, needs: ['GameParaglide'],
        intro: 'One more thing. Right here by the rock is the paragliding launch. The fastest way down is through the air!',
        task: 'Fly a paraglider from Grefsenkollen (land on Disenjordet for points)', arrive: 'Lay out the wing at the windsock and run down the slope.',
        done: [{grow: ['haarklous-glide-v1', 'flights', 1]}], outro: 'You did it all: a whole day in Oslo. The city is yours now. See you around!'}
    ]
  };
  if (typeof module === 'object' && module.exports) module.exports = STORY;else root.STORY = STORY;
})(typeof window === 'undefined' ? globalThis : window);

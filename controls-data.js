/* The bindings table (issue #198): ONE place that says which controller button and which key does what.
 * The controls picture in the menus, the "How to play" lists and the button names in every prompt come from here.
 *   KEYMAP    keyboard code -> the input name game-main.js sets (a controller button's name, or a keyboard-only shortcut)
 *   KEY_FOR   controller button -> its keyboard / mouse name (what game-keynames.js shows a keyboard player instead of □ …)
 *   BUTTONS   every control of the DualShock 4: id, glyph, name, and what it does in each situation (uses: [[situation, text]])
 *   KEYS      every key and mouse control the game uses: the button it stands for (pad) and its own extra uses
 *   GUIDE     the "How to play" sections of the start screen and the pause menu: [{id, title, items: [[term, text]]}]
 * Texts use the controller's names; game-keynames.js turns them into key names for keyboard players (see its header:
 * "R2 / W" pairs and [[controller|keyboard]] markup). How to add a new control: docs/HANDOFF.md, "How to add a control".
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ControlsData = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  // The keyboard: code -> the name game-main's readInput() adds to input.pressed / input.held.
  const KEYMAP = {Space: 'cross', KeyC: 'circle', KeyE: 'square', KeyF: 'triangle', Escape: 'options', KeyM: 'touchpad', KeyG: 'gallery', KeyZ: 'prone', KeyR: 'reload',
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ShiftLeft: 'l3', KeyQ: 'l1', KeyV: 'view', KeyY: 'share', KeyP: 'phone', KeyB: 'badges',
    KeyN: 'friends', KeyO: 'feed', Delete: 'delete', KeyX: 'cast', Digit1: 'magic1', Digit2: 'magic2', Digit3: 'magic3', Digit4: 'magic4', KeyH: 'siren', KeyL: 'look', KeyI: 'fps'};
  // A controller button's keyboard / mouse name (WASD and the mouse are read in readInput: left mouse = R2, right mouse = L2).
  const KEY_FOR = {cross: 'Space', circle: 'C', square: 'E', triangle: 'F', l1: 'Q', r1: 'X', l2: 'right mouse', r2: 'left mouse', l3: 'Shift', r3: 'V',
    options: 'Esc', share: 'Y', touchpad: 'M', up: '↑', down: '↓', left: '←', right: '→', leftStick: 'WASD', rightStick: 'mouse'};
  // Keyboard-only shortcuts: which controller button they stand for, and where.
  const ALIAS = {gallery: 'square', prone: 'circle', reload: 'square', view: 'r3', phone: 'right', badges: 'r1', friends: 'l1', feed: 'r3', delete: 'cross', cast: 'r1',
    magic1: 'r1', magic2: 'r1', magic3: 'r1', magic4: 'r1', siren: 'l3', look: 'r2', fps: 'share'};
  const SITUATIONS = {
    foot: 'On foot', camera: 'Camera, binoculars', vehicle: 'Car, motorcycle, bike, e-scooter', site: 'Construction machines', air: 'Helicopter and plane',
    board: 'Pennyboard', drone: 'FPV drone', skydive: 'Skydiving', kayak: 'Kayak', skijump: 'Ski jumping (Holmenkollen)', ski: 'Skiing and slalom (Grefsenkleiva)', winter: 'Winter sports in the north (Tryvann, Korketrekkeren, ski rounds, biathlon)', skate: 'Ice skating and ice hockey', transit: 'Tram, bus, metro', oddjobs: 'Odd jobs (job boards)', weapons: 'Weapons and missions', paintball: 'Paintball', prophunt: 'Prop hunt',
    throwing: 'Disc golf, petanque', minigolf: 'Minigolf', tabletennis: 'Table tennis', badminton: 'Badminton', courts: 'Football and basketball', pubgames: 'Pub games and quiz night', climbing: 'Climbing', magic: 'Magic', flat: 'Flat 501', look: 'Clothes shops, barbers, my look',
    menu: 'Menus and lists', map: 'Map', start: 'Start screen'
  };
  const BUTTONS = [
    {id: 'cross', glyph: '✕', name: 'Cross', uses: [
      ['oddjobs', 'Job board: take the job · street musician: play the ✕ note · hot dog stand: serve'],
      ['foot', 'Jump – tap for a small hop, hold for a high jump; crouching or lying down it stands you up'],
      ['camera', 'In the gallery: press twice to delete the photo'],
      ['vehicle', 'Car: hold for the handbrake – steer and the back slides out (drift) · bus and tram job: open / close the doors at a stop'],
      ['board', 'Ollie (over a kerb)'],
      ['site', 'Cranes: hook or set down a load'],
      ['air', 'In the Caravan\'s cockpit in the air: the game\'s pilot takes over and you go to the door'],
      ['skydive', 'Go to the door · jump · pull the parachute (at about 1000 m)'],
      ['skijump', 'Push off from the bar · at the edge: jump · in the air: Telemark landing · result board: jump again'],
      ['ski', 'Hop (over a bump: bigger air) · on the T-bar: hold to ride up faster · result board: the same course again'],
      ['winter', 'Chairlift or drag lift: hold to ride up faster · downhill: hop · toboggan: push off (the clock starts), at the bottom: line 1 back up · cross-country: double poling (in rhythm) · result board: again'],
      ['skate', 'A small jump'],
      ['drone', 'Reset after a crash'],
      ['weapons', 'Hold in the yellow ring: start a gun game'],
      ['paintball', 'Admin: hold to start'],
      ['prophunt', 'Admin: hold to start'],
      ['courts', 'Pass the ball the way you face'],
      ['climbing', 'Jump for a far hold · belaying: hold to lower Siri'],
      ['flat', 'On the sofa or a chair: stand up'],
      ['look', 'Buy, wear what is yours, get the haircut · face picture: do the line (choosing a file needs a click or a tap) · face frame: save the picture'],
      ['menu', 'Choose, answer, take, send · open or close a list · start the game'],
      ['map', 'Set a waypoint at the cross'],
      ['start', 'Start (or what the cursor is on)']]},
    {id: 'circle', glyph: '○', name: 'Circle', uses: [
      ['oddjobs', 'Job board: close the list · street musician: play the ○ note · hot dog stand: mustard'],
      ['foot', 'Tap: crouch · hold: lie prone'],
      ['camera', 'Put the camera or binoculars away · in the gallery: keep the photo, close'],
      ['skydive', 'Back to your seat · freefall: back loop'],
      ['skijump', 'Leave the start bar · out-run: brake · result board: done'],
      ['ski', 'Standing still: skis off · in a run: give up · on the T-bar: let go · result board: ski on'],
      ['winter', 'Standing still: skis off / get off the toboggan · drag lift: let go · a round: give up · shooting practice: stop · result board: ski on'],
      ['skate', 'Slow: skates off (with a stick: off the rink) · in a shoot-out: stop it'],
      ['drone', 'Pack the drone away'],
      ['throwing', 'Quit'], ['minigolf', 'Quit'], ['tabletennis', 'Quit'], ['badminton', 'Quit'], ['courts', 'Quit'], ['pubgames', 'Leave the game'],
      ['climbing', 'Let go, take (hang on the rope), again: be lowered · belaying: stop'],
      ['look', 'Leave (what you tried on and did not buy goes back) · get up from the barber\'s chair · face frame: cancel'],
      ['menu', 'Close, back, leave'],
      ['map', 'Close the map']]},
    {id: 'square', glyph: '□', name: 'Square', uses: [
      ['oddjobs', 'At a job board: open its list · at a job sign: start the job · pick up, hand over, deliver · hold: scrub the tags · air rifle: reload · street musician: the □ note · hot dog stand: ketchup'],
      ['foot', 'Use what you look at: doors, people, counters, shelves, drinks, seats, beds, games, missions, signs · get into a vehicle · in the tunnels: ladders, valves, the radio, the hatch'],
      ['board', 'Step off · hold: step off and pick it up'],
      ['camera', 'Open the gallery'],
      ['vehicle', 'Get on / in · get off / out when (nearly) stopped · ride along beside a vehicle someone drives'],
      ['site', 'Climb in · get out'],
      ['air', 'Board the plane, get off · get out after landing'],
      ['skydive', 'Go to the door, open or close the roll-up door · freefall: front loop'],
      ['kayak', 'Take a kayak at a rack · get out on a bank when slow'],
      ['skijump', 'The lift (museum lobby, viewing platform) · in the start house: sit on the bar · in the air: two-foot landing'],
      ['ski', 'On the snow: put on skis · start hut: to the start · lift bottom: the T-bar up'],
      ['winter', 'Tryvann: ski hire and day card, skis on, the lift at a lift\'s bottom · Frognerseteren: hire a toboggan · a ski round\'s start or its track: skis on · biathlon: the race start, and on a mat: shoot'],
      ['skate', 'At a rink\'s hut or edge: put on skates (by the hockey rink: skates and a stick) · on skates by the hockey rink: take a stick · with a stick: a shoot-out (5 pucks)'],
      ['badminton', 'By a court in the hall: take a racket and play'],
      ['courts', 'On a pitch or court: play · hold, then let go: shoot (basketball: let go in the green)'],
      ['pubgames', 'At a dart board, bowling lane, shuffleboard table or quiz screen: play'],
      ['transit', 'At a stop: the timetable · at an open door: get on, get off · by a free seat: sit down'],
      ['weapons', 'Reload (when there is nothing to use) · help a friend up'],
      ['paintball', 'Reload'],
      ['prophunt', 'Hider: become the thing you look at'],
      ['throwing', 'Go straight to the next tee'], ['minigolf', 'Start at a tee · go to the next tee'],
      ['climbing', 'Start a route · chalk up · on lead: clip the bolt and the anchor'],
      ['flat', 'Record player, TV, lava lamp, chairs · hold: mute the TV, sit on a chair'],
      ['look', 'Clothes shop: look at the clothes (at a rail or the counter) · barber: sit in a free chair · at home: open your wardrobe'],
      ['menu', 'Pause menu: back to your own lobby · on-screen keyboard: delete'],
      ['map', 'Remove the waypoint']]},
    {id: 'triangle', glyph: '△', name: 'Triangle', uses: [
      ['oddjobs', 'Street musician: play the △ note · hot dog stand: onions'],
      ['foot', 'Tap: the photo camera · hold: choose camera, binoculars or FPV drone'],
      ['camera', 'Put it away'],
      ['vehicle', 'Tram job: ring the bell · bus job: the horn'],
      ['air', 'Jumper in the Caravan: the game\'s pilot flies you up'],
      ['skydive', 'Freefall: barrel roll'],
      ['skijump', 'Result board: the replay from the judges\' tower'],
      ['ski', 'Result board: ski on'],
      ['winter', 'Shooting practice on a mat: prone ↔ standing'],
      ['skate', 'A spin'],
      ['badminton', 'Before the first point: the AI\'s level (Easy, Club player, Elite)'],
      ['courts', 'Alone: a new game'], ['pubgames', 'After a game: a new game'],
      ['weapons', 'Next weapon'],
      ['paintball', 'Admin: paint / reball · hold: leave'],
      ['prophunt', 'Hider: taunt · hold: leave'],
      ['menu', 'Pause menu: enter a lobby code · on-screen keyboard: send']]},
    {id: 'l1', glyph: 'L1', name: 'L1', uses: [
      ['winter', 'Cross-country: a left stride (as L2)'],
      ['foot', 'Catacombs: torch on / off · tunnels under Oslo: head torch on / off'],
      ['site', 'Excavator: left track forward · mobile crane: outriggers down / up'],
      ['drone', 'Angle ↔ acro'],
      ['skydive', 'Canopy: left front riser (diving turn)'],
      ['skijump', 'On the bar: a lower gate'],
      ['skate', 'Skate backwards ↔ forwards'],
      ['climbing', 'Grip with the left hand (as L2)'],
      ['look', 'The section before'],
      ['menu', 'Pause menu: friends']]},
    {id: 'r1', glyph: 'R1', name: 'R1', uses: [
      ['winter', 'Cross-country: a right stride (as R2)'],
      ['magic', 'Cast the chosen power (hold for levitation)'],
      ['prophunt', 'Hider: lock or free your thing\'s turning'],
      ['site', 'Excavator: right track forward'],
      ['skydive', 'Canopy: right front riser (diving turn)'],
      ['skijump', 'On the bar: a higher gate'],
      ['climbing', 'Grip with the right hand (as R2)'],
      ['look', 'The next section'],
      ['menu', 'Pause menu: badges, the photo hunt and best scores']]},
    {id: 'l2', glyph: 'L2', name: 'L2', uses: [
      ['oddjobs', 'Air rifle (rat hunt): aim'],
      ['camera', 'Raise the camera or binoculars to your eyes'],
      ['vehicle', 'Brake, reverse'],
      ['board', 'Foot brake'],
      ['skijump', 'Out-run: brake'],
      ['ski', 'Brake: snow-plough · fast: a hockey stop with a snow spray'],
      ['winter', 'Downhill and toboggan: brake · cross-country: a left stride (L2 and R2 in turn) · shooting: hold your breath (steadier for a few seconds)'],
      ['skate', 'Stop · fast: a hockey stop with an ice spray'],
      ['badminton', 'Hold when you hit a high shuttle: smash'],
      ['courts', 'Football: hold as you shoot: a chip'], ['pubgames', 'Bowling: hold as you let go: a hook'],
      ['site', 'Brake, reverse · excavator: left track back · cranes: hoist down'],
      ['air', 'Plane: wheel brakes'],
      ['weapons', 'Aim'], ['paintball', 'Aim'], ['prophunt', 'Hunter: aim'],
      ['throwing', 'Petanque: hold to shoot instead of point'],
      ['minigolf', 'Show the whole lane'], ['tabletennis', 'Smash'],
      ['climbing', 'Grip with the left hand · belaying: brake'],
      ['foot', 'Hangboard: hold L2 + R2 to hang'],
      ['look', 'Face frame: zoom out'],
      ['menu', 'Pause menu: snow on the ground (none, when it snows, always)']]},
    {id: 'r2', glyph: 'R2', name: 'R2', uses: [
      ['oddjobs', 'Use the tool in your hands: shoot the air rifle, swing the shovel · hold: the snow shovel or the broom'],
      ['foot', 'Hold to run · by the fire: have a beer'],
      ['camera', 'Take a photo'],
      ['vehicle', 'Throttle, pedal'],
      ['board', 'Push (hold for a steady rhythm)'],
      ['site', 'Throttle · excavator: right track back · cranes: hoist up'],
      ['kayak', 'Hold while paddling: sprint'],
      ['skijump', 'In the air: hold to open the V'],
      ['ski', 'Hold: tuck (faster, wider turns)'],
      ['winter', 'Downhill: tuck · toboggan: lie back (faster, less grip) · cross-country: a right stride (L2 and R2 in turn) · shooting: fire'],
      ['skate', 'With a hockey stick: hold, then let go to shoot (full power lifts the puck)'],
      ['badminton', 'Swing (timing!), serve'],
      ['courts', 'Hold to run'], ['pubgames', 'Hold, then let go to throw, bowl or slide (let go in the green)'],
      ['weapons', 'Fire'], ['paintball', 'Fire'], ['prophunt', 'Hunter: shoot'],
      ['throwing', 'Hold, then let go to throw'], ['minigolf', 'Hold, then let go to putt'], ['tabletennis', 'Swing, serve'],
      ['climbing', 'Grip with the right hand · belaying: take in the rope'],
      ['look', 'Face frame: zoom in'],
      ['menu', 'Pause menu: my look (your clothes, skin tone, the first time your hair, your face picture)']]},
    {id: 'l3', glyph: 'L3', name: 'L3 (press the left stick)', uses: [
      ['oddjobs', 'With a tool in your hands: run (R2 is the tool)'],
      ['foot', 'Run on / off (until you stop)'],
      ['kayak', 'Hold: sprint'],
      ['vehicle', 'Police car: blue lights → blue lights and siren → off'],
      ['weapons', 'Hostage rescue: run'],
      ['ski', 'Hold: tuck (as R2)'],
      ['winter', 'Hold: tuck (downhill and cross-country) · toboggan: lie back (as R2)'],
      ['skate', 'Hold: sprint']]},
    {id: 'r3', glyph: 'R3', name: 'R3 (press the right stick)', uses: [
      ['vehicle', 'First person ↔ third person (kept for the next vehicle)'],
      ['site', 'View: cab, outside, above the hook'],
      ['air', 'Chase camera, other views'],
      ['drone', 'FPV ↔ view from behind the drone'],
      ['skydive', 'Outside view'],
      ['kayak', 'First / third person'], ['board', 'First / third person'], ['skijump', 'Camera: first person → chase → TV'], ['ski', 'Chase camera ↔ first person'], ['skate', 'Chase camera ↔ first person'],
      ['winter', 'Chase camera ↔ first person'],
      ['menu', 'Pause menu: the feed']]},
    {id: 'options', glyph: 'Options', name: 'Options', uses: [
      ['foot', 'Pause and settings'],
      ['weapons', 'Hostage rescue: pause'],
      ['camera', 'Close the gallery'],
      ['menu', 'Close the pause menu, badges, friends or the feed · close a book'],
      ['map', 'Close the map'], ['start', 'Start']]},
    {id: 'share', glyph: 'Share', name: 'Share', uses: [
      ['foot', 'Quick chat: short messages to the others in your lobby'],
      ['menu', 'Pause menu: show fps on / off (frames per second, small in the top-right corner)']]},
    {id: 'touchpad', glyph: 'Touchpad', name: 'Touchpad (press it)', uses: [
      ['foot', 'Open the map'], ['map', 'Close the map'], ['weapons', 'Hostage rescue, paused: a new case']]},
    {id: 'up', glyph: 'D-pad ↑', name: 'D-pad up', uses: [
      ['foot', 'Look at your wristwatch'], ['camera', 'Zoom in (raised)'],
      ['paintball', 'Choose your team'], ['prophunt', 'Admin: more rounds'], ['pubgames', 'Quiz: the answer marked ↑'],
      ['look', 'The item before'], ['menu', 'Move up']]},
    {id: 'down', glyph: 'D-pad ↓', name: 'D-pad down', uses: [
      ['foot', 'Your bag'], ['camera', 'Zoom out (raised)'],
      ['paintball', 'Choose your team'], ['prophunt', 'Admin: fewer rounds'], ['pubgames', 'Quiz: the answer marked ↓'],
      ['look', 'The next item'], ['oddjobs', 'Hot dog stand: start the hot dog again'], ['menu', 'Move down']]},
    {id: 'left', glyph: 'D-pad ←', name: 'D-pad left', uses: [
      ['magic', 'Choose the power'], ['camera', 'Gallery: the photo before'], ['pubgames', 'Quiz: the answer marked ←'],
      ['prophunt', 'Hider: turn your thing · out: watch someone else · admin: arena'], ['paintball', 'Admin: game'], ['skijump', 'On the bar: a lower gate'],
      ['look', 'The colour before'], ['oddjobs', 'Hot dog stand: a lompe'], ['menu', 'Change a slider, a choice or a tab · pause menu: music volume down']]},
    {id: 'right', glyph: 'D-pad →', name: 'D-pad right', uses: [
      ['foot', 'Phone: jobs, the nearest e-scooter and city bike dock, licences'], ['vehicle', 'Phone (taxi job)'], ['camera', 'Gallery: the next photo'], ['pubgames', 'Quiz: the answer marked →'],
      ['prophunt', 'Hider: turn your thing · out: watch someone else · admin: arena'], ['paintball', 'Admin: game'], ['skijump', 'On the bar: a higher gate'],
      ['look', 'The next colour'], ['oddjobs', 'Hot dog stand: bread'], ['menu', 'Change a slider, a choice or a tab · pause menu: music volume up']]},
    {id: 'leftStick', glyph: 'left stick', name: 'Left stick', uses: [
      ['foot', 'Walk (push all the way and hold R2 or click L3 to run)'],
      ['vehicle', 'Steer'],
      ['site', 'Steer · excavator: swing and stick · cranes: slew, telescope / trolley'],
      ['air', 'Mode 2: ↑↓ collective (helicopter) or throttle (plane), ←→ pedals / rudder'],
      ['drone', '↑↓ thrust, ←→ yaw'],
      ['skydive', 'Freefall: lean, track and turn · canopy: steer, dive, flare'],
      ['kayak', '↑ paddle, ↓ back-paddle, ←→ turn'],
      ['board', '←→ lean to carve'],
      ['skijump', 'In-run: ↓ crouch (faster), ←→ balance · in the air: ↑↓ lean forward / back, ←→ roll'],
      ['ski', '←→ carve turns · ↑ skate (push off) · ↓ brake (snow-plough)'],
      ['winter', '←→ turn (toboggan: lean into the bends) · ↓ brake · downhill: ↑ skate · cross-country: let go and the skis keep to the track · shooting: aim (slowly)'],
      ['skate', '↑ skate (strides) · ←→ turn on the edges · ↓ slow down'],
      ['badminton', 'Move (↑ toward the net) · when you hit: ↑ clear, ↓ drop, nothing: a drive · ←→ aim'],
      ['courts', 'Run (onto the ball: it is yours)'], ['pubgames', 'Bowling, shuffleboard: ←→ where you let go'],
      ['transit', 'Stand up and walk through the vehicle'],
      ['throwing', 'Disc golf: ←→ hyzer / anhyzer'], ['minigolf', 'Fine aim'], ['tabletennis', '←→ move'],
      ['climbing', 'Move your body (push up to stand tall)'],
      ['look', 'Face frame: move the picture'],
      ['menu', 'Move up and down'], ['map', 'Move the map']]},
    {id: 'rightStick', glyph: 'right stick', name: 'Right stick', uses: [
      ['foot', 'Look around'], ['vehicle', 'Look around · third person: turn the camera'],
      ['site', 'Blade, bucket, body or boom'],
      ['air', 'Pitch and roll'], ['drone', 'Tilt (angle) or rotation rates (acro)'],
      ['minigolf', 'Aim'], ['courts', 'Look round (the camera is behind you)'], ['pubgames', 'Aim'], ['skijump', 'On the bar and in the lift: look round · in the air: ↑ opens the V (as R2)'], ['ski', 'Look round (it swings back)'], ['skate', 'Look round (it swings back)'], ['look', 'Turn your figure round · face frame: ↑↓ zoom'], ['menu', 'Scroll'], ['map', 'Zoom'],
      ['winter', 'Look round (it swings back) · shooting: aim']]},
    {id: 'ps', glyph: 'PS', name: 'PS button', uses: [['foot', 'Not used by the game']]}
  ];
  // Keys and mouse controls the game uses. pad: the controller button it does the same as (KEYMAP agrees); uses: its own extra uses.
  const KEYS = {
    Escape: {label: 'Esc', pad: 'options'},
    Digit1: {label: '1', uses: [['magic', 'Cast Svev (levitation) directly – hold to float up'], ['pubgames', 'Quiz: the first answer']]},
    Digit2: {label: '2', uses: [['magic', 'Cast Glimt (blink) directly'], ['pubgames', 'Quiz: the second answer']]},
    Digit3: {label: '3', uses: [['magic', 'Cast Vindkast (gust) directly'], ['pubgames', 'Quiz: the third answer']]},
    Digit4: {label: '4', uses: [['magic', 'Light orb on / off directly'], ['pubgames', 'Quiz: the fourth answer']]},
    Minus: {label: '−', uses: [['camera', 'Zoom out (raised; the key that types −)'], ['look', 'Face frame: zoom out']]},
    Equal: {label: '+', uses: [['camera', 'Zoom in (raised; the key that types +)'], ['look', 'Face frame: zoom in']]},
    KeyQ: {label: 'Q', pad: 'l1', uses: [['climbing', 'Grip with the left hand']]},
    KeyW: {label: 'W', pad: 'leftStick', uses: [['foot', 'Walk forward'], ['vehicle', 'Throttle (as R2)'], ['board', 'Push (as R2)'], ['air', 'Collective / throttle up'], ['drone', 'Thrust up'], ['kayak', 'Paddle'], ['skydive', 'Lean forward, track · canopy: dive'], ['skijump', 'In the air: lean forward']]},
    KeyE: {label: 'E', pad: 'square'},
    KeyR: {label: 'R', uses: [['weapons', 'Reload'], ['oddjobs', 'Air rifle: reload'], ['paintball', 'Reload'], ['climbing', 'Grip with the right hand']]},
    KeyT: {label: 'T', uses: [['foot', 'Write a chat message']]},
    KeyY: {label: 'Y', pad: 'share'},
    KeyO: {label: 'O', uses: [['foot', 'The feed (opens the pause menu)'], ['menu', 'Pause menu: the feed']]},
    KeyP: {label: 'P', uses: [['foot', 'Phone (as D-pad →)'], ['vehicle', 'Phone (taxi job)']]},
    KeyA: {label: 'A', pad: 'leftStick', uses: [['foot', 'Walk left'], ['vehicle', 'Steer left'], ['air', 'Pedals / rudder left'], ['drone', 'Yaw left'], ['kayak', 'Turn left'], ['skijump', 'Balance, roll left']]},
    KeyS: {label: 'S', pad: 'leftStick', uses: [['foot', 'Walk back'], ['vehicle', 'Brake, reverse (as L2)'], ['board', 'Foot brake (as L2)'], ['air', 'Collective / throttle down · plane: brakes'], ['drone', 'Thrust down'], ['kayak', 'Back-paddle'], ['skydive', 'Lean back · canopy: flare'], ['skijump', 'In-run: crouch · in the air: lean back']]},
    KeyD: {label: 'D', pad: 'leftStick', uses: [['foot', 'Walk right'], ['vehicle', 'Steer right'], ['air', 'Pedals / rudder right'], ['drone', 'Yaw right'], ['kayak', 'Turn right'], ['skijump', 'Balance, roll right']]},
    KeyF: {label: 'F', pad: 'triangle'},
    KeyG: {label: 'G', uses: [['camera', 'Open the gallery (as □)']]},
    KeyH: {label: 'H', uses: [['vehicle', 'Police car: blue lights → siren → off (as L3)']]},
    ShiftLeft: {label: 'Shift', pad: 'l3', uses: [['foot', 'Hold to run, tap to keep running'], ['ski', 'Hold: tuck'], ['winter', 'Hold: tuck · toboggan: lie back'], ['skate', 'Hold: sprint'], ['air', 'Hold: look around'], ['drone', 'Hold: look around']]},
    KeyZ: {label: 'Z', uses: [['foot', 'Lie prone / stand up (as holding ○)']]},
    KeyX: {label: 'X', uses: [['look', 'The next section (as R1)'], ['magic', 'Cast the chosen power (as R1)'], ['prophunt', 'Hider: lock or free the turning (as R1)'], ['site', 'Excavator: right track forward (as R1)'], ['skijump', 'On the bar: a higher gate (as R1)'], ['winter', 'Cross-country: a right stride (as R1)']]},
    KeyC: {label: 'C', pad: 'circle'},
    KeyV: {label: 'V', pad: 'r3'},
    KeyB: {label: 'B', uses: [['foot', 'Badges and best scores (opens the pause menu)'], ['menu', 'Pause menu: badges']]},
    KeyN: {label: 'N', uses: [['foot', 'Friends (opens the pause menu)'], ['menu', 'Pause menu: friends']]},
    KeyI: {label: 'I', uses: [['foot', 'Show fps on / off (frames per second and ms a frame, top-right corner)'], ['menu', 'Show fps on / off (as Share in the pause menu)']]},
    KeyL: {label: 'L', uses: [['foot', 'My look (your clothes, skin tone, the first time your hair)'], ['menu', 'Pause menu: my look']]},
    KeyM: {label: 'M', pad: 'touchpad'},
    Space: {label: 'Space', pad: 'cross'},
    Enter: {label: 'Enter', uses: [['foot', 'Write a chat message (Enter sends, Esc cancels)'], ['weapons', 'Hostage rescue: begin, a new case']]},
    Delete: {label: 'Delete', uses: [['camera', 'Gallery: press twice to delete a photo'], ['map', 'Remove the waypoint'], ['menu', 'On-screen keyboard: delete']]},
    ArrowUp: {label: '↑', pad: 'up'}, ArrowDown: {label: '↓', pad: 'down'}, ArrowLeft: {label: '←', pad: 'left', uses: [['site', 'Arrow keys: the blade, bucket, body or boom (as the right stick)']]}, ArrowRight: {label: '→', pad: 'right'},
    MouseLeft: {label: 'left mouse', pad: 'r2', uses: [['look', 'Face picture: click a line (a file window opens only on a click) · face frame: drag the picture']]},
    MouseRight: {label: 'right mouse', pad: 'l2', uses: [['air', 'Hold: look around (not the brakes)']]},
    Wheel: {label: 'mouse wheel', uses: [['camera', 'Zoom (raised)'], ['look', 'Face frame: zoom'], ['weapons', 'Next weapon'], ['map', 'Zoom']]},
    MouseMove: {label: 'mouse', pad: 'rightStick', uses: [['air', 'Pitch and roll (mouse up = nose down)'], ['drone', 'Tilt (mouse up = nose down)'], ['map', 'Drag the map, click sets a waypoint']]}
  };
  // The "How to play" lists: sections, each [term, text]. Terms and texts use controller names (see game-keynames.js).
  const GUIDE = [
    {id: 'foot', title: 'On foot – the basics', items: [
      ['left stick · right stick', 'Move · look'],
      ['✕', 'Jump – tap for a small hop, hold for a high jump (about 1 m); you keep your speed in the air and steer a little · land on benches, crates, walls and car roofs (walk off the edge to drop down) · jump at a ledge up to chest height (1.6 m) and you pull yourself up · fences and railings up to about 1.2 m you jump over · shop counters, the water and high walls stay closed'],
      ['○ · hold ○ / Z', 'Crouch · lie prone (✕ stands you up)'],
      ['R2 / L3 / Shift', '[[Run: hold R2, or click L3 to keep running until you stop|Run: hold Shift, or tap it to keep running until you stop]]'],
      ['□', 'Use: doors, drinks, beds (sleep there: your spawn point), vehicles, games, people, the missions · at a tram, bus or metro stop: the timetable · at an open door: get on (get off when the doors open)'],
      ['△', 'Tap: the photo camera · hold: choose camera, binoculars or FPV drone (keep holding △, ←/→ to choose, let go to take it out)'],
      ['D-pad ↑', 'Check the time on your wristwatch'],
      ['D-pad ↓', 'Your bag: what you bought (↑↓ choose, ✕ use, ○ close)'],
      ['D-pad → / P', 'Phone: delivery and taxi jobs, the nearest e-scooter and city bike dock, your licences (and the drone test)'],
      ['Touchpad', 'Map · ✕ / click sets a waypoint (a purple pin shows the way until you are within 7 m) · □ / Delete removes it · [[left stick moves the map, right stick zooms|drag the map, the mouse wheel zooms]] · ○ closes'],
      ['[[Share|Enter or T]]', '[[Quick chat with the other players in your lobby|Write to the other players in your lobby (Y: quick chat)]]'],
      ['Options', 'Pause and settings · R1 / B there: badges, the photo hunt and your best scores · L1 / N: friends · R3 / O: the feed (posts and pictures for your friends)']]},
    {id: 'camera', title: 'Camera, binoculars and the FPV drone', items: [
      ['Camera', 'Tap △ to take it out (△ or ○ puts it away) · L2 raises it to your eyes · R2 takes a photo · □ / G: gallery (←/→ browse, ✕ / Delete twice deletes a photo, ○ closes) · zoom with [[D-pad ↑↓|↑↓, the mouse wheel or + −]] while it is raised · the right stick only looks, and you can walk'],
      ['Binoculars', 'Hold △, choose the binoculars, let go · L2 raises them · zoom 4–12× as with the camera'],
      ['FPV drone', 'Hold △ and pick the drone (it needs the drone certificate A1/A3: the free test is on the phone) · [[left stick ↑↓ thrust, ←→ yaw · right stick tilt (angle) or rates (acro)|W/S thrust, A/D yaw · mouse tilt (mouse up = nose down)]] – tilting costs height, so add thrust · L1 angle ↔ acro · ✕ reset after a crash · ○ pack away · R3 FPV ↔ view from behind the drone[[| · hold Shift to look around (behind the drone: to turn the camera)]]']]},
    {id: 'drive', title: 'Cars, motorcycles and police cars', items: [
      ['Motorcycle / car', '□ get on / in (□ again gets you off when nearly stopped) · R2 / W throttle · L2 / S brake / reverse · left stick ←→ steer · right stick look'],
      ['R3', 'In any vehicle (car, lorry, motorcycle, bike, e-scooter, excavator, kayak, drone, aircraft, as a passenger too): first person ↔ third person, the camera behind you and you in the seat · [[the right stick turns the camera round (the mouse only where the right stick works a tool)|the mouse turns the camera round]] · the view you choose stays for the next vehicle'],
      ['Drifting (cars)', 'Hold ✕ (handbrake) while you steer: the back slides out · throttle + steering into the turn hold the slide · let off or steer the other way to end it · strong cars slide in a hard turn at full throttle, and rain and snow make every car slide easier · a long drift pays a few kroner (🌀 on the speedometer)'],
      ['Police car', 'Police cars stand outside the police station and around the city: drive them with class B · L3 / H blue lights on → blue lights and siren → off (other players see and hear them)'],
      ['Passenger', 'Online: □ next to a vehicle someone is driving rides along (motorcycle, cars, helicopter, plane) · look around with the right stick · R3 first / third person · □ get out when stopped'],
      ['Taxi', 'On the phone (D-pad → / P) in a car as the driver: turn on taxi – see Jobs']]},
    {id: 'bikes', title: 'Bicycles, mopeds, city bikes, e-scooters and the pennyboard', items: [
      ['Bicycles and mopeds', 'Every bicycle and moped parked in the streets can be ridden: □ get on · bicycle: R2 / W pedal (about 25 km/h on the flat, faster downhill), no licence · moped: R2 / W throttle (45 km/h at most), needs class B · L2 / S brake · left stick ←→ steer · R3 first / third person · □ get off: it stays where you leave it (online too)'],
      ['Pink pennyboard', 'One lies by the street door of 17A and one at Schous plass: □ picks it up – it is yours and goes in your bag · bag (D-pad ↓) → use it: put it down and step on · R2 / W push (hold for a steady rhythm, about 18 km/h on the flat, faster downhill) · left stick ←→ lean to carve · L2 / S foot brake · ✕ ollie (over a kerb) · R3 first / third person · □ step off (it stays there; □ beside it steps on again) · hold □ step off and pick it up · a kerb or wall hit fast, or stairs, and you fall off · smooth on asphalt, slow on gravel and grass'],
      ['E-scooters', 'On the pavements around Torshov and Grünerløkka · □ unlock (10 kr + 3 kr a started minute) · R2 / W go (20 km/h at most), L2 / S brake, left stick ←→ steer · R3 first / third person · no passenger · □ get off: the ride ends and is paid; the scooter stays there, for everyone online'],
      ['City bikes', 'Oslo Bysykkel\'s real docks (🚲 on the map with the free bikes) · □ take a bike or e-bike (8 kr + 1 kr a minute after the first, e-bike 2 kr) · R2 / W pedal (harder uphill; the e-bike helps up to 25 km/h) · L2 / S brake · R3 first / third person · □ at any dock with a free slot returns it · elsewhere □ locks it and the trip goes on – return it within 15 minutes or pay 250 kr']]},
    {id: 'transit', title: 'Trams, buses and the metro', items: [
      ['Ruter', 'Ruter\'s real lines on a timetable (the map shows every line and stop) · □ at a stop: its timetable – where each line goes and when the next ones come (↑↓ shows a line\'s stops, ○ closes) · □ at an open door: get on (a ticket is 46 kr and lasts 60 minutes) · look around with the right stick · left stick: stand up and walk through the tram, bus or metro set (the gangways between the sections are open) · □ by a free seat: sit down · □ when the doors open at a stop: get off · the metro stations\' stairs go down from the T signs']]},
    {id: 'air', title: 'Helicopter and plane', items: [
      ['Helicopter', '[[Mode 2: left stick ↑↓ collective (centre = hover; tilting takes lift, so add collective to keep your height), ←→ pedals · right stick pitch and roll|Battlefield style: W/S collective (tilting takes lift, so add collective to keep your height), A/D pedals · mouse pitch and roll (mouse up = nose down) · hold Shift or the right mouse button to look around]] · R3 chase camera · □ get out after landing'],
      ['Plane', '[[Mode 2: left stick ↑↓ throttle (stays where you leave it), ←→ rudder and nose wheel · right stick pitch and roll (pull back to lift off at about 95 km/h)|W/S throttle (stays where you leave it), A/D rudder and nose wheel · mouse pitch and roll (mouse down pulls back: lift off at about 95 km/h) · hold Shift to look around]] · L2 / S brakes · R3 view'],
      ['Licences', 'PPL(A) for planes and PPL(H) for the helicopter at the flight school by the airstrip – see Licences']]},
    {id: 'skydive', title: 'Skydiving', items: [
      ['The plane', 'Jump flight from the airstrip every 8 minutes, or the Caravan (fly it yourself, or board and press △ for the game\'s pilot) · □ at the plane to board or get off'],
      ['In the air', 'You may jump at any height (below 300 m the parachute may not open in time; the green light on the jump run is the best moment): ✕ or □ go to the door, □ opens or closes the roll-up door, ✕ jumps, ○ back to your seat, the right stick looks out of the windows (in the Caravan\'s cockpit ✕: the game\'s pilot takes over and you go to the door)'],
      ['Freefall', 'left stick ↑ lean forward and track, left stick ↓ lean back and back-slide, left stick ←→ turn · tricks: □ front loop, ○ back loop, △ barrel roll · ✕ pull at about 1000 m · R3 outside view'],
      ['Canopy', 'left stick ←→ steer · left stick ↑ both front risers (dive) · L1 or R1 / E one front riser (diving turn) · left stick ↓ flare just before landing (stronger after a dive)'],
      ['Target', 'Land on the orange target 180 m down the airstrip (◎ on the map) for a badge']]},
    {id: 'kayak', title: 'Kayak on Akerselva', items: [
      ['Kayak', '□ at a kayak rack (Bjølsen, Sagene, Grünerløkka) · left stick ↑ paddle, R2 / Shift: sprint (hold while paddling), left stick ↓ back-paddle, left stick ←→ turn · right stick look around (behind: turn the camera) · R3 first / third person · □ get out on a bank when slow · the run ends at Vaterland, before the culvert']]},
    {id: 'skijump', title: 'Ski jumping in Holmenkollen', items: [
      ['Holmenkollbakken', 'The big ski jump (HS 134, K 120) up on Holmenkollen, north-west of the city (⛷ on the map) · walk into the ski museum at the foot of the tower: □ in the lobby takes the lift up to the viewing platform (□ there takes it down) · the stair beside the in-run goes up too · from the platform the stair goes down to the start house'],
      ['The start', '□ in the start house: race suit, helmet and skis, and you sit on the start bar · L1 / R1 (D-pad ←→) a lower or higher gate (lower = slower, more points) · the wind is shown · ✕ push off'],
      ['In-run and take-off', 'left stick ↓ crouch (faster, about 93 km/h at the table) · ←→ keep the balance · ✕ right at the edge of the table: jump (early or late costs metres; the bar turns green just before the edge)'],
      ['Flight', 'left stick ↑ lean forward, ↓ lean back (too far forward and you dive, too far back and you stall) · ←→ roll level against the gusts · hold R2 (or the right stick ↑) to open the V – it carries you much further'],
      ['Landing', 'Just before the snow: ✕ Telemark (best style marks) or □ two feet · too late, too hard or leaning and you fall · L2 / ○ brake in the out-run'],
      ['Points', '60 at the K line (red) and 1.8 a metre, five judges (the highest and the lowest are struck out), wind and gate points · the board shows your best and your top 10 and the longest jump today in your lobby · ✕ jump again · △ replay from the judges\' tower · ○ done · R3 camera: first person, chase, TV']]},
    {id: 'winter', title: 'Winter sports in the north: Tryvann, Korketrekkeren, ski rounds and biathlon', items: [
      ['When', 'Tryvann and Korketrekkeren have snow from November to March (or when you choose winter or Christmas in Conditions); in summer they are closed · the ski rounds and the biathlon are open all year: on roller skis in summer'],
      ['Tryvann winter park', 'Up by Tryvannstårnet (⛷ on the map) · □ at a lift\'s bottom or on the snow: ski hire and a day card (150 kr, every lift all day) · the chairlifts (Tryvann Ekspress, Wyller) carry you up sitting in a chair, the drag lifts pull you (hold ✕ faster, ○ let go) · the slopes have their real names and colours (green, blue, red, black): the one you are on is shown at the top · skiing as at Grefsenkleiva: left stick turn, R2 tuck, L2 brake, ✕ hop'],
      ['Korketrekkeren', 'The toboggan run from Frognerseteren down to Midtstuen, 2 km (🛷 on the map; line 1 goes to Frognerseteren) · □ at the hire: a toboggan for the day (80 kr) · ✕ push off: the clock starts · left stick lean into the bends: too fast and you slide out into the snow bank · L2 brake · R2 lie back (faster, less grip) · at the bottom: your time, your best and the best today in the lobby · ✕ line 1 back up, ○ get off'],
      ['Ski rounds', 'Lit ski tracks in Nordmarka (🎿 on the map): Frognerseteren – Tryvann (6 km) and the Holmenkollen lit track (2.3 km) · □ at the start: skis free, the clock starts with your first stroke · □ on a round\'s track: skis on for free skiing · L2 and R2 in turn (or L1 / R1): diagonal stride, best uphill · ✕: double poling, best on the flat · keep the rhythm: the bar at the top shows when the next stroke is best (green) · let go of the stick and the skis keep to the track · L3 tuck downhill · left stick ↓ snow-plough'],
      ['Biathlon', 'At Holmenkollen\'s ski stadium (🎯 on the map) · □ at the start: a sprint, 3 laps of 750 m with prone shooting after lap 1 and standing after lap 2 · at the range stop on a mat and press □: the sight · right stick (or left stick) aim, hold L2 to hold your breath (steadier, but not for long), R2 fire · your pulse from the skiing makes the rifle sway · each miss: one 150 m penalty loop on the oval beside the range · □ on any mat: shooting practice (△ prone / standing, ○ stop)']]},
    {id: 'ski', title: 'Skiing and slalom in Grefsenkleiva', items: [
      ['Grefsenkleiva', 'The ski centre on Grefsenkollen (🚩 on the map) has its own snow all year · □ on the snow puts on skis (free) · □ at the bottom of a lift takes the T-bar up (hold ✕ faster, ○ let go) · ○ standing still takes the skis off'],
      ['Skiing', 'left stick ←→ carve turns (easy at once) · hold R2 or L3 to tuck (faster) · L2 or left stick ↓ brake: slow it is a snow-plough, fast a hockey stop · left stick ↑ skate · ✕ hop · trees, pylons and huts make you fall · R3 chase camera ↔ first person'],
      ['Slalom', 'The start huts at the top of the pistes (□): a slalom on Grefsenkleiva (red and blue poles) and a giant slalom on Familieløypa (panels) · the clock starts at the start wand · pass every gate between its two poles; a missed gate is +5 s · two split times · the board shows your time, your best, your top 10, the best today in your lobby and the prize money · ✕ again · ○ ski on'],
      ['At night', 'The pistes are floodlit: ski any time']]},
    {id: 'site', title: 'Construction site and the excavator', items: [
      ['Construction site', 'North in Torshovdalen, through the gate: dozer, 30 t excavator, wheel loader, hauler, tipper truck, mobile crane and tower crane · □ climb in · R2 / W, L2 / S drive (excavator: tracks) · [[the right stick|the arrow keys]] work the blade, bucket, body or boom · mobile crane: L1 outriggers · cranes: ✕ hook or set down a load · R3 view: cab, outside, above the hook · □ get out'],
      ['Excavator', '[[L1 / L2 left track forward / back · R1 / R2 right track|Q / S left track forward / back · X / W right track forward / back]] · left stick: swing and stick · [[right stick|arrow keys]]: boom and bucket · R3 first / third person (the mouse turns the camera)']]},
    {id: 'weapons', title: 'Arsenalet, weapons and the missions', items: [
      ['Arsenalet', 'Beside Johan Svendsens gate (below Torshovparken, on the map): choose weapons and camouflage and start missions as a robber or as the police – the bank on Sandakerveien, the money transport, dealing · alone, or together: one of you starts a mission, the others in the lobby join it at the same board · a friend who is shot can be helped up (□)'],
      ['The arena', 'In the fenced arena above Arsenalet your weapons are live: shoot at the targets, or stand in the yellow ring to start a gun game, free for all or team deathmatch against bots and the others in your lobby (←→ game, ↑↓ bots, hold ✕ start)'],
      ['With a weapon', 'R2 fire · L2 aim · □ / R reload (□ uses things first) · △ next weapon[[| (the mouse wheel too)]]'],
      ['Hostage rescue', 'The red marker beside the entrance of number 17A: stand in the ring and press □ · [[left stick move (click L3 to run) · right stick look · L2 aim down sights · R2 fire|WASD move (Shift runs) · mouse look · right mouse aim down sights · left mouse fire]] · □ opens or closes the door in front, otherwise reloads[[| (R reloads too)]] · ✕ jump · ○ crouch[[, hold: lie prone| (Z: lie prone)]] · Options pause'],
      ['Timed run', 'Further south: from Ensjø T-bane to Rathkes gate – stand in the green ring and press □ · any way counts: run, ride or drive · □ in the green ring restarts']]},
    {id: 'paintball', title: 'Paintball', items: [
      ['Paintball', 'Walk into the lobby outside the course gate (the first one there is the admin) · ↑↓ team · admin: ←→ game, △ paint / reball, hold ✕ start · in a game: R2 fire, L2 aim, □ / R reload, hold △ leave']]},
    {id: 'prophunt', title: 'Prop hunt (hide and seek)', items: [
      ['Prop hunt', 'Stand in a purple ring (Haarklous plass, Olaf Ryes plass, the backyard of Rathkes gate 1) to join; the first one there is the admin: ←→ arena, ↑↓ rounds, hold ✕ start (alone: △ hunt or hide first, the game\'s players fill in) · hider: □ become the thing you look at, R1 lock or free its turning, D-pad ←/→ turn it, △ taunt · hunter: R2 shoot, L2 aim – a real thing costs you health · out: D-pad ←/→ watch someone else · hold △ leave']]},
    {id: 'throwing', title: 'Disc golf and petanque', items: [
      ['Disc golf / petanque', 'Disc golf in Torshovdalen and at Muselunden (alone or together with the others in your lobby), petanque in the park · □ at a tee or the petanque court · aim with the camera · hold R2, let go to throw (disc golf: left stick ←→ hyzer / anhyzer; petanque: hold L2 to shoot instead of point) · ○ quit'],
      ['Disc golf round', 'Walk to the next tee after each hole (□ takes you straight there); the minimap shows the course · online you play together with the others in your lobby – □ at a tee joins their round, you see their discs fly, and the shared scorecard shows who is away (throws next, nobody has to wait)']]},
    {id: 'minigolf', title: 'Minigolf', items: [
      ['Minigolf', 'The real courses: Torshov and Grünerløkka (18 holes, ticket at the kiosk), Jordal park (free) and Oslo Camping, the minigolf bar in Møllergata (ticket and drinks at the bar, 11 holes upstairs, 7 downstairs) · □ at a tee starts · aim with the right stick (the left stick fine-tunes) · hold R2 and let go to putt (the meter goes up and down) · L2 shows the whole lane · max 7 strokes a hole · walk to the next tee (□ takes you there) · ○ quit']]},
    {id: 'skate', title: 'Ice skating and ice hockey', items: [
      ['Where', 'Real rinks and ponds (⛸ ❄ 🏒 on the map): Spikersuppa, Frogner stadion, Voldsløkka, Jar, Tøyen, Storo, the bandy pitches; Frognerdammen, Smestaddammen, Holmendammen, Trollvann, Nydalsdammen and more · the sign at each hut says open or closed and why'],
      ['When', 'Made ice: November to March (and while snow lies) · ponds: only when it has been cold (the real weather: −4 °C or colder, or snow on the ground) · 0 to −4 °C: thin ice – keep away from the red flags'],
      ['Skating', '□ at the hut or the edge puts on skates (free) · left stick ↑ skate, ←→ turn · L3 sprint · L2 stop (fast: a hockey stop) · L1 backwards · ✕ jump · △ spin · hit the boards fast and you fall · ○ skates off · R3 camera'],
      ['Ice hockey', 'Frogner stadion, Voldsløkka and Jar have goals: □ by the rink takes a stick · skate onto the puck to carry it · hold R2, let go to shoot (full power lifts it) · □ a shoot-out: 5 pucks against the goalie · others with a stick on the same rink play with you (teams by lobby colour, first to 3)'],
      ['At night', 'The rinks are floodlit']]},
    {id: 'badminton', title: 'Badminton', items: [
      ['Halls', 'Grefsenhallen and Hovseterhallen (🏸 on the map): walk in, □ by a court takes a racket · against Ingrid (△ before the first point: Easy, Club player, Elite) or another player on the same court'],
      ['Play', 'R2 swing (timing!) and serve · when you hit: stick ↑ a clear, ↓ a drop, nothing a drive · L2 on a high shuttle: smash · ←→ aim · you run to the shuttle by yourself, the stick helps · first to 11 (two clear, 15 at most) · ○ quit']]},
    {id: 'tabletennis', title: 'Table tennis', items: [
      ['Table tennis', 'Schous plass, against Ola: R2 swing (early = cross-court, late = down the line) · aim with the camera · L2 smash · left stick ←→ move · R2 serves · first to 11 · ○ quit']]},
    {id: 'courts', title: 'Football and basketball', items: [
      ['Where', 'Real pitches and courts (⚽ 🏀 on the map): football at Haarklous plass, Muselunden, Dælenenga, Grünerhagen and Caltexløkka; basketball by Mailundveien, in Grünerhagen, at Jordal and by Caltexløkka'],
      ['Play', '□ on the field starts · run onto the ball and it is yours · hold □, then let go to shoot (football: the longer, the harder; with L2 held a chip · basketball: let go in the green) · ✕ pass · R2 run · first to 5 or the most in 3 minutes · alone you play against the clock (△ a new game); others on the same field play with you in two teams (red and blue) · ○ quit']]},
    {id: 'pubgames', title: 'Pub games and quiz night', items: [
      ['Where', 'Darts: Oche (three boards), Lincoln Sports Bar and Den Glade Munk · shuffleboard: Lincoln and Den Glade Munk · bowling: Billy Bob\'s in Torggata (two lanes) · quiz night: Lincoln and Den Glade Munk (🎯 🎳 ❓ on the map)'],
      ['Darts, bowling, shuffleboard', '□ at the board, lane or table · right stick aims · hold R2, let go in the green · bowling and shuffleboard: left stick ←→ where you stand; bowling: hold L2 as you let go for a hook · darts: 301, three darts a turn, exactly 0 wins · bowling: ten frames with strikes and spares · shuffleboard: four weights a round, first to 15 · players at the same table take turns · △ a new game · ○ leave'],
      ['Quiz night', 'A round every 4 minutes: □ by the screen joins · eight questions about Oslo and the game, 20 seconds each · D-pad ↑ → ↓ ←[[| or keys 1–4]] answers (the first answer counts) · everyone in the pub gets the same questions · 20 kr a right answer, 100 kr more for all eight']]},
    {id: 'climbing', title: 'Climbing gyms', items: [
      ['The gyms', 'Klatreverket Torshov at Myrens verksted (about 1 km west, by Akerselva; ropes, autobelays and bouldering), Klatreverket Løkka (Thorvald Meyers gate 9, the door is on the river side; bouldering), Vulkan klatresenter (Vulkan 13; ropes and three bouldering rooms), Klatreverket Løren (Kanonhallen; autobelays and bouldering islands, stairs up to the training walls on top) and Brak Buldring (Østerdalsgata 7A; bouldering on the 2nd and 3rd floors) – 🧗 on the map · pay the day ticket at the reception (□), one ticket per gym and day; the brattkort (Torshov or Vulkan) is good in every gym – shoes, harness and chalk are included'],
      ['Climbing', 'Look at a hold of a route and □ to start · [[hold L2 + R2 (or L1 + R1)|hold both mouse buttons (or Q + R)]] to grip; let go with one hand, look at the next hold and grip again · left stick moves your body (push up to stand tall) · ✕ jump for a far hold · □ chalk up, on lead: clip the next bolt and the anchor · ○ drop off / take, ○ again to be lowered'],
      ['Belaying Siri', 'With a brattkort, □ when you look at Siri · R2 takes in the rope as she climbs (keep the slack in the green) · L2 is your brake hand – hold it the moment she falls · at the top hold ✕ to lower her · ○ stop'],
      ['Hangboard and Moonwall', 'Hangboard: □, then hold [[L2 + R2|both mouse buttons]] to hang · Moonwall: □ at the control box chooses a problem and lights it up']]},
    {id: 'magic', title: 'Magic (Sopp-Sigvald)', items: [
      ['Magic', 'The mushroom wizard on the corner by Kniwi Storgata (🍄) teaches four powers, one for each mushroom hunt once enough of Storgata trusts you · R1 casts the chosen power, D-pad ← chooses[[|, keyboard 1–4 casts one directly]] · Svev (levitation): hold to float up to 3 m, let go to sink slowly · Glimt (blink): up to 8 m the way you look · Vindkast (gust): pushes a parked car, motorcycle or e-scooter and scares pigeons · Lyskule (light orb): on / off, lights the dark (the catacombs too) · the bar is your mana; powers work on foot, not in the mission, at paintball, in the timed run or in a vehicle']]},
    {id: 'money', title: 'Jobs, shops and money', items: [
      ['Odd jobs', 'Job boards round the city (posters, poster columns, park boards and screens; 📋 on the map) · □ at a board opens its list, ✕ takes a job and sets a waypoint to its sign, □ at the sign starts it · fifteen jobs: rat hunt with an air rifle (R2 shoot, L2 aim, □ reload) or a shovel (R2 swing, □ put the rat in the sack, bring it to the cargo bike), bottles, dog walking, papers, parking tickets, graffiti, flyers, Christmas trees, snow or leaves (hold R2), river rubbish by kayak, removal boxes, a lost cat, street music (✕ ○ □ △ in time), hot dogs (← lompe, → bread, □ ketchup, ○ mustard, △ onions, ✕ serve) · with a tool in your hands L3 runs · you are paid when the job ends'],
      ['Jobs', 'Phone (D-pad → / P) or the JOBB signs by Joker and Kiwi · Delivery: □ picks up the order at the café or shop, □ hands it over at the street door (the waypoint shows the way; faster = more money, late = much less) · Taxi: in a car as the driver, turn on taxi, stop beside the waiting passenger, drive them to their address – smooth and fast earns a tip; crashes, harsh braking, wrong turns and drinking cost it · a friend riding along gets half'],
      ['Driver jobs', 'From the job boards or the phone (D-pad → / P) · Bike courier: ride a bicycle or a moped (the parked ones are free), stop at the café and at the street door – no need to get off; fast = a tip · Taxi: sit in a taxi at the rank by Oslo S (Jernbanetorget), or turn on taxi in any car · Bus and tram: □ at the blue ring at a terminus (🚌 🚋 on the map) · R2 drive, L2 brake, stop at the stop, ✕ doors open (people get on and off), ✕ doors closed, go · △ the tram\'s bell or the bus\'s horn · keep the timetable: too early costs as much as too late · □ when stopped gets you out and ends the job'],
      ['Shops', 'Joker and Kiwi at their real places: □ takes an item, pay at the till, □ at the machine returns empty bottles (2 kr each) · D-pad ↓ opens your bag · money: missions, jobs, disc golf, petanque, bottle deposit, new badges'],
      ['Flats', 'Flats are for sale in the eight stairwells round Haarklous plass and in 50 real buildings round the city, most of them in central Oslo (the green TIL SALGS signs beside the doors; the green ⌂ on the map – point at it or put the cross on it for the price) · □ on a stairwell flat’s door opens it for a look · a city flat: go in at its street door, then □ on the lift or the stair door takes you up (and back down) · □ on the sign: buy it with the money you have earned (you need an account, pause menu → Account) · a bought flat is yours alone: your name is on the door, only you unlock it, and it is on your map · one flat each; □ on your sign sells it again for 80 % · □ on a sign → All flats for sale: pick one for a waypoint'],
      ['Firepit', 'In the park in front of the building: □ sit on a bench, R2 have a beer, □ at the woodpile throws a log on the fire'],
      ['Drinks', 'Beer and aquavit in the apartment: each beer or sip = 30 s drunk'],
      ['Stashes', 'Three hidden crates around the neighbourhood: □ snort a line or use the needle for a random 30-second boost – 3× running speed, 3× jump height or bullet time']]},
    {id: 'places', title: 'Places to visit', items: [
      ['Shops, cafés, pubs, churches', 'About 85 real places you can walk into (an icon for each kind on the map; ✓ once visited) · □ at the counter: order or pay · in grocery shops □ at a shelf takes it, pay at the till · □ at a table, stool or pew: sit down · pubs and Vinmonopolet follow the real alcohol rules and opening hours · what you buy to keep goes into your bag (D-pad ↓) · badges for 10, 30 and every place'],
      // (issue #262) the Christmas market
      ['Christmas', 'From 20 November (or My choice: Christmas): lights across Karl Johans gate, Bogstadveien, Hegdehaugsveien, Torggata, Thorvald Meyers gate and Markveien, lit Christmas trees on Universitetsplassen, Stortorvet, Youngstorget, Olaf Ryes plass and Birkelunden, and the Christmas market Jul i Vinterland at Spikersuppa (🎄 on the map, to 30 December): □ at the counter of a stall buys gløgg, a waffle, burnt almonds or gingerbread · the Ferris wheel · skate on the rink when there is ice'],
      ['Clothes shops and barbers', 'Eight clothes shops (cheap chain, sports, second-hand, street, one dear designer shop) and six barbers · in a clothes shop □ at a rail or the counter: ↑↓ choose, ←→ colour, L1 / R1 section, what you choose shows on you at once, ✕ buys it (or wears what is yours), ○ leaves and what you did not buy goes back · at a barber □ sits you in a free chair: you see yourself in the mirror; haircut, hair colour, beard, moustache or just a trim, ✕ pays and the barber cuts · R2 / L in the pause menu (or □ at your wardrobe at home): my look – put on what you own, choose your skin tone (and the first time your hair); others see your look'],
      ['Ball courts and pub games', 'Football pitches and basketball courts with a ball to play with (⚽ 🏀), and darts, bowling, shuffleboard and quiz night in real pubs (🎯 🎳 ❓) – see their own sections'],
      ['Face picture', 'Logged in: My look (R2 / L in the pause menu) → Face picture (L1 / R1 to the section) · click or tap "Choose a picture" (or take a photo on a phone) · [[left stick moves the picture, right stick ↑↓ or L2 / R2 zooms|drag the picture, the mouse wheel or + − zooms]], your eyes on the line · ✕ saves (others in your lobby see it; up to 5 new pictures a day) · "Remove my face picture" takes it off · "Show other players\' face pictures" on / off · pause menu → Multiplayer: hide or report one player\'s picture'],
      ['Beds', '□ beside a bed you may sleep in (your flat at 17A, a flat you own, Rathkes gate flat 501): sleep there – it is your spawn point: you start the game there and wake up there after being shot in a mission (🛏 on the map) · □ at the same bed again: start by the street door of 17A as before'],
      ['Tunnels under Oslo', 'The open hatch with a railing on the pavement outside the 7-Eleven in Storgata (⊙ on the map) leads down a steel stair into the service tunnels under the streets of the centre · the map is blank down here and draws the tunnels you see (north is up; green ↑ = a way out, its HUD line says which street you are under and which way you face) · L1 head torch · □ at a ladder: climb up to that hatch – after that □ on the hatch in the street takes you down again · □ turns valves and the break room\'s radio · twelve rubber ducks are hidden down there'],
      ['Police (Grønland)', 'Oslo politihus, Grønlandsleiret 44 (🚔 on the map): walk in through the glass doors, □ talk to the officer at the desk or take a queue ticket · behind the steel door: the glattceller – □ opens a cell door, □ on the hatch opens or closes it · Oslo fengsel (Botsen, 🔒) is behind the police station: □ opens the gates in the outer and inner wall, cross the yard to cell wing A, □ talk to the prison officer, □ open the cells'],
      ['Catacombs', 'Three stone mausoleums in Torshovdalen (☠ on the map: the petanque lawn, the west side and the big lawn) lead down long stairs to a large catacomb · torches light the bone galleries; in the dark quarry tunnels □ / L1 switches on your torch · underground the map shows only what you have seen there'],
      ['Construction City', 'The office building at Ulven (Standardveien 1, east of Økern): walk in through the glass hall, take the hall stair or a stair core in any wing, or stand in a lift and press □ (↑↓ choose a floor, ✕ / □ go, ○ close) · the garage P1 / P2 is under the building: drive in by the ramp at the west wing\'s end, or take one of the cars parked there'],
      ['Rathkes gate 1', '□ opens the iron gate under the “1” on Rathkes gate · the passage leads to the backyard · □ opens door 1C · up the stair to flat 501 on the 5th floor (□ opens its doors)'],
      ['Flat 501', '□ on the record player: put on a record, □ again: the next one (four records), then stop · □ on the sofa: sit down facing the TV – there □ turns the TV on, changes the channel (news, football, a nature film, the weather) and turns it off, hold □ mutes the TV (hold again: sound on; the picture keeps playing), ✕ stands you up · at the TV: □ the same, hold □ mute · □ on a chair: pick it up and carry it, □ puts it down in front of you, turned the way you face · hold □ on a chair: sit on it · □ on the lava lamp (on the wall system, beside the records on show): on / off · □ on the dehumidifier (on the washing machine in the bathroom): on / off – it hums all over the flat · all of it is shared online'],
      ['Kiwi Storgata', 'Kiwi Storgata 33 in the city centre (🛒 on the map), with a counter for coffee and hot dogs · the regulars outside (☺) ask for small favours: □ talks (Norwegian with English below), ↑↓ choose, ✕ answer, ○ leave · their tasks show at the top right and set the waypoint · □ on an empty bottle picks it up'],
      ['Oslo S', 'Jernbanetorget in front of Østbanehallen (🚉 on the map), with Tigeren, the bronze tiger · the man by the tiger asks for a few kroner: □ gives him 10 kr'],
      ['Deichman Grünerløkka', '□ on a real book: “The Inner Game of Tennis” on the sports shelf, Moby-Dick on the reading table (○ closes it) · don’t run or talk loudly on voice chat inside – the librarian will shush you'],
      ['Further south', 'The world goes on down Trondheimsveien to Gamle Oslo, Ensjø and Bjørvika – real streets, ground heights and buildings, the churches, MUNCH and the Opera\'s walkable roof']]},
    {id: 'settings', title: 'Conditions (season, weather, light), snow and the fps display', items: [
      // (issue #262: Conditions took over the Real light box)
      ['Conditions', 'On the start screen and in the pause menu (↑↓ to the line, ←→ changes it): Real conditions – the date, season, weather and light as in Oslo now (dark when it is dark in Oslo: lit windows, street lamps and your headlights light the way) · or My choice – the season (spring, summer, autumn, winter or Christmas), the weather (the real weather or your own) and the time of day (always day, the Oslo clock or an hour), remembered · each player chooses for themselves; with Real conditions everyone online sees the same'],
      ['Seasons', 'Spring: fresh green leaves and blossom · summer: full green · autumn: yellow, orange and red leaves, straw-coloured grass · winter: bare trees, dull grass and snow on the ground (spruces and pines stay green) · the days are as long as in Oslo on that date'],
      ['Northern lights', 'On rare clear, dark nights (more often in winter; the same nights for everyone with Real conditions): green curtains low over the northern sky – Grefsenkollen is a good place to watch · My choice: tick "Northern lights" to see them at night · a badge the first time you see them'],
      ['Snow on the ground', 'In the pause menu[[ (L2 changes it)|]]: none, when it snows (it lands while it snows and melts slowly when it is warm), or always · My choice: winter and Christmas have snow lying, the other seasons only when your weather is snow'],
      ['Show fps', 'Off at first · the box on the start screen or in the pause menu, [[Share in the pause menu|the I key]] switches it: a small “60 fps · 16.7 ms” in the top-right corner (frames per second, and the time of one frame) · remembered on this PC']]},
    {id: 'licences', title: 'Licences', items: [
      ['Licences', 'Driving a vehicle needs its licence (riding along does not): class B for cars and A for motorcycles at Soria Moria Trafikkskole on Vogts gate, class C (the tipper and parked lorries), the machine certificate (dozer, excavators, wheel loader, hauler) and the crane certificate at the site office by the construction site\'s north gate, PPL(A) (planes) and PPL(H) (the helicopter) at the flight school by the airstrip, the drone certificate A1/A3 on the phone (free) · bikes, e-scooters and the kayak need no licence'],
      ['The tests', '□ at the sign: five questions (↑↓ choose, ✕ answer, at most one wrong), then the practical test in the test vehicle: the rings in order (orange = next, green = stop or land there), keep the speed limit, do not crash, finish in time · a failed test says why; try again for the fee · phone (D-pad → / P) · Licences: the list, the way to each test place, stop a test']]},
    {id: 'online', title: 'Playing together, friends and badges', items: [
      ['Lobby', 'Up to twelve players per lobby – your lobby code is in the pause menu (△ there enters another code, □ goes back to your own lobby) · share the link to play together · voice chat in the pause menu'],
      ['Chat', '[[Share: quick chat (↑↓ choose, ✕ send, ○ close)|Enter or T: write a message (Enter sends, Esc cancels) · Y: quick chat]]'],
      ['Friends', 'L1 / N in the pause menu (N in the game too), with an account · add a friend by their player name (name#1234 when several players have that name; your own number is at the top of the list) – they accept or decline · see who is online and in which lobby · Join goes straight into a friend’s lobby, Invite asks them into yours (they get a message and press Options, then ✕) · “Friends can join my lobby” off = by invite only · ↑↓ choose, ←→ choose a button, ✕ do it, ○ back · on-screen keyboard: ✕ type, □ delete, △ send'],
      ['Feed', 'R3 / O in the pause menu (O in the game too), with an account: write posts and share pictures with your friends'],
      ['Badges and photo hunt', 'R1 / B in the pause menu: your badges, the photo hunt and your best scores · photo hunt: take a good photo of each known place (in the picture, big enough – go closer or zoom in: L2, then [[D-pad ↑|↑ or the mouse wheel]] – and nothing in the way) · every new badge pays some kroner'],
      ['Account', 'Optional (email and password, in the pause menu): logged in, your money, bag, photos, badges, best scores, licences and settings are saved to your account by themselves and are there on any PC; without an account they stay in this browser']]}
  ];
  return {KEYMAP, KEY_FOR, ALIAS, SITUATIONS, BUTTONS, KEYS, GUIDE};
});

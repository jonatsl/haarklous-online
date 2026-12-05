# Haarklous online

Haarklous online is a first-person open-world game that runs in your web browser. You explore a copy of the real Oslo, alone or with friends.

## What the project is

- The game starts at your apartment in Haarklous plass 17A, Torshov, Oslo.
- The streets, buildings and ground heights are real. They come from OpenStreetMap and Kartverket.
- The map reaches west to Bekkestua and Fornebu, north to Sognsvann and Tryvann, east to Linderud and Ekeberg, and out to Bygdøy and the islands in the fjord.
- You can walk, drive, ride, paddle, sail and fly. Thousands of parked cars, motorcycles, bikes and mopeds can be driven or ridden.
- Trams, buses and the metro run on Ruter's real lines, trains leave from Oslo S, and cars and people move on the main streets.
- There is a lot to do all over the city: jobs, shops, sports, minigames, races, museums, missions and games with friends. Your phone and the big map show where.
- Earn money and buy clothes, a dog, or a flat of your own to furnish.
- The music is a playlist of eleven soundtracks that follows the time, the weather and the place. Cars have a radio.
- Choose Real conditions and the game follows Oslo now: the real time, weather and season, with dark nights, Christmas lights and, on rare nights, the northern lights.
- Up to 12 players can play together in one lobby. With an optional account you keep your progress, add friends, share photos and put your own face on your player.
- The game is one HTML file. A Cloudflare server connects the players and keeps the optional accounts.

## Play

- Online: open https://haarklous-online.no.
- On this PC: double-click `PLAY-Controller-Windows.cmd`, or open `haarklous-game.html` in Chrome, Edge or Firefox.
- To play with friends, give them your lobby code from the pause menu.
- With an account you can add friends (pause menu → Friends, L1 or N). You see when they are online, and you can invite them to your lobby or join theirs.

## Controls

- Use a PS4 controller (USB or Bluetooth), or a keyboard and mouse.
- Move with the left stick or WASD. Look with the right stick or the mouse.
- Press ✕ or Space to jump. Hold it to jump higher. Jump at a ledge to climb up onto it.
- Press □ or E to use things (doors, vehicles, games, the record player and TV). Tap □ on a chair to carry it, hold □ to sit on it.
- In a vehicle, press R3 or V to change between first person and third person (the camera behind you).
- Press D-pad → or P to take out your phone (map, camera, jobs and more). Press the touchpad or M for the big map.
- Press Options or Esc to pause. The start and pause screens show all of the controls, with a picture of the controller and the keyboard (click a button to see what it does), and "I play with": the game then shows the buttons of your controller or your keyboard.

## For developers

- Edit the source files, then run `python build.py`. It writes `haarklous-game.html` and `cloud/public/index.html`.
- Run the tests with `node --test tests/*.cjs`.
- Put the new version online with `npx wrangler deploy` in `cloud/`.
- Technical notes are in `docs/HANDOFF.md`. All changes are recorded in `docs/DECISIONS.md`.

## Sources and licences

- Map data © OpenStreetMap contributors (ODbL).
- Height data © Kartverket (CC BY 4.0).
- Weather data © MET Norway (CC BY 4.0).
- City bike data © Oslo Bysykkel (NLOD 2.0).
- Aerial images (optional, online only): Esri World Imagery.
- 3D engine: Three.js (MIT).
- The file-by-file list of sources is in `docs/HANDOFF.md`.

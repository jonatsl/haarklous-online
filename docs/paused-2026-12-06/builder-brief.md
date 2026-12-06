# Builder brief — Haarklous online (shared by every builder in this run, 3 Dec 2026)

You build ONE feature of the web game in `C:\Users\Lenovo\Documents\haarklous-plass-ps-kontroller` (private GitHub repo `jonatsl/haarklous-online`, branch `main`) and hand it over as a pull request. A coordinator merges and deploys. Your task prompt names the issue(s), the worktree and the branch.

## Set up
- Never work in the main checkout and never touch another worktree. Make your own:
  `git -C C:/Users/Lenovo/Documents/haarklous-plass-ps-kontroller fetch origin` then
  `git -C C:/Users/Lenovo/Documents/haarklous-plass-ps-kontroller worktree add .claude/worktrees/<name> -b <branch> origin/main`
- Read `AGENTS.md`, then only the parts of `docs/HANDOFF.md` you need (it is very long: `grep -n "^###" docs/HANDOFF.md` and read by line range; "Architecture" is near line 448). Read the issue with `gh issue view <n>`.
- `docs/DECISIONS.md` and `docs/HANDOFF.md` have CRLF line endings (a Python replace with `\n` finds nothing; use `\r\n`).

## Rules of the project
- The owner's wishes in the issue are the spec. Where it is open, decide yourself, choose the fun and good-looking option, and write the choice in DECISIONS. Do not ask questions back unless you are truly blocked.
- Plain web style: three.js, no new libraries, no build step besides `python build.py` (it inlines every `<script src>` of `index.html` into `haarklous-game.html` and `cloud/public/index.html`; a new JS file needs a `<script>` line in `index.html`). One game file; it must stay under 25 MB, so keep data small (packed numbers, not verbose JSON).
- `game-main.js` is ONE big function: a second `function` with the same name silently replaces the first (`tests/main-names.test.cjs` guards it). Put new logic in its own module file (pure parts Node-testable, UMD like the others) and keep the wiring in game-main small.
- Performance: 20–30 fps or better on a normal laptop. Merge static geometry (`lib.mergeStatic`), instance repeated things, build things only when the player is near, add no always-on lights (the light count is fixed; see how other modules do it), no coplanar surfaces (they flicker).
- Controller (DualShock 4) is the main input; keyboard and mouse must work too. Every new control is shown in the in-game start / pause screens.
- Online: other players should see what you do where the issue says so. New fields ride in the player state `st` (older clients must ignore them); avoid Worker changes if you can; if you need one, say so clearly in the report. New vehicles get numbers after every older vehicle.
- Saved things use a versioned localStorage key, and go into the account progress (`game-progress.js`) where it fits.
- Map data comes from OpenStreetMap (Overpass) and Kartverket, fetched by a small tool in `tools/` that keeps its download in `assets/osm/` (see the existing tools). Use a generic User-Agent; put no personal data in requests.
- Reference photos / video frames from the owner are in the scratchpad folder named in your task. They are private: look at them, never commit them.
- Text for players and all docs / commits / PR text: very simple English, short bullet points.

## Docs (same PR)
- `docs/DECISIONS.md`: a new entry at the top (what, why, where, status, what was checked and what was not), and keep its feature list current.
- `docs/HANDOFF.md`: a short technical section at the top of CURRENT STATE (files, data formats, hooks in game-main, test handle, not done).
- `README.md`: only if the feature is worth one short bullet for players.
- `docs/UE5-PARITY.md`: no change needed.

## This PC is shared and short of memory
- Other Claude sessions and builders run here at the same time (often under 1 GB free RAM, CPU busy). The owner has said waiting is fine.
- One heavy command at a time. Before a heavy command check free memory (PowerShell: `(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB` = GB); under 0.7 GB: wait a minute and look again.
- While you work run only the test file(s) for your area: `node --test tests/<file>.test.cjs`. Run the whole suite `node --test tests/*.cjs` once at the end (it can take several minutes: run it with a long timeout or in the background).
- Bash commands over about 8,000 characters get cut: write scripts to files (your own folder under the scratchpad) and run those.
- Close what you open. Every browser window, headless Chrome, `wrangler dev`, `workerd`, `python -m http.server` you start must be closed by you when you are done with it (the owner asked for this). Kill only processes you started (by PID): never `taskkill /IM chrome.exe` or `node.exe`, other sessions use them.
- Do not use the built-in browser pane or the DevTools MCP browser. For a look at the game use the load-check tool below (its Chrome is closed automatically).

## Checking
- Build: `python build.py`.
- Load check (required before you report; Node tests do not catch start-up errors in game-main.js):
  `node "C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/tools/loadcheck.mjs" <worktree>/haarklous-game.html`
  It starts the game offline in a headless Chrome, fails on any page error, and closes Chrome. Options: `--shot out.png`, `--wait <s>`, `--size 1280x720`, `--run script.js` (JS run in the page after the start; top-level `await`; `haarklousGame` is the test handle; `await shot('C:/full/path.png')` takes a picture; move the player with `haarklousGame.place(...)` or the handle your module adds; `tests/browser-harness.js` shows how to fake a controller).
- Look at your own screenshots (Read tool) and fix what looks wrong: the owner cares how it looks. Keep 2–4 good screenshots in your scratch folder for the coordinator.
- Keep browser testing short and to the point; do not play whole sessions.

## Hand-over
1. Commit on your branch (simple message with bullet points). Do not commit `haarklous-game.html` changes by accident with broken content: it is a tracked build output, so rebuild it last and commit it.
2. `git fetch origin`, merge the newest `origin/main` into your branch, fix conflicts (docs: keep both entries, yours on top), rebuild, run the whole test suite and the load check again.
3. Push, open a pull request (not a draft) with `gh pr create`: title in simple words, body in bullets (what, how to try it in the game, what was checked / not checked), a line `Closes #<n>` per issue, and the last line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
4. Do NOT merge, do NOT deploy, do NOT close issues, do NOT remove your worktree.
5. Final report to the coordinator (short): PR link; what works; what is not done or not checked; the controls you added; screenshot paths; any Worker / data-tool / vehicle-number change; anything the coordinator must do. Be exact about what you really saw working and what you only believe.

## Added 3 Dec 2026 (afternoon)
- Commit AND push to your branch after every working step (the PC shut off once today; `git push -u origin <branch>` the first time). Do not wait long on background commands: run things in the foreground with a timeout where you can.
- State of `main` now: the map has the old square, the district patches, Grefsenkollen (`game-grefsen.js`), Holmenkollen (`game-skijump.js`, `ski-kit.js`), skiing (`game-ski.js`, `ski-slope.js`) and the west out to Bekkestua (`west-world.js`, built tile by tile when you come near). Vehicles: 12,598 (numbers must not move). Controls live in ONE table, `controls-data.js` ("How to add a control" in docs/HANDOFF.md); prompts go through the key-name helper so a keyboard player never sees "Square". Walk-in places: `game-places.js`. Real light / night: `game-light.js`, `night-lights.js`. Snow on the ground: the snow setting (`?snow=1`). Real weather: the Worker's `/weather`.
- Several builders work at the same time; your task prompt says who touches what. Merge `origin/main` often.

## Added 3 Dec 2026 (night): the big run (performance, more map, face upload, 50 ideas)
- Many builders work at the same time for many hours. Your task prompt says what you own. Check what already exists before you build (the game has a lot: `grep` the feature list at the top of `docs/DECISIONS.md` first); build only what is missing and say in the PR what was there already.
- The load-check tool now lets ONE game browser run at a time on this PC (a running game takes about 4 GB). When it prints "waiting: another builder is using the game browser", just wait; give your command a long timeout (10 minutes). Keep each browser run short (one script, under 2 minutes) so others get their turn. Never start Chrome any other way.
- Memory and speed are being fixed in issue #242 (the tab used 2.4 GB). Do not make it worse:
  - keep no build-time lists after a mesh is made (write into typed arrays; let temporary arrays go);
  - build your things only when the player is near, and dispose them (geometry, material, texture) when the player is far away;
  - few draw calls: merge still things (`lib.mergeStatic`), instance repeated things; only near things cast shadows;
  - textures small (512 or 1024 is enough for almost everything); draw a canvas texture once and free the canvas;
  - no always-on lights.
  In your report give draw calls and triangles at your place before / after (the `renderer.info` numbers over some frames).
- The game file is 15.9 MB and must stay under 25 MB with everything from this run in it. Your budget is in your task prompt (if none: under 150 KB of new data). Pack data as numbers, not words.
- New things to do should be findable: a marker on the big map with a legend line, and where it fits a job on the job boards (`oddjobs.js`) or a line in the things-to-do list.
- Online: what others should see rides in the player state (`st`), small. A feature that needs the server (the Worker in `cloud/src/`) says so in the PR in a "Server change" section with the exact new routes / tables; the Worker uses Durable Objects with their own SQLite (see `friends.js`, `homes.js`); no new secrets. Test Worker changes with `wrangler dev` as the memory note in HANDOFF says ("Testing accounts locally"), and close `wrangler dev` / `workerd` when done.
- Commit and push after every working step. If your turn is about to end without a pull request, push what you have and say exactly where you stopped.

## Added 4 Dec 2026 (02:30): what changed on main tonight, and how to wait
- Memory work is on main (issue #242). Use it, do not undo it:
  - `walk-collision.js` keeps static solids as packed numbers (`packSolids`); things that come and go still add / remove solid objects as before.
  - `texture-memory.js`: a canvas picture is let go once it is on the graphics card. If you draw on a canvas again later, look at how the module handles pictures that are redrawn.
  - Build lists must not stay alive: a long-lived closure made in the same function as a big build array keeps that array for the whole game (V8 shares one context). Set the lists to null / length 0 after the mesh is made.
  - Coming soon (PR #265): `lib.freeAfterUpload(mesh)` in `materials.js` for still meshes nobody reads again, and fewer draw calls / cached shadows (perf/draw-calls). Merge `origin/main` often to get them.
- The game browser is first come, first served. Run browser commands in the FOREGROUND with `timeout: 600000`; if it times out in the queue, run it again. Never sit waiting on a background command for more than a few minutes without doing other work: an agent that shows no activity for 10 minutes is stopped by a watchdog. Use waiting time for code, tests and docs.
- Sound: music and looping sounds are planned on the audio clock (issue #244). New sounds go through `game-audio.js` helpers (`bed(...)` for loops that are often silent, `kr(...)` for glides); do not time sound from the frame loop.
- An fps display exists (I key / "Show fps" box); use `haarklousGame` handles for numbers in tests.

## Added 4 Dec 2026 (05:30): what is on main now, and where builders collide
- On main and live since last night: all the memory / draw-call work (#265–#271: `lib.freeAfterUpload`, `lib.uploadStill`, `shadow-cache.js`, `scene-matrices.js`, `texture-memory.js` lets a canvas picture go only if it has a painter), the sound fix, face pictures (`game-face.js`, the Worker's `/api/face`), driver jobs (`driving-jobs.js`, `game-driving-jobs.js`; vehicles are now 12,606: new vehicles get numbers after 12,605, and the map builder is adding more, so say in your report which numbers you took). Coming in the next hours: courts / pub games / quiz (`pub-games.js`, `quiz-data.js`, PR #274), seasons + northern lights, the in-game phone with photo sharing, the map to the north and east.
- Files every builder touches, where merge conflicts happen: the ONE long script line in `index.html` (after a merge it must name every script exactly once: check the count, a doubled line doubles the game file), the top of `docs/DECISIONS.md` and `docs/HANDOFF.md` (keep both entries), `controls-data.js`, the map legend and markers in `game-main.js`, the things-to-do list, `oddjobs.js`, `README.md`. Keep your lines in these few and small; put everything else in your own files. `haarklous-game.html` conflicts every time: take either side and rebuild.
- The game browser queue is the slow part (often 4–6 waiting, 5–10 minutes each). Plan for 3–4 browser runs in total: write the code and Node tests first, then one script that checks and takes pictures of everything at once.
- If your turn is about to end while a command still runs in the background, do not end it: wait for the command in the foreground. A turn that ends without the final report leaves the coordinator with nothing.

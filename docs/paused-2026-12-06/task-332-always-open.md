# Builder: everything is always open (issue #332)

You build ONE change of the web game "Haarklous online" and hand it over as ONE pull request ("Closes #332"). The coordinator merges and deploys; you do not.

- Worktree (already made): `C:/Users/Lenovo/Documents/haarklous-plass-ps-kontroller/.claude/worktrees/always-open` (branch `feat/always-open`, from origin/main a0ae5f1). Work ONLY there.
- Issue: `gh issue view 332`
- Scratch folder: `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/queue/hours/`
- FIRST read all of the shared builder brief `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/BRIEF.md` (build, tests, the ONE shared game browser and its queue, docs, commits, hand-over), then `AGENTS.md`.

## The owner's words
"stop abiding the real times for when things are open. Let me buy stuff and do stuff whenever I want."

## Your job
1. **Find every gate.** Search the whole game (every module, the data files, and `cloud/src/` in case the server refuses something by the hour) for every place where the player is told no, a door is locked, a prompt is missing, a price or a choice is hidden, or a thing does not run because of the hour, the weekday, the date, a holiday, the season, the weather or the dark. Words to search: `open`, `closed`, `hours`, `opening`, `isOpen`, `closes`, `getHours`, `getDay`, `weekday`, `sunday`, `night`, `season`, `winter`, `after`, `until`, the Norwegian `stengt` / `åpent`, and every use of the game clock and the real clock. Shops, clothes shops, barbers, cafes, pubs and their closing time, the wine monopoly rule (no sale after a certain hour or on Sundays), kiosks, IKEA, museums, the phone's orders and deliveries, jobs and job boards, rides (metro, tram, bus, ferry, boat taxi: night gaps in the timetable), lifts, sports halls, the sauna, the pools, cinemas / concerts with fixed start times, markets on certain days, daily limits ("come back tomorrow"), cooldowns counted in real days. Write the list into your scratch folder: where (file, function), what it stops, what the player sees.
2. **Open everything.** One rule in one place (a small pure module or the existing hours module, Node-tested): places are always open; every caller goes through it. Buying and doing things works at any hour of any day. "Closed" notices, locked or dark doors because of the hour, and greyed-out choices go away. Staff and customers are inside at any hour where the place has them (an open shop with nobody behind the till looks closed). Opening hours may still be shown as a fact on a sign or in a place's info line (the real hours are a nice detail), but worded so nobody thinks they apply ("Real hours: 10–20 · always open in the game"), or removed where that reads oddly: your call, keep it simple.
3. **Things with a real reason** (not opening hours): list them and decide each one for "let me do stuff whenever I want":
   - needs the dark (the Akershus ghost walk "needs night", northern lights, the Grefsenkollen night view): let the player start it at any time; where the thing only makes sense in the dark, starting it makes it dark for its length (the game has a time-of-day setting: use it and put it back after), or offer it with one clear line "Starts at night: start now?".
   - needs snow or ice (skiing, the toboggan run, skating, the ski jump if it does): the same idea: startable at any time, the hill gets its snow for the run, or the prompt says how; do not leave a dead sign.
   - timetables with night gaps (metro, tram, ferry): they run round the clock, with the day's frequency.
   - daily limits and real-day cooldowns (the photo of the week, daily jobs, "come back tomorrow"): these are not opening hours; leave prizes and weekly things as they are, but a shop's stock or a job board must not send the player away for the day. List what you left and why.
   - the server (`cloud/src/`): if a rule there refuses by the hour, change it and say so clearly in your report (the coordinator deploys the Worker with the game).
   No new setting: the owner asked for always. (If one single switch falls out of your rule for free, leave it out anyway; simple is better.)
4. **Show it**: in the built game with real input at four set hours (03:00 at night, a Sunday morning, a weekday noon, 23:30) buy something in at least six different kinds of places and start at least six different activities that were refused before; the table before / after. Screenshots of two places that were closed and are open now (a night shop interior with staff).
5. Node tests: the one rule (always open), and a guard test that reads the source files and fails when a module compares the hour or weekday to refuse something without going through the rule (strict enough to catch a new shop with its own hours, without crying wolf; say what it checks).

## Notes
- Other builders work at the same time (one on jumping in `walk-collision.js`; later one at Holmenkollen and one on street lights). Keep your changes to the gates; do not restyle shops.
- Lights and the look of the city at night stay (windows lit, the sky dark): only the refusing goes. A shop interior at night should look open (lit).
- A sound tester may still hold the game browser for a while when you start: read the code and write the list and the Node tests first; the browser queue makes you wait by itself.
- The in-game start / pause screens and help texts: remove or reword every line that tells the player about opening hours. README: nothing. Docs in your pull request: a new top entry in `docs/DECISIONS.md` (CRLF) with the list of what was opened and what was left, a short section in `docs/HANDOFF.md` (the one rule, how a new place must use it).
- Commit and push work in progress after every working step. Commits: small, very simple English bullet points, each ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request body: short simple bullets, ending with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Do not end your turn while a command of yours is still running. Close every browser and helper you start (only your own process ids).

## Final report (to the coordinator)
The pull request number; the list of every gate found (where, what it stopped) and what happens now; the things with a real reason and what you decided for each; what you left closed or limited and why; the before / after table at the four hours; any server change; the tests; what you did NOT check; screenshot paths.

# Builder: make it clear where to go to ski jump at Holmenkollen (issue #329)

You build ONE change of the web game "Haarklous online" and hand it over as ONE pull request ("Closes #329"). The coordinator merges and deploys; you do not.

- Worktree: make it yourself as the shared brief says: `.claude/worktrees/skijump-way`, branch `fix/skijump-way`, from `origin/main` (fetch first).
- Issue: `gh issue view 329`
- Scratch folder: `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/queue/skijump/`
- FIRST read all of the shared builder brief `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/BRIEF.md` (build, tests, the ONE shared game browser and its queue, docs, commits, hand-over), then `AGENTS.md`, then the Holmenkollen parts of `docs/HANDOFF.md` (search "Holmenkollen", "skijump", issue #193).

## The owner's words
"I couldn't find where to ski jump at holmenkollen two days ago. Make it more clear where to go. I tried to take the elevator up but that was wrong."

The game's own help says the lift IS the way: "walk into the ski museum at the foot of the tower: □ in the lobby takes the lift up ... in the start house: sit on the bar". So the owner either took a lift that is not that one, or took the right lift and then did not find the start bar (the lift also goes to the viewing platform), or the lift did not do what the text says. You find out which, by playing.

## Your job
1. **Play it as the owner did, before you read the ski jump code**: in the built game with real input (scripted DualShock 4 and keyboard through the load-check tool), arrive at Holmenkollen the ways a player does (walking / driving up the road, by metro to Holmenkollen station if the game has it, from the map marker ⛷) and try to get onto the start bar using only what the screen shows. Take a screenshot at every step where a player must decide (the arrival, each door, each lift and its choices, each floor the lift stops at, the way from the lift to the start house, the bar). Write down every place where the way is unclear or wrong: no sign, a prompt that does not say where it leads, a lift choice with an unclear name, a floor where nothing tells you this is not the place, the start house not visible or its door not marked, a prompt that shows only from one side or at a short distance, other lifts or doors nearby that look like the way (the hotel, the chapel, the stands, the judges' tower), a marker on the map at the wrong spot, the season (does it work in summer?), the hour (another builder is making everything always open: do not add hour gates).
2. **Then read the code** (`game-skijump.js`, `ski-kit.js`, `holmenkollen-model.js`, the `skijump` entries in `controls-data.js`, `skijump.poi`) and explain each finding.
3. **Make the way clear**, so a player who has never been there gets from the road to the bar without the help text:
   - at the foot: a clear sign and a marker that can be seen from the road and the car park ("Ski jump: this way", an arrow, the ⛷ sign on the right door), and signs at the wrong doors / lifts nearby that point to the right one;
   - the map: the ⛷ marker on the door a player must walk into, with a line of text ("Ski jumping: the lift in the ski museum");
   - the lift: its choices say what they are for, with ski jumping first: "⛷ Ski jump: to the start bar" / "Viewing platform" / "Down"; choosing the ski jump takes the player to the start house itself, facing the bar, not to a floor from where the way must be found;
   - at the top: the bar is marked (a glowing spot or sign), the prompt "□ Sit on the bar: start a jump" shows from a fair distance and from every side, and if a player goes to the viewing platform or a wrong floor a short line says where the jump is;
   - a short-cut where it is natural: from the out-run / the stands after a jump "jump again" already exists; also let a player who walks to the bottom of the landing hill or the stands see where the way up starts;
   - the first-time notice when a player comes near Holmenkollen: one line, "Ski jumping: take the lift in the ski museum (⛷)".
   Keep the real look of Holmenkollen; signs in the game's style (other places have signs: look how they are made), merged static geometry, no coplanar surfaces, no new always-on lights.
4. **Show it**: play the whole way again from the road to a finished jump with real input, with the same screenshots as before, and say for each earlier finding what the player sees now. Have one "fresh eyes" check: write down only what the screen shows at each step and whether it names the next step.
5. Node tests where logic is pure (the lift's choices and their order, the marker's position at the door, the hint by place).

## Notes
- Other builders work at the same time: one on walking collision / jumping (`walk-collision.js`), one on opening hours (it removes hour gates in every module, also here if there are any: keep your changes away from hour checks), one on street lights (`surroundings.js`, `night-lights.js`), and one on the sound engine. Merge `origin/main` before hand-over (never rebase).
- Keep keyboard / mouse and controller working; update the `skijump` texts in `controls-data.js` and the guide section so they match what you built.
- Docs in your pull request: a new top entry in `docs/DECISIONS.md` (CRLF), the Holmenkollen part of `docs/HANDOFF.md`. README: nothing.
- Commit and push work in progress after every working step. Commits: small, very simple English bullet points, each ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request body: short simple bullets, ending with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Do not end your turn while a command of yours is still running. Close every browser and helper you start (only your own process ids).

## Final report (to the coordinator)
The pull request number; what you found when playing it as the owner (which lift is "wrong", where the way broke), with screenshot paths of before; what you changed; the same walk after, with screenshot paths (the coordinator sends two or three to the owner: choose the clearest: the foot with the sign, the lift's choices, the bar); what you did NOT check.

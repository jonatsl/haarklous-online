# Builder: jumping over low things (issue #331)

You build ONE fix of the web game "Haarklous online" and hand it over as ONE pull request ("Closes #331"). The coordinator merges and deploys; you do not.

- Worktree (already made): `C:/Users/Lenovo/Documents/haarklous-plass-ps-kontroller/.claude/worktrees/jump` (branch `fix/jump-over-low-things`, from origin/main a0ae5f1). Work ONLY there.
- Issue: `gh issue view 331`
- Scratch folder: `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/queue/jump/`
- FIRST read all of the shared builder brief `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/BRIEF.md` (build, tests, the ONE shared game browser and its queue, docs, commits, hand-over), then `AGENTS.md`.

## The owner's words
"jumping still doesn't work as good. I very often can't jump over things I actually jump higher than."

"Still": jumping was worked on before (search `docs/DECISIONS.md` and `docs/HANDOFF.md` for "jump" and read what was done and why; do not undo it, find what it missed).

## Your job
1. **Find the cause, as a player first.** In the built game, with real input (scripted DualShock 4 and keyboard through the load-check tool), measure the jump: the height the feet reach standing, walking and running, and how far a running jump carries. Then try to jump over a list of real things in the open world, at least twenty of different kinds and from different modules: a kerb, a low wall, a park bench, a fence, a railing, a hedge, a bollard, a bin, a parked car's bonnet, a bike, a planter, a low sign, a table outside a cafe, a step, a construction barrier, a boat's side, things in the districts and in the west (not only at the start square). For each: its real height in the model, what the collision data says about it (is there a height at all, or is it a wall without a top?), and what happened (passed, stopped in the air, stopped at the foot, landed on top, slid off). Write the table.
2. **Read the code**: how walking collision works (`walk-collision.js` and the callers in `game-main.js`: obstacles, `staticObstacles`, floors / `walkFloors`, the solids that modules give), which obstacle kinds carry a top height and which are endless walls, how the jump (`player.jumpY`, `player.air`) is compared with them, and where each module's obstacles come from (many modules push boxes with no height). The likely causes: obstacles without a height that are treated as walls of any height; a height that is the model's top (a lamp on a wall, a tree's crown) instead of the part you meet; the check using the feet's height at the wrong moment (the edge of the box is met while rising); the body's radius being stopped by the box's side although the feet are above it; landing on top not allowed, so the player is pushed back; a different rule while running.
3. **Fix the cause**, in the collision module (pure, Node-tested), not thing by thing: a thing whose top is lower than the feet lets the player over; the player can land and stand on a thing that is wide enough (and walk off it); a thing higher than the jump still stops; things with no height in the data get a sensible height by their kind where the data can tell (a kerb, a fence, a bench, a car), and stay walls where they are walls (buildings, rooms). Do not let the player through walls, into buildings, out of rooms or under the ground: the "do not walk through walls" tests must still pass, and add new tests for the cases you found (a jump over a low box, landing on it, a high wall still stops, a running jump over a fence, a thing without a height of a known kind).
4. **Show it**: the same table after the fix, with real input in the built game. Say plainly which things still stop a jump and why (higher than the jump, or a wall on purpose).
5. A jump that feels good: if your measuring shows the jump itself is odd (the rise or fall is jerky, the jump is lost when the button is pressed just before landing or just after walking off an edge), you may add the usual small helps (a short "coyote time", a jump press remembered for a moment), but only if they are small and tested. Do not change how high the jump is unless it is clearly wrong; say what you found.

## Notes
- Other builders work at the same time (one on opening hours in the shops and places; later one at Holmenkollen and one on street lights). You own `walk-collision.js` and the jump in `game-main.js`. Keep changes in other modules small (a height on an obstacle).
- Vehicles and other modes (bike, board, ski) are not part of this; the jump on foot is.
- A sound tester may still hold the game browser for a while when you start: read the code and write the Node tests first; the browser queue makes you wait by itself.
- Keep keyboard / mouse and controller working. Docs in your pull request: a new top entry in `docs/DECISIONS.md` (CRLF), a short section in `docs/HANDOFF.md`. README: nothing.
- Commit and push work in progress after every working step. Commits: small, very simple English bullet points, each ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request body: short simple bullets, ending with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Do not end your turn while a command of yours is still running. Close every browser and helper you start (only your own process ids).

## Final report (to the coordinator)
The pull request number; the cause(s) in plain words; the before / after table of things jumped; what still stops a jump and why; the tests added; what you did NOT check; screenshot paths if any.

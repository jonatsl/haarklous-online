# Builder: street lights that float in the street (issue #330)

You build ONE fix of the web game "Haarklous online" and hand it over as ONE pull request ("Closes #330"). The coordinator merges and deploys; you do not.

- Worktree: make it yourself as the shared brief says: `.claude/worktrees/street-lights`, branch `fix/street-lights`, from `origin/main` (fetch first).
- Issue: `gh issue view 330`
- Scratch folder: `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/queue/lights/`
- FIRST read all of the shared builder brief `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/BRIEF.md` (build, tests, the ONE shared game browser and its queue, docs, commits, hand-over), then `AGENTS.md`.

## The owner's words
"there are street lights just floating in the street, which is just strange."

The owner did not say where or whether it was day or night. So you find them. There may be more than one kind; find all and show them.

## Your job
1. **Find them, by looking.** Street lights are made in several places (`surroundings.js`, `night-lights.js`, `game-traffic.js`, `traffic.js`, `game-helipads.js`, the districts, `west-world.js`, the Grefsenkollen view's "night lights that follow the streets", lamp posts of parks and squares, wire-hung lamps over streets). Candidates for what the owner saw, check every one:
   - a lamp head, a glow or a light point above a street with nothing that holds it (no post, no arm, no wire): for example night lights placed along the streets' centre lines for the far view, which a player then meets at street level; a post that was removed (a street cut through a building, a merged or skipped mesh) while its lamp or glow stayed; a wire-hung lamp without its wire;
   - a lamp post that stands IN the roadway (on the centre line, in a lane, in a crossing, on tram tracks) instead of on the pavement;
   - a lamp post or lamp that does not touch the ground (above it on a slope, on a bridge, at a ramp, where the ground was changed later: Holmenkollen, Grefsenkollen, the west, the fjord fill) or is sunk into it;
   - a lamp that is seen from far but whose post is only built when near (so it floats until you come close), or the other way round.
   Write a scan (a script run in the built game through the load-check tool, and / or a Node script on the data) that lists every street light the game makes with its position, what holds it, the ground height under it, and whether its foot is in a roadway; count each kind of fault per area (the old square, each district, the west, Fornebu, Holmenkollen, Grefsenkollen, the far parts). Then LOOK: screenshots at street level by day and by night of at least three places per kind of fault, from a walking player's eye height and from a car. Send the coordinator the clearest picture of each kind as soon as you have them (a message with the paths), so the owner can say "yes, that is it", and go on without waiting for an answer.
2. **Fix the cause, not single lamps.** After your change every street light in the game is one of: a post that stands on the ground beside the roadway (on the pavement or the verge, at the roadway's edge where there is no pavement) with its lamp on it; or a lamp that hangs from a wire between two fixings (house walls or posts) as Oslo's wire-hung lamps do, with the wire drawn; or a lamp on a building's wall. Lights that only exist for the far view (the night view from Grefsenkollen and the like) must not be met as floating points by a player in the street: either they sit exactly where the real post's lamp is, or they are hidden when the player is near and the real lamps take over. No lamp in a lane, on tram tracks or in a crossing. Lamps follow the ground on slopes and bridges.
3. Keep: the fixed count of real lights (lamps glow by material / sprites, not by new light sources; see how `night-lights.js` does it), static geometry merged (`lib.mergeStatic`) or instanced, no coplanar surfaces, the frame rate (count draw calls and triangles before and after in the same three places), and the vehicle numbers 0 to 15,299 (parked vehicles must not move because a post moved; if a post now stands where a vehicle parks, move the post).
4. **Show it**: the scan after the fix (each fault kind at 0, or the rest listed with a reason), the same screenshots after, by day and by night. A Node test that fails when a street light is made in a roadway or without something that holds it (run on the real data for the old square and at least two districts, as far as it can be done in Node), and say what it checks.

## Notes
- Other builders work at the same time: one on walking collision / jumping (`walk-collision.js`; lamp posts are obstacles: if you move posts, their obstacles move with them), one on opening hours, one at Holmenkollen (signs at the ski jump: keep away from `game-skijump.js`), one on the sound engine. Merge `origin/main` before hand-over (never rebase).
- Docs in your pull request: a new top entry in `docs/DECISIONS.md` (CRLF), a short section in `docs/HANDOFF.md` (where street lights are made, the rule, the scan). README: nothing.
- Commit and push work in progress after every working step. Commits: small, very simple English bullet points, each ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request body: short simple bullets, ending with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Do not end your turn while a command of yours is still running. Close every browser and helper you start (only your own process ids).

## Final report (to the coordinator)
The pull request number; each kind of floating light found (what it was, where, how many, why it floated), with before screenshot paths; what you changed; the scan before and after; after screenshots (day and night); draw calls / triangles before and after; what you did NOT check.

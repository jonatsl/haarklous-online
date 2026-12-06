# Sound work, 5 Dec 2026: three builders at the same time

The owner wrote, word for word: "Make sure sound works fine and doesn't jitter or lag or cut out. If you haven't already checked that out/fixed it. Improve game sounds. Make different soundtracks"

Earlier the owner wrote about the sound: "Now, it sometimes often lags/jitters and it disappears completely for longer periods often. It needs to be continuous and can not cut out." That was fixed in two rounds (issue #244: PR #268 "Continuous sound", PR #287 "Sound load"), measured only, never heard by a person. Since then about thirty pull requests added features (fjord, Fornebu, story, taxi, IKEA, district games, phone ...), some with their own sounds.

Three builders work at once, each in an own worktree, each with ONE pull request:
- **A, "continuous sound"**: measures the current game for gaps, jitter and cut-outs, finds and fixes every cause, and makes the sound engine safe against them.
- **B, "better game sounds"**: makes the game's sound effects and ambience sound better.
- **C, "soundtracks"**: composes different soundtracks and the way to choose between them.

## Read first (all of it)
- The shared builder brief: `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/BRIEF.md` (build, tests, the ONE shared game browser and its queue, docs, commits, hand-over).
- `AGENTS.md`, and in `docs/HANDOFF.md`: "Where things stand", "How a pull request is shipped", and the three sound sections: "Sound load: finished sounds off the output (issue #244, round 2)", "Continuous sound (issue #244)", "Steadier sound (issue #150)", plus the lines on `game-music.js` and `game-audio.js`. The "How to measure the sound" part is REQUIRED reading for everyone: sound is measured on the real output, silent inside the page, never with `--mute-audio`.
- The earlier sound builder's scripts (reuse them): `C:/Users/Lenovo/AppData/Local/Temp/claude/21bab41aa6147089/7d62d07a-aee0-408e-b2a2-49cc220736a5/scratchpad/sound/` (`realcheck.mjs`, `common.js`, scenarios `city.js`, `west`, `long`, `probe-load`, `probe-gc`, `rsum.py`, the `cap-*.json` results as the old numbers).
- The memory notes in `C:/Users/Lenovo/.claude/projects/C--Users-Lenovo-Documents-haarklous-plass-ps-kontroller/memory/`.

## Who owns what (so three pull requests can merge)
- **A owns the engine**: in `game-audio.js` the context, wake / restart / device change, `voice()` / `play()` / `commit()` / `release()`, beds (`bed`, `glide`, `tendBeds`), buses, the master chain; in `game-music.js` the clock (`due`, the timers, `tick`), the kit's plumbing (`send`, `sweep`, wiring of lanes), and any rendering-ahead. A may also touch any other module's sound code to make it follow the rules (disconnect when ended, beds off when silent).
- **B owns the recipes**: what each sound effect and ambience sounds like (the functions in `game-audio.js` that build a sound: oscillators, noise, filters, envelopes, levels), new sound effects, where sounds are triggered in the game modules, positions (pan, distance). B does NOT change the engine plumbing; if B needs something from the engine (a new bus, a limiter, a helper), B adds it as a small separate function and tells the coordinator, who tells A.
- **C owns the compositions and the choosing**: the new tracks go in a NEW file (for example `music-tracks.js`, loaded after `game-music.js`) through a small registration hook in `game-music.js` (`GameMusic.addTrack(...)` or the like, a few lines), new instruments in the kit only as added functions, and the choosing (settings, pause menu, phone, car) in the game modules. C does NOT change the clock or the kit's plumbing.
- `game-main.js`, `index.html`, `docs/*`: everybody touches them; keep changes small and in separate places. Whoever merges later merges `origin/main` first (never rebase, never force-push) and resolves it. Docs entries: your own new top entry in `docs/DECISIONS.md` (CRLF line endings), a line under "In pull requests (not merged yet)"; leave HANDOFF's "Open" line for the coordinator.

## The rules every sound must follow (from #244; A enforces, B and C obey)
- A one-shot sound disconnects itself when it has ended (go through `voice()` / `play()` / `commit()`, or the music kit's `send(node, bus, wet, end)`); never leave a finished node connected to the output.
- A forever-looping sound is a bed: it is disconnected while silent.
- AudioParams that glide all the time are `k-rate` (`kr()`), except audio-rate modulation and one-shot envelopes.
- No sound files: everything is synthesised (the game is one file, 21,160 KB of 25 MB). No sample packs, no recordings.
- No copies: every tune is original; do not imitate a specific existing song, artist recording or game soundtrack.
- The sound thread's load is the budget: measure `renderCapacity` and underruns (see HANDOFF) before and after your change, in the same scenario, and give the numbers. Your change must not raise the load in a way that risks underruns; if it would, make it cheaper.
- Nothing new at start: build sounds and tracks when first needed.

## Measuring and listening without ears
Nobody here can hear. Use numbers and pictures instead, and say plainly what they can and cannot prove:
- Gaps and load on the real output: `audioContext.playbackStats` (underruns), DevTools `WebAudio.getRealtimeData` (`renderCapacity`, callback interval), `ctx.currentTime` against the wall clock, `haarklousGame.music.stats`, live node counts.
- What a sound IS: render it with an `OfflineAudioContext` (`GameMusic.renderOffline` exists for tracks; do the same for effects) and look at the result: peak and RMS level, clipping (samples at ±1), DC offset, a spectrogram picture (write a small script that draws one to a PNG), length, the loop seam (the last and first 50 ms joined: a jump is a click). Compare before and after as pictures and numbers.
- Write WAV files of the before and after (16-bit, mono or stereo, short) into your scratch folder: the owner CAN listen. Name them clearly; the coordinator sends them on.

## Hand-over
As in BRIEF.md: `git fetch origin`, merge `origin/main` if it moved, no doubled `let` / `const` in game-main.js, `python build.py`, the whole Node suite (914 on main now), ONE load check of the FINAL merged build. Do not merge the pull request, do not deploy. Do not end your turn while a command of yours is still running. Close every browser and helper you start, your `tail -f` watchers too (only your own process ids; other sessions share this PC).

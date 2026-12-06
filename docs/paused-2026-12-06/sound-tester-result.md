# Tester T: the sound of the live game, measured (5 Dec 2026, evening)

Build under test: `T/live/live.html`, downloaded once from https://haarklous-online.no/ at 21:16, sha256 `6d5d2e845ef81551dec2fd5e06ba67e5aedf60f7f6196c23d6ac27c206a6e135` (21,930,994 bytes). Opened from disk (`file://…?server=ws://127.0.0.1:9`): single player, no account, no lobby.

Written as the work goes on. Newest state of each part is in its own section; the list of faults is at the end.

## How it was measured (and what the tools can and cannot show)

- Browser: the shared game browser (headless Chrome 158, real graphics card, the PC's REAL sound output), started by `T/tools/drv.mjs` (my copy of builder A's `rc2.mjs`; it takes the shared lock and gives it back). Silent inside the page: everything that goes to the speakers passes one gain of 0.0001 first. Never `--mute-audio`.
- **The page keeps its real `requestAnimationFrame`** (builder A's driver replaced it with a 33 ms timer). So frames are drawn as a player's browser draws them (about 22 to 40 a second here, 3 to 6 in the PC's slow moments).
- Input: a pretend DualShock 4 (`navigator.getGamepads` gives a scripted pad: there is no other way without a real one) and real key presses and mouse clicks (DevTools `Input.*`, trusted events).
- **The recording of the real output**: `MediaRecorder` with `audio/webm;codecs=pcm` on a `MediaStreamAudioDestinationNode` fed by the node that feeds the speakers (the engine's limiter, found when it connects to the destination) or by the music's own output. It is lossless 32-bit float at 48 kHz and is written off the page's thread, so a page that stands still loses nothing. Channel 0 = the sound as mono, channel 1 = a time code (one sample at every whole second of the sound clock), so every recorded sample has its time on the sound clock and a lost sample would show.
- **Tool check** (`out/tt-*`, a small page with planted faults at known times): the recording came back complete (744,000 frames, every second exactly 48,000 samples, no recorder gap); the analysis (`T/tools/ana.py`) found the planted 30 ms hole (at 7.011 s, planted at 7.000 + the limiter's 6 ms look-ahead), the planted single-sample click of 0.3 (9.006 s), the 30 ms soft hole (13.011 s) and a click in the right channel only (14.006 s, at half size because the recording is mono). A planted level dip of 6 dB for 0.2 s is NOT reported by the hole finder (by design: music does that all the time); dips are looked for against a reference instead.
- **What a recording inside the page cannot show:** an underrun happens after the page's sound graph, on the way to the sound card. The graph's own output has no hole then. So underruns are counted from the browser's own numbers (`AudioContext.playbackStats`, DevTools `WebAudio.getRealtimeData`), and holes / clicks from the recording. Neither is a microphone or an ear.
- A tool fault found on the way: builder A's count of "sources started late" (and mine at first) hooked `AudioScheduledSourceNode.prototype.start`, which an `AudioBufferSourceNode` does not use (it has its own `start`). So A's `late` / `starts` numbers only counted oscillators, never the music's pieces or noise players. Fixed in `T/tools/lib.js`.
- The one request that leaves this PC: `GET https://haarklous-online.no/weather` (the game file opened from disk asks the live site for MET Norway's weather: by design, `game-weather.js`). Read only, no account, no lobby. The lobby socket goes to `ws://127.0.0.1:9` (nothing there).

## First look (probe, 21:26, 60 s)

- The PC's slow moments are frequent tonight: in one minute "% Processor Performance" fell from about 121 to 11-12 three times (21:27:12-19, 21:27:35-39, 21:27:51-56).
- In those seconds the sound thread's load (`renderCapacity`) rose from 0.02-0.06 to 0.21-0.37 on foot, and to **0.40, 0.63, 0.85, 0.94, 0.65, 0.83 sitting in a car that stood still with the engine running** (third stretch). No underrun was counted yet. Builder A's highest number in the long session was 0.23.
- Frames fell to 3-4 a second in the same seconds (22-40 otherwise); a 150 ms button press can be missed by the game then (the test now holds a press for two drawn frames).

## More first looks (21:32 to 21:40): the weak point is real

- Probe p2 (about 2 min): 5 underruns (0.051 s of sound): 1 while the game loaded, 4 sitting in a car while the CPU was at 11 % speed (load 0.94 to 0.99).
- **Run dbg2 (21:38), driving at 10 to 12 m/s: the CPU fell to 11 % speed for about 9 s (21:38:40 to 21:38:48). Load 0.98, the sound thread at 116 % of a core, 52 underruns, 0.558 s of sound lost in those 9 s.** "Sound quality: Automatic" did NOT switch to Light in that time (`light: false` at the end). Normal driving in the same run: load 0.04 to 0.16. Seen in the browser (`playbackStats`, DevTools load, the thread log `out/dbg2-thr.txt`).

## Long session L1 (21:42 to 21:59, 1,000 s = 16.7 min; too short: a second, longer one follows as L2)

What was played, with real input (pretend DualShock 4 and real keys; nothing was teleported except the three places marked):

- Walked 652 m on foot in 359 s, 723 footsteps played (grass 376, gravel 104, asphalt 311, sand 9 in the whole session with the short walks to cars): stick walk 35 s, run with L3 and jumps 30 s (98 m), W key 25 s, night rain walk 50 s, day run 30 s, strolls. 20 jumps.
- Drove 3,030 m in 401 s in two cars (got in and out with square both times), top 22.1 m/s (80 km/h), along the game's traffic lanes with R2 / L2 / stick; 25 hit sounds (`carHit`), 3 `crash`, 15 horns, 25 times backed out when stuck, 3 passes. The car stood stuck for about 55 s of that (two legs with 0 to 3 m).
- Radio: 3 station changes with d-pad left (Neon 108 -> Torshov Lo-fi -> Fjord og Fjell -> Radio off), then on again. **D-pad up (next tune) was pressed twice while the radio was off, so "next tune in a car" was not tested here** (it is in L2).
- On foot: R3, V key, R3 (next tune), the phone (P key, Music app, "Next tune" with down + Space: tune changed 4.2 s after).
- Tram: waited 51 s at Olaf Ryes plass (set there by the test), got on with the game's own prompt, rode 226 m.
- Night rain (set through the game's Conditions: set-up) walk and drive, then a clear day; pause menu 10 s (Esc).
- **Four tunes ended by themselves and the next began** (no button within 22 s): "morning" -> "rain" on foot at 142 s; "nightdrive" -> "chip" on the car radio at 518 s; "jazzhop" -> "night" on foot at 664 s; "jazzhop" -> "morning" on foot at 948 s.
- Set up by the test, not played: the licences (a new player has no driving licence), the place next to the car (walked the last metres), the tram stop, the weather and hour.

| | L1 (live build, real play) | Builder A, joined game (figure stood still, drive teleported) |
|---|---|---|
| Length | 1,000 s | 1,098 s |
| Underruns in the session (`playbackStats`) | **0** | 0 |
| Underruns while the game loaded | 0 | 0 |
| Sound clock behind the wall clock at the end | 0.034 s (from -0.007 to 0.038 during the run) | 0.03 s |
| Context state | running all the time, no change | - |
| Load (DevTools `renderCapacity`), whole run: average / 95 % under / highest | 0.058 / 0.121 / 0.556 | - |
| Load standing at the start (25 s; 4 of them with the CPU slow) | 0.118 average, 0.56 highest | 0.03 / 0.05 |
| Load on foot, CPU normal (498 s) | 0.039 / highest 0.49 | 0.05 / 0.23 (stood still) |
| Load driving, CPU normal (375 s) | 0.080 / 95 % under 0.135 / highest 0.217 | 0.08 / 0.23 |
| Load tram | 0.039 / 0.20 | 0.03 / 0.11 |
| Load night rain on foot / driving | 0.040 / 0.10 and 0.079 / 0.17 | 0.03 / 0.06 |
| Load pause menu | 0.033 / 0.05 | 0.03 / 0.06 |
| Sound thread, share of one core: average / 95 % under / highest | 4.9 % / 11 % / 60 % | 2.9 % / 11 % / 15 % |
| Callback interval | 21.33 ms all the time (highest 21.36) | - |
| Seconds with the CPU under half speed | 10 s in 2 stretches, both in the first 35 s (standing, then first steps) | none |
| Load in those slow seconds | 0.30 average, 0.56 highest; no underrun | - |
| Holes at the real output (under -60 dB, or 20 dB under both sides, 15 ms or longer) | **0 in 1,000.1 s** (quietest second -43.1 dB) | 0 |
| Recording complete? | yes: every second exactly 48,000 samples, 0 recorder gaps, 0 failed chunks, time code right all the way | - |
| Music bars late or skipped (`music.stats`) | 0 skipped, 0 s lost, 0 live, 0 fixes | 0 |
| Music pieces made / from the kept ones | 175 / 15 (187 put on the clock; 74 MB kept) | 171 / 26 |
| A piece was made in: average / slowest | 1.5 s / 9.3 s (the slowest in the first 80 s, CPU slow) | 1.2 s / 3.6 s |
| How far ahead a piece is put on the clock | median 17.5 s, least 0.050 s (the first piece of a newly chosen tune, 15 times), none late | - |
| Watchdog (`audio.stats`) | 0 wakes, 0 restarts, 0 reopens, 0 levels put back, 0 told, 0 voices stolen, Light never | - |
| Sound sources started | 4,040; 27 of them 11 to 19 ms after their planned time (one-shot effects, 2 s noise buffers and oscillators; they start at once) | (A's count missed buffer sources) |
| Sources alive at once | 13 average, 28 highest | - |
| Sound nodes alive (DevTools) | 712 average, 472 median, 2,799 highest (after footsteps and rain; falls back) | - |
| Page stalls over 150 ms / over 700 ms / longest | 79 / 5 / 1.13 s | - |
| Frames a second | 34.7 average (13 at the start while the city loads) | timer, not real frames |
| Renderer memory: start / average / highest / end | 1,728 / 1,601 / 2,032 / 1,620 MB (highest 2 s after the start; per minute 1.41 to 1.88 GB; four clean-ups of about 300 MB) | 2,036 average / 3,456 MB highest |
| JS heap | 400 MB at the start, 440 at the end, 583 highest | - |

Jumps and clicks in the real output (L1):

- 258 places where one sample step is over 30 times the sound's own steps just before OR just after. Every one of them sits inside a noise-like sound (11 to 62 large steps within 1.5 ms: crash, hit, drum, footstep). **No lone step (a real click: 1 to 3 large steps alone in smooth sound) was found in 1,000 s.** The largest steps (0.26 of full scale) are the crash sounds at 436, 465, 744 and 760 s.
- The music alone (after its compressor): the same; the flagged places are drum hits (the level rises 10 to 20 dB at each and stays up).

The music at a change of tune (L1, the music's own output):

- Tunes that ended by themselves: the old tune's tail rings out, the level is under -50 dB for at most 0.4 s, the new tune is named 1.6 s after the old one is gone and sounds about 2.4 s after. Longest true silence 0.38 s. That is the planned breath between two tunes, not a hole.
- "nightdrive" -> "chip" on the radio (518 s): the music is quiet (-42 to -51 dB, against -32 dB before and after) for about 7.5 s: nightdrive's last 2 s and chip's first 3.4 s. In the car the engine covers it (output -34 dB all through). To check against the tunes themselves (is it written that way?): see the tune check below.
- Radio off (308 to 378 s): the music's output is fully silent for 51 s, as asked. Station changes: no silence over 0.01 s (the tuning noise fills it).
- The funk tune (196 to 256 s) and nightdrive have short silent rests every bar (15 to 135 ms, every 2.35 s / 2.22 s): written rests, the same every bar.

What L1 does not show: the PC was at full speed for all but 10 s, and never slow while driving. So L1 says the sound is continuous when the PC is fast. The slow-PC case is dbg2 above and the runs below.

## The tunes themselves (run X1, 22:26): rests and quiet starts are written, not faults

Each tune rendered in one go by the game's own `GameMusic.renderOffline` (files `out/X1-tune-*.f32`):

- "chip" starts quietly: its first 3.4 s are 16 dB under what follows. "nightdrive" ends quietly (its last 4.5 s are 10 to 15 dB down) and starts quietly (8.5 s). So the 7.5 quiet seconds at "nightdrive" -> "chip" in L1 are how the two tunes are written.
- "funk" has silent rests in every bar (160, 110, 60 ms); "jazzhop" has gaps of -50 dB every 2.8 s. The same as heard in L1.
- Tune lengths: chip 137 s, nightdrive 142 s, funk 141 s, jazzhop 134 s, morning 146 s, rain 145 s, night 144 s.

## The joins between the music's pieces (run J1, 22:00 to 22:25; main, funk, folk; 190 s each, standing in bed at the start)

How: one tune chosen with the game's own Soundtrack choice (`soundtrack.setPick`, what the pause menu's list calls). Recorded at three places: the music before its compressor, after it, and the real output. Every piece was copied the moment the game put it on the clock (its samples and its start time). Afterwards the same bars were rendered again in one go without joins (the game's own `GameMusic.renderBars` and the game's own echo hall, in long chunks with a 10 s run-in), and with `GameMusic.renderOffline`.

The script hung at its very end (my recorder was stopped twice; fixed in `lib.js`); all files were on disk and the result was taken out of the page through a second DevTools client (`T/tools/rescue.mjs`). Nothing of the measurement was lost.

| | main ("Løkka Morning") | funk | folk ("Seterdans") |
|---|---|---|---|
| Piece length (bars / seconds), tail | 2 bars = 6.67 s, tail 5 s | 3 bars = 7.06 s, tail 5 s | 5 bars = 7.14 s, tail 7 s |
| Joins inside the recording | 28 | 26 | 26 |
| Pieces started late / bars skipped / seconds lost | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| Pieces made new / taken from the kept ones | 16 / 14 | 18 / 10 | 19 / 10 |
| **A. What played against the sum of the copied pieces at their start times** (difference, RMS; the music is at -29 dB) | -93.2 dB, largest 0.0004 | -92.7 dB, largest 0.0005 | -91.2 dB, largest 0.0003 |
| The same, only within 0.25 s of a join | -93.2 dB | -91.5 dB | -90.9 dB |
| **B. Sum of the pieces against the one-go render**: largest level difference in 0.1 s windows from 0.3 s before to 1.2 s after: at joins / at bar lines inside a piece (median, highest) | 0.06, 0.16 dB / 0.04, 0.30 dB | 0.57, 2.39 dB / 0.60, 2.46 dB | **2.46, 5.12 dB / 0.88, 6.62 dB** |
| Deepest dip of the played music under the one-go render (0.1 s windows): at joins / other bar lines | -0.08 / -0.11 dB | -0.96 / -2.46 dB | -2.46 / -3.30 dB |
| Difference signal within 0.25 s (RMS): at joins / other bar lines (median) | -56.6 / -58.3 dB | -26.1 / -27.2 dB | -25.6 / -25.5 dB |
| Largest step of the difference within 10 ms: at joins / other bar lines (highest) | 0.063 / 0.062 | 0.037 / 0.028 | 0.004 / 0.038 |
| **C. Holes** in the three recordings (186 s each) | 0 | only the tune's written rests (20 a recording, every bar, also inside pieces) | 0 |
| Lone steps (clicks) within 30 ms of a join that the one-go render does not have | 0 | 0 | 0 (see below) |
| Underruns during the hold | 0 | 0 | 0 |
| D. `renderOffline` against the music's own output, level shape (36 s, 5 joins): at joins / elsewhere (spread, sd) | 1.9 / 1.1 dB | 3.4 / 2.8 dB | 2.3 / 2.0 dB |

What this says:

- **The pieces are put on the clock exactly.** What plays is the sum of the pieces to within 0.0005 of full scale, at the joins as anywhere. No piece came late, no bar was skipped.
- **main and funk: a join cannot be told from any other bar line.** No dip, no doubled note, no cut tail, no click. (In funk the drums are noise and differ between any two renders; the joins are no different from the other bar lines.)
- **folk: no dip, no click, no cut tail, but a small bump.** Listing every bar line (`out/J1-joins2.json`, and the list in the run notes): the played music is 2 to 6.6 dB louder than the one-go render in one 0.1 s window, 0.2 to 0.5 s after the bar line, at the bar lines where the drone is renewed (every 4 bars) AND the old and the new drone note sit in two different pieces; where both sit in the same piece (bars 24, 44, 64, 84, 4) the difference is under 1 dB. So two drone notes that overlap across a join add up differently than inside one render. Read in code, not proven: the instruments set their pitch "once per 128 samples" (`osc()` in `game-music.js`, k-rate), so a note's first samples run at the wrong pitch and its phase depends on where the note falls in the render; the side test in run U1 measures this. A player would hear at most a slightly uneven drone for half a second; it is not a drop-out.
- The lone steps the click test finds at 10 of 26 folk joins are the first note of the bar (a stamp that starts with a kink): the same samples are in the one-go render (seen sample by sample at 486.038 s and 536.038 s).
- D is a rough check only (`renderOffline` has its own random hall and its compressor starts fresh): no join stands out.
- Not checked: joins while the PC is slow (a piece took up to 11.9 s to make in this run and still came in time), and joins of tunes other than these three.

A cost seen in this run: making the reference renders showed how heavy the offline rendering is: 44 s of funk took 43.5 s to render (`renderOffline`), 44 s of main 19.5 s.

## Sound that stops and stays stopped (run ST1, 22:27 to 22:31, standing on foot)

| Case | What happened (seen in the browser) | Builder A's "after" |
|---|---|---|
| `suspend()` from outside | running again after 0.08 s (1 wake counted by the watchdog), 1 underrun (0.011 s); the player is told nothing | 0.1 s |
| The level on the way out left at 0 | sound back after 0.63 s; the recording of the real output shows a 0.545 s hole; `levels` 1 | 0.4 to 0.8 s |
| The music's level left at 0 | music back after 0.79 s (hole in the music's output 0.78 s); `fixes` 1. **The level is put back in one step: a click of 0.05 of full scale in the music and in the output** (the only lone step found in any recording tonight) | within 0.4 s |
| Tab hidden for 60 s (another tab opened in front; `document.hidden` true for 65 s) | the sound went on all the time (level at the output and of the music every 5 s: never silent), 1 frame drawn, 10 pieces made, 0 skipped, clock drift 0.00 s; back: nothing to wait for | (A: window minimised 8 s) |
| Page frozen for 20 s (`Page.setWebLifecycleState`) | the sound's clock stood still for the 20 s (20.5 s behind the wall clock after), sound and music back at once on waking, 0 bars lost | the same (8 s) |

- The browser's own underrun count (`playbackStats`) did not move on while the tab was hidden (its `totalDuration` is 65 s short), so underruns in hidden time cannot be seen this way. DevTools' load in that time: 0.026 average, 0.052 highest.
- The player was told nothing in any of these cases (nothing lasted long enough for the 10 s message).

## The PC getting slow while driving (run S1, 22:35 to 22:40, in a car all the time; 12 logical cores)

Each case was held while the test drove (or tried to). Underruns from the browser's own `playbackStats`; music from `music.stats`; holes from the lossless recordings of the music alone and of the real output. All seen in the browser.

| Case | Underruns (count / seconds) | Music late (skips / seconds lost) | Load (DevTools) avg / highest | Frames a second | Metres driven | Auto went Light? |
|---|---|---|---|---|---|---|
| **Driving, nothing done, 30 s: the PC itself went slow** (CPU speed 11 to 12 % from 22:35:26 for 8 s, again 4 s at 22:35:44) | **45 / 0.522 s, all within 4 s** (22:35:27 to :30; car at 0.6 to 3.6 m/s) | **1 / 5.72 s** | 0.34 / 0.99 | 14.1 | 52 | **yes**, 1 s after the first underruns (22:35:28); no underrun after 22:35:30 although the CPU stayed slow; back to Full 52 s later |
| DevTools CPU x6, 25 s | 0 | 0 | 0.05 / 0.12 | 5 | 0 (the car stood) | no |
| DevTools CPU x20, 25 s (took 46 s of wall clock) | 0 | **1 / 2.44 s** | 0.05 / 0.10 | 0.8 | 0 (stood) | no |
| Page stands still 9 s | 0 | 0 | 0.04 / 0.06 | 0.1 | 0 | no |
| Page stands still 14 s | 0 | 0 | 0.07 / 0.09 | 0.1 | 48 | no |
| 12 busy processes (one a core), 20 s | 0 | 0 | 0.21 / 0.56 | 10.6 | 112 | no |
| 24 busy processes, 20 s | 0 | 0 | 0.20 / 0.47 | 7.5 | 65 | no |
| Driving between the cases (5 times, 12 to 20 s) | 0 | 0 | 0.06 to 0.08 / 0.14 | 37 to 44 | 1, 1, 21, 175, 150, 0 | no |

Whole run: 45 underruns / 0.522 s; music 2 skips / 8.16 s lost; 60 pieces made, slowest 10.7 s; sound clock 0.29 s behind the wall clock at the end; context always running; `stolen` 0; page stalls 286 over 150 ms, 9 over 1 s, longest 14.07 s (made on purpose); renderer memory 1,938 MB at the start, highest 2,361, 1,541 at the end (one clean-up of 871 MB).

What the recordings show:

- **Real output: 0 holes in 313 s**, also in the 4 s with the 45 underruns. (An underrun is the sound card getting nothing for about 11 ms each; the recording inside the browser cannot contain it, it only shows in the browser's count. Nobody here can hear how it sounded: 45 gaps of about 11 ms in 4 s is what a person calls crackling / stutter.)
- **Music alone: a silence of 4.86 s (ctx 29.11 to 33.97, under -67 dB) right after getting into the car.** What happened, from the copied pieces: the car radio started "nightdrive" with a first piece of one bar (2.2 s) put on the clock 0.05 s ahead. The second piece should have started 2.22 s later and was not ready: it was put on the clock 5.72 s late (the PC was at 11 % speed just then, a piece took up to 8.2 s to make). The first piece's echo rang out and then the music was silent until the late piece started. The engine and the city went on, so the real output has no hole.
- **Music alone: a silence of 1.04 s at ctx 146.5 in the x20 case.** With the page 20 times slower each piece took 8.5 to 10.7 s to make; the lead of the pieces shrank from 17.4 s to 8.6, 5.3, 1.7 s and then one piece came 2.44 s late.
- The many short "dips" the hole finder lists in the music are the tunes' written rests (every bar), as in run X1.
- Largest jumps in the output: 0.23 of full scale at ctx 218.0 to 218.5 during the 14 s stand-still, all inside a crash + horn (noise; jump against both sides 5 to 14, not a lone step).

What this says:

- **Only the PC's own slow stretch starved the sound thread.** DevTools throttling slows the page thread only (the load of the sound thread stayed 0.05) and busy other processes were scheduled around it (load up to 0.56, no underrun).
- **"Automatic" did its job this time** (Light 1 s after the first underruns, underruns stopped while the CPU was still slow: load 0.51 to 0.70 in Light against 0.98 to 0.99 before). In the earlier run dbg2 (21:3x, the same kind of stretch, 9 s) it did NOT switch and 52 underruns / 0.558 s came. So the switch comes after the crackle has begun, and not always.
- **A new tune is the weak moment of the music**: its second piece has only one bar (2.2 to 3.3 s) to be made in. On a slow stretch that is not enough: 5.7 s of music missing.
- A page that stands still (9 s, 14 s) costs nothing: the pieces already on the clock play on.
- Not repeated: the car stood still in the x6 and x20 cases and in two of the "between" cases (0 to 1 m), so those cases were "engine running, standing", not driving. The slow-stretch case cannot be made on purpose; it came by itself in 3 of tonight's runs (p2, dbg2, S1).

## The untouched page (runs U1 22:41 and U2 22:47; Chrome started WITHOUT the "sound allowed" switch, game begun with no click and no key)

| | U1 | U2 |
|---|---|---|
| Sound at the start | context `suspended`, nothing touched (`userActivation` false) | the same |
| What the player is told | after about 3 s: "The browser has paused the sound. Click the game or press a key to start it again." (`told` 1) | the same |
| Moving the (pretend) controller stick for 3 s | still suspended after 12 s | still suspended |
| **Shift key alone** | not running after 8 s (U1 used Shift as its "one key") | not running after 5 s, `userActivation` still false |
| A letter key (W) | not tried | **running after 0.65 s, sound and music at the output after 0.81 s** |
| A click | running after 1.17 s, music after 2.19 s; 2 underruns (0.018 s) in the first second | not needed |
| Music | 0 skips, 0 s lost | 0 skips, 0 s lost |

- The message is right and the sound comes back within a second of a real key or click. Builder A's numbers (0.66 s running, 0.77 s music after a click) hold.
- **Small fault: "press a key" is not true for Shift, Ctrl or Alt alone** (the browser does not count them as a touch). Shift is the game's run key. A player who only holds Shift, or who only uses the controller, stays without sound; the message stays up, so they are told.
- Not checked: a real controller button (the browser counts a real gamepad button as a touch in some versions; the pretend controller here cannot show that).

### Side test in the same page: where a note's pitch starts (seen in the browser, offline render, Chrome 158)

A 100 Hz sine whose pitch is set at its start time with `setValueAtTime` (as the game's `osc()` does), started 16 samples before a 128-sample border: its first 16 samples run at 440 Hz (the oscillator's default), then at 100 Hz. The same with the pitch "once per 128 samples" (k-rate, as the game sets it) and with the normal setting (a-rate). Started exactly on a border: right from the first sample. Started 100 samples before a border: 100 samples at 440 Hz.

- So every note of the music starts with up to 2.7 ms of 440 Hz, and how long depends on where its start falls in the 128-sample grid. That shifts the note's phase by a different amount in every render.
- This fits the folk finding above: the old and the new drone note overlap; in two different pieces their phases stand differently to each other than in one render, so they add to a different level (the 2 to 6.6 dB bump). It is a conclusion, not proven sample by sample for the drone.
- It is not a click (the level is still near zero in a note's first 2.7 ms where the note has an attack). Whether it can be heard: numbers cannot say.

## The pieces as a player meets them (run P1, 22:50 to 22:58, 466 s; run B1, 23:00 to 23:03, for the catacomb and the tunnels)

Whole run P1: 0 underruns in the session (1 of 0.010 s while the game loaded), music 0 skips / 0 s lost / 116 pieces, load 0.057 average / 0.465 highest, context always running. The PC went slow 5 times in the first 80 s (19 s in all, CPU speed down to 14 %): load 0.28 average / 0.47 highest there, on foot, no underrun. Renderer memory 1,840 MB at the start, 2,649 highest, 2,334 at the end. All seen in the browser.

How the settings were changed: the pause menu was opened with a real Escape key; the "Sound meter" box was clicked; the drop-down lists ("Sound quality", "Soundtrack") had their value set and their own `change` event fired (a real mouse on a drop-down list is not possible in this browser). Into and out of the car: with the square button.

### "Sound meter" against DevTools

The meter's box showed: "sound running · load 2 % / gaps 1 (0.0 s) · repairs 0 / music late 0 · full" (standing, walking, rain), "load 5 %" (driving, Automatic), "load 6 % ... light" (driving, Light), "load 7 % ... full" (driving, Full). "gaps 1 (0.0 s)" is the one underrun from the loading, the same as the browser's own count (1 / 0.010 s).

Once a second, the meter's load beside DevTools' own load of the same second:

| Part | Seconds | DevTools load avg / p95 / highest | Meter's load avg / highest | Meter / DevTools |
|---|---|---|---|---|
| Standing (PC slow for 8 s in it) | 19 | 0.115 / 0.345 / 0.346 | 0.118 / 0.281 | 1.03 |
| Walking (PC slow for 5 s in it) | 27 | 0.119 / 0.376 / 0.465 | 0.115 / 0.372 | 0.97 |
| Walking in rain | 30 | 0.034 / 0.053 / 0.067 | 0.025 / 0.040 | 0.72 |
| Driving, Automatic | 36 | 0.075 / 0.142 / 0.201 | 0.062 / 0.082 | 0.82 |
| Driving, Light | 37 | 0.042 / 0.059 / 0.108 | 0.061 / 0.085 | 1.45 |
| Walking, Light | 28 | 0.031 / 0.042 / 0.048 | 0.023 / 0.035 | 0.73 |
| Walking, Full | 33 | 0.037 / 0.073 / 0.135 | 0.023 / 0.035 | 0.61 |
| Driving, Full | 44 | 0.083 / 0.154 / 0.202 | 0.065 / 0.097 | 0.79 |

- The meter is the right size (within 0.6 to 1.5 times DevTools on average) and it does follow the PC getting slow (standing: 0.28 against 0.35).
- **It is an estimate and it misses things.** It shows the same load for driving in Light as in Full (0.061 / 0.065) while DevTools shows Light at half (0.042 / 0.083). Single seconds differ a lot: 22:51:46 DevTools 0.23, meter 0.02; 22:54:36 DevTools 0.20, meter 0.06. The highest it showed while driving was 0.10 when DevTools had 0.20.
- Its "gaps" number is the browser's own underrun count: right.

### "Sound quality" by hand

| | Automatic | Light | Full |
|---|---|---|---|
| The engine follows (limits of voices / sources) | 40 / 160 | 16 / 56, kept in the settings | 40 / 160 |
| Driving 18 s + station change: load avg / highest | 0.075 / 0.201 | 0.042 / 0.108 | 0.083 / 0.202 |
| Walking: load avg / highest | (0.119 with the slow PC) | 0.031 / 0.048 | 0.037 / 0.135 |
| Underruns | 0 | 0 | 0 |
| Metres driven, top speed | 63 m, 13.1 m/s | 122 m, 15.8 m/s | 77 m, 13.8 m/s |
| Level at the output while driving | -28.6 dB | -27.2 dB | -23.1 dB (other moments, other tune: not a comparison of loudness) |

- Light halves the sound's load while driving. Both settings work and stay as set. What Light leaves out (echo hall, fewer voices) was read in code, not measured by ear.
- Radio: d-pad left changed the station at once each time (Neon 108 to Torshov Lo-fi to Fjord og Fjell to off to Neon); with the radio "off" the music was exact silence (-180 dB).

### "Soundtrack: Off" and back

- Off: the music faded and was silent after 2.8 s, then exact zeros (-180 dB) for the 29 s it stayed off (19.6 s without a break in the recording of the music); no piece waiting; the world's sounds went on (-41.8 dB at the output). R3 ("next tune") while Off: still silent.
- Back to "Automatic": music at the output again after 2.3 s ("morning"). 0 skips.

### A small game's music

- Petanque, started through the game's own `startMinigame` (the test did not walk to the court): its tune took over after 0.8 s (-30 dB); left with the circle button; the world's tune came back after 0.7 s.
- The world's tune after it ("summer") played at -42 to -45 dB for the 12 s that followed, 12 to 15 dB under the other tunes. Checked in run M1 (below) whether that is the tune or a fault.

### The catacomb and the tunnels (run B1; engine beds since #328)

The player was SET into the place by the test (catacomb: north entrance hall at floor height; tunnels: a tunnel piece through `tunnels.spot`), not walked down a stair. The place's own sound group was caught the moment the engine put it back on the output.

| | Catacomb | Tunnels |
|---|---|---|
| Inside (the game's own state) | depth 1, deep | depth 1, under |
| Its sound put on the output | at once | at once |
| Its level inside | -25.2 dB (gain 0.35), output -25.0 dB | -29.2 dB (gain 0.32), output -28.8 dB |
| The music inside | none (tune null, -180 dB), as written | none |
| Leaving: its sound silent after | 2.35 s, then exact zeros, gain 0 | 2.23 s, then zeros |
| Engine's count of beds (before / inside / after) | 2 / 3 / 2 | 2 / 5 / 2 |
| Music back after leaving | at once ("funk") | 0.3 s ("summer") |
| Second visit: on again after | 0.07 s, the same level (-25.2 dB) | at once, -29.0 dB |
| After the second leaving | silent, beds 2 | silent, beds 2 |
| Underruns | 0 | 0 |

- They still play, stop, come off the output and come back. Not checked: the torch crackle, the lamp buzz and the steam inside them one by one; walking in by a real stair.
- In P1 the same visit showed in the real output: catacomb -25.8 dB. One thing there is the test's own doing: 4 s of near silence (-60 dB, ctx 388 to 392) after the player was set back up from the catacomb, because the test's `tunnels.buildAll()` held the page for 4.7 s at that moment and the world's sound had not been brought up yet. No player does that; it is in the list of "holes" of that recording, so it is named here.

### The record player in flat 501

- The player was set into the living room 1 m from the record player (flat 501, room "living" by the game's own `rathkes.inside`). **The on-screen prompt did not show**, so the record was put on through the module's own `useLp` (the same function the square button calls), not by a button. Why the prompt did not show was not found out (probably the facing direction; not a sound matter).
- Record on: its sound at the output after 0.55 s (-21.8 dB, record "lp1"); the world's music ducked to -47.6 dB while it played.
- Leaving the flat (set outside): the record silent after 0.57 s (exact zeros), the music back at -29.3 dB. Back in the flat: the record sounds again after 1.6 s.
- Pressed until it stopped (4 presses, through the 4 records): record silent, music back at once.
- The jumps the click finder lists in this part (0.05 to 0.08 of full scale, 447.9 to 453.9 s) are bursts, not lone steps: the needle's crackle when a record is put on (the code's own comment says so). Not judged by ear.

### Clicks and holes in P1's real output (446 s)

- Lone steps: 10, all under 0.009 of full scale (4 on the beat of the petanque tune, 1.125 s apart; 2 at a jump's landing; 4 in the record's sound). None at a setting change.
- Holes: 1 dip of 15 ms in "full walk" (236.7 s, quiet moment between footsteps), 2 of 15 and 25 ms in the quiet "summer" tune, and the test-made 4 s named above.

### Run M1 (23:06 to 23:08): is the music quieter after a small game? No.

- "summer" chosen by hand, twice: its first 12 s play at -42 to -45 dB, then -28 dB. "morning": -36 dB for its first 10 s, then -29 dB. "main": -34 dB for 12 s, then -28 dB. These quiet starts are written in the tunes (the same each time).
- Petanque with "summer" chosen: the game's tune after 0.83 s at -29.6 dB; after the circle button "summer" went on at -28 to -29.6 dB at once (it took up where it was).
- So the quiet 12 s after the small game in P1 was the start of "summer", not a fault.

## The recording for the owner (runs W1 23:10 and W2 23:14 to 23:18)

- File: `T/game-mix-live.wav` (16 bit, stereo, 44.1 kHz, 121.5 s, 21.4 MB), timeline in `T/game-mix-live.txt`. Made from run W2 by `T/tools/mkwav.py` from the lossless stereo recording `T/out/W2-mix.webm` (float, 48 kHz, taken at the game's last node before the sound card). Only the sample rate and the number format were changed; 0 samples clipped; peak 0.54.
- In it: 44 steps on asphalt, 38 on grass, into the car with the square button (door, starter), 188 m driven up to 16.4 m/s, one station change (d-pad left, "Neon 108" to "Torshov Lo-fi"), 123 m more, a crash from 15.7 m/s, out of the car, 5 s on foot.
- During the recording: 0 underruns, 0 holes, 0 lone steps, music 0 skips. The PC was not slow in those two minutes.
- W1 (the first try) is kept but not used: the car crept between parked cars (35 m, top 5.3 m/s). For W2 the test first drove the car to a freer road (125 s, not in the recording).
- **In W2's pre-drive the weak point showed again**: 23:14:36 to :37, driving at 6 to 9 m/s right after a slow stretch of the PC (CPU speed 11 % for 7 s from 23:14:28): load 0.97 to 1.00, **15 underruns / 0.172 s in 2 s; "Automatic" did NOT switch to Light** (`lights` 0). Music 0 skips.

## Long session L2 (23:20 to 23:44, 1,417 s = 23.6 min): the full-length one

Same way as L1, longer, and the "next tune" button of the car radio pressed while the radio was on. Seen in the browser; real output recorded without loss for the whole time (1,417.1 s, no recorder gap, time code right in every second).

| | Builder A's session | L1 (21:42) | **L2 (23:20)** |
|---|---|---|---|
| Length | 1,098 s | 1,000 s | **1,417 s** |
| Underruns (browser's own count) | 0 | 0 | **0** |
| Sound clock behind the wall clock at the end | 0.03 s | 0.034 s | 0.045 s |
| Context state | running | always running | always running |
| Load (DevTools): on foot / in a car / highest | 0.03 / 0.08 / 0.23 | 0.039 / 0.080 / 0.556 | 0.033 / 0.082 / 0.461 |
| Load while the PC was slow | (no slow stretch) | 0.30 avg, 0.56 highest (10 s, on foot) | 0.20 avg, 0.35 highest (17 s, on foot) |
| Sound thread, % of one core: avg / highest | 2.9 / 15 | 4.9 / 60 | 4.3 / 33 |
| Music: skips / seconds lost | 0 / 0 | 0 / 0 | **0 / 0** |
| Music pieces made / taken from the kept ones | 171 / 26 | 175 / 15 | 269 / 16 (88 MB kept) |
| Slowest piece to make | 3.6 s | 9.3 s | 9.6 s |
| Watchdog (wakes, restarts, level repairs), Light | 0 | all 0, never Light | all 0, never Light |
| Holes in the real output | not recorded | 0 in 1,000 s | **0 faults in 1,417 s** (33 moments of 15 to 45 ms under the hole finder's line, all in the quiet starts of "summer" and "chip", see below) |
| Lone clicks in the real output | not recorded | 0 | 0 (9 steps of 0.003 to 0.007 on the beat inside "summer": in the tune) |
| Sounds started / started 11 to 19 ms late (one-shot effects) | | 4,040 / 27 | 5,917 / 48 |
| Nodes alive (DevTools) avg / highest | | 712 / 2,799 | 806 / 5,019 |
| Page stalls over 150 ms / over 700 ms / longest | | 79 / 5 / 1.13 s | 95 / 3 / 1.14 s |
| Frames a second | | 34.7 | 36.3 |
| Renderer memory: start / avg / highest / end | 2,036 avg, 3,456 highest | 1,728 / 1,601 / 2,032 / 1,620 MB | 1,736 / 1,607 / 2,196 / 1,630 MB |
| JS heap: start / highest / end | | 400 / 583 / 440 MB | 708 / 755 / 476 MB |
| Walked (real steps) | figure did not walk | 652 m, 800 footsteps, 20 jumps | 1,003 m, 1,264 footsteps (grass 747, asphalt 315, gravel 167, sand 35), 35 jumps |
| Drove (real driving) | set from place to place, 15.8 km | 3,030 m in 401 s, top 22.1 m/s | 2,870 m in about 600 s, top 22 m/s |
| Crashes / horns | | 25 + 3 / 15 | 31 car hits + 6 crashes / 31 |
| Tunes that ended by themselves | | 4 | 6 |

What was done in L2 (script times): standing 19 s; walking with the stick, running with jumps, walking with the W key; phone Music app; walking until a tune ended (129 s, 273 s); R3 / V key / R3 skips; into the car with the square button (338 s); driving 110 s (985 m, top 19.1 m/s); radio "next tune" (d-pad up) twice; stations (d-pad left) three times, the third is "off" (the music then exact zeros for 36 s), on again; driving until the radio's tune ended by itself (768 s); out; tram; night with rain on foot and in a car 150 s (806 m, top 18.4 m/s; load 0.093 avg / 0.26 highest: the heaviest part); day; phone "next tune"; strolling until a tune ended (1,304 s); pause menu; walking and standing.

Honest limits of L2:

- **The car was stuck at a junction for about 3.5 minutes** (570 to 770 s: 33, 12, 0, 0, 0, 53, 18, 21, 42 m in nine legs of 20 to 38 s, engine running, many reverses). So "driving" in that part was an engine running and bumping, not road speed.
- The PC was slow for only 17 s (in the first 50 s, on foot). No slow stretch came while the car drove, so L2 says nothing new about the weak point.
- Memory: flat. 1.4 to 1.8 GB from minute 2 to the end (two clean-ups of 794 and 282 MB). Builder A's 3.4 GB was not seen in any of tonight's runs; the highest tonight was 2,649 MB (run P1).

### Tune changes in L2: no hole, but the music goes quiet for 4 to 16 s

The music alone, second by second. Its usual level is -28 dB. Stretches under -35 dB:

| When (s) | Seconds | Music level (lowest second) | Real output in those seconds | What happened |
|---|---|---|---|---|
| 127 to 143 | 16 | -41 dB (-46) | -41 dB | "morning" ended by itself, "summer" began (on foot) |
| 274 to 286 | 12 | -39 dB (-45) | -38 dB | "summer" ended by itself, "jazzhop" began (on foot) |
| 292 to 301 | 9 | -36 dB (-37) | -36 dB | R3: "morning" began |
| 339 to 347 | 8 | -41 dB (-44) | -27 dB (engine) | into the car: radio began "nightdrive" |
| 550 to 560 | 10 | -37 dB | -31 dB | next station: "morning" began |
| 589 to 636 | 47 | exact zeros for 36 s | -31 dB | radio "off", as asked, then on again |
| 766 to 770 | 4 | -43 dB (-46) | -25 dB | "nightdrive" ended by itself, "funk" began (radio) |
| 778 to 791 | 13 | -43 dB (-45) | -42 dB | out of the car: "summer" began |
| 940 to 945 | 5 | -39 dB (-48) | -26 dB | into the car: "chip" began |
| 1,093 to 1,105 | 12 | -39 dB (-46) | -37 dB | out of the car: "jazzhop" began |
| 1,305 to 1,309 | 4 | -43 dB (-48) | -42 dB | "main" ended by itself, "chip" began |

- Never silent (the longest stretch under -60 dB at a tune change was 0.55 s), and no piece was late. The tunes are WRITTEN with a quiet start: run M1 showed the same when a tune is chosen by hand ("summer" 12 s at -43 dB, "morning" 10 s at -36 dB, "main" 12 s at -34 dB, then -28 dB), run X1 showed it for "chip".
- **But for a player on foot the whole sound drops by 10 to 15 dB for 9 to 16 s at each of these changes** (the world's own sound is about -42 dB). Without the radio-off part that is 105 of 1,417 s (7 %). This is not a break in the sound; it may still be what is heard as "the music is gone for a while". Numbers cannot say how it is heard.

## The faults, ranked by how much a player would notice

1. **Crackle while in a car when the PC goes slow.** (Seen in the browser, in 4 of the 10 runs tonight that had a car in them: p2, dbg2, S1, W2. Not in p1, dbg, L1, P1, W1, L2: no slow stretch came while in the car there, or it passed with load up to 0.94 and no underrun.)
   - What: the PC's own speed falls to about 11 % for 4 to 9 s ("% Processor Performance", several times a minute at the worst tonight). In a car the sound thread then needs all of its time (load 0.94 to 1.00) and the browser counts underruns in bursts: p2 4 (sitting in a car), dbg2 52 / 0.558 s in 9 s (driving), S1 45 / 0.522 s in 4 s (just after getting in), W2 15 / 0.172 s in 2 s (driving).
   - On foot the same slow stretches gave load 0.2 to 0.56 and never an underrun. So the margin is there on foot and not in a car (load in a car 0.08 at full PC speed, times 9 when the PC is at 11 %).
   - "Sound quality: Automatic" switched to Light in 1 of the 3 driving bursts (S1: 1 s after the first underruns; the underruns then stopped although the PC stayed slow, load 0.51 to 0.70). In dbg2 and W2 it did not switch. It can only switch after the crackle has begun.
   - How to see it again: start `T/tools/thrlog.ps1`, sit in a car with the engine on (or drive), watch `AudioContext.playbackStats.underrunEvents` (or the game's Sound meter "gaps") in the seconds the CPU speed reads 11 to 12 %. It cannot be made with DevTools CPU throttling (that slows the page, not the sound thread) and not with busy other processes (12 and 24 tried: 0 underruns). Setting "Sound quality: Light" by hand halves the load in a car (0.042 against 0.083).
2. **The music missing for about 5 s just after a new tune starts, when the PC or the page is slow.** (Seen in the browser, S1.)
   - What: a new tune's first piece is one bar long and its second piece must be ready within that bar (2.2 to 3.3 s). On the slow stretch in S1 it came 5.72 s late: 4.86 s of silence in the music right after getting into the car. With the page 20 times slower (DevTools) a piece in the middle of a tune came 2.44 s late after about 35 s (1.04 s of silence).
   - How to see it again: DevTools CPU throttling x20 for 40 s while music plays, read `haarklousGame.music.stats` (`skips`, `lostS`). Getting into a car or pressing R3 during a slow stretch should show the first case; that exact press-during-throttle was not tried.
3. **The music goes quiet for 4 to 16 s at every tune change** (written in the tunes; not a break). On foot the whole sound drops 10 to 15 dB for 9 to 16 s when "summer", "jazzhop", "morning" or "main" begins (table in L2, run M1). A player may hear this as "the music is gone for a while". How to see it: choose Soundtrack "summer" in the pause menu and read the level of the first 12 s.
4. **"Seterdans" (folk): a bump of 2 to 6.6 dB for a tenth of a second** where the drone is renewed across two pieces (J1). No dip, no click. Likely cause seen in a side test: every note starts with up to 2.7 ms at 440 Hz (pitch set with `setValueAtTime` at the note's start), which shifts its phase differently in every render.
5. **The watchdog puts the music's level back in one step: a click of 0.05 of full scale** (ST1). Only after the music's level was left at 0, which I did on purpose; no such case came by itself in any run.
6. **"Press a key" does not hold for Shift, Ctrl, Alt alone** (U1, U2) on a page nobody has touched; the pretend controller did not start the sound either. The message stays on screen, so the player is told.
7. **The Sound meter's load is an estimate**: right in size, but the same for Light and Full while DevTools shows half, and single seconds can be 0.02 against DevTools' 0.23 (P1). Its "gaps" number is the browser's own and is right.
8. One-shot effects started 11 to 19 ms after their time: 27 of 4,040 (L1), 48 of 5,917 (L2). Too small to notice; named for completeness.

Not faults (checked): the rests in "funk" and "jazzhop", the quiet first seconds of "chip", the quiet end of "nightdrive", the 0.4 to 0.55 s breath between two tunes, the silence of radio "off" and of "Soundtrack: Off", the record's needle crackle.

## What was NOT checked

- **By ear: nothing.** No number here says how the crackle, the quiet starts or the folk bump sound.
- A real DualShock 4, a real mouse on the drop-down lists, Bluetooth sound, other browsers (Firefox, Safari), a phone, another PC. Everything is headless Chrome 158 on this one PC with its 48 kHz output.
- Multiplayer (never joined, by the rules): voice, other players' sounds, paintball with others.
- The slow-PC fault made on purpose (for instance with the Windows power plan): it only came by itself. Whether it comes on the owner's PC as often as tonight is not known.
- Joins of the music's pieces while the PC is slow; joins of the 8 tunes other than main, funk, folk.
- The metro (the tram was ridden in L1 and L2), aircraft, boats, bikes, the mission's sounds, paintball, the small games other than petanque, the TV and dehumidifier in the flat.
- The catacomb and tunnels by a real stair, and their torch, lamp and steam sounds one by one. The record player by its on-screen prompt (it did not show; the module's own function was used).
- A tab hidden for longer than 65 s, a page frozen for longer than 20 s, the PC's sleep, unplugging the sound device, a change of the output's sample rate.
- A session longer than 23.6 min; memory over hours.
- Winter and snow; day and night were both run (L1, L2), rain too.
- The driving in the slow-PC cases x6 and x20 (the car stood), and 3.5 min of L2's driving (the car was stuck).

## Files

- This file: `T/RESULT.md`. The recording: `T/game-mix-live.wav` with `T/game-mix-live.txt`.
- Per run in `T/out/`: `<label>-result.json` (what the page measured), `<label>-cap.json` (one row a second from DevTools and the page), `<label>-thr.txt` (CPU speed and threads), `<label>-long.json` (the analysis), `<label>.log`, the lossless recordings `<label>-out.webm`, `<label>-mus.webm` (W2: `W2-mix.webm`, stereo).
- Runs: `p1`, `p2`, `dbg`, `dbg2` (first looks), `tt` (tool check), `L1`, `L2` (long sessions), `X1` (the tunes), `J1` (joins: also `J1-joins.json`, `J1-joins2.json`), `ST1` (stops), `S1` (slow PC), `U1`, `U2` (untouched page), `P1`, `B1`, `M1` (player checks), `W1`, `W2` (the recording).
- Tools in `T/tools/` (driver `drv.mjs`, page library `lib.js`, scenarios `s-*.js`, analysis `ana.py`, `long_ana.py`, `clicks2.py`, `joins_ana*.py`, `mkwav.py`, `tof32.py`).
- The plain float copies of the recordings (`*.f32`, made by `tof32.py`) were deleted to save disk; `python -I tof32.py <label>` makes them again.

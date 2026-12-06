/* More open-world soundtracks (issue #325): ten original tunes, written as notes for game-music.js's synth kit, added with
 * GameMusic.addTrack(name, def) after game-music.js has loaded. The open world plays them as a playlist (soundtrack.js).
 *   morning    "Første trikk"          Kaffe & Sykkel         bright morning: felt piano, glockenspiel, whistle, upright bass   A major   92 bpm  56 bars 146.1 s
 *   nightdrive "Ring 3 etter mørket"   Neonfjord              synthwave: arpeggio, gated pad, saw lead, four on the floor       F# minor 108 bpm  64 bars 142.2 s
 *   rain       "Regnvær i Sagene"      Grå Mandag             rainy day: slow felt piano, soft pad, rain on the window          A minor   66 bpm  40 bars 145.5 s
 *   winter     "Glitter og frost"      Vinterlys              winter: celesta, sleigh bells, pizzicato, warm pad (6/8)          Bb major 168 (8ths) 64 bars 137.1 s
 *   summer     "Bryggekanten"          Paradisbukta Trio      summer by the fjord: offbeat guitar, marimba, one-drop drums      E major   80 bpm  48 bars 144.0 s
 *   jazzhop    "Støvete plater"        Kaffekoppen Beats      jazz-hop: swung drums, upright bass, electric piano, vibes        Eb major  86 bpm  48 bars 133.9 s
 *   funk       "Drosjefunk"            Løkka Groove Kollektiv funk: clavinet, horn stabs, slap-style synth bass, synth lead      G minor  102 bpm  60 bars 141.2 s
 *   folk       "Seterdans"             Spelemannslaget Hasle  Nordic folk: fiddle, drone, foot stamps, springar lilt (3/4)       D dorian 126 bpm  96 bars 137.1 s
 *   night      "Etter midnatt"         Stille Gater           ambient late night: slow pad, bells, felt piano, almost no drums  Db major  60 bpm  36 bars 144.0 s
 *   chip       "Pikselparken"          Bitbyen                chiptune: square lead, triangle bass, fast arpeggios               C major  140 bpm  80 bars 137.1 s
 * Each def: {title, artist, style, bpm, beats, bars, open: true, when (where it fits: soundtrack.js), meta (for the music check:
 * key, scale, strong beats, melody / bass voices, sections, chord(bar)), render(k, bus, bar, t, beat, rnd)}.
 * Notes are [beat, midi, beats]. Every tune ends in a bar that leads back into its first, so the loop has no seam.
 * G in each tune is its level trim: set so that every tune is about as loud as "Torshov Evening" (measured on offline renders).
 * GameMusicTracks.defs -> {name: def} (the tunes as added), GameMusicTracks.NAMES (their order).
 */
(function (root, factory) {
  const api = factory(root.GameMusic);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GameMusicTracks = api;
})(typeof window === 'undefined' ? globalThis : window, function (M) {
  'use strict';
  // How a tune starts (issue #333): every tune was 10-15 dB under its usual level for its whole intro (4 to 16 s), which
  // was heard as "the music is gone" at every tune change. Now a tune is within 6 dB of its usual level no later than 3 s
  // after it starts: the first bar may be a thin pick-up, then the bass and a light beat are there, each tune in its own
  // way (tools/music-check.cjs --levels prints the level of every tune's first seconds; tests/sound-slow-pc.test.cjs).
  // ---------- Helpers ----------
  // A swung off-beat: an eighth on "and" comes `amt` beats late.
  const sw = (b, amt) => amt && Math.abs(b % 1 - .5) < 1e-6 ? b + amt : b;
  function line(k, bus, voice, t, beat, notes, vel, shift = 0, swing = 0) {for (const [b, m, d] of notes) k[voice](bus, t + sw(b, swing) * beat, m + shift, d * beat, vel);}
  const strum = (k, bus, voice, t, notes, dur, vel, spread = .012) => notes.forEach((m, i) => k[voice](bus, t + i * spread, m, dur, vel));
  // The form: [[section, bars], ...] -> per bar [section, bar in section].
  const form = list => {const at = [];for (const [n, len] of list) for (let i = 0; i < len; i++) at.push([n, i]);return at;};
  const pcs = names => names.split(' ').map(n => ({C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11})[n]);
  // A tune's chord at a bar, from its form and a progression per section.
  const chordFn = (F, C, prog) => bar => {const [sec, i] = F[bar], p = prog[sec];return C[p[i % p.length]];};

  // ---------- "Første trikk" – Kaffe & Sykkel: a bright morning (A major, 92 bpm, 56 bars = 146.1 s) ----------
  // Felt piano in broken chords all the way, glockenspiel tune (A), whistled tune (B), upright bass, shaker, brushes, snaps.
  const MORNING = (() => {
    const G = 1.41;
    const C = {A: [45, [57, 64, 69, 71, 73]], 'C#m7': [49, [56, 61, 64, 68, 71]], Dadd9: [50, [57, 62, 66, 69, 76]], E: [52, [59, 64, 68, 71, 76]], Esus4: [52, [57, 59, 64, 69, 71]],
      'F#m7': [42, [57, 61, 64, 66, 69]], Dmaj9: [38, [57, 62, 64, 66, 69]], 'A/C#': [37, [57, 61, 64, 69, 71]], E2: [40, [56, 59, 64, 68, 71]], Bm7: [35, [57, 62, 66, 69]],
      Dmaj7: [38, [57, 62, 66, 69, 73]], E7: [40, [59, 62, 64, 68]], Dlow: [38, [57, 62, 66, 69, 76]], Esus4low: [40, [57, 59, 64, 69]]};
    const PA = ['A', 'C#m7', 'Dadd9', 'E'], PB = ['F#m7', 'Dmaj9', 'A/C#', 'E2', 'F#m7', 'Bm7', 'Dmaj7', 'E7'];
    const F = form([['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['break', 4], ['A3', 8], ['B2', 8], ['outro', 8]]);
    const prog = {intro: ['A', 'C#m7', 'Dadd9', 'Esus4'], A: PA, A2: PA, A3: PA, B: PB, B2: PB, break: ['Dlow', 'Dlow', 'Bm7', 'Esus4low'], outro: ['A', 'C#m7', 'Dadd9', 'E', 'A', 'C#m7', 'Dadd9', 'Esus4']};
    const chord = chordFn(F, C, prog);
    const MA = [
      [[0, 76, 1], [1, 73, .5], [1.5, 76, .5], [2, 81, 1.5], [3.5, 80, .5]], [[0, 80, 1.5], [1.5, 76, .5], [2, 73, 2]],
      [[0, 74, 1], [1, 76, .5], [1.5, 78, 1], [2.5, 81, .5], [3, 78, 1]], [[0, 76, 3], [3, 71, .5], [3.5, 73, .5]],
      [[0, 76, 1], [1, 73, .5], [1.5, 76, .5], [2, 83, 1.5], [3.5, 81, .5]], [[0, 80, 1], [1, 81, .5], [1.5, 80, .5], [2, 76, 2]],
      [[0, 78, 1.5], [1.5, 76, .5], [2, 74, 1], [3, 73, 1]], [[0, 71, 2], [2, 73, .5], [2.5, 74, .5], [3, 76, 1]]];
    const MA2 = MA.slice(0, 4).concat([
      [[0, 81, 1], [1, 80, .5], [1.5, 78, .5], [2, 76, 1.5], [3.5, 73, .5]], [[0, 76, 2], [2, 80, 1], [3, 83, 1]],
      [[0, 81, 1.5], [1.5, 78, .5], [2, 74, 1], [3, 78, 1]], [[0, 76, 2], [2, 71, 1], [3, 73, 1]]]);
    const MB = [
      [[0, 81, 1.5], [1.5, 80, .5], [2, 78, 1], [3, 76, 1]], [[0, 78, 2], [2, 76, 1], [3, 73, 1]],
      [[0, 76, 1], [1, 73, 1], [2, 69, 1.5], [3.5, 71, .5]], [[0, 73, 1], [1, 71, 1], [2, 68, 2]],
      [[0, 81, 1.5], [1.5, 83, .5], [2, 81, 1], [3, 78, 1]], [[0, 78, 1.5], [1.5, 76, .5], [2, 74, 2]],
      [[0, 76, 1], [1, 78, 1], [2, 81, 1], [3, 83, 1]], [[0, 80, 2.5], [3, 76, 1]]];
    const MBR = [[[0, 78, 4]], [[0, 81, 2], [2, 78, 2]], [[0, 78, 3], [3, 74, 1]], [[0, 76, 4]]];
    const ARP = [0, 2, 1, 3, 2, 4, 3, 1];
    return {title: 'Første trikk', artist: 'Kaffe & Sykkel', style: 'bright morning', bpm: 92, beats: 4, bars: 56, open: true,
      when: {time: ['morning', 'day'], place: ['city', 'nature']},
      meta: {key: 'A major', scale: pcs('A B C# D E F# G#'), strong: [0, 2], melody: ['bell', 'whistle'], bass: ['upright'], sections: [['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['break', 4], ['A3', 8], ['B2', 8], ['outro', 8]], gain: G, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), e = beat / 2, end = sec === 'outro' && i >= 7, soft = end, in0 = sec === 'intro' && i === 0;
        // Felt piano: broken chords in eighths (whole chords in the break).
        if (sec === 'break') {strum(k, bus, 'piano', t, v, beat * 3.8, .34 * G, .035);if (i % 2) k.piano(bus, t + beat * 2.5, v[v.length - 1] + 12, beat, .2 * G);}
        else ARP.forEach((ix, j) => k.piano(bus, t + j * e, v[ix % v.length], beat * Math.min(1.5, 4.1 - j / 2), (j === 0 ? .44 : j % 2 ? .27 : .33) * (soft ? .85 : 1) * G));
        // Upright bass: root and octave, a bounce on the "and" of 2.
        if (sec === 'break') k.upright(bus, t, r, beat * 3.5, .5 * G);
        else if (!in0 && !end) {const o = r + 12 > 55 ? r - 12 : r + 12, iv = sec === 'intro' ? .9 : 1;[[0, r, 1.4, .62], [1.5, r, .4, .4], [2, o, .9, .5], [3, r, .5, .45]].forEach(([b, m, d, vl]) => k.upright(bus, t + b * beat, m, d * beat, vl * iv * G));}
        // Shaker, brushes, finger snaps.
        const drums = ['A2', 'B', 'A3', 'B2'].includes(sec) || (sec === 'outro' && i < 4);
        if ((sec !== 'intro' || i >= 2) && sec !== 'break' && !end) for (let j = 0; j < 8; j++) k.shaker(bus, t + j * e, (j % 2 ? .32 : .5) * G);
        if (drums) {k.kick(bus, t, .45 * G);k.kick(bus, t + beat * 2.5, .32 * G);k.brush(bus, t + beat, .6 * G);k.brush(bus, t + beat * 3, .65 * G);if (rnd() < .35) k.brush(bus, t + beat * 3.75, .25 * G);}
        if (sec === 'B' || sec === 'B2') {k.clap(bus, t + beat, .22 * G);k.clap(bus, t + beat * 3, .25 * G);}
        // The tunes.
        if (sec === 'intro') {if (i % 2) k.bell(bus, t, v[v.length - 1] + 12, beat, .25 * G);else k.bell(bus, t + beat * 2, v[2] + 12, beat, .22 * G);}
        if (sec === 'A') line(k, bus, 'bell', t, beat, MA[i], .5 * G);
        if (sec === 'A2') {line(k, bus, 'bell', t, beat, MA2[i], .5 * G);line(k, bus, 'whistle', t, beat, MA2[i], .3 * G, -12);}
        if (sec === 'A3') {line(k, bus, 'bell', t, beat, MA[i], .55 * G);line(k, bus, 'piano', t, beat, MA[i], .22 * G, -12);}
        if (sec === 'B') {line(k, bus, 'whistle', t, beat, MB[i], .7 * G);if (rnd() < .6) k.bell(bus, t + beat * 3.5, v[v.length - 1] + 12, e, .18 * G);}
        if (sec === 'B2') {line(k, bus, 'whistle', t, beat, MB[i], .75 * G);line(k, bus, 'bell', t, beat, MB[i], .22 * G);}
        if (sec === 'break') line(k, bus, 'whistle', t, beat, MBR[i], .55 * G);
        if (sec === 'outro' && i < 4) line(k, bus, 'bell', t, beat, MA[i + 4], .45 * G);
        if (sec === 'outro' && (i === 4 || i === 5)) line(k, bus, 'bell', t, beat, MA[i - 4].slice(0, 3), .3 * G);
      }};
  })();

  // ---------- "Ring 3 etter mørket" – Neonfjord: synthwave for a night drive (F# minor, 108 bpm, 64 bars = 142.2 s) ----------
  // A 16th-note arpeggio, a gated pad, octave synth bass, 808 kick on every beat, a big snare, a saw lead.
  const NIGHTDRIVE = (() => {
    const G = .84;
    const C = {'F#m': [42, [57, 61, 66, 69]], D: [38, [57, 62, 66, 69]], A: [45, [57, 61, 64, 69]], E: [40, [56, 59, 64, 68]], 'C#m': [37, [56, 61, 64, 68]], 'C#': [37, [56, 61, 65, 68]]};
    const PA = ['F#m', 'D', 'A', 'E'], PB = ['D', 'E', 'C#m', 'F#m', 'D', 'E', 'A', 'C#'];
    const SECS = [['intro', 8], ['A', 16], ['B', 16], ['break', 8], ['B2', 8], ['outro', 8]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, B: PB, break: PA, B2: PB, outro: PA});
    const MA = [
      [[0, 73, 1.5], [1.5, 76, .5], [2, 78, 1], [3, 76, .5], [3.5, 73, .5]], [[0, 74, 2], [2, 73, 1], [3, 69, 1]],
      [[0, 76, 1.5], [1.5, 73, .5], [2, 69, 1], [3, 71, 1]], [[0, 68, 3], [3, 71, 1]],
      [[0, 73, 1.5], [1.5, 76, .5], [2, 78, 1], [3, 81, 1]], [[0, 81, 1.5], [1.5, 78, .5], [2, 74, 2]],
      [[0, 76, 1], [1, 78, .5], [1.5, 76, .5], [2, 73, 2]], [[0, 71, 2], [2, 68, 1], [3, 69, 1]]];
    const MB = [
      [[0, 78, 1], [1, 81, 1], [2, 78, 1], [3, 74, 1]], [[0, 76, 1.5], [1.5, 80, .5], [2, 83, 2]],
      [[0, 80, 2], [2, 76, 1], [3, 73, 1]], [[0, 78, 3], [3, 76, 1]],
      [[0, 78, 1], [1, 81, 1], [2, 85, 1], [3, 81, 1]], [[0, 83, 1.5], [1.5, 80, .5], [2, 76, 2]],
      [[0, 76, 1], [1, 78, 1], [2, 81, 2]], [[0, 80, 2], [2, 77, 2]]];
    const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
    return {title: 'Ring 3 etter mørket', artist: 'Neonfjord', style: 'synthwave', bpm: 108, beats: 4, bars: 64, open: true,
      when: {time: ['evening', 'night'], drive: true, place: ['city']},
      meta: {key: 'F# minor', scale: pcs('F# G# A B C# D E'), strong: [0, 2], melody: ['sawlead'], bass: ['sub'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), s = beat / 4, e = beat / 2, len = beat * 4;
        const fadeOut = sec === 'outro' ? Math.max(0, 1 - Math.max(0, i - 4) / 6) : 1;
        // Gated pad (16ths), brighter in the choruses.
        if (!(sec === 'outro' && i === 7)) v.forEach(m => k.gpad(bus, t, m, len, (sec === 'intro' ? .58 + i * .025 : sec === 'break' ? .6 : .75) * G, s, sec === 'B' || sec === 'B2' ? 2200 : 1500));
        else v.forEach(m => k.pad(bus, t, m, len, .7 * G, 900));
        // The arpeggio: chord tones in 16ths, its filter opens through the intro.
        const tones = [v[1], v[2], v[3], v[1] + 12], cut = sec === 'intro' ? 1100 + i * 140 : sec === 'break' ? 1300 : 2100;
        if (!(sec === 'outro' && i === 7)) ARP.forEach((ix, j) => k.pulse(bus, t + j * s, tones[ix], s * 1.5, (j % 4 === 0 ? .62 : .4) * fadeOut * G, cut));
        // Octave bass in eighths (long notes in the break).
        if (sec === 'break' || (sec === 'intro' && i >= 1)) k.sub(bus, t, r, len * .95, (sec === 'intro' ? .55 : .6) * G, 500);
        else if (sec !== 'intro' && !(sec === 'outro' && i >= 7)) for (let j = 0; j < 8; j++) k.sub(bus, t + j * e, j % 2 ? r + 12 : r, e * .8, (j % 2 ? .5 : .62) * G, 900);
        // Drums: four on the floor, snare on 2 and 4, open hats on the off-beats (16ths in the choruses).
        const full = sec === 'A' || sec === 'B' || sec === 'B2' || (sec === 'outro' && i < 4);
        const soft = (sec === 'intro' && i >= 1) || (sec === 'outro' && i >= 4 && i < 7);// (the intro after its first bar; the end, to the bar before the last)
        if (full || soft) for (let q = 0; q < 4; q++) k.kick808(bus, t + q * beat, (soft ? .42 : .55) * G, .45);
        if (full) {k.snare(bus, t + beat, .55 * G);k.snare(bus, t + beat * 3, .6 * G);for (let q = 0; q < 4; q++) k.hat(bus, t + (q + .5) * beat, .4 * G, true);}
        if ((sec === 'intro' && i >= 4) || sec === 'break') for (let q = 0; q < 4; q++) k.hat(bus, t + (q + .5) * beat, .25 * G);
        if (sec === 'B' || sec === 'B2') {for (let q = 0; q < 16; q++) if (q % 2) k.hat(bus, t + q * s, .18 * G);k.clap(bus, t + beat * 3, .3 * G);}
        if (sec === 'break' && i >= 6) for (let q = 0; q < (i === 6 ? 8 : 16); q++) k.snare(bus, t + q * (i === 6 ? e : s), (.15 + q / (i === 6 ? 8 : 16) * .35) * G);
        // The lead.
        if (sec === 'A') {line(k, bus, 'sawlead', t, beat, MA[i % 8], .6 * G);if (i >= 8) line(k, bus, 'bell', t, beat, MA[i % 8], .18 * G);}
        if (sec === 'B') line(k, bus, 'sawlead', t, beat, MB[i % 8], (i >= 8 ? .7 : .62) * G, 0);
        if (sec === 'B2') {line(k, bus, 'sawlead', t, beat, MB[i], .7 * G);line(k, bus, 'bell', t, beat, MB[i], .2 * G);}
        if (sec === 'break' && i < 6) line(k, bus, 'bell', t, beat, MA[i], .3 * G);
        if (sec === 'outro' && i < 4) line(k, bus, 'sawlead', t, beat, MA[i + 4], .5 * G);
        if (sec === 'intro' && i === 7) k.bell(bus, t + beat * 3, 73, beat, .2 * G);
      }};
  })();

  // ---------- "Regnvær i Sagene" – Grå Mandag: a rainy day (A minor, 66 bpm, 40 bars = 145.5 s) ----------
  // Slow felt piano (tune and broken chords), a soft pad, rain on the window, soft brushes in the B parts, warm strings at the end.
  const RAIN = (() => {
    const G = 1.36;
    const C = {Am9: [45, [55, 60, 64, 67]], Fmaj7: [41, [53, 57, 60, 64]], 'C/E': [40, [55, 60, 64, 71]], 'G/B': [47, [55, 59, 62, 69]], Dm7: [38, [53, 57, 60, 62]], Fadd9: [41, [53, 57, 60, 67]],
      G7sus4: [43, [53, 60, 62, 67]], Cmaj7: [36, [55, 60, 64, 71]], Am7: [45, [55, 60, 64, 67]], Em7: [40, [55, 59, 62, 64]], E: [40, [56, 59, 64, 68]]};
    const PA = ['Am9', 'Fmaj7', 'C/E', 'G/B'], PB = ['Dm7', 'G7sus4', 'Cmaj7', 'Am7', 'Dm7', 'Em7', 'Fadd9', 'E'];
    const SECS = [['intro', 4], ['A', 8], ['B', 8], ['A2', 8], ['B2', 8], ['outro', 4]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, B: PB, B2: PB, outro: PA});
    const MA = [
      [[0, 76, 1.5], [1.5, 74, .5], [2, 72, 1], [3, 71, 1]], [[0, 72, 3], [3, 69, 1]],
      [[0, 67, 1], [1, 71, 1], [2, 74, 1.5], [3.5, 72, .5]], [[0, 71, 2.5], [2.5, 72, .5], [3, 74, 1]],
      [[0, 76, 1.5], [1.5, 79, .5], [2, 76, 1], [3, 72, 1]], [[0, 74, 1.5], [1.5, 72, .5], [2, 69, 2]],
      [[0, 67, 1], [1, 72, 1], [2, 71, 1], [3, 67, 1]], [[0, 69, 2], [2, 71, 2]]];
    const MA2 = MA.slice(0, 4).concat([
      [[0, 76, 1], [1, 79, 1], [2, 81, 1.5], [3.5, 79, .5]], [[0, 76, 2], [2, 74, 1], [3, 72, 1]],
      [[0, 74, 1.5], [1.5, 72, .5], [2, 71, 2]], [[0, 69, 3], [3, 71, 1]]]);
    const MB = [
      [[0, 77, 1.5], [1.5, 76, .5], [2, 74, 1], [3, 69, 1]], [[0, 72, 2], [2, 74, 1], [3, 72, 1]],
      [[0, 71, 1.5], [1.5, 72, .5], [2, 76, 2]], [[0, 72, 3], [3, 71, 1]],
      [[0, 77, 1], [1, 81, 1], [2, 79, 1], [3, 77, 1]], [[0, 79, 1.5], [1.5, 76, .5], [2, 74, 2]],
      [[0, 72, 1], [1, 76, 1], [2, 77, 1], [3, 76, 1]], [[0, 71, 2], [2, 68, 2]]];
    return {title: 'Regnvær i Sagene', artist: 'Grå Mandag', style: 'rainy day piano', bpm: 66, beats: 4, bars: 40, open: true,
      when: {weather: ['rain', 'sleet', 'fog'], need: ['weather']},
      meta: {key: 'A minor', scale: pcs('A B C D E F G'), strong: [0, 2], melody: ['piano'], bass: ['bass'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), len = beat * 4;
        k.drizzle(bus, t, len, .9 * G);k.crackle(bus, t, len, rnd, .35 * G);
        // Pad (not in the first A) and the left hand: the bass note, then the chord broken slowly.
        if (sec !== 'A') v.forEach(m => k.pad(bus, t, m, len + .2, (sec === 'intro' || sec === 'outro' ? .7 : .5) * G, 700));
        k.piano(bus, t, r + 12 > 52 ? r : r + 12, beat * 3.6, .3 * G);
        [[.5, 0], [1, 1], [1.5, 2], [2.5, 3]].forEach(([b, ix]) => k.piano(bus, t + b * beat, v[ix], beat * (3.4 - b), .2 * G));
        if (sec !== 'intro' || i >= 1) k.bass(bus, t, r, beat * 3.5, (sec === 'intro' ? .34 : .4) * G);
        // Brushes and a soft kick in the B parts.
        if (sec === 'B' || sec === 'B2') {k.kick(bus, t, .3 * G);k.brush(bus, t + beat, .45 * G);k.brush(bus, t + beat * 3, .5 * G);if (rnd() < .4) k.kick(bus, t + beat * 2.5, .18 * G);}
        if (sec === 'B2') [v[1], v[2]].forEach(m => k.strings(bus, t, m, len, .55 * G));
        // The tune (right hand), with bells over it the second time.
        if (sec === 'A') line(k, bus, 'piano', t, beat, MA[i], .5 * G);
        if (sec === 'A2') {line(k, bus, 'piano', t, beat, MA2[i], .5 * G);line(k, bus, 'bell', t, beat, MA2[i], .16 * G, 12);}
        if (sec === 'B') line(k, bus, 'piano', t, beat, MB[i], .5 * G);
        if (sec === 'B2') {line(k, bus, 'piano', t, beat, MB[i], .52 * G);if (i >= 4) line(k, bus, 'bell', t, beat, MB[i], .14 * G);}
        if (sec === 'outro' && i < 2) line(k, bus, 'piano', t, beat, MA[i], .38 * G);
        if (sec === 'intro' && i === 3) k.bell(bus, t + beat * 2, 74, beat * 2, .18 * G);
      }};
  })();

  // ---------- "Glitter og frost" – Vinterlys: a winter tune (Bb major, 6/8: 168 eighths a minute, 64 bars = 137.1 s) ----------
  // Celesta tune, sleigh bells, pizzicato, warm pad, upright bass on the two big beats, whistle and strings later. Original, not a carol.
  const WINTER = (() => {
    const G = 1.52;
    const C = {Bb: [46, [53, 58, 62, 65]], Gm7: [43, [55, 58, 62, 65]], Ebadd9: [39, [55, 58, 63, 65]], F: [41, [53, 57, 60, 65]], 'Bb/D': [38, [53, 58, 62, 65]],
      Cm7: [36, [55, 58, 60, 63]], F7: [41, [53, 57, 60, 63]], F7sus4: [41, [53, 58, 60, 63]], Gm: [43, [55, 58, 62, 67]], Eb: [39, [55, 58, 63, 67]], Dm: [38, [53, 57, 62, 65]]};
    const PA = ['Bb', 'Gm7', 'Ebadd9', 'F', 'Bb/D', 'Ebadd9', 'Cm7', 'F7'], PB = ['Gm', 'Eb', 'Bb', 'F', 'Gm', 'Eb', 'Cm7', 'F7sus4'], PBR = ['Eb', 'F', 'Dm', 'Gm', 'Eb', 'F', 'Gm', 'F7'];
    const SECS = [['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['bridge', 8], ['A3', 8], ['B2', 8], ['A4', 8], ['outro', 4]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, A3: PA, A4: PA, B: PB, B2: PB, bridge: PBR, outro: ['Bb', 'Gm7', 'Ebadd9', 'F7']});
    // In eighths (6 a bar).
    const MA = [
      [[0, 74, 2], [2, 77, 1], [3, 82, 3]], [[0, 81, 2], [2, 79, 1], [3, 77, 3]], [[0, 79, 3], [3, 75, 2], [5, 77, 1]], [[0, 72, 4], [4, 74, 1], [5, 72, 1]],
      [[0, 74, 2], [2, 77, 1], [3, 82, 2], [5, 84, 1]], [[0, 86, 3], [3, 82, 3]], [[0, 84, 2], [2, 82, 1], [3, 79, 2], [5, 77, 1]], [[0, 77, 3], [3, 75, 2], [5, 72, 1]]];
    const MB = [
      [[0, 79, 3], [3, 82, 2], [5, 81, 1]], [[0, 79, 2], [2, 75, 1], [3, 70, 3]], [[0, 74, 2], [2, 77, 1], [3, 81, 2], [5, 82, 1]], [[0, 84, 4], [4, 81, 2]],
      [[0, 82, 3], [3, 86, 2], [5, 84, 1]], [[0, 82, 2], [2, 79, 1], [3, 75, 3]], [[0, 75, 2], [2, 77, 1], [3, 79, 2], [5, 81, 1]], [[0, 82, 2], [2, 81, 2], [4, 77, 2]]];
    const MBR = [
      [[0, 70, 1], [1, 75, 1], [2, 79, 1], [3, 75, 1], [4, 70, 1], [5, 67, 1]], [[0, 72, 1], [1, 77, 1], [2, 81, 1], [3, 77, 1], [4, 72, 1], [5, 69, 1]],
      [[0, 74, 1], [1, 77, 1], [2, 81, 1], [3, 86, 2], [5, 81, 1]], [[0, 79, 3], [3, 74, 3]],
      [[0, 79, 1], [1, 75, 1], [2, 70, 1], [3, 75, 1], [4, 79, 1], [5, 82, 1]], [[0, 81, 2], [2, 77, 1], [3, 72, 3]],
      [[0, 74, 1], [1, 79, 1], [2, 82, 1], [3, 86, 3]], [[0, 84, 2], [2, 81, 1], [3, 75, 2], [5, 72, 1]]];
    return {title: 'Glitter og frost', artist: 'Vinterlys', style: 'winter bells', bpm: 168, beats: 6, bars: 64, open: true,
      when: {season: ['winter', 'christmas'], need: ['season']},
      meta: {key: 'Bb major', scale: pcs('Bb C D Eb F G A'), strong: [0, 3], melody: ['bell', 'whistle', 'pluck'], bass: ['upright'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), len = beat * 6;
        v.forEach(m => k.pad(bus, t, m, len + .2, (sec === 'intro' || sec === 'outro' ? .75 : .55) * G, 800));
        if (sec !== 'intro') {k.upright(bus, t, r, beat * 2.6, .6 * G);k.upright(bus, t + beat * 3, v[0] - 12, beat * 2.6, .5 * G);}
        else if (i >= 1) k.upright(bus, t, r, beat * 5, .48 * G);
        // Celesta broken chords in the intro and the outro; pizzicato on the off-beats elsewhere.
        if (sec === 'intro' || sec === 'outro') [0, 1, 2, 3, 2, 1].forEach((ix, j) => k.bell(bus, t + j * beat, v[ix] + 12, beat, (j ? .22 : .3) * (sec === 'intro' ? 1.2 : 1) * G));
        else for (const b of [2, 5]) strum(k, bus, 'pluck', t + b * beat, v.slice(1), beat * .4, .22 * G, .006);
        // Sleigh bells, a soft kick on 1, brush on the second big beat.
        if (sec !== 'intro' && sec !== 'A' && sec !== 'outro') for (let j = 0; j < 6; j++) k.jingle(bus, t + j * beat, (j === 0 || j === 3 ? .5 : .28) * G);
        if (sec !== 'intro' && sec !== 'outro') {k.kick(bus, t, .32 * G);k.brush(bus, t + beat * 3, .5 * G);}
        // The tunes.
        if (sec === 'A') line(k, bus, 'bell', t, beat, MA[i], .55 * G);
        if (sec === 'A2') {line(k, bus, 'bell', t, beat, MA[i], .5 * G);line(k, bus, 'whistle', t, beat, MA[i], .32 * G, -12);}
        if (sec === 'B') {line(k, bus, 'whistle', t, beat, MB[i], .7 * G);if (rnd() < .5) k.bell(bus, t + beat * 5, v[3] + 24, beat, .15 * G);}
        if (sec === 'bridge') {line(k, bus, 'pluck', t, beat, MBR[i], .45 * G);if (i % 2 === 0) k.bell(bus, t, v[3] + 12, beat * 6, .2 * G);}
        if (sec === 'A3') {line(k, bus, 'bell', t, beat, MA[i], .55 * G);k.strings(bus, t, v[3], len, .5 * G);k.strings(bus, t, v[1], len, .4 * G);}
        if (sec === 'B2') {line(k, bus, 'whistle', t, beat, MB[i], .7 * G);line(k, bus, 'bell', t, beat, MB[i], .25 * G);}
        if (sec === 'A4') {line(k, bus, 'bell', t, beat, MA[i], .5 * G);line(k, bus, 'pluck', t, beat, MA[i], .25 * G, -12);}
      }};
  })();

  // ---------- "Bryggekanten" – Paradisbukta Trio: summer by the fjord (E major, 80 bpm, 48 bars = 144 s) ----------
  // Laid back: an offbeat guitar skank, marimba tune, whistle in the B parts, round bass, one-drop drums, shaker.
  const SUMMER = (() => {
    const G = 1.07;
    const C = {E: [40, [64, 68, 71]], 'G#m': [44, [63, 68, 71]], A: [45, [64, 69, 73]], B: [47, [63, 66, 71]], 'C#m': [37, [64, 68, 73]], 'F#m7': [42, [64, 66, 69, 73]], B7: [47, [63, 66, 69, 71]]};
    const PA = ['E', 'G#m', 'A', 'B'], PB = ['C#m', 'A', 'E', 'B', 'C#m', 'A', 'F#m7', 'B7'];
    const SECS = [['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['dub', 4], ['A3', 8], ['B2', 8]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, A3: PA, dub: PA, B: PB, B2: PB});
    const MA = [
      [[0, 76, .5], [.5, 78, .5], [1, 80, 1.5], [2.5, 78, .5], [3, 76, 1]], [[0, 75, 1.5], [1.5, 71, .5], [2, 75, 1], [3, 78, 1]],
      [[0, 76, 1.5], [1.5, 73, .5], [2, 69, 1], [3, 71, 1]], [[0, 71, 2], [2, 75, 1], [3, 78, 1]],
      [[0, 80, .5], [.5, 81, .5], [1, 83, 1.5], [2.5, 81, .5], [3, 80, 1]], [[0, 78, 1.5], [1.5, 75, .5], [2, 71, 2]],
      [[0, 73, 1], [1, 76, 1], [2, 81, 1], [3, 80, 1]], [[0, 78, 3], [3, 75, 1]]];
    const MA2 = MA.slice(0, 4).concat([
      [[0, 80, 1], [1, 78, .5], [1.5, 76, .5], [2, 80, 1], [3, 83, 1]], [[0, 80, 2], [2, 78, 1], [3, 75, 1]],
      [[0, 76, .5], [.5, 78, .5], [1, 81, 1.5], [2.5, 80, .5], [3, 78, 1]], [[0, 75, 2], [2, 71, 1], [3, 75, 1]]]);
    const MB = [
      [[0, 80, 1.5], [1.5, 76, .5], [2, 73, 2]], [[0, 76, 1], [1, 78, 1], [2, 81, 1.5], [3.5, 80, .5]],
      [[0, 76, 3], [3, 71, 1]], [[0, 75, 1.5], [1.5, 76, .5], [2, 78, 2]],
      [[0, 80, 1], [1, 81, .5], [1.5, 80, .5], [2, 76, 2]], [[0, 73, 1.5], [1.5, 76, .5], [2, 81, 2]],
      [[0, 81, 1.5], [1.5, 80, .5], [2, 78, 2]], [[0, 75, 2], [2, 78, 1], [3, 81, 1]]];
    return {title: 'Bryggekanten', artist: 'Paradisbukta Trio', style: 'summer by the fjord', bpm: 80, beats: 4, bars: 48, open: true,
      when: {season: ['spring', 'summer'], place: ['nature'], time: ['day', 'evening'], need: ['season']},
      meta: {key: 'E major', scale: pcs('E F# G# A B C# D#'), strong: [0, 2], melody: ['marimba', 'whistle'], bass: ['bass'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), lo = v.map(m => m - 24), S = .06;
        // The skank: short chords on every off-beat (echoing in the dub part).
        for (const b of [.5, 1.5, 2.5, 3.5]) strum(k, bus, 'pluck', t + (b + S) * beat, v, beat * .25, .34 * G, .007);
        if (sec === 'dub') for (const b of [1, 3]) strum(k, bus, 'pluck', t + (b + S) * beat, v, beat * .25, .16 * G, .007);
        // Round bass (from the A part on).
        const in0 = sec === 'intro' && i === 0;
        if (!in0) [[0, r, 1.4, .62], [1.5, lo[1], .45, .45], [2, lo[2], .9, .5], [3, r, .45, .45], [3.5, lo[1], .45, .4]].forEach(([b, m, d, vl]) => k.bass(bus, t + b * beat, m, d * beat, vl * (sec === 'intro' ? .9 : 1) * G));
        // One-drop drums: kick and rim on the third beat, hats on the eighths, a soft shaker.
        if (!in0) {k.kick(bus, t + beat * 2, (sec === 'intro' ? .45 : .55) * G);k.clap(bus, t + beat * 2, .22 * G);if (sec !== 'A' && sec !== 'intro') k.kick(bus, t, .2 * G);}
        for (let j = 0; j < 8; j++) k.hat(bus, t + (j / 2 + (j % 2 ? S : 0)) * beat, (j % 2 ? .22 : .32) * G);
        if ((sec !== 'intro' || i >= 2) && sec !== 'dub') for (let j = 0; j < 16; j++) if (j % 4 !== 0) k.shaker(bus, t + j * beat / 4, .22 * G);
        // The tunes.
        if (sec === 'intro' && (i % 2 || in0)) line(k, bus, 'marimba', t, beat, [[2, v[1] + 12, .5], [2.5, v[2] + 12, .5], [3, v[0] + 12, 1]], .4 * G);
        if (sec === 'A') line(k, bus, 'marimba', t, beat, MA[i], .6 * G, 0, S);
        if (sec === 'A2') {line(k, bus, 'marimba', t, beat, MA2[i], .6 * G, 0, S);line(k, bus, 'whistle', t, beat, MA2[i], .25 * G, -12, S);}
        if (sec === 'B') {line(k, bus, 'whistle', t, beat, MB[i], .7 * G, 0, S);[v[0], v[1], v[2], v[1]].forEach((m, j) => k.marimba(bus, t + (3 + j / 4) * beat, m + 12, beat / 4, .25 * G));}
        if (sec === 'dub') {k.marimba(bus, t + beat * .5, v[2] + 12, beat, .3 * G);if (rnd() < .5) k.marimba(bus, t + beat * 2.5, v[1] + 12, beat, .2 * G);}
        if (sec === 'A3') {line(k, bus, 'marimba', t, beat, MA[i], .6 * G, 0, S);line(k, bus, 'bell', t, beat, MA[i], .15 * G, 0, S);}
        if (sec === 'B2') {line(k, bus, 'whistle', t, beat, MB[i], .72 * G, 0, S);line(k, bus, 'marimba', t, beat, MB[i], .35 * G, -12, S);}
      }};
  })();

  // ---------- "Støvete plater" – Kaffekoppen Beats: jazz-hop (Eb major, 86 bpm, swung, 48 bars = 133.9 s) ----------
  // Boom-bap drums with swing, upright bass, electric piano chords and tune, vibes, vinyl crackle; an electric piano solo.
  const JAZZHOP = (() => {
    const G = 1.23, SW = .17;
    const C = {Fm9: [41, [56, 60, 63, 67]], Bb13: [46, [56, 60, 62, 67]], Ebmaj9: [39, [55, 58, 62, 65]], Cm9: [36, [51, 55, 58, 62]], Abmaj7: [44, [55, 60, 63, 68]],
      G7b9: [43, [53, 56, 59, 62]], Eb7: [39, [55, 58, 61, 65]], Gm7: [43, [53, 58, 62, 65]], Bb7sus: [46, [56, 60, 63, 65]]};
    const PA = ['Fm9', 'Bb13', 'Ebmaj9', 'Cm9'], PB = ['Abmaj7', 'G7b9', 'Cm9', 'Eb7', 'Abmaj7', 'Gm7', 'Fm9', 'Bb7sus'];
    const SECS = [['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['solo', 8], ['B2', 8], ['outro', 4]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, solo: PA, B: PB, B2: PB, outro: PA});
    const MA = [
      [[.5, 72, .5], [1, 75, 1], [2, 79, 1.5], [3.5, 77, .5]], [[0, 77, 1], [1, 74, .5], [1.5, 72, 1.5], [3, 70, 1]],
      [[0, 70, 1.5], [1.5, 74, .5], [2, 77, 2]], [[0, 75, 3], [3.5, 74, .5]],
      [[0, 75, .5], [.5, 77, .5], [1, 79, 1], [2, 80, 1], [3, 79, 1]], [[0, 77, 1.5], [1.5, 74, .5], [2, 72, 1], [3, 74, 1]],
      [[0, 75, 1], [1, 70, 1], [2, 67, 2]], [[0, 70, 2], [2.5, 72, .5], [3, 74, 1]]];
    const MB = [
      [[0, 79, 1.5], [1.5, 80, .5], [2, 84, 2]], [[0, 83, 1.5], [1.5, 80, .5], [2, 77, 1], [3, 74, 1]],
      [[0, 75, 2], [2, 79, 1], [3, 82, 1]], [[0, 82, 1], [1, 77, .5], [1.5, 73, 1.5], [3, 79, 1]],
      [[0, 84, 1.5], [1.5, 82, .5], [2, 79, 2]], [[0, 82, 1], [1, 79, 1], [2, 77, 1], [3, 74, 1]],
      [[0, 75, 1.5], [1.5, 77, .5], [2, 79, 2]], [[0, 77, 3], [3, 75, 1]]];
    const near = (m, lo, hi) => {while (m > hi) m -= 12;while (m < lo) m += 12;return m;};
    return {title: 'Støvete plater', artist: 'Kaffekoppen Beats', style: 'jazz-hop', bpm: 86, beats: 4, bars: 48, open: true,
      when: {place: ['city']},
      meta: {key: 'Eb major', scale: pcs('Eb F G Ab Bb C D'), strong: [0, 2], melody: ['epiano', 'bell'], bass: ['upright'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), q = b => t + sw(b, SW) * beat;
        k.crackle(bus, t, beat * 4, rnd, .7 * G);
        // Electric piano comping: on 1 and on the "and" of 3.
        strum(k, bus, 'epiano', q(0), v, beat * 1.2, .3 * G);strum(k, bus, 'epiano', q(2.5), v, beat * .8, .24 * G);
        const in0 = sec === 'intro' && i === 0, drums = !in0 && !(sec === 'outro' && i >= 3);
        if (in0) {k.kick(bus, q(2.5), .42 * G);k.snare(bus, t + beat * 3, .4 * G);k.hat(bus, q(3.5), .3 * G);}// the pick-up into the groove
        // Upright bass: root, a chord tone on the swung "and" of 2, root, a chord tone.
        if (!in0) [[0, r, 1.2, .62], [1.5, near(v[1], 38, 50), .45, .45], [2.5, r, .6, .5], [3, near(v[2], 38, 52), .9, .45]].forEach(([b, m, d, vl]) => k.upright(bus, q(b), m, d * beat, vl * G));
        // Boom-bap: kick on 1 and the "and" of 3, snare on 2 and 4, swung hats with ghost notes.
        if (drums) {k.kick(bus, t, .6 * G);k.kick(bus, q(2.5), .5 * G);if (rnd() < .3) k.kick(bus, q(1.5), .3 * G);k.snare(bus, t + beat, .45 * G);k.snare(bus, t + beat * 3, .5 * G);}
        // In the B parts and the solo the ride cymbal takes over ("ding, ding-a-ding"), and the hat only closes on 2 and 4.
        if (sec === 'B' || sec === 'B2' || sec === 'solo') {for (const b of [0, 1, 1.5, 2, 3, 3.5]) k.ride(bus, q(b), (b % 1 ? .3 : .5) * G);k.hat(bus, q(1), .25 * G);k.hat(bus, q(3), .25 * G);}
        else if (!in0) for (let j = 0; j < 8; j++) k.hat(bus, q(j / 2), (j % 2 ? .22 : .35) * G);
        if (drums && rnd() < .5) k.hat(bus, q(3.75), .15 * G);
        // The tune on electric piano (vibes with it later), and a solo over the A chords.
        if (sec === 'A') line(k, bus, 'epiano', t, beat, MA[i], .45 * G, 0, SW);
        if (sec === 'A2') {line(k, bus, 'epiano', t, beat, MA[i], .45 * G, 0, SW);line(k, bus, 'bell', t, beat, MA[i], .3 * G, 0, SW);}
        if (sec === 'B') line(k, bus, 'bell', t, beat, MB[i], .55 * G, 0, SW);
        if (sec === 'B2') {line(k, bus, 'epiano', t, beat, MB[i], .45 * G, 0, SW);line(k, bus, 'bell', t, beat, MB[i], .3 * G, 0, SW);}
        if (sec === 'solo') {
          const tones = v.map(m => near(m + 12, 67, 84)).sort((a, b) => a - b);
          for (let j = 0; j < 8; j++) if (rnd() < .62) k.epiano(bus, q(j / 2), tones[Math.floor(rnd() * tones.length)], beat * .45, (.3 + rnd() * .12) * G);
        }
      }};
  })();

  // ---------- "Drosjefunk" – Løkka Groove Kollektiv: funk for driving (G minor / dorian, 102 bpm, 60 bars = 141.2 s) ----------
  // Clavinet 16ths, a bubbling synth bass, a horn riff you can hum, a synth lead in the B parts and alone in the third A part, tight drums.
  const FUNK = (() => {
    const G = 1.12;
    // [bass root, chord, bass tones (root, octave, fifth, seventh / sixth)]
    const C = {Gm9: [43, [58, 62, 65, 67], [43, 55, 50, 53]], C9: [36, [58, 62, 64, 67], [36, 48, 43, 46]], Ebmaj9: [39, [55, 58, 62, 65], [39, 51, 46, 50]],
      F6: [41, [57, 60, 62, 65], [41, 53, 48, 50]], Cm7: [36, [55, 58, 63, 67], [36, 48, 43, 46]], 'D7#9': [38, [54, 60, 65], [38, 50, 45, 48]]};
    const PA = ['Gm9', 'C9'], PB = ['Ebmaj9', 'F6', 'Gm9', 'Gm9', 'Ebmaj9', 'F6', 'Cm7', 'D7#9'];
    const SECS = [['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['A3', 8], ['A4', 8], ['B2', 8], ['outro', 8]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, A3: PA, A4: PA, outro: PA, B: PB, B2: PB});
    const RIFF = [[[0, 70, .5], [.75, 70, .25], [1.5, 72, .5], [2, 74, .75], [3, 77, .5], [3.5, 74, .5]], [[0, 76, .5], [.5, 74, .5], [1, 72, 1], [2.5, 70, .5], [3, 67, 1]]];
    const RIFF2 = [RIFF[0], [[0, 76, .5], [.5, 77, .5], [1, 79, 1.5], [3, 77, .5], [3.5, 74, .5]]];
    const MB = [
      [[0, 74, 1.5], [1.5, 75, .5], [2, 79, 1.5], [3.5, 77, .5]], [[0, 74, 1], [1, 72, 1], [2, 69, 2]],
      [[0, 70, 1.5], [1.5, 72, .5], [2, 74, 1], [3, 77, 1]], [[0, 79, 2.5], [3, 77, .5], [3.5, 74, .5]],
      [[0, 74, 1.5], [1.5, 75, .5], [2, 79, 1], [3, 82, 1]], [[0, 81, 1.5], [1.5, 79, .5], [2, 77, 2]],
      [[0, 75, 1], [1, 74, 1], [2, 72, 1], [3, 70, 1]], [[0, 77, 2], [2, 81, 1], [3, 84, 1]]];
    // The third A part: the synth takes the tune alone, a question and an answer (then the toms).
    const MA3 = [
      [[0, 79, .5], [.5, 77, .5], [1, 74, 1], [2.5, 77, .5], [3, 79, 1]], [[0, 76, 1.5], [1.5, 74, .5], [2, 72, 1], [3, 70, 1]],
      [[0, 79, .5], [.5, 82, .5], [1, 81, 1], [2.5, 79, .5], [3, 77, 1]], [[0, 76, 2], [2.5, 74, .5], [3, 72, 1]],
      [[0, 79, .5], [.5, 77, .5], [1, 74, 1], [2.5, 77, .5], [3, 79, 1]], [[0, 76, 1.5], [1.5, 74, .5], [2, 72, 1], [3, 70, 1]],
      [[0, 74, .5], [.5, 77, .5], [1, 79, 1]], [[0, 76, .5], [.5, 79, .5], [1, 82, 1]]];
    const BASS = [[0, 0, .4], [.75, 0, .2], [1, 1, .2], [1.5, 2, .4], [2, 0, .4], [2.75, 3, .2], [3, 0, .3], [3.5, 1, .2], [3.75, 2, .2]];
    const CLAV = [[0, .9], [.5, .6], [.75, .5], [1.5, .7], [2.25, .55], [2.5, .7], [3, .6], [3.75, .5]];
    return {title: 'Drosjefunk', artist: 'Løkka Groove Kollektiv', style: 'funk', bpm: 102, beats: 4, bars: 60, open: true,
      when: {time: ['day', 'evening'], drive: true, place: ['city']},
      meta: {key: 'G minor (dorian)', scale: pcs('G A Bb C D Eb E F'), strong: [0, 2], melody: ['stab', 'sawlead'], melodyVel: .55, bass: ['sub'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [, v, bt] = chord(bar), s = beat / 4;
        const groove = !(sec === 'outro' && i >= 6), horns = (sec === 'A' && i >= 4) || sec === 'A2' || sec === 'A4' || (sec === 'outro' && i < 6);
        // Bass: 16th-note funk line on chord tones.
        BASS.forEach(([b, ix, d], j) => k.sub(bus, t + b * beat, bt[ix], d * beat, (j === 0 ? .7 : .5) * G, 1300));
        // Drums: kick 1, the "and" of 2, the "a" of 3; snare 2 and 4 with ghost notes; 16th hats, an open hat on the "and" of 4.
        k.kick(bus, t, .62 * G);k.kick(bus, t + beat * 1.5, .5 * G);k.kick(bus, t + beat * 2.75, .45 * G);
        if (sec !== 'intro' || i >= 2) {k.snare(bus, t + beat, .55 * G);k.snare(bus, t + beat * 3, .6 * G);k.snare(bus, t + beat * 1.75, .14 * G);k.snare(bus, t + beat * 3.25, .12 * G);}
        // (8ths in the first half of the bar, 16ths in the second: the bar leans forward, and there are fewer notes to plan)
        for (let j = 0; j < 16; j++) if (j !== 14 && (j >= 8 || j % 2 === 0)) k.hat(bus, t + j * s, (j % 4 === 0 ? .32 : j % 2 ? .14 : .22) * G);
        k.hat(bus, t + beat * 3.5, .35 * G, true);
        if (sec === 'A3' && i >= 6) for (let j = 0; j < 8; j++) k.tom(bus, t + (2 + j / 4) * beat, 50 - j, (.35 + j * .04) * G);
        // Clavinet chops (from the third bar of the intro): three notes on the accents, two (the outer ones) between them.
        if ((sec !== 'intro' || i >= 2) && groove) CLAV.forEach(([b, vl]) => {const c = v.slice(-3);strum(k, bus, 'clav', t + b * beat, vl >= .7 ? c : [c[0], c[2]], s * .7, vl * .55 * G, .004);});
        // The horn riff; in the last A part and the outro a second horn doubles it an octave down. The synth lead in the B parts.
        if (horns) {const rf = (sec === 'A2' || sec === 'A4') && i % 4 >= 2 ? RIFF2 : RIFF, two = sec === 'A4' || sec === 'outro';line(k, bus, 'stab', t, beat, rf[i % 2], (two ? .7 : .78) * G);if (two) line(k, bus, 'stab', t, beat, rf[i % 2], .45 * G, -12);}
        if (sec === 'A3') line(k, bus, 'sawlead', t, beat, MA3[i], .55 * G, 0);
        if (sec === 'B') {line(k, bus, 'sawlead', t, beat, MB[i], .55 * G, 0);v.forEach(m => k.pad(bus, t, m, beat * 4, .35 * G, 1100));}
        if (sec === 'B2') {line(k, bus, 'sawlead', t, beat, MB[i], .6 * G, 0);if (i % 2) strum(k, bus, 'stab', t + beat * 3.5, v.slice(-3), beat * .4, .5 * G, .003);}
      }};
  })();

  // ---------- "Seterdans" – Spelemannslaget Hasle: a Nordic folk tune (D dorian, 3/4 springar, 126 bpm, 96 bars = 137.1 s) ----------
  // Fiddle tune over a drone (D and A), foot stamps on every beat, a plucked harp-like accompaniment. The beats lean like a
  // springar: the first a little long, the second short.
  const FOLK = (() => {
    const G = 1;
    const C = {Dm: [38, [57, 62, 65]], C: [36, [55, 60, 64]], F: [41, [57, 60, 65]], Am: [45, [57, 60, 64]], G: [43, [55, 59, 62]], A: [45, [57, 61, 64]]};
    const PA = ['Dm', 'Dm', 'C', 'Dm', 'Dm', 'F', 'C', 'Dm'], PB = ['F', 'C', 'Dm', 'Am', 'F', 'C', 'G', 'A'];
    const SECS = [['intro', 8], ['A', 8], ['A2', 8], ['B', 8], ['B2', 8], ['inter', 8], ['A3', 8], ['A4', 8], ['C', 8], ['B3', 8], ['B4', 8], ['outro', 8]], F = form(SECS);
    const chord = chordFn(F, C, {intro: ['Dm'], A: PA, A2: PA, A3: PA, A4: PA, C: PA, inter: PA, B: PB, B2: PB, B3: PB, B4: PB, outro: ['Dm', 'Dm', 'C', 'Dm', 'Dm', 'Dm', 'C', 'Dm']});
    // The springar lilt: where beat b of the bar really falls.
    const lilt = b => b < 1 ? b * 1.08 : b < 2 ? 1.08 + (b - 1) * .9 : 1.98 + (b - 2) * 1.02;
    const fline = (k, bus, voice, t, beat, notes, vel, shift = 0) => {for (const [b, m, d] of notes) k[voice](bus, t + lilt(b) * beat, m + shift, d * beat, vel);};
    const MA = [
      [[0, 74, .5], [.5, 76, .5], [1, 77, .5], [1.5, 76, .5], [2, 74, 1]], [[0, 69, .5], [.5, 74, .5], [1, 77, 1], [2, 81, 1]],
      [[0, 79, .5], [.5, 77, .5], [1, 76, .5], [1.5, 74, .5], [2, 72, 1]], [[0, 74, 1.5], [1.5, 76, .5], [2, 77, 1]],
      [[0, 81, .5], [.5, 79, .5], [1, 77, .5], [1.5, 79, .5], [2, 81, 1]], [[0, 84, 1], [1, 81, .5], [1.5, 77, .5], [2, 72, 1]],
      [[0, 76, .5], [.5, 77, .5], [1, 79, 1], [2, 76, .5], [2.5, 72, .5]], [[0, 74, 2], [2, 69, 1]]];
    const MA2 = MA.slice(0, 7).concat([[[0, 74, 3]]]);
    const MB = [
      [[0, 77, .5], [.5, 81, .5], [1, 84, 1], [2, 81, 1]], [[0, 79, .5], [.5, 76, .5], [1, 72, 1], [2, 76, 1]],
      [[0, 77, 1], [1, 74, .5], [1.5, 77, .5], [2, 81, 1]], [[0, 76, 2], [2, 72, 1]],
      [[0, 77, .5], [.5, 81, .5], [1, 84, .5], [1.5, 86, .5], [2, 84, 1]], [[0, 79, 1], [1, 76, 1], [2, 79, 1]],
      [[0, 83, 1], [1, 79, .5], [1.5, 74, .5], [2, 71, 1]], [[0, 73, 1.5], [1.5, 76, .5], [2, 69, 1]]];
    const INTRO = [[[0, 62, 3]], [[0, 69, 3]], [[0, 65, 1.5], [1.5, 67, 1.5]], [[0, 69, 3]], [[0, 74, 3]], [[0, 72, 1.5], [1.5, 69, 1.5]], [[0, 67, 1.5], [1.5, 64, 1.5]], [[0, 69, 3]]];
    return {title: 'Seterdans', artist: 'Spelemannslaget Hasle', style: 'Nordic folk', bpm: 126, beats: 3, bars: 96, open: true,
      when: {place: ['nature'], time: ['morning', 'day', 'evening']},
      meta: {key: 'D dorian', scale: pcs('D E F G A B C'), strong: [0], melody: ['fiddle'], melodyVel: .6, bass: ['upright'], gain: G, sections: SECS, chord, lilt},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), len = beat * 3, at = b => t + lilt(b) * beat;
        // The drone: D and A, renewed every four bars.
        if (bar % 4 === 0) {k.drone(bus, t, 38, len * 4, .7 * G);k.pad(bus, t, 57, len * 4, .45 * G, 600);}
        const stamps = sec !== 'intro' && sec !== 'inter' && !(sec === 'outro' && i >= 4);
        if (stamps || (sec === 'intro' && i >= 4)) {k.kick(bus, at(0), .5 * G);k.kick(bus, at(1), .28 * G);k.kick(bus, at(2), .34 * G);}
        if (stamps) {k.upright(bus, at(0), r, beat * .9, .55 * G);k.pluck(bus, at(1), v[1], beat * .6, .3 * G);k.pluck(bus, at(2), v[2], beat * .6, .3 * G);}
        if (stamps && i % 2 === 1) k.shaker(bus, at(2.5), .35 * G);
        // The fiddle (and its friends).
        if (sec === 'intro') fline(k, bus, 'fiddle', t, beat, INTRO[i], .5 * G);
        if (sec === 'A' || sec === 'A3') fline(k, bus, 'fiddle', t, beat, MA[i], .7 * G);
        if (sec === 'A2' || sec === 'A4') {fline(k, bus, 'fiddle', t, beat, MA2[i], .7 * G);fline(k, bus, 'pluck', t, beat, MA2[i], .25 * G, -12);}
        if (sec === 'B' || sec === 'B3') fline(k, bus, 'fiddle', t, beat, MB[i], .72 * G);
        if (sec === 'B2' || sec === 'B4') {fline(k, bus, 'fiddle', t, beat, MB[i], .72 * G);fline(k, bus, 'bell', t, beat, MB[i], .2 * G);}
        if (sec === 'inter') {fline(k, bus, 'pluck', t, beat, MA[i], .5 * G);fline(k, bus, 'bell', t, beat, MA[i], .2 * G);}
        if (sec === 'C') {fline(k, bus, 'fiddle', t, beat, MA2[i], .55 * G, -12);fline(k, bus, 'bell', t, beat, MA2[i], .4 * G);}
        if (sec === 'outro') fline(k, bus, 'fiddle', t, beat, INTRO[(i + 4) % 8], .45 * G);
      }};
  })();

  // ---------- "Etter midnatt" – Stille Gater: ambient late night (Db major, 60 bpm, 36 bars = 144 s) ----------
  // Slow pad swells (a chord every two bars), a deep soft bass, bells, a few felt piano notes, almost no drums.
  const NIGHT = (() => {
    const G = 1.35;
    const C = {Dbmaj9: [37, [56, 60, 63, 65]], Bbm9: [46, [56, 61, 65, 70]], Gbmaj9: [42, [58, 61, 65, 68]], Absus4: [44, [56, 61, 63, 68]], Ab: [44, [56, 60, 63, 68]],
      Fm7: [41, [56, 60, 63, 68]], Ebm9: [39, [54, 58, 61, 65]]};
    const PA = ['Dbmaj9', 'Dbmaj9', 'Bbm9', 'Bbm9', 'Gbmaj9', 'Gbmaj9', 'Absus4', 'Ab'], PB = ['Fm7', 'Fm7', 'Bbm9', 'Bbm9', 'Ebm9', 'Ebm9', 'Absus4', 'Ab'];
    const SECS = [['intro', 4], ['A', 8], ['B', 8], ['A2', 8], ['outro', 8]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, B: PB, outro: PA});
    const MA = [[[0, 77, 2], [2, 80, 2]], [[0, 75, 3], [3, 72, 1]], [[0, 73, 2], [2, 77, 2]], [[0, 72, 4]], [[0, 70, 1], [1, 73, 1], [2, 77, 2]], [[0, 72, 3], [3, 70, 1]], [[0, 68, 2], [2, 73, 2]], [[0, 72, 4]]];
    const MB = [[[0, 80, 1.5], [1.5, 77, .5], [2, 75, 2]], [[0, 72, 4]], [[0, 73, 1.5], [1.5, 77, .5], [2, 80, 2]], [[0, 84, 3], [3, 82, 1]], [[0, 82, 2], [2, 80, 2]], [[0, 77, 4]], [[0, 75, 2], [2, 73, 2]], [[0, 72, 2], [2, 68, 2]]];
    return {title: 'Etter midnatt', artist: 'Stille Gater', style: 'ambient night', bpm: 60, beats: 4, bars: 36, open: true,
      when: {time: ['night'], need: ['time']},
      meta: {key: 'Db major', scale: pcs('Db Eb F Gb Ab Bb C'), strong: [0, 2], melody: ['bell', 'piano'], bass: ['bass'], gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], ch = chord(bar), [r, v] = ch, len = beat * 4;
        // Pad and bass: a new chord every two bars (one bar each for the sus4 and its major chord).
        if (ch !== chord((bar + 35) % 36)) {const two = chord((bar + 1) % 36) === ch ? 2 : 1;v.forEach(m => k.pad(bus, t, m, len * two + .2, (sec === 'B' ? .75 : .85) * G, sec === 'A2' ? 1000 : 700));k.bass(bus, t, r, len * two * .95, .42 * G);}
        // Twinkles: a high chord tone now and then.
        if (rnd() < .55) k.bell(bus, t + Math.floor(rnd() * 8) * beat / 2, v[Math.floor(rnd() * v.length)] + 24, beat, .12 * G);
        // A soft heartbeat in the B part, that is all the drums.
        if (sec === 'B' && i % 2 === 0) {k.kick(bus, t, .16 * G);k.kick(bus, t + beat * .4, .1 * G);}
        if (sec === 'A') line(k, bus, 'bell', t, beat, MA[i], .45 * G);
        if (sec === 'B') line(k, bus, 'piano', t, beat, MB[i], .42 * G);
        if (sec === 'A2') {line(k, bus, 'bell', t, beat, MA[i], .5 * G);if (i % 2 === 0) line(k, bus, 'piano', t, beat, MA[i], .22 * G, -12);}// (the piano answers from below every other bar, on chord tones)
        if (sec === 'outro' && i < 4) line(k, bus, 'bell', t, beat, MA[i + 4], .3 * G);
      }};
  })();

  // ---------- "Pikselparken" – Bitbyen: a chiptune for fun (C major, 140 bpm, 80 bars = 137.1 s) ----------
  // Square-wave lead (with a harmony a third below later), triangle bass, fast square arpeggios, chip drums; a bridge in Ab - Bb.
  const CHIP = (() => {
    const G = 1.06;
    const C = {C: [36, [60, 64, 67]], Am: [45, [57, 60, 64]], F: [41, [57, 60, 65]], G: [43, [55, 59, 62]], Dm: [38, [57, 62, 65]], Em: [40, [55, 59, 64]], Ab: [44, [56, 60, 63]], Bb: [46, [58, 62, 65]]};
    const PA = ['C', 'Am', 'F', 'G'], PB = ['Dm', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'], PBR = ['Ab', 'Bb', 'C', 'C'];
    const SECS = [['intro', 4], ['A', 8], ['A2', 8], ['B', 8], ['A3', 8], ['bridge', 8], ['B2', 8], ['A4', 8], ['break', 8], ['A5', 8], ['outro', 4]], F = form(SECS);
    const chord = chordFn(F, C, {intro: PA, A: PA, A2: PA, A3: PA, A4: PA, A5: PA, break: PA, outro: PA, B: PB, B2: PB, bridge: PBR});
    const MA = [
      [[0, 76, .5], [.5, 79, .5], [1, 84, 1], [2, 83, .5], [2.5, 84, .5], [3, 79, 1]], [[0, 81, 1.5], [1.5, 79, .5], [2, 76, 1], [3, 72, 1]],
      [[0, 77, .5], [.5, 81, .5], [1, 84, 1], [2, 81, .5], [2.5, 79, .5], [3, 77, 1]], [[0, 79, 2], [2, 74, 1], [3, 71, 1]],
      [[0, 76, .5], [.5, 79, .5], [1, 84, 1], [2, 86, .5], [2.5, 84, .5], [3, 88, 1]], [[0, 86, 1], [1, 84, .5], [1.5, 81, .5], [2, 76, 2]],
      [[0, 77, .5], [.5, 76, .5], [1, 77, .5], [1.5, 81, .5], [2, 79, 1], [3, 74, 1]], [[0, 74, 2], [2, 71, 1], [3, 72, 1]]];
    const MB = [
      [[0, 74, 1], [1, 77, 1], [2, 81, 1.5], [3.5, 79, .5]], [[0, 79, 1], [1, 74, 1], [2, 71, 2]],
      [[0, 76, 1], [1, 79, 1], [2, 83, 1.5], [3.5, 81, .5]], [[0, 81, 2], [2, 76, 2]],
      [[0, 77, .5], [.5, 79, .5], [1, 81, 1], [2, 84, 1], [3, 81, 1]], [[0, 83, 1.5], [1.5, 81, .5], [2, 79, 1], [3, 77, 1]],
      [[0, 76, 1], [1, 79, 1], [2, 84, 2]], [[0, 84, 3], [3.5, 79, .5]]];
    // Another second half for the A tune (the third and the fifth time).
    const MA2 = MA.slice(0, 4).concat([
      [[0, 79, .5], [.5, 84, .5], [1, 88, 1], [2, 86, .5], [2.5, 84, .5], [3, 79, 1]], [[0, 81, 1], [1, 84, .5], [1.5, 81, .5], [2, 76, 2]],
      [[0, 77, .5], [.5, 81, .5], [1, 84, .5], [1.5, 81, .5], [2, 77, 1], [3, 81, 1]], [[0, 79, 2], [2, 83, 1], [3, 86, 1]]]);
    const MBR = [[[0, 75, 1], [1, 80, 1], [2, 84, 2]], [[0, 82, 1], [1, 77, 1], [2, 86, 2]], [[0, 84, 4]], [[0, 79, 2], [2, 84, 2]]];
    const MBRH = [[[0, 72, 1], [1, 75, 1], [2, 80, 2]], [[0, 77, 1], [1, 74, 1], [2, 82, 2]], [[0, 79, 4]], [[0, 76, 2], [2, 79, 2]]];// (the bridge's harmony: chord tones below)
    // A third below in the key (C major).
    const S = [0, 2, 4, 5, 7, 9, 11];
    const third = m => {const o = Math.floor(m / 12), p = m % 12, i = S.indexOf(p);if (i < 0) return m - 3;const j = (i + 5) % 7;return o * 12 + S[j] - (j > i ? 12 : 0);};
    // The harmony note: a chord tone 2-5 semitones under the tune's note, else the third below.
    const under = (m, v) => {let best = null;for (const c of v) for (let x = c; x < m; x += 12) if (m - x >= 2 && m - x <= 5 && (best === null || x > best)) best = x;return best === null ? third(m) : best;};
    return {title: 'Pikselparken', artist: 'Bitbyen', style: 'chiptune', bpm: 140, beats: 4, bars: 80, open: true,
      when: {time: ['day'], place: ['city'], weight: .5},
      meta: {key: 'C major', scale: pcs('C D E F G A B'), strong: [0, 2], melody: ['chip'], melodyLow: 66, melodyVel: .8, bass: ['chip'], bassBelow: 52, gain: G, sections: SECS, chord},
      render(k, bus, bar, t, beat, rnd) {
        const [sec, i] = F[bar], [r, v] = chord(bar), s = beat / 4, e = beat / 2;
        // Arpeggio: chord tones in 16ths, an octave up, soft. Where the lead has its harmony the arpeggio gallops (three 16ths
        // and a rest), so the fullest parts do not plan more notes than the others.
        const two = sec === 'A2' || sec === 'A4' || sec === 'B2' || sec === 'A5';
        for (let j = 0; j < 16; j++) if (!two || j % 4 !== 3) k.chip(bus, t + j * s, v[j % 3] + 12, s * .9, (j % 4 === 0 ? .55 : .38) * G);
        // Triangle bass in eighths: root and octave.
        if (sec !== 'intro' || i >= 1) for (let j = 0; j < 8; j++) k.chip(bus, t + j * e, j % 2 ? r + 12 : r, e * .85, (j % 2 ? .75 : .9) * G, 'triangle');
        // Chip drums.
        const drums = sec !== 'intro' && !(sec === 'outro' && i >= 2);
        if (drums) {k.kick(bus, t, .55 * G);k.kick(bus, t + beat * 2, .5 * G);if (i % 2) k.kick(bus, t + beat * 2.5, .35 * G);k.snare(bus, t + beat, .4 * G);k.snare(bus, t + beat * 3, .45 * G);}
        else if (sec === 'intro' && i >= 2) {k.kick(bus, t, .5 * G);k.kick(bus, t + beat * 2, .45 * G);if (i === 3) for (let j = 0; j < 4; j++) k.snare(bus, t + beat * 3 + j * s, (.2 + j * .07) * G);}
        for (let j = 0; j < 4; j++) k.hat(bus, t + (j + .5) * beat, .3 * G);// (the hat on the off-beats)
        if (sec === 'break' && i >= 6) for (let j = 0; j < 16; j++) k.snare(bus, t + j * s, (.12 + j * .02) * G);
        // The lead (and its harmony).
        const lead = {A: MA, A2: MA, A3: MA2, A4: MA, A5: MA2, B: MB, B2: MB}[sec];
        if (lead) line(k, bus, 'chip', t, beat, lead[i], .85 * G);
        if (two) line(k, bus, 'chip', t, beat, lead[i].map(([b, m, d]) => [b, under(m, v), d]), .5 * G);
        if (sec === 'bridge') {line(k, bus, 'chip', t, beat, MBR[i % 4], .85 * G);line(k, bus, 'chip', t, beat, MBRH[i % 4], .45 * G);}
      }};
  })();

  const defs = {morning: MORNING, nightdrive: NIGHTDRIVE, rain: RAIN, winter: WINTER, summer: SUMMER, jazzhop: JAZZHOP, funk: FUNK, folk: FOLK, night: NIGHT, chip: CHIP};
  const NAMES = Object.keys(defs);
  if (M && M.addTrack) for (const n of NAMES) M.addTrack(n, defs[n]);
  return {defs, NAMES};
});

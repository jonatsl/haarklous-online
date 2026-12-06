/* Which soundtrack the open world plays (issue #325). The tunes themselves are in game-music.js ("Torshov Evening") and
 * music-tracks.js (ten more); this file only chooses.
 *   Automatic (the default): a playlist. A tune plays through once, fades out, and after a short breath the next one fades in.
 *     Which tunes are in the list follows the time of day, the season, the weather, the place (city or nature) and whether you
 *     ride something (`when` of each tune, see fit()). No tune twice in a row.
 *   The car radio (Automatic only): in a car the music is the radio. Three stations, each a style group of the tunes, and
 *     "Radio off". The station is kept for the session (not saved). Out of the car the walking playlist goes on where it was.
 *   Your own pick: one tune by name (it loops) or Off. Saved in haarklous-soundtrack-v1 ({v: 1, pick}); no save = Automatic.
 *   Each player hears their own choice; nothing goes over the network.
 *   Issue #333: the tune that comes next on each deck (the walking playlist, every radio station) is drawn ahead, and the
 *     music is asked to make its first pieces in quiet moments (music.prepare), so a tune that starts is there at once.
 * Pure (Node-tested, tests/soundtrack.test.cjs):
 *   KEY, STATIONS [{id, name, about, tracks}], MAIN_WHEN, timeOfDay(hour, dark) -> 'morning' | 'day' | 'evening' | 'night'
 *   openTracks(tracks) -> names of the open-world tunes · fit(when, c) -> 0..1 · pool(tracks, c) -> [{name, fit, weight}]
 *   choose(tracks, c, recent, rnd, avoid) -> name · stationTracks(station, tracks, c) -> names
 *   read(store, tracks) -> {pick} · write(store, pick) · label(info) -> 'Title – Artist'
 *   c (the conditions): {time, season, weather, place: 'city' | 'nature', drive: bool}
 * GameSoundtrack.create({music, tracks, store, rnd, onStation}) -> soundtrack:
 *   tick(radio, cond) -> the tune to play now (null = silence); radio: in a vehicle with a radio; cond: () => c
 *   idle()            a small game's own music plays: the playlist waits
 *   pick, setPick(p)  'auto' | 'off' | a tune's name
 *   skip(), prev()    the next tune / the one before -> info of the new tune (or null)
 *   station, nextStation() -> the station now on (o.onStation(station) is called: the game plays tuneNoise)
 *   now() -> {name, title, artist, style, seconds, station, pick, radio} · list() -> [{name, title, artist, style}]
 *   onChange(fn)      fn({name, why: 'next' | 'skip' | 'station' | 'radio' | 'walk' | 'pick'}) when another tune is heard
 *   phoneItems(), phoneTitle()   the phone's Music app · test: {nearEnd(barsLeft), state()}
 * GameSoundtrack.tuneNoise(ctx, out, t, level) -> seconds: the short tuning noise between stations (a one-shot that takes
 *   itself off the output when it has ended).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GameSoundtrack = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KEY = 'haarklous-soundtrack-v1';
  // The car radio: invented stations, each a style group of the tunes.
  const STATIONS = [
    {id: 'neon', name: 'Neon 108', about: 'synth, funk and chip tunes', tracks: ['nightdrive', 'funk', 'chip']},
    {id: 'lofi', name: 'Torshov Lo-fi', about: 'calm beats, jazz and piano', tracks: ['main', 'jazzhop', 'rain', 'night']},
    {id: 'fjell', name: 'Fjord og Fjell', about: 'acoustic, folk and bells', tracks: ['morning', 'summer', 'folk', 'winter']},
    {id: 'off', name: 'Radio off', about: '', tracks: []}];
  // Where "Torshov Evening" (game-music.js) fits; the other tunes say it themselves (`when` in music-tracks.js).
  const MAIN_WHEN = {time: ['day', 'evening', 'night']};
  const LEAD = 2.6;// a tune starts to fade this long before its last bar ends (the fade takes 2.5 s)
  const BREATH = 1.5;// silence asked for between two tunes of the playlist (the old one is still fading)

  // The game's clock -> time of day. No clock ("always day") -> day. When it is dark in the afternoon it is evening.
  function timeOfDay(hour, dark = false) {
    if (hour === null || hour === undefined || !Number.isFinite(+hour)) return 'day';
    const h = ((+hour % 24) + 24) % 24;
    if (h >= 22 || h < 5) return 'night';
    if (h < 10) return 'morning';
    if (h < 17) return dark && h >= 14 ? 'evening' : 'day';
    return 'evening';
  }
  const whenOf = (tracks, name) => name === 'main' ? MAIN_WHEN : (tracks[name] && tracks[name].when) || null;
  const openTracks = tracks => Object.keys(tracks || {}).filter(n => n === 'main' || tracks[n].open);
  // How well a tune fits now, 0..1: the share of what it asks for (time, season, weather, place, riding) that is true
  // (smoothed, so a tune that asks for one thing and misses it still beats one that misses three). 1 = everything fits.
  // 0 only when something it needs is not true (the winter tune outside winter): then it is never played.
  function fit(when, c) {
    if (!when) return .5;
    let asked = 0, ok = 0;
    for (const d of ['time', 'season', 'weather', 'place']) {
      if (!when[d]) continue;
      const yes = when[d].includes(c[d]);
      if (!yes && when.need && when.need.includes(d)) return 0;
      asked++;if (yes) ok++;
    }
    if (when.drive !== undefined) {asked++;if (!!when.drive === !!c.drive) ok++;}
    return asked ? (ok + .5) / (asked + .5) : .5;
  }
  // The playlist for these conditions: every tune that fits well (0.65 and up), at least three; a tune made for exactly
  // this (rain, winter, night: it has a `need`, and everything fits) is three times as likely; a tune can ask to be rarer (`weight`).
  function pool(tracks, c) {
    const all = openTracks(tracks).map(name => {const w = whenOf(tracks, name), f = fit(w, c);return {name, fit: f, weight: f * f * (w && w.need && f === 1 ? 3 : 1) * (w && w.weight || 1)};})
      .filter(e => e.fit > 0).sort((a, b) => b.fit - a.fit || (a.name < b.name ? -1 : 1));
    const cut = Math.min(.65, all.length >= 3 ? all[2].fit : 0);// (fewer than three fit well: take the next best too, all that tie)
    return all.filter(e => e.fit >= cut);
  }
  // One of `names` by weight, never the tune that played last (recent[0]), and not the one before it when there is a choice.
  function draw(list, recent, rnd, avoid) {
    if (!list.length) return null;
    let c = list.filter(e => e.name !== recent[0]);
    if (!c.length) return list[0].name;// one tune only: it goes on
    const soft = c.filter(e => e.name !== recent[1] && !avoid.includes(e.name));
    if (soft.length >= 2) c = soft;
    let sum = 0;for (const e of c) sum += e.weight;
    let x = rnd() * sum;for (const e of c) {x -= e.weight;if (x <= 0) return e.name;}
    return c[c.length - 1].name;
  }
  const choose = (tracks, c, recent = [], rnd = Math.random, avoid = []) => draw(pool(tracks, c), recent, rnd, avoid);
  // A station's tunes now: its list, without a tune of another season (the winter bells in July).
  function stationTracks(station, tracks, c) {
    const have = station.tracks.filter(n => n === 'main' ? !!tracks.main : tracks[n] && tracks[n].open);
    const season = have.filter(n => {const w = whenOf(tracks, n);return !(w && w.season && w.need && w.need.includes('season') && !w.season.includes(c.season));});
    return season.length >= 2 ? season : have;
  }
  const clean = (pick, tracks) => pick === 'off' ? 'off' : typeof pick === 'string' && pick !== 'auto' && openTracks(tracks).includes(pick) ? pick : 'auto';
  function read(store, tracks) {
    let d = null;try {d = JSON.parse(store.getItem(KEY));} catch {}
    return {pick: clean(d && typeof d === 'object' ? d.pick : null, tracks)};
  }
  function write(store, pick) {try {store.setItem(KEY, JSON.stringify({v: 1, pick}));} catch {}}
  const label = i => i ? (i.artist ? `${i.title} – ${i.artist}` : i.title) : '–';
  const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

  function create(o) {
    const music = o.music, tracks = o.tracks, store = o.store, rnd = o.rnd || Math.random;
    let pick = read(store, tracks).pick;
    const prog = {};// tune -> {played: bars put on the clock since it began, prevBar}
    const walk = {name: null, recent: [], next: null}, decks = {};// decks: one per radio station; next: the tune drawn ahead
    let station = null, breath = 0, playing = null, onRadio = false, lastDeck = null, lastCond = {time: 'day', season: 'summer', weather: 'clear', place: 'city', drive: false};
    const listeners = [];
    const audioNow = () => music.context ? music.context.currentTime : 0;
    const tell = (name, why) => {for (const f of listeners) try {f({name, why});} catch {}};
    // Count the bars the tune's lane has put on the audio clock; -> when its last bar ends (audio clock), null = not known.
    function endOf(name) {
      const L = music.laneInfo ? music.laneInfo(name) : null, p = prog[name];if (!L || !p) return null;
      p.played += (L.bar - p.prevBar + L.bars) % L.bars;p.prevBar = L.bar;
      // (a lane that waited, during a small game or another deck, has an old nextT: its next bar comes now at the earliest)
      return Math.max(L.nextT, audioNow()) + (L.bars - p.played) * L.barLen;
    }
    function begin(deck, name) {
      deck.name = name;deck.recent = [name, ...deck.recent.filter(n => n !== name)].slice(0, 4);
      if (music.seek) music.seek(name, 0);prog[name] = {played: 0, prevBar: 0};
      if (music.prepare) music.prepare(name, 0, 2, true);// it starts in a moment: its first pieces are made now, during the breath
      planT = -1e9;
    }
    const others = deck => [walk, ...Object.values(decks)].filter(d => d !== deck && d.name).map(d => d.name);
    function candidates(deck) {
      if (deck === walk) return pool(tracks, lastCond);
      const st = STATIONS.find(s => decks[s.id] === deck);
      return stationTracks(st, tracks, lastCond).map(name => ({name, fit: 1, weight: 1}));
    }
    // The tune that comes next on a deck is drawn ahead (issue #333), so the music can make its first pieces in a quiet
    // moment. It is drawn again when the time, the weather or the place has changed since, or it is no longer in the list.
    const condKey = () => JSON.stringify(lastCond);
    function nextOf(deck) {
      const c = candidates(deck), key = condKey();
      if (!(deck.next && deck.nextKey === key && deck.next !== deck.name && c.some(e => e.name === deck.next))) {deck.next = draw(c, deck.recent, rnd, others(deck));deck.nextKey = key;}
      return deck.next;
    }
    function advance(deck, why) {
      const name = nextOf(deck);deck.next = null;
      if (!name) {deck.name = null;return null;}
      begin(deck, name);tell(name, why);return name;
    }
    const deckOf = id => decks[id] || (decks[id] = {name: null, recent: [], next: null});
    function deckNow(radio) {
      if (!radio) return walk;
      if (!station) station = STATIONS[0].id;
      if (station === 'off') return null;
      return deckOf(station);
    }
    // What may be heard next has its first pieces made ahead (every 5 s the wishes are said again; the music makes what
    // is missing): the next tune of the deck that plays, the tune of the other deck (into or out of the car: it goes on
    // where it stopped, or it is that deck's next tune), and one piece of each other station's tune.
    let planT = -1e9;
    function plan(deck, cond) {
      if (!music.prepare) return;
      if (cond) lastCond = cond();
      const ahead = (d, pieces) => {
        if (d.name && d !== deck) music.prepare(d.name, null, pieces);
        else {const n = nextOf(d);if (n && n !== d.name) music.prepare(n, 0, pieces);}
      };
      ahead(deck, 2);
      const radio = deckOf(station && station !== 'off' ? station : STATIONS[0].id), other = deck === walk ? radio : walk;
      ahead(other, 2);
      for (const s of STATIONS) if (s.id !== 'off') {const d = deckOf(s.id);if (d !== deck && d !== other) ahead(d, 1);}
    }
    function tick(radio, cond) {
      onRadio = !!radio && pick === 'auto';
      if (pick === 'off') return (playing = null);
      if (pick !== 'auto') return (playing = pick);
      const deck = deckNow(radio);
      if (!deck) return (playing = null);
      const now = audioNow(), moved = deck !== lastDeck;lastDeck = deck;
      if (!deck.name) {if (cond) lastCond = cond();advance(deck, deck === walk ? 'next' : 'radio');}
      else {
        const end = endOf(deck.name);
        if (end !== null && music.context && now >= end - LEAD) {if (cond) lastCond = cond();advance(deck, 'next');breath = now + BREATH;}
        else if (moved) tell(deck.name, deck === walk ? 'walk' : 'radio');// into or out of the car
      }
      if (now - planT > 5 || now < planT) {planT = now;plan(deck, cond);}
      return (playing = now < breath ? null : deck.name);
    }
    function idle() {onRadio = false;}
    function setPick(p) {
      p = clean(p, tracks);if (p === pick) return pick;
      pick = p;write(store, pick);breath = 0;
      if (p !== 'auto' && p !== 'off') {if (p !== playing && music.seek) {music.seek(p, 0);if (music.prepare) music.prepare(p, 0, 2, true);}tell(p, 'pick');}
      return pick;
    }
    const info = name => {const i = name && tracks[name];return i ? {name, title: i.title, artist: i.artist || '', style: i.style || '', seconds: i.seconds} : null;};
    const list = () => openTracks(tracks).map(info);
    // The next tune (dir 1) or the one before (dir -1). A tune of your own pick: the next one in the list becomes the pick.
    function step(dir) {
      if (pick === 'off') return null;
      breath = 0;
      if (pick !== 'auto') {const names = openTracks(tracks), i = names.indexOf(pick);pick = names[(i + dir + names.length) % names.length];write(store, pick);if (music.seek) music.seek(pick, 0);if (music.prepare) music.prepare(pick, 0, 2, true);tell(pick, 'skip');return info(pick);}
      const deck = deckNow(onRadio);if (!deck) return null;
      if (dir < 0 && deck.recent[1]) {const back = deck.recent[1];deck.recent = deck.recent.slice(2);begin(deck, back);tell(back, 'skip');return info(back);}
      return info(advance(deck, 'skip'));
    }
    function nextStation(dir = 1) {
      const i = Math.max(0, STATIONS.findIndex(s => s.id === (station || STATIONS[0].id)));
      const st = STATIONS[(i + dir + STATIONS.length) % STATIONS.length];station = st.id;
      breath = audioNow() + .9;// the tuning noise, then the station
      if (o.onStation) o.onStation(st);
      const d = deckNow(true);lastDeck = d;
      if (d && !d.name) advance(d, 'station');else if (d) tell(d.name, 'station');
      return st;
    }
    function now() {
      const st = onRadio ? STATIONS.find(s => s.id === (station || STATIONS[0].id)) : null, deck = pick === 'auto' ? deckNow(onRadio) : null;
      const name = pick === 'off' ? null : pick !== 'auto' ? pick : deck ? deck.name : null;
      return Object.assign({name: null, title: '', artist: '', style: '', seconds: 0}, info(name), {station: st, pick, radio: onRadio});
    }
    // The phone's Music app (a list in the phone's own style): now playing, next / before, the mode, the tunes.
    function phoneTitle() {const n = now();return `🎵 Music · ${n.name ? n.title : pick === 'off' ? 'off' : n.station && n.station.id === 'off' ? 'radio off' : '…'}`;}
    function phoneItems() {
      const n = now(), items = [];
      items.push({text: n.name ? `♪ ${n.title}` : pick === 'off' ? 'The soundtrack is off' : 'Nothing is playing', sub: n.name ? `${n.artist} · ${n.style} · ${clock(n.seconds)}${n.station ? ` · 📻 ${n.station.name}` : ''}` : '', off: true, act() {}});
      if (pick !== 'off') {items.push({text: '⏭ Next tune', keep: true, act: () => step(1)});items.push({text: '⏮ The tune before', keep: true, act: () => step(-1)});}
      if (n.radio) items.push({text: `📻 ${n.station.name}`, sub: 'Car radio: choose to change the station', keep: true, act: () => {nextStation();}});
      items.push({text: `${pick === 'auto' ? '● ' : '○ '}Automatic`, sub: 'A playlist for the time and the place; the radio in a car', keep: true, act: () => setPick('auto')});
      for (const t of list()) items.push({text: `${pick === t.name ? '● ' : '○ '}${t.title}`, sub: `${t.artist ? t.artist + ' · ' : ''}${t.style || ''}`, keep: true, act: () => setPick(t.name)});
      items.push({text: `${pick === 'off' ? '● ' : '○ '}Off`, sub: 'No soundtrack (the small games keep their music)', keep: true, act: () => setPick('off')});
      items.push({text: 'Close', act() {}});
      return items;
    }
    const test = {
      // Jump near the end of the tune that plays (the test hook: the rule itself is not changed). The bars already on the
      // audio clock still play first, then the last `barsLeft` bars.
      nearEnd(barsLeft = 2) {const n = playing, L = n && music.laneInfo ? music.laneInfo(n) : null;if (!L) return null;const b = Math.max(0, L.bars - barsLeft);music.seek(n, b);prog[n] = {played: b, prevBar: b};return {name: n, endsIn: +(endOf(n) - audioNow()).toFixed(2)};},
      state: () => ({pick, station, playing, walk: {...walk}, decks: JSON.parse(JSON.stringify(decks)), breath, onRadio, cond: lastCond, prog: JSON.parse(JSON.stringify(prog))})};
    return {tick, idle, setPick, skip: () => step(1), prev: () => step(-1), nextStation, now, list, phoneItems, phoneTitle, test,
      onChange(fn) {listeners.push(fn);}, reload() {pick = read(store, tracks).pick;},
      get pick() {return pick;}, get station() {return station;}, get playing() {return playing;}};
  }

  // The tuning noise between stations: hiss through a moving band-pass and a whistle that slides (0.55 s). One-shot: every
  // source stops, and the sound takes itself off the output when it has ended.
  function tuneNoise(ctx, out, t, level = 1) {
    const dur = .55, len = Math.ceil(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const kr = p => {try {p.automationRate = 'k-rate';} catch {}};
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), w = ctx.createOscillator(), wg = ctx.createGain(), amp = ctx.createGain();
    n.buffer = buf;bp.type = 'bandpass';bp.Q.value = 2.2;kr(bp.frequency);kr(w.frequency);
    bp.frequency.value = 900;bp.frequency.setValueAtTime(900, t);bp.frequency.linearRampToValueAtTime(3400, t + dur * .45);bp.frequency.linearRampToValueAtTime(1500, t + dur);
    w.type = 'sine';w.frequency.value = 2600;w.frequency.setValueAtTime(2600, t);w.frequency.exponentialRampToValueAtTime(700, t + dur * .5);w.frequency.exponentialRampToValueAtTime(1900, t + dur);// (.value too: a k-rate value set only by an event at t is 440 Hz until the next block; issue #333)
    wg.gain.value = .12;const g = amp.gain, pk = .22 * level;// (peak about -18 dB at the default music volume: heard over the tune that fades, not a jump)
    g.setValueAtTime(0, t);g.linearRampToValueAtTime(pk, t + .02);g.setValueAtTime(pk, t + dur * .3);g.linearRampToValueAtTime(pk * .35, t + dur * .5);g.linearRampToValueAtTime(pk * .8, t + dur * .7);g.linearRampToValueAtTime(0, t + dur);
    n.connect(bp).connect(amp);w.connect(wg).connect(amp);amp.connect(out);
    n.start(t);n.stop(t + dur);w.start(t);w.stop(t + dur + .02);
    w.onended = () => {try {amp.disconnect();} catch {}};
    return dur;
  }
  return {KEY, STATIONS, MAIN_WHEN, LEAD, BREATH, timeOfDay, openTracks, fit, pool, choose, stationTracks, read, write, label, clock, create, tuneNoise};
});

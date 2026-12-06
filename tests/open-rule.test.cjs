// Everything is always open (issue #332; the owner: "stop abiding the real times for when things are open. Let me buy stuff
// and do stuff whenever I want."). Two parts:
//
// A. The one rule (open-rule.js) and every pure question that asks it, at four set hours and in midsummer, with the clock
//    faked: places, alcohol in pubs / Vinmonopolet / grocery shops / the minigolf bar, the climbing staff, Frognerbadet, the
//    rinks and ponds, the ski hill, the Christmas-tree job, and trams / buses / the metro round the clock.
//
// B. The guard: it reads the game's own source files and fails when
//    1. a file reads the hour, the weekday, the month or the date of the clock (Date's getHours / getDay / getMonth / getDate
//       and their UTC forms; the game clock's osloHour, osloDate(, serviceDay(, isNight(, matchDay() and is not in the list
//       CLOCK below with exactly that many reads and a reason. You cannot compare the hour without reading it, so a new
//       shop with its own opening hours, or a new "only on Sundays", fails here. The count is of the whole file, comments
//       too (a comment that names one of these counts as one). What is in the list today: clocks on the screen, the sky,
//       the timetable's grid, dates in saves and day tickets, prices by the hour, the look of a season.
//    2. a text for the player says that something is closed, opens later, or is sold only at some hours (the phrases in
//       WORDS), unless it is in KEPT with a reason.
//    3. OpenRule.open(...) is called with a kind that is not in OpenRule.KINDS, or a kind in KINDS is asked by nobody.
//    4. open-rule.js is not loaded before the scripts that ask it.
//    What it cannot check: a gate that reads no clock at all (say, one that asks the weather), and a refusal worded in a
//    way WORDS does not know.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
global.window = global;

const OR = require('../open-rule.js');
const GP = require('../game-places.js');
require('../game-shops.js');
const GS = global.GameShops;
const MG = require('../game-minigolf.js');
const GC = require('../game-climbing.js');
const WF = require('../water-fun.js');
const IR = require('../ice-rules.js');
const WS = require('../winter-sports.js');
const OJ = require('../oddjobs.js');
const TT = require('../transit-timetable.js');
const PLACES = require('../places-data.js');
const TRANSIT = require('../transit-data.js');

// The four hours of the issue (local time, as the game reads the clock), and a summer night for the seasons.
const MOMENTS = {
  'Wednesday 03:00 at night': new Date(2026, 11, 9, 3, 0),
  'Sunday 08:30 in the morning': new Date(2026, 11, 13, 8, 30),
  'Tuesday 12:00 noon': new Date(2026, 11, 8, 12, 0),
  'Friday 23:30': new Date(2026, 11, 11, 23, 30),
  'Sunday 5 July 03:00': new Date(2026, 6, 5, 3, 0)
};
function atEach(t, fn) {
  for (const [name, d] of Object.entries(MOMENTS)) {
    t.mock.timers.enable({apis: ['Date'], now: d.getTime()});
    try {assert.equal(new Date().getHours(), d.getHours(), 'the clock is faked');fn(name);} finally {t.mock.timers.reset();}
  }
}

// ======================================================================================================================
// A. The rule
// ======================================================================================================================
test('the one rule: every kind is open, at every hour; an unknown kind is an error', t => {
  assert.ok(Object.keys(OR.KINDS).length >= 6);
  atEach(t, name => {for (const k of Object.keys(OR.KINDS)) assert.equal(OR.open(k), true, `${k} · ${name}`);});
  assert.throws(() => OR.open('sundays'), /unknown kind/);
  assert.throws(() => OR.open(), /unknown kind/);
  assert.match(OR.note('man–fre 10–20'), /Always open in the game · real hours: man–fre 10–20/);
  assert.equal(OR.note(''), 'Always open in the game');
  assert.ok(OR.PLATE.open && OR.PLATE.real);
});

test('every walk-in place is open and sells everything on its menu at the four hours', t => {
  const places = GP.decode(PLACES);
  assert.ok(places.length > 80);
  // the real hours are still read from the data (a fact for the door plate): most places have them
  assert.ok(places.filter(p => p.hoursText).length > places.length * .8);
  atEach(t, name => {
    assert.equal(GP.openAt(), true, name);
    for (const [kind, K] of Object.entries(GP.KINDS)) for (const it of K.menu || []) assert.deepEqual(GP.serving(it, 0), {ok: true}, `${kind}: ${it.name} · ${name}`);
  });
  // wine, beer and spirits, as Vinmonopolet and a pub sell them
  atEach(t, name => {for (const group of [1, 2, 3]) assert.deepEqual(GP.serving({group}, 0), {ok: true}, `group ${group} · ${name}`);});
  // what is left has nothing to do with the clock
  assert.deepEqual(GP.serving({group: 1}, GP.DRUNK_LIMIT), {ok: false, why: 'drunk'});
  assert.deepEqual(GP.serving({name: 'brus'}, GP.DRUNK_LIMIT), {ok: true});
  assert.equal(GP.monopolet, undefined, 'the Vinmonopolet hours rule is gone');
});

test('beer in a grocery shop, the minigolf bar and the climbing staff at the four hours', t => {
  atEach(t, name => {
    assert.equal(GS.beerAllowed(), true, name);
    for (const it of MG.BAR_MENU) assert.deepEqual(MG.serving(it, {drunk: 0}), {ok: true}, `${it.name} · ${name}`);
    assert.equal(GC.staffedAt(), true, name);assert.equal(GC.openAt(), true, name);
  });
  assert.equal(MG.serving(MG.BAR_MENU.find(i => i.group), {drunk: 75}).why, 'drunk');
  assert.equal(MG.isOpen, undefined);
});

test('seasons do not close anything: Frognerbadet, the rinks and ponds, the ski hill, the Christmas-tree job', t => {
  const rink = {made: true}, pond = {made: false};
  atEach(t, name => {
    assert.equal(WF.frognerOpen().open, true, name);
    for (const w of [{temp: 25}, {temp: null}, {temp: 3}, {temp: -2}, {temp: -10}, {temp: 5, snow: 1}]) for (const S of [rink, pond]) {
      const st = IR.status(S, {...w, date: new Date()});
      assert.equal(st.open, true, `${S.made ? 'rink' : 'pond'} ${JSON.stringify(w)} · ${name}`);assert.notEqual(st.ice, 'none');assert.ok(st.why);
    }
    for (const cond of [null, {mode: 'real'}, {mode: 'mine', season: 'summer'}, {mode: 'mine', season: 'winter'}, {mode: 'mine', season: 'may17'}]) assert.equal(WS.season(cond, Date.now()).hill, true, name);
    for (const j of OJ.JOBS) assert.equal(OJ.inSeason(j), true, `${j.id} · ${name}`);
  });
  assert.ok(OJ.JOBS.some(j => j.season), 'the Christmas-tree job is still marked as a season job (a fact)');
  // the weather still says which ice a pond has; the ski tracks still have snow only in winter (roller skis else)
  assert.equal(IR.status(pond, {temp: -2, date: new Date(2026, 0, 10)}).ice, 'thin');
  assert.equal(IR.status(pond, {temp: 20, date: new Date(2026, 6, 10)}).game, true);
  assert.equal(WS.season({mode: 'mine', season: 'summer'}).snow, false);assert.equal(WS.season({mode: 'mine', season: 'winter'}).snow, true);
});

test('trams, buses and the metro run round the clock, every day, at the day\'s headway', () => {
  const N = TT.decode(TRANSIT);
  assert.ok(N.lines.length > 50);
  for (const line of N.lines) {
    const head = line.hw.day || line.hw.night || 30, P = TT.periods(line, 0);
    assert.deepEqual(P, [[240, 1680, head]], `${line.ref}: one period, the whole service day`);
    assert.ok(head <= 30, `${line.ref}: at most 30 minutes between departures`);
  }
  // a week of departures of every line's first direction: never a gap longer than its headway (also across midnight and 04:00)
  const day0 = TT.serviceDay(new Date(2026, 11, 7, 12).getTime()).day;// Monday 7 December 2026
  for (const line of N.lines) {
    const d = line.dirs[0], head = (line.hw.day || line.hw.night || 30) * 60000, all = [];
    for (let k = 0; k < 7; k++) all.push(...TT.departures(d, day0 + k));
    assert.ok(all.length >= 7 * 24 * 2 - 1, `${line.ref}: ${all.length} departures in a week`);
    for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] <= head + 1000 && all[i] > all[i - 1], `${line.ref}: a gap of ${(all[i] - all[i - 1]) / 60000} min`);
  }
  // at the four hours something is on the way on every line, and a stop has a next arrival within the headway
  for (const [name, date] of Object.entries(MOMENTS)) {
    const ms = date.getTime();
    for (const line of N.lines) {
      const d = line.dirs[0], head = (line.hw.day || line.hw.night || 30) * 60000;
      const si = d.stops.findIndex(s => s.place), next = TT.nextArrivals(d, si, ms, 1)[0];
      assert.ok(next - ms <= head + 60000, `${line.ref} at ${name}: next in ${Math.round((next - ms) / 60000)} min`);
    }
  }
});

// ======================================================================================================================
// B. The guard
// ======================================================================================================================
const html = read('index.html');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]).filter(s => !s.startsWith('vendor/'));
const cloud = fs.readdirSync(path.join(root, 'cloud', 'src')).filter(f => f.endsWith('.js')).map(f => 'cloud/src/' + f);

// 1. Reads of the clock's hour / weekday / month / date. [how many, why it is not an opening hour]
const CLOCK_RE = /\.get(?:UTC)?(?:Hours|Day|Month|Date)\(|osloHour|osloDate\(|serviceDay\(|isNight\(|matchDay\(/g;
const CLOCK = {
  'game-light.js': [12, 'the sky: the sun and the moon follow the Oslo clock'],
  'game-seasons.js': [14, 'the Conditions: the season\'s look, Christmas lights, the northern lights\' night; the date for the sky'],
  'tree-models.js': [2, 'the look of the trees by the date'],
  'game-munch.js': [1, 'flower beds in the warm months (a look)'],
  'game-paraglide.js': [1, 'the strength of the thermals by the season (physics; you can always fly)'],
  'story.js': [1, 'the tour guide picks the chapter that fits the season (it never says no)'],
  'water-fun.js': [1, 'the water\'s temperature by the month'],
  'game-water.js': [3, 'the water\'s temperature, and how soon a fish bites, by the month and the hour (a fish always bites)'],
  'winter-sports.js': [1, 'snow on the ski tracks from November to March: skis or roller skis (the hill itself asks OpenRule)'],
  'ice-rules.js': [1, 'which ice a rink has by the month (it is always there: OpenRule)'],
  'game-phone.js': [1, 'the clock on the phone'],
  'game-watch.js': [1, 'the wrist watch'],
  'game-oslo-s.js': [1, 'the station clock'],
  'game-jobs.js': [1, 'the clock on the old phone'],
  'game-rathkes-living.js': [2, 'the clock and the weather on the TV'],
  'game-driving-jobs.js': [1, 'the driver\'s timetable shows times'],
  'game-transit.js': [1, 'the timetable panel shows times'],
  'transit-timetable.js': [6, 'the service day of the timetable (the periods themselves come from OpenRule.periods)'],
  'city-places.js': [10, 'train departures every few minutes round the clock; match day at Ullevaal fills the stands (the shoot-out is always playable); isNight tells the ghost walk if it must borrow a night'],
  'game-ullevaal.js': [2, 'match day: a full stadium at the weekend (a look; the shoot-out is always playable)'],
  'game-akershus.js': [1, 'the ghost walk asks if it is night already; by day it borrows a night (it always starts)'],
  'game-parade.js': [1, '17 May: the parade is an event of that day (or of the "17 May" season in Conditions, at any time)'],
  'game-climbing.js': [4, 'the entry price is lower before 16 on weekdays (a price, not a no); the date on a day ticket and a brattkort'],
  'game-carmeet.js': [2, 'the date: the car meet pays once a day (a prize)'],
  'museums.js': [2, 'the date on a museum ticket (good all day)'],
  'furnish.js': [2, 'the second-hand shop\'s picks of the day (listed first; every piece is sold every day)'],
  'geocache.js': [4, 'the date in a cache\'s log book'],
  'game-places.js': [1, 'a comment: the order of the weekdays in the hours table (the table is only printed on the door plate)'],
  'game-main.js': [5, 'the time a weather report was fetched, the date on a brattkort, the Oslo hour for the music and the light line'],
  'cloud/src/phone-rules.js': [6, 'the server: which week a "photo of the week" belongs to (a prize, not an opening hour)']
};
test('guard 1: no file reads the hour, the weekday or the date without being on the list with a reason', () => {
  const seen = {};
  for (const f of [...scripts, ...cloud]) {const m = read(f).match(CLOCK_RE);if (m) seen[f] = m.length;}
  const help = 'Do not compare the clock to say no: ask OpenRule.open(kind) (open-rule.js; docs/HANDOFF.md "Everything is always open"). If the read is only a clock on the screen, a date in a save or a look, put the file and its count in CLOCK in tests/open-rule.test.cjs with the reason.';
  for (const [f, n] of Object.entries(seen)) {
    assert.ok(CLOCK[f], `${f} reads the clock (${n} place${n === 1 ? '' : 's'}) and is not on the list. ${help}`);
    assert.equal(n, CLOCK[f][0], `${f} reads the clock in ${n} places, the list says ${CLOCK[f][0]} (${CLOCK[f][1]}). ${help}`);
  }
  for (const f of Object.keys(CLOCK)) assert.ok(seen[f], `${f} is on the list but reads the clock no more: take it off the list`);
  // the modules that had opening hours read no clock at all now
  for (const f of ['game-shops.js', 'game-minigolf.js', 'oddjobs.js', 'game-oddjobs.js', 'game-ice.js', 'game-winter.js', 'game-wardrobe.js', 'game-gym.js', 'game-pets.js', 'game-furnish.js']) assert.equal(seen[f], undefined, f);
});

// 2. Words that send the player away. Checked in the string literals of every script that is not a data file.
const {literals} = require('./string-literals.cjs');
const WORDS = [/closed now/i, /\bis closed\b/i, /\bare closed\b/i, /stengt nå/i, /har stengt/i, /\bStengt\b/, /closed (for|until|in) (the )?(summer|winter|season|day|night|evening|late|today)/i, /closed for today/i,
  /\bopens? (again )?(at|from|in) (\d|the (morning|evening|summer|winter))/i, /come back (tomorrow|later|in |at |when|another)/i, /back in (December|the summer|the winter|summer|winter)/i, /try another day/i,
  /only (from|in|on|at|after|before|until|between) (the )?(\d|summer|winter|December|weekdays|Saturdays|Sundays|night)/i, /No more departures/i, /none until tomorrow/i, /Friday and Saturday nights/i,
  /No (beer|wine|spirits|alcohol) (sales|served|before|after|between)/i, /(ølsalget|skjenkingen) er stengt/i, /first fra klokka|først fra klokka/i, /at this hour/i, /not (sold|served|open) (before|after|between|on Sundays|at night)/i,
  /summer only|winter only|in summer only|in winter only/i, /opening hours/i];
// [file, a piece of the text, why it stays]
const KEPT = [
  ['game-gym.js', 'come back tomorrow', 'a day\'s training has a limit on how much you grow (you can still train): a daily limit, not an opening hour'],
  ['game-main.js', 'come back later', 'a stash pick-up comes back after a few minutes'],
  ['game-police.js', 'closed for today', 'a guard\'s line in the jail yard (a story line, nothing to buy or do there)'],
  ['game-police.js', 'stengt for i dag', 'the same line in Norwegian'],
  ['game-storgata.js', 'Come back tomorrow', 'a street singer\'s chat line'],
  ['game-water.js', 'Stengt · closed', 'the Frognerbadet sign\'s other face (the test handle can force it; the game never shows it)'],
  ['game-places.js', 'stengt', 'the real hours on the door plate ("søn stengt"), under "Virkelige åpningstider"'],
  ['game-harbour.js', 'Come back at sunset', 'the Opera roof\'s sunset badge is a prize; the line says how to get it at any time (Conditions)'],
  ['game-licences.js', 'fly only at night', 'a wrong answer in the drone quiz'],
  ['controls-data.js', 'real hours', 'the help says the plate shows the real hours only as a fact']
];
test('guard 2: no text tells the player that something is closed, opens later or is sold only at some hours', () => {
  const bad = [];
  for (const f of scripts) {
    if (f === 'open-rule.js') continue;// the rule's own words say what it replaces
    if (/-data\.js$|-images\.js$/.test(f) && f !== 'controls-data.js' && f !== 'story-data.js' && f !== 'oddjobs-data.js' && f !== 'jobs-data.js') continue;
    for (const {text, line} of literals(read(f))) {
      for (const re of WORDS) {
        const m = text.match(re);if (!m) continue;
        if (KEPT.some(([kf, piece]) => kf === f && text.includes(piece))) continue;
        bad.push(`${f}:${line}: "${text.slice(Math.max(0, m.index - 40), m.index + 60)}" (${re})`);
      }
    }
  }
  assert.deepEqual(bad, [], 'Everything is always open (issue #332): reword the text, or put it in KEPT in tests/open-rule.test.cjs with the reason.');
  for (const [f, piece] of KEPT) assert.ok(literals(read(f)).some(l => l.text.includes(piece)), `KEPT: "${piece}" is no longer in ${f}: take it off the list`);
});

test('guard 3: OpenRule.open is asked only with known kinds, and every kind is asked by somebody', () => {
  const used = new Set();
  for (const f of scripts) {
    if (f === 'open-rule.js') continue;
    for (const m of read(f).matchAll(/\b(?:OR|OpenRule)\.open\(([^)]*)\)/g)) {
      const k = /^'([a-z]+)'$/.exec(m[1].trim());
      assert.ok(k, `${f}: OpenRule.open(${m[1]}) must name its kind as a plain string`);
      assert.ok(Object.prototype.hasOwnProperty.call(OR.KINDS, k[1]), `${f}: unknown kind '${k[1]}'`);used.add(k[1]);
    }
  }
  // 'timetable' is asked inside the rule (OpenRule.periods), 'night' by the ghost walk through the borrowed night
  assert.match(read('transit-timetable.js'), /OR\.periods\(line\)/);used.add('timetable');
  assert.match(read('game-akershus.js'), /ctx\.borrowNight\(\)/);assert.match(read('game-seasons.js'), /S\.borrowNight = /);used.add('night');
  assert.deepEqual([...used].sort(), Object.keys(OR.KINDS).sort());
});

test('guard 4: open-rule.js is loaded before every script that asks it', () => {
  const at = scripts.indexOf('open-rule.js');assert.ok(at >= 0, 'open-rule.js is in index.html');
  for (const [i, f] of scripts.entries()) if (/\bOpenRule\b/.test(read(f)) && f !== 'open-rule.js') assert.ok(i > at, `${f} asks OpenRule but is loaded before it`);
});

/* Everything is always open (issue #332; the owner, 5 Dec 2026: "stop abiding the real times for when things are open.
 * Let me buy stuff and do stuff whenever I want.").
 *
 * THE ONE RULE: nothing in the game says no because of the hour, the weekday, the date, the season or the dark.
 * A module that has such a question (is the shop open? may beer be sold now? is the staff on duty? is there snow on the hill?
 * does the tram run at night?) does not look at the clock: it asks here, and the answer is always yes.
 *
 *   OpenRule.open(kind) -> true      kind = one of KINDS (it says which real-world rule the game does not follow)
 *   OpenRule.KINDS                   {kind: what it was in the real world}
 *   OpenRule.note(realHours) -> text a menu's line: the real hours stay as a fact, worded so nobody thinks they apply
 *   OpenRule.PLATE                   the words for a door plate (Norwegian, as the plates are)
 *   OpenRule.periods(line) -> [[from, to, headway]]  a tram, bus or metro line's day: round the clock at its day's headway
 *                                    (minutes after the service day's midnight, as transit-timetable.js wants them)
 *
 * A new place, sale, ride or activity uses open(kind) for its "may I?" and note() / PLATE for its sign; it never compares
 * the hour, the weekday or the month itself. tests/open-rule.test.cjs reads the source files and fails when a module does
 * (docs/HANDOFF.md, "Everything is always open").
 * Not opening hours, so not here: prices that follow the hour, tickets that last a day, a day's training limit, prizes of
 * the day or the week, the server's limits against spam, the look of the city (dark at night, lit windows, snow in winter).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenRule = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const KINDS = {
    hours: 'a place\'s opening hours (shops, cafes, pubs, barbers, gyms, the fishing shop, the second-hand shop)',
    alcohol: 'the alcohol act\'s hours: beer in shops Mon–Fri 08–20 and Sat 08–18, Vinmonopolet to 18 / 16 and never on Sundays, bars not 03–06 and spirits from 13',
    staff: 'staff on duty only at some hours (the climbing gym\'s brattkort test)',
    season: 'a season or a date: Frognerbadet in summer, made ice and made snow from November to March, Christmas trees in December',
    timetable: 'trams, buses and the metro stopping at night; night buses only on Friday and Saturday nights',
    night: 'something only in the dark (the Akershus ghost walk): it starts at any time and brings its own night',
    stock: 'a shop\'s pieces of the day (the second-hand shop): every piece can be bought on any day'
  };
  // The answer to every "is it open / allowed / running / in season now?": yes.
  function open(kind) {
    if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) throw new Error(`OpenRule.open: unknown kind "${kind}" (one of ${Object.keys(KINDS).join(', ')})`);
    return true;
  }
  const note = real => real ? `Always open in the game · real hours: ${real}` : 'Always open in the game';
  const PLATE = {open: 'Alltid åpent', real: 'Virkelige åpningstider:'};
  // A line's service day runs from 04:00 to 04:00 (240 … 1680 minutes after midnight): all of it, every day of the week.
  const DAY = [240, 1680];
  function periods(line) {
    open('timetable');
    const h = (line && line.hw) || {};
    return [[DAY[0], DAY[1], h.day || h.night || 30]];
  }
  return {KINDS, open, note, PLATE, periods, DAY};
});

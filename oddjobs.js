/* Odd jobs (issue #225): fifteen small jobs at real places, offered on job boards round the city (paper posters on walls,
 * poster columns, notice boards in parks and digital screens at stops). This file is the pure part (Node-tested): the job
 * list, which board shows which jobs, the pay of each job, the shared shift (offer → start → progress → finish → pay, a time
 * limit, the best shift), what is saved, and the small games' rules (the rats, the rhythm of the street musician, hot dog
 * orders, the snow / leaves grid, the dog's lead).
 * The game part is game-oddjobs.js (GameOddJobs); the places come from oddjobs-data.js (tools/make-oddjobs.cjs).
 * OddJobs.{JOBS, BOARDS, job(id), boardJobs(id), PAY, Shift, record(save, result), merge(a, b), marks(save), RatPack, song,
 *   judge, Order, Grid, lead, KEY}
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.OddJobs = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const OR = (typeof window !== 'undefined' && window.OpenRule) || (typeof require === 'function' ? require('./open-rule.js') : null);// the one rule: everything is always open (issue #332)
  const KEY = 'haarklous-oddjobs-v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // ---------- The jobs ----------
  // time: the shift's time limit (s). no: the Norwegian title on the poster. pay: what the poster says.
  const JOBS = [
    {id: 'rat-rifle', icon: '🐀', name: 'Rat hunt with an air rifle', no: 'ROTTEJAKT', where: 'Akerselva by Nedre Foss', pay: '25 kr a rat', time: 120,
      text: 'Grünerløkka has more rats than people. You get an air rifle: shoot as many as you can along the river in two minutes. Rats only, please – not the ducks.'},
    {id: 'rat-shovel', icon: '🪣', name: 'Rat catcher with a shovel', no: 'ROTTEFANGER', where: 'Akerselva by Vulkan', pay: '40 kr a rat delivered', time: 240,
      text: 'Old school. Find them (listen for the squeaks), bonk them with the shovel, put them in the sack and bring it to Rotte-Ragnar\'s cargo bike. They are only knocked out. Probably.'},
    {id: 'pant', icon: '🍾', name: 'Bottle collector', no: 'PANT', where: 'Sofienbergparken', pay: '2 kr a can, 3 kr a big bottle', time: 180,
      text: 'After a sunny day the park is full of empties. Pick them up and feed them to the bottle machine by the park before the park keeper beats you to it.'},
    {id: 'dog', icon: '🐕', name: 'Dog walker', no: 'HUNDELUFTER', where: 'Torshovparken', pay: '150 kr + a tip', time: 300,
      text: 'Bamse needs a walk round the park: four smelly spots he must sniff. He pulls. He sees squirrels. Pick up what he leaves behind.'},
    {id: 'paper', icon: '🗞️', name: 'Paper round', no: 'AVISBUD', where: 'Torshov', pay: '15 kr a paper, 10 kr more on the doorstep', time: 240,
      text: 'Ten papers, ten doors, four minutes. Take a bike or a scooter: ride past the door and the paper flies (on foot: □). Closer is better.'},
    {id: 'warden', icon: '🅿️', name: 'Parking warden', no: 'PARKERINGSVAKT', where: 'Thorvald Meyers gate, Grünerløkka', pay: '60 kr a ticket', time: 240,
      text: 'Six cars round here have parked too long. Find them and write a ticket (□ at the car). The device beeps faster when you are close. Wrong car? Awkward.'},
    {id: 'graffiti', icon: '🧽', name: 'Graffiti cleaner', no: 'TAGG-VASK', where: 'Schous plass', pay: '45 kr a box', time: 240,
      text: 'The grey utility boxes round Schous plass are covered in tags again. Hold □ and scrub them clean.'},
    {id: 'flyers', icon: '📣', name: 'Flyer hand-out', no: 'FLYGEBLADER', where: 'Youngstorget', pay: '12 kr a flyer taken', time: 120,
      text: 'A new kebab place opens. Give flyers to people on the square (□ close to someone). Most say "nei takk".'},
    {id: 'xmas', icon: '🎄', name: 'Christmas tree seller', no: 'JULETRESALG', where: 'Birkelunden', pay: 'a share of each tree', time: 240, season: 'dec',
      text: 'December in Birkelunden. Customers want a small, a medium or a big tree: take the right one from the rack (□) and hand it over (□).'},
    {id: 'clear', icon: '❄️', name: 'Snow shoveller / leaf sweeper', no: 'MÅKING', where: 'By Haarklous plass', pay: 'up to 200 kr', time: 120,
      text: 'The housing co-op wants the pavement clear: snow when there is snow, leaves when there is not. Hold R2 and walk over it.'},
    {id: 'river', icon: '🛶', name: 'River clean-up by kayak', no: 'RYDD AKERSELVA', where: 'Akerselva from Sagene', pay: '30 kr a piece', time: 600,
      text: 'Take a kayak at the Sagene rack and fish out the rubbish on the way down: bottles, bags, a traffic cone and of course an e-scooter. Paddle into a piece to take it.'},
    {id: 'removal', icon: '📦', name: 'Removal helper', no: 'FLYTTEHJELP', where: 'Sandaker', pay: '35 kr a box', time: 300,
      text: 'The van driver went home. Eight boxes on the pavement, the new flat is round the corner. Do not run with the one that says GLASS.'},
    {id: 'cat', icon: '🐈', name: 'Find the lost cat', no: 'SAVNET: PUSUR', where: 'Torshov', pay: '300 kr reward', time: 300,
      text: 'Pusur ran off. He hides under bushes and meows when you are near. He is fast the first time. Bring him home.'},
    {id: 'music', icon: '🎸', name: 'Street musician', no: 'GATEMUSIKANT', where: 'Olaf Ryes plass', pay: 'what people throw in the case', time: 60,
      text: 'One minute, one song. Press the buttons in time (✕ ○ □ △) and people throw coins in your guitar case. Play badly and they throw nothing.'},
    {id: 'hotdog', icon: '🌭', name: 'Hot dog stand', no: 'PØLSEBOD', where: 'Majorstuen', pay: '20 kr a hot dog + tips', time: 180,
      text: 'Majorstuen is hungry. Bread or lompe, ketchup, mustard, onions – make it the way they ask, fast.'}
  ];
  const BY_ID = Object.fromEntries(JOBS.map(j => [j.id, j]));
  const job = id => BY_ID[id] || null;
  // The two older jobs (issue #56) can be taken from the boards too.
  const OLD = {delivery: {id: 'delivery', icon: '🛵', name: 'Food delivery', where: 'Cafés and shops round Torshov', pay: '35 kr + 7 kr per 100 m', text: 'Pick up orders and bring them to street doors before the time runs out.'},
    taxi: {id: 'taxi', icon: '🚕', name: 'Taxi driver', where: 'The taxi rank at Oslo S, or any car (class B)', pay: 'the fare + tips', text: 'Sit in a taxi at the rank by Jernbanetorget (or turn on taxi in any car) and drive people where they want to go. Smooth, quick driving earns tips; crashes cost them.'}};
  // The driver jobs (issue #248, driving-jobs.js): the bike courier, the bus driver and the tram driver.
  {const DJ = (typeof window === 'undefined' ? globalThis : window).DrivingJobs || (typeof require === 'function' ? (() => {try {return require('./driving-jobs.js');} catch {return null;}})() : null);
    if (DJ) for (const j of DJ.JOBS) OLD[j.id] = j;}
  const DRIVE = ['courier', 'bus', 'tram'];
  // ---------- The boards (places in oddjobs-data.js) ----------
  // jobs: what the board offers ('all' = every job). Some jobs are only on some boards, so it pays to look around.
  const BOARDS = {
    home: {name: 'Haarklous plass', jobs: ['clear', 'cat', 'dog', 'paper', 'rat-rifle', 'delivery', 'taxi', 'courier']},
    torshov: {name: 'Torshov (tram stop)', jobs: ['paper', 'dog', 'cat', 'removal', 'rat-shovel', 'delivery', 'tram', 'courier']},
    torshovparken: {name: 'Torshovparken', jobs: ['dog', 'cat', 'clear', 'pant']},
    sandaker: {name: 'Sandaker senter', jobs: ['removal', 'paper', 'warden', 'river']},
    akerselva: {name: 'Akerselva – turvei', jobs: ['rat-rifle', 'rat-shovel', 'river', 'pant']},
    birkelunden: {name: 'Birkelunden', jobs: ['xmas', 'warden', 'music', 'rat-shovel']},
    olafryes: {name: 'Olaf Ryes plass (tram stop)', jobs: ['music', 'warden', 'graffiti', 'rat-rifle', 'xmas', 'tram', 'courier']},
    schous: {name: 'Schous plass', jobs: ['graffiti', 'music', 'flyers', 'rat-shovel']},
    sofienberg: {name: 'Sofienbergparken', jobs: ['pant', 'graffiti', 'dog', 'xmas']},
    carlberner: {name: 'Carl Berners plass', jobs: ['removal', 'pant', 'warden', 'delivery', 'taxi', 'bus', 'tram']},
    youngstorget: {name: 'Youngstorget', jobs: ['flyers', 'music', 'graffiti', 'hotdog']},
    jernbanetorget: {name: 'Jernbanetorget (big screen)', jobs: 'all'},
    storo: {name: 'Storo', jobs: ['removal', 'river', 'hotdog', 'taxi', 'bus', 'tram']},
    nydalen: {name: 'Nydalen', jobs: ['river', 'rat-rifle', 'paper', 'music']},
    majorstuen: {name: 'Majorstuen', jobs: ['hotdog', 'flyers', 'music', 'taxi', 'bus', 'tram']},
    bekkestua: {name: 'Bekkestua', jobs: ['hotdog', 'rat-rifle', 'xmas', 'taxi', 'bus']}
  };
  const boardJobs = id => {const b = BOARDS[id];if (!b) return [];return (b.jobs === 'all' ? [...JOBS.map(j => j.id), 'delivery', 'taxi', ...DRIVE] : b.jobs).filter(j => BY_ID[j] || OLD[j]);};
  // Every job can be taken on any day (OpenRule 'season', issue #332; in the real world Christmas trees are sold from the 1st
  // to the 24th of December).
  const inSeason = j => !j.season || OR.open('season');

  // ---------- Pay ----------
  const TREES = {small: {name: 'small', h: 1.2, price: 299}, medium: {name: 'medium', h: 1.8, price: 449}, big: {name: 'big', h: 2.4, price: 699}};
  const PAY = {
    ratRifle: n => n * 25 + (n >= 10 ? 50 : 0),
    ratShovel: n => n * 40,
    pant: (cans, bottles) => cans * 2 + bottles * 3,
    // 150 kr, a tip from the dog's mood (0–100) up to 100 kr; poo left on the grass costs 40 kr of it each.
    dog: (mood, pooLeft = 0, late = false) => late ? 75 : 150 + Math.max(0, Math.round(clamp(mood, 0, 100) - 40 * pooLeft)),
    paper: (n, steps) => n * 15 + steps * 10,
    warden: n => n * 60,
    graffiti: n => n * 45,
    flyers: n => n * 12,
    xmas: size => Math.round(TREES[size].price * .2),
    clear: frac => frac >= .98 ? 200 : Math.round(clamp(frac, 0, 1) * 180 / 5) * 5,
    river: (n, all = false) => n * 30 + (all ? 100 : 0),
    removal: (ok, broken = 0) => Math.max(0, ok * 35 - broken * 50),
    cat: late => late ? 150 : 300,
    hotdog: (seconds) => 20 + Math.max(0, Math.round(10 - seconds / 2))
  };

  // ---------- A shift: the same for every job ----------
  class Shift {
    constructor(j, opts = {}) {
      this.job = typeof j === 'string' ? job(j) : j;this.id = this.job.id;this.t = 0;this.limit = opts.limit ?? this.job.time;this.n = 0;this.kr = 0;this.extra = 0;this.over = false;this.timeUp = false;this.why = '';
    }
    get left() {return Math.max(0, this.limit - this.t);}
    // One more done (n), and what it pays (kr).
    add(n = 1, kr = 0) {if (this.over) return 0;this.n += n;this.kr += kr;return kr;}
    // -> true once, when the time runs out.
    tick(dt) {if (this.over) return false;this.t += dt;if (!this.timeUp && this.t >= this.limit) {this.timeUp = true;return true;}return false;}
    finish(why = 'done') {if (this.over) return null;this.over = true;this.why = why;return {id: this.id, n: this.n, kr: Math.round(this.kr), t: Math.round(this.t), why};}
  }
  // ---------- What is saved: the best shift (kr) of each job, shifts done, things done, the total earned ----------
  const plain = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const num = v => Number.isFinite(+v) ? +v : 0;
  const fresh = () => ({v: 1, best: {}, done: {}, items: {}, kr: 0});
  function load(text) {let o = null;try {o = JSON.parse(text);} catch {}o = plain(o);return {v: 1, best: {...plain(o.best)}, done: {...plain(o.done)}, items: {...plain(o.items)}, kr: num(o.kr)};}
  // result from Shift.finish -> {best: true when it beat the old best (a shift that earned nothing never does)}
  function record(save, r) {
    if (!r) return {best: false};
    const old = num(save.best[r.id]), best = r.kr > 0 && r.kr > old;
    if (best) save.best[r.id] = r.kr;
    if (r.kr > 0 || r.n > 0) save.done[r.id] = num(save.done[r.id]) + 1;
    save.items[r.id] = num(save.items[r.id]) + r.n;save.kr = num(save.kr) + r.kr;
    return {best, old};
  }
  // Two copies (another PC, or a browser's progress moving into an account): the better best, the larger counts.
  function merge(a, b) {
    const x = load(typeof a === 'string' ? a : JSON.stringify(a || {})), y = load(typeof b === 'string' ? b : JSON.stringify(b || {})), max = (p, q) => {const o = {...q, ...p};for (const k of Object.keys(q)) if (k in p) o[k] = Math.max(num(p[k]), num(q[k]));return o;};
    return {v: 1, best: max(x.best, y.best), done: max(x.done, y.done), items: max(x.items, y.items), kr: Math.max(x.kr, y.kr)};
  }
  // Badges (game-badges.js reads records.marks): the first job, five different jobs, every job, 50 rats.
  function marks(save) {
    const kinds = JOBS.filter(j => num(save.done[j.id]) > 0).length, rats = num(save.items['rat-rifle']) + num(save.items['rat-shovel']), out = [];
    if (kinds >= 1) out.push('oddjob-first');if (kinds >= 5) out.push('oddjob-five');if (kinds >= JOBS.length) out.push('oddjob-all');if (rats >= 50) out.push('oddjob-rats');
    return out;
  }

  // ---------- Rats: hide in holes and bushes along the bank, come out, sniff about, run from you ----------
  // holes [{x, s}] (local metres, on the bank); hunters [{x, s}]; rnd() 0..1. A rat: {x, s, mode: 'hide' | 'out' | 'flee' |
  // 'stunned' | 'gone', hole, to: {x, s}, t (seconds left in this mode), yaw, speed}. Events: {kind: 'out' | 'hide' | 'squeak' | 'wake', i}.
  class RatPack {
    constructor({holes, n = 8, rnd = Math.random, run = 3.6, walk = .9, fear = 7, maxOut = 5, links = 22}) {
      this.holes = holes;this.rnd = rnd;this.run = run;this.walk = walk;this.fear = fear;this.maxOut = maxOut;this.links = links;
      this.rats = [];for (let i = 0; i < n; i++) {const h = Math.floor(rnd() * holes.length);this.rats.push({x: holes[h].x, s: holes[h].s, mode: 'hide', hole: h, to: null, t: .5 + rnd() * 4, yaw: rnd() * 6.28, speed: 0});}
    }
    get out() {return this.rats.filter(r => r.mode === 'out' || r.mode === 'flee').length;}
    near(h, r) {const H = this.holes[h];return this.holes.map((q, i) => i).filter(i => i !== h && Math.hypot(this.holes[i].x - H.x, this.holes[i].s - H.s) < r);}
    step(dt, hunters = []) {
      const ev = [], R = this.rnd;
      this.rats.forEach((r, i) => {
        if (r.mode === 'gone') return;
        let th = null, td = Infinity;for (const h of hunters) {const d = Math.hypot(h.x - r.x, h.s - r.s);if (d < td) {td = d;th = h;}}
        r.t -= dt;
        if (r.mode === 'stunned') {if (r.t <= 0) {r.mode = 'flee';r.to = this.away(r, th);ev.push({kind: 'wake', i});}r.speed = 0;return;}
        if (r.mode === 'hide') {
          r.speed = 0;
          // Out again when it is time, nobody is close to the hole, and not too many are out; maybe through another hole.
          if (r.t <= 0) {
            const nb = this.near(r.hole, this.links), h = nb.length && R() < .5 ? nb[Math.floor(R() * nb.length)] : r.hole, H = this.holes[h];
            const close = hunters.some(q => Math.hypot(q.x - H.x, q.s - H.s) < this.fear * .8);
            if (close || this.out >= this.maxOut) r.t = 1 + R() * 2;
            else {r.hole = h;r.x = H.x;r.s = H.s;r.mode = 'out';r.t = 4 + R() * 6;r.to = this.wander(r);ev.push({kind: 'out', i});}
          }
          return;
        }
        // Out: scared by a hunter close by → flee to a hole away from them.
        if (r.mode === 'out' && td < this.fear) {r.mode = 'flee';r.to = this.away(r, th);ev.push({kind: 'squeak', i});}
        const speed = r.mode === 'flee' ? this.run : this.walk;
        if (r.mode === 'out' && r.t <= 0) {
          // Time to go: to another hole (and in), or wander on.
          if (R() < .45) {const nb = this.near(r.hole, this.links);if (nb.length) {r.mode = 'flee';const h = nb[Math.floor(R() * nb.length)];r.to = {x: this.holes[h].x, s: this.holes[h].s, hole: h};}} else r.to = this.wander(r);
          r.t = 3 + R() * 5;
        }
        const dx = r.to.x - r.x, ds = r.to.s - r.s, d = Math.hypot(dx, ds);
        if (d < .15) {
          if (r.to.hole !== undefined) {r.hole = r.to.hole;r.x = r.to.x;r.s = r.to.s;r.mode = 'hide';r.t = 3 + R() * 6;r.speed = 0;ev.push({kind: 'hide', i});return;}
          r.to = this.wander(r);r.speed = 0;
          return;
        }
        const k = Math.min(d, speed * dt);r.x += dx / d * k;r.s += ds / d * k;r.yaw = Math.atan2(dx, ds);r.speed = speed;
      });
      return ev;
    }
    // A spot within 3 m of its hole to sniff at (along the bank: between the hole and its neighbours).
    wander(r) {
      const H = this.holes[r.hole], nb = this.near(r.hole, this.links), o = nb.length ? this.holes[nb[Math.floor(this.rnd() * nb.length)]] : H, k = this.rnd() * .3;
      return {x: H.x + (o.x - H.x) * k + (this.rnd() - .5) * .8, s: H.s + (o.s - H.s) * k + (this.rnd() - .5) * .8};
    }
    // The hole that is furthest from the hunter among the ones within 18 m (its own when nothing better).
    away(r, h) {
      let best = r.hole, bv = -Infinity;
      for (let i = 0; i < this.holes.length; i++) {
        const q = this.holes[i], d = Math.hypot(q.x - r.x, q.s - r.s);if (d > 18) continue;
        const v = h ? Math.hypot(q.x - h.x, q.s - h.s) - d * .6 - (Math.hypot(q.x - h.x, q.s - h.s) < Math.hypot(r.x - h.x, r.s - h.s) - 1 ? 30 : 0) : -d;
        if (v > bv) {bv = v;best = i;}
      }
      return {x: this.holes[best].x, s: this.holes[best].s, hole: best};
    }
    // A hit: the rifle takes it out of the game (a puff), the shovel knocks it out for a while.
    hit(i, how = 'rifle') {const r = this.rats[i];if (!r || r.mode === 'gone' || r.mode === 'hide') return false;if (how === 'shovel') {r.mode = 'stunned';r.t = 9;r.speed = 0;} else r.mode = 'gone';return true;}
    take(i) {const r = this.rats[i];if (!r || r.mode !== 'stunned') return false;r.mode = 'gone';return true;}
    // A new rat in a random hole (the river has plenty).
    spawn() {const h = Math.floor(this.rnd() * this.holes.length);this.rats.push({x: this.holes[h].x, s: this.holes[h].s, mode: 'hide', hole: h, to: null, t: 1 + this.rnd() * 3, yaw: 0, speed: 0});return this.rats.length - 1;}
    visible(i) {const m = this.rats[i].mode;return m === 'out' || m === 'flee' || m === 'stunned';}
  }

  // ---------- The street musician: a song of button presses ----------
  const BTN = ['cross', 'circle', 'square', 'triangle'];
  // A seeded song: notes on the beat (sometimes the half beat) for `seconds`, starting after 2 s.
  function song(seed = 1, seconds = 56, bpm = 100) {
    let a = seed >>> 0 || 1;const R = () => {a = (a * 1664525 + 1013904223) >>> 0;return a / 4294967296;};
    const beat = 60 / bpm, out = [];let t = 2, last = 0;
    while (t < seconds + 2) {
      const b = R() < .7 ? last : Math.floor(R() * 4);last = b;out.push({t: Math.round(t * 1000) / 1000, b: BTN[b]});
      t += beat * (R() < .25 ? .5 : R() < .2 ? 2 : 1);
    }
    return out;
  }
  // How well a press fits a note: off = seconds early (−) or late (+).
  const judge = off => Math.abs(off) <= .09 ? 'perfect' : Math.abs(off) <= .18 ? 'good' : 'miss';
  // Coins for a press: a perfect one more with a long run of hits (the crowd warms up).
  const coins = (grade, combo) => grade === 'perfect' ? 3 + Math.min(4, Math.floor(combo / 8)) : grade === 'good' ? 1 + Math.min(2, Math.floor(combo / 12)) : 0;

  // ---------- Hot dogs: an order and what you made ----------
  const TOPS = ['ketchup', 'mustard', 'onions'];
  class Order {
    constructor(rnd = Math.random) {this.bread = rnd() < .5 ? 'lompe' : 'bread';this.tops = TOPS.filter(() => rnd() < .5);if (!this.tops.length && rnd() < .6) this.tops = [TOPS[Math.floor(rnd() * 3)]];}
    text() {return `${this.bread === 'lompe' ? 'Pølse i lompe' : 'Pølse i brød'}${this.tops.length ? ' med ' + this.tops.map(t => ({ketchup: 'ketchup', mustard: 'sennep', onions: 'løk'})[t]).join(' og ') : ', uten noe'}`;}
    english() {return `${this.bread === 'lompe' ? 'in a lompe' : 'in bread'}${this.tops.length ? ' with ' + this.tops.join(' and ') : ', nothing on it'}`;}
    // made = {bread, tops: Set}
    fits(made) {if (!made || made.bread !== this.bread) return false;const m = [...(made.tops || [])];return m.length === this.tops.length && this.tops.every(t => m.includes(t));}
  }

  // ---------- Snow or leaves on a strip of pavement (cells of 0.5 m) ----------
  // strip: [ax, as, ux, us, nx, ns, length, width] (a on the wall line, u along, n out from the wall).
  class Grid {
    constructor(strip, cell = .5, from = .8) {
      const [ax, as, ux, us, nx, ns, L, Wd] = strip;Object.assign(this, {ax, as, ux, us, nx, ns, L, W: Wd, cell, from});
      this.nu = Math.round(L / cell);this.nv = Math.round(Wd / cell);this.left = new Uint8Array(this.nu * this.nv).fill(1);this.count = this.nu * this.nv;
    }
    centre(i) {const u = (i % this.nu + .5) * this.cell, v = this.from + (Math.floor(i / this.nu) + .5) * this.cell;return {x: this.ax + this.ux * u + this.nx * v, s: this.as + this.us * u + this.ns * v};}
    // Clears every cell within r of (x, s) -> how many.
    clear(x, s, r = .6) {
      let n = 0;
      for (let i = 0; i < this.left.length; i++) {if (!this.left[i]) continue;const c = this.centre(i);if (Math.hypot(c.x - x, c.s - s) <= r) {this.left[i] = 0;this.count--;n++;}}
      return n;
    }
    get done() {return 1 - this.count / this.left.length;}
  }

  // ---------- The dog's lead: when it is tight, the dog pulls you (and you it) ----------
  // -> {tight: 0..1, px, ps}: how far you are pulled toward the dog this second (m/s), at most `max`.
  function lead(you, dog, L = 3, max = 1.6) {
    const dx = dog.x - you.x, ds = dog.s - you.s, d = Math.hypot(dx, ds);if (d <= L || d < 1e-6) return {tight: 0, px: 0, ps: 0, d};
    const over = d - L, k = Math.min(max, over * 2.2);return {tight: Math.min(1, over / .8), px: dx / d * k, ps: ds / d * k, d};
  }

  return {KEY, JOBS, OLD, DRIVE, BOARDS, TREES, PAY, job, boardJobs, inSeason, Shift, fresh, load, record, merge, marks, RatPack, song, judge, coins, BTN, Order, TOPS, Grid, lead};
});

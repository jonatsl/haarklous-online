/* A day in Oslo (issue #263, idea 50): the story chain in the game. Rules: story.js; chapters: story-data.js.
 *   - A new player gets one friendly offer a few seconds after the first start (a menu: ✕ yes / not now). "Not now" is kept: it
 *     never asks again by itself; the chain can be started later from the pause menu ("A day in Oslo") or the phone's Story app.
 *   - While it runs: one small line at the top of the screen (the chapter, the task, the way and the distance) and the map's
 *     waypoint on the chapter's place. The guide (Mia) speaks in short notices: when a chapter starts, when you get there and
 *     when it is done (a little pay, then the next place).
 *   - Each chapter is checked by reading the feature's own saved progress (or a few states game-main reports: on a tram, in a
 *     game, in a vehicle, inside a walk-in place, swimming, gliding), so a chapter whose feature is not in this build is skipped.
 *   - Pause it or leave it at any time (the Story app or the pause menu); it is saved (haarklous-story-v1, in the account
 *     progress); in a lobby each player has their own chain; others see which chapter you are on (st.sl.ch) only as a small tag.
 * GameStory.create(ctx) -> {prompt, update, localState, afterPose, onDrop, poi, phoneItems, phoneTitle, open, test}
 *   ctx: {world, notice, earn, waypoint(x, s) (null clears), menu, player, store, root, cond(), night(), hooks {name: () => bool},
 *     started(), busy(), resume(), audio}
 */
(function (root, factory) {
  root.GameStory = factory(root);
})(typeof window === 'undefined' ? globalThis : window, function (root) {
  'use strict';
  const OFFER_AFTER = 6;
  function create(ctx) {
    const S = root.Story, data = root.STORY;if (!S || !data) return null;
    const chapters = data.chapters, guide = data.guide || 'Mia', world = ctx.world;
    const store = ctx.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    const read = k => {try {return store ? store.getItem(k) : null;} catch (e) {return null;}};
    let save = S.load(read(S.KEY));
    const persist = () => {try {if (store) store.setItem(S.KEY, JSON.stringify(save));} catch (e) {/* private mode */}};
    const isThere = name => !!root[name];
    const opt = () => ({season: S.seasonOf(ctx.cond ? ctx.cond() : null), night: !!(ctx.night && ctx.night()), isThere});
    const liveList = () => S.live(chapters, isThere, opt());
    const current = () => {if (!save.at) return null;const raw = chapters.find(c => c.id === save.at);return raw ? S.chapter(raw, opt()) : null;};
    const here = () => {const p = ctx.player;return world.toLocal(p.x, p.z);};
    const T = {stay: 0, hooks: {}, check: 0, offerT: 0, wait: 0, hud: null, sig: ''};
    const say = (text, s = 7) => ctx.notice(`📖 ${guide}: ${text}`, s);
    const dist = d => d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`;
    // ---------- Starting, chapters ----------
    function begin(ch) {
      if (!ch) {finish();return;}
      save.at = ch.id;save.phase = 'go';save.snap = S.snapshot(ch, read);save.t0 = Date.now();T.stay = 0;T.hooks = {};persist();
      if (ctx.waypoint) ctx.waypoint(ch.at[0], ch.at[1]);
      say(`${!save.done.length && data.welcome ? data.welcome + ' ' : ''}${ch.intro} (The waypoint shows ${ch.place}.)`, save.done.length ? 9 : 12);
    }
    function start() {
      save.offered = 1;
      if (save.state === 'done') {save.done = [];save.sk = [];save.kr = 0;}
      save.state = 'on';const c = current();if (c && !save.done.includes(c.id) && S.has(c.needs, isThere)) {persist();if (ctx.waypoint) ctx.waypoint(c.at[0], c.at[1]);say(`Welcome back! We were going to ${c.place}: ${c.task}.`, 7);return;}
      begin(S.nextAfter(chapters, save.at, save, isThere, opt()));
    }
    function pause() {save.state = 'paused';persist();if (ctx.waypoint) ctx.waypoint(null);ctx.notice('📖 The story is paused. Go on any time: the pause menu or the phone’s Story app.', 5);}
    function leave() {save.state = 'off';save.offered = 1;persist();if (ctx.waypoint) ctx.waypoint(null);ctx.notice('📖 You left the story. You can start it again from the pause menu or the phone’s Story app.', 5);}
    function finish() {save.state = 'done';save.at = null;persist();if (ctx.waypoint) ctx.waypoint(null);if (ctx.markBadge && !save.sk.length) ctx.markBadge('story-day');}
    function complete(ch) {
      save.done.push(ch.id);save.kr += ch.pay || 0;
      if (ch.pay && ctx.earn) ctx.earn(ch.pay, `A day in Oslo: ${ch.title}`);
      if (ctx.audio) ctx.audio.sfx('quest');
      say(`${ch.outro} (+${ch.pay || 0} kr)`, 7);
      save.phase = 'done';T.wait = 6.5;persist();// the next chapter after a moment (game time, so a reload goes straight on)
    }
    // ---------- The offer (once) ----------
    function offer() {
      save.offered = 1;persist();
      ctx.menu.show({title: () => '📖 A day in Oslo', note: () => `Hi, I am ${guide}! Want me to show you the best of Oslo? About ${liveList().length} short stops: coffee, the tram, the river, music, a swim, the hills, a view… a little pay at each. You can pause or leave any time.`,
        items: () => [{label: '✕ Yes, show me the city!', act: () => start()}, {label: 'Not now', sub: 'Start it later: the pause menu or the phone’s Story app', act: () => notNow()}],
        onClose: () => {if (save.state === 'new') notNow();}});
    }
    function notNow() {if (save.state !== 'new') return;save.state = 'off';persist();ctx.notice('📖 OK! When you want a tour: the pause menu (A day in Oslo) or the phone’s Story app.', 6);}
    // The story menu (pause menu button and phone app both lead here).
    function open() {ctx.menu.show({title: () => `📖 A day in Oslo · ${save.done.length} of ${liveList().length}`, note: () => statusText(), items: menuItems});}
    function statusText() {
      const c = current();
      if (save.state === 'on' && c) return `Now: <b>${esc(c.title)}</b> · ${esc(c.task)} (${esc(c.place)})`;
      if (save.state === 'paused') return 'Paused. Go on when you like.';
      if (save.state === 'done') return 'You have done the whole day. Do it again?';
      return `${guide} shows you the best places in Oslo, one short stop at a time.`;
    }
    function menuItems() {
      const items = [];
      if (save.state === 'on') {const c = current();if (c) items.push({label: '📍 Show the way again', act: () => {if (ctx.waypoint) ctx.waypoint(c.at[0], c.at[1]);}});items.push({label: '⏸ Pause the story', act: pause});items.push({label: '⏭ Skip this stop', act: () => {const c2 = current();if (c2) {save.done.push(c2.id);save.sk.push(c2.id);persist();begin(S.nextAfter(chapters, c2.id, save, isThere, opt()));}}});items.push({label: '✖ Leave the story', act: leave});}
      else items.push({label: save.state === 'paused' ? '▶ Go on with the story' : save.state === 'done' ? '↻ Start the day again' : '▶ Start the story', act: start});
      const list = liveList();items.push({label: 'The stops', sub: list.map(c => `${save.done.includes(c.id) ? '✔' : '·'} ${esc(S.chapter(c, opt()).title)}`).join(' · '), act: () => {}, keep: true});
      items.push({label: 'Close', act: () => {}});
      return items;
    }
    const esc = t => String(t).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
    // ---------- Every frame ----------
    function update(dt) {
      if (save.state === 'new' && !save.offered && ctx.started && ctx.started()) {
        T.offerT += dt;if (T.offerT > OFFER_AFTER && !(ctx.busy && ctx.busy()) && ctx.player.mode === 'foot') offer();
      }
      if (save.state !== 'on') {renderHud(null);return;}
      const c = current();
      if (!c) {begin(S.nextAfter(chapters, null, save, isThere, opt()));return;}
      if (save.phase === 'done') {
        if ((T.wait -= dt) <= 0) {const next = S.nextAfter(chapters, c.id, save, isThere, opt());if (next) begin(next);else {finish();say('That was the whole day! Thank you. You can find all these places again on the map.', 8);}}
        renderHud(c);return;
      }
      if (!S.has(c.needs, isThere)) {begin(S.nextAfter(chapters, c.id, save, isThere, opt()));return;}
      const l = here(), d = Math.hypot(l.x - c.at[0], l.s - c.at[1]), there = d <= c.r;
      if (there) T.stay += dt;else T.stay = 0;
      if (ctx.hooks) for (const [k, f] of Object.entries(ctx.hooks)) {
        const need = (c.done || []).find(w => w.hook === k);if (!need) continue;
        if ((!need.near || there) && f()) T.hooks[k] = (T.hooks[k] || 0) + dt;
      }
      if (save.phase === 'go' && there) {save.phase = 'do';persist();say(c.arrive, 7);if (ctx.audio) ctx.audio.sfx('ding', {gain: .5});}
      if ((T.check -= dt) <= 0) {T.check = .5;if (S.check(c, save.snap, read, {stay: there ? T.stay : 0, hooks: T.hooks})) {complete(c);return;}}
      renderHud(c, d);
    }
    function renderHud(c, d) {
      if (!T.hud && typeof document !== 'undefined' && ctx.root) {
        T.hud = document.createElement('div');T.hud.id = 'storyHud';T.hud.hidden = true;ctx.root.append(T.hud);
        const css = document.createElement('style');css.textContent = '#storyHud{position:absolute;left:50%;top:10px;transform:translateX(-50%);max-width:min(640px,80%);padding:4px 12px;border-radius:9px;background:var(--card,rgba(18,22,28,.84));color:#fff;font:13px system-ui,Segoe UI,Arial,sans-serif;pointer-events:none;z-index:3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#storyHud[hidden]{display:none}#storyHud b{color:#ffd166}.hp-camera #storyHud{visibility:hidden}';document.head.append(css);
      }
      if (!T.hud) return;
      const n = liveList(), i = c ? n.findIndex(x => x.id === c.id) + 1 : 0;
      const html = c ? `📖 <b>${i || save.done.length + 1}/${n.length} · ${esc(c.title)}</b> · ${save.phase === 'done' ? 'done ✔' : esc(c.task)}${save.phase === 'go' && d !== undefined ? ` · ${dist(d)}` : ''}` : '';
      if (html === T.sig) return;T.sig = html;T.hud.hidden = !html;if (html) T.hud.innerHTML = html;
    }
    // ---------- The pause menu's button ----------
    function mountPause(onOpen) {
      if (typeof document === 'undefined') return;const feed = document.getElementById('feedOpen'), p = feed && feed.closest('p');if (!p || document.getElementById('storyOpen')) return;
      const q = document.createElement('p');q.innerHTML = '<button id="storyOpen" type="button">A day in Oslo</button> <span class="small">the story: a guided tour of the best places (start, pause or leave it)</span>';
      p.after(q);q.querySelector('button').onclick = () => {if (onOpen) onOpen();open();};
    }
    const localState = () => save.state === 'on' && save.at ? {ch: save.at} : null;
    const phoneItems = () => menuItems().map(it => ({text: it.label, sub: it.sub, keep: it.keep, act: it.act}));
    const phoneTitle = () => `📖 A day in Oslo · ${save.done.length} of ${liveList().length}`;
    return {prompt: () => null, update, localState, afterPose() {}, onDrop() {}, poi: () => [], open, mountPause, phoneItems, phoneTitle, get save() {return save;},
      test: {start, pause, leave, offer, begin, current, liveList, complete, chapters, reset() {save = S.fresh();persist();T.offerT = 0;}, get T() {return T;}}};
  }
  return {create};
});

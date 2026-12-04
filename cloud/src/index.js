/* Haarklous online multiplayer server (Cloudflare Workers + Durable Objects).
 * The Worker serves the game (static assets in ./public) and routes /lobby/<CODE> WebSockets to one Durable Object per
 * lobby code. A lobby holds up to 12 players. It relays player states (~10 Hz), vehicle states from whoever is driving,
 * chat, door and firepit events and WebRTC voice signalling, and it arbitrates vehicle seats (one driver, one passenger).
 * It also remembers where vehicles were left, which doors are open, the fire, small shared things ('obj': id -> a small JSON value,
 * e.g. the record player, TV, lava lamp and chairs in Rathkes gate 1C, issue #116) and the last chat lines for players who join.
 * /api/auth/* is the player accounts (Better Auth + Supabase, see auth.js; emails through Brevo, mail.js); /api/progress and /api/photos/* are a logged-in
 * player's saved progress and photos (one Durable Object per account, see progress.js); /api/homes is who owns which flat
 * (one Durable Object for the whole game, see homes.js); /api/friends/ws is a logged-in player's friends list, presence and
 * invites (one Durable Object for the whole game, see friends.js).
 */
import {accountFeatures, handleAuth} from './auth.js';
import {handleProgress, Profile} from './progress.js';
import {handleHomes, Homes} from './homes.js';
import {handleFriends, handleFeed, handleFace, handlePhone, handleGraffiti, Friends} from './friends.js';
export {Profile, Homes, Friends};
// A lobby holds 12 players (6 v 6 paintball; the user's decision for the Unreal version, 28 Oct 2026).
// A vehicle's seats: the driver, the front passenger, and the back seats (a car seats five, the helicopter four).
const SEATS = ['d', 'p', 'p2', 'p3', 'p4'];
const MAX_PLAYERS = 12, CODE = /^[A-HJ-NP-Z2-9]{4}$/, FIRE_DECAY_MS = 90000, FIRE_MAX = 6, OBJ_MAX = 200, OBJ_BYTES = 300;
const HOME = 'haarklous-online.no';
const clean = (s, n) =>String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), m = url.pathname.match(/^\/lobby\/([^/]+)$/);
    if (m) {
      const code = m[1].toUpperCase();
      if (!CODE.test(code)) return new Response('Bad lobby code', {status: 400});
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', {status: 426});
      return env.LOBBY.get(env.LOBBY.idFromName(code)).fetch(request);
    }
    if (url.pathname === '/health') return new Response('ok');
    // The game's own address (Dec 2026): the old workers.dev link and www. send the page there, so a login (a cookie per
    // address) lives in one place. /api and /weather still answer on every address for games that are already open.
    if (request.method === 'GET' && url.hostname !== HOME && (url.hostname.endsWith('.workers.dev') || url.hostname === `www.${HOME}`) &&
      !url.pathname.startsWith('/api/') && url.pathname !== '/weather') return Response.redirect(`https://${HOME}${url.pathname}${url.search}`, 302);
    if (url.pathname.startsWith('/api/auth/')) return handleAuth(request, env, ctx);
    // Can this server send account emails (confirm your email, forgot password)? Issue #55.
    if (url.pathname === '/api/account-features') return Response.json(accountFeatures(env), {headers: {'cache-control': 'no-store'}});
    if (url.pathname === '/api/progress' || url.pathname === '/api/photos' || url.pathname.startsWith('/api/photos/')) return handleProgress(request, env, ctx);
    // Flats you can buy (issue #106): the one list of owners.
    if (url.pathname === '/api/homes' || url.pathname === '/api/homes/buy' || url.pathname === '/api/homes/sell') return handleHomes(request, env, ctx);
    // Friends (issue #115): one WebSocket per logged-in game (friends.js).
    if (url.pathname === '/api/friends/ws') return handleFriends(request, env, ctx);
    if (url.pathname === '/api/feed' || url.pathname.startsWith('/api/feed/')) return handleFeed(request, env, ctx);
    // Face pictures (issue #246): stored like the feed's pictures, in the same object.
    if (url.pathname === '/api/face' || url.pathname.startsWith('/api/face/')) return handleFace(request, env, ctx);
    // The phone (issue #247): the photo of the week and the lobby album, in the same object.
    if (url.pathname === '/api/week' || url.pathname.startsWith('/api/week/') || url.pathname === '/api/album' || url.pathname.startsWith('/api/album/')) return handlePhone(request, env, ctx);
    // Graffiti walls (issue #258): the strokes on the legal walls in Brenneriveien, in the same object.
    if (url.pathname === '/api/graffiti') return handleGraffiti(request, env, ctx);
    // Real weather (issue #23): one shared cache of MET Norway's forecast for Haarklous plass.
    if (url.pathname === '/weather') return env.WEATHER.get(env.WEATHER.idFromName('haarklous')).fetch(request);
    return env.ASSETS.fetch(request);
  }
};

export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx;this.players = new Map();this.next = 1;
    this.vehicles = {};this.occ = {};this.doors = {};this.objs = {};this.fire = {level: 2, t: Date.now()};this.chat = [];
  }
  fetch(request) {
    const code = new URL(request.url).pathname.split('/').pop().toUpperCase();this.code = code;
    const [client, ws] = Object.values(new WebSocketPair());ws.accept();
    if (this.players.size >= MAX_PLAYERS) {ws.send(JSON.stringify({t: 'full', max: MAX_PLAYERS}));ws.close(4001, 'Lobby full');return new Response(null, {status: 101, webSocket: client});}
    const used = new Set([...this.players.values()].map(p => p.slot)), slot = [...Array(MAX_PLAYERS).keys()].find(i => !used.has(i));
    const p = {id: this.next++, slot, ws, name: 'Player', st: null, mic: false, hello: false};this.players.set(p.id, p);
    ws.addEventListener('message', e => {if (typeof e.data !== 'string' || e.data.length > 16000) return;let m;try {m = JSON.parse(e.data);} catch {return;}this.onMessage(p, m);});
    const bye = () => this.leave(p);ws.addEventListener('close', bye);ws.addEventListener('error', bye);
    return new Response(null, {status: 101, webSocket: client});
  }
  send(p, m) {try {p.ws.send(JSON.stringify(m));} catch {}}
  broadcast(m, except) {const s = JSON.stringify(m);for (const p of this.players.values()) if (p !== except && p.hello) try {p.ws.send(s);} catch {}}
  roster() {return [...this.players.values()].filter(p => p.hello).map(p => ({id: p.id, slot: p.slot, name: p.name, mic: p.mic}));}
  fireNow(t = Date.now()) {return Math.max(0, this.fire.level - (t - this.fire.t) / FIRE_DECAY_MS);}
  onMessage(p, m) {
    switch (m.t) {
      case 'hello': {
        p.name = clean(m.name, 24) || 'Player';p.hello = true;
        const states = {};for (const q of this.players.values()) if (q !== p && q.st) states[q.id] = q.st;
        this.send(p, {t: 'welcome', you: p.id, slot: p.slot, code: this.code, max: MAX_PLAYERS, players: this.roster(), states, vehicles: this.vehicles, occ: this.occ, doors: this.doors, objs: this.objs, fire: this.fire, chat: this.chat.slice(-20), now: Date.now()});
        this.broadcast({t: 'join', id: p.id, slot: p.slot, name: p.name, mic: p.mic}, p);
        break;
      }
      case 'st': p.st = m.s;this.broadcast({t: 'st', id: p.id, s: m.s}, p);break;
      case 'vs': {const o = this.occ[m.v];if (o && o.d === p.id) {this.vehicles[m.v] = m.s;this.broadcast({t: 'vs', v: m.v, s: m.s}, p);}break;}
      case 'claim': {
        const v = String(m.v), seat = SEATS.includes(m.seat) ? m.seat : 'd', o = this.occ[v] || (this.occ[v] = {});
        for (const [k, q] of Object.entries(this.occ)) if (k !== v) for (const s of SEATS) if (q[s] === p.id) delete q[s];
        const ok = !o[seat] || o[seat] === p.id;if (ok) {for (const s of SEATS) if (o[s] === p.id) delete o[s];o[seat] = p.id;}
        this.send(p, {t: 'claim', v, seat, ok, by: o[seat] || null});if (ok) this.broadcast({t: 'occ', occ: this.occ});
        break;
      }
      case 'release': {
        const v = String(m.v), o = this.occ[v];
        if (o) {if (o.d === p.id) {delete o.d;if (m.s) {this.vehicles[v] = m.s;this.broadcast({t: 'vs', v, s: m.s}, p);}}for (const s of SEATS) if (s !== 'd' && o[s] === p.id) delete o[s];}
        this.broadcast({t: 'occ', occ: this.occ});break;
      }
      case 'chat': {
        const text = clean(m.text, 200);if (!text) break;
        const line = {id: p.id, slot: p.slot, name: p.name, text, at: Date.now()};this.chat.push(line);if (this.chat.length > 40) this.chat.shift();
        this.broadcast({t: 'chat', ...line});break;
      }
      case 'door': this.doors[clean(m.id, 60)] = !!m.open;this.broadcast({t: 'door', id: clean(m.id, 60), open: !!m.open}, p);break;
      // A small shared thing (null removes it): kept for players who join later, passed on to the others.
      case 'obj': {
        const id = clean(m.id, 60), v = m.v ?? null, size = JSON.stringify(v).length;
        if (!id || size > OBJ_BYTES || (v !== null && !(id in this.objs) && Object.keys(this.objs).length >= OBJ_MAX)) break;
        if (v === null) delete this.objs[id];else this.objs[id] = v;
        this.broadcast({t: 'obj', id, v}, p);break;
      }
      case 'fire': {const now = Date.now();this.fire = {level: Math.min(FIRE_MAX, this.fireNow(now) + 1), t: now};this.broadcast({t: 'fire', fire: this.fire, by: p.id});break;}
      case 'name': p.name = clean(m.name, 24) || p.name;this.broadcast({t: 'name', id: p.id, name: p.name});break;
      case 'mic': p.mic = !!m.on;this.broadcast({t: 'mic', id: p.id, on: p.mic});break;
      case 'rtc': {const q = this.players.get(m.to);if (q && q.hello) this.send(q, {t: 'rtc', from: p.id, d: m.d});break;}
      case 'ping': this.send(p, {t: 'pong', now: Date.now(), c: m.c});break;
    }
  }
  leave(p) {
    if (!this.players.delete(p.id)) return;
    for (const o of Object.values(this.occ)) for (const s of SEATS) if (o[s] === p.id) delete o[s];
    this.broadcast({t: 'leave', id: p.id});this.broadcast({t: 'occ', occ: this.occ});
  }
}

/* MET Norway Locationforecast 2.0 (complete) for Haarklous plass, cached for every player (issue #23). MET's terms: identify the
 * app in the User-Agent, never ask again before the answer's Expires time, ask with If-Modified-Since = the last Last-Modified,
 * back off on errors, credit "MET Norway" (CC BY 4.0). Browsers should not call api.met.no themselves, so the game asks here.
 * GET /weather -> {source, licence, updated_at, fetched_at, timeseries: [the first 6 hourly entries]} with CORS for any page.
 */
const MET_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=59.9364&lon=10.7767';
const MET_UA = 'haarklous-online/1.0 https://haarklous-online.no';
export class Weather {
  constructor(ctx) {this.ctx = ctx;this.c = null;this.pending = null;}
  async fetch() {
    if (!this.c) this.c = (await this.ctx.storage.get('c')) || null;
    if (!this.c || Date.now() >= this.c.expires) {
      if (!this.pending) this.pending = this.refresh().finally(() => {this.pending = null;});
      await this.pending;
    }
    const cors = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'};
    if (!this.c) return new Response('{"error":"unavailable"}', {status: 502, headers: cors});
    return new Response(this.c.body, {headers: {...cors, 'Cache-Control': `public, max-age=${Math.max(60, Math.floor((this.c.expires - Date.now()) / 1000))}`}});
  }
  async refresh() {
    const headers = {'User-Agent': MET_UA, Accept: 'application/json'};
    if (this.c && this.c.lastModified) headers['If-Modified-Since'] = this.c.lastModified;
    try {
      const r = await fetch(MET_URL, {headers}), expires = Date.parse(r.headers.get('Expires') || '') || Date.now() + 30 * 60e3;
      if (r.status === 200 || r.status === 203) {
        const j = await r.json();
        this.c = {lastModified: r.headers.get('Last-Modified'), expires, body: JSON.stringify({
          source: 'MET Norway', licence: 'CC BY 4.0', updated_at: j.properties.meta.updated_at, fetched_at: new Date().toISOString(),
          deprecated: r.status === 203, timeseries: j.properties.timeseries.slice(0, 6)})};
      } else if (r.status === 304 && this.c) this.c.expires = expires;
      else if (this.c) this.c.expires = Date.now() + 10 * 60e3;// 429 / 5xx: keep the old forecast and ask again later
      if (this.c) await this.ctx.storage.put('c', this.c);
    } catch {if (this.c) this.c.expires = Date.now() + 10 * 60e3;}
  }
}

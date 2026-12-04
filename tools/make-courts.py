"""Football pitches and basketball courts you can play on (issue #256) from OpenStreetMap -> courts-data.js.

    python tools/make-courts.py [--fetch]

--fetch downloads the outlines of the chosen OSM pitches (by id) and, for each, the named park it lies in and the named streets
near it (one small Overpass request) into assets/osm/courts-osm-2026-12-04.json.gz; without it the saved file is used.
The pitches were chosen on 4 Dec 2026 from a survey of leisure=pitch + sport=soccer | basketball in the map's box: real pitches
inside the old square and the district patches (the ground there is the game's own, the west is built tile by tile):
- football: Haarklous plass fotballbane (by home), Muselunden minibane, Dælenenga kunstgressbane, Grünerhagen kunstgressbane
  (Grünerløkka) and Caltexløkka (Tøyen), all 7-a-side or smaller in the game;
- basketball (hoops=2): the courts by Mailundveien (Torshov), in Grünerhagen, Jordal basketballbane and by Caltexløkka.
Writes window.COURTS = {attribution, list: [[id, kind 'f' | 'b', name, cx, cs, ux, us, L, W]]} in the game's local metres
(x east, s south of Haarklous plass 17A): the pitch's smallest bounding rectangle (centre, long axis, length, width).
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import gzip
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'assets', 'osm', 'courts-osm-2026-12-04.json.gz')
AGENT = 'haarklous-online/1.0 (game map build)'

# (osm way id, kind, name or None = '<Park or street>')
PITCHES = [
    (784647207, 'f', 'Haarklous plass fotballbane'),
    (172317126, 'f', 'Muselunden minibane'),
    (4708872, 'f', 'Dælenenga kunstgressbane'),
    (70175005, 'f', 'Grünerhagen kunstgressbane'),
    (10571675, 'f', 'Caltexløkka'),
    (784647212, 'b', None),
    (70174999, 'b', None),
    (461359428, 'b', 'Jordal basketballbane'),
    (1229159292, 'b', 'Basketball court by Caltexløkka'),
]

src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
KX = 111320 * math.cos(math.radians(LAT0))
loc = lambda lat, lon: ((lon - LON0) * KX, (LAT0 - lat) * 111320)
URLS = ('https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter',
        'https://maps.mail.ru/osm/tools/overpass/api/interpreter')


def overpass(q):
    for attempt in range(12):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': AGENT})
            return json.loads(urllib.request.urlopen(req, timeout=120).read().decode('utf-8'))['elements']
        except Exception as e:
            print('  overpass', url, 'failed:', e, file=sys.stderr, flush=True)
            time.sleep(6)
    sys.exit('no Overpass server answered')


def fetch():
    ids = ','.join(str(w) for w, _, _ in PITCHES)
    els = overpass(f'[out:json][timeout:120];way(id:{ids})->.w;.w out geom;(way(around.w:40)[leisure=park][name];rel(around.w:40)[leisure=park][name];);out tags center;'
                   f'way(around.w:80)[highway][name];out tags center;')
    pts = lambda e: loc(e['center']['lat'], e['center']['lon'])
    parks = [e for e in els if e.get('tags', {}).get('leisure') == 'park' and 'center' in e]
    streets = [e for e in els if 'highway' in e.get('tags', {}) and 'center' in e]
    out = {'attribution': 'Map data (c) OpenStreetMap contributors (ODbL 1.0)', 'pitches': []}
    for w in [e for e in els if e['type'] == 'way' and 'geometry' in e]:
        c = loc(sum(p['lat'] for p in w['geometry']) / len(w['geometry']), sum(p['lon'] for p in w['geometry']) / len(w['geometry']))
        near = lambda L, r: [e['tags']['name'] for d, e in sorted(((math.hypot(pts(e)[0] - c[0], pts(e)[1] - c[1]), e) for e in L), key=lambda t: t[0]) if d < r]
        out['pitches'].append({'id': w['id'], 'tags': {k: v for k, v in w.get('tags', {}).items() if k in ('name', 'sport', 'surface', 'hoops', 'leisure')},
                               'geometry': [[round(p['lat'], 7), round(p['lon'], 7)] for p in w['geometry']], 'parks': near(parks, 160)[:2], 'streets': list(dict.fromkeys(near(streets, 90)))[:3]})
    with gzip.open(SRC, 'wt', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'), ensure_ascii=False)
    print('saved', SRC, len(out['pitches']), 'pitches', flush=True)


def rect(r):
    """The smallest bounding rectangle of a ring: centre, long axis, length, width."""
    best = None
    for i in range(len(r)):
        a, b = r[i], r[(i + 1) % len(r)]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < .5: continue
        u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); v = (-u[1], u[0])
        pu = [p[0] * u[0] + p[1] * u[1] for p in r]; pv = [p[0] * v[0] + p[1] * v[1] for p in r]
        A = (max(pu) - min(pu)) * (max(pv) - min(pv))
        if best is None or A < best[0]: best = (A, u, v, (max(pu) + min(pu)) / 2, (max(pv) + min(pv)) / 2, max(pu) - min(pu), max(pv) - min(pv))
    _, u, v, cu, cv, lu, lv = best
    if lv > lu: u, v, cu, cv, lu, lv = v, (-v[0], -v[1]), cv, -cu, lv, lu
    if u[0] < 0 or (u[0] == 0 and u[1] < 0): u, cu = (-u[0], -u[1]), -cu   # one way round, so the data is stable
    c = (u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv)
    return c, u, lu, lv


def main():
    if '--fetch' in sys.argv or not os.path.exists(SRC): fetch()
    with gzip.open(SRC, 'rt', encoding='utf-8') as f:
        d = json.load(f)
    by = {p['id']: p for p in d['pitches']}
    rows = []
    for wid, kind, name in PITCHES:
        p = by.get(wid)
        if not p: print('missing', wid); continue
        r = [loc(lat, lon) for lat, lon in p['geometry']]
        if r[0] == r[-1]: r = r[:-1]
        c, u, L, W = rect(r)
        if not name:
            where = p['parks'][0] if p['parks'] else (p['streets'][0] if p['streets'] else 'Oslo')
            name = f'Basketball court ({where})'
        rows.append([f'w{wid}', kind, name, round(c[0], 2), round(c[1], 2), round(u[0], 5), round(u[1], 5), round(L, 2), round(W, 2)])
        print(f'{name:40s} {kind} {L:6.1f} x {W:5.1f} m at ({c[0]:.0f}, {c[1]:.0f})', p['tags'].get('hoops', ''), p['tags'].get('surface', ''))
    body = json.dumps({'attribution': d['attribution'], 'list': rows}, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(ROOT, 'courts-data.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* Generated by tools/make-courts.py (issue #256: football pitches and basketball courts). Map data © OpenStreetMap contributors (ODbL). */\n')
        f.write("(typeof window === 'undefined' ? globalThis : window).COURTS = " + body + ';\n')
    print('wrote courts-data.js', len(body), 'bytes')


main()

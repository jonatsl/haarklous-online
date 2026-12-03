"""Ice rinks, frozen ponds and badminton halls (issue #227) from OpenStreetMap -> sports-data.js.

    python tools/make-sports.py [--fetch]

--fetch downloads the outlines of the chosen OSM objects (by id, one small Overpass request) into
assets/osm/sports-osm-2026-12-03.json.gz; without it the saved file is used. The places were chosen from a survey of the map's
whole box (x -11300..2400, s -4000..4500) on 3 Dec 2026:
- leisure=ice_rink / sport=ice_skating|ice_hockey|bandy: the outdoor ones are used (the indoor halls Grunerhallen, Jordal,
  Lorenhallen, Sonja Henie ishall and Jar Isforum are not: they would need a whole hall inside). Spikersuppa is tagged as a
  fountain (natural=water) but is Oslo's best-known city rink in winter, so it is added by name.
- natural=water ponds and dams with a name, inside the map: the ones that are skated on in real winters.
- sport=badminton: OpenStreetMap has none inside the map, so badminton is played in two real multi-sport halls
  (leisure=sports_centre, sport=multi), where badminton is a usual hall sport.
Writes window.SPORTS = {attribution, rinks: [{id, name, kind 'rink' | 'bandy' | 'pond', made, hockey? {c, u, L, W}, oval? {c, u, a, b}
(ponds: the cleared oval with snow banks round it), ring [x, s, ...]}],
halls: [{id, name, patch}]} in the game's local metres (x east, s south of Haarklous plass 17A), rings simplified to 0.25 m.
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
SRC = os.path.join(ROOT, 'assets', 'osm', 'sports-osm-2026-12-03.json.gz')
AGENT = 'haarklous-online/1.0 (game map build)'

# (osm type+id, name, kind, made ice, hockey rink inside)
RINKS = [
    ('r11158886', 'Spikersuppa', 'rink', True, False),
    ('w4272321', 'Frogner stadion', 'rink', True, True),
    ('w4709674', 'Voldsløkka kunstisbane', 'rink', True, True),
    ('w681578775', 'Skøytebane (Tøyen)', 'rink', True, False),
    ('w1002250645', 'Skøytebane (Storo)', 'rink', True, False),
    ('w1419690423', 'Jar, the outdoor rink', 'rink', True, True),
    ('w5046575', 'Gressbanen', 'bandy', True, False),
    ('w474697289', 'Bergbanen', 'bandy', True, False),
    ('w108114139', 'Stabekkbanen', 'bandy', True, False),
    ('w27241128', 'Øvre Frognerdammen', 'pond', False, False),
    ('w119432321', 'Nedre Smestaddammen', 'pond', False, False),
    ('r9366941', 'Øvre Smestaddammen', 'pond', False, False),
    ('w5035873', 'Holmendammen', 'pond', False, False),
    ('w5660374', 'Trollvann', 'pond', False, False),
    ('r14637129', 'Nydalsdammen (Akerselva)', 'pond', False, False),
    ('r4039628', 'Svanedammen', 'pond', False, False),
    ('w88035075', 'Hovindammen', 'pond', False, False),
    ('w371639595', 'Teglverksdammen', 'pond', False, False),
    ('w809900946', 'Slottsdammen', 'pond', False, False),
    ('r7797944', 'Dronningdammen', 'pond', False, False),
    ('r11792465', 'Kværnerdammen', 'pond', False, False),
    ('w108114140', 'Tjernsrudtjernet', 'pond', False, False),
    ('w299679466', 'Egerdammen', 'pond', False, False),
]
HALLS = [('w519129573', 'Grefsenhallen', 'grefsen'), ('w133322748', 'Hovseterhallen', 'holmenkollen')]

src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
KX = 111320 * math.cos(math.radians(LAT0))
loc = lambda p: ((p['lon'] - LON0) * KX, (LAT0 - p['lat']) * 111320)


def fetch():
    ways = [i[1:] for i, *_ in RINKS if i[0] == 'w']
    rels = [i[1:] for i, *_ in RINKS if i[0] == 'r']
    q = f'[out:json][timeout:90];(way(id:{",".join(ways)});rel(id:{",".join(rels)}););out geom;'
    urls = ('https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
            'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')
    for attempt in range(16):
        url = urls[attempt % len(urls)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': AGENT})
            d = json.loads(urllib.request.urlopen(req, timeout=120).read().decode('utf-8'))
            break
        except Exception as e:
            print('  overpass', url, 'failed:', e, file=sys.stderr, flush=True)
            time.sleep(6)
    else:
        sys.exit('no Overpass server answered')
    keep = {'name', 'leisure', 'sport', 'natural', 'water', 'surface', 'amenity'}
    out = {'attribution': 'Map data (c) OpenStreetMap contributors (ODbL 1.0)', 'elements': []}
    for e in d['elements']:
        r = {'type': e['type'], 'id': e['id'], 'tags': {k: v for k, v in e.get('tags', {}).items() if k in keep}}
        if e['type'] == 'way':
            r['geometry'] = [[round(p['lat'], 7), round(p['lon'], 7)] for p in e['geometry']]
        else:
            r['members'] = [{'role': m.get('role', ''), 'geometry': [[round(p['lat'], 7), round(p['lon'], 7)] for p in m.get('geometry', [])]} for m in e['members'] if m['type'] == 'way']
        out['elements'].append(r)
    with gzip.open(SRC, 'wt', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'))
    print('saved', SRC, len(out['elements']), 'elements')


def stitch(parts):
    """Join member ways (lists of points) into closed rings."""
    parts = [p[:] for p in parts if len(p) > 1]
    rings = []
    while parts:
        r = parts.pop(0)
        while r[0] != r[-1]:
            for i, p in enumerate(parts):
                if p[0] == r[-1]: r += p[1:]
                elif p[-1] == r[-1]: r += p[::-1][1:]
                elif p[-1] == r[0]: r = p + r[1:]
                elif p[0] == r[0]: r = p[::-1] + r[1:]
                else: continue
                parts.pop(i)
                break
            else:
                break
        if r[0] == r[-1] and len(r) > 3: rings.append(r)
    return rings


def area(r):
    return sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r))) / 2


def simplify(pts, tol):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]
    dx, ds = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, ds) or 1e-9
    i, dmax = 0, -1
    for k in range(1, len(pts) - 1):
        d = abs((pts[k][0] - a[0]) * ds - (pts[k][1] - a[1]) * dx) / L
        if d > dmax: i, dmax = k, d
    if dmax <= tol: return [a, b]
    return simplify(pts[:i + 1], tol)[:-1] + simplify(pts[i:], tol)


def ring_of(e):
    if e['type'] == 'way':
        r = [loc({'lat': p[0], 'lon': p[1]}) for p in e['geometry']]
        rings = [r]
    else:
        outer = [[loc({'lat': p[0], 'lon': p[1]}) for p in m['geometry']] for m in e['members'] if m['role'] in ('outer', '')]
        rings = stitch(outer)
    r = max(rings, key=lambda q: abs(area(q)))
    if r[0] == r[-1]: r = r[:-1]
    if area(r) < 0: r = r[::-1]   # counter-clockwise in (x, s)
    k = max(range(len(r)), key=lambda i: math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]))   # a closed ring: two open halves
    r = simplify(r[:k + 1], .25)[:-1] + simplify(r[k:] + [r[0]], .25)[:-1]
    return r


def hockey_rink(r):
    """The biggest rink (up to 60 x 30 m, ratio 2:1) on the outline's long axis, centred: {c, u, L, W} or None."""
    best = None
    for i in range(len(r)):
        a, b = r[i], r[(i + 1) % len(r)]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 1: continue
        u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); v = (-u[1], u[0])
        pu = [p[0] * u[0] + p[1] * u[1] for p in r]; pv = [p[0] * v[0] + p[1] * v[1] for p in r]
        A = (max(pu) - min(pu)) * (max(pv) - min(pv))
        if best is None or A < best[0]: best = (A, u, v, (max(pu) + min(pu)) / 2, (max(pv) + min(pv)) / 2, max(pu) - min(pu), max(pv) - min(pv))
    _, u, v, cu, cv, lu, lv = best
    if lv > lu: u, v, cu, cv, lu, lv = v, (-v[0], -v[1]), cv, -cu, lv, lu
    c = (u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv)

    def inside(p):
        k = False
        for i in range(len(r)):
            a, b = r[i], r[i - 1]
            if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: k = not k
        return k
    L = 60.0
    while L >= 30:
        W = L / 2
        if all(inside((c[0] + u[0] * L / 2 * fa + v[0] * W / 2 * fb, c[1] + u[1] * L / 2 * fa + v[1] * W / 2 * fb)) for fa in (-1.04, -.5, 0, .5, 1.04) for fb in (-1.06, 0, 1.06)):
            return {'c': [round(c[0], 2), round(c[1], 2)], 'u': [round(u[0], 5), round(u[1], 5)], 'L': L, 'W': W}
        L -= 2
    return None


def inside_ring(r, p):
    k = False
    for i in range(len(r)):
        a, b = r[i], r[i - 1]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: k = not k
    return k


def dist_ring(r, p):
    best = 1e18
    for i in range(len(r)):
        a, b = r[i - 1], r[i]
        dx, ds = b[0] - a[0], b[1] - a[1]
        L2 = dx * dx + ds * ds or 1e-9
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ds) / L2))
        best = min(best, math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - ds * t))
    return best


def pond_oval(r, margin=2.5, amax=45.0):
    """The cleared oval on a pond: the biggest ellipse (semi-axes a >= b, a <= amax) that stays `margin` m inside the shore.
    Searched over centres on a grid, a few headings and axis ratios -> {c, u, a, b} or None."""
    xs = [p[0] for p in r]; ss = [p[1] for p in r]
    step = max(1.5, min(max(xs) - min(xs), max(ss) - min(ss)) / 30)
    best = None
    cx = min(xs) + step / 2
    cands = []
    while cx < max(xs):
        cs = min(ss) + step / 2
        while cs < max(ss):
            if inside_ring(r, (cx, cs)):
                d = dist_ring(r, (cx, cs))
                if d > margin + 3: cands.append((d, cx, cs))
            cs += step
        cx += step
    cands.sort(reverse=True)
    for d, cx, cs in cands[:14]:
        for k in range(8):
            h = k * math.pi / 8; u = (math.cos(h), math.sin(h)); v = (-u[1], u[0])
            for ratio in (1, 1.4, 1.8, 2.3):
                lo, hi = 0.0, min(amax, d * ratio)
                for _ in range(10):
                    a = (lo + hi) / 2; b = a / ratio
                    ok = all(inside_ring(r, q) and dist_ring(r, q) >= margin for q in
                             ((cx + u[0] * a * math.cos(t) + v[0] * b * math.sin(t), cs + u[1] * a * math.cos(t) + v[1] * b * math.sin(t))
                              for t in (j * math.pi / 12 for j in range(24))))
                    if ok: lo = a
                    else: hi = a
                a = lo; b = a / ratio
                if b < 4: continue
                if best is None or a * b > best[0]: best = (a * b, cx, cs, u, a, b)
    if not best: return None
    _, cx, cs, u, a, b = best
    return {'c': [round(cx, 2), round(cs, 2)], 'u': [round(u[0], 5), round(u[1], 5)], 'a': round(a, 2), 'b': round(b, 2)}


def main():
    if '--fetch' in sys.argv or not os.path.exists(SRC): fetch()
    with gzip.open(SRC, 'rt', encoding='utf-8') as f:
        d = json.load(f)
    by = {e['type'][0] + str(e['id']): e for e in d['elements']}
    rinks = []
    for oid, name, kind, made, hockey in RINKS:
        e = by.get(oid)
        if not e: print('missing', oid, name); continue
        r = ring_of(e)
        row = {'id': oid, 'name': name, 'kind': kind, 'made': made, 'ring': [round(v, 2) for p in r for v in p]}
        if kind == 'pond':
            ov = pond_oval(r)
            if ov: row['oval'] = ov
            else: print('no room for a cleared oval on', name)
        if hockey:
            h = hockey_rink(r)
            if h: row['hockey'] = h
            else: print('no room for a hockey rink at', name)
        rinks.append(row)
        print(f'{name:28s} {kind:5s} {abs(area(r)):8.0f} m2 {len(r):4d} points', 'hockey %gx%g' % (row['hockey']['L'], row['hockey']['W']) if 'hockey' in row else '', 'oval %gx%g' % (row['oval']['a'] * 2, row['oval']['b'] * 2) if 'oval' in row else '')
    out = {'attribution': d['attribution'], 'rinks': rinks, 'halls': [{'id': i, 'name': n, 'patch': p} for i, n, p in HALLS]}
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(ROOT, 'sports-data.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* Generated by tools/make-sports.py (issue #227: ice rinks, frozen ponds, badminton halls). Map data © OpenStreetMap contributors (ODbL). */\n')
        f.write("(typeof window === 'undefined' ? globalThis : window).SPORTS = " + body + ';\n')
    print('wrote sports-data.js', len(body), 'bytes')


main()

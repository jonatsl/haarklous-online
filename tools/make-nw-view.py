"""Make nw-view-data.js from assets/osm/nw-view-osm.json.gz (tools/fetch-nw-view.py; issue #237): the north-west of the view from
Grefsenkollen (Vinderen, Slemdal, Holmen, Gaustad), for the view only: streets and paths, buildings (outline, height, hip roof
or not) and areas (forest, parks and grass, pitches, water, cemeteries, school yards, parking), in the game's local metres.

    python tools/make-nw-view.py      (then python build.py)

Compact: roads [kind, x, s, dx, ds, ...] (whole metres; after the first point the steps), buildings [height in dm, hip 0/1, x, s,
dx, ds, ...] (half metres; none under 40 m2), areas [kind, x, s, dx, ds, ...] (whole metres, simplified to 2 m), all clipped to the box (areas: their points clamped to it). Data (c)
OpenStreetMap contributors, ODbL 1.0.
"""
import gzip
import json
import math
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
osm = json.load(gzip.open(os.path.join(ROOT, 'assets/osm/nw-view-osm.json.gz'), 'rt', encoding='utf-8'))
X0, S0, X1, S1 = osm['box']
src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
KX = 111320 * math.cos(math.radians(LAT0))
loc = lambda p: ((p['lon'] - LON0) * KX, (LAT0 - p['lat']) * 111320)

ROAD_KINDS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian',
              'footway', 'path', 'cycleway', 'track', 'steps', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'rail', 'tram']
AREA_KINDS = ['grass', 'wood', 'playground', 'pitch', 'parking', 'yard', 'water', 'cemetery', 'rail', 'sand', 'rock', 'garden']
TAGMAP = [('natural', {'water': 'water', 'wood': 'wood', 'scrub': 'grass', 'grassland': 'grass', 'heath': 'grass', 'bare_rock': 'rock', 'wetland': 'grass'}),
          ('leisure', {'park': 'grass', 'garden': 'grass', 'playground': 'playground', 'pitch': 'pitch', 'stadium': 'pitch', 'track': 'pitch', 'golf_course': 'grass', 'swimming_pool': 'water'}),
          ('landuse', {'grass': 'grass', 'meadow': 'grass', 'recreation_ground': 'grass', 'village_green': 'grass', 'forest': 'wood', 'cemetery': 'cemetery', 'allotments': 'grass',
                       'railway': 'rail', 'construction': 'sand', 'farmland': 'grass', 'residential': 'garden'}),
          ('amenity', {'parking': 'parking', 'school': 'yard', 'grave_yard': 'cemetery'})]
ORDER = ['garden', 'grass', 'wood', 'cemetery', 'yard', 'parking', 'rail', 'sand', 'rock', 'pitch', 'playground', 'water']
SKIP = {'roof', 'no', 'ruins', 'demolished', 'collapsed', 'disused', 'proposed', 'abandoned', 'construction'}
SMALL = {'garage', 'garages', 'shed', 'hut', 'greenhouse', 'kiosk', 'service', 'toilets', 'barn', 'carport', 'transformer_tower'}
HOUSES = {'house', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'villa', 'cabin', 'farm'}
DEFAULT_LEVELS = {'apartments': 4, 'residential': 3, 'dormitory': 5, 'terrace': 2, 'house': 2, 'semidetached_house': 2, 'detached': 2, 'office': 4,
                  'commercial': 3, 'retail': 2, 'industrial': 2, 'school': 3, 'university': 4, 'hospital': 5, 'church': 3}


def num(v):
    return float(str(v).split(';')[0].replace(',', '.').replace('m', '').strip())


def simplify(pts, tol):                                   # Douglas-Peucker
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, as_ = pts[a]
        bx, bs = pts[b]
        L = math.hypot(bx - ax, bs - as_) or 1e-9
        best, bi = 0, -1
        for i in range(a + 1, b):
            d = abs((bx - ax) * (as_ - pts[i][1]) - (ax - pts[i][0]) * (bs - as_)) / L
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def simplify_ring(ring, tol):                             # a closed ring (first point not repeated): cut at its farthest point
    k = max(range(len(ring)), key=lambda i: math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]))
    if k == 0:
        return ring
    return simplify(ring[:k + 1], tol)[:-1] + simplify(ring[k:] + [ring[0]], tol)[:-1]


def delta(pts):                                           # [x, s, dx, ds, ...] in whole units (each point rounded, then differences)
    q = [(int(round(x)), int(round(s))) for x, s in pts]
    out = list(q[0])
    for a, b in zip(q, q[1:]):
        out += [b[0] - a[0], b[1] - a[1]]
    return out


def inside(x, s, m=0):
    return X0 - m <= x <= X1 + m and S0 - m <= s <= S1 + m


def rings_of(e):                                          # closed rings of a way or a multipolygon's outer members (stitched)
    if e['type'] == 'way':
        g = [loc(p) for p in e.get('geometry', [])]
        return [g] if len(g) >= 4 and math.hypot(g[0][0] - g[-1][0], g[0][1] - g[-1][1]) < .5 else []
    parts = [[loc(p) for p in m.get('geometry', [])] for m in e.get('members', []) if m.get('role', 'outer') in ('outer', '') and m.get('geometry')]
    rings, open_ = [], []
    for p in parts:
        (rings if len(p) >= 4 and math.hypot(p[0][0] - p[-1][0], p[0][1] - p[-1][1]) < .5 else open_).append(p)
    while open_:
        cur = open_.pop()
        grown = True
        while grown and math.hypot(cur[0][0] - cur[-1][0], cur[0][1] - cur[-1][1]) >= .5:
            grown = False
            for i, q in enumerate(open_):
                for qq in (q, q[::-1]):
                    if math.hypot(cur[-1][0] - qq[0][0], cur[-1][1] - qq[0][1]) < .5:
                        cur = cur + qq[1:]
                        open_.pop(i)
                        grown = True
                        break
                if grown:
                    break
        if len(cur) >= 4 and math.hypot(cur[0][0] - cur[-1][0], cur[0][1] - cur[-1][1]) < .5:
            rings.append(cur)
    return rings


roads, buildings, areas = [], [], []
for e in osm['elements']:
    t = e.get('tags', {})
    if 'building' in t and e['type'] == 'way':
        kind = t['building']
        if kind in SKIP:
            continue
        g = [loc(p) for p in e.get('geometry', [])]
        if len(g) < 4:
            continue
        cx, cs = sum(p[0] for p in g[:-1]) / (len(g) - 1), sum(p[1] for p in g[:-1]) / (len(g) - 1)
        if not inside(cx, cs):
            continue
        area = abs(sum(g[i][0] * g[i + 1][1] - g[i + 1][0] * g[i][1] for i in range(len(g) - 1))) / 2
        if area < 40:                                     # (sheds and garages: under a pixel from the hill)
            continue
        h = None
        try:
            h = num(t['height']) if 'height' in t else None
        except ValueError:
            pass
        if h is None:
            lv = DEFAULT_LEVELS.get(kind, 2)
            try:
                lv = num(t['building:levels']) if 'building:levels' in t else lv
            except ValueError:
                pass
            h = 2.8 if kind in SMALL else max(1, lv) * (2.8 if kind in HOUSES else 3.1) + .5
        hip = 1 if (t.get('roof:shape') in ('hipped', 'gabled', 'pyramidal') or kind in HOUSES or (kind == 'yes' and area < 260 and h < 10)) else 0
        ring = simplify_ring(g[:-1], .5)
        if len(ring) < 3:
            continue
        buildings.append([int(round(min(h, 120) * 10)), hip] + delta([(x * 2, s * 2) for x, s in ring]))
    elif 'highway' in t or t.get('railway') in ('rail', 'tram', 'light_rail', 'subway'):
        if t.get('tunnel') in ('yes', 'building_passage') or e['type'] != 'way':
            continue
        k = t.get('highway') or ('tram' if t.get('railway') == 'tram' else 'rail')
        if k == 'bridleway':
            k = 'path'
        if k not in ROAD_KINDS or (k == 'rail' and t.get('railway') == 'subway'):
            continue
        g = [loc(p) for p in e.get('geometry', [])]
        # (only the pieces inside the box, a little over its edge)
        run = []
        for p in g + [None]:
            if p is not None and inside(p[0], p[1], 60):
                run.append(p)
                continue
            if len(run) >= 2:
                roads.append([ROAD_KINDS.index(k)] + delta(simplify(run, 1.0)))
            run = []
    elif e['type'] in ('way', 'relation'):
        kind = None
        for key, mp in TAGMAP:
            if t.get(key) in mp:
                kind = mp[t[key]]
                break
        if kind is None:
            continue
        for ring in rings_of(e):
            if not any(inside(x, s, 400) for x, s in ring):
                continue
            pts = simplify_ring([(min(X1 + 40, max(X0 - 40, x)), min(S1 + 40, max(S0 - 40, s))) for x, s in ring[:-1]], 2.0)
            if len(pts) < 3:
                continue
            areas.append([AREA_KINDS.index(kind)] + delta(pts))
areas.sort(key=lambda a: ORDER.index(AREA_KINDS[a[0]]))
data = {'note': 'The north-west of the view from Grefsenkollen (issue #237), view only. Data (c) OpenStreetMap contributors, ODbL 1.0.',
        'box': [X0, S0, X1, S1], 'roadKinds': ROAD_KINDS, 'areaKinds': AREA_KINDS, 'roads': roads, 'buildings': buildings, 'areas': areas}
js = ('(function (root, data) {if (typeof module === \'object\' && module.exports) module.exports = data;else root.NW_VIEW = data;})'
      '(typeof window === \'undefined\' ? globalThis : window, ' + json.dumps(data, separators=(',', ':')) + ');\n')
open(os.path.join(ROOT, 'nw-view-data.js'), 'w', encoding='utf-8').write(js)
print(f'nw-view-data.js: {len(roads)} roads, {len(buildings)} buildings, {len(areas)} areas, {len(js) / 1024:.0f} KB')

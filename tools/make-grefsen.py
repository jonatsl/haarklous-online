"""Build grefsen-extra-data.js: Grefsenkollen's own things (issue #189), after tools/fetch-district.py grefsen and make-district.py grefsen.

    python tools/make-grefsen.py        (downloads assets/osm/grefsen-extra-osm.json once: pistes, lifts, viewpoints, masts)

Output: window.GREFSEN = {
  forest: {x0, s0, step 8, nx, ns, bits, quarters}   8 m cells of the grefsen patch box that are forest (OSM natural=wood / landuse=forest /
           natural=scrub with their holes, less buildings + 3 m, roads + 1.5 m, water, parks, pitches, gardens, the pistes), row-major
           bits, base64; quarters: 4 bits per set cell (its 4 m quarters that are wholly forest, bit 2 × s half + x half); the game
           plants its conifers there (no tree positions are stored).
  pistes: [{name, level, w (cleared width m), p [x, s, ...]}]    lifts: [{name, p [x0, s0, x1, s1]}]
  restaurant: ring [x, s, ...] (OSM way 61815190)   peak [x, s, ele]   viewpoints [[x, s], ...]   masts [[x, s, height]]
  lake: ring of Trollvann [x, s, ...]   lit: [[x, s, ...], ...] the floodlit pistes' lines
}
Local frame as surroundings-data.js (metres east and south of Haarklous plass 17A). Map data (c) OpenStreetMap contributors (ODbL).
"""
import base64
import gzip
import json
import math
import os
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
AGENT = 'haarklous-online/1.0 (game map build)'
X0, S0, X1, S1 = -800, -3504, 2304, -400                  # the grefsen patch box
src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
D = json.loads(src[src.index('{'):src.rindex('}') + 1])
LAT0, LON0 = D['origin']['lat'], D['origin']['lon']
KX = 111320 * math.cos(math.radians(LAT0))
local = lambda p: ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * 111320)
osm = json.load(gzip.open(os.path.join(ROOT, 'assets/osm/grefsen-osm.json.gz'), 'rt', encoding='utf-8'))['elements']
extra_path = os.path.join(ROOT, 'assets/osm/grefsen-extra-osm.json')
if not os.path.exists(extra_path):                 # (EXTRA_JSON=<file>: use an Overpass answer saved earlier with the same query)
    q = '''[out:json][timeout:90][bbox:59.950,10.790,59.972,10.835];
(way["piste:type"];relation["piste:type"];way[aerialway];node[aerialway];node[tourism];way[tourism];node[man_made];way[man_made=mast];way[man_made=tower];node[amenity];way[amenity=restaurant];way[landuse=winter_sports];relation[landuse=winter_sports];way[highway=path][name];way[lit][highway];way[leisure=pitch][lit];way[natural=bare_rock];node[natural=peak];node[natural=viewpoint];way["ski"];);out geom;'''
    if os.environ.get('EXTRA_JSON'):
        ex = json.load(open(os.environ['EXTRA_JSON'], encoding='utf-8'))
    else:
        url = os.environ.get('OVERPASS', 'https://overpass-api.de/api/interpreter')
        req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': q}).encode(), headers={'User-Agent': AGENT})
        ex = json.loads(urllib.request.urlopen(req, timeout=200).read().decode('utf-8'))
    keep = {'name', 'piste:type', 'piste:difficulty', 'aerialway', 'tourism', 'amenity', 'natural', 'man_made', 'ele', 'height', 'lit', 'leisure', 'highway'}
    ex['elements'] = [e for e in ex['elements'] if any(k in e.get('tags', {}) for k in ('piste:type', 'aerialway', 'tourism', 'natural', 'man_made')) or e.get('tags', {}).get('amenity') == 'restaurant']
    for e in ex['elements']:
        e['tags'] = {k: v for k, v in e.get('tags', {}).items() if k in keep}
        for k in ('nodes', 'bounds', 'timestamp', 'version', 'changeset', 'user', 'uid'):
            e.pop(k, None)
        for m in e.get('members', []):
            m.pop('ref', None)
        if 'geometry' in e:
            e['geometry'] = [{'lat': round(p['lat'], 7), 'lon': round(p['lon'], 7)} for p in e['geometry']]
    ex = {'note': 'Grefsenkollen extras (Overpass). Data (c) OpenStreetMap contributors, ODbL 1.0.', 'elements': ex['elements']}
    with open(extra_path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(ex, f, separators=(',', ':'), ensure_ascii=False)
extra = json.load(open(extra_path, encoding='utf-8'))['elements']
tag = lambda e: e.get('tags', {})


def rings_of(e):
    if e['type'] == 'way':
        pts = [local(p) for p in e.get('geometry', [])]
        return [Polygon(pts).buffer(0)] if len(pts) >= 4 and pts[0] == pts[-1] else []
    outer = [LineString([local(p) for p in m['geometry']]) for m in e.get('members', []) if m.get('role') == 'outer' and len(m.get('geometry', [])) > 1]
    inner = [LineString([local(p) for p in m['geometry']]) for m in e.get('members', []) if m.get('role') == 'inner' and len(m.get('geometry', [])) > 1]
    g = unary_union(list(polygonize(unary_union(outer)))) if outer else Polygon()
    if inner:
        g = g.difference(unary_union(list(polygonize(unary_union(inner)))))
    return [x for x in getattr(g, 'geoms', [g]) if not x.is_empty]


line = lambda e: LineString([local(p) for p in e['geometry']]) if len(e.get('geometry', [])) > 1 else None
flat = lambda coords, d=1: [round(v, d) for c in coords for v in c]

# ---------------- Pistes and lifts ----------------
WIDTH = {'Grefsenkleiva': 46, 'Familieløypa': 30, 'Tilbringerbakken': 26, 'Trollkleiva': 34, 'Barnebakken': 26}
pistes, lifts, lit = [], [], []
for e in extra:
    t = tag(e)
    if e['type'] == 'way' and t.get('piste:type') == 'downhill' and t.get('name') in WIDTH:
        ln = line(e).simplify(1.5)
        pistes.append({'name': t['name'], 'level': t.get('piste:difficulty', ''), 'w': WIDTH[t['name']], 'p': flat(ln.coords)})
        if t['name'] in ('Grefsenkleiva', 'Familieløypa', 'Tilbringerbakken', 'Trollkleiva'):
            lit.append(flat(ln.coords))
    if e['type'] == 'way' and t.get('aerialway') in ('drag_lift', 't-bar', 'chair_lift', 'platter') and t.get('name'):
        c = [local(p) for p in e['geometry']]
        if X0 < c[0][0] < X1 and S0 < c[0][1] < S1:
            lifts.append({'name': t['name'], 'p': [round(c[0][0], 1), round(c[0][1], 1), round(c[-1][0], 1), round(c[-1][1], 1)]})
piste_geom = unary_union([LineString([(p['p'][i], p['p'][i + 1]) for i in range(0, len(p['p']), 2)]).buffer(p['w'] / 2, cap_style=1) for p in pistes])
lift_geom = unary_union([LineString([(l['p'][0], l['p'][1]), (l['p'][2], l['p'][3])]).buffer(5) for l in lifts])

# ---------------- The forest mask ----------------
R = 2                                              # rasterise at 2 m, keep 8 m cells that are at least half forest
W, H = (X1 - X0) // R, (S1 - S0) // R
img = Image.new('L', (W, H), 0)
dr = ImageDraw.Draw(img)
P = lambda c: [((x - X0) / R, (s_ - S0) / R) for x, s_ in c]
box_poly = Polygon([(X0, S0), (X1, S0), (X1, S1), (X0, S1)])


def fill(geom, value):
    for g in getattr(geom, 'geoms', [geom]):
        if g.is_empty or g.geom_type != 'Polygon':
            continue
        g = g.intersection(box_poly)
        for part in getattr(g, 'geoms', [g]):
            if part.is_empty or part.geom_type != 'Polygon':
                continue
            dr.polygon(P(part.exterior.coords), fill=value)
            for hole in part.interiors:
                dr.polygon(P(hole.coords), fill=0 if value else 255)


FOREST = {('natural', 'wood'), ('landuse', 'forest'), ('natural', 'scrub')}
OPEN = {('landuse', k) for k in ('residential', 'grass', 'village_green', 'recreation_ground', 'farmyard', 'farmland', 'meadow', 'allotments', 'construction', 'commercial', 'cemetery', 'industrial', 'retail')} | \
       {('leisure', k) for k in ('park', 'pitch', 'playground', 'garden', 'track', 'sports_centre', 'swimming_pool', 'stadium')} | \
       {('natural', k) for k in ('water', 'wetland', 'bare_rock', 'grassland', 'heath')} | {('amenity', k) for k in ('parking', 'school', 'kindergarten')}
forest_polys = []
for e in osm:
    t = tag(e)
    if e['type'] in ('way', 'relation') and any((k, t.get(k)) in FOREST for k in ('natural', 'landuse')) and 'building' not in t:
        forest_polys += rings_of(e)
fill(unary_union(forest_polys), 255)
cuts = []
for e in osm:
    t = tag(e)
    if e['type'] not in ('way', 'relation'):
        continue
    if 'building' in t:
        cuts += [g.buffer(3) for g in rings_of(e)]
    elif any((k, t.get(k)) in OPEN for k in ('landuse', 'leisure', 'natural', 'amenity')):
        cuts += rings_of(e)
    elif e['type'] == 'way' and ('highway' in t or 'railway' in t) and t.get('tunnel') not in ('yes', 'culvert'):
        ln = line(e)
        if ln is None:
            continue
        w = {'motorway': 12, 'trunk': 12, 'primary': 11, 'secondary': 9, 'tertiary': 8, 'residential': 6.5, 'unclassified': 6, 'service': 3.6, 'track': 3,
             'footway': 2, 'path': 1.6, 'cycleway': 2.5, 'steps': 2, 'bridleway': 2}.get(t.get('highway'), 4 if 'railway' in t else 3)
        cuts.append(ln.buffer(w / 2 + 1.5))
cuts += [piste_geom, lift_geom]
fill(unary_union(cuts), 0)
a = np.array(img) > 127
cell = 8 // R
nx, ns = (X1 - X0) // 8, (S1 - S0) // 8
frac = a[:ns * cell, :nx * cell].reshape(ns, cell, nx, cell).mean(axis=(1, 3))
mask = frac >= .5
bits = np.packbits(mask.reshape(-1), bitorder='little')
# Which quarters (4 m) of each forest cell are wholly forest: 4 bits per set cell, in the cells' row-major order, bit 2 * (s half) + (x half).
# A tree is only planted in such a quarter, so none stands on a road, a path or a building that crosses a mostly-wooded cell.
er = a.copy()                                       # eroded by one 2 m pixel: a tree stays clear of the raster's edge error
er[1:, :] &= a[:-1, :]; er[:-1, :] &= a[1:, :]; er[:, 1:] &= a[:, :-1]; er[:, :-1] &= a[:, 1:]
quart = er[:ns * cell, :nx * cell].reshape(ns, 2, cell // 2, nx, 2, cell // 2).all(axis=(2, 5)).transpose(0, 2, 1, 3)[mask].reshape(-1, 4)
fine = np.packbits(quart.reshape(-1), bitorder='little')

# ---------------- The rest ----------------
rest = next(e for e in osm if e['id'] == 61815190)
restaurant = flat(list(rings_of(rest)[0].simplify(.3).exterior.coords)[:-1], 2)
peak = next([*local(e), float(tag(e)['ele'])] for e in extra if tag(e).get('name') == 'Grefsenkollen' and tag(e).get('natural') == 'peak')
views = [[round(v, 1) for v in local(e)] for e in extra if e['type'] == 'node' and tag(e).get('tourism') == 'viewpoint']
views = [v for v in views if X0 < v[0] < X1 and S0 < v[1] < S1]
masts = [[*[round(v, 1) for v in local(e)], float(tag(e).get('height', 25))] for e in extra if tag(e).get('man_made') == 'mast']
masts = [m for m in masts if X0 < m[0] < X1 and S0 < m[1] < S1]
lake = next(e for e in osm if e['id'] == 5660374)
lake_ring = flat(list(rings_of(lake)[0].simplify(.8).exterior.coords)[:-1])
data = {'attribution': 'Map data © OpenStreetMap contributors (ODbL).', 'forest': {'x0': X0, 's0': S0, 'step': 8, 'nx': nx, 'ns': ns, 'bits': base64.b64encode(bits.tobytes()).decode('ascii'), 'quarters': base64.b64encode(fine.tobytes()).decode('ascii')},
        'pistes': pistes, 'lifts': lifts, 'lit': lit, 'restaurant': restaurant, 'peak': [round(peak[0], 1), round(peak[1], 1), peak[2]], 'viewpoints': views, 'masts': masts, 'lake': lake_ring}
out = '/* Generated by tools/make-grefsen.py (issue #189). Map data (c) OpenStreetMap contributors (ODbL). */\nwindow.GREFSEN = ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n'
with open(os.path.join(ROOT, 'grefsen-extra-data.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(out)
print(f'forest cells {mask.sum()} ({mask.sum() * 64 / 1e6:.2f} km2), pistes {[p["name"] for p in pistes]}, lifts {[l["name"] for l in lifts]}, views {len(views)}, masts {masts}; {len(out) // 1024} KB')

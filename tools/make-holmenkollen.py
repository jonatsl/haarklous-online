"""Build holmenkollen-extra-data.js: Holmenkollen's own things (issue #193), after tools/fetch-district.py holmenkollen and
tools/make-district.py holmenkollen -7008 -3904 -4800 -1200.

    python tools/make-holmenkollen.py

Output: window.HOLMENKOLLEN = {
  jump: {edge [x, s] (the take-off edge over the axis), bearing (deg, the way you fly), groundAsl (ground under the edge, m a.s.l.),
         step 2, d0 (first sample, m along the axis from the edge), prof [cm]}: the landing hill and the out-run along the axis
         from Kartverket's 2 m terrain model (mean of 5 samples across the hill, -6..6 m, then a 5-tap smoothing), in cm relative
         to the ground under the edge. The game's hill is this real shape (ski-jump.js reads it).
  forest: {x0, s0, step 8, nx, ns, bits, quarters} (the format of grefsen-extra-data.js): 8 m cells of the patch that are forest
         (OSM wood / forest / scrub less buildings + 3 m, roads + 1.5 m, open land, the jump and its stands).
  chapel, hotel: rings [x, s, ...] (OSM ways 159200193 Holmenkollen kapell, 82213404 Holmenkollen Park hotel);
  drop: OSM ids ('w<id>') of the patch buildings the game models itself (the jump, its stands, towers and huts).
}
Local frame as surroundings-data.js (metres east and south of Haarklous plass 17A).
Map data (c) OpenStreetMap contributors (ODbL). Height data (c) Kartverket (CC BY 4.0).
"""
import base64
import gzip
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
X0, S0, X1, S1 = -7008, -3904, -4800, -1200                     # the holmenkollen patch box
EDGE, BEARING = (-6161.5, -3121.5), 121.0                        # take-off edge (fitted to the terrain model's knoll) and the axis
src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
D = json.loads(src[src.index('{'):src.rindex('}') + 1])
LAT0, LON0 = D['origin']['lat'], D['origin']['lon']
KX = 111320 * math.cos(math.radians(LAT0))
local = lambda p: ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * 111320)
osm = json.load(gzip.open(os.path.join(ROOT, 'assets/osm/holmenkollen-osm.json.gz'), 'rt', encoding='utf-8'))['elements']
tag = lambda e: e.get('tags', {})


def to_utm33(lat, lon):                     # the same formula as generate-surroundings.py
    a = 6378137.0; f = 1 / 298.257222101; k0 = 0.9996; lon0 = math.radians(15)
    e2 = f * (2 - f); ep2 = e2 / (1 - e2); phi = math.radians(lat); lam = math.radians(lon)
    N = a / math.sqrt(1 - e2 * math.sin(phi) ** 2); T = math.tan(phi) ** 2; C = ep2 * math.cos(phi) ** 2; A_ = math.cos(phi) * (lam - lon0)
    e4 = e2 * e2; e6 = e4 * e2
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi) - (35 * e6 / 3072) * math.sin(6 * phi))
    x = k0 * N * (A_ + (1 - T + C) * A_ ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A_ ** 5 / 120) + 500000
    y = k0 * (M + N * math.tan(phi) * (A_ * A_ / 2 + (5 - T + 9 * C + 4 * C * C) * A_ ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A_ ** 6 / 720))
    return x, y


DTM = json.load(open(os.path.join(ROOT, 'assets/osm/holmenkollen-dtm-2m.json'), encoding='utf-8'))
raw = np.array(Image.open(os.path.join(ROOT, 'assets/osm/holmenkollen-dtm-2m.png')), dtype=float) / 100 - 10


def dtm(x, s_):
    ux, uy = to_utm33(LAT0 - s_ / 111320, LON0 + x / KX)
    c, r = (ux - DTM['x0']) / 2 - .5, (DTM['y1'] - uy) / 2 - .5
    c0, r0 = int(c), int(r); fc, fr = c - c0, r - r0
    return raw[r0, c0] * (1 - fc) * (1 - fr) + raw[r0, c0 + 1] * fc * (1 - fr) + raw[r0 + 1, c0] * (1 - fc) * fr + raw[r0 + 1, c0 + 1] * fc * fr


# ---------------- The hill's profile ----------------
b = math.radians(BEARING); UX, US = math.sin(b), -math.cos(b); NX, NS = -US, UX      # u: down the hill; n: to the right
D0, STEP, D1 = -12, 2, 262
axis = lambda d, o=0: (EDGE[0] + UX * d + NX * o, EDGE[1] + US * d + NS * o)
samples = np.array([np.mean([dtm(*axis(d, o)) for o in (-6, -3, 0, 3, 6)]) for d in range(D0, D1 + 1, STEP)])
k = np.array([1, 4, 6, 4, 1], dtype=float); k /= k.sum()
smooth = np.convolve(np.pad(samples, 2, mode='edge'), k, mode='valid')
g0 = float(np.interp(0, list(range(D0, D1 + 1, STEP)), smooth))
prof = [int(round((v - g0) * 100)) for v in smooth]

# ---------------- The jump zone (no forest, no patch buildings) ----------------
zone = Polygon([axis(d, o) for d, o in [(-130, -40), (-130, 40), (60, 48), (150, 70), (260, 110), (260, -110), (150, -70), (60, -48)]])
DROP_KEEP = {173150126}                                          # (the museum block stays a plain building of the patch)
drop = []
for e in osm:
    t = tag(e)
    if e['type'] != 'way' or 'building' not in t or len(e.get('geometry', [])) < 4 or e['id'] in DROP_KEEP:
        continue
    c = Polygon([local(p) for p in e['geometry']]).buffer(0).centroid
    dd = (c.x - EDGE[0]) * UX + (c.y - EDGE[1]) * US; oo = (c.x - EDGE[0]) * NX + (c.y - EDGE[1]) * NS
    if t.get('man_made') in ('ski_jump', 'spectator_stand') or (zone.contains(c) and abs(oo) < 60 and -120 < dd < 240):
        drop.append('w%d' % e['id'])


# ---------------- The forest mask (as make-grefsen.py) ----------------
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
R = 2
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
OPEN = {('landuse', k) for k in ('residential', 'grass', 'village_green', 'recreation_ground', 'farmyard', 'farmland', 'meadow', 'allotments', 'construction', 'commercial', 'cemetery', 'industrial', 'retail', 'depot')} | \
       {('leisure', k) for k in ('park', 'pitch', 'playground', 'garden', 'track', 'sports_centre', 'swimming_pool', 'stadium')} | \
       {('natural', k) for k in ('water', 'wetland', 'bare_rock', 'grassland', 'heath', 'beach')} | {('amenity', k) for k in ('parking', 'school', 'kindergarten')}
fill(unary_union([g for e in osm if e['type'] in ('way', 'relation') and any((k_, tag(e).get(k_)) in FOREST for k_ in ('natural', 'landuse')) and 'building' not in tag(e) for g in rings_of(e)]), 255)
cuts = [zone.buffer(6)]
for e in osm:
    t = tag(e)
    if e['type'] not in ('way', 'relation'):
        continue
    if 'building' in t:
        cuts += [g.buffer(3) for g in rings_of(e)]
    elif any((k_, t.get(k_)) in OPEN for k_ in ('landuse', 'leisure', 'natural', 'amenity')):
        cuts += rings_of(e)
    elif e['type'] == 'way' and ('highway' in t or 'railway' in t) and t.get('tunnel') not in ('yes', 'culvert'):
        ln = line(e)
        if ln is None:
            continue
        w = {'motorway': 12, 'trunk': 12, 'primary': 11, 'secondary': 9, 'tertiary': 8, 'residential': 6.5, 'unclassified': 6, 'service': 3.6, 'track': 3,
             'footway': 2, 'path': 1.6, 'cycleway': 2.5, 'steps': 2, 'bridleway': 2}.get(t.get('highway'), 4 if 'railway' in t else 3)
        cuts.append(ln.buffer(w / 2 + 1.5))
fill(unary_union(cuts), 0)
a = np.array(img) > 127
cell = 8 // R
nx, ns = (X1 - X0) // 8, (S1 - S0) // 8
mask = a[:ns * cell, :nx * cell].reshape(ns, cell, nx, cell).mean(axis=(1, 3)) >= .5
bits = np.packbits(mask.reshape(-1), bitorder='little')
er = a.copy()
er[1:, :] &= a[:-1, :]; er[:-1, :] &= a[1:, :]; er[:, 1:] &= a[:, :-1]; er[:, :-1] &= a[:, 1:]
quart = er[:ns * cell, :nx * cell].reshape(ns, 2, cell // 2, nx, 2, cell // 2).all(axis=(2, 5)).transpose(0, 2, 1, 3)[mask].reshape(-1, 4)
fine = np.packbits(quart.reshape(-1), bitorder='little')

flat = lambda coords, dg=1: [round(v, dg) for c in coords for v in c]
ring = lambda i, tol=.3: flat(list(next(rings_of(e) for e in osm if e['id'] == i)[0].simplify(tol).exterior.coords)[:-1], 2)
data = {'attribution': 'Map data © OpenStreetMap contributors (ODbL). Height data © Kartverket (CC BY 4.0).',
        'jump': {'edge': list(EDGE), 'bearing': BEARING, 'groundAsl': round(g0, 2), 'step': STEP, 'd0': D0, 'prof': prof},
        'forest': {'x0': X0, 's0': S0, 'step': 8, 'nx': nx, 'ns': ns, 'bits': base64.b64encode(bits.tobytes()).decode('ascii'), 'quarters': base64.b64encode(fine.tobytes()).decode('ascii')},
        'chapel': ring(159200193), 'hotel': ring(82213404, .6), 'drop': drop}
out = '/* Generated by tools/make-holmenkollen.py (issue #193). Map data (c) OpenStreetMap contributors (ODbL). Height data (c) Kartverket (CC BY 4.0). */\nwindow.HOLMENKOLLEN = ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n'
with open(os.path.join(ROOT, 'holmenkollen-extra-data.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(out)
print(f'edge ground {g0:.2f} m, profile {len(prof)} samples (min {min(prof) / 100:.1f} m), forest cells {mask.sum()} ({mask.sum() * 64 / 1e6:.2f} km2), drop {len(drop)}; {len(out) // 1024} KB')
print('profile every 10 m:', [(d, prof[(d - D0) // STEP] / 100) for d in range(-10, 262, 10)])

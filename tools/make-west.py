"""Build west-data.js: the west of Oslo in tiles (issue #192, 3 Dec 2026: "the rest of Oslo in the west, all the way to, and
including, Jar and Bekkestua").

    python tools/fetch-west.py      (once: assets/osm/west-osm.json.gz and west-dtm-4m.png)
    python tools/make-west.py       (then python build.py)

More regions in the same format (issue #245, tools/map_regions.py): `--region north` / `--region east` (fetched with
tools/fetch-west.py --region <name>) write north-data.js / east-data.js. Their tiles keep off everything already on the map
(the old square, the patches, the tiles of the regions before them), copy that data's heights on a shared edge, use the
west's stair-door height, and join window.WEST in the game (map-regions.js) after the west's own tiles.

The area (about 50 km², mostly villa suburbs) is four times the rest of the map, so it has a lean format of its own
(west-tiles.js decodes it; west-world.js builds a tile only when you come near):
- tiles of 800 m on a lattice from x -11200, s -1200, cut where other map data lies (the old +/-800 m square, the district
  patches) and where the neighbouring builders' areas are (Holmenkollen, Grefsenkollen); tiles that are all sea are left out;
- per tile: the 8 m height grid (planar prediction + Rice code), buildings (rings in 0.2 m varints, height 0.25 m, style, kind
  and a hip-roof flag; no OSM ids and no per-building looks), streets and paths, areas, OSM trees (more are seeded in the game),
  sea polygons where the terrain model is at sea level;
- landmarks with a simple model of their own (west-landmarks.js), place names and stations for the map.
Heights: decimetres relative to the stair door, as SURROUNDINGS.terrain; on a tile edge shared with other map data the values
of that data are copied, so the ground meets.
Map data (c) OpenStreetMap contributors (ODbL). Height data (c) Kartverket (CC BY 4.0).
"""
import base64
import gzip
import json
import math
import os
import re
import sys

import numpy as np
from PIL import Image
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from map_regions import ORDER, arg_region, region as region_of  # noqa: E402

REGION = arg_region(sys.argv)
IS_WEST = REGION['name'] == 'west'
STEP, TILE, Q, PAD = 8, 800, .2, 100
GX0, GS0, GX1, GS1 = REGION['box']
# Places other map data or other builders own (x0, s0, x1, s1): no tile may overlap them.
OLD = (-800, -800, 800, 800)
NEIGHBOURS = {'holmenkollen': (-7008, -3904, -4800, -1200), 'grefsenkollen': (-800, -3504, 2304, -800)}

src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
D = json.loads(src[src.index('{'):src.rindex('}') + 1])
LAT0, LON0 = D['origin']['lat'], D['origin']['lon']
KX = 111320 * math.cos(math.radians(LAT0))
ter = D['terrain']
A = np.frombuffer(base64.b64decode(ter['dm']), dtype='<i2').reshape(ter['n'], ter['n']).astype(np.int32)
local = lambda p: ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * 111320)


# ---------------- Other map data (the old square and every district patch) ----------------
def read_patch(path):
    s = open(path, encoding='utf-8').read()
    d = json.loads(s[s.index('.push(') + 6:s.rindex(')')])
    g = d['grid']; code = base64.b64decode(g['code']); nx, ns = g['nx'], g['ns']; h = np.zeros((ns, nx), dtype=np.int32); k = 0
    for j in range(ns):
        v = 0
        for i in range(nx):
            b = code[k] - 256 if code[k] > 127 else code[k]
            if b == -128:
                v = int.from_bytes(code[k + 1:k + 3], 'little', signed=True); k += 3
            else:
                v += b; k += 1
            h[j, i] = v
    return {'name': d['name'], 'x0': g['x0'], 's0': g['s0'], 'step': g['step'], 'nx': nx, 'ns': ns, 'x1': g['x0'] + (nx - 1) * g['step'], 's1': g['s0'] + (ns - 1) * g['step'], 'h': h}


PATCHES = []
for f in sorted(os.listdir(ROOT)):
    if f.endswith('-data.js') and f not in ('west-data.js', 'surroundings-data.js'):
        head = open(os.path.join(ROOT, f), encoding='utf-8').read(400)
        if 'make-district.py' in head:
            PATCHES.append(read_patch(os.path.join(ROOT, f)))
print('other patches:', [(p['name'], p['x0'], p['s0'], p['x1'], p['s1']) for p in PATCHES])
FORBIDDEN = [OLD] + [(p['x0'], p['s0'], p['x1'], p['s1']) for p in PATCHES] + list(NEIGHBOURS.values())


# The regions made before this one (issue #245): their tiles are on the map already (no tile may overlap them) and their
# heights are copied on a shared edge. The west's stair-door height is every region's reference.
def read_region(name):
    path = os.path.join(ROOT, region_of(name)['out'])
    if not os.path.exists(path):
        return None
    src_ = open(path, encoding='utf-8').read()
    return json.loads(src_[src_.index(' = {') + 3:src_.rindex(';')])


def rice_heights(t):
    """The tile's 8 m height grid (dm), as west-tiles.js heights()."""
    nx, ns = (t['x1'] - t['x0']) // 8 + 1, (t['s1'] - t['s0']) // 8 + 1
    b = base64.b64decode(t['h']); bit = 0; dm = np.zeros((ns, nx), dtype=np.int64)
    for j in range(ns):
        for i in range(nx):
            q = 0
            while q < 16 and (b[bit >> 3] >> (7 - (bit & 7))) & 1:
                q += 1; bit += 1
            if q < 16:
                bit += 1  # (the 0 that ended the run)
                zz = q * 2 + ((b[bit >> 3] >> (7 - (bit & 7))) & 1); bit += 1
            else:
                zz = 0
                for _ in range(16):
                    zz = zz * 2 + ((b[bit >> 3] >> (7 - (bit & 7))) & 1); bit += 1
            r = -(zz + 1) // 2 if zz % 2 else zz // 2
            W_ = dm[j, i - 1] if i else 0; N_ = dm[j - 1, i] if j else 0; NW_ = dm[j - 1, i - 1] if i and j else 0
            dm[j, i] = (W_ + N_ - NW_ if i and j else W_ if i else N_ if j else 0) + r
    return dm


EARLIER = []          # (box, dm grid) of the earlier regions' tiles
WEST_DATA = None
for name in ORDER[:ORDER.index(REGION['name'])]:
    R_ = read_region(name)
    if R_ is None:
        continue
    if name == 'west':
        WEST_DATA = R_
    for t in R_['tiles']:
        EARLIER.append(((t['x0'], t['s0'], t['x1'], t['s1']), rice_heights(t)))
    FORBIDDEN += [(t['x0'], t['s0'], t['x1'], t['s1']) for t in R_['tiles']]
    print('earlier region', name, len(R_['tiles']), 'tiles')


def other_rel(x, s_):
    """Ground (dm) of the other map data at x, s, or None outside it (bilinear on its grid)."""
    def bil(arr, fi, fj):
        n_j, n_i = arr.shape; fi = min(max(fi, 0), n_i - 1.001); fj = min(max(fj, 0), n_j - 1.001); i, j = int(fi), int(fj); u, v = fi - i, fj - j
        return arr[j, i] * (1 - u) * (1 - v) + arr[j, i + 1] * u * (1 - v) + arr[j + 1, i] * (1 - u) * v + arr[j + 1, i + 1] * u * v
    if abs(x) <= 800 and abs(s_) <= 800:
        return bil(A, (x + 800) / 4, (s_ + 800) / 4)
    for p in PATCHES:
        if p['x0'] <= x <= p['x1'] and p['s0'] <= s_ <= p['s1']:
            return bil(p['h'], (x - p['x0']) / p['step'], (s_ - p['s0']) / p['step'])
    for (a, b, c, d), g in EARLIER:
        if a <= x <= c and b <= s_ <= d:
            return bil(g, (x - a) / 8, (s_ - b) / 8)
    return None


# ---------------- Tiles ----------------
def cut(r, f):
    """Rectangle r less rectangle f: a list of rectangles."""
    x0, s0, x1, s1 = r; a0, b0, a1, b1 = f
    if a1 <= x0 or a0 >= x1 or b1 <= s0 or b0 >= s1:
        return [r]
    out = []
    if b0 > s0: out.append((x0, s0, x1, b0))
    if b1 < s1: out.append((x0, b1, x1, s1))
    m0, m1 = max(s0, b0), min(s1, b1)
    if a0 > x0: out.append((x0, m0, a0, m1))
    if a1 < x1: out.append((a1, m0, x1, m1))
    return [q for q in out if q[2] - q[0] >= 16 and q[3] - q[1] >= 16]


rects = []
LX, LS = REGION['lattice']
for (RX0, RS0, RX1, RS1) in REGION['rects']:
    for ts in range(LS + (RS0 - LS) // TILE * TILE, RS1, TILE):
        for tx in range(LX + (RX0 - LX) // TILE * TILE, RX1, TILE):
            pieces = [(max(RX0, tx), max(RS0, ts), min(RX1, tx + TILE), min(RS1, ts + TILE))]
            for f in FORBIDDEN:
                pieces = [q for p in pieces for q in cut(p, f)]
            rects += pieces
# Thin slivers (less than 64 m across) join the neighbour they share a whole side with.
changed = True
while changed:
    changed = False
    for r in list(rects):
        if min(r[2] - r[0], r[3] - r[1]) >= 64:
            continue
        for q in rects:
            if q is r:
                continue
            if q[0] == r[0] and q[2] == r[2] and (q[3] == r[1] or q[1] == r[3]):
                m = (q[0], min(q[1], r[1]), q[2], max(q[3], r[3]))
            elif q[1] == r[1] and q[3] == r[3] and (q[2] == r[0] or q[0] == r[2]):
                m = (min(q[0], r[0]), q[1], max(q[2], r[2]), q[3])
            else:
                continue
            rects.remove(r); rects.remove(q); rects.append(m); changed = True
            break
        if changed:
            break
assert all(v % 16 == 0 for r in rects for v in r)
for i, a in enumerate(rects):
    for b in rects[i + 1:]:
        assert a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1], ('overlap', a, b)
    for f in FORBIDDEN:
        assert a[2] <= f[0] or f[2] <= a[0] or a[3] <= f[1] or f[3] <= a[1], ('forbidden', a, f)

# ---------------- Terrain ----------------
def to_utm33(lat, lon):                     # the same formula as generate-surroundings.py
    a = 6378137.0; f = 1 / 298.257222101; k0 = 0.9996; lon0 = math.radians(15)
    e2 = f * (2 - f); ep2 = e2 / (1 - e2); phi = math.radians(lat); lam = math.radians(lon)
    N = a / math.sqrt(1 - e2 * math.sin(phi) ** 2); T = math.tan(phi) ** 2; C = ep2 * math.cos(phi) ** 2; A_ = math.cos(phi) * (lam - lon0)
    e4 = e2 * e2; e6 = e4 * e2
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi) - (35 * e6 / 3072) * math.sin(6 * phi))
    x = k0 * N * (A_ + (1 - T + C) * A_ ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A_ ** 5 / 120) + 500000
    y = k0 * (M + N * math.tan(phi) * (A_ * A_ / 2 + (5 - T + 9 * C + 4 * C * C) * A_ ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A_ ** 6 / 720))
    return x, y


def load_dtm(name):
    D_ = json.load(open(os.path.join(ROOT, 'assets/osm', name + '.json'), encoding='utf-8'))
    raw_ = np.array(Image.open(os.path.join(ROOT, 'assets/osm', name + '.png')), dtype=float) / 100 - 10
    # The terrain model has bad values over the sea (spots up to 194 m in the fjord: dark spikes in the far view). A cell over
    # 3 m with at least 70 % sea-level cells within 20 m round it is set to sea level (twice, for small clusters).
    for _ in range(2):
        wet = (raw_ <= .05).astype(float); K_ = 5; pad_ = np.pad(wet, K_, mode='edge'); acc_ = np.zeros_like(wet)
        for dy in range(-K_, K_ + 1):
            for dx in range(-K_, K_ + 1):
                acc_ += pad_[K_ + dy:K_ + dy + wet.shape[0], K_ + dx:K_ + dx + wet.shape[1]]
        spikes = (raw_ > 3) & (acc_ / (2 * K_ + 1) ** 2 > .7)
        print('terrain model', name + ': sea spikes cleared', int(spikes.sum()))
        raw_[spikes] = 0.0
    # Low noise over the sea (cells a few cm to 3 m) cut notches into a tile's sea where it meets the tile's edge: green specks
    # on the water along the seam to the fjord region (issue #245, part 3). Only for the sea polygons (the ground keeps its heights).
    sea_ = raw_.copy(); sea_[(raw_ > .05) & (raw_ <= 3) & (acc_ / (2 * K_ + 1) ** 2 > .7)] = 0.0
    return D_, raw_, sea_


# The region's own terrain model, and (dtm_more) others for the places it does not reach: the fjord's two open-sea tiles
# by the west (fix/map-sea-and-legend) take the west's, which covers them.
DTMS = [load_dtm(REGION['dtm'])] + [load_dtm(n) for n in REGION.get('dtm_more', [])]
DTM, raw, sea_raw = DTMS[0]


def dtm_at(x, s_, sea=False):
    ux, uy = to_utm33(LAT0 - s_ / 111320, LON0 + x / KX)
    for D_, raw_, sea_ in DTMS:   # (the first that holds the point; else the region's own, at its edge)
        if D_['x0'] <= ux <= D_['x1'] and D_['y0'] <= uy <= D_['y1']:
            break
    else:
        D_, raw_, sea_ = DTMS[0]
    g = sea_ if sea else raw_
    c, r = (ux - D_['x0']) / D_['res'] - .5, (D_['y1'] - uy) / D_['res'] - .5
    c = min(max(c, 0), g.shape[1] - 1.001); r = min(max(r, 0), g.shape[0] - 1.001)
    c0, r0 = int(c), int(r); fc, fr = c - c0, r - r0
    return g[r0, c0] * (1 - fc) * (1 - fr) + g[r0, c0 + 1] * fc * (1 - fr) + g[r0 + 1, c0] * (1 - fc) * fr + g[r0 + 1, c0 + 1] * fc * fr


# The stair-door reference: the median of (DTM - other data) just across the shared edges.
pairs_ = []
for (x0, s0, x1, s1) in rects:
    for (x, s_) in [(x1, s0 + k) for k in range(0, s1 - s0 + 1, 32)] + [(x0 + k, s1) for k in range(0, x1 - x0 + 1, 32)] + [(x0 + k, s0) for k in range(0, x1 - x0 + 1, 32)]:
        o = other_rel(x, s_)
        if o is not None:
            pairs_.append(dtm_at(x, s_) - o / 10)
H_DOOR = float(np.median(pairs_)) if pairs_ else float(ter['doorHeight'])
if not IS_WEST:       # (every region's heights are relative to the same stair door as the west's)
    print(f'door from this region\'s edges {H_DOOR:.3f} m; the west\'s {WEST_DATA["door"]} m is used')
    H_DOOR = float(WEST_DATA['door'])
SEA_REL = round(-H_DOOR, 2)
print(f'door {H_DOOR:.3f} m (old data {ter["doorHeight"]}), from {len(pairs_)} edge points; {len(rects)} tiles')

# ---------------- OSM ----------------
osm = json.load(gzip.open(os.path.join(ROOT, 'assets/osm', REGION['osm']), 'rt', encoding='utf-8'))['elements']
tag = lambda e: e.get('tags', {})
num = lambda v: float(str(v).replace(',', '.').split(';')[0].split()[0])


def rings_of(e):
    if e['type'] == 'way':
        pts = [local(p) for p in e.get('geometry', [])]
        if len(pts) < 4 or pts[0] != pts[-1]:
            return []
        return [Polygon(pts).buffer(0)]
    outer = [LineString([local(p) for p in m['geometry']]) for m in e.get('members', []) if m.get('role') == 'outer' and len(m.get('geometry', [])) > 1]
    inner = [LineString([local(p) for p in m['geometry']]) for m in e.get('members', []) if m.get('role') == 'inner' and len(m.get('geometry', [])) > 1]
    outs = list(polygonize(unary_union(outer))) if outer else []
    ins = list(polygonize(unary_union(inner))) if inner else []
    geom = unary_union(outs)
    if ins:
        geom = geom.difference(unary_union(ins))
    return [g for g in getattr(geom, 'geoms', [geom]) if not g.is_empty]


# ---------------- Landmarks (a simple model each, west-landmarks.js) ----------------
# Found by name in the OSM extract; each keeps its footprint (left out of the ordinary buildings).
LANDMARK_NAMES = [
    ('palace', 'Det kongelige slott', re.compile(r'^(Det [Kk]ongelige [Ss]lott|Slottet)$'), {'eave': 17, 'top': 24}),
    ('stadium', 'Bislett stadion', re.compile(r'^Bislett [Ss]tadion$'), {'top': 22}),
    ('dome', 'Colosseum kino', re.compile(r'^Colosseum( [Kk]ino)?$'), {'top': 26}),
    ('mast', 'NRK Marienlyst', re.compile(r'^(NRK|Kringkastingshuset|NRK Marienlyst|Marienlyst)$'), {'top': 30, 'mast': 72}),
    # (round 3 of issue #219: the owner cares how they look)
    ('theatre', 'Nationaltheatret', re.compile(r'^Nationaltheatret$'), {'eave': 15, 'top': 27}),
    ('cityhall', 'Oslo rådhus', re.compile(r'^Oslo rådhus$'), {'top': 22, 'towers': [66, 63]}),
    ('fountain', 'Fontenen i Vigelandsparken', re.compile(r'^Fontenen i Vigelandsanlegget$'), {}),
]
NOT_BUILDINGS = {'stadium', 'fountain'}
landmarks, landmark_ids = [], set()
if not IS_WEST:
    LANDMARK_NAMES = []
for kind, label, rx, opts in LANDMARK_NAMES:
    best = None
    for e in osm:
        t = tag(e)
        if e['type'] not in ('way', 'relation') or not rx.match(t.get('name', '')):
            continue
        if kind not in NOT_BUILDINGS and 'building' not in t:
            continue
        polys = rings_of(e)
        if not polys:
            continue
        poly = max(polys, key=lambda g: g.area)
        if best is None or poly.area > best[1].area:
            best = (e, poly)
    if not best:
        print('landmark not found:', label)
        continue
    e, poly = best
    poly = poly.simplify(.3)
    c = poly.centroid
    landmarks.append({'kind': kind, 'name': label, 'ring': [round(v, 1) for p in poly.exterior.coords[:-1] for v in p], 'c': [round(c.x, 1), round(c.y, 1)], **opts})
    landmark_ids.add(e['id'])
    print('landmark', label, e['type'], e['id'], round(c.x), round(c.y), round(poly.area))
# The Monolith on its plateau in Frognerparken (Vigelandsanlegget): a point landmark. OpenStreetMap has it as an artwork node
# named exactly "Monolitten" (the extract may not hold it: then its known place, 59.92767 N, 10.69890 E, is used: the middle of
# OpenStreetMap's artwork way "Monolitten" (issue #255; the old fallback 59.92700, 10.70030 was 110 m off); not the pitch
# "Monolitten kunstgressbane" or the kiosk).
mono = None
for e in (osm if IS_WEST else []):
    t = tag(e)
    if t.get('name') == 'Monolitten' and e['type'] == 'node':
        mono = local(e)
        break
if mono is None and IS_WEST:
    mono = local({'lat': 59.92767, 'lon': 10.69890})
if IS_WEST:
    landmarks.append({'kind': 'monolith', 'name': 'Monolitten', 'c': [round(mono[0], 1), round(mono[1], 1)], 'top': 17.3})
    print('landmark Monolitten', round(mono[0]), round(mono[1]))
# The palace's front: the side facing the Karl Johan statue on Slottsplassen (OSM memorial node "Karl Johan-monumentet").
for e in osm:
    if e['type'] == 'node' and tag(e).get('name') == 'Karl Johan-monumentet':
        for l in landmarks:
            if l['kind'] == 'palace':
                l['statue'] = [round(v, 1) for v in local(e)]
        break
# Tryvannstårnet (the north region, issue #245): a point landmark (west-landmarks.js 'tower'), 118 m with its aerial; its OSM
# outline (if any) is left out of the ordinary buildings.
if REGION['name'] == 'north':
    tower = None
    for e in osm:
        if tag(e).get('name') == 'Tryvannstårnet':
            if e['type'] == 'node':
                tower = local(e)
            else:
                polys = rings_of(e)
                if polys:
                    c = max(polys, key=lambda g: g.area).centroid; tower = (c.x, c.y)
            if tower:
                landmark_ids.add(e['id'])
                if e['type'] == 'node':
                    break
    if tower is None:
        tower = local({'lat': 59.98478, 'lon': 10.66925})
    landmarks.append({'kind': 'tower', 'name': 'Tryvannstårnet', 'c': [round(tower[0], 1), round(tower[1], 1)], 'top': 92, 'cabin': 54, 'mast': 118})
    print('landmark Tryvannstårnet', round(tower[0]), round(tower[1]))
# Ski lifts (the new regions, issue #245: Tryvann's winter park, Wyllerløypa): a line landmark each (west-landmarks.js 'lift':
# pylons, the cable, a hut at each end; chairs on a chair lift).
LIFTS = {'chair_lift': 'chair', 'gondola': 'chair', 'mixed_lift': 'chair', 't-bar': 'drag', 'j-bar': 'drag', 'platter': 'drag', 'drag_lift': 'drag', 'rope_tow': 'drag'}
if not IS_WEST:
    for e in osm:
        t = tag(e)
        if e['type'] != 'way' or t.get('aerialway') not in LIFTS:
            continue
        pts = [local(p) for p in e.get('geometry', []) if p]
        if len(pts) < 2:
            continue
        ln = LineString(pts)
        if ln.length < 40:
            continue
        m = ln.interpolate(.5, normalized=True)
        if not any(r[0] <= m.x < r[2] and r[1] <= m.y < r[3] for r in rects):   # (on the old map: Holmenkollen's own)
            continue
        landmarks.append({'kind': 'lift', 'name': t.get('name', ''), 'c': [round(m.x, 1), round(m.y, 1)], 'p': [round(v, 1) for q in pts for v in q], 'lift': LIFTS[t['aerialway']]})
    print('ski lifts', sum(1 for l in landmarks if l['kind'] == 'lift'))
# Nationaltheatret's front faces Karl Johans gate (its nearest point); the City Hall's towers stand on the side facing the
# theatre (the city side; Rådhusplassen and the fjord are on the other).
theatre = next((l for l in landmarks if l['kind'] == 'theatre'), None)
if theatre:
    best = None
    for e in osm:
        t = tag(e)
        if e['type'] != 'way' or t.get('name') != 'Karl Johans gate' or 'highway' not in t:
            continue
        for p in e.get('geometry', []):
            if p:
                q = local(p); dd = math.hypot(q[0] - theatre['c'][0], q[1] - theatre['c'][1])
                if best is None or dd < best[0]:
                    best = (dd, q)
    if best:
        theatre['face'] = [round(best[1][0], 1), round(best[1][1], 1)]
    for l in landmarks:
        if l['kind'] == 'cityhall':
            l['face'] = theatre['c']
# Vigelandsbroen (the bridge with the sculptures in Vigelandsparken): the pedestrian bridge ways east of the fountain, from end
# to end (OSM highway=pedestrian, bridge=yes). A line landmark: its two ends and its width.
fountain = next((l for l in landmarks if l['kind'] == 'fountain'), None)
if fountain:
    ends = []
    for e in osm:
        t = tag(e)
        if e['type'] != 'way' or t.get('highway') != 'pedestrian' or t.get('bridge') in (None, 'no'):
            continue
        pts = [local(p) for p in e.get('geometry', []) if p]
        if pts and min(math.hypot(x - fountain['c'][0], s - fountain['c'][1]) for x, s in pts) < 300:
            ends += [pts[0], pts[-1]]
    if len(ends) >= 2:
        a, b = max(((p, q) for p in ends for q in ends), key=lambda pq: math.hypot(pq[0][0] - pq[1][0], pq[0][1] - pq[1][1]))
        landmarks.append({'kind': 'vbridge', 'name': 'Vigelandsbroen', 'c': [round((a[0] + b[0]) / 2, 1), round((a[1] + b[1]) / 2, 1)],
                          'a': [round(a[0], 1), round(a[1], 1)], 'b': [round(b[0], 1), round(b[1], 1)], 'w': 15})
        print('landmark Vigelandsbroen', [round(v) for v in a], [round(v) for v in b])
    else:
        print('landmark not found: Vigelandsbroen')

# ---------------- Buildings ----------------
old_polys = [Polygon([(b['r']['o'][i], b['r']['o'][i + 1]) for i in range(0, len(b['r']['o']), 2)]).buffer(0) for b in D['buildings']]
old_index = STRtree(old_polys)
STYLE = {'brick': 0, 'plaster': 1, 'shed': 2, 'modern': 3, 'industrial': 4}
KINDS = ['', 'house', 'detached', 'semidetached_house', 'terrace', 'apartments', 'garage', 'shed', 'commercial', 'office', 'retail', 'industrial', 'school', 'church', 'civic', 'hospital']
KIND_OF = {'garages': 'garage', 'carport': 'garage', 'hut': 'shed', 'cabin': 'house', 'greenhouse': 'shed', 'residential': 'apartments', 'dormitory': 'apartments',
           'warehouse': 'industrial', 'manufacture': 'industrial', 'kindergarten': 'school', 'university': 'school', 'college': 'school', 'chapel': 'church',
           'religious': 'church', 'public': 'civic', 'government': 'civic', 'train_station': 'civic', 'hotel': 'commercial', 'supermarket': 'retail',
           'bungalow': 'house', 'villa': 'house', 'farm': 'house', 'barn': 'shed', 'farm_auxiliary': 'shed', 'service': 'shed', 'sports_centre': 'industrial', 'stadium': 'industrial'}
SKIP = {'roof', 'bunker', 'no', 'ruins', 'demolished', 'collapsed', 'disused', 'proposed', 'abandoned'}
SMALL = {'garage', 'garages', 'shed', 'cabin', 'hut', 'greenhouse', 'kiosk', 'service', 'toilets', 'barn', 'allotment_house', 'bicycle_parking', 'carport', 'transformer_tower', 'farm_auxiliary'}
HOUSES = {'house', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'villa', 'cabin', 'farm'}
RESIDENTIAL = {'apartments', 'terrace', 'residential', 'dormitory'}
TALL_OK = {'office', 'commercial', 'hotel', 'apartments', 'dormitory', 'retail', 'university', 'civic', 'yes', 'hospital', 'residential', 'public', 'government'}
DEFAULT_LEVELS = {'apartments': 4, 'residential': 3, 'dormitory': 5, 'terrace': 2, 'house': 2, 'semidetached_house': 2, 'detached': 2, 'office': 4, 'commercial': 3,
                  'retail': 2, 'industrial': 2, 'warehouse': 2, 'school': 3, 'university': 3, 'kindergarten': 1, 'civic': 3, 'public': 3, 'hotel': 6, 'church': 3,
                  'religious': 2, 'chapel': 1, 'train_station': 2, 'transportation': 1, 'hospital': 5, 'government': 4}


def building_size(t, area):
    kind = t.get('building', 'yes')
    lv = None
    try:
        lv = num(t['building:levels']) if 'building:levels' in t else None
    except ValueError:
        pass
    h = None
    if 'height' in t:
        try:
            h = num(t['height'])
        except ValueError:
            h = None
    if lv is None:
        if kind in SMALL:
            lv = 1
        elif kind == 'yes':
            lv = 1 if area < 60 else 2 if area < 260 else 3 if area < 700 else 4
        elif kind in ('apartments', 'residential') and area < 140:
            lv = 2
        else:
            lv = DEFAULT_LEVELS.get(kind, 2)
    lv = max(lv, 1)
    tall = (lv >= 7 or (h or 0) >= 22) and kind in TALL_OK
    if h is None:
        if kind in SMALL:
            h = 2.8
        elif kind in HOUSES:
            h = lv * 2.8 + .6
        elif tall:
            h = lv * 3.5 + 1
        elif kind in RESIDENTIAL and lv >= 3:
            h = D['plinth'] + lv * D['storey'] + .5
        elif kind in ('industrial', 'warehouse', 'train_station', 'transportation'):
            h = lv * 4.5 + .5
        else:
            h = lv * 3.0 + .3
        try:
            h += num(t.get('roof:levels', 0)) * 2.0
        except ValueError:
            pass
    style = ('shed' if kind in SMALL else 'modern' if tall else 'brick' if kind in RESIDENTIAL else
             'industrial' if kind in ('industrial', 'warehouse', 'stadium', 'sports_centre', 'train_station', 'transportation', 'manufacture') else 'plaster')
    k = kind if kind in KINDS else KIND_OF.get(kind, '')
    return max(2.5, min(h, 140)), style, k


def tile_of(x, s_):
    for i, (x0, s0, x1, s1) in enumerate(rects):
        if x0 <= x < x1 and s0 <= s_ < s1:
            return i
    return -1


T = [{'b': [], 'r': [], 'a': [], 't': [], 'bpolys': [], 'nb': 0, 'areas_raw': [], 'br': [], 'lit': []} for _ in rects]
counts = {'kept': 0, 'old': 0, 'hip': 0}
for e in osm:
    t = tag(e)
    if 'building' not in t or e['type'] not in ('way', 'relation') or e['id'] in landmark_ids:
        continue
    if t['building'] in SKIP or t.get('location') == 'underground' or t.get('tunnel'):
        continue
    try:
        if int(num(t.get('layer', 0))) < 0:
            continue
    except ValueError:
        pass
    if t['building'] == 'construction' and 'building:levels' not in t:
        continue
    for poly in rings_of(e):
        for part in getattr(poly.buffer(0), 'geoms', [poly.buffer(0)]):
            if part.is_empty or part.geom_type != 'Polygon' or part.area < 6:
                continue
            small = part.area < 400
            part = part.simplify(.45 if small else .3)
            if part.geom_type != 'Polygon' or part.is_empty or not part.is_valid or len(part.exterior.coords) < 4:
                continue
            ti = tile_of(part.centroid.x, part.centroid.y)
            if ti < 0:
                continue
            if any(part.intersection(old_polys[k]).area > .3 * min(part.area, old_polys[k].area) for k in old_index.query(part)):
                counts['old'] += 1
                continue
            h, style, kind = building_size(t, part.area)
            rr = part.minimum_rotated_rectangle
            hip = (kind in ('house', 'detached', 'semidetached_house', 'terrace') or (t['building'] in ('yes', 'residential') and part.area < 260 and h < 10)) and h < 15 and rr.area > 0 and part.area / rr.area > .82
            if hip:
                counts['hip'] += 1
            ring = list(part.exterior.coords)[:-1]
            T[ti]['b'].append((ring, STYLE[style] | (8 if hip else 0) | (KINDS.index(kind) << 4), int(round(h * 4))))
            T[ti]['bpolys'].append(part)
            counts['kept'] += 1

# ---------------- Roads ----------------
ROAD_WIDTH = {'motorway': 12, 'motorway_link': 7, 'trunk': 12, 'trunk_link': 7, 'primary': 11, 'primary_link': 7, 'secondary': 9, 'secondary_link': 6,
              'tertiary': 8, 'tertiary_link': 6, 'residential': 6.5, 'unclassified': 6, 'living_street': 5, 'service': 3.6, 'pedestrian': 5,
              'footway': 2.4, 'path': 2, 'cycleway': 2.5, 'steps': 2, 'track': 3, 'bridleway': 2}
ROAD_KINDS = list(ROAD_WIDTH) + ['tram', 'rail']
names, name_ix = [], {}
DARKABLE = {'footway', 'path', 'cycleway', 'pedestrian', 'steps', 'track', 'bridleway'}
LAMPLESS = {'steps', 'track', 'bridleway'}   # (no lamps unless tagged lit)
LIT_YES = {'yes', 'limited', 'automatic', '24/7', 'sunset-sunrise', 'interval'}
house_trees = {}


def far_from_houses(k, part, d=70):
    if k not in house_trees:
        house_trees[k] = STRtree(T[k]['bpolys']) if T[k]['bpolys'] else None
    tr = house_trees[k]
    m = part.interpolate(.5, normalized=True)
    return tr is None or len(tr.query(m, predicate='dwithin', distance=d)) == 0


tile_boxes = [box(*r) for r in rects]
tile_index = STRtree(tile_boxes)
area_items = []
CAR_KINDS = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service'}
bridge_parts = []
for e in osm:
    t = tag(e)
    if e['type'] != 'way':
        continue
    hw, rw = t.get('highway'), t.get('railway')
    if t.get('tunnel') in ('yes', 'culvert') or t.get('covered') == 'yes' and hw in ('footway', 'path'):
        continue
    try:
        if int(num(t.get('layer', 0))) < 0:
            continue
    except ValueError:
        pass
    if hw == 'pedestrian' and t.get('area') == 'yes':
        area_items.append(('paved', e))
        continue
    if hw in ROAD_WIDTH:
        if hw == 'footway' and t.get('footway') in ('sidewalk', 'crossing', 'traffic_island'):
            continue
        kind = hw
    elif rw == 'tram':
        kind = 'tram'
    elif rw in ('rail', 'light_rail', 'subway', 'narrow_gauge'):
        kind = 'rail'
    elif not IS_WEST and t.get('piste:type') == 'nordic' and t.get('lit') == 'yes':
        kind = 'track'   # (a lit ski track off the paths, issue #245)
    else:
        continue
    pts = [local(p) for p in e.get('geometry', []) if p]
    if len(pts) < 2:
        continue
    ln = LineString(pts)
    # Lamps (the new regions, issue #245, night-lights.js): a lit track gets path lamps; a path that is not lit (lit=no, a ski
    # track, or 70 m or more from any house: the forest) gets none. 1 lit, 2 dark (tile field `lit`).
    lit_tag = t.get('lit')
    lit_of = None
    if not IS_WEST and kind in DARKABLE:
        lit_of = lambda k, part: (1 if kind in LAMPLESS else 0) if lit_tag in LIT_YES else 2 if lit_tag == 'no' or 'piste:type' in t or kind in LAMPLESS or far_from_houses(k, part) else 0
    nm = t.get('name') if kind not in ('tram', 'rail') else None
    # A car street on a bridge (issue #219): its pieces become decks in the game (road-surface.js / road-bridges.js).
    bridge_layer = None
    if kind in CAR_KINDS and t.get('bridge') not in (None, 'no'):
        try:
            bridge_layer = max(1, int(num(t.get('layer', 1))))
        except ValueError:
            bridge_layer = 1
    for k in tile_index.query(ln):
        g = ln.intersection(tile_boxes[k])
        for part in getattr(g, 'geoms', [g]):
            if part.geom_type != 'LineString' or part.length < .5:
                continue
            part = part.simplify(.4)
            if nm and nm not in name_ix:
                name_ix[nm] = len(names); names.append(nm)
            T[k]['r'].append((ROAD_KINDS.index(kind), name_ix[nm] + 1 if nm else 0, list(part.coords)))
            flag = lit_of(k, part) if lit_of else 0
            if flag:
                T[k]['lit'].append((len(T[k]['r']) - 1, flag))
            if bridge_layer is not None:
                bridge_parts.append((k, len(T[k]['r']) - 1, bridge_layer, part, e['id']))

# ---------------- Bridges (issue #219): what passes under each car street's bridge ----------------
# Every way under a bridge piece (lower layer, or not itself a bridge): its kind, name, layer, tunnel, where it crosses the
# bridge's line, its direction there and its width (the format of bridges-data.js's `under`, road-surface.js reads it).
UNDER_RAIL = {'rail': 3.6, 'light_rail': 3.6, 'subway': 3.6, 'narrow_gauge': 3.6, 'tram': 2.6, 'disused': 3.6, 'abandoned': 3.6}
UNDER_WATER = {'river': 8, 'canal': 6, 'stream': 2, 'ditch': 1.5, 'drain': 1.5}
under_lines = []
for e in osm:
    if e['type'] != 'way':
        continue
    t = tag(e)
    hw, rw, ww = t.get('highway'), t.get('railway'), t.get('waterway')
    if hw in ROAD_WIDTH:
        uk, uw = hw, ROAD_WIDTH[hw]
    elif rw in UNDER_RAIL:
        uk, uw = ('rail' if rw != 'tram' else 'tram'), UNDER_RAIL[rw]
    elif ww in UNDER_WATER:
        uk, uw = ww, UNDER_WATER[ww]
    else:
        continue
    pts = [local(p) for p in e.get('geometry', []) if p]
    if len(pts) < 2:
        continue
    try:
        ul = int(num(t.get('layer', 0)))
    except ValueError:
        ul = 0
    under_lines.append((LineString(pts), uk, t.get('name') or '', ul, 1 if t.get('tunnel') in ('yes', 'culvert', 'building_passage') or t.get('covered') == 'yes' else 0, uw, e['id'], t.get('bridge') not in (None, 'no')))
under_index = STRtree([u[0] for u in under_lines])
bridge_counts = {'pieces': 0, 'under': 0}
for k, ri, L, part, wid in bridge_parts:
    under = []
    for q in under_index.query(part):
        g, uk, un, ul, tun, uw, uid, ubr = under_lines[q]
        if uid == wid or ul >= L or (ubr and ul >= L - 0):
            continue
        x_ = part.intersection(g)
        for p in getattr(x_, 'geoms', [x_]):
            if p.is_empty or p.geom_type != 'Point':
                continue
            # (a way that ends here joins the bridge, it does not pass under it: the street going on past the bridge's end)
            if min(p.distance(Point(g.coords[0])), p.distance(Point(g.coords[-1]))) < .5:
                continue
            # the under-way's direction at the crossing
            dpos = g.project(p); a = g.interpolate(max(0, dpos - 2)); b = g.interpolate(min(g.length, dpos + 2))
            dx, ds = b.x - a.x, b.y - a.y; ll = math.hypot(dx, ds) or 1
            under.append([uk, un, ul, tun, round(p.x, 1), round(p.y, 1), round(dx / ll, 3), round(ds / ll, 3), uw])
    T[k]['br'].append([ri, L, under])
    bridge_counts['pieces'] += 1; bridge_counts['under'] += len(under)
print('bridges:', bridge_counts)

# ---------------- Areas ----------------
AREA_KINDS = ['grass', 'wood', 'playground', 'pitch', 'parking', 'yard', 'flowerbed', 'water', 'cemetery', 'rail', 'sand', 'rock', 'paved', 'garden']
TAGMAP = [('natural', {'water': 'water', 'wood': 'wood', 'scrub': 'grass', 'grassland': 'grass', 'heath': 'grass', 'bare_rock': 'rock', 'sand': 'sand', 'beach': 'sand', 'wetland': 'grass'}),
          ('waterway', {'riverbank': 'water'}),
          ('leisure', {'park': 'grass', 'garden': 'grass', 'playground': 'playground', 'pitch': 'pitch', 'stadium': 'pitch', 'dog_park': 'grass', 'swimming_pool': 'water', 'track': 'pitch', 'golf_course': 'grass'}),
          ('landuse', {'grass': 'grass', 'meadow': 'grass', 'recreation_ground': 'grass', 'village_green': 'grass', 'forest': 'wood', 'cemetery': 'cemetery', 'allotments': 'grass',
                       'flowerbed': 'flowerbed', 'railway': 'rail', 'construction': 'sand', 'brownfield': 'sand', 'orchard': 'grass', 'plant_nursery': 'grass', 'farmland': 'grass',
                       'residential': 'garden'}),
          ('amenity', {'parking': 'parking', 'school': 'yard', 'kindergarten': 'yard', 'grave_yard': 'cemetery'})]
for e in osm:
    t = tag(e)
    if e['type'] not in ('way', 'relation') or 'building' in t:
        continue
    for key, mp in TAGMAP:
        if t.get(key) in mp:
            if t.get('layer', '0').lstrip('-') != t.get('layer', '0') or (t.get('amenity') == 'parking' and t.get('parking') in ('underground', 'multi-storey')):
                break
            area_items.append((mp[t[key]], e))
            break
# The downhill slopes (the new regions, issue #245: Tryvann's winter park): open grass 30 m wide along each piste's line.
SLOPES = []
if not IS_WEST:
    for e in osm:
        t = tag(e)
        if e['type'] == 'way' and t.get('piste:type') == 'downhill' and 'highway' not in t:
            pts = [local(p) for p in e.get('geometry', []) if p]
            if len(pts) >= 2:
                SLOPES.append(LineString(pts).buffer(15, cap_style=1, join_style=1))
    print('downhill slopes', len(SLOPES))
SLOPE_U = unary_union(SLOPES).simplify(2) if SLOPES else None
if SLOPES:
    for poly in getattr(SLOPE_U, 'geoms', [SLOPE_U]):
        area_items.append(('grass', {'type': 'slope', 'poly': poly}))


def no_holes(poly, depth=0):
    """A polygon with holes cut into pieces without (along the x of a hole's middle): the format keeps only outlines."""
    if poly.is_empty or poly.geom_type != 'Polygon':
        return []
    if not poly.interiors or depth > 40:
        return [poly]
    x = poly.interiors[0].centroid.x
    x0, s0, x1, s1 = poly.bounds
    out = []
    for half in (box(x0 - 1, s0 - 1, x, s1 + 1), box(x, s0 - 1, x1 + 1, s1 + 1)):
        g = poly.intersection(half)
        for q in getattr(g, 'geoms', [g]):
            out += no_holes(q, depth + 1)
    return out


for kind, e in area_items:
    for poly in ([e['poly']] if e['type'] == 'slope' else rings_of(e)):
        for k in tile_index.query(poly):
            g = poly.intersection(tile_boxes[k])
            parts = getattr(g, 'geoms', [g])
            if not IS_WEST:
                parts = [q for p_ in parts for q in no_holes(p_)]
            for part in parts:
                if part.geom_type != 'Polygon' or part.area < 15:
                    continue
                part = part.simplify(.6 if part.area < 20000 else 1.2)
                if part.is_empty or part.geom_type != 'Polygon':
                    continue
                if kind == 'garden':
                    # Villa land is gardens (green, with seeded trees); a residential area that is mostly buildings (the blocks of
                    # flats in the inner west) is left to the plain ground.
                    built = sum(b.intersection(part).area for b in T[k]['bpolys'] if b.intersects(part))
                    if built > .28 * part.area:
                        continue
                T[k]['areas_raw'].append((part.area, kind, list(part.exterior.coords)[:-1]))

# ---------------- Trees, sea, places, stations ----------------
for e in osm:
    if e['type'] == 'node' and tag(e).get('natural') == 'tree':
        x, s_ = local(e)
        ti = tile_of(x, s_)
        if ti >= 0 and not any(b.contains(Point(x, s_)) for b in T[ti]['bpolys']):
            T[ti]['t'].append((x, s_))
places, stations = [], []
seen_station = set()
for e in osm:
    t = tag(e)
    if e['type'] != 'node' or 'name' not in t:
        continue
    x, s_ = local(e)
    if tile_of(x, s_) < 0:
        continue
    if t.get('place') in ('suburb', 'quarter', 'neighbourhood'):
        places.append({'name': t['name'], 'x': round(x), 's': round(s_), 'k': t['place'][0]})
    elif t.get('railway') in ('station', 'halt') and t['name'] not in seen_station:
        seen_station.add(t['name'])
        stations.append({'name': t['name'], 'x': round(x, 1), 's': round(s_, 1), 'k': 'metro' if t.get('station') == 'subway' else 'tram' if t.get('station') == 'light_rail' else 'train'})


# Named spots for later features (issue #245: the Bygdøy museums, the beaches at Huk, Fornebu's old runway and big car
# parks): data only, not drawn. k museum / beach / runway / parking / stadium; a = area in m² (or l = length in m).
def spot_kind(t):
    if t.get('tourism') == 'museum' or t.get('building') == 'museum':
        return 'museum'
    if t.get('natural') == 'beach' or t.get('leisure') in ('bathing_place', 'beach_resort'):
        return 'beach'
    if t.get('aeroway') == 'runway' or t.get('historic') == 'runway' or re.search(r'rullebane|runway|landingsstripe', t.get('name', ''), re.I):
        return 'runway'
    if t.get('amenity') == 'parking':
        return 'parking'
    if t.get('leisure') == 'stadium':
        return 'stadium'
    return None


spots = {}
for e in osm:
    t = tag(e)
    k = t.get('name') and spot_kind(t)
    if not k:
        continue
    item = {'name': t['name'], 'k': k}
    if e['type'] == 'node':
        x, s_ = local(e)
    else:
        polys = rings_of(e)
        if polys:
            g = unary_union(polys); c = g.representative_point(); x, s_ = c.x, c.y; item['a'] = round(g.area)
        else:
            pts = [local(p) for p in e.get('geometry', []) if p]
            if len(pts) < 2:
                continue
            ln = LineString(pts); c = ln.interpolate(0.5, normalized=True); x, s_ = c.x, c.y; item['l'] = round(ln.length)
    if tile_of(x, s_) < 0 or (k == 'parking' and item.get('a', 0) < 1500):   # (only the big car parks)
        continue
    item['x'], item['s'] = round(x), round(s_)
    key = (item['name'], k)
    if key not in spots or item.get('a', item.get('l', 0)) > spots[key].get('a', spots[key].get('l', 0)):
        spots[key] = item
spots = sorted(spots.values(), key=lambda p: (p['k'], p['name']))


# ---------------- Encoding ----------------
def varint(out, v):
    v = int(v); assert v >= 0, v
    while v >= 128:
        out.append((v & 127) | 128); v >>= 7
    out.append(v)


def zz(v):
    v = int(v)
    return v * 2 if v >= 0 else -v * 2 - 1


def put_line(out, pts, ox, os_):
    q = [(int(round((x - ox) / Q)), int(round((s - os_) / Q))) for x, s in pts]
    varint(out, q[0][0]); varint(out, q[0][1])
    for a, b in zip(q, q[1:]):
        varint(out, zz(b[0] - a[0])); varint(out, zz(b[1] - a[1]))


class Bits:
    def __init__(self):
        self.b = bytearray(); self.n = 0

    def put(self, bit):
        if self.n % 8 == 0:
            self.b.append(0)
        if bit:
            self.b[-1] |= 1 << (7 - self.n % 8)
        self.n += 1


b64 = lambda b: base64.b64encode(bytes(b)).decode('ascii')


# The west's buildings keep their numbers (issue #245, the fjord fill): walk-in places and flats name a building by its tile
# and its index there ('<tile>:<i>'), so when the west is made again (more OSM pieces), each tile lists the buildings it had
# before first, in the same order, and the new ones after them.
def split_records(s):
    b, i, out = base64.b64decode(s), 0, []
    def rv():
        nonlocal i
        v, m = 0, 1
        while True:
            c = b[i]; i += 1; v += (c & 127) * m; m *= 128
            if not c & 128:
                return v
    while i < len(b):
        i0 = i; n = rv()
        for _ in range(2 * n + 2):
            rv()
        out.append(bytes(b[i0:i]))
    return out


OLD_B = {}
if REGION['name'] == 'west' and os.path.exists(os.path.join(ROOT, REGION['out'])):
    _src = open(os.path.join(ROOT, REGION['out']), encoding='utf-8').read()
    for _t in json.loads(_src[_src.index('{'):_src.rindex('}') + 1])['tiles']:
        OLD_B[(_t['x0'], _t['s0'], _t['x1'], _t['s1'])] = split_records(_t['b'])
KEPT = {'tiles': 0, 'kept': 0, 'new': 0, 'lost': 0}
land_polys_all = []
tiles_out, sizes = [], {'h': 0, 'b': 0, 'r': 0, 'a': 0, 't': 0, 'sea': 0}
for k, (x0, s0, x1, s1) in enumerate(rects):
    nx, ns = (x1 - x0) // STEP + 1, (s1 - s0) // STEP + 1
    g = np.zeros((ns, nx), dtype=np.int64)
    for j in range(ns):
        for i in range(nx):
            x, s_ = x0 + i * STEP, s0 + j * STEP
            o = other_rel(x, s_)
            g[j, i] = int(round(o)) if o is not None else int(round((dtm_at(x, s_) - H_DOOR) * 10))
    bits = Bits()
    for j in range(ns):
        for i in range(nx):
            W = g[j, i - 1] if i else 0; N = g[j - 1, i] if j else 0; NW = g[j - 1, i - 1] if i and j else 0
            pred = W + N - NW if i and j else W if i else N if j else 0
            z = zz(g[j, i] - pred); q = z >> 1
            if q < 16:
                for _ in range(q):
                    bits.put(1)
                bits.put(0); bits.put(z & 1)
            else:
                assert z < 65536, z
                for _ in range(16):
                    bits.put(1)
                for kk in range(15, -1, -1):
                    bits.put((z >> kk) & 1)
    ox, os_ = x0 - PAD, s0 - PAD
    recs = []
    for ring, flags, hq in T[k]['b']:
        rec = bytearray(); varint(rec, len(ring)); varint(rec, flags); varint(rec, hq); put_line(rec, ring, ox, os_); recs.append(bytes(rec))
    old = OLD_B.get((x0, s0, x1, s1))
    if old is not None:   # (the buildings it had before first, in their order; see split_records)
        at = {}
        for i, rec in enumerate(recs):
            at.setdefault(rec, []).append(i)
        order = []
        for rec in old:
            if at.get(rec):
                order.append(at[rec].pop(0))
            else:
                KEPT['lost'] += 1
        taken = set(order)
        KEPT['tiles'] += 1; KEPT['kept'] += len(order); KEPT['new'] += len(recs) - len(order)
        order += [i for i in range(len(recs)) if i not in taken]
        recs = [recs[i] for i in order]
    bb = bytearray(b''.join(recs))
    rb = bytearray()
    for kind, nm, pts in T[k]['r']:
        varint(rb, kind); varint(rb, nm); varint(rb, len(pts)); put_line(rb, pts, ox, os_)
    ab = bytearray()
    for _, kind, pts in sorted(T[k]['areas_raw'], key=lambda a: -a[0]):
        varint(ab, AREA_KINDS.index(kind)); varint(ab, len(pts)); put_line(ab, pts, ox, os_)
    tb = bytearray()
    if T[k]['t']:
        varint(tb, len(T[k]['t']))
        for x, s_ in T[k]['t']:
            varint(tb, round((x - ox) / Q)); varint(tb, round((s_ - os_) / Q))
    # Sea: where the terrain model is at sea level and OSM has no land there (4 m cells).
    cells = []
    for jj in range(int((s1 - s0) / 4)):
        run = None; sc = s0 + jj * 4 + 2
        for ii in range(int((x1 - x0) / 4) + 1):
            xc = x0 + ii * 4 + 2
            wet = xc < x1 and dtm_at(xc, sc, True) <= .05
            if wet and run is None:
                run = xc - 2
            elif not wet and run is not None:
                cells.append(box(run, sc - 2, xc - 2, sc + 2)); run = None
    sea = []
    if cells:
        sg = unary_union(cells).buffer(1).buffer(-1)
        land = [p.buffer(6) for p in T[k]['bpolys']] + [Polygon(pts).buffer(0) for _, kind, pts in T[k]['areas_raw'] if kind not in ('water', 'garden')]
        if land:
            sg = sg.difference(unary_union(land))
        sg = sg.buffer(-1).buffer(1).simplify(2.5)
        # (a point the simplifying moved off the tile's edge goes back onto it: else a hairline shows between two tiles' water)
        snap = lambda v, a, b: a if abs(v - a) < 2.5 else b if abs(v - b) < 2.5 else round(v, 1)
        sea = [[c for x_, y_ in poly.exterior.coords[:-1] for c in (snap(x_, x0, x1), snap(y_, s0, s1))] for poly in getattr(sg, 'geoms', [sg]) if poly.geom_type == 'Polygon' and poly.area > 4000]
    wet_share = sum(Polygon([(f[i], f[i + 1]) for i in range(0, len(f), 2)]).area for f in sea) / ((x1 - x0) * (s1 - s0))
    if wet_share > .97 and not T[k]['b'] and not REGION.get('keep_sea'):
        print('tile', k, (x0, s0, x1, s1), 'is sea: left out')
        continue
    item = {'x0': x0, 's0': s0, 'x1': x1, 's1': s1, 'h': b64(bits.b), 'b': b64(bb), 'r': b64(rb), 'a': b64(ab), 't': b64(tb), 'sea': sea, 'nb': len(T[k]['b'])}
    if T[k]['br']:
        item['br'] = T[k]['br']
    if SLOPE_U is not None:   # (the downhill slopes over the tile: no trees grow there, west-tiles.js seedTrees)
        g = SLOPE_U.intersection(box(x0, s0, x1, s1))
        ski = [[round(v, 1) for p in q.exterior.coords[:-1] for v in p] for part in getattr(g, 'geoms', [g]) for q in no_holes(part) if q.area > 50]
        if ski:
            item['ski'] = ski
    if not IS_WEST:   # (lit 1 / dark 2 paths: road index steps and flags, issue #245)
        lb, prev = bytearray(), 0
        for i, f in T[k]['lit']:
            varint(lb, i - prev); varint(lb, f); prev = i
        item['lit'] = b64(lb)
        sizes['lit'] = sizes.get('lit', 0) + len(item['lit'])
    for key in ('h', 'b', 'r', 'a', 't'):
        sizes[key] += len(item[key])
    sizes['sea'] += len(json.dumps(sea))
    tiles_out.append(item)

data = {
    'attribution': 'Map data © OpenStreetMap contributors (ODbL). Height data © Kartverket (CC BY 4.0).',
    'step': STEP, 'door': round(H_DOOR, 3), 'seaRel': SEA_REL, 'q': Q, 'pad': PAD,
    'names': names, 'roadKinds': ROAD_KINDS, 'roadWidth': ROAD_WIDTH, 'areaKinds': AREA_KINDS, 'kinds': KINDS,
    'tiles': tiles_out, 'landmarks': landmarks, 'places': places, 'stations': stations, 'spots': spots,
}
if IS_WEST:
    out = (f'/* Generated by tools/make-west.py (issue #192: the west of Oslo, x {GX0}..{GX1}, s {GS0}..{GS1}, {len(tiles_out)} tiles). ' + data['attribution'] + ' */\n'
           '(typeof window === \'undefined\' ? globalThis : window).WEST = ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')
else:
    data['region'] = REGION['name']; data['rects'] = [list(r) for r in REGION['rects']]
    data['atlasM'] = REGION.get('atlas_m') or [3.125] * len(REGION['rects'])   # (metres a pixel of each part's high-view map texture)
    out = (f'/* Generated by tools/make-west.py --region {REGION["name"]} (issue #245: {REGION["rects"]}, {len(tiles_out)} tiles; joins window.WEST in the game, map-regions.js). ' + data['attribution'] + ' */\n'
           f'(typeof window === \'undefined\' ? globalThis : window).MAP_{REGION["var"]} = ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')
with open(os.path.join(ROOT, REGION['out']), 'w', encoding='utf-8', newline='\n') as f:
    f.write(out)
print(f'buildings {counts["kept"]} (hip roofs {counts["hip"]}, left to the old data {counts["old"]}), tiles {len(tiles_out)}, names {len(names)}, places {len(places)}, spots {len(spots)}, stations {len(stations)}, landmarks {[l["name"] for l in landmarks]}')
print(f'{len(out) // 1024} KB: ' + ', '.join(f'{k} {v // 1024}' for k, v in sizes.items()))
if OLD_B:
    print(f"buildings kept in their places: {KEPT['kept']} in {KEPT['tiles']} tiles, {KEPT['new']} new after them, {KEPT['lost']} no longer found (their numbers would move)")

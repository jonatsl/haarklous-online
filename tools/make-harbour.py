"""Make harbour-data.js (window.HARBOUR) for the harbour and the islands (issue #252) from the downloads of
tools/fetch-harbour.py (assets/osm/harbour-osm.json.gz, assets/osm/harbour-dtm-*-4m.png). No download here.

    python tools/make-harbour.py   (then python build.py)

Islands (each its own small region, built in the game only when you come near, game-harbour.js):
- Hovedøya's south half (its north half, s < 4400, is in the west's map tiles already) and Gressholmen with Rambergøya and
  Heggholmen. Per island: an 8 m height grid (m a.s.l. in decimetres, each row delta-coded: a signed byte step, or -128 and an
  int16; sea cells are -2.0 m so the shore is where the ground meets the water), paths (lines), areas (beach, wood, scrub, grass,
  meadow, rock), buildings (ring, height), the ruin's outline (Hovedøya kloster, OSM way 457724681) and the ferry quay.
  Points are int16 pairs in 0.5 m from the island box's corner, base64.
Places: the floating saunas, ferry quays, boat and kayak hire and the marinas, as [name, x, s] in the game's local metres
(x east, s south of Haarklous plass 17A).
Data (c) OpenStreetMap contributors (ODbL 1.0); heights (c) Kartverket (CC BY 4.0).
"""
import base64
import gzip
import json
import math
import os
import struct

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
KX = 111320 * math.cos(math.radians(LAT0))
local = lambda lat, lon: ((lon - LON0) * KX, -(lat - LAT0) * 111320)
SEA_FLOOR = -2.0
STEP = 8
# The island boxes in local metres (x0, s0, x1, s1): Hovedøya from the west tiles' edge (s 4400) south; Gressholmen whole.
ISLANDS = [
    {'key': 'hovedoya', 'name': 'Hovedøya', 'box': (-3112, 4400, -1880, 5064), 'dtm': 'hovedoya'},
    {'key': 'gressholmen', 'name': 'Gressholmen', 'box': (-3560, 5256, -2736, 6328), 'dtm': 'gressholmen'},
]
RUIN_WAY = 457724681


def to_utm33(lat, lon):                     # the same formula as generate-surroundings.py
    a = 6378137.0; f = 1 / 298.257222101; k0 = 0.9996; lon0 = math.radians(15)
    e2 = f * (2 - f); ep2 = e2 / (1 - e2); phi = math.radians(lat); lam = math.radians(lon)
    N = a / math.sqrt(1 - e2 * math.sin(phi) ** 2); T = math.tan(phi) ** 2; C = ep2 * math.cos(phi) ** 2; A = math.cos(phi) * (lam - lon0)
    e4 = e2 * e2; e6 = e4 * e2
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi) - (35 * e6 / 3072) * math.sin(6 * phi))
    x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000
    y = k0 * (M + N * math.tan(phi) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720))
    return x, y


meta = json.load(open(os.path.join(ROOT, 'assets/osm/harbour-dtm-4m.json'), encoding='utf-8'))['islands']
osm = json.load(gzip.open(os.path.join(ROOT, 'assets/osm/harbour-osm.json.gz'), 'rt', encoding='utf-8'))['elements']


def b64(fmt, values):
    return base64.b64encode(struct.pack('<%d%s' % (len(values), fmt), *values)).decode()


def grid(isl):
    m = meta[isl['dtm']]
    img = np.array(Image.open(os.path.join(ROOT, f"assets/osm/harbour-dtm-{isl['dtm']}-4m.png")), dtype=np.float64) / 100 - 10
    x0, s0, x1, s1 = isl['box']
    nx, ns = (x1 - x0) // STEP + 1, (s1 - s0) // STEP + 1
    h = np.zeros((ns, nx))
    for j in range(ns):
        for i in range(nx):
            x, s = x0 + i * STEP, s0 + j * STEP
            ux, uy = to_utm33(LAT0 - s / 111320, LON0 + x / KX)
            c, r = (ux - m['x0']) / 4 - .5, (m['y1'] - uy) / 4 - .5
            c0, r0 = int(math.floor(c)), int(math.floor(r))
            if c0 < 0 or r0 < 0 or c0 + 1 >= img.shape[1] or r0 + 1 >= img.shape[0]:
                h[j, i] = SEA_FLOOR
                continue
            u, v = c - c0, r - r0
            q = img[r0:r0 + 2, c0:c0 + 2]
            q = np.where((q > 60) | (q < -5), 0, q)               # (the terrain model's spikes over the fjord: sea)
            val = q[0, 0] * (1 - u) * (1 - v) + q[0, 1] * u * (1 - v) + q[1, 0] * (1 - u) * v + q[1, 1] * u * v
            h[j, i] = val if val > .08 else SEA_FLOOR
    # sea next to land: a little less deep, so the shore slopes into the water (no cliff under the water's edge)
    land = h > 0
    for j in range(ns):
        for i in range(nx):
            if not land[j, i] and land[max(0, j - 1):j + 2, max(0, i - 1):i + 2].any():
                h[j, i] = -.7
    code = bytearray()
    for j in range(ns):
        prev = 0
        for i in range(nx):
            v = int(round(h[j, i] * 10))
            d = v - prev
            if -127 <= d <= 127:
                code += struct.pack('<b', d)
            else:
                code += struct.pack('<bh', -128, v)
            prev = v
    return nx, ns, base64.b64encode(bytes(code)).decode(), h


def geom(e):
    if e.get('geometry'):
        return [local(p['lat'], p['lon']) for p in e['geometry'] if p]
    if e['type'] == 'node':
        return [local(e['lat'], e['lon'])]
    return []


def outers(e):
    if e['type'] == 'way':
        g = geom(e)
        return [g] if len(g) >= 3 and math.hypot(g[0][0] - g[-1][0], g[0][1] - g[-1][1]) < .5 else []
    out = []
    if e['type'] == 'relation':
        for m in e.get('members', []):
            if m.get('role') == 'outer' and m.get('geometry'):
                g = [local(p['lat'], p['lon']) for p in m['geometry']]
                if len(g) >= 3:
                    out.append(g)
    return out


def clip_poly(ring, box):
    x0, s0, x1, s1 = box
    for f in (lambda p: p[0] - x0, lambda p: x1 - p[0], lambda p: p[1] - s0, lambda p: s1 - p[1]):
        out = []
        for k in range(len(ring)):
            a, b = ring[k], ring[(k + 1) % len(ring)]
            fa, fb = f(a), f(b)
            if fa >= 0:
                out.append(a)
            if (fa >= 0) != (fb >= 0):
                t = fa / (fa - fb)
                out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        ring = out
        if len(ring) < 3:
            return []
    return ring


def clip_line(line, box):
    x0, s0, x1, s1 = box
    inside = lambda p: x0 <= p[0] <= x1 and s0 <= p[1] <= s1
    parts, cur = [], []
    for k, p in enumerate(line):
        if inside(p):
            if not cur and k > 0:
                q = line[k - 1]
                t = max(0, min(1, (s0 - q[1]) / (p[1] - q[1]))) if q[1] < s0 <= p[1] else 0
                if t:
                    cur.append((q[0] + (p[0] - q[0]) * t, s0))
            cur.append(p)
        else:
            if cur:
                q = cur[-1]
                if p[1] < s0 <= q[1]:
                    t = (s0 - q[1]) / (p[1] - q[1])
                    cur.append((q[0] + (p[0] - q[0]) * t, s0))
                if len(cur) >= 2:
                    parts.append(cur)
            cur = []
    if len(cur) >= 2:
        parts.append(cur)
    return parts


def simplify(line, tol=.6):
    if len(line) < 3:
        return line
    keep = [line[0]]
    for p in line[1:-1]:
        a = keep[-1]
        if math.hypot(p[0] - a[0], p[1] - a[1]) >= tol:
            keep.append(p)
    keep.append(line[-1])
    return keep


def pack(points, ox, os_):
    vals = []
    for x, s in points:
        vals += [int(round((x - ox) * 2)), int(round((s - os_) * 2))]
    return vals


AREA = {'beach': 'beach', 'wood': 'wood', 'forest': 'wood', 'scrub': 'scrub', 'heath': 'scrub', 'bare_rock': 'rock', 'grassland': 'grass', 'grass': 'grass', 'meadow': 'meadow', 'recreation_ground': 'grass'}
KINDS = ['beach', 'wood', 'scrub', 'rock', 'grass', 'meadow']
out_islands = []
for isl in ISLANDS:
    x0, s0, x1, s1 = isl['box']
    nx, ns, hcode, hgrid = grid(isl)
    paths, areas, blds, ruin, quay = [], [], [], None, None
    for e in osm:
        t = e.get('tags') or {}
        if 'highway' in t and t['highway'] in ('path', 'footway', 'track', 'service', 'steps', 'pedestrian', 'cycleway') and e['type'] == 'way':
            for part in clip_line(geom(e), isl['box']):
                part = simplify(part)
                if len(part) >= 2:
                    paths.append([len(part), 1 if t['highway'] in ('track', 'service') else 0] + pack(part, x0, s0))
        k = AREA.get(t.get('natural')) or AREA.get(t.get('landuse'))
        if k:
            for ring in outers(e):
                c = clip_poly(simplify(ring[:-1] if ring[0] == ring[-1] else ring, 1.0), isl['box'])
                if len(c) >= 3:
                    areas.append([KINDS.index(k), len(c)] + pack(c, x0, s0))
        if e['id'] == RUIN_WAY and e['type'] == 'way' and x0 <= geom(e)[0][0] <= x1 and s0 <= geom(e)[0][1] <= s1:
            g = geom(e)
            ruin = pack(g[:-1] if g[0] == g[-1] else g, x0, s0)
        if 'building' in t and e['type'] == 'way':
            g = geom(e)
            if len(g) >= 4:
                ring = g[:-1]
                cx, cs = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)
                if x0 <= cx <= x1 and s0 <= cs <= s1:
                    lv = t.get('building:levels')
                    hgt = float(t['height']) if t.get('height', '').replace('.', '', 1).isdigit() else (3.2 * float(lv) + 1.5 if lv and lv.replace('.', '', 1).isdigit() else (3.2 if t['building'] in ('shed', 'boathouse', 'cabin', 'toilets') else 5.5))
                    blds.append([len(ring), int(round(hgt * 10))] + pack(ring, x0, s0))
        if t.get('amenity') == 'ferry_terminal' and e['type'] == 'node' and t.get('name', '').startswith(isl['name'][:6]):
            p = geom(e)[0]
            if quay is None or t.get('operator') == 'Ruter':
                quay = [round(p[0], 1), round(p[1], 1)]
    flat = lambda rows: b64('h', [v for r in rows for v in r])
    rec = {'key': isl['key'], 'name': isl['name'], 'x0': x0, 's0': s0, 'nx': nx, 'ns': ns, 'step': STEP, 'h': hcode,
           'paths': flat(paths), 'areas': flat(areas), 'buildings': flat(blds)}
    if ruin:
        rec['ruin'] = b64('h', ruin)
    if quay:
        rec['quay'] = quay
    out_islands.append(rec)
    land = int((hgrid > 0).sum())
    print(f"{isl['name']}: {nx}x{ns} grid, {land} land cells ({land * STEP * STEP / 1e4:.1f} ha), {len(paths)} paths, {len(areas)} areas, {len(blds)} buildings, ruin {bool(ruin)}, quay {quay}")

places = {'sauna': [], 'ferry': [], 'rental': [], 'marina': []}
for e in osm:
    t = e.get('tags') or {}
    g = geom(e)
    if not g or not t.get('name'):
        continue
    cx, cs = sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g)
    rec = [t['name'], round(cx, 1), round(cs, 1)]
    if t.get('leisure') == 'sauna':
        places['sauna'].append(rec)
    elif t.get('amenity') == 'ferry_terminal' and e['type'] == 'node':
        places['ferry'].append(rec)
    elif t.get('amenity') == 'boat_rental' or t.get('rental'):
        places['rental'].append(rec)
    elif t.get('leisure') == 'marina':
        places['marina'].append(rec)
data = {'attribution': 'Map data © OpenStreetMap contributors (ODbL). Height data © Kartverket (CC BY 4.0).', 'seaFloor': SEA_FLOOR,
        'kinds': KINDS, 'islands': out_islands, 'places': places}
body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
with open(os.path.join(ROOT, 'harbour-data.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('/* The harbour and the islands (issue #252): made by tools/make-harbour.py from OpenStreetMap and Kartverket. */\n')
    f.write('(typeof window === \'undefined\' ? globalThis : window).HARBOUR = ' + body + ';\n')
print(f"harbour-data.js: {os.path.getsize(os.path.join(ROOT, 'harbour-data.js')) / 1024:.1f} KB; places: " + ', '.join(f'{k} {len(v)}' for k, v in places.items()))

"""Build far-land-data.js: the real ground beyond the map data, coarse, for the far view (issue #189, Grefsenkollen's view).

    python tools/make-far-land.py            (downloads assets/osm/far-land-dtm-50m.png once, then packs it)

From Grefsenkollen (and from the aircraft) you see the whole of Oslo: the fjord with its islands, Bygdøy and Nesodden beyond it,
Holmenkollen and Nordmarka to the west and north, Lillomarka and Østmarka to the east. Before this the land beyond the map data was
a flat townscape and a made-up ring of hills, which stood in the fjord. This is Kartverket's terrain model (DTM, nhm_dtm_topo_25833,
CC BY 4.0) on a 150 m grid over the box below, in the game's local frame (x east, s south of Haarklous plass 17A, metres).
Output: window.FAR_LAND = {x0, s0, step, nx, ns, door (the stair door's height a.s.l. the map data is relative to), code}
- code: rows of whole metres a.s.l., delta-coded signed bytes (escape -128 + int16), base64. A cell is 0 where at least half of its
  50 m samples are sea (the model has no data at sea, stored as 0); land is at least 1 m.
"""
import base64
import json
import math
import os
import struct
import urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
AGENT = 'haarklous-online/1.0 (game map build)'
X0, S0, X1, S1, STEP = -19950, -15000, 15000, 19950, 150      # the box (local metres) and the grid step
FINE = 50                                                      # download resolution (m)
src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
D = json.loads(src[src.index('{'):src.rindex('}') + 1])
LAT0, LON0, DOOR = D['origin']['lat'], D['origin']['lon'], D['terrain']['doorHeight']
KX = 111320 * math.cos(math.radians(LAT0))


def to_utm33(lat, lon):                     # the same formula as generate-surroundings.py
    a = 6378137.0; f = 1 / 298.257222101; k0 = 0.9996; lon0 = math.radians(15)
    e2 = f * (2 - f); ep2 = e2 / (1 - e2); phi = math.radians(lat); lam = math.radians(lon)
    N = a / math.sqrt(1 - e2 * math.sin(phi) ** 2); T = math.tan(phi) ** 2; C = ep2 * math.cos(phi) ** 2; A = math.cos(phi) * (lam - lon0)
    e4 = e2 * e2; e6 = e4 * e2
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi) - (35 * e6 / 3072) * math.sin(6 * phi))
    x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000
    y = k0 * (M + N * math.tan(phi) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720))
    return x, y


png, meta = os.path.join(ROOT, 'assets/osm/far-land-dtm-50m.png'), os.path.join(ROOT, 'assets/osm/far-land-dtm-50m.json')
if not os.path.exists(png):
    corners = [to_utm33(LAT0 - s / 111320, LON0 + x / KX) for x in (X0 - 300, X1 + 300) for s in (S0 - 300, S1 + 300)]
    ux0, uy0 = math.floor(min(c[0] for c in corners) / FINE) * FINE, math.floor(min(c[1] for c in corners) / FINE) * FINE
    ux1, uy1 = math.ceil(max(c[0] for c in corners) / FINE) * FINE, math.ceil(max(c[1] for c in corners) / FINE) * FINE
    url = ('https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833?service=WCS&version=1.0.0&request=GetCoverage&coverage=nhm_dtm_topo_25833'
           f'&format=GeoTIFF&crs=EPSG:25833&bbox={ux0},{uy0},{ux1},{uy1}&width={(ux1 - ux0) // FINE}&height={(uy1 - uy0) // FINE}')
    tmp = png + '.tif'
    with open(tmp, 'wb') as f:
        f.write(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=300).read())
    dtm = np.array(Image.open(tmp), dtype=float)
    os.remove(tmp)
    dtm[~np.isfinite(dtm) | (dtm < -9) | (dtm > 2500)] = 0.0         # no data = sea
    Image.fromarray(np.clip(np.round((dtm + 10) * 10), 0, 65535).astype(np.uint16)).save(png)
    with open(meta, 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'note': 'Kartverket DTM (nhm_dtm_topo_25833, CC BY 4.0), 50 m, in far-land-dtm-50m.png: value = (height + 10 m) * 10, row 0 = north.',
                   'x0': ux0, 'y0': uy0, 'x1': ux1, 'y1': uy1, 'res': FINE}, f)
        f.write('\n')
M = json.load(open(meta, encoding='utf-8'))
raw = np.array(Image.open(png), dtype=float) / 10 - 10


def sample(x, s_):
    ux, uy = to_utm33(LAT0 - s_ / 111320, LON0 + x / KX)
    c, r = (ux - M['x0']) / M['res'] - .5, (M['y1'] - uy) / M['res'] - .5
    c = min(max(c, 1), raw.shape[1] - 2.001); r = min(max(r, 1), raw.shape[0] - 2.001)
    ci, ri = int(round(c)), int(round(r))
    block = raw[ri - 1:ri + 2, ci - 1:ci + 2]                      # the 150 m cell's nine 50 m samples
    wet = (block <= .3).sum()
    if wet >= 5:
        return 0
    return max(1, int(round(block[block > .3].mean())))


nx, ns = (X1 - X0) // STEP + 1, (S1 - S0) // STEP + 1
grid = np.zeros((ns, nx), dtype=np.int32)
for j in range(ns):
    for i in range(nx):
        grid[j, i] = sample(X0 + i * STEP, S0 + j * STEP)
code = bytearray()
for j in range(ns):
    prev = None
    for i in range(nx):
        v = int(grid[j, i])
        if prev is not None and -127 <= v - prev <= 127:
            code += struct.pack('<b', v - prev)
        else:
            code += struct.pack('<bh', -128, v)
        prev = v
data = {'note': 'Kartverket DTM (CC BY 4.0), 150 m, metres a.s.l.; 0 = sea', 'x0': X0, 's0': S0, 'step': STEP, 'nx': nx, 'ns': ns, 'door': DOOR,
        'code': base64.b64encode(bytes(code)).decode('ascii')}
out = ('/* Generated by tools/make-far-land.py: the real ground beyond the map data (issue #189). Height data (c) Kartverket (CC BY 4.0). */\n'
       'window.FAR_LAND = ' + json.dumps(data, separators=(',', ':')) + ';\n')
with open(os.path.join(ROOT, 'far-land-data.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(out)
print(f'grid {nx}x{ns}, sea cells {(grid == 0).sum()}, highest {grid.max()} m; {len(out) // 1024} KB')

"""Download the source data for the west of Oslo (issue #192: St. Hanshaugen, Majorstuen, Frogner, Skøyen, Ullern, Smestad,
Lysaker, Jar and Bekkestua) into assets/osm/.

    python tools/fetch-west.py [--region west|north|east] [--osm-only | --dtm-only] [--from-cache | --missing-only]
    (then python tools/make-west.py --region <the same> and python build.py)

--region (issue #245): the region of tools/map_regions.py to fetch (default west); each has its own box, cache folder and files.
--missing-only (issue #245, the fjord fill): fetch only the pieces the last extract lists as `missing` (a few polite tries each,
a piece that still fails stays missing), then join from the cache as --from-cache does. Nothing else is fetched again, so the
rest of the data (and the tiles made from it) stays as it was.

The area is too big for one Overpass request, so it is fetched in chunks of about 1.9 x 1.9 km (cut in four when a server cannot answer; kept in a cache folder in the temp folder) and joined (each OSM element
once). Writes:
- assets/osm/west-osm.json.gz: buildings, roads and paths, railways, areas, chimneys, trees, place names, stations and a few
  named landmarks; only the tags the generator reads. Data (c) OpenStreetMap contributors, ODbL 1.0.
- assets/osm/west-dtm-4m.png (+ .json with its UTM box): Kartverket's terrain model (DTM, nhm_dtm_topo_25833, CC BY 4.0),
  fetched at 2 m and stored as the mean of each 2 x 2 block (4 m), 16-bit grey: value = (height + 10 m) * 100. Missing cells
  (only far out in the fjord) are sea level.
Box (the game's local metres, x east, s south of Haarklous plass 17A): x -11232 .. -768, s -1232 .. 4432 (the tiles plus 32 m).
A generic User-Agent; no personal data is sent.
"""
import gzip
import io
import json
import math
import os
import sys
import tempfile
import time
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from map_regions import arg_region  # noqa: E402

REGION = arg_region(sys.argv)
AGENT = 'haarklous-online/1.0 (game map build)'
X0, S0, X1, S1 = REGION['box'][0] - 32, REGION['box'][1] - 32, REGION['box'][2] + 32, REGION['box'][3] + 32
KEEP = {'place', 'station', 'subway', 'building', 'building:levels', 'roof:levels', 'height', 'min_height', 'name', 'highway', 'footway', 'service', 'tunnel', 'layer',
        'location', 'railway', 'landuse', 'leisure', 'natural', 'amenity', 'waterway', 'water', 'man_made', 'bridge', 'area', 'covered', 'type', 'parking',
        'roof:shape', 'building:colour', 'roof:colour', 'building:material', 'tourism', 'historic', 'oneway', 'lanes', 'width',
        'lit', 'piste:type', 'piste:grooming', 'aerialway'}   # (lit paths and ski tracks, ski lifts: the new regions, issue #245)

src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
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


def chunks(x0, s0, x1, s1, size):
    nx, ns = math.ceil((x1 - x0) / size), math.ceil((s1 - s0) / size)
    for j in range(ns):
        for i in range(nx):
            yield x0 + (x1 - x0) * i / nx, s0 + (s1 - s0) * j / ns, x0 + (x1 - x0) * (i + 1) / nx, s0 + (s1 - s0) * (j + 1) / ns


def overpass(query, tries=30):
    mail = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
    # (the one that answered on 4 Dec 2026, issue #245; the others were at capacity. The west's fjord pieces too.)
    urls = ('https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter', mail)
    for attempt in range(tries):                         # busy servers (504 / 429): wait longer each time, next mirror
        url = urls[attempt % len(urls)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(), headers={'User-Agent': AGENT})
            return json.loads(urllib.request.urlopen(req, timeout=150).read().decode('utf-8'))
        except Exception as e:
            print('  overpass', url, 'failed:', e, file=sys.stderr, flush=True)
            # (the new regions back off harder: the servers ask for it when they are at capacity)
            time.sleep(min(240, 20 * 2 ** (attempt // len(urls))))
    return None


# Each chunk is kept in a cache folder outside the project (a failed run goes on where it stopped); a chunk the servers
# cannot answer is cut in four.
CACHE = os.path.join(tempfile.gettempdir(), REGION['cache'])
os.makedirs(CACHE, exist_ok=True)


# Where west-data.js already exists, only the parts of the box near its tiles (+ 128 m) are fetched (the tile cut does not
# depend on the OSM data): the old map's areas inside the box (the city centre) are skipped.
TILES = []
if REGION['name'] != 'west':        # (a new region: the parts of its box it is made of, + 128 m)
    TILES = [(a - 128, b - 128, c + 128, d + 128) for a, b, c, d in REGION['rects']]
elif os.path.exists(os.path.join(ROOT, 'west-data.js')):
    wsrc = open(os.path.join(ROOT, 'west-data.js'), encoding='utf-8').read()
    TILES = [(t['x0'] - 128, t['s0'] - 128, t['x1'] + 128, t['s1'] + 128) for t in json.loads(wsrc[wsrc.index('{'):wsrc.rindex('}') + 1])['tiles']]
needed = lambda x0, s0, x1, s1: not TILES or any(a < x1 and c > x0 and b < s1 and d > s0 for a, b, c, d in TILES)


# --from-cache: no network; join what the cache holds (a box not downloaded yet is listed in MISSING and left empty), so
# the data can be made while a busy server still holds some boxes back. Run without it later to fill them in.
FROM_CACHE = '--from-cache' in sys.argv
MISSING = []
SMALL_TRIES = 6 if '--missing-only' in sys.argv else 30


def fetch_chunk(x0, s0, x1, s1):
    name = os.path.join(CACHE, f'{x0:.0f}_{s0:.0f}_{x1:.0f}_{s1:.0f}.json.gz')
    if os.path.exists(name):
        with gzip.open(name, 'rt', encoding='utf-8') as f:
            return json.load(f)
    if not needed(x0, s0, x1, s1):
        return {'elements': []}
    mx, ms = (x0 + x1) / 2, (s0 + s1) / 2
    quarters = ((x0, s0, mx, ms), (mx, s0, x1, ms), (x0, ms, mx, s1), (mx, ms, x1, s1))
    if FROM_CACHE:
        if x1 - x0 < 400:
            MISSING.append((round(x0), round(s0), round(x1), round(s1)))
            return {'elements': []}
        return {'elements': [e for q in quarters for e in fetch_chunk(*q)['elements']]}
    bbox = f'{LAT0 - s1 / 111320:.5f},{LON0 + x0 / KX:.5f},{LAT0 - s0 / 111320:.5f},{LON0 + x1 / KX:.5f}'
    # Relations are found through the ways in the box (much faster on busy servers than relation[...] in a box); a
    # relation with 400 members or more (a whole forest, the fjord) is left out here, after the download.
    query = f'''[out:json][timeout:180][maxsize:1073741824][bbox:{bbox}];
way->.w;rel(bw.w)->.r;
(way.w[building];rel.r[building];way.w[highway];way.w[railway];way.w[landuse];rel.r[landuse];way.w[leisure];rel.r[leisure];
 way.w[natural];rel.r[natural][natural!~"^(bay|strait|coastline)$"];way.w[amenity~"^(parking|school|kindergarten|grave_yard)$"];way.w[waterway];
 node[man_made=chimney];way.w[man_made=chimney];node[natural=tree];
 node[place~"^(suburb|neighbourhood|quarter)$"];node[railway=station];node[railway=halt];way.w[tourism=attraction];way.w[historic];node[historic=memorial];);out geom;'''
    osm = overpass(query, 4 if x1 - x0 >= 400 else SMALL_TRIES) if x1 - x0 < 400 or all(needed(*q) for q in quarters) else None   # a big chunk is cut sooner: small ones get through busy servers
    if osm is not None:   # (the forests of the marka are big relations: kept in the new regions, issue #245)
        big_ok = lambda e: REGION['name'] != 'west' and (e.get('tags', {}).get('landuse') == 'forest' or e.get('tags', {}).get('natural') in ('wood', 'water'))
        osm['elements'] = [e for e in osm['elements'] if len(e.get('members', ())) < 400 or big_ok(e)]
    if osm is None or osm.get('remark', '').lower().startswith('runtime error'):
        if x1 - x0 < 400:
            raise RuntimeError('Overpass failed')
        print(f'  cutting chunk x {x0:.0f}..{x1:.0f} s {s0:.0f}..{s1:.0f} in four', flush=True)
        els = []
        for q in quarters:
            els += fetch_chunk(*q)['elements']
        osm = {'elements': els}
    with gzip.open(name, 'wt', encoding='utf-8') as f:
        json.dump(osm, f)
    return osm


osm_path = os.path.join(ROOT, 'assets/osm', REGION['osm'])
if '--missing-only' in sys.argv:
    with gzip.open(osm_path, 'rt', encoding='utf-8') as f:
        before = json.load(f).get('missing', [])
    print(len(before), 'pieces missing before', flush=True)
    for n, box in enumerate(before):
        try:
            osm = fetch_chunk(*box)
            print(f'  piece {n + 1} / {len(before)} {box}: {len(osm["elements"])} elements', flush=True)
        except RuntimeError as e:
            print(f'  piece {n + 1} / {len(before)} {box}: still refused ({e})', flush=True)
        time.sleep(3)   # (polite: one small request at a time, with a pause)
    FROM_CACHE = True
if '--dtm-only' not in sys.argv:
    seen, elements = set(), []
    r7 = lambda v: round(v, 7)
    # (a region that grew keeps the chunks of its first box, so the cache still serves them; the new part is fetched on its own)
    boxes = REGION.get('fetch_boxes') or [(X0, S0, X1, S1)]
    for (x0, s0, x1, s1) in [c for bx in boxes for c in chunks(*bx, REGION.get('chunk', 1900))]:
        osm = fetch_chunk(x0, s0, x1, s1)
        n0 = len(elements)
        for e in osm['elements']:
            key = (e['type'], e['id'])
            if key in seen:
                continue
            seen.add(key)
            if 'tags' in e:
                e['tags'] = {k: v for k, v in e['tags'].items() if k in KEEP}
            if 'geometry' in e:
                e['geometry'] = [{'lat': r7(p['lat']), 'lon': r7(p['lon'])} for p in e['geometry'] if p]
            for m in e.get('members', []):
                m.pop('ref', None)
                if 'geometry' in m:
                    m['geometry'] = [{'lat': r7(p['lat']), 'lon': r7(p['lon'])} for p in m['geometry'] if p]
            for k in ('nodes', 'bounds', 'timestamp', 'version', 'changeset', 'user', 'uid'):
                e.pop(k, None)
            elements.append(e)
        print(f'chunk x {x0:.0f}..{x1:.0f} s {s0:.0f}..{s1:.0f}: {len(osm["elements"])} elements, {len(elements) - n0} new', flush=True)
    # The ski tracks and lifts (a region with `ski`, issue #245: Tryvann's winter park, the lit tracks of Nordmarka): one more
    # small request over the region's first part; ways already fetched get the ski tags added.
    if REGION.get('ski'):
        a, b, c, d = REGION['ski']
        name = os.path.join(CACHE, f'ski_{a}_{b}_{c}_{d}.json.gz')
        if os.path.exists(name):
            with gzip.open(name, 'rt', encoding='utf-8') as f:
                ski = json.load(f)
        elif FROM_CACHE:
            ski = {'elements': []}
        else:
            bbox = f'{LAT0 - d / 111320:.5f},{LON0 + a / KX:.5f},{LAT0 - b / 111320:.5f},{LON0 + c / KX:.5f}'
            ski = overpass(f'[out:json][timeout:180][bbox:{bbox}];(way["piste:type"];rel["piste:type"];way[aerialway];);out geom;')
            if ski is None:
                raise RuntimeError('Overpass failed (ski tracks)')
            with gzip.open(name, 'wt', encoding='utf-8') as f:
                json.dump(ski, f)
        by_key = {(e['type'], e['id']): e for e in elements}
        n0 = len(elements)
        for e in ski['elements']:
            tags = {k: v for k, v in e.get('tags', {}).items() if k in KEEP}
            key = (e['type'], e['id'])
            if key in by_key:
                by_key[key].setdefault('tags', {}).update(tags)
                continue
            e['tags'] = tags
            if 'geometry' in e:
                e['geometry'] = [{'lat': r7(p['lat']), 'lon': r7(p['lon'])} for p in e['geometry'] if p]
            for m in e.get('members', []):
                m.pop('ref', None)
                if 'geometry' in m:
                    m['geometry'] = [{'lat': r7(p['lat']), 'lon': r7(p['lon'])} for p in m['geometry'] if p]
            for k in ('nodes', 'bounds', 'timestamp', 'version', 'changeset', 'user', 'uid'):
                e.pop(k, None)
            elements.append(e)
        print(f'ski tracks and lifts: {len(ski["elements"])} elements, {len(elements) - n0} new', flush=True)
    what = 'the west of Oslo (issue #192)' if REGION['name'] == 'west' else f"the {REGION['name']} region of issue #245"
    out = {'note': f'OpenStreetMap extract for {what}, local box {(X0, S0, X1, S1)} (Overpass, in chunks). Data (c) OpenStreetMap contributors, ODbL 1.0.',
           'missing': MISSING, 'elements': elements}
    if MISSING:
        print('not downloaded yet (empty in this extract):', MISSING)
    with gzip.open(osm_path, 'wt', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'), ensure_ascii=False)
    print('OSM:', len(elements), 'elements')

# ---- Terrain: Kartverket WCS in chunks at 2 m, kept at 4 m ----
if '--osm-only' in sys.argv:
    sys.exit(0)
corners = [to_utm33(LAT0 - s / 111320, LON0 + x / KX) for x in (X0 - 100, X1 + 100) for s in (S0 - 100, S1 + 100)]
ux0, uy0 = math.floor(min(c[0] for c in corners) / 8) * 8, math.floor(min(c[1] for c in corners) / 8) * 8
ux1, uy1 = math.ceil(max(c[0] for c in corners) / 8) * 8, math.ceil(max(c[1] for c in corners) / 8) * 8
W4, H4 = (ux1 - ux0) // 4, (uy1 - uy0) // 4
dtm = np.zeros((H4, W4), dtype=np.float32)
STEPM = 2400                                      # metres per WCS request (1200 x 1200 cells at 2 m)
for cy in range(uy0, uy1, STEPM):
    for cx in range(ux0, ux1, STEPM):
        bx0, by0, bx1, by1 = cx, cy, min(ux1, cx + STEPM), min(uy1, cy + STEPM)
        url = ('https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833?service=WCS&version=1.0.0&request=GetCoverage&coverage=nhm_dtm_topo_25833'
               f'&format=GeoTIFF&crs=EPSG:25833&bbox={bx0},{by0},{bx1},{by1}&width={(bx1 - bx0) // 2}&height={(by1 - by0) // 2}')
        for attempt in range(4):
            try:
                raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=300).read()
                a = np.array(Image.open(io.BytesIO(raw)), dtype=np.float64)
                break
            except Exception as e:
                print('  wcs failed:', e, file=sys.stderr)
                time.sleep(15)
        else:
            raise RuntimeError('WCS failed')
        a[~np.isfinite(a) | (a < -9) | (a > 900)] = 0.0
        h2, w2 = a.shape
        a = a[:h2 // 2 * 2, :w2 // 2 * 2].reshape(h2 // 2, 2, w2 // 2, 2).mean(axis=(1, 3))
        r0 = (uy1 - by1) // 4; c0 = (bx0 - ux0) // 4                # row 0 = north
        dtm[r0:r0 + a.shape[0], c0:c0 + a.shape[1]] = a
        print(f'dtm chunk {bx0},{by0}: {a.shape}', flush=True)
Image.fromarray(np.clip(np.round((dtm.astype(np.float64) + 10) * 100), 0, 65535).astype(np.uint16)).save(os.path.join(ROOT, 'assets/osm', REGION['dtm'] + '.png'))
with open(os.path.join(ROOT, 'assets/osm', REGION['dtm'] + '.json'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump({'note': f"Kartverket DTM (nhm_dtm_topo_25833, CC BY 4.0) in {REGION['dtm']}.png" + ': value = (height + 10 m) * 100, row 0 = north, 4 m cells (mean of 2 m).',
               'x0': ux0, 'y0': uy0, 'x1': ux1, 'y1': uy1, 'res': 4}, f)
    f.write('\n')
print(f'DTM {W4}x{H4} cells ({dtm.min():.1f}..{dtm.max():.1f} m)')

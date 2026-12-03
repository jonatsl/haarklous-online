"""Download the map data for the north-west of the view from Grefsenkollen (issue #237: Vinderen, Slemdal, Holmen, Gaustad, the
gap between the old square, the Holmenkollen patch and the west) into assets/osm/nw-view-osm.json.gz. View only: nobody walks
there; the game draws its streets, buildings, forests and lights from far (nw-view.js).

    python tools/fetch-nw-view.py      (then python tools/make-nw-view.py and python build.py)

Box (the game's local metres, x east, s south of Haarklous plass 17A): x -4800 .. -800, s -4400 .. -1200, fetched in four
chunks (cut in four again when a server cannot answer; kept in a cache folder in the temp folder). Only the tags the generator
reads. Data (c) OpenStreetMap contributors, ODbL 1.0. A generic User-Agent; no personal data is sent.
"""
import gzip
import json
import math
import os
import sys
import tempfile
import time
import urllib.parse
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
AGENT = 'haarklous-online/1.0 (game map build)'
X0, S0, X1, S1 = -4800, -4400, -800, -1200
KEEP = {'building', 'building:levels', 'height', 'roof:shape', 'highway', 'service', 'tunnel', 'layer', 'railway', 'landuse', 'leisure',
        'natural', 'amenity', 'waterway', 'water', 'name', 'width', 'lanes'}

src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
KX = 111320 * math.cos(math.radians(LAT0))


def overpass(query, tries):
    urls = ('https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter',
            'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')
    for attempt in range(tries):
        url = urls[attempt % len(urls)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(), headers={'User-Agent': AGENT})
            return json.loads(urllib.request.urlopen(req, timeout=150).read().decode('utf-8'))
        except Exception as e:
            print('  overpass', url, 'failed:', e, file=sys.stderr, flush=True)
            time.sleep(8 + 4 * (attempt % 4))
    return None


CACHE = os.path.join(tempfile.gettempdir(), 'haarklous-nw-view-chunks')
os.makedirs(CACHE, exist_ok=True)


def fetch_chunk(x0, s0, x1, s1):
    name = os.path.join(CACHE, f'{x0:.0f}_{s0:.0f}_{x1:.0f}_{s1:.0f}.json.gz')
    if os.path.exists(name):
        with gzip.open(name, 'rt', encoding='utf-8') as f:
            return json.load(f)
    bbox = f'{LAT0 - s1 / 111320:.5f},{LON0 + x0 / KX:.5f},{LAT0 - s0 / 111320:.5f},{LON0 + x1 / KX:.5f}'
    query = f'''[out:json][timeout:180][bbox:{bbox}];
way->.w;rel(bw.w)->.r;
(way.w[building];way.w[highway];way.w[railway];way.w[landuse];rel.r[landuse];way.w[leisure];rel.r[leisure];
 way.w[natural];rel.r[natural][natural!~"^(bay|strait|coastline)$"];way.w[amenity~"^(parking|school|grave_yard)$"];way.w[waterway];);out geom;'''
    osm = overpass(query, 4 if x1 - x0 >= 500 else 30)
    if osm is None or osm.get('remark', '').lower().startswith('runtime error'):
        if x1 - x0 < 500:
            raise RuntimeError('Overpass failed')
        mx, ms = (x0 + x1) / 2, (s0 + s1) / 2
        print(f'  cutting chunk x {x0:.0f}..{x1:.0f} s {s0:.0f}..{s1:.0f} in four', flush=True)
        osm = {'elements': [e for q in ((x0, s0, mx, ms), (mx, s0, x1, ms), (x0, ms, mx, s1), (mx, ms, x1, s1)) for e in fetch_chunk(*q)['elements']]}
    with gzip.open(name, 'wt', encoding='utf-8') as f:
        json.dump(osm, f)
    return osm


seen, elements = set(), []
r7 = lambda v: round(v, 7)
for i in range(2):
    for j in range(2):
        x0, x1 = X0 + (X1 - X0) * i / 2, X0 + (X1 - X0) * (i + 1) / 2
        s0, s1 = S0 + (S1 - S0) * j / 2, S0 + (S1 - S0) * (j + 1) / 2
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
out = {'note': f'OpenStreetMap extract for the north-west of the Grefsenkollen view (issue #237), local box {(X0, S0, X1, S1)}. Data (c) OpenStreetMap contributors, ODbL 1.0.',
       'box': [X0, S0, X1, S1], 'elements': elements}
with gzip.open(os.path.join(ROOT, 'assets/osm/nw-view-osm.json.gz'), 'wt', encoding='utf-8') as f:
    json.dump(out, f, separators=(',', ':'), ensure_ascii=False)
print('OSM:', len(elements), 'elements')

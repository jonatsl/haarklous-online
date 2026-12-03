"""Download the few OpenStreetMap points the tunnels under Oslo (issue #188) are placed by, into assets/osm/.

    python tools/fetch-underground.py

Asks the Overpass API for the 7-Eleven shops, manholes (man_made = manhole) and named squares (place = square) in central Oslo
(local x -1600..-500, s 1300..3000 of the game's frame, plus 100 m) and writes them, with their local x / s, to
assets/osm/underground-osm-2026-12-03.json. The Storgata entrance stands outside the 7-Eleven nearest the owner's photo
(59.914183 N, 10.752200 E); the other hatches are placed by underground-layout.js on the streets and squares by name.
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json
import math
import os
import time
import urllib.parse
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
AGENT = 'haarklous-online/1.0 (game map build)'
SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
BOX = (-1600, 1300, -500, 3000)
OUT = os.path.join(ROOT, 'assets', 'osm', 'underground-osm-2026-12-03.json')

src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
origin = json.loads(src[src.index('{'):src.rindex('}') + 1])['origin']
LAT0, LON0 = origin['lat'], origin['lon']
KX = 111320 * math.cos(math.radians(LAT0))
x0, s0, x1, s1 = BOX
bbox = f'{LAT0 - (s1 + 100) / 111320:.5f},{LON0 + (x0 - 100) / KX:.5f},{LAT0 - (s0 - 100) / 111320:.5f},{LON0 + (x1 + 100) / KX:.5f}'
query = f'''[out:json][timeout:120];
(
  nwr[shop][brand~"7-Eleven",i]({bbox});
  nwr[shop][name~"7-Eleven",i]({bbox});
  node[man_made=manhole]({bbox});
  nwr[place=square]({bbox});
);
out center tags;'''

data = None
for url in SERVERS:
    try:
        req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(), headers={'User-Agent': AGENT})
        data = json.load(urllib.request.urlopen(req, timeout=180))
        print('answered by', url)
        break
    except Exception as e:  # try the next server
        print(url, 'failed:', e)
        time.sleep(2)
if data is None:
    raise SystemExit('no Overpass server answered')
out = []
for e in data['elements']:
    p = e if 'lat' in e else e.get('center')
    if not p:
        continue
    t = e.get('tags', {})
    out.append({'type': e['type'], 'id': e['id'], 'x': round((p['lon'] - LON0) * KX, 1), 's': round(-(p['lat'] - LAT0) * 111320, 1),
                'tags': {k: t[k] for k in ('name', 'brand', 'shop', 'man_made', 'place', 'manhole', 'addr:street', 'addr:housenumber') if k in t}})
json.dump({'source': 'OpenStreetMap contributors, ODbL 1.0', 'query': query, 'elements': out}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(out), 'points ->', OUT)

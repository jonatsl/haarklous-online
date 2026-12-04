"""Download the source data for the harbour and the islands (issue #252: the Opera's sauna raft, the boat taxi, Hovedøya and
Gressholmen, the regattas) into assets/osm/.

    python tools/fetch-harbour.py [--osm-only | --dtm-only]
    (then node tools/make-harbour.cjs and python build.py)

Writes:
- assets/osm/harbour-osm.json.gz: what the islands and the harbour have (paths, beaches, ruins, buildings, woods, piers, ferry
  quays, saunas, kayak and boat places, the ferry routes), only the tags the generator reads. Data (c) OpenStreetMap
  contributors, ODbL 1.0.
- assets/osm/harbour-dtm-4m.png (+ .json with its UTM box): Kartverket's terrain model (nhm_dtm_topo_25833, CC BY 4.0) over the
  two islands' boxes, fetched at 2 m and kept as the mean of each 2 x 2 block (4 m), 16-bit grey: value = (height + 10 m) * 100.
A generic User-Agent; no personal data is sent.
"""
import gzip
import io
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
AGENT = 'haarklous-online/1.0 (game map build)'
# The inner harbour and the islands (lat, lon): Tjuvholmen to Sørenga, out to Gressholmen; and Bestumkilen (the rowing).
BBOX = (59.877, 10.700, 59.914, 10.765)
BESTUM = (59.912, 10.660, 59.924, 10.690)
# The islands' terrain boxes (lat0, lon0, lat1, lon1): Hovedøya; Gressholmen with Rambergøya and Heggholmen.
ISLANDS = {'hovedoya': (59.8895, 10.7195, 59.9015, 10.7470), 'gressholmen': (59.8795, 10.7030, 59.8900, 10.7300)}


def overpass(query, tries=16):
    urls = ('https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
            'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter')
    for attempt in range(tries):
        url = urls[attempt % len(urls)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(), headers={'User-Agent': AGENT})
            return json.loads(urllib.request.urlopen(req, timeout=180).read().decode('utf-8'))
        except Exception as e:
            print('  overpass', url, 'failed:', e, file=sys.stderr, flush=True)
            time.sleep(min(120, 10 * 2 ** (attempt // len(urls))))
    raise RuntimeError('Overpass failed')


KEEP = {'name', 'highway', 'natural', 'historic', 'ruins', 'building', 'building:levels', 'height', 'landuse', 'leisure', 'amenity',
        'man_made', 'route', 'ref', 'rental', 'shop', 'sport', 'tourism', 'place', 'surface', 'water', 'waterway', 'boat', 'from', 'to',
        'type', 'operator', 'sauna', 'bridge', 'layer', 'seamark:type', 'archaeological_site', 'start_date'}


def slim(osm):
    out = []
    for e in osm['elements']:
        t = {k: v for k, v in (e.get('tags') or {}).items() if k in KEEP}
        r = {'type': e['type'], 'id': e['id']}
        if t:
            r['tags'] = t
        if e['type'] == 'node':
            r['lat'], r['lon'] = round(e['lat'], 7), round(e['lon'], 7)
        if 'geometry' in e:
            r['geometry'] = [{'lat': round(p['lat'], 7), 'lon': round(p['lon'], 7)} if p else None for p in e['geometry']]
        if 'members' in e:
            r['members'] = [{'type': m['type'], 'ref': m['ref'], 'role': m.get('role', ''), **({'geometry': [{'lat': round(p['lat'], 7), 'lon': round(p['lon'], 7)} for p in m['geometry'] if p]} if m.get('geometry') else {})} for m in e['members']]
        out.append(r)
    return out


if '--dtm-only' not in sys.argv:
    b = '%f,%f,%f,%f' % BBOX
    q = f"""[out:json][timeout:180];
(
  way["highway"~"^(path|footway|track|service|steps|pedestrian|cycleway)$"]({b});
  nwr["natural"~"^(beach|wood|scrub|heath|bare_rock|grassland|coastline|cliff|tree_row)$"]({b});
  nwr["landuse"~"^(forest|grass|meadow|recreation_ground)$"]({b});
  nwr["historic"]({b});
  nwr["building"]({b});
  nwr["leisure"~"^(sauna|marina|park|slipway|beach_resort|swimming_area|bathing_place)$"]({b});
  nwr["amenity"~"^(ferry_terminal|boat_rental|cafe|restaurant)$"]({b});
  nwr["man_made"~"^(pier|quay|breakwater|lighthouse|jetty)$"]({b});
  nwr["place"~"^(island|islet)$"]({b});
  nwr["rental"]({b});nwr["shop"~"^(boat|outdoor|sports)$"]({b});
  nwr["sport"~"^(rowing|canoe|sailing|swimming)$"]({b});
  rel["route"="ferry"]({b});way["route"="ferry"]({b});
  nwr["ruins"]({b});way(457724681);
);
out geom;"""
    osm = overpass(q)
    b2 = '%f,%f,%f,%f' % BESTUM
    q2 = f"""[out:json][timeout:120];(nwr["sport"~"^(rowing|canoe|sailing)$"]({b2});nwr["leisure"~"^(marina|slipway)$"]({b2});nwr["name"~"[Rr]o"]["building"]({b2});nwr["man_made"~"^(pier|quay)$"]({b2}););out geom;"""
    osm2 = overpass(q2)
    seen, els = set(), []
    for e in slim(osm) + slim(osm2):
        if (e['type'], e['id']) in seen:
            continue
        seen.add((e['type'], e['id']))
        els.append(e)
    with gzip.open(os.path.join(ROOT, 'assets/osm/harbour-osm.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'note': 'OpenStreetMap (c) OpenStreetMap contributors, ODbL 1.0; fetched by tools/fetch-harbour.py', 'bbox': BBOX, 'elements': els}, f, separators=(',', ':'))
    print(f'osm: {len(els)} elements')

if '--osm-only' in sys.argv:
    sys.exit(0)

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402


def to_utm33(lat, lon):                     # the same formula as generate-surroundings.py
    a = 6378137.0; f = 1 / 298.257222101; k0 = 0.9996; lon0 = math.radians(15)
    e2 = f * (2 - f); ep2 = e2 / (1 - e2); phi = math.radians(lat); lam = math.radians(lon)
    N = a / math.sqrt(1 - e2 * math.sin(phi) ** 2); T = math.tan(phi) ** 2; C = ep2 * math.cos(phi) ** 2; A = math.cos(phi) * (lam - lon0)
    e4 = e2 * e2; e6 = e4 * e2
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi) - (35 * e6 / 3072) * math.sin(6 * phi))
    x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000
    y = k0 * (M + N * math.tan(phi) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720))
    return x, y


meta = {}
for name, (la0, lo0, la1, lo1) in ISLANDS.items():
    cs = [to_utm33(la, lo) for la in (la0, la1) for lo in (lo0, lo1)]
    ux0, uy0 = math.floor(min(c[0] for c in cs) / 8) * 8, math.floor(min(c[1] for c in cs) / 8) * 8
    ux1, uy1 = math.ceil(max(c[0] for c in cs) / 8) * 8, math.ceil(max(c[1] for c in cs) / 8) * 8
    url = ('https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833?service=WCS&version=1.0.0&request=GetCoverage&coverage=nhm_dtm_topo_25833'
           f'&format=GeoTIFF&crs=EPSG:25833&bbox={ux0},{uy0},{ux1},{uy1}&width={(ux1 - ux0) // 2}&height={(uy1 - uy0) // 2}')
    for attempt in range(5):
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
    Image.fromarray(np.clip(np.round((a + 10) * 100), 0, 65535).astype(np.uint16)).save(os.path.join(ROOT, f'assets/osm/harbour-dtm-{name}-4m.png'))
    meta[name] = {'x0': ux0, 'y0': uy0, 'x1': ux1, 'y1': uy1, 'res': 4, 'w': a.shape[1], 'h': a.shape[0]}
    print(f'dtm {name}: {a.shape} {a.min():.1f}..{a.max():.1f} m')
with open(os.path.join(ROOT, 'assets/osm/harbour-dtm-4m.json'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump({'note': 'Kartverket DTM (nhm_dtm_topo_25833, CC BY 4.0) in harbour-dtm-<island>-4m.png: value = (height + 10 m) * 100, row 0 = north, 4 m cells (mean of 2 m).', 'islands': meta}, f, indent=1)
    f.write('\n')

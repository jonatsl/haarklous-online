"""Build winter-north-data.js: the winter sports of the north (issue #251) from the OSM downloads already in assets/osm/
(north-osm.json.gz from tools/fetch-west.py --region north, holmenkollen-osm.json.gz): no new download.

    python tools/make-winter-north.py

Output: window.WINTER_NORTH = {
  pistes: [[name, grade, width, [x, s, ...]], ...]  Tryvann's named downhill slopes (OSM piste:type=downhill, the line as drawn;
          the game finds which end is the top). grade 0 green, 1 blue, 2 red, 3 black: OSM has no piste:difficulty here, so the
          grades are Skimore Oslo's own (GRADES below, from lokalhistoriewiki.no's table of the resort's slopes).
  sled:   [x, s, ...]  Korketrekkeren (OSM's route relation of that name, piste:type=sled: its ways in order; the lower part
          follows Frognerseterveien) from the top at Frognerseteren down to Midtstuen station.
  rounds: [{name, p: [x, s, ...], km}]  marked ski rounds on the real lit tracks (piste:type=nordic, lit=yes): closed loops found
          on the track network from a start point (the first point), as near the wanted length as the tracks allow.
  bia:    {stadium: [x, s, ...] (Holmenkollen's stadium floor, OSM 102811101), loop: index into rounds (the biathlon loop)}
  spots:  {name: [x, s]}  the hire huts and stations the game uses.
}
Local frame: metres east (x) and south (s) of Haarklous plass 17A, as surroundings-data.js.
Map data (c) OpenStreetMap contributors (ODbL 1.0).
"""
import gzip
import heapq
import json
import math
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
src = open(os.path.join(ROOT, 'surroundings-data.js'), encoding='utf-8').read()
D = json.loads(src[src.index('{'):src.rindex('}') + 1])
LAT0, LON0 = D['origin']['lat'], D['origin']['lon']
KX = 111320 * math.cos(math.radians(LAT0))
local = lambda p: ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * 111320)
els = []
seen = set()
for fn in ('north-osm.json.gz', 'holmenkollen-osm.json.gz'):
    for e in json.load(gzip.open(os.path.join(ROOT, 'assets/osm', fn), 'rt', encoding='utf-8'))['elements']:
        if (e['type'], e['id']) in seen:
            continue
        seen.add((e['type'], e['id']))
        els.append(e)
tag = lambda e: e.get('tags', {})
geom = lambda e: [local(p) for p in e.get('geometry') or [] if p]
r1 = lambda v: round(v, 1)

# ---------------- Tryvann's slopes ----------------
# Skimore Oslo's grades (lokalhistoriewiki.no "Tryvann Vinterpark", the resort's slope table): OSM spells some names differently.
GRADES = {'Tryvannskleiva': 2, 'Tårnbakken': 0, 'Vestkleiva': 2, 'Hyttlibakken': 2, 'Murstadbakken': 2, 'Heiskneika': 1, 'Eriksensvingen': 1,
          'Wyllerløypa': 3, 'Heimdall': 2, 'Tyr': 2, 'Ull': 2, 'Elgløypa': 0, 'Revenkneika': 0, 'Ekornbakken': 0, 'Knøttesletta': 0,
          'Sørsvingen': 1}   # (Sørsvingen is not in the table: a link on the lower slope, taken as blue)
pistes = []
for e in els:
    t = tag(e)
    if e['type'] == 'way' and t.get('piste:type') == 'downhill' and 'highway' not in t and t.get('name') in GRADES:
        g = geom(e)
        if len(g) >= 2:
            small = GRADES[t['name']] == 0 and t['name'] != 'Tårnbakken'
            pistes.append([t['name'], GRADES[t['name']], 20 if small else 30, [r1(v) for q in g for v in q]])
pistes.sort(key=lambda p: (p[0], p[3][0]))
print('pistes', len(pistes), sorted({p[0] for p in pistes}))

# ---------------- Korketrekkeren ----------------
# (its top part from Frognerseteren has no name in OSM: every sled way between Frognerseteren and Midtstuen)
parts = [geom(e) for e in els if e['type'] == 'way' and tag(e).get('piste:type') == 'sled']
parts = [p for p in parts if len(p) >= 2 and all(-5800 < q[0] < -5100 and -4900 < q[1] < -2700 for q in (p[0], p[-1]))]
key = lambda q: (round(q[0], 1), round(q[1], 1))
# start at the top: the end with the most northern point (-s) that no other part continues
ends = {}
for i, p in enumerate(parts):
    for j, q in ((0, p[0]), (1, p[-1])):
        ends.setdefault(key(q), []).append((i, j))
free = [(k, v[0]) for k, v in ends.items() if len(v) == 1]
FROGNER = local(next(e for e in els if tag(e).get('name') == 'Frognerseteren' and tag(e).get('railway') in ('halt', 'station')))
k0, (i0, j0) = min(free, key=lambda kv: math.dist(kv[0], FROGNER))
line, used, cur = [], set(), (i0, j0)
while cur:
    i, j = cur
    used.add(i)
    p = parts[i] if j == 0 else parts[i][::-1]
    line += p if not line else p[1:]
    nxt = [c for c in ends.get(key(p[-1]), []) if c[0] not in used]
    if not nxt:   # (a small gap between two ways: the nearest free end within 6 m)
        cand = [(math.dist(p[-1], q), (n, jj)) for n, pp in enumerate(parts) if n not in used for jj, q in ((0, pp[0]), (1, pp[-1]))]
        cand = [c for c in cand if c[0] < 40]
        nxt = [min(cand)[1]] if cand else []
    cur = nxt[0] if nxt else None
# The whole run is OSM's route relation "Korketrekkeren" (piste:type=sled): its members in order, from the top at Frognerseteren
# to the bottom at Midtstuen station. Its last three members are Frognerseterveien, the road the run's lower 520 m follows down to
# the station (no sled tags of their own, so the way-by-way chain above stopped 550 m short of the station; issue #304).
rel = next((e for e in els if e['type'] == 'relation' and tag(e).get('type') == 'route' and tag(e).get('piste:type') == 'sled'
            and tag(e).get('name') == 'Korketrekkeren'), None)
if rel:
    mem = [[local(p) for p in m.get('geometry') or [] if p] for m in rel.get('members', []) if m.get('type') == 'way']
    mem = [m for m in mem if len(m) >= 2]
    # the first member's free end is the top (the end nearest Frognerseteren station)
    line = mem[0] if math.dist(mem[0][0], FROGNER) < math.dist(mem[0][-1], FROGNER) else mem[0][::-1]
    for m in mem[1:]:
        m = m if math.dist(line[-1], m[0]) <= math.dist(line[-1], m[-1]) else m[::-1]
        gap = math.dist(line[-1], m[0])
        assert gap < 40, f'Korketrekkeren: a gap of {gap:.0f} m in the route relation'
        line += m[1:] if gap < .5 else m   # (a small gap, e.g. where the run crosses a road: a straight piece)
    used = mem
sled_len = sum(math.dist(line[k], line[k + 1]) for k in range(len(line) - 1))
print('Korketrekkeren: parts', len(parts), 'used', len(used), 'length', round(sled_len), 'top', [round(v) for v in line[0]], 'bottom', [round(v) for v in line[-1]])


def simplify(pts, tol=.6):
    """Douglas-Peucker on a list of (x, s)."""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, ds = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, ds) or 1e-9
    k, dmax = 0, -1
    for i in range(1, len(pts) - 1):
        d = abs((pts[i][0] - a[0]) * ds - (pts[i][1] - a[1]) * dx) / L
        if d > dmax:
            k, dmax = i, d
    if dmax <= tol:
        return [a, b]
    return simplify(pts[:k + 1], tol)[:-1] + simplify(pts[k:], tol)


sled = [r1(v) for q in simplify(line, .4) for v in q]

# ---------------- The lit ski tracks: a graph, and rounds on it ----------------
G = {}   # node -> {node: length}
LIT = set()   # the lit edges (an unlit one costs 2.5 x: the rounds keep to the lit tracks where they can)
pts_of = {}
for wi, e in enumerate(els):
    t = tag(e)
    if e['type'] != 'way' or t.get('piste:type') != 'nordic':
        continue
    g, lit = geom(e), t.get('lit') == 'yes'
    for a, b in zip(g, g[1:]):
        ka, kb = key(a), key(b)
        d = math.dist(a, b)
        if d < 1e-6:
            continue
        G.setdefault(ka, {})[kb] = d
        G.setdefault(kb, {})[ka] = d
        if lit:
            LIT.add((ka, kb))
            LIT.add((kb, ka))
print('lit track nodes', len(G))


def dijkstra(src, cost):
    dist, prev, q = {src: 0}, {}, [(0, src)]
    while q:
        d, u = heapq.heappop(q)
        if d > dist.get(u, 1e18):
            continue
        for v, L in G[u].items():
            nd = d + cost(u, v, L)
            if nd < dist.get(v, 1e18):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(q, (nd, v))
    return dist, prev


def path(prev, src, dst):
    out = [dst]
    while out[-1] != src:
        out.append(prev[out[-1]])
    return out[::-1]


def nearest(pt):
    return min(G, key=lambda k: math.dist(k, pt))


def round_from(start, want, around=None):
    """A closed loop through the node nearest `start`, about `want` m long: out to a far node F by the shortest way, back by the
    shortest way that avoids the first (its edges cost 6 x). around: a point the loop must go round (a lake), or None."""
    S = nearest(start)
    d1, p1 = dijkstra(S, lambda u, v, L: L * (1 if (u, v) in LIT else 2.5))
    best = None
    cands = [n for n, d in d1.items() if want * .28 < d < want * .62]
    cands.sort(key=lambda n: abs(d1[n] - want * .45))
    for F in cands[:160]:
        a = path(p1, S, F)
        used = set(zip(a, a[1:])) | set(zip(a[1:], a))
        d2, p2 = dijkstra(F, lambda u, v, L: L * (6 if (u, v) in used else 1) * (1 if (u, v) in LIT else 2.5))
        if S not in d2:
            continue
        b = path(p2, F, S)
        loop = a + b[1:]
        L = sum(math.dist(loop[k], loop[k + 1]) for k in range(len(loop) - 1))
        shared = sum(math.dist(u, v) for u, v in zip(b, b[1:]) if (u, v) in used)
        wind = 0
        if around:   # the winding number round the point: 1 if the loop goes round it
            for u, v in zip(loop, loop[1:]):
                a0 = math.atan2(u[1] - around[1], u[0] - around[0])
                a1 = math.atan2(v[1] - around[1], v[0] - around[0])
                da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
                wind += da
            if abs(wind) < math.pi:
                continue
        dark = sum(math.dist(u, v) for u, v in zip(loop, loop[1:]) if (u, v) not in LIT)
        score = abs(L - want) + 4 * shared + 1.5 * dark
        if best is None or score < best[0]:
            best = (score, loop, L, shared, dark)
    return best


def osm_point(name_test):
    for e in els:
        if name_test(e):
            if 'lat' in e:
                return local(e)
            g = geom(e)
            if g:
                return (sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g))
    return None


sogn_t = osm_point(lambda e: tag(e).get('name') == 'Sognsvann' and tag(e).get('railway') in ('halt', 'station'))
frogner_t = osm_point(lambda e: tag(e).get('name') == 'Frognerseteren' and tag(e).get('railway') in ('halt', 'station'))
midtstuen_t = osm_point(lambda e: tag(e).get('name') == 'Midtstuen' and tag(e).get('railway') in ('halt', 'station'))
stadium = next(e for e in els if e['type'] == 'way' and e['id'] == 102811101)
st_ring = geom(stadium)[:-1]
st_c = (sum(p[0] for p in st_ring) / len(st_ring), sum(p[1] for p in st_ring) / len(st_ring))
print('Sognsvann T', sogn_t, 'Frognerseteren T', frogner_t, 'Midtstuen T', midtstuen_t, 'stadium', st_c)
print('Korketrekkeren: the bottom is', round(math.dist(line[-1], midtstuen_t)), 'm from Midtstuen station')

rounds = []
# Sognsvann rundt: the lit track round the lake (start at its south end, by the car park and the metro)
lake_c = None
for e in els:
    if tag(e).get('name') == 'Sognsvann' and tag(e).get('natural') == 'water':
        if e['type'] == 'relation':
            ring = [local(p) for m in e.get('members', []) if m.get('role') == 'outer' for p in m.get('geometry') or [] if p]
        else:
            ring = geom(e)
        if ring:
            lake_c = (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))
            south_end = max(ring, key=lambda p: p[1])
print('Sognsvann lake centre', [round(v) for v in lake_c])
for name, start, want, around in (('Frognerseteren – Tryvann', frogner_t, 4000, None), ('Holmenkollen lysløype', st_c, 2600, None), ('Biathlon loop', st_c, 750, None)):
    b = round_from(start, want, around)
    if not b:
        print('no round for', name)
        continue
    _, loop, L, shared, dark = b
    h = len(loop) // 2
    pts = simplify(loop[:h + 1], .5)[:-1] + simplify(loop[h:], .5)
    rounds.append({'name': name, 'km': round(L / 1000, 2), 'p': [r1(v) for q in pts for v in q]})
    print(name, 'length', round(L), 'shared', round(shared), 'unlit', round(dark), 'points', len(pts), 'start', [round(v) for v in pts[0]])

spots = {'frognerseteren': [r1(v) for v in frogner_t], 'midtstuen': [r1(v) for v in midtstuen_t], 'sognsvann': [r1(v) for v in sogn_t]}
out = {'pistes': pistes, 'sled': sled, 'rounds': rounds, 'bia': {'stadium': [r1(v) for q in st_ring for v in q], 'loop': len(rounds) - 1}, 'spots': spots,
       'attribution': 'Map data (c) OpenStreetMap contributors (ODbL 1.0)'}
js = '/* Winter sports in the north (issue #251): made by tools/make-winter-north.py from the OSM downloads in assets/osm/. ' \
     'Map data (c) OpenStreetMap contributors (ODbL 1.0). */\nwindow.WINTER_NORTH = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(os.path.join(ROOT, 'winter-north-data.js'), 'w', encoding='utf-8', newline='\n').write(js)
print('winter-north-data.js', len(js.encode('utf-8')), 'bytes')

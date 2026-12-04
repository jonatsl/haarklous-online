"""The map regions built tile by tile (west-world.js): the west (issue #192) and the parts the owner circled (issue #245).

Each region is fetched (tools/fetch-west.py --region <name>) and made (tools/make-west.py --region <name>) on its own and
written to its own data file. In the game every region's tiles join window.WEST (map-regions.js), so the same code builds
them: a tile is built when the player comes near and dropped again when far.

Boxes are the game's local metres (x east, s south of Haarklous plass 17A). `rects` are the parts of the region (a tile
lattice of 800 m from `lattice` is cut to them and round everything that is already on the map); `box` is their outline.
"""

REGIONS = {
    # The west of Oslo (issue #192): St. Hanshaugen to Jar and Bekkestua.
    'west': {'rects': [(-11200, -1200, -800, 4400)], 'lattice': (-11200, -1200),
             'osm': 'west-osm.json.gz', 'dtm': 'west-dtm-4m', 'out': 'west-data.js', 'var': 'WEST', 'cache': 'haarklous-west-chunks'},
    # The north and the north-west (issue #245, areas 1 and 2): Eiksmarka, Voksen, Bogstad, Sørkedalen's mouth, Tryvann,
    # Frognerseteren, Vettakollen, Sognsvann, Kringsjå, Korsvoll, Nordberg, Tåsen, the first lit ski tracks of Nordmarka and the
    # south of Maridalsvannet (round the Holmenkollen and Grefsenkollen patches); the third part is the foot of Tryvann's winter park.
    'north': {'rects': [(-11200, -6400, -800, -1200), (-800, -4800, 2304, -3504), (-8800, -7200, -4800, -6400)], 'lattice': (-11200, -7200),
              'osm': 'north-osm.json.gz', 'dtm': 'north-dtm-4m', 'out': 'north-data.js', 'var': 'NORTH', 'cache': 'haarklous-north-chunks', 'chunk': 950, 'atlas_m': [4, 3.125, 3.125],
              'ski': (-8800, -7200, -800, -2400),
              'fetch_boxes': [(-11232, -6432, 2336, -1168), (-8832, -7232, -4768, -6368)]},   # (fetched in two goes: the first box, then the third part)   # (the ski tracks and lifts are fetched over this part: Tryvann to Sognsvann)
    # The east (issue #245, area 3): Lillomarka's edge, Årvoll, Linderud, Veitvet, Bjerke, Økern, Alnabru, Hovin, Helsfyr,
    # Bryn, Teisen, Østensjø, Manglerud, Ryen, Ekeberg and the shore below it.
    'east': {'rects': [(2304, -4000, 5504, 1648), (1792, 1648, 5504, 4000), (-1600, 4000, 5504, 5600)], 'lattice': (-96, -4000),
             'osm': 'east-osm.json.gz', 'dtm': 'east-dtm-4m', 'out': 'east-data.js', 'var': 'EAST', 'cache': 'haarklous-east-chunks', 'chunk': 950, 'atlas_m': [3.125, 3.125, 3.125]},
    # The fjord (issue #245, part 3): south of the west's edge (s 4400): the south of Fornebu with the old airport's runway
    # (Nansenparken), Snarøya, and the south tip of Bygdøy with Huk. (The west's own empty pieces along the fjord, Fornebu's
    # north and Bygdøy, are filled in west-data.js itself: tools/fetch-west.py --missing-only.)
    # Its tiles of open sea are kept (keep_sea), so the big map and the near water have no holes between Fornebu and Huk.
    # The last two parts are the west's two open-sea tiles that the west leaves out (83 off Fornebu's east side, 87 off
    # Bygdøynes): plain sea here, so the big map and the water have no hole; heights from the west's model (dtm_more).
    'fjord': {'rects': [(-11200, 4400, -7200, 7600), (-7200, 4400, -4800, 5200), (-7200, 3600, -6400, 4400), (-4000, 3600, -3200, 4400)],
              'lattice': (-11200, 4400), 'keep_sea': True, 'dtm_more': ['west-dtm-4m'],
              'fetch_boxes': [(-11232, 4368, -4768, 7632), (-7232, 3568, -6368, 4432), (-4032, 3568, -3168, 4432)],   # (the first box as fetched on 4 Dec, then the two sea tiles)
              'osm': 'fjord-osm.json.gz', 'dtm': 'fjord-dtm-4m', 'out': 'fjord-data.js', 'var': 'FJORD', 'cache': 'haarklous-fjord-chunks', 'chunk': 950, 'atlas_m': [3.125, 3.125, 3.125, 3.125]},
}
ORDER = ['west', 'north', 'east', 'fjord']   # the order their tiles join WEST (a tile's number never moves)


def region(name):
    r = dict(REGIONS[name])
    r['name'] = name
    xs = [v for q in r['rects'] for v in (q[0], q[2])]
    ss = [v for q in r['rects'] for v in (q[1], q[3])]
    r['box'] = (min(xs), min(ss), max(xs), max(ss))
    return r


def arg_region(argv):
    """--region <name> (default west)."""
    if '--region' in argv:
        return region(argv[argv.index('--region') + 1])
    return region('west')

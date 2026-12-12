"""
Sundown Trail: the Temple of the Quiet Rain's roof tiles, baked in Blender (5.x) (Part 26c).

  temple_tile   grey glazed tube tiles: rows of round cover tiles over wide concave pan tiles, each course lapping
                the one below, a little sheen on the glaze, moss and lichen in the pans (tinted green for the pagoda
                and the pavilion in the game)

Baked like the castle set (castle_materials.py → building_materials.py → the Part 18g node kit), 2048 px, tiling.
Metres per repeat in TEMPLE_MATS here and in src/data/bakedMaterials.js TEMPLE_MATERIALS (the node tests compare them).

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/temple_materials.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["bake_temple"]()
"""
import os

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/temple_materials.py"))
_c = {'__name__': 'sd_castle_materials', '__file__': os.path.join(_HERE, 'castle_materials.py')}
exec(open(_c['__file__'], encoding='utf-8').read(), _c)
MATS, bake_material, cleanup, _spots, TAU = _c['MATS'], _c['bake_material'], _c['cleanup'], _c['_spots'], _c['TAU']
SIZE = 2048


def temple_tile(g):
    cols, rows = 8, 10                                                                      # 0.25 m columns, 0.2 m courses on a 2 m tile
    cu = g.mul(g.u, float(cols)); ci = g.m('FLOOR', cu); fu = g.sub(cu, ci)
    rv = g.mul(g.v, float(rows)); r = g.m('FLOOR', rv); fv = g.sub(rv, r)
    ad = g.m('ABSOLUTE', g.sub(fu, 0.5))                                                    # 0 on a cover's crown, 0.5 mid-pan
    cover = g.mapr(ad, 0.2, 0.17)                                                           # the round cover tile
    crown = g.m('SQRT', g.m('MAXIMUM', g.sub(1.0, g.mul(g.mul(ad, 5.3), g.mul(ad, 5.3))), 0.0))   # its half-round profile
    hollow = g.m('POWER', g.mapr(ad, 0.2, 0.5), 0.75)                                       # 0 at a cover's foot, 1 down the pan's middle
    colkey = g.add(ci, g.mul(g.m('FLOOR', g.mul(r, 0.34)), 31.0))                           # a column of tiles, renewed every few courses
    rnd, rnd2 = g.white(colkey, 2001), g.white(g.add(colkey, g.mul(r, 7.0)), 2002)
    butt = g.mapr(fv, 0.12, 0.0)
    glaze = g.add(g.mul(g.noise(14, 4, 0.6, seed=2003), 0.5), g.mul(g.noise(3, 3, 0.55, seed=2004), 0.5))
    col = g.ramp(g.add(g.mul(rnd, 0.3), g.mul(glaze, 0.55), g.mul(rnd2, 0.15)),
                 [(0.25, '#30353a'), (0.4, '#3d4348'), (0.52, '#4a5157'), (0.64, '#576067'), (0.78, '#687179')])
    col = g.mix(g.mul(g.mul(cover, crown), 0.4), col, '#808a92')                            # light on the covers' crowns
    col = g.mix(g.mul(g.sub(1.0, cover), g.mul(g.sub(1.0, hollow), 0.45)), col, '#1c2024')  # shade where a pan meets a cover
    moss = g.mul(g.mapr(g.noise(2.0, 5, 0.6, seed=2005), 0.55, 0.66), g.add(g.mul(g.mul(g.sub(1.0, cover), hollow), 0.7), g.mul(butt, 0.3)))
    col = g.mix(g.mul(moss, 0.75), col, '#475536')
    lichen = _spots(g, 24, 2006, 0.1, 0.17, 3, 0.57, 0.64)
    col = g.mix(g.mul(lichen, 0.45), col, '#a9ab8e')
    col = g.mix(g.mul(butt, 0.6), col, '#15181b')
    rough = g.add(0.4, g.mul(moss, 0.42), g.mul(lichen, 0.15), g.mul(glaze, 0.08))          # glazed: a soft sheen
    height = g.add(g.mul(cover, g.add(0.55, g.mul(crown, 0.6))), g.mul(g.sub(1.0, cover), g.sub(0.45, g.mul(hollow, 0.35))), g.mul(g.sub(1.0, fv), 0.4), g.mul(glaze, 0.04))
    return dict(color=col, rough=rough, metal=0.0, height=height)


TEMPLE_MATS = {
    # name: (recipe, tile metres, height depth, cavity gain, cavity albedo, cavity radius)
    'temple_tile': (temple_tile, 2.0, 0.009, 1.6, 0.45, 0.006),
}
MATS.update(TEMPLE_MATS)


def bake_temple(size=SIZE):
    return [bake_material(n, size) for n in TEMPLE_MATS]

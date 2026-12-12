"""
Sundown Trail: the castle town's materials, baked in Blender (5.x) (Part 26b).

Falkenrath's walls, roofs and streets, baked the same way as the Part 21 building set (building_materials.py, which
borrows the Part 18g node kit: a procedural Cycles material on a flat 4D torus so every bake tiles; colour, roughness,
metalness and height through an emission shader; numpy for the normal map and a cavity term), at 2048 px:
  slate_roof    blue-grey Welsh slates in staggered courses, split edges, a few purple ones, lichen and moss in the
                shade under each course (the castle's cone roofs, the keep, the hall and the slate-roofed houses)
  clay_tile     terracotta pan tiles, each course a row of half-round pans, burnt and pale ones, moss in the gutters
  castle_stone  courses of rough pitch-faced granite blocks, each block bulging, lichen spots, rain streaks, moss low down
  cobble        rounded granite setts bedded in grit, worn smooth on top, dirt and moss in the joints (streets, the square)
Metres per repeat are in CASTLE_MATS (and src/data/bakedMaterials.js CASTLE_MATERIALS; the node tests compare them).

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/castle_materials.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["bake_castle"]()                  # all four
    ns["bake_material"]("slate_roof")    # one
"""
import os

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/castle_materials.py"))
_b = {'__name__': 'sd_building_materials', '__file__': os.path.join(_HERE, 'building_materials.py')}
exec(open(_b['__file__'], encoding='utf-8').read(), _b)
MATS, bake_material, cleanup, _blocks = _b['MATS'], _b['bake_material'], _b['cleanup'], _b['_blocks']
_streaks, _spots, TAU = _b['_streaks'], _b['_spots'], _b['TAU']
SIZE = 2048


def _courses(g, rows, per, seed, jitter=0.12):
    """Staggered courses (roof slates, tiles): row index, fraction up the row, column key and fraction across."""
    rv = g.mul(g.v, float(rows)); r = g.m('FLOOR', rv); fv = g.sub(rv, r)
    off = g.add(g.mul(g.m('MODULO', r, 2.0), 0.5), g.mul(g.white(r, seed), jitter))
    su = g.add(g.mul(g.u, float(per)), off); idx = g.m('FLOOR', su); fu = g.sub(su, idx)
    key = g.add(g.m('MODULO', idx, float(per)), g.mul(r, 37.0))
    return r, fv, key, fu


def slate_roof(g):
    r, fv, key, fu = _courses(g, 12, 7, 1601)
    rnd, rnd2, rnd3 = g.white(key, 1602), g.white(key, 1603), g.white(key, 1608)
    slit = g.mapr(g.m('MINIMUM', fu, g.sub(1.0, fu)), 0.028, 0.008)                       # the gap between slates
    butt = g.mapr(fv, 0.07, 0.0)                                                           # shadow under the course above
    chip = g.mul(g.mul(g.mapr(g.m('MINIMUM', fu, g.sub(1.0, fu)), 0.12, 0.0), g.mapr(fv, 0.18, 0.0)), g.mapr(rnd3, 0.55, 0.75))  # clipped corners
    cleave = g.noise(36, 3, 0.6, seed=1604, ru=1.0, rv=0.22)                              # the layered cleavage of split slate
    tone = g.add(g.mul(rnd, 0.6), g.mul(g.noise(4, 4, 0.55, seed=1605), 0.4))
    col = g.ramp(g.add(g.mul(tone, 0.75), g.mul(cleave, 0.25)),
                 [(0.28, '#2c3541'), (0.4, '#3a4552'), (0.52, '#485563'), (0.62, '#566574'), (0.74, '#687888')])
    purple = g.mapr(rnd2, 0.82, 0.9)                                                       # a few purple Welsh slates
    col = g.mix(g.mul(purple, 0.65), col, '#4b4254')
    lichen = _spots(g, 26, 1606, 0.1, 0.18, 3, 0.56, 0.64)
    col = g.mix(g.mul(lichen, 0.55), col, '#a8a98a')
    moss = g.mul(g.mapr(g.noise(2.0, 5, 0.6, seed=1607), 0.6, 0.7), g.add(0.3, g.mul(butt, 0.7)))
    col = g.mix(g.mul(moss, 0.7), col, '#4b5833')
    col = g.mix(g.add(g.mul(slit, 0.9), g.mul(butt, 0.65), g.mul(chip, 0.8)), col, '#11151a')
    rough = g.add(0.6, g.mul(cleave, 0.12), g.mul(moss, 0.22), g.mul(lichen, 0.1))      # slate keeps a dull sheen
    height = g.add(g.mul(g.sub(1.0, fv), 0.9), g.mul(cleave, 0.14), g.mul(slit, -1.1), g.mul(chip, -0.8), g.mul(rnd, 0.22))
    return dict(color=col, rough=rough, metal=0.0, height=height)


def clay_tile(g):
    r, fv, key, fu = _courses(g, 9, 6, 1701, 0.0)
    rnd, rnd2 = g.white(key, 1702), g.white(key, 1703)
    pan = g.m('SINE', g.mul(fu, TAU * 0.5))                                                 # each tile a half-round pan
    gutter = g.mapr(pan, 0.25, 0.0)
    butt = g.mapr(fv, 0.09, 0.0)
    fire = g.add(g.mul(g.noise(18, 4, 0.6, seed=1704), 0.5), g.mul(g.noise(5, 3, 0.55, seed=1705), 0.5))
    col = g.ramp(g.add(g.mul(rnd, 0.32), g.mul(fire, 0.68)),
                 [(0.25, '#6a2e1a'), (0.38, '#84391f'), (0.5, '#9c4a28'), (0.62, '#b25c33'), (0.76, '#c4703f')])
    burnt = g.mapr(rnd2, 0.84, 0.93)
    col = g.mix(g.mul(burnt, 0.7), col, '#4a2416')
    pale = g.mul(g.mapr(rnd2, 0.04, 0.0), 0.5)
    col = g.mix(pale, col, '#d49a6c')
    moss = g.mul(g.mapr(g.noise(2.2, 5, 0.6, seed=1706), 0.58, 0.68), g.add(g.mul(gutter, 0.6), g.mul(butt, 0.4)))
    col = g.mix(g.mul(moss, 0.75), col, '#56602f')
    lichen = _spots(g, 22, 1707, 0.1, 0.17, 3, 0.57, 0.64)
    col = g.mix(g.mul(lichen, 0.5), col, '#c7bf8c')
    col = g.mix(g.add(g.mul(butt, 0.6), g.mul(gutter, 0.35), g.mul(g.sub(1.0, pan), 0.3)), col, '#2a140c')   # each pan in shade toward its edges
    rough = g.add(0.78, g.mul(moss, 0.15), g.mul(fire, 0.05))
    height = g.add(g.mul(pan, 1.1), g.mul(g.sub(1.0, fv), 0.6), g.mul(fire, 0.08), g.mul(moss, 0.1))
    return dict(color=col, rough=rough, metal=0.0, height=height)


def castle_stone(g):
    key, fu, fv, joint = _blocks(g, 5, 3, 1801, 0.05, 0.5, 0.35)
    rnd, rnd2 = g.white(key, 1802), g.white(key, 1803)
    bulge = g.m('POWER', g.m('MAXIMUM', g.mul(g.m('SINE', g.mul(fu, TAU * 0.5)), g.m('SINE', g.mul(fv, TAU * 0.5))), 0.0), 0.5)  # pitch-faced
    pits = g.noise(22, 5, 0.65, seed=1804)
    grain = g.add(g.mul(g.noise(60, 3, 0.6, seed=1805), 0.4), g.mul(g.noise(8, 4, 0.55, seed=1806), 0.6))
    col = g.ramp(g.add(g.mul(rnd, 0.5), g.mul(grain, 0.5)),
                 [(0.22, '#4f4b46'), (0.36, '#635e58'), (0.5, '#77726a'), (0.63, '#8b857c'), (0.78, '#a19b91')])
    warm = g.mapr(rnd2, 0.7, 0.85)                                                         # some blocks from a warmer bed
    col = g.mix(g.mul(warm, 0.5), col, '#8c7c68')
    feld = _spots(g, 140, 1807, 0.06, 0.1, 6, 0.4, 0.6)                                     # feldspar speckle
    col = g.mix(g.mul(feld, 0.35), col, '#c9c3b8')
    lichen = _spots(g, 14, 1808, 0.1, 0.2, 2.2, 0.55, 0.62)
    col = g.mix(g.mul(lichen, 0.6), col, '#b3b07c')
    white_l = _spots(g, 20, 1809, 0.06, 0.12, 2.6, 0.58, 0.64)
    col = g.mix(g.mul(white_l, 0.5), col, '#d2d0c6')
    rain = g.mul(_streaks(g, 2.5, 1810, 0.56, 0.68), 0.3)
    col = g.mix(rain, col, '#47433d')
    moss = g.mul(g.mapr(g.v, 0.35, 0.0), g.mapr(g.noise(3, 5, 0.6, seed=1811), 0.5, 0.6))
    col = g.mix(g.mul(moss, 0.6), col, '#4e5a32')
    mcol = g.ramp(g.noise(30, 3, 0.6, seed=1812), [(0.4, '#6c675e'), (0.6, '#857f74')])
    col = g.mix(joint, col, mcol)
    col = g.mix(g.mul(g.mul(g.mapr(bulge, 0.3, 0.0), g.sub(1.0, joint)), 0.35), col, '#3e3a35')  # the arrises in shade
    rough = g.add(0.9, g.mul(pits, 0.05))
    height = g.add(g.mul(g.sub(1.0, joint), 0.6), g.mul(bulge, 0.9), g.mul(pits, 0.3), g.mul(grain, 0.1), g.mul(rnd, 0.15))
    return dict(color=col, rough=rough, metal=0.0, height=height)


def cobble(g):
    k = 1.65                                                                                # about ten setts across a 2 m tile (the torus is 2 pi round)
    f1 = g.voronoi(k, seed=1901)                                                            # distance to the stone's middle
    edge = g.voronoi(k, feature='DISTANCE_TO_EDGE', seed=1901)
    cell = g.voronoi(k, seed=1901, out='Color')                                             # one random value per stone
    joint = g.mapr(edge, 0.09, 0.03)
    dome = g.mapr(f1, 0.6, 0.0)
    wear = g.noise(30, 3, 0.6, seed=1902)
    col = g.ramp(g.add(g.mul(cell, 0.6), g.mul(wear, 0.4)),
                 [(0.25, '#4f4a44'), (0.38, '#625c54'), (0.5, '#766e64'), (0.62, '#898075'), (0.75, '#9d9488')])
    polish = g.mul(g.mapr(dome, 0.55, 0.9), 0.35)                                           # worn smooth and pale on top
    col = g.mix(polish, col, '#a59d92')
    dirt = g.ramp(g.noise(12, 3, 0.6, seed=1903), [(0.4, '#3a3026'), (0.6, '#4e4232')])
    moss = g.mul(g.mapr(g.noise(2.5, 4, 0.6, seed=1904), 0.55, 0.65), joint)
    col = g.mix(joint, col, dirt)
    col = g.mix(g.mul(moss, 0.8), col, '#46522c')
    puddle = g.mul(g.mapr(g.noise(1.4, 4, 0.55, seed=1905), 0.62, 0.7), 0.6)
    rough = g.add(g.mul(g.sub(1.0, polish), 0.85), g.mul(polish, 0.5), g.mul(puddle, -0.35), g.mul(joint, 0.08))
    height = g.add(g.mul(dome, 0.9), g.mul(g.sub(1.0, joint), 0.5), g.mul(wear, 0.1))
    return dict(color=col, rough=rough, metal=0.0, height=height)


CASTLE_MATS = {
    # name: (recipe, tile metres, height depth, cavity gain, cavity albedo, cavity radius)
    'slate_roof': (slate_roof, 2.0, 0.006, 1.5, 0.4, 0.005),
    'clay_tile': (clay_tile, 2.0, 0.008, 1.5, 0.4, 0.006),
    'castle_stone': (castle_stone, 2.4, 0.012, 1.7, 0.5, 0.008),
    'cobble': (cobble, 2.0, 0.01, 1.6, 0.5, 0.006),
}
MATS.update(CASTLE_MATS)


def bake_castle(size=SIZE, names=None):
    return [bake_material(n, size) for n in (names or CASTLE_MATS)]

"""
Sundown Trail: building materials baked in Blender (5.x) (Part 21).

The town kit's walls, roofs and floors as real Cycles materials, baked the same way as the Part 18g steam-era set
(vehicle_materials.py: a procedural material on a flat 4D torus so every bake tiles, colour / roughness / metalness /
height through an emission shader, numpy for the normal map and a cavity term), at 2048 px so a wall seen from a
porch still shows its grain, nails, peeling paint and mortar:
  siding        clapboard laps in white paint, chalky and peeling to grey wood, nails rusting down; the albedo's alpha is
                where the paint is, so the game tints one set into every paint colour (white, blue, green, ochre, red, teal)
  shingles      cedar shakes in staggered rows, weathered silver with moss in the shade
  tin_roof      corrugated galvanised sheet, rust blooming round the nails and running down the ribs
  trim_paint    dark-painted trim boards (cornices, corner posts, window frames)
  brick_red     running-bond brick, recessed mortar, soot and efflorescence
  adobe         mud plaster with straw, hand-smoothed, cracked, worn back to the adobe bricks near the ground
  stone_ashlar  dressed sandstone blocks with chisel marks (the courthouse, the bank's foundation)
  wallpaper     faded damask paper with seams and a water stain along the bottom (interiors)
  plaster       whitewash over lime plaster, trowel marks, soot near the ceiling (interiors)
  floorboards   oiled pine floorboards, worn pale along the paths people walk, nails (interiors)
Each covers the same metres per repeat as the painted tile it replaces (src/data/bakedMaterials.js TOWN_BAKED), so
every existing UV stays right.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/building_materials.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["bake_buildings"]()               # all of them (about 10 s each at 2048 px on a GPU)
    ns["bake_material"]("siding_red")    # one
"""
import os

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/building_materials.py"))
_v = {'__name__': 'sd_vehicle_materials', '__file__': os.path.join(_HERE, 'vehicle_materials.py')}
exec(open(_v['__file__'], encoding='utf-8').read(), _v)
V, MATS, bake_material, cleanup = _v['V'], _v['MATS'], _v['bake_material'], _v['cleanup']
_boards, _streaks, _spots = _v['_boards'], _v['_streaks'], _v['_spots']
TAU = _v['TAU']
SIZE = 2048


def _swap(g):
    """Turns the tile a quarter: boards that ran up the wall now run along it (and the grain with them)."""
    g.u, g.v = g.v, g.u
    g.ca, g.sa, g.cb, g.sb = g.cb, g.sb, g.ca, g.sa


# ------------------------------------------------------------------ clapboard siding
def _clapboard(g, P, seed):
    _swap(g)
    out = _boards(g, P, seed)
    out['mask'] = out.pop('painted', None)
    n = P['boards']; bu = g.mul(g.u, float(n)); fr = g.sub(bu, g.m('FLOOR', bu))
    lap = g.mul(g.sub(1.0, fr), P.get('lap', 1.6))                       # each lap is thickest at its lower edge
    shadow = g.mapr(fr, P.get('butt', 0.06), 0.0)                         # the butt edge faces down, in shadow
    tuck = g.mul(g.mapr(fr, 0.7, 1.0), P.get('tuck', 0.0))               # the thin top of each board, tucked under the lap above
    _swap(g)
    out['height'] = g.add(out['height'], lap)
    out['color'] = g.mix(g.mul(shadow, 0.6), out['color'], '#1e1610')
    out['color'] = g.mix(tuck, out['color'], '#2a221a')
    return out

def _siding(paint, chalk, seed, peel=0.6):
    def recipe(g):
        return _clapboard(g, dict(boards=8, tile=1.6, gap=0.02, lines=6, wood=[(0.36, '#5e564c'), (0.46, '#776d61'), (0.55, '#8c8275'), (0.64, '#9e9487')],
                                  late='#40392f', silverCol='#9b968c', silver=0.45, knot='#2e2822', streakCol='#3a3026', gapCol='#1c1510', streak=0.18,
                                  paint=paint, chalkCol=chalk, chalk=0.45, peelAt=peel, paintGloss=0.6, nailsAt=(0.5,), rustRun=0.35, knotScale=9,
                                  lap=3.5, butt=0.08, tuck=0.28), seed)   # laps about 14 mm thick at the butt, a clear shadow line under each
    return recipe

siding = _siding([(0.42, '#cfc9bc'), (0.48, '#dcd7cc'), (0.53, '#e4e0d6'), (0.6, '#eeebe4')], '#f4f2ec', 701, 0.6)


# ------------------------------------------------------------------ roofs
def shingles(g):
    rows, per = 10, 8
    rv = g.mul(g.v, float(rows)); r = g.m('FLOOR', rv); fv = g.sub(rv, r)
    off = g.mul(g.white(r, 801), 0.6)
    su = g.add(g.mul(g.u, float(per)), off); idx = g.m('FLOOR', su); fu = g.sub(su, idx)
    key = g.add(idx, g.mul(r, 37.0))
    rnd, rnd2 = g.white(key, 802), g.white(key, 803)
    slit = g.mapr(g.m('MINIMUM', fu, g.sub(1.0, fu)), 0.035, 0.012)                       # the gap between shakes
    butt = g.mapr(fv, 0.05, 0.0)                                                          # shadow under the row above
    split = g.mul(g.mapr(g.noise(60, 2, 0.5, seed=804, ru=0.06, rv=1.0), 0.6, 0.64), g.mapr(rnd2, 0.6, 0.7))  # splits along the grain
    grain = g.noise(45, 3, 0.6, seed=805, ru=0.08, rv=1.0)
    tone = g.add(g.mul(rnd, 0.55), g.mul(g.noise(3, 4, 0.55, seed=806), 0.45))
    col = g.ramp(g.add(g.mul(tone, 0.7), g.mul(grain, 0.3)), [(0.3, '#4c4239'), (0.42, '#62564a'), (0.52, '#776a5c'), (0.62, '#8c8070'), (0.72, '#a09587')])
    moss = g.mul(g.mapr(g.noise(2.2, 5, 0.6, seed=807), 0.55, 0.66), g.add(0.4, g.mul(butt, 0.6)))
    col = g.mix(moss, col, '#4f5a33')
    lichen = _spots(g, 30, 808, 0.12, 0.2, 3, 0.55, 0.62)
    col = g.mix(g.mul(lichen, 0.6), col, '#9fa184')
    col = g.mix(g.mul(split, 0.8), col, '#241c15')
    col = g.mix(g.add(g.mul(slit, 0.9), g.mul(butt, 0.6)), col, '#16110c')
    rough = g.add(0.88, g.mul(moss, 0.08), g.mul(grain, 0.05))
    height = g.add(g.mul(g.sub(1.0, fv), 1.4), g.mul(grain, 0.25), g.mul(split, -0.5), g.mul(slit, -1.2), g.mul(moss, 0.15), g.mul(rnd, 0.3))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def tin_roof(g):
    ribs = 16
    cor = g.add(g.mul(g.m('SINE', g.mul(g.u, TAU * ribs)), 0.5), 0.5)                      # corrugation
    base = g.ramp(g.add(g.mul(g.noise(3, 4, 0.55, seed=901), 0.6), g.mul(g.noise(25, 3, 0.6, seed=902), 0.4)),
                  [(0.35, '#5f5d59'), (0.48, '#77746e'), (0.6, '#8d8a83'), (0.72, '#a19e96')])
    spangle = g.mul(g.mapr(g.voronoi(55, seed=903), 0.1, 0.0), 0.25)                       # galvanising spangle
    rust = g.mapr(g.noise(2.4, 6, 0.65, seed=904), 0.55, 0.64)
    runs = g.mul(_streaks(g, 8, 905, 0.53, 0.66), g.mapr(cor, 0.4, 0.1))                    # rust runs down the troughs
    nail_v = g.add(g.mul(g.m('SINE', g.mul(g.v, TAU * 3)), 0.5), 0.5)
    nails = g.mul(_spots(g, 40, 906, 0.06, 0.1, 2, 0.4, 0.45), g.mapr(cor, 0.75, 0.95))
    bloom = g.mul(g.mapr(g.voronoi(40, seed=906), 0.22, 0.08), g.mapr(cor, 0.6, 0.9))
    rr = g.m('MAXIMUM', rust, g.m('MAXIMUM', g.mul(runs, 0.8), g.mul(bloom, 0.7)))
    col = g.mix(spangle, base, '#b8b6ae')
    rcol = g.ramp(g.noise(12, 4, 0.6, seed=907), [(0.35, '#5a2c16'), (0.5, '#7e3e1c'), (0.62, '#9a5426'), (0.75, '#b06a34')])
    col = g.mix(rr, col, rcol)
    col = g.mix(g.mul(nails, 0.9), col, '#2a2420')
    rough = g.add(0.42, g.mul(rr, 0.48), g.mul(spangle, 0.1))
    metal = g.mul(g.sub(1.0, rr), 0.75)
    height = g.add(g.mul(cor, 2.2), g.mul(rr, 0.12), g.mul(g.noise(30, 3, 0.6, seed=908), 0.05), g.mul(nails, 0.2), g.mul(nail_v, 0.0))
    return dict(color=col, rough=rough, metal=metal, height=height)

def trim_white(g):
    """Part 21b: the trim baked in white paint, its albedo's alpha marking the paint, so the game tints it into any
    trim colour (white, cream, green, red, black, brown) the way it tints the siding."""
    # one board per tile and hairline joints: on casings, posts and brackets a dark board gap would read as a crack
    out = _boards(g, dict(boards=1, tile=0.8, gap=0.0015, lines=6, wood=[(0.38, '#4a4036'), (0.5, '#5e544a'), (0.62, '#72685c')],
                          late='#2e2822', silverCol='#7c766c', silver=0.3, knot='#241e18', streakCol='#4a4036', gapCol='#7d776b', streak=0.1,
                          paint=[(0.42, '#d4cec2'), (0.48, '#e0dbd0'), (0.53, '#e8e4da'), (0.6, '#f0ede6')], chalkCol='#f5f2eb', chalk=0.35,
                          peelAt=0.74, paintGloss=0.5, nailsAt=(0.5,), rustRun=0.0, knotScale=8), 763)
    out['mask'] = out.pop('painted', None)
    return out


def trim_paint(g):
    return _boards(g, dict(boards=2, tile=0.8, gap=0.03, lines=6, wood=[(0.38, '#4a4036'), (0.5, '#5e544a'), (0.62, '#72685c')],
                           late='#2e2822', silverCol='#7c766c', silver=0.3, knot='#241e18', streakCol='#241a12', gapCol='#140e0a',
                           paint=[(0.42, '#33281f'), (0.48, '#3e3026'), (0.53, '#46372b'), (0.6, '#524033')], chalkCol='#6a5a4a', chalk=0.4,
                           peelAt=0.63, paintGloss=0.5, nailsAt=(0.5,), rustRun=0.25, knotScale=8), 761)


# ------------------------------------------------------------------ masonry
def _blocks(g, rows, per, seed, joint, stagger=0.5, jitter=0.0):
    """Courses of blocks: (block key, fraction across and up the block, joint mask 1 in the mortar)."""
    rv = g.mul(g.v, float(rows)); r = g.m('FLOOR', rv); fv = g.sub(rv, r)
    off = g.add(g.mul(g.m('MODULO', r, 2.0), stagger), g.mul(g.white(r, seed), jitter))
    su = g.add(g.mul(g.u, float(per)), off); idx = g.m('FLOOR', su); fu = g.sub(su, idx)
    key = g.add(g.m('MODULO', idx, float(per)), g.mul(r, 31.0))
    ju = g.mapr(g.m('MINIMUM', fu, g.sub(1.0, fu)), joint * per / rows, joint * per / rows * 0.4)  # the same width as the bed joints
    jv = g.mapr(g.m('MINIMUM', fv, g.sub(1.0, fv)), joint, joint * 0.4)
    return key, fu, fv, g.m('MAXIMUM', ju, jv)

def brick_red(g):
    key, fu, fv, mortar = _blocks(g, 16, 8, 1001, 0.09)
    rnd, rnd2 = g.white(key, 1002), g.white(key, 1003)
    face = g.add(g.mul(g.noise(40, 4, 0.6, seed=1004), 0.6), g.mul(g.noise(9, 3, 0.55, seed=1005), 0.4))
    col = g.ramp(g.add(g.mul(rnd, 0.6), g.mul(face, 0.4)), [(0.25, '#5a2a1c'), (0.4, '#7a3a26'), (0.52, '#8e4a32'), (0.64, '#a35a3c'), (0.78, '#b46e4e')])
    burnt = g.mapr(rnd2, 0.85, 0.92)                                                       # a few over-fired dark bricks
    col = g.mix(g.mul(burnt, 0.7), col, '#3a2018')
    effl = g.mul(g.mapr(g.noise(2.5, 5, 0.6, seed=1006), 0.58, 0.68), _streaks(g, 6, 1007, 0.5, 0.62))
    col = g.mix(g.mul(effl, 0.5), col, '#d8d2c4')
    soot = g.mul(_streaks(g, 5, 1008, 0.55, 0.66), 0.5)
    col = g.mix(soot, col, '#2a2420')
    mcol = g.ramp(g.noise(30, 3, 0.6, seed=1009), [(0.4, '#8e877a'), (0.6, '#aaa293')])
    col = g.mix(mortar, col, mcol)
    chip = g.mul(_spots(g, 26, 1010, 0.1, 0.16, 4, 0.5, 0.58), g.sub(1.0, mortar))
    col = g.mix(g.mul(chip, 0.5), col, '#6a3a28')
    rough = g.add(0.86, g.mul(mortar, 0.08), g.mul(face, 0.04))
    height = g.add(g.mul(g.sub(1.0, mortar), 1.0), g.mul(face, 0.18), g.mul(chip, -0.3), g.mul(rnd, 0.08))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def stone_ashlar(g):
    key, fu, fv, joint = _blocks(g, 6, 3, 1101, 0.035, 0.5, 0.35)
    rnd, rnd2 = g.white(key, 1102), g.white(key, 1103)
    chisel = g.noise(70, 3, 0.6, seed=1104, ru=0.12, rv=1.0)                                # tooled lines
    grain = g.add(g.mul(g.noise(14, 5, 0.6, seed=1105), 0.6), g.mul(g.noise(3, 4, 0.55, seed=1106), 0.4))
    col = g.ramp(g.add(g.mul(rnd, 0.45), g.mul(grain, 0.55)), [(0.3, '#7a6a58'), (0.42, '#8e7c68'), (0.52, '#a08d77'), (0.62, '#b29f88'), (0.74, '#c4b29a')])
    bed = g.mul(g.mapr(g.add(g.mul(g.m('SINE', g.add(g.mul(g.v, TAU * 14), g.mul(g.noise(2, 3, 0.5, seed=1107), 6))), 0.5), 0.5), 0.75, 0.95), 0.4)
    col = g.mix(bed, col, '#86705a')                                                       # sandstone bedding lines
    weather = g.mul(_streaks(g, 4, 1108, 0.54, 0.66), 0.5)
    col = g.mix(weather, col, '#5a5046')
    lichen = _spots(g, 18, 1109, 0.1, 0.18, 2.5, 0.56, 0.62)
    col = g.mix(g.mul(lichen, 0.5), col, '#9a9a7c')
    edge = g.mul(g.mapr(g.m('MINIMUM', g.m('MINIMUM', fu, g.sub(1.0, fu)), g.m('MINIMUM', fv, g.sub(1.0, fv))), 0.08, 0.0), g.sub(1.0, joint))  # rounded arrises
    col = g.mix(joint, col, '#5e564c')
    rough = g.add(0.9, g.mul(chisel, 0.05))
    height = g.add(g.mul(g.sub(1.0, joint), 1.0), g.mul(chisel, 0.12), g.mul(grain, 0.25), g.mul(edge, -0.35), g.mul(rnd2, 0.15))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def adobe(g):
    smooth = g.add(g.mul(g.noise(1.6, 5, 0.55, seed=1201), 0.6), g.mul(g.noise(6, 4, 0.55, seed=1202), 0.4))   # hand-smoothed undulation
    col = g.ramp(g.add(g.mul(smooth, 0.7), g.mul(g.noise(40, 3, 0.6, seed=1203), 0.3)),
                 [(0.3, '#a5835e'), (0.44, '#b8956c'), (0.54, '#c4a27c'), (0.64, '#d0b08a'), (0.76, '#dcc09c')])
    straw = g.mul(g.mapr(g.noise(80, 2, 0.5, seed=1204, ru=1.0, rv=0.12), 0.7, 0.76), g.mapr(g.noise(9, 2, 0.5, seed=1205), 0.45, 0.55))
    col = g.mix(g.mul(straw, 0.7), col, '#d8c088')
    # worn back to the bricks: a band near the ground and patches
    wear = g.m('MAXIMUM', g.mul(g.mapr(g.noise(2.5, 5, 0.6, seed=1206), 0.6, 0.66), 1.0), g.mul(g.mapr(g.v, 0.22, 0.05), g.mapr(g.noise(5, 4, 0.6, seed=1207), 0.4, 0.5)))
    key, fu, fv, joint = _blocks(g, 8, 4, 1208, 0.06)
    bcol = g.ramp(g.white(key, 1209), [(0.2, '#8a6a4c'), (0.5, '#9e7c5a'), (0.8, '#b08e6a')])
    bcol = g.mix(joint, bcol, '#6e5640')
    col = g.mix(wear, col, bcol)
    crack = g.mul(g.mapr(g.voronoi(4.5, feature='DISTANCE_TO_EDGE', seed=1210), 0.012, 0.0), g.mapr(g.noise(3, 3, 0.55, seed=1211), 0.52, 0.6))
    col = g.mix(g.mul(crack, 0.85), col, '#4a3626')
    rain = g.mul(_streaks(g, 5, 1212, 0.55, 0.66), 0.35)
    col = g.mix(rain, col, '#8a6e52')
    rough = g.add(0.9, g.mul(straw, -0.05), g.mul(wear, 0.04))
    height = g.add(g.mul(smooth, 0.6), g.mul(straw, 0.12), g.mul(crack, -0.8), g.mul(wear, -0.35), g.mul(g.mul(wear, g.sub(1.0, joint)), 0.3))
    return dict(color=col, rough=rough, metal=0.0, height=height)


# ------------------------------------------------------------------ interiors
def wallpaper(g):
    # a damask lattice: diamonds of a printed motif between pinstripes, faded, seams every half metre
    a = g.mul(g.u, 6.0); b = g.mul(g.v, 6.0)
    du = g.sub(g.sub(a, g.m('FLOOR', a)), 0.5); dv = g.sub(g.sub(b, g.m('FLOOR', b)), 0.5)
    diamond = g.add(g.m('ABSOLUTE', du), g.m('ABSOLUTE', dv))
    motif = g.m('MAXIMUM', g.mapr(diamond, 0.32, 0.26), g.mul(g.mapr(diamond, 0.12, 0.06), 1.0))
    leaf = g.mul(g.mapr(g.add(g.mul(g.m('SINE', g.mul(g.add(du, dv), TAU * 2.0)), 0.5), 0.5), 0.6, 0.85), g.mapr(diamond, 0.3, 0.2))
    stripe = g.mapr(g.m('ABSOLUTE', g.sub(g.sub(g.mul(g.u, 12.0), g.m('FLOOR', g.mul(g.u, 12.0))), 0.5)), 0.47, 0.49)
    ground = g.ramp(g.noise(2, 4, 0.55, seed=1301), [(0.3, '#71614a'), (0.5, '#7a6a4c'), (0.7, '#837350')])
    col = g.mix(g.m('MAXIMUM', g.mul(motif, 0.9), g.mul(leaf, 0.7)), ground, '#b8a478')
    col = g.mix(g.mul(stripe, 0.6), col, '#4a3e2a')
    fade = g.mul(g.mapr(g.noise(0.8, 3, 0.5, seed=1302), 0.4, 0.75), 0.3)                    # sun-faded unevenly, softly
    col = g.mix(fade, col, '#c8bc9e')
    seam = g.mapr(g.m('ABSOLUTE', g.sub(g.sub(g.mul(g.u, 2.0), g.m('FLOOR', g.mul(g.u, 2.0))), 0.5)), 0.495, 0.499)
    col = g.mix(g.mul(seam, 0.6), col, '#3a3020')
    stain = g.mul(g.mapr(g.v, 0.3, 0.0), g.mapr(g.noise(3, 5, 0.6, seed=1303), 0.45, 0.55))
    col = g.mix(g.mul(stain, 0.55), col, '#5a4a30')
    soot = g.mul(g.mapr(g.v, 0.75, 1.0), 0.35)
    col = g.mix(soot, col, '#3a3228')
    rough = g.add(0.8, g.mul(motif, -0.12))
    height = g.add(g.mul(motif, 0.12), g.mul(g.noise(120, 2, 0.5, seed=1304), 0.05), g.mul(seam, 0.25), g.mul(stain, 0.05))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def plaster(g):
    trowel = g.add(g.mul(g.noise(3, 5, 0.6, seed=1401, distortion=0.4), 0.6), g.mul(g.noise(14, 3, 0.55, seed=1402), 0.4))
    col = g.ramp(trowel, [(0.35, '#c9c2b2'), (0.5, '#d8d2c4'), (0.65, '#e6e1d6')])
    wash = g.mul(g.mapr(g.noise(1.4, 4, 0.55, seed=1403), 0.5, 0.62), 0.5)                 # thin whitewash: the grey lime shows
    col = g.mix(wash, col, '#a8a092')
    crack = g.mul(g.mapr(g.voronoi(3.2, feature='DISTANCE_TO_EDGE', seed=1404), 0.008, 0.0), g.mapr(g.noise(2.5, 3, 0.55, seed=1405), 0.55, 0.62))
    col = g.mix(g.mul(crack, 0.8), col, '#6a6258')
    soot = g.mul(g.mapr(g.v, 0.7, 1.0), g.add(0.3, g.mul(g.noise(3, 4, 0.55, seed=1406), 0.4)))
    col = g.mix(g.mul(soot, 0.6), col, '#4a4238')
    scuff = g.mul(g.mapr(g.v, 0.12, 0.0), g.mapr(g.noise(7, 4, 0.6, seed=1407), 0.5, 0.6))
    col = g.mix(g.mul(scuff, 0.5), col, '#8a7e6a')
    rough = g.add(0.9, g.mul(trowel, -0.05))
    height = g.add(g.mul(trowel, 0.5), g.mul(crack, -0.6), g.mul(g.noise(90, 2, 0.5, seed=1408), 0.08))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def floorboards(g):
    out = _boards(g, dict(boards=6, tile=1.2, gap=0.025, lines=9, wood=[(0.33, '#4a3018'), (0.42, '#5c3c20'), (0.5, '#6a4626'), (0.58, '#7a542e'), (0.66, '#8a6238')],
                          late='#2e1c0c', silverCol='#7a6650', silver=0.12, knot='#26160a', streakCol='#3a2816', gapCol='#140c06', streak=0.2,
                          nailsAt=(0.5,), rustRun=0.1, knotScale=6), 1501)
    worn = g.mul(g.mapr(g.noise(0.9, 3, 0.5, seed=1502), 0.45, 0.72), 0.4)                 # pale along the paths people walk
    out['color'] = g.mix(worn, out['color'], '#9a7a56')
    out['rough'] = g.add(g.mul(out['rough'], 0.75), g.mul(worn, 0.15), 0.05)              # oiled, duller where worn
    scratch = g.mul(g.mapr(g.noise(150, 2, 0.5, seed=1503, ru=0.03, rv=1.0), 0.7, 0.74), 0.5)
    out['color'] = g.mix(scratch, out['color'], '#a88a62')
    return out


BUILDING_MATS = {
    # name: (recipe, tile metres, height depth, cavity gain, cavity albedo, cavity radius)
    'siding': (siding, 1.6, 0.004, 1.4, 0.35, 0.004),
    'shingles': (shingles, 2.0, 0.006, 1.5, 0.4, 0.005), 'tin_roof': (tin_roof, 2.0, 0.006, 1.2, 0.3, 0.004),
    'trim_paint': (trim_paint, 0.8, 0.003, 1.3, 0.3, 0.003), 'trim_white': (trim_white, 0.8, 0.003, 1.3, 0.3, 0.003), 'brick_red': (brick_red, 1.2, 0.006, 1.6, 0.45, 0.004),
    'stone_ashlar': (stone_ashlar, 1.6, 0.008, 1.6, 0.45, 0.006), 'adobe': (adobe, 2.0, 0.006, 1.4, 0.35, 0.006),
    'wallpaper': (wallpaper, 1.0, 0.0015, 1.0, 0.2, 0.003), 'plaster': (plaster, 2.0, 0.003, 1.2, 0.25, 0.005),
    'floorboards': (floorboards, 1.2, 0.003, 1.4, 0.35, 0.004),
}
MATS.update(BUILDING_MATS)

def bake_buildings(size=SIZE, names=None):
    out = []
    for n in (names or BUILDING_MATS):
        r = bake_material(n, size)
        if n in PAINT_MASKED: r['mask'] = bake_paint_mask(n, size)
        out.append(r)
    return out

PAINT_MASKED = ('siding', 'trim_white')

def bake_paint_mask(name, size=SIZE):
    """Bakes where the paint is (1) or bare wood (0) and writes it into the albedo's alpha (the game tints by it)."""
    import bpy, numpy as np
    recipe = MATS[name][0]
    prev = bpy.context.window.scene
    scn, ob = _v['_mat_scene'](); bpy.context.window.scene = scn
    try:
        mat = bpy.data.materials.get('SDV_' + name + '_mask') or bpy.data.materials.new('SDV_' + name + '_mask')
        mat.use_nodes = True
        g = V(mat); out = recipe(g)
        ob.data.materials.clear(); ob.data.materials.append(mat)
        for o in scn.objects: o.select_set(False)
        ob.select_set(True); bpy.context.view_layer.objects.active = ob
        tex = g.n('ShaderNodeTexImage'); g.nt.nodes.active = tex
        im = _v['_fimage'](f'SDV_{name}_mask', size); tex.image = im
        g.show(out['mask'])
        bpy.ops.object.bake(type='EMIT', use_clear=True, margin=0)
        mask = np.clip(_v['_pixels'](im, size)[..., 0], 0.0, 1.0); bpy.data.images.remove(im)
        path = os.path.join(_v['MAT_DIR'], f'{name}_albedo.webp')
        src = bpy.data.images.load(path, check_existing=False); src.colorspace_settings.name = 'Non-Color'
        px = np.empty(size * size * 4, np.float32); src.pixels.foreach_get(px); px = px.reshape(size, size, 4); bpy.data.images.remove(src)
        im2 = bpy.data.images.new(f'SDV_{name}_rgba', size, size, alpha=True, float_buffer=False); im2.colorspace_settings.name = 'Non-Color'
        px[..., 3] = mask; im2.pixels.foreach_set(px.ravel()); im2.filepath_raw = path; im2.file_format = 'WEBP'
        im2.alpha_mode = 'STRAIGHT'
        try: im2.save(filepath=path, quality=_v['QUALITY'])
        except TypeError: im2.save()
        bpy.data.images.remove(im2)
        return {'painted': round(float(mask.mean()), 3), 'bytes': os.path.getsize(path)}
    finally:
        bpy.context.window.scene = prev

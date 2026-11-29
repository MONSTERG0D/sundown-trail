"""
Sundown Trail: steam-era materials and hair, baked in Blender (5.x) (Part 18g).

Materials. Each recipe is a procedural Cycles material evaluated on a flat 4D torus (the node kit from
terrain_materials.py), so every bake tiles seamlessly. Colour, roughness, metalness and height go through an emission
shader into float images; numpy then turns the height into a tangent-space normal map and a cavity term, and three
1024 px WebP files are written per material into assets/materials/:
  <name>_albedo.webp  base colour (sRGB)
  <name>_normal.webp  tangent-space normal (OpenGL, +Y = +V)
  <name>_orm.webp     R = cavity (ambient occlusion), G = roughness, B = metalness (linear): the three.js ORM layout
Each texture covers TILE metres (the game sets its UVs in metres), so planks, rivet-sized chips and lining keep
their real size on any part.

Hair. Thousands of real 3D strands (Blender hair curves), clumped, waved and layered, are rendered top-down through
an orthographic camera in nine wrapped copies, so the swatch tiles. Two renders (luminance, normals) give
assets/hair/<name>_albedo.webp (near-white, the game tints it with the hair colour) and <name>_normal.webp.

Run inside Blender (the Sundown Trail build sessions do this through the Blender MCP):
    ns = {"__file__": r"E:/sundown-trail/tools/blender/vehicle_materials.py"}
    exec(open(ns["__file__"]).read(), ns)
    ns["bake_material"]("brass")     # or ns["bake_all"]()
    ns["bake_hair"]("hair_fine")     # or "hair_coarse" (horse manes and tails)
    ns["cleanup"]()                  # removes the bake scenes and their data again
The bakes happen in their own scenes ("SDV_MatBake", "SDV_HairBake"); whatever scene you have open is left alone.
"""
import bpy, math, os, time
import numpy as np

TAU = math.tau
_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/vehicle_materials.py"))
_ROOT = os.environ.get('SD_PROJECT', os.path.dirname(os.path.dirname(_HERE)))
MAT_DIR = os.path.join(_ROOT, 'assets', 'materials')
HAIR_DIR = os.path.join(_ROOT, 'assets', 'hair')
SIZE = 1024
SAMPLES = 8
QUALITY = 92

# the node kit (G: seamless 4D noise / voronoi, ramps, maths) lives in the terrain script
_t = {'__name__': 'sd_terrain_materials'}
exec(open(os.path.join(_HERE, 'terrain_materials.py'), encoding='utf-8').read(), _t)
G, lin = _t['G'], _t['lin']


class V(G):
    """G plus an emission output (the bakes go through it), per-board white noise and stretched voronoi."""

    def __init__(s, mat):
        super().__init__(mat)
        s.emit = s.n('ShaderNodeEmission'); s.emit.inputs['Strength'].default_value = 1.0

    def noise(s, scale, detail=4.0, rough=0.55, seed=0, distortion=0.0, ru=1.0, rv=1.0, woff=None):
        x = s.n('ShaderNodeTexNoise'); x.noise_dimensions = '4D'
        v, w = s.coords(seed, ru, rv)
        if woff is not None: w = s.add(w, woff)
        s.L(v, x.inputs['Vector']); s.L(w, x.inputs['W'])
        x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail
        x.inputs['Roughness'].default_value = rough; x.inputs['Distortion'].default_value = distortion
        return x.outputs['Fac']

    def voronoi(s, scale, feature='F1', seed=0, rand=1.0, out='Distance', ru=1.0, rv=1.0):
        x = s.n('ShaderNodeTexVoronoi'); x.voronoi_dimensions = '4D'; x.feature = feature
        v, w = s.coords(seed, ru, rv); s.L(v, x.inputs['Vector']); s.L(w, x.inputs['W'])
        x.inputs['Scale'].default_value = scale; x.inputs['Randomness'].default_value = rand
        return x.outputs[out]

    def white(s, value, seed):
        """A random 0..1 per integer value (one per board)."""
        x = s.n('ShaderNodeTexWhiteNoise'); x.noise_dimensions = '1D'
        s.put(x.inputs['W'], s.add(value, seed * 1.37 + 0.11)); return x.outputs['Value']

    def show(s, val):
        """Route a colour or value to the material output through the emission shader."""
        for l in list(s.out.inputs['Surface'].links): s.nt.links.remove(l)
        c = s.emit.inputs['Color']
        for l in list(c.links): s.nt.links.remove(l)
        if isinstance(val, bpy.types.NodeSocket): s.L(val, c)
        elif isinstance(val, str): c.default_value = lin(val) + (1.0,)
        else: c.default_value = (float(val),) * 3 + (1.0,)
        s.L(s.emit.outputs['Emission'], s.out.inputs['Surface'])


def _spots(g, scale, seed, r_in, r_out, mscale, mlo, mhi):
    """Scattered round spots (voronoi cells closer than r_in), thinned by a noise mask."""
    return g.mul(g.mapr(g.voronoi(scale, seed=seed), r_out, r_in), g.mapr(g.noise(mscale, 2, 0.5, seed=seed + 1), mlo, mhi))

def _streaks(g, scale, seed, lo, hi):
    """Streaks running down the part (stretched along V): soot, rain and grime."""
    return g.mapr(g.noise(scale, 4, 0.55, seed=seed, ru=1.0, rv=0.11), lo, hi)


# ------------------------------------------------------------------ painted metal
def _enamel(g, P, seed):
    t = g.add(g.mul(g.noise(2.0, 5, 0.6, seed=seed), 0.6), g.mul(g.noise(9, 4, 0.6, seed=seed + 1), 0.4))
    col = g.ramp(t, [(0.42, P['base'][0]), (0.5, P['base'][1]), (0.58, P['base'][2])])
    fade = g.mul(g.mapr(g.noise(1.3, 4, 0.55, seed=seed + 2), 0.52, 0.62), P.get('fadeAmt', 0.5))   # sun-faded, chalky
    col = g.mix(fade, col, P['fade'])
    peel = g.noise(140, 2, 0.6, seed=seed + 3)                                                     # orange peel
    brush = g.noise(60, 3, 0.6, seed=seed + 11, ru=0.06, rv=1.0)                                   # faint brush marks
    wave = g.noise(4, 3, 0.5, seed=seed + 12)                                                      # sheet-metal waviness
    soot = g.mul(_streaks(g, 7, seed + 4, 0.54, 0.64), P.get('sootAmt', 0.7))
    col = g.mix(soot, col, P['grime'])
    oil = g.mul(g.mapr(g.noise(2.2, 4, 0.55, seed=seed + 13), 0.55, 0.62), P.get('oilAmt', 0.5))  # oily, glossy and darker
    col = g.mix(g.mul(oil, 0.5), col, P['grime'])
    lime = g.mul(g.mul(g.mapr(g.noise(9, 3, 0.55, seed=seed + 14, ru=1.0, rv=0.08), 0.6, 0.66),
                       g.mapr(g.noise(1.6, 3, 0.5, seed=seed + 15), 0.53, 0.6)), P.get('limeAmt', 0.5))  # boiler-water streaks
    col = g.mix(lime, col, P.get('lime', '#8d8a84'))
    dust = g.mul(g.mul(g.mapr(g.noise(2.5, 5, 0.6, seed=seed + 6), 0.555, 0.63), g.add(0.6, g.mul(g.mapr(g.noise(60, 3, 0.6, seed=seed + 7), 0.35, 0.65), 0.4))), P.get('dustAmt', 0.7))
    col = g.mix(dust, col, P['dust'])
    cell = g.voronoi(P.get('chipScale', 14), seed=seed + 8)
    cmask = g.mapr(g.noise(5, 3, 0.55, seed=seed + 9), P.get('chipLo', 0.5), P.get('chipLo', 0.5) + 0.1)
    chip = g.mul(g.mapr(cell, 0.3, 0.26), cmask)                                                   # paint knocked off
    prim = g.mul(g.mapr(cell, 0.33, 0.3), cmask)                                                   # primer ring round it
    halo = g.mul(g.mapr(cell, 0.4, 0.32), cmask)                                                   # rust creeping out
    col = g.mix(g.mul(g.sub(halo, prim), P.get('haloAmt', 0.45)), col, P.get('halo', '#5e3a22'))
    col = g.mix(g.sub(prim, chip), col, P['primer'])
    col = g.mix(chip, col, P['under'])
    rough = g.add(P['gloss'], g.mul(peel, 0.05), g.mul(brush, 0.04), g.mul(soot, 0.3), g.mul(dust, 0.5), g.mul(fade, 0.25),
                  g.mul(lime, 0.4), g.mul(oil, -0.12), g.mul(prim, 0.35), g.mul(chip, 0.15))
    metal = g.mul(chip, P.get('underMetal', 0.6))
    height = g.add(g.mul(peel, 0.06), g.mul(brush, 0.03), g.mul(wave, 0.5), g.mul(halo, 0.08), g.mul(prim, -0.25), g.mul(chip, -0.35), g.mul(dust, 0.04))
    return dict(color=col, rough=rough, metal=metal, height=height)

def enamel_black(g):  # smokebox, frames, cylinders, cab roofs: gloss black, soot, ash dust, chips to red-oxide primer
    return _enamel(g, dict(base=['#141312', '#1b1a19', '#24221f'], fade='#34312d', grime='#0a0909', dust='#6a6257', primer='#4a4540', under='#3b3835',
                           gloss=0.26, fadeAmt=0.35, dustAmt=0.3, sootAmt=0.8, limeAmt=0.3, oilAmt=0.6, chipLo=0.56), 101)

def enamel_green(g):  # cab sides, tender: deep coach green, faded where the sun hits, grime streaks
    return _enamel(g, dict(base=['#1e3826', '#24412e', '#2c4b36'], fade='#4f6a53', grime='#121f17', dust='#6e6352', primer='#6b2e1e', under='#3b3835',
                           gloss=0.3, fadeAmt=0.3, limeAmt=0.3), 111)

def enamel_red(g):  # pilot beam, driving-wheel centres, wagon gear
    return _enamel(g, dict(base=['#6a1912', '#7a1e16', '#88271c'], fade='#9c4b3a', grime='#3a120d', dust='#7d6a56', primer='#8a7f72', under='#3b3835',
                           gloss=0.34, fadeAmt=0.3, limeAmt=0.25), 121)

def enamel_white(g):  # the paddle steamer's white: chalky, flaking to grey wood, rust under the fittings
    return _enamel(g, dict(base=['#d9d2c2', '#e6e0d2', '#efeadf'], fade='#f4f1ea', grime='#7d7466', dust='#b0a28a', primer='#a89c8a', under='#7d6e5c',
                           underMetal=0.0, halo='#8e6a4a', haloAmt=0.35, gloss=0.42, fadeAmt=0.6, sootAmt=0.45, limeAmt=0.0, oilAmt=0.2, chipScale=9, chipLo=0.47), 131)


# ------------------------------------------------------------------ bare metals
def russia_iron(g):  # boiler jacket: planished "Russia iron", mottled blue-grey, glossy
    big = g.noise(0.9, 4, 0.55, seed=201, distortion=0.2)
    mid = g.noise(3.0, 4, 0.55, seed=202, distortion=0.3)
    cloud = g.add(g.mul(big, 0.65), g.mul(mid, 0.35))
    col = g.ramp(cloud, [(0.42, '#33414e'), (0.48, '#3a4957'), (0.52, '#3f4f5d'), (0.58, '#485a68')])
    heat = g.mul(g.mapr(g.noise(1.2, 3, 0.5, seed=203), 0.55, 0.63), 0.3)                          # bronze heat tint
    col = g.mix(heat, col, '#4a4036')
    facet = g.mapr(g.voronoi(30, 'DISTANCE_TO_EDGE', seed=204), 0.0, 0.08)                         # planishing-hammer facets
    roll = g.noise(40, 3, 0.6, seed=205, ru=0.08, rv=1.0)                                          # rolling marks round the boiler
    spot = _spots(g, 40, 206, 0.33, 0.39, 6, 0.5, 0.62)                                            # dried water spots
    col = g.mix(g.mul(spot, 0.45), col, '#7a8690')
    soot = g.mul(_streaks(g, 5, 207, 0.56, 0.64), 0.5)
    col = g.mix(soot, col, '#1d2227')
    rough = g.add(0.17, g.mul(cloud, 0.12), g.mul(roll, 0.06), g.mul(spot, 0.25), g.mul(heat, 0.12), g.mul(soot, 0.3))
    metal = g.sub(0.82, g.add(g.mul(spot, 0.3), g.mul(soot, 0.4)))
    height = g.add(g.mul(facet, -0.35), g.mul(roll, 0.06), g.mul(mid, 0.05))
    return dict(color=col, rough=rough, metal=metal, height=height)

def brass(g):  # domes, bands, bell, whistle, lamps: polished, scratched, tarnished, a little verdigris
    big = g.noise(1.8, 5, 0.6, seed=301); mid = g.noise(7, 5, 0.6, seed=302)
    tarn = g.mapr(g.add(g.mul(big, 0.7), g.mul(mid, 0.3)), 0.5, 0.56)
    polish = g.ramp(g.noise(3, 3, 0.5, seed=303), [(0.42, '#c3943f'), (0.5, '#d7ad58'), (0.58, '#e6c06c')])
    dull = g.ramp(mid, [(0.42, '#6a5128'), (0.5, '#836633'), (0.58, '#9a7b40')])
    col = g.mix(g.mul(tarn, 0.8), polish, dull)
    s1 = g.mapr(g.noise(55, 2, 0.5, seed=304, ru=0.03, rv=1.0), 0.62, 0.66)                       # polishing scratches
    s2 = g.mapr(g.noise(55, 2, 0.5, seed=305, ru=1.0, rv=0.03), 0.63, 0.67)
    scr = g.m('MAXIMUM', s1, g.mul(s2, 0.6))
    smudge = g.mul(g.mapr(g.voronoi(7, seed=306), 0.5, 0.36), g.mapr(g.noise(4, 3, 0.5, seed=307), 0.53, 0.6))   # hand smudges
    verd = g.mul(g.mapr(g.noise(2.2, 5, 0.65, seed=308), 0.58, 0.63), g.mapr(g.noise(30, 3, 0.6, seed=309), 0.48, 0.58))
    col = g.mix(g.mul(scr, 0.3), col, '#f3d991')
    col = g.mix(g.mul(smudge, 0.25), col, '#8a6b38')
    col = g.mix(verd, col, '#5b7c62')
    rough = g.add(0.15, g.mul(tarn, 0.3), g.mul(scr, 0.15), g.mul(smudge, 0.2), g.mul(verd, 0.65))
    metal = g.sub(1.0, g.mul(verd, 0.95))
    height = g.add(g.mul(scr, -0.15), g.mul(verd, 0.35), g.mul(big, 0.03))
    return dict(color=col, rough=rough, metal=metal, height=height)

def steel(g):  # side and main rods, crossheads, axle ends: machined, oiled, rust specks
    base = g.ramp(g.noise(2, 4, 0.55, seed=401), [(0.42, '#8f8c87'), (0.5, '#a3a09a'), (0.58, '#b7b4ad')])
    mach = g.mapr(g.noise(120, 2, 0.5, seed=402, ru=0.02, rv=1.0), 0.45, 0.6)                     # turning marks
    oil = g.mapr(g.noise(1.6, 4, 0.55, seed=403), 0.53, 0.6)
    rust = _spots(g, 70, 404, 0.31, 0.35, 5, 0.53, 0.62)
    col = g.mix(g.mul(mach, 0.15), base, '#c9c6bf'); col = g.mix(g.mul(oil, 0.45), col, '#4f4b45'); col = g.mix(rust, col, '#6e4126')
    rough = g.add(0.2, g.mul(mach, 0.1), g.mul(oil, -0.06), g.mul(rust, 0.6))
    metal = g.sub(1.0, g.mul(rust, 0.9))
    height = g.add(g.mul(mach, 0.06), g.mul(rust, 0.2))
    return dict(color=col, rough=rough, metal=metal, height=height)

def iron(g):  # black wrought iron (wagon tyres, straps, stoves, hinges, rails): mill scale, hammer dents, rust
    big = g.noise(1.5, 6, 0.62, seed=501); mid = g.noise(6, 5, 0.6, seed=502)
    col = g.ramp(g.add(g.mul(big, 0.6), g.mul(mid, 0.4)), [(0.42, '#1f1d1b'), (0.48, '#2c2926'), (0.53, '#38342f'), (0.58, '#47423c')])
    scale_ = g.mapr(g.noise(3, 4, 0.55, seed=503), 0.52, 0.6)
    col = g.mix(g.mul(scale_, 0.5), col, '#2a3036')
    dent = g.mapr(g.voronoi(14, seed=504), 0.3, 0.6)
    pit = g.mul(g.mapr(g.voronoi(90, seed=505), 0.4, 0.3), g.mapr(g.noise(9, 3, 0.55, seed=506), 0.5, 0.58))
    rust = g.mapr(g.add(g.mul(g.noise(2.2, 6, 0.65, seed=507), 0.7), g.mul(g.noise(18, 4, 0.6, seed=508), 0.3)), 0.535, 0.575)
    rcol = g.ramp(g.noise(25, 4, 0.6, seed=509), [(0.42, '#4a2412'), (0.48, '#6e3518'), (0.54, '#8c4a22'), (0.6, '#a45f2e')])
    col = g.mix(rust, col, rcol); col = g.mix(g.mul(pit, 0.7), col, '#150f0b')
    rough = g.add(0.5, g.mul(mid, 0.15), g.mul(rust, 0.4), g.mul(scale_, -0.1))
    metal = g.sub(0.7, g.mul(rust, 0.7))
    height = g.add(g.mul(dent, 0.25), g.mul(mid, 0.1), g.mul(pit, -0.5), g.mul(rust, 0.15), g.mul(g.noise(60, 3, 0.6, seed=510), g.mul(rust, 0.25)))
    return dict(color=col, rough=rough, metal=metal, height=height)


# ------------------------------------------------------------------ boards (vertical, along V)
def _boards(g, P, seed):
    n, tile = P['boards'], P['tile']
    bu = g.mul(g.u, float(n)); idx = g.m('FLOOR', bu); fr = g.sub(bu, idx)
    rnd, rnd2 = g.white(idx, seed), g.white(idx, seed + 17)
    edge = g.m('MINIMUM', fr, g.sub(1.0, fr))                                                      # 0 at a joint, 0.5 mid-board
    gw = P.get('gap', 0.03)
    gap = g.mapr(edge, gw, gw * 0.35)                                                              # 1 in the gap
    crown = g.sub(1.0, g.m('POWER', g.sub(1.0, g.mul(edge, 2.0)), 2.0))                            # boards cup a little
    warp = g.noise(1.5, 3, 0.5, seed=seed + 2, ru=1.0, rv=0.25, woff=g.mul(rnd, 9.0))
    t = g.add(g.mul(g.u, TAU * n * P.get('lines', 8)), g.mul(warp, P.get('warp', 18.0)), g.mul(rnd, 40.0))
    late = g.mapr(g.add(g.mul(g.m('SINE', t), 0.5), 0.5), 0.72, 0.97)                               # latewood lines
    fib = g.noise(90, 3, 0.65, seed=seed + 3, ru=1.0, rv=0.05, woff=g.mul(rnd, 7.0))                # fibres along the grain
    kcell = g.voronoi(P.get('knotScale', 3.5), seed=seed + 4, ru=1.0, rv=0.45)
    kmask = g.mapr(g.white(idx, seed + 5), 0.7, 0.8)
    knot = g.mul(g.mapr(kcell, 0.27, 0.23), kmask); kring = g.mul(g.mapr(kcell, 0.36, 0.26), kmask)
    chk = g.mul(g.mapr(g.noise(28, 2, 0.5, seed=seed + 6, ru=1.0, rv=0.04, woff=g.mul(rnd, 5.0)), 0.63, 0.67), g.mapr(g.noise(3, 3, 0.5, seed=seed + 7), 0.5, 0.58))
    silver = g.mul(g.mapr(g.noise(1.8, 5, 0.6, seed=seed + 8), 0.45, 0.58), P.get('silver', 0.5))
    streak = g.mul(_streaks(g, 6, seed + 9, 0.54, 0.64), P.get('streak', 0.5))
    tone = g.add(g.mul(rnd2, 0.5), g.mul(g.noise(3, 4, 0.5, seed=seed + 10, woff=g.mul(rnd, 3.0)), 0.5))
    col = g.ramp(g.add(g.mul(tone, 0.6), g.mul(fib, 0.4)), P['wood'])
    col = g.mix(g.mul(late, 0.55), col, P['late'])
    col = g.mix(silver, col, P['silverCol'])
    col = g.mix(g.mul(kring, 0.4), col, P['late']); col = g.mix(g.mul(knot, 0.85), col, P['knot'])
    col = g.mix(streak, col, P['streakCol'])
    col = g.mix(g.mul(chk, 0.9), col, P['gapCol'])
    rough = g.add(0.84, g.mul(fib, 0.08), g.mul(silver, 0.05), g.mul(late, -0.04))
    height = g.add(g.mul(crown, 0.25), g.mul(fib, 0.2), g.mul(late, 0.15), g.mul(chk, -0.6), g.mul(knot, 0.1))
    painted = None
    if 'paint' in P:
        pn = g.noise(3, 6, 0.7, seed=seed + 11)
        peel = g.mapr(pn, P['peelAt'], P['peelAt'] + 0.025)                                         # sharp-edged bare patches
        peel = g.m('MAXIMUM', peel, g.mul(g.mapr(edge, 0.07, 0.02), g.mapr(g.noise(12, 3, 0.6, seed=seed + 12), 0.5, 0.6)))  # joints go first
        pcol = g.ramp(g.add(g.mul(g.noise(2, 4, 0.55, seed=seed + 13), 0.6), g.mul(g.noise(40, 3, 0.6, seed=seed + 14, ru=1.0, rv=0.08), 0.4)), P['paint'])
        chalk = g.mul(g.mapr(g.noise(1.5, 4, 0.55, seed=seed + 15), 0.5, 0.6), P.get('chalk', 0.5))
        pcol = g.mix(chalk, pcol, P['chalkCol'])
        pcol = g.mix(streak, pcol, P['streakCol'])
        painted = g.sub(1.0, peel)
        col = g.mix(painted, col, pcol)
        rough = g.add(g.mul(rough, peel), g.mul(g.add(P.get('paintGloss', 0.62), g.mul(chalk, 0.25)), painted))
        height = g.add(height, g.mul(painted, 0.08))
    # nails: two per board at each nailer near the top and bottom of the tile, with rust running down from them
    r = 0.005 / tile
    nails = None; rusts = None
    for v0 in (0.04, 0.96):
        for f0 in P.get('nailsAt', (0.28, 0.72)):
            du = g.mul(g.sub(fr, f0), 1.0 / n); dv = g.sub(g.v, v0)
            d = g.m('SQRT', g.add(g.mul(du, du), g.mul(dv, dv)))
            nail = g.mapr(d, r, r * 0.6)
            run = g.mul(g.mul(g.mapr(g.m('ABSOLUTE', du), r * 0.9, r * 0.3), g.mapr(g.sub(v0, g.v), 0.09, 0.0)), g.m('GREATER_THAN', g.sub(v0, g.v), 0.0))
            nails = nail if nails is None else g.m('MAXIMUM', nails, nail)
            rusts = run if rusts is None else g.m('MAXIMUM', rusts, run)
    col = g.mix(g.mul(rusts, P.get('rustRun', 0.45)), col, '#6b3a1e')
    col = g.mix(nails, col, '#2a2420')
    col = g.mix(gap, col, P['gapCol'])
    rough = g.add(g.mul(rough, g.sub(1.0, nails)), g.mul(nails, 0.55))
    metal = g.mul(nails, 0.5)
    height = g.add(g.mul(height, g.sub(1.0, gap)), g.mul(gap, -1.0), g.mul(nails, 0.2))
    return dict(color=col, rough=rough, metal=metal, height=height, painted=painted)  # painted: Part 21's tintable siding

def wood(g):  # natural weathered boards (the props kit's "wood")
    return _boards(g, dict(boards=4, tile=1.2, wood=[(0.35, '#4a3220'), (0.43, '#5f4129'), (0.5, '#6b4a2f'), (0.57, '#7d5a3b'), (0.65, '#8e6a48')],
                           late='#352313', silverCol='#857a6c', silver=0.22, knot='#2a1a0e', streakCol='#3d2c1d', gapCol='#1c130b'), 601)

def grey(g):  # sun-silvered old boards (the kit's "grey")
    return _boards(g, dict(boards=4, tile=1.2, wood=[(0.35, '#5a5248'), (0.43, '#6c6358'), (0.5, '#7e7468'), (0.57, '#90877b'), (0.65, '#a39a8e')],
                           late='#3e3830', silverCol='#a7a299', silver=0.6, knot='#2e2822', streakCol='#4a433a', gapCol='#221e19', warp=24.0, streak=0.6), 611)

def barn(g):  # barn-red paint on boards, chalky and peeling to grey wood (the kit's "barn")
    return _boards(g, dict(boards=5, tile=1.5, wood=[(0.36, '#5e564c'), (0.46, '#776d61'), (0.55, '#8c8275'), (0.64, '#9e9487')],
                           late='#40392f', silverCol='#9b968c', silver=0.5, knot='#2e2822', streakCol='#4a2a1c', gapCol='#22160f',
                           paint=[(0.42, '#7e3520'), (0.48, '#94402a'), (0.52, '#9e4a2a'), (0.58, '#ad5a38')], chalkCol='#b8735a', chalk=0.55,
                           peelAt=0.56, paintGloss=0.66), 621)

def boards_oxide(g):  # boxcar siding: narrow tongue-and-groove boards in oxide red
    return _boards(g, dict(boards=12, tile=1.2, gap=0.05, lines=5, wood=[(0.38, '#5c5146'), (0.5, '#776b5e'), (0.62, '#8f8374')],
                           late='#40382f', silverCol='#9a948a', silver=0.4, knot='#2e2822', streakCol='#3a1d12', gapCol='#1f120c', streak=0.6,
                           paint=[(0.42, '#76301c'), (0.48, '#843620'), (0.52, '#8a3a22'), (0.58, '#97452b')], chalkCol='#a3604a', chalk=0.45,
                           peelAt=0.585, paintGloss=0.6, nailsAt=(0.5,), rustRun=0.35, knotScale=11), 631)


# ------------------------------------------------------------------ coach panels
def _coach(g, P, seed):
    du = g.m('MINIMUM', g.u, g.sub(1.0, g.u)); dv = g.m('MINIMUM', g.v, g.sub(1.0, g.v)); d = g.m('MINIMUM', du, dv)
    l1 = g.mapr(g.m('ABSOLUTE', g.sub(d, 0.0391)), 0.0048, 0.0030)                                 # the two lining lines
    l2 = g.mapr(g.m('ABSOLUTE', g.sub(d, 0.0625)), 0.0028, 0.0014)
    line = g.m('MAXIMUM', l1, l2)
    frame = g.mapr(d, 0.03, 0.024)                                                                 # moulding between panels
    base = g.ramp(g.add(g.mul(g.noise(2, 5, 0.6, seed=seed), 0.7), g.mul(g.noise(12, 3, 0.6, seed=seed + 1), 0.3)), P['paint'])
    crack = g.mul(g.sub(1.0, g.mapr(g.voronoi(70, 'DISTANCE_TO_EDGE', seed=seed + 2), 0.0, 0.006)), g.mapr(g.noise(3, 4, 0.55, seed=seed + 3), 0.55, 0.62))
    grime = g.mul(_streaks(g, 6, seed + 4, 0.54, 0.64), P.get('grime', 0.5))
    dust = g.mul(g.mul(g.mapr(g.noise(2.5, 5, 0.6, seed=seed + 5), 0.555, 0.63), g.add(0.6, g.mul(g.mapr(g.noise(70, 3, 0.6, seed=seed + 6), 0.35, 0.65), 0.4))), P.get('dust', 0.5))
    mud = g.mul(_spots(g, 60, seed + 7, 0.3, 0.36, 4, 0.52, 0.6), P.get('mud', 0.0))
    col = g.mix(g.mul(crack, 0.6), base, P['crackCol'])
    col = g.mix(line, col, P['line'])
    col = g.mix(grime, col, P['grimeCol']); col = g.mix(dust, col, P['dustCol']); col = g.mix(mud, col, P['mudCol'])
    rough = g.add(P['gloss'], g.mul(crack, 0.15), g.mul(grime, 0.2), g.mul(dust, 0.5), g.mul(mud, 0.6), g.mul(line, P['lineRough'] - P['gloss']))
    metal = g.mul(g.mul(line, P['lineMetal']), g.sub(1.0, g.add(dust, mud)))
    height = g.add(g.mul(frame, 0.5), g.mul(crack, -0.15), g.mul(line, 0.04), g.mul(mud, 0.4), g.mul(g.noise(140, 2, 0.6, seed=seed + 8), 0.03))
    return dict(color=col, rough=rough, metal=metal, height=height)

def coach_maroon(g):  # varnished Tuscan-maroon coach panels with gold-leaf lining
    return _coach(g, dict(paint=[(0.43, '#4e1814'), (0.5, '#5b1d18'), (0.57, '#68251e')], line='#d4ae58', lineMetal=1.0, lineRough=0.32,
                          crackCol='#2e0e0b', grimeCol='#26100c', dustCol='#7d6a56', mudCol='#5e4a35', gloss=0.22, dust=0.3), 701)

def coach_green(g):  # the mail and baggage car: dark green with gold lining
    return _coach(g, dict(paint=[(0.43, '#24331f'), (0.5, '#2b3b2a'), (0.57, '#344632')], line='#d4ae58', lineMetal=1.0, lineRough=0.32,
                          crackCol='#121a10', grimeCol='#141c12', dustCol='#7a6d58', mudCol='#5e4a35', gloss=0.24, dust=0.3), 711)

def stage_yellow(g):  # the Concord stagecoach body: road-dusty yellow with dark lining and mud spatter
    return _coach(g, dict(paint=[(0.43, '#a5741f'), (0.5, '#b5822c'), (0.57, '#c4923a')], line='#3a2414', lineMetal=0.0, lineRough=0.45,
                          crackCol='#6e4a18', grimeCol='#5c4524', dustCol='#a8926f', mudCol='#6d5940', gloss=0.34, dust=0.75, mud=0.7, grime=0.45), 721)


# ------------------------------------------------------------------ Part 24b: the garage's vehicles
def carriage_paint(g):  # coach varnish over paint, baked near white so the game tints it: orange peel, polish, dust, chips
    base = g.ramp(g.noise(3, 4, 0.55, seed=801), [(0.45, '#e4e2de'), (0.55, '#eceae6')])
    peel = g.noise(160, 2, 0.6, seed=802)                                                          # orange peel
    swirl = g.mapr(g.noise(40, 3, 0.6, seed=803, ru=1.0, rv=0.15), 0.45, 0.62)                      # polishing marks
    dust = g.mul(g.mapr(g.noise(2.6, 5, 0.6, seed=804), 0.56, 0.66), 0.55)
    chip = g.mul(g.mapr(g.voronoi(26, seed=805), 0.22, 0.19), g.mapr(g.noise(4, 3, 0.55, seed=806), 0.57, 0.63))
    col = g.mix(g.mul(dust, 0.5), base, '#cdc4b4')
    col = g.mix(chip, col, '#55504c')
    rough = g.add(0.14, g.mul(peel, 0.03), g.mul(swirl, 0.05), g.mul(dust, 0.4), g.mul(chip, 0.35))
    height = g.add(g.mul(peel, 0.05), g.mul(chip, -0.3), g.mul(g.noise(5, 3, 0.5, seed=807), 0.2))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def canvas(g):  # cotton duck (canopies, buggy tops, wagon covers): a plain weave, sun-bleached, rain-stained
    N = 160
    wu, wv = g.wave('u', N), g.wave('v', N)
    over = g.mapr(g.mul(g.sub(g.wave('u', N // 2), 0.5), g.sub(g.wave('v', N // 2), 0.5)), -0.04, 0.04)   # which thread is on top
    weave = g.m('MAXIMUM', g.mul(wu, g.add(0.55, g.mul(over, 0.45))), g.mul(wv, g.add(1.0, g.mul(over, -0.45))))
    slub = g.mapr(g.noise(30, 3, 0.6, seed=902, ru=1.0, rv=0.06), 0.45, 0.7)                        # thick threads here and there
    base = g.ramp(g.add(g.mul(g.noise(2, 4, 0.55, seed=903), 0.75), g.mul(slub, 0.25)), [(0.42, '#cbbd9c'), (0.5, '#d7cbad'), (0.58, '#e1d6bb')])
    stain = g.mul(g.mapr(g.noise(1.4, 5, 0.6, seed=904), 0.56, 0.64), 0.6)                          # tide marks
    dirt = g.mul(g.mapr(g.noise(3.5, 5, 0.6, seed=905), 0.55, 0.66), 0.5)
    col = g.mix(g.mul(g.sub(1.0, weave), 0.3), base, '#a89a78')
    col = g.mix(stain, col, '#a8956c'); col = g.mix(dirt, col, '#8a7c62')
    rough = g.add(0.84, g.mul(weave, -0.06), g.mul(dirt, 0.06))
    height = g.add(g.mul(weave, 0.5), g.mul(slub, 0.15), g.mul(g.noise(3, 3, 0.5, seed=906), 0.3))
    return dict(color=col, rough=rough, metal=0.0, height=height)

def rubber(g):  # tyres and mats: soft black, the grey bloom of old rubber, scuffs running round, dust
    big = g.noise(3, 4, 0.55, seed=911)
    base = g.ramp(big, [(0.42, '#151413'), (0.5, '#1b1a19'), (0.58, '#22201e')])
    bloom = g.mul(g.mapr(g.noise(1.5, 4, 0.55, seed=912), 0.55, 0.65), 0.55)
    scuff = g.mapr(g.noise(25, 3, 0.6, seed=913, ru=1.0, rv=0.08), 0.62, 0.7)
    dust = g.mul(g.mapr(g.noise(2.2, 5, 0.6, seed=914), 0.54, 0.66), 0.35)
    pore = g.mapr(g.voronoi(220, seed=915), 0.1, 0.35)
    col = g.mix(bloom, base, '#33312f'); col = g.mix(dust, col, '#4a443c'); col = g.mix(g.mul(scuff, 0.5), col, '#2c2a28')
    rough = g.add(0.78, g.mul(scuff, -0.18), g.mul(dust, 0.1))
    height = g.add(g.mul(pore, 0.08), g.mul(scuff, -0.1), g.mul(big, 0.1))
    return dict(color=col, rough=rough, metal=0.0, height=height)


# name: (recipe, metres per repeat, relief depth in metres per height unit, cavity gain, cavity in albedo, cavity blur radius in metres)
MATS = {
    'enamel_black': (enamel_black, 1.0, 0.0018, 1.5, 0.3, 0.004),
    'enamel_green': (enamel_green, 1.0, 0.0018, 1.5, 0.3, 0.004),
    'enamel_red': (enamel_red, 1.0, 0.0018, 1.5, 0.3, 0.004),
    'enamel_white': (enamel_white, 1.0, 0.002, 1.4, 0.3, 0.005),
    'russia_iron': (russia_iron, 1.0, 0.001, 1.0, 0.2, 0.004),
    'brass': (brass, 0.5, 0.002, 1.2, 0.2, 0.002),
    'steel': (steel, 0.5, 0.0008, 1.0, 0.2, 0.002),
    'iron': (iron, 0.6, 0.0015, 1.6, 0.35, 0.003),
    'wood': (wood, 1.2, 0.004, 1.4, 0.35, 0.004),
    'grey': (grey, 1.2, 0.005, 1.4, 0.35, 0.004),
    'barn': (barn, 1.5, 0.004, 1.4, 0.35, 0.005),
    'boards_oxide': (boards_oxide, 1.2, 0.003, 1.3, 0.3, 0.003),
    'coach_maroon': (coach_maroon, 1.4, 0.003, 1.2, 0.25, 0.004),
    'coach_green': (coach_green, 1.4, 0.003, 1.2, 0.25, 0.004),
    'stage_yellow': (stage_yellow, 1.4, 0.003, 1.2, 0.25, 0.004),
    'carriage_paint': (carriage_paint, 1.0, 0.0008, 1.0, 0.15, 0.003),   # Part 24b
    'canvas': (canvas, 0.5, 0.0012, 1.6, 0.4, 0.002),
    'rubber': (rubber, 0.3, 0.0006, 1.2, 0.3, 0.002),
}


# ------------------------------------------------------------------ helpers
def _gpu(scn):
    scn.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        if prefs.compute_device_type in ('NONE', '') : raise RuntimeError('no GPU backend')
        scn.cycles.device = 'GPU'
    except Exception:
        scn.cycles.device = 'CPU'
    return scn.cycles.device

def _fimage(name, size):
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    return im

def _pixels(im, size):
    a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a)
    return a.reshape(size, size, 4)

def _write(name, rgb, path, quality=QUALITY):
    """Writes raw 0..1 values (rows bottom-up, Blender order) as an 8-bit WebP."""
    size = rgb.shape[0]
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((size, size, 4), np.float32); px[..., :3] = np.clip(rgb[..., :3], 0.0, 1.0)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = path; im.file_format = 'WEBP'
    try: im.save(filepath=path, quality=quality)
    except TypeError: im.save()
    bpy.data.images.remove(im)
    return os.path.getsize(path)

def _srgb(l):
    l = np.clip(l, 0.0, 1.0)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * np.power(l, 1 / 2.4) - 0.055)

def _blur(a, sigma):
    """Periodic Gaussian blur (the textures tile, so the blur wraps)."""
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.rfftfreq(a.shape[1])[None, :]
    k = np.exp(-2.0 * (math.pi ** 2) * (sigma ** 2) * (fy * fy + fx * fx))
    return np.fft.irfft2(np.fft.rfft2(a) * k, s=a.shape)

def _normal(h, k):
    """Tangent-space normal from height (rows bottom-up = +V). k = slope per height unit per pixel."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + 1.0)
    return np.stack([-dx * inv, -dy * inv, inv], -1)


# ------------------------------------------------------------------ material bakes
def _mat_scene():
    scn = bpy.data.scenes.get('SDV_MatBake') or bpy.data.scenes.new('SDV_MatBake')
    _gpu(scn); scn.cycles.samples = SAMPLES
    scn.view_settings.view_transform = 'Standard'
    ob = bpy.data.objects.get('SDV_BakePlane')
    if not ob:
        me = bpy.data.meshes.new('SDV_BakePlane'); me.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new(name='UVMap')
        for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = co
        ob = bpy.data.objects.new('SDV_BakePlane', me)
    if ob.name not in scn.collection.objects: scn.collection.objects.link(ob)
    return scn, ob

def bake_material(name, size=SIZE, samples=SAMPLES):
    """Builds the material, bakes colour / roughness / metalness / height, writes albedo, normal and ORM WebPs."""
    recipe, tile, depth, cav_gain, cav_alb, cav_r = MATS[name]
    os.makedirs(MAT_DIR, exist_ok=True)
    prev = bpy.context.window.scene
    scn, ob = _mat_scene(); scn.cycles.samples = samples
    bpy.context.window.scene = scn
    t0 = time.time()
    try:
        mat = bpy.data.materials.get('SDV_' + name) or bpy.data.materials.new('SDV_' + name)
        mat.use_nodes = True
        g = V(mat); out = recipe(g)
        ob.data.materials.clear(); ob.data.materials.append(mat)
        for o in scn.objects: o.select_set(False)
        ob.select_set(True); bpy.context.view_layer.objects.active = ob
        tex = g.n('ShaderNodeTexImage'); g.nt.nodes.active = tex
        ch, times = {}, {}
        for key in ('color', 'rough', 'metal', 'height'):
            im = _fimage(f'SDV_{name}_{key}', size); tex.image = im
            g.show(out[key])
            t1 = time.time(); bpy.ops.object.bake(type='EMIT', use_clear=True, margin=0); times[key] = round(time.time() - t1, 1)
            ch[key] = _pixels(im, size); bpy.data.images.remove(im)
        h = ch['height'][..., 0].astype(np.float64)
        k = depth * size / tile
        nrm = _normal(h, k)
        cav = np.clip(1.0 - (_blur(h, cav_r * size / tile) - h) * cav_gain, 0.3, 1.0)
        albedo = _srgb(ch['color'][..., :3] * (1.0 - cav_alb * (1.0 - cav))[..., None])
        rough = np.clip(ch['rough'][..., 0], 0.04, 1.0); metal = np.clip(ch['metal'][..., 0], 0.0, 1.0)
        orm = np.stack([cav, rough, metal], -1)
        sizes = {
            'albedo': _write(f'SDV_{name}_a', albedo, os.path.join(MAT_DIR, f'{name}_albedo.webp')),
            'normal': _write(f'SDV_{name}_n', nrm * 0.5 + 0.5, os.path.join(MAT_DIR, f'{name}_normal.webp'), 95),
            'orm': _write(f'SDV_{name}_o', orm, os.path.join(MAT_DIR, f'{name}_orm.webp'), 95),
        }
        return {'material': name, 'seconds': round(time.time() - t0, 1), 'bake': times, 'bytes': sizes, 'device': scn.cycles.device,
                'albedo_mean': [round(float(albedo[..., c].mean()), 3) for c in range(3)],
                'rough_mean': round(float(rough.mean()), 3), 'metal_mean': round(float(metal.mean()), 3),
                'cavity_mean': round(float(cav.mean()), 3), 'height_range': [round(float(h.min()), 3), round(float(h.max()), 3)],
                'normal_tilt': round(float(np.degrees(np.arccos(np.clip(nrm[..., 2], -1, 1))).mean()), 2)}
    finally:
        bpy.context.window.scene = prev

def bake_all(size=SIZE):
    return [bake_material(n, size) for n in MATS]


# ------------------------------------------------------------------ hair
HAIR = {
    # human hair: locks plus fine strands on and between them, gently waved, running along V
    'hair_fine': dict(locks=1500, lockR=0.0021, fine=3200, fineR=0.0009, length=(0.25, 0.7), wave=(0.003, 0.009), freq=(1.0, 3.0),
                      clumps=260, spread=0.012, tilt=0.05, stray=0.06, thickness=0.03, gap=0.32, seed=7),
    # horse manes and tails: longer, coarser, wavier
    'hair_coarse': dict(locks=1100, lockR=0.003, fine=1600, fineR=0.0013, length=(0.45, 0.95), wave=(0.006, 0.016), freq=(0.6, 2.0),
                        clumps=140, spread=0.02, tilt=0.04, stray=0.08, thickness=0.04, gap=0.28, seed=11),
}
PTS = 16

def _strands(P):
    """Strand points (N, PTS, 3) and radii (N, PTS) in tile units; strands may run past the tile (it wraps)."""
    rng = np.random.default_rng(P['seed'])
    C = P['clumps']
    cx, cy, cz = rng.random(C), rng.random(C), rng.random(C)
    cw = rng.uniform(0.4, 1.0, C) * P['spread']
    ca = rng.uniform(*P['wave'], C); cf = rng.uniform(*P['freq'], C); cph = rng.uniform(0, TAU, C); ct = rng.normal(0, P['tilt'], C)
    t = np.linspace(0.0, 1.0, PTS)[None, :]
    pos, rad = [], []
    for count, R, lift in ((P['locks'], P['lockR'], 0.0), (P['fine'], P['fineR'], 0.15)):
        k = rng.integers(0, C, count)
        L = rng.uniform(*P['length'], count)[:, None]
        y0 = (cy[k] + rng.uniform(-0.3, 0.3, count))[:, None]
        ox = (rng.normal(0, 1, count) * cw[k])[:, None]
        z = np.clip(cz[k] + rng.normal(0, 0.12, count) + lift, 0, 1)[:, None]
        r = (R * rng.uniform(0.7, 1.15, count))[:, None]
        stray = rng.random(count) < P['stray']
        own_t = np.where(stray, rng.normal(0, 0.25, count), rng.normal(0, 0.012, count))[:, None]
        own_a = rng.uniform(0, 0.002, count)[:, None]; own_f = rng.uniform(2, 6, count)[:, None]; own_p = rng.uniform(0, TAU, count)[:, None]
        Y = y0 + L * t
        dy = Y - cy[k][:, None]
        X = (cx[k][:, None] + ox * (1.0 - 0.45 * t) + ca[k][:, None] * np.sin(TAU * cf[k][:, None] * dy + cph[k][:, None])
             + np.tan(ct[k])[:, None] * dy + own_t * (Y - y0) + own_a * np.sin(TAU * own_f * t + own_p))
        Z = z * P['thickness'] + 0.0008 * np.sin(TAU * own_f * t * 0.5 + own_p)
        taper = np.clip(np.minimum(t * 5.0, (1.0 - t) * 3.5) + 0.12, 0.0, 1.0) ** 0.6
        pos.append(np.stack([X, Y, np.broadcast_to(Z, X.shape)], -1)); rad.append(r * taper)
    return np.concatenate(pos), np.concatenate(rad)

def _hair_material(name, kind, P):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
    N = lambda t: nt.nodes.new(t)
    L = lambda a, b: nt.links.new(a, b)
    def M(op, a, b=None):
        x = N('ShaderNodeMath'); x.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, bpy.types.NodeSocket): L(v, x.inputs[i])
            else: x.inputs[i].default_value = v
        return x.outputs[0]
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); em.inputs['Strength'].default_value = 1.0
    L(em.outputs['Emission'], out.inputs['Surface'])
    info = N('ShaderNodeHairInfo'); geo = N('ShaderNodeNewGeometry')
    sep = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], sep.inputs[0])
    if kind == 'normal':
        vm = N('ShaderNodeVectorMath'); vm.operation = 'MULTIPLY_ADD'
        L(geo.outputs['Normal'], vm.inputs[0]); vm.inputs[1].default_value = (0.5, 0.5, 0.5); vm.inputs[2].default_value = (0.5, 0.5, 0.5)
        L(vm.outputs[0], em.inputs['Color'])
    else:
        depth = M('ADD', M('MULTIPLY', M('MINIMUM', M('DIVIDE', sep.outputs[2], P['thickness']), 1.0), 0.28), 0.72)
        lum = M('ADD', M('MULTIPLY', M('POWER', info.outputs['Random'], 0.7), 0.4), 0.6)
        nsep = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Normal'], nsep.inputs[0])
        facing = M('ADD', M('MULTIPLY', nsep.outputs[2], 0.14), 0.86)
        nz = N('ShaderNodeTexNoise'); nz.noise_dimensions = '2D'; nz.inputs['Scale'].default_value = 6.0
        cmb = N('ShaderNodeCombineXYZ'); L(info.outputs['Intercept'], cmb.inputs[0]); L(M('MULTIPLY', info.outputs['Random'], 97.0), cmb.inputs[1])
        L(cmb.outputs[0], nz.inputs['Vector'])
        band = M('ADD', M('MULTIPLY', nz.outputs['Fac'], 0.16), 0.92)
        v = M('MULTIPLY', M('MULTIPLY', M('MULTIPLY', lum, depth), facing), band)
        L(v, em.inputs['Color'])
    return mat

def _hair_scene(size, samples):
    scn = bpy.data.scenes.get('SDV_HairBake') or bpy.data.scenes.new('SDV_HairBake')
    _gpu(scn); scn.cycles.samples = samples; scn.cycles.use_denoising = False
    try: scn.cycles.use_adaptive_sampling = False
    except Exception: pass
    scn.cycles.max_bounces = 0; scn.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; scn.cycles.filter_width = 1.0
    scn.cycles_curves.shape = 'THICK'; scn.cycles_curves.subdivisions = 3
    scn.render.resolution_x = scn.render.resolution_y = size; scn.render.resolution_percentage = 100
    scn.render.film_transparent = False
    scn.view_settings.view_transform = 'Standard'; scn.view_settings.look = 'None'; scn.view_settings.exposure = 0; scn.view_settings.gamma = 1
    st = scn.render.image_settings; st.file_format = 'OPEN_EXR'; st.color_depth = '32'; st.exr_codec = 'ZIP'
    cam = bpy.data.objects.get('SDV_HairCam')
    if not cam:
        cd = bpy.data.cameras.new('SDV_HairCam'); cd.type = 'ORTHO'; cd.ortho_scale = 1.0; cd.clip_start = 0.01; cd.clip_end = 20
        cam = bpy.data.objects.new('SDV_HairCam', cd)
    cam.location = (0.5, 0.5, 5.0); cam.rotation_euler = (0, 0, 0)
    if cam.name not in scn.collection.objects: scn.collection.objects.link(cam)
    scn.camera = cam
    if not scn.world: scn.world = bpy.data.worlds.new('SDV_HairWorld')
    scn.world.use_nodes = True
    return scn

def _set_bg(scn, rgb):
    bg = scn.world.node_tree.nodes.get('Background') or scn.world.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (*rgb, 1.0); bg.inputs['Strength'].default_value = 1.0
    out = scn.world.node_tree.nodes.get('World Output') or scn.world.node_tree.nodes.new('ShaderNodeOutputWorld')
    if not bg.outputs['Background'].links: scn.world.node_tree.links.new(bg.outputs['Background'], out.inputs['Surface'])

def _render(scn, path, size):
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scn.name)
    im = bpy.data.images.load(path, check_existing=False)
    a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(size, size, 4)

def bake_hair(name, size=SIZE, samples=32):
    """Generates the strands, renders luminance and normals top-down, writes the two hair WebPs."""
    P = HAIR[name]
    os.makedirs(HAIR_DIR, exist_ok=True)
    prev = bpy.context.window.scene
    scn = _hair_scene(size, samples)
    bpy.context.window.scene = scn
    t0 = time.time()
    try:
        pos, rad = _strands(P)
        n = pos.shape[0]
        old = bpy.data.hair_curves.get('SDV_Hair_' + name)
        if old: bpy.data.hair_curves.remove(old)
        cu = bpy.data.hair_curves.new('SDV_Hair_' + name)
        cu.add_curves([PTS] * n)
        cu.position_data.foreach_set('vector', pos.astype(np.float32).ravel())
        ra = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
        ra.data.foreach_set('value', rad.astype(np.float32).ravel())
        m_alb = _hair_material('SDV_HairAlbedo', 'albedo', P); m_nrm = _hair_material('SDV_HairNormal', 'normal', P)
        cu.materials.clear(); cu.materials.append(m_alb)
        obs = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                ob = bpy.data.objects.new(f'SDV_Hair_{name}_{dx}_{dy}', cu); ob.location = (dx, dy, 0.0)
                scn.collection.objects.link(ob); obs.append(ob)
        tmp = bpy.app.tempdir or os.path.join(_ROOT, '.cache')
        os.makedirs(tmp, exist_ok=True)
        _set_bg(scn, (P['gap'],) * 3)
        alb = _render(scn, os.path.join(tmp, f'sdv_{name}_alb.exr'), size)
        cu.materials[0] = m_nrm; _set_bg(scn, (0.5, 0.5, 1.0))
        nr = _render(scn, os.path.join(tmp, f'sdv_{name}_nrm.exr'), size)
        lum = np.clip(alb[..., 0], 0.0, 1.0)
        nv = nr[..., :3] * 2.0 - 1.0
        nv /= np.maximum(np.linalg.norm(nv, axis=-1, keepdims=True), 1e-6)
        nv[..., 2] = np.maximum(nv[..., 2], 0.05)
        nv /= np.linalg.norm(nv, axis=-1, keepdims=True)
        sizes = {
            'albedo': _write(f'SDV_{name}_a', np.repeat(lum[..., None], 3, -1), os.path.join(HAIR_DIR, f'{name}_albedo.webp'), 94),
            'normal': _write(f'SDV_{name}_n', nv * 0.5 + 0.5, os.path.join(HAIR_DIR, f'{name}_normal.webp'), 95),
        }
        for ob in obs: bpy.data.objects.remove(ob)
        return {'hair': name, 'strands': int(n), 'seconds': round(time.time() - t0, 1), 'bytes': sizes, 'device': scn.cycles.device,
                'lum_mean': round(float(lum.mean()), 3), 'lum_p5_p95': [round(float(np.percentile(lum, 5)), 3), round(float(np.percentile(lum, 95)), 3)],
                'normal_tilt': round(float(np.degrees(np.arccos(np.clip(nv[..., 2], -1, 1))).mean()), 2)}
    finally:
        bpy.context.window.scene = prev


def cleanup():
    """Removes the bake scenes and everything this script created (all prefixed SDV_)."""
    for sn in ('SDV_MatBake', 'SDV_HairBake'):
        scn = bpy.data.scenes.get(sn)
        if scn: bpy.data.scenes.remove(scn)
    for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.hair_curves, bpy.data.cameras, bpy.data.worlds):
        for item in [i for i in coll if i.name.startswith('SDV_')]: coll.remove(item)

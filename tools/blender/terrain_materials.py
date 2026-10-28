"""
Sundown Trail: realistic terrain ground textures, baked in Blender (5.x) for the splat material.

Each layer is a procedural Cycles material. Every noise is evaluated on a flat 4D torus, so each bake tiles
seamlessly. For every layer this writes two 1024 px WebP files into assets/terrain/:
  <layer>_albedo.webp  base colour (sRGB)
  <layer>_nrm.webp     R, G = tangent-space normal X, Y (OpenGL, +Y = +V), B = roughness (linear)

Run inside Blender (the Sundown Trail build sessions do this through the Blender MCP):
    ns = {}; exec(open(r"E:/sundown-trail/tools/blender/terrain_materials.py").read(), ns)
    ns["bake_layer"]("dirt")      # or ns["bake_all"]()
    ns["cleanup"]()               # removes the bake scene and its data again
The bake happens in its own scene ("SD_TerrainBake"); whatever scene you have open is left alone.
"""
import bpy, math, os, time
import numpy as np

TAU = math.tau
OUTDIR = os.environ.get('SD_TERRAIN_OUT', r"E:\sundown-trail\assets\terrain")  # set SD_TERRAIN_OUT for another project path
SIZE = 1024
SAMPLES = 4


def lin(h):
    """sRGB hex → linear RGB (Blender colour ramps work in linear)."""
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


class G:
    """A tiny node-building DSL around one material's node tree."""

    def __init__(s, mat):
        s.nt = mat.node_tree; s.nt.nodes.clear()
        s.out = s.n('ShaderNodeOutputMaterial'); s.bsdf = s.n('ShaderNodeBsdfPrincipled')
        s.L(s.bsdf.outputs['BSDF'], s.out.inputs['Surface'])
        tc = s.n('ShaderNodeTexCoord'); sep = s.n('ShaderNodeSeparateXYZ'); s.L(tc.outputs['UV'], sep.inputs[0])
        s.u, s.v = sep.outputs[0], sep.outputs[1]
        a = s.m('MULTIPLY', s.u, TAU); b = s.m('MULTIPLY', s.v, TAU)
        s.ca, s.sa, s.cb, s.sb = s.m('COSINE', a), s.m('SINE', a), s.m('COSINE', b), s.m('SINE', b)

    # --- plumbing
    def n(s, t): return s.nt.nodes.new(t)
    def L(s, a, b): s.nt.links.new(a, b)
    def put(s, sock, val):
        if isinstance(val, bpy.types.NodeSocket): s.L(val, sock)
        elif isinstance(val, str): sock.default_value = lin(val) + (1.0,)
        else: sock.default_value = val
    def m(s, op, a, b=None, clamp=False):
        x = s.n('ShaderNodeMath'); x.operation = op; x.use_clamp = clamp
        s.put(x.inputs[0], a)
        if b is not None: s.put(x.inputs[1], b)
        return x.outputs[0]
    def add(s, *vals):
        acc = vals[0]
        for v in vals[1:]: acc = s.m('ADD', acc, v)
        return acc
    def mul(s, a, b): return s.m('MULTIPLY', a, b)
    def sub(s, a, b): return s.m('SUBTRACT', a, b)
    def wave(s, along, k, warp=None, amount=0.0):
        """0..1 sine bands, k (integer) repeats per tile along 'u' or 'v', optionally warped."""
        t = s.mul(s.u if along == 'u' else s.v, TAU * k)
        if warp is not None: t = s.add(t, s.mul(warp, amount))
        return s.add(s.mul(s.m('SINE', t), 0.5), 0.5)

    # --- seamless textures
    def coords(s, seed=0, ru=1.0, rv=1.0):
        comb = s.n('ShaderNodeCombineXYZ')
        s.L(s.add(s.mul(s.ca, ru), seed * 1.7), comb.inputs[0])
        s.L(s.add(s.mul(s.sa, ru), seed * 3.1), comb.inputs[1])
        s.L(s.add(s.mul(s.cb, rv), seed * 5.3), comb.inputs[2])
        return comb.outputs[0], s.add(s.mul(s.sb, rv), seed * 2.3)
    def noise(s, scale, detail=4.0, rough=0.55, seed=0, distortion=0.0, ru=1.0, rv=1.0):
        x = s.n('ShaderNodeTexNoise'); x.noise_dimensions = '4D'
        v, w = s.coords(seed, ru, rv); s.L(v, x.inputs['Vector']); s.L(w, x.inputs['W'])
        x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail
        x.inputs['Roughness'].default_value = rough; x.inputs['Distortion'].default_value = distortion
        return x.outputs['Fac']
    def voronoi(s, scale, feature='F1', seed=0, rand=1.0, out='Distance'):
        x = s.n('ShaderNodeTexVoronoi'); x.voronoi_dimensions = '4D'; x.feature = feature
        v, w = s.coords(seed); s.L(v, x.inputs['Vector']); s.L(w, x.inputs['W'])
        x.inputs['Scale'].default_value = scale; x.inputs['Randomness'].default_value = rand
        return x.outputs[out]
    def chan(s, color, i=0):
        sep = s.n('ShaderNodeSeparateColor'); s.L(color, sep.inputs[0]); return sep.outputs[i]

    # --- shaping
    def ramp(s, fac, stops):
        x = s.n('ShaderNodeValToRGB'); el = x.color_ramp.elements
        while len(el) > len(stops): el.remove(el[-1])
        while len(el) < len(stops): el.new(0.5)
        for e, (p, c) in zip(el, stops):
            col = lin(c) if isinstance(c, str) else c
            e.position = p; e.color = (col[0], col[1], col[2], 1.0)
        s.put(x.inputs['Fac'], fac); return x.outputs['Color']
    def mapr(s, val, a, b, c=0.0, d=1.0):
        x = s.n('ShaderNodeMapRange'); x.interpolation_type = 'SMOOTHSTEP'; x.clamp = True
        s.put(x.inputs['Value'], val); x.inputs['From Min'].default_value = a; x.inputs['From Max'].default_value = b
        x.inputs['To Min'].default_value = c; x.inputs['To Max'].default_value = d
        return x.outputs['Result']
    def mix(s, fac, a, b, blend='MIX'):
        x = s.n('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = blend
        ins = {i.identifier: i for i in x.inputs}
        s.put(ins['Factor_Float'], fac); s.put(ins['A_Color'], a); s.put(ins['B_Color'], b)
        return [o for o in x.outputs if o.identifier == 'Result_Color'][0]
    def finish(s, color, rough, height, strength=0.6, distance=0.02):
        s.put(s.bsdf.inputs['Base Color'], color); s.put(s.bsdf.inputs['Roughness'], rough)
        bump = s.n('ShaderNodeBump'); bump.inputs['Strength'].default_value = strength; bump.inputs['Distance'].default_value = distance
        s.put(bump.inputs['Height'], height); s.L(bump.outputs['Normal'], s.bsdf.inputs['Normal'])


# ------------------------------------------------------------------ recipes (Bible §7 palettes)
def dirt(g):
    # In 4D, Voronoi F1 distances run ~0.3 (5th percentile) to ~0.8; distance-to-edge ~0.01 to 0.17.
    big, mid = g.noise(1.6, 6, 0.6, seed=1), g.noise(7, 6, 0.62, seed=2)
    grit = g.noise(110, 3, 0.7, seed=3)
    damp = g.mapr(g.noise(2.2, 4, 0.55, seed=13), 0.58, 0.72)            # darker, damper hollows
    crackmask = g.mapr(g.noise(4, 4, 0.6, seed=10), 0.55, 0.7)            # dry cracks only in some patches
    seam = g.mul(g.sub(1.0, g.mapr(g.voronoi(9, 'DISTANCE_TO_EDGE', seed=9), 0.0, 0.012)), g.mul(crackmask, g.sub(1.0, damp)))
    rock = g.mul(g.mapr(g.voronoi(12, seed=14), 0.36, 0.3), g.mapr(g.noise(6, 2, 0.5, seed=15), 0.55, 0.62))   # a few fist-sized stones
    peb = g.mul(g.mapr(g.voronoi(30, seed=4), 0.42, 0.32), g.mapr(g.noise(18, 2, 0.5, seed=5), 0.45, 0.55))
    small = g.mul(g.mapr(g.voronoi(75, seed=6), 0.4, 0.3), g.mapr(g.noise(30, 2, 0.5, seed=7), 0.4, 0.5))
    debris = g.mul(g.mapr(g.voronoi(140, seed=11), 0.36, 0.3), g.mapr(g.noise(12, 2, 0.5, seed=12), 0.5, 0.6))
    t = g.add(g.mul(big, 0.5), g.mul(mid, 0.32), g.mul(grit, 0.18))
    soil = g.ramp(t, [(0.3, '#4a3624'), (0.42, '#664c33'), (0.55, '#86664a'), (0.68, '#a3825d'), (0.8, '#b8996f')])
    soil = g.mix(g.mul(damp, 0.45), soil, '#3f2e1f')
    soil = g.mix(g.mul(seam, 0.55), soil, '#3e2d1e')
    stone = g.ramp(g.noise(40, 3, 0.6, seed=8), [(0.3, '#5f574d'), (0.5, '#8b8172'), (0.7, '#b3a792')])
    big_stone = g.ramp(g.noise(25, 4, 0.6, seed=16), [(0.3, '#6a6156'), (0.55, '#94897a'), (0.75, '#bdb19c')])
    col = g.mix(debris, g.mix(small, g.mix(peb, g.mix(rock, soil, big_stone), stone), '#a09482'), '#2e2418')
    h = g.add(g.mul(big, 0.3), g.mul(mid, 0.2), g.mul(grit, 0.1), g.mul(seam, -0.2), g.mul(damp, -0.1),
              g.mul(rock, 1.0), g.mul(peb, 0.6), g.mul(small, 0.25))
    g.finish(col, g.sub(g.sub(0.95, g.mul(peb, 0.18)), g.mul(damp, 0.15)), h, 0.9, 0.05)

def road(g):
    # Packed wagon road: dusty, trampled by hooves, gravel worked into it, fine dry cracks.
    big, mid, fine = g.noise(1.2, 5, 0.55, seed=11), g.noise(9, 5, 0.6, seed=12), g.noise(90, 3, 0.7, seed=13)
    grav = g.mul(g.mapr(g.voronoi(85, seed=14), 0.42, 0.32), g.mapr(g.noise(20, 2, 0.5, seed=15), 0.4, 0.55))
    hoof = g.mul(g.mapr(g.voronoi(24, seed=16), 0.36, 0.28), g.mapr(g.noise(9, 2, 0.5, seed=17), 0.48, 0.6))   # hoof dents
    crack = g.mul(g.sub(1.0, g.mapr(g.voronoi(14, 'DISTANCE_TO_EDGE', seed=18), 0.0, 0.008)), g.mapr(g.noise(3, 3, 0.5, seed=19), 0.55, 0.7))
    dust = g.mapr(g.noise(3, 4, 0.55, seed=20), 0.5, 0.7)                  # pale drifts of dust
    t = g.add(g.mul(big, 0.5), g.mul(mid, 0.35), g.mul(fine, 0.15))
    col = g.ramp(t, [(0.3, '#77604a'), (0.45, '#937659'), (0.6, '#ae9271'), (0.75, '#c2a985'), (0.88, '#cfb894')])
    col = g.mix(g.mul(dust, 0.4), col, '#d6c3a0')
    col = g.mix(g.mul(hoof, 0.5), col, '#6b5640')
    col = g.mix(g.mul(crack, 0.5), col, '#5c4834')
    col = g.mix(grav, col, '#7c6f60')
    h = g.add(g.mul(big, 0.15), g.mul(mid, 0.15), g.mul(fine, 0.1), g.mul(grav, 0.4), g.mul(hoof, -0.5), g.mul(crack, -0.15))
    g.finish(col, g.sub(0.92, g.mul(grav, 0.1)), h, 0.8, 0.04)

def _grass(g, blades, tone, soil, seed):
    # Matted, sun-dried blades seen from above: fine streaks in two directions crossing, dark gaps between them,
    # grouped into tufts that each have their own shade, with seeds and twigs scattered through.
    a = g.noise(150, 4, 0.75, seed=seed, ru=0.12, rv=1.0)
    b = g.noise(150, 4, 0.75, seed=seed + 1, ru=1.0, rv=0.12)
    c = g.noise(80, 4, 0.7, seed=seed + 2, ru=0.25, rv=1.0)
    lay = g.mapr(g.noise(2.5, 3, 0.5, seed=seed + 3), 0.25, 0.75)        # which way the grass lies in each patch
    strands = g.m('MAXIMUM', g.mul(a, g.sub(1.2, lay)), g.mul(b, g.add(0.2, lay)))
    strands = g.m('MAXIMUM', strands, g.mul(c, 0.9))
    blade = g.mapr(strands, 0.42, 0.68)                                   # crisp blades, dark gaps
    tuft = g.mapr(g.voronoi(20, seed=seed + 7), 0.75, 0.3)                # mounded tufts, tips catch the light
    shade = g.chan(g.voronoi(20, seed=seed + 7, out='Color'), 0)          # each tuft a slightly different shade
    clump = g.noise(6, 5, 0.6, seed=seed + 4)
    gap = g.mapr(g.noise(16, 4, 0.65, seed=seed + 5), 0.7, 0.8)           # soil showing through, here and there
    seeds = g.mul(g.mapr(g.voronoi(160, seed=seed + 8), 0.33, 0.28), g.mapr(g.noise(10, 2, 0.5, seed=seed + 9), 0.5, 0.6))
    col = g.ramp(g.add(g.mul(blade, 0.55), g.mul(tuft, 0.2), g.mul(clump, 0.1), 0.08), blades)
    col = g.mix(0.3, col, g.ramp(g.noise(1.3, 3, 0.5, seed=seed + 6), tone), 'MULTIPLY')
    col = g.mix(0.35, col, g.ramp(shade, [(0.0, '#c9c2a8'), (1.0, '#ffffff')]), 'MULTIPLY')
    col = g.mix(gap, col, soil)
    col = g.mix(g.mul(seeds, 0.7), col, '#3a2c1a')
    h = g.add(g.mul(blade, 0.5), g.mul(tuft, 0.45), g.mul(clump, 0.25), g.mul(gap, -0.45))
    g.finish(col, g.sub(0.92, g.mul(blade, 0.06)), h, 1.0, 0.045)

def grass(g):
    _grass(g, [(0.1, '#2c3418'), (0.35, '#4b5726'), (0.6, '#6f7a36'), (0.8, '#8f9448'), (0.95, '#b0ad66')], [(0.3, '#d8e0b8'), (0.7, '#ffffff')], '#4e3f29', 21)

def dryGrass(g):
    _grass(g, [(0.1, '#4e3f22'), (0.32, '#86703d'), (0.55, '#b39552'), (0.75, '#cfb575'), (0.92, '#e6d6a3')], [(0.3, '#e8dcc0'), (0.7, '#ffffff')], '#5c4a30', 31)

def granite(g):
    spv = g.chan(g.voronoi(110, seed=41, out='Color'), 0)                # crystals: feldspar, quartz, mica
    grains = g.ramp(spv, [(0.0, '#2f3034'), (0.2, '#62636a'), (0.5, '#8f9095'), (0.78, '#bdb9b2'), (0.95, '#e4dfd8')])
    big, mid = g.noise(1.3, 7, 0.62, seed=42), g.noise(5, 6, 0.6, seed=43)
    tone = g.ramp(g.add(g.mul(big, 0.65), g.mul(mid, 0.35)), [(0.3, '#3d3f44'), (0.45, '#5f6268'), (0.58, '#80838a'), (0.7, '#a3a4a6'), (0.82, '#bdbab5')])
    col = g.mix(0.22, tone, grains)
    joint = g.mapr(g.noise(1.8, 6, 0.6, seed=44, distortion=0.4), 0.488, 0.512)   # a few long joints, not a crack network
    joint = g.sub(1.0, g.m('ABSOLUTE', g.sub(g.mul(joint, 2.0), 1.0)))
    hair = g.mul(g.sub(1.0, g.m('ABSOLUTE', g.sub(g.mul(g.mapr(g.noise(9, 4, 0.6, seed=45), 0.497, 0.503), 2.0), 1.0))), 0.5)
    stain = g.mapr(g.noise(3, 5, 0.6, seed=48, ru=1.0, rv=0.2), 0.55, 0.75)       # vertical weathering streaks
    col = g.mix(g.mul(stain, 0.35), col, '#4a4036')
    col = g.mix(g.m('MAXIMUM', joint, hair), col, '#222225')
    lichen = g.mul(g.mapr(g.noise(4, 5, 0.6, seed=46), 0.62, 0.7), g.mapr(g.noise(28, 3, 0.55, seed=47), 0.4, 0.6))
    col = g.mix(g.mul(lichen, 0.65), col, '#9a9658')
    h = g.add(g.mul(big, 0.65), g.mul(mid, 0.3), g.mul(spv, 0.04), g.mul(joint, -0.6), g.mul(hair, -0.2))
    g.finish(col, g.add(0.7, g.mul(spv, 0.14)), h, 0.75, 0.06)

def _strata(g, stops, seed):
    # Irregular bedding: noise that varies along V (height on a cliff) far faster than along U.
    beds = g.noise(5, 5, 0.58, seed=seed, ru=0.12, rv=1.0)
    thin = g.noise(24, 3, 0.6, seed=seed + 4, ru=0.35, rv=1.0)
    grain = g.noise(28, 5, 0.68, seed=seed + 1)
    blotch = g.noise(2, 4, 0.55, seed=seed + 5)
    pits = g.mul(g.mapr(g.voronoi(6, seed=seed + 2), 0.42, 0.32), g.mapr(g.noise(3, 3, 0.5, seed=seed + 3), 0.5, 0.62))
    varnish = g.mapr(g.noise(3, 5, 0.6, seed=seed + 6, ru=1.0, rv=0.4), 0.58, 0.78)    # soft dark streaks running down
    col = g.ramp(g.add(g.mul(beds, 0.5), g.mul(thin, 0.06), g.mul(blotch, 0.14), g.mul(grain, 0.3)), stops)
    col = g.mix(g.mul(varnish, 0.25), col, '#3b2516')
    col = g.mix(g.mul(pits, 0.25), col, '#4a2c1a')
    ledge = g.mapr(beds, 0.45, 0.6)
    h = g.add(g.mul(ledge, 0.55), g.mul(thin, 0.12), g.mul(grain, 0.12), g.mul(blotch, 0.15), g.mul(pits, -0.15))
    g.finish(col, 0.86, h, 0.7, 0.05)

def sandstone(g):
    _strata(g, [(0.22, '#5c4632'), (0.36, '#7e6046'), (0.48, '#9b7b58'), (0.58, '#b39470'), (0.68, '#8f7154'), (0.78, '#c7ab86'), (0.88, '#dcc6a2')], 51)

def redrock(g):
    _strata(g, [(0.22, '#4d2214'), (0.34, '#7a3620'), (0.44, '#9c4a2b'), (0.52, '#b45d36'), (0.6, '#a4502f'), (0.68, '#c9875a'), (0.76, '#8a4128'), (0.86, '#d8aa80')], 61)

def sand(g):
    warp = g.noise(2, 3, 0.5, seed=71)
    rip = g.wave('u', 14, warp, 7.0)
    grains, patch = g.noise(120, 2, 0.5, seed=72), g.noise(1.5, 4, 0.55, seed=73)
    col = g.ramp(g.add(g.mul(rip, 0.1), g.mul(patch, 0.6), g.mul(grains, 0.3)), [(0.3, '#a9693a'), (0.5, '#c9824a'), (0.7, '#dba068'), (0.85, '#e6b47f')])
    peb = g.mul(g.mapr(g.voronoi(60, seed=74), 0.4, 0.31), g.mapr(g.noise(10, 2, 0.5, seed=75), 0.55, 0.65))
    col = g.mix(peb, col, '#7a5a3e')
    h = g.add(g.mul(rip, 0.5), g.mul(grains, 0.08), g.mul(patch, 0.2), g.mul(peb, 0.3))
    g.finish(col, 0.95, h, 0.5, 0.03)

def snow(g):
    lumps, grains = g.noise(2.2, 5, 0.55, seed=81), g.noise(150, 2, 0.5, seed=82)
    wind = g.wave('v', 10, g.noise(2, 3, 0.5, seed=83), 3.0)
    col = g.ramp(g.add(g.mul(lumps, 0.6), g.mul(grains, 0.4)), [(0.3, '#d5dee8'), (0.55, '#e9eef3'), (0.8, '#f7f9fb')])
    h = g.add(g.mul(lumps, 0.6), g.mul(wind, 0.15), g.mul(grains, 0.05))
    g.finish(col, g.add(0.55, g.mul(grains, 0.25)), h, 0.4, 0.04)

def salt(g):
    ridge = g.sub(1.0, g.mapr(g.voronoi(5, 'DISTANCE_TO_EDGE', seed=91), 0.0, 0.04))
    plate = g.noise(20, 3, 0.5, seed=92)
    dust = g.mapr(g.noise(3, 4, 0.55, seed=93), 0.55, 0.7)
    col = g.ramp(plate, [(0.3, '#e3dccb'), (0.7, '#f2ede2')])
    col = g.mix(g.mul(dust, 0.5), g.mix(g.mul(ridge, 0.6), col, '#cdbfa2'), '#b9a888')
    h = g.add(g.mul(ridge, 0.7), g.mul(plate, 0.15))
    g.finish(col, 0.8, h, 0.6, 0.03)

RECIPES = {'grass': grass, 'dryGrass': dryGrass, 'dirt': dirt, 'road': road, 'granite': granite,
           'sand': sand, 'snow': snow, 'salt': salt, 'sandstone': sandstone, 'redrock': redrock}


# ------------------------------------------------------------------ baking
def _scene():
    scn = bpy.data.scenes.get('SD_TerrainBake') or bpy.data.scenes.new('SD_TerrainBake')
    scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.cycles.samples = SAMPLES
    scn.view_settings.view_transform = 'Standard'
    ob = bpy.data.objects.get('SD_BakePlane')
    if not ob:
        me = bpy.data.meshes.new('SD_BakePlane'); me.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new(name='UVMap')
        for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = co
        ob = bpy.data.objects.new('SD_BakePlane', me)
    if ob.name not in scn.collection.objects: scn.collection.objects.link(ob)
    return scn, ob

def _image(name, size, noncolor):
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'
    return im

def _save(im, path):
    im.filepath_raw = path; im.file_format = 'WEBP'
    try: im.save(filepath=path, quality=92)
    except TypeError: im.save()
    return os.path.getsize(path)

def bake_layer(name, size=SIZE):
    """Builds the material, bakes colour, roughness and normal, writes the two WebP files. Returns stats."""
    os.makedirs(OUTDIR, exist_ok=True)
    prev = bpy.context.window.scene
    scn, ob = _scene()
    bpy.context.window.scene = scn
    try:
        mat = bpy.data.materials.get('SD_' + name) or bpy.data.materials.new('SD_' + name)
        mat.use_nodes = True
        g = G(mat); RECIPES[name](g)
        ob.data.materials.clear(); ob.data.materials.append(mat)
        for o in scn.objects: o.select_set(False)
        ob.select_set(True); bpy.context.view_layer.objects.active = ob
        tex = g.n('ShaderNodeTexImage'); g.nt.nodes.active = tex
        imgs, times = {}, {}
        for kind, key, nc in (('DIFFUSE', 'alb', False), ('ROUGHNESS', 'rgh', True), ('NORMAL', 'nrm', True)):
            im = _image(f'SD_{name}_{key}', size, nc); tex.image = im
            kw = dict(type=kind, use_clear=True, margin=0)
            if kind == 'DIFFUSE': kw['pass_filter'] = {'COLOR'}
            if kind == 'NORMAL': kw['normal_space'] = 'TANGENT'
            t0 = time.time(); bpy.ops.object.bake(**kw); times[key] = round(time.time() - t0, 1)
            imgs[key] = im
        n = size * size * 4
        nrm = np.empty(n, np.float32); imgs['nrm'].pixels.foreach_get(nrm)
        rgh = np.empty(n, np.float32); imgs['rgh'].pixels.foreach_get(rgh)
        alb = np.empty(n, np.float32); imgs['alb'].pixels.foreach_get(alb)
        pack = nrm.copy(); pack[2::4] = rgh[0::4]; pack[3::4] = 1.0
        pk = _image(f'SD_{name}_pack', size, True); pk.pixels.foreach_set(pack)
        sizes = {'albedo': _save(imgs['alb'], os.path.join(OUTDIR, f'{name}_albedo.webp')),
                 'nrm': _save(pk, os.path.join(OUTDIR, f'{name}_nrm.webp'))}
        return {'layer': name, 'seconds': times, 'bytes': sizes,
                'albedo_mean': [round(float(alb[c::4].mean()), 3) for c in range(3)],
                'rough_mean': round(float(rgh[0::4].mean()), 3),
                'normal_xy_std': round(float(np.hypot(nrm[0::4] - 0.5, nrm[1::4] - 0.5).mean()), 3)}
    finally:
        bpy.context.window.scene = prev

def bake_all(size=SIZE):
    return [bake_layer(name, size) for name in RECIPES]

def cleanup():
    """Removes the bake scene, plane, materials and images this script created."""
    scn = bpy.data.scenes.get('SD_TerrainBake')
    if scn: bpy.data.scenes.remove(scn)
    for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in [i for i in coll if i.name.startswith('SD_')]: coll.remove(item)

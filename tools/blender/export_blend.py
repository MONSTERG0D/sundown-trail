"""
Sundown Trail: save the castle and temple kits as .blend files you can open in Blender (Part 26c).

The kits (castle_kit.py, temple_kit.py) are built straight from code and exported to the game; these files are for
looking at them, rendering them, or modelling on top of them. Each file holds:
  - every part of the kit in a row (collection "Parts"), at the near level of detail;
  - the parts put together as they stand in the game (collection "Assembled"): Falkenrath's castle with its towers,
    walls, gatehouse, keep, hall and well, and the town's houses and fountain round it; or the Temple of the Quiet
    Rain's courtyard with its gate, walls, moon gates, hall, burner, lanterns, the pagoda, the pavilion by the hot
    springs and the little bridge;
  - real materials made from the game's baked textures (box-projected, so no UVs are needed), packed into the file;
  - a sun, a sky, a ground and a camera, so F12 renders straight away.
The game's frame is Y-up; the parts are stood up with a 90° turn about X, as the kits' own previews do.

Run inside Blender (your open file is left as it is: the scene is built aside, written out, then removed):
    ns = {"__file__": r"E:/sundown-trail/tools/blender/export_blend.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["save_castle_blend"]()     # → E:/sundown-trail/blender/Falkenrath.blend
    ns["save_temple_blend"]()     # → E:/sundown-trail/blender/JadeHollow_Temple.blend
"""
import os, math
import bpy

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/export_blend.py"))
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
MATDIR = os.path.join(ROOT, 'assets', 'materials')
OUTDIR = os.path.join(ROOT, 'blender')
PI = math.pi

# material key → (baked set or None, tint or colour (linear), roughness, metallic, emission strength)
CASTLE_LOOK = {
    'stone': ('castle_stone', (1, 1, 1), None, None, 0), 'stoneDark': ('castle_stone', (0.36, 0.34, 0.31), None, None, 0),
    'slate': ('slate_roof', (1, 1, 1), None, None, 0), 'roof': ('slate_roof', (1, 1, 1), None, None, 0), 'clay': ('clay_tile', (1, 1, 1), None, None, 0),
    'plaster': ('plaster', (0.9, 0.78, 0.5), None, None, 0), 'timber': ('wood', (0.1, 0.05, 0.025), None, None, 0), 'wood': ('wood', (0.43, 0.25, 0.11), None, None, 0),
    'iron': ('iron', (1, 1, 1), None, None, 0), 'gold': (None, (0.58, 0.36, 0.04), 0.35, 0.85, 0), 'glass': (None, (0.012, 0.022, 0.03), 0.1, 0.5, 0),
    'flag': ('canvas', (0.33, 0.012, 0.018), None, None, 0), 'flagGold': ('canvas', (0.75, 0.48, 0.07), None, None, 0),
    'flowers': (None, (0.58, 0.03, 0.04), 0.7, 0, 0), 'leaf': (None, (0.08, 0.2, 0.025), 0.75, 0, 0), 'water': (None, (0.15, 0.38, 0.42), 0.05, 0.1, 0),
    'bronze': (None, (0.1, 0.19, 0.13), 0.45, 0.7, 0), 'void': (None, (0.005, 0.005, 0.005), 1, 0, 0),
}
TEMPLE_LOOK = {
    'stone': ('stone_ashlar', (0.85, 0.84, 0.8), None, None, 0), 'stoneDark': ('stone_ashlar', (0.42, 0.41, 0.4), None, None, 0),
    'plaster': ('plaster', (0.95, 0.92, 0.84), None, None, 0), 'tile': ('temple_tile', (1, 1, 1), None, None, 0),
    'lacquer': (None, (0.32, 0.016, 0.01), 0.38, 0, 0), 'lacquerDark': (None, (0.02, 0.004, 0.003), 0.4, 0, 0), 'teal': (None, (0.01, 0.12, 0.1), 0.55, 0, 0),
    'gold': (None, (0.58, 0.36, 0.04), 0.35, 0.85, 0), 'wood': ('wood', (0.15, 0.04, 0.02), None, None, 0),
    'paper': (None, (0.85, 0.78, 0.6), 0.85, 0, 0.6), 'paperRed': (None, (0.6, 0.02, 0.01), 0.7, 0, 2.0),
    'bronze': (None, (0.1, 0.19, 0.13), 0.45, 0.7, 0), 'iron': ('iron', (1, 1, 1), None, None, 0), 'void': (None, (0.005, 0.005, 0.005), 1, 0, 0),
    'water': (None, (0.2, 0.42, 0.42), 0.05, 0.1, 0),
}


def _tile_sizes():
    ns = {'__name__': 'sd_temple_materials', '__file__': os.path.join(_HERE, 'temple_materials.py')}
    exec(open(ns['__file__'], encoding='utf-8').read(), ns)
    return {k: v[1] for k, v in ns['MATS'].items()}


def _image(path, colour):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return im


def make_material(name, look, tiles):
    baked, col, rough, metal, emit = look
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (500, 0)
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); bs.location = (200, 0)
    nt.links.new(bs.outputs[0], out.inputs[0])
    if baked and os.path.exists(os.path.join(MATDIR, f'{baked}_albedo.webp')):
        tc = nt.nodes.new('ShaderNodeTexCoord'); tc.location = (-1100, 0)
        mp = nt.nodes.new('ShaderNodeMapping'); mp.location = (-900, 0)
        s = 1.0 / tiles.get(baked, 1.0); mp.inputs['Scale'].default_value = (s, s, s)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        def tex(kind, colour, y):
            t = nt.nodes.new('ShaderNodeTexImage'); t.location = (-600, y)
            t.image = _image(os.path.join(MATDIR, f'{baked}_{kind}.webp'), colour); t.projection = 'BOX'; t.projection_blend = 0.25
            nt.links.new(mp.outputs['Vector'], t.inputs['Vector']); return t
        a, o, nrm = tex('albedo', True, 300), tex('orm', False, 0), tex('normal', False, -300)
        tint = nt.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.location = (-250, 300)
        tint.inputs['Factor'].default_value = 1.0; tint.inputs[7].default_value = (*col, 1.0)
        nt.links.new(a.outputs['Color'], tint.inputs[6]); nt.links.new(tint.outputs[2], bs.inputs['Base Color'])
        sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.location = (-250, 0)
        nt.links.new(o.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs[1], bs.inputs['Roughness']); nt.links.new(sep.outputs[2], bs.inputs['Metallic'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.location = (-250, -300)
        nt.links.new(nrm.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    else:
        bs.inputs['Base Color'].default_value = (*col, 1.0)
        bs.inputs['Roughness'].default_value = rough if rough is not None else 0.6
        bs.inputs['Metallic'].default_value = metal if metal is not None else 0.0
    if emit:
        bs.inputs['Emission Color'].default_value = (*col, 1.0); bs.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*[min(1.0, c * 1.4) for c in col], 1.0)
    return m


def _stand(ob, x, z, yaw=0.0, sx=1.0, y=0.0):
    """Places a part given in the game's frame (x east, z south, y up, yaw about up) in Blender's Z-up world."""
    ob.rotation_mode = 'XYZ'; ob.rotation_euler = (PI / 2, 0.0, yaw)
    ob.location = (x, -z, y); ob.scale = (sx, 1.0, 1.0)


def _setup_world(scn, sun_dir=(0.6, -0.4, 0.75), cam=((70, -70, 45), (0, 0, 8))):
    w = bpy.data.worlds.new(f'{scn.name} sky'); scn.world = w
    try: w.use_nodes = True
    except Exception: pass
    bg = w.node_tree.nodes.get('Background')
    if bg: bg.inputs[0].default_value = (0.42, 0.58, 0.85, 1); bg.inputs[1].default_value = 1.0
    sun = bpy.data.lights.new(f'{scn.name} sun', 'SUN'); sun.energy = 4.0; sun.angle = math.radians(2.5)
    so = bpy.data.objects.new(f'{scn.name} sun', sun); scn.collection.objects.link(so)
    so.rotation_euler = (math.radians(42), 0.0, math.radians(35))
    cd = bpy.data.cameras.new(f'{scn.name} camera'); cd.lens = 32
    co = bpy.data.objects.new(f'{scn.name} camera', cd); scn.collection.objects.link(co); scn.camera = co
    co.location = cam[0]
    d = [cam[1][i] - cam[0][i] for i in range(3)]
    import mathutils
    co.rotation_euler = mathutils.Vector(d).to_track_quat('-Z', 'Y').to_euler()
    gm = bpy.data.meshes.new(f'{scn.name} ground')
    gm.from_pydata([(-300, -300, -0.02), (300, -300, -0.02), (300, 300, -0.02), (-300, 300, -0.02)], [], [(0, 1, 2, 3)])
    go = bpy.data.objects.new(f'{scn.name} ground', gm); scn.collection.objects.link(go)
    gmat = bpy.data.materials.new(f'{scn.name} grass')
    try: gmat.use_nodes = True
    except Exception: pass
    gb = gmat.node_tree.nodes.get('Principled BSDF')
    if gb: gb.inputs['Base Color'].default_value = (0.09, 0.2, 0.05, 1); gb.inputs['Roughness'].default_value = 0.95
    gm.materials.append(gmat)
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 64
    scn.render.resolution_x, scn.render.resolution_y = 1920, 1080


def _build(kit_file, build_fn, look, scene_name, coll_name, prefix, assemble, cam, parts_shift=100.0, extras=None):
    tiles = _tile_sizes()
    prev = bpy.context.window.scene
    scn = bpy.data.scenes.new(scene_name)
    bpy.context.window.scene = scn
    try:
        ns = {'__file__': os.path.join(_HERE, kit_file)}
        exec(open(ns['__file__'], encoding='utf-8').read(), ns)
        ns[build_fn](export=False, preview=True)
        kit_coll = bpy.data.collections.get(coll_name)
        parts = bpy.data.collections.new(f'{scene_name}: Parts'); scn.collection.children.link(parts)
        mats = {}
        for ob in list(kit_coll.objects):
            if ob.name.endswith('_L1'):
                me = ob.data; bpy.data.objects.remove(ob, do_unlink=True)
                if me.users == 0: bpy.data.meshes.remove(me)
                continue
            kit_coll.objects.unlink(ob); parts.objects.link(ob)
            ob.name = ob.name.replace(f'{prefix}_', '').replace('_L0', ''); ob.data.name = ob.name
            ob.location.y += parts_shift                            # the rows of parts stand behind the assembly
            for i, slot in enumerate(ob.material_slots):
                key = slot.material.name.replace('cst_', '') if slot.material else 'void'
                if key not in mats: mats[key] = make_material(key, look.get(key, (None, (0.5, 0.5, 0.5), 0.6, 0, 0)), tiles)
                old = slot.material; slot.material = mats[key]
                if old and old.users == 0: bpy.data.materials.remove(old)
        bpy.data.collections.remove(kit_coll)
        asm = bpy.data.collections.new(f'{scene_name}: Assembled'); scn.collection.children.link(asm)
        for item in assemble():
            it = list(item); name, x, z = it[0], it[1], it[2]
            yaw = it[3] if len(it) > 3 else 0.0; sx = it[4] if len(it) > 4 else 1.0; y = it[5] if len(it) > 5 else 0.0
            src = bpy.data.objects.get(name)
            if not src: continue
            ob = bpy.data.objects.new(f'{name} (placed)', src.data); asm.objects.link(ob)
            _stand(ob, x, z, yaw, sx, y)
        if extras: extras(asm, lambda key: mats.setdefault(key, make_material(key, look.get(key, (None, (0.5, 0.5, 0.5), 0.6, 0, 0)), tiles)))
        _setup_world(scn, cam=cam)
        for im in bpy.data.images:
            if im.filepath and MATDIR.replace('\\', '/').lower() in bpy.path.abspath(im.filepath).replace('\\', '/').lower() and not im.packed_file: im.pack()
        os.makedirs(OUTDIR, exist_ok=True)
        path = os.path.join(OUTDIR, f'{scene_name}.blend')
        ids = {scn}
        bpy.data.libraries.write(path, ids, fake_user=True, compress=True)
        size = os.path.getsize(path)
    finally:
        bpy.context.window.scene = prev
        _remove_scene(scn)
    return {'path': path, 'bytes': size, 'materials': len(mats)}


def _remove_scene(scn):
    """Removes the aside scene and everything made for it, so the open file is as it was."""
    obs = list(scn.objects); datas = []
    for ob in obs:
        if ob.data is not None: datas.append(ob.data)
        bpy.data.objects.remove(ob, do_unlink=True)
    for c in list(scn.collection.children): bpy.data.collections.remove(c)
    w = scn.world
    bpy.data.scenes.remove(scn)
    for d in datas:
        try:
            if d.users == 0:
                if isinstance(d, bpy.types.Mesh): bpy.data.meshes.remove(d)
                elif isinstance(d, bpy.types.Light): bpy.data.lights.remove(d)
                elif isinstance(d, bpy.types.Camera): bpy.data.cameras.remove(d)
        except ReferenceError: pass
    if w and w.users == 0: bpy.data.worlds.remove(w)
    for m in [m for m in bpy.data.materials if m.users == 0]: bpy.data.materials.remove(m)
    for im in [i for i in bpy.data.images if i.users == 0]: bpy.data.images.remove(im)


# ------------------------------------------------------------------ layouts (as src/town/CastleTown.js and src/world/JadeHollow.js)
def castle_assembly():
    P, H = [], PI / 2
    def run(x0, z0, x1, z1, yaw):
        L = math.hypot(x1 - x0, z1 - z0); n = max(1, int(math.floor(L / 8 + 0.5))); seg = L / n
        for k in range(n):
            t = (k + 0.5) / n; P.append(('wall', x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, yaw, seg / 8))
    P += [('tower', -16, -13, 0, 1), ('tower', 16, -13, 0.6, 1), ('tower', 16, 13, 1.4, 1), ('tower_slim', -16, 13, 2.2, 1)]
    run(-12.6, -13, 12.6, -13, PI); run(-13.0, 13, 12.6, 13, 0)
    run(-16, -9.6, -16, -6.6, -H); run(-16, 6.6, -16, 10.0, -H)
    run(16, -9.6, 16, -6.0, H); run(16, 6.0, 16, 9.6, H)
    P += [('gatehouse', 16.5, 0, H, 1), ('keep', -9.5, 0, H, 1), ('hall', 5, -7.6, 0, 1), ('well', 6, 5, 0.3, 1)]
    cx, cz, dy = 203.0, -650.0, -2.9   # the town stands a little below the crag's top
    town = [('fountain', 250, -656, 0.25), ('house_a', 240, -671, 0), ('house_d', 250.5, -670.5, 0), ('house_b', 259.5, -671, 0), ('house_b', 233, -663.5, H),
            ('house_a', 238.5, -638, PI), ('house_c', 252, -637.5, PI), ('house_a', 284, -650, -H), ('house_d', 294, -663, -H), ('house_b', 302, -678, -H - 0.25),
            ('house_a', 270, -683, H + 0.3), ('house_c', 262, -694, 0.55)]
    P += [(n, x - cx, z - cz, yaw, 1, dy) for n, x, z, yaw in town]
    return P


def temple_layout():
    """The courtyard round the hall, relative to Jade Hollow's middle (-295, -805); the game uses the same list."""
    H = PI / 2
    P = [('hall', 5, -33, 0), ('gate', 5, -3, 0), ('burner', 5, -15, 0)]
    for x in (-11.0 + 2.45, -11.0 + 7.35): P.append(('wall', x, -3, 0, 0.817))
    for x in (21.0 - 2.45, 21.0 - 7.35): P.append(('wall', x, -3, 0, 0.817))
    for k in range(7):
        z = -3 - 3 - k * 6
        P.append(('moongate' if k == 3 else 'wall', -11, z, -H)); P.append(('moongate' if k == 3 else 'wall', 21, z, H))
    for k in range(5): P.append(('wall', -11 + 3.2 + k * 6.4, -45, PI, 1.067))
    for (x, z) in ((-1, 9), (11, 9), (-1, 21), (11, 21), (-3, -19), (13, -19)): P.append(('lantern', x, z, 0))
    P += [('pagoda', 33, -23, 0.4), ('pavilion', -23, -1, 0.2), ('bridge', -14, 28, -2.034)]
    P += [('lantern_red', 1.8, -3, 0, 1, 3.6), ('lantern_red', 8.2, -3, 0, 1, 3.6)]
    return P


SPRINGS = [(-25, 12, 7.5), (-33, 29, 4.5), (-21, 24, 2.6), (-14, 28, 2.6), (-7, 31, 2.6)]   # the hot springs, relative to the hollow's middle


def _springs(coll, mat):
    water = mat('water')
    for i, (x, z, r) in enumerate(SPRINGS):
        n = 32; me = bpy.data.meshes.new(f'hot spring {i + 1}')
        me.from_pydata([(x + math.cos(k / n * math.tau) * r, -z + math.sin(k / n * math.tau) * r, 0.03) for k in range(n)], [], [tuple(range(n))])
        me.materials.append(water)
        coll.objects.link(bpy.data.objects.new(f'hot spring {i + 1}', me))


def save_castle_blend():
    return _build('castle_kit.py', 'build_castle', CASTLE_LOOK, 'Falkenrath', 'CastleKit', 'cst', castle_assembly, ((95, -95, 55), (20, 0, 12)), parts_shift=120.0)


def save_temple_blend():
    return _build('temple_kit.py', 'build_temple', TEMPLE_LOOK, 'JadeHollow_Temple', 'TempleKit', 'tpl', temple_layout, ((45, -95, 30), (2, 15, 5)), parts_shift=100.0, extras=_springs)

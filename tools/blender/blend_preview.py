"""
Sundown Trail: a .blend of a kit you can open and look at (Part 24).

The kit scripts (gun_kit.py, vehicle_kit.py) give their Blender objects plain viewport colours, because the game reads
only the exported geometry. This dresses those materials with the baked tiles in assets/materials (albedo, normal and
ORM, box-projected in metres the way the game lays its UVs), adds a sun, a sky and a camera, and saves the scene under
blender/ (git leaves that folder alone). Texture paths are saved relative to the .blend.

Run inside Blender after a kit build, for example:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/blend_preview.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["dress"]('gun_', ns["GUN_LOOK"])
    ns["rack_guns"](gun_ns["PIECES"])          # gun_ns: the namespace gun_kit.py was run in
    ns["stage"](target=(0.78, 0.0, 0.72), distance=4.0, elevation=0.12, azimuth=-1.5708)
    ns["save"]('guns.blend')
"""
import bpy, os, math

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/blend_preview.py"))
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
MATS = os.path.join(ROOT, 'assets', 'materials')
BLENDS = os.path.join(ROOT, 'blender')

# kit key -> (baked set or None, metres per repeat, tint or None): what each gun material wears by default
GUN_LOOK = {
    'blued': ('blued', 0.12, None), 'casehard': ('casehard', 0.06, '#cfc4b8'), 'brass': ('brass', 0.5, None),
    'walnut': ('walnut', 0.3, None), 'checker': ('checker', 0.04, None), 'horn': ('horn', 0.1, None),
    'leather': ('leather', 0.25, None), 'blade': ('steel', 0.5, None), 'bore': (None, 1.0, '#060606'),
}


def _img(name, non_color):
    path = os.path.join(MATS, name)
    if not os.path.exists(path): return None
    im = bpy.data.images.load(path, check_existing=True)
    if non_color: im.colorspace_settings.name = 'Non-Color'
    return im

def _rgb(hexs):
    h = hexs.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)   # linear, as Blender wants

def dress(prefix, table):
    """Gives every material named prefix + key a node tree with its baked set (table: key -> (set, metres, tint))."""
    done = []
    for m in bpy.data.materials:
        if not m.name.startswith(prefix): continue
        spec = table.get(m.name[len(prefix):])
        if not spec: continue
        set_, metres, tint = spec
        m.use_nodes = True
        nt = m.node_tree; nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (700, 0)
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); bsdf.location = (400, 0)
        nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
        base = _rgb(tint) + (1.0,) if tint else tuple(m.diffuse_color)
        bsdf.inputs['Base Color'].default_value = base
        bsdf.inputs['Metallic'].default_value = m.metallic
        bsdf.inputs['Roughness'].default_value = max(0.05, m.roughness)
        if set_:
            tc = nt.nodes.new('ShaderNodeTexCoord'); tc.location = (-900, 0)
            mp = nt.nodes.new('ShaderNodeMapping'); mp.location = (-700, 0)
            mp.inputs['Scale'].default_value = (1 / metres, 1 / metres, 1 / metres)
            nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
            def tex(im, y):
                t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.location = (-400, y)
                t.projection = 'BOX'; t.projection_blend = 0.25
                nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
                return t
            alb, orm, nrm = _img(f'{set_}_albedo.webp', False), _img(f'{set_}_orm.webp', True), _img(f'{set_}_normal.webp', True)
            if alb:
                a = tex(alb, 300)
                if tint:   # the game multiplies the bake by the tint (a little lifted, the bake is below white)
                    mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.location = (100, 300)
                    mul.inputs[1].default_value = tuple(min(1.0, c * 1.12) for c in _rgb(tint))
                    nt.links.new(a.outputs['Color'], mul.inputs[0]); nt.links.new(mul.outputs[0], bsdf.inputs['Base Color'])
                else:
                    nt.links.new(a.outputs['Color'], bsdf.inputs['Base Color'])
            if orm:   # glTF order: occlusion, roughness, metalness
                o = tex(orm, 0)
                sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.location = (100, 0)
                nt.links.new(o.outputs['Color'], sep.inputs['Color'])
                nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
            if nrm:
                n = tex(nrm, -300)
                nm = nt.nodes.new('ShaderNodeNormalMap'); nm.location = (100, -300); nm.inputs['Strength'].default_value = 0.8
                nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        done.append(m.name)
    return done

# Where each gun hangs on the rack, in the gun's own frame (x right, y up, z back): y is the shelf height, z slides it
# along (the rack turns muzzles to the right, so a more negative z moves a gun further right).
GUN_RACK = {
    'repeater': (0, 0.9, 0), 'rifle': (0, 0.6, 0), 'shotgun': (0, 0.3, 0), 'repeater_front_oct': (0, 0.06, 0),
    'revolver': (0, 0.9, -1.265), 'knife': (0, 0.62, -1.27), 'scope': (0, 0.42, -1.2), 'peep': (0, 0.27, -1.18),
    'bead': (0, 0.27, -1.33), 'bow': (0, 0.73, -1.97),
}

def rack_guns(pieces, rack=GUN_RACK):
    """Hangs the LOD 0 guns side-on as on a gun-shop wall (muzzles right, the right-hand side towards the camera, which
    stands at -Y). pieces: gun_kit's PIECES (for each piece's gun and pivot)."""
    from mathutils import Matrix
    import re
    root = bpy.data.objects.get('GunPreview')
    if not root: return 0
    root.matrix_world = Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # Blender (x, y, z) = (-z, -x, y) of the gun
    n = 0
    for o in bpy.data.objects:
        m = re.match(r'gun_(.+)_L0(?:_s\d+)?$', o.name)
        if not m or m.group(1) not in pieces: continue
        name = m.group(1); meta = pieces[name][1]
        off = rack.get(name) or rack.get(meta.get('gun', ''), (0, 0, 0))
        p = meta.get('pivot', [0, 0, 0]) if not re.search(r'_s\d+$', o.name) else [0, 0, 0]
        o.parent = root; o.matrix_parent_inverse.identity()
        o.location = (p[0] + off[0], p[1] + off[1], p[2] + off[2])
        n += 1
    return n

def stage(target=(0.0, 0.0, 0.0), distance=4.0, lens=50, elevation=0.62, azimuth=-1.2):
    """A sun, a soft sky and a camera looking at `target` (Blender coordinates, Z up). Removes the default cube, and
    the 3D view opens in Material Preview, looking through the camera."""
    for name in ('Cube',):
        ob = bpy.data.objects.get(name)
        if ob: bpy.data.objects.remove(ob)
    scn = bpy.context.scene
    sun = bpy.data.objects.get('Sun')
    if not sun:
        sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 3.5; sun.data.angle = math.radians(6); sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(35))
    old = bpy.data.objects.get('Light')
    if old: bpy.data.objects.remove(old)
    world = scn.world or bpy.data.worlds.new('World'); scn.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    if bg: bg.inputs['Color'].default_value = (0.42, 0.47, 0.55, 1.0); bg.inputs['Strength'].default_value = 0.9
    cam = bpy.data.objects.get('Camera')
    if not cam:
        cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); scn.collection.objects.link(cam)
    cam.data.lens = lens; cam.data.clip_start = 0.01
    tx, ty, tz = target
    cam.location = (tx + math.cos(azimuth) * math.cos(elevation) * distance, ty + math.sin(azimuth) * math.cos(elevation) * distance,
                    tz + math.sin(elevation) * distance)
    d = (tx - cam.location[0], ty - cam.location[1], tz - cam.location[2])
    cam.rotation_euler = (math.atan2(math.hypot(d[0], d[1]), -d[2]), 0.0, math.atan2(d[1], d[0]) - math.pi / 2)
    scn.camera = cam
    scn.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items} else scn.render.engine
    for scr in bpy.data.screens:   # open in Material Preview so the textures show
        for area in scr.areas:
            if area.type == 'VIEW_3D':
                for sp in area.spaces:
                    if sp.type == 'VIEW_3D':
                        sp.shading.type = 'MATERIAL'
                        if sp.region_3d: sp.region_3d.view_perspective = 'CAMERA'
    return {'camera': tuple(round(c, 3) for c in cam.location)}

def save(filename):
    os.makedirs(BLENDS, exist_ok=True)
    path = os.path.join(BLENDS, filename)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    try: bpy.ops.file.make_paths_relative()
    except Exception: pass
    bpy.ops.wm.save_mainfile()
    return {'saved': path, 'bytes': os.path.getsize(path)}

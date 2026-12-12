"""
Sundown Trail: realistic people (Part 19), built in Blender 5.x from MPFB (MakeHuman for Blender) and its CC0 assets.

For every character in CAST this script:
  1. builds an MPFB human (body shape, skin, eyes, brows, lashes, hair) with MPFB's "game_engine" rig;
  2. re-poses it into the game's rest pose (arms and legs hanging straight down, feet flat) so it fits the game's
     32-bone skeleton (src/characters/rig/Bones.js) and every procedural clip, IK and attach point keeps working;
  3. dresses it in western clothes generated on its own body (shirt, trousers, boots, vest, duster, dress, bandana,
     belt) plus a cowboy hat, and removes the skin the clothes cover;
  4. bakes one texture set per character (albedo, normal, ORM) into a packed atlas, the clothes in grey so the game
     can tint them per person, and builds three LODs;
  5. writes assets/people/<id>.sdm (binary meshes in game coordinates with weights on the game's bones) and
     <id>_albedo|normal|orm.webp, plus assets/people/hair_atlas.webp for hair, brows and lashes.

Run inside Blender (the Sundown Trail build sessions do this through the Blender MCP):
    ns = {"__file__": r"E:/sundown-trail/tools/blender/people.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build"]("cowboy_a")         # one character, or ns["build_all"]()
Everything happens in the scene "SDP_People"; objects are named SDP_<id>.*.
"""
import bpy, bmesh, math, os, json, time, struct
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/people.py"))
ROOT = os.environ.get('SD_PROJECT', os.path.dirname(os.path.dirname(_HERE)))
OUT = os.path.join(ROOT, 'assets', 'people')
SCENE = 'SDP_People'

# ------------------------------------------------------------------ the game's skeleton (src/characters/rig/Bones.js)
GAME_BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'lids', 'brows', 'hat',
              'shoulderR', 'upperArmR', 'lowerArmR', 'handR', 'fingersR', 'shoulderL', 'upperArmL', 'lowerArmL', 'handL', 'fingersL',
              'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL', 'coatL1', 'coatL2', 'coatR1', 'coatR2', 'coatB1', 'coatB2', 'hair1', 'hair2']
GAME_PARENT = {'root': None, 'hips': 'root', 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'jaw': 'head', 'lids': 'head',
               'brows': 'head', 'hat': 'head', 'shoulderR': 'chest', 'upperArmR': 'shoulderR', 'lowerArmR': 'upperArmR', 'handR': 'lowerArmR',
               'fingersR': 'handR', 'shoulderL': 'chest', 'upperArmL': 'shoulderL', 'lowerArmL': 'upperArmL', 'handL': 'lowerArmL', 'fingersL': 'handL',
               'thighR': 'hips', 'shinR': 'thighR', 'footR': 'shinR', 'thighL': 'hips', 'shinL': 'thighL', 'footL': 'shinL',
               'coatL1': 'hips', 'coatL2': 'coatL1', 'coatR1': 'hips', 'coatR2': 'coatR1', 'coatB1': 'hips', 'coatB2': 'coatB1',
               'hair1': 'head', 'hair2': 'hair1'}
GI = {n: i for i, n in enumerate(GAME_BONES)}

def to_game(v):
    """Blender (character faces -Y, Z up, its right at -X) -> game (faces -Z, Y up, its right at +X)."""
    return (-v[0], v[2], v[1])

def to_game_np(a):
    return np.stack([-a[..., 0], a[..., 2], a[..., 1]], -1)

# MPFB game_engine bone -> game bone (weights merge onto the game bone)
def _side_map(s, S):
    m = {f'clavicle_{s}': f'shoulder{S}', f'upperarm_{s}': f'upperArm{S}', f'lowerarm_{s}': f'lowerArm{S}', f'hand_{s}': f'hand{S}',
         f'thigh_{s}': f'thigh{S}', f'calf_{s}': f'shin{S}', f'foot_{s}': f'foot{S}', f'ball_{s}': f'foot{S}'}
    for k in range(1, 4):
        m[f'thumb_0{k}_{s}'] = f'hand{S}'
        for f in ('index', 'middle', 'ring', 'pinky'): m[f'{f}_0{k}_{s}'] = f'fingers{S}'
    return m
BONE_MAP = {'Root': 'hips', 'pelvis': 'hips', 'spine_01': 'spine', 'spine_02': 'spine', 'spine_03': 'chest', 'neck_01': 'neck', 'head': 'head',
            **_side_map('r', 'R'), **_side_map('l', 'L')}

# ------------------------------------------------------------------ MPFB
def _hs():
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    return HumanService

def scene():
    scn = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    if bpy.context.window.scene != scn: bpy.context.window.scene = scn
    return scn

def remove_character(cid):
    for o in [o for o in bpy.data.objects if o.name.startswith(f'SDP_{cid}.') or o.name == f'SDP_{cid}']:
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.armatures):
        for d in [d for d in coll if d.users == 0 and d.name.startswith(f'SDP_{cid}')]: coll.remove(d)

def create_human(cid, spec):
    """MPFB human with the game_engine rig. Returns (armature, body, parts)."""
    HS = _hs()
    scene()
    remove_character(cid)
    info = HS._create_default_human_info_dict()
    ph = info['phenotype']
    ph.update({k: v for k, v in spec.get('phenotype', {}).items() if k != 'race'})
    if 'race' in spec.get('phenotype', {}): ph['race'] = dict(spec['phenotype']['race'])
    info.update({'name': f'SDP_{cid}', 'rig': 'game_engine', 'eyes': spec.get('eyes', 'high-poly/high-poly.mhclo'),
                 'eyebrows': spec.get('eyebrows', 'eyebrow001/eyebrow001.mhclo'), 'eyelashes': spec.get('eyelashes', 'eyelashes01/eyelashes01.mhclo'),
                 'hair': spec.get('hair', ''), 'teeth': spec.get('teeth', ''), 'tongue': spec.get('tongue', 'tongue01/tongue01.mhclo'),
                 'skin_mhmat': spec['skin'], 'skin_material_type': 'MAKESKIN',
                 'eyes_material_type': 'MAKESKIN', 'alternative_materials': {}})
    info['targets'] = [{'target': k, 'value': float(v)} for k, v in spec.get('targets', {}).items()]
    s = HS.get_default_deserialization_settings()
    s['subdiv_levels'] = 0
    body = HS.deserialize_from_dict(info, s)
    arm = body.parent
    arm.name = f'SDP_{cid}'
    parts = [o for o in bpy.data.objects if o.parent == arm and o.type == 'MESH']
    return arm, body, parts

# ------------------------------------------------------------------ re-pose into the game's rest pose
def _q_align(a, b):
    return Vector(a).normalized().rotation_difference(Vector(b).normalized())

def repose(arm, parts):
    """Arms and legs straight down, feet flat, everything else as built. Bakes the pose into the meshes and the rest."""
    bones = arm.data.bones
    down = Vector((0, 0, -1))
    R = {}
    for s in ('l', 'r'):
        up = bones[f'upperarm_{s}']; lo = bones[f'lowerarm_{s}']; th = bones[f'thigh_{s}']; ca = bones[f'calf_{s}']
        R[f'upperarm_{s}'] = _q_align(up.tail_local - up.head_local, down)
        R[f'lowerarm_{s}'] = _q_align(lo.tail_local - lo.head_local, down)
        R[f'hand_{s}'] = R[f'lowerarm_{s}']
        R[f'thigh_{s}'] = _q_align(th.tail_local - th.head_local, down)
        R[f'calf_{s}'] = _q_align(ca.tail_local - ca.head_local, down)
        R[f'foot_{s}'] = Quaternion()
    M = {}
    def world(name):  # bone's rest -> new transform (4x4): its own rotation if listed, else its parent's; head follows the parent
        if name in M: return M[name]
        b = bones[name]
        Mp = world(b.parent.name) if b.parent else Matrix.Identity(4)
        rot = R[name] if name in R else _rot_of(Mp)
        h0 = b.head_local
        Mb = Matrix.Translation(Mp @ h0) @ rot.to_matrix().to_4x4() @ Matrix.Translation(-h0)
        M[name] = Mb
        return Mb
    for b in bones: world(b.name)
    # pose: armature-space pose matrix = M_b @ rest matrix
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects: o.select_set(False)
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='POSE')
    order = sorted(bones, key=lambda b: len(b.parent_recursive))
    for depth in sorted(set(len(b.parent_recursive) for b in bones)):
        for b in [b for b in order if len(b.parent_recursive) == depth]:
            arm.pose.bones[b.name].matrix = M[b.name] @ b.matrix_local
        bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
    # bake: apply each mesh's armature modifier (volume-preserving), then make the pose the new rest
    for o in parts: bake_shape_keys(o)
    for o in parts:
        for m in o.modifiers:
            if m.type == 'ARMATURE': m.use_deform_preserve_volume = True
        bpy.context.view_layer.objects.active = o
        mod = next((m for m in o.modifiers if m.type == 'ARMATURE'), None)
        if mod:
            with bpy.context.temp_override(object=o, active_object=o):
                bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in parts:
        mod = o.modifiers.new('Armature', 'ARMATURE'); mod.object = arm; mod.use_deform_preserve_volume = True
        if any(m.type == 'MASK' for m in o.modifiers):
            with bpy.context.temp_override(object=o): bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    return M

def bake_shape_keys(o):
    """MPFB keeps the body shape as shape keys; freeze the current mix so modifiers can be applied."""
    if o.data.shape_keys:
        bpy.context.view_layer.objects.active = o
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

def _rot_of(m):
    return m.to_3x3().to_quaternion()

# ------------------------------------------------------------------ the game joints for this body
def _group_centroid(obj, name):
    g = obj.vertex_groups.get(name)
    if not g: return None
    idx = g.index; acc = Vector(); n = 0
    for v in obj.data.vertices:
        for e in v.groups:
            if e.group == idx and e.weight > 0.5: acc += v.co; n += 1; break
    return acc / n if n else None

def joints(arm, body):
    """Model-space joint positions for every game bone (game coordinates)."""
    B = arm.data.bones
    hd = lambda n: B[n].head_local.copy()
    J = {'root': Vector((0, 0, 0)), 'hips': hd('pelvis'), 'spine': hd('spine_01'), 'chest': hd('spine_03'), 'neck': hd('neck_01'), 'head': hd('head')}
    jaw = _group_centroid(body, 'joint-jaw') or (hd('head') + Vector((0, -0.03, 0.03)))
    lr = [_group_centroid(body, f'joint-{s}-upperlid') for s in ('r', 'l')]
    lids = (lr[0] + lr[1]) / 2 if all(lr) else hd('head') + Vector((0, -0.08, 0.1))
    gb = body.vertex_groups.get('body'); gi = gb.index if gb else -1
    top = max((v.co.z for v in body.data.vertices if any(e.group == gi and e.weight > 0.5 for e in v.groups)), default=hd('head').z + 0.2)
    J.update({'jaw': jaw, 'lids': lids, 'brows': lids + Vector((0, -0.005, 0.025)), 'hat': Vector((hd('head').x, hd('head').y, top))})
    for s, S in (('r', 'R'), ('l', 'L')):
        J.update({f'shoulder{S}': hd(f'clavicle_{s}'), f'upperArm{S}': hd(f'upperarm_{s}'), f'lowerArm{S}': hd(f'lowerarm_{s}'),
                  f'hand{S}': hd(f'hand_{s}'), f'fingers{S}': hd(f'middle_01_{s}'), f'thigh{S}': hd(f'thigh_{s}'), f'shin{S}': hd(f'calf_{s}'),
                  f'foot{S}': hd(f'foot_{s}')})
    # coat tails hang from the hips like the game's defaults, scaled to this pelvis
    hw = abs(J['thighR'].x - J['thighL'].x) / 0.19
    for name, off in (('coatL1', (0.12, -0.08, -0.03)), ('coatR1', (-0.12, -0.08, -0.03)), ('coatB1', (0.0, 0.13, -0.03))):
        J[name] = J['hips'] + Vector((off[0] * hw, off[1], off[2]))
        J[name.replace('1', '2')] = J[name] + Vector((0, 0, -0.27))
    # long hair (ponytails, braids) swings on two bones hanging behind the head (Part 20)
    co = _coords(body); hw_ = _vgroup_weights(body, ['head'])[:, 0] > 0.5; hz = J['head'].z + 0.06
    band = hw_ & (np.abs(co[:, 2] - hz) < 0.015)
    back = float(co[band, 1].max()) if band.any() else J['head'].y + 0.1
    J['hair1'] = Vector((0.0, back - 0.035, hz)); J['hair2'] = J['hair1'] + Vector((0, 0.025, -0.16))
    return {k: to_game(v) for k, v in J.items()}

def joints_blender(arm, body):
    """Like joints(), but in Blender coordinates (used while building clothes)."""
    return {k: Vector((-v[0], v[2], v[1])) for k, v in joints(arm, body).items()}

# ------------------------------------------------------------------ mesh helpers
def _vgroup_weights(obj, names):
    """(n_verts, len(names)) float32 weights of the named vertex groups."""
    idx = {obj.vertex_groups[nm].index: k for k, nm in enumerate(names) if nm in obj.vertex_groups}
    W = np.zeros((len(obj.data.vertices), len(names)), np.float32)
    for v in obj.data.vertices:
        for e in v.groups:
            k = idx.get(e.group)
            if k is not None: W[v.index, k] = e.weight
    return W

def _coords(obj):
    a = np.empty(len(obj.data.vertices) * 3, np.float32); obj.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)

ARM_BONES = [f'{b}_{s}' for s in ('l', 'r') for b in ('upperarm', 'lowerarm', 'hand', 'thumb_01', 'thumb_02', 'thumb_03', 'index_01', 'middle_01', 'ring_01', 'pinky_01')]
LEG_BONES = [f'{b}_{s}' for s in ('l', 'r') for b in ('thigh', 'calf', 'foot', 'ball')]

def classify(obj):
    """Per vertex: 'arm' / 'leg' / 'torso' membership from the MPFB weights (fractions 0..1)."""
    Wa = _vgroup_weights(obj, ARM_BONES).sum(1); Wl = _vgroup_weights(obj, LEG_BONES).sum(1)
    return Wa, Wl

def new_object(name, me, like=None):
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    ob = bpy.data.objects.new(name, me); scene().collection.objects.link(ob)
    if like is not None:
        for g in like.vertex_groups: ob.vertex_groups.new(name=g.name)
    return ob

def copy_faces(src, name, face_ok):
    """New object with the faces of `src` for which face_ok(poly) is True (weights, UVs and attributes kept)."""
    bm = bmesh.new(); bm.from_mesh(src.data); bm.faces.ensure_lookup_table()
    keep = np.array([bool(face_ok(p)) for p in src.data.polygons])
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep[f.index]], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = new_object(name, me, like=src)
    if ob.data.shape_keys: ob.shape_key_clear()
    return ob

def helper(body, group, name, subdiv=1):
    """An MPFB helper (tights, skirt) as its own object, subdivided once so the clothes come out smooth."""
    g = body.vertex_groups[group].index
    inside = np.zeros(len(body.data.vertices), bool)
    for v in body.data.vertices:
        for e in v.groups:
            if e.group == g and e.weight > 0.5: inside[v.index] = True; break
    ob = copy_faces(body, name, lambda p: inside[list(p.vertices)].all())
    if subdiv:
        m = ob.modifiers.new('sub', 'SUBSURF'); m.levels = subdiv; m.render_levels = subdiv; m.uv_smooth = 'PRESERVE_BOUNDARIES'
        with bpy.context.temp_override(object=ob, active_object=ob):
            bpy.ops.object.modifier_apply(modifier=m.name)
    return ob

def delete_helpers(body):
    """Drops MPFB's helper geometry (tights, skirt, joint cubes...) from the body and its mask modifier."""
    g = body.vertex_groups['body'].index
    keep = np.zeros(len(body.data.vertices), bool)
    for v in body.data.vertices:
        for e in v.groups:
            if e.group == g and e.weight > 0.5: keep[v.index] = True; break
    bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep[v.index]], context='VERTS')
    bm.to_mesh(body.data); bm.free()
    for m in [m for m in body.modifiers if m.type == 'MASK']: body.modifiers.remove(m)

def offset_along_normals(obj, d, floor=None):
    """Pushes every vertex out along its smooth normal by d metres (optionally keeping z >= floor)."""
    me = obj.data; me.update()
    n = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', n); n = n.reshape(-1, 3)
    co = _coords(obj) + n * d
    if floor is not None: co[:, 2] = np.maximum(co[:, 2], floor)
    me.vertices.foreach_set('co', co.ravel()); me.update()

def hem(obj, depth=0.004):
    """Folds the open edges inward a little, so cuffs, collars and hems read as cloth with thickness."""
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.normal_update()
    edges = [e for e in bm.edges if e.is_boundary]
    if edges:
        ret = bmesh.ops.extrude_edge_only(bm, edges=edges)
        newv = [v for v in ret['geom'] if isinstance(v, bmesh.types.BMVert)]
        for v in newv:
            nb = [e.other_vert(v) for e in v.link_edges if e.other_vert(v) not in newv]
            base = nb[0].normal if nb else Vector((0, 0, 0))
            v.co -= base.normalized() * depth if base.length else Vector()
    bm.to_mesh(obj.data); bm.free()

def relax_boundary(obj, iters=14, k=0.5):
    """Smooths the stair-stepped edges left by cutting along the mesh's quads."""
    bm = bmesh.new(); bm.from_mesh(obj.data)
    bv = [v for v in bm.verts if v.is_boundary]
    for _ in range(iters):
        new = {}
        for v in bv:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2: new[v] = v.co.lerp((nb[0].co + nb[1].co) / 2, k)
        for v, c in new.items(): v.co = c
    bm.to_mesh(obj.data); bm.free()

def soften(obj, mask, amount, iters=12, lam=0.5, mu=-0.53):
    """Cloth hangs off the body: push the masked part out by `amount`, then Taubin-smooth it (no shrinking), so
    the folds between muscles fill in and the garment drapes smoothly. Open edges stay put."""
    me = obj.data; me.update()
    n = len(me.vertices)
    nrm = np.empty(n * 3, np.float32); me.vertices.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3)
    co = _coords(obj).astype(np.float64)
    co[mask] += nrm[mask] * amount
    e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    deg = np.bincount(e.ravel(), minlength=n).astype(np.float64)
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    free = mask & ~np.array([v.is_boundary for v in bm.verts]); bm.free()
    for it in range(iters * 2):
        acc = np.zeros_like(co)
        np.add.at(acc, e[:, 0], co[e[:, 1]]); np.add.at(acc, e[:, 1], co[e[:, 0]])
        lap = acc / np.maximum(deg, 1)[:, None] - co
        f = lam if it % 2 == 0 else mu
        co[free] += f * lap[free]
    me.vertices.foreach_set('co', co.astype(np.float32).ravel()); me.update()

def set_slot(obj, slot):
    a = obj.data.attributes.get('slot') or obj.data.attributes.new('slot', 'INT', 'POINT')
    a.data.foreach_set('value', np.full(len(obj.data.vertices), slot, np.int32))

def set_game_weights(obj, weights):
    """Replaces all weights with game-bone groups ('G_<bone>'): weights = list of {bone: w} per vertex."""
    obj.vertex_groups.clear()
    groups = {}
    for i, wd in enumerate(weights):
        for b, w in wd.items():
            if w <= 1e-4: continue
            g = groups.get(b) or groups.setdefault(b, obj.vertex_groups.new(name=f'G_{b}'))
            g.add([i], float(w), 'REPLACE')

# ------------------------------------------------------------------ clothes
SLOTS = ['skin', 'shirt', 'trousers', 'vest', 'coat', 'boots', 'hat', 'bandana', 'belt', 'dress', 'band', 'metal', 'eyes', 'hair', 'brows', 'lashes',
         'stockings', 'beard', 'skirt', 'fleece', 'shawl', 'apron']
SLOT = {n: i for i, n in enumerate(SLOTS)}
# Part 20: the wardrobe. Every vertex belongs to one piece; the game draws only the pieces a person wears
# (index subsets of the same buffers). 'base' is always on. Hats are a shared model (build_hats).
PIECES = ['base', 'coat', 'tailsHip', 'tailsKnee', 'tailsShin', 'fleece', 'vest', 'bandana', 'shawl', 'apron', 'hairFull', 'hairHat',
          'beard_short', 'beard_full', 'beard_mustache', 'beard_goatee', 'beard_chops']
PIECE = {n: i for i, n in enumerate(PIECES)}
COATS = {'duster': ('coat', 'tailsShin'), 'frock': ('coat', 'tailsKnee'), 'jacket': ('coat', 'tailsHip'), 'sheepskin': ('coat', 'tailsHip', 'fleece')}
BEARD_STYLES = ['short', 'full', 'mustache', 'goatee', 'chops']
# ambient occlusion is baked in passes so a piece never darkens what it covers (the shirt under the coat stays clean)
AO_PASS = {'coat': 1, 'tailsShin': 1, 'apron': 1, 'vest': 2, 'tailsKnee': 2, 'bandana': 2, 'shawl': 2, 'tailsHip': 3, 'fleece': 3}

def set_piece(obj, name):
    a = obj.data.attributes.get('piece') or obj.data.attributes.new('piece', 'INT', 'POINT')
    a.data.foreach_set('value', np.full(len(obj.data.vertices), PIECE[name], np.int32))
# offsets outward from MakeHuman's tights helper, so layers stack in the right order
LAYER = {'shirt': 0.0025, 'trousers': 0.0045, 'boots': 0.008, 'belt': 0.009, 'vest': 0.0095, 'bandana': 0.011, 'coat': 0.016, 'dress': 0.004,
         'stockings': 0.0012, 'fleece': 0.025, 'shawl': 0.0135, 'apron': 0.007}

def levels(J):
    """Cut heights for this body (Blender z)."""
    L = {'waist': J['hips'].z + 0.075, 'collar': J['neck'].z + 0.035, 'neck': J['neck'].z, 'wrist': J['handR'].z + 0.012,
         'elbow': J['lowerArmR'].z, 'knee': J['shinR'].z, 'ankle': J['footR'].z, 'shoulder': J['upperArmR'].z}
    L['bootTop'] = L['knee'] - 0.15
    return L

def garment(tights, kind, L, opts):
    """Cuts one garment out of the tights helper and offsets it to its layer."""
    co = _coords(tights); Wa, Wl = classify(tights)
    arm, leg = Wa > 0.5, Wl > 0.5
    torso = ~arm & ~leg
    z, x, y = co[:, 2], co[:, 0], co[:, 1]
    if kind == 'shirt':
        sl = {'long': L['wrist'], 'rolled': L['elbow'] - 0.09, 'short': L['elbow'] + 0.1}[opts.get('sleeve', 'long')]
        ok = (torso & (z >= L['waist'] - 0.07) & (z <= L['collar'])) | (arm & (z >= sl))
    elif kind == 'trousers':
        bottom = L['bootTop'] - 0.06 if opts.get('tucked', True) else L['ankle'] + 0.03
        ok = (torso & (z <= L['waist'] + 0.015)) | (leg & (z >= bottom))
    elif kind == 'boots':
        ok = leg & (z <= L['bootTop'])
    elif kind == 'stockings':
        ok = leg & (z >= L['bootTop'] - 0.06) & (z <= L['knee'] + 0.12)
    elif kind == 'vest':
        vz = L['waist'] + 0.5 * (L['shoulder'] - L['waist'])  # the bottom of the V
        vneck = (y < -0.02) & (z > vz + 2.6 * np.abs(x))
        ok = torso & (z >= L['waist'] - 0.09) & (z <= L['neck'] - 0.02) & ~(Wa > 0.2) & ~vneck
    elif kind == 'coat':
        ok = (torso & (z >= L['waist'] - 0.03) & (z <= L['collar'] + 0.01)) | (arm & (z >= L['wrist'] + 0.005))
    elif kind == 'belt':
        lo, hi = (0.05, 0.075) if opts.get('wide') else (0.03, 0.012)
        ok = torso & (z >= L['waist'] - lo) & (z <= L['waist'] + hi)
    elif kind == 'bandana':
        ok = torso & (z >= L['neck'] - 0.03) & (z <= L['neck'] + 0.03)
    elif kind == 'fleece':  # a sheepskin coat's turned-down collar and cuffs
        ok = (torso & (z >= L['collar'] - 0.085) & (z <= L['collar'] + 0.012)) | (arm & (z >= L['wrist'] + 0.004) & (z <= L['wrist'] + 0.075))
    elif kind == 'shawl':  # over the shoulders: a point down the back, the ends crossing over the chest
        back_ = y > 0.0
        lo = np.where(back_, L['shoulder'] - 0.25 + 1.1 * np.abs(x), L['shoulder'] - 0.15)
        vopen = (y < -0.02) & (np.abs(x) < 0.035 + 0.55 * np.maximum(0, z - (L['shoulder'] - 0.15)))
        ok = ((torso & (z >= lo)) | (arm & (z >= L['shoulder'] - 0.12))) & (z <= L['collar'] - 0.012) & ~vopen
    elif kind == 'bodice':
        sl = {'long': L['wrist'], 'short': L['elbow'] + 0.1, 'elbow': L['elbow'] - 0.02}[opts.get('sleeve', 'long')]
        ok = (torso & (z >= L['waist'] - 0.04) & (z <= L['collar'] - (0.0 if opts.get('high', True) else 0.06))) | (arm & (z >= sl))
        if opts.get('vneck'):  # a wrapped (kimono) front: a deep V
            vz = L['waist'] + 0.62 * (L['shoulder'] - L['waist'])
            ok &= ~((y < -0.02) & (z > vz + 1.9 * np.abs(x - 0.004)))
    else:
        raise ValueError(kind)
    name = f"{tights.name.rsplit('.', 1)[0]}.{opts.get('name', kind)}"
    g = copy_faces(tights, name, lambda p: ok[list(p.vertices)].all())
    gco = _coords(g)
    if kind in ('vest', 'fleece') or (kind == 'coat' and opts.get('open', True)):  # the front opening
        front = lambda p: abs(gco[list(p.vertices)][:, 0].mean()) < opts.get('gap', 0.012) and gco[list(p.vertices)][:, 1].mean() < -0.02
        bm = bmesh.new(); bm.from_mesh(g.data); bm.faces.ensure_lookup_table()
        polys = list(g.data.polygons)
        bmesh.ops.delete(bm, geom=[bm.faces[p.index] for p in polys if front(p)], context='FACES')
        bm.to_mesh(g.data); bm.free()
    relax_boundary(g)
    layer = LAYER['dress' if kind == 'bodice' else kind]
    offset_along_normals(g, layer, floor=0.0 if kind == 'boots' else None)
    gWa, gWl = classify(g)
    every = np.ones(len(g.data.vertices), bool)
    if kind in ('shirt', 'bodice', 'vest', 'coat', 'shawl'):  # cloth spans the hollows of the chest and back
        gz = _coords(g)[:, 2]
        bridge_hollows(g, ~(gWa > 0.5) & ~(gWl > 0.5) & (gz < L['shoulder'] - 0.03) & (gz > L['waist'] - 0.03))
    if kind == 'trousers': soften(g, every, 0.007, 14)
    if kind in ('shirt', 'bodice'): soften(g, every, 0.003, 8)
    if kind == 'coat': soften(g, every, 0.007, 12)
    if kind in ('vest', 'boots', 'bandana'): soften(g, every, 0.001, 4)
    if kind in ('fleece', 'shawl'): soften(g, every, 0.004, 8)
    if kind == 'belt' and opts.get('wide'): soften(g, every, 0.004, 6)
    if kind not in ('boots', 'stockings'): hem(g, 0.004)
    set_slot(g, SLOT['dress' if kind == 'bodice' else kind])
    set_folds(g, L, kind)
    return g

def bridge_hollows(obj, mask, iters=60, cap=0.05):
    """Cloth spans hollows instead of following them (between the breasts, under the bust, the spine, the collarbones):
    a heavily smoothed copy of the surface lies outside the hollows; vertices only ever move outward to meet it."""
    me = obj.data; me.update()
    n = len(me.vertices)
    if not mask.any(): return
    nrm = np.empty(n * 3, np.float32); me.vertices.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3).astype(np.float64)
    co = _coords(obj).astype(np.float64)
    e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    deg = np.maximum(np.bincount(e.ravel(), minlength=n), 1).astype(np.float64)
    for _ in range(2):
        sm = co.copy()
        for it in range(iters):
            acc = np.zeros_like(sm); np.add.at(acc, e[:, 0], sm[e[:, 1]]); np.add.at(acc, e[:, 1], sm[e[:, 0]])
            sm += 0.5 * (acc / deg[:, None] - sm)
        d = np.clip(((sm - co) * nrm).sum(1), 0.0, cap)
        co[mask] += nrm[mask] * d[mask, None]
    me.vertices.foreach_set('co', co.astype(np.float32).ravel()); me.update()

def set_float(obj, name, values):
    a = obj.data.attributes.get(name) or obj.data.attributes.new(name, 'FLOAT', 'POINT')
    a.data.foreach_set('value', np.asarray(values, np.float32))

def set_folds(g, L, kind):
    """'fold' (0..1): where cloth bunches (elbows, cuffs, knees, over boot tops, the waist); the bake deepens folds there."""
    co = _coords(g); z = co[:, 2]
    Wa, Wl = classify(g)
    arm, leg = Wa > 0.5, Wl > 0.5; torso = ~arm & ~leg
    gs = lambda c, w: np.exp(-((z - c) / w) ** 2)
    f = np.zeros(len(co), np.float32)
    if kind == 'boots':
        f[:] = gs(L['ankle'] + 0.07, 0.04)
    elif kind == 'stockings':
        f[:] = 0.2
    else:
        legz = z[leg].min() if leg.any() else L['ankle']
        f[arm] = np.maximum(gs(L['elbow'], 0.07), 0.6 * gs(L['wrist'] + 0.03, 0.04))[arm]
        f[leg] = np.maximum(gs(L['knee'], 0.08), 0.9 * gs(legz + 0.06, 0.05))[leg]
        f[torso] = np.maximum(gs(L['waist'], 0.06), 0.4 * gs(L['shoulder'] - 0.06, 0.08))[torso]
    set_float(g, 'fold', f); set_float(g, 'drape', np.zeros(len(co)))

def _smooth(a, b, t):
    t = np.clip((t - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t)

def skirt(skirt_helper, L, J, length='ankle', kind='dress', open_front=False, slit=False, name='skirt'):
    """A skirt (dress) or a coat's tails cut from MakeHuman's skirt helper, swinging on the game's coat bones."""
    co = _coords(skirt_helper); z = co[:, 2]
    bottom = {'ankle': L['ankle'] + 0.045, 'shin': L['knee'] - 0.2, 'knee': L['knee'] - 0.03, 'hip': L['knee'] + 0.24}[length]
    ok = (z >= bottom) & (z <= L['waist'] + 0.012)
    g = copy_faces(skirt_helper, f"{skirt_helper.name.rsplit('.', 1)[0]}.{name}", lambda p: ok[list(p.vertices)].all())
    gco = _coords(g)
    cut = []
    for p in g.data.polygons:
        c = gco[list(p.vertices)].mean(0)
        if open_front and abs(c[0]) < 0.028 and c[1] < -0.02: cut.append(p.index)
        if slit and abs(c[0]) < 0.007 and c[1] > 0.02 and c[2] < J['hips'].z - 0.22: cut.append(p.index)
    if cut:
        bm = bmesh.new(); bm.from_mesh(g.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in set(cut)], context='FACES'); bm.to_mesh(g.data); bm.free()
    offset_along_normals(g, LAYER['coat'] + 0.004 if kind == 'coat' else LAYER['dress'])
    # A-line: close over the hips, flaring out towards the hem (room for the legs and hands)
    co = _coords(g); top = J['hips'].z - 0.04
    t = np.clip((top - co[:, 2]) / max(1e-3, top - bottom), 0, 1)
    flare = (0.05 if kind == 'coat' else 0.13) * t ** 1.4
    rx, ry = co[:, 0], co[:, 1] - J['hips'].y
    rr = np.maximum(np.hypot(rx, ry), 1e-4)
    co[:, 0] += rx / rr * flare; co[:, 1] += ry / rr * flare
    g.data.vertices.foreach_set('co', co.astype(np.float32).ravel()); g.data.update()
    hem(g, 0.004)
    # weights: the top hugs the hips, the rest hangs from the coat bones by side (front-left, front-right, back)
    co = _coords(g)
    t = np.clip((L['waist'] - co[:, 2]) / max(1e-3, L['waist'] - bottom), 0, 1)
    a = np.arctan2(co[:, 0], -(co[:, 1] - J['hips'].y))  # 0 = front, +90 deg = the character's left (+X in Blender)
    wl, wr, wb = [np.maximum(0, np.cos(a - c)) ** 1.5 for c in (math.radians(60), math.radians(-60), math.pi)]
    tot = wl + wr + wb + 1e-6; wl, wr, wb = wl / tot, wr / tot, wb / tot
    top = 1 - _smooth(0.0, 0.16, t); low = _smooth(0.35, 0.8, t)
    W = []
    for i in range(len(co)):
        h = top[i]; r = 1 - h
        d = {'hips': h}
        for side, w in (('L', wl[i]), ('R', wr[i]), ('B', wb[i])):
            d[f'coat{side}1'] = r * w * (1 - low[i]); d[f'coat{side}2'] = r * w * low[i]
        W.append(d)
    set_game_weights(g, W)
    set_slot(g, SLOT['coat' if kind == 'coat' else 'skirt'])
    set_float(g, 'fold', np.ones(len(co))); set_float(g, 'drape', np.ones(len(co)))
    return g

def _ellipse_at(body, z0, dz=0.012, group='head'):
    co = _coords(body); W = _vgroup_weights(body, [group])[:, 0]
    m = (np.abs(co[:, 2] - z0) < dz) & (W > 0.5)
    c = co[m]
    cx, cy = 0.0, (c[:, 1].min() + c[:, 1].max()) / 2
    return cx, cy, np.abs(c[:, 0]).max(), (c[:, 1].max() - c[:, 1].min()) / 2

def cowboy_hat(name, body, J, style='cattleman', segs=40):
    """A felt cowboy hat sized to this head: creased crown, curled brim, ribbon band. Weighted to the game's hat bone."""
    seat = J['lids'].z + 0.042
    cx, cy, rx, ry = _ellipse_at(body, seat)
    rx += 0.009; ry += 0.009
    H = {'cattleman': 0.105, 'flat': 0.08, 'bowler': 0.1, 'stetson': 0.12}[style]
    brim = {'cattleman': (0.075, 0.095), 'flat': (0.085, 0.1), 'bowler': (0.035, 0.045), 'stetson': (0.09, 0.11)}[style]
    bm = bmesh.new(); slot_of = {}
    ang = [2 * math.pi * k / segs for k in range(segs)]
    def ring(sx, sy, zf):  # zf(theta) -> z
        return [bm.verts.new((cx + sx * math.sin(a), cy - sy * math.cos(a), zf(a))) for a in ang]
    def bridge(r0, r1, slot):
        for k in range(segs):
            f = bm.faces.new((r0[k], r0[(k + 1) % segs], r1[(k + 1) % segs], r1[k])); slot_of[f] = slot
    # crown: tapered sides, a front pinch, a centre crease on top (bowler: rounded dome)
    rings = []
    for i in range(7):
        u = i / 6
        taper = 1 - 0.1 * u ** 1.3 if style != 'bowler' else math.cos(u * 1.2) ** 0.5
        pinch = (lambda a, u=u: 1 - 0.12 * u * max(0.0, -math.cos(a)) ** 3) if style in ('cattleman', 'stetson') else (lambda a: 1.0)
        rings.append([bm.verts.new((cx + rx * taper * pinch(a) * math.sin(a), cy - ry * taper * pinch(a) * math.cos(a), seat + H * u)) for a in ang])
    for i in range(6): bridge(rings[i], rings[i + 1], 'hat')
    top = rings[-1]
    crease = 0.024 if style in ('cattleman', 'stetson') else (0.0 if style == 'flat' else -0.01)
    cen = bm.verts.new((cx, cy, seat + H - crease))
    for k in range(segs):
        f = bm.faces.new((top[k], top[(k + 1) % segs], cen)); slot_of[f] = 'hat'
    for k, v in enumerate(top):  # the crease runs front to back
        a = ang[k]; v.co.z -= crease * 0.55 * abs(math.cos(a)) ** 2 if style in ('cattleman', 'stetson') else 0.0
    # band
    b0 = ring(rx + 0.002, ry + 0.002, lambda a: seat + 0.002); b1 = ring(rx * 0.995 + 0.002, ry * 0.995 + 0.002, lambda a: seat + 0.03)
    bridge(b0, b1, 'band')
    # brim: top and underside, sides curled up, front and back dipped a touch
    curl = {'cattleman': 0.04, 'stetson': 0.045, 'flat': 0.004, 'bowler': 0.012}[style]
    def brim_ring(f, dz=0.0):
        return ring(rx + brim[0] * f, ry + brim[1] * f, lambda a: seat - 0.002 + dz + curl * (f ** 2) * abs(math.sin(a)) ** 2.2 - 0.012 * f * abs(math.cos(a)) ** 2)
    top_r = [ring(rx, ry, lambda a: seat - 0.002)] + [brim_ring(f) for f in (0.33, 0.66, 1.0)]
    bot_r = [ring(rx, ry, lambda a: seat - 0.007)] + [brim_ring(f, -0.005) for f in (0.33, 0.66, 1.0)]
    for i in range(3):
        bridge(top_r[i], top_r[i + 1], 'hat')
        bridge(bot_r[i + 1], bot_r[i], 'hat')
    bridge(top_r[-1], bot_r[-1], 'hat')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name); bm.to_mesh(me)
    slots = np.zeros(len(me.vertices), np.int32)
    for f, s_ in slot_of.items():
        for v in f.verts: slots[v.index] = max(slots[v.index], SLOT[s_])
    bm.free()
    ob = new_object(name, me)
    a = me.attributes.new('slot', 'INT', 'POINT'); a.data.foreach_set('value', slots)
    set_game_weights(ob, [{'hat': 1.0}] * len(me.vertices))
    # UVs: a simple cylindrical/planar map in metres (the bake only needs non-overlapping islands)
    _metric_uv(ob)
    return ob, seat, (cx, cy, rx, ry)

def _metric_uv(ob):
    me = ob.data
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    uv = me.uv_layers['UVMap']
    co = _coords(ob)
    for p in me.polygons:
        nrm = p.normal
        for li in p.loop_indices:
            v = co[me.loops[li].vertex_index]
            if abs(nrm.z) > 0.6: uv.data[li].uv = (v[0], v[1])
            elif abs(nrm.x) > abs(nrm.y): uv.data[li].uv = (v[1], v[2])
            else: uv.data[li].uv = (v[0], v[2])

def small_box(name, center, size, slot, bone, weights=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((center[0] + v.co.x * size[0], center[1] + v.co.y * size[1], center[2] + v.co.z * size[2]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = new_object(name, me)
    set_slot(ob, SLOT[slot]); set_game_weights(ob, [weights or {bone: 1.0}] * len(me.vertices)); _metric_uv(ob)
    return ob

def _front_y(co, x, z, r=0.02):
    m = (np.abs(co[:, 0] - x) < r) & (np.abs(co[:, 2] - z) < r) & (co[:, 1] < 0)
    return float(co[m, 1].min()) if m.any() else -0.12

def badge(name, tights, L):
    """A tin star on the left breast (the character's left is +X in Blender)."""
    co = _coords(tights); z = L['shoulder'] - 0.115; x = 0.075
    y = _front_y(co, x, z) - LAYER['vest'] - 0.006
    bm = bmesh.new(); pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5; r = 0.022 if k % 2 == 0 else 0.0095
        pts.append((x + r * math.cos(a), z + r * math.sin(a)))
    f = [bm.verts.new((px, y, pz)) for px, pz in pts]; b = [bm.verts.new((px, y + 0.003, pz)) for px, pz in pts]
    bm.faces.new(f); bm.faces.new(list(reversed(b)))
    for k in range(10): bm.faces.new((f[k], f[(k + 1) % 10], b[(k + 1) % 10], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = new_object(name, me); set_slot(ob, SLOT['metal']); set_game_weights(ob, [{'chest': 1.0}] * len(me.vertices)); _metric_uv(ob)
    return ob

def _tube(bm, path, radius, segs=8, flat=1.0, up=Vector((0, 0, 1))):
    """A tube along `path` (Vectors) with radius(i); cross-section squashed by `flat`. Returns the rings."""
    rings = []
    n = len(path)
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        side = t.cross(up); side = side.normalized() if side.length > 1e-6 else Vector((1, 0, 0))
        nrm = side.cross(t).normalized()
        r = radius(i)
        rings.append([bm.verts.new(p + side * r * math.cos(a) + nrm * r * flat * math.sin(a)) for a in [2 * math.pi * k / segs for k in range(segs)]])
    for i in range(n - 1):
        for k in range(segs):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % segs], rings[i + 1][(k + 1) % segs], rings[i + 1][k]))
    for ring, rev in ((rings[0], True), (rings[-1], False)):
        c = bm.verts.new(sum((v.co for v in ring), Vector()) / len(ring))
        for k in range(segs):
            bm.faces.new((ring[(k + 1) % segs], ring[k], c) if rev else (ring[k], ring[(k + 1) % segs], c))
    return rings

def katana(name, L, J):
    """A sheathed sword at the left hip, edge up, hilt forward (Meiji style: a reverse-blade sword)."""
    hip = Vector((0.165, J['hips'].y - 0.01, L['waist'] - 0.035))
    d = Vector((0.08, 0.8, -0.6)).normalized()        # towards the back and down
    parts = []
    for part, a, b, r, flat, slot_m in (('scabbard', 0.0, 0.74, 0.016, 0.62, 'lacquer'), ('hilt', -0.27, -0.015, 0.0135, 0.78, 'wrap'),
                                        ('tsuba', -0.015, 0.0, 0.036, 0.85, 'brass')):
        bm = bmesh.new()
        n = 12 if part == 'scabbard' else 6 if part == 'hilt' else 2
        path = [hip + d * (a + (b - a) * i / (n - 1)) + Vector((0, 0, 0.035 * math.sin(math.pi * i / max(1, n - 1)) if part == 'scabbard' else 0.0)) for i in range(n)]
        _tube(bm, path, (lambda i, r=r, n=n, part=part: r * (0.8 if part == 'scabbard' and i == n - 1 else 1.0)), 10, flat)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        me = bpy.data.meshes.new(f'{name}_{part}'); bm.to_mesh(me); bm.free()
        ob = new_object(f'{name}_{part}', me); set_slot(ob, SLOT['metal']); set_game_weights(ob, [{'hips': 1.0}] * len(me.vertices)); _metric_uv(ob)
        ob['sdp_mat'] = slot_m
        parts.append(ob)
    return parts

# ------------------------------------------------------------------ Part 26e: the 1899 baddies' accessories
def _torus(bm, centre, axis, R, r, nu=14, nv=5):
    """A ring of radius R (tube r) around `axis` through `centre` (bmesh)."""
    a = axis.normalized(); u = a.orthogonal().normalized(); v = a.cross(u)
    rings = []
    for i in range(nu):
        t = 2 * math.pi * i / nu; d = u * math.cos(t) + v * math.sin(t); c = centre + d * R
        rings.append([bm.verts.new(c + d * (r * math.cos(2 * math.pi * j / nv)) + a * (r * math.sin(2 * math.pi * j / nv))) for j in range(nv)])
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((rings[i][j], rings[(i + 1) % nu][j], rings[(i + 1) % nu][(j + 1) % nv], rings[i][(j + 1) % nv]))

def spectacles(name, body, eyes, tint='rose'):
    """Round tinted spectacles: wire rims round two smoked lenses, a bridge, temples back past the ears. The lenses
    bake opaque and glossy (they read as tinted glass), the wire as gold. Weighted to the head, in the metal slot."""
    co = np.concatenate([_coords(e) for e in eyes]) if eyes else None
    if co is None or not len(co): return []
    sides = [co[co[:, 0] > 0], co[co[:, 0] < 0]]
    if any(len(x) == 0 for x in sides): return []
    cen = [Vector(x.mean(0)) for x in sides]
    front = float(min(x[:, 1].min() for x in sides))       # the corneas (forward is -Y)
    r = 0.021; y = front - 0.011; z = (cen[0].z + cen[1].z) / 2 + 0.002
    bco = _coords(body)
    def half_width(yy, zz):  # how wide the head is at this depth and height
        m = (np.abs(bco[:, 1] - yy) < 0.008) & (np.abs(bco[:, 2] - zz) < 0.012)
        return float(np.abs(bco[m, 0]).max()) if m.any() else 0.075
    out = []
    # lenses: shallow domes, tinted
    bm = bmesh.new()
    for c in cen:
        ring = [bm.verts.new((c.x + r * math.cos(2 * math.pi * k / 24), y, z + r * math.sin(2 * math.pi * k / 24))) for k in range(24)]
        mid = bm.verts.new((c.x, y - 0.0025, z)); back = bm.verts.new((c.x, y + 0.0005, z))
        for k in range(24): bm.faces.new((ring[k], ring[(k + 1) % 24], mid)); bm.faces.new((ring[(k + 1) % 24], ring[k], back))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(f'{name}_lenses'); bm.to_mesh(me); bm.free()
    ob = new_object(f'{name}_lenses', me); ob['sdp_mat'] = 'lens_' + tint; out.append(ob)
    # wire: two rims, a bridge, the hinges and temples
    bm = bmesh.new()
    for c in cen: _torus(bm, Vector((c.x, y, z)), Vector((0, 1, 0)), r + 0.0008, 0.0011)
    inner = sorted(cen, key=lambda c: abs(c.x))
    xi = [c.x - math.copysign(r, c.x) for c in cen]
    bridge = [Vector((xi[0] + (xi[1] - xi[0]) * t, y - 0.002 * math.sin(math.pi * t), z + 0.006 + 0.004 * math.sin(math.pi * t))) for t in np.linspace(0, 1, 6)]
    _tube(bm, bridge, lambda i: 0.0011, 5, 1.0, up=Vector((0, -1, 0)))
    for c in cen:
        sx = math.copysign(1.0, c.x); x0 = c.x + sx * (r + 0.0015)
        path = [Vector((x0, y, z)), Vector((x0 + sx * 0.008, y + 0.004, z))]
        for t in np.linspace(0.12, 1.0, 7):
            yy = y + 0.004 + 0.088 * t; hw = half_width(yy, z + 0.002) + 0.0035
            path.append(Vector((sx * max(abs(path[-1].x), hw), yy, z + 0.002 - 0.006 * t * t)))
        path.append(path[-1] + Vector((0, 0.012, -0.016)))         # hooked behind the ear
        _tube(bm, path, lambda i: 0.0011, 5, 1.0, up=Vector((sx, 0, 0)))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(f'{name}_wire'); bm.to_mesh(me); bm.free()
    ow = new_object(f'{name}_wire', me); ow['sdp_mat'] = 'gold'; out.append(ow)
    for o in out:
        set_slot(o, SLOT['metal']); set_game_weights(o, [{'head': 1.0}] * len(o.data.vertices)); _metric_uv(o)
        for p_ in o.data.polygons: p_.use_smooth = True
    return out

def hip_chain(name, tights, L, J):
    """A steel chain swinging from the belt at the right hip round to the back pocket (the right is -X in Blender)."""
    co = _coords(tights)
    def surf(x, z, back):  # the trousers' surface at (x, z), front or back, a little proud of it
        m = (np.abs(co[:, 0] - x) < 0.02) & (np.abs(co[:, 2] - z) < 0.02)
        if not m.any(): return J['hips'].y + (0.11 if back else -0.11)
        return float(co[m, 1].max() + 0.014) if back else float(co[m, 1].min() - 0.014)
    def side(z):
        m = (np.abs(co[:, 2] - z) < 0.02) & (co[:, 0] < 0)
        return float(co[m, 0].min() - 0.016) if m.any() else J['thighR'].x - 0.09
    w = L['waist'] - 0.012
    ctrl = [Vector((-0.085, surf(-0.085, w, False), w)), Vector((-0.13, surf(-0.13, w - 0.07, False) + 0.01, w - 0.09)),
            Vector((side(w - 0.17), J['hips'].y, w - 0.17)), Vector((-0.13, surf(-0.13, w - 0.08, True) - 0.01, w - 0.1)), Vector((-0.08, surf(-0.08, w - 0.03, True), w - 0.03))]
    pts = []  # a smooth path through the control points, then links every 11 mm
    for i in range(len(ctrl) - 1):
        a, b = ctrl[i], ctrl[i + 1]; pa = ctrl[max(0, i - 1)]; pb = ctrl[min(len(ctrl) - 1, i + 2)]
        for t in np.linspace(0, 1, 12, endpoint=False):
            t2, t3 = t * t, t * t * t
            pts.append(0.5 * ((2 * a) + (-pa + b) * t + (2 * pa - 5 * a + 4 * b - pb) * t2 + (-pa + 3 * a - 3 * b + pb) * t3))
    pts.append(ctrl[-1])
    bm = bmesh.new(); acc = 0.0; k = 0
    for i in range(1, len(pts)):
        seg = (pts[i] - pts[i - 1]).length; acc += seg
        if acc < 0.011: continue
        acc = 0.0; d = (pts[i] - pts[i - 1]).normalized(); side_ = d.cross(Vector((0, 0, 1))).normalized() if abs(d.z) < 0.95 else Vector((1, 0, 0))
        axis = side_ if k % 2 == 0 else d.cross(side_).normalized()   # links alternate by a quarter turn
        _torus(bm, pts[i], axis, 0.0055, 0.0012, 10, 4); k += 1
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = new_object(name, me); ob['sdp_mat'] = 'steel'
    set_slot(ob, SLOT['metal']); set_game_weights(ob, [{'hips': 1.0}] * len(me.vertices)); _metric_uv(ob)
    return ob

def shag(h, strength=1.0, seed=11):
    """Cuts a bob into a shag: the lower layers flick out and the ends go choppy (by angle round the head)."""
    co = _coords(h)
    if not len(co): return
    top = float(co[:, 2].max()); cx = float(co[:, 0].mean()); cy = float(co[:, 1].mean())
    rng = np.random.default_rng(seed); ph = rng.uniform(0, 6.283, 3)
    ang = np.arctan2(co[:, 1] - cy, co[:, 0] - cx)
    t = np.clip((top - 0.085 - co[:, 2]) / 0.13, 0, 1)            # 0 above the ears, 1 at the ends
    rad = np.stack([co[:, 0] - cx, co[:, 1] - cy], 1); n = np.linalg.norm(rad, axis=1, keepdims=True) + 1e-6; rad /= n
    chop = 0.5 + 0.5 * np.sin(ang * 7 + ph[0]) * np.sin(ang * 3 + ph[1])
    front = co[:, 1] < cy - 0.05                                      # the fringe keeps its line
    push = (0.018 * t ** 1.6 + 0.012 * t ** 2 * chop) * strength * np.where(front, 0.25, 1.0)
    co[:, 0] += rad[:, 0] * push; co[:, 1] += rad[:, 1] * push
    co[:, 2] += (0.016 * t ** 2 * (chop - 0.35) + 0.006 * t ** 3) * strength * np.where(front, 0.2, 1.0)  # choppy lengths, ends flicked up
    h.data.vertices.foreach_set('co', co.astype(np.float32).ravel()); h.data.update()

def _surface_tree(body):
    co = _coords(body); polys = [tuple(p.vertices) for p in body.data.polygons]
    return BVHTree.FromPolygons([Vector(c) for c in co], polys)

def _onto(tree, p, dirn, off, axis_y=0.0):
    """Projects p along -dirn onto the body (from outside), then lifts it `off` along dirn. If that misses (past the
    edge of the face), it aims at the head's axis instead and lifts along the surface normal."""
    hit = tree.ray_cast(p + dirn * 0.3, -dirn, 0.6)
    if hit[0] is not None: return hit[0] + dirn * off
    c = Vector((0.0, axis_y, p.z)); d = (p - c); d.z = 0.0
    if d.length < 1e-6: return p
    d.normalize()
    hit = tree.ray_cast(c + d * 0.3, -d, 0.6)
    return (hit[0] + hit[1] * off) if hit[0] is not None else p

def anime_hair(cid, body, J, LM, color_ribbon=True):
    """Solid, toon-style hair: a full cap, a fringe of pointed bangs, two long locks framing the face and a high
    ponytail tied with a ribbon. Part of the opaque mesh (baked, tinted by the hair colour in game)."""
    E, M = Vector(LM['eyes']), Vector(LM['mouth'])
    tree = _surface_tree(body)
    out = []
    # the cap: the scalp, puffed out and smoothed
    Wsc = _vgroup_weights(body, ['scalp', 'head'])
    co = _coords(body)
    cap_ok = (Wsc[:, 0] > 0.3) | ((Wsc[:, 1] > 0.5) & (co[:, 2] > E.z + 0.045) & (co[:, 1] > E.y + 0.01))
    cap = copy_faces(body, f'SDP_{cid}.animecap', lambda p: cap_ok[list(p.vertices)].all())
    for lay in list(cap.data.uv_layers): cap.data.uv_layers.remove(lay)
    cap.data.uv_layers.new(name='UVMap')
    offset_along_normals(cap, 0.011)
    soften(cap, np.ones(len(cap.data.vertices), bool), 0.004, 10)
    hem(cap, 0.006)
    out.append(cap)
    bm = bmesh.new()
    top = max(v.co.z for v in cap.data.vertices)
    hairline = E.z + 0.052
    # bangs: pointed locks across the forehead, the middle ones shorter
    rng = np.random.default_rng(3)
    for k, (xk, lz, wk) in enumerate([(-0.06, -0.012, 0.016), (-0.042, 0.004, 0.019), (-0.021, 0.013, 0.02), (-0.004, 0.02, 0.018), (0.014, 0.011, 0.021),
                                     (0.033, 0.002, 0.019), (0.052, -0.006, 0.017), (0.066, -0.02, 0.013)]):
        x0 = xk; x1 = xk * 1.2 + rng.normal(0, 0.004)
        L_end = E.z + lz
        path = []
        for i in range(8):
            t = i / 7
            z = hairline + 0.035 * (1 - t) ** 1.5 + (L_end - hairline) * t
            x = x0 + (x1 - x0) * t ** 1.3
            p = _onto(tree, Vector((x, -0.2, z)), Vector((0, -1, 0)), 0.01 + 0.008 * (1 - t), LM['earY'])
            path.append(p)
        _tube(bm, path, lambda i, w0=wk: w0 * (1 - (i / 7) ** 1.5) + 0.0008, 6, 0.45, up=Vector((0, -1, 0)))
    # two long locks in front of the ears
    for sx in (-1, 1):
        path = []
        for i in range(9):
            t = i / 8
            z = E.z + 0.035 + (LM['chinZ'] - 0.025 - E.z - 0.035) * t
            y = LM['earY'] - 0.03 - 0.012 * t
            if t <= 0.55:  # along the temple and cheek...
                p = _onto(tree, Vector((sx * 0.2, y, z)), Vector((sx, 0, 0)), 0.01 + 0.004 * t, LM['earY'])
            else:          # ...then hanging free past the jaw
                q = path[-1]; p = Vector((q.x, q.y - 0.002, z))
            path.append(p)
        _tube(bm, path, lambda i: 0.012 * (1 - (i / 8) ** 2.2) + 0.0008, 6, 0.4, up=Vector((sx, 0, 0)))
    # the ponytail, tied high at the back of the crown
    back = max(v.co.y for v in cap.data.vertices if v.co.z > top - 0.06)
    tie = Vector((0, back - 0.012, top - 0.035))
    chest_back = max((c[1] for c in co if abs(c[0]) < 0.05 and J['chest'].z - 0.15 < c[2] < J['chest'].z + 0.15), default=0.12)
    path = [tie + Vector((0, 0.01, 0.0)), tie + Vector((0, 0.05, 0.02)), tie + Vector((0, 0.085, -0.02)), tie + Vector((0, 0.095, -0.1))]
    for i in range(1, 6):
        zz = tie.z - 0.1 - 0.09 * i
        path.append(Vector((0.004 * math.sin(i), max(chest_back + 0.045, tie.y + 0.09 - 0.008 * i), zz)))
    pr = lambda i, n=len(path): (0.024 + 0.038 * math.sin(math.pi * min(1.0, (i + 0.8) / n)) ** 0.7 * (1 - i / n) ** 0.35) if i < n - 1 else 0.003
    rings = _tube(bm, path, pr, 12, 0.92, up=Vector((1, 0, 0)))
    me = bpy.data.meshes.new(f'SDP_{cid}.animelocks'); bm.to_mesh(me); bm.free()
    locks = new_object(f'SDP_{cid}.animelocks', me)
    # weights: the head; the ponytail's lower half follows the neck and chest
    lco = _coords(locks)
    W = []
    for c in lco:
        f = _ss(tie.z - 0.12, tie.z - 0.42, c[2]) if c[1] > tie.y + 0.02 else 0.0
        W.append({'head': 1 - f, 'neck': f * 0.4, 'chest': f * 0.6} if f > 0 else {'head': 1.0})
    set_game_weights(locks, W); _metric_uv(locks)
    for p in locks.data.polygons: p.use_smooth = True
    out.append(locks)
    # the ribbon: two loops and two tails at the tie
    bm = bmesh.new()
    for sx in (-1, 1):
        loop = [tie + Vector((sx * 0.012 * math.sin(math.pi * t) + sx * 0.05 * t, 0.012 + 0.012 * math.sin(math.pi * t), 0.028 * math.sin(math.pi * t))) for t in np.linspace(0, 1, 7)]
        _tube(bm, loop, lambda i: 0.011, 6, 0.25, up=Vector((0, 1, 0)))
        tail = [tie + Vector((sx * (0.006 + 0.02 * t), 0.018, -0.09 * t)) for t in np.linspace(0, 1, 6)]
        _tube(bm, tail, lambda i: 0.01, 6, 0.2, up=Vector((0, 1, 0)))
    me = bpy.data.meshes.new(f'SDP_{cid}.ribbon'); bm.to_mesh(me); bm.free()
    rib = new_object(f'SDP_{cid}.ribbon', me); set_game_weights(rib, [{'head': 1.0}] * len(me.vertices)); _metric_uv(rib)
    set_slot(rib, SLOT['bandana'])
    out.append(rib)
    for o in (cap, locks): set_slot(o, SLOT['hair'])
    if cap.data.uv_layers: _metric_uv(cap)
    cap.vertex_groups.clear(); set_game_weights(cap, [{'head': 1.0}] * len(cap.data.vertices))
    return out

def scalp_cap(cid, body, LM):
    """A thin shell over the scalp in the hair's colour (the hair slot), under the hair cards, so a long, thin style
    never shows skin at the crown or the parting."""
    E = Vector(LM['eyes']); Wsc = _vgroup_weights(body, ['scalp', 'head']); co = _coords(body)
    ok = (Wsc[:, 0] > 0.3) | ((Wsc[:, 1] > 0.5) & (co[:, 2] > E.z + 0.06) & (co[:, 1] > E.y + 0.02))
    cap = copy_faces(body, f'SDP_{cid}.scalpcap', lambda p: ok[list(p.vertices)].all())
    for lay in list(cap.data.uv_layers): cap.data.uv_layers.remove(lay)
    cap.data.uv_layers.new(name='UVMap')
    offset_along_normals(cap, 0.0035); soften(cap, np.ones(len(cap.data.vertices), bool), 0.002, 6)
    set_slot(cap, SLOT['hair']); cap.vertex_groups.clear(); set_game_weights(cap, [{'head': 1.0}] * len(cap.data.vertices)); _metric_uv(cap)
    for p_ in cap.data.polygons: p_.use_smooth = True
    return cap

def anime_hair_material():
    """Grey hair for the toon look: strand streaks and a light ring around the crown (tinted in game)."""
    m = bpy.data.materials.get('SDP_anime_hair')
    if m: return m
    m = bpy.data.materials.new('SDP_anime_hair'); nt, bsdf = _nodes(m); N = nt.nodes.new; L = nt.links.new
    tc = N('ShaderNodeTexCoord')
    mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (60, 60, 3); L(tc.outputs['Object'], mp.inputs['Vector'])
    st = N('ShaderNodeTexNoise'); st.inputs['Scale'].default_value = 3; st.inputs['Detail'].default_value = 2; L(mp.outputs['Vector'], st.inputs['Vector'])
    r = N('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = 0.3; e[0].color = (0.62, 0.62, 0.62, 1); e[1].position = 0.7; e[1].color = (0.85, 0.85, 0.85, 1)
    L(st.outputs['Fac'], r.inputs['Fac'])
    L(r.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.45
    return m

def toon_skin(mat, color, amount=0.72):
    """Flattens the skin towards one colour for the toon look (the lips and cheeks keep a little of the texture)."""
    if not mat or not mat.use_nodes or mat.get('sdp_toon'): return
    nt = mat.node_tree; N = nt.nodes.new; L = nt.links.new
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf or not bsdf.inputs['Base Color'].is_linked: return
    src = bsdf.inputs['Base Color'].links[0].from_socket
    mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MIX'; ins = {i.identifier: i for i in mx.inputs}
    ins['Factor_Float'].default_value = amount; L(src, ins['A_Color']); ins['B_Color'].default_value = (*color, 1)
    L([o for o in mx.outputs if o.identifier == 'Result_Color'][0], bsdf.inputs['Base Color'])
    mat['sdp_toon'] = 1

def bandana_flap(name, tights, L):
    """The triangle of a neckerchief hanging at the front."""
    co = _coords(tights)
    def front_y(x, z):
        m = (np.abs(co[:, 0] - x) < 0.02) & (np.abs(co[:, 2] - z) < 0.02) & (co[:, 1] < 0)
        return float(co[m, 1].min()) if m.any() else -0.1
    zt = L['neck'] - 0.02
    bm = bmesh.new()
    rows = 4; vs = []
    for r in range(rows + 1):
        u = r / rows; row = []
        xl, xr = -0.06 * (1 - u), 0.06 * (1 - u)
        for c in range(rows + 1 - r):
            xx = xl + (xr - xl) * (c / max(1, rows - r)) if rows - r else 0.0
            zz = zt - 0.13 * u
            row.append(bm.verts.new((xx, front_y(xx, zz) - 0.013, zz)))
        vs.append(row)
    for r in range(rows):
        for c in range(len(vs[r]) - 1):
            bm.faces.new((vs[r][c], vs[r][c + 1], vs[r + 1][c]))
            if c < len(vs[r + 1]) - 1: bm.faces.new((vs[r][c + 1], vs[r + 1][c + 1], vs[r + 1][c]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for f in bm.faces:
        if f.normal.y > 0: f.normal_flip()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = new_object(name, me)
    set_slot(ob, SLOT['bandana']); set_game_weights(ob, [{'chest': 0.7, 'neck': 0.3}] * len(me.vertices)); _metric_uv(ob)
    return ob

def cover_skin(body, L, cov):
    """Deletes the body faces hidden under the clothes (with a margin so no gaps show at the edges)."""
    co = _coords(body); Wa, Wl = classify(body)
    arm, leg = Wa > 0.5, Wl > 0.5; torso = ~arm & ~leg
    z = co[:, 2]; m = 0.022
    hid = np.zeros(len(co), bool)
    if 'shirt' in cov:
        hid |= torso & (z >= L['waist'] - 0.05) & (z <= L['collar'] - 0.03)
        hid |= arm & (z >= cov['shirt'] + m)
    if cov.get('vneck'):  # the skin shows in the V
        vz = L['waist'] + 0.62 * (L['shoulder'] - L['waist'])
        hid &= ~((co[:, 1] < -0.01) & (z > vz - 0.03 + 1.9 * np.abs(co[:, 0])))
    if 'trousers' in cov:
        hid |= torso & (z <= L['waist'])
        hid |= leg & (z >= cov['trousers'] + m)
    if 'boots' in cov:
        hid |= leg & (z <= L['bootTop'] - m)
    bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
    kill = [bm.faces[p.index] for p in body.data.polygons if hid[list(p.vertices)].all()]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(body.data); bm.free()
    return len(kill)

def trim_hair_under_hat(hair, seat, ell):
    """Hat hair: whatever is inside the crown is pressed down under the band (faces fully inside are dropped)."""
    cx, cy, rx, ry = ell
    co = _coords(hair)
    rr = ((co[:, 0] - cx) / (rx + 0.004)) ** 2 + ((co[:, 1] - cy) / (ry + 0.004)) ** 2
    inside = (co[:, 2] > seat + 0.004) & (rr < 1.0)
    bm = bmesh.new(); bm.from_mesh(hair.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[p.index] for p in hair.data.polygons if inside[list(p.vertices)].all()], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(hair.data); bm.free()
    co = _coords(hair)
    rr = ((co[:, 0] - cx) / (rx + 0.004)) ** 2 + ((co[:, 1] - cy) / (ry + 0.004)) ** 2
    press = (co[:, 2] > seat - 0.004) & (rr < 1.15)
    co[press, 2] = seat - 0.004 - 0.004 * np.clip(rr[press], 0, 1)
    sh = np.clip(rr[press], 0.0, 1.15)
    hair.data.vertices.foreach_set('co', co.ravel()); hair.data.update()

def apron(dress_skirt, J, L, name):
    """A work apron: the front panel of the dress skirt, a little outside it, from the waist to below the knee."""
    co = _coords(dress_skirt)
    z0 = L['knee'] - 0.17
    def ok(p):
        c = co[list(p.vertices)].mean(0)
        return abs(c[0]) < 0.16 and c[1] < J['hips'].y - 0.015 and c[2] > z0
    g = copy_faces(dress_skirt, name, ok)
    offset_along_normals(g, LAYER['apron']); relax_boundary(g); hem(g, 0.003)
    set_slot(g, SLOT['apron'])
    return g

def hat_seat(body, J):
    """Where a hat sits on this head: the band height and the head's ellipse there (crown inner radii), Blender coords."""
    seat = J['lids'].z + 0.042
    cx, cy, rx, ry = _ellipse_at(body, seat)
    return seat, (cx, cy, rx + 0.009, ry + 0.009)

def coat_style(o):
    """The wardrobe name of an outfit's coat spec."""
    return o.get('style') or {'shin': 'duster', 'knee': 'frock'}.get(o.get('tails'), 'jacket')

HAIR_STYLES = ('short01', 'short02', 'short03', 'short04', 'long01', 'ponytail01', 'braid01', 'bob01', 'bob02', 'afro01')

def dress_up(cid, arm, body, parts, outfit, wardrobe=None):
    """Builds the outfit on this body: the base clothes (always worn) and the wardrobe pieces (worn by choice: coats
    with their tails, vest, bandana, shawl, apron). Returns (clothing objects, info)."""
    wardrobe = wardrobe or {}
    J = joints_blender(arm, body)
    L = levels(J)
    tights = helper(body, 'helper-tights', f'SDP_{cid}.tights')
    skirt_h = helper(body, 'helper-skirt', f'SDP_{cid}.skirthelper')
    delete_helpers(body)
    out, cov = [], {}
    def add(g, piece='base'):
        set_piece(g, piece); out.append(g); return g
    for kind, o in outfit.items():
        if kind in ('shirt', 'trousers', 'boots', 'belt', 'bodice', 'stockings'):
            g = add(garment(tights, kind, L, {**o, 'name': kind}))
            if kind in ('shirt', 'bodice'):
                sl = {'long': L['wrist'], 'rolled': L['elbow'] - 0.09, 'short': L['elbow'] + 0.1, 'elbow': L['elbow'] - 0.02}[o.get('sleeve', 'long')]
                cov['shirt'] = min(cov.get('shirt', 9), sl)
                if kind == 'bodice' and o.get('vneck'): cov['vneck'] = True
            if kind == 'trousers': cov['trousers'] = L['bootTop'] - 0.06 if o.get('tucked', True) else L['ankle'] + 0.03
            if kind == 'stockings' and 'skirt' in outfit and outfit['skirt'].get('length', 'ankle') == 'ankle':
                cov['trousers'] = L['bootTop'] - 0.06  # the long skirt hides the legs: drop that skin
            if kind == 'boots': cov['boots'] = True
    dress = None
    if 'skirt' in outfit:
        dress = add(skirt(skirt_h, L, J, outfit['skirt'].get('length', 'ankle'), 'dress', name='skirt'))
    # the wardrobe
    coats = set(wardrobe.get('coats', []))
    if 'coat' in outfit: coats.add(coat_style(outfit['coat']))
    pieces = sorted({pc for st in coats for pc in COATS[st]}, key=PIECES.index)
    co_spec = outfit.get('coat', {})
    if 'coat' in pieces: add(garment(tights, 'coat', L, {**co_spec, 'name': 'coat'}), 'coat')
    for pc, length in (('tailsHip', 'hip'), ('tailsKnee', 'knee'), ('tailsShin', 'shin')):
        if pc in pieces: add(skirt(skirt_h, L, J, length, 'coat', open_front=True, slit=length != 'hip', name=f'coat{pc}'), pc)
    if 'fleece' in pieces: add(garment(tights, 'fleece', L, {'name': 'fleece', 'gap': 0.03}), 'fleece')
    if 'vest' in outfit or wardrobe.get('vest'): add(garment(tights, 'vest', L, {**outfit.get('vest', {}), 'name': 'vest'}), 'vest')
    if 'bandana' in outfit or wardrobe.get('bandana'):
        add(garment(tights, 'bandana', L, {**outfit.get('bandana', {}), 'name': 'bandana'}), 'bandana')
        add(bandana_flap(f'SDP_{cid}.flap', tights, L), 'bandana')
    if wardrobe.get('shawl'):
        g = add(garment(tights, 'shawl', L, {'name': 'shawl'}), 'shawl'); set_float(g, 'drape', np.full(len(g.data.vertices), 0.6))
    if wardrobe.get('apron') and dress is not None: add(apron(dress, J, L, f'SDP_{cid}.apron'), 'apron')
    if 'belt' in outfit:
        co = _coords(tights); m = (np.abs(co[:, 2] - L['waist']) < 0.02) & (np.abs(co[:, 0]) < 0.03)
        yf = float(co[m, 1].min()) if m.any() else J['hips'].y - 0.12
        add(small_box(f'SDP_{cid}.buckle', (0, yf - 0.014, L['waist'] - 0.009), (0.05, 0.008, 0.036), 'metal', 'hips'))
    if 'badge' in outfit: add(badge(f'SDP_{cid}.badge', tights, L))
    if 'glasses' in outfit:  # Part 26e
        eyes = [p for p in parts if p.name.split('.')[-1] in ('high-poly', 'low-poly')]
        for g in spectacles(f'SDP_{cid}.glasses', body, eyes, outfit['glasses'].get('tint', 'rose')): add(g)
    if 'chain' in outfit: add(hip_chain(f'SDP_{cid}.chain', tights, L, J))
    if 'sword' in outfit:
        for g in katana(f'SDP_{cid}.sword', L, J): add(g)
    # hats are a shared model (build_hats); the hair gets a second, hat-pressed copy the game swaps in under a hat
    seat, ell = hat_seat(body, J)
    hat_hair = []
    if wardrobe.get('hats', True):
        for p in parts:
            if p.name.endswith(tuple('.' + h for h in HAIR_STYLES)):
                c = p.copy(); c.data = p.data.copy(); c.name = p.name + '_hat'; scene().collection.objects.link(c)
                trim_hair_under_hat(c, seat, ell); set_piece(c, 'hairHat'); set_piece(p, 'hairFull'); hat_hair.append(c)
    removed = cover_skin(body, L, cov)
    for o in (tights, skirt_h): bpy.data.objects.remove(o, do_unlink=True)
    for g in out + hat_hair:
        if g.parent is None: g.parent = arm
    cx, cy, rx, ry = ell
    seat_game = to_game(Vector((cx, cy, seat)))
    return out, {'skin_faces_removed': removed, 'levels': {k: round(v, 3) for k, v in L.items()}, 'pieces': pieces,
                 'hatHair': hat_hair, 'hatSeat': [round(float(c), 4) for c in seat_game] + [round(float(rx), 4), round(float(ry), 4)],
                 'coats': sorted(coats)}

def hair_weights(h, J):
    """Long hair below the back of the skull hangs from the game's hair bones (the game swings them)."""
    co = _coords(h); n = len(co)
    h1, h2 = J['hair1'], J['hair2']
    behind = _ss(J['head'].y - 0.02, J['head'].y + 0.035, co[:, 1])
    w = _ss(0.0, 0.06, h1.z + 0.015 - co[:, 2]) * behind
    if w.max() < 0.05: return 0
    s = np.clip((h1.z - co[:, 2]) / max(1e-3, h1.z - h2.z), 0, 1)
    gw = _game_weights(h)  # (indices, weights) on the game bones
    names = {i: b for b, i in GI.items()}
    W = []
    for i in range(n):
        d = {}
        for k in range(4):
            if gw[1][i, k] > 1e-4: d[names[int(gw[0][i, k])]] = d.get(names[int(gw[0][i, k])], 0) + float(gw[1][i, k]) * (1 - w[i])
        if w[i] > 1e-4: d['hair1'] = d.get('hair1', 0) + w[i] * (1 - s[i]); d['hair2'] = w[i] * s[i]
        W.append(d)
    set_game_weights(h, W)
    return int((w > 0.05).sum())

# ------------------------------------------------------------------ beards: stubble painted into the skin + hair shells
def face_landmarks(body):
    """Mouth, eyes, jaw and chin (Blender coords). Read before the helpers (the joint cubes) are deleted."""
    co = _coords(body)
    def cen(g):
        c = _group_centroid(body, g); return np.array(c[:]) if c is not None else None
    lips = _vgroup_weights(body, ['lips'])[:, 0] > 0.5
    M = co[lips].mean(0) if lips.any() else cen('joint-mouth')
    eyes = [cen('joint-l-eye'), cen('joint-r-eye')]
    E = (eyes[0] + eyes[1]) / 2
    head = _vgroup_weights(body, ['head'])[:, 0] > 0.5
    front = head & (np.abs(co[:, 0]) < 0.012) & (co[:, 1] < M[1] + 0.01) & (co[:, 2] < M[2])
    chin = float(co[front, 2].min()) if front.any() else float(M[2] - 0.05)
    ears = _vgroup_weights(body, ['ears'])[:, 0] > 0.5
    ear = co[ears].mean(0) if ears.any() else np.array([0.0, M[1] + 0.1, E[2] - 0.01])
    return {'mouth': M, 'eyes': E, 'jaw': cen('joint-jaw'), 'chinZ': chin, 'earY': float(ear[1]), 'earZ': float(ear[2])}

def _ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def beard_weights(body, LM, style):
    """0..1 per body vertex: where this beard style grows (soft edges). Measured around the head: the angle from the
    front (0 deg) to the ear line (90 deg) and the height between the jaw line and the cheek line."""
    co = _coords(body); x, y, z = co[:, 0], co[:, 1], co[:, 2]; ax = np.abs(x)
    M, E = LM['mouth'], LM['eyes']; mz = M[2]; cz = LM['chinZ']
    W = _vgroup_weights(body, ['head', 'neck_01', 'lips', 'ears', 'scalp'])
    ok = ((W[:, 0] + W[:, 1]) > 0.3) & ~(W[:, 2] > 0.3) & ~(W[:, 3] > 0.3) & ~(W[:, 4] > 0.3)
    cy = LM['earY'] - 0.012  # just in front of the ears
    th = np.degrees(np.arctan2(ax, -(y - cy)))
    ztop = mz + 0.017 + (E[2] + 0.004 - (mz + 0.017)) * _ss(22.0, 78.0, th)   # cheek line: under the nose up to the sideburns
    zbot = (cz - 0.035) + (mz - 0.03 - (cz - 0.035)) * _ss(45.0, 86.0, th)    # under the chin, rising to the jaw angle
    w = (1 - _ss(ztop - 0.004, ztop + 0.004, z)) * _ss(zbot - 0.01, zbot + 0.005, z) * (1 - _ss(84.0, 96.0, th))
    w[(ax < 0.019) & (z > mz + 0.012)] = 0  # the nose
    front = 1 - _ss(30.0, 45.0, th)
    must = (1 - _ss(0.03, 0.038, ax)) * _ss(mz + 0.002, mz + 0.006, z) * front
    must = np.maximum(must, (1 - _ss(0.033, 0.04, ax)) * _ss(0.02, 0.026, ax) * _ss(mz - 0.016, mz - 0.01, z) * front)  # drooping ends
    if style == 'mustache': w = w * must
    elif style == 'goatee':
        chin = (1 - _ss(0.022, 0.03, ax)) * (1 - _ss(mz - 0.012, mz - 0.007, z)) * front
        w = w * np.maximum(must, chin)
    elif style == 'chops':
        w = w * np.maximum(must, _ss(28.0, 45.0, th))
    w[~ok] = 0
    return np.clip(w, 0, 1)

# style -> (stubble strength in the skin, shell layers [(offset m, threshold)])
BEARDS = {'stubble': (0.5, []), 'short': (0.7, [(0.0016, 0.3), (0.0032, 0.55)]),
          'full': (0.75, [(0.003, 0.12), (0.0062, 0.32), (0.0095, 0.52), (0.0125, 0.72)]),
          'mustache': (0.6, [(0.0022, 0.25), (0.0045, 0.5)]), 'goatee': (0.65, [(0.002, 0.25), (0.0045, 0.5)]),
          'chops': (0.65, [(0.0025, 0.25), (0.005, 0.5)])}

def stubble_material(mat, color):
    """Darkens the skin where the beard grows (attribute 'beard'): the stubble, and the shadow under the shells."""
    if not mat or not mat.use_nodes or mat.get('sdp_stubble'): return
    nt = mat.node_tree; N = nt.nodes.new; L = nt.links.new
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf or not bsdf.inputs['Base Color'].is_linked: return
    src = bsdf.inputs['Base Color'].links[0].from_socket
    tc = N('ShaderNodeTexCoord')
    dots = N('ShaderNodeTexNoise'); dots.inputs['Scale'].default_value = 650; dots.inputs['Detail'].default_value = 1
    L(tc.outputs['Object'], dots.inputs['Vector'])
    ramp = N('ShaderNodeValToRGB'); el = ramp.color_ramp.elements; el[0].position = 0.38; el[0].color = (0.4, 0.4, 0.4, 1); el[1].position = 0.62; el[1].color = (1, 1, 1, 1)
    L(dots.outputs['Fac'], ramp.inputs['Fac'])
    at = N('ShaderNodeAttribute'); at.attribute_type = 'GEOMETRY'; at.attribute_name = 'beard'
    fac = N('ShaderNodeMath'); fac.operation = 'MULTIPLY'; L(at.outputs['Fac'], fac.inputs[0]); L(ramp.outputs['Color'], fac.inputs[1])
    mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MIX'; ins = {i.identifier: i for i in mx.inputs}
    L(fac.outputs[0], ins['Factor_Float']); L(src, ins['A_Color']); ins['B_Color'].default_value = (*color, 1)
    L([o for o in mx.outputs if o.identifier == 'Result_Color'][0], bsdf.inputs['Base Color'])
    mat['sdp_stubble'] = 1

def beard(cid, body, LM, styles, color_hex):
    """Part 20: the stubble is no longer painted into the skin. The beard area goes into attribute 'beard' (baked into
    the ORM texture's blue channel; the game shades stubble there by amount, so it can grow and be shaved), and each
    beard style in `styles` gets its own hair shells as a wardrobe piece 'beard_<style>'. Returns the shell objects."""
    styles = [st for st in (styles or []) if st in BEARDS]
    if not styles: return []
    set_float(body, 'beard', beard_weights(body, LM, 'full'))
    shells = []
    k = HAIR_CELLS.index('beard'); cu, cv = k % HAIR_GRID, k // HAIR_GRID
    for st in styles:
        strength, layers = BEARDS[st]
        if not layers: continue
        w = beard_weights(body, LM, st)
        for i, (d, thr) in enumerate(layers):
            keep = w > thr
            if keep.sum() < 3: continue
            sh = copy_faces(body, f'SDP_{cid}.beard_{st}{i}', lambda p: keep[list(p.vertices)].all())
            if not len(sh.data.polygons): bpy.data.objects.remove(sh, do_unlink=True); continue
            offset_along_normals(sh, d)
            co = _coords(sh); co[:, 2] -= d * 0.35; sh.data.vertices.foreach_set('co', co.ravel()); sh.data.update()  # hair hangs a little
            for lay in list(sh.data.uv_layers): sh.data.uv_layers.remove(lay)
            uv = sh.data.uv_layers.new(name='atlas')
            span = 0.17 + 0.012 * i; flip = -1 if i % 2 else 1
            u0 = LM['mouth'][0]; z0 = LM['chinZ'] - 0.06
            a = np.empty(len(sh.data.loops), np.int32); sh.data.loops.foreach_get('vertex_index', a)
            U = np.clip(0.5 + flip * (co[a, 0] - u0) / span, 0, 1); V = np.clip((co[a, 2] - z0) / span, 0, 1)
            U = (cu + U * (1 - 2 * HAIR_PAD) + HAIR_PAD) / HAIR_GRID; V = (cv + V * (1 - 2 * HAIR_PAD) + HAIR_PAD) / HAIR_GRID
            uv.data.foreach_set('uv', np.stack([U, V], 1).astype(np.float32).ravel())
            for at in [at.name for at in sh.data.attributes if at.name in ('fold', 'drape', 'beard', 'tint')]: sh.data.attributes.remove(sh.data.attributes[at])
            set_slot(sh, SLOT['beard']); set_piece(sh, f'beard_{st}')
            for p in sh.data.polygons: p.use_smooth = True
            transfer_expressions(body, sh)
            shells.append(sh)
    return shells

def _stubble_mask_material():
    """Emits the stubble mask for the bake: the beard area broken into short dark dots (what the old skin paint did)."""
    m = bpy.data.materials.get('SDP_stubblemask') or bpy.data.materials.new('SDP_stubblemask')
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); L(em.outputs['Emission'], out.inputs['Surface'])
    tc = N('ShaderNodeTexCoord')
    dots = N('ShaderNodeTexNoise'); dots.inputs['Scale'].default_value = 650; dots.inputs['Detail'].default_value = 1
    L(tc.outputs['Object'], dots.inputs['Vector'])
    ramp = N('ShaderNodeValToRGB'); el = ramp.color_ramp.elements; el[0].position = 0.38; el[0].color = (0.45, 0.45, 0.45, 1); el[1].position = 0.62; el[1].color = (1, 1, 1, 1)
    L(dots.outputs['Fac'], ramp.inputs['Fac'])
    at = N('ShaderNodeAttribute'); at.attribute_type = 'GEOMETRY'; at.attribute_name = 'beard'
    fac = N('ShaderNodeMath'); fac.operation = 'MULTIPLY'; L(at.outputs['Fac'], fac.inputs[0]); L(ramp.outputs['Color'], fac.inputs[1])
    L(fac.outputs[0], em.inputs['Color'])
    return m

# ------------------------------------------------------------------ previews (renders for checking the work)
PREVIEW_COLORS = {'shirt': (0.75, 0.7, 0.6), 'trousers': (0.25, 0.28, 0.38), 'stockings': (0.12, 0.1, 0.1), 'boots': (0.25, 0.15, 0.08),
                  'vest': (0.18, 0.14, 0.11), 'belt': (0.12, 0.08, 0.05), 'bandana': (0.55, 0.12, 0.1), 'flap': (0.55, 0.12, 0.1),
                  'hat': (0.35, 0.27, 0.18), 'buckle': (0.8, 0.65, 0.3), 'coat': (0.42, 0.36, 0.28), 'coattails': (0.42, 0.36, 0.28),
                  'bodice': (0.36, 0.22, 0.25), 'skirt': (0.36, 0.22, 0.25)}

def lineup_x(cid):
    """Finished characters stand in a row along +X (the origin stays free for the one being built)."""
    ids = list(CAST)
    return 1.2 + 0.85 * (ids.index(cid) if cid in ids else len(ids))

class solo:
    """Context: only this character renders, standing at the origin."""
    def __init__(self, cid): self.cid = cid
    def __enter__(self):
        self.arm = bpy.data.objects.get(f'SDP_{self.cid}'); self.loc = self.arm.location.copy() if self.arm else None
        if self.arm: self.arm.location = (0, 0, 0)
        self.hidden = []
        for o in scene().objects:
            if o.name.startswith('SDP_') and o.type in ('MESH', 'ARMATURE') and not (o.name == f'SDP_{self.cid}' or o.name.startswith(f'SDP_{self.cid}.')):
                if not o.hide_render: o.hide_render = True; self.hidden.append(o)
        bpy.context.view_layer.update()
        return self
    def __exit__(self, *a):
        if self.arm: self.arm.location = self.loc
        for o in self.hidden: o.hide_render = False
        bpy.context.view_layer.update()

def preview(cid, tag, views=('front', 'back', 'face'), size=(700, 1000)):
    with solo(cid):
        return _preview(cid, tag, views, size)

def _preview(cid, tag, views, size):
    scn = scene(); cam = bpy.data.objects.get('SDP_Cam')
    if not cam:
        cam = bpy.data.objects.new('SDP_Cam', bpy.data.cameras.new('SDP_Cam')); scn.collection.objects.link(cam)
    scn.camera = cam
    for o in bpy.data.objects:
        if o.name.startswith(f'SDP_{cid}.') and o.type == 'MESH' and o.name.split('.')[-1] in PREVIEW_COLORS:
            key = o.name.split('.')[-1]
            m = bpy.data.materials.get('SDP_tmp_' + key) or bpy.data.materials.new('SDP_tmp_' + key)
            m.use_nodes = True; bsdf = m.node_tree.nodes.get('Principled BSDF')
            bsdf.inputs['Base Color'].default_value = (*PREVIEW_COLORS[key], 1); bsdf.inputs['Roughness'].default_value = 0.85
            if not o.data.materials or o.data.materials[0] is None or o.data.materials[0].name.startswith('SDP_tmp_'):
                o.data.materials.clear(); o.data.materials.append(m)
            for p in o.data.polygons: p.use_smooth = True
    shots = {'front': ((1.2, -5.4, 1.0), (0, 0, 0.95), 85), 'back': ((-1.5, 5.3, 1.1), (0, 0, 0.95), 85),
             'face': ((0.35, -1.1, 1.72), (0, 0, 1.66), 70), 'side': ((5.4, -0.6, 1.0), (0, 0, 0.95), 85)}
    files = []
    scn.render.resolution_x, scn.render.resolution_y = size
    for v in views:
        loc, tgt, lens = shots[v]
        cam.data.lens = lens; cam.location = loc
        d = Vector(tgt) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        f = os.path.join(ROOT, '.cache', 'people', f'{tag}_{v}.png'); scn.render.filepath = f
        bpy.ops.render.render(write_still=True, scene=scn.name); files.append(f)
    return files

def _hex(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def default_pieces(cid):
    """The wardrobe pieces a character wears by default (their CAST outfit)."""
    spec = CAST[cid]; o = spec['outfit']; on = {'base'}
    if 'coat' in o: on |= set(COATS[coat_style(o['coat'])])
    if 'vest' in o: on.add('vest')
    if 'bandana' in o: on.add('bandana')
    on.add('hairHat' if o.get('hat') else 'hairFull')
    b = spec.get('beard')
    if b and BEARDS.get(b, (0, []))[1]: on.add(f'beard_{b}')
    return on

class shown_pieces:
    """Context: only the pieces in `on` render; the others collapse out of sight (positions come back afterwards)."""
    def __init__(self, objs, on): self.objs = [o for o in objs if o and 'piece' in o.data.attributes]; self.on = {PIECE[n] for n in on}
    def __enter__(self):
        self.saved = []
        for o in self.objs:
            me = o.data; n = len(me.vertices)
            pc = np.zeros(n, np.int32); me.attributes['piece'].data.foreach_get('value', pc)
            co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co)
            kb = me.shape_keys.key_blocks[0] if me.shape_keys else None
            kco = None
            if kb: kco = np.empty(n * 3, np.float32); kb.data.foreach_get('co', kco)
            hide = ~np.isin(pc, list(self.on))
            if hide.any():
                c2 = co.reshape(-1, 3).copy(); c2[hide] = (0.0, 0.0, -60.0); me.vertices.foreach_set('co', c2.ravel())
                if kb:
                    k2 = kco.reshape(-1, 3).copy(); k2[hide] = (0.0, 0.0, -60.0); kb.data.foreach_set('co', k2.ravel())
                me.update()
            self.saved.append((o, co, kco))
        return self
    def __exit__(self, *a):
        for o, co, kco in self.saved:
            o.data.vertices.foreach_set('co', co)
            if kco is not None: o.data.shape_keys.key_blocks[0].data.foreach_set('co', kco)
            o.data.update()

def _hat_view(cid, style, arm):
    """A copy of a shared hat placed on this character for previews (SDP_<id>.hatview)."""
    allh = bpy.data.objects.get('SDP_hats_all')
    if not allh or style not in HAT_STYLES: return None
    k = HAT_STYLES.index(style)
    pc = np.zeros(len(allh.data.vertices), np.int32); allh.data.attributes['piece'].data.foreach_get('value', pc)
    hv = copy_faces(allh, f'SDP_{cid}.hatview', lambda p: pc[p.vertices[0]] == k)
    hv.hide_render = False; hv.hide_viewport = False
    path = os.path.join(OUT, f'{cid}.sdm')
    with open(path, 'rb') as fh:
        head = fh.read(8); hl = struct.unpack('<I', head[4:8])[0]; h = json.loads(fh.read(hl).decode('utf-8'))
    sx, sy, sz, rx, ry = h['hatSeat']
    hv.parent = arm; hv.location = Vector((-sx, sz, sy))  # (the armature stands unrotated: local = model space)
    k2 = (rx / HAT_REF[0] + ry / HAT_REF[1]) / 2
    hv.scale = (rx / HAT_REF[0], ry / HAT_REF[1], k2)
    return hv

def final_look(cid):
    """Dresses one exported character in its game look (baked atlas tinted per slot, the tinted hair atlas, the default
    wardrobe pieces, the stubble, the shared hat). Returns a function that puts the build state back."""
    spec = CAST[cid]; tints = spec.get('tints', {})
    ob = bpy.data.objects[f'SDP_{cid}.opaque']; hair = bpy.data.objects.get(f'SDP_{cid}.hair')
    pieces = shown_pieces([ob, hair], default_pieces(cid)); pieces.__enter__()
    hv = _hat_view(cid, spec['outfit'].get('hat', {}).get('style'), bpy.data.objects.get(f'SDP_{cid}')) if spec['outfit'].get('hat') else None
    me = ob.data
    slot = np.zeros(len(me.vertices), np.int32); me.attributes['slot'].data.foreach_get('value', slot)
    col = np.ones((len(me.vertices), 4), np.float32)
    for k, name in enumerate(SLOTS):
        t = tints.get(name) or {'skirt': tints.get('dress'), 'hair': spec.get('hairColor'), 'beard': spec.get('beardColor', spec.get('hairColor'))}.get(name)
        if t: col[slot == k, :3] = _hex(t)
    a = me.attributes.get('tint') or me.attributes.new('tint', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', col.ravel())
    def img(name):
        path = os.path.join(OUT, name); im = bpy.data.images.load(path, check_existing=True); im.reload(); return im
    m = bpy.data.materials.get(f'SDP_final_{cid}') or bpy.data.materials.new(f'SDP_final_{cid}')
    nt, bsdf = _nodes(m); N = nt.nodes.new; L = nt.links.new
    uvn = N('ShaderNodeUVMap'); uvn.uv_map = 'atlas'
    ta = N('ShaderNodeTexImage'); ta.image = img(f'{cid}_albedo.webp'); ta.image.colorspace_settings.name = 'sRGB'
    tn = N('ShaderNodeTexImage'); tn.image = img(f'{cid}_normal.webp'); tn.image.colorspace_settings.name = 'Non-Color'
    to = N('ShaderNodeTexImage'); to.image = img(f'{cid}_orm.webp'); to.image.colorspace_settings.name = 'Non-Color'
    for t in (ta, tn, to): L(uvn.outputs['UV'], t.inputs['Vector'])
    at = N('ShaderNodeAttribute'); at.attribute_type = 'GEOMETRY'; at.attribute_name = 'tint'
    sep = N('ShaderNodeSeparateColor'); L(to.outputs['Color'], sep.inputs['Color'])
    mul = N('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; ins = {i.identifier: i for i in mul.inputs}
    ins['Factor_Float'].default_value = 1.0; L(ta.outputs['Color'], ins['A_Color']); L(at.outputs['Color'], ins['B_Color'])
    ao = N('ShaderNodeMix'); ao.data_type = 'RGBA'; ao.blend_type = 'MULTIPLY'; ia = {i.identifier: i for i in ao.inputs}
    ia['Factor_Float'].default_value = 1.0
    L([o for o in mul.outputs if o.identifier == 'Result_Color'][0], ia['A_Color']); L(sep.outputs['Red'], ia['B_Color'])
    st = N('ShaderNodeMix'); st.data_type = 'RGBA'; st.blend_type = 'MIX'; isb = {i.identifier: i for i in st.inputs}
    sk = N('ShaderNodeMath'); sk.operation = 'MULTIPLY'; L(sep.outputs['Blue'], sk.inputs[0])
    sk.inputs[1].default_value = BEARDS.get(spec.get('beard'), (0.0, []))[0] if spec.get('beard') else 0.0
    L(sk.outputs[0], isb['Factor_Float']); L([o for o in ao.outputs if o.identifier == 'Result_Color'][0], isb['A_Color'])
    isb['B_Color'].default_value = (*[c * 0.8 for c in _hex(spec.get('beardColor', spec.get('hairColor', '#3a281a')))], 1)
    L([o for o in st.outputs if o.identifier == 'Result_Color'][0], bsdf.inputs['Base Color'])
    L(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nm = N('ShaderNodeNormalMap'); nm.uv_map = 'atlas'; L(tn.outputs['Color'], nm.inputs['Color']); L(nm.outputs['Normal'], bsdf.inputs['Normal'])
    sw = swapped_materials(ob, m); sw.__enter__()
    hkeep = None
    if hair:
        hm = bpy.data.materials.get(f'SDP_final_hair_{cid}') or bpy.data.materials.new(f'SDP_final_hair_{cid}')
        nt2, b2 = _nodes(hm); N2 = nt2.nodes.new; L2 = nt2.links.new
        uv2 = N2('ShaderNodeUVMap'); uv2.uv_map = 'atlas'
        th = N2('ShaderNodeTexImage'); th.image = img('hair_atlas.webp'); L2(uv2.outputs['UV'], th.inputs['Vector'])
        hc = N2('ShaderNodeMix'); hc.data_type = 'RGBA'; hc.blend_type = 'MULTIPLY'; ih = {i.identifier: i for i in hc.inputs}
        ih['Factor_Float'].default_value = 1.0; L2(th.outputs['Color'], ih['A_Color'])
        ih['B_Color'].default_value = (*[c * 1.15 for c in _hex(spec.get('hairColor', '#3a281a'))], 1)
        L2([o for o in hc.outputs if o.identifier == 'Result_Color'][0], b2.inputs['Base Color'])
        L2(th.outputs['Alpha'], b2.inputs['Alpha']); b2.inputs['Roughness'].default_value = 0.6
        hkeep = list(hair.data.materials); hair.data.materials.clear(); hair.data.materials.append(hm)
    if hv:  # the hat: the shared hats atlas, tinted like the rest
        hcol = np.ones((len(hv.data.vertices), 4), np.float32)
        hs = np.zeros(len(hv.data.vertices), np.int32); hv.data.attributes['slot'].data.foreach_get('value', hs)
        for nm in ('hat', 'band'):
            if tints.get(nm): hcol[hs == SLOT[nm], :3] = _hex(tints[nm])
        a = hv.data.attributes.get('tint') or hv.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', hcol.ravel())
        hm = bpy.data.materials.get('SDP_final_hats') or bpy.data.materials.new('SDP_final_hats')
        nt3, b3 = _nodes(hm); N3 = nt3.nodes.new; L3 = nt3.links.new
        uv3 = N3('ShaderNodeUVMap'); uv3.uv_map = 'atlas'
        t3 = N3('ShaderNodeTexImage'); t3.image = img('hats_albedo.webp'); t3.image.colorspace_settings.name = 'sRGB'; L3(uv3.outputs['UV'], t3.inputs['Vector'])
        a3 = N3('ShaderNodeAttribute'); a3.attribute_type = 'GEOMETRY'; a3.attribute_name = 'tint'
        m3 = N3('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.blend_type = 'MULTIPLY'; i3 = {i.identifier: i for i in m3.inputs}
        i3['Factor_Float'].default_value = 1.0; L3(t3.outputs['Color'], i3['A_Color']); L3(a3.outputs['Color'], i3['B_Color'])
        L3([o for o in m3.outputs if o.identifier == 'Result_Color'][0], b3.inputs['Base Color']); b3.inputs['Roughness'].default_value = 0.85
        hv.data.materials.clear(); hv.data.materials.append(hm)
    def restore():
        sw.__exit__(); pieces.__exit__()
        if hv: bpy.data.objects.remove(hv, do_unlink=True)
        if hair and hkeep is not None:
            hair.data.materials.clear()
            for mm in hkeep: hair.data.materials.append(mm)
    return restore

def _render_setup(engine, samples):
    scn = scene()
    scn.render.engine = engine
    if engine == 'CYCLES':
        scn.cycles.samples = samples
        try: scn.cycles.device = 'GPU'
        except Exception: pass
    if scn.world is None: scn.world = bpy.data.worlds.get('SDP_World') or bpy.data.worlds.new('SDP_World')
    scn.world.use_nodes = True
    bg = scn.world.node_tree.nodes.get('Background')
    if bg: bg.inputs['Color'].default_value = (0.55, 0.62, 0.75, 1); bg.inputs['Strength'].default_value = 0.6
    return scn

def preview_final(cid, tag=None, views=('front', 'face'), size=(700, 1000), expression=None, engine='CYCLES', samples=48):
    """Renders the exported look of one character (see final_look), optionally with one facial expression."""
    ob = bpy.data.objects[f'SDP_{cid}.opaque']; hair = bpy.data.objects.get(f'SDP_{cid}.hair')
    restore = final_look(cid)
    for o in bpy.data.objects:
        if o.name.startswith(f'SDP_{cid}.') and o not in (ob, hair) and o.type == 'MESH' and not o.name.endswith('.hatview'): o.hide_render = True
    keys = [k for o in (ob, hair) if o and o.data.shape_keys for k in o.data.shape_keys.key_blocks if k.name.startswith('X_')]
    for k in keys: k.value = 1.0 if expression and k.name == f'X_{expression}' else 0.0
    _render_setup(engine, samples)
    try:
        return preview(cid, tag or f'{cid}_final' + (f'_{expression}' if expression else ''), views, size)
    finally:
        restore()
        for k in keys: k.value = 0.0

def cast_photo(ids=None, path=None, size=(2400, 900), samples=64, expressions=None):
    """Everyone in their game look, standing in their row: a group picture (.cache/people/cast.png).
    expressions: {id: 'smile'|...} to show a face on someone."""
    ids = [c for c in (ids or CAST) if bpy.data.objects.get(f'SDP_{c}.opaque')]
    scn = _render_setup('CYCLES', samples)
    restores, keys = [], []
    xs, moved = [], []
    for i, c in enumerate(ids):
        arm = bpy.data.objects.get(f'SDP_{c}')
        if arm:  # stand the chosen ones side by side for the picture (back to their row afterwards)
            moved.append((arm, arm.location.x)); arm.location.x = 40.0 + (i - (len(ids) - 1) / 2) * 0.9; xs.append(arm.location.x)
        restores.append(final_look(c))
        for o in (bpy.data.objects.get(f'SDP_{c}.opaque'), bpy.data.objects.get(f'SDP_{c}.hair')):
            if o and o.data.shape_keys:
                for k in o.data.shape_keys.key_blocks:
                    if k.name.startswith(('X_', 'F_')):
                        k.value = 1.0 if expressions and expressions.get(c) and k.name == f'X_{expressions[c]}' else 0.0; keys.append(k)
    hidden = []
    for o in scn.objects:
        if o.type == 'MESH' and o.name.startswith('SDP_') and not any(o.name in (f'SDP_{c}.opaque', f'SDP_{c}.hair', f'SDP_{c}.hatview') for c in ids):
            if not o.hide_render: o.hide_render = True; hidden.append(o)
    cam = bpy.data.objects.get('SDP_Cam') or bpy.data.objects.new('SDP_Cam', bpy.data.cameras.new('SDP_Cam'))
    if cam.name not in scn.collection.objects: scn.collection.objects.link(cam)
    scn.camera = cam
    cx = (min(xs) + max(xs)) / 2 if xs else 0.0; span = (max(xs) - min(xs) + 1.2) if xs else 4.0
    cam.data.lens = 50; cam.data.sensor_width = 36; cam.data.sensor_fit = 'HORIZONTAL'
    dist = span * 50 / 36 * 1.02
    cam.location = (cx, -dist, 1.05); cam.rotation_euler = (Vector((cx, 0, 0.95)) - Vector(cam.location)).to_track_quat('-Z', 'Y').to_euler()
    scn.render.resolution_x, scn.render.resolution_y = size
    f = path or os.path.join(ROOT, '.cache', 'people', 'cast.png'); scn.render.filepath = f
    try:
        bpy.ops.render.render(write_still=True, scene=scn.name)
    finally:
        for r in restores: r()
        for k in keys: k.value = 0.0
        for o in hidden: o.hide_render = False
        for arm, x in moved: arm.location.x = x
    return f

# ------------------------------------------------------------------ facial expressions (MakeHuman expression units, CC0)
# game morph -> list of (unit, weight); units are MakeHuman's targets/expression/units/<race>/<unit>.target.gz
EXPRESSIONS = {
    'blink': [('eye-left-closure', 1.0), ('eye-right-closure', 1.0)],
    'mouthOpen': [('mouth-open', 0.8)],
    'smile': [('mouth-corner-puller', 1.0), ('eye-left-slit', 0.25), ('eye-right-slit', 0.25)],
    'sad': [('mouth-depression', 0.8), ('eyebrows-left-inner-up', 0.8), ('eyebrows-right-inner-up', 0.8)],
    'angry': [('eyebrows-left-down', 1.0), ('eyebrows-right-down', 1.0), ('mouth-compression', 0.6), ('nose-compression', 0.4)],
    'surprise': [('eyebrows-left-up', 1.0), ('eyebrows-right-up', 1.0), ('eye-left-opened-up', 0.8), ('eye-right-opened-up', 0.8), ('mouth-open', 0.35)],
    'pain': [('eye-left-slit', 0.8), ('eye-right-slit', 0.8), ('eyebrows-left-inner-up', 0.6), ('eyebrows-right-inner-up', 0.6), ('mouth-retraction', 0.7)],
}

# face shapes the game mixes per person (only for the generic townsfolk models): game morph 'face.<name>'
FACE_MORPHS = {
    'noseWide': [('nose/nose-scale-horiz-incr', 1.0)], 'noseLong': [('nose/nose-scale-vert-incr', 1.0)], 'noseHump': [('nose/nose-hump-incr', 1.0)],
    'jaw': [('chin/chin-width-incr', 0.8), ('chin/chin-bones-incr', 0.6)], 'chin': [('chin/chin-prominent-incr', 1.0)],
    'cheeks': [('cheek/l-cheek-bones-incr', 1.0), ('cheek/r-cheek-bones-incr', 1.0)],
    'lips': [('mouth/mouth-upperlip-volume-incr', 1.0), ('mouth/mouth-lowerlip-volume-incr', 1.0)],
    'brow': [('eyebrows/eyebrows-trans-down', 1.0), ('forehead/forehead-nubian-incr', 0.5)],
    'age': [('head/head-age-incr', 1.0)], 'fat': [('head/head-fat-incr', 1.0), ('neck/neck-double-incr', 0.5)],
}

def add_face_morphs(body):
    """MakeHuman face targets as shape keys 'F_<name>' (the game mixes them per person for different faces)."""
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService
    from bl_ext.blender_org.mpfb.services.locationservice import LocationService
    root = LocationService.get_mpfb_data('targets')
    if not body.data.shape_keys: body.shape_key_add(name='Basis', from_mix=False)
    n = len(body.data.vertices)
    base = np.empty(n * 3, np.float32); body.data.shape_keys.key_blocks['Basis'].data.foreach_get('co', base); base = base.reshape(-1, 3)
    for name, mix in FACE_MORPHS.items():
        d = np.zeros_like(base)
        for t, w in mix:
            TargetService.load_target(body, os.path.join(root, f'{t}.target.gz'), weight=0.0, name='U_tmp')
            kb = body.data.shape_keys.key_blocks['U_tmp']
            a = np.empty(n * 3, np.float32); kb.data.foreach_get('co', a); d += (a.reshape(-1, 3) - base) * w
            body.shape_key_remove(kb)
        kb = body.shape_key_add(name=f'F_{name}', from_mix=False); kb.data.foreach_set('co', (base + d).ravel())
    return list(FACE_MORPHS)

def _units_dir(race):
    from bl_ext.blender_org.mpfb.services.locationservice import LocationService
    return os.path.join(LocationService.get_mpfb_data('targets'), 'expression', 'units', race)

def add_expressions(body, race='caucasian'):
    """Loads the expression units as shape keys and mixes them into the game's morphs (shape keys 'X_<name>')."""
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService
    if not body.data.shape_keys: body.shape_key_add(name='Basis', from_mix=False)
    n = len(body.data.vertices)
    base = np.empty(n * 3, np.float32); body.data.shape_keys.key_blocks['Basis'].data.foreach_get('co', base); base = base.reshape(-1, 3)
    units = sorted({u for v in EXPRESSIONS.values() for u, _ in v})
    delta = {}
    for u in units:
        TargetService.load_target(body, os.path.join(_units_dir(race), f'{u}.target.gz'), weight=0.0, name=f'U_{u}')
        kb = body.data.shape_keys.key_blocks[f'U_{u}']
        a = np.empty(n * 3, np.float32); kb.data.foreach_get('co', a)
        delta[u] = a.reshape(-1, 3) - base
    for u in units: body.shape_key_remove(body.data.shape_keys.key_blocks[f'U_{u}'])
    for name, mix in EXPRESSIONS.items():
        d = sum(delta[u] * w for u, w in mix)
        kb = body.shape_key_add(name=f'X_{name}', from_mix=False)
        kb.data.foreach_set('co', (base + d).ravel())
    return list(EXPRESSIONS)

def transfer_expressions(src, dst):
    """Brows and lashes follow the face: each vertex takes the morph of the nearest face vertex."""
    if not src.data.shape_keys: return
    from mathutils.kdtree import KDTree
    sco = _coords(src); kd = KDTree(len(sco))
    for i, c in enumerate(sco): kd.insert(c, i)
    kd.balance()
    dco = _coords(dst)
    near = np.array([kd.find(c)[1] for c in dco])
    base = np.empty(len(sco) * 3, np.float32); src.data.shape_keys.key_blocks['Basis'].data.foreach_get('co', base); base = base.reshape(-1, 3)
    if not dst.data.shape_keys: dst.shape_key_add(name='Basis', from_mix=False)
    for kb in src.data.shape_keys.key_blocks:
        if not kb.name.startswith(('X_', 'F_')): continue
        a = np.empty(len(sco) * 3, np.float32); kb.data.foreach_get('co', a); d = a.reshape(-1, 3) - base
        nk = dst.shape_key_add(name=kb.name, from_mix=False); nk.data.foreach_set('co', (dco + d[near]).ravel())

# ------------------------------------------------------------------ bake materials (grey fabrics: the game tints them)
def _nodes(mat):
    mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return nt, bsdf

def fabric(kind):
    """Procedural cloth in object space (seamless anywhere), grey (the game tints it). Two bumps: folds (rings where
    the body bends, from the 'fold' attribute, or hanging folds where 'drape' is 1) and the weave or grain. Wear fades."""
    name = f'SDP_fab_{kind}'
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); nt, bsdf = _nodes(m)
    N = nt.nodes.new; L = nt.links.new
    tc = N('ShaderNodeTexCoord')
    base, scale, rough, weave_k = {'cotton': (0.86, 260, 0.88, 0.35), 'denim': (0.8, 230, 0.9, 0.55), 'wool': (0.84, 190, 0.95, 0.45),
                                   'leather': (0.8, 140, 0.55, 0.4), 'felt': (0.85, 150, 0.9, 0.25), 'canvas': (0.83, 210, 0.92, 0.45),
                                   'silk': (0.88, 300, 0.45, 0.2), 'quilted': (0.8, 150, 0.58, 0.35)}[kind]  # Part 26e: padded leather
    def noise(sc, sx=1.0, sy=1.0, sz=1.0, detail=2.0, dist=0.0):
        n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = sc; n.inputs['Detail'].default_value = detail
        n.inputs['Distortion'].default_value = dist
        if (sx, sy, sz) != (1.0, 1.0, 1.0):
            mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (sx, sy, sz)
            L(tc.outputs['Object'], mp.inputs['Vector']); L(mp.outputs['Vector'], n.inputs['Vector'])
        else:
            L(tc.outputs['Object'], n.inputs['Vector'])
        return n.outputs['Fac']
    def attr(nm):
        a = N('ShaderNodeAttribute'); a.attribute_type = 'GEOMETRY'; a.attribute_name = nm; return a.outputs['Fac']
    def op(o, *args):
        mm = N('ShaderNodeMath'); mm.operation = o
        for i, v in enumerate(args):
            if isinstance(v, (int, float)): mm.inputs[i].default_value = v
            else: L(v, mm.inputs[i])
        return mm.outputs[0]
    def mixf(a, b, t):
        mx = N('ShaderNodeMix'); mx.data_type = 'FLOAT'; ins = {i.identifier: i for i in mx.inputs}
        L(a, ins['A_Float']); L(b, ins['B_Float']); L(t, ins['Factor_Float'])
        return [o for o in mx.outputs if o.identifier == 'Result_Float'][0]
    fold, drape = attr('fold'), attr('drape')
    rings = noise(9.0, 1.0, 1.0, 3.5, 3.0, 0.6)          # bunched rings around arms, legs and the waist
    hang = noise(7.0, 3.2, 3.2, 0.35, 3.0, 0.4)          # long folds hanging down (skirts, coat tails)
    wr = mixf(rings, hang, drape)
    amp = op('MULTIPLY_ADD', fold, 0.75, 0.25)           # folds everywhere, deepest at elbows, knees, the waist
    wrinkle = op('MULTIPLY', wr, amp)
    if kind == 'denim':  # diagonal twill
        wv = N('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'DIAGONAL'; wv.inputs['Scale'].default_value = 160
        L(tc.outputs['Object'], wv.inputs['Vector'])
        weave = mixf(noise(scale), wv.outputs['Fac'], op('ADD', 0.45, 0.0))
    else:
        weave = noise(scale, detail=3.0)
    quilt = None
    if kind == 'quilted':  # Part 26e: diamond quilting, stitched seams between puffed pads
        sep = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Object'], sep.inputs['Vector'])
        xy = op('ADD', sep.outputs['X'], sep.outputs['Y'])
        su = op('ABSOLUTE', op('SINE', op('MULTIPLY', op('ADD', xy, sep.outputs['Z']), 36.0)))
        sv = op('ABSOLUTE', op('SINE', op('MULTIPLY', op('SUBTRACT', xy, sep.outputs['Z']), 36.0)))
        quilt = op('POWER', op('MULTIPLY', su, sv), 0.35)
    # albedo: grey, darker in the fold valleys and the weave, lighter where worn
    tone = op('MULTIPLY_ADD', weave, 0.5, op('MULTIPLY_ADD', wrinkle, 0.5, op('MULTIPLY', op('SUBTRACT', 1.0, amp), 0.25)))
    if quilt is not None: tone = op('MULTIPLY', tone, op('MULTIPLY_ADD', quilt, 0.42, 0.58))
    r = N('ShaderNodeValToRGB'); el = r.color_ramp.elements
    el[0].position = 0.28; el[0].color = (base * 0.66,) * 3 + (1,); el[1].position = 0.72; el[1].color = (base,) * 3 + (1,)
    L(tone, r.inputs['Fac'])
    w2 = N('ShaderNodeValToRGB'); e2 = w2.color_ramp.elements
    e2[0].position = 0.5; e2[0].color = (1, 1, 1, 1); e2[1].position = 0.78; e2[1].color = (1.12, 1.1, 1.06, 1)
    L(noise(2.2, detail=4.0), w2.inputs['Fac'])
    mc = N('ShaderNodeMix'); mc.data_type = 'RGBA'; mc.blend_type = 'MULTIPLY'; ins = {i.identifier: i for i in mc.inputs}
    ins['Factor_Float'].default_value = 1.0
    L(r.outputs['Color'], ins['A_Color']); L(w2.outputs['Color'], ins['B_Color'])
    L([o for o in mc.outputs if o.identifier == 'Result_Color'][0], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    b1 = N('ShaderNodeBump'); b1.inputs['Strength'].default_value = 1.0; b1.inputs['Distance'].default_value = 0.02
    L(wrinkle, b1.inputs['Height'])
    b2 = N('ShaderNodeBump'); b2.inputs['Strength'].default_value = weave_k; b2.inputs['Distance'].default_value = 0.0008
    L(weave, b2.inputs['Height']); L(b1.outputs['Normal'], b2.inputs['Normal'])
    if quilt is not None:
        b3 = N('ShaderNodeBump'); b3.inputs['Strength'].default_value = 1.0; b3.inputs['Distance'].default_value = 0.009
        L(quilt, b3.inputs['Height']); L(b2.outputs['Normal'], b3.inputs['Normal']); L(b3.outputs['Normal'], bsdf.inputs['Normal'])
    else: L(b2.outputs['Normal'], bsdf.inputs['Normal'])
    return m

def skin_detail(mat):
    """Pores and fine relief for the bake (object space; MakeHuman's skins come without a normal map)."""
    if not mat or not mat.use_nodes or mat.get('sdp_skin_detail'): return
    nt = mat.node_tree; N = nt.nodes.new; L = nt.links.new
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf: return
    tc = N('ShaderNodeTexCoord')
    und = N('ShaderNodeTexNoise'); und.inputs['Scale'].default_value = 140; und.inputs['Detail'].default_value = 4
    L(tc.outputs['Object'], und.inputs['Vector'])
    vor = N('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 900
    L(tc.outputs['Object'], vor.inputs['Vector'])
    ba = N('ShaderNodeBump'); ba.inputs['Strength'].default_value = 0.45; ba.inputs['Distance'].default_value = 0.0006
    L(und.outputs['Fac'], ba.inputs['Height'])
    prev = bsdf.inputs['Normal'].links[0].from_socket if bsdf.inputs['Normal'].is_linked else None
    if prev is not None: L(prev, ba.inputs['Normal'])
    bb = N('ShaderNodeBump'); bb.inputs['Strength'].default_value = 0.5; bb.inputs['Distance'].default_value = 0.00025
    L(vor.outputs['Distance'], bb.inputs['Height']); L(ba.outputs['Normal'], bb.inputs['Normal'])
    L(bb.outputs['Normal'], bsdf.inputs['Normal'])
    mat['sdp_skin_detail'] = 1

def solid(name, color, rough=0.5, metal=0.0):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); nt, bsdf = _nodes(m)
    bsdf.inputs['Base Color'].default_value = (*color, 1); bsdf.inputs['Roughness'].default_value = rough; bsdf.inputs['Metallic'].default_value = metal
    return m

FABRIC_OF = {'shirt': 'cotton', 'trousers': 'denim', 'stockings': 'wool', 'boots': 'leather', 'vest': 'wool', 'coat': 'canvas', 'coattails': 'canvas',
             'belt': 'leather', 'bandana': 'cotton', 'flap': 'cotton', 'hat': 'felt', 'bodice': 'cotton', 'skirt': 'wool'}

def dress_materials(clothes, outfit):
    for c in clothes:
        key = c.name.split('.')[-1]
        c.data.materials.clear()
        if key in ('buckle', 'badge'): c.data.materials.append(solid('SDP_brass' if key == 'buckle' else 'SDP_tin', (0.78, 0.6, 0.28) if key == 'buckle' else (0.72, 0.72, 0.7), 0.35, 1.0)); continue
        if c.get('sdp_mat'):
            c.data.materials.append({'lacquer': solid('SDP_lacquer', (0.025, 0.022, 0.028), 0.22), 'wrap': solid('SDP_hiltwrap', (0.07, 0.06, 0.09), 0.85),
                                     'brass': solid('SDP_brass', (0.78, 0.6, 0.28), 0.35, 1.0),
                                     # Part 26e: spectacles and chains
                                     'gold': solid('SDP_gold', (0.83, 0.62, 0.3), 0.28, 1.0), 'steel': solid('SDP_steel', (0.62, 0.63, 0.66), 0.32, 1.0),
                                     'lens_rose': solid('SDP_lens_rose', (0.42, 0.09, 0.12), 0.06, 0.15), 'lens_amber': solid('SDP_lens_amber', (0.45, 0.22, 0.04), 0.06, 0.15),
                                     'lens_smoke': solid('SDP_lens_smoke', (0.05, 0.05, 0.06), 0.05, 0.2)}[c['sdp_mat']]); continue
        if key in ('animecap', 'animelocks', 'scalpcap'): c.data.materials.append(anime_hair_material()); continue
        if key == 'ribbon': c.data.materials.append(fabric('silk')); continue
        if key == 'hat':
            c.data.materials.append(fabric('felt')); continue
        o = outfit.get(key) or outfit.get({'coattails': 'coat', 'flap': 'bandana'}.get(key, ''), {}) or {}
        c.data.materials.append(fabric(o.get('fabric', FABRIC_OF.get(key, 'cotton'))))
        for p in c.data.polygons: p.use_smooth = True

# ------------------------------------------------------------------ join, atlas, bake
def join(objs, name):
    objs = [o for o in objs if o and o.type == 'MESH']
    for o in bpy.context.view_layer.objects: o.select_set(False)
    for o in objs:
        for m in list(o.modifiers): o.modifiers.remove(m)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    ob = objs[0]; ob.name = name; ob.data.name = name
    return ob

def _uv_islands(bm, uv_layer, faces):
    """Connected UV islands among `faces` (faces sharing a UV edge)."""
    fset = set(faces); seen = set(); islands = []
    def key(l): return (round(l[uv_layer].uv.x, 6), round(l[uv_layer].uv.y, 6))
    for f in faces:
        if f in seen: continue
        stack = [f]; isl = []; seen.add(f)
        while stack:
            g = stack.pop(); isl.append(g)
            for l in g.loops:
                e = l.edge
                for lf in e.link_faces:
                    if lf in seen or lf not in fset: continue
                    # same UVs along the shared edge
                    a = {key(x) for x in lf.loops if x.vert in e.verts}; b = {key(x) for x in g.loops if x.vert in e.verts}
                    if a == b: seen.add(lf); stack.append(lf)
        islands.append(isl)
    return islands

def interior_faces(ob, reach=0.03, slots=None):
    """True for faces that look at the inside of the body within `reach` m (mouth cavity, eye sockets, teeth)."""
    me = ob.data
    co = _coords(ob)
    polys = [tuple(p.vertices) for p in me.polygons]
    tree = BVHTree.FromPolygons([Vector(c) for c in co], polys)
    slot = np.zeros(len(me.vertices), np.int32)
    if 'slot' in me.attributes: me.attributes['slot'].data.foreach_get('value', slot)
    out = np.zeros(len(polys), bool)
    for p in me.polygons:
        if slots is not None and slot[p.vertices[0]] not in slots: continue
        o = p.center + p.normal * 1e-4
        hit = tree.ray_cast(o, p.normal, reach)
        out[p.index] = hit[0] is not None
    return out

def atlas_uv(ob, face_scale=2.4, hand_scale=1.4, interior_scale=1.0, piece_scale=0.85):
    """A packed UV map 'atlas' for the whole character: body and eyes keep MakeHuman's islands (face bigger),
    clothes and the hat are smart-projected. 'UVMap' stays the source for textures."""
    me = ob.data
    interior = interior_faces(ob, 0.03, (SLOT['skin'],))
    src = me.uv_layers.get('UVMap') or me.uv_layers[0]
    at = me.uv_layers.get('atlas') or me.uv_layers.new(name='atlas')
    n = len(me.loops); a = np.empty(n * 2, np.float32); src.data.foreach_get('uv', a); at.data.foreach_set('uv', a)
    me.uv_layers.active = at
    src.active_render = True
    slot = np.zeros(len(me.vertices), np.int32); me.attributes['slot'].data.foreach_get('value', slot)
    pc = np.zeros(len(me.vertices), np.int32)  # (read before edit mode: attributes are empty there)
    if 'piece' in me.attributes: me.attributes['piece'].data.foreach_get('value', pc)
    cloth_faces = [p.index for p in me.polygons if any(slot[v] not in (SLOT['skin'], SLOT['eyes']) for v in p.vertices)]
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
    for f in bm.faces: f.select = f.index in set(cloth_faces)
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    # the face and hands get more pixels
    bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table(); uvl = bm.loops.layers.uv['atlas']
    dl = bm.verts.layers.deform.active
    hg = ob.vertex_groups.get('head'); hands = [ob.vertex_groups.get(n) for n in ('hand_l', 'hand_r')]
    def wsum(v, gs): return sum(v[dl].get(g.index, 0.0) for g in gs if g)
    for gs, k in (([hg], face_scale), (hands, hand_scale)):
        fs = [f for f in bm.faces if slot[f.verts[0].index] in (SLOT['skin'], SLOT['eyes']) and all(wsum(v, gs) > 0.4 for v in f.verts)]
        for isl in _uv_islands(bm, uvl, fs):
            ls = [l for f in isl for l in f.loops]
            c = sum((l[uvl].uv for l in ls), Vector((0, 0))) / len(ls)
            # the inside of the mouth, the eye sockets, teeth and tongue are rarely seen: fewer pixels
            kk = interior_scale if np.mean([interior[f.index] for f in isl]) > 0.5 else k
            for l in ls: l[uvl].uv = c + (l[uvl].uv - c) * kk
    if piece_scale != 1.0 and pc.any():  # optional pieces: a little less texture each
        fs = [f for f in bm.faces if pc[f.verts[0].index] != PIECE['base']]
        for isl in _uv_islands(bm, uvl, fs):
            ls = [l for f in isl for l in f.loops]
            c = sum((l[uvl].uv for l in ls), Vector((0, 0))) / len(ls)
            for l in ls: l[uvl].uv = c + (l[uvl].uv - c) * piece_scale
    bmesh.update_edit_mesh(me)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.003)
    bpy.ops.object.mode_set(mode='OBJECT')

class swapped_materials:
    """Context: every face of `ob` uses material `m`; the original slots and face indices come back afterwards."""
    def __init__(self, ob, m): self.ob, self.m = ob, m
    def __enter__(self):
        me = self.ob.data
        self.mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', self.mi)
        self.keep = list(me.materials); me.materials.clear(); me.materials.append(self.m)
        return self
    def __exit__(self, *a):
        me = self.ob.data; me.materials.clear()
        for mm in self.keep: me.materials.append(mm)
        me.polygons.foreach_set('material_index', self.mi); me.update()

def _mask_material(slots):
    m = bpy.data.materials.get('SDP_mask') or bpy.data.materials.new('SDP_mask')
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); L(em.outputs['Emission'], out.inputs['Surface'])
    at = N('ShaderNodeAttribute'); at.attribute_type = 'GEOMETRY'; at.attribute_name = 'slot'
    acc = None
    for sl in slots:
        d = N('ShaderNodeMath'); d.operation = 'COMPARE'; L(at.outputs['Fac'], d.inputs[0]); d.inputs[1].default_value = float(sl); d.inputs[2].default_value = 0.5
        if acc is None: acc = d.outputs[0]
        else:
            mx = N('ShaderNodeMath'); mx.operation = 'MAXIMUM'; L(acc, mx.inputs[0]); L(d.outputs[0], mx.inputs[1]); acc = mx.outputs[0]
    L(acc, em.inputs['Color'])
    return m

def _bake_image(name, size, noncolor=True):
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    return im

def bake_textures(ob, size=2048, samples=4):
    """Bakes albedo, normal, roughness and AO into the 'atlas' UVs. Returns float arrays (rows bottom-up)."""
    scn = scene(); scn.render.engine = 'CYCLES'
    try: scn.cycles.device = 'GPU'
    except Exception: pass
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    out = {}
    if scn.world is None: scn.world = bpy.data.worlds.get('SDP_World') or bpy.data.worlds.new('SDP_World')
    ao_dist = scn.world.light_settings.distance
    scn.world.light_settings.distance = 0.1  # contact occlusion (armpits, collar, fingers), not the hat's big shadow
    me = ob.data; nv = len(me.vertices)
    pc = np.zeros(nv, np.int32)
    if 'piece' in me.attributes: me.attributes['piece'].data.foreach_get('value', pc)
    vpass = np.array([AO_PASS.get(PIECES[i], 0) for i in range(len(PIECES))])[pc]
    passes = sorted(set(vpass.tolist()))
    co0 = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co0)
    kb0 = me.shape_keys.key_blocks[0] if me.shape_keys else None
    def place(keep):  # pieces outside this pass leave (collapsed far away) so they cast no occlusion
        co = co0.reshape(-1, 3).copy(); co[~keep] = (0.0, 0.0, -60.0)
        me.vertices.foreach_set('co', co.ravel())
        if kb0: kb0.data.foreach_set('co', co.ravel())
        me.update()
    jobs = [('albedo', 'DIFFUSE', samples, None), ('normal', 'NORMAL', samples, None), ('rough', 'ROUGHNESS', samples, None)]
    jobs += [(f'ao{p}', 'AO', 48 if len(passes) > 1 else 64, p) for p in passes]
    for kind, btype, smp, aop in jobs:
        if aop is not None: place((vpass == 0) | (vpass == aop))
        im = _bake_image(f'SDP_bake_{kind}', size)
        for m in ob.data.materials:
            if not m or not m.use_nodes: continue
            t = m.node_tree.nodes.get('SDP_bake') or m.node_tree.nodes.new('ShaderNodeTexImage'); t.name = 'SDP_bake'
            t.image = im; m.node_tree.nodes.active = t
        scn.cycles.samples = smp
        kw = dict(type=btype, use_clear=True, margin=16, margin_type='EXTEND')
        if btype == 'DIFFUSE': kw['pass_filter'] = {'COLOR'}
        if btype == 'NORMAL': kw['normal_space'] = 'TANGENT'
        bpy.ops.object.bake(**kw)
        a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); out[kind] = a.reshape(size, size, 4)
        bpy.data.images.remove(im)
    place(np.ones(nv, bool))
    for m in ob.data.materials:
        if m and m.use_nodes:
            t = m.node_tree.nodes.get('SDP_bake')
            if t: m.node_tree.nodes.remove(t)
    scn.world.light_settings.distance = ao_dist
    # where the skin and eyes are (their AO is softened when written)
    im = _bake_image('SDP_bake_mask', size)
    with swapped_materials(ob, _mask_material((SLOT['skin'], SLOT['eyes']))) as sw:
        t = sw.m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; sw.m.node_tree.nodes.active = t
        scn.cycles.samples = 1
        bpy.ops.object.bake(type='EMIT', use_clear=True, margin=16, margin_type='EXTEND')
        a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); out['skin'] = a.reshape(size, size, 4)[..., 0]
        sw.m.node_tree.nodes.remove(t)
    bpy.data.images.remove(im)
    # which AO pass each texel takes, then the composite
    if len(passes) > 1:
        set_float(ob, 'aopass', vpass.astype(np.float32) / 8.0)
        im = _bake_image('SDP_bake_pass', size)
        pm = bpy.data.materials.get('SDP_passmask') or bpy.data.materials.new('SDP_passmask')
        pm.use_nodes = True; nt = pm.node_tree; nt.nodes.clear()
        o_ = nt.nodes.new('ShaderNodeOutputMaterial'); e_ = nt.nodes.new('ShaderNodeEmission'); a_ = nt.nodes.new('ShaderNodeAttribute')
        a_.attribute_type = 'GEOMETRY'; a_.attribute_name = 'aopass'
        nt.links.new(a_.outputs['Fac'], e_.inputs['Color']); nt.links.new(e_.outputs['Emission'], o_.inputs['Surface'])
        with swapped_materials(ob, pm) as sw:
            t = pm.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; pm.node_tree.nodes.active = t
            scn.cycles.samples = 1
            bpy.ops.object.bake(type='EMIT', use_clear=True, margin=16, margin_type='EXTEND')
            a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); pmap = np.rint(a.reshape(size, size, 4)[..., 0] * 8).astype(np.int32)
            pm.node_tree.nodes.remove(t)
        bpy.data.images.remove(im); me.attributes.remove(me.attributes['aopass'])
        ao = out[f'ao{passes[0]}'].copy()
        for p in passes[1:]: ao[pmap == p] = out[f'ao{p}'][pmap == p]
        out['ao'] = ao
    else:
        out['ao'] = out[f'ao{passes[0]}']
    for p in passes: out.pop(f'ao{p}', None)
    # the stubble mask (ORM blue): the beard area, dotted
    if 'beard' in me.attributes:
        im = _bake_image('SDP_bake_beard', size)
        with swapped_materials(ob, _stubble_mask_material()) as sw:
            t = sw.m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; sw.m.node_tree.nodes.active = t
            scn.cycles.samples = 1
            bpy.ops.object.bake(type='EMIT', use_clear=True, margin=16, margin_type='EXTEND')
            a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); out['beard'] = a.reshape(size, size, 4)[..., 0]
            sw.m.node_tree.nodes.remove(t)
        bpy.data.images.remove(im)
    return out

def _srgb(l):
    l = np.clip(l, 0.0, 1.0); return np.where(l <= 0.0031308, l * 12.92, 1.055 * np.power(l, 1 / 2.4) - 0.055)

def _save_webp(name, rgb, path, quality=90):
    size = rgb.shape[0]
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, size, size, alpha=rgb.shape[2] == 4, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((size, size, 4), np.float32); px[..., :rgb.shape[2]] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px.ravel()); im.filepath_raw = path; im.file_format = 'WEBP'
    try: im.save(filepath=path, quality=quality)
    except TypeError: im.save()
    bpy.data.images.remove(im)
    return os.path.getsize(path)

def clamp_normals(rgb, zmin):
    """Tangent-space normals (0..1 encoded) with z kept >= zmin (per texel): baked bumps in tight creases (mouth
    corners, nostrils) can tip past the surface and render as black specks."""
    n = rgb * 2 - 1
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    zmin = np.broadcast_to(zmin, n.shape[:2])
    low = n[..., 2] < zmin
    xy = np.linalg.norm(n[..., :2], axis=-1)
    k = np.sqrt(np.maximum(0, 1 - zmin ** 2)) / np.maximum(xy, 1e-6)
    n[..., 0] = np.where(low, n[..., 0] * k, n[..., 0]); n[..., 1] = np.where(low, n[..., 1] * k, n[..., 1])
    n[..., 2] = np.where(low, zmin, n[..., 2])
    return n * 0.5 + 0.5

def _half(a):
    h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
    return a[:h, :w].reshape(h // 2, 2, w // 2, 2, *a.shape[2:]).mean((1, 3))

def write_textures(cid, baked):
    """<cid>_albedo|normal|orm.webp at the bake size, plus _1k copies (half size) for phones and the medium tier."""
    sizes = _write_textures(cid, baked, '')
    small = {k: _half(v) for k, v in baked.items()}
    sizes.update({f'{k}_1k': v for k, v in _write_textures(cid, small, '_1k').items()})
    return sizes

def _write_textures(cid, baked, suffix):
    os.makedirs(OUT, exist_ok=True)
    sizes = {}
    sizes['albedo'] = _save_webp('SDP_w_a', _srgb(baked['albedo'][..., :3]), os.path.join(OUT, f'{cid}_albedo{suffix}.webp'), 90)
    skin = np.clip(baked.get('skin', np.zeros(baked['normal'].shape[:2])), 0, 1)
    sizes['normal'] = _save_webp('SDP_w_n', clamp_normals(baked['normal'][..., :3], 0.3 + 0.55 * skin), os.path.join(OUT, f'{cid}_normal{suffix}.webp'), 92)
    ao = baked['ao'][..., 0]
    skin = np.clip(baked.get('skin', np.zeros_like(ao)), 0, 1)
    ao = skin * (0.6 + 0.4 * ao) + (1 - skin) * np.clip(ao, 0.25, 1.0)  # faces keep only soft contact shadows
    stub = np.clip(baked['beard'], 0, 1) if 'beard' in baked else np.zeros_like(ao)
    orm = np.stack([ao, np.clip(baked['rough'][..., 0], 0.05, 1.0), stub], -1)  # blue: where stubble grows (Part 20)
    sizes['orm'] = _save_webp('SDP_w_o', orm, os.path.join(OUT, f'{cid}_orm{suffix}.webp'), 92)
    return sizes

# ------------------------------------------------------------------ hair atlas (hair styles, brows, lashes: luminance + alpha)
HAIR_CELLS = ['short01', 'short02', 'short03', 'short04', 'long01', 'ponytail01', 'braid01', 'bob01', 'bob02', 'afro01',
              'eyebrow001', 'eyebrow002', 'eyebrow003', 'eyebrow005', 'eyebrow006', 'eyebrow009', 'eyebrow010', 'eyebrow011',
              'eyelashes01', 'eyelashes02', 'eyelashes03', 'beard']
HAIR_GRID, HAIR_PAD = 5, 0.012

def _beard_cell(n, seed=7):
    """Short, slightly curly strands hanging down (luminance, alpha), drawn with numpy."""
    rng = np.random.default_rng(seed)
    lum = np.zeros((n, n), np.float32); alpha = np.zeros((n, n), np.float32)
    S, P = int(16 * n), 16
    L = rng.uniform(0.02, 0.05, S) * n
    ang = rng.normal(-math.pi / 2, 0.5, S); curl = rng.normal(0, 1.1, S)
    x0, y0 = rng.uniform(-0.03 * n, 1.03 * n, S), rng.uniform(0, 1.05 * n, S)
    shade = rng.uniform(0.5, 1.0, S)
    t = np.linspace(0, 1, P)
    a = ang[:, None] + curl[:, None] * t[None, :]
    X = x0[:, None] + np.cumsum(np.cos(a) * (L[:, None] / P), 1); Y = y0[:, None] + np.cumsum(np.sin(a) * (L[:, None] / P), 1)
    taper = np.clip(np.minimum(t * 4, (1 - t) * 2.2), 0.15, 1)[None, :].repeat(S, 0)
    sh = (shade[:, None] * (0.8 + 0.2 * t[None, :])).astype(np.float32)
    for ox, oy in ((0, 0), (1, 0), (0, 1)):  # two pixels wide
        xi = np.clip(X.astype(int) + ox, 0, n - 1).ravel(); yi = np.clip(Y.astype(int) + oy, 0, n - 1).ravel()
        np.maximum.at(alpha, (yi, xi), taper.ravel()); np.maximum.at(lum, (yi, xi), sh.ravel())
    return lum, alpha

def _asset_dir(kind, name):
    from bl_ext.blender_org.mpfb.services.locationservice import LocationService
    return os.path.join(LocationService.get_user_data(kind), name)

def _diffuse_of(name):
    kind = 'eyebrows' if name.startswith('eyebrow') else 'eyelashes' if name.startswith('eyelashes') else 'hair'
    d = _asset_dir(kind, name)
    pngs = [f for f in os.listdir(d) if f.lower().endswith('.png') and 'normal' not in f.lower() and 'ao' not in f.lower().split('_')[-1]]
    pngs.sort(key=lambda f: ('diffuse' not in f, len(f)))
    return os.path.join(d, pngs[0])

def build_hair_atlas(size=4096):
    """Composites every hair, brow and lash texture into one RGBA atlas: grey (the game tints it) + alpha."""
    cell = size // HAIR_GRID
    atlas = np.zeros((size, size, 4), np.float32)
    for k, name in enumerate(HAIR_CELLS):
        if name == 'beard':
            lum, al = _beard_cell(cell)
            a = np.stack([lum, lum, lum, al], -1)
        else:
            im = bpy.data.images.load(_diffuse_of(name), check_existing=False)
            im.scale(cell, cell)
            a = np.empty(cell * cell * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(cell, cell, 4)
            bpy.data.images.remove(im)
        lum = a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114
        m = a[..., 3] > 0.5
        mean = float(lum[m].mean()) if m.any() else 0.5
        lum = np.clip(lum * (0.8 / max(mean, 1e-3)), 0, 1)
        col, row = k % HAIR_GRID, k // HAIR_GRID
        y0, x0 = row * cell, col * cell
        atlas[y0:y0 + cell, x0:x0 + cell, 0] = lum; atlas[y0:y0 + cell, x0:x0 + cell, 1] = lum; atlas[y0:y0 + cell, x0:x0 + cell, 2] = lum
        atlas[y0:y0 + cell, x0:x0 + cell, 3] = a[..., 3]
    os.makedirs(OUT, exist_ok=True)
    return _save_webp('SDP_hairatlas', atlas, os.path.join(OUT, 'hair_atlas.webp'), 92)

def hair_cell_uv(ob, style):
    """Moves this part's UVs into its cell of the hair atlas."""
    k = HAIR_CELLS.index(style); col, row = k % HAIR_GRID, k // HAIR_GRID
    me = ob.data; uv = me.uv_layers[0]
    a = np.empty(len(me.loops) * 2, np.float32); uv.data.foreach_get('uv', a); a = a.reshape(-1, 2)
    a = np.clip(a, 0, 1) * (1 - 2 * HAIR_PAD) + HAIR_PAD
    a[:, 0] = (col + a[:, 0]) / HAIR_GRID; a[:, 1] = (row + a[:, 1]) / HAIR_GRID
    uv.data.foreach_set('uv', a.ravel()); uv.name = 'atlas'

# ------------------------------------------------------------------ export (.sdm: binary meshes in game coordinates)
def _game_weights(ob):
    """(n_verts, 4) bone indices and weights on the game skeleton."""
    n = len(ob.data.vertices)
    gmap = {}
    for g in ob.vertex_groups:
        b = g.name[2:] if g.name.startswith('G_') else BONE_MAP.get(g.name)
        if b in GI: gmap[g.index] = GI[b]
    W = np.zeros((n, len(GAME_BONES)), np.float32)
    for v in ob.data.vertices:
        for e in v.groups:
            k = gmap.get(e.group)
            if k is not None: W[v.index, k] += e.weight
    none = W.sum(1) < 1e-6
    W[none, GI['hips']] = 1.0
    idx = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
    return idx.astype(np.uint8), w

def mesh_arrays(ob, morphs=False):
    """Triangulated, corner-split arrays (game coordinates) of one object."""
    tmp_me = ob.data.copy()
    bm = bmesh.new(); bm.from_mesh(tmp_me); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(tmp_me); bm.free()
    me = tmp_me
    nl = len(me.loops)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    try:
        cn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
    except Exception:
        vn = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', vn); cn = vn.reshape(-1, 3)[vi]
    uvl = me.uv_layers.get('atlas') or me.uv_layers[0]
    uv = np.empty(nl * 2, np.float32); uvl.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    key = np.stack([vi.astype(np.int64), np.round(uv[:, 0] * 65535).astype(np.int64), np.round(uv[:, 1] * 65535).astype(np.int64),
                    np.round(cn[:, 0] * 100).astype(np.int64), np.round(cn[:, 1] * 100).astype(np.int64), np.round(cn[:, 2] * 100).astype(np.int64)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    src = vi[first]
    slot = np.zeros(len(me.vertices), np.int32)
    if 'slot' in me.attributes: me.attributes['slot'].data.foreach_get('value', slot)
    bi, bw = _game_weights(ob)
    piece = np.zeros(len(me.vertices), np.int32)
    if 'piece' in me.attributes: me.attributes['piece'].data.foreach_get('value', piece)
    out = {'position': to_game_np(co[src]).astype(np.float32), 'normal': to_game_np(cn[first]).astype(np.float32), 'uv': np.clip(uv[first], 0, 1),
           'skinIndex': bi[src], 'skinWeight': bw[src], 'slot': slot[src].astype(np.uint8), 'piece': piece[src].astype(np.uint8),
           'index': inv.reshape(-1).astype(np.uint32), 'morphs': {}}
    if morphs and me.shape_keys:
        base = np.empty(len(me.vertices) * 3, np.float32); me.shape_keys.key_blocks[0].data.foreach_get('co', base); base = base.reshape(-1, 3)
        for kb in me.shape_keys.key_blocks:
            if not kb.name.startswith(('X_', 'F_')): continue
            a = np.empty(len(me.vertices) * 3, np.float32); kb.data.foreach_get('co', a)
            d = to_game_np(a.reshape(-1, 3) - base)[src]
            nz = np.where(np.abs(d).max(1) > 2e-5)[0]
            out['morphs'][('face.' if kb.name.startswith('F_') else '') + kb.name[2:]] = (nz.astype(np.uint32), d[nz].astype(np.float32))
    bpy.data.meshes.remove(tmp_me)
    return out

def split_morphing(A):
    """Splits corner-split arrays into (moving, still): triangles touching any morphing vertex go to 'moving' with the
    morphs; the rest go to 'still' without. Returns two array dicts (either may be None)."""
    n = len(A['position']); moving = np.zeros(n, bool)
    for mi, md in A['morphs'].values(): moving[mi] = True
    tri = A['index'].reshape(-1, 3)
    tm = moving[tri].any(1)
    out = []
    for sel in (tm, ~tm):
        if not sel.any(): out.append(None); continue
        t = tri[sel]; used = np.unique(t); remap = np.full(n, -1, np.int64); remap[used] = np.arange(len(used))
        B = {k: A[k][used] for k in ('position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'slot', 'piece') if k in A}
        B['index'] = remap[t].reshape(-1).astype(np.uint32); B['morphs'] = {}
        if sel is tm:
            for name, (mi, md) in A['morphs'].items():
                keep = remap[mi] >= 0
                B['morphs'][name] = (remap[mi][keep].astype(np.uint32), md[keep])
        out.append(B)
    return out

def decimate_in_place(o, ratio):
    if o.data.shape_keys: o.shape_key_clear()
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.object.modifier_apply(modifier=m.name)

def decimated(ob, ratio, name):
    c = ob.copy(); c.data = ob.data.copy(); c.name = name; scene().collection.objects.link(c)
    if c.data.shape_keys: c.shape_key_clear()
    m = c.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    with bpy.context.temp_override(object=c, active_object=c):
        bpy.ops.object.modifier_apply(modifier=m.name)
    return c

def write_sdm(cid, joint_table, lods, meta):
    """lods: [[(part_name, material, arrays)], ...]. Little-endian; every buffer 4-byte aligned."""
    blob = bytearray()
    def put(arr):
        while len(blob) % 4: blob.append(0)
        off = len(blob); blob.extend(np.ascontiguousarray(arr).tobytes()); return off
    hl = []
    for parts in lods:
        hp = []
        for name, material, A in parts:
            n = len(A['position'])
            nrm = np.clip(np.round(A['normal'] / np.maximum(np.linalg.norm(A['normal'], axis=1, keepdims=True), 1e-6) * 127), -127, 127).astype(np.int8)
            idx = A['index'].astype(np.uint16 if n < 65536 else np.uint32)
            p = {'name': name, 'material': material, 'count': n,
                 'position': put(A['position']), 'normal': put(nrm), 'uv': put(np.round(A['uv'] * 65535).astype(np.uint16)),
                 'skinIndex': put(A['skinIndex']), 'skinWeight': put(np.round(A['skinWeight'] * 255).astype(np.uint8)),
                 'slot': put(A['slot']), 'index': put(idx), 'indexCount': int(len(idx)), 'indexType': 'u16' if n < 65536 else 'u32', 'morphs': []}
            if 'piece' in A: p['piece'] = put(A['piece'])
            for mname, (mi, md) in A['morphs'].items():
                p['morphs'].append({'name': mname, 'count': int(len(mi)), 'index': put(mi), 'delta': put(md)})
            hp.append(p)
        hl.append({'parts': hp, 'tris': int(sum(pp['indexCount'] for pp in hp) // 3)})
    header = {'format': 'sundown-sdm', 'version': 2, 'id': cid, 'bones': GAME_BONES, 'joints': {k: [round(c, 5) for c in v] for k, v in joint_table.items()},
              'slots': SLOTS, 'pieces': PIECES, 'lods': hl, **meta}
    hj = json.dumps(header, separators=(',', ':')).encode('utf-8')
    while len(hj) % 4: hj += b' '
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{cid}.sdm')
    with open(path, 'wb') as f:
        f.write(b'SDM1'); f.write(struct.pack('<I', len(hj))); f.write(hj); f.write(bytes(blob))
    return path, os.path.getsize(path)

# ------------------------------------------------------------------ one character, start to finish
EYE_TEX = {'brown': 'brown_eye.png', 'brownlight': 'brownlight_eye.png', 'blue': 'blue_eye.png', 'green': 'green_eye.png', 'grey': 'grey_eye.png',
           'bluegreen': 'bluegreen_eye.png', 'deepblue': 'deepblue_eye.png', 'lightblue': 'lightblue_eye.png'}

def strip_cornea(eyes):
    """MakeHuman's high-poly eyes have a see-through cornea shell over each eyeball. The game draws them opaque and
    the shell would hide the iris, so it goes (per eye: the outer of the two parts)."""
    bm = bmesh.new(); bm.from_mesh(eyes.data); bm.verts.ensure_lookup_table()
    seen, comps = set(), []
    for v0 in bm.verts:
        if v0.index in seen: continue
        stack, comp = [v0], []; seen.add(v0.index)
        while stack:
            v = stack.pop(); comp.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o.index not in seen: seen.add(o.index); stack.append(o)
        comps.append(comp)
    kill = []
    for side in (-1, 1):
        cs = [c for c in comps if np.sign(np.mean([v.co.x for v in c])) == side]
        if len(cs) < 2: continue
        cen = np.mean([v.co[:] for c in cs for v in c], 0)
        r = [np.mean([np.linalg.norm(np.array(v.co[:]) - cen) for v in c]) for c in cs]
        kill += cs[int(np.argmax(r))]
    if kill: bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.to_mesh(eyes.data); bm.free()
    return len(kill)

def _set_eye_color(eyes, color):
    f = EYE_TEX.get(color)
    if not f: return
    path = os.path.join(_asset_dir('eyes', 'materials'), f)
    img = bpy.data.images.load(path, check_existing=True)
    for m in eyes.data.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image and 'eye' in n.image.name.lower(): n.image = img

def build(cid, size=2048, lod_ratios=(0.38, 0.12), hair_lod=(0.55, 0.25)):
    """Builds, dresses, bakes and exports one character of CAST. Returns a summary."""
    t0 = time.time()
    spec = CAST[cid]
    for o in scene().objects:  # finished characters stand in their places, away from the origin
        if o.type == 'ARMATURE' and o.name.startswith('SDP_') and o.name[4:] != cid:
            o.location.x = lineup_x(o.name[4:]) if o.name[4:] in CAST else 30.0
    arm, body, parts = create_human(cid, spec)
    repose(arm, parts)
    J = joints(arm, body)
    LM = face_landmarks(body)
    race = max(spec['phenotype'].get('race', {'caucasian': 1}).items(), key=lambda kv: kv[1])[0]
    add_expressions(body, race)
    if spec.get('faceMorphs'): add_face_morphs(body)
    wardrobe = {**WARDROBES.get(spec.get('wardrobe'), {}), 'hats': not spec.get('animeHair')}
    clothes, info = dress_up(cid, arm, body, parts, spec['outfit'], wardrobe)
    hat_hair = info.pop('hatHair')
    if spec.get('hairShag'):  # Part 26e: the bob becomes a shag (the hat-pressed copy too)
        for h_ in [p for p in parts if p.name.endswith('.' + spec['hair'].split('/')[0])] + [h for h in hat_hair if spec['hair'].split('/')[0] in h.name]: shag(h_, spec.get('hairShag', 1.0))
    JB = joints_blender(arm, body)
    if spec.get('animeHair'): clothes += anime_hair(cid, body, JB, LM)
    if spec.get('scalpCap'): clothes.append(scalp_cap(cid, body, LM))  # Part 26e: no skin showing through thin hair cards
    dress_materials(clothes, spec['outfit'])
    if spec.get('style') == 'toon':
        for m in body.data.materials: toon_skin(m, _hex(spec.get('toonSkin', '#f1d2bf')))
    eyes = [p for p in parts if p.name.split('.')[-1] in ('high-poly', 'low-poly')]
    mouth = [p for p in parts if p.name.split('.')[-1].startswith(('teeth', 'tongue'))]
    hairs = [p for p in parts if p not in eyes and p not in mouth and p is not body] + hat_hair
    for e in eyes: strip_cornea(e); _set_eye_color(e, spec.get('eyeColor', 'brown')); set_slot(e, SLOT['eyes'])
    for p in mouth:
        if p.name.split('.')[-1].startswith('teeth'):
            tc = _coords(p); c = tc.mean(0)
            tc = c + (tc - c) * np.array([0.84, 0.9, 0.86]); tc[:, 1] += 0.004
            p.data.vertices.foreach_set('co', tc.astype(np.float32).ravel()); p.data.update()
        decimate_in_place(p, 0.35); set_slot(p, SLOT['skin']); transfer_expressions(body, p)
    for p in eyes + mouth:
        if p.data.uv_layers: p.data.uv_layers[0].name = 'UVMap'
    for m in body.data.materials: skin_detail(m)
    style_of = {}
    swing = 0
    for h in hairs:
        st = h.name.split('.')[-1].replace('_hat', '')
        style_of[h.name] = st
        if 'piece' not in h.data.attributes: set_piece(h, 'base')
        if st in ('long01', 'ponytail01', 'braid01'): swing += hair_weights(h, JB)
        set_slot(h, SLOT['brows'] if st.startswith('eyebrow') else SLOT['lashes'] if st.startswith('eyelashes') else SLOT['hair'])
        if st.startswith(('eyebrow', 'eyelashes')): transfer_expressions(body, h)
        if h.data.uv_layers: h.data.uv_layers[0].name = 'UVMap'
        for p in h.data.polygons: p.use_smooth = True
    if not body.data.attributes.get('slot'): set_slot(body, SLOT['skin'])
    beards = spec.get('beards') or ([spec['beard']] if spec.get('beard') else [])
    shells = beard(cid, body, LM, beards, spec.get('beardColor', spec.get('hairColor', '#3a281a')))
    for c in clothes:
        if c.name.split('.')[-1] in ('animelocks',): swing += hair_weights(c, JB)
    for o in [body] + eyes + mouth + clothes:
        if 'piece' not in o.data.attributes: set_piece(o, 'base')
    opaque = join([body] + eyes + mouth + clothes, f'SDP_{cid}.opaque')
    for p in opaque.data.polygons: p.use_smooth = True
    atlas_uv(opaque)
    baked = bake_textures(opaque, size)
    tex = write_textures(cid, baked)
    for h in hairs: hair_cell_uv(h, style_of[h.name])
    hairs += shells
    hair = join(hairs, f'SDP_{cid}.hair') if hairs else None
    face, rest = split_morphing(mesh_arrays(opaque, True))
    lods = [[p for p in (('face', 'body', face), ('body', 'body', rest)) if p[2] is not None] + ([('hair', 'hair', mesh_arrays(hair, True))] if hair else [])]
    for k, (r, rh) in enumerate(zip(lod_ratios, hair_lod)):
        o = decimated(opaque, r, f'SDP_{cid}.lod{k + 1}')
        parts_k = [('body', 'body', mesh_arrays(o))]
        if hair:
            hd = decimated(hair, rh, f'SDP_{cid}.hairlod{k + 1}'); parts_k.append(('hair', 'hair', mesh_arrays(hd)))
            bpy.data.objects.remove(hd, do_unlink=True)
        bpy.data.objects.remove(o, do_unlink=True)
        lods.append(parts_k)
    meta = {'gender': 'female' if spec['phenotype'].get('gender', 1) < 0.5 else 'male', 'roles': spec.get('roles', []), 'people': spec.get('people', []),
            'name': spec.get('name', cid),
            'textures': {'albedo': f'{cid}_albedo.webp', 'normal': f'{cid}_normal.webp', 'orm': f'{cid}_orm.webp', 'hair': 'hair_atlas.webp'},
            'height': round(J['hat'][1], 3), 'outfit': {k: {kk: vv for kk, vv in v.items() if isinstance(vv, (str, int, float, bool))} for k, v in spec['outfit'].items()},
            'tints': spec.get('tints', {}), 'skirt': 'skirt' in spec['outfit'],
            'wardrobe': {'coats': info['coats'], 'vest': 'vest' in spec['outfit'] or bool(wardrobe.get('vest')),
                         'bandana': 'bandana' in spec['outfit'] or bool(wardrobe.get('bandana')), 'shawl': bool(wardrobe.get('shawl')),
                         'apron': bool(wardrobe.get('apron') and 'skirt' in spec['outfit']), 'hats': bool(wardrobe.get('hats')),
                         'beards': [b for b in beards if BEARDS.get(b, (0, []))[1]]},
            'defaults': {'coat': coat_style(spec['outfit']['coat']) if 'coat' in spec['outfit'] else None, 'vest': 'vest' in spec['outfit'],
                         'bandana': 'bandana' in spec['outfit'], 'hat': spec['outfit'].get('hat', {}).get('style'), 'shawl': False, 'apron': False,
                         'beard': spec.get('beard') if spec.get('beard') and BEARDS.get(spec['beard'], (0, []))[1] else None},
            'stubble': BEARDS.get(spec.get('beard'), (0.0, []))[0] if spec.get('beard') else 0.0, 'hatSeat': info['hatSeat'], 'hairSwing': swing > 0,
            'morphs': list(EXPRESSIONS) + ([f'face.{k}' for k in FACE_MORPHS] if spec.get('faceMorphs') else []),
            'beard': spec.get('beard') or 'none', 'hairColor': spec.get('hairColor', '#3a281a'),
            'beardColor': spec.get('beardColor', spec.get('hairColor', '#3a281a')), 'style': spec.get('style', 'real')}
    path, nbytes = write_sdm(cid, J, lods, meta)
    write_index()
    arm.location.x = lineup_x(cid)
    bpy.ops.wm.save_mainfile()
    info.pop('levels', None)
    return {'id': cid, 'seconds': round(time.time() - t0, 1), 'sdm_bytes': nbytes, 'tex': tex,
            'tris': [sum(len(A['index']) // 3 for _, _, A in parts_) for parts_ in lods], **info}

# ------------------------------------------------------------------ the cast
# MakeHuman age: 0.5 = 25 years, +0.1 = +13 years. Skins and hair are MakeHuman's CC0 assets.
# 'people': the game's named characters this model plays (by NPC seed). 'roles': generic townsfolk roles it fills;
# 'faceMorphs': exports face shapes so every NPC using it gets its own face. Tints are the defaults; the game re-tints.
_M = lambda age, mus=0.55, wt=0.5, h=0.55, prop=0.6, **race: {'gender': 1.0, 'age': age, 'muscle': mus, 'weight': wt, 'height': h, 'proportions': prop,
                                                             'race': race or {'caucasian': 0.9, 'african': 0.05, 'asian': 0.05}}
_F = lambda age, mus=0.45, wt=0.48, h=0.54, prop=0.65, cup=0.5, **race: {'gender': 0.0, 'age': age, 'muscle': mus, 'weight': wt, 'height': h, 'proportions': prop,
                                                                         'cupsize': cup, 'race': race or {'caucasian': 0.9, 'african': 0.05, 'asian': 0.05}}
# what each kind of person can wear besides their own outfit (Part 20)
WARDROBES = {'man': {'coats': ['duster', 'frock', 'jacket', 'sheepskin'], 'vest': True, 'bandana': True},
             'woman': {'shawl': True, 'apron': True},
             'woman_trousers': {'coats': ['duster', 'jacket', 'sheepskin'], 'vest': True, 'bandana': True}}
_COWBOY = {'shirt': {'sleeve': 'long', 'fabric': 'cotton'}, 'vest': {'fabric': 'wool'}, 'trousers': {'tucked': True, 'fabric': 'denim'}, 'boots': {},
           'belt': {}, 'bandana': {}, 'hat': {'style': 'cattleman'}}
_DRESS = {'bodice': {'sleeve': 'long', 'fabric': 'cotton'}, 'skirt': {'length': 'ankle', 'fabric': 'wool'}, 'stockings': {'fabric': 'wool'}, 'boots': {}}
CAST = {
    # --- the player
    'eli': {'name': 'Eli Rourke', 'people': ['eli'], 'phenotype': _M(0.6, 0.66, 0.5, 0.56, 0.62),
            'skin': 'middleage_caucasian_male/middleage_caucasian_male.mhmat', 'hair': 'short02/short02.mhclo', 'eyebrows': 'eyebrow006/eyebrow006.mhclo',
            'eyeColor': 'brownlight', 'hairColor': '#3a281a', 'beard': 'short', 'beardColor': '#3d2b1d',
            'targets': {'chin-prominent-incr': 0.35, 'chin-width-incr': 0.4, 'nose-hump-incr': 0.35, 'eyebrows-trans-down': 0.3, 'l-cheek-bones-incr': 0.3, 'r-cheek-bones-incr': 0.3},
            'outfit': {'shirt': {'sleeve': 'long'}, 'vest': {}, 'trousers': {'tucked': True, 'fabric': 'wool'}, 'boots': {}, 'belt': {}, 'bandana': {},
                       'coat': {'tails': 'shin', 'fabric': 'canvas'}, 'hat': {'style': 'flat'}},
            'tints': {'shirt': '#b9ae96', 'vest': '#3a2c22', 'coat': '#6b4a2f', 'trousers': '#4a3e34', 'boots': '#3a2618', 'belt': '#2e2016', 'bandana': '#8a3b1e',
                      'hat': '#3b2b1f', 'band': '#20160f'}},
    # --- the ranch companions
    'mae': {'name': 'Mae Dorsey', 'people': ['mae-dorsey'], 'phenotype': _F(0.79, 0.4, 0.62, 0.5, 0.55, 0.6),
            'skin': 'old_caucasian_female/old_caucasian_female.mhmat', 'hair': 'bob01/bob01.mhclo', 'eyebrows': 'eyebrow010/eyebrow010.mhclo',
            'eyelashes': 'eyelashes02/eyelashes02.mhclo', 'eyeColor': 'grey', 'hairColor': '#a8a29a',
            'targets': {'head-round': 0.4, 'mouth-angles-up': 0.3, 'nose-scale-horiz-incr': 0.2},
            'outfit': dict(_DRESS), 'tints': {'dress': '#5d4b3c', 'stockings': '#2a2422', 'boots': '#3a2418'}},
    'hollis': {'name': 'Hollis Grant', 'people': ['hollis-grant'], 'phenotype': _M(0.82, 0.5, 0.45, 0.6, 0.55),
               'skin': 'old_caucasian_male/old_caucasian_male.mhmat', 'hair': 'short04/short04.mhclo', 'eyebrows': 'eyebrow009/eyebrow009.mhclo',
               'eyeColor': 'lightblue', 'hairColor': '#cfccc6', 'beard': 'chops', 'beardColor': '#d8d4cc',
               'targets': {'nose-scale-vert-incr': 0.4, 'nose-hump-incr': 0.5, 'chin-prominent-incr': 0.3, 'head-age-incr': 0.4},
               'outfit': {'shirt': {}, 'vest': {}, 'trousers': {'tucked': True, 'fabric': 'wool'}, 'boots': {}, 'belt': {}, 'coat': {'tails': 'knee', 'fabric': 'wool'},
                          'hat': {'style': 'stetson'}},
               'tints': {'shirt': '#e4dccb', 'vest': '#2a2a2c', 'coat': '#3a3430', 'trousers': '#3c3a38', 'boots': '#1e1814', 'belt': '#24180f', 'hat': '#c8b48e', 'band': '#2a1d14'}},
    'june': {'name': 'June Whitfield', 'people': ['june-whitfield'], 'phenotype': _F(0.52, 0.4, 0.42, 0.56, 0.7, 0.45),
             'skin': 'young_caucasian_female2/young_caucasian_female2.mhmat', 'hair': 'bob02/bob02.mhclo', 'eyebrows': 'eyebrow001/eyebrow001.mhclo',
             'eyelashes': 'eyelashes03/eyelashes03.mhclo', 'eyeColor': 'green', 'hairColor': '#8a4524',
             'targets': {'nose-point-up': 0.4, 'chin-width-decr': 0.3, 'l-eye-scale-incr': 0.2, 'r-eye-scale-incr': 0.2},
             'outfit': {'bodice': {'sleeve': 'long'}, 'skirt': {'length': 'ankle'}, 'stockings': {}, 'boots': {}, 'belt': {}},
             'tints': {'dress': '#3a4a5e', 'belt': '#2a2422', 'stockings': '#2a2422', 'boots': '#2a1e16'}},
    'abel': {'name': 'Abel Hutchins', 'people': ['abel-hutchins'], 'phenotype': _M(0.56, 0.7, 0.48, 0.6, 0.62, african=0.92, caucasian=0.05, asian=0.03),
             'skin': 'young_african_male/young_african_male.mhmat', 'hair': 'short01/short01.mhclo', 'eyebrows': 'eyebrow005/eyebrow005.mhclo',
             'eyeColor': 'brown', 'hairColor': '#1c1410', 'beard': 'stubble', 'beardColor': '#1c1410',
             'targets': {'chin-width-incr': 0.3, 'mouth-angles-up': 0.2},
             'outfit': {'shirt': {'sleeve': 'rolled'}, 'trousers': {'tucked': True, 'fabric': 'denim'}, 'boots': {}, 'belt': {}, 'bandana': {}, 'hat': {'style': 'cattleman'}},
             'tints': {'shirt': '#a5643f', 'trousers': '#2f3c52', 'boots': '#4a3020', 'belt': '#2e1f14', 'bandana': '#2a3a6a', 'hat': '#8a7458', 'band': '#3a2a1a'}},
    # --- the story
    'okafor': {'name': 'Marshal Ruth Okafor', 'people': ['okafor'], 'roles': [], 'phenotype': _F(0.66, 0.55, 0.5, 0.6, 0.6, 0.45, african=0.95, caucasian=0.03, asian=0.02),
               'skin': 'middleage_african_female/middleage_african_female.mhmat', 'hair': 'braid01/braid01.mhclo', 'eyebrows': 'eyebrow003/eyebrow003.mhclo',
               'eyelashes': 'eyelashes02/eyelashes02.mhclo', 'eyeColor': 'brown', 'hairColor': '#1a1412',
               'targets': {'chin-prominent-incr': 0.3, 'eyebrows-trans-down': 0.2},
               'outfit': {'shirt': {}, 'vest': {}, 'trousers': {'tucked': True, 'fabric': 'wool'}, 'boots': {}, 'belt': {}, 'badge': {},
                          'coat': {'tails': 'shin', 'fabric': 'canvas'}, 'hat': {'style': 'flat'}},
               'tints': {'shirt': '#d9d2c4', 'vest': '#2e2a28', 'coat': '#4e4434', 'trousers': '#3a3430', 'boots': '#1e1814', 'belt': '#24180f', 'hat': '#2a2420', 'band': '#5a4632'}},
    'crane': {'name': 'Judge Thaddeus Crane', 'people': ['crane'], 'phenotype': _M(0.76, 0.42, 0.55, 0.6, 0.5),
              'skin': 'old_caucasian_male/old_caucasian_male.mhmat', 'hair': 'short03/short03.mhclo', 'eyebrows': 'eyebrow002/eyebrow002.mhclo',
              'eyeColor': 'grey', 'hairColor': '#8c8a86', 'beard': 'goatee', 'beardColor': '#9a9894',
              'targets': {'nose-scale-vert-incr': 0.5, 'nose-point-down': 0.3, 'chin-triangle': 0.4, 'l-cheek-volume-decr': 0.4, 'r-cheek-volume-decr': 0.4},
              'outfit': {'shirt': {}, 'vest': {}, 'trousers': {'tucked': False, 'fabric': 'wool'}, 'boots': {}, 'coat': {'tails': 'knee', 'fabric': 'wool'},
                         'hat': {'style': 'bowler'}},
              'tints': {'shirt': '#f2eee6', 'vest': '#5b2e26', 'coat': '#1e1c1c', 'trousers': '#2a2626', 'boots': '#121010', 'hat': '#1e1a18', 'band': '#121010'}},
    'silas': {'name': 'Silas Vane', 'people': ['vane'], 'phenotype': _M(0.62, 0.62, 0.42, 0.66, 0.65),
              'skin': 'middleage_caucasian_male/middleage_caucasian_male.mhmat', 'hair': 'short03/short03.mhclo', 'eyebrows': 'eyebrow011/eyebrow011.mhclo',
              'eyeColor': 'deepblue', 'hairColor': '#16120f', 'beard': 'mustache', 'beardColor': '#16120f',
              'targets': {'l-cheek-volume-decr': 0.6, 'r-cheek-volume-decr': 0.6, 'eyebrows-angle-down': 0.4, 'chin-prominent-incr': 0.3, 'nose-scale-horiz-decr': 0.3},
              'outfit': {'shirt': {}, 'vest': {}, 'trousers': {'tucked': True, 'fabric': 'wool'}, 'boots': {}, 'belt': {}, 'coat': {'tails': 'shin', 'fabric': 'wool'},
                         'hat': {'style': 'flat'}},
              'tints': {'shirt': '#2a2624', 'vest': '#1c2024', 'coat': '#141212', 'trousers': '#1e1c1c', 'boots': '#0e0c0c', 'belt': '#1a1410', 'hat': '#121010', 'band': '#3a3a3a'}},
    'pruitt': {'name': 'Sheriff Amos Pruitt', 'people': ['pruitt'], 'phenotype': _M(0.7, 0.5, 0.72, 0.56, 0.5),
               'skin': 'middleage_caucasian_male/middleage_caucasian_male.mhmat', 'hair': 'short04/short04.mhclo', 'eyebrows': 'eyebrow002/eyebrow002.mhclo',
               'eyeColor': 'brown', 'hairColor': '#6e5a46', 'beard': 'mustache', 'beardColor': '#7a6450',
               'targets': {'head-fat-incr': 0.5, 'nose-scale-horiz-incr': 0.4, 'neck-double-incr': 0.4},
               'outfit': {'shirt': {}, 'vest': {}, 'trousers': {'tucked': False, 'fabric': 'wool'}, 'boots': {}, 'belt': {}, 'badge': {}, 'hat': {'style': 'cattleman'}},
               'tints': {'shirt': '#cfd2d4', 'vest': '#45403a', 'trousers': '#4b4e3d', 'boots': '#2a1e16', 'belt': '#2e1f14', 'hat': '#a89070', 'band': '#3a2c20'}},
    # --- the townsfolk (every NPC using one of these gets its own face, colours and size)
    'cowboy_a': {'name': 'Cowboy', 'roles': ['cowboy', 'rancher', 'lawman', 'farmer'], 'faceMorphs': True, 'phenotype': _M(0.55, 0.62, 0.52, 0.55, 0.6),
                 'skin': 'young_caucasian_male/young_caucasian_male.mhmat', 'hair': 'short02/short02.mhclo', 'eyebrows': 'eyebrow006/eyebrow006.mhclo',
                 'eyeColor': 'brown', 'hairColor': '#55392a', 'beard': 'stubble', 'beardColor': '#3d2a1b', 'outfit': dict(_COWBOY),
                 'tints': {'shirt': '#d9cdb4', 'vest': '#4a3a2c', 'trousers': '#3d4a63', 'boots': '#5a3a22', 'belt': '#2e1f14', 'bandana': '#9a2a20', 'hat': '#6b553c', 'band': '#2a1d14'}},
    'outlaw_a': {'name': 'Drifter', 'roles': ['outlaw', 'thug', 'cowboy'], 'faceMorphs': True, 'phenotype': _M(0.64, 0.6, 0.5, 0.6, 0.6, african=0.9, caucasian=0.07, asian=0.03),
                 'skin': 'middleage_african_male/middleage_african_male.mhmat', 'hair': 'short01/short01.mhclo', 'eyebrows': 'eyebrow009/eyebrow009.mhclo',
                 'eyeColor': 'brown', 'hairColor': '#1a1410', 'beard': 'goatee', 'beardColor': '#1a1410',
                 'outfit': {'shirt': {}, 'trousers': {'tucked': True, 'fabric': 'wool'}, 'boots': {}, 'belt': {}, 'bandana': {}, 'coat': {'tails': 'shin', 'fabric': 'canvas'},
                            'hat': {'style': 'flat'}},
                 'tints': {'shirt': '#8f8a7a', 'coat': '#5c4430', 'trousers': '#3a3a3c', 'boots': '#2a1e16', 'belt': '#2e1f14', 'bandana': '#3a3a3a', 'hat': '#2a2420', 'band': '#4a3a2a'}},
    'worker_a': {'name': 'Railroad worker', 'roles': ['worker', 'farmer', 'townsman'], 'faceMorphs': True, 'phenotype': _M(0.54, 0.62, 0.42, 0.45, 0.6, asian=0.92, caucasian=0.05, african=0.03),
                 'skin': 'young_asian_male/young_asian_male.mhmat', 'hair': 'short01/short01.mhclo', 'eyebrows': 'eyebrow001/eyebrow001.mhclo',
                 'eyeColor': 'brown', 'hairColor': '#121010',
                 'outfit': {'shirt': {'sleeve': 'rolled'}, 'trousers': {'tucked': True, 'fabric': 'canvas'}, 'boots': {}, 'belt': {}, 'hat': {'style': 'flat'}},
                 'tints': {'shirt': '#9aa3a8', 'trousers': '#4a4038', 'boots': '#3a2618', 'belt': '#2a1e16', 'hat': '#8a7458', 'band': '#3a2c20'}},
    'townsman_a': {'name': 'Townsman', 'roles': ['townsman', 'gentleman', 'gambler', 'bartender', 'preacher', 'thug'], 'faceMorphs': True,
                   'phenotype': _M(0.67, 0.5, 0.58, 0.56, 0.55),
                   'skin': 'middleage_caucasian_male/middleage_caucasian_male.mhmat', 'hair': 'short03/short03.mhclo', 'eyebrows': 'eyebrow010/eyebrow010.mhclo',
                   'eyeColor': 'blue', 'hairColor': '#6e4a2e', 'beard': 'full', 'beardColor': '#5a3c26',
                   'outfit': {'shirt': {}, 'vest': {}, 'trousers': {'tucked': False, 'fabric': 'wool'}, 'boots': {}, 'coat': {'fabric': 'wool'}, 'hat': {'style': 'bowler'}},
                   'tints': {'shirt': '#e4dccb', 'vest': '#5a4632', 'coat': '#3a3430', 'trousers': '#4a4038', 'boots': '#1e1814', 'hat': '#2a2420', 'band': '#121010'}},
    'townswoman_a': {'name': 'Townswoman', 'roles': ['townswoman', 'ranchwoman'], 'faceMorphs': True, 'phenotype': _F(0.53, 0.45, 0.48, 0.55, 0.65, 0.5),
                     'skin': 'young_caucasian_female/young_caucasian_female.mhmat', 'hair': 'ponytail01/ponytail01.mhclo', 'eyebrows': 'eyebrow011/eyebrow011.mhclo',
                     'eyelashes': 'eyelashes03/eyelashes03.mhclo', 'eyeColor': 'blue', 'hairColor': '#6e4a2e',
                     'outfit': dict(_DRESS), 'tints': {'dress': '#6b2f3a', 'stockings': '#2a2422', 'boots': '#3a2418'}},
    'ranchwoman_a': {'name': 'Ranch hand', 'roles': ['ranchwoman', 'marshal', 'townswoman'], 'faceMorphs': True,
                     'phenotype': _F(0.58, 0.55, 0.5, 0.58, 0.6, 0.45, african=0.9, caucasian=0.07, asian=0.03),
                     'skin': 'young_african_female/young_african_female.mhmat', 'hair': 'bob01/bob01.mhclo', 'eyebrows': 'eyebrow003/eyebrow003.mhclo',
                     'eyelashes': 'eyelashes02/eyelashes02.mhclo', 'eyeColor': 'brown', 'hairColor': '#1c1410',
                     'outfit': {'shirt': {}, 'trousers': {'tucked': True, 'fabric': 'denim'}, 'boots': {}, 'belt': {}, 'bandana': {}, 'hat': {'style': 'cattleman'}},
                     'tints': {'shirt': '#c9bda0', 'trousers': '#3a4a62', 'boots': '#5a3a24', 'belt': '#2e1f14', 'bandana': '#b88a3a', 'hat': '#5a4632', 'band': '#2a1d14'}},
    'townswoman_b': {'name': 'Seamstress', 'roles': ['townswoman'], 'faceMorphs': True, 'phenotype': _F(0.6, 0.4, 0.45, 0.55, 0.62, 0.45, asian=0.9, caucasian=0.07, african=0.03),
                     'skin': 'young_asian_female/young_asian_female.mhmat', 'hair': 'braid01/braid01.mhclo', 'eyebrows': 'eyebrow001/eyebrow001.mhclo',
                     'eyelashes': 'eyelashes01/eyelashes01.mhclo', 'eyeColor': 'brown', 'hairColor': '#121010',
                     'outfit': {'bodice': {'sleeve': 'elbow'}, 'skirt': {'length': 'ankle'}, 'stockings': {}, 'boots': {}, 'belt': {}},
                     'tints': {'dress': '#4a5a4a', 'belt': '#2a2422', 'stockings': '#2a2422', 'boots': '#2a1e16'}},
    # --- the anime guest: an original character (toon-shaded in game)
    'kiku': {'name': 'Kiku Morimoto', 'people': ['kiku'], 'style': 'toon', 'animeHair': True, 'toonSkin': '#f3d6c6',
             'phenotype': _F(0.48, 0.5, 0.4, 0.52, 0.8, 0.4, asian=0.85, caucasian=0.15, african=0.0),
             'skin': 'young_asian_female/young_asian_female.mhmat', 'hair': '', 'eyebrows': 'eyebrow010/eyebrow010.mhclo', 'eyelashes': 'eyelashes03/eyelashes03.mhclo',
             'eyeColor': 'deepblue', 'hairColor': '#1b2033',
             'targets': {'l-eye-scale-incr': 1.0, 'r-eye-scale-incr': 1.0, 'nose-scale-horiz-decr': 0.6, 'nose-scale-vert-decr': 0.4, 'nose-volume-decr': 0.6,
                         'mouth-scale-horiz-decr': 0.5, 'chin-width-decr': 0.5, 'head-oval': 0.6, 'l-eye-height2-incr': 0.5, 'r-eye-height2-incr': 0.5},
             'outfit': {'bodice': {'sleeve': 'long', 'vneck': True, 'fabric': 'silk'}, 'skirt': {'length': 'ankle', 'fabric': 'canvas'}, 'stockings': {},
                        'boots': {}, 'belt': {'wide': True, 'fabric': 'silk'}, 'sword': {}},
             'tints': {'dress': '#e9e4da', 'skirt': '#2b2f55', 'belt': '#a3242f', 'stockings': '#1a1a1a', 'boots': '#1e1814', 'bandana': '#c8283a'}},
}

# --- Part 26e: the 1899 baddies. Original women of Lottie Ransome's gang and the outlaw camps: tinted spectacles,
# shag cuts, chains, leather and quilted coats, tall boots
CAST.update({
    'lottie': {'name': 'Lottie Ransome', 'people': ['lottie-ransome'], 'phenotype': _F(0.5, 0.52, 0.44, 0.56, 0.7, 0.5),
               'skin': 'young_caucasian_female/young_caucasian_female.mhmat', 'hair': 'bob02/bob02.mhclo', 'hairShag': 1.7,
               'eyebrows': 'eyebrow006/eyebrow006.mhclo', 'eyelashes': 'eyelashes03/eyelashes03.mhclo', 'eyeColor': 'green', 'hairColor': '#8c3a1c',
               'targets': {'l-cheek-bones-incr': 0.35, 'r-cheek-bones-incr': 0.35, 'nose-point-up': 0.2, 'chin-prominent-incr': 0.15, 'mouth-scale-horiz-decr': 0.15},
               'outfit': {'shirt': {'sleeve': 'long', 'fabric': 'silk'}, 'trousers': {'tucked': True, 'fabric': 'leather'}, 'boots': {}, 'belt': {},
                          'coat': {'tails': 'hip', 'fabric': 'quilted'}, 'bandana': {}, 'glasses': {'tint': 'rose'}, 'chain': {}},
               'tints': {'shirt': '#1c1a1e', 'coat': '#4a1c18', 'trousers': '#1a1716', 'boots': '#120e0c', 'belt': '#2a1a10', 'bandana': '#6e1220'}},
    'outlawwoman_a': {'name': 'Outlaw', 'roles': ['outlawwoman'], 'faceMorphs': True, 'phenotype': _F(0.49, 0.55, 0.44, 0.57, 0.66, 0.45, asian=0.55, caucasian=0.35, african=0.1),
                      'skin': 'young_asian_female/young_asian_female.mhmat', 'hair': 'long01/long01.mhclo', 'scalpCap': True, 'eyebrows': 'eyebrow011/eyebrow011.mhclo',
                      'eyelashes': 'eyelashes03/eyelashes03.mhclo', 'eyeColor': 'brown', 'hairColor': '#141012',
                      'outfit': {'shirt': {'sleeve': 'long'}, 'vest': {'fabric': 'leather'}, 'trousers': {'tucked': True, 'fabric': 'leather'}, 'boots': {}, 'belt': {},
                                 'coat': {'tails': 'shin', 'fabric': 'leather'}, 'glasses': {'tint': 'amber'}, 'chain': {}},
                      'tints': {'shirt': '#8a2a24', 'vest': '#1c1816', 'coat': '#2a1e18', 'trousers': '#1e1a18', 'boots': '#140f0c', 'belt': '#2a1a10'}},
    'outlawwoman_b': {'name': 'Bounty hunter', 'roles': ['outlawwoman'], 'faceMorphs': True, 'phenotype': _F(0.6, 0.58, 0.48, 0.6, 0.6, 0.45, african=0.85, caucasian=0.12, asian=0.03),
                      'skin': 'young_african_female/young_african_female.mhmat', 'hair': 'braid01/braid01.mhclo', 'eyebrows': 'eyebrow003/eyebrow003.mhclo',
                      'eyelashes': 'eyelashes02/eyelashes02.mhclo', 'eyeColor': 'brown', 'hairColor': '#d9c79a',
                      'outfit': {'shirt': {'sleeve': 'rolled'}, 'trousers': {'tucked': True, 'fabric': 'denim'}, 'boots': {}, 'belt': {}, 'bandana': {},
                                 'coat': {'tails': 'knee', 'fabric': 'quilted'}, 'glasses': {'tint': 'smoke'}, 'chain': {}},
                      'tints': {'shirt': '#c9bda0', 'coat': '#3a3a34', 'trousers': '#22262e', 'boots': '#2a1a10', 'belt': '#1e140c', 'bandana': '#1c1c1c'}},
})
for _c in ('eli', 'cowboy_a', 'outlaw_a', 'worker_a', 'townsman_a'): CAST[_c].update(wardrobe='man', beards=list(BEARD_STYLES))
for _c in ('townswoman_a', 'townswoman_b', 'mae', 'june'): CAST[_c]['wardrobe'] = 'woman'
CAST['ranchwoman_a']['wardrobe'] = 'woman_trousers'
for _c in ('lottie', 'outlawwoman_a', 'outlawwoman_b'): CAST[_c]['wardrobe'] = 'woman_trousers'  # Part 26e

# ------------------------------------------------------------------ hats: one shared model (Part 20)
HAT_REF = (0.0915, 0.1075)   # the crown's inner radii the hats are built for; the game scales each to a person's hatSeat
HAT_STYLES = ['flat', 'cattleman', 'stetson', 'bowler', 'gambler', 'slouch', 'top', 'bonnet']
_HAT = {  # crown height, brim (side, front/back), side curl (- droops), centre crease, crown shape
    'flat': (0.08, (0.085, 0.1), 0.004, 0.0, 'straight'), 'cattleman': (0.105, (0.075, 0.095), 0.04, 0.024, 'pinch'),
    'stetson': (0.12, (0.09, 0.11), 0.045, 0.024, 'pinch'), 'bowler': (0.1, (0.035, 0.045), 0.012, -0.01, 'dome'),
    'gambler': (0.068, (0.092, 0.102), 0.008, 0.0, 'straight'), 'slouch': (0.095, (0.085, 0.1), -0.03, 0.014, 'soft'),
    'top': (0.175, (0.04, 0.05), 0.02, 0.0, 'flare'), 'bonnet': (0.1, (0.05, 0.06), 0.0, 0.0, 'bonnet')}

def hat_mesh(name, style, segs=40):
    """One hat on the reference head: band seat at z=0, centred on the origin, the front towards -Y (Blender)."""
    rx, ry = HAT_REF; cx = cy = 0.0; seat = 0.0
    H, brim, curl, crease, shape = _HAT[style]
    bm = bmesh.new(); slot_of = {}
    ang = [2 * math.pi * k / segs for k in range(segs)]
    rim = (lambda a: 0.012 - 0.1 * max(0.0, -math.cos(a)) ** 1.6) if shape == 'bonnet' else (lambda a: 0.0)  # bonnet: down the back of the head
    def ring(sx, sy, zf):
        return [bm.verts.new((cx + sx * math.sin(a), cy - sy * math.cos(a), zf(a))) for a in ang]
    def bridge(r0, r1, slot):
        for k in range(segs):
            f = bm.faces.new((r0[k], r0[(k + 1) % segs], r1[(k + 1) % segs], r1[k])); slot_of[f] = slot
    rings = []
    for i in range(7):
        u = i / 6
        if shape in ('dome', 'bonnet'): taper = math.cos(u * 1.2) ** 0.5
        elif shape == 'flare': taper = 1 + 0.06 * u
        elif shape == 'soft': taper = 1 - 0.14 * u ** 1.6
        else: taper = 1 - 0.1 * u ** 1.3
        pinch = (lambda a, u=u: 1 - 0.12 * u * max(0.0, -math.cos(a)) ** 3) if shape == 'pinch' else (lambda a: 1.0)
        grow = 1.06 if shape == 'bonnet' else 1.0
        rings.append([bm.verts.new((cx + rx * grow * taper * pinch(a) * math.sin(a), cy - ry * grow * taper * pinch(a) * math.cos(a),
                                    seat + rim(a) * (1 - u) + H * u)) for a in ang])
    for i in range(6): bridge(rings[i], rings[i + 1], 'hat')
    top = rings[-1]
    cen = bm.verts.new((cx, cy, seat + H - crease))
    for k in range(segs):
        f = bm.faces.new((top[k], top[(k + 1) % segs], cen)); slot_of[f] = 'hat'
    if shape in ('pinch', 'soft'):
        for k, v in enumerate(top): v.co.z -= crease * 0.55 * abs(math.cos(ang[k])) ** 2
    if shape != 'bonnet':
        bh = 0.035 if style == 'top' else 0.03
        b0 = ring(rx + 0.002, ry + 0.002, lambda a: seat + 0.002); b1 = ring(rx * 0.995 + 0.002, ry * 0.995 + 0.002, lambda a: seat + bh)
        bridge(b0, b1, 'band')
        droop = 0.02 if shape == 'soft' else 0.0
        def brim_ring(f, dz=0.0):
            return ring(rx + brim[0] * f, ry + brim[1] * f, lambda a: seat - 0.002 + dz + curl * (f ** 2) * abs(math.sin(a)) ** 2.2
                        - (0.012 + droop) * f * abs(math.cos(a)) ** 2)
        top_r = [ring(rx, ry, lambda a: seat - 0.002)] + [brim_ring(f) for f in (0.33, 0.66, 1.0)]
        bot_r = [ring(rx, ry, lambda a: seat - 0.007)] + [brim_ring(f, -0.005) for f in (0.33, 0.66, 1.0)]
    else:  # a poke brim framing the face, fading out towards the back; a ribbon along the rim
        fw = [max(0.0, math.cos(a)) ** 0.7 for a in ang]
        def poke(f, dz=0.0):
            return [bm.verts.new((cx + (rx * 1.06 + brim[0] * f * fw[k]) * math.sin(a), cy - (ry * 1.06 + brim[1] * f * fw[k]) * math.cos(a),
                                  seat + rim(a) + 0.03 * f * fw[k] + dz)) for k, a in enumerate(ang)]
        b0 = [bm.verts.new((cx + rx * 1.07 * math.sin(a), cy - ry * 1.07 * math.cos(a), seat + rim(a) + 0.001)) for a in ang]
        b1 = [bm.verts.new((cx + rx * 1.065 * math.sin(a), cy - ry * 1.065 * math.cos(a), seat + rim(a) + 0.018)) for a in ang]
        bridge(b0, b1, 'band')
        top_r = [poke(0.0)] + [poke(f) for f in (0.5, 1.0)]
        bot_r = [poke(0.0, -0.004)] + [poke(f, -0.004) for f in (0.5, 1.0)]
    for i in range(len(top_r) - 1):
        bridge(top_r[i], top_r[i + 1], 'hat')
        bridge(bot_r[i + 1], bot_r[i], 'hat')
    bridge(top_r[-1], bot_r[-1], 'hat')
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name); bm.to_mesh(me)
    slots = np.zeros(len(me.vertices), np.int32)
    for f, s_ in slot_of.items():
        if not f.is_valid: continue
        for v in f.verts: slots[v.index] = max(slots[v.index], SLOT[s_])
    bm.free()
    ob = new_object(name, me)
    a = me.attributes.new('slot', 'INT', 'POINT'); a.data.foreach_set('value', slots)
    a = me.attributes.new('piece', 'INT', 'POINT'); a.data.foreach_set('value', np.full(len(me.vertices), HAT_STYLES.index(style), np.int32))
    set_game_weights(ob, [{'hat': 1.0}] * len(me.vertices))
    _metric_uv(ob)
    for p in me.polygons: p.use_smooth = True
    return ob

def _split_by_piece(A, n):
    """Corner-split arrays -> one array dict per piece value 0..n-1 (triangles by their first corner)."""
    tri = A['index'].reshape(-1, 3); tp = A['piece'][tri[:, 0]]
    out = []
    for k in range(n):
        t = tri[tp == k]
        if not len(t): out.append(None); continue
        used = np.unique(t); remap = np.full(len(A['position']), -1, np.int64); remap[used] = np.arange(len(used))
        B = {kk: A[kk][used] for kk in ('position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'slot')}
        B['piece'] = np.zeros(len(used), np.uint8); B['index'] = remap[t].reshape(-1).astype(np.uint32); B['morphs'] = {}
        out.append(B)
    return out

def build_hats(size=1024):
    """assets/people/hats.sdm (every style, two LODs) and hats_albedo|normal|orm.webp: the hats everyone wears."""
    t0 = time.time()
    for o in [o for o in bpy.data.objects if o.name.startswith('SDP_hats')]: bpy.data.objects.remove(o, do_unlink=True)
    hats = [hat_mesh(f'SDP_hats.{st}', st) for st in HAT_STYLES]
    felt, ribbon = fabric('felt'), fabric('silk')
    for h in hats:
        h.data.materials.clear(); h.data.materials.append(felt); h.data.materials.append(ribbon)
        sl = np.zeros(len(h.data.vertices), np.int32); h.data.attributes['slot'].data.foreach_get('value', sl)
        for p in h.data.polygons: p.material_index = 1 if sl[p.vertices[0]] == SLOT['band'] else 0
    allh = join(hats, 'SDP_hats_all')
    me = allh.data
    pc = np.zeros(len(me.vertices), np.int32); me.attributes['piece'].data.foreach_get('value', pc)
    co = _coords(allh); shift = np.zeros_like(co); shift[:, 0] = (pc - (len(HAT_STYLES) - 1) / 2) * 0.5 - 60.0
    me.vertices.foreach_set('co', (co + shift).ravel()); me.update()  # apart (and away from the people) for the bake
    if not me.uv_layers.get('atlas'): me.uv_layers.new(name='atlas')
    me.uv_layers.active = me.uv_layers['atlas']
    for o in bpy.context.view_layer.objects: o.select_set(False)
    allh.select_set(True); bpy.context.view_layer.objects.active = allh
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.attributes['piece'].name = 'hatstyle'  # (not wardrobe pieces: one AO pass)
    baked = bake_textures(allh, size)
    me.attributes['hatstyle'].name = 'piece'
    sizes = _write_textures('hats', baked, '')
    me.vertices.foreach_set('co', co.ravel()); me.update()
    A = mesh_arrays(allh)
    lods = [[(st, 'hat', B) for st, B in zip(HAT_STYLES, _split_by_piece(A, len(HAT_STYLES))) if B is not None]]
    low = decimated(allh, 0.4, 'SDP_hats_lod1')
    lods.append([(st, 'hat', B) for st, B in zip(HAT_STYLES, _split_by_piece(mesh_arrays(low), len(HAT_STYLES))) if B is not None])
    bpy.data.objects.remove(low, do_unlink=True)
    allh.hide_render = True; allh.hide_viewport = True
    meta = {'kind': 'hats', 'name': 'Hats', 'ref': list(HAT_REF), 'styles': HAT_STYLES,
            'textures': {'albedo': 'hats_albedo.webp', 'normal': 'hats_normal.webp', 'orm': 'hats_orm.webp'}}
    path, nbytes = write_sdm('hats', {'root': (0.0, 0.0, 0.0)}, lods, meta)
    write_index()
    return {'seconds': round(time.time() - t0, 1), 'bytes': nbytes, 'tex': sizes, 'tris': [sum(len(B['index']) // 3 for _, _, B in l) for l in lods]}

def write_index():
    """assets/people/people.json: every exported model with what the game needs to pick it (roles, named people)."""
    models = []
    for f in sorted(os.listdir(OUT)):
        if not f.endswith('.sdm'): continue
        with open(os.path.join(OUT, f), 'rb') as fh:
            head = fh.read(8); hl = struct.unpack('<I', head[4:8])[0]; h = json.loads(fh.read(hl).decode('utf-8'))
        cid = h['id']; spec = CAST.get(cid, {})
        if h.get('kind') == 'hats': continue
        models.append({'id': cid, 'file': f, 'name': h.get('name', cid), 'gender': h.get('gender'), 'style': h.get('style', 'real'),
                       'roles': spec.get('roles', h.get('roles', [])), 'people': spec.get('people', []), 'height': h.get('height'),
                       'tris': [l['tris'] for l in h['lods']], 'bytes': os.path.getsize(os.path.join(OUT, f)),
                       'textures1k': all(os.path.exists(os.path.join(OUT, h['textures'][k].replace('.webp', '_1k.webp'))) for k in ('albedo', 'normal', 'orm'))})
    data = {'format': 'sundown-people', 'version': 2, 'hairAtlas': 'hair_atlas.webp', 'models': models,
            'hats': 'hats.sdm' if os.path.exists(os.path.join(OUT, 'hats.sdm')) else None}
    with open(os.path.join(OUT, 'people.json'), 'w', encoding='utf-8') as fh: json.dump(data, fh, indent=1)
    return len(models)

def build_queue(ids, previews=('front', 'face')):
    """Builds the characters one per timer tick, so the Blender MCP stays reachable between them.
    Progress: bpy.app.driver_namespace['sdp_queue']."""
    q = {'todo': list(ids), 'done': [], 'errors': {}, 'previews': {}, 'started': time.time(), 'running': True}
    bpy.app.driver_namespace['sdp_queue'] = q
    def tick():
        if not q['todo']:
            q['running'] = False; q['finished'] = time.time(); return None
        cid = q['todo'].pop(0)
        try:
            r = build(cid); q['done'].append(r)
            if previews: q['previews'][cid] = preview_final(cid, views=previews, samples=24)
        except Exception:
            import traceback; q['errors'][cid] = traceback.format_exc()[-1500:]
        return 0.5
    bpy.app.timers.register(tick, first_interval=0.2)
    return q

def build_all(ids=None):
    build_hair_atlas()
    return [build(cid) for cid in (ids or CAST)]

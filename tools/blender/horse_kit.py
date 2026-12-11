"""
Sundown Trail: the horse body modelled in Blender (Part 25c).

The procedural horse (src/horse/rig/HorseBody.js) was smooth tubes on an egg: thin legs, a thin neck, no muscle.
This script sculpts a horse in the rest pose of the game's horse skeleton (src/horse/rig/HorseBones.js):
  1. anatomical lofts (barrel, neck, head, legs, hooves) plus muscle volumes (shoulder, triceps, pectorals, forearm,
     knee, fetlock, croup, point of hip, outer and back thigh, stifle, gaskin, hock, crest, jugular, cheek, brow,
     nostrils, chin), fused by a voxel remesh and smoothed into one skin;
  2. a mid mesh is UV-unwrapped once and decimated into three LODs, so all of them share one texture set;
  3. normal and ambient-occlusion maps are baked from the high mesh (muscle definition, joints, hoof rings, the
     grain of short hair);
  4. skin weights come from Blender's automatic (heat) weights on an armature built from the game's joints;
  5. writes assets/horse/horse.sdm (the people's SDM1 format, bone indices in HorseBones.js order) and
     horse_normal.webp, horse_ao.webp (2k) plus _1k versions.
Ears, eyes, mane, forelock, tail and tack stay procedural (they move on their own bones and change per horse).

Run inside Blender (the build sessions do this through the Blender MCP), one stage per call:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/horse_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_high"](); ns["make_lods"](); ns["bake"](); ns["rig_and_export"]()      # or ns["build"]()
Everything lives in the scene "SDH_Horse"; objects are named SDH_*.
"""
import bpy, bmesh, math, os, json, struct, time
import numpy as np
from mathutils import Vector, Matrix

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/horse_kit.py"))
ROOT = os.environ.get('SD_PROJECT', os.path.dirname(os.path.dirname(_HERE)))
OUT = os.path.join(ROOT, 'assets', 'horse')
SCENE = 'SDH_Horse'

CFG = {
    'voxel': 0.0062, 'band': 10, 'fillet': 16, 'mean': 3, 'sub': 6, 'leg_sub': 4,
    'mid_tris': 46000, 'lod_tris': [13000, 4600, 1500],
    'tex': 2048, 'ao_samples': 96, 'cage': 0.022, 'ray': 0.05, 'margin': 12,
}

# ------------------------------------------------------------------ the game's skeleton (src/horse/rig/HorseBones.js)
HBONES = ['root', 'body', 'front', 'rear', 'neck1', 'neck2', 'head', 'jaw', 'earR', 'earL', 'mane1', 'mane2',
          'tail1', 'tail2', 'tail3', 'tail4',
          'shoulderR', 'forearmR', 'fcannonR', 'fpasternR', 'thighR', 'gaskinR', 'hcannonR', 'hpasternR',
          'shoulderL', 'forearmL', 'fcannonL', 'fpasternL', 'thighL', 'gaskinL', 'hcannonL', 'hpasternL']
HI = {n: i for i, n in enumerate(HBONES)}
JOINTS = {
    'root': [0, 0, 0], 'body': [0, 1.22, 0.02], 'front': [0, 1.3, -0.48], 'rear': [0, 1.3, 0.55],
    'neck1': [0, 1.36, -0.78], 'neck2': [0, 1.62, -1.0], 'head': [0, 1.88, -1.2],
    'jaw': [0, 1.8, -1.28], 'earR': [0.055, 1.96, -1.2], 'mane1': [0, 1.58, -0.86], 'mane2': [0, 1.82, -1.06],
    'tail1': [0, 1.36, 1.0], 'tail2': [0, 1.2, 1.12], 'tail3': [0, 0.98, 1.16], 'tail4': [0, 0.76, 1.17],
    'shoulderR': [0.13, 1.42, -0.52], 'forearmR': [0.16, 1.0, -0.62], 'fcannonR': [0.16, 0.58, -0.62], 'fpasternR': [0.16, 0.24, -0.62],
    'thighR': [0.17, 1.3, 0.72], 'gaskinR': [0.19, 0.94, 0.55], 'hcannonR': [0.17, 0.56, 0.86], 'hpasternR': [0.17, 0.23, 0.83],
}
def joint(n):
    if n in JOINTS: return JOINTS[n]
    r = JOINTS[n[:-1] + 'R']; return [-r[0], r[1], r[2]]

# deform segments for the heat weights (game coords): bone -> (head, tail)
DEFORM = {
    'body': ([0, 1.2, -0.22], [0, 1.2, 0.3]),
    'front': ([0, 1.22, -0.32], [0, 1.24, -0.82]),
    'rear': ([0, 1.26, 0.34], [0, 1.3, 0.98]),
    'neck1': ([0, 1.36, -0.78], [0, 1.62, -1.0]),
    'neck2': ([0, 1.62, -1.0], [0, 1.88, -1.2]),
    'head': ([0, 1.88, -1.2], [0, 1.56, -1.66]),
}
for s, S in ((1, 'R'), (-1, 'L')):
    DEFORM['shoulder' + S] = ([s * 0.14, 1.42, -0.52], [s * 0.16, 1.0, -0.62])
    DEFORM['forearm' + S] = ([s * 0.16, 1.0, -0.62], [s * 0.16, 0.58, -0.62])
    DEFORM['fcannon' + S] = ([s * 0.16, 0.58, -0.62], [s * 0.16, 0.24, -0.62])
    DEFORM['fpastern' + S] = ([s * 0.16, 0.24, -0.62], [s * 0.16, 0.0, -0.665])
    DEFORM['thigh' + S] = ([s * 0.17, 1.3, 0.72], [s * 0.19, 0.94, 0.55])
    DEFORM['gaskin' + S] = ([s * 0.19, 0.94, 0.55], [s * 0.17, 0.56, 0.86])
    DEFORM['hcannon' + S] = ([s * 0.17, 0.56, 0.86], [s * 0.17, 0.23, 0.83])
    DEFORM['hpastern' + S] = ([s * 0.17, 0.23, 0.83], [s * 0.17, 0.0, 0.795])


def G(p):
    """game (faces -Z, Y up, right +X) -> Blender (faces -Y, Z up, right -X)"""
    return Vector((-p[0], p[2], p[1]))


def to_game_np(a):
    return np.stack([-a[..., 0], a[..., 2], a[..., 1]], -1)


# ------------------------------------------------------------------ shapes (game coordinates, metres)
# Barrel cross-sections front -> back: z, centre y, half width, below, above, squareness
BARREL = [
    (-1.0, 1.14, 0.06, 0.1, 0.08, 2.0), (-0.95, 1.15, 0.14, 0.2, 0.15, 2.05), (-0.86, 1.17, 0.2, 0.27, 0.23, 2.1),
    (-0.72, 1.19, 0.245, 0.33, 0.3, 2.15), (-0.56, 1.2, 0.265, 0.355, 0.345, 2.2), (-0.4, 1.19, 0.28, 0.35, 0.36, 2.25),
    (-0.2, 1.18, 0.295, 0.34, 0.33, 2.25), (0.04, 1.18, 0.31, 0.335, 0.32, 2.25), (0.26, 1.2, 0.31, 0.31, 0.315, 2.2),
    (0.46, 1.23, 0.3, 0.27, 0.31, 2.2), (0.64, 1.26, 0.285, 0.27, 0.29, 2.15), (0.8, 1.27, 0.25, 0.28, 0.25, 2.1),
    (0.92, 1.28, 0.18, 0.24, 0.17, 2.05), (1.0, 1.29, 0.09, 0.13, 0.08, 2.0), (1.04, 1.3, 0.025, 0.035, 0.02, 2.0),
]
# Neck path (y, z) and half width, throat (down-front), crest (up-back)
NECK = [((1.16, -0.7), 0.215, 0.34, 0.28), ((1.34, -0.85), 0.185, 0.27, 0.23), ((1.52, -0.97), 0.152, 0.2, 0.175),
        ((1.69, -1.07), 0.124, 0.145, 0.135), ((1.83, -1.15), 0.102, 0.1, 0.105), ((1.92, -1.19), 0.09, 0.075, 0.085)]
# Head path (y, z) and half width, jaw side, face side: a deep round jowl behind a narrow face
HEAD = [((1.935, -1.16), 0.085, 0.085, 0.074), ((1.885, -1.23), 0.104, 0.14, 0.072), ((1.83, -1.3), 0.112, 0.2, 0.068),
        ((1.77, -1.38), 0.107, 0.225, 0.064), ((1.7, -1.47), 0.088, 0.15, 0.06), ((1.62, -1.56), 0.075, 0.088, 0.056),
        ((1.555, -1.64), 0.077, 0.08, 0.053), ((1.5, -1.7), 0.072, 0.066, 0.048), ((1.47, -1.735), 0.05, 0.045, 0.034),
        ((1.458, -1.748), 0.026, 0.021, 0.017)]
# Legs: y, z centre, half width, front, back (x is the leg's line)
FRONT_LEG = [
    (1.4, -0.56, 0.03, 0.04, 0.04), (1.32, -0.57, 0.08, 0.1, 0.09),
    (1.2, -0.58, 0.12, 0.13, 0.12), (1.06, -0.6, 0.11, 0.12, 0.12), (0.96, -0.62, 0.1, 0.105, 0.11), (0.86, -0.625, 0.08, 0.085, 0.075),
    (0.76, -0.625, 0.062, 0.062, 0.058), (0.68, -0.625, 0.052, 0.052, 0.049), (0.62, -0.625, 0.055, 0.056, 0.052), (0.56, -0.62, 0.046, 0.044, 0.05),
    (0.46, -0.62, 0.036, 0.033, 0.05), (0.36, -0.62, 0.036, 0.033, 0.05), (0.29, -0.62, 0.042, 0.04, 0.055), (0.24, -0.622, 0.048, 0.047, 0.06),
    (0.19, -0.632, 0.04, 0.042, 0.045), (0.13, -0.645, 0.038, 0.042, 0.04), (0.085, -0.655, 0.045, 0.05, 0.044)]
HIND_LEG = [
    (1.42, 0.73, 0.03, 0.05, 0.05), (1.32, 0.725, 0.09, 0.13, 0.13),
    (1.2, 0.72, 0.13, 0.18, 0.18), (1.06, 0.69, 0.13, 0.19, 0.18), (0.94, 0.67, 0.11, 0.16, 0.15), (0.84, 0.71, 0.085, 0.105, 0.11),
    (0.74, 0.76, 0.068, 0.075, 0.085), (0.66, 0.8, 0.056, 0.06, 0.07), (0.59, 0.84, 0.052, 0.058, 0.075), (0.52, 0.855, 0.042, 0.045, 0.055),
    (0.42, 0.85, 0.037, 0.035, 0.052), (0.33, 0.845, 0.037, 0.035, 0.052), (0.27, 0.837, 0.042, 0.04, 0.056), (0.23, 0.832, 0.047, 0.046, 0.06),
    (0.18, 0.82, 0.039, 0.041, 0.044), (0.125, 0.808, 0.037, 0.041, 0.039), (0.083, 0.8, 0.044, 0.049, 0.043)]

# Muscles and bony landmarks: (centre, radii (x, y, z) in a frame tilted about game X by `tilt` degrees (top toward +Z)),
# right side only where `mirror` (the left is made by flipping x)
MUSCLES = [
    # withers, crest, throat
    ((0, 1.53, -0.44), (0.06, 0.07, 0.19), -8, False),             # withers
    ((0, 1.65, -0.9), (0.055, 0.06, 0.24), 47, False),             # crest along the top of the neck
    ((0.085, 1.38, -1.0), (0.045, 0.26, 0.055), -34, True),        # brachiocephalic (lower neck side, jugular groove above)
    # forehand
    ((0.178, 1.27, -0.59), (0.058, 0.24, 0.11), 40, True),          # shoulder blade muscles
    ((0.18, 1.085, -0.765), (0.035, 0.06, 0.05), 0, True),         # point of shoulder
    ((0.18, 1.01, -0.53), (0.078, 0.13, 0.135), 10, True),         # triceps
    ((0.085, 1.02, -0.84), (0.09, 0.13, 0.085), -15, True),        # pectorals
    ((0.167, 0.8, -0.668), (0.07, 0.15, 0.06), 4, True),           # forearm extensors
    ((0.16, 0.82, -0.575), (0.062, 0.12, 0.052), -4, True),        # forearm flexors
    ((0.16, 0.615, -0.627), (0.056, 0.056, 0.053), 0, True),       # knee
    ((0.16, 0.6, -0.575), (0.028, 0.032, 0.026), 0, True),         # accessory carpal
    ((0.16, 0.42, -0.586), (0.026, 0.13, 0.024), 0, True),         # flexor tendons
    ((0.16, 0.243, -0.621), (0.05, 0.05, 0.056), 0, True),         # fetlock
    ((0.16, 0.222, -0.568), (0.018, 0.018, 0.018), 0, True),       # ergot
    # hindquarters
    ((0.115, 1.44, 0.62), (0.12, 0.09, 0.26), 4, True),            # croup (gluteals)
    ((0.235, 1.38, 0.37), (0.03, 0.06, 0.07), 0, True),            # point of hip
    ((0.205, 1.14, 0.77), (0.1, 0.24, 0.17), 15, True),            # biceps femoris (outer thigh)
    ((0.17, 1.08, 0.905), (0.095, 0.22, 0.1), 20, True),           # semitendinosus (back of the thigh)
    ((0, 1.2, 0.93), (0.16, 0.2, 0.1), 10, False),                 # buttocks between them, under the tail
    ((0.21, 1.0, 0.52), (0.078, 0.14, 0.09), 12, True),            # quadriceps over the stifle
    ((0.2, 0.98, 0.43), (0.06, 0.08, 0.11), 0, True),              # flank fold to the belly
    ((0.19, 0.78, 0.72), (0.066, 0.14, 0.095), -35, True),         # gaskin
    ((0.175, 0.585, 0.865), (0.045, 0.055, 0.052), 0, True),       # hock
    ((0.175, 0.62, 0.905), (0.022, 0.04, 0.028), -10, True),       # point of hock
    ((0.17, 0.4, 0.883), (0.025, 0.12, 0.023), 0, True),           # hind tendons
    ((0.17, 0.233, 0.831), (0.048, 0.048, 0.053), 0, True),        # hind fetlock
    ((0.17, 0.212, 0.878), (0.017, 0.017, 0.017), 0, True),        # ergot
    # head
    ((0.072, 1.68, -1.31), (0.046, 0.095, 0.1), -38, True),        # cheek (masseter) on the jowl
    ((0.08, 1.845, -1.345), (0.022, 0.015, 0.036), 0, True),       # brow
    ((0.044, 1.535, -1.7), (0.026, 0.03, 0.03), 0, True),          # nostril
    ((0, 1.472, -1.665), (0.034, 0.024, 0.04), 0, False),          # chin
]
HOOVES = [(0.16, -0.665, True), (-0.16, -0.665, True), (0.17, 0.795, False), (-0.17, 0.795, False)]


def _cr(a, b, c, d, t):
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)


def _subdiv(rows, n):
    """n-1 smoothed rows between each pair of authored rows (Catmull-Rom on every number, nested tuples included)."""
    if n <= 1 or len(rows) < 3: return rows
    flat = lambda r: [x for v in r for x in (v if isinstance(v, (tuple, list)) else (v,))]
    shape = [len(v) if isinstance(v, (tuple, list)) else 0 for v in rows[0]]
    def unflat(f):
        out, i = [], 0
        for k in shape:
            if k: out.append(tuple(f[i:i + k])); i += k
            else: out.append(f[i]); i += 1
        return tuple(out)
    F = [flat(r) for r in rows]; out = []
    for i in range(len(F) - 1):
        a, b, c, d = F[max(0, i - 1)], F[i], F[i + 1], F[min(len(F) - 1, i + 2)]
        for k in range(n): out.append(rows[i] if k == 0 else unflat([_cr(a[j], b[j], c[j], d[j], k / n) for j in range(len(b))]))
    out.append(rows[-1])
    return out


def _frame(tilt):
    t = math.radians(tilt)
    return (1, 0, 0), (0, math.cos(t), math.sin(t)), (0, -math.sin(t), math.cos(t))


def _ring(c, X, Y, rxp, rxn, ryp, ryn, e, segs):
    out = []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        ca, sa = math.cos(a), math.sin(a)
        x = math.copysign(abs(ca) ** (2 / e), ca) * (rxp if ca >= 0 else rxn)
        y = math.copysign(abs(sa) ** (2 / e), sa) * (ryp if sa >= 0 else ryn)
        out.append([c[i] + X[i] * x + Y[i] * y for i in range(3)])
    return out


def _mesh_obj(name, verts, faces, col):
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(v) for v in verts], [], faces)
    me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); col.objects.link(ob)
    return ob


def _loft(name, rings, col, segs=40):
    """rings: (centre, X, Y, rxp, rxn, ryp, ryn, exponent); closed with caps."""
    verts, faces = [], []
    for r in rings: verts += _ring(*r, segs)
    n = len(rings)
    for i in range(n - 1):
        for k in range(segs):
            a, b = i * segs + k, i * segs + (k + 1) % segs
            faces.append((a, b, b + segs, a + segs))
    c0 = len(verts); verts.append(list(rings[0][0]))
    for k in range(segs): faces.append((c0, (k + 1) % segs, k))
    c1 = len(verts); verts.append(list(rings[-1][0])); base = (n - 1) * segs
    for k in range(segs): faces.append((c1, base + k, base + (k + 1) % segs))
    return _mesh_obj(name, verts, faces, col)


def _path_rings(path, w):
    """Rings along a (y, z) path in the plane x = 0: X across, Y perpendicular to the path toward +y/-z (crest/face)."""
    out = []
    for i, ((y, z), hw, dn, up) in enumerate(path):
        p0 = path[max(0, i - 1)][0]; p1 = path[min(len(path) - 1, i + 1)][0]
        ty, tz = p1[0] - p0[0], p1[1] - p0[1]; l = math.hypot(ty, tz) or 1; ty /= l; tz /= l
        Y = (0, -tz, ty)  # perpendicular, pointing up/back for the neck and up/front for the head
        out.append(((0, y, z), (1, 0, 0), Y, hw, hw, up, dn, w))
    return out


def _ellipsoid(name, c, r, tilt, col, segs=56, rings=36):
    X, Y, Z = _frame(tilt)
    verts, faces = [], []
    for i in range(1, rings):
        th = math.pi * i / rings
        for k in range(segs):
            ph = 2 * math.pi * k / segs
            lx, ly, lz = math.sin(th) * math.cos(ph) * r[0], math.cos(th) * r[1], math.sin(th) * math.sin(ph) * r[2]
            verts.append([c[j] + X[j] * lx + Y[j] * ly + Z[j] * lz for j in range(3)])
    for i in range(rings - 2):
        for k in range(segs):
            a, b = i * segs + k, i * segs + (k + 1) % segs
            faces.append((a, b, b + segs, a + segs))
    top = len(verts); verts.append([c[j] + Y[j] * r[1] for j in range(3)])
    bot = len(verts); verts.append([c[j] - Y[j] * r[1] for j in range(3)])
    for k in range(segs): faces.append((top, (k + 1) % segs, k))
    base = (rings - 2) * segs
    for k in range(segs): faces.append((bot, base + k, base + (k + 1) % segs))
    return _mesh_obj(name, verts, faces, col)


def _hoof(name, x, z, front, col, segs=72):
    rings = []
    # ground: toe forward, heels back; the wall slopes ~52 degrees at the toe
    k = 1.12 if front else 1.05
    for y, rx, f, b, dz in ([-0.004, 0.066 * k, 0.08 * k, 0.058, -0.014], [0.02, 0.065 * k, 0.076 * k, 0.057, -0.011],
                            [0.05, 0.058 * k, 0.064 * k, 0.054, -0.005], [0.072, 0.052 * k, 0.055, 0.05, 0.0],
                            [0.084, 0.053, 0.053, 0.05, 0.002]):  # coronet band
        rings.append(((x, y, z + dz), (1, 0, 0), (0, 0, -1), rx, rx, f, b, 2.5))
    return _loft(name, rings, col, segs)


def scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    if bpy.context.window: bpy.context.window.scene = sc
    return sc


def _clear(prefix='SDH_'):
    for ob in list(bpy.data.objects):
        if ob.name.startswith(prefix): bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0: bpy.data.meshes.remove(me)


def _select(obs, active):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = active


# ------------------------------------------------------------------ stage 1: the sculpted high mesh
def build_high():
    t0 = time.time()
    sc = scene(); _clear()
    col = sc.collection
    parts = []
    # barrel
    n = CFG['sub']
    rings = [((0, cy, z), (1, 0, 0), (0, 1, 0), hw, hw, up, dn, e) for z, cy, hw, dn, up, e in _subdiv(BARREL, n)]
    parts.append(_loft('SDH_p_barrel', rings, col, 128))
    parts.append(_loft('SDH_p_neck', _path_rings(_subdiv(NECK, n), 2.15), col, 96))
    parts.append(_loft('SDH_p_head', _path_rings(_subdiv(HEAD, n), 2.3), col, 96))
    for s in (1, -1):
        for nm, table, x0 in (('front', FRONT_LEG, 0.16), ('hind', HIND_LEG, 0.17)):
            rings = []
            for y, z, hw, f, b in _subdiv(table, CFG['leg_sub']):
                x = s * (x0 + ((-0.02 if nm == 'front' else 0.012) if y > 1.0 else 0))
                rings.append(((x, y, z), (1, 0, 0), (0, 0, -1), hw, hw, f, b, 2.15))
            parts.append(_loft(f'SDH_p_{nm}{"R" if s > 0 else "L"}', rings, col, 72))
    for x, z, front in HOOVES:
        parts.append(_hoof(f'SDH_p_hoof{x:+.2f}{z:+.2f}', x, z, front, col))
    for i, (c, r, tilt, mirror) in enumerate(MUSCLES):
        parts.append(_ellipsoid(f'SDH_p_m{i}R', c, r, tilt, col))
        if mirror: parts.append(_ellipsoid(f'SDH_p_m{i}L', (-c[0], c[1], c[2]), r, tilt, col))
    # fuse
    _select(parts, parts[0])
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = 'SDH_high'; ob.data.name = 'SDH_high'
    rm = ob.modifiers.new('remesh', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = CFG['voxel']; rm.adaptivity = 0
    bpy.ops.object.modifier_apply(modifier='remesh')
    # soft unions: the muscles swell out of the body instead of sitting on it (fillet the concave creases in the SDF)
    gm = ob.modifiers.new('sdf', 'NODES'); gm.node_group = _sdf_group()
    bpy.ops.object.modifier_apply(modifier='sdf')
    _hair_detail(ob)
    for p in ob.data.polygons: p.use_smooth = True
    return {'faces': len(ob.data.polygons), 'verts': len(ob.data.vertices), 'seconds': round(time.time() - t0, 1)}


def _sdf_group():
    ng = bpy.data.node_groups.get('SDH_sdf')
    if ng: bpy.data.node_groups.remove(ng)
    ng = bpy.data.node_groups.new('SDH_sdf', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = ng.nodes; L = ng.links
    gi = N.new('NodeGroupInput'); go = N.new('NodeGroupOutput')
    m2s = N.new('GeometryNodeMeshToSDFGrid'); m2s.inputs['Voxel Size'].default_value = CFG['voxel']; m2s.inputs['Band Width'].default_value = CFG['band']
    fil = N.new('GeometryNodeSDFGridFillet'); fil.inputs['Iterations'].default_value = CFG['fillet']
    mean = N.new('GeometryNodeSDFGridMean'); mean.inputs['Width'].default_value = 1; mean.inputs['Iterations'].default_value = CFG['mean']
    g2m = N.new('GeometryNodeGridToMesh'); g2m.inputs['Threshold'].default_value = 0.0; g2m.inputs['Adaptivity'].default_value = 0.0
    L.new(gi.outputs[0], m2s.inputs['Mesh']); L.new(m2s.outputs['SDF Grid'], fil.inputs['Grid']); L.new(fil.outputs['Grid'], mean.inputs['Grid'])
    L.new(mean.outputs['Grid'], g2m.inputs['Grid']); L.new(g2m.outputs['Mesh'], go.inputs[0])
    return ng


def _hair_detail(ob):
    """A material with the grain of short hair (bump), baked into the normal map with the muscles."""
    m = bpy.data.materials.get('SDH_hair') or bpy.data.materials.new('SDH_hair')
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (90, 14, 90)  # streaks along the body (Blender Y = game Z)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.0; nz.inputs['Detail'].default_value = 6
    mp2 = nt.nodes.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (90, 90, 12)  # down the legs (Blender Z = up)
    nz2 = nt.nodes.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 1.0; nz2.inputs['Detail'].default_value = 6
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['From Min'].default_value = 0.75; ramp.inputs['From Max'].default_value = 0.95
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'FLOAT'
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.22; bump.inputs['Distance'].default_value = 0.0008
    L = nt.links
    L.new(tc.outputs['Object'], mp.inputs['Vector']); L.new(mp.outputs['Vector'], nz.inputs['Vector'])
    L.new(tc.outputs['Object'], mp2.inputs['Vector']); L.new(mp2.outputs['Vector'], nz2.inputs['Vector'])
    L.new(tc.outputs['Object'], sep.inputs['Vector']); L.new(sep.outputs['Z'], ramp.inputs['Value'])
    L.new(ramp.outputs['Result'], mix.inputs['Factor']); L.new(nz2.outputs['Fac'], mix.inputs['A']); L.new(nz.outputs['Fac'], mix.inputs['B'])
    L.new(mix.outputs['Result'], bump.inputs['Height']); L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    L.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Base Color'].default_value = (0.35, 0.18, 0.09, 1)
    ob.data.materials.clear(); ob.data.materials.append(m)


# ------------------------------------------------------------------ preview renders (workbench) for checking the sculpt
def preview(path, view='side', obj='SDH_high', size=(1400, 900)):
    sc = scene()
    ob = bpy.data.objects[obj]
    cam = bpy.data.objects.get('SDH_cam')
    if not cam:
        cam = bpy.data.objects.new('SDH_cam', bpy.data.cameras.new('SDH_cam')); sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 50
    targets = {'side': ((-6.6, -0.15, 1.0), (0, -0.15, 0.98)), 'front3q': ((-4.6, -4.8, 1.7), (0, -0.25, 0.95)), 'rear3q': ((-4.4, 5.0, 1.6), (0, 0.3, 0.95)),
               'head': ((-1.7, -2.7, 1.95), (0, -1.35, 1.72)), 'legs': ((-2.6, -1.0, 0.62), (0, -0.05, 0.55)), 'front': ((0.0, -6.0, 1.1), (0, 0, 1.0)),
               'headside': ((-2.2, -1.35, 1.72), (0, -1.35, 1.7)), 'hind': ((-2.6, 0.75, 0.75), (0, 0.75, 0.75)), 'fore': ((-2.4, -0.62, 0.7), (0, -0.62, 0.7))}
    loc, tgt = targets[view]
    cam.location = Vector(loc)
    d = Vector(tgt) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'SINGLE'; sh.single_color = (0.55, 0.36, 0.24); sh.show_cavity = True
    sh.cavity_type = 'BOTH'; sh.show_shadows = False
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.film_transparent = False
    for o in sc.collection.objects:
        if o.type == 'MESH': o.hide_render = (o.name != obj)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


# ------------------------------------------------------------------ stage 2: UVs and LODs
def _decimate(ob, tris):
    now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if now <= tris: return
    m = ob.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = tris / now; m.use_symmetry = True; m.symmetry_axis = 'X'
    _select([ob], ob); bpy.ops.object.modifier_apply(modifier='dec')


def _copy(ob, name):
    c = ob.copy(); c.data = ob.data.copy(); c.name = name; c.data.name = name
    ob.users_collection[0].objects.link(c)
    return c


def make_lods():
    t0 = time.time()
    hi = bpy.data.objects['SDH_high']
    for n in ('SDH_mid', 'SDH_lod0', 'SDH_lod1', 'SDH_lod2'):
        o = bpy.data.objects.get(n)
        if o: bpy.data.objects.remove(o, do_unlink=True)
    mid = _copy(hi, 'SDH_mid')
    _decimate(mid, CFG['mid_tris'])
    # unwrap once; the LODs keep these UVs through the decimation
    _select([mid], mid)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    stats = {}
    for i, tris in enumerate(CFG['lod_tris']):
        o = _copy(mid, f'SDH_lod{i}')
        _decimate(o, tris)
        for p in o.data.polygons: p.use_smooth = True
        stats[o.name] = sum(len(p.vertices) - 2 for p in o.data.polygons)
    stats['seconds'] = round(time.time() - t0, 1)
    return stats


# ------------------------------------------------------------------ stage 3: bakes
def _bake_image(name, size, color):
    img = bpy.data.images.get(name)
    if img and (img.size[0] != size): bpy.data.images.remove(img); img = None
    if not img: img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return img


def _target_material(ob, img):
    m = bpy.data.materials.get('SDH_bake') or bpy.data.materials.new('SDH_bake')
    m.use_nodes = True
    nt = m.node_tree
    node = nt.nodes.get('SDH_img') or nt.nodes.new('ShaderNodeTexImage')
    node.name = 'SDH_img'; node.image = img
    nt.nodes.active = node
    ob.data.materials.clear(); ob.data.materials.append(m)


def bake(size=None, out_dir=None):
    """Normal map from the high mesh onto LOD0's UVs, and ambient occlusion of LOD0 by itself. PNGs go to out_dir
    (.cache/horse); tools/horse_maps.py turns them into the shipped webp files."""
    t0 = time.time()
    size = size or CFG['tex']
    out_dir = out_dir or os.path.join(ROOT, '.cache', 'horse')
    os.makedirs(out_dir, exist_ok=True)
    sc = scene()
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'CUDA'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        sc.cycles.device = 'CPU'
    hi, lo = bpy.data.objects['SDH_high'], bpy.data.objects['SDH_lod0']
    for o in sc.collection.objects: o.hide_render = o not in (hi, lo)
    B = sc.render.bake
    B.margin = CFG['margin']; B.margin_type = 'EXTEND'
    out = {}
    # normal (tangent space, OpenGL +Y like three.js) from the high mesh
    nimg = _bake_image('SDH_normal', size, False)
    _target_material(lo, nimg)
    _select([hi, lo], lo)
    B.use_selected_to_active = True; B.cage_extrusion = CFG['cage']; B.max_ray_distance = CFG['ray']
    sc.cycles.samples = 1
    B.normal_space = 'TANGENT'
    bpy.ops.object.bake(type='NORMAL')
    out['normal_s'] = round(time.time() - t0, 1)
    # ambient occlusion of LOD0 by itself (the high mesh would shadow it from a few millimetres away)
    hi.hide_render = True
    aimg = _bake_image('SDH_ao', size, False)
    _target_material(lo, aimg)
    _select([lo], lo)
    B.use_selected_to_active = False
    sc.cycles.samples = CFG['ao_samples']
    sc.world = sc.world or bpy.data.worlds.new('SDH_world')
    bpy.ops.object.bake(type='AO')
    hi.hide_render = False
    out['ao_s'] = round(time.time() - t0, 1)
    for img, nm in ((nimg, 'horse_normal'), (aimg, 'horse_ao')):
        img.filepath_raw = os.path.join(out_dir, nm + '.png'); img.file_format = 'PNG'; img.save()
    out['seconds'] = round(time.time() - t0, 1)
    return out


# ------------------------------------------------------------------ stage 4: weights and export
def _armature():
    sc = scene()
    old = bpy.data.objects.get('SDH_rig')
    if old: bpy.data.objects.remove(old, do_unlink=True)
    arm = bpy.data.armatures.new('SDH_rig'); ob = bpy.data.objects.new('SDH_rig', arm); sc.collection.objects.link(ob)
    _select([ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (h, t) in DEFORM.items():
        b = arm.edit_bones.new(name); b.head = G(h); b.tail = G(t); b.use_deform = True
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def _weights(lod, rig):
    for m in list(lod.modifiers): lod.modifiers.remove(m)
    lod.vertex_groups.clear(); lod.parent = None
    _select([lod, rig], rig)
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    # smooth the weights once so joints bend softly
    _select([lod], lod)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=2)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def _sm(v, a, b):
    t = min(1.0, max(0.0, (v - a) / (b - a))); return t * t * (3 - 2 * t)


def _jaw(p):
    """game-space jaw weight: the lower jaw in front of the cheek, below the line from the poll to the mouth (as the
    procedural head: up to 0.65, so the mouth opens a little when grazing)."""
    y, z = float(p[1]), float(p[2])
    if z > -1.25: return 0.0
    s = (y - 1.9) * -0.787 + (z + 1.2) * 0.617  # signed distance below the poll-to-mouth line (down and back)
    return 0.65 * _sm(s, 0.0, 0.05) * _sm(-z, 1.32, 1.45)


def _export_lod(ob):
    me = ob.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    groups = {g.index: g.name for g in ob.vertex_groups}
    nv = len(me.vertices)
    vpos = np.zeros((nv, 3), np.float32); me.vertices.foreach_get('co', vpos.ravel())
    vnor = np.zeros((nv, 3), np.float32); me.vertices.foreach_get('normal', vnor.ravel())
    gpos, gnor = to_game_np(vpos), to_game_np(vnor)
    # weights per vertex: top four, with the jaw added on the lower head
    wi = np.zeros((nv, 4), np.uint8); ww = np.zeros((nv, 4), np.float32)
    for v in me.vertices:
        pairs = [(HI[groups[g.group]], g.weight) for g in v.groups if g.weight > 1e-4 and groups[g.group] in HI]
        j = _jaw(gpos[v.index])
        if j > 0:
            pairs = [(b, w * (1 - j) if b == HI['head'] else w) for b, w in pairs] + [(HI['jaw'], j * sum(w for b, w in pairs if b == HI['head']))]
        pairs = sorted(pairs, key=lambda x: -x[1])[:4]
        if not pairs: pairs = [(HI['body'], 1.0)]
        s = sum(w for _, w in pairs)
        for k, (b, w) in enumerate(pairs): wi[v.index, k] = b; ww[v.index, k] = w / s
    # split vertices by UV
    key2new, pos, nor, uvs, si, sw, idx = {}, [], [], [], [], [], []
    for tri in me.loop_triangles:
        for li, vi in zip(tri.loops, tri.vertices):
            u, v = uv[li].uv
            k = (vi, int(round(min(1, max(0, u)) * 65535)), int(round(min(1, max(0, v)) * 65535)))
            n = key2new.get(k)
            if n is None:
                n = len(pos); key2new[k] = n
                pos.append(gpos[vi]); nor.append(gnor[vi]); uvs.append(k[1:]); si.append(wi[vi]); sw.append(ww[vi])
            idx.append(n)
        # Blender's winding is preserved by the proper rotation into game space
    pos = np.array(pos, np.float32); nor = np.array(nor, np.float32)
    nor /= np.maximum(1e-8, np.linalg.norm(nor, axis=1, keepdims=True))
    w8 = np.array(sw, np.float32) * 255
    w8i = np.floor(w8).astype(np.int32); rem = 255 - w8i.sum(1)
    w8i[np.arange(len(w8i)), np.argmax(w8 - w8i, 1)] += rem  # weights sum to 255 exactly
    return {
        'position': pos, 'normal': np.clip(np.round(nor * 127), -127, 127).astype(np.int8),
        'uv': np.array(uvs, np.uint16), 'skinIndex': np.array(si, np.uint8), 'skinWeight': w8i.astype(np.uint8),
        'slot': np.zeros(len(pos), np.uint8), 'index': np.array(idx, np.uint32 if len(pos) > 65535 else np.uint16),
    }


def _write_sdm(path, lods, extra=None):
    blob = bytearray(); header_lods = []
    def put(arr):
        while len(blob) % 4: blob.append(0)
        off = len(blob); blob.extend(np.ascontiguousarray(arr).tobytes()); return off
    for parts in lods:
        hp = []
        for name, d in parts:
            e = {'name': name, 'material': 'horse', 'count': int(len(d['position']))}
            for k in ('position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'slot'): e[k] = put(d[k])
            e['index'] = put(d['index']); e['indexCount'] = int(len(d['index'])); e['indexType'] = 'u32' if d['index'].dtype == np.uint32 else 'u16'
            e['morphs'] = []
            hp.append(e)
        header_lods.append({'parts': hp})
    header = {
        'format': 'sundown-sdm', 'version': 2, 'kind': 'horse', 'bones': HBONES, 'joints': {n: joint(n) for n in HBONES},
        'textures': {'normal': 'horse_normal.webp', 'ao': 'horse_ao.webp'}, 'lods': header_lods,
        'tris': [int(sum(len(d['index']) // 3 for _, d in parts)) for parts in lods], **(extra or {}),
    }
    hb = json.dumps(header, separators=(',', ':')).encode('utf-8')
    while (8 + len(hb)) % 4: hb += b' '
    with open(path, 'wb') as f:
        f.write(b'SDM1'); f.write(struct.pack('<I', len(hb))); f.write(hb); f.write(bytes(blob))
    return len(hb) + len(blob) + 8


def _landmarks():
    """Where the procedural parts attach on this body (game coords): the crest line under the mane (surface point and
    outward normal at the first five neck rows) and how far out the head's surface is at the eye."""
    from mathutils.bvhtree import BVHTree
    ob = bpy.data.objects['SDH_lod0']
    bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
    crest = []
    for i in range(1, 6):  # the neck's base row would hit the back behind the withers
        (y, z), hw, dn, up = NECK[i]
        p0, p1 = NECK[max(0, i - 1)][0], NECK[min(len(NECK) - 1, i + 1)][0]
        ty, tz = p1[0] - p0[0], p1[1] - p0[1]; l = math.hypot(ty, tz); ty /= l; tz /= l
        Y = (0, -tz, ty)
        hit, nrm, _, _ = bvh.ray_cast(G((0, y + Y[1] * 0.8, z + Y[2] * 0.8)), G((0, -Y[1], -Y[2])))
        if hit is not None:
            crest.append([round(hit.z, 4), round(hit.y, 4), round(nrm.z, 4), round(nrm.y, 4)])
    hit, _, _, _ = bvh.ray_cast(G((0.4, 1.8, -1.35)), G((-1, 0, 0)))
    eye = round(-hit.x, 4) if hit is not None else None
    return {'crest': crest, 'eyeSurfaceX': eye}


def rig_and_export():
    t0 = time.time()
    marks = _landmarks()
    rig = _armature()
    lods = []
    for i in range(3):
        lod = bpy.data.objects[f'SDH_lod{i}']
        _weights(lod, rig)
        lods.append([('body', _export_lod(lod))])
    os.makedirs(OUT, exist_ok=True)
    n = _write_sdm(os.path.join(OUT, 'horse.sdm'), lods, marks)
    return {'marks': marks, 'bytes': n, 'verts': [len(l[0][1]['position']) for l in lods], 'tris': [len(l[0][1]['index']) // 3 for l in lods], 'seconds': round(time.time() - t0, 1)}


def build():
    r = {'high': build_high()}
    r['lods'] = make_lods(); r['bake'] = bake(); r['export'] = rig_and_export()
    return r

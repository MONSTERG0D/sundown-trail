"""
Sundown Trail: the guns, modelled in Blender (Part 24).

The guns used to be lofted in code (combat/WeaponModels.js). This script models them properly: machined frames with
real profiles, bevelled edges and screws, fluted and chambered cylinders, bored muzzles, sights, levers and hammers,
checkered and oiled wood, brass furniture. It exports assets/guns/guns.sdk (the building kit's SDK1 format) and the
game assembles every gun from it (src/combat/GunKit.js), falling back to the old lofts without the file.

Frames: the game's axes (X right, Y up, Z back; the muzzle points -Z), metres. Each gun is modelled where the old
code put it (the revolver before its 35 mm grip shift, the long guns before palmOnWrist), so sockets, hands and
animations still line up. Pieces:
  <gun>_body    everything that doesn't move or change
  <gun>_front   barrel and what rides on it (the gunsmith lengthens or cuts it: vertices ahead of meta.z0 stretch)
  <gun>_<part>  a moving part, modelled about its pivot (meta.pivot, in the gun's frame): cylinder, hammer, lever,
                block, barrels, hammers
  repeater_front_oct   the octagonal match barrel
  scope, peep, bead    the telescope, the tang peep sight, an ivory bead
  knife_body, bow_body
Materials are the game's gun keys: blued, casehard, brass, walnut, checker, horn, leather, blade, bore (the dark of a
bore or a chamber). UVs are box-projected in metres; the game divides them by each material's tile size.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/gun_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_guns"]()          # models every piece at both LODs, lays them out, exports assets/guns/guns.sdk
"""
import bpy, bmesh, os, math
import numpy as np

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/gun_kit.py"))
_bk = {'__name__': 'sd_building_kit', '__file__': os.path.join(_HERE, 'building_kit.py')}
exec(open(_bk['__file__'], encoding='utf-8').read(), _bk)
MB, mesh_arrays, write_kit = _bk['MB'], _bk['mesh_arrays'], _bk['write_kit']
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'guns')
TAU = math.tau
VIEW = {'blued': (0.05, 0.06, 0.08, 1), 'casehard': (0.35, 0.33, 0.36, 1), 'brass': (0.75, 0.55, 0.25, 1), 'walnut': (0.32, 0.17, 0.08, 1),
        'checker': (0.25, 0.13, 0.06, 1), 'horn': (0.85, 0.8, 0.7, 1), 'leather': (0.35, 0.21, 0.12, 1), 'blade': (0.75, 0.76, 0.78, 1),
        'bore': (0.01, 0.01, 0.01, 1)}


# ------------------------------------------------------------------ geometry helpers
def _n(v):
    l = math.sqrt(sum(c * c for c in v)) or 1.0
    return tuple(c / l for c in v)

def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

def _se(a, n):
    """Superellipse unit point at angle a (n = 2 ellipse, 3-4 rounded box, 8+ nearly square)."""
    ca, sa = math.cos(a), math.sin(a)
    return math.copysign(abs(ca) ** (2.0 / n), ca), math.copysign(abs(sa) ** (2.0 / n), sa)

def loft(M, rings, mat, segs=24, caps=(True, True)):
    """Rings (c, X, Y, rx, ryUp, ryDown, n[, radial]): section in the plane of unit axes X and Y about c; rx is the half
    width along X, ryUp / ryDown the half heights along +Y / -Y, n the superellipse exponent; radial(a) scales the radius."""
    idx = []
    for r in rings:
        c, X, Y, rx, ru, rd, n = r[:7]; radial = r[7] if len(r) > 7 else None
        pts = []
        for s in range(segs):
            a = s / segs * TAU
            fx, fy = _se(a, n); k = radial(a) if radial else 1.0
            ry = ru if fy >= 0 else rd
            pts.append(tuple(c[i] + (X[i] * rx * fx + Y[i] * ry * fy) * k for i in range(3)))
        idx.append(M.add_verts(pts))
    for k in range(len(idx) - 1):
        a, b = idx[k], idx[k + 1]
        for s in range(segs):
            t = (s + 1) % segs
            M.face([a + s, a + t, b + t, b + s], mat)
    if caps[0]: M.face([idx[0] + s for s in range(segs)][::-1], mat)
    if caps[1]: M.face([idx[-1] + s for s in range(segs)], mat)

def side_path(pts, n=3.0, x=0.0):
    """Rings along a path in the side (YZ) plane: pts [(z, y, halfWidthX, halfThickness[, n])]; returns loft rings."""
    out = []
    P = [(x, p[1], p[0]) for p in pts]
    for i, p in enumerate(pts):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        T = _n((b[0] - a[0], b[1] - a[1], b[2] - a[2]))
        Y = _n(_cross(T, (1.0, 0.0, 0.0)))
        out.append((P[i], (1.0, 0.0, 0.0), Y, p[2], p[3], p[3], p[4] if len(p) > 4 else n))
    return out

def tube(M, pts, r, mat, segs=12, n=2.0, caps=(True, True)):
    """A round tube along a 3D polyline (parallel-transported frames)."""
    rings, prevY = [], None
    for i, p in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        T = _n((b[0] - a[0], b[1] - a[1], b[2] - a[2]))
        if prevY is None:
            up = (0.0, 1.0, 0.0) if abs(T[1]) < 0.9 else (1.0, 0.0, 0.0)
            X = _n(_cross(up, T))
        else:
            X = _n(_cross(prevY, T))
        Y = _n(_cross(T, X)); prevY = Y
        rr = r[i] if isinstance(r, (list, tuple)) else r
        rings.append((p, X, Y, rr, rr, rr, n))
    loft(M, rings, mat, segs, caps)

def smooth(pts, n=4, closed=False):
    """Catmull-Rom through 2D or 3D points, n samples per segment (keeps the end points)."""
    P = list(pts); m = len(P); out = []
    if m < 3: return P
    rng = range(m) if closed else range(m - 1)
    for i in rng:
        p0 = P[(i - 1) % m] if closed else P[max(0, i - 1)]
        p1 = P[i]; p2 = P[(i + 1) % m]
        p3 = P[(i + 2) % m] if closed else P[min(m - 1, i + 2)]
        for k in range(n):
            t = k / n; t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)
                             for j in range(len(p1))))
    if not closed: out.append(tuple(P[-1]))
    return out

def solid(M, cuts=()):
    """A separate solid for this piece that boolean cuts apply to (MB boxes in `cuts` are subtracted)."""
    S = MB(M.lod); S.cuts = list(cuts)
    if not hasattr(M, 'extra'): M.extra = []
    M.extra.append(S)
    return S

def cutbox(x0, y0, z0, x1, y1, z1):
    C = MB(0); C.box(x0, y0, z0, x1, y1, z1, 'cut'); return C

def rod(M, p0, p1, r, mat, segs=12):
    tube(M, [p0, p1], r, mat, segs)

def disc_x(M, z, y, r, x0, x1, mat, segs=16):
    """A short cylinder across X (screw heads, pins) at (z, y), from x0 to x1."""
    M.prism([(z + math.cos(a) * r, y + math.sin(a) * r) for a in [k / segs * TAU for k in range(segs)]], x0, x1, 'x', mat)

def screw(M, z, y, x, r=0.0022, h=0.0007, mat='blued', side=1):
    """A domed screw head on the side of a part at x (side = +1 right, -1 left)."""
    x0 = x - side * 0.0003; x1 = x + side * h
    disc_x(M, z, y, r, min(x0, x1), max(x0, x1), mat, 12)

def lathe_z(M, prof, mat, cx=0.0, cy=0.0, segs=24, radial=None, a0=0.0):
    """Turns (r, z) about the line x = cx, y = cy (along Z); a0 turns the first vertex (an octagon with a flat on top)."""
    rings, pole = [], {}
    for k, (r, z) in enumerate(prof):
        if r <= 1e-7:
            pole[k] = M.add_verts([(cx, cy, z)]); rings.append(None); continue
        pts = []
        for i in range(segs):
            a = a0 + i / segs * TAU; kk = radial(a) if radial else 1.0
            pts.append((cx + math.cos(a) * r * kk, cy + math.sin(a) * r * kk, z))
        rings.append(M.add_verts(pts))
    for k in range(len(prof) - 1):
        a, b = rings[k], rings[k + 1]
        if a is not None and b is not None:
            for i in range(segs):
                t = (i + 1) % segs
                M.face([a + i, a + t, b + t, b + i], mat)
        elif a is None and b is not None:
            for i in range(segs): M.face([pole[k], b + (i + 1) % segs, b + i], mat)
        elif a is not None and b is None:
            for i in range(segs): M.face([a + i, a + (i + 1) % segs, pole[k + 1]], mat)
    if rings[0] is not None: M.face([rings[0] + i for i in range(segs)][::-1], mat)
    if rings[-1] is not None: M.face([rings[-1] + i for i in range(segs)], mat)

def prism_x(M, outline, x0, x1, mat):
    """Extrudes a side outline [(z, y)] across X from x0 to x1."""
    M.prism(outline, x0, x1, 'x', mat)

def bore(M, cx, cy, z, r):
    """The dark mouth of a bore, a hair in front of the face at z (muzzle faces -Z)."""
    lathe_z(M, [(0.0, z - 0.0004), (r, z - 0.0004), (r, z + 0.0004), (0.0, z + 0.0004)], 'bore', cx, cy, 20)

def stock(M, drop=0.05, length=0.36, comb=0.026, butt=0.11, x=0.0, plate='blued', crescent=False, lod=0):
    """Wrist and buttstock in one continuous loft from the receiver back to the butt plate (the wrist checkered)."""
    L = length + 0.08
    pts = [(z, y, w, t) for z, y, w, t in WRIST] + [(0.15, -0.008, 0.0152, comb * 0.86), (0.24, -drop * 0.55, 0.0172, butt * 0.42),
                                                  (L - 0.03, -drop, 0.0186, butt * 0.5), (L - 0.004, -drop - 0.003, 0.0186, butt * 0.505)]
    rings = side_path(pts, 2.6)
    last = rings[-1]; rings[-1] = (last[0], last[1], (0.0, 1.0, 0.0), last[3], last[4], last[5], last[6])   # a square butt for the plate
    nw = len(WRIST)
    loft(M, rings[:nw], 'checker', 24 if lod == 0 else 10)
    loft(M, rings[nw - 1:], 'walnut', 28 if lod == 0 else 12)
    z1 = L - 0.004
    yy = -drop - 0.003
    # butt plate: a crescent rifle plate or a flat shotgun plate, with two screws
    h = butt * 0.505
    if crescent:   # the plate curves in, its horns at heel and toe
        arc = [(z1 + 0.0045 + 0.0075 * (abs(t) ** 2), yy + t * h) for t in [i / 8 - 1 for i in range(17)]]
        pr = [(z1 - 0.001, yy - h)] + arc + [(z1 - 0.001, yy + h)]
    else:
        pr = [(z1 - 0.001, yy - h), (z1 + 0.005, yy - h), (z1 + 0.005, yy + h), (z1 - 0.001, yy + h)]
    prism_x(M, pr, x - 0.0185, x + 0.0185, plate)

WRIST = [(0.030, 0.034, 0.0150, 0.0255), (0.045, 0.026, 0.0140, 0.0205), (0.070, 0.012, 0.0132, 0.0168), (0.098, 0.0, 0.0136, 0.0185)]

def wrist(M, lod=0, checkered=True):
    """Where the tangs lie: along the top and bottom of the wrist (the stock draws the wood)."""
    top = [(z, y + t + 0.0006) for z, y, w, t in WRIST[:3]] + [(0.086, 0.0060 + 0.0177)]
    bot = [(z, y - t - 0.0006) for z, y, w, t in WRIST[:3]] + [(0.092, 0.0020 - 0.0182)]
    return top, bot

def tangs(M, top, bot, mat):
    loft(M, side_path([(z, y, 0.0058, 0.0011) for z, y in smooth(top, 3)], 3.0), mat, 10)
    loft(M, side_path([(z, y, 0.0054, 0.0011) for z, y in smooth(bot, 3)], 3.0), mat, 10)


# ------------------------------------------------------------------ revolver (the Drover .45)
R_BORE, R_CY, R_CR = 0.072, 0.060, 0.0205

def revolver_body(M, lod):
    s = 32 if lod == 0 else 14
    # the frame: one silhouette, the cylinder window and the narrower top strap cut out of it
    F = solid(M, [cutbox(-0.03, 0.0385, -0.0455, 0.03, 0.0815, 0.0005),
                  cutbox(0.0088, 0.0805, -0.0615, 0.03, 0.10, 0.0125), cutbox(-0.03, 0.0805, -0.0615, -0.0088, 0.10, 0.0125),
                  cutbox(-0.0045, 0.0835, 0.0060, 0.0045, 0.10, 0.0300)])                      # the hammer slot
    rear = smooth([(0.0150, 0.0890), (0.0220, 0.0852), (0.0280, 0.0782), (0.0312, 0.0700), (0.0320, 0.0600), (0.0292, 0.0430), (0.0230, 0.0335)], 3)
    out = [(-0.0605, 0.0390), (-0.0607, 0.0868), (-0.0596, 0.0894), (-0.0575, 0.0905), (-0.0450, 0.0907), (0.0060, 0.0905)] + rear + \
          [(0.0100, 0.0302), (-0.0100, 0.0295), (-0.0300, 0.0305), (-0.0480, 0.0338)]
    prism_x(F, out, -0.0142, 0.0142, 'casehard')
    # recoil shield behind the cylinder
    lathe_z(M, [(0.0, 0.0012), (0.0212, 0.0012), (0.0224, 0.0032), (0.0224, 0.0082), (0.0196, 0.0108), (0.0, 0.0108)], 'casehard', 0.0, R_CY, s)
    prism_x(M, [(0.0115, 0.0890), (0.0145, 0.0890), (0.0145, 0.0907), (0.0115, 0.0907)], -0.0010, 0.0010, 'bore')   # rear sight notch
    # barrel (threads in the front of the frame), crowned muzzle and its bore, front sight blade
    z0, z1 = -0.050, -0.2365
    prof = [(0.0, z0), (0.0098, z0), (0.0098, -0.0605), (0.0091, -0.0618), (0.0086, -0.075), (0.0080, -0.228), (0.0077, z1 + 0.001), (0.0068, z1 - 0.0006), (0.0, z1 - 0.0006)]
    lathe_z(M, prof, 'blued', 0.0, R_BORE, s)
    bore(M, 0.0, R_BORE, z1 - 0.0006, 0.0057)
    prism_x(M, [(-0.2240, R_BORE + 0.0074), (-0.2332, R_BORE + 0.0071), (-0.2332, R_BORE + 0.0126), (-0.2306, R_BORE + 0.0136), (-0.2268, R_BORE + 0.0106)], -0.0008, 0.0008, 'blued')
    # ejector housing on the right of the barrel, its rod head and stud screw
    ex, ey = 0.0086, R_BORE - 0.0068
    lathe_z(M, [(0.0, -0.0612), (0.0042, -0.0612), (0.0045, -0.0640), (0.0045, -0.1660), (0.0036, -0.1700), (0.0, -0.1700)], 'blued', ex, ey, 16 if lod == 0 else 8)
    lathe_z(M, [(0.0, -0.0600), (0.0030, -0.0600), (0.0030, -0.0640), (0.0, -0.0640)], 'blued', ex + 0.0016, ey - 0.0022, 12)
    screw(M, -0.158, ey, ex + 0.0045, 0.0016, 0.0005, 'blued', 1)
    # base pin head under the barrel and its cross-pin screw
    lathe_z(M, [(0.0, -0.0603), (0.0030, -0.0603), (0.0030, -0.0662), (0.0025, -0.0672), (0.0, -0.0672)], 'casehard', 0.0, R_CY, 14)
    screw(M, -0.053, R_CY - 0.012, -0.0142, 0.0018, 0.0005, 'blued', -1)
    # loading gate on the right, behind the cylinder
    prism_x(M, [(0.0016, 0.0445), (0.0098, 0.0445), (0.0104, 0.0570), (0.0016, 0.0585)], 0.0140, 0.0152, 'casehard')
    # frame screws, both sides
    for side in (1, -1):
        for z, y in [(0.0195, 0.0560), (0.0150, 0.0365), (-0.0240, 0.0340), (0.0230, 0.0740)]:
            screw(M, z, y, side * 0.0142, 0.0018, 0.0005, 'blued', side)
    # trigger, well ahead of the grip
    loft(M, side_path([(z, y, w, t) for (z, y), w, t in zip(smooth([(-0.0115, 0.0310), (-0.0120, 0.0240), (-0.0105, 0.0170), (-0.0075, 0.0110), (-0.0040, 0.0075)], 3),
                                                              [0.0019] * 13, [0.0024, 0.0024, 0.0023, 0.0023, 0.0022, 0.0021, 0.0020, 0.0019, 0.0018, 0.0017, 0.0016, 0.0015, 0.0013])], 2.4), 'blued', 10)
    # grip: walnut in one piece, the plow-handle sweep; brass backstrap up behind the hammer, guard and front strap in one
    gp = [(0.0215, 0.068, 0.0126, 0.0100), (0.0240, 0.050, 0.0128, 0.0118), (0.0275, 0.030, 0.0131, 0.0135), (0.0315, 0.010, 0.0134, 0.0150),
          (0.0365, -0.010, 0.0137, 0.0163), (0.0430, -0.029, 0.0140, 0.0172), (0.0505, -0.044, 0.0142, 0.0176), (0.0575, -0.053, 0.0140, 0.0170),
          (0.0625, -0.057, 0.0134, 0.0150)]
    loft(M, side_path(gp, 2.6), 'walnut', 28 if lod == 0 else 12)
    rings = side_path(gp, 2.0)
    edge = lambda c, Y, t, sg: (c[2] + sg * Y[2] * t, c[1] + sg * Y[1] * t)
    back = [(0.0262, 0.0812), (0.0300, 0.0745)] + [edge(c, Y, t * 0.97, 1) for (c, X, Y, w, t, _t, n) in rings]
    front = [edge(c, Y, t * 0.97, -1) for (c, X, Y, w, t, _t, n) in rings][2:]
    loft(M, side_path([(z, y, 0.0062, 0.0024) for z, y in smooth(back, 2)], 3.0), 'brass', 12)
    guard = smooth([(-0.0300, 0.0305), (-0.0310, 0.0230), (-0.0285, 0.0150), (-0.0220, 0.0080), (-0.0130, 0.0040), (-0.0030, 0.0035),
                    (0.0055, 0.0070), (0.0110, 0.0140), (0.0135, 0.0210)], 3) + front
    loft(M, side_path([(z, y, 0.0050, 0.0023) for z, y in guard], 3.0), 'brass', 12)
    for side in (1, -1): screw(M, 0.0372, -0.004, side * 0.0137, 0.0026, 0.0006, 'brass', side)
    return M

def revolver_cylinder(M, lod):
    """About its pivot (0, R_CY, -0.022): z from +0.022 (rear) to -0.022 (front); the top chamber lines up with the bore."""
    segs = 72 if lod == 0 else 24
    ch = [math.pi / 2 + k * TAU / 6 for k in range(6)]          # chamber angles (one at the top, in line with the barrel)
    def flutes(depth):
        def f(a):
            d = 0.0
            for c in ch:
                da = math.atan2(math.sin(a - c - TAU / 12), math.cos(a - c - TAU / 12))
                d = max(d, max(0.0, math.cos(da * 6.0)) ** 1.6)
            return 1.0 - depth * d
        return f
    X, Y = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)
    zs = [(0.0220, 0.0188, 0), (0.0212, 0.0205, 0), (0.0160, 0.0205, 0), (0.0120, R_CR, 0.05), (0.0090, R_CR, 0.11), (0.0050, R_CR, 0.14),
          (-0.0080, R_CR, 0.14), (-0.0130, R_CR, 0.11), (-0.0160, R_CR, 0.05), (-0.0190, R_CR, 0), (-0.0212, 0.0196, 0), (-0.0220, 0.0180, 0)]
    rings = []
    for z, r, d in zs:
        rings.append(((0.0, 0.0, z), X, Y, r, r, r, 2.0, flutes(d) if d and lod == 0 else (flutes(d * 0.6) if d else None)))
    loft(M, rings, 'blued', segs)
    for c in ch:
        bore(M, math.cos(c) * 0.012, math.sin(c) * 0.012, -0.0222, 0.0056)
    bore(M, 0.0, 0.0, -0.0222, 0.0030)
    lathe_z(M, [(0.0, 0.0215), (0.0068, 0.0215), (0.0068, 0.0245), (0.0, 0.0245)], 'blued', 0.0, 0.0, 6)        # the ratchet
    return M

HAMMER = [(-0.0080, -0.0020), (-0.0060, -0.0085), (0.0000, -0.0105), (0.0060, -0.0085), (0.0075, -0.0030), (0.0070, 0.0030),
          (0.0095, 0.0085), (0.0140, 0.0122), (0.0205, 0.0150), (0.0262, 0.0168), (0.0278, 0.0200), (0.0262, 0.0232), (0.0200, 0.0236),
          (0.0120, 0.0212), (0.0040, 0.0178), (-0.0030, 0.0146), (-0.0072, 0.0120), (-0.0095, 0.0085), (-0.0090, 0.0030)]

def revolver_hammer(M, lod):
    """About its pivot (0, 0.078, 0.014): the body round the pin, the nose forward, the broad spur up and back."""
    prism_x(M, HAMMER, -0.0040, 0.0040, 'casehard')
    disc_x(M, 0.0, 0.0, 0.0030, -0.0046, 0.0046, 'blued', 12)                                                              # pivot pin
    return M


# ------------------------------------------------------------------ long guns
def _sight_front(M, z, y, h=0.006):
    prism_x(M, [(z + 0.004, y), (z - 0.004, y), (z - 0.004, y + h * 0.7), (z - 0.0015, y + h), (z + 0.002, y + h * 0.8)], -0.0009, 0.0009, 'blued')
    prism_x(M, [(z + 0.006, y - 0.0012), (z - 0.006, y - 0.0012), (z - 0.006, y + 0.0012), (z + 0.006, y + 0.0012)], -0.0032, 0.0032, 'blued')  # dovetail base

def _sight_buckhorn(M, z, y):
    """A buckhorn rear sight: base screwed to the barrel, a leaf with horns and a notch, the stepped elevator."""
    prism_x(M, [(z + 0.012, y - 0.001), (z - 0.012, y - 0.001), (z - 0.012, y + 0.0025), (z + 0.012, y + 0.0025)], -0.0040, 0.0040, 'blued')
    leaf = [(-0.0085, 0.0), (0.0085, 0.0), (0.0090, 0.0075), (0.0060, 0.0062), (0.0012, 0.0050), (0.0, 0.0044), (-0.0012, 0.0050), (-0.0060, 0.0062), (-0.0090, 0.0075)]
    M.prism([(x, y + 0.0020 + yy) for x, yy in leaf], z - 0.0007, z + 0.0007, 'z', 'blued')
    prism_x(M, [(z + 0.002, y + 0.0025), (z + 0.010, y + 0.0025), (z + 0.010, y + 0.0040), (z + 0.002, y + 0.0055)], -0.0030, 0.0030, 'blued')

def repeater_body(M, lod):
    s = 28 if lod == 0 else 12
    B = 0.052
    # brass receiver: side outline with the lever slot below, the upper and lower tangs behind
    rec = [(0.032, 0.012), (0.004, 0.010), (-0.060, 0.010), (-0.112, 0.014), (-0.1185, 0.020), (-0.1185, 0.0640), (-0.112, 0.0665),
           (-0.010, 0.0665), (0.012, 0.0650), (0.030, 0.0610), (0.034, 0.0420), (0.034, 0.0200)]
    prism_x(M, rec, -0.0158, 0.0158, 'brass')
    # side plates (raised panels) with their screws; loading gate on the right; saddle ring stud and ring on the left
    for side in (1, -1):
        prism_x(M, [(-0.008, 0.021), (-0.102, 0.021), (-0.102, 0.057), (-0.008, 0.057)], min(side * 0.0158, side * 0.0165), max(side * 0.0158, side * 0.0165), 'brass')
        for z, y in [(-0.016, 0.050), (-0.094, 0.050), (-0.016, 0.028), (-0.094, 0.028)]: screw(M, z, y, side * 0.0165, 0.0020, 0.0005, 'blued', side)
    prism_x(M, [(-0.078, 0.0225), (-0.040, 0.0225), (-0.040, 0.0370), (-0.078, 0.0370)], 0.0165, 0.0172, 'brass')       # loading gate
    screw(M, -0.044, 0.030, 0.0172, 0.0014, 0.0004, 'blued', 1)
    disc_x(M, 0.006, 0.040, 0.0038, -0.0185, -0.0165, 'blued', 12)                                                       # saddle-ring stud
    ring = [(-0.0215, 0.040 + math.sin(a) * 0.012, 0.006 + math.cos(a) * 0.012 - 0.012) for a in [k / 20 * TAU for k in range(21)]]
    tube(M, ring, 0.0016, 'blued', 8, caps=(False, False))
    # dust cover on top, the bolt behind it, the lever's link pin
    prism_x(M, [(-0.060, 0.0665), (0.004, 0.0665), (0.004, 0.0700), (-0.060, 0.0700)], -0.0080, 0.0080, 'blued')
    lathe_z(M, [(0.0, 0.002), (0.0052, 0.002), (0.0052, 0.034), (0.0040, 0.036), (0.0, 0.036)], 'blued', 0.0, 0.0605, 16)
    disc_x(M, -0.035, 0.012, 0.0028, -0.0166, 0.0166, 'blued', 12)
    # trigger
    loft(M, side_path([(0.020, 0.0130, 0.0018, 0.0022), (0.0215, 0.0060, 0.0017, 0.0021), (0.0245, 0.0005, 0.0016, 0.0018), (0.029, -0.0040, 0.0014, 0.0013)], 2.4), 'blued', 10)
    # wrist and buttstock with a crescent butt plate
    top, bot = wrist(M, lod); tangs(M, top, bot, 'brass')
    stock(M, drop=0.055, length=0.36, butt=0.112, plate='brass', crescent=True, lod=lod)
    return M

def repeater_front(M, lod, octagon=False):
    """Barrel, magazine tube, forend and its cap, the barrel band, the sights: everything ahead of the receiver."""
    s = 28 if lod == 0 else 12
    B = 0.052
    if octagon:
        prof = [(0.0, -0.110), (0.0118, -0.110), (0.0118, -0.125), (0.0108, -0.130), (0.0098, -0.640), (0.0092, -0.6635), (0.0080, -0.6645), (0.0, -0.6645)]
        lathe_z(M, prof, 'blued', 0.0, B, 8, a0=TAU / 16)
    else:
        prof = [(0.0, -0.110), (0.0112, -0.110), (0.0112, -0.124), (0.0104, -0.128), (0.0092, -0.640), (0.0088, -0.6630), (0.0078, -0.6645), (0.0, -0.6645)]
        lathe_z(M, prof, 'blued', 0.0, B, s)
    bore(M, 0.0, B, -0.6645, 0.0055)
    # magazine tube with its end cap and screw; the barrel band round both
    mz = B - 0.0195
    lathe_z(M, [(0.0, -0.118), (0.0084, -0.118), (0.0084, -0.598), (0.0090, -0.600), (0.0090, -0.612), (0.0060, -0.6145), (0.0, -0.6145)], 'blued', 0.0, mz, 20 if lod == 0 else 10)
    loft(M, [((0.0, B - 0.0095, -0.553), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.0120, 0.0122, 0.0205, 3.0),
             ((0.0, B - 0.0095, -0.567), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.0120, 0.0122, 0.0205, 3.0)], 'blued', 20)
    screw(M, -0.560, B - 0.0095, -0.0120, 0.0015, 0.0005, 'blued', -1)
    # forend: walnut round the magazine tube, a steel cap at its front
    fr = []
    for z, w, d in [(-0.122, 0.0168, 0.022), (-0.135, 0.0170, 0.023), (-0.300, 0.0160, 0.0215), (-0.410, 0.0150, 0.0200), (-0.426, 0.0146, 0.0195)]:
        fr.append(((0.0, B - 0.012, z), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), w, 0.0105, d, 2.6))
    loft(M, fr, 'walnut', s)
    loft(M, [((0.0, B - 0.012, -0.426), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.0150, 0.0108, 0.0202, 2.8),
             ((0.0, B - 0.012, -0.437), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.0140, 0.0104, 0.0190, 2.8)], 'blued', s)
    _sight_buckhorn(M, -0.212, B + (0.0108 if octagon else 0.0102))
    _sight_front(M, -0.650, B + (0.0094 if octagon else 0.0088))
    return M

def repeater_lever(M, lod):
    """About its pivot (0, 0.012, -0.035): down under the receiver, back to the loop behind the trigger."""
    path = [(0.000, 0.000), (0.020, -0.004), (0.045, -0.006), (0.058, -0.006), (0.066, -0.014), (0.074, -0.030), (0.080, -0.050),
            (0.088, -0.064), (0.102, -0.070), (0.118, -0.066), (0.126, -0.052), (0.124, -0.034), (0.114, -0.020), (0.098, -0.010), (0.082, -0.006)]
    loft(M, side_path([(z, y, 0.0040, 0.0034) for z, y in smooth(path, 4 if lod == 0 else 2)], 3.0), 'blued', 12 if lod == 0 else 6)
    prism_x(M, [(-0.006, -0.004), (0.050, -0.010), (0.052, 0.002), (-0.004, 0.006)], -0.0050, 0.0050, 'blued')   # the lever's head under the receiver
    disc_x(M, 0.0, 0.0, 0.0030, -0.0056, 0.0056, 'blued', 12)
    return M

def long_hammer(M, lod, spur=0.026):
    """A side hammer about its pivot: the revolver's outline scaled to the spur length asked for."""
    k = spur / 0.0268
    prism_x(M, [(z * k, y * k) for z, y in HAMMER], -0.0036, 0.0036, 'casehard')
    disc_x(M, 0.0, 0.0, 0.0028, -0.0042, 0.0042, 'blued', 12)
    return M

def shotgun_body(M, lod):
    s = 28 if lod == 0 else 12
    # action body (bar and standing breech), side locks with their plates and screws, top lever, tangs
    prism_x(M, [(0.040, 0.012), (0.000, 0.010), (-0.040, 0.012), (-0.074, 0.016), (-0.0760, 0.0240), (-0.0760, 0.0280), (-0.070, 0.0300), (-0.004, 0.0300),
                (-0.002, 0.0560), (0.006, 0.0590), (0.030, 0.0560), (0.044, 0.0400), (0.046, 0.0200)], -0.0208, 0.0208, 'casehard')
    for side in (1, -1):
        prism_x(M, [(0.046, 0.022), (0.004, 0.018), (-0.026, 0.020), (-0.032, 0.030), (-0.020, 0.046), (0.010, 0.052), (0.040, 0.048), (0.050, 0.034)],
                min(side * 0.0208, side * 0.0216), max(side * 0.0208, side * 0.0216), 'casehard')
        for z, y in [(0.034, 0.030), (-0.012, 0.028), (0.020, 0.044)]: screw(M, z, y, side * 0.0216, 0.0019, 0.0005, 'blued', side)
    prism_x(M, [(0.012, 0.0610), (0.046, 0.0605), (0.050, 0.0640), (0.040, 0.0650), (0.012, 0.0640)], -0.0040, 0.0150, 'blued')  # top lever
    for k, z in enumerate((0.012, 0.024)):                                                                                   # two triggers
        loft(M, side_path([(z, 0.0110, 0.0017, 0.0021), (z + 0.0015, 0.0040, 0.0016, 0.0020), (z + 0.004, -0.0010, 0.0015, 0.0017), (z + 0.008, -0.0050, 0.0013, 0.0012)], 2.4), 'blued', 10)
    gpath = [(-0.006, 0.0110), (-0.004, 0.003), (0.004, -0.0080), (0.020, -0.0120), (0.036, -0.0080), (0.046, 0.0000), (0.052, 0.0080)]
    loft(M, side_path([(z, y, 0.0048, 0.0021) for z, y in gpath], 3.0), 'blued', 12)                                        # trigger guard
    top, bot = wrist(M, lod); tangs(M, top, bot, 'casehard')
    stock(M, drop=0.06, length=0.35, butt=0.115, plate='blued', crescent=False, lod=lod)
    return M

def shotgun_barrels(M, lod):
    """About the hinge (0, 0.028, -0.075): the breech ends rest against the standing breech 0.072 behind it, the muzzles
    0.605 ahead; ribs, lumps in the bar, the extractor, a bead, the checkered forend and its iron."""
    s = 28 if lod == 0 else 12
    zb = 0.0718
    for x in (-0.0106, 0.0106):
        lathe_z(M, [(0.0, zb), (0.0118, zb), (0.0118, zb - 0.07), (0.0108, zb - 0.10), (0.0098, -0.580), (0.0096, -0.6020), (0.0088, -0.6032), (0.0, -0.6032)], 'blued', x, 0.022, s)
        bore(M, x, 0.022, -0.6032, 0.0090)
    prism_x(M, [(zb - 0.002, 0.0318), (-0.598, 0.0300), (-0.598, 0.0335), (zb - 0.002, 0.0354)], -0.0050, 0.0050, 'blued')        # top rib
    prism_x(M, [(-0.020, 0.0115), (-0.560, 0.0130), (-0.560, 0.0160), (-0.020, 0.0150)], -0.0040, 0.0040, 'blued')               # bottom rib
    prism_x(M, [(zb - 0.004, 0.0060), (0.004, 0.0050), (0.004, 0.0140), (zb - 0.004, 0.0150)], -0.0070, 0.0070, 'blued')          # lumps
    prism_x(M, [(zb + 0.0002, 0.0240), (zb - 0.008, 0.0240), (zb - 0.008, 0.0330), (zb + 0.0002, 0.0330)], -0.0040, 0.0040, 'casehard')  # extractor
    lathe_z(M, [(0.0, -0.594), (0.0022, -0.594), (0.0022, -0.598), (0.0, -0.598)], 'horn', 0.0, 0.0365, 12)                       # bead
    fr = []
    for z, w, d in [(-0.004, 0.0195, 0.014), (-0.060, 0.0205, 0.016), (-0.200, 0.0195, 0.0145), (-0.250, 0.0180, 0.0130), (-0.262, 0.0150, 0.0105)]:
        fr.append(((0.0, 0.0085, z), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), w, 0.007, d, 2.6))
    loft(M, fr, 'checker', s)
    prism_x(M, [(-0.006, -0.0040), (-0.070, -0.0060), (-0.070, -0.0030), (-0.006, 0.0000)], -0.0050, 0.0050, 'casehard')           # forend iron
    return M

def shotgun_hammers(M, lod):
    for x in (-0.0162, 0.0162):
        sub = MB(M.lod); long_hammer(sub, lod, 0.024)
        i0 = M.add_verts([(p[0] + x, p[1], p[2]) for p in sub.v])
        for f, m in zip(sub.f, sub.m): M.face([i0 + k for k in f], m)
    return M

def rifle_body(M, lod):
    s = 28 if lod == 0 else 12
    # rolling-block receiver: flat sides, the two big pins with domed heads, tangs
    prism_x(M, [(0.040, 0.010), (0.000, 0.008), (-0.060, 0.010), (-0.084, 0.016), (-0.0860, 0.0300), (-0.0860, 0.0640), (-0.070, 0.0660),
                (-0.056, 0.0560), (-0.020, 0.0560), (0.010, 0.0620), (0.034, 0.0600), (0.044, 0.0400), (0.046, 0.0180)], -0.0165, 0.0165, 'casehard')
    for side in (1, -1):
        for z in (0.0, -0.040): disc_x(M, z, 0.035, 0.0062, min(side * 0.0165, side * 0.0176), max(side * 0.0165, side * 0.0176), 'casehard', 16)
        screw(M, 0.022, 0.020, side * 0.0165, 0.0018, 0.0005, 'blued', side)
    loft(M, side_path([(0.020, 0.0110, 0.0018, 0.0022), (0.0215, 0.0040, 0.0017, 0.0021), (0.0245, -0.0010, 0.0016, 0.0018), (0.029, -0.0050, 0.0014, 0.0013)], 2.4), 'blued', 10)
    gpath = [(0.000, 0.0100), (0.002, 0.002), (0.010, -0.008), (0.024, -0.011), (0.038, -0.007), (0.046, 0.002), (0.050, 0.009)]
    loft(M, side_path([(z, y, 0.0046, 0.0020) for z, y in gpath], 3.0), 'blued', 12)
    top, bot = wrist(M, lod); tangs(M, top, bot, 'casehard')
    stock(M, drop=0.05, length=0.36, butt=0.11, plate='blued', crescent=True, lod=lod)
    return M

def rifle_front(M, lod):
    s = 28 if lod == 0 else 12
    B = 0.050
    lathe_z(M, [(0.0, -0.080), (0.0128, -0.080), (0.0128, -0.092), (0.0118, -0.096), (0.0090, -0.780), (0.0088, -0.8020), (0.0078, -0.8032), (0.0, -0.8032)], 'blued', 0.0, B, 8, a0=TAU / 16)
    bore(M, 0.0, B, -0.8032, 0.0058)
    fr = []
    for z, w, d in [(-0.088, 0.0165, 0.021), (-0.300, 0.0160, 0.0205), (-0.660, 0.0138, 0.0170), (-0.690, 0.0120, 0.0140), (-0.700, 0.0100, 0.0115)]:
        fr.append(((0.0, B - 0.011, z), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), w, 0.0095, d, 2.6))
    loft(M, fr, 'walnut', s)
    for z in (-0.36, -0.66):
        w = 0.0172 if z > -0.5 else 0.0150
        loft(M, [((0.0, B - 0.006, z), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), w, 0.0135, 0.0245, 3.2),
                 ((0.0, B - 0.006, z - 0.012), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), w, 0.0135, 0.0245, 3.2)], 'brass', 20)
    rod(M, (0.0, B - 0.0300, -0.12), (0.0, B - 0.0280, -0.79), 0.0031, 'blade', 10)
    lathe_z(M, [(0.0, -0.785), (0.0045, -0.785), (0.0045, -0.792), (0.0, -0.792)], 'brass', 0.0, B - 0.0280, 12)            # ramrod head
    # folding ladder rear sight and a blade front sight
    y = B + 0.0105
    prism_x(M, [(-0.165, y - 0.001), (-0.195, y - 0.001), (-0.195, y + 0.003), (-0.165, y + 0.003)], -0.0055, 0.0055, 'blued')
    for sx in (-0.004, 0.004):
        prism_x(M, [(-0.170, y + 0.003), (-0.176, y + 0.003), (-0.200, y + 0.009), (-0.194, y + 0.009)], sx - 0.0008, sx + 0.0008, 'blued')
    prism_x(M, [(-0.186, y + 0.0058), (-0.192, y + 0.0062), (-0.191, y + 0.0090), (-0.185, y + 0.0086)], -0.0048, 0.0048, 'brass')   # the slider
    _sight_front(M, -0.795, B + 0.0088, 0.0064)
    return M

def rifle_block(M, lod):
    """The rolling breech block about its pin (0, 0.035, -0.04): a quarter wheel with the thumb piece on top."""
    pts = [(math.cos(a) * 0.0172, math.sin(a) * 0.0172) for a in [math.radians(t) for t in range(-100, 101, 10)]]
    out = [(0.0, 0.0)] + [(-p[0], p[1]) for p in pts]
    prism_x(M, out, -0.0140, 0.0140, 'casehard')
    prism_x(M, [(0.004, 0.012), (0.012, 0.020), (0.018, 0.026), (0.016, 0.030), (0.008, 0.024), (-0.002, 0.016)], -0.0050, 0.0050, 'casehard')
    prism_x(M, [(0.014, 0.0285), (0.018, 0.0260), (0.0172, 0.0275), (0.0135, 0.0300)], -0.0045, 0.0045, 'checker')
    return M

def rifle_hammer(M, lod):
    disc = [(math.cos(a) * 0.0130, math.sin(a) * 0.0130) for a in [k / 20 * TAU for k in range(20)]]
    prism_x(M, disc, -0.0060, 0.0060, 'casehard')
    long_hammer(M, lod, 0.032)
    return M


# ------------------------------------------------------------------ accessories, knife, bow
def scope(M, lod):
    """A Malcolm telescope on two ring mounts, along -Z from its eyepiece at z = 0 (the game places it)."""
    s = 28 if lod == 0 else 12
    lathe_z(M, [(0.0, 0.035), (0.0118, 0.035), (0.0140, 0.026), (0.0140, 0.012), (0.0105, 0.004), (0.0105, -0.300), (0.0150, -0.322), (0.0162, -0.330),
                (0.0162, -0.346), (0.0, -0.346)], 'blued', 0.0, 0.0, s)
    lathe_z(M, [(0.0, 0.0352), (0.0105, 0.0352), (0.0105, 0.0356), (0.0, 0.0356)], 'bore', 0.0, 0.0, 16)
    lathe_z(M, [(0.0, -0.3462), (0.0145, -0.3462), (0.0145, -0.3466), (0.0, -0.3466)], 'bore', 0.0, 0.0, 16)
    for z in (-0.06, -0.26):
        lathe_z(M, [(0.0, z), (0.0128, z), (0.0128, z - 0.012), (0.0, z - 0.012)], 'blued', 0.0, 0.0, 16)
        prism_x(M, [(z, -0.0128), (z - 0.012, -0.0128), (z - 0.012, -0.0240), (z, -0.0240)], -0.0055, 0.0055, 'blued')
        screw(M, z - 0.006, 0.0, 0.0128, 0.0018, 0.0006, 'brass', 1)
    return M

def peep(M, lod):
    """A tang peep sight: a hinged base and a staff with a disc aperture (stands up from the upper tang)."""
    prism_x(M, [(0.0, 0.0), (0.030, 0.0), (0.030, 0.0030), (0.0, 0.0030)], -0.0045, 0.0045, 'blued')
    prism_x(M, [(0.004, 0.0030), (0.008, 0.0030), (0.008, 0.0300), (0.004, 0.0300)], -0.0020, 0.0020, 'blued')
    lathe_z(M, [(0.0, 0.005), (0.0055, 0.005), (0.0055, 0.007), (0.0, 0.007)], 'blued', 0.0, 0.0330, 16)
    lathe_z(M, [(0.0, 0.0048), (0.0009, 0.0048), (0.0009, 0.0072), (0.0, 0.0072)], 'bore', 0.0, 0.0330, 8)
    return M

def bead(M, lod):
    lathe_z(M, [(0.0, 0.0024), (0.0016, 0.0020), (0.0024, 0.0), (0.0016, -0.0020), (0.0, -0.0024)], 'horn', 0.0, 0.0, 12)
    return M

def knife(M, lod):
    """Skinning knife in the hand: stag handle along +Z from the palm, brass guard, clip-point blade along -Z."""
    s = 20 if lod == 0 else 10
    hd = [(0.055, 0.0105, 0.0125), (0.045, 0.0118, 0.0142), (0.000, 0.0115, 0.0150), (-0.045, 0.0110, 0.0135), (-0.050, 0.0108, 0.0130)]
    loft(M, [((0.0, 0.0, z), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), w, t, t, 2.4) for z, w, t in hd], 'horn', s)
    lathe_z(M, [(0.0, 0.058), (0.0105, 0.058), (0.0110, 0.055), (0.0, 0.055)], 'brass', 0.0, 0.0, s)              # pommel cap
    for z in (0.025, -0.020): disc_x(M, z, 0.0, 0.0022, -0.0118, 0.0118, 'brass', 10)                             # handle pins
    prism_x(M, [(-0.050, -0.0170), (-0.058, -0.0175), (-0.058, 0.0215), (-0.050, 0.0200)], -0.0075, 0.0075, 'brass')  # guard
    # blade: a flat with a ground edge (bevelled in Z) and a clip at the point
    top = [(-0.058, 0.0140), (-0.140, 0.0140), (-0.178, 0.0105), (-0.212, 0.0025)]
    edge = [(-0.212, 0.0025), (-0.190, -0.0080), (-0.140, -0.0145), (-0.058, -0.0140)]
    outline = top + edge[1:]
    prism_x(M, outline, -0.0021, 0.0021, 'blade')
    return M

def bow(M, lod):
    """Held in the LEFT hand: the grip at the origin, limbs along +-Y, arrows along -Z; the string stays in the game."""
    s = 14 if lod == 0 else 8
    for sgn in (1, -1):
        rings = []
        for i in range(15):
            t = i / 14
            y = sgn * (0.05 + t * 0.62); z = 0.02 - 0.07 * math.sin(t * math.pi * 0.8) + 0.09 * t ** 4   # out from the grip, recurving back to the string
            rings.append((y, z, 0.0165 * (1 - t * 0.55), 0.0082 * (1 - t * 0.45)))
        out = []
        for i, (y, z, w, th) in enumerate(rings):
            a, b = rings[max(0, i - 1)], rings[min(len(rings) - 1, i + 1)]
            T = _n((0.0, b[0] - a[0], b[1] - a[1])); Y = _n(_cross(T, (1.0, 0.0, 0.0)))
            out.append(((0.0, y, z), (1.0, 0.0, 0.0), Y, w, th, th, 3.0))
        loft(M, out, 'walnut', s)
        tip = (0.0, sgn * 0.672, 0.073)
        tube(M, [(0.0, sgn * 0.660, 0.068), tip, (0.0, sgn * 0.684, 0.078)], [0.0060, 0.0058, 0.0035], 'horn', 10)
    loft(M, [((0.0, y, 0.016), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), w, d, d, 2.6) for y, w, d in [(-0.080, 0.0160, 0.017), (-0.075, 0.0168, 0.0185),
         (0.0, 0.0178, 0.0205), (0.075, 0.0168, 0.0185), (0.080, 0.0160, 0.017)]], 'leather', s)                   # grip wrap
    prism_x(M, [(0.004, 0.080), (-0.006, 0.080), (-0.008, 0.088), (0.004, 0.090)], -0.0045, 0.0045, 'horn')        # arrow shelf
    return M


# ------------------------------------------------------------------ the pieces
PIECES = {
    'revolver_body': (revolver_body, {'gun': 'revolver', 'role': 'body'}),
    'revolver_front': (lambda M, lod: M, {'gun': 'revolver', 'role': 'front', 'z0': -0.0605}),   # the barrel is in the body (stretched there)
    'revolver_cylinder': (revolver_cylinder, {'gun': 'revolver', 'role': 'part', 'part': 'cylinder', 'pivot': [0.0, R_CY, -0.022]}),
    'revolver_hammer': (revolver_hammer, {'gun': 'revolver', 'role': 'part', 'part': 'hammer', 'pivot': [0.0, 0.078, 0.014]}),
    'repeater_body': (repeater_body, {'gun': 'repeater', 'role': 'body'}),
    'repeater_front': (repeater_front, {'gun': 'repeater', 'role': 'front', 'z0': -0.12}),
    'repeater_front_oct': (lambda M, lod: repeater_front(M, lod, True), {'gun': 'repeater', 'role': 'front', 'z0': -0.12, 'variant': 'octagon'}),
    'repeater_lever': (repeater_lever, {'gun': 'repeater', 'role': 'part', 'part': 'lever', 'pivot': [0.0, 0.012, -0.035]}),
    'repeater_hammer': (long_hammer, {'gun': 'repeater', 'role': 'part', 'part': 'hammer', 'pivot': [0.0, 0.056, 0.030]}),
    'shotgun_body': (shotgun_body, {'gun': 'shotgun', 'role': 'body'}),
    'shotgun_barrels': (shotgun_barrels, {'gun': 'shotgun', 'role': 'part', 'part': 'barrels', 'pivot': [0.0, 0.028, -0.075], 'z0': -0.06}),
    'shotgun_hammers': (shotgun_hammers, {'gun': 'shotgun', 'role': 'part', 'part': 'hammer', 'pivot': [0.0, 0.052, 0.028]}),
    'rifle_body': (rifle_body, {'gun': 'rifle', 'role': 'body'}),
    'rifle_front': (rifle_front, {'gun': 'rifle', 'role': 'front', 'z0': -0.09}),
    'rifle_block': (rifle_block, {'gun': 'rifle', 'role': 'part', 'part': 'block', 'pivot': [0.0, 0.035, -0.040]}),
    'rifle_hammer': (rifle_hammer, {'gun': 'rifle', 'role': 'part', 'part': 'hammer', 'pivot': [0.0, 0.035, 0.000]}),
    'scope': (scope, {'role': 'extra'}),
    'peep': (peep, {'role': 'extra'}),
    'bead': (bead, {'role': 'extra'}),
    'knife_body': (knife, {'gun': 'knife', 'role': 'body'}),
    'bow_body': (bow, {'gun': 'bow', 'role': 'body'}),
}
BEVEL = {0: 0.00045}   # metres, LOD 0 only (sharp machined edges catch a thin highlight)


def _mat(key):
    name = f'gun_{key}'
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = VIEW.get(key, (0.5, 0.5, 0.5, 1)); m.metallic = 1.0 if key in ('blued', 'casehard', 'brass', 'blade') else 0.0
    m.roughness = 0.3
    return m

def to_object(M, name, coll, lod):
    keys = sorted(set(M.m))
    me = bpy.data.meshes.get(name)
    if me: bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    me.from_pydata(M.v, [], M.f)
    for k in keys: me.materials.append(_mat(k))
    me.polygons.foreach_set('material_index', [keys.index(k) for k in M.m])
    me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bw = bm.edges.layers.float.get('bevel_weight_edge') or bm.edges.layers.float.new('bevel_weight_edge')
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        sharp = len(e.link_faces) != 2 or e.calc_face_angle(0.0) > math.radians(35)
        e.smooth = not sharp
        e[bw] = 1.0 if sharp and len(e.link_faces) == 2 else 0.0
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.get(name)
    if ob: bpy.data.objects.remove(ob)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    if lod == 0:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = BEVEL[0]; b.segments = 2; b.limit_method = 'WEIGHT'
        b.harden_normals = True; b.use_clamp_overlap = True
    return ob

def _cutter(C, name, coll, mat):
    me = bpy.data.meshes.get(name)
    if me: bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); me.from_pydata(C.v, [], C.f); me.materials.append(_mat(mat)); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.get(name)
    if ob: bpy.data.objects.remove(ob)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob); ob.hide_viewport = True; ob.hide_render = True
    return ob

def _merge(groups_list):
    """Concatenates mesh_arrays() groups from several objects, by material."""
    by = {}
    for groups in groups_list:
        for g in groups:
            if g['mat'] not in by: by[g['mat']] = {'mat': g['mat'], 'position': [], 'normal': [], 'uv': [], 'index': [], 'n': 0}
            B = by[g['mat']]
            B['position'].append(g['position']); B['normal'].append(g['normal']); B['uv'].append(g['uv'])
            B['index'].append(g['index'] + B['n']); B['n'] += len(g['position'])
    return [{'mat': k, 'position': np.vstack(B['position']), 'normal': np.vstack(B['normal']), 'uv': np.vstack(B['uv']),
             'index': np.concatenate(B['index']).astype(np.uint32)} for k, B in by.items()]

def _build_piece(fn, name, coll, lod):
    M = MB(lod); fn(M, lod)
    obs, groups = [], []
    solids = [(M, [])] + [(S, getattr(S, 'cuts', [])) for S in getattr(M, 'extra', [])]
    for k, (S, cuts) in enumerate(solids):
        if not S.f: continue
        ob = to_object(S, f'gun_{name}_L{lod}' + (f'_s{k}' if k else ''), coll, lod)
        if cuts and lod == 0 and 'bevel' in ob.modifiers:   # edges the cuts make have no weights: bevel by angle instead
            ob.modifiers['bevel'].limit_method = 'ANGLE'; ob.modifiers['bevel'].angle_limit = math.radians(30)
        for j, C in enumerate(cuts):
            co = _cutter(C, f'gun_{name}_L{lod}_s{k}_cut{j}', coll, S.m[0])
            mod = ob.modifiers.new(f'cut{j}', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'; mod.object = co
            try: mod.material_mode = 'TRANSFER'
            except Exception: pass
            if lod == 0 and 'bevel' in ob.modifiers:   # keep the bevel last
                bpy.context.view_layer.objects.active = ob
                ob.modifiers.move(len(ob.modifiers) - 1, len(ob.modifiers) - 2)
        groups.append(mesh_arrays(ob)); obs.append(ob)
    return obs, (_merge(groups) if groups else None)

def build_guns(names=None, export=True, preview=True):
    coll = bpy.data.collections.get('Guns') or bpy.data.collections.new('Guns')
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)
    out, report = {}, {}
    for name, (fn, meta) in PIECES.items():
        if names and name not in names: continue
        lods = []
        for lod in (0, 1):
            obs, groups = _build_piece(fn, name, coll, lod)
            if not groups: break
            lods.append(groups)
            for ob in obs: ob.hide_viewport = lod == 1; ob.hide_render = lod == 1
        if not lods: continue
        out[name] = {'lods': lods, 'meta': meta}
        report[name] = [int(sum(len(g['index']) for g in G) // 3) for G in lods]
    size = write_kit(out, os.path.join(OUT, 'guns.sdk')) if export else 0
    if preview: lay_out(coll)
    return {'pieces': len(out), 'tris': report, 'bytes': size}

def lay_out(coll):
    """Stands the LOD 0 pieces in rows (game Y up becomes Blender Z up, -Z forward becomes +Y), parts at their pivots."""
    root = bpy.data.objects.get('GunPreview') or bpy.data.objects.new('GunPreview', None)
    if root.name not in coll.objects: coll.objects.link(root)
    root.rotation_euler = (math.pi / 2, 0, 0)
    rows = {'revolver': 0.0, 'repeater': 0.35, 'shotgun': 0.70, 'rifle': 1.05, 'knife': 1.40, 'bow': 1.75}
    ex = 0
    for name, (fn, meta) in PIECES.items():
        ob = bpy.data.objects.get(f'gun_{name}_L0')
        if not ob: continue
        for o in bpy.data.objects:
            if o.name.startswith(f'gun_{name}_L0_s') and '_cut' not in o.name:
                o.parent = root; o.location = (0, 0, 0); o['follow'] = ob.name
        ob.parent = root
        if meta.get('role') == 'extra':
            ob.location = (2.3, 0.08 * ex, 0.0); ex += 1; continue
        gx = rows.get(meta.get('gun'), 2.2)
        p = meta.get('pivot', [0, 0, 0])
        ob.location = (gx + p[0], p[1], p[2])
        if meta.get('variant'): ob.location = (gx + 0.15, p[1], p[2])
    return True

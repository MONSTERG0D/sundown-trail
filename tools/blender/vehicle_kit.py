"""
Sundown Trail: the road vehicles, modelled in Blender (Part 24b).

The buggy, the steam runabout and traction engine No. 7 used to be stacked from boxes in code (transport/Wagons.js).
This script models them properly, part by part, and exports assets/vehicles/vehicles.sdk (the building kit's SDK1
format); the game assembles each vehicle from it (src/transport/VehicleKit.js) and keeps the old builders as a fallback.

Frame: the game's vehicle frame (+X forward, +Y up, +Z to the right, origin on the ground between the axles), metres.
Pieces come in three kinds, so the game can move them apart (the suspension, the steering, the engine):
  <vehicle>_body_<variant>   the sprung body (on the springs): panels, seats, dash, boiler, ...
  <vehicle>_gear_<variant>   the unsprung running gear that stays put: axles, reach, axle beds
  <vehicle>_front            the steered front axle (fifth-wheel steering turns the whole axle about the kingpin)
  <vehicle>_<part>           a part that moves: springs (squashed by the suspension), the tiller, the flywheel, the
                             crank, the connecting rod, the crosshead, the governor, the steering wheel
  wheel_<kind>               a wheel about its axle (axis Z, its outer face towards +Z), centred on the origin
Each piece's meta carries what the game needs to put it together (the 'rig': axles, track, seats, mounts, pivots).
Materials are the vehicle kit's keys: paint and gear (tinted by the works' options), black, iron, steel, brass,
leather, canvas, rubber, glass, lampLit, wood, coal. UVs are box-projected in metres.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/vehicle_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_vehicles"]()        # every piece at two LODs, exports assets/vehicles/vehicles.sdk, assembles a preview
"""
import bpy, bmesh, os, math
import numpy as np

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/vehicle_kit.py"))
_bk = {'__name__': 'sd_building_kit', '__file__': os.path.join(_HERE, 'building_kit.py')}
exec(open(_bk['__file__'], encoding='utf-8').read(), _bk)
MB, mesh_arrays, write_kit = _bk['MB'], _bk['mesh_arrays'], _bk['write_kit']
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'vehicles')
TAU = math.tau
PI = math.pi
VIEW = {'paint': (0.04, 0.04, 0.045, 1), 'gear': (0.45, 0.06, 0.04, 1), 'black': (0.03, 0.03, 0.03, 1), 'iron': (0.09, 0.085, 0.08, 1),
        'steel': (0.55, 0.55, 0.56, 1), 'brass': (0.75, 0.55, 0.25, 1), 'leather': (0.2, 0.1, 0.06, 1), 'canvas': (0.7, 0.66, 0.56, 1),
        'rubber': (0.02, 0.02, 0.02, 1), 'glass': (0.1, 0.13, 0.15, 1), 'lampLit': (0.95, 0.85, 0.6, 1), 'wood': (0.4, 0.28, 0.16, 1),
        'coal': (0.02, 0.02, 0.02, 1), 'patent': (0.015, 0.015, 0.017, 1), 'barn': (0.4, 0.12, 0.08, 1), 'barkOak': (0.25, 0.18, 0.12, 1),
        'rope': (0.6, 0.5, 0.35, 1), 'ore': (0.42, 0.29, 0.21, 1), 'hay': (0.75, 0.62, 0.3, 1)}
METAL = {'black', 'iron', 'steel', 'brass'}


# ------------------------------------------------------------------ geometry helpers
def _n(v):
    l = math.sqrt(sum(c * c for c in v)) or 1.0
    return tuple(c / l for c in v)

def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

def _add(a, b, k=1.0):
    return tuple(a[i] + b[i] * k for i in range(3))

def _sub(a, b):
    return tuple(a[i] - b[i] for i in range(3))

def _lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))

def _se(a, n):
    """Superellipse unit point at angle a (n = 2 ellipse, 3-4 rounded box, 8+ nearly square)."""
    ca, sa = math.cos(a), math.sin(a)
    return math.copysign(abs(ca) ** (2.0 / n), ca), math.copysign(abs(sa) ** (2.0 / n), sa)

def S(n, lod, lo=4):
    """Segments for a part at this LOD (half at LOD 1)."""
    return max(lo, int(round(n / (2 if lod else 1))))

def loft(M, rings, mat, segs=16, caps=(True, True)):
    """Rings (c, X, Y, rx, ryUp, ryDown, n[, radial]): a section in the plane of unit axes X and Y about c; rx is the
    half width along X, ryUp / ryDown the half heights along +Y / -Y, n the superellipse exponent."""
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

def frames(pts, up=(0.0, 1.0, 0.0)):
    """Parallel-transported (T, X, Y) frames along a polyline; X starts perpendicular to `up`."""
    out, prevY = [], None
    for i, p in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        T = _n(_sub(b, a))
        if prevY is None:
            u = up if abs(sum(T[k] * up[k] for k in range(3))) < 0.9 else ((1.0, 0.0, 0.0) if abs(T[0]) < 0.9 else (0.0, 0.0, 1.0))
            X = _n(_cross(u, T))
        else:
            X = _n(_cross(prevY, T))
        Y = _n(_cross(T, X)); prevY = Y
        out.append((T, X, Y))
    return out

def tube(M, pts, r, mat, segs=10, n=2.0, caps=(True, True), up=(0.0, 1.0, 0.0), ry=None):
    """A tube along a 3D polyline; r (and ry, for an oval section) may be a list per point."""
    F = frames(pts, up)
    rings = []
    for i, p in enumerate(pts):
        rr = r[i] if isinstance(r, (list, tuple)) else r
        yy = (ry[i] if isinstance(ry, (list, tuple)) else ry) if ry is not None else rr
        rings.append((p, F[i][1], F[i][2], rr, yy, yy, n))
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

def rod(M, p0, p1, r, mat, segs=8):
    tube(M, [p0, p1], r, mat, segs)

def _axis_pt(axis, c, u, w, h):
    """A point at polar offset (u, w) about an axis through c, h along the axis."""
    if axis == 'z': return (c[0] + u, c[1] + w, c[2] + h)
    if axis == 'y': return (c[0] + u, c[1] + h, c[2] + w)
    return (c[0] + h, c[1] + u, c[2] + w)

def lathe(M, prof, mat, axis='z', c=(0.0, 0.0, 0.0), segs=24, a0=0.0, mats=None):
    """Turns an open (r, h) profile about an axis through c (r = 0 closes on the axis; open ends are capped).
    mats: optional material per profile segment."""
    rings, pole = [], {}
    for k, (r, h) in enumerate(prof):
        if r <= 1e-7: pole[k] = M.add_verts([_axis_pt(axis, c, 0, 0, h)]); rings.append(None); continue
        rings.append(M.add_verts([_axis_pt(axis, c, math.cos(a0 + i / segs * TAU) * r, math.sin(a0 + i / segs * TAU) * r, h) for i in range(segs)]))
    for k in range(len(prof) - 1):
        a, b, mk = rings[k], rings[k + 1], (mats[k] if mats else mat)
        if a is not None and b is not None:
            for i in range(segs):
                t = (i + 1) % segs
                M.face([a + i, a + t, b + t, b + i], mk)
        elif a is None and b is not None:
            for i in range(segs): M.face([pole[k], b + (i + 1) % segs, b + i], mk)
        elif a is not None and b is None:
            for i in range(segs): M.face([a + i, a + (i + 1) % segs, pole[k + 1]], mk)
    if rings[0] is not None: M.face([rings[0] + i for i in range(segs)][::-1], mats[0] if mats else mat)
    if rings[-1] is not None: M.face([rings[-1] + i for i in range(segs)], mats[-1] if mats else mat)

def ring(M, prof, mat, axis='z', c=(0.0, 0.0, 0.0), segs=32, a0=0.0, radial=None):
    """Revolves a closed (r, h) profile about an axis through c: a ring (tyres, felloes, bands, flanges)."""
    rings = []
    for (r, h) in prof:
        pts = []
        for i in range(segs):
            a = a0 + i / segs * TAU; k = radial(a) if radial else 1.0
            pts.append(_axis_pt(axis, c, math.cos(a) * r * k, math.sin(a) * r * k, h))
        rings.append(M.add_verts(pts))
    n = len(prof)
    for k in range(n):
        a, b = rings[k], rings[(k + 1) % n]
        for i in range(segs):
            t = (i + 1) % segs
            M.face([a + i, a + t, b + t, b + i], mat)

def rprof(r0, r1, h0, h1, rc=0.0, k=2):
    """A closed rectangular (r, h) profile with rounded corners (for ring())."""
    if rc <= 0: return [(r0, h0), (r1, h0), (r1, h1), (r0, h1)]
    return [(x, y) for (x, y) in rrect((r0 + r1) / 2, (h0 + h1) / 2, r1 - r0, h1 - h0, rc, k)]

def circ(cx, cy, r, n, a0=0.0):
    return [(cx + math.cos(a0 + i / n * TAU) * r, cy + math.sin(a0 + i / n * TAU) * r) for i in range(n)]

def rrect(cx, cy, w, h, rc, k=3):
    """A rounded rectangle outline (counter-clockwise) about (cx, cy), w × h, corner radius rc, k segments a corner."""
    rc = max(1e-5, min(rc, w / 2 - 1e-5, h / 2 - 1e-5)); pts = []
    for (qx, qy, a0) in ((w / 2 - rc, h / 2 - rc, 0), (-(w / 2 - rc), h / 2 - rc, 90), (-(w / 2 - rc), -(h / 2 - rc), 180), (w / 2 - rc, -(h / 2 - rc), 270)):
        for i in range(k + 1):
            a = math.radians(a0 + 90 * i / k)
            pts.append((cx + qx + rc * math.cos(a), cy + qy + rc * math.sin(a)))
    return pts

def obox(M, c, X, Y, Z, hx, hy, hz, mat):
    """An oriented box: centre c, unit axes X, Y, Z, half sizes."""
    P = [tuple(c[i] + X[i] * sx * hx + Y[i] * sy * hy + Z[i] * sz * hz for i in range(3))
         for (sx, sy, sz) in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1))]
    i = M.add_verts(P)
    for q in ((4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)):
        M.face([i + k for k in q], mat)

def bar(M, p0, p1, w, h, mat, up=(0.0, 1.0, 0.0)):
    """A rectangular bar from p0 to p1, w across (perpendicular to `up`), h along `up`."""
    T = _n(_sub(p1, p0)); X = _n(_cross(up, T)); Y = _n(_cross(T, X)); L = math.dist(p0, p1)
    obox(M, _lerp(p0, p1, 0.5), T, Y, X, L / 2, h / 2, w / 2, mat)

class bevelled:
    """with bevelled(M): parts added inside get the thin LOD 0 edge bevel (big panels and castings)."""
    def __init__(s, M): s.M = M
    def __enter__(s): s.b = s.M.bev; s.M.bev = True
    def __exit__(s, *a): s.M.bev = s.b

def rbox(M, cx, cy, cz, w, h, d, rc, mat, k=3, axis='y'):
    """A box with rounded edges round one axis ('y': the vertical edges, 'x' or 'z')."""
    b0 = M.bev; M.bev = True
    rbox_(M, cx, cy, cz, w, h, d, rc, mat, k, axis); M.bev = b0

def rbox_(M, cx, cy, cz, w, h, d, rc, mat, k=3, axis='y'):
    if axis == 'y': M.prism(rrect(cx, cz, w, d, rc, k), cy - h / 2, cy + h / 2, 'y', mat)
    elif axis == 'x': M.prism(rrect(cz, cy, d, h, rc, k), cx - w / 2, cx + w / 2, 'x', mat)
    else: M.prism(rrect(cx, cy, w, h, rc, k), cz - d / 2, cz + d / 2, 'z', mat)

def cushion(M, cx, cy, cz, w, h, d, mat, lod, bulge=0.12):
    """A padded cushion: a soft superellipse block, swelling in the middle."""
    segs = S(16, lod); rings = []
    for k in range(5):
        t = k / 4; x = cx - w / 2 + w * t; edge = math.sin(t * PI) ** 0.35
        rings.append(((x, cy, cz), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), d / 2 * (0.94 + 0.06 * edge), h / 2 * (0.75 + 0.25 * edge) * (1 + bulge * math.sin(t * PI)), h / 2 * 0.9, 3.2))
    loft(M, rings, mat, segs)

def path_x(pts, hz, ht, n=6.0):
    """Loft rings along a path in the side (XY) plane: a strip hz wide (across Z) and ht thick (dashes, toe boards)."""
    P = [(p[0], p[1], 0.0) for p in pts]; out = []
    for i, p in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        T = _n(_sub(b, a)); Y = _n(_cross(T, (0.0, 0.0, 1.0)))
        out.append((p, (0.0, 0.0, 1.0), Y, hz, ht, ht, n))
    return out

def gear_outline(r, teeth, depth, n_per=4):
    """A spur gear outline (x, y) about the origin: `teeth` trapezoid teeth `depth` deep."""
    pts = []
    for t in range(teeth):
        a = t / teeth * TAU; d = TAU / teeth
        for (f, rr) in ((0.0, r - depth), (0.18, r - depth), (0.3, r), (0.55, r), (0.67, r - depth)):
            pts.append((math.cos(a + f * d) * rr, math.sin(a + f * d) * rr))
    return pts

def rivets(M, pts, nrm, r, h, mat, segs=6):
    """Domed rivet heads at points on a surface with normal nrm."""
    for p in pts:
        tube(M, [p, _add(p, nrm, h * 0.6), _add(p, nrm, h)], [r, r * 0.8, r * 0.15], mat, segs, caps=(True, True), up=(0.0, 1.0, 0.0) if abs(nrm[1]) < 0.9 else (1.0, 0.0, 0.0))


# ------------------------------------------------------------------ wheels (axis Z, outer face +Z, centred on the origin)
def carriage_wheel(M, lod, r, spokes, tw=0.04, tt=0.008, fd=0.042, sw=(0.022, 0.016), hub=(0.055, 0.17), dish=0.05,
                   tyre='iron', heavy=False):
    """A light wooden wheel: a turned hub with iron bands, tapered oval spokes set with a little dish, a felloe and an
    iron tyre (or a steel channel holding a solid rubber tyre). Painted parts are 'gear'."""
    M.bev = False
    hr, hl = hub
    rt = 0.0185 if tyre == 'rubber' else 0.0
    r_out = r - (2 * rt * 0.92 + 0.004 if rt else tt)            # the felloe's outside
    rf_in = r_out - fd
    zr = (rf_in - hr) * math.tan(dish)                           # the rim sits outward of the spoke feet
    segR = S(48, lod, 16)
    # tyre
    if rt:
        ring(M, rprof(r_out, r_out + 0.006, zr - tw / 2 - 0.002, zr + tw / 2 + 0.002, 0.002), 'steel', 'z', segs=segR)
        ring(M, [(r - rt + math.cos(a) * rt * 0.95, zr + math.sin(a) * rt) for a in [i / S(10, lod, 6) * TAU for i in range(S(10, lod, 6))]], 'rubber', 'z', segs=segR)
    else:
        ring(M, rprof(r_out, r, zr - tw / 2, zr + tw / 2, 0.0025), 'iron', 'z', segs=segR)
    # felloe (in sections, the joints showing as small gaps would cost too much: one ring with rounded edges)
    ring(M, rprof(rf_in, r_out + 0.0005, zr - tw / 2 + 0.003, zr + tw / 2 - 0.003, 0.006), 'gear', 'z', segs=segR)
    # tyre bolts through the felloe, one between each pair of spokes (heads on the outer face)
    if lod == 0 and not rt:
        for i in range(spokes):
            a = (i + 0.5) / spokes * TAU; rb = (rf_in + r_out) / 2
            p = (math.cos(a) * rb, math.sin(a) * rb, zr + tw / 2 - 0.003)
            tube(M, [p, _add(p, (0, 0, 1), 0.003), _add(p, (0, 0, 1), 0.0045)], [0.0042, 0.0038, 0.001], 'iron', 6)
    # spokes: oval, swelling at the shoulder by the hub, tapering to the felloe
    w0, d0 = sw; w1, d1 = w0 * 0.78, d0 * 0.8
    seg = S(8, lod, 5)
    for i in range(spokes):
        a = i / spokes * TAU; ca, sa = math.cos(a), math.sin(a)
        foot = (ca * hr * 0.92, sa * hr * 0.92, 0.0); head = (ca * (rf_in + fd * 0.4), sa * (rf_in + fd * 0.4), zr + fd * 0.4 * math.tan(dish))
        D = _n(_sub(head, foot)); X = (-sa, ca, 0.0); Y = _n(_cross(D, X))
        rings = []
        for (t, ww, dd) in ((0.0, w0 * 1.15, d0 * 1.1), (0.07, w0 * 1.08, d0 * 1.05), (0.16, w0, d0), (0.6, (w0 + w1) / 2, (d0 + d1) / 2), (1.0, w1, d1)):
            rings.append((_lerp(foot, head, t), X, Y, ww / 2, dd / 2, dd / 2, 2.4))
        loft(M, rings, 'gear', seg)
    # the hub: a turned wooden nave with iron bands each side of the spokes and a cap on the axle nut
    segH = S(24, lod, 10)
    lathe(M, [(0.0, -hl * 0.58), (hr * 0.55, -hl * 0.58), (hr * 0.62, -hl * 0.52), (hr * 0.8, -hl * 0.5)], 'black', 'z', segs=segH)
    lathe(M, [(hr * 0.8, -hl * 0.5), (hr * 0.86, -hl * 0.46), (hr * 0.96, -hl * 0.2), (hr * 1.02, -0.03), (hr * 1.02, 0.03), (hr * 0.97, hl * 0.18),
              (hr * 0.9, hl * 0.3)], 'gear', 'z', segs=segH)
    ring(M, rprof(hr * 0.9, hr * 1.06, -0.045, -0.032, 0.002), 'iron', 'z', segs=segH)    # spoke bands (Sarven flanges)
    ring(M, rprof(hr * 0.9, hr * 1.06, 0.032, 0.045, 0.002), 'iron', 'z', segs=segH)
    lathe(M, [(hr * 0.9, hl * 0.3), (hr * 0.92, hl * 0.33), (hr * 0.74, hl * 0.36), (hr * 0.7, hl * 0.47), (hr * 0.55, hl * 0.52), (0.0, hl * 0.53)],
          'brass' if heavy is False and tyre == 'rubber' else 'black', 'z', segs=segH)

def wire_wheel(M, lod, r, spokes=32, rt=0.034, hub_r=0.032, flange=0.034):
    """A bicycle-built wheel: a clincher rim on a pneumatic tyre, a barrel hub with two flanges and tangent-laced
    steel spokes (the runabout's option)."""
    M.bev = False
    segR = S(48, lod, 16)
    rc = r - rt                       # the tyre's section centre
    rim = rc - rt * 0.78              # the rim's bed
    ring(M, [(rc + math.cos(a) * rt * 1.0, math.sin(a) * rt * 0.92) for a in [i / S(12, lod, 6) * TAU for i in range(S(12, lod, 6))]], 'rubber', 'z', segs=segR)
    ring(M, [(rim - 0.012, -0.016), (rim + 0.004, -0.02), (rim + 0.012, -0.024), (rim + 0.014, -0.02), (rim + 0.003, -0.012), (rim + 0.002, 0.012),
             (rim + 0.014, 0.02), (rim + 0.012, 0.024), (rim + 0.004, 0.02), (rim - 0.012, 0.016)], 'steel', 'z', segs=segR)
    n = spokes if lod == 0 else spokes // 2
    for i in range(n):
        side = 1 if i % 2 else -1
        a = i / n * TAU
        hub_p = (math.cos(a) * flange, math.sin(a) * flange, side * 0.03)
        ar = a + side * 0.5 * (1 if (i // 2) % 2 else -1)       # tangent lacing: each spoke leaves the flange at an angle
        rim_p = (math.cos(ar) * (rim - 0.012), math.sin(ar) * (rim - 0.012), side * 0.004)
        tube(M, [hub_p, rim_p], 0.0019, 'steel', 4 if lod else 5)
        if lod == 0: tube(M, [_lerp(hub_p, rim_p, 0.97), rim_p], 0.0034, 'brass', 6)       # the nipples
    segH = S(20, lod, 10)
    lathe(M, [(0.0, -0.06), (hub_r * 0.6, -0.06), (hub_r * 0.7, -0.045), (flange + 0.006, -0.036), (flange + 0.006, -0.026), (hub_r * 0.75, -0.022),
              (hub_r * 0.7, 0.022), (flange + 0.006, 0.026), (flange + 0.006, 0.036), (hub_r * 0.75, 0.045), (hub_r * 0.62, 0.07), (0.0, 0.074)], 'black', 'z', segs=segH)
    lathe(M, [(hub_r * 0.55, 0.07), (hub_r * 0.62, 0.075), (hub_r * 0.5, 0.09), (0.0, 0.094)], 'brass', 'z', segs=segH)

def artillery_wheel(M, lod, r, spokes=12, rt=0.022):
    """The steam car's wooden 'artillery' wheel: heavy spokes meeting in the hub, a hub flange with bolts, a steel
    channel and a solid rubber tyre."""
    M.bev = False
    segR = S(48, lod, 16)
    r_out = r - 2 * rt * 0.9 - 0.004; rf_in = r_out - 0.05
    ring(M, rprof(r_out, r_out + 0.007, -0.03, 0.03, 0.002), 'steel', 'z', segs=segR)
    ring(M, [(r - rt + math.cos(a) * rt * 0.95, math.sin(a) * rt * 1.05) for a in [i / S(10, lod, 6) * TAU for i in range(S(10, lod, 6))]], 'rubber', 'z', segs=segR)
    ring(M, rprof(rf_in, r_out + 0.0005, -0.026, 0.026, 0.007), 'gear', 'z', segs=segR)
    seg = S(8, lod, 5)
    for i in range(spokes):
        a = i / spokes * TAU; ca, sa = math.cos(a), math.sin(a)
        X = (-sa, ca, 0.0); Y = (0.0, 0.0, 1.0); D = (ca, sa, 0.0)
        rings = []
        for (rr, ww, dd, nn) in ((0.05, 0.034, 0.05, 6.0), (0.09, 0.034, 0.048, 4.0), (0.16, 0.03, 0.04, 2.6), (rf_in + 0.02, 0.024, 0.03, 2.2)):
            rings.append(((ca * rr, sa * rr, 0.0), X, Y, ww / 2, dd / 2, dd / 2, nn))
        loft(M, rings, 'gear', seg)
    segH = S(24, lod, 10)
    lathe(M, [(0.0, -0.09), (0.045, -0.09), (0.05, -0.05), (0.075, -0.03), (0.075, 0.03), (0.05, 0.035)], 'gear', 'z', segs=segH)
    lathe(M, [(0.0, 0.03), (0.095, 0.03), (0.095, 0.04), (0.06, 0.042), (0.05, 0.06)], 'black', 'z', segs=segH)      # the flange plate
    lathe(M, [(0.05, 0.06), (0.048, 0.075), (0.04, 0.095), (0.022, 0.104), (0.0, 0.106)], 'brass', 'z', segs=segH)    # hub cap
    if lod == 0:
        for i in range(6):
            a = (i + 0.5) / 6 * TAU; p = (math.cos(a) * 0.078, math.sin(a) * 0.078, 0.04)
            lathe(M, [(0.0, 0.04), (0.007, 0.04), (0.007, 0.046), (0.004, 0.049), (0.0, 0.05)], 'black', 'z', c=(p[0], p[1], 0.0), segs=6)

def te_wheel(M, lod, r, width, spokes, rows=2, kind='plain', front=False):
    """A traction engine's road wheel: a wide iron rim (a centre rib on the front wheels), flat spokes riveted to it
    in one or two staggered rows, a cast hub; the rear wheels carry the big compensating-gear ring on the inside.
    kind: 'plain', 'strakes' (diagonal grips) or 'rubber' (rubber road bands)."""
    M.bev = False
    segR = S(64, lod, 24)
    t = 0.022; R = r; r = R - 0.04 if kind == 'rubber' else R      # rubber bands: the iron rim sits under them, the tyre keeps the size
    ring(M, rprof(r - t, r, -width / 2, width / 2, 0.004), 'iron', 'z', segs=segR)
    ring(M, rprof(r - t - 0.05, r - t + 0.001, -width / 2, -width / 2 + 0.018, 0.003), 'gear', 'z', segs=segR)     # T-ring flanges
    ring(M, rprof(r - t - 0.05, r - t + 0.001, width / 2 - 0.018, width / 2, 0.003), 'gear', 'z', segs=segR)
    if front and kind != 'rubber':
        ring(M, rprof(r - 0.001, r + 0.028, -0.018, 0.018, 0.006), 'iron', 'z', segs=segR)
    if kind == 'strakes':
        n = 20
        for i in range(n):
            a = i / n * TAU
            for side in (-1, 1):
                p0 = (math.cos(a) * (r + 0.012), math.sin(a) * (r + 0.012), side * width * 0.02)
                a1 = a + side * 0.09
                p1 = (math.cos(a1) * (r + 0.012), math.sin(a1) * (r + 0.012), side * width * 0.48)
                bar(M, p0, p1, 0.03, 0.026, 'iron', up=_n((math.cos((a + a1) / 2), math.sin((a + a1) / 2), 0.0)))
    elif kind == 'rubber':
        n = 24 if lod == 0 else 12
        for i in range(n):
            a0 = i / n * TAU + 0.012; a1 = (i + 1) / n * TAU - 0.012; am = (a0 + a1) / 2
            outline = [(math.cos(a0) * (r - 0.002), math.sin(a0) * (r - 0.002)), (math.cos(am) * (r - 0.002), math.sin(am) * (r - 0.002)),
                       (math.cos(a1) * (r - 0.002), math.sin(a1) * (r - 0.002)), (math.cos(a1) * (R - 0.002), math.sin(a1) * (R - 0.002)),
                       (math.cos(am) * R, math.sin(am) * R), (math.cos(a0) * (R - 0.002), math.sin(a0) * (R - 0.002))]
            M.prism(outline, -width / 2 + 0.03, width / 2 - 0.03, 'z', 'rubber')
    # tread rivets (two rows) where the spokes are fastened (under rubber bands they don't show)
    if lod == 0 and kind != 'rubber':
        for k in range(spokes * rows):
            a = (k + 0.5 * (k % rows)) / (spokes * rows) * TAU
            for zz in ((-width * 0.25, width * 0.25) if rows == 2 else (0.0,)):
                if front and abs(zz) < 0.03: continue
                p = (math.cos(a) * r, math.sin(a) * r, zz)
                rivets(M, [p], (math.cos(a), math.sin(a), 0.0), 0.012, 0.008, 'iron', 6)
    # spokes: flat bars, in two staggered rows on the rear wheels
    hub_r, hub_l = (0.17, 0.5) if not front else (0.11, 0.3)
    for row in range(rows):
        zz = 0.0 if rows == 1 else (-width * 0.22 if row == 0 else width * 0.22)
        for i in range(spokes):
            a = (i + 0.5 * row) / spokes * TAU
            ca, sa = math.cos(a), math.sin(a)
            p0 = (ca * hub_r * 0.9, sa * hub_r * 0.9, zz * 0.4); p1 = (ca * (r - t - 0.01), sa * (r - t - 0.01), zz)
            bar(M, p0, p1, 0.07 if not front else 0.055, 0.026 if not front else 0.022, 'gear', up=(-sa, ca, 0.0))   # flat spokes, edge-on from the side
    segH = S(28, lod, 12)
    # the cast boss: a plain drum with a flange each side where the spokes are cast in, the axle box and nut outside
    lathe(M, [(0.0, -hub_l / 2), (hub_r * 0.75, -hub_l / 2), (hub_r * 0.82, -hub_l / 2 + 0.02), (hub_r * 0.86, -hub_l * 0.3), (hub_r * 1.12, -hub_l * 0.28),
              (hub_r * 1.12, -hub_l * 0.2), (hub_r * 0.9, -hub_l * 0.18), (hub_r * 0.9, hub_l * 0.18), (hub_r * 1.12, hub_l * 0.2), (hub_r * 1.12, hub_l * 0.28),
              (hub_r * 0.86, hub_l * 0.3), (hub_r * 0.8, hub_l / 2)], 'gear', 'z', segs=segH)
    lathe(M, [(hub_r * 0.8, hub_l / 2), (hub_r * 0.62, hub_l / 2 + 0.01), (hub_r * 0.6, hub_l / 2 + 0.05), (hub_r * 0.5, hub_l / 2 + 0.07), (0.0, hub_l / 2 + 0.075)],
          'brass' if front else 'black', 'z', segs=6 if not front else segH)   # a hexagon axle nut on the drivers
    if not front:   # the compensating-gear ring bolted to the inner spokes
        teeth = 44 if lod == 0 else 22
        M.prism(gear_outline(r * 0.56, teeth, 0.03), -width / 2 - 0.09, -width / 2 - 0.04, 'z', 'iron')
        ring(M, rprof(r * 0.36, r * 0.5, -width / 2 - 0.085, -width / 2 - 0.045, 0.004), 'iron', 'z', segs=segH)
        for i in range(6):
            a = i / 6 * TAU
            bar(M, (math.cos(a) * hub_r, math.sin(a) * hub_r, -width / 2 - 0.065), (math.cos(a) * r * 0.37, math.sin(a) * r * 0.37, -width / 2 - 0.065), 0.04, 0.05, 'iron',
                up=(-math.sin(a), math.cos(a), 0.0))


def W(fn, **kw):
    return lambda M, lod: fn(M, lod, **kw)

WHEELS = {
    # the buggy (Nyberg): front and rear, steel tyres, rubber tyres in a channel, heavy hickory
    'wheel_buggy_f': (W(carriage_wheel, r=0.46, spokes=14), {'role': 'wheel', 'r': 0.46}),
    'wheel_buggy_r': (W(carriage_wheel, r=0.52, spokes=16), {'role': 'wheel', 'r': 0.52}),
    'wheel_buggy_f_rubber': (W(carriage_wheel, r=0.46, spokes=14, tyre='rubber'), {'role': 'wheel', 'r': 0.46}),
    'wheel_buggy_r_rubber': (W(carriage_wheel, r=0.52, spokes=16, tyre='rubber'), {'role': 'wheel', 'r': 0.52}),
    'wheel_buggy_f_heavy': (W(carriage_wheel, r=0.49, spokes=14, tw=0.052, tt=0.01, fd=0.055, sw=(0.03, 0.024), hub=(0.07, 0.2), heavy=True), {'role': 'wheel', 'r': 0.49}),
    'wheel_buggy_r_heavy': (W(carriage_wheel, r=0.55, spokes=16, tw=0.052, tt=0.01, fd=0.055, sw=(0.03, 0.024), hub=(0.07, 0.2), heavy=True), {'role': 'wheel', 'r': 0.55}),
    # the steam runabout (Doyle): artillery wheels with solid tyres, or wire wheels with pneumatics
    'wheel_car_wood': (W(artillery_wheel, r=0.42), {'role': 'wheel', 'r': 0.42}),
    'wheel_car_wire': (W(wire_wheel, r=0.40), {'role': 'wheel', 'r': 0.40}),
    # No. 7
    'wheel_te_front': (W(te_wheel, r=0.58, width=0.22, spokes=10, rows=1, front=True), {'role': 'wheel', 'r': 0.58}),
    'wheel_te_front_rubber': (W(te_wheel, r=0.58, width=0.22, spokes=10, rows=1, front=True, kind='rubber'), {'role': 'wheel', 'r': 0.58}),
    'wheel_te_rear': (W(te_wheel, r=0.95, width=0.42, spokes=12, rows=2), {'role': 'wheel', 'r': 0.95}),
    'wheel_te_rear_strakes': (W(te_wheel, r=0.95, width=0.42, spokes=12, rows=2, kind='strakes'), {'role': 'wheel', 'r': 0.95}),
    'wheel_te_rear_rubber': (W(te_wheel, r=0.95, width=0.42, spokes=12, rows=2, kind='rubber'), {'role': 'wheel', 'r': 0.95}),
}
PIECES = dict(WHEELS)
BEVEL = 0.0035   # metres, LOD 0 only: a thin highlight on the sharp edges of panels and castings


# ------------------------------------------------------------------ shared running gear
def loop_tube(M, pts, r, mat, segs=8, up=(0.0, 1.0, 0.0), ry=None, n=2.0):
    """A tube round a closed planar loop (mouldings, beads, rails); X is up × T at every point."""
    m = len(pts); idx = []
    for i, p in enumerate(pts):
        T = _n(_sub(pts[(i + 1) % m], pts[(i - 1) % m])); X = _n(_cross(up, T)); Y = _n(_cross(T, X))
        yy = ry if ry is not None else r; ring_ = []
        for s in range(segs):
            a = s / segs * TAU; fx, fy = _se(a, n)
            ring_.append(tuple(p[k] + X[k] * r * fx + Y[k] * yy * fy for k in range(3)))
        idx.append(M.add_verts(ring_))
    for i in range(m):
        a, b = idx[i], idx[(i + 1) % m]
        for s in range(segs):
            t = (s + 1) % segs
            M.face([a + s, a + t, b + t, b + s], mat)

def elliptic_spring(M, lod, span, h, leaves=4, width=0.045, thick=0.0065, mat='gear', along='z'):
    """A full-elliptic spring: two leaf stacks meeting at bolted eyes, its bottom on y = 0, centred on the origin.
    along 'z' lies across the vehicle (the buggy's), 'x' fore and aft (the runabout's, one by each wheel)."""
    bev = M.bev; M.bev = False
    n = S(16, lod, 8)
    hh = (h - (2 * leaves - 1) * thick) / 2; ym = hh + (leaves - 0.5) * thick
    P = (lambda u, y: (0.0, y, u)) if along == 'z' else (lambda u, y: (u, y, 0.0))
    up = (1.0, 0.0, 0.0) if along == 'z' else (0.0, 0.0, 1.0)
    for sign in (-1, 1):
        for k in range(leaves):
            half = span / 2 * (1.0 - 0.19 * k)
            pts = []
            for i in range(n + 1):
                u = -half + 2 * half * i / n; t = u / (span / 2)
                pts.append(P(u, ym + sign * hh * (1 - t * t) + sign * k * thick * 0.98))
            tube(M, pts, thick / 2, mat, 8, n=8.0, up=up, ry=width / 2)
        # the centre clip round the stack (iron), with a pad on it
        yc = ym + sign * (hh + (leaves - 1) * thick / 2)
        cw, ch, cd = (0.032, leaves * thick + 0.012, width + 0.012)
        if along == 'z': M.bx(0.0, yc, 0.0, cd, ch, cw, 'iron')
        else: M.bx(0.0, yc, 0.0, cw, ch, cd, 'iron')
    for s in (-1, 1):   # the eyes, bolted together at the ends
        c = P(s * span / 2, ym)
        if along == 'z': lathe(M, [(0.0, -width / 2 - 0.009), (0.011, -width / 2 - 0.009), (0.011, width / 2 + 0.009), (0.0, width / 2 + 0.009)], 'black', 'x', c=c, segs=S(10, lod, 6))
        else: lathe(M, [(0.0, -width / 2 - 0.009), (0.011, -width / 2 - 0.009), (0.011, width / 2 + 0.009), (0.0, width / 2 + 0.009)], 'black', 'z', c=c, segs=S(10, lod, 6))
    M.bev = bev

def axle(M, lod, x, y, ends, r=0.02, bed=None, mat='gear'):
    """An iron axle across the vehicle at (x, y) between the hubs (±ends), with a painted wooden bed on top
    (bed = (width, height, half length)) and clips."""
    lathe(M, [(0.0, -ends), (r * 1.3, -ends), (r * 1.3, -ends + 0.025), (r, -ends + 0.035), (r, ends - 0.035), (r * 1.3, ends - 0.025), (r * 1.3, ends), (0.0, ends)],
          'iron', 'z', c=(x, y, 0.0), segs=S(12, lod, 8))
    if bed:
        w, hb, half = bed; y0 = y + r * 0.6
        M.prism([(-half, y0), (half, y0), (half, y0 + hb * 0.55), (half - 0.14, y0 + hb), (-half + 0.14, y0 + hb), (-half, y0 + hb * 0.55)], x - w / 2, x + w / 2, 'x', mat)
        for z in (-half + 0.08, half - 0.08, -0.12, 0.12):   # clips round axle and bed
            M.prism([(z - 0.008, y - r * 1.1), (z + 0.008, y - r * 1.1), (z + 0.008, y0 + hb * (0.55 if abs(z) > 0.2 else 1.0) + 0.004),
                     (z - 0.008, y0 + hb * (0.55 if abs(z) > 0.2 else 1.0) + 0.004)], x - w / 2 - 0.004, x + w / 2 + 0.004, 'x', 'iron')
        return y0 + hb
    return y + r


# ------------------------------------------------------------------ the buggy (Nyberg's carriage works)
# Each body: length L, body width W (the seat flares wider, Ws), side height BH, centre bx, floor by (standard wheels),
# axles fx / rx, track tz, seat centres. Heavy wheels lift everything 3 cm (the game adds it).
BUGGY = {
    'pianobox': dict(L=1.62, W=0.66, Ws=0.86, BH=0.3, bx=0.08, by=0.88, fx=0.8, rx=-0.76, seats=[-0.27]),
    'runabout': dict(L=1.22, W=0.6, Ws=0.82, BH=0.22, bx=0.07, by=0.88, fx=0.72, rx=-0.7, seats=[-0.11]),
    'surrey': dict(L=2.35, W=0.7, Ws=0.88, BH=0.3, bx=0.09, by=0.88, fx=1.08, rx=-1.02, seats=[0.51, -0.53]),
}
B_TZ, B_RF, B_RR = 0.72, 0.46, 0.52
SPRING_H = 0.25
FRONT_BED = (0.075, 0.06, 0.6)   # width, height, half length (the front axle bed)
REAR_BED = (0.075, 0.06, 0.62)

def _bed_top(r, bed):
    return r + 0.02 * 0.6 + bed[1]

def hollow_box(M, lod, cx, y0, y1, L, W, t, rc, mat, cz=0.0):
    """An open-topped box with rounded corners: walls t thick and a floor (the buggy body)."""
    k = 3 if lod == 0 else 2; b0 = M.bev; M.bev = True
    out = rrect(cx, cz, L, W, rc, k); inn = rrect(cx, cz, L - 2 * t, W - 2 * t, max(0.004, rc - t), k)
    n = len(out)
    o0 = M.add_verts([(p[0], y0, p[1]) for p in out]); o1 = M.add_verts([(p[0], y1, p[1]) for p in out])
    i1 = M.add_verts([(p[0], y1, p[1]) for p in inn]); i0 = M.add_verts([(p[0], y0 + t, p[1]) for p in inn])
    for j in range(n):
        q = (j + 1) % n
        M.face([o0 + j, o0 + q, o1 + q, o1 + j], mat)      # outside
        M.face([o1 + j, o1 + q, i1 + q, i1 + j], mat)      # the top edge
        M.face([i1 + j, i1 + q, i0 + q, i0 + j], mat)      # inside
    M.face([o0 + j for j in range(n)][::-1], mat)          # bottom
    M.face([i0 + j for j in range(n)], mat)                # floor
    M.bev = b0

def panel_bead(M, lod, x0, x1, y0, y1, z, rc=0.03, r=0.0055, mat='paint'):
    """A raised moulding round a panel on a side at z (beads frame the body panels)."""
    pts = [(p[0], p[1], z) for p in rrect((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, rc, 3 if lod == 0 else 2)]
    loop_tube(M, pts, r, mat, S(6, lod, 4), up=(0.0, 0.0, 1.0))

def seat(M, lod, sx, ybase, W, Ws, back=0.36, wings=True, spindles=False, lean=0.16, riser=True):
    """A carriage seat on a riser at the top of the body (ybase): the riser flaring from the body width W to the seat
    width Ws, a leather cushion, a padded back of rolls on a panel, seat wings with padded arms.
    Returns the cushion's top."""
    rh = 0.12 if riser else 0.0; y1 = ybase + rh
    if not riser: pass
    elif spindles:   # the light runabout: an open stick seat (rails and turned spindles)
        for (yy, hw) in ((ybase + 0.012, W / 2), (y1 - 0.012, Ws / 2)):
            loop_tube(M, [(p[0], yy, p[1]) for p in rrect(sx, 0.0, 0.62, hw * 2, 0.05, 2)], 0.012, 'paint', S(6, lod, 4))
        for i in range(8):
            for s in (-1, 1):
                x = sx - 0.27 + i * 0.54 / 7
                lathe(M, [(0.006, ybase + 0.01), (0.009, ybase + 0.04), (0.006, ybase + 0.07), (0.009, y1 - 0.02), (0.006, y1 - 0.01)], 'paint', 'y',
                      c=(x, 0.0, s * (W / 2 + (Ws - W) / 2 * 0.5)), segs=6)
        M.bx(sx, y1 - 0.012, 0.0, 0.62, 0.02, Ws - 0.02, 'paint')
    else:
        segs = S(20, lod, 12); rings = []
        for (yy, hw, hx) in ((ybase - 0.002, W / 2 - 0.01, 0.3), (y1, Ws / 2, 0.315)):
            rings.append(((sx, yy, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), hx, hw, hw, 14.0))
        loft(M, rings, 'paint', segs)
        loop_tube(M, [(p[0], ybase + 0.008, p[1]) for p in rrect(sx, 0.0, 0.61, W - 0.01, 0.03, 3 if lod == 0 else 2)], 0.008, 'paint', S(6, lod, 4))
        loop_tube(M, [(p[0], y1, p[1]) for p in rrect(sx, 0.0, 0.63, Ws + 0.012, 0.035, 3 if lod == 0 else 2)], 0.008, 'gear', S(6, lod, 4))   # the seat bead
    cushion(M, sx + 0.02, y1 + 0.05, 0.0, 0.58, 0.1, Ws - 0.06, 'leather', lod)
    top = y1 + 0.1
    # the back: a panel leaning back, padded with vertical rolls and a roll along the top
    bx0 = sx - 0.29; T = (-math.sin(lean), math.cos(lean), 0.0)
    base = (bx0, y1 + 0.02, 0.0)
    obox(M, _add(base, T, back / 2 + 0.01), (math.cos(lean), math.sin(lean), 0.0), T, (0.0, 0.0, 1.0), 0.012, back / 2 + 0.03, Ws / 2 - 0.01, 'paint')
    nr = 7 if lod == 0 else 5
    for i in range(nr):
        z = -(Ws / 2 - 0.07) + i * (Ws - 0.14) / (nr - 1)
        p0 = _add(_add(base, (0.034, 0.0, z)), T, 0.05); p1 = _add(_add(base, (0.034, 0.0, z)), T, back - 0.02)
        tube(M, [_add(p0, T, -0.02), p0, _lerp(p0, p1, 0.5), p1, _add(p1, T, 0.02)], [0.012, 0.03, 0.034, 0.03, 0.012], 'leather', S(10, lod, 6), up=(1.0, 0.0, 0.0))
    pt = _add(_add(base, (0.03, 0.0, 0.0)), T, back + 0.02)
    tube(M, [(pt[0], pt[1], -Ws / 2 + 0.02), (pt[0], pt[1], 0.0), (pt[0], pt[1], Ws / 2 - 0.02)], 0.03, 'leather', S(10, lod, 6), up=(1.0, 0.0, 0.0))
    if wings:   # seat wings: a curved side panel each side, a padded arm along its top
        for s in (-1, 1):
            z = s * (Ws / 2 - 0.006)
            prof = smooth([(sx + 0.24, y1 + 0.0), (sx + 0.17, y1 + 0.12), (sx + 0.02, y1 + 0.2), (sx - 0.2, y1 + 0.24), (bx0 - 0.02, y1 + 0.26)], 3)
            outline = [(x, y) for (x, y) in prof] + [(bx0 - 0.02, y1 - 0.005), (sx + 0.24, y1 - 0.005)]
            M.prism([(p[0], p[1]) for p in outline], z - 0.009, z + 0.009, 'z', 'paint')
            tube(M, [(x, y + 0.012, z) for (x, y) in prof], 0.017, 'leather', S(8, lod, 5), up=(0.0, 0.0, 1.0))
    return top

def body_buggy(M, lod, kind):
    B = BUGGY[kind]; L, W, Ws, BH, bx, by, fx, rx = B['L'], B['W'], B['Ws'], B['BH'], B['bx'], B['by'], B['fx'], B['rx']
    x0, x1, y1 = bx - L / 2, bx + L / 2, by + BH
    hollow_box(M, lod, bx, by, y1, L, W, 0.018, 0.035, 'paint')
    # mouldings: a bead in the gear colour round the top edge, a lower sill, framed panels on the sides and ends
    loop_tube(M, [(p[0], y1, p[1]) for p in rrect(bx, 0.0, L + 0.008, W + 0.008, 0.039, 3 if lod == 0 else 2)], 0.011, 'gear', S(8, lod, 6))
    loop_tube(M, [(p[0], by + 0.012, p[1]) for p in rrect(bx, 0.0, L + 0.01, W + 0.01, 0.04, 3 if lod == 0 else 2)], 0.012, 'paint', S(6, lod, 4), n=6.0)
    if lod == 0:
        if kind == 'surrey':
            for (a, b) in ((x0 + 0.06, bx - 0.08), (bx + 0.08, x1 - 0.06)):
                for s in (-1, 1): panel_bead(M, lod, a, b, by + 0.06, y1 - 0.06, s * (W / 2 + 0.002))
        else:
            for s in (-1, 1): panel_bead(M, lod, x0 + 0.06, x1 - 0.06, by + 0.06, y1 - 0.06, s * (W / 2 + 0.002))
        for s in (-1, 1):
            pts = [(s * (L / 2 + 0.002) + bx, p[1], p[0]) for p in rrect(0.0, (by + y1) / 2, W - 0.12, BH - 0.12, 0.03, 3)]
            loop_tube(M, pts, 0.0055, 'paint', 4, up=(1.0, 0.0, 0.0))
    # under the body: the rear spring bar, the fifth-wheel bed, the head block and both halves of the fifth wheel
    M.bx(rx, by - 0.02, 0.0, 0.08, 0.04, 0.5, 'gear')
    M.bx(fx, by - 0.012, 0.0, 0.1, 0.024, W - 0.04, 'gear')
    ring(M, rprof(0.15, 0.185, by - 0.04, by - 0.026, 0.004), 'iron', 'y', c=(fx, 0.0, 0.0), segs=S(32, lod, 12))
    ring(M, rprof(0.15, 0.185, by - 0.055, by - 0.041, 0.004), 'iron', 'y', c=(fx, 0.0, 0.0), segs=S(32, lod, 12))
    rbox(M, fx, by - 0.07, 0.0, 0.12, 0.03, 0.5, 0.012, 'gear', axis='y')
    lathe(M, [(0.0, by - 0.1), (0.014, by - 0.1), (0.014, by + 0.004), (0.0, by + 0.004)], 'black', 'y', c=(fx, 0.0, 0.0), segs=8)   # king bolt
    for s in (-1, 1):   # body loops: iron stays from the fifth-wheel bed to the body sides
        tube(M, [(fx, by - 0.02, s * (W / 2 - 0.05)), (fx - 0.08, by - 0.015, s * (W / 2 - 0.01)), (fx - 0.2, by + 0.02, s * (W / 2 + 0.008))], 0.007, 'iron', 6)
    # the foot well: a sloping toe board, a floor mat; the dash in a curved iron frame
    tb0, tb1 = (x1 - 0.3, by + 0.03), (x1 - 0.03, y1 - 0.04)
    obox(M, _lerp((tb0[0], tb0[1], 0.0), (tb1[0], tb1[1], 0.0), 0.5), _n((tb1[0] - tb0[0], tb1[1] - tb0[1], 0.0)), _n((-(tb1[1] - tb0[1]), tb1[0] - tb0[0], 0.0)),
         (0.0, 0.0, 1.0), math.dist(tb0, tb1) / 2, 0.01, W / 2 - 0.02, 'paint')
    M.bx(B['seats'][0] + 0.45 if kind != 'surrey' else bx, by + 0.032, 0.0, 0.5 if kind != 'surrey' else L - 0.3, 0.006, W - 0.06, 'leather')
    xd = x1 + 0.005
    dash = smooth([(xd, y1 - 0.06), (xd + 0.004, y1 + 0.1), (xd + 0.03, y1 + 0.28), (xd + 0.1, y1 + 0.4), (xd + 0.17, y1 + 0.44)], 4)
    loft(M, path_x(dash, W / 2 + 0.005, 0.005, 8.0), 'patent', 8)
    for s in (-1, 1):
        tube(M, [(x, y, s * (W / 2 + 0.012)) for (x, y) in dash], 0.008, 'black', 6, up=(0.0, 0.0, 1.0))
    tube(M, [(dash[-1][0], dash[-1][1] + 0.006, -W / 2 - 0.012), (dash[-1][0], dash[-1][1] + 0.006, W / 2 + 0.012)], 0.008, 'black', 6)
    for s in (-1, 1):
        tube(M, [(xd - 0.03, y1 - 0.02, s * (W / 2 - 0.05)), (xd + 0.02, y1 + 0.12, s * (W / 2 - 0.05)), (dash[8][0] - 0.005, dash[8][1], s * (W / 2 - 0.05))], 0.006, 'black', 5)
    # seats
    tops = [seat(M, lod, sx, y1, W, Ws, back=0.36 if (kind != 'surrey' or i == 1) else 0.3, spindles=(kind == 'runabout'), wings=(kind != 'runabout'))
            for i, sx in enumerate(B['seats'])]
    # iron steps, one ahead of each seat, each side
    for sx in B['seats']:
        for s in (-1, 1):
            xs = sx + 0.36
            tube(M, [(xs, by + 0.02, s * (W / 2 - 0.04)), (xs, by - 0.04, s * (W / 2 + 0.03)), (xs + 0.02, by - 0.2, s * (W / 2 + 0.1)), (xs + 0.03, by - 0.26, s * (W / 2 + 0.12))],
                 0.009, 'iron', 6)
            rbox(M, xs + 0.03, by - 0.268, s * (W / 2 + 0.14), 0.13, 0.012, 0.1, 0.03, 'iron', axis='y')
    # a whip socket by the driver's right hand, the whip in it
    wx, wz = xd - 0.06, W / 2 - 0.06
    lathe(M, [(0.0, y1 - 0.12), (0.012, y1 - 0.12), (0.014, y1 + 0.1), (0.018, y1 + 0.12), (0.0, y1 + 0.12)], 'black', 'y', c=(wx, 0.0, wz), segs=8)
    whip = smooth([(wx, y1 + 0.1, wz), (wx - 0.03, y1 + 0.6, wz + 0.01), (wx - 0.12, y1 + 1.05, wz + 0.03), (wx - 0.3, y1 + 1.35, wz + 0.06)], 4)
    tube(M, whip, [0.009 - 0.0075 * i / (len(whip) - 1) for i in range(len(whip))], 'leather', 5)
    return tops

def buggy_gear(M, lod, kind):
    """Unsprung: the rear axle on its bed, the reach forward to the king bolt, the reach braces."""
    B = BUGGY[kind]; fx, rx = B['fx'], B['rx']
    top = axle(M, lod, rx, B_RR, B_TZ - 0.1, 0.021, REAR_BED)
    yr = B_RR + 0.05
    M.bx((rx + fx - 0.14) / 2, yr, 0.0, fx - rx - 0.14, 0.045, 0.05, 'gear')               # the reach
    tube(M, [(fx - 0.16, yr, 0.0), (fx - 0.08, yr + 0.03, 0.0), (fx - 0.03, B['by'] - 0.09, 0.0)], 0.012, 'iron', 6)   # reach iron up to the king bolt
    for s in (-1, 1):                                                                       # braces from the axle to the reach
        tube(M, [(rx + 0.02, B_RR + 0.01, s * 0.52), (rx + 0.4, yr - 0.005, s * 0.22), (rx + 0.85, yr, s * 0.03)], 0.008, 'iron', 6)
    return top

def buggy_front(M, lod):
    """The steered front axle (origin at the king bolt): axle, bed, shaft couplings."""
    top = axle(M, lod, 0.0, B_RF, B_TZ - 0.1, 0.02, FRONT_BED)
    for s in (-1, 1):   # shaft couplings: forged clips standing forward of the axle
        tube(M, [(0.0, B_RF - 0.01, s * 0.36), (0.05, B_RF + 0.01, s * 0.36), (0.07, B_RF + 0.05, s * 0.36)], 0.01, 'iron', 6)
        lathe(M, [(0.0, -0.03), (0.011, -0.03), (0.011, 0.03), (0.0, 0.03)], 'black', 'z', c=(0.07, B_RF + 0.055, s * 0.36), segs=8)
    return top

def buggy_shafts(M, lod):
    """Shafts, crossbar and singletree in the king bolt's frame (they swing with the axle), the tugs, backband and
    traces running up to the horse's harness."""
    for s in (-1, 1):
        pts = smooth([(0.1, 0.6, s * 0.36), (0.9, 0.8, s * 0.39), (1.7, 1.04, s * 0.42), (2.6, 1.12, s * 0.42), (3.05, 1.08, s * 0.39)], 4)
        n = len(pts)
        tube(M, pts, [0.025 - 0.008 * i / (n - 1) for i in range(n)], 'gear', S(10, lod, 6), ry=[0.029 - 0.01 * i / (n - 1) for i in range(n)])
        tip = pts[-1]; d = _n(_sub(pts[-1], pts[-2]))
        tube(M, [_add(tip, d, -0.05), tip, _add(tip, d, 0.025)], [0.019, 0.019, 0.006], 'iron', 8)   # tip ferrule
        tube(M, [(0.07, 0.535, s * 0.36), (0.1, 0.6, s * 0.36), (0.18, 0.635, s * 0.365)], 0.013, 'iron', 6)  # the shaft eye on its coupling
        M.bx(2.05, 1.12, s * 0.42, 0.1, 0.12, 0.05, 'leather')                                   # tug loops
        tube(M, smooth([(2.05, 1.16, s * 0.44), (2.05, 1.45, s * 0.36), (2.05, 1.6, 0.0)], 3), 0.006, 'leather', 6, ry=0.032, up=(1.0, 0.0, 0.0))  # backband
        tr = smooth([(0.52, 0.69, s * 0.33), (1.3, 0.92, s * 0.32), (2.2, 1.16, s * 0.27), (2.75, 1.28, s * 0.24)], 3)
        tube(M, tr, 0.004, 'leather', 6, ry=0.016, up=(0.0, 0.0, 1.0))                            # traces up to the hames
    tube(M, smooth([(0.32, 0.65, -0.37), (0.32, 0.69, 0.0), (0.32, 0.65, 0.37)], 3), 0.019, 'gear', S(8, lod, 6))   # crossbar
    lathe(M, [(0.0, -0.33), (0.012, -0.33), (0.016, -0.3), (0.022, -0.12), (0.024, 0.0), (0.022, 0.12), (0.016, 0.3), (0.012, 0.33), (0.0, 0.33)],
          'gear', 'z', c=(0.52, 0.69, 0.0), segs=S(10, lod, 6))                                   # singletree
    for s in (-1, 1):
        ring(M, rprof(0.0, 0.017, s * 0.31 - 0.015, s * 0.31 + 0.015, 0.003), 'iron', 'z', c=(0.52, 0.69, 0.0), segs=8)
    tube(M, [(0.32, 0.69, 0.0), (0.42, 0.7, 0.0), (0.52, 0.69, 0.0)], 0.007, 'iron', 6)            # the clip holding it

def buggy_hood(M, lod, kind, B=None):
    """A folding leather top over the (rear) seat: bows, the leather over them, quarters down the sides at the back,
    the back curtain with a little window, and jointed top props. B: the body's measurements (BUGGY[kind])."""
    B = B or BUGGY[kind]; Ws = B['Ws']; sx = B['seats'][-1]; y0 = B['by'] + B['BH'] + 0.12 + 0.1   # the cushion's top
    hw = Ws / 2 + 0.02; H = 0.92
    def U(m):   # the bow's shape (z, y) from the left foot over the top to the right foot
        pts = []
        for i in range(m + 1):
            t = i / m; a = PI * (1 - t)
            pts.append((math.cos(a) * hw, y0 + 0.08 + (H - 0.08) * (abs(math.sin(a)) ** 0.45)))
        return pts
    m = S(18, lod, 10); Up = U(m)
    stations = [(sx - 0.42, 0.1), (sx - 0.22, 0.04), (sx + 0.02, -0.06), (sx + 0.24, -0.16)]   # (x at the foot, lean: x per metre of height)
    def at(k, z, y, off=0.0):
        x0, lean = stations[k]; return (x0 + lean * (y - y0) + off, y, z)
    for k in range(len(stations)):   # the bows
        tube(M, [at(k, z * 0.985, y) for (z, y) in Up], 0.012, 'black', 6, up=(1.0, 0.0, 0.0))
    # the leather, 6 mm thick: the roof over all the bows; the quarters down the sides between the first two
    def shell(k0, k1, i0, i1):
        rows = []
        for k in range(k0, k1 + 1):
            rows.append([at(k, z * 1.0, y + 0.014, 0.0) for (z, y) in Up[i0:i1 + 1]])
        thick = 0.006
        outer = [M.add_verts([(p[0], p[1] + 0.0, p[2]) for p in row]) for row in rows]
        inner = [M.add_verts([(p[0], p[1] - thick, p[2] * (1 - thick / hw)) for p in row]) for row in rows]
        cnt = i1 - i0 + 1
        for r in range(len(rows) - 1):
            for j in range(cnt - 1):
                M.face([outer[r] + j, outer[r] + j + 1, outer[r + 1] + j + 1, outer[r + 1] + j], 'patent')
                M.face([inner[r] + j, inner[r + 1] + j, inner[r + 1] + j + 1, inner[r] + j + 1], 'patent')
        for r in range(len(rows) - 1):   # close the long edges
            for j in (0, cnt - 1):
                M.face([outer[r] + j, outer[r + 1] + j, inner[r + 1] + j, inner[r] + j], 'patent')
        for r in (0, len(rows) - 1):
            for j in range(cnt - 1):
                M.face([outer[r] + j, inner[r] + j, inner[r] + j + 1, outer[r] + j + 1], 'patent')
    lo, hi = int(m * 0.2), int(m * 0.8)
    shell(0, 3, lo, hi)
    shell(0, 1, 0, lo + 1); shell(0, 1, hi - 1, m)
    # the back curtain at the first bow, with an oval window
    back = [at(0, z, y, -0.004) for (z, y) in Up]
    idx_o = M.add_verts(back); idx_i = M.add_verts([(p[0] + 0.006, p[1], p[2]) for p in back])
    M.face([idx_o + j for j in range(len(back))], 'patent'); M.face([idx_i + j for j in range(len(back))][::-1], 'patent')
    for j in range(len(back)):
        q = (j + 1) % len(back); M.face([idx_o + j, idx_o + q, idx_i + q, idx_i + j], 'patent')
    wy = y0 + H * 0.62; wx = stations[0][0] + stations[0][1] * (wy - y0) - 0.008
    M.prism(rrect(0.0, wy, 0.34, 0.12, 0.05, 3), wx - 0.004, wx, 'x', 'glass')
    # top props: an S-iron each side from the seat to the middle bows, a brass joint
    for s in (-1, 1):
        z = s * (hw + 0.012)
        p = smooth([(stations[0][0] + 0.06, y0 + 0.04, z), (sx - 0.22, y0 + 0.3, z), (sx - 0.02, y0 + 0.42, z), (sx + 0.14, y0 + 0.5, z)], 4)
        tube(M, p, 0.008, 'black', 6)
        lathe(M, [(0.0, -0.012), (0.016, -0.012), (0.016, 0.012), (0.0, 0.012)], 'brass', 'z', c=(sx - 0.02, y0 + 0.42, z), segs=8)

def buggy_fringe(M, lod, kind, B=None):
    """The fringed canopy on four turned posts over the seats (a surrey's, or over a single seat)."""
    B = B or BUGGY[kind]; Ws = B['Ws']; seats = B['seats']; y0 = B['by'] + B['BH'] + 0.12 + 0.1
    x0, x1 = seats[-1] - 0.34, seats[0] + 0.42; ch = y0 + 1.0; hw = Ws / 2 - 0.02
    for x in (x0, x1):
        for s in (-1, 1):
            lathe(M, [(0.0, y0 - 0.12), (0.016, y0 - 0.12), (0.016, y0 - 0.05), (0.022, y0 - 0.03), (0.013, y0 + 0.05), (0.012, ch - 0.12), (0.016, ch - 0.08),
                      (0.012, ch - 0.03), (0.012, ch), (0.0, ch)], 'gear', 'y', c=(x, 0.0, s * hw), segs=S(10, lod, 6))
            lathe(M, [(0.0, y0 - 0.07), (0.024, y0 - 0.07), (0.024, y0 - 0.045), (0.0, y0 - 0.045)], 'brass', 'y', c=(x, 0.0, s * hw), segs=8)
    # the frame, the canvas top with a slight crown, a painted rail round the edge
    ox, oz = 0.12, 0.1
    loop_tube(M, [(p[0], ch + 0.015, p[1]) for p in rrect((x0 + x1) / 2, 0.0, x1 - x0 + 2 * ox, Ws + 2 * oz, 0.04, 3)], 0.016, 'gear', 6, n=6.0)
    rings = []
    nseg = 8
    for i in range(nseg + 1):
        t = i / nseg; x = x0 - ox + (x1 - x0 + 2 * ox) * t
        rings.append(((x, ch + 0.02, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), Ws / 2 + oz, 0.045, 0.004, 3.0))
    loft(M, rings, 'canvas', S(16, lod, 8))
    # the fringe: a thin sheet hanging all round, its lower edge cut into strands of two lengths
    xa, xb, za = x0 - ox, x1 + ox, Ws / 2 + oz
    def run(p0, p1):
        n = max(2, int(math.dist(p0, p1) / 0.03)); top, bot = [], []
        d = _n(_sub(p1, p0)); nrm = (-d[2], 0.0, d[0])
        for i in range(n + 1):
            p = _lerp(p0, p1, i / n)
            for (k, h) in ((0.0, 0.03), (0.35, 0.1 if i % 4 == 0 else 0.078), (0.65, 0.1 if i % 4 == 0 else 0.078)):
                if i == n and k > 0: continue
                q = _add(p, d, k * math.dist(p0, p1) / n)
                top.append((q[0], ch + 0.005, q[2])); bot.append((q[0], ch - h if k else ch - 0.03, q[2]))
        m = len(top); t = 0.0015
        iA = M.add_verts([_add(p, nrm, t) for p in top]); iB = M.add_verts([_add(p, nrm, t) for p in bot])
        iC = M.add_verts([_add(p, nrm, -t) for p in top]); iD = M.add_verts([_add(p, nrm, -t) for p in bot])
        for j in range(m - 1):
            M.face([iA + j, iA + j + 1, iB + j + 1, iB + j], 'canvas'); M.face([iC + j, iD + j, iD + j + 1, iC + j + 1], 'canvas')
            M.face([iB + j, iB + j + 1, iD + j + 1, iD + j], 'canvas'); M.face([iA + j, iC + j, iC + j + 1, iA + j + 1], 'canvas')
        M.face([iA, iB, iD, iC], 'canvas'); M.face([iA + m - 1, iC + m - 1, iD + m - 1, iB + m - 1], 'canvas')
    for (a, b) in (((xa, 0, -za), (xb, 0, -za)), ((xb, 0, za), (xa, 0, za)), ((xa, 0, za), (xa, 0, -za)), ((xb, 0, -za), (xb, 0, za))):
        run(a, b)

def buggy_lamp(M, lod):
    """A square carriage lamp on its bracket (the right-hand one; the game mirrors it): the bracket's foot on the
    origin, the lamp standing out beside the dash, its lens facing +X."""
    c = (0.0, 0.1, 0.11)
    tube(M, [(0.0, 0.0, 0.0), (0.0, 0.0, 0.07), (0.0, 0.04, 0.1)], 0.007, 'black', 6)
    M.bx(c[0], c[1] - 0.085, c[2], 0.1, 0.012, 0.1, 'black')                     # base plate
    M.bx(c[0], c[1] + 0.085, c[2], 0.11, 0.014, 0.11, 'black')                   # top plate
    for (dx, dz) in ((-0.045, -0.045), (0.045, -0.045), (-0.045, 0.045), (0.045, 0.045)):
        M.bx(c[0] + dx, c[1], c[2] + dz, 0.012, 0.17, 0.012, 'black')            # corner posts
    M.bx(c[0] + 0.045, c[1], c[2], 0.004, 0.15, 0.08, 'lampLit')                  # the lens
    for dz in (-0.045, 0.045): M.bx(c[0], c[1], c[2] + dz, 0.08, 0.15, 0.004, 'glass')
    M.bx(c[0] - 0.045, c[1], c[2], 0.004, 0.15, 0.08, 'steel')                    # reflector
    loop_tube(M, [(c[0] + 0.05, p[1], p[0]) for p in rrect(c[2], c[1], 0.095, 0.16, 0.01, 2)], 0.005, 'brass', 5, up=(1.0, 0.0, 0.0))
    lathe(M, [(0.0, c[1] + 0.09), (0.05, c[1] + 0.092), (0.03, c[1] + 0.13), (0.022, c[1] + 0.14), (0.022, c[1] + 0.17), (0.034, c[1] + 0.18), (0.034, c[1] + 0.19),
              (0.0, c[1] + 0.2)], 'black', 'y', c=(c[0], 0.0, c[2]), segs=S(12, lod, 8))   # hood and chimney with its cap
    lathe(M, [(0.0, c[1] - 0.09), (0.024, c[1] - 0.09), (0.022, c[1] - 0.2), (0.015, c[1] - 0.21), (0.0, c[1] - 0.21)], 'black', 'y', c=(c[0], 0.0, c[2]), segs=S(10, lod, 6))

def _rig_buggy(kind):
    B = BUGGY[kind]; y1 = B['by'] + B['BH']; top = y1 + 0.12 + 0.1
    return {'kind': kind, 'fx': B['fx'], 'rx': B['rx'], 'tz': B_TZ, 'rf': B_RF, 'rr': B_RR, 'by': B['by'], 'bx': B['bx'], 'L': B['L'], 'W': B['W'], 'Ws': B['Ws'],
            'seats': [[sx + 0.02, top - 0.44, z, 'driver' if (i == 0 and z > 0) else 'passenger'] for i, sx in enumerate(B['seats']) for z in (0.21, -0.21)],
            'springs': {'front': [0.0, _bed_top(B_RF, FRONT_BED), B['by'] - 0.07 - 0.015 - _bed_top(B_RF, FRONT_BED)],
                        'rear': [B['rx'], _bed_top(B_RR, REAR_BED), B['by'] - 0.04 - _bed_top(B_RR, REAR_BED)]},
            'springH': SPRING_H, 'lamp': [B['bx'] + B['L'] / 2 + 0.03, y1 + 0.02, B['W'] / 2 + 0.012],
            'kingpin': B['fx'], 'horse': 1.82, 'bodyX': B['bx'], 'top': top}

BUGGY_PIECES = {}
for _k in BUGGY:
    BUGGY_PIECES[f'buggy_body_{_k}'] = ((lambda k: lambda M, lod: body_buggy(M, lod, k))(_k), {'vehicle': 'buggy', 'role': 'body', 'variant': _k, 'rig': _rig_buggy(_k)})
    BUGGY_PIECES[f'buggy_gear_{_k}'] = ((lambda k: lambda M, lod: buggy_gear(M, lod, k))(_k), {'vehicle': 'buggy', 'role': 'gear', 'variant': _k})
    BUGGY_PIECES[f'buggy_hood_{_k}'] = ((lambda k: lambda M, lod: buggy_hood(M, lod, k))(_k), {'vehicle': 'buggy', 'role': 'top', 'variant': _k, 'top': 'hood'})
    BUGGY_PIECES[f'buggy_fringe_{_k}'] = ((lambda k: lambda M, lod: buggy_fringe(M, lod, k))(_k), {'vehicle': 'buggy', 'role': 'top', 'variant': _k, 'top': 'fringe'})
BUGGY_PIECES['buggy_front'] = (buggy_front, {'vehicle': 'buggy', 'role': 'front'})
BUGGY_PIECES['buggy_spring'] = (lambda M, lod: elliptic_spring(M, lod, 0.76, SPRING_H), {'vehicle': 'buggy', 'role': 'spring', 'h': SPRING_H})
BUGGY_PIECES['buggy_shafts'] = (buggy_shafts, {'vehicle': 'buggy', 'role': 'shafts'})
BUGGY_PIECES['buggy_lamp'] = (buggy_lamp, {'vehicle': 'buggy', 'role': 'lamp'})
PIECES.update(BUGGY_PIECES)


# ------------------------------------------------------------------ the steam runabout (Doyle's engine works)
# A Locomobile-style steam buggy: a tubular reach frame between the axles, four full-elliptic springs, a buggy body
# whose seat box hides the boiler, a two-cylinder engine under it driving the rear axle by chain, tiller steering.
CAR = {
    'runabout': dict(fx=0.78, rx=-0.74, sx=-0.12, W=0.92),
    'tonneau': dict(fx=0.78, rx=-1.08, sx=-0.05, W=0.92),
}
C_R, C_TZ, C_BY = 0.42, 0.66, 0.66        # wheel radius (artillery; the wire wheels sit 2 cm lower), half track, floor
C_SPRING = (0.5, 0.16)                    # span, height of the full-elliptic springs (one at each wheel)
C_SZ = 0.36                               # where the springs and sills run (z)

def car_gear(M, lod, kind):
    """Unsprung: tubular axles (the front one with its steering knuckles, the rear with the differential, sprocket
    and band brake), the reach tubes, the drive chain."""
    C = CAR[kind]; fx, rx = C['fx'], C['rx']; y = C_R
    for x in (fx, rx):
        lathe(M, [(0.0, -C_TZ + 0.09), (0.024, -C_TZ + 0.09), (0.024, C_TZ - 0.09), (0.0, C_TZ - 0.09)], 'black', 'z', c=(x, y, 0.0), segs=S(12, lod, 8))
        for s in (-1, 1):   # spring perches
            M.bx(x, y + 0.03, s * C_SZ, 0.12, 0.03, 0.06, 'black')
    for s in (-1, 1):       # front knuckle bosses (the king pins stand in them)
        lathe(M, [(0.0, y - 0.06), (0.026, y - 0.06), (0.026, y + 0.06), (0.0, y + 0.06)], 'black', 'y', c=(fx, 0.0, s * (C_TZ - 0.075)), segs=S(10, lod, 6))
    tube(M, [(fx - 0.09, y - 0.02, -C_TZ + 0.1), (fx - 0.09, y - 0.02, C_TZ - 0.1)], 0.01, 'black', 6)     # tie rod
    for s in (-1, 1):       # the reach: a tube each side, braced across
        tube(M, smooth([(rx + 0.03, y, s * 0.3), (rx + 0.4, y + 0.06, s * 0.27), ((rx + fx) / 2, y + 0.08, s * 0.24), (fx - 0.3, y + 0.06, s * 0.2), (fx - 0.03, y, s * 0.14)], 3),
             0.016, 'black', S(8, lod, 6))
    tube(M, [((rx + fx) / 2, y + 0.08, -0.24), ((rx + fx) / 2, y + 0.08, 0.24)], 0.012, 'black', 6)
    # the differential with its sprocket and the band brake drum
    lathe(M, [(0.0, -0.09), (0.06, -0.09), (0.08, -0.06), (0.08, 0.06), (0.06, 0.09), (0.0, 0.09)], 'black', 'z', c=(rx, y, 0.0), segs=S(18, lod, 10))
    M.prism([(x + rx, yy + y) for (x, yy) in gear_outline(0.13, 30 if lod == 0 else 15, 0.012)], 0.1, 0.112, 'z', 'steel')
    ring(M, rprof(0.1, 0.13, -0.16, -0.1, 0.004), 'steel', 'z', c=(rx, y, 0.0), segs=S(24, lod, 12))
    # the chain from the engine's sprocket down to the axle's (a run of links on the right-hand side)
    ex, ey = C['sx'] - 0.15, C_BY - 0.2
    for side in (1, -1):
        a = math.atan2(ey - y, ex - rx); off = (math.cos(a + side * PI / 2), math.sin(a + side * PI / 2))
        p0 = (rx + off[0] * 0.13, y + off[1] * 0.13, 0.106); p1 = (ex + off[0] * 0.05, ey + off[1] * 0.05, 0.106)
        n = int(math.dist(p0, p1) / 0.025)
        for i in range(n):
            q0 = _lerp(p0, p1, i / n); q1 = _lerp(p0, p1, (i + 0.8) / n)
            bar(M, q0, q1, 0.012, 0.014 if i % 2 else 0.01, 'steel', up=(0.0, 0.0, 1.0))

def car_body(M, lod, kind):
    """The sprung body: sills, the panelled seat box over the boiler, the foot well, the dash with its gauge, the
    water-tank bonnet, the engine and the exhaust vent; the tonneau's rear seat tub."""
    C = CAR[kind]; fx, rx, sx, W = C['fx'], C['rx'], C['sx'], C['W']; by = C_BY
    for s in (-1, 1):   # sills over the springs
        M.bx((rx + fx) / 2 - 0.05, by - 0.03, s * C_SZ, fx - rx + (0.5 if kind == 'tonneau' else 0.3), 0.05, 0.06, 'gear')
    # the seat box (boiler compartment): panelled, a bead round the top, louvres low on the sides for the burner
    bx0, bx1 = sx - 0.475, sx + 0.475
    rbox(M, sx, by + 0.23, 0.0, 0.95, 0.46, W, 0.035, 'paint', 3 if lod == 0 else 2)
    loop_tube(M, [(p[0], by + 0.46, p[1]) for p in rrect(sx, 0.0, 0.958, W + 0.008, 0.039, 3 if lod == 0 else 2)], 0.011, 'gear', S(8, lod, 6))
    loop_tube(M, [(p[0], by + 0.01, p[1]) for p in rrect(sx, 0.0, 0.96, W + 0.01, 0.04, 3 if lod == 0 else 2)], 0.012, 'paint', S(6, lod, 4), n=6.0)
    if lod == 0:
        for s in (-1, 1):
            panel_bead(M, lod, bx0 + 0.06, bx1 - 0.06, by + 0.16, by + 0.4, s * (W / 2 + 0.002))
            for i in range(6):   # louvres
                x = bx0 + 0.18 + i * 0.11
                obox(M, (x, by + 0.08, s * (W / 2 + 0.006)), (1.0, 0.0, 0.0), (0.0, math.cos(0.5), s * math.sin(0.5)), (0.0, -s * math.sin(0.5), math.cos(0.5)), 0.045, 0.012, 0.004, 'black')
    top = seat(M, lod, sx + 0.05, by + 0.46, W - 0.02, W - 0.02, back=0.42, wings=True, riser=False)
    # foot well and floor, a sloping footboard up to the dash
    xd = sx + 0.86
    M.bx((bx1 + xd) / 2, by + 0.03, 0.0, xd - bx1 + 0.02, 0.03, W - 0.04, 'wood')
    for s in (-1, 1): M.bx((bx1 + xd) / 2, by + 0.11, s * (W / 2 - 0.012), xd - bx1, 0.16, 0.024, 'paint')
    obox(M, (xd - 0.09, by + 0.15, 0.0), _n((0.5, 0.6, 0.0)), _n((-0.6, 0.5, 0.0)), (0.0, 0.0, 1.0), 0.13, 0.008, W / 2 - 0.03, 'wood')
    M.bx(xd - 0.13, by + 0.068, 0.0, 0.22, 0.006, W - 0.1, 'rubber')                       # a rubber mat
    dash = smooth([(xd, by + 0.12), (xd + 0.01, by + 0.3), (xd + 0.05, by + 0.44), (xd + 0.13, by + 0.52)], 4)
    loft(M, path_x(dash, W / 2 - 0.01, 0.005, 8.0), 'patent', 8)
    for s in (-1, 1): tube(M, [(x, y, s * (W / 2 - 0.004)) for (x, y) in dash], 0.008, 'brass', 6, up=(0.0, 0.0, 1.0))
    tube(M, [(dash[-1][0], dash[-1][1] + 0.006, -W / 2 + 0.004), (dash[-1][0], dash[-1][1] + 0.006, W / 2 - 0.004)], 0.008, 'brass', 6)
    gx, gy = dash[6][0] - 0.02, dash[6][1]   # the steam gauge, facing the driver
    lathe(M, [(0.0, -0.02), (0.055, -0.02), (0.058, -0.005), (0.05, 0.0), (0.0, 0.0)], 'brass', 'x', c=(gx, gy, 0.24), segs=S(16, lod, 8))
    lathe(M, [(0.0, -0.023), (0.048, -0.023), (0.0, -0.022)], 'lampLit', 'x', c=(gx, gy, 0.24), segs=S(16, lod, 8))
    lathe(M, [(0.0, -0.02), (0.035, -0.02), (0.035, 0.0), (0.0, 0.0)], 'brass', 'x', c=(gx, gy - 0.07, -0.2), segs=S(12, lod, 8))   # water gauge
    M.bx(gx - 0.02, gy - 0.02, -0.2, 0.012, 0.09, 0.024, 'glass')
    # the bonnet over the water tank: rounded nose, a filler cap, a brass rail
    nb0, nb1 = xd + 0.01, fx + 0.3
    segs = S(20, lod, 12); rings = []
    for (t, top, bot, kw) in ((0.0, by + 0.24, by - 0.05, 1.0), (0.45, by + 0.22, by - 0.05, 0.98), (0.8, by + 0.17, by - 0.04, 0.9), (0.95, by + 0.12, by - 0.03, 0.78),
                              (1.0, by + 0.08, by - 0.01, 0.6)):
        x = nb0 + (nb1 - nb0) * t
        rings.append(((x, (top + bot) / 2, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), (W / 2 - 0.09) * kw, (top - bot) / 2, (top - bot) / 2, 4.0))
    loft(M, rings, 'paint', segs)
    yc, hh, hw = by + 0.095, 0.145, (W / 2 - 0.09) * 1.002     # a brass bead where the bonnet meets the dash
    loop_tube(M, [(nb0 + 0.004, yc + hh * _se(a, 4.0)[1], hw * _se(a, 4.0)[0]) for a in [i / 32 * TAU for i in range(32)]], 0.007, 'brass', 5, up=(1.0, 0.0, 0.0))
    lathe(M, [(0.0, by + 0.21), (0.035, by + 0.21), (0.035, by + 0.245), (0.028, by + 0.255), (0.0, by + 0.255)], 'brass', 'y', c=(nb0 + 0.16, 0.0, 0.0), segs=S(12, lod, 8))
    # the engine under the seat box: two vertical cylinders on a crankcase, its sprocket on the right
    ex, ey = sx - 0.15, by - 0.2
    M.bx(ex, ey, 0.0, 0.26, 0.12, 0.24, 'black')
    for dx in (-0.065, 0.065):
        lathe(M, [(0.0, ey + 0.06), (0.05, ey + 0.06), (0.05, ey + 0.2), (0.058, ey + 0.2), (0.058, ey + 0.22), (0.0, ey + 0.22)], 'black', 'y', c=(ex + dx, 0.0, 0.0), segs=S(14, lod, 8))
    lathe(M, [(0.0, -0.03), (0.02, -0.03), (0.02, 0.1), (0.0, 0.1)], 'steel', 'z', c=(ex, ey, 0.0), segs=8)
    M.prism([(x + ex, yy + ey) for (x, yy) in gear_outline(0.05, 12, 0.01)], 0.1, 0.112, 'z', 'steel')
    tube(M, [(ex + 0.06, ey + 0.22, 0.0), (ex + 0.06, by + 0.02, 0.0)], 0.012, 'steel', 6)             # steam pipe up into the box
    # the flue from the burner back to the exhaust vent (the vent is its own piece: the flash boiler has a taller one)
    vx = (rx - 0.55) if kind == 'tonneau' else (sx - 0.5)
    tube(M, [(vx + 0.03, by + 0.05, 0.0), (bx0 if kind != 'tonneau' else rx - 0.4, by + 0.05, 0.0)], 0.03, 'black', 8)
    if kind == 'tonneau':   # the rear seat in a round-backed tub with a door at the back
        tx0, tx1 = rx - 0.52, bx0 + 0.01
        segs = S(20, lod, 12); rings = []
        for (yy, k) in ((by - 0.005, 0.92), (by + 0.3, 1.0), (by + 0.58, 1.04)):
            rings.append((((tx0 + tx1) / 2, yy, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (tx1 - tx0) / 2 * (0.97 + 0.03 * k), (W / 2 + 0.03) * k, (W / 2 + 0.03) * k, 4.0))
        loft(M, rings, 'paint', segs)
        loop_tube(M, [(((tx0 + tx1) / 2) + math.cos(a) * (tx1 - tx0) / 2 * 1.0, by + 0.58, math.sin(a) * (W / 2 + 0.03) * 1.04) for a in [i / 40 * TAU for i in range(40)]],
                  0.011, 'gear', S(8, lod, 6))
        M.prism([(z, y) for (z, y) in rrect(0.0, by + 0.3, 0.38, 0.44, 0.04, 3)], tx0 - 0.012, tx0 + 0.004, 'x', 'paint')        # the door
        lathe(M, [(0.0, 0.0), (0.012, 0.0), (0.012, 0.03), (0.0, 0.03)], 'brass', 'x', c=(tx0 - 0.04, by + 0.33, 0.12), segs=8)
        seat(M, lod, (tx0 + tx1) / 2 + 0.06, by + 0.48, W - 0.06, W - 0.06, back=0.36, wings=False, riser=False)
    return top

def car_spring(M, lod):
    elliptic_spring(M, lod, C_SPRING[0], C_SPRING[1], leaves=4, width=0.04, thick=0.006, mat='black', along='x')

def car_fender(M, lod, front=True):
    """A cycle mudguard over the right-hand wheel (centred on the wheel): patent leather on an iron frame, with stays."""
    r = C_R + 0.07; w = 0.13; n = S(18, lod, 10)
    a0, a1 = (math.radians(-20), math.radians(150)) if front else (math.radians(10), math.radians(175))
    pts = [(math.cos(a0 + (a1 - a0) * i / n) * r, math.sin(a0 + (a1 - a0) * i / n) * r) for i in range(n + 1)]
    # the guard: a shallow channel, 3 mm thick
    prof = [(-w / 2, -0.02), (-w / 2 + 0.02, 0.0), (w / 2 - 0.02, 0.0), (w / 2, -0.02)]
    outer = []; inner = []
    for (x, y) in pts:
        rad = math.hypot(x, y); ux, uy = x / rad, y / rad
        outer.append(M.add_verts([(x + ux * dy, y + uy * dy, z) for (z, dy) in prof]))
        inner.append(M.add_verts([(x + ux * (dy - 0.004), y + uy * (dy - 0.004), z) for (z, dy) in prof]))
    for i in range(n):
        for j in range(3):
            M.face([outer[i] + j, outer[i] + j + 1, outer[i + 1] + j + 1, outer[i + 1] + j], 'patent')
            M.face([inner[i] + j, inner[i + 1] + j, inner[i + 1] + j + 1, inner[i] + j + 1], 'patent')
        for j in (0, 3):
            M.face([outer[i] + j, outer[i + 1] + j, inner[i + 1] + j, inner[i] + j], 'patent')
    for i in (0, n):
        for j in range(3): M.face([outer[i] + j, inner[i] + j, inner[i] + j + 1, outer[i] + j + 1], 'patent')
    # stays: iron rods from the hub's inside down to the guard's edges
    for a in (a0 + 0.25, a1 - 0.25):
        tube(M, [(0.0, 0.0, -0.09), (math.cos(a) * (r - 0.02), math.sin(a) * (r - 0.02), -w / 2 + 0.01)], 0.006, 'black', 5)

def car_tiller(M, lod):
    """The tiller: a post standing at the origin (it turns about its axis with the steering) and the bent handle
    coming back to the driver's right hand."""
    lathe(M, [(0.0, 0.0), (0.016, 0.0), (0.014, 0.5), (0.0, 0.5)], 'black', 'y', segs=S(10, lod, 6))
    tube(M, smooth([(0.0, 0.48, 0.0), (-0.04, 0.55, 0.03), (-0.14, 0.6, 0.08), (-0.22, 0.6, 0.1)], 3), 0.011, 'black', 6)
    lathe(M, [(0.0, -0.06), (0.016, -0.06), (0.018, 0.0), (0.016, 0.06), (0.0, 0.06)], 'wood', 'x', c=(-0.25, 0.6, 0.1), segs=8)   # the grip

def car_boiler(M, lod, kind):
    """Boiler options, about the seat box's centre (the game adds the seat's x): 'high' brass-bands the box,
    'flash' hangs a brass drum under it."""
    W = CAR['runabout']['W']; by = C_BY
    if kind == 'high':
        for dx in (-0.32, 0.0, 0.32):
            M.bx(dx, by + 0.23, 0.0, 0.035, 0.46, W + 0.014, 'brass')
    else:   # the racing flash generator: a tall brass drum standing behind the seat, banded, its vent on top
        segH = S(22, lod, 12)
        lathe(M, [(0.0, by - 0.06), (0.15, by - 0.06), (0.17, by - 0.03), (0.17, by + 0.5), (0.15, by + 0.56), (0.09, by + 0.6), (0.05, by + 0.61), (0.0, by + 0.61)],
              'brass', 'y', c=(0.0, 0.0, 0.0), segs=segH)
        for yy in (by + 0.04, by + 0.22, by + 0.4):
            ring(M, rprof(0.168, 0.18, yy - 0.014, yy + 0.014, 0.003), 'black', 'y', c=(0.0, 0.0, 0.0), segs=segH)
        lathe(M, [(0.0, by + 0.58), (0.042, by + 0.58), (0.038, by + 1.02), (0.0, by + 1.02)], 'black', 'y', segs=S(12, lod, 8))
        lathe(M, [(0.0, by + 0.97), (0.055, by + 0.97), (0.055, by + 1.03), (0.05, by + 1.045), (0.0, by + 1.045)], 'brass', 'y', segs=S(12, lod, 8))
        lathe(M, [(0.0, -0.02), (0.028, -0.02), (0.028, 0.03), (0.0, 0.03)], 'brass', 'z', c=(0.0, by + 0.3, 0.17), segs=8)        # a gauge cock
        for s in (-1, 1): tube(M, [(0.12, by - 0.02, s * 0.1), (0.2, by + 0.0, s * 0.1)], 0.012, 'black', 6)                      # stays to the body

def car_vent(M, lod):
    """The standard exhaust vent: a black pipe with a brass cap, standing at the origin."""
    by = C_BY
    lathe(M, [(0.0, by - 0.02), (0.045, by - 0.02), (0.04, by + 0.55), (0.0, by + 0.55)], 'black', 'y', segs=S(12, lod, 8))
    lathe(M, [(0.0, by + 0.5), (0.055, by + 0.5), (0.055, by + 0.56), (0.05, by + 0.575), (0.0, by + 0.575)], 'brass', 'y', segs=S(12, lod, 8))

def car_lamp(M, lod):
    """A brass acetylene head lamp on a fork (the right-hand one; the game mirrors it), lens facing +X."""
    tube(M, [(0.0, -0.06, 0.0), (0.0, 0.0, 0.0)], 0.008, 'brass', 6)
    lathe(M, [(0.0, -0.09), (0.062, -0.09), (0.07, -0.07), (0.07, 0.04), (0.078, 0.05), (0.078, 0.07), (0.0, 0.07)], 'brass', 'x', c=(0.0, 0.06, 0.0), segs=S(18, lod, 10))
    lathe(M, [(0.0, 0.071), (0.066, 0.071), (0.0, 0.074)], 'lampLit', 'x', c=(0.0, 0.06, 0.0), segs=S(18, lod, 10))
    lathe(M, [(0.0, 0.12), (0.02, 0.12), (0.02, 0.17), (0.032, 0.18), (0.032, 0.195), (0.0, 0.2)], 'brass', 'y', c=(-0.02, 0.0, 0.0), segs=S(10, lod, 6))

def car_horn(M, lod, kind):
    if kind == 'bulb':   # a brass horn curling round, a black rubber bulb
        pts = smooth([(0.0, 0.0, 0.0), (0.06, 0.04, 0.0), (0.1, 0.0, 0.0), (0.06, -0.05, 0.0), (0.0, -0.02, 0.0), (0.02, 0.06, 0.0), (0.14, 0.08, 0.0)], 3)
        tube(M, pts, [0.006 + 0.012 * (i / (len(pts) - 1)) ** 3 for i in range(len(pts))], 'brass', 8)
        lathe(M, [(0.0, 0.0), (0.03, 0.01), (0.055, 0.03), (0.06, 0.035), (0.0, 0.036)], 'brass', 'x', c=(0.14, 0.08, 0.0), segs=S(14, lod, 8))
        lathe(M, [(0.0, -0.13), (0.03, -0.12), (0.036, -0.09), (0.03, -0.06), (0.012, -0.03), (0.0, -0.02)], 'rubber', 'x', c=(-0.02, 0.0, 0.0), segs=S(12, lod, 8))
    else:                # a brass steam whistle on a valve
        lathe(M, [(0.0, 0.0), (0.012, 0.0), (0.012, 0.05), (0.02, 0.055), (0.02, 0.16), (0.024, 0.165), (0.0, 0.17)], 'brass', 'y', segs=S(12, lod, 8))
        tube(M, [(0.0, 0.03, 0.0), (0.06, 0.03, 0.0)], 0.005, 'brass', 6)

def car_hood(M, lod, kind):
    """The folding top over the front seat (runabout) or the tonneau's rear seat."""
    C = CAR[kind]; W = C['W']; sx = C['sx'] + 0.05 if kind == 'runabout' else (C['rx'] - 0.52 + C['sx'] - 0.475 + 0.01) / 2 + 0.06
    y0 = C_BY + 0.46 + 0.1 if kind == 'runabout' else C_BY + 0.48 + 0.1
    buggy_hood(M, lod, None, dict(L=1.0, W=W, Ws=W - 0.02, BH=0.0, bx=sx, by=y0 - 0.22, fx=0.0, rx=0.0, seats=[sx]))

def car_canopy(M, lod, kind):
    C = CAR[kind]; W = C['W']
    seats = [C['sx'] + 0.05] + ([(C['rx'] - 0.52 + C['sx'] - 0.475 + 0.01) / 2 + 0.06] if kind == 'tonneau' else [])
    buggy_fringe(M, lod, None, dict(L=1.0, W=W, Ws=W - 0.02, BH=0.0, bx=seats[0], by=C_BY + 0.46 + 0.1 - 0.22, fx=0.0, rx=0.0, seats=seats))

def _rig_car(kind):
    C = CAR[kind]; top = C_BY + 0.46 + 0.12
    seats = [[C['sx'] + 0.08, top - 0.44, 0.22, 'driver'], [C['sx'] + 0.08, top - 0.44, -0.22, 'passenger']]
    if kind == 'tonneau':
        tx = (C['rx'] - 0.52 + C['sx'] - 0.475 + 0.01) / 2 + 0.06
        seats += [[tx + 0.04, C_BY + 0.48 + 0.12 - 0.44, 0.22, 'passenger'], [tx + 0.04, C_BY + 0.48 + 0.12 - 0.44, -0.22, 'passenger']]
    vx = (C['rx'] - 0.55) if kind == 'tonneau' else (C['sx'] - 0.5)
    return {'kind': kind, 'fx': C['fx'], 'rx': C['rx'], 'tz': C_TZ, 'r': C_R, 'by': C_BY, 'sx': C['sx'], 'W': C['W'], 'seats': seats,
            'springs': [[x, C_R + 0.045, s * C_SZ] for x in (C['fx'], C['rx']) for s in (-1, 1)], 'springH': C_SPRING[1],
            'lamp': [C['sx'] + 0.9, C_BY + 0.36, C['W'] / 2 + 0.06], 'tiller': [C['sx'] + 0.5, C_BY + 0.07, 0.08],
            'horn': [C['sx'] + 0.66, C_BY + 0.38, C['W'] / 2 + 0.03], 'whistle': [C['sx'] + 0.72, C_BY + 0.5, -0.3],
            'stack': [vx, C_BY + 0.58, 0.0], 'bodyX': C['sx'], 'top': top}

CAR_PIECES = {}
for _k in CAR:
    CAR_PIECES[f'car_body_{_k}'] = ((lambda k: lambda M, lod: car_body(M, lod, k))(_k), {'vehicle': 'runabout', 'role': 'body', 'variant': _k, 'rig': _rig_car(_k)})
    CAR_PIECES[f'car_gear_{_k}'] = ((lambda k: lambda M, lod: car_gear(M, lod, k))(_k), {'vehicle': 'runabout', 'role': 'gear', 'variant': _k})
    CAR_PIECES[f'car_hood_{_k}'] = ((lambda k: lambda M, lod: car_hood(M, lod, k))(_k), {'vehicle': 'runabout', 'role': 'top', 'variant': _k, 'top': 'hood'})
    CAR_PIECES[f'car_canopy_{_k}'] = ((lambda k: lambda M, lod: car_canopy(M, lod, k))(_k), {'vehicle': 'runabout', 'role': 'top', 'variant': _k, 'top': 'canopy'})
CAR_PIECES['car_spring'] = (car_spring, {'vehicle': 'runabout', 'role': 'spring', 'h': C_SPRING[1]})
CAR_PIECES['car_fender_f'] = (lambda M, lod: car_fender(M, lod, True), {'vehicle': 'runabout', 'role': 'fender'})
CAR_PIECES['car_fender_r'] = (lambda M, lod: car_fender(M, lod, False), {'vehicle': 'runabout', 'role': 'fender'})
CAR_PIECES['car_tiller'] = (car_tiller, {'vehicle': 'runabout', 'role': 'part', 'part': 'tiller'})
CAR_PIECES['car_boiler_high'] = (lambda M, lod: car_boiler(M, lod, 'high'), {'vehicle': 'runabout', 'role': 'option', 'boiler': 'high'})
CAR_PIECES['car_boiler_flash'] = (lambda M, lod: car_boiler(M, lod, 'flash'), {'vehicle': 'runabout', 'role': 'option', 'boiler': 'flash', 'stackY': C_BY + 1.06})
CAR_PIECES['car_vent'] = (car_vent, {'vehicle': 'runabout', 'role': 'vent', 'stackY': C_BY + 0.6})
CAR_PIECES['car_lamp'] = (car_lamp, {'vehicle': 'runabout', 'role': 'lamp'})
CAR_PIECES['car_horn_bulb'] = (lambda M, lod: car_horn(M, lod, 'bulb'), {'vehicle': 'runabout', 'role': 'option', 'horn': 'bulb'})
CAR_PIECES['car_whistle'] = (lambda M, lod: car_horn(M, lod, 'whistle'), {'vehicle': 'runabout', 'role': 'option', 'horn': 'whistle'})
PIECES.update(CAR_PIECES)


# ------------------------------------------------------------------ No. 7, the traction engine
# A single-cylinder road locomotive: the boiler barrel lagged and painted in the livery, smokebox and chimney ahead,
# the cylinder on top driving a crank over the firebox through a connecting rod and crosshead, the flywheel on the
# right, a two-stage gear train down to the left rear wheel's ring on the left, the tender behind the footplate.
TE = dict(fx=2.1, rx=-1.15, tz=0.95, rf=0.58, rr=0.95, by=1.45, br=0.5,
          crank=(-0.606, 2.083), rc=0.15, rod=1.0, counter=(-0.904, 1.706), fly=0.6, flyZ=0.64)

def te_body(M, lod):
    T = TE; by, br = T['by'], T['br']; seg = S(32, lod, 14)
    # the barrel: cladding in the livery over the lagging, three brass bands; the smokebox; the firebox wrapper
    lathe(M, [(0.0, -0.46), (br, -0.46), (br, 2.15), (0.0, 2.15)], 'paint', 'x', c=(0.0, by, 0.0), segs=seg)
    for x in (-0.25, 0.75, 1.75):
        ring(M, rprof(br - 0.002, br + 0.008, x - 0.025, x + 0.025, 0.003), 'brass', 'x', c=(0.0, by, 0.0), segs=seg)
    lathe(M, [(0.0, 2.15), (br + 0.03, 2.15), (br + 0.03, 2.72), (br + 0.045, 2.72), (br + 0.045, 2.75), (br - 0.02, 2.77), (0.0, 2.77)], 'black', 'x', c=(0.0, by, 0.0), segs=seg)
    lathe(M, [(0.0, 2.76), (br - 0.03, 2.76), (br - 0.08, 2.81), (br * 0.55, 2.86), (0.0, 2.875)], 'black', 'x', c=(0.0, by, 0.0), segs=seg)      # the domed door
    if lod == 0:
        for i in range(24):   # bolts round the door ring
            a = i / 24 * TAU; p = (2.765, by + math.sin(a) * (br + 0.02), math.cos(a) * (br + 0.02))
            rivets(M, [p], (1.0, 0.0, 0.0), 0.011, 0.01, 'black', 6)
    for yy in (by + 0.22, by - 0.22):   # hinge straps and the dart handle
        tube(M, smooth([(2.86, yy, 0.0), (2.83, yy, -0.2), (2.79, yy, -0.42), (2.75, yy, -0.56)], 3), 0.007, 'black', 6, ry=0.03, up=(0.0, 1.0, 0.0))
    lathe(M, [(0.0, 2.87), (0.02, 2.87), (0.02, 2.97), (0.0, 2.97)], 'steel', 'x', c=(0.0, by, 0.0), segs=8)
    tube(M, [(2.97, by - 0.14, 0.0), (2.97, by + 0.14, 0.0)], 0.012, 'steel', 6)
    # the chimney on its saddle, a brass cap
    lathe(M, [(0.0, by + 0.42), (0.26, by + 0.42), (0.24, by + 0.52), (0.18, by + 0.56), (0.165, by + 0.6), (0.15, by + 2.2), (0.165, by + 2.24), (0.21, by + 2.34),
              (0.21, by + 2.38), (0.19, by + 2.38), (0.15, by + 2.3), (0.0, by + 2.3)], 'black', 'y', c=(2.45, 0.0, 0.0), segs=S(24, lod, 12))
    ring(M, rprof(0.165, 0.215, by + 2.26, by + 2.39, 0.008), 'brass', 'y', c=(2.45, 0.0, 0.0), segs=S(24, lod, 12))
    # the firebox: a round-topped wrapper between the rear wheels, the ash pan, the backhead with its fittings
    fx0, fx1, fw, fb = -1.45, -0.45, 0.55, 0.76
    outline = [(fw, fb), (fw, by + 0.1)] + [(math.cos(a) * fw, by + 0.1 + math.sin(a) * fw * 0.8) for a in [i / 10 * PI for i in range(1, 10)]] + [(-fw, by + 0.1), (-fw, fb)]
    with bevelled(M):
        M.prism(outline, fx0, fx1, 'x', 'paint')
        M.bx((fx0 + fx1) / 2, fb - 0.04, 0.0, fx1 - fx0 - 0.04, 0.1, 2 * fw - 0.06, 'black')
    if lod == 0:
        for z in (-fw - 0.002, fw + 0.002):
            for k in range(6):
                for yy in (fb + 0.06, by + 0.06):
                    rivets(M, [(fx0 + 0.08 + k * 0.17, yy, z)], (0.0, 0.0, 1.0 if z > 0 else -1.0), 0.009, 0.008, 'black', 6)
    M.prism([(z, y) for (z, y) in rrect(0.0, fb + 0.32, 0.36, 0.26, 0.05, 3)], fx0 - 0.02, fx0 + 0.001, 'x', 'black')    # firehole door
    tube(M, [(fx0 - 0.03, fb + 0.32, 0.1), (fx0 - 0.08, fb + 0.32, 0.12)], 0.01, 'steel', 6)
    lathe(M, [(0.0, -0.03), (0.075, -0.03), (0.08, -0.01), (0.07, 0.0), (0.0, 0.0)], 'brass', 'x', c=(fx0 - 0.0, by + 0.32, 0.22), segs=S(16, lod, 8))     # pressure gauge
    lathe(M, [(0.0, -0.032), (0.066, -0.032), (0.0, -0.031)], 'lampLit', 'x', c=(fx0, by + 0.32, 0.22), segs=S(16, lod, 8))
    for yy in (by - 0.05, by + 0.2):
        lathe(M, [(0.0, -0.05), (0.022, -0.05), (0.022, 0.0), (0.0, 0.0)], 'brass', 'x', c=(fx0, yy, -0.25), segs=8)
    M.bx(fx0 - 0.03, by + 0.075, -0.25, 0.02, 0.23, 0.03, 'glass')                                                    # water gauge glass
    # hornplates up from the firebox sides carrying the crankshaft and countershaft
    kx, ky = T['crank']; cx2, cy2 = T['counter']
    for z in (-fw - 0.012, fw + 0.012):
        hp = [(fx0 + 0.02, by + 0.2), (fx0 + 0.02, ky + 0.12), (kx - 0.12, ky + 0.2), (kx + 0.14, ky + 0.2), (kx + 0.22, ky + 0.06), (fx1 + 0.12, by + 0.45), (fx1 + 0.12, by + 0.2)]
        with bevelled(M): M.prism([(x, y) for (x, y) in hp], z - 0.012, z + 0.012, 'z', 'paint')
        for (bxp, byp) in ((kx, ky), (cx2, cy2)):
            lathe(M, [(0.0, -0.02), (0.07, -0.02), (0.07, 0.02), (0.0, 0.02)], 'black', 'z', c=(bxp, byp, z), segs=S(14, lod, 8))   # bearings
    # the cylinder on its saddle: lagged and banded, covers, the steam chest, drain cocks, safety valves
    cyl0, cyl1 = 0.98, 1.62
    lathe(M, [(0.0, cyl0), (0.13, cyl0), (0.13, cyl0 + 0.03), (0.165, cyl0 + 0.04), (0.165, cyl1 - 0.04), (0.13, cyl1 - 0.03), (0.13, cyl1), (0.0, cyl1)], 'paint', 'x', c=(0.0, ky, 0.0),
          segs=S(24, lod, 12))
    for x in (cyl0 + 0.06, (cyl0 + cyl1) / 2, cyl1 - 0.06):
        ring(M, rprof(0.162, 0.172, x - 0.015, x + 0.015, 0.003), 'brass', 'x', c=(0.0, ky, 0.0), segs=S(24, lod, 12))
    lathe(M, [(0.0, cyl1), (0.14, cyl1), (0.12, cyl1 + 0.04), (0.06, cyl1 + 0.06), (0.0, cyl1 + 0.065)], 'steel', 'x', c=(0.0, ky, 0.0), segs=S(20, lod, 10))   # front cover
    lathe(M, [(0.0, cyl0 - 0.05), (0.03, cyl0 - 0.05), (0.03, cyl0), (0.0, cyl0)], 'brass', 'x', c=(0.0, ky, 0.0), segs=8)                                # gland
    M.prism([(cyl0 + 0.04, by + br - 0.05), (cyl1 - 0.04, by + br - 0.05), (cyl1 - 0.1, ky - 0.08), (cyl0 + 0.1, ky - 0.08)], -0.17, 0.17, 'z', 'black')   # saddle
    rbox(M, (cyl0 + cyl1) / 2, ky + 0.02, 0.2, cyl1 - cyl0 - 0.12, 0.2, 0.12, 0.02, 'black', axis='x')                                                # steam chest
    for x in (1.38, 1.5):   # twin safety valves
        lathe(M, [(0.0, ky + 0.12), (0.03, ky + 0.12), (0.03, ky + 0.2), (0.04, ky + 0.21), (0.035, ky + 0.3), (0.02, ky + 0.32), (0.0, ky + 0.33)], 'brass', 'y', c=(x, 0.0, 0.2), segs=S(12, lod, 8))
    for x in (cyl0 + 0.08, cyl1 - 0.08):
        tube(M, [(x, ky - 0.16, -0.08), (x, ky - 0.22, -0.1)], 0.008, 'brass', 6)
    # slide bars and the regulator rod back to the driver
    for dy in (-0.07, 0.07):
        M.bx((kx + T['rod'] - 0.25 + cyl0) / 2, ky + dy, 0.0, cyl0 - (kx + T['rod'] - 0.25), 0.03, 0.06, 'steel')
    for dy in (-0.07, 0.07):
        M.bx(cyl0 - 0.02, ky + dy, 0.0, 0.04, 0.05, 0.12, 'black')
        M.bx(kx + T['rod'] - 0.27, ky + dy, 0.0, 0.04, 0.05, 0.12, 'black')
    M.prism([(kx + T['rod'] - 0.3, by + br - 0.02), (kx + T['rod'] - 0.22, by + br - 0.02), (kx + T['rod'] - 0.25, ky - 0.09), (kx + T['rod'] - 0.29, ky - 0.09)], -0.05, 0.05, 'z', 'black')
    tube(M, [(fx0 - 0.04, by + 0.62, 0.32), (fx0 + 0.3, by + 0.62, 0.32), (cyl0 + 0.1, ky + 0.05, 0.27)], 0.009, 'steel', 6)
    M.bx(fx0 - 0.08, by + 0.62, 0.32, 0.16, 0.025, 0.025, 'steel')
    # whistle on the firebox, a water feed pump on the right
    lathe(M, [(0.0, by + 0.53), (0.018, by + 0.53), (0.018, by + 0.62), (0.028, by + 0.64), (0.028, by + 0.86), (0.034, by + 0.87), (0.0, by + 0.88)], 'brass', 'y', c=(-0.6, 0.0, -0.22), segs=S(12, lod, 8))
    lathe(M, [(0.0, 0.3), (0.05, 0.3), (0.05, 0.75), (0.0, 0.75)], 'black', 'x', c=(0.0, by - 0.12, br + 0.04), segs=S(12, lod, 8))
    tube(M, [(0.75, by - 0.12, br + 0.04), (1.2, by - 0.08, br - 0.02)], 0.014, 'brass', 6)
    # the belly tank under the barrel, the perch bracket for the front axle under the smokebox
    rbox(M, 0.95, 0.83, 0.0, 1.5, 0.22, 0.7, 0.04, 'paint', axis='x')
    M.prism([(2.0, by - br + 0.02), (2.62, by - br + 0.02), (2.36, 0.74), (2.16, 0.74)], -0.16, 0.16, 'z', 'black')
    lathe(M, [(0.0, 0.66), (0.08, 0.66), (0.08, 0.76), (0.0, 0.76)], 'black', 'y', c=(T['fx'], 0.0, 0.0), segs=S(14, lod, 8))
    # steering: the spindle along the right of the boiler to a worm and the chain drum under the barrel, chains to the axle
    tube(M, [(-1.42, 1.62, 0.45), (-1.3, 1.25, 0.56), (1.75, 1.05, 0.56)], 0.014, 'steel', 6)
    M.bx(1.8, 1.0, 0.5, 0.14, 0.14, 0.12, 'black')
    lathe(M, [(0.0, -0.42), (0.075, -0.42), (0.075, 0.42), (0.0, 0.42)], 'black', 'z', c=(1.85, 0.9, 0.0), segs=S(14, lod, 8))
    for s in (-1, 1):
        n = 12
        for i in range(n):
            q0 = _lerp((1.85, 0.9, s * 0.38), (T['fx'], 0.66, s * 0.62), i / n); q1 = _lerp((1.85, 0.9, s * 0.38), (T['fx'], 0.66, s * 0.62), (i + 0.85) / n)
            tube(M, [q0, q1], 0.008, 'iron', 4)
    # footplate, the tender with water tank and coal bunker, toolbox, drawbar, the coiled water-lifter hose
    M.bx(-1.75, 0.75, 0.0, 0.62, 0.04, 1.36, 'iron')
    tx0, tx1, tw = -2.62, -2.05, 0.7
    with bevelled(M): M.prism([(-tw, 0.73), (tw, 0.73), (tw, 1.62), (tw * 0.98, 1.64), (-tw * 0.98, 1.64), (-tw, 1.62)], tx0, tx1, 'x', 'paint')
    M.bx(tx1 + 0.012, 1.25, 0.0, 0.024, 0.5, 2 * tw - 0.1, 'black')                     # bunker front with its opening
    M.bx((tx0 + tx1) / 2 - 0.05, 1.67, 0.0, tx1 - tx0 - 0.12, 0.08, 2 * tw - 0.12, 'coal')
    for i in range(9 if lod == 0 else 4):
        obox(M, (tx1 - 0.14 - (i % 3) * 0.13, 1.72 + (i % 2) * 0.025, -0.45 + (i // 3) * 0.42), _n((1.0, 0.3 * (i % 2), 0.2)), _n((-0.3 * (i % 2), 1.0, 0.1)), _n((-0.2, -0.1, 1.0)),
             0.06, 0.035, 0.05, 'coal')   # lumps on the heap
    loop_tube(M, [(p[0], 1.645, p[1]) for p in rrect((tx0 + tx1) / 2, 0.0, tx1 - tx0, 2 * tw, 0.03, 2)], 0.014, 'black', 6)
    rbox(M, tx0 + 0.18, 1.73, -0.45, 0.26, 0.16, 0.36, 0.015, 'wood', axis='y')                                   # toolbox
    lathe(M, [(0.0, 1.64), (0.07, 1.64), (0.07, 1.7), (0.08, 1.71), (0.0, 1.72)], 'brass', 'y', c=(tx0 + 0.15, 0.0, 0.42), segs=S(12, lod, 8))   # tank filler
    M.bx(tx0 - 0.08, 0.72, 0.0, 0.18, 0.1, 0.24, 'black')                                                      # drawbar jaw
    lathe(M, [(0.0, -0.1), (0.025, -0.1), (0.025, 0.1), (0.0, 0.1)], 'steel', 'y', c=(tx0 - 0.13, 0.72, 0.0), segs=8)
    for s in (-1, 1):   # steps up to the footplate
        M.bx(-1.75, 0.5, s * (tw + 0.04), 0.3, 0.02, 0.14, 'iron')
        for dx in (-0.13, 0.13): tube(M, [(-1.75 + dx, 0.75, s * tw), (-1.75 + dx, 0.5, s * (tw + 0.08))], 0.01, 'iron', 5)
    sp = []
    for i in range(S(120, lod, 50)):
        t = i / (S(120, lod, 50) - 1); a = t * 4.2 * TAU; rr = 0.05 + 0.2 * t
        sp.append((-2.33 + math.cos(a) * rr, 1.2 + math.sin(a) * rr, tw + 0.03))
    tube(M, sp, 0.02, 'rubber', 6, up=(0.0, 0.0, 1.0))
    # reversing lever by the driver's right hand
    tube(M, [(-1.62, 0.77, 0.5), (-1.6, 1.25, 0.52), (-1.63, 1.5, 0.53)], 0.012, 'steel', 6)
    M.prism([(-1.72, 0.77), (-1.5, 0.77), (-1.55, 1.05), (-1.67, 1.05)], 0.47, 0.49, 'z', 'black')
    # the steering column and wheel boss (the wheel itself turns: te_wheelsteer)
    tube(M, [(-1.42, 1.62, 0.45), (-1.5, 1.68, 0.45)], 0.02, 'black', 6)

def te_front(M, lod):
    """The front axle, pivoting under the perch (origin on the pivot): a forged beam, arms into the hubs."""
    T = TE; y = T['rf']
    M.prism([(-0.78, y - 0.05), (0.78, y - 0.05), (0.78, y + 0.04), (0.3, y + 0.07), (-0.3, y + 0.07), (-0.78, y + 0.04)], -0.07, 0.07, 'x', 'black')
    for s in (-1, 1):
        lathe(M, [(0.0, s * 0.78), (0.045, s * 0.78), (0.045, s * 0.84), (0.0, s * 0.84)], 'steel', 'z', c=(0.0, y, 0.0), segs=S(12, lod, 8))
        M.bx(0.0, y + 0.02, s * 0.62, 0.1, 0.06, 0.04, 'iron')        # chain eyes
    lathe(M, [(0.0, y + 0.04), (0.09, y + 0.04), (0.09, y + 0.09), (0.0, y + 0.09)], 'black', 'y', c=(0.0, 0.0, 0.0), segs=S(14, lod, 8))

def te_canopy(M, lod, full=True):
    T = TE
    if full:
        posts = [(-2.52, 0.66, 1.64), (1.95, 0.6, T['by'])]
        for (x, z, y0) in posts:
            for s in (-1, 1):
                yt = 3.08 + (x + 2.6) * 0.03
                lathe(M, [(0.0, y0), (0.035, y0), (0.035, y0 + 0.06), (0.026, y0 + 0.08), (0.024, yt - 0.05), (0.034, yt - 0.02), (0.0, yt)], 'black', 'y', c=(x, 0.0, s * z), segs=S(10, lod, 6))
                if x > 0: tube(M, [(x, T['by'] + 0.1, s * z), (x - 0.1, T['by'] + 0.1, s * 0.45)], 0.014, 'black', 6)
        # the roof: boards under a curved iron sheet, painted edges
        rings = []
        for i in range(9):
            t = i / 8; x = -2.66 + (2.25 + 2.66) * t; yb = 3.08 + (x + 2.6) * 0.03
            rings.append(((x, yb + 0.03, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.98, 0.07, 0.012, 3.0))
        loft(M, rings, 'paint', S(18, lod, 10))
        for s in (-1, 1):
            tube(M, [(-2.66, 3.08 + (-0.06) * 0.03 + 0.01, s * 0.98), (2.25, 3.08 + 4.85 * 0.03 + 0.01, s * 0.98)], 0.02, 'black', 6, ry=0.04, up=(0.0, 0.0, 1.0))
        xc = -0.21; obox(M, (xc, 3.08 + (xc + 2.6) * 0.03 + 0.004, 0.0), _n((1.0, 0.03, 0.0)), _n((-0.03, 1.0, 0.0)), (0.0, 0.0, 1.0), 2.41, 0.01, 0.95, 'wood')   # boards under it
    else:   # hand rails round the footplate instead
        for s in (-1, 1):
            tube(M, [(-2.55, 1.64, s * 0.66), (-2.55, 2.15, s * 0.66), (-1.5, 2.15, s * 0.66)], 0.014, 'black', 6)
        tube(M, [(-2.55, 2.15, -0.66), (-2.55, 2.15, 0.66)], 0.014, 'black', 6)

def te_flywheel(M, lod):
    """The flywheel (centred on the crankshaft, turning about Z): a heavy rim with a polished face, six curved spokes."""
    R = TE['fly']; seg = S(48, lod, 20)
    ring(M, rprof(R - 0.075, R - 0.004, -0.05, 0.05, 0.006), 'paint', 'z', segs=seg)
    ring(M, rprof(R - 0.005, R, -0.05, 0.05, 0.002), 'steel', 'z', segs=seg)
    for i in range(6):
        a = i / 6 * TAU
        pts = [(math.cos(a + 0.18 * t * t) * (0.1 + (R - 0.16) * t), math.sin(a + 0.18 * t * t) * (0.1 + (R - 0.16) * t), 0.0) for t in [k / 6 for k in range(7)]]
        tube(M, pts, [0.03 - 0.008 * k / 6 for k in range(7)], 'paint', S(8, lod, 5), ry=[0.022 - 0.006 * k / 6 for k in range(7)], up=(0.0, 0.0, 1.0))
    lathe(M, [(0.0, -0.08), (0.1, -0.08), (0.12, -0.04), (0.12, 0.04), (0.1, 0.08), (0.0, 0.08)], 'paint', 'z', segs=S(16, lod, 8))

def te_crank(M, lod):
    """The crankshaft (turning about Z at the crank centre): shaft, webs, the crank pin at +X, the pinion on the left."""
    rc = TE['rc']
    lathe(M, [(0.0, -0.7), (0.045, -0.7), (0.045, 0.6), (0.0, 0.6)], 'steel', 'z', segs=S(12, lod, 8))
    for z in (-0.07, 0.07):
        M.prism([(-0.06, -0.08), (rc + 0.05, -0.05), (rc + 0.05, 0.05), (-0.06, 0.08)], z - 0.02, z + 0.02, 'z', 'steel')
    lathe(M, [(0.0, -0.06), (0.035, -0.06), (0.035, 0.06), (0.0, 0.06)], 'steel', 'z', c=(rc, 0.0, 0.0), segs=S(10, lod, 6))
    M.prism(gear_outline(0.16, 16 if lod == 0 else 10, 0.025), -0.64, -0.58, 'z', 'iron')

def te_counter(M, lod):
    """The countershaft (turning about Z): the big gear the crank pinion drives, the pinion on the rear wheel's ring."""
    M.prism(gear_outline(0.32, 32 if lod == 0 else 16, 0.028), -0.64, -0.58, 'z', 'iron')
    ring(M, rprof(0.08, 0.27, -0.625, -0.595, 0.004), 'paint', 'z', segs=S(24, lod, 12))
    M.prism(gear_outline(0.265, 26 if lod == 0 else 13, 0.028), -0.72, -0.66, 'z', 'iron')
    lathe(M, [(0.0, -0.75), (0.045, -0.75), (0.045, -0.55), (0.0, -0.55)], 'steel', 'z', segs=S(12, lod, 8))

def te_conrod(M, lod):
    """The connecting rod along +X from the big end (origin, on the crank pin) to the small end."""
    L = TE['rod']
    M.bx(0.0, 0.0, 0.0, 0.12, 0.13, 0.07, 'steel')
    tube(M, [(0.06, 0.0, 0.0), (L - 0.05, 0.0, 0.0)], [0.035, 0.024], 'steel', S(10, lod, 6), ry=[0.045, 0.03])
    M.bx(L, 0.0, 0.0, 0.08, 0.08, 0.06, 'steel')

def te_crosshead(M, lod):
    """The crosshead between the slide bars (origin on its pin) and the piston rod forward into the cylinder."""
    M.bx(0.0, 0.0, 0.0, 0.14, 0.11, 0.1, 'steel')
    lathe(M, [(0.0, 0.06), (0.022, 0.06), (0.022, 0.6), (0.0, 0.6)], 'steel', 'x', segs=S(10, lod, 6))

def te_governor(M, lod):
    """The governor (spinning about Y on its stand): a spindle, two balls on arms, a brass top."""
    lathe(M, [(0.0, 0.0), (0.012, 0.0), (0.012, 0.34), (0.0, 0.34)], 'steel', 'y', segs=8)
    for s in (-1, 1):
        tube(M, [(0.0, 0.3, 0.0), (s * 0.11, 0.18, 0.0)], 0.007, 'steel', 5)
        lathe(M, [(0.0, -0.04), (0.03, -0.035), (0.04, 0.0), (0.03, 0.035), (0.0, 0.04)], 'brass', 'y', c=(s * 0.12, 0.17, 0.0), segs=S(12, lod, 8))
    lathe(M, [(0.0, 0.33), (0.03, 0.33), (0.02, 0.37), (0.0, 0.38)], 'brass', 'y', segs=8)

def te_steerwheel(M, lod):
    """The steering wheel (turning about X, its face to the driver): rim, four spokes, a brass boss."""
    ring(M, [(0.22 + math.cos(a) * 0.016, math.sin(a) * 0.016) for a in [i / 8 * TAU for i in range(8)]], 'black', 'x', segs=S(28, lod, 12))
    for i in range(4):
        a = i / 4 * TAU + PI / 4
        tube(M, [(0.0, 0.0, 0.0), (0.0, math.sin(a) * 0.21, math.cos(a) * 0.21)], 0.01, 'black', 5)
    lathe(M, [(0.0, -0.03), (0.03, -0.03), (0.03, 0.03), (0.0, 0.03)], 'brass', 'x', segs=8)
    tube(M, [(0.0, 0.2, 0.0), (-0.1, 0.2, 0.0)], 0.014, 'wood', 6)   # the knob

TE_PIECES = {
    'te_body': (te_body, {'vehicle': 'engine', 'role': 'body', 'rig': {'fx': TE['fx'], 'rx': TE['rx'], 'tz': TE['tz'], 'rf': TE['rf'], 'rr': TE['rr'], 'crank': list(TE['crank']),
                                                                        'rc': TE['rc'], 'rod': TE['rod'], 'counter': list(TE['counter']), 'ratio': 4.0, 'flyZ': TE['flyZ'], 'fly': TE['fly'],
                                                                        'governor': [1.3, 2.17, -0.24], 'steer': [-1.5, 1.68, 0.45], 'stack': [2.45, 3.86, 0.0],
                                                                        'seats': [[-1.8, 0.79, 0.3, 'driver'], [-1.9, 0.79, -0.4, 'fireman']], 'lettering': [0.8, 1.45, 0.51]}}),
    'te_front': (te_front, {'vehicle': 'engine', 'role': 'front'}),
    'te_canopy': (lambda M, lod: te_canopy(M, lod, True), {'vehicle': 'engine', 'role': 'top', 'top': 'canopy'}),
    'te_rails': (lambda M, lod: te_canopy(M, lod, False), {'vehicle': 'engine', 'role': 'top', 'top': 'rails'}),
    'te_flywheel': (te_flywheel, {'vehicle': 'engine', 'role': 'part', 'part': 'flywheel'}),
    'te_crank': (te_crank, {'vehicle': 'engine', 'role': 'part', 'part': 'crank'}),
    'te_counter': (te_counter, {'vehicle': 'engine', 'role': 'part', 'part': 'counter'}),
    'te_conrod': (te_conrod, {'vehicle': 'engine', 'role': 'part', 'part': 'conrod'}),
    'te_crosshead': (te_crosshead, {'vehicle': 'engine', 'role': 'part', 'part': 'crosshead'}),
    'te_governor': (te_governor, {'vehicle': 'engine', 'role': 'part', 'part': 'governor'}),
    'te_wheelsteer': (te_steerwheel, {'vehicle': 'engine', 'role': 'part', 'part': 'steerwheel'}),
}
PIECES.update(TE_PIECES)


# ------------------------------------------------------------------ the road traffic: the Concord stagecoach and the freight wagons
# The Overland stage: an egg-shaped body hung on two leather thoroughbraces between iron jacks (it rocks fore and aft),
# the driver's box up front, a leather boot behind, a rail and baggage on the roof. Body 'paint' (red), gear (yellow).
COACH = dict(fx=1.1, rx=-1.25, tz=0.9, rf=0.55, rr=0.78, by=1.05, L=2.25, W=1.52, H=1.45)

def coach_body(M, lod):
    C = COACH; by, L, W, H = C['by'], C['L'], C['W'], C['H']; segs = S(24, lod, 12); n = S(14, lod, 8)
    rings = []
    for i in range(n + 1):
        t = -1 + 2 * i / n; x = t * L / 2
        bot = by + 0.2 * t ** 4 + 0.05 * t * t; top = by + H - 0.03 * t * t
        hw = W / 2 * (1 - 0.07 * t ** 4) * (0.985 if abs(t) > 0.95 else 1.0)
        rings.append(((x, (bot + top) / 2, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), hw, (top - bot) / 2, (top - bot) / 2, 6.0))
    with bevelled(M): loft(M, rings, 'paint', segs)
    # windows and the door each side: dark panes framed in gold-painted mouldings
    for s in (-1, 1):
        z = s * (W / 2 + 0.004)
        for (x0, x1, y0, y1) in ((-0.36, 0.36, by + 0.72, by + 1.2), (0.55, 0.98, by + 0.78, by + 1.18), (-0.98, -0.55, by + 0.78, by + 1.18)):
            M.prism(rrect((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, 0.05, 3), z - 0.004 * s, z + 0.002 * s, 'z', 'glass')
            loop_tube(M, [(p[0], p[1], z + 0.004 * s) for p in rrect((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 0.03, y1 - y0 + 0.03, 0.055, 3 if lod == 0 else 2)], 0.012, 'gear', S(6, lod, 4), up=(0.0, 0.0, 1.0))
        loop_tube(M, [(p[0], p[1], z + 0.004 * s) for p in rrect(0.0, by + 0.74, 0.86, 1.0, 0.06, 3 if lod == 0 else 2)], 0.008, 'gear', S(6, lod, 4), up=(0.0, 0.0, 1.0))   # the door
        lathe(M, [(0.0, 0.0), (0.012, 0.0), (0.012, 0.04 * s), (0.0, 0.04 * s)] if s > 0 else [(0.0, -0.04), (0.012, -0.04), (0.012, 0.0), (0.0, 0.0)], 'brass', 'z', c=(0.33, by + 0.7, z), segs=8)
        tube(M, [(-0.2, by + 0.06, s * W * 0.42), (-0.2, by - 0.12, s * (W / 2 + 0.06)), (0.15, by - 0.12, s * (W / 2 + 0.06)), (0.15, by + 0.06, s * W * 0.42)], 0.012, 'iron', 6)   # step
        M.bx(-0.02, by - 0.125, s * (W / 2 + 0.08), 0.34, 0.012, 0.12, 'iron')
    # roof: a rail round it and the baggage
    loop_tube(M, [(p[0], by + H + 0.25, p[1]) for p in rrect(-0.1, 0.0, L - 0.25, W - 0.2, 0.08, 3)], 0.016, 'iron', 6)
    for (x, z) in ((-1.1, -0.62), (-1.1, 0.62), (0.9, -0.62), (0.9, 0.62), (-0.1, -0.62), (-0.1, 0.62)):
        tube(M, [(x, by + H - 0.02, z), (x, by + H + 0.25, z)], 0.012, 'iron', 6)
    rbox(M, -0.45, by + H + 0.2, 0.0, 1.1, 0.4, 1.1, 0.06, 'canvas')
    rbox(M, 0.35, by + H + 0.17, 0.25, 0.6, 0.34, 0.5, 0.02, 'wood'); rbox(M, 0.3, by + H + 0.15, -0.35, 0.45, 0.3, 0.4, 0.05, 'leather')
    for x in (-0.75, -0.15): tube(M, [(x, by + H + 0.41, -0.56), (x, by + H + 0.43, 0.0), (x, by + H + 0.41, 0.56)], 0.008, 'leather', 5)   # straps
    # the driver's box up front: a seat on a riser, a padded back, the sloping footboard and its rail, the brake lever
    bx = L / 2 + 0.18
    rbox(M, bx - 0.08, by + 1.22, 0.0, 0.55, 0.36, 1.42, 0.04, 'paint')
    cushion(M, bx - 0.12, by + 1.45, 0.0, 0.5, 0.1, 1.36, 'leather', lod)
    obox(M, (bx - 0.36, by + 1.66, 0.0), (math.cos(0.25), math.sin(0.25), 0.0), (-math.sin(0.25), math.cos(0.25), 0.0), (0.0, 0.0, 1.0), 0.03, 0.2, 0.67, 'leather')
    fb0, fb1 = (bx + 0.18, by + 1.02), (bx + 0.62, by + 0.64)
    with bevelled(M):
        obox(M, ((fb0[0] + fb1[0]) / 2, (fb0[1] + fb1[1]) / 2, 0.0), _n((fb1[0] - fb0[0], fb1[1] - fb0[1], 0.0)), _n((fb0[1] - fb1[1], fb1[0] - fb0[0], 0.0)),
             (0.0, 0.0, 1.0), math.dist(fb0, fb1) / 2, 0.02, 0.7, 'paint')
    for s in (-1, 1):
        tube(M, [(bx + 0.15, by + 1.04, s * 0.7), (bx + 0.45, by + 1.0, s * 0.72), (bx + 0.66, by + 0.66, s * 0.72)], 0.012, 'iron', 6)
        tube(M, [(bx - 0.3, by + 1.42, s * 0.71), (bx - 0.36, by + 1.6, s * 0.71), (bx - 0.4, by + 1.68, s * 0.71)], 0.01, 'iron', 6)
    tube(M, [(bx + 0.1, by + 1.0, 0.72), (bx + 0.05, by + 1.55, 0.78), (bx - 0.02, by + 1.7, 0.8)], 0.014, 'iron', 6)
    lathe(M, [(0.0, -0.05), (0.02, -0.05), (0.02, 0.05), (0.0, 0.05)], 'wood', 'x', c=(bx - 0.02, by + 1.72, 0.8), segs=8)
    # the leather boot behind
    rbox(M, -L / 2 - 0.25, by + 0.62, 0.0, 0.5, 0.75, 1.36, 0.08, 'leather')
    rings = []
    for i in range(7):
        a = i / 6 * PI / 2
        rings.append(((-L / 2 - 0.02 - math.sin(a) * 0.52, by + 1.0 + math.cos(a) * 0.12 - (1 - math.cos(a)) * 0.6, 0.0), (0.0, 0.0, 1.0), (math.sin(a), math.cos(a), 0.0), 0.7, 0.012, 0.012, 8.0))
    loft(M, rings, 'leather', 8)
    # coach lamps at the front corners
    for s in (-1, 1):
        lx, ly, lz = L / 2 + 0.05, by + 1.3, s * (W / 2 + 0.1)
        tube(M, [(L / 2 - 0.05, ly - 0.05, s * W / 2), (lx, ly - 0.05, lz)], 0.01, 'iron', 6)
        M.bx(lx, ly, lz, 0.16, 0.24, 0.16, 'black'); M.bx(lx + 0.08, ly, lz, 0.005, 0.17, 0.12, 'lampLit')
        lathe(M, [(0.0, ly + 0.12), (0.07, ly + 0.12), (0.04, ly + 0.2), (0.03, ly + 0.26), (0.045, ly + 0.27), (0.0, ly + 0.29)], 'black', 'y', c=(lx, 0.0, lz), segs=S(10, lod, 6))
    # the thoroughbraces: three layers of leather each side, hanging between the jacks under the body
    for s in (-1, 1):
        pts = [(x, 1.1 - 0.075 * (1 - ((x + 0.075) / 1.025) ** 2), s * 0.62) for x in [0.95 - i * 2.05 / 12 for i in range(13)]]
        tube(M, pts, 0.03, 'leather', 6, ry=0.05, up=(0.0, 0.0, 1.0))

def coach_gear(M, lod):
    """Unsprung: the rear axle and its jacks, the perch, the brake beam and shoes on the rear wheels."""
    C = COACH; rx, rr = C['rx'], C['rr']
    axle(M, lod, rx, rr, C['tz'] - 0.12, 0.035, (0.12, 0.1, 0.72), 'gear')
    for s in (-1, 1):   # jacks: iron stands carrying the thoroughbrace ends
        tube(M, smooth([(rx, rr + 0.12, s * 0.62), (rx + 0.08, rr + 0.25, s * 0.62), (rx + 0.15, 1.1, s * 0.62)], 3), 0.03, 'gear', 8, ry=0.04)
        lathe(M, [(0.0, -0.06), (0.025, -0.06), (0.025, 0.06), (0.0, 0.06)], 'iron', 'z', c=(rx + 0.15, 1.1, s * 0.62), segs=8)
    M.bx((rx + C['fx']) / 2 - 0.1, 0.72, 0.0, C['fx'] - rx - 0.2, 0.12, 0.14, 'gear')     # perch
    M.bx(rx + 0.55, rr - 0.02, 0.0, 0.08, 0.08, 1.62, 'gear')                               # brake beam
    for s in (-1, 1): M.bx(rx + 0.62, rr - 0.04, s * (C['tz'] - 0.02), 0.1, 0.22, 0.12, 'wood')

def coach_front(M, lod):
    """The steered front (origin on the king bolt): axle, bolster, jacks, the pole, the doubletree for the leaders."""
    C = COACH; rf = C['rf']
    axle(M, lod, 0.0, rf, C['tz'] - 0.12, 0.032, (0.12, 0.1, 0.7), 'gear')
    for s in (-1, 1):
        tube(M, smooth([(0.0, rf + 0.12, s * 0.62), (-0.08, rf + 0.3, s * 0.62), (-0.15, 1.1, s * 0.62)], 3), 0.03, 'gear', 8, ry=0.04)
        lathe(M, [(0.0, -0.06), (0.025, -0.06), (0.025, 0.06), (0.0, 0.06)], 'iron', 'z', c=(-0.15, 1.1, s * 0.62), segs=8)
        tube(M, [(0.05, rf + 0.02, s * 0.35), (0.6, rf + 0.08, s * 0.1)], 0.03, 'gear', 8)   # hounds
    tube(M, [(0.55, rf + 0.08, 0.0), (1.7, 0.62, 0.0), (2.85, 0.6, 0.0)], [0.05, 0.045, 0.035], 'gear', S(10, lod, 6))   # the pole
    lathe(M, [(0.0, -0.55), (0.03, -0.55), (0.035, 0.0), (0.03, 0.55), (0.0, 0.55)], 'gear', 'z', c=(0.75, rf + 0.12, 0.0), segs=8)   # doubletree
    for s in (-1, 1): lathe(M, [(0.0, -0.3), (0.022, -0.3), (0.026, 0.0), (0.022, 0.3), (0.0, 0.3)], 'gear', 'z', c=(0.85, rf + 0.12, s * 0.5), segs=8)

WAGON = dict(bedY=0.95, W=1.35, tz=0.85, rf=0.5, rr=0.66)

def wagon_gear(M, lod, L):
    """Unsprung, static: the rear axle with its bolster and stakes, the reach, a brake on the rear wheels."""
    rx = -L * 0.33; rr = WAGON['rr']
    axle(M, lod, rx, rr, WAGON['tz'] - 0.12, 0.035, (0.12, 0.1, 0.66), 'wood')
    M.bx(rx, rr + 0.16, 0.0, 0.12, 0.12, 1.4, 'wood')
    for s in (-1, 1): M.bx(rx, rr + 0.3, s * 0.66, 0.06, 0.24, 0.06, 'wood')
    M.bx((rx + L * 0.32) / 2, 0.6, 0.0, L * 0.65, 0.09, 0.1, 'wood')
    tube(M, [(rx + 0.1, rr + 0.02, -0.75), (rx + 0.1, rr + 0.02, 0.75)], 0.03, 'wood', 6)
    for s in (-1, 1): M.bx(rx + 0.15, rr - 0.02, s * 0.83, 0.08, 0.18, 0.1, 'wood')
    tube(M, [(rx + 0.1, rr + 0.02, 0.62), (rx + 0.3, WAGON['bedY'] + 0.05, 0.7), (rx + 0.35, WAGON['bedY'] + 0.6, 0.72)], 0.014, 'iron', 6)   # brake lever

def wagon_front(M, lod):
    """The steered front (origin on the king bolt): axle, bolster, hounds and tongue, a doubletree or an evener."""
    rf = WAGON['rf']
    axle(M, lod, 0.0, rf, WAGON['tz'] - 0.12, 0.032, (0.12, 0.1, 0.64), 'wood')
    M.bx(0.0, rf + 0.15, 0.0, 0.12, 0.1, 1.36, 'wood')
    for s in (-1, 1): tube(M, [(-0.4, rf + 0.02, s * 0.08), (0.05, rf + 0.02, s * 0.38), (0.6, rf + 0.04, s * 0.08)], 0.03, 'wood', 6)
    tube(M, [(0.55, rf + 0.04, 0.0), (1.5, 0.56, 0.0), (2.6, 0.52, 0.0)], [0.045, 0.04, 0.032], 'wood', S(10, lod, 6))   # tongue
    lathe(M, [(0.0, -0.55), (0.03, -0.55), (0.035, 0.0), (0.03, 0.55), (0.0, 0.55)], 'wood', 'z', c=(0.7, rf + 0.1, 0.0), segs=8)

def wagon_bed(M, lod, L, sides=True):
    """The box: floor, sideboards with iron straps, a spring seat up front, a feed box at the back."""
    by, W = WAGON['bedY'], WAGON['W']
    with bevelled(M):
        M.bx(0.0, by, 0.0, L + 0.2, 0.08, W, 'wood')
        if sides:
            for s in (-1, 1): M.bx(0.0, by + 0.32, s * (W / 2 - 0.03), L, 0.55, 0.05, 'barn')
            for s in (-1, 1): M.bx(s * (L / 2 - 0.02), by + 0.32, 0.0, 0.05, 0.55, W - 0.02, 'barn')
    if sides:
        for i in range(6):
            x = -L / 2 + 0.25 + i * (L - 0.5) / 5
            for s in (-1, 1): M.bx(x, by + 0.32, s * (W / 2 - 0.0), 0.05, 0.58, 0.012, 'iron')
        for s in (-1, 1): M.bx(0.0, by + 0.6, s * (W / 2 - 0.0), L, 0.03, 0.012, 'iron')
    # the seat on its springs, a footboard
    M.bx(L / 2 - 0.2, by + 0.75, 0.0, 0.42, 0.06, W - 0.05, 'wood'); M.bx(L / 2 - 0.36, by + 0.95, 0.0, 0.05, 0.32, W - 0.05, 'wood')
    for s in (-1, 1): tube(M, [(L / 2 - 0.25, by + 0.6, s * 0.5), (L / 2 - 0.2, by + 0.68, s * 0.5), (L / 2 - 0.25, by + 0.72, s * 0.5)], 0.008, 'iron', 5)
    obox(M, (L / 2 + 0.2, by + 0.25, 0.0), _n((0.5, -0.8, 0.0)), _n((0.8, 0.5, 0.0)), (0.0, 0.0, 1.0), 0.25, 0.015, W / 2 - 0.05, 'wood')
    M.bx(-L / 2 - 0.25, by + 0.2, 0.3, 0.5, 0.4, 0.4, 'wood')                                # a box
    lathe(M, [(0.0, by - 0.5), (0.16, by - 0.5), (0.19, by - 0.3), (0.16, by - 0.1), (0.0, by - 0.1)], 'wood', 'y', c=(-L / 2 - 0.25, 0.0, -0.35), segs=S(12, lod, 8))   # water barrel

def wagon_load(M, lod, kind, L):
    by, W = WAGON['bedY'], WAGON['W']
    if kind == 'covered':   # canvas over hickory bows, puckered at the ends
        for i in range(5):
            x = -L / 2 + 0.3 + i * (L - 0.6) / 4
            pts = [(x, by + 0.55 + math.sin(a) * 0.95, math.cos(a) * (W / 2 - 0.02)) for a in [k / 12 * PI for k in range(13)]]
            tube(M, pts, 0.02, 'wood', 6, up=(1.0, 0.0, 0.0))
        rings = []
        for i in range(9):
            t = i / 8; x = -L / 2 + 0.1 + (L - 0.2) * t; pinch = 1.0 - 0.18 * ((2 * t - 1) ** 8)
            rings.append(((x, by + 0.55, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), (W / 2 + 0.01) * pinch, 0.98 * pinch, 0.0, 2.0))
        loft(M, rings, 'canvas', S(20, lod, 12), caps=(False, False))
        for i in range(2):   # the ends gathered round a hole
            x = -L / 2 + 0.1 if i == 0 else L / 2 - 0.1
            ring(M, [(0.32 + math.cos(a) * 0.03, math.sin(a) * 0.03) for a in [k / 6 * TAU for k in range(6)]], 'canvas', 'x', c=(x, by + 0.85, 0.0), segs=S(16, lod, 8))
    elif kind == 'lumber':
        for i in range(4):
            for k in range(3): M.bx(0.0, by + 0.1 + k * 0.07, -0.5 + i * 0.33, L + 0.5, 0.06, 0.32, 'wood')
        for i in range(3): lathe(M, [(0.0, -L / 2 - 0.4), (0.2, -L / 2 - 0.4), (0.21, L / 2 + 0.4), (0.0, L / 2 + 0.4)], 'barkOak', 'x', c=(0.0, by + 0.45, -0.38 + i * 0.38), segs=S(12, lod, 8))
        for x in (0.6, -0.8): tube(M, [(x, by + 0.1, -0.7), (x, by + 0.72, -0.5), (x, by + 0.72, 0.5), (x, by + 0.1, 0.7)], 0.015, 'rope', 6)
    elif kind == 'ore':
        rbox(M, 0.0, by + 0.5, 0.0, L - 0.2, 0.3, W - 0.12, 0.05, 'ore')
        for i in range(10): obox(M, (-L / 2 + 0.4 + (i % 5) * (L - 0.8) / 4, by + 0.7, -0.3 + (i // 5) * 0.6), _n((1.0, 0.2 * (i % 3), 0.3)), _n((-0.2 * (i % 3), 1.0, 0.1)), _n((-0.3, -0.1, 1.0)), 0.16, 0.1, 0.14, 'ore')
    elif kind == 'farm':
        rbox(M, 0.0, by + 0.75, 0.0, L - 0.2, 0.7, W - 0.1, 0.12, 'hay'); rbox(M, 0.0, by + 1.2, 0.0, L - 0.6, 0.4, W - 0.3, 0.15, 'hay')

ROAD_PIECES = {
    'coach_body': (coach_body, {'vehicle': 'coach', 'role': 'body', 'rig': dict(COACH, seats=[[1.3, COACH['by'] + 1.52, -0.38, 'driver'], [1.3, COACH['by'] + 1.52, 0.38, 'guard'],
                     [0.55, COACH['by'] + 0.25, 0.4, 'passenger', PI], [-0.55, COACH['by'] + 0.25, -0.4, 'passenger', 0.0], [0.55, COACH['by'] + 0.25, -0.4, 'passenger', PI],
                     [-0.55, COACH['by'] + 0.25, 0.4, 'passenger', 0.0]], lamps=[[COACH['L'] / 2 + 0.13, COACH['by'] + 1.3, 0.86], [COACH['L'] / 2 + 0.13, COACH['by'] + 1.3, -0.86]],
                     lettering=[0.0, COACH['by'] + 1.32, COACH['W'] / 2 + 0.012], pivot=[0.0, 1.03, 0.0])}),
    'coach_gear': (coach_gear, {'vehicle': 'coach', 'role': 'gear'}),
    'coach_front': (coach_front, {'vehicle': 'coach', 'role': 'front'}),
    'wheel_coach_f': (W(carriage_wheel, r=0.55, spokes=12, tw=0.06, tt=0.012, fd=0.07, sw=(0.042, 0.032), hub=(0.1, 0.26), dish=0.06, heavy=True), {'role': 'wheel', 'r': 0.55}),
    'wheel_coach_r': (W(carriage_wheel, r=0.78, spokes=14, tw=0.065, tt=0.012, fd=0.08, sw=(0.045, 0.034), hub=(0.11, 0.28), dish=0.06, heavy=True), {'role': 'wheel', 'r': 0.78}),
    'wheel_wagon_f': (W(carriage_wheel, r=0.5, spokes=12, tw=0.07, tt=0.012, fd=0.075, sw=(0.045, 0.035), hub=(0.11, 0.3), dish=0.07, heavy=True), {'role': 'wheel', 'r': 0.5}),
    'wheel_wagon_r': (W(carriage_wheel, r=0.66, spokes=14, tw=0.075, tt=0.012, fd=0.08, sw=(0.048, 0.036), hub=(0.12, 0.32), dish=0.07, heavy=True), {'role': 'wheel', 'r': 0.66}),
    'wagon_front': (wagon_front, {'vehicle': 'wagon', 'role': 'front'}),
}
for _L, _tag in ((3.9, 'long'), (3.4, 'short')):
    ROAD_PIECES[f'wagon_gear_{_tag}'] = ((lambda L: lambda M, lod: wagon_gear(M, lod, L))(_L), {'vehicle': 'wagon', 'role': 'gear', 'L': _L})
    ROAD_PIECES[f'wagon_bed_{_tag}'] = ((lambda L: lambda M, lod: wagon_bed(M, lod, L))(_L), {'vehicle': 'wagon', 'role': 'body', 'L': _L,
                                        'rig': dict(WAGON, L=_L, fx=_L * 0.32, rx=-_L * 0.33, pivot=[0.0, 0.75, 0.0])})
for _k, _L in (('covered', 3.9), ('lumber', 3.9), ('ore', 3.4), ('farm', 3.9)):
    ROAD_PIECES[f'wagon_load_{_k}'] = ((lambda k, L: lambda M, lod: wagon_load(M, lod, k, L))(_k, _L), {'vehicle': 'wagon', 'role': 'load', 'kind': _k})
PIECES.update(ROAD_PIECES)


# ------------------------------------------------------------------ Blender objects, export, preview
def _mat(key):
    name = f'veh_{key}'
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = VIEW.get(key, (0.5, 0.5, 0.5, 1)); m.metallic = 1.0 if key in METAL else 0.0
    m.roughness = 0.35
    return m

def to_object(M, name, coll, lod):
    keys = sorted(set(M.m))
    me = bpy.data.meshes.get(name)
    if me: bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    me.from_pydata(M.v, [], M.f)
    for k in keys: me.materials.append(_mat(k))
    me.polygons.foreach_set('material_index', [keys.index(k) for k in M.m])
    att = me.attributes.new('sd_bev', 'INT', 'FACE'); att.data.foreach_set('value', [1 if b else 0 for b in M.b])
    me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bw = bm.edges.layers.float.get('bevel_weight_edge') or bm.edges.layers.float.new('bevel_weight_edge')
    fb = bm.faces.layers.int.get('sd_bev')
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        sharp = len(e.link_faces) != 2 or e.calc_face_angle(0.0) > math.radians(35)
        e.smooth = not sharp
        e[bw] = 1.0 if sharp and len(e.link_faces) == 2 and all(f[fb] for f in e.link_faces) else 0.0
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.get(name)
    if ob: bpy.data.objects.remove(ob)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    if lod == 0:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = BEVEL; b.segments = 1; b.limit_method = 'WEIGHT'
        b.harden_normals = True; b.use_clamp_overlap = True
    return ob

def _build_piece(fn, name, coll, lod):
    M = MB(lod); M.bev = False; fn(M, lod)   # only the big panels ask for bevelled edges (bevelled())
    if not M.f: return None, None
    ob = to_object(M, f'veh_{name}_L{lod}', coll, lod)
    return ob, mesh_arrays(ob)

def build_vehicles(names=None, export=True, preview=True):
    coll = bpy.data.collections.get('Vehicles') or bpy.data.collections.new('Vehicles')
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)
    out, report = {}, {}
    for name, (fn, meta) in PIECES.items():
        if names and name not in names: continue
        lods = []
        for lod in (0, 1):
            ob, groups = _build_piece(fn, name, coll, lod)
            if not groups: break
            lods.append(groups)
            ob.hide_viewport = lod == 1; ob.hide_render = lod == 1
        if not lods: continue
        out[name] = {'lods': lods, 'meta': meta}
        report[name] = [int(sum(len(g['index']) for g in G) // 3) for G in lods]
    size = write_kit(out, os.path.join(OUT, 'vehicles.sdk')) if export and not names else 0
    if preview: lay_out(coll)
    return {'pieces': len(out), 'tris': report, 'bytes': size}

def _place(name, parent, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0), coll=None):
    """A linked copy of a piece's LOD 0 object under `parent` (in the game frame), for the assembled previews."""
    src = bpy.data.objects.get(f'veh_{name}_L0')
    if not src: return None
    ob = src.copy(); ob.name = f'asm_{name}'
    (coll or src.users_collection[0]).objects.link(ob)
    ob.parent = parent; ob.location = loc; ob.rotation_euler = rot; ob.scale = scale
    ob.hide_viewport = False; ob.hide_render = False
    return ob

def _empty(name, parent=None, loc=(0.0, 0.0, 0.0), coll=None):
    e = bpy.data.objects.get(name)
    if e: bpy.data.objects.remove(e)
    e = bpy.data.objects.new(name, None); (coll or bpy.data.collections['Vehicles']).objects.link(e)
    e.parent = parent; e.location = loc
    return e

def assemble_buggy(kind='pianobox', top='hood', tyres='steel', lamps=True, at=(0.0, 0.0, 0.0), yaw=0.0):
    """Puts a buggy together the way the game does (VehicleKit.js), standing at `at` (Blender) turned by yaw."""
    for o in [o for o in bpy.data.objects if o.get('asm') == f'buggy_{kind}']: bpy.data.objects.remove(o)
    root = _empty(f'Asm_buggy_{kind}', loc=at); root.rotation_euler = (PI / 2, 0.0, yaw); root['asm'] = f'buggy_{kind}'
    rig = _rig_buggy(kind); lift = 0.03 if tyres == 'heavy' else 0.0; suf = {'rubber': '_rubber', 'heavy': '_heavy'}.get(tyres, '')
    objs = [_place(f'buggy_body_{kind}', root, (0.0, lift, 0.0)), _place(f'buggy_gear_{kind}', root, (0.0, lift, 0.0))]
    front = _empty(f'Asm_buggy_{kind}_front', root, (rig['fx'], lift, 0.0)); front['asm'] = f'buggy_{kind}'
    objs += [_place('buggy_front', front), _place('buggy_shafts', front)]
    sf, sr = rig['springs']['front'], rig['springs']['rear']
    objs.append(_place('buggy_spring', front, (0.0, sf[1], 0.0), scale=(1.0, sf[2] / rig['springH'], 1.0)))
    objs.append(_place('buggy_spring', root, (sr[0], sr[1] + lift, 0.0), scale=(1.0, sr[2] / rig['springH'], 1.0)))
    for (grp, x, nm, r) in ((front, 0.0, 'wheel_buggy_f' + suf, rig['rf'] + lift), (root, rig['rx'], 'wheel_buggy_r' + suf, rig['rr'] + lift)):
        objs.append(_place(nm, grp, (x, r, rig['tz'])))
        objs.append(_place(nm, grp, (x, r, -rig['tz']), rot=(0.0, PI, 0.0)))
    if top in ('hood', 'fringe'): objs.append(_place(f'buggy_{top}_{kind}', root, (0.0, lift, 0.0)))
    if lamps:
        L = rig['lamp']
        objs.append(_place('buggy_lamp', root, (L[0], L[1] + lift, L[2])))
        objs.append(_place('buggy_lamp', root, (L[0], L[1] + lift, -L[2]), scale=(1.0, 1.0, -1.0)))
    for o in objs:
        if o: o['asm'] = f'buggy_{kind}'
    return root.name

def assemble_car(kind='runabout', top='canopy', wheels='wire', boiler='flash', horn='bulb', lamps=True, at=(0.0, 0.0, 0.0), yaw=0.0):
    """Puts the steam runabout together the way the game does."""
    tag = f'car_{kind}'
    for o in [o for o in bpy.data.objects if o.get('asm') == tag]: bpy.data.objects.remove(o)
    root = _empty(f'Asm_{tag}', loc=at); root.rotation_euler = (PI / 2, 0.0, yaw); root['asm'] = tag
    rig = _rig_car(kind); dy = -0.02 if wheels == 'wire' else 0.0; r = rig['r'] + dy
    objs = [_place(f'car_body_{kind}', root, (0.0, dy, 0.0)), _place(f'car_gear_{kind}', root, (0.0, dy, 0.0))]
    for (x, y, z) in rig['springs']: objs.append(_place('car_spring', root, (x, y + dy, z)))
    wn = 'wheel_car_wire' if wheels == 'wire' else 'wheel_car_wood'
    for x, front in ((rig['fx'], True), (rig['rx'], False)):
        for s in (1, -1):
            objs.append(_place(wn, root, (x, r, s * rig['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
            objs.append(_place('car_fender_f' if front else 'car_fender_r', root, (x, r, s * rig['tz']), scale=(1.0, 1.0, s)))
    T = rig['tiller']; objs.append(_place('car_tiller', root, (T[0], T[1] + dy, T[2])))
    if boiler == 'high': objs.append(_place('car_boiler_high', root, (rig['sx'], dy, 0.0)))
    objs.append(_place('car_boiler_flash' if boiler == 'flash' else 'car_vent', root, (rig['stack'][0], dy, 0.0)))
    if horn == 'bulb': H = rig['horn']; objs.append(_place('car_horn_bulb', root, (H[0], H[1] + dy, H[2])))
    else: H = rig['whistle']; objs.append(_place('car_whistle', root, (H[0], H[1] + dy, H[2])))
    if top in ('hood', 'canopy'): objs.append(_place(f'car_{top}_{kind}', root, (0.0, dy, 0.0)))
    if lamps:
        L = rig['lamp']
        objs.append(_place('car_lamp', root, (L[0], L[1] + dy, L[2])))
        objs.append(_place('car_lamp', root, (L[0], L[1] + dy, -L[2]), scale=(1.0, 1.0, -1.0)))
    for o in objs:
        if o: o['asm'] = tag
    return root.name

def te_motion(theta):
    """Where the crank pin, the connecting rod and the crosshead are at crank angle theta (the game's formula)."""
    T = TE; kx, ky = T['crank']; rc, L = T['rc'], T['rod']
    px, py = kx + rc * math.cos(theta), ky + rc * math.sin(theta)
    cx = px + math.sqrt(max(1e-6, L * L - (py - ky) ** 2))
    return (px, py), cx, math.atan2(ky - py, cx - px)

def assemble_engine(wheels='plain', canopy=True, theta=0.6, steer=0.0, at=(0.0, 0.0, 0.0), yaw=0.0):
    tag = 'engine'
    for o in [o for o in bpy.data.objects if o.get('asm') == tag]: bpy.data.objects.remove(o)
    root = _empty('Asm_engine', loc=at); root.rotation_euler = (PI / 2, 0.0, yaw); root['asm'] = tag
    T = TE; objs = [_place('te_body', root), _place('te_canopy' if canopy else 'te_rails', root)]
    front = _empty('Asm_engine_front', root, (T['fx'], 0.0, 0.0)); front['asm'] = tag; front.rotation_euler = (0.0, steer, 0.0)
    objs.append(_place('te_front', front))
    fw = 'wheel_te_front_rubber' if wheels == 'rubber' else 'wheel_te_front'
    rw = {'strakes': 'wheel_te_rear_strakes', 'rubber': 'wheel_te_rear_rubber'}.get(wheels, 'wheel_te_rear')
    for s in (1, -1):
        objs.append(_place(fw, front, (0.0, T['rf'], s * T['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
        objs.append(_place(rw, root, (T['rx'], T['rr'], s * T['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
    kx, ky = T['crank']; (px, py), cx, ang = te_motion(theta)
    objs.append(_place('te_crank', root, (kx, ky, 0.0), rot=(0.0, 0.0, theta)))
    objs.append(_place('te_flywheel', root, (kx, ky, T['flyZ']), rot=(0.0, 0.0, theta)))
    objs.append(_place('te_counter', root, (T['counter'][0], T['counter'][1], 0.0), rot=(0.0, 0.0, -theta / 2)))
    objs.append(_place('te_conrod', root, (px, py, 0.0), rot=(0.0, 0.0, ang)))
    objs.append(_place('te_crosshead', root, (cx, ky, 0.0)))
    objs.append(_place('te_governor', root, (1.3, 2.17, -0.24), rot=(0.0, theta * 3, 0.0)))
    objs.append(_place('te_wheelsteer', root, (-1.5, 1.68, 0.45), rot=(steer * 6, 0.0, 0.0)))
    for o in objs:
        if o: o['asm'] = tag
    return root.name

def assemble_coach(at=(0.0, 0.0, 0.0), yaw=0.0):
    tag = 'coach'
    for o in [o for o in bpy.data.objects if o.get('asm') == tag]: bpy.data.objects.remove(o)
    root = _empty('Asm_coach', loc=at); root.rotation_euler = (PI / 2, 0.0, yaw); root['asm'] = tag
    C = COACH; objs = [_place('coach_body', root), _place('coach_gear', root)]
    front = _empty('Asm_coach_front', root, (C['fx'], 0.0, 0.0)); front['asm'] = tag
    objs.append(_place('coach_front', front))
    for s in (1, -1):
        objs.append(_place('wheel_coach_f', front, (0.0, C['rf'], s * C['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
        objs.append(_place('wheel_coach_r', root, (C['rx'], C['rr'], s * C['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
    for o in objs:
        if o: o['asm'] = tag
    return root.name

def assemble_wagon(kind='covered', at=(0.0, 0.0, 0.0), yaw=0.0):
    tag = f'wagon_{kind}'
    for o in [o for o in bpy.data.objects if o.get('asm') == tag]: bpy.data.objects.remove(o)
    root = _empty(f'Asm_{tag}', loc=at); root.rotation_euler = (PI / 2, 0.0, yaw); root['asm'] = tag
    L = 3.4 if kind == 'ore' else 3.9; t = 'short' if kind == 'ore' else 'long'
    objs = [_place(f'wagon_bed_{t}', root), _place(f'wagon_gear_{t}', root), _place(f'wagon_load_{kind}', root)]
    front = _empty(f'Asm_{tag}_front', root, (L * 0.32, 0.0, 0.0)); front['asm'] = tag
    objs.append(_place('wagon_front', front))
    for s in (1, -1):
        objs.append(_place('wheel_wagon_f', front, (0.0, WAGON['rf'], s * WAGON['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
        objs.append(_place('wheel_wagon_r', root, (-L * 0.33, WAGON['rr'], s * WAGON['tz']), rot=(0.0, 0.0 if s > 0 else PI, 0.0)))
    for o in objs:
        if o: o['asm'] = tag
    return root.name

def lay_out(coll):
    """Stands the LOD 0 wheels in a row (game Y up becomes Blender Z up, game +Z becomes Blender -Y)."""
    root = bpy.data.objects.get('VehPreview') or bpy.data.objects.new('VehPreview', None)
    if root.name not in coll.objects: coll.objects.link(root)
    root.rotation_euler = (PI / 2, 0, 0)
    x = 0.0
    for name, (fn, meta) in PIECES.items():
        ob = bpy.data.objects.get(f'veh_{name}_L0')
        if not ob: continue
        ob.parent = root
        if meta.get('role') == 'wheel':
            r = meta['r']; x += r + 0.05
            ob.location = (x, r, 0.0); x += r + 0.05
    return True

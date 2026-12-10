"""
Sundown Trail: small props modelled in Blender (Parts 23b-23d).

These are the things the new parts put in Eli's hands or in his way. Each one used to be a stack of boxes in code:
  jury_table, jury_chair    the long walnut table and the ladder-back chairs the twelve argue round (Part 23b)
  tin_can                   the can Eli keeps in the air with bullets (Part 23c, the Devil May Cry nods)
  sundae                    the Ashwater Hotel's strawberry sundae, in a footed glass with a long spoon (Part 23c)
  sandbag, sandbag_wall     one bag, and a low wall of them that keeps a flood out of a doorway (Part 23d)
  debris_logs, debris_planks, washout   what a washed-out road leaves behind: logs, broken boards, a mud bank (Part 23d)
  lumber_stack              new planks on bearers, a sawhorse and a nail keg: what mends it (Part 23d)

Frame: the game's (+Y up, metres). A piece stands on the ground at the origin and faces -Z where it has a front (a
chair's sitter looks along -Z). The can is centred on its middle, so it spins about it. Materials are the prop kit's
keys (src/world/PropKit.js): walnut, rope, wood, grey, bark, burlap, tin, label, cream, glass, ice, berry, syrup, leaf,
steel, iron, mud and stone. UVs are box-projected in metres, as in the building kit.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/prop_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_props"]()          # every piece at two LODs, exports assets/props/props.sdk, lays out a preview
"""
import bpy, bmesh, os, math, random

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/prop_kit.py"))
_vk = {'__name__': 'sd_vehicle_kit', '__file__': os.path.join(_HERE, 'vehicle_kit.py')}
exec(open(_vk['__file__'], encoding='utf-8').read(), _vk)   # borrows the vehicle kit's helpers (and through it the building kit's MB)
MB, mesh_arrays, write_kit = _vk['MB'], _vk['mesh_arrays'], _vk['write_kit']
tube, rod, lathe, ring, loft, frames, smooth = _vk['tube'], _vk['rod'], _vk['lathe'], _vk['ring'], _vk['loft'], _vk['frames'], _vk['smooth']
rbox, rbox_, cushion, obox, bar, S, rrect, circ = _vk['rbox'], _vk['rbox_'], _vk['cushion'], _vk['obox'], _vk['bar'], _vk['S'], _vk['rrect'], _vk['circ']
_n, _sub, _add, _cross, _lerp = _vk['_n'], _vk['_sub'], _vk['_add'], _vk['_cross'], _vk['_lerp']
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'props')
TAU, PI = math.tau, math.pi
BEVEL = 0.003
VIEW = {'walnut': (0.26, 0.14, 0.07, 1), 'rope': (0.62, 0.52, 0.34, 1), 'wood': (0.45, 0.33, 0.2, 1), 'grey': (0.42, 0.4, 0.36, 1),
        'bark': (0.2, 0.14, 0.09, 1), 'burlap': (0.55, 0.45, 0.3, 1), 'tin': (0.7, 0.7, 0.68, 1), 'label': (0.62, 0.12, 0.08, 1),
        'cream': (0.9, 0.85, 0.72, 1), 'glass': (0.75, 0.85, 0.9, 1), 'ice': (0.96, 0.9, 0.8, 1), 'berry': (0.7, 0.05, 0.1, 1),
        'syrup': (0.5, 0.02, 0.06, 1), 'leaf': (0.25, 0.42, 0.13, 1), 'steel': (0.6, 0.6, 0.62, 1), 'iron': (0.12, 0.11, 0.1, 1),
        'mud': (0.3, 0.23, 0.16, 1), 'stone': (0.45, 0.42, 0.38, 1)}


# ------------------------------------------------------------------ helpers
def lumpy(M, c, rx, ry, rz, mat, lod, seed=1, rough=0.12, segs=14):
    """A lumpy ellipsoid (a scoop of ice cream, a clod of mud): rings of a sphere with a seeded wobble."""
    rnd = random.Random(seed); rings_n = S(9, lod, 5); segs = S(segs, lod, 6)
    bumps = [(rnd.uniform(0, TAU), rnd.uniform(0, PI), rnd.uniform(0.4, 1.0)) for _ in range(5)]
    def k(a, b):
        return 1.0 + rough * sum(w * math.cos(3 * (a - a0)) * math.sin(2 * b + b0) for a0, b0, w in bumps) / 3
    rings = []
    for j in range(1, rings_n):
        b = j / rings_n * PI; y = math.cos(b); r = math.sin(b)
        rings.append(M.add_verts([(c[0] + rx * r * math.cos(i / segs * TAU) * k(i / segs * TAU, b), c[1] + ry * y * k(i / segs * TAU, b), c[2] + rz * r * math.sin(i / segs * TAU) * k(i / segs * TAU, b)) for i in range(segs)]))
    top = M.add_verts([(c[0], c[1] + ry, c[2])]); bot = M.add_verts([(c[0], c[1] - ry, c[2])])
    for i in range(segs): M.face([top, rings[0] + (i + 1) % segs, rings[0] + i], mat)
    for j in range(len(rings) - 1):
        a, b2 = rings[j], rings[j + 1]
        for i in range(segs):
            t = (i + 1) % segs; M.face([a + i, a + t, b2 + t, b2 + i], mat)
    for i in range(segs): M.face([rings[-1] + i, rings[-1] + (i + 1) % segs, bot], mat)

def turned(M, x, z, prof, mat, lod, segs=12):
    """A turned leg or post: an (r, h) profile about a vertical axis at (x, z)."""
    lathe(M, prof, mat, axis='y', c=(x, 0.0, z), segs=S(segs, lod, 6))

def plank(M, p0, p1, w, t, mat, up=(0.0, 1.0, 0.0), jag=0.0, seed=0):
    """A board from p0 to p1, w wide and t thick; jag > 0 snaps the far end off unevenly (a broken board)."""
    if jag <= 0: bar(M, p0, p1, w, t, mat, up); return
    rnd = random.Random(seed); L = math.dist(p0, p1); T = _n(_sub(p1, p0)); X = _n(_cross(up, T)); Y = _n(_cross(T, X))
    ends = [L - rnd.uniform(0, jag) for _ in range(4)]
    pts = []
    for (sx, sy, e) in ((-1, -1, ends[0]), (1, -1, ends[1]), (1, 1, ends[2]), (-1, 1, ends[3])):
        pts.append(tuple(p0[i] + X[i] * sx * w / 2 + Y[i] * sy * t / 2 for i in range(3)))
        pts.append(tuple(p0[i] + T[i] * e + X[i] * sx * w / 2 + Y[i] * sy * t / 2 for i in range(3)))
    i0 = M.add_verts([pts[0], pts[1], pts[7], pts[6], pts[2], pts[3], pts[5], pts[4]])   # in obox's corner order (normals are fixed on export)
    for q in ((4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)):
        M.face([i0 + k for k in q], mat)

def log(M, p0, p1, r, lod, seed=0, branches=2):
    """A log: bark round, cut wood at both ends, a few snapped-off branches."""
    rnd = random.Random(seed); segs = S(12, lod, 6)
    n = 6; pts = [_lerp(p0, p1, i / (n - 1)) for i in range(n)]
    pts = [(p[0], p[1] + (rnd.uniform(-0.02, 0.02) if 0 < i < n - 1 else 0), p[2]) for i, p in enumerate(pts)]
    rr = [r * (1.0 - 0.12 * i / (n - 1)) * rnd.uniform(0.96, 1.04) for i in range(n)]
    tube(M, pts, rr, 'bark', segs=segs, caps=(False, False))
    F = frames(pts)
    for end, (p, rad) in ((0, (pts[0], rr[0])), (1, (pts[-1], rr[-1]))):
        T, X, Y = F[0 if end == 0 else -1]
        ringp = [tuple(p[i] + (X[i] * math.cos(a) + Y[i] * math.sin(a)) * rad for i in range(3)) for a in (s / segs * TAU for s in range(segs))]
        idx = M.add_verts(ringp)
        M.face([idx + s for s in range(segs)][::-1] if end == 0 else [idx + s for s in range(segs)], 'wood')
    for b in range(branches):
        t = rnd.uniform(0.2, 0.8); p = _lerp(p0, p1, t); a = rnd.uniform(0, TAU)
        T, X, Y = F[int(t * (n - 1))]
        d = _n(tuple(X[i] * math.cos(a) + Y[i] * math.sin(a) + T[i] * 0.4 for i in range(3)))
        L = rnd.uniform(0.18, 0.4)
        tube(M, [p, _add(p, d, L)], [r * 0.32, r * 0.14], 'bark', segs=S(6, lod, 4))


# ------------------------------------------------------------------ the jury room
TABLE = {'L': 3.7, 'W': 0.78, 'H': 0.76}

def jury_table(M, lod):
    L, W, H = TABLE['L'], TABLE['W'], TABLE['H']
    rbox(M, 0, H - 0.02, 0, L, 0.04, W, 0.02, 'walnut', axis='y')                  # the top
    for z in (-W / 2 + 0.06, W / 2 - 0.06):                                          # the apron
        M.bx(0, H - 0.1, z, L - 0.22, 0.11, 0.022, 'walnut')
    for x in (-L / 2 + 0.1, L / 2 - 0.1):
        M.bx(x, H - 0.1, 0, 0.022, 0.11, W - 0.14, 'walnut')
    prof = [(0.0, 0.0), (0.024, 0.0), (0.028, 0.03), (0.02, 0.09), (0.026, 0.3), (0.031, 0.44), (0.021, 0.47), (0.027, 0.52), (0.022, 0.56), (0.0, 0.56)]
    for x in (-L / 2 + 0.1, 0.0, L / 2 - 0.1):
        for z in (-W / 2 + 0.07, W / 2 - 0.07):
            turned(M, x, z, prof, 'walnut', lod)
            M.bx(x, (0.56 + H - 0.04) / 2, z, 0.05, H - 0.04 - 0.56, 0.05, 'walnut')    # the square block under the apron
    rod(M, (-L / 2 + 0.1, 0.16, 0.0), (L / 2 - 0.1, 0.16, 0.0), 0.016, 'walnut', S(8, lod, 5))   # a stretcher end to end
    for x in (-L / 2 + 0.1, 0.0, L / 2 - 0.1):
        rod(M, (x, 0.16, -W / 2 + 0.07), (x, 0.16, W / 2 - 0.07), 0.014, 'walnut', S(8, lod, 5))

def jury_chair(M, lod):
    """A ladder-back chair with a rush seat: turned front legs, back posts that lean, three curved slats."""
    w, d, h = 0.44, 0.4, 0.45
    front = [(0.0, 0.0), (0.017, 0.0), (0.02, 0.05), (0.015, 0.16), (0.019, 0.3), (0.016, 0.43), (0.019, h + 0.03), (0.0, h + 0.045)]
    for x in (-w / 2 + 0.03, w / 2 - 0.03):
        turned(M, x, -d / 2 + 0.03, front, 'walnut', lod, 10)
        pts = [(x, 0.0, d / 2 - 0.03), (x, h, d / 2 - 0.02), (x, 0.7, d / 2 + 0.02), (x, 0.98, d / 2 + 0.07)]
        tube(M, smooth(pts, 3), [0.018, 0.018, 0.017, 0.017, 0.016, 0.016, 0.016, 0.016, 0.015, 0.012], 'walnut', segs=S(10, lod, 6))
        rod(M, (x, 0.14, -d / 2 + 0.03), (x, 0.14, d / 2 - 0.03), 0.009, 'walnut', S(6, lod, 4))
        rod(M, (x, h - 0.02, -d / 2 + 0.03), (x, h - 0.02, d / 2 - 0.025), 0.012, 'walnut', S(6, lod, 4))
    for z in (-d / 2 + 0.03, d / 2 - 0.025):
        rod(M, (-w / 2 + 0.03, h - 0.02, z), (w / 2 - 0.03, h - 0.02, z), 0.012, 'walnut', S(6, lod, 4))
    rod(M, (-w / 2 + 0.03, 0.2, -d / 2 + 0.03), (w / 2 - 0.03, 0.2, -d / 2 + 0.03), 0.009, 'walnut', S(6, lod, 4))
    cushion(M, 0, h + 0.005, 0, w - 0.05, 0.03, d - 0.05, 'rope', lod, bulge=0.25)     # the woven rush
    for k, y in enumerate((0.6, 0.74, 0.88)):                                            # slats, bowed back
        zc = d / 2 + 0.02 + (y - 0.6) * 0.18; n = S(6, lod, 3); bow = 0.025
        for i in range(n):
            a, b = i / n, (i + 1) / n
            xa, xb = -w / 2 + 0.03 + (w - 0.06) * a, -w / 2 + 0.03 + (w - 0.06) * b
            za, zb = zc + bow * math.sin(a * PI), zc + bow * math.sin(b * PI)
            bar(M, (xa, y, za), (xb, y, zb), 0.012, 0.06 - 0.008 * k, 'walnut')


# ------------------------------------------------------------------ the Devil May Cry nods
def tin_can(M, lod):
    """A three-inch can, centred on its middle: rolled rims, ribs, a lid set down inside, a printed label."""
    r, h = 0.038, 0.11; y0, y1 = -h / 2, h / 2; segs = S(20, lod, 10)
    prof = [(0.0, y0 + 0.004), (r - 0.003, y0 + 0.004), (r - 0.002, y0), (r + 0.0012, y0 + 0.002), (r, y0 + 0.006),
            (r, y0 + 0.016), (r + 0.0008, y0 + 0.019), (r, y0 + 0.022)]
    prof += [(r, y1 - 0.022), (r + 0.0008, y1 - 0.019), (r, y1 - 0.016), (r, y1 - 0.006), (r + 0.0012, y1 - 0.002), (r - 0.002, y1), (r - 0.003, y1 - 0.004), (0.0, y1 - 0.004)]
    lathe(M, prof, 'tin', axis='y', segs=segs)
    ring(M, [(r + 0.0004, y0 + 0.024), (r + 0.0006, y0 + 0.024), (r + 0.0006, y1 - 0.024), (r + 0.0004, y1 - 0.024)], 'label', axis='y', segs=segs)
    for yy in (y0 + 0.034, y1 - 0.04):
        ring(M, [(r + 0.0006, yy), (r + 0.0009, yy), (r + 0.0009, yy + 0.006), (r + 0.0006, yy + 0.006)], 'cream', axis='y', segs=segs)

def sundae(M, lod):
    """The Ashwater Hotel's strawberry sundae: a footed glass, three scoops, syrup, a strawberry and a long spoon."""
    segs = S(24, lod, 12)
    glass = [(0.0, 0.0), (0.045, 0.0), (0.046, 0.004), (0.03, 0.008), (0.009, 0.014), (0.007, 0.05), (0.009, 0.066),
             (0.016, 0.076), (0.034, 0.09), (0.05, 0.11), (0.058, 0.135), (0.06, 0.15), (0.056, 0.152),
             (0.054, 0.136), (0.046, 0.112), (0.03, 0.094), (0.0, 0.088)]
    lathe(M, glass, 'glass', axis='y', segs=segs)
    lathe(M, [(0.0, 0.09), (0.03, 0.096), (0.046, 0.114), (0.053, 0.134), (0.0, 0.14)], 'ice', axis='y', segs=segs)  # ice cream filling the bowl
    for (x, y, z, rad, sd) in ((-0.022, 0.158, 0.012, 0.034, 3), (0.024, 0.156, 0.006, 0.033, 5), (0.0, 0.19, -0.004, 0.031, 7)):
        lumpy(M, (x, y, z), rad, rad * 0.85, rad, 'ice', lod, seed=sd, rough=0.1)
    # strawberry syrup running over the scoops
    rnd = random.Random(11); pts = []
    for i in range(S(18, lod, 9)):
        a = i / 6 * TAU * 0.5; rr = 0.034 - i * 0.0008
        pts.append((math.cos(a) * rr * 0.9, 0.214 - i * 0.0038 + rnd.uniform(-0.002, 0.002), math.sin(a) * rr * 0.9))
    tube(M, pts, 0.0045, 'syrup', segs=S(6, lod, 4))
    for a in (0.5, 2.2, 4.1):
        tube(M, [(math.cos(a) * 0.048, 0.162, math.sin(a) * 0.048), (math.cos(a) * 0.056, 0.142, math.sin(a) * 0.056), (math.cos(a) * 0.057, 0.128, math.sin(a) * 0.057)], [0.004, 0.0035, 0.0015], 'syrup', segs=S(6, lod, 4))
    # the strawberry and its green cap
    lathe(M, [(0.0, 0.2), (0.008, 0.203), (0.014, 0.212), (0.015, 0.222), (0.012, 0.23), (0.0, 0.232)], 'berry', axis='y', c=(0.004, 0.0, -0.002), segs=S(12, lod, 6))
    for k in range(5):
        a = k / 5 * TAU
        bar(M, (0.004, 0.231, -0.002), (0.004 + math.cos(a) * 0.012, 0.229, -0.002 + math.sin(a) * 0.012), 0.004, 0.0012, 'leaf')
    # the long spoon, leaning on the rim
    tube(M, [(0.03, 0.165, 0.03), (0.06, 0.24, 0.06), (0.09, 0.31, 0.09)], 0.0022, 'steel', segs=S(6, lod, 4))
    lumpy(M, (0.026, 0.16, 0.026), 0.009, 0.003, 0.006, 'steel', lod, seed=2, rough=0.0, segs=10)


# ------------------------------------------------------------------ the Long Rain
def _bag(M, lod, c, yaw, L=0.55, H=0.16, D=0.33, seed=0):
    """One sandbag lying along its yaw: a slumped sack with a tied neck at one end."""
    rnd = random.Random(seed); segs = S(14, lod, 8); X = (math.cos(yaw), 0.0, -math.sin(yaw)); Z = (math.sin(yaw), 0.0, math.cos(yaw)); Y = (0.0, 1.0, 0.0)
    rings = []
    for k in range(6):
        t = k / 5; edge = math.sin(t * PI) ** 0.45
        p = tuple(c[i] + X[i] * (t - 0.5) * L for i in range(3))
        sag = 1 + 0.08 * math.sin(t * PI) + rnd.uniform(-0.03, 0.03)
        rings.append((p, Z, Y, D / 2 * (0.6 + 0.4 * edge) * sag, H / 2 * (0.55 + 0.45 * edge) * sag, H / 2 * (0.6 + 0.4 * edge), 3.4))
    loft(M, rings, 'burlap', segs)
    neck = tuple(c[i] + X[i] * L * 0.52 for i in range(3)); tip = tuple(c[i] + X[i] * L * 0.62 for i in range(3))
    tube(M, [neck, tip], [0.03, 0.045], 'burlap', segs=S(8, lod, 5))
    ring(M, [(0.026, -0.006), (0.031, -0.006), (0.031, 0.006), (0.026, 0.006)], 'rope', axis='x', c=neck, segs=S(8, lod, 5))

def sandbag(M, lod):
    _bag(M, lod, (0.0, 0.075, 0.0), 0.0)

def sandbag_wall(M, lod):
    """Three courses of sandbags, staggered like bricks: a low dam across a doorway, about two metres long."""
    rnd = random.Random(4); seed = 0
    for row, n in enumerate((4, 3, 2)):
        y = 0.07 + row * 0.135
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.5 + rnd.uniform(-0.03, 0.03)
            seed += 1
            _bag(M, lod, (x, y, rnd.uniform(-0.03, 0.03)), (PI if (i + row) % 2 else 0.0) + rnd.uniform(-0.08, 0.08), seed=seed)

def _mud(M, lod, cx, cz, rx, rz, h, seed):
    lumpy(M, (cx, -h * 0.15, cz), rx, h, rz, 'mud', lod, seed=seed, rough=0.18, segs=16)

def debris_logs(M, lod):
    """Drift a flood left on the road: three logs crossed over a bank of mud."""
    _mud(M, lod, 0.0, 0.0, 1.6, 0.9, 0.22, 3)
    log(M, (-1.5, 0.2, -0.3), (1.4, 0.28, 0.35), 0.16, lod, seed=1, branches=3)
    log(M, (-1.0, 0.18, 0.55), (1.2, 0.5, -0.4), 0.12, lod, seed=2, branches=2)
    log(M, (0.3, 0.12, -0.75), (1.6, 0.1, 0.1), 0.1, lod, seed=3, branches=1)

def debris_planks(M, lod):
    """A wrecked fence and a footbridge's boards, snapped and piled against a mud bank."""
    _mud(M, lod, 0.0, 0.0, 1.3, 0.8, 0.18, 5)
    rnd = random.Random(8)
    for i in range(7):
        a = rnd.uniform(-0.6, 0.6); L = rnd.uniform(1.0, 1.9); x0 = rnd.uniform(-1.1, 0.4); z0 = rnd.uniform(-0.6, 0.6); y0 = 0.12 + i * 0.03
        plank(M, (x0, y0, z0), (x0 + math.cos(a) * L, y0 + rnd.uniform(0.0, 0.25), z0 + math.sin(a) * L), 0.15, 0.025, 'grey' if i % 2 else 'wood', jag=0.25, seed=i)
    bar(M, (0.9, 0.0, 0.3), (0.75, 1.0, 0.25), 0.1, 0.1, 'grey')                        # a fence post, still standing
    plank(M, (0.85, 0.75, 0.25), (-0.3, 0.55, 0.6), 0.14, 0.025, 'grey', jag=0.3, seed=21)

def washout(M, lod):
    """Where the flood cut the road: a slumped, gullied bank of mud across it, clods and stones, roots and a broken
    culvert plank sticking out."""
    segs = S(22, lod, 10); rnd = random.Random(12)
    rings = []
    for k in range(9):
        t = k / 8; x = -2.1 + 4.2 * t; rough = rnd.uniform(0.85, 1.15); end = math.sin(t * PI) ** 0.6
        ph = [rnd.uniform(0, TAU) for _ in range(3)]
        radial = (lambda ph: (lambda a: 1.0 + 0.14 * math.sin(3 * a + ph[0]) + 0.08 * math.sin(5 * a + ph[1]) + 0.05 * math.sin(9 * a + ph[2])))(ph)
        rings.append(((x, -0.05, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), (0.35 + 0.65 * end) * rough, (0.08 + 0.2 * end) * rough, 0.12, 2.0, radial))
    loft(M, rings, 'mud', segs)
    for i in range(6):   # clods and stones thrown up on the road
        x = rnd.uniform(-1.8, 1.8); z = rnd.uniform(-1.1, 1.1); r = rnd.uniform(0.07, 0.16)
        lumpy(M, (x, r * 0.4, z), r * 1.3, r * 0.6, r, 'mud' if i % 3 else 'stone', lod, seed=40 + i, rough=0.2, segs=8)
    for i in range(5):
        x = rnd.uniform(-1.6, 1.6)
        tube(M, smooth([(x, 0.25, 0.5), (x + rnd.uniform(-0.2, 0.2), 0.05, 0.85), (x + rnd.uniform(-0.3, 0.3), -0.25, 0.95)], 3), [0.03, 0.025, 0.02, 0.016, 0.012, 0.01, 0.008], 'bark', segs=S(6, lod, 4))
    plank(M, (-0.6, 0.3, 0.4), (0.9, 0.05, 0.95), 0.25, 0.04, 'wood', jag=0.35, seed=31)

def lumber_stack(M, lod):
    """What mends a washout: planks stacked on bearers, a sawhorse, a keg of nails."""
    for z in (-0.45, 0.45):
        M.bx(0.0, 0.05, z, 0.1, 0.1, 0.1, 'grey')
        bar(M, (-1.3, 0.05, z), (1.3, 0.05, z), 0.1, 0.1, 'grey')
    for row in range(4):
        for i in range(4):
            x0 = -1.2 + (0.04 if row % 2 else 0.0)
            M.bx(x0 + 1.2, 0.1 + 0.0125 + row * 0.027, -0.36 + i * 0.24, 2.4, 0.025, 0.22, 'wood')
    # the sawhorse
    sx, sz = 2.0, 0.0
    bar(M, (sx - 0.45, 0.62, sz), (sx + 0.45, 0.62, sz), 0.09, 0.09, 'grey')
    for ex in (-0.38, 0.38):
        for dz in (-1, 1):
            bar(M, (sx + ex, 0.6, sz), (sx + ex * 1.05, 0.0, sz + dz * 0.28), 0.06, 0.04, 'grey', up=(1.0, 0.0, 0.0))
    # the nail keg: staves bellied out, two iron hoops
    kx, kz = 1.75, 0.65
    lathe(M, [(0.0, 0.0), (0.16, 0.0), (0.185, 0.2), (0.16, 0.4), (0.0, 0.4)], 'wood', axis='y', c=(kx, 0.0, kz), segs=S(16, lod, 8))
    for y in (0.06, 0.34):
        ring(M, [(0.168, y - 0.015), (0.176, y - 0.015), (0.176, y + 0.015), (0.168, y + 0.015)], 'iron', axis='y', c=(kx, 0.0, kz), segs=S(16, lod, 8))


PIECES = {
    'jury_table': (jury_table, {'kind': 'furniture', 'size': [TABLE['L'], TABLE['H'], TABLE['W']]}),
    'jury_chair': (jury_chair, {'kind': 'furniture', 'seat': 0.45}),
    'tin_can': (tin_can, {'kind': 'prop', 'radius': 0.038, 'height': 0.11}),
    'sundae': (sundae, {'kind': 'prop'}),
    'sandbag': (sandbag, {'kind': 'flood'}),
    'sandbag_wall': (sandbag_wall, {'kind': 'flood', 'length': 2.0}),
    'debris_logs': (debris_logs, {'kind': 'flood', 'radius': 1.8}),
    'debris_planks': (debris_planks, {'kind': 'flood', 'radius': 1.5}),
    'washout': (washout, {'kind': 'flood', 'length': 4.0}),
    'lumber_stack': (lumber_stack, {'kind': 'flood'}),
}


# ------------------------------------------------------------------ Blender objects, export, preview
def _mat(key):
    name = f'prp_{key}'
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = VIEW.get(key, (0.5, 0.5, 0.5, 1))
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
        b = ob.modifiers.new('bevel', 'BEVEL'); b.width = BEVEL; b.segments = 1; b.limit_method = 'WEIGHT'
        b.harden_normals = True; b.use_clamp_overlap = True
    return ob

def build_props(names=None, export=True, preview=True):
    coll = bpy.data.collections.get('Props') or bpy.data.collections.new('Props')
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)
    out, report = {}, {}
    for name, (fn, meta) in PIECES.items():
        if names and name not in names: continue
        lods = []
        for lod in (0, 1):
            M = MB(lod); M.bev = False; fn(M, lod)
            if not M.f: break
            ob = to_object(M, f'prp_{name}_L{lod}', coll, lod)
            lods.append(mesh_arrays(ob))
            ob.hide_viewport = lod == 1; ob.hide_render = lod == 1
        if not lods: continue
        out[name] = {'lods': lods, 'meta': meta}
        report[name] = [int(sum(len(g['index']) for g in G) // 3) for G in lods]
    size = write_kit(out, os.path.join(OUT, 'props.sdk')) if export and not names else 0
    if preview: lay_out(coll)
    return {'pieces': len(out), 'tris': report, 'bytes': size}

def lay_out(coll):
    """Stands the LOD 0 pieces in a row in Blender's Z-up world (the game frame is Y-up), for a look."""
    x = 0.0
    for name in PIECES:
        ob = bpy.data.objects.get(f'prp_{name}_L0')
        if not ob: continue
        ob.rotation_euler = (PI / 2, 0.0, 0.0)
        w = max(0.4, ob.dimensions.x)
        ob.location = (x + w / 2, 0.0, 0.0); x += w + 0.6
    return x

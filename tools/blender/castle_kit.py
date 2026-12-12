"""
Sundown Trail: Falkenrath, the castle town above the great falls (Part 26b), modelled in Blender.

Count Otto von Falkenrath came west with Bavarian money and silver from the Greywind lodes, and built what he
remembered of home on the crag beside the falls: a castle of grey granite with blue slate cones, and below its gate a
town of half-timbered houses round a fountain. These are its parts; the game (src/town/CastleTown.js) puts them
together on the crag and the plateau, and adds the suspension bridge's cables, the cobbles and the people.

  tower           round corner tower: battered plinth, string courses, arrow slits, a ring of corbels and a flared
                  blue slate cone with a gilt finial and a pennant
  tower_slim      the Falcon Tower: tall and slender, a gallery near the top, arched windows, a taller cone
  turret          a corbelled bartizan (the keep's corners and the houses' corner towers)
  wall            8 m of curtain wall: battered foot, wall walk, crenellated parapet with capped merlons, slits
  gatehouse       the gate: a vaulted passage, two half-round towers with cones, machicolations, a raised portcullis,
                  open oak doors, the Falkenrath arms over the arch and two banners
  keep            the donjon: quoins, string courses, arched windows on three floors, a hipped slate roof with dormers,
                  four bartizans, two tall chimneys, a door up three steps
  hall            the great hall: buttresses, tall pointed windows with mullions, a rose window, a bell-cote
  house_a/b/c/d   half-timbered houses: stone ground floors, jettied upper floors framed in dark oak (posts, sills,
                  braces, St Andrew's crosses), leaded windows with shutters and flower boxes, steep roofs, chimneys;
                  a: two floors, gable to the street; b: tall and narrow, two jetties; c: the inn, wide, side gable
                  with dormers and an arched doorway; d: a corner house with a turret
  fountain        the square's fountain: an octagonal basin, a column with a bowl and the bronze falcon
  well            a round well with a little roof, a winch and a bucket
  pylon           a suspension bridge tower: two battered stone legs joined by a pointed arch, iron cable saddles
  deck            3 m of the bridge's deck: stringers, planks, posts, rails and the hanger clamps
  banner          a long heraldic banner on an iron bar
  terrace         a 6 m retaining wall with a coping, for the town's terraces

Frame: the game's (+Y up, metres). Each piece stands on the ground at its origin; its front (gate, door, street side)
faces +Z. Walls run along X. Foundations go 8 m below the ground so a piece on a slope never shows daylight under it.
Materials are the castle kit's keys (src/town/CastleTown.js): stone, stoneDark, slate, roof (slate or clay per house),
plaster (tinted per house), timber, wood, iron, gold, glass, flag, flagGold, flowers, leaf, water, bronze, void.
UVs are box-projected in metres, as in the building kit.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/castle_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_castle"]()          # every piece at two LODs, exports assets/buildings/castle.sdk, lays out a preview
"""
import os, math, random

try:
    import bpy, bmesh
except ImportError:      # the node tests run the geometry without Blender
    bpy = bmesh = None

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/castle_kit.py"))
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'buildings')
TAU, PI = math.tau, math.pi
BEVEL = 0.012
FOUND = -8.0   # foundations reach this far below the ground
VIEW = {'stone': (0.55, 0.53, 0.5, 1), 'stoneDark': (0.36, 0.35, 0.33, 1), 'slate': (0.22, 0.27, 0.34, 1), 'roof': (0.25, 0.3, 0.38, 1),
        'plaster': (0.88, 0.84, 0.74, 1), 'timber': (0.2, 0.13, 0.08, 1), 'wood': (0.42, 0.3, 0.19, 1), 'iron': (0.1, 0.1, 0.11, 1),
        'gold': (0.8, 0.62, 0.2, 1), 'glass': (0.08, 0.12, 0.16, 1), 'flag': (0.55, 0.08, 0.1, 1), 'flagGold': (0.8, 0.62, 0.2, 1),
        'flowers': (0.8, 0.15, 0.2, 1), 'leaf': (0.2, 0.4, 0.12, 1), 'water': (0.3, 0.55, 0.6, 1), 'bronze': (0.3, 0.42, 0.34, 1), 'void': (0.02, 0.02, 0.02, 1)}


# ------------------------------------------------------------------ mesh building (the building kit's MB, standalone)
class MB:
    """Collects closed solids (verts, faces, a material key per face) for one piece."""
    def __init__(self, lod=0):
        self.v, self.f, self.m, self.b, self.lod = [], [], [], [], lod
        self.xf = None      # the local transform (at() sets it)
        self.stack = []     # outer transforms (push() / pop()), applied after xf, innermost first
        self.bev = False

    def _p(self, p):
        if self.xf: p = self.xf(p)
        for f in reversed(self.stack): p = f(p)
        return tuple(p)

    def push(self, dx=0.0, dy=0.0, dz=0.0, ang=0.0):
        """Places what follows (including pieces that use at() inside) rotated by ang about Y and moved by (dx, dy, dz)."""
        c, s_ = math.cos(ang), math.sin(ang)
        self.stack.append(lambda p: (dx + p[0] * c + p[2] * s_, dy + p[1], dz - p[0] * s_ + p[2] * c))
        saved = self.xf; self.xf = None; return saved

    def pop(self, saved=None):
        self.stack.pop(); self.xf = saved

    def add_verts(self, pts):
        i0 = len(self.v); self.v.extend(self._p(p) for p in pts); return i0

    def face(self, idx, mat):
        self.f.append(tuple(idx)); self.m.append(mat); self.b.append(self.bev)

    def box(self, x0, y0, z0, x1, y1, z1, mat):
        if x0 > x1: x0, x1 = x1, x0
        if y0 > y1: y0, y1 = y1, y0
        if z0 > z1: z0, z1 = z1, z0
        i = self.add_verts([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
        for q in ((4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)):
            self.face([i + k for k in q], mat)

    def bx(self, cx, cy, cz, w, h, d, mat):
        self.box(cx - w / 2, cy - h / 2, cz - d / 2, cx + w / 2, cy + h / 2, cz + d / 2, mat)

    def prism(self, outline, a0, a1, axis, mat):
        """Extrudes a closed 2D outline (counter-clockwise) between a0 and a1. axis 'z': (x, y); 'x': (z, y); 'y': (x, z)."""
        n = len(outline)
        def P(u, v, a):
            return (u, v, a) if axis == 'z' else (a, v, u) if axis == 'x' else (u, a, v)
        i0 = self.add_verts([P(u, v, a0) for u, v in outline]); i1 = self.add_verts([P(u, v, a1) for u, v in outline])
        self.face([i0 + k for k in range(n)], mat); self.face([i1 + k for k in range(n)], mat)
        for k in range(n):
            j = (k + 1) % n; self.face([i0 + k, i0 + j, i1 + j, i1 + k], mat)

    def lathe(self, prof, segs, mat, cx=0.0, cz=0.0, cy=0.0, a0=0.0):
        """Turns an (r, y) profile (bottom to top) about a vertical axis through (cx, cy, cz). r = 0 ends close on the axis."""
        rings, pole = [], {}
        for k, (r, h) in enumerate(prof):
            if r <= 1e-6: pole[k] = self.add_verts([(cx, cy + h, cz)]); rings.append(None); continue
            rings.append(self.add_verts([(cx + math.cos(a0 + s / segs * TAU) * r, cy + h, cz + math.sin(a0 + s / segs * TAU) * r) for s in range(segs)]))
        for k in range(len(prof) - 1):
            a, b = rings[k], rings[k + 1]
            if a is not None and b is not None:
                for s in range(segs): t = (s + 1) % segs; self.face([a + s, a + t, b + t, b + s], mat)
            elif a is None and b is not None:
                for s in range(segs): self.face([pole[k], b + (s + 1) % segs, b + s], mat)
            elif a is not None and b is None:
                for s in range(segs): self.face([a + s, a + (s + 1) % segs, pole[k + 1]], mat)
        if rings[0] is not None: self.face([rings[0] + s for s in range(segs)][::-1], mat)
        if rings[-1] is not None: self.face([rings[-1] + s for s in range(segs)], mat)

    def lathe_closed(self, prof, segs, mat, cx=0.0, cz=0.0, cy=0.0):
        """Turns a closed (r, y) loop (all r > 0) into a solid ring: a washer, a gallery floor, a well's wall."""
        rings = [self.add_verts([(cx + math.cos(s / segs * TAU) * r, cy + h, cz + math.sin(s / segs * TAU) * r) for s in range(segs)]) for r, h in prof]
        for k in range(len(prof)):
            a, b = rings[k], rings[(k + 1) % len(prof)]
            for s in range(segs): t = (s + 1) % segs; self.face([a + s, a + t, b + t, b + s], mat)


def S(n, lod, lo=4):
    """Segment count by level of detail."""
    return max(lo, int(round(n * (0.5 if lod else 1.0))))


def at(M, ang, cx, cz, dy=0.0):
    """M.xf that rotates local points about Y by ang (local +Z turns to (sin ang, 0, cos ang)) and moves them to (cx, dy, cz)."""
    c, s = math.cos(ang), math.sin(ang)
    M.xf = lambda p: (cx + p[0] * c + p[2] * s, dy + p[1], cz - p[0] * s + p[2] * c)


def bar(M, p0, p1, w, t, mat, up=(0.0, 1.0, 0.0)):
    """A beam of width w and thickness t between two points (w across, t along 'up' x direction)."""
    d = [p1[i] - p0[i] for i in range(3)]; L = math.sqrt(sum(x * x for x in d)) or 1.0; d = [x / L for x in d]
    side = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]
    sl = math.sqrt(sum(x * x for x in side))
    if sl < 1e-6: side = [1.0, 0.0, 0.0]; sl = 1.0
    side = [x / sl for x in side]
    nrm = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]]
    pts = []
    for e in (p0, p1):
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            pts.append(tuple(e[i] + side[i] * a * w / 2 + nrm[i] * b * t / 2 for i in range(3)))
    i = M.add_verts(pts)
    for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        M.face([i + k for k in q], mat)


def ring_sector(M, cx, cz, r0, r1, a0, a1, y0, y1, mat, n):
    """A solid piece of a ring (a merlon on a round tower, a gallery floor)."""
    out = [(cx + math.cos(a0 + (a1 - a0) * k / n) * r1, cz + math.sin(a0 + (a1 - a0) * k / n) * r1) for k in range(n + 1)]
    inn = [(cx + math.cos(a1 - (a1 - a0) * k / n) * r0, cz + math.sin(a1 - (a1 - a0) * k / n) * r0) for k in range(n + 1)]
    M.prism(out + inn, y0, y1, 'y', mat)


def sphere(M, cx, cy, cz, r, mat, segs=10, rings=6, sy=1.0):
    prof = [(0, -r * sy)] + [(math.sin(PI * k / rings) * r, -math.cos(PI * k / rings) * r * sy) for k in range(1, rings)] + [(0, r * sy)]
    M.lathe(prof, segs, mat, cx, cz, cy)


def arch_pts(cx, y_spring, half, rise, n, pointed=False):
    """Points along an arch from the left springing to the right one: round (an ellipse) or pointed (Gothic)."""
    pts = []
    for k in range(n + 1):
        t = k / n
        if pointed:
            u = -1.0 + 2.0 * t; a = abs(u)
            pts.append((cx + u * half, y_spring + rise * (0.5 * math.sqrt(max(0.0, 1.0 - a)) + 0.5 * math.sqrt(max(0.0, 1.0 - a * a)))))
        else:
            ang = PI * (1 - t); pts.append((cx + math.cos(ang) * half, y_spring + math.sin(ang) * rise))
    return pts


def window(M, lod, cx, cy, z, w, h, arched=True, pointed=False, frame=0.16, sill=True, mullion=False, shutters=False, box=False, glass='glass', fr='stoneDark'):
    """A window on a wall facing +Z whose face is at z: dark glass a little in, a stone surround a little proud,
    optionally a sill, a mullion, shutters folded back and a flower box. (cx, cy) is the bottom middle of the opening."""
    n = S(10, lod, 4)
    spring = cy + h - (w / 2 if arched else 0)
    if arched:
        top = arch_pts(cx, spring, w / 2, w / 2 * (1.25 if pointed else 1.0), n, pointed)
        out = [(cx - w / 2, cy), (cx + w / 2, cy)] + top[::-1]
        M.prism(out, z - 0.06, z + 0.01, 'z', glass)
        topo = arch_pts(cx, spring, w / 2 + frame, w / 2 * (1.25 if pointed else 1.0) + frame, n, pointed)
        for k in range(n):  # the arch ring as small solid blocks
            M.prism([top[k], top[k + 1], topo[k + 1], topo[k]], z, z + 0.07, 'z', fr)
        M.box(cx - w / 2 - frame, cy, z, cx - w / 2, spring, z + 0.07, fr)
        M.box(cx + w / 2, cy, z, cx + w / 2 + frame, spring, z + 0.07, fr)
    else:
        M.box(cx - w / 2, cy, z - 0.06, cx + w / 2, cy + h, z + 0.01, glass)
        M.box(cx - w / 2 - frame, cy, z, cx - w / 2, cy + h + frame, z + 0.07, fr)
        M.box(cx + w / 2, cy, z, cx + w / 2 + frame, cy + h + frame, z + 0.07, fr)
        M.box(cx - w / 2, cy + h, z, cx + w / 2, cy + h + frame, z + 0.07, fr)
    if sill: M.box(cx - w / 2 - frame - 0.05, cy - 0.12, z, cx + w / 2 + frame + 0.05, cy, z + 0.16, fr)
    if mullion:
        M.box(cx - 0.04, cy, z, cx + 0.04, spring + (w / 2 if arched else 0) * 0.9, z + 0.05, fr)
        if lod == 0: M.box(cx - w / 2, cy + h * 0.45, z, cx + w / 2, cy + h * 0.45 + 0.05, z + 0.04, fr)
    if shutters:
        sw = w / 2 + 0.04
        for side in (-1, 1):
            x0 = cx + side * (w / 2 + frame + 0.02); x1 = x0 + side * sw
            M.box(min(x0, x1), cy, z + 0.02, max(x0, x1), cy + h, z + 0.07, 'wood')
            if lod == 0:
                for k in range(1, 4): M.box(min(x0, x1) + 0.03, cy + h * k / 4 - 0.02, z + 0.07, max(x0, x1) - 0.03, cy + h * k / 4 + 0.02, z + 0.09, 'wood')
    if box:
        M.box(cx - w / 2 - 0.1, cy - 0.32, z + 0.02, cx + w / 2 + 0.1, cy - 0.08, z + 0.32, 'wood')
        rnd = random.Random(int(cx * 100 + cy * 10)); k = max(3, int(w / 0.18))
        for i in range(k):
            fx = cx - w / 2 + (i + 0.5) * w / k
            sphere(M, fx, cy - 0.02 + rnd.uniform(0, 0.08), z + 0.17 + rnd.uniform(-0.05, 0.05), 0.11 + rnd.uniform(0, 0.04), 'flowers' if i % 3 else 'leaf', S(6, lod, 4), 3)


def slit(M, cx, cy, z, h=1.3):
    """An arrow slit on a wall facing +Z: a dark slot in a stone surround."""
    M.box(cx - 0.07, cy, z - 0.04, cx + 0.07, cy + h, z + 0.02, 'void')
    M.box(cx - 0.32, cy - 0.12, z, cx - 0.07, cy + h + 0.12, z + 0.08, 'stoneDark')
    M.box(cx + 0.07, cy - 0.12, z, cx + 0.32, cy + h + 0.12, z + 0.08, 'stoneDark')
    M.box(cx - 0.07, cy + h, z, cx + 0.07, cy + h + 0.12, z + 0.08, 'stoneDark')
    M.box(cx - 0.07, cy - 0.12, z, cx + 0.07, cy, z + 0.08, 'stoneDark')


def merlons(M, x0, x1, z0, z1, y0, h=1.1, w=1.2, gap=0.85, cap=True):
    """Merlons along X (from x0 to x1) on a parapet whose top is at y0, between z0 and z1."""
    L = x1 - x0; n = max(1, int(round((L + gap) / (w + gap)))); step = L / n; ww = step - gap
    for k in range(n):
        a = x0 + k * step + gap / 2; b = a + ww
        M.box(a, y0, z0, b, y0 + h, z1, 'stone')
        if cap: M.box(a - 0.06, y0 + h, z0 - 0.06, b + 0.06, y0 + h + 0.16, z1 + 0.06, 'stoneDark')


def cone_roof(M, lod, cx, cz, y, R, H, mat='slate', segs=None, flare=0.35, finial=True, pennant=False):
    """A flared cone roof whose eave sits at y with radius R, rising H; a gilt finial and an optional pennant."""
    n = segs or S(28, lod, 12)
    prof = [(R + flare, y - 0.15), (R + flare, y + 0.08), (R + flare * 0.25, y + 0.55), (R * 0.68, y + H * 0.4), (R * 0.3, y + H * 0.82), (0, y + H)]
    M.lathe(prof, n, mat, cx, cz)
    if finial:
        M.lathe([(0.07, y + H - 0.4), (0.07, y + H + 0.9)], S(8, lod, 4), 'iron', cx, cz)
        sphere(M, cx, y + H + 0.3, cz, 0.17, 'gold', S(10, lod, 6), S(6, lod, 4))
        sphere(M, cx, y + H + 0.95, cz, 0.08, 'gold', S(8, lod, 4), 4)
    if pennant:
        top = y + H + (2.4 if finial else 1.6)
        M.lathe([(0.045, y + H + 0.5), (0.045, top)], S(6, lod, 4), 'iron', cx, cz)
        nseg = S(6, lod, 3)
        for k in range(nseg):  # a swallow-tailed pennant flying east (+X), a little wave in it
            u0, u1 = k / nseg * 2.2, (k + 1) / nseg * 2.2
            def wy(u): return math.sin(u * 2.4) * 0.12
            h0, h1 = 0.45 * (1 - u0 / 2.6), 0.45 * (1 - u1 / 2.6)
            M.prism([(cx + u0, top - 0.05 - h0 * 2 + wy(u0)), (cx + u1, top - 0.05 - h1 * 2 + wy(u1)), (cx + u1, top - 0.05 + wy(u1)), (cx + u0, top - 0.05 + wy(u0))],
                    cz - 0.015, cz + 0.015, 'z', 'flag')


def corbel_ring(M, lod, cx, cz, R, y, n, proj=0.55, h=0.8, w=0.36):
    if lod: M.lathe([(R + proj * 0.5, y), (R + proj, y + h)], S(n, lod, 8), 'stoneDark', cx, cz); return
    for k in range(n):
        a = k / n * TAU
        at(M, a, cx, cz)
        # a corbel: stepped blocks sticking out of the wall, wider at the top (local +Z is outward)
        M.box(-w / 2, y, R - 0.2, w / 2, y + h * 0.4, R + proj * 0.45, 'stoneDark')
        M.box(-w / 2, y + h * 0.4, R - 0.2, w / 2, y + h * 0.72, R + proj * 0.75, 'stoneDark')
        M.box(-w / 2, y + h * 0.72, R - 0.2, w / 2, y + h, R + proj, 'stoneDark')
        M.xf = None


# ------------------------------------------------------------------ the castle
def p_tower(M, lod, R=3.6, H=17.0, roof=9.5, gallery=False, windows=2, slits_at=(5.0, 10.0)):
    n = S(32, lod, 14)
    M.lathe([(R + 0.7, FOUND), (R + 0.7, 0.2), (R + 0.06, 2.4), (R, 2.6), (R, H - 1.5)], n, 'stone')
    for y in (2.6, 7.6, 12.6)[: 1 + int(H > 9) + int(H > 14)]:
        M.lathe([(R + 0.13, y), (R + 0.13, y + 0.28)], n, 'stoneDark')
    corbel_ring(M, lod, 0.0, 0.0, R, H - 1.5, S(22, lod, 10), 0.55, 0.8)
    M.lathe([(R + 0.55, H - 0.72), (R + 0.55, H)], n, 'stone')                       # the corbelled wall top
    if gallery:  # a gallery round the tower a little below the top, on brackets, with an iron rail
        gy = H - 5.2
        M.lathe_closed([(R - 0.1, gy), (R + 1.1, gy), (R + 1.1, gy + 0.25), (R - 0.1, gy + 0.25)], S(32, lod, 12), 'stoneDark')
        for k in range(S(16, lod, 8)):
            a = k / S(16, lod, 8) * TAU; at(M, a, 0, 0)
            M.box(-0.12, gy - 0.7, R - 0.1, 0.12, gy, R + 0.8, 'stoneDark')
            M.box(-0.03, gy + 0.25, R + 1.0, 0.03, gy + 1.15, R + 1.06, 'iron')
            M.xf = None
        M.lathe([(R + 1.05, gy + 1.1), (R + 1.05, gy + 1.17)], S(32, lod, 12), 'iron')
    cone_roof(M, lod, 0.0, 0.0, H, R + 0.55, roof, pennant=True)
    for k, y in enumerate(slits_at):
        if y > H - 3: continue
        for j in range(5):
            a = (j / 5 + k * 0.1) * TAU; at(M, a, 0, 0); slit(M, 0.0, y, R - 0.02); M.xf = None
    for j in range(windows):  # arched windows high up, facing out
        a = (0.25 + j / max(1, windows)) * TAU; at(M, a, 0, 0)
        window(M, lod, 0.0, H - 4.4 if not gallery else H - 3.8, R - 0.04, 0.8, 1.7, arched=True, frame=0.18, sill=True)
        M.xf = None


def p_tower_slim(M, lod):
    p_tower(M, lod, R=2.8, H=26.0, roof=11.5, gallery=True, windows=3, slits_at=(5.0, 10.0, 15.0))


def p_turret(M, lod, R=1.25, h=3.6, roof=4.2):
    n = S(20, lod, 10)
    M.lathe([(0.12, -2.2), (R * 0.55, -1.4), (R * 0.88, -0.55), (R, 0.0), (R, h)], n, 'stone')
    M.lathe([(R + 0.08, h - 0.3), (R + 0.08, h)], n, 'stoneDark')
    for j in range(3):
        a = (j / 3) * TAU; at(M, a, 0, 0); slit(M, 0.0, 1.0, R - 0.02, 1.0); M.xf = None
    cone_roof(M, lod, 0, 0, h, R + 0.05, roof, flare=0.25, segs=S(20, lod, 10))


def p_wall(M, lod, L=8.0, H=10.0, T=2.4):
    x0, x1 = -L / 2, L / 2
    M.box(x0, FOUND, -T / 2, x1, H, T / 2, 'stone')
    M.prism([(T / 2, FOUND), (T / 2 + 0.8, FOUND), (T / 2 + 0.8, 0.0), (T / 2, 2.2)][::-1], x0, x1, 'x', 'stone')     # battered foot
    M.box(x0, H - 0.6, T / 2, x1, H - 0.32, T / 2 + 0.12, 'stoneDark')                                                 # string course
    M.box(x0, H, T / 2 - 0.62, x1, H + 1.15, T / 2, 'stone')                                                            # outer parapet
    merlons(M, x0, x1, T / 2 - 0.62, T / 2, H + 1.15)
    M.box(x0, H, -T / 2, x1, H + 0.75, -T / 2 + 0.42, 'stone')                                                          # inner parapet
    M.box(x0, H + 0.75, -T / 2 - 0.04, x1, H + 0.87, -T / 2 + 0.46, 'stoneDark')
    for cx in (-L / 4, L / 4): slit(M, cx, H - 3.0, T / 2 - 0.02)


def p_gatehouse(M, lod):
    W, D, H, gw, gs = 12.0, 9.0, 13.0, 4.2, 3.4
    n = S(12, lod, 6)
    arch = arch_pts(0.0, gs, gw / 2, gw / 2 * 0.95, n)
    outline = [(-W / 2, FOUND), (-gw / 2, FOUND), (-gw / 2, gs)] + arch[1:-1] + [(gw / 2, gs), (gw / 2, FOUND), (W / 2, FOUND), (W / 2, H), (-W / 2, H)]
    M.prism(outline, -D / 2, D / 2, 'z', 'stone')
    # the arch voussoirs round the opening on both faces
    archo = arch_pts(0.0, gs, gw / 2 + 0.45, gw / 2 * 0.95 + 0.45, n)
    for face, dz in ((D / 2, 0.08), (-D / 2, -0.08)):
        for k in range(n):
            a, b, A, B = arch[k], arch[k + 1], archo[k], archo[k + 1]
            M.prism([a, b, B, A], min(face, face + dz), max(face, face + dz), 'z', 'stoneDark')
    # towers flanking the gate
    for sx in (-1, 1):
        cx, cz, R = sx * (gw / 2 + 2.9), D / 2 - 0.6, 3.0
        M.lathe([(R + 0.6, FOUND), (R + 0.6, 0.2), (R + 0.05, 2.2), (R, 2.4), (R, H + 0.4)], S(28, lod, 12), 'stone', cx, cz)
        M.lathe([(R + 0.12, 6.0), (R + 0.12, 6.28)], S(28, lod, 12), 'stoneDark', cx, cz)
        corbel_ring(M, lod, cx, cz, R, H + 0.4, S(18, lod, 8), 0.5, 0.75)
        M.lathe([(R + 0.5, H + 1.15), (R + 0.5, H + 1.8)], S(28, lod, 12), 'stone', cx, cz)
        cone_roof(M, lod, cx, cz, H + 1.8, R + 0.5, 7.0, pennant=sx > 0)
        for y in (4.0, 8.5):
            for j in range(3):
                at(M, (j - 1) * 0.9 + 0.35 * sx, cx, cz); slit(M, 0.0, y, R - 0.02); M.xf = None
    # machicolation gallery over the gate
    M.box(-gw / 2 - 0.7, H - 2.6, D / 2, gw / 2 + 0.7, H - 0.5, D / 2 + 0.85, 'stone')
    for k in range(S(7, lod, 4)):
        x = -gw / 2 - 0.5 + k * (gw + 1.0) / (S(7, lod, 4) - 1)
        M.box(x - 0.16, H - 3.4, D / 2, x + 0.16, H - 2.6, D / 2 + 0.75, 'stoneDark')
    # parapets and merlons round the top
    for z0, z1 in ((D / 2 - 0.6, D / 2), (-D / 2, -D / 2 + 0.6)):
        M.box(-W / 2, H, z0, W / 2, H + 1.1, z1, 'stone'); merlons(M, -W / 2, W / 2, z0, z1, H + 1.1)
    for sx in (-1, 1):
        M.box(sx * W / 2 - (0.6 if sx > 0 else 0), H, -D / 2, sx * W / 2 + (0.6 if sx < 0 else 0), H + 1.1, D / 2, 'stone')
    # the arms over the arch: a shield with a falcon in relief
    sy = gs + gw / 2 + 1.6
    M.prism([(-0.75, sy + 0.9), (0.75, sy + 0.9), (0.75, sy - 0.1), (0.0, sy - 0.95), (-0.75, sy - 0.1)][::-1], D / 2 + 0.85, D / 2 + 1.0, 'z', 'stoneDark')
    M.prism([(-0.62, sy + 0.78), (0.62, sy + 0.78), (0.62, sy - 0.06), (0.0, sy - 0.8), (-0.62, sy - 0.06)][::-1], D / 2 + 1.0, D / 2 + 1.05, 'z', 'flag')
    M.prism([(0.0, sy + 0.55), (0.5, sy + 0.1), (0.15, sy + 0.05), (0.0, sy - 0.5), (-0.15, sy + 0.05), (-0.5, sy + 0.1)], D / 2 + 1.05, D / 2 + 1.09, 'z', 'flagGold')
    # the portcullis, raised into its slot, and the oak doors standing open against the passage walls
    pz = D / 2 - 1.3; py0 = gs + 0.4
    for k in range(S(11, lod, 6)):
        x = -gw / 2 + 0.2 + k * (gw - 0.4) / (S(11, lod, 6) - 1)
        M.box(x - 0.045, py0 - 0.25, pz - 0.045, x + 0.045, gs + gw / 2 * 0.95 + 0.5, pz + 0.045, 'iron')
        M.prism([(x - 0.045, py0 - 0.25), (x + 0.045, py0 - 0.25), (x, py0 - 0.6)], pz - 0.04, pz + 0.04, 'z', 'iron')
    for y in (py0 + 0.3, py0 + 1.1, py0 + 1.9):
        M.box(-gw / 2 + 0.1, y, pz - 0.06, gw / 2 - 0.1, y + 0.08, pz + 0.06, 'iron')
    for sx in (-1, 1):
        x = sx * (gw / 2 - 0.12)
        M.box(x - 0.08, 0.0, -D / 2 + 0.4, x + 0.08, gs + 1.2, -D / 2 + 0.4 + gw / 2 - 0.05, 'wood')
        for y in (0.6, 1.9, 3.2):
            M.box(x - 0.11, y, -D / 2 + 0.45, x + 0.11, y + 0.1, -D / 2 + 0.35 + gw / 2 - 0.1, 'iron')
    # banners either side of the gate
    for sx in (-1, 1): p_banner_at(M, lod, sx * (gw / 2 + 1.2), H - 2.8, D / 2 + 0.05, 0.9, 3.0)


def p_banner_at(M, lod, cx, top, z, w, h):
    M.box(cx - w / 2 - 0.12, top - 0.05, z, cx + w / 2 + 0.12, top + 0.05, z + 0.25, 'iron')
    n = S(6, lod, 3)
    for k in range(n):
        y0, y1 = top - h * k / n, top - h * (k + 1) / n
        dz0, dz1 = 0.3 + 0.07 * math.sin(k * 1.3), 0.3 + 0.07 * math.sin((k + 1) * 1.3)
        M.prism([(cx - w / 2, y1), (cx + w / 2, y1), (cx + w / 2, y0), (cx - w / 2, y0)], z + (dz0 + dz1) / 2 - 0.02, z + (dz0 + dz1) / 2 + 0.02, 'z', 'flag')
    M.prism([(cx - w / 2, top - h), (cx + w / 2, top - h), (cx, top - h - 0.45)], z + 0.28, z + 0.32, 'z', 'flag')
    if lod == 0:
        M.box(cx - w / 2 + 0.08, top - h, z + 0.31, cx - w / 2 + 0.16, top - 0.1, z + 0.34, 'flagGold')
        M.box(cx + w / 2 - 0.16, top - h, z + 0.31, cx + w / 2 - 0.08, top - 0.1, z + 0.34, 'flagGold')
        M.prism([(cx, top - h * 0.3), (cx + 0.3, top - h * 0.48), (cx, top - h * 0.62), (cx - 0.3, top - h * 0.48)], z + 0.31, z + 0.34, 'z', 'flagGold')


def p_banner(M, lod):
    p_banner_at(M, lod, 0.0, 4.0, 0.0, 1.2, 3.6)


def hipped_roof(M, x0, x1, z0, z1, y, rise, mat, ridge_along='x'):
    """A hipped roof (closed solid) over the rectangle, ridge along the longer side."""
    W, D = x1 - x0, z1 - z0; cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    if ridge_along == 'x':
        r = max(0.0, (W - D) / 2); a, b = (cx - r, y + rise, cz), (cx + r, y + rise, cz)
    else:
        r = max(0.0, (D - W) / 2); a, b = (cx, y + rise, cz - r), (cx, y + rise, cz + r)
    i = M.add_verts([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), a, b])
    if ridge_along == 'x':
        M.face([i + 3, i + 2, i + 5, i + 4], mat); M.face([i + 1, i + 0, i + 4, i + 5], mat)
        M.face([i + 0, i + 3, i + 4], mat); M.face([i + 2, i + 1, i + 5], mat)
    else:
        M.face([i + 0, i + 3, i + 5, i + 4], mat); M.face([i + 2, i + 1, i + 4, i + 5], mat)
        M.face([i + 1, i + 0, i + 4], mat); M.face([i + 3, i + 2, i + 5], mat)
    M.face([i + 0, i + 1, i + 2, i + 3], mat)


def gable_roof(M, x0, x1, z0, z1, y, rise, mat, ridge_along='x', thick=0.0):
    """A gable roof as a closed triangular prism (ridge along X or Z)."""
    if ridge_along == 'x':
        cz = (z0 + z1) / 2; M.prism([(z1, y), (cz, y + rise), (z0, y)], x0, x1, 'x', mat)
    else:
        cx = (x0 + x1) / 2; M.prism([(x0, y), (x1, y), (cx, y + rise)], z0, z1, 'z', mat)


def quoins(M, x, z, sx, sz, y0, y1):
    k, y = 0, y0
    while y < y1 - 0.2:
        h = 0.48 if k % 2 == 0 else 0.38; L = 0.85 if k % 2 == 0 else 0.5
        M.box(min(x, x - sx * L), y, min(z, z + sz * 0.05), max(x, x - sx * L), y + h, max(z, z + sz * 0.05), 'stoneDark')
        M.box(min(x, x + sx * 0.05), y, min(z, z - sz * (0.5 if k % 2 == 0 else 0.85)), max(x, x + sx * 0.05), y + h, max(z, z - sz * (0.5 if k % 2 == 0 else 0.85)), 'stoneDark')
        y += h + 0.02; k += 1


def p_keep(M, lod):
    W, D, H, R = 13.0, 11.0, 22.0, 11.0
    M.box(-W / 2, FOUND, -D / 2, W / 2, H, D / 2, 'stone')
    M.box(-W / 2 - 0.45, FOUND, -D / 2 - 0.45, W / 2 + 0.45, 1.0, D / 2 + 0.45, 'stoneDark')
    for y in (7.4, 14.4):
        M.box(-W / 2 - 0.12, y, -D / 2 - 0.12, W / 2 + 0.12, y + 0.3, D / 2 + 0.12, 'stoneDark')
    M.box(-W / 2 - 0.3, H - 0.55, -D / 2 - 0.3, W / 2 + 0.3, H, D / 2 + 0.3, 'stoneDark')        # eaves course
    if lod == 0:
        for sx in (-1, 1):
            for sz in (-1, 1): quoins(M, sx * W / 2, sz * D / 2, sx, sz, 1.0, H - 0.6)
    hipped_roof(M, -W / 2 - 0.55, W / 2 + 0.55, -D / 2 - 0.55, D / 2 + 0.55, H - 0.05, R, 'slate', 'x')
    # dormers on the long slopes
    run = D / 2 + 0.55
    for sz in (-1, 1):
        for dx in (-3.2, 3.2):
            y0 = H + 2.2; zf = sz * (run * (1 - (y0 - H) / R) + 0.25)
            z_in = sz * 1.0
            M.box(dx - 0.95, y0, min(zf, z_in), dx + 0.95, y0 + 2.0, max(zf, z_in), 'stone')
            gable_roof(M, dx - 1.25, dx + 1.25, min(zf + sz * 0.35, z_in), max(zf + sz * 0.35, z_in), y0 + 2.0, 1.3, 'slate', 'z')
            if sz > 0: window(M, lod, dx, y0 + 0.35, zf, 0.8, 1.25, arched=True, frame=0.12, sill=False)
            else:
                at(M, PI, 0, 0); window(M, lod, -dx, y0 + 0.35, -zf, 0.8, 1.25, arched=True, frame=0.12, sill=False); M.xf = None
    # chimneys through the roof
    for dx in (-4.0, 4.0):
        M.box(dx - 0.5, H, -0.5, dx + 0.5, H + R + 1.2, 0.5, 'stone')
        M.box(dx - 0.62, H + R + 1.2, -0.62, dx + 0.62, H + R + 1.45, 0.62, 'stoneDark')
        for k in (-1, 1): M.lathe([(0.14, H + R + 1.45), (0.12, H + R + 1.95)], S(8, lod, 4), 'stoneDark', dx + k * 0.24, 0.0)
    # windows: front (+Z) and back, three floors; sides two each
    for face in (1, -1):
        at(M, 0 if face > 0 else PI, 0, 0)
        for (y, xs, w, h) in ((3.2, (-3.6, 3.6), 0.8, 1.4), (9.4, (-4.2, 0.0, 4.2), 1.0, 2.4), (16.4, (-4.2, 0.0, 4.2), 1.0, 2.4)):
            for x in xs:
                if face > 0 and y < 5 and abs(x) < 1: continue
                window(M, lod, x, y, D / 2 - 0.02, w, h, arched=True, frame=0.2, mullion=w >= 1.0)
        M.xf = None
    for face in (1, -1):
        at(M, face * PI / 2, 0, 0)
        for (y, xs) in ((9.4, (-2.4, 2.4)), (16.4, (-2.4, 2.4))):
            for x in xs: window(M, lod, x, y, W / 2 - 0.02, 1.0, 2.4, arched=True, frame=0.2, mullion=True)
        M.xf = None
    # the door up three steps
    for k in range(3): M.box(-1.7, -0.5, D / 2, 1.7, 0.18 * (k + 1), D / 2 + 0.2 + (3 - k) * 0.38, 'stoneDark')
    n = S(10, lod, 5)
    arch = arch_pts(0.0, 2.6, 0.85, 0.85, n)
    M.prism([(-0.85, 0.54), (0.85, 0.54), (0.85, 2.6)] + arch[1:-1][::-1] + [(-0.85, 2.6)], D / 2 - 0.12, D / 2 + 0.02, 'z', 'wood')
    archo = arch_pts(0.0, 2.6, 1.25, 1.25, n)
    for k in range(n):
        M.prism([arch[k], arch[k + 1], archo[k + 1], archo[k]], D / 2, D / 2 + 0.1, 'z', 'stoneDark')
    M.box(-1.25, 0.54, D / 2, -0.85, 2.6, D / 2 + 0.1, 'stoneDark'); M.box(0.85, 0.54, D / 2, 1.25, 2.6, D / 2 + 0.1, 'stoneDark')
    for y in (1.0, 2.0): M.box(-0.8, y, D / 2 + 0.02, 0.8, y + 0.08, D / 2 + 0.06, 'iron')
    # bartizans at the corners
    for sx in (-1, 1):
        for sz in (-1, 1):
            sv = M.push(sx * (W / 2 + 0.25), H - 4.2, sz * (D / 2 + 0.25))
            p_turret(M, lod, 1.35, 4.0, 4.6)
            M.pop(sv)
    p_banner_at(M, lod, 0.0, 13.6, D / 2 + 0.02, 1.4, 4.4)


def p_hall(M, lod):
    L, D, H, R = 18.0, 8.5, 9.5, 7.5
    M.box(-L / 2, FOUND, -D / 2, L / 2, H, D / 2, 'stone')
    M.box(-L / 2 - 0.3, FOUND, -D / 2 - 0.3, L / 2 + 0.3, 0.8, D / 2 + 0.3, 'stoneDark')
    gable_roof(M, -L / 2 - 0.45, L / 2 + 0.45, -D / 2 - 0.55, D / 2 + 0.55, H - 0.1, R, 'slate', 'x')
    for sx in (-1, 1):   # gable walls
        M.prism([(D / 2, H - 0.1), (0.0, H + R - 0.6), (-D / 2, H - 0.1)], min(sx * L / 2, sx * (L / 2 - 0.4)), max(sx * L / 2, sx * (L / 2 - 0.4)), 'x', 'stone')
    xs = (-6.75, -2.25, 2.25, 6.75)
    for face in (1, -1):
        at(M, 0 if face > 0 else PI, 0, 0)
        for x in xs:
            if face > 0 and abs(x - 2.25) < 0.1: continue
            window(M, lod, x, 2.6, D / 2 - 0.02, 1.5, 5.0, arched=True, pointed=True, frame=0.2, mullion=True)
        for bxp in (-9.0, -4.5, 0.0, 4.5, 9.0):   # buttresses
            M.box(bxp - 0.4, FOUND, D / 2 - 0.1, bxp + 0.4, H - 1.6, D / 2 + 0.9, 'stone')
            M.prism([(D / 2 - 0.1, H - 1.6), (D / 2 + 0.9, H - 1.6), (D / 2 - 0.1, H - 0.2)][::-1], bxp - 0.4, bxp + 0.4, 'x', 'stoneDark')
            M.box(bxp - 0.48, 3.0, D / 2 + 0.85, bxp + 0.48, 3.25, D / 2 + 1.0, 'stoneDark')
        M.xf = None
    # the door to the yard (+Z), pointed arch
    n = S(10, lod, 5); arch = arch_pts(2.25, 3.0, 1.0, 1.25, n, pointed=True)
    M.prism([(1.25, 0.0), (3.25, 0.0), (3.25, 3.0)] + arch[1:-1][::-1] + [(1.25, 3.0)], D / 2 - 0.12, D / 2 + 0.02, 'z', 'wood')
    archo = arch_pts(2.25, 3.0, 1.35, 1.6, n, pointed=True)
    for k in range(n): M.prism([arch[k], arch[k + 1], archo[k + 1], archo[k]], D / 2, D / 2 + 0.12, 'z', 'stoneDark')
    # the rose window in the east gable, a bell-cote on the west one
    rc = (L / 2 + 0.04, H + 2.0, 0.0); rn = S(20, lod, 10)
    for k in range(rn):
        a0, a1 = k / rn * TAU, (k + 1) / rn * TAU
        M.prism([(math.cos(a0) * 1.0, rc[1] + math.sin(a0) * 1.0), (math.cos(a1) * 1.0, rc[1] + math.sin(a1) * 1.0), (math.cos(a1) * 1.25, rc[1] + math.sin(a1) * 1.25), (math.cos(a0) * 1.25, rc[1] + math.sin(a0) * 1.25)][::-1],
                L / 2, L / 2 + 0.12, 'x', 'stoneDark')
    M.prism([(math.cos(k / rn * TAU) * 1.0, rc[1] + math.sin(k / rn * TAU) * 1.0) for k in range(rn)][::-1], L / 2 - 0.05, L / 2 + 0.03, 'x', 'glass')
    M.box(L / 2, rc[1] - 0.04, -1.0, L / 2 + 0.1, rc[1] + 0.04, 1.0, 'stoneDark')
    M.box(L / 2, rc[1] - 1.0, -0.04, L / 2 + 0.1, rc[1] + 1.0, 0.04, 'stoneDark')
    bx = -L / 2 + 0.2
    M.box(bx - 0.3, H + R - 1.6, -0.9, bx + 0.3, H + R + 1.2, 0.9, 'stone')
    M.box(bx - 0.31, H + R - 0.4, -0.45, bx + 0.31, H + R + 0.7, 0.45, 'void')
    gable_roof(M, bx - 0.5, bx + 0.5, -1.15, 1.15, H + R + 1.2, 0.9, 'slate', 'x')
    sphere(M, bx, H + R + 0.1, 0.0, 0.32, 'bronze', S(10, lod, 6), 5, 1.15)


# ------------------------------------------------------------------ half-timbered houses
def frame_wall(M, lod, x0, x1, y0, y1, z, face=1, windows=(), pattern='cross', post=1.25, t=0.2):
    """Oak framing proud of a plaster wall in the plane z (facing +Z if face > 0): sill and plate, posts, braces or
    St Andrew's crosses in the panels without windows, and the windows themselves with shutters and flower boxes."""
    d = 0.06 * face; zz0, zz1 = (z, z + d) if face > 0 else (z + d, z)
    M.box(x0, y0, zz0, x1, y0 + t, zz1, 'timber'); M.box(x0, y1 - t, zz0, x1, y1, zz1, 'timber')
    n = max(2, int(round((x1 - x0) / post))); xs = [x0 + (x1 - x0) * k / n for k in range(n + 1)]
    for k, x in enumerate(xs):
        a, b = (x, x + t) if k == 0 else (x - t, x) if k == n else (x - t / 2, x + t / 2)
        M.box(a, y0 + t, zz0, b, y1 - t, zz1, 'timber')
    mid = (y0 + y1) / 2
    for k in range(n):
        a, b = xs[k] + (t if k == 0 else t / 2), xs[k + 1] - (t if k == n - 1 else t / 2)
        win = [w for w in windows if a - 0.05 <= w[0] <= b + 0.05]
        if win:
            for (wx, wy, ww, wh) in win:
                M.box(a, wy - 0.12, zz0, b, wy, zz1, 'timber')
                M.box(a, wy + wh, zz0, b, wy + wh + 0.12, zz1, 'timber')
                if face > 0: window(M, lod, wx, wy, z, ww, wh, arched=False, frame=0.06, sill=False, shutters=True, box=wy > 2.5, fr='timber')
            continue
        if pattern == 'none' or (lod and pattern != 'cross'): continue
        if pattern == 'cross' or (pattern == 'mix' and k % 2 == 0):
            bar(M, (a, y0 + t, z + d / 2), (b, y1 - t, z + d / 2), t * 0.8, abs(d), 'timber', (0, 0, 1))
            bar(M, (b, y0 + t, z + d / 2), (a, y1 - t, z + d / 2), t * 0.8, abs(d), 'timber', (0, 0, 1))
        else:
            M.box(a, mid - t / 2, zz0, b, mid + t / 2, zz1, 'timber')
            bar(M, (a, y0 + t, z + d / 2), (b, mid, z + d / 2), t * 0.8, abs(d), 'timber', (0, 0, 1))


def chimney(M, x, z, y0, y1):
    M.box(x - 0.45, y0, z - 0.45, x + 0.45, y1, z + 0.45, 'stone')
    M.box(x - 0.55, y1, z - 0.55, x + 0.55, y1 + 0.18, z + 0.55, 'stoneDark')
    M.box(x - 0.18, y1 + 0.18, z - 0.18, x + 0.18, y1 + 0.55, z + 0.18, 'stoneDark')


def house_door(M, lod, x, z, w=1.1, h=2.2, arch=True):
    n = S(8, lod, 4)
    top = arch_pts(x, h - w / 2, w / 2, w / 2, n) if arch else [(x - w / 2, h), (x + w / 2, h)]
    M.prism([(x - w / 2, 0.0), (x + w / 2, 0.0)] + ([(x + w / 2, h - w / 2)] + top[1:-1][::-1] + [(x - w / 2, h - w / 2)] if arch else [(x + w / 2, h), (x - w / 2, h)]), z - 0.1, z + 0.02, 'z', 'wood')
    if arch:
        to = arch_pts(x, h - w / 2, w / 2 + 0.25, w / 2 + 0.25, n)
        for k in range(n): M.prism([top[k], top[k + 1], to[k + 1], to[k]], z, z + 0.1, 'z', 'stoneDark')
        M.box(x - w / 2 - 0.25, 0.0, z, x - w / 2, h - w / 2, z + 0.1, 'stoneDark'); M.box(x + w / 2, 0.0, z, x + w / 2 + 0.25, h - w / 2, z + 0.1, 'stoneDark')
    M.box(x - w / 2 - 0.3, -0.25, z, x + w / 2 + 0.3, 0.15, z + 0.45, 'stoneDark')
    M.box(x + w / 2 - 0.22, 1.0, z + 0.02, x + w / 2 - 0.14, 1.08, z + 0.07, 'iron')


def timber_house(M, lod, W, D, floors, gable='front', pitch=56.0, roof_mat='roof', ground='stone', door_x=0.0, door_arch=True, chimney_at=None,
                 dormers=0, ground_windows=(), corner_turret=False, sign=False, jetty=0.42):
    """Floors: list of storey heights; the ground floor is stone (or plaster), the upper ones are framed and jettied."""
    y = 0.0; x0, x1, z0, z1 = -W / 2, W / 2, -D / 2, D / 2
    gh = floors[0]
    M.box(x0, FOUND, z0, x1, gh, z1, ground)
    M.box(x0 - 0.06, FOUND, z0 - 0.06, x1 + 0.06, 0.45, z1 + 0.06, 'stoneDark')
    house_door(M, lod, door_x, z1, 1.15, 2.3, door_arch)
    for (wx, wy, ww, wh) in ground_windows: window(M, lod, wx, wy, z1, ww, wh, arched=False, frame=0.12, shutters=True)
    if sign:
        M.box(door_x + 0.9, gh - 0.55, z1, door_x + 0.98, gh - 0.45, z1 + 1.15, 'iron')
        M.box(door_x + 0.94, gh - 1.45, z1 + 0.35, door_x + 0.96, gh - 0.6, z1 + 1.05, 'wood')
    y = gh; ex = 0.0
    for k, h in enumerate(floors[1:]):
        ex += jetty
        a0, a1 = z0 - ex, z1 + ex
        M.box(x0 + 0.02, y - 0.22, a0 + 0.05, x1 - 0.02, y, a1 - 0.05, 'timber')                    # floor frame over the jetty
        if lod == 0:
            for j in range(int(W / 0.5)):                                                            # joist ends
                jx = x0 + 0.25 + j * 0.5
                M.box(jx - 0.08, y - 0.38, a1 - 0.3, jx + 0.08, y - 0.18, a1 + 0.02, 'timber')
        M.box(x0, y, a0, x1, y + h, a1, 'plaster')
        cols = max(2, int(round(W / 1.25)))
        wins = []
        for c in range(cols):
            cx = x0 + (c + 0.5) * W / cols
            if (c % 2 == 0) != (cols % 2 == 0) or cols <= 2: wins.append((cx, y + 0.95, 0.72, 1.15))
        if not wins: wins = [(0.0, y + 0.95, 0.72, 1.15)]
        frame_wall(M, lod, x0, x1, y, y + h, a1, 1, windows=wins, pattern='cross' if k % 2 == 0 else 'mix')
        at(M, PI, 0, 0); frame_wall(M, lod, -x1, -x0, y, y + h, -a0, 1, windows=wins[:1], pattern='mix'); M.xf = None
        at(M, PI / 2, 0, 0); frame_wall(M, lod, -a1, -a0, y, y + h, x1, 1, windows=[(0.0, y + 0.95, 0.66, 1.05)], pattern='mix'); M.xf = None
        at(M, -PI / 2, 0, 0); frame_wall(M, lod, a0, a1, y, y + h, -x0, 1, windows=(), pattern='cross'); M.xf = None
        y += h
    zf0, zf1 = z0 - ex, z1 + ex
    rad = math.radians(pitch)
    if gable == 'front':   # ridge along Z: the gable faces the street
        rise = (W / 2 + 0.5) * math.tan(rad)
        gable_roof(M, x0 - 0.5, x1 + 0.5, zf0 - 0.45, zf1 + 0.45, y - 0.05, rise, roof_mat, 'z')
        for face, zz in ((1, zf1), (-1, zf0)):  # framed gable triangles
            M.prism([(x0, y), (x1, y), (0.0, y + rise - 0.55)], min(zz, zz - face * 0.3), max(zz, zz - face * 0.3), 'z', 'plaster')
            dz = 0.06 * face; za, zb = (zz, zz + dz) if face > 0 else (zz + dz, zz)
            M.box(x0, y, za, x1, y + 0.2, zb, 'timber')
            M.box(-0.1, y + 0.2, za, 0.1, y + rise - 0.7, zb, 'timber')
            bar(M, (x0 + 0.3, y + 0.2, zz + dz / 2), (-0.1, y + rise * 0.55, zz + dz / 2), 0.16, abs(dz), 'timber', (0, 0, 1))
            bar(M, (x1 - 0.3, y + 0.2, zz + dz / 2), (0.1, y + rise * 0.55, zz + dz / 2), 0.16, abs(dz), 'timber', (0, 0, 1))
            if face > 0: window(M, lod, -0.9, y + 0.7, zz, 0.55, 0.85, arched=False, frame=0.05, sill=False, shutters=False, fr='timber'); window(M, lod, 0.9, y + 0.7, zz, 0.55, 0.85, arched=False, frame=0.05, sill=False, fr='timber')
            if lod == 0 and face > 0: window(M, lod, 0.0, y + rise * 0.55, zz, 0.4, 0.6, arched=True, frame=0.05, sill=False, fr='timber')
        cz = chimney_at if chimney_at is not None else zf0 * 0.4
        chimney(M, x0 + W * 0.28, cz, y, y + rise + 0.6)
    else:                  # ridge along X: eaves to the street
        rise = (D / 2 + ex + 0.5) * math.tan(rad) * 0.9
        gable_roof(M, x0 - 0.45, x1 + 0.45, zf0 - 0.5, zf1 + 0.5, y - 0.05, rise, roof_mat, 'x')
        for face, xx in ((1, x1), (-1, x0)):
            M.prism([(zf1, y), (0.0, y + rise - 0.55), (zf0, y)], min(xx, xx - face * 0.3), max(xx, xx - face * 0.3), 'x', 'plaster')
            dx = 0.06 * face; xa, xb = (xx, xx + dx) if face > 0 else (xx + dx, xx)
            M.box(xa, y, zf0, xb, y + 0.2, zf1, 'timber')
            M.box(xa, y + 0.2, -0.1, xb, y + rise - 0.7, 0.1, 'timber')
        run = D / 2 + ex + 0.5
        for j in range(dormers):
            dxp = x0 + W * (j + 1) / (dormers + 1)
            y0 = y + rise * 0.18; zf = run * (1 - (y0 - y) / rise) + 0.2
            M.box(dxp - 0.75, y0, 0.5, dxp + 0.75, y0 + 1.55, zf, 'plaster')
            frame_wall(M, lod, dxp - 0.75, dxp + 0.75, y0, y0 + 1.55, zf, 1, windows=[(dxp, y0 + 0.35, 0.7, 0.95)], pattern='none', post=1.5, t=0.14)
            gable_roof(M, dxp - 1.0, dxp + 1.0, 0.4, zf + 0.35, y0 + 1.55, 1.05, roof_mat, 'z')
        chimney(M, x0 + W * 0.22, -0.4, y, y + rise + 0.7)
        chimney(M, x1 - W * 0.22, -0.4, y, y + rise + 0.7)
    if corner_turret:
        sv = M.push(x1 + 0.35, floors[0] + 0.4, zf1 + 0.35)
        p_turret(M, lod, 1.15, y - floors[0] - 0.2, 4.6)
        M.pop(sv)


def p_house_a(M, lod):
    timber_house(M, lod, 7.0, 8.0, (3.0, 2.9), 'front', 56, ground_windows=((-2.0, 1.0, 0.8, 1.1), (2.0, 1.0, 0.8, 1.1)))


def p_house_b(M, lod):
    timber_house(M, lod, 5.6, 8.0, (3.0, 2.8, 2.7), 'front', 58, door_x=-1.2, ground_windows=((1.3, 1.0, 0.75, 1.1),), jetty=0.38)


def p_house_c(M, lod):
    timber_house(M, lod, 10.0, 7.5, (3.4, 3.0), 'side', 52, door_arch=True, dormers=2, sign=True,
                 ground_windows=((-3.4, 0.9, 1.2, 1.4), (-1.6, 0.9, 1.0, 1.4), (2.4, 0.9, 1.2, 1.4)))


def p_house_d(M, lod):
    timber_house(M, lod, 7.5, 7.5, (3.0, 2.9), 'front', 55, door_x=-1.6, ground_windows=((1.2, 1.0, 0.8, 1.1),), corner_turret=True)


# ------------------------------------------------------------------ the square, the bridge
def p_fountain(M, lod):
    n8 = 8
    out = [(math.cos((k + 0.5) / n8 * TAU) * 3.1, math.sin((k + 0.5) / n8 * TAU) * 3.1) for k in range(n8)]
    inn = [(math.cos((k + 0.5) / n8 * TAU) * 2.65, math.sin((k + 0.5) / n8 * TAU) * 2.65) for k in range(n8)]
    for k in range(n8):  # the basin's eight wall slabs
        a, b, A, B = inn[k], inn[(k + 1) % n8], out[k], out[(k + 1) % n8]
        M.prism([a, b, B, A][::-1], -0.5, 0.75, 'y', 'stone')
        M.prism([(a[0] * 0.98, a[1] * 0.98), (b[0] * 0.98, b[1] * 0.98), (B[0] * 1.03, B[1] * 1.03), (A[0] * 1.03, A[1] * 1.03)][::-1], 0.75, 0.9, 'y', 'stoneDark')
    M.prism(inn[::-1], -0.5, 0.1, 'y', 'stoneDark')
    M.prism(inn[::-1], 0.1, 0.55, 'y', 'water')
    M.lathe([(0.55, -0.5), (0.55, 0.3), (0.32, 0.6), (0.24, 1.6), (0.3, 1.8), (1.25, 2.15), (1.3, 2.3), (0.3, 2.3), (0.2, 2.6), (0.26, 3.0), (0.0, 3.05)], S(20, lod, 10), 'stone')
    M.lathe([(1.12, 2.2), (1.12, 2.26), (0.0, 2.26)], S(20, lod, 10), 'water')
    # the bronze falcon, wings half open, looking east
    sphere(M, 0.0, 3.55, 0.0, 0.28, 'bronze', S(10, lod, 6), 6, 1.5)
    sphere(M, 0.0, 4.02, 0.16, 0.16, 'bronze', S(8, lod, 5), 5)
    for sx in (-1, 1):
        M.prism([(0.0, 3.4), (sx * 0.9, 4.2), (sx * 1.25, 3.9), (sx * 0.6, 3.35)][:: (1 if sx > 0 else -1)], -0.18, 0.16, 'z', 'bronze')
    M.prism([(-0.14, 3.25), (0.14, 3.25), (0.0, 2.95)], -0.32, -0.05, 'z', 'bronze')
    for k in range(4):  # spouts into the basin
        a = k / 4 * TAU + TAU / 8; at(M, a, 0, 0)
        M.box(-0.06, 1.75, 0.2, 0.06, 1.82, 0.62, 'bronze')
        M.xf = None


def p_well(M, lod):
    n = S(18, lod, 8)
    M.lathe_closed([(0.8, -0.5), (1.05, -0.5), (1.05, 0.88), (0.8, 0.88)], n, 'stone')
    M.lathe_closed([(0.76, 0.88), (1.12, 0.88), (1.12, 1.0), (0.76, 1.0)], n, 'stoneDark')
    M.lathe([(0.8, -0.5), (0.8, 0.35)], n, 'void')
    for sx in (-1, 1): M.box(sx * 0.95 - 0.09, 0.0, -0.09, sx * 0.95 + 0.09, 2.5, 0.09, 'timber')
    M.box(-1.05, 2.45, -0.07, 1.05, 2.58, 0.07, 'timber')
    gable_roof(M, -1.35, 1.35, -0.85, 0.85, 2.55, 0.85, 'roof', 'x')
    M.box(-0.9, 1.68, -0.08, 0.9, 1.84, 0.08, 'wood')
    M.box(0.9, 1.5, -0.03, 0.96, 1.84, 0.03, 'iron'); M.box(0.96, 1.48, -0.03, 1.2, 1.54, 0.03, 'iron')
    M.lathe([(0.17, 0.95), (0.2, 1.3), (0.2, 1.33), (0.0, 1.33)], S(10, lod, 6), 'wood', 0.35, 0.0)
    M.box(0.34, 1.33, -0.01, 0.36, 1.68, 0.01, 'iron')


def p_pylon(M, lod):
    """Deck at y = 0 between the legs (z = ±2.7); the cable saddles on top at y = 14."""
    H = 14.0
    for sz in (-1, 1):
        cz = sz * 2.75
        bar(M, (0.0, FOUND, cz), (0.0, H, cz), 1.9, 1.9, 'stone', (1, 0, 0))
        M.box(-1.1, -0.4, cz - 1.1, 1.1, 0.0, cz + 1.1, 'stoneDark')
        M.box(-0.95, H, cz - 0.95, 0.95, H + 0.3, cz + 0.95, 'stoneDark')
        M.box(-0.5, H + 0.3, cz - 0.3, 0.5, H + 0.7, cz + 0.3, 'iron')
        for y in (4.0, 9.0): M.box(-1.0, y, cz - 1.0, 1.0, y + 0.22, cz + 1.0, 'stoneDark')
    n = S(10, lod, 5)
    arch = arch_pts(0.0, H - 4.2, 1.85, 2.3, n, pointed=True)
    out = [(-3.7, H - 4.2), (-1.85, H - 4.2)] + [(p[0], p[1]) for p in arch[1:-1]] + [(1.85, H - 4.2), (3.7, H - 4.2), (3.7, H - 0.6), (-3.7, H - 0.6)]
    M.prism(out, -0.9, 0.9, 'x', 'stone')
    M.box(-1.0, H - 0.6, -3.8, 1.0, H, 3.8, 'stoneDark')


def p_deck(M, lod):
    L, Wd = 3.0, 3.4
    for sz in (-1, 1):
        M.box(-L / 2, -0.62, sz * Wd / 2 - 0.16, L / 2, -0.12, sz * Wd / 2 + 0.16, 'timber')
        M.box(-0.09, -0.12, sz * (Wd / 2 + 0.05) - 0.07, 0.09, 1.12, sz * (Wd / 2 + 0.05) + 0.07, 'timber')       # post
        M.box(-L / 2, 1.04, sz * (Wd / 2 + 0.05) - 0.08, L / 2, 1.14, sz * (Wd / 2 + 0.05) + 0.08, 'wood')       # handrail
        M.box(-L / 2, 0.52, sz * (Wd / 2 + 0.05) - 0.04, L / 2, 0.6, sz * (Wd / 2 + 0.05) + 0.04, 'wood')
        M.box(-0.13, -0.7, sz * (Wd / 2 + 0.22) - 0.05, 0.13, -0.05, sz * (Wd / 2 + 0.22) + 0.05, 'iron')         # hanger clamp
    M.box(-0.1, -0.62, -Wd / 2, 0.1, -0.12, Wd / 2, 'timber')                                                     # cross beam
    rnd = random.Random(7); n = 12
    for k in range(n):
        x = -L / 2 + (k + 0.5) * L / n; w = L / n - 0.025
        e = rnd.uniform(-0.06, 0.06)
        M.box(x - w / 2, -0.12, -Wd / 2 - 0.15 + e, x + w / 2, 0.0, Wd / 2 + 0.15 + e, 'wood')


def p_terrace(M, lod):
    L, H = 6.0, 2.2
    M.box(-L / 2, FOUND, -0.4, L / 2, H, 0.4, 'stone')
    M.prism([(0.4, FOUND), (0.9, FOUND), (0.9, -0.2), (0.4, H * 0.5)][::-1], -L / 2, L / 2, 'x', 'stone')
    M.box(-L / 2 - 0.05, H, -0.48, L / 2 + 0.05, H + 0.2, 0.48, 'stoneDark')


PIECES = {
    'tower': (p_tower, {'collider': 'cylinder', 'radius': 4.3, 'height': 20}),
    'tower_slim': (p_tower_slim, {'collider': 'cylinder', 'radius': 3.5, 'height': 28}),
    'turret': (p_turret, {}),
    'wall': (p_wall, {'collider': 'box', 'length': 8.0}),
    'gatehouse': (p_gatehouse, {'collider': 'gate', 'passage': [4.2, 5.4]}),
    'keep': (p_keep, {'collider': 'box'}),
    'hall': (p_hall, {'collider': 'box'}),
    'house_a': (p_house_a, {'collider': 'box', 'door': [0.0, 4.0]}),
    'house_b': (p_house_b, {'collider': 'box', 'door': [-1.2, 4.0]}),
    'house_c': (p_house_c, {'collider': 'box', 'door': [0.0, 3.75]}),
    'house_d': (p_house_d, {'collider': 'box', 'door': [-1.6, 3.75]}),
    'fountain': (p_fountain, {'collider': 'cylinder', 'radius': 3.15, 'height': 0.9}),
    'well': (p_well, {'collider': 'cylinder', 'radius': 1.1, 'height': 1.0}),
    'pylon': (p_pylon, {'collider': 'pylon'}),
    'deck': (p_deck, {'collider': 'deck', 'length': 3.0}),
    'banner': (p_banner, {}),
    'terrace': (p_terrace, {'collider': 'box', 'length': 6.0}),
}


# ------------------------------------------------------------------ Blender: objects, export, preview
def _mat(key):
    name = f'cst_{key}'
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
    me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        sharp = len(e.link_faces) != 2 or e.calc_face_angle(0.0) > math.radians(32)
        e.smooth = not sharp
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.get(name)
    if ob: bpy.data.objects.remove(ob)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    return ob


def build_castle(names=None, export=True, preview=True):
    _b = {'__name__': 'sd_building_kit', '__file__': os.path.join(_HERE, 'building_kit.py')}
    exec(open(_b['__file__'], encoding='utf-8').read(), _b)
    mesh_arrays, write_kit = _b['mesh_arrays'], _b['write_kit']
    coll = bpy.data.collections.get('CastleKit') or bpy.data.collections.new('CastleKit')
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)
    out, report = {}, {}
    for name, (fn, meta) in PIECES.items():
        if names and name not in names: continue
        lods = []
        for lod in (0, 1):
            M = MB(lod); fn(M, lod)
            ob = to_object(M, f'cst_{name}_L{lod}', coll, lod)
            groups = mesh_arrays(ob)
            for g in groups: g['mat'] = g['mat'][4:] if g['mat'].startswith('cst_') else g['mat']
            lods.append(groups)
            ob.hide_viewport = lod == 1; ob.hide_render = lod == 1
        out[name] = {'lods': lods, 'meta': meta}
        report[name] = [int(sum(len(g['index']) for g in G) // 3) for G in lods]
    size = write_kit(out, os.path.join(OUT, 'castle.sdk')) if export and not names else 0
    if preview: lay_out(coll)
    return {'pieces': len(out), 'tris': report, 'bytes': size}


def lay_out(coll):
    """Stands the LOD 0 pieces in rows in Blender's Z-up world (the game frame is Y-up), for screenshots."""
    rows = [['tower', 'tower_slim', 'gatehouse', 'keep', 'hall'], ['wall', 'turret', 'pylon', 'deck', 'banner', 'terrace', 'fountain', 'well'],
            ['house_a', 'house_b', 'house_c', 'house_d']]
    for r, names in enumerate(rows):
        x = 0.0
        for n in names:
            ob = bpy.data.objects.get(f'cst_{n}_L0')
            if not ob: continue
            ob.rotation_euler = (PI / 2, 0.0, 0.0)
            w = max(1.0, ob.dimensions.x)
            ob.location = (x + w / 2, -r * 26.0, 0.0); x += w + 4.0
    return True

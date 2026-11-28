"""
Sundown Trail: the architectural kit (Part 21b), modelled in Blender.

The town's buildings used to be built from plain boxes in code. This script models the parts a frontier town is
really made of, with depth, profiles and rounded edges, and exports them for the game, which assembles every
building from them (src/town/BuildingKit.js and Buildings.js):

  win / win6 / win_in      double-hung sash windows (2-over-2, 6-over-6) with stepped casings, a capped head, a
                           sloped sill with horns and an apron; win_in is the inside view (stool, casing, sashes)
  win_arch                 a round-headed window (church, courthouse, school)
  shop                     a shop front: panelled bulkhead, display lights, transom lights, pilasters and a cap
  door                     a door casing with plinth blocks, a glazed transom and a capped head
  leaf / batwing           a four-panel door and a louvred saloon batwing (unit size, the game scales them)
  post / post_l / post_r   a turned porch post with square blocks and quarter-round brackets (both sides / one)
  rail                     a porch or balcony rail: moulded handrail, bottom rail and chamfered balusters
  cornice / cbracket       a bracketed cornice for false fronts: frieze, bed moulding, dentils, corona, crown
  ped_arch / ped_step / ped_gable   the crowns of false fronts: segmental, stepped and triangular pediments
  fascia / tails / barge   eaves: fascia with a drip, rafter tails, a scalloped bargeboard for the gables
  chimney_cap              corbelled brick courses, a stone cap and two clay pots
  steps                    two wooden steps with stringers
  shutter                  a louvred shutter
  column                   a fluted Doric column (courthouse portico)

Frames: the game's axes are used directly (X right, Y up, +Z out of the wall towards the street, so Blender shows
the kit lying on its back; the preview stands it up). z = 0 is the wall face. Every part is a closed solid with
outward normals; edges sharper than 30 degrees get a small bevel with hardened normals (LOD 0) or stay crisp (LOD 1).
Materials are the game's kit keys: trim, paint (the building's paint), glass, glassIn, wood, iron, brick, stone.
UVs are box-projected in metres; the game divides them by each material's tile size.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/building_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_kit"]()            # models every piece at both LODs, lays out a preview, exports assets/buildings/kit.sdk
"""
import bpy, bmesh, os, json, struct, math
import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else r'E:/sundown-trail/tools/blender'
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'buildings')
TAU = math.pi * 2
VIEW = {  # viewport colours for the preview (the game uses its own materials)
    'trim': (0.30, 0.22, 0.16, 1), 'paint': (0.86, 0.83, 0.76, 1), 'glass': (0.10, 0.14, 0.18, 1), 'glassIn': (0.80, 0.86, 0.90, 1),
    'wood': (0.45, 0.32, 0.20, 1), 'iron': (0.14, 0.14, 0.15, 1), 'brick': (0.55, 0.26, 0.18, 1), 'stone': (0.66, 0.60, 0.50, 1),
}


# ------------------------------------------------------------------ mesh building
class MB:
    """Collects closed solids (verts, faces, a material key per face) for one piece."""
    def __init__(self, lod=0):
        self.v, self.f, self.m, self.b, self.lod = [], [], [], [], lod
        self.xf = None   # optional point transform for the next parts
        self.bev = True  # LOD 0 bevels the edges of the parts added while this is on (big parts that catch the light)

    def _p(self, p):
        return tuple(self.xf(p)) if self.xf else tuple(p)

    def add_verts(self, pts):
        i0 = len(self.v)
        self.v.extend(self._p(p) for p in pts)
        return i0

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
        """A box by centre and size."""
        self.box(cx - w / 2, cy - h / 2, cz - d / 2, cx + w / 2, cy + h / 2, cz + d / 2, mat)

    def prism(self, outline, a0, a1, axis, mat):
        """Extrudes a closed 2D outline between a0 and a1 along an axis. axis 'z': outline is (x, y); 'x': (z, y); 'y': (x, z)."""
        n = len(outline)
        def P(u, v, a):
            return (u, v, a) if axis == 'z' else (a, v, u) if axis == 'x' else (u, a, v)
        i0 = self.add_verts([P(u, v, a0) for u, v in outline])
        i1 = self.add_verts([P(u, v, a1) for u, v in outline])
        self.face([i0 + k for k in range(n)], mat)
        self.face([i1 + k for k in range(n)], mat)
        for k in range(n):
            j = (k + 1) % n
            self.face([i0 + k, i0 + j, i1 + j, i1 + k], mat)

    def extrude_x(self, profile, x0, x1, mat):
        """A moulding: a closed (y, z) profile run along X."""
        self.prism([(z, y) for y, z in profile], x0, x1, 'x', mat)

    def lathe(self, prof, segs, mat, cx=0.0, cz=0.0, radial=None, axis='y', cy=0.0):
        """Turns a (r, h) profile (from one end to the other) about an axis through (cx, cy, cz): 'y' (h is height),
        'z' or 'x' (h runs along that axis). r = 0 ends close on the axis."""
        def P(r, h, a):
            u, w = math.cos(a) * r, math.sin(a) * r
            if axis == 'y': return (cx + u, cy + h, cz + w)
            if axis == 'z': return (cx + u, cy + w, cz + h)
            return (cx + h, cy + u, cz + w)
        rings, pole = [], {}
        for k, (r, h) in enumerate(prof):
            if r <= 1e-6:
                pole[k] = self.add_verts([P(0, h, 0)]); rings.append(None); continue
            rings.append(self.add_verts([P(r * (radial(s / segs * TAU) if radial else 1.0), h, s / segs * TAU) for s in range(segs)]))
        for k in range(len(prof) - 1):
            a, b = rings[k], rings[k + 1]
            if a is not None and b is not None:
                for s in range(segs):
                    t = (s + 1) % segs
                    self.face([a + s, a + t, b + t, b + s], mat)
            elif a is None and b is not None:
                for s in range(segs): self.face([pole[k], b + (s + 1) % segs, b + s], mat)
            elif a is not None and b is None:
                for s in range(segs): self.face([a + s, a + (s + 1) % segs, pole[k + 1]], mat)
        if rings[0] is not None: self.face([rings[0] + s for s in range(segs)][::-1], mat)
        if rings[-1] is not None: self.face([rings[-1] + s for s in range(segs)], mat)

    def sweep(self, path, closed, profile, mat):
        """Runs a closed (n, z) profile along a 2D path in the wall plane; n is the offset to the path's left (outwards
        for a clockwise path round an opening), corners are mitred. Open paths are capped at both ends."""
        m = len(path)
        segs = [(path[(i + 1) % m][0] - path[i][0], path[(i + 1) % m][1] - path[i][1]) for i in range(m if closed else m - 1)]
        def left(d):
            l = math.hypot(*d) or 1.0
            return (-d[1] / l, d[0] / l)
        offs = []
        for i in range(m):
            if closed: d0, d1 = segs[i - 1], segs[i % len(segs)]
            else: d0 = segs[max(0, i - 1)]; d1 = segs[min(len(segs) - 1, i)]
            n0, n1 = left(d0), left(d1)
            b = (n0[0] + n1[0], n0[1] + n1[1]); bl = math.hypot(*b) or 1.0
            b = (b[0] / bl, b[1] / bl); c = max(0.3, b[0] * n0[0] + b[1] * n0[1])
            offs.append((b[0] / c, b[1] / c))
        rings = []
        for i, (px, py) in enumerate(path):
            ox, oy = offs[i]
            rings.append(self.add_verts([(px + ox * n, py + oy * n, z) for n, z in profile]))
        k = len(profile)
        for i in range(m if closed else m - 1):
            a, b = rings[i], rings[(i + 1) % m]
            for j in range(k):
                jj = (j + 1) % k
                self.face([a + j, a + jj, b + jj, b + j], mat)
        if not closed:
            self.face([rings[0] + j for j in range(k)], mat)
            self.face([rings[-1] + j for j in range(k)][::-1], mat)


def arc(cx, cy, rx, ry, a0, a1, n):
    return [(cx + math.cos(a0 + (a1 - a0) * i / n) * rx, cy + math.sin(a0 + (a1 - a0) * i / n) * ry) for i in range(n + 1)]


# ------------------------------------------------------------------ profiles
def casing_profile(C, depth, lod):
    """A flat casing with a raised back band on its outer edge: (n, z), n from the opening outwards."""
    if lod: return [(0, 0), (C, 0), (C, depth), (0, depth * 0.6)]
    b = 0.028
    return [(0, 0), (C + 0.004, 0), (C + 0.004, depth), (C - b + 0.006, depth), (C - b, depth - 0.006), (C - b, depth * 0.56), (0.008, depth * 0.56), (0, depth * 0.5)]


def cap_profile(y0, proj, lod):
    """A head cap: a rounded nosing over a small cove, (y, z)."""
    if lod: return [(y0, 0), (y0, proj), (y0 + 0.055, proj), (y0 + 0.055, 0)]
    return [(y0, 0), (y0, proj * 0.62), (y0 + 0.012, proj * 0.74), (y0 + 0.018, proj * 0.92), (y0 + 0.026, proj), (y0 + 0.046, proj),
            (y0 + 0.056, proj * 0.9), (y0 + 0.06, proj * 0.7), (y0 + 0.06, 0)]


def sill_profile(ys, proj, lod):
    """A sloped sill with a rounded nose, (y, z); its top meets the sash at ys."""
    if lod: return [(ys - 0.055, 0), (ys - 0.055, proj), (ys - 0.01, proj), (ys + 0.01, 0)]
    return [(ys - 0.055, 0), (ys - 0.055, proj - 0.02), (ys - 0.045, proj - 0.004), (ys - 0.03, proj), (ys - 0.016, proj - 0.006),
            (ys - 0.008, proj - 0.02), (ys + 0.012, 0.02), (ys + 0.012, 0)]


def crown_profile(y0, z0, lod):
    """A cyma recta crown moulding over a fillet, (y, z), sitting on a corona whose face is at z0."""
    if lod: return [(y0, 0), (y0, z0 + 0.02), (y0 + 0.12, z0 + 0.09), (y0 + 0.14, z0 + 0.09), (y0 + 0.14, 0)]
    pts = [(y0, 0), (y0, z0 + 0.012), (y0 + 0.014, z0 + 0.012)]
    for i in range(1, 9):  # an S-curve: concave below, convex above
        t = i / 8
        pts.append((y0 + 0.014 + t * 0.1, z0 + 0.012 + 0.08 * (0.5 - 0.5 * math.cos(t * math.pi))))
    pts += [(y0 + 0.124, z0 + 0.1), (y0 + 0.146, z0 + 0.1), (y0 + 0.146, 0)]
    return pts


# ------------------------------------------------------------------ pieces
def sash(M, x0, x1, y0, y1, z0, z1, cols, rows, glass, top=0.045, bottom=0.045, stile=0.045, mullion=0.018):
    """A sash frame with muntins and its glass (behind the muntins). Never bevelled: too small to show it."""
    was, M.bev = M.bev, False
    M.box(x0, y0, z0, x0 + stile, y1, z1, 'trim'); M.box(x1 - stile, y0, z0, x1, y1, z1, 'trim')
    M.box(x0 + stile, y1 - top, z0, x1 - stile, y1, z1, 'trim'); M.box(x0 + stile, y0, z0, x1 - stile, y0 + bottom, z1, 'trim')
    gx0, gx1, gy0, gy1 = x0 + stile, x1 - stile, y0 + bottom, y1 - top
    zm = (z0 + z1) / 2
    for c in range(1, cols):
        x = gx0 + (gx1 - gx0) * c / cols
        M.box(x - mullion / 2, gy0, zm - 0.004, x + mullion / 2, gy1, z1 - 0.002, 'trim')
    for r in range(1, rows):
        y = gy0 + (gy1 - gy0) * r / rows
        M.box(gx0, y - mullion / 2, zm - 0.004, gx1, y + mullion / 2, z1 - 0.002, 'trim')
    M.box(gx0 - 0.004, gy0 - 0.004, zm - 0.006, gx1 + 0.004, gy1 + 0.004, zm - 0.003, glass)
    M.bev = was


def p_win(M, W=0.95, H=1.35, cols=2, rows=1, inner=False):
    lod = M.lod; hw, hh = W / 2, H / 2
    if inner: M.bev = False  # seen from a room's width away: no bevels
    C, depth = (0.085, 0.022) if inner else (0.11, 0.062)
    M.sweep([(-hw, -hh), (-hw, hh), (hw, hh), (hw, -hh)], False, casing_profile(C, depth, lod), 'trim')
    if inner:
        M.box(-hw - C - 0.03, -hh - 0.03, 0, hw + C + 0.03, -hh + 0.006, 0.12, 'trim')     # the stool
        M.box(-hw - C + 0.01, -hh - 0.13, 0, hw + C - 0.01, -hh - 0.03, 0.018, 'trim')     # apron
    else:
        top = hh + C + 0.004
        M.box(-hw - C - 0.004, top, 0, hw + C + 0.004, top + 0.13, 0.034, 'trim')           # head frieze
        M.extrude_x(cap_profile(top + 0.13, 0.085, lod), -hw - C - 0.05, hw + C + 0.05, 'trim')
        M.extrude_x(sill_profile(-hh, 0.12, lod), -hw - C - 0.06, hw + C + 0.06, 'trim')
        M.box(-hw - C + 0.01, -hh - 0.055 - 0.12, 0, hw + C - 0.01, -hh - 0.055, 0.024, 'trim')  # apron
        if not lod: M.box(-hw - C + 0.01, -hh - 0.175 - 0.012, 0.0, hw + C - 0.01, -hh - 0.175, 0.03, 'trim')  # its bead
    glass = 'glassIn' if inner else 'glass'
    # two sashes: the lower in front, overlapping at the meeting rails
    sash(M, -hw, hw, -0.013, hh, 0.004, 0.028, cols, rows, glass, top=0.05, bottom=0.03)
    sash(M, -hw, hw, -hh, 0.015, 0.016, 0.040, cols, rows, glass, top=0.03, bottom=0.065)
    if not lod and not inner:  # sash lifts
        for s in (-1, 1): M.bx(s * hw * 0.5, -hh + 0.05, 0.046, 0.04, 0.012, 0.012, 'iron')


def p_win_arch(M, W=0.8, H=2.2):
    """A round-headed window: the casing follows the arch; a sash with a cross bar and a radiating head."""
    lod = M.lod; hw, hh = W / 2, H / 2; n = 6 if lod else 14
    spring = hh - hw                                               # where the arch springs from the jambs
    head = arc(0, spring, hw, hw, math.pi, 0, n)                   # left jamb top, over the top, right jamb top
    M.sweep([(-hw, -hh)] + head + [(hw, -hh)], False, casing_profile(0.11, 0.06, lod), 'trim')
    M.extrude_x(sill_profile(-hh, 0.12, lod), -hw - 0.17, hw + 0.17, 'trim')
    M.box(-hw - 0.1, -hh - 0.175, 0, hw + 0.1, -hh - 0.055, 0.024, 'trim')
    M.box(-0.06, spring + hw + 0.01, 0, 0.06, spring + hw + 0.2, 0.075, 'trim')                       # keystone
    glass = [(-hw + 0.004, -hh)] + arc(0, spring, hw - 0.004, hw - 0.004, math.pi, 0, n) + [(hw - 0.004, -hh)]
    M.prism(glass, 0.008, 0.011, 'z', 'glass')
    M.box(-hw, -hh, 0.012, -hw + 0.045, spring, 0.032, 'trim'); M.box(hw - 0.045, -hh, 0.012, hw, spring, 0.032, 'trim')
    M.box(-hw, -hh, 0.012, hw, -hh + 0.06, 0.032, 'trim'); M.box(-hw, spring - 0.02, 0.012, hw, spring + 0.02, 0.032, 'trim')
    M.box(-0.01, -hh, 0.014, 0.01, spring + hw - 0.02, 0.03, 'trim')
    if not lod:
        M.box(-hw, -hh * 0.2 - 0.01, 0.014, hw, -hh * 0.2 + 0.01, 0.03, 'trim')
        for a in (math.pi * 0.25, math.pi * 0.75):                 # radiating bars in the head
            ux, uy = math.cos(a), math.sin(a); L = hw - 0.03; e = 0.008
            pts = [(-uy * e, spring + ux * e), (ux * L - uy * e, spring + uy * L + ux * e), (ux * L + uy * e, spring + uy * L - ux * e), (uy * e, spring - ux * e)]
            M.prism(pts, 0.014, 0.03, 'z', 'trim')


def p_shop(M, W=1.7):
    """A shop front light: bulkhead, display glass in two lights, three transom lights, pilasters and a capped head.
    Origin: the bottom centre at floor level; 2.95 m tall."""
    lod = M.lod; hw = W / 2; P = 0.13
    # pilasters
    for s in (-1, 1):
        x0 = s * hw; x1 = s * (hw + P)
        M.box(x0, 0, 0, x1, 2.78, 0.06, 'trim')
        if not lod:
            M.box(x0 + s * 0.02, 0.0, 0.06, x1 - s * 0.02, 0.26, 0.075, 'trim')  # plinth
            M.box(x0 + s * 0.02, 2.6, 0.06, x1 - s * 0.02, 2.72, 0.08, 'trim')  # capital
    # bulkhead: frame and a raised panel
    M.box(-hw, 0.0, 0, hw, 0.09, 0.05, 'trim'); M.box(-hw, 0.52, 0, hw, 0.6, 0.05, 'trim')
    M.box(-hw, 0.09, 0, -hw + 0.08, 0.52, 0.05, 'trim'); M.box(hw - 0.08, 0.09, 0, hw, 0.52, 0.05, 'trim'); M.box(-0.04, 0.09, 0, 0.04, 0.52, 0.05, 'trim')
    for s in (-1, 1):
        cx = s * hw / 2
        M.box(cx - hw / 2 + 0.06, 0.11, 0, cx + hw / 2 - 0.06, 0.5, 0.03, 'trim')
        if not lod: M.box(cx - hw / 2 + 0.12, 0.17, 0.03, cx + hw / 2 - 0.12, 0.44, 0.045, 'trim')
    M.extrude_x(sill_profile(0.62, 0.1, lod), -hw, hw, 'trim')
    # display lights
    M.box(-hw, 0.62, 0.012, hw, 2.2, 0.016, 'glass')
    M.box(-0.03, 0.62, 0, 0.03, 2.2, 0.055, 'trim')
    M.box(-hw, 2.2, 0, hw, 2.3, 0.06, 'trim')                                         # transom bar
    M.box(-hw, 2.3, 0.012, hw, 2.62, 0.016, 'glass')
    for x in (-hw / 3, hw / 3): M.box(x - 0.02, 2.3, 0, x + 0.02, 2.62, 0.05, 'trim')
    M.box(-hw, 2.62, 0, hw, 2.7, 0.05, 'trim')
    # head: frieze and cap
    M.box(-hw - P - 0.02, 2.7, 0, hw + P + 0.02, 2.86, 0.035, 'trim')
    M.extrude_x(cap_profile(2.86, 0.1, lod), -hw - P - 0.06, hw + P + 0.06, 'trim')


def p_door(M, W=1.3, H=2.45, transom=True):
    """A door casing with plinth blocks, an optional glazed transom and a capped head. Origin: the bottom centre of
    the opening at floor level."""
    lod = M.lod; hw = W / 2; C = 0.12
    M.sweep([(-hw, 0.2), (-hw, H), (hw, H), (hw, 0.2)], False, casing_profile(C, 0.065, lod), 'trim')
    for s in (-1, 1): M.box(s * (hw - 0.005), 0, 0, s * (hw + C + 0.012), 0.2, 0.075, 'trim')  # plinth blocks
    top = H + C + 0.004
    if transom:
        M.box(-hw - C, top, 0, hw + C, top + 0.05, 0.05, 'trim')
        M.box(-hw - C, top + 0.05, 0, -hw - C + 0.08, top + 0.4, 0.05, 'trim'); M.box(hw + C - 0.08, top + 0.05, 0, hw + C, top + 0.4, 0.05, 'trim')
        M.box(-hw - C + 0.08, top + 0.05, 0.012, hw + C - 0.08, top + 0.4, 0.016, 'glass')
        n = 3
        for i in range(1, n):
            x = -hw - C + 0.08 + (W + 2 * C - 0.16) * i / n
            M.box(x - 0.015, top + 0.05, 0, x + 0.015, top + 0.4, 0.04, 'trim')
        top += 0.4
    M.box(-hw - C - 0.01, top, 0, hw + C + 0.01, top + 0.15, 0.038, 'trim')
    M.extrude_x(cap_profile(top + 0.15, 0.1, lod), -hw - C - 0.06, hw + C + 0.06, 'trim')


def p_leaf(M, W=1.3, H=2.45, t=0.05):
    """A four-panel door leaf, hinge at x = 0 (normalised to a unit square by the exporter)."""
    lod = M.lod; S = 0.13; z0, z1 = -t / 2, t / 2
    M.box(0, 0, z0, S, H, z1, 'trim'); M.box(W - S, 0, z0, W, H, z1, 'trim')
    M.box(S, H - S, z0, W - S, H, z1, 'trim'); M.box(S, 0, z0, W - S, 0.26, z1, 'trim'); M.box(S, 0.95, z0, W - S, 1.17, z1, 'trim')
    M.box(W / 2 - 0.06, 0.26, z0, W / 2 + 0.06, 0.95, z1, 'trim'); M.box(W / 2 - 0.06, 1.17, z0, W / 2 + 0.06, H - S, z1, 'trim')
    for (x0, x1) in ((S, W / 2 - 0.06), (W / 2 + 0.06, W - S)):
        for (y0, y1) in ((0.26, 0.95), (1.17, H - S)):
            M.box(x0, y0, -0.012, x1, y1, 0.012, 'trim')                                     # the panel
            if not lod:
                M.bev = False
                for zz in (-1, 1): M.box(x0 + 0.05, y0 + 0.05, zz * 0.012, x1 - 0.05, y1 - 0.05, zz * 0.019, 'trim')  # raised field
                M.bev = True
    for zz in (-1, 1):  # knob and escutcheon on both faces
        M.box(W - 0.115, 0.93, zz * t / 2, W - 0.065, 1.11, zz * (t / 2 + 0.006), 'trim')
        f = t / 2 + 0.006
        M.lathe([(0, zz * f), (0.012, zz * f), (0.012, zz * (f + 0.028)), (0.026, zz * (f + 0.038)), (0.026, zz * (f + 0.052)), (0, zz * (f + 0.058))],
                6 if lod else 10, 'trim', cx=W - 0.09, cy=1.02, axis='z')


def p_batwing(M, W=0.8, H=1.25, t=0.04):
    """One saloon batwing: stiles, a rail, louvres and a scalloped top (normalised by the exporter)."""
    lod = M.lod; S = 0.08; z0, z1 = -t / 2, t / 2
    M.box(0, 0, z0, S, H, z1, 'trim'); M.box(W - S, 0, z0, W, H * 0.86, z1, 'trim')
    M.box(S, 0, z0, W - S, 0.12, z1, 'trim'); M.box(S, H * 0.5 - 0.04, z0, W - S, H * 0.5 + 0.04, z1, 'trim')
    # scalloped top rail: highest at the hinge stile, dipping in a curve to the free stile
    up = [(S + (W - 2 * S) * i / 10, H * 0.86 + H * 0.14 * (1 - i / 10) ** 2) for i in range(11)]
    M.prism(up + [(x, y - 0.1) for x, y in up[::-1]], z0, z1, 'z', 'trim')
    n = 6 if lod else 11
    M.bev = False
    for i in range(n):  # louvres in the lower half
        y = 0.12 + (H * 0.5 - 0.16) * (i + 0.5) / n
        M.box(S, y - 0.012, -0.012, W - S, y + 0.012, 0.012, 'trim')
    for i in range(n):
        y = H * 0.5 + 0.04 + (H * 0.86 - 0.14 - H * 0.5 - 0.04) * (i + 0.5) / n
        M.box(S, y - 0.012, -0.012, W - S, y + 0.012, 0.012, 'trim')


def p_post(M, H=3.0, brackets='both'):
    """A turned porch post with square base and top blocks and quarter-round brackets under the beam."""
    lod = M.lod; s = 0.075; segs = 8 if lod else 12
    M.box(-s, 0, -s, s, 0.32, s, 'trim')
    M.box(-s - 0.012, 0, -s - 0.012, s + 0.012, 0.06, s + 0.012, 'trim')
    y0, y1 = 0.32, H - 0.3
    L = y1 - y0
    prof = [(0, y0), (0.062, y0), (0.068, y0 + 0.02), (0.05, y0 + 0.05), (0.058, y0 + 0.08), (0.046, y0 + 0.12),
            (0.05, y0 + L * 0.45), (0.046, y0 + L * 0.82), (0.056, y0 + L * 0.86), (0.064, y0 + L * 0.89), (0.05, y0 + L * 0.94),
            (0.06, y0 + L * 0.965), (0.06, y0 + L * 0.98), (0.05, y1 - 0.004), (0, y1)]
    if lod: prof = [prof[0], prof[1], prof[5], prof[6], prof[7], prof[9], prof[12], prof[-1]]
    M.lathe(prof, segs, 'trim')
    M.box(-s, y1, -s, s, H, s, 'trim')
    M.box(-s - 0.01, y1, -s - 0.01, s + 0.01, y1 + 0.03, s + 0.01, 'trim')
    reach, drop = 0.42, 0.36
    cx, cy = s + reach, H - 0.035 - drop
    curve = arc(cx, cy, reach - 0.03, drop, math.pi / 2, math.pi, 7 if lod else 14)   # from the tip under the beam, round to the post
    sides = ([1] if brackets in ('both', 'right') else []) + ([-1] if brackets in ('both', 'left') else [])
    for sd in sides:
        out = [(s, H), (s + reach, H)] + curve + [(s, cy)]
        M.prism([(sd * x, y) for x, y in out], -0.02, 0.02, 'z', 'trim')
        if not lod:  # a turned drop under the bracket's tip
            M.lathe([(0, H - 0.035), (0.016, H - 0.04), (0.02, H - 0.07), (0.012, H - 0.1), (0, H - 0.12)], 8, 'trim', cx=sd * (s + reach - 0.012), cz=0)


def p_rail(M, L=1.0, H=0.9):
    """A rail segment from x = 0 to L: moulded handrail, bottom rail and chamfered square balusters."""
    lod = M.lod
    M.box(0, 0.06, -0.03, L, 0.12, 0.03, 'trim')
    prof = [(H - 0.06, -0.04), (H - 0.06, 0.04), (H - 0.02, 0.045), (H - 0.004, 0.032), (H, 0.0), (H - 0.004, -0.032), (H - 0.02, -0.045)]
    if lod: prof = [(H - 0.06, -0.04), (H - 0.06, 0.04), (H, 0.04), (H, -0.04)]
    M.prism([(z, y) for y, z in prof], 0, L, 'x', 'trim')
    n = max(1, round(L / 0.12))
    M.bev = False
    for i in range(n):
        x = (i + 0.5) * L / n
        M.box(x - 0.018, 0.12, -0.018, x + 0.018, H - 0.06, 0.018, 'trim')


def p_cornice(M, L=1.0):
    """A cornice segment from x = 0 to L: frieze, bed moulding, dentils, corona and crown. 0.7 m tall."""
    lod = M.lod
    M.box(0, 0, 0, L, 0.32, 0.028, 'trim')
    M.box(0, -0.035, 0, L, 0.0, 0.05, 'trim')                                                  # a bead under the frieze
    M.extrude_x([(0.32, 0), (0.32, 0.03), (0.34, 0.045), (0.37, 0.062), (0.38, 0.07), (0.38, 0)] if not lod else [(0.32, 0), (0.32, 0.07), (0.38, 0.07), (0.38, 0)], 0, L, 'trim')
    if lod: M.box(0, 0.38, 0, L, 0.45, 0.095, 'trim')
    else:
        M.box(0, 0.38, 0, L, 0.45, 0.06, 'trim')
        M.bev = False
        for i in range(10):
            x = (i + 0.25) * L / 10
            M.box(x, 0.38, 0.06, x + L / 20, 0.45, 0.1, 'trim')                                # dentils
        M.bev = True
    M.box(0, 0.45, 0, L, 0.56, 0.26, 'trim')                                                    # corona
    if not lod: M.box(0, 0.45, 0.2, L, 0.462, 0.27, 'trim')                                     # its drip
    M.extrude_x(crown_profile(0.56, 0.26, lod), 0, L, 'trim')


def p_cbracket(M):
    """A scroll console under a cornice's corona: from the frieze's foot up to the corona, 0.24 deep, 0.09 thick."""
    lod = M.lod; M.bev = False
    pts = [(0.0, 0.0), (0.07, 0.0)]
    n = 5 if lod else 12
    for i in range(1, n + 1):  # the front: a long S from the small scroll at the foot to the big one at the top
        t = i / n
        z = 0.07 + 0.16 * (t ** 1.6)
        y = 0.45 * t - 0.035 * math.sin(t * math.pi)
        pts.append((z, y))
    pts += [(0.235, 0.45), (0.0, 0.45)]
    M.prism([(z, y) for z, y in pts][::-1], -0.045, 0.045, 'x', 'trim')
    if not lod:
        for zz, yy, r in ((0.07, 0.035, 0.035), (0.2, 0.39, 0.05)):  # the scroll eyes: a boss on each face
            for sx in (-1, 1):
                M.lathe([(0, sx * 0.045), (r, sx * 0.045), (r, sx * 0.057), (0, sx * 0.061)], 10, 'trim', cy=yy, cz=zz, axis='x')


def p_pediment(M, style='arch', W=2.4):
    """The crown of a false front (paint) with its cap moulding (trim); origin at the bottom centre."""
    lod = M.lod; hw = W / 2; n = 8 if lod else 18
    if style == 'arch':     # a segmental crown rising from 0.32 at the ends to 0.62 in the middle
        top = [(x, 0.32 + 0.3 * max(0.0, math.cos((x / hw) * math.pi / 2)) ** 1.2) for x in [-hw + W * i / n for i in range(n + 1)]]
    elif style == 'step':
        top = [(-hw, 0.2), (-hw * 0.55, 0.2), (-hw * 0.55, 0.42), (-hw * 0.22, 0.42), (-hw * 0.22, 0.62), (hw * 0.22, 0.62), (hw * 0.22, 0.42), (hw * 0.55, 0.42), (hw * 0.55, 0.2), (hw, 0.2)]
    else:
        top = [(-hw, 0.12), (0, 0.78), (hw, 0.12)]
    M.prism([(-hw, 0.0)] + top + [(hw, 0.0)], 0.0, 0.12, 'z', 'paint')
    # the cap straddles the top edge (the path runs left to right, so its left is up and out), proud of both faces
    cap = [(-0.03, -0.015), (0.04, -0.015), (0.052, 0.02), (0.056, 0.06), (0.052, 0.1), (0.04, 0.135), (-0.03, 0.135)] if not lod else \
          [(-0.03, -0.015), (0.045, -0.015), (0.045, 0.135), (-0.03, 0.135)]
    M.sweep(top, False, cap, 'trim')
    if style == 'gable':  # a round plaque in the tympanum
        M.lathe([(0, 0.12), (0.2, 0.12), (0.2, 0.16), (0.16, 0.18), (0, 0.18)], 10 if lod else 20, 'trim', cy=0.36, axis='z')


def p_fascia(M, L=1.0):
    lod = M.lod
    M.box(0, -0.2, 0, L, 0.0, 0.028, 'trim')
    if not lod: M.extrude_x([(-0.01, 0), (-0.01, 0.04), (0.012, 0.05), (0.03, 0.045), (0.03, 0)], 0, L, 'trim')
    else: M.box(0, -0.01, 0, L, 0.03, 0.05, 'trim')


def p_tails(M, L=1.2, D=0.5):
    """Two rafter tails under an eave (from the wall out to D), ogee-cut ends."""
    lod = M.lod; M.bev = False
    for x in (0.3, 0.9):
        pts = [(0, -0.12), (D - 0.08, -0.12)]
        if not lod: pts += [(D - 0.06, -0.1), (D - 0.045, -0.06), (D - 0.02, -0.035), (D, -0.02)]
        pts += [(D, 0.0), (0, 0.0)]
        M.prism([(z, y) for z, y in pts][::-1], x * L / 1.2 - 0.025, x * L / 1.2 + 0.025, 'x', 'trim')
    M.box(0, -0.01, 0, L, 0.0, D, 'wood')  # the soffit boards


def p_barge(M, L=1.0):
    """A scalloped bargeboard from x = 0 to L, hanging below y = 0. Seen from below and afar: no bevels."""
    lod = M.lod; M.bev = False
    pts = [(0, 0.0), (L, 0.0), (L, -0.16)]
    if lod: pts.append((0, -0.16))
    else:
        k = 5
        for i in range(k):
            x0, x1 = L - L * i / k, L - L * (i + 1) / k
            for j in range(1, 8):
                t = j / 8
                x = x0 + (x1 - x0) * t
                pts.append((x, -0.16 - 0.05 * math.sin(t * math.pi)))
            pts.append((x1, -0.16))
    M.prism(pts[::-1], 0, 0.03, 'z', 'trim')
    M.box(0, -0.035, 0.03, L, 0.0, 0.05, 'trim')


def p_chimney_cap(M, S=0.75):
    """Corbelled brick courses, a stone cap and two clay pots on a S x S shaft; origin at the shaft's top centre."""
    lod = M.lod; h = S / 2
    M.box(-h - 0.03, 0, -h - 0.03, h + 0.03, 0.085, h + 0.03, 'brick')
    M.box(-h - 0.06, 0.085, -h - 0.06, h + 0.06, 0.17, h + 0.06, 'brick')
    M.box(-h - 0.03, 0.17, -h - 0.03, h + 0.03, 0.34, h + 0.03, 'brick')
    M.box(-h - 0.08, 0.34, -h - 0.08, h + 0.08, 0.41, h + 0.08, 'stone')
    for x in (-S * 0.22, S * 0.22):
        prof = [(0, 0.41), (0.12, 0.41), (0.11, 0.48), (0.09, 0.66), (0.105, 0.7), (0.1, 0.74), (0.07, 0.74), (0.07, 0.5), (0, 0.5)]
        if lod: prof = [(0, 0.41), (0.11, 0.41), (0.09, 0.72), (0, 0.72)]
        M.lathe(prof, 8 if lod else 14, 'brick', cx=x, cz=0)


def p_steps(M, W=1.6, rise=0.125, n=2, tread=0.32):
    """Steps down from a deck to the ground (origin at the deck's front edge, centre; they run out along +z)."""
    for k in range(1, n):
        M.box(-W / 2, -n * rise, (k - 1) * tread, W / 2, -k * rise, k * tread + 0.02, 'wood')
    for s in (-1, 1):  # stringers
        pts = [(0, 0), (0, -n * rise), ((n - 1) * tread + 0.06, -n * rise), ((n - 1) * tread + 0.06, -(n - 1) * rise - 0.03)]
        M.prism(pts, s * W / 2, s * (W / 2 + 0.05), 'x', 'wood')


def p_shutter(M, W=0.5, H=1.4):
    """A louvred shutter centred on its origin."""
    lod = M.lod; hw, hh = W / 2, H / 2; S = 0.055
    M.box(-hw, -hh, 0, -hw + S, hh, 0.032, 'paint'); M.box(hw - S, -hh, 0, hw, hh, 0.032, 'paint')
    M.box(-hw + S, hh - 0.07, 0, hw - S, hh, 0.032, 'paint'); M.box(-hw + S, -hh, 0, hw - S, -hh + 0.09, 0.032, 'paint'); M.box(-hw + S, -0.04, 0, hw - S, 0.04, 0.032, 'paint')
    if lod:
        M.box(-hw + S, -hh + 0.09, 0.008, hw - S, -0.04, 0.02, 'paint'); M.box(-hw + S, 0.04, 0.008, hw - S, hh - 0.07, 0.02, 'paint')
        return
    c, sn, hy, hz = math.cos(0.6), math.sin(0.6), 0.026, 0.006   # slats tilted 0.6 rad
    M.bev = False
    corners = [(-hy, -hz), (hy, -hz), (hy, hz), (-hy, hz)]
    for (ya, yb) in ((-hh + 0.09, -0.04), (0.04, hh - 0.07)):
        k = int((yb - ya) / 0.045)
        for i in range(k):
            y = ya + (i + 0.5) * (yb - ya) / k
            M.prism([(0.016 + a * sn + b * c, y + a * c - b * sn) for a, b in corners], -hw + S, hw - S, 'x', 'paint')


def p_column(M, H=4.0, R=0.24):
    """A fluted Doric column with base and capital; origin at the bottom centre."""
    lod = M.lod; segs = 12 if lod else 40
    M.box(-R - 0.08, 0, -R - 0.08, R + 0.08, 0.12, R + 0.08, 'stone')
    M.lathe([(0, 0.12), (R + 0.05, 0.12), (R + 0.055, 0.15), (R + 0.03, 0.2), (R + 0.01, 0.22), (0, 0.22)], segs, 'stone')
    flutes = 20
    radial = None if lod else (lambda a: 1.0 - 0.045 * max(0.0, math.cos(a * flutes)) ** 2)
    M.lathe([(0, 0.22), (R, 0.22), (R * 0.97, 0.22 + (H - 0.5) * 0.4), (R * 0.84, H - 0.38), (0, H - 0.38)], segs, 'stone', radial=radial)
    M.lathe([(0, H - 0.38), (R * 0.86, H - 0.38), (R * 0.9, H - 0.34), (R * 0.9, H - 0.31), (R * 1.12, H - 0.24), (R * 1.18, H - 0.2), (0, H - 0.2)], segs, 'stone')
    M.box(-R * 1.3, H - 0.2, -R * 1.3, R * 1.3, H, R * 1.3, 'stone')


PIECES = {
    'win': (lambda M: p_win(M), {'nominal': {'w': 0.95, 'h': 1.35}, 'anchor': 'opening centre'}),
    'win6': (lambda M: p_win(M, cols=3, rows=2), {'nominal': {'w': 0.95, 'h': 1.35}, 'anchor': 'opening centre'}),
    'win_in': (lambda M: p_win(M, inner=True), {'nominal': {'w': 0.95, 'h': 1.35}, 'anchor': 'opening centre, inner wall face'}),
    'win_arch': (lambda M: p_win_arch(M), {'nominal': {'w': 0.8, 'h': 2.2}, 'anchor': 'opening centre'}),
    'shop': (lambda M: p_shop(M), {'nominal': {'w': 1.7, 'h': 2.95}, 'anchor': 'bottom centre at floor'}),
    'door': (lambda M: p_door(M), {'nominal': {'w': 1.3, 'h': 2.45}, 'anchor': 'bottom centre of the opening'}),
    'door_plain': (lambda M: p_door(M, transom=False), {'nominal': {'w': 1.3, 'h': 2.45}, 'anchor': 'bottom centre of the opening'}),
    'leaf': (lambda M: p_leaf(M), {'nominal': {'w': 1.3, 'h': 2.45}, 'unit': [1.3, 2.45], 'anchor': 'hinge, bottom'}),
    'batwing': (lambda M: p_batwing(M), {'nominal': {'w': 0.8, 'h': 1.25}, 'unit': [0.8, 1.25], 'anchor': 'hinge, bottom'}),
    'post': (lambda M: p_post(M), {'nominal': {'h': 3.0}, 'anchor': 'bottom centre'}),
    'post_l': (lambda M: p_post(M, brackets='left'), {'nominal': {'h': 3.0}, 'anchor': 'bottom centre'}),
    'post_r': (lambda M: p_post(M, brackets='right'), {'nominal': {'h': 3.0}, 'anchor': 'bottom centre'}),
    'rail': (lambda M: p_rail(M), {'nominal': {'l': 1.0, 'h': 0.9}, 'anchor': 'bottom, start'}),
    'cornice': (lambda M: p_cornice(M), {'nominal': {'l': 1.0, 'h': 0.7}, 'anchor': 'frieze foot at the wall, start'}),
    'cbracket': (lambda M: p_cbracket(M), {'nominal': {'h': 0.45}, 'anchor': 'foot at the wall'}),
    'ped_arch': (lambda M: p_pediment(M, 'arch'), {'nominal': {'w': 2.4}, 'anchor': 'bottom centre'}),
    'ped_step': (lambda M: p_pediment(M, 'step'), {'nominal': {'w': 2.4}, 'anchor': 'bottom centre'}),
    'ped_gable': (lambda M: p_pediment(M, 'gable'), {'nominal': {'w': 2.4}, 'anchor': 'bottom centre'}),
    'fascia': (lambda M: p_fascia(M), {'nominal': {'l': 1.0}, 'anchor': 'top, start'}),
    'tails': (lambda M: p_tails(M), {'nominal': {'l': 1.2, 'd': 0.5}, 'anchor': 'top at the wall, start'}),
    'barge': (lambda M: p_barge(M), {'nominal': {'l': 1.0}, 'anchor': 'top, start'}),
    'chimney_cap': (lambda M: p_chimney_cap(M), {'nominal': {'s': 0.75}, 'anchor': 'top centre of the shaft'}),
    'steps': (lambda M: p_steps(M), {'nominal': {'w': 1.6, 'rise': 0.25}, 'anchor': 'deck front edge, centre'}),
    'shutter': (lambda M: p_shutter(M), {'nominal': {'w': 0.5, 'h': 1.4}, 'anchor': 'centre'}),
    'column': (lambda M: p_column(M), {'nominal': {'h': 4.0, 'r': 0.24}, 'anchor': 'bottom centre'}),
}


# ------------------------------------------------------------------ Blender objects
def _mat(key):
    name = f'kit_{key}'
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = VIEW.get(key, (0.5, 0.5, 0.5, 1))
    return m


def to_object(M, name, coll):
    keys = sorted(set(M.m))
    me = bpy.data.meshes.get(name)
    if me: bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    me.from_pydata(M.v, [], M.f)
    for k in keys: me.materials.append(_mat(k))
    me.polygons.foreach_set('material_index', [keys.index(k) for k in M.m])
    me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bw = bm.edges.layers.float.get('bevel_weight_edge') or bm.edges.layers.float.new('bevel_weight_edge')
    bm.faces.ensure_lookup_table()
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        sharp = len(e.link_faces) != 2 or e.calc_face_angle(0.0) > math.radians(30)
        e.smooth = not sharp
        e[bw] = 1.0 if sharp and all(M.b[f.index] for f in e.link_faces) else 0.0
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.get(name)
    if ob: bpy.data.objects.remove(ob)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    if M.lod == 0:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = 0.004; b.segments = 1; b.limit_method = 'WEIGHT'
        b.harden_normals = True; b.use_clamp_overlap = True
    return ob


def mesh_arrays(ob, unit=None):
    """Triangles of the evaluated object grouped by material: welded positions, corner normals, box UVs (metres)."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    nv, nl, nt, npl = len(me.vertices), len(me.loops), len(me.loop_triangles), len(me.polygons)
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    cn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
    tl = np.empty(nt * 3, np.int64); me.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    tv = np.empty(nt * 3, np.int64); me.loop_triangles.foreach_get('vertices', tv); tv = tv.reshape(-1, 3)
    tm = np.empty(nt, np.int64); me.loop_triangles.foreach_get('material_index', tm)
    tp = np.empty(nt, np.int64); me.loop_triangles.foreach_get('polygon_index', tp)
    pn = np.empty(npl * 3, np.float32); me.polygon_normals.foreach_get('vector', pn); pn = pn.reshape(-1, 3)
    names = [m.name[4:] for m in me.materials]
    groups = []
    for mi, key in enumerate(names):
        sel = tm == mi
        if not sel.any(): continue
        L = tl[sel].reshape(-1); V = tv[sel].reshape(-1); P = np.repeat(tp[sel], 3)
        pos = co[V].astype(np.float64); nrm = cn[L].astype(np.float64); fn = pn[P]
        ax = np.abs(fn).argmax(1)
        uv = np.where((ax == 0)[:, None], pos[:, [2, 1]], np.where((ax == 1)[:, None], pos[:, [0, 2]], pos[:, [0, 1]]))
        if unit:  # normalised to a unit square; the inverse-transpose keeps the shading right once the game scales it back
            pos = pos / np.array([unit[0], unit[1], 1.0]); nrm = nrm * np.array([unit[0], unit[1], 1.0])
        keyarr = np.round(np.hstack([pos * 1e4, nrm * 1e3, uv * 1e4])).astype(np.int64)
        uniq, first, inv = np.unique(keyarr, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        groups.append({'mat': key, 'position': pos[first].astype(np.float32), 'normal': nrm[first].astype(np.float32),
                       'uv': uv[first].astype(np.float32), 'index': inv.astype(np.uint32)})
    ev.to_mesh_clear()
    return groups


def write_kit(pieces, path):
    """pieces: {name: {'lods': [groups...], 'meta': {...}}}; 'SDK1', header length, JSON header, aligned buffers."""
    blob = bytearray()
    def put(arr):
        while len(blob) % 4: blob.append(0)
        off = len(blob); blob.extend(np.ascontiguousarray(arr).tobytes()); return off
    head = {'format': 'sundown-kit', 'version': 1, 'pieces': {}}
    for name, P in pieces.items():
        lods = []
        for groups in P['lods']:
            gl = []
            for g in groups:
                n = len(g['position'])
                nrm = np.clip(np.round(g['normal'] / np.maximum(np.linalg.norm(g['normal'], axis=1, keepdims=True), 1e-6) * 127), -127, 127).astype(np.int8)
                nrm4 = np.zeros((n, 4), np.int8); nrm4[:, :3] = nrm
                idx = g['index'].astype(np.uint16 if n < 65536 else np.uint32)
                gl.append({'mat': g['mat'], 'count': n, 'position': put(g['position']), 'normal': put(nrm4), 'uv': put(g['uv']),
                           'index': put(idx), 'indexCount': int(len(idx)), 'indexType': 'u16' if n < 65536 else 'u32'})
            allp = np.vstack([g['position'] for g in groups])
            lods.append({'groups': gl, 'tris': int(sum(len(g['index']) for g in groups) // 3), 'bounds': [round(float(v), 4) for v in [*allp.min(0), *allp.max(0)]]})
        head['pieces'][name] = {'lods': lods, **P['meta']}
    hj = json.dumps(head, separators=(',', ':')).encode('utf-8')
    while len(hj) % 4: hj += b' '
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(b'SDK1'); f.write(struct.pack('<I', len(hj))); f.write(hj); f.write(bytes(blob))
    return os.path.getsize(path)


def build_kit(names=None, export=True, preview=True):
    """Models every piece at LOD 0 and 1, exports assets/buildings/kit.sdk and lays out a preview (standing up)."""
    coll = bpy.data.collections.get('BuildingKit') or bpy.data.collections.new('BuildingKit')
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)
    out, report = {}, {}
    for name, (fn, meta) in PIECES.items():
        if names and name not in names: continue
        lods = []
        for lod in (0, 1):
            M = MB(lod); fn(M)
            ob = to_object(M, f'kit_{name}_L{lod}', coll)
            groups = mesh_arrays(ob, unit=meta.get('unit'))
            lods.append(groups)
            ob.hide_viewport = lod == 1; ob.hide_render = lod == 1
        out[name] = {'lods': lods, 'meta': meta}
        report[name] = [int(sum(len(g['index']) for g in G) // 3) for G in lods]
    size = write_kit(out, os.path.join(OUT, 'kit.sdk')) if export else 0
    if preview: lay_out(coll)
    return {'pieces': len(out), 'tris': report, 'bytes': size}


def lay_out(coll):
    """Stands the LOD 0 pieces up in rows (game Y up becomes Blender Z up) under an empty, for screenshots."""
    root = bpy.data.objects.get('KitPreview') or bpy.data.objects.new('KitPreview', None)
    if root.name not in coll.objects: coll.objects.link(root)
    root.rotation_euler = (math.pi / 2, 0, 0)
    rows = [['win', 'win6', 'win_arch', 'shop', 'door', 'leaf', 'batwing', 'shutter'], ['post', 'post_l', 'post_r', 'rail', 'column', 'steps', 'chimney_cap'],
            ['cornice', 'cbracket', 'ped_arch', 'ped_step', 'ped_gable', 'fascia', 'tails', 'barge', 'win_in']]
    for r, names in enumerate(rows):
        x = 0.0
        for n in names:
            ob = bpy.data.objects.get(f'kit_{n}_L0')
            if not ob: continue
            ob.parent = root
            xs = [v.co.x for v in ob.data.vertices] or [0, 1]
            ob.location = (x - min(xs), -4.6 * r, 0)
            x += max(xs) - min(xs) + 0.5
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type == 'VIEW_3D':
            sh = area.spaces[0].shading; sh.type = 'SOLID'; sh.color_type = 'MATERIAL'; sh.light = 'STUDIO'
            sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = True
    return True

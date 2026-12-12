"""
Sundown Trail: the Temple of the Quiet Rain in Jade Hollow (Part 26c), modelled in Blender.

Chinese miners who worked the Greywind lodes found warm springs in a hollow north of Mirror Lake, where the snow
never settles and the mist never lifts, planted bamboo from home round them and built a small temple. These are its
parts; the game (src/world/JadeHollow.js) sets them in the hollow among the bamboo, the springs and the mist.

  hall          the main hall on a stone platform: a red-columned verandah with painted brackets, lattice doors
                with paper behind them, white walls, a grand hipped roof of grey tube tiles that sweeps up at the
                corners, a ridge with curled ends, raised hips with upturned tails, a name board, red lanterns
  gate          the paifang: three bays on red columns, small tiled roofs, the centre one higher, a name board
  pagoda        a three-tier hexagonal pagoda: white walls, red corner posts, curved eaves with bells, a gilt spire
  pavilion      an open hexagonal pavilion by the springs: red columns, a railing, a pointed curving roof
  lantern       a stone lantern with a warm light in its firebox
  lantern_red   a red paper lantern on a cord, gilt caps and a tassel
  burner        the bronze incense burner: a three-legged cauldron with handles and a lid
  wall          6 m of courtyard wall, white plaster under a tiled coping
  moongate      the same wall with a round moon gate through it
  bridge        a little arched stone bridge with posts and rails

Frame and conventions as castle_kit.py (whose mesh builder this borrows): +Y up, metres, each piece on the ground at
its origin, front toward +Z. Material keys (src/world/JadeHollow.js): stone, stoneDark, plaster, lacquer,
lacquerDark, teal, gold, tile (grey tube tiles; the game swaps in green for the pagoda and pavilion), wood, paper,
paperRed (both glow at night), bronze, iron, void.

Run inside Blender:
    ns = {"__file__": r"E:/sundown-trail/tools/blender/temple_kit.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["build_temple"]()          # every piece at two LODs, exports assets/buildings/temple.sdk, lays out a preview
"""
import os, math, random

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/temple_kit.py"))
_ck = {'__name__': 'sd_castle_kit', '__file__': os.path.join(_HERE, 'castle_kit.py')}
exec(open(_ck['__file__'], encoding='utf-8').read(), _ck)
MB, S, at, bar, sphere, arch_pts, gable_roof = _ck['MB'], _ck['S'], _ck['at'], _ck['bar'], _ck['sphere'], _ck['arch_pts'], _ck['gable_roof']
bpy, bmesh, to_object_base = _ck['bpy'], _ck['bmesh'], _ck['to_object']
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'buildings')
TAU, PI = math.tau, math.pi
FOUND = -3.0
_ck['VIEW'].update({'lacquer': (0.55, 0.1, 0.07, 1), 'lacquerDark': (0.18, 0.05, 0.04, 1), 'teal': (0.1, 0.38, 0.36, 1), 'tile': (0.22, 0.24, 0.26, 1),
                    'paper': (0.92, 0.88, 0.76, 1), 'paperRed': (0.8, 0.12, 0.08, 1)})


# ------------------------------------------------------------------ the curved roof
def _surface(M, grid, mat):
    """Quads over a grid of points (rows of equal length)."""
    rows, cols = len(grid), len(grid[0])
    base = M.add_verts([p for row in grid for p in row])
    for r in range(rows - 1):
        for c in range(cols - 1):
            a = base + r * cols + c
            M.face([a, a + 1, a + cols + 1, a + cols], mat)
    return base


def _face_grids(edge, apex_line, n, m, rise, lift, p, y0, thick, side_lift_fn):
    """Top and bottom point grids for one face: edge(w) is the eave point at w in [-1, 1], apex_line(w) the ridge point."""
    top, bot = [], []
    for i in range(n + 1):
        s = i / n
        rt, rb = [], []
        for j in range(m + 1):
            w = -1.0 + 2.0 * j / m
            ex, ez = edge(w); ax, az = apex_line(w)
            x, z = ex + (ax - ex) * s, ez + (az - ez) * s
            h = y0 + rise * s ** p + lift * abs(w) ** 6 * (1 - s) ** 3 + side_lift_fn(w, s)
            rt.append((x, h, z)); rb.append((x, h - thick * (1.0 - 0.5 * s), z))
        top.append(rt); bot.append(rb)
    return top, bot


def _close_face(M, top, bot, mat):
    """The underside (reversed) and the strip along the eave. Neighbouring faces share their hip and ridge rows, top
    and bottom, so together the faces make one closed shell."""
    _surface(M, [row[::-1] for row in bot], mat)
    t, b = top[0], bot[0]
    for j in range(len(t) - 1):
        i = M.add_verts([t[j], t[j + 1], b[j + 1], b[j]])
        M.face([i, i + 1, i + 2, i + 3], mat)


def cn_roof(M, lod, cx, cz, A, B, y0, rise, ov=1.2, lift=0.8, p=1.7, thick=0.3, mat='tile', ridge=True, hips=True, curls=True, grid=(10, 16)):
    """A hipped Chinese roof over a footprint of half sizes A (x) and B (z), eaves at y0 sticking out by ov: concave
    slopes, corners sweeping up by lift, a thick eave edge, a ridge beam with curled ends and raised hips with tails."""
    AA, BB = A + ov, B + ov
    R = max(0.0, AA - BB)
    n, m = S(grid[0], lod, 3), S(grid[1], lod, 4)
    faces = [
        (lambda w: (cx + w * AA, cz + BB), lambda w: (cx + w * R, cz)),    # front (+Z)
        (lambda w: (cx - w * AA, cz - BB), lambda w: (cx - w * R, cz)),    # back
        (lambda w: (cx + AA, cz - w * BB), lambda w: (cx + R, cz)),        # east end (a triangle when R > 0 ends at the ridge end)
        (lambda w: (cx - AA, cz + w * BB), lambda w: (cx - R, cz)),        # west end
    ]
    for edge, apex in faces:
        top, bot = _face_grids(edge, apex, n, m, rise, lift, p, y0, thick, lambda w, s: 0.0)
        _surface(M, top, mat); _close_face(M, top, bot, mat)
    top_y = y0 + rise
    if ridge:
        M.box(cx - R - 0.3, top_y - 0.15, cz - 0.28, cx + R + 0.3, top_y + 0.45, cz + 0.28, mat)
        M.box(cx - R - 0.32, top_y + 0.45, cz - 0.2, cx + R + 0.32, top_y + 0.55, cz + 0.2, 'stoneDark')
        if curls:
            for sx in (-1, 1):   # chiwen: a curl rising at each ridge end
                x0 = cx + sx * (R + 0.2)
                pts = [(0.0, 0.0), (0.35, 0.0), (0.5, 0.35), (0.42, 0.85), (0.15, 1.15), (-0.12, 1.05), (0.05, 0.85), (0.2, 0.62), (0.1, 0.32), (-0.05, 0.2)]
                M.prism([(x0 + sx * px, top_y + 0.4 + py) for px, py in pts][:: (1 if sx > 0 else -1)], cz - 0.12, cz + 0.12, 'z', mat)
    if hips:
        for sx in (-1, 1):
            for sz in (-1, 1):   # the hip line from the ridge end to the corner, raised, with a tail flicking up
                prev = None
                k = S(8, lod, 4)
                for i in range(k + 1):
                    s = 1.0 - i / k
                    x = cx + sx * (R + (AA - R) * (1 - s)); z = cz + sz * BB * (1 - s)
                    y = y0 + rise * s ** p + lift * (1 - s) ** 3 + 0.12
                    if prev: bar(M, prev, (x, y, z), 0.22, 0.26, mat)
                    prev = (x, y, z)
                tail = (prev[0] + sx * 0.35, prev[1] + 0.55, prev[2] + sz * 0.35)
                bar(M, prev, tail, 0.18, 0.22, mat)
                if lod == 0: sphere(M, prev[0] + sx * 0.15, prev[1] - 0.35, prev[2] + sz * 0.15, 0.09, 'bronze', 6, 4)   # a little bell under the corner


def hex_roof(M, lod, cx, cz, r, y0, rise, ov=0.9, lift=0.6, p=1.8, thick=0.25, mat='tile', sides=6, a0=PI / 6, finial=True, grid=(9, 8), bells=True):
    """A pointed roof over a regular polygon (eave radius r + ov), concave, corners swept up, raised hips."""
    rr = r + ov
    corners = [(cx + math.cos(a0 + k / sides * TAU) * rr, cz + math.sin(a0 + k / sides * TAU) * rr) for k in range(sides)]
    n, m = S(grid[0], lod, 3), S(grid[1], lod, 3)
    for k in range(sides):
        (x0, z0), (x1, z1) = corners[k], corners[(k + 1) % sides]
        edge = (lambda x0, z0, x1, z1: (lambda w: (x0 + (x1 - x0) * (w + 1) / 2, z0 + (z1 - z0) * (w + 1) / 2)))(x0, z0, x1, z1)
        apex = lambda w: (cx, cz)
        top, bot = _face_grids(edge, apex, n, m, rise, lift, p, y0, thick, lambda w, s: 0.0)
        _surface(M, top, mat); _close_face(M, top, bot, mat)
    for (x, z) in corners:   # raised hips with tails
        prev = None; k = S(7, lod, 4)
        for i in range(k + 1):
            s = 1.0 - i / k
            px, pz = x + (cx - x) * s, z + (cz - z) * s
            y = y0 + rise * s ** p + lift * (1 - s) ** 3 + 0.1
            if prev: bar(M, prev, (px, y, pz), 0.16, 0.2, mat)
            prev = (px, y, pz)
        dx, dz = (x - cx) / rr, (z - cz) / rr
        bar(M, prev, (prev[0] + dx * 0.3, prev[1] + 0.45, prev[2] + dz * 0.3), 0.14, 0.18, mat)
        if lod == 0 and bells: sphere(M, prev[0] + dx * 0.1, prev[1] - 0.3, prev[2] + dz * 0.1, 0.07, 'bronze', 6, 4)
    if finial:
        M.lathe([(0.22, y0 + rise - 0.2), (0.16, y0 + rise + 0.3), (0.26, y0 + rise + 0.45), (0.0, y0 + rise + 0.62)], S(10, lod, 6), 'gold', cx, cz)
        sphere(M, cx, y0 + rise + 0.95, cz, 0.18, 'gold', S(10, lod, 6), S(6, lod, 4))
        M.lathe([(0.05, y0 + rise + 1.1), (0.0, y0 + rise + 1.6)], S(6, lod, 4), 'gold', cx, cz)


# ------------------------------------------------------------------ details
def column(M, lod, x, z, y0, h, r=0.24, base=True, cap=True):
    n = S(14, lod, 8)
    if base: M.lathe([(r + 0.14, y0), (r + 0.16, y0 + 0.12), (r + 0.08, y0 + 0.26), (r, y0 + 0.3)], n, 'stoneDark', x, z)
    M.lathe([(r, y0 + 0.28), (r * 0.94, y0 + h)], n, 'lacquer', x, z)
    if cap:   # a bracket set (dougong), simplified: stacked painted blocks spreading upward
        M.box(x - r - 0.05, y0 + h, z - r - 0.05, x + r + 0.05, y0 + h + 0.2, z + r + 0.05, 'teal')
        M.box(x - r - 0.25, y0 + h + 0.2, z - 0.16, x + r + 0.25, y0 + h + 0.38, z + 0.16, 'gold')
        M.box(x - 0.16, y0 + h + 0.2, z - r - 0.25, x + 0.16, y0 + h + 0.38, z + r + 0.25, 'gold')
        M.box(x - r - 0.45, y0 + h + 0.38, z - r - 0.45, x + r + 0.45, y0 + h + 0.56, z + r + 0.45, 'teal')


def lattice_panel(M, lod, x0, x1, y0, y1, z, step=0.22):
    """A door or window panel facing +Z: a red frame, a grid of dark bars, paper behind."""
    M.box(x0, y0, z - 0.06, x1, y1, z - 0.02, 'paper')
    f = 0.09
    M.box(x0, y0, z - 0.02, x0 + f, y1, z + 0.05, 'lacquer'); M.box(x1 - f, y0, z - 0.02, x1, y1, z + 0.05, 'lacquer')
    M.box(x0, y1 - f, z - 0.02, x1, y1, z + 0.05, 'lacquer'); M.box(x0, y0, z - 0.02, x1, y0 + f, z + 0.05, 'lacquer')
    mid = y0 + (y1 - y0) * 0.32
    M.box(x0, mid - 0.05, z - 0.02, x1, mid + 0.05, z + 0.05, 'lacquer')
    M.box(x0 + f, y0 + f, z - 0.03, x1 - f, mid - 0.05, z + 0.02, 'lacquerDark')   # solid lower panel
    if lod: return
    xs = int((x1 - x0 - 2 * f) / step); ys = int((y1 - mid - f) / step)
    for i in range(1, xs + 1):
        xx = x0 + f + i * (x1 - x0 - 2 * f) / (xs + 1)
        M.box(xx - 0.018, mid + 0.05, z - 0.02, xx + 0.018, y1 - f, z + 0.025, 'wood')
    for j in range(1, ys + 1):
        yy = mid + 0.05 + j * (y1 - f - mid - 0.05) / (ys + 1)
        M.box(x0 + f, yy - 0.018, z - 0.02, x1 - f, yy + 0.018, z + 0.025, 'wood')


def red_lantern(M, lod, x, y_top, z, r=0.3, h=0.55, cord=0.6):
    n = S(14, lod, 8)
    M.box(x - 0.012, y_top - cord, z - 0.012, x + 0.012, y_top, z + 0.012, 'iron')
    yc = y_top - cord - h / 2
    M.lathe([(r * 0.45, yc - h / 2 - 0.06), (r * 0.5, yc - h / 2)], n, 'gold', x, z)
    prof = [(r * 0.5, yc - h / 2)] + [(r * math.sin(PI * (0.12 + 0.76 * k / 8)), yc - h / 2 + h * k / 8) for k in range(1, 8)] + [(r * 0.5, yc + h / 2)]
    M.lathe(prof, n, 'paperRed', x, z)
    M.lathe([(r * 0.5, yc + h / 2), (r * 0.45, yc + h / 2 + 0.06)], n, 'gold', x, z)
    M.box(x - 0.03, yc - h / 2 - 0.36, z - 0.03, x + 0.03, yc - h / 2 - 0.06, z + 0.03, 'paperRed')


def name_board(M, x, y, z, w, h, vertical=False):
    M.box(x - w / 2 - 0.08, y - h / 2 - 0.08, z, x + w / 2 + 0.08, y + h / 2 + 0.08, z + 0.08, 'gold')
    M.box(x - w / 2, y - h / 2, z + 0.08, x + w / 2, y + h / 2, z + 0.12, 'lacquerDark')
    k = 4 if not vertical else 3
    for i in range(k):   # gilt characters, as blocks
        if vertical: cxp, cyp = x, y + h / 2 - (i + 0.5) * h / k
        else: cxp, cyp = x - w / 2 + (i + 0.5) * w / k, y
        s = min(w / k, h) * 0.32 if not vertical else min(w, h / k) * 0.32
        M.box(cxp - s, cyp - s, z + 0.12, cxp + s, cyp + s, z + 0.15, 'gold')


# ------------------------------------------------------------------ pieces
def p_hall(M, lod):
    W, D, Hp = 17.0, 13.0, 1.2
    M.box(-W / 2, FOUND, -D / 2, W / 2, Hp, D / 2, 'stone')
    M.box(-W / 2 - 0.12, Hp - 0.18, -D / 2 - 0.12, W / 2 + 0.12, Hp, D / 2 + 0.12, 'stoneDark')
    for k, top_y in enumerate((0.4, 0.8, Hp)): M.box(-2.6, -0.3, D / 2, 2.6, top_y, D / 2 + 0.45 * (3 - k), 'stoneDark')   # the front steps
    if lod == 0:   # a stone balustrade round the platform, open at the steps
        for sx in (-1, 1):
            for k in range(6):
                x = sx * (2.8 + k * 1.15)
                M.box(x - 0.1, Hp, D / 2 - 0.25, x + 0.1, Hp + 0.75, D / 2 - 0.05, 'stoneDark')
            M.box(sx * 2.8 - 0.06 * sx, Hp + 0.52, D / 2 - 0.22, sx * (W / 2 - 0.3), Hp + 0.62, D / 2 - 0.08, 'stoneDark')
    # the walls of the hall proper, set back behind the verandah
    cw, cd, ch = 5.7, 3.9, 4.4
    M.box(-cw, Hp, -cd, cw, Hp + ch, -cd + 0.35, 'plaster')
    M.box(-cw, Hp, -cd, -cw + 0.35, Hp + ch, cd, 'plaster'); M.box(cw - 0.35, Hp, -cd, cw, Hp + ch, cd, 'plaster')
    M.box(-cw, Hp + ch - 0.25, -cd, cw, Hp + ch, cd, 'lacquer')
    # the front: six lattice door panels between red posts
    panels = 6; pw = (2 * cw - 0.7) / panels
    for i in range(panels):
        x0 = -cw + 0.35 + i * pw; lattice_panel(M, lod, x0 + 0.02, x0 + pw - 0.02, Hp, Hp + 3.4, cd)
    M.box(-cw, Hp + 3.4, cd - 0.08, cw, Hp + ch - 0.25, cd + 0.02, 'lacquerDark')
    for sx in (-1, 1): window_lat(M, lod, sx * cw, Hp + 1.2, 0.0, sx)
    # the verandah columns, beams and painted frieze
    xs = (-7.2, -4.3, -1.45, 1.45, 4.3, 7.2); zc = 5.4; ht = 4.4
    for x in xs:
        for z in (-zc, zc): column(M, lod, x, z, Hp, ht)
    for z in (-1.8, 1.8):
        for x in (-7.2, 7.2): column(M, lod, x, z, Hp, ht)
    top = Hp + ht + 0.56
    for z in (-zc, zc):
        M.box(-7.6, top - 0.6, z - 0.2, 7.6, top - 0.1, z + 0.2, 'lacquer')
        M.box(-7.7, top - 0.1, z - 0.24, 7.7, top + 0.45, z + 0.24, 'teal')
    for x in (-7.2, 7.2):
        M.box(x - 0.2, top - 0.6, -zc, x + 0.2, top - 0.1, zc, 'lacquer')
        M.box(x - 0.24, top - 0.1, -zc - 0.24, x + 0.24, top + 0.45, zc + 0.24, 'teal')
    M.box(-7.4, top + 0.45, -5.6, 7.4, top + 0.7, 5.6, 'lacquerDark')                 # the eave plate the roof sits on
    cn_roof(M, lod, 0.0, 0.0, 7.4, 5.6, top + 0.6, 5.2, ov=1.7, lift=1.0, p=1.7, thick=0.32)
    name_board(M, 0.0, top - 1.3, zc + 0.24, 2.6, 0.9)
    for x in (-2.9, 2.9): red_lantern(M, lod, x, top - 0.6, zc + 0.05)
    for x in (-6.0, 6.0): red_lantern(M, lod, x, top - 0.6, zc + 0.05, 0.24, 0.45, 0.5)


def window_lat(M, lod, x, y, z, side):
    """A round lattice window on a side wall (facing ±X)."""
    at(M, side * PI / 2, x, z)
    n = S(16, lod, 8); r = 0.8
    ring_out = [(math.cos(k / n * TAU) * (r + 0.14), y + 0.9 + math.sin(k / n * TAU) * (r + 0.14)) for k in range(n)]
    ring_in = [(math.cos(k / n * TAU) * r, y + 0.9 + math.sin(k / n * TAU) * r) for k in range(n)]
    for k in range(n):
        j = (k + 1) % n
        M.prism([ring_in[k], ring_in[j], ring_out[j], ring_out[k]], 0.0, 0.1, 'z', 'lacquer')
    M.prism(ring_in[::-1], -0.06, 0.0, 'z', 'paper')
    if lod == 0:
        for k in range(-2, 3):
            M.box(k * 0.3 - 0.02, y + 0.9 - math.sqrt(max(0.0, r * r - (k * 0.3) ** 2)), 0.0, k * 0.3 + 0.02, y + 0.9 + math.sqrt(max(0.0, r * r - (k * 0.3) ** 2)), 0.04, 'wood')
            M.box(-math.sqrt(max(0.0, r * r - (k * 0.3) ** 2)), y + 0.9 + k * 0.3 - 0.02, 0.0, math.sqrt(max(0.0, r * r - (k * 0.3) ** 2)), y + 0.9 + k * 0.3 + 0.02, 0.04, 'wood')
    M.xf = None


def p_gate(M, lod):
    for x, h in ((-4.6, 4.3), (-1.8, 5.2), (1.8, 5.2), (4.6, 4.3)):
        M.box(x - 0.42, FOUND, -0.42, x + 0.42, 0.55, 0.42, 'stoneDark')
        for sz in (-1, 1): M.prism([(0.42 * sz, 0.0), (1.2 * sz, 0.0), (0.42 * sz, 1.1)][:: (1 if sz < 0 else -1)], x - 0.16, x + 0.16, 'x', 'stoneDark')
        column(M, lod, x, 0.0, 0.55, h - 0.55, 0.26, base=False, cap=False)
    for (x0, x1, y) in ((-4.9, -1.5, 3.6), (1.5, 4.9, 3.6), (-2.1, 2.1, 4.4)):
        M.box(x0, y, -0.22, x1, y + 0.35, 0.22, 'lacquer'); M.box(x0, y + 0.35, -0.26, x1, y + 0.75, 0.26, 'teal')
    M.box(-2.1, 5.15, -0.24, 2.1, 5.5, 0.24, 'lacquer')
    name_board(M, 0.0, 4.82 + 0.0, 0.27, 1.5, 0.62)
    cn_roof(M, lod, 0.0, 0.0, 2.1, 0.35, 5.5, 1.2, ov=0.75, lift=0.5, p=1.6, thick=0.22, curls=True, grid=(6, 10))
    for sx in (-1, 1): cn_roof(M, lod, sx * 3.2, 0.0, 1.55, 0.3, 4.35, 0.95, ov=0.6, lift=0.4, p=1.6, thick=0.2, curls=False, grid=(5, 8))


def p_pagoda(M, lod):
    n6 = 6; a0 = PI / 6
    def hexp(r): return [(math.cos(a0 + k / n6 * TAU) * r, math.sin(a0 + k / n6 * TAU) * r) for k in range(n6)]
    M.prism(hexp(3.7)[::-1], FOUND, 0.8, 'y', 'stone')
    M.prism(hexp(3.85)[::-1], 0.62, 0.8, 'y', 'stoneDark')
    y = 0.8
    for tier, (r, h, rr, rise) in enumerate(((2.4, 3.0, 3.1, 1.3), (2.0, 2.4, 2.6, 1.1), (1.6, 2.0, 2.1, 2.6))):
        M.prism(hexp(r)[::-1], y - 0.6, y + h, 'y', 'plaster')   # down into the roof below
        for (cx, cz) in hexp(r + 0.05): M.lathe([(0.15, y), (0.14, y + h)], S(8, lod, 5), 'lacquer', cx, cz)
        M.prism(hexp(r + 0.12)[::-1], y + h - 0.35, y + h, 'y', 'lacquer')
        M.prism(hexp(r + 0.25)[::-1], y + h, y + h + 0.25, 'y', 'teal')
        for k in range(n6):   # a dark doorway or a lattice window on every face
            ang = a0 + (k + 0.5) / n6 * TAU
            at(M, PI / 2 - ang, 0.0, 0.0)
            zf = r * math.cos(PI / n6) - 0.02
            if tier == 0 and k == 1: M.box(-0.55, y, zf - 0.05, 0.55, y + 2.0, zf + 0.02, 'void')
            else: lattice_panel(M, lod, -0.42, 0.42, y + h * 0.3, y + h * 0.3 + min(1.3, h * 0.55), zf + 0.04, 0.2)
            M.xf = None
        last = tier == 2
        hex_roof(M, lod, 0.0, 0.0, rr - 0.6, y + h + 0.2, rise, ov=0.9, lift=0.55, p=1.8, thick=0.24, finial=last, grid=(7, 6))
        if not last:   # the next tier stands on a short drum above this roof
            y = y + h + 0.2 + rise * 0.55
            M.prism(hexp(r - 0.25)[::-1], y - 0.6, y, 'y', 'teal')


def p_pavilion(M, lod):
    n6 = 6; a0 = PI / 6
    def hexp(r): return [(math.cos(a0 + k / n6 * TAU) * r, math.sin(a0 + k / n6 * TAU) * r) for k in range(n6)]
    M.prism(hexp(3.3)[::-1], FOUND, 0.6, 'y', 'stone')
    M.prism(hexp(3.42)[::-1], 0.45, 0.6, 'y', 'stoneDark')
    M.prism(hexp(3.9)[::-1], FOUND, 0.3, 'y', 'stoneDark')            # a step all round
    cols = hexp(2.65)
    for (x, z) in cols: column(M, lod, x, z, 0.6, 3.0, 0.16, base=True, cap=False)
    M.prism(hexp(2.85)[::-1], 3.45, 3.75, 'y', 'lacquer')
    M.prism(hexp(2.95)[::-1], 3.75, 3.95, 'y', 'teal')
    for k in range(n6):   # a railing between the columns on five sides (the sixth is the way in)
        if k == 1: continue
        (x0, z0), (x1, z1) = cols[k], cols[(k + 1) % n6]
        bar(M, (x0, 1.35, z0), (x1, 1.35, z1), 0.1, 0.1, 'lacquer')
        bar(M, (x0, 0.95, z0), (x1, 0.95, z1), 0.07, 0.07, 'lacquer')
        if lod == 0:
            for t in (0.25, 0.5, 0.75):
                px, pz = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
                M.box(px - 0.04, 0.6, pz - 0.04, px + 0.04, 1.35, pz + 0.04, 'lacquer')
        # a bench along the inside
        bar(M, (x0 * 0.82, 0.98, z0 * 0.82), (x1 * 0.82, 0.98, z1 * 0.82), 0.42, 0.08, 'wood')
    hex_roof(M, lod, 0.0, 0.0, 2.9, 3.85, 2.9, ov=0.95, lift=0.7, p=1.9, thick=0.24)


def p_lantern(M, lod):
    n6 = 6; a0 = PI / 6
    def hexp(r): return [(math.cos(a0 + k / n6 * TAU) * r, math.sin(a0 + k / n6 * TAU) * r) for k in range(n6)]
    M.prism(hexp(0.42)[::-1], -0.4, 0.22, 'y', 'stoneDark')
    M.lathe([(0.16, 0.22), (0.12, 0.6), (0.11, 0.98), (0.15, 1.02)], S(10, lod, 6), 'stone')
    M.prism(hexp(0.36)[::-1], 1.0, 1.14, 'y', 'stone')
    M.box(-0.2, 1.14, -0.2, 0.2, 1.52, 0.2, 'stone')
    for sx, sz in ((0, 1), (0, -1), (1, 0), (-1, 0)):   # the firebox's four windows, paper that glows at night
        M.box(-0.11 if sx == 0 else sx * 0.2 - 0.01, 1.22, -0.11 if sz == 0 else sz * 0.2 - 0.01, 0.11 if sx == 0 else sx * 0.2 + 0.01, 1.44, 0.11 if sz == 0 else sz * 0.2 + 0.01, 'paper')
    hex_roof(M, lod, 0.0, 0.0, 0.32, 1.52, 0.32, ov=0.18, lift=0.08, p=1.7, thick=0.08, mat='stone', finial=False, grid=(3, 2), bells=False)
    sphere(M, 0.0, 1.95, 0.0, 0.07, 'stone', S(8, lod, 5), 4)


def p_lantern_red(M, lod):
    red_lantern(M, lod, 0.0, 0.0, 0.0, 0.32, 0.58, 0.5)


def p_burner(M, lod):
    M.box(-0.75, -0.4, -0.75, 0.75, 0.35, 0.75, 'stoneDark')
    n = S(16, lod, 8)
    for k in range(3):
        a = k / 3 * TAU + PI / 2
        bar(M, (math.cos(a) * 0.32, 0.35, math.sin(a) * 0.32), (math.cos(a) * 0.4, 0.75, math.sin(a) * 0.4), 0.1, 0.1, 'bronze')
    M.lathe([(0.25, 0.7), (0.5, 0.82), (0.58, 1.05), (0.56, 1.2), (0.48, 1.24), (0.46, 1.18), (0.0, 1.18)], n, 'bronze')
    for sx in (-1, 1):
        bar(M, (sx * 0.5, 1.2, 0.0), (sx * 0.56, 1.5, 0.0), 0.06, 0.09, 'bronze'); bar(M, (sx * 0.56, 1.5, 0.0), (sx * 0.38, 1.6, 0.0), 0.06, 0.09, 'bronze')
    M.lathe([(0.47, 1.24), (0.4, 1.36), (0.18, 1.48), (0.12, 1.58), (0.16, 1.66), (0.0, 1.72)], n, 'bronze')


def p_wall(M, lod, L=6.0, H=2.6, T=0.5):
    M.box(-L / 2, FOUND, -T / 2, L / 2, H, T / 2, 'plaster')
    M.box(-L / 2, FOUND, -T / 2 - 0.04, L / 2, 0.45, T / 2 + 0.04, 'stoneDark')
    gable_roof(M, -L / 2 - 0.05, L / 2 + 0.05, -T / 2 - 0.35, T / 2 + 0.35, H, 0.5, 'tile', 'x')
    M.box(-L / 2 - 0.05, H + 0.42, -0.1, L / 2 + 0.05, H + 0.6, 0.1, 'tile')


def p_moongate(M, lod, L=6.0, H=2.6, T=0.5):
    n = S(20, lod, 10); r, cy = 1.15, 1.3
    for side in (-1, 1):
        arc = []
        for k in range(n + 1):
            a = (PI * 1.5 - 0.42) - (PI - 0.42) * k / n if side < 0 else (-PI * 0.5 + 0.42) + (PI - 0.42) * k / n
            arc.append((math.cos(a) * r, cy + math.sin(a) * r))
        x_bottom = arc[0][0]
        outline = [(side * L / 2, 0.0), (x_bottom, 0.0)] + arc + [(0.0, H), (side * L / 2, H)]
        if side > 0: outline = outline[::-1]
        M.prism(outline, -T / 2, T / 2, 'z', 'plaster')
    for k in range(n * 2):   # the stone ring round the opening, on both faces
        a0, a1 = -PI / 2 + 0.42 + (TAU - 0.84) * k / (n * 2), -PI / 2 + 0.42 + (TAU - 0.84) * (k + 1) / (n * 2)
        pin = [(math.cos(a0) * r, cy + math.sin(a0) * r), (math.cos(a1) * r, cy + math.sin(a1) * r)]
        pout = [(math.cos(a1) * (r + 0.2), cy + math.sin(a1) * (r + 0.2)), (math.cos(a0) * (r + 0.2), cy + math.sin(a0) * (r + 0.2))]
        for z0, z1 in ((T / 2, T / 2 + 0.06), (-T / 2 - 0.06, -T / 2)): M.prism(pin + pout, z0, z1, 'z', 'stoneDark')
    M.box(-L / 2, FOUND, -T / 2 - 0.04, -r, 0.45, T / 2 + 0.04, 'stoneDark'); M.box(r, FOUND, -T / 2 - 0.04, L / 2, 0.45, T / 2 + 0.04, 'stoneDark')
    gable_roof(M, -L / 2 - 0.05, L / 2 + 0.05, -T / 2 - 0.35, T / 2 + 0.35, H, 0.5, 'tile', 'x')
    M.box(-L / 2 - 0.05, H + 0.42, -0.1, L / 2 + 0.05, H + 0.6, 0.1, 'tile')


def p_bridge(M, lod):
    L, Wd, rise = 9.0, 2.4, 1.5
    n = S(16, lod, 8)
    top = [(-L / 2 + L * k / n, 0.35 + rise * math.sin(PI * k / n)) for k in range(n + 1)]
    bot = [(x, y - 0.45 - 1.0 * (1 - math.sin(PI * (i / n)))) for i, (x, y) in enumerate(top)]   # thin at the crown, deep at the ends
    bot[0] = (bot[0][0], -1.0); bot[-1] = (bot[-1][0], -1.0)
    for i in range(n):
        M.prism([bot[i], bot[i + 1], top[i + 1], top[i]], -Wd / 2, Wd / 2, 'z', 'stone')
    for sz in (-1, 1):
        prev = None
        for i, (x, y) in enumerate(top):
            if i % 2 == 0: M.box(x - 0.09, y, sz * (Wd / 2 - 0.1) - 0.09, x + 0.09, y + 0.85, sz * (Wd / 2 - 0.1) + 0.09, 'stoneDark')
            if prev: bar(M, (prev[0], prev[1] + 0.72, sz * (Wd / 2 - 0.1)), (x, y + 0.72, sz * (Wd / 2 - 0.1)), 0.1, 0.12, 'stoneDark')
            prev = (x, y)


PIECES = {
    'hall': (p_hall, {'collider': 'hall'}),
    'gate': (p_gate, {'collider': 'gate'}),
    'pagoda': (p_pagoda, {'collider': 'cylinder', 'radius': 3.7, 'height': 4}),
    'pavilion': (p_pavilion, {'collider': 'pavilion'}),
    'lantern': (p_lantern, {'collider': 'cylinder', 'radius': 0.42, 'height': 2.0, 'light': [0.0, 1.33, 0.0]}),
    'lantern_red': (p_lantern_red, {'light': [0.0, -0.8, 0.0]}),
    'burner': (p_burner, {'collider': 'cylinder', 'radius': 0.75, 'height': 1.6}),
    'wall': (p_wall, {'collider': 'box', 'length': 6.0}),
    'moongate': (p_moongate, {'collider': 'moongate', 'length': 6.0}),
    'bridge': (p_bridge, {'collider': 'bridge', 'length': 9.0}),
}


def build_temple(names=None, export=True, preview=True):
    _b = {'__name__': 'sd_building_kit', '__file__': os.path.join(_HERE, 'building_kit.py')}
    exec(open(_b['__file__'], encoding='utf-8').read(), _b)
    mesh_arrays, write_kit = _b['mesh_arrays'], _b['write_kit']
    coll = bpy.data.collections.get('TempleKit') or bpy.data.collections.new('TempleKit')
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)
    out, report = {}, {}
    for name, (fn, meta) in PIECES.items():
        if names and name not in names: continue
        lods = []
        for lod in (0, 1):
            M = MB(lod); fn(M, lod)
            ob = to_object_base(M, f'tpl_{name}_L{lod}', coll, lod)
            groups = mesh_arrays(ob)
            for g in groups: g['mat'] = g['mat'][4:] if g['mat'].startswith('cst_') else g['mat']
            lods.append(groups)
            ob.hide_viewport = lod == 1; ob.hide_render = lod == 1
        out[name] = {'lods': lods, 'meta': meta}
        report[name] = [int(sum(len(g['index']) for g in G) // 3) for G in lods]
    size = write_kit(out, os.path.join(OUT, 'temple.sdk')) if export and not names else 0
    if preview:
        x = 0.0
        for n in ['hall', 'gate', 'pagoda', 'pavilion', 'moongate', 'wall', 'bridge', 'burner', 'lantern', 'lantern_red']:
            ob = bpy.data.objects.get(f'tpl_{n}_L0')
            if not ob: continue
            ob.rotation_euler = (PI / 2, 0.0, 0.0); w = max(1.0, ob.dimensions.x)
            ob.location = (x + w / 2, 0.0, 0.0); x += w + 3.0
    return {'pieces': len(out), 'tris': report, 'bytes': size}

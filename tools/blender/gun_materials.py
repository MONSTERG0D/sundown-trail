"""
Sundown Trail: gunsmith's materials, baked in Blender (Part 24).

Seamless PBR tiles for the Blender-modelled guns (tools/blender/gun_kit.py), baked exactly like the steam-era
materials (vehicle_materials.py: a procedural Cycles material on a 4D torus, emission bakes, numpy normal and cavity)
into assets/materials/<name>_albedo / _normal / _orm .webp:
  blued      factory blue: deep blue-black polish, worn to bright steel where hands and holsters rub, fine scratches
  gunmetal   bare polished metal, near white, for plated finishes (the game tints it nickel, silver, gold, copper, black)
  casehard   case-hardened colours: blue, purple and straw mottling on grey
  walnut     oiled walnut: figure, grain along U, open pores
  checker    walnut cut with fine diamond checkering (grips, wrists, forends)
  engraved   scroll engraving cut in bare metal (tinted by the finish like gunmetal)
  horn       stag, ivory and pearl: fibrous streaks along U, near white (tinted per grip)
  leather    worn tooled leather: pebble grain, creases and rubbed high spots (bow grip, sheath, also the vehicles)
Tiles are small (a few centimetres to a few decimetres) so a gun's parts keep their real grain and scratch size.

Run inside Blender (through the Blender MCP in the build sessions):
    ns = {"__file__": r"E:/sundown-trail/tools/blender/gun_materials.py"}
    exec(open(ns["__file__"], encoding="utf-8").read(), ns)
    ns["bake"]("blued")      # or ns["bake_all"]()
"""
import os, math

_HERE = os.path.dirname(os.path.abspath(globals().get('__file__') or r"E:/sundown-trail/tools/blender/gun_materials.py"))
_vm = {'__name__': 'sd_vehicle_materials', '__file__': os.path.join(_HERE, 'vehicle_materials.py')}
exec(open(_vm['__file__'], encoding='utf-8').read(), _vm)
_spots, _streaks = _vm['_spots'], _vm['_streaks']
TAU = math.tau


def _scratches(g, seed, scale=70, lo=0.63, hi=0.67):
    """Fine polishing and handling scratches in both directions."""
    s1 = g.mapr(g.noise(scale, 2, 0.5, seed=seed, ru=0.025, rv=1.0), lo, hi)
    s2 = g.mapr(g.noise(scale, 2, 0.5, seed=seed + 1, ru=1.0, rv=0.025), lo + 0.01, hi + 0.01)
    return g.m('MAXIMUM', s1, g.mul(s2, 0.7))


def blued(g):
    big = g.noise(2.0, 5, 0.6, seed=901); mid = g.noise(8, 4, 0.6, seed=902)
    base = g.ramp(g.add(g.mul(big, 0.6), g.mul(mid, 0.4)), [(0.42, '#0d0f12'), (0.5, '#13161b'), (0.58, '#1a1e25')])
    wear = g.mapr(g.add(g.mul(g.noise(2.4, 4, 0.6, seed=903), 0.85), g.mul(g.noise(9, 3, 0.55, seed=904), 0.15)), 0.655, 0.70)
    col = g.mix(g.mul(wear, 0.8), base, '#575b61')                                                  # rubbed to bare steel, rarely
    plum = g.mul(g.mapr(g.noise(1.4, 4, 0.55, seed=906), 0.56, 0.63), 0.35)                       # old blue turning plum-brown
    col = g.mix(plum, col, '#261f20')
    scr = _scratches(g, 907, 60, 0.69, 0.72)
    col = g.mix(g.mul(scr, 0.22), col, '#5c6168')
    rough = g.add(0.13, g.mul(wear, 0.08), g.mul(scr, 0.12), g.mul(mid, 0.04), g.mul(plum, 0.08))
    metal = 1.0
    height = g.add(g.mul(scr, -0.2), g.mul(big, 0.02))
    return dict(color=col, rough=rough, metal=metal, height=height)


def gunmetal(g):
    big = g.noise(2.2, 5, 0.6, seed=911); mid = g.noise(10, 4, 0.6, seed=912)
    col = g.ramp(g.add(g.mul(big, 0.6), g.mul(mid, 0.4)), [(0.42, '#c9ccd0'), (0.5, '#d7dadd'), (0.58, '#e3e5e8')])
    smear = g.mul(g.mapr(g.noise(3, 4, 0.55, seed=913), 0.55, 0.62), 0.45)                       # hand and oil smears
    col = g.mix(smear, col, '#9da1a6')
    scr = _scratches(g, 914, 80)
    col = g.mix(g.mul(scr, 0.4), col, '#f4f5f6')
    pit = _spots(g, 120, 916, 0.28, 0.31, 7, 0.57, 0.63)
    col = g.mix(pit, col, '#6f6a64')
    rough = g.add(0.12, g.mul(smear, 0.18), g.mul(scr, 0.12), g.mul(pit, 0.5), g.mul(mid, 0.04))
    metal = g.sub(1.0, g.mul(pit, 0.4))
    height = g.add(g.mul(scr, -0.2), g.mul(pit, -0.3), g.mul(big, 0.02))
    return dict(color=col, rough=rough, metal=metal, height=height)


def casehard(g):
    a = g.noise(4.0, 6, 0.65, seed=921, distortion=1.6); b = g.noise(11, 5, 0.6, seed=922, distortion=2.2)
    t = g.add(g.mul(a, 0.7), g.mul(b, 0.3))
    col = g.ramp(t, [(0.3, '#8a7350'), (0.37, '#5d4f6b'), (0.43, '#3d4a61'), (0.5, '#5f646b'), (0.57, '#3a465a'), (0.63, '#5f5068'), (0.7, '#8d7650')])
    fade = g.mul(g.mapr(g.noise(1.5, 4, 0.55, seed=923), 0.48, 0.6), 0.8)                          # worn to grey
    col = g.mix(fade, col, '#7c8086')
    scr = _scratches(g, 924, 70)
    col = g.mix(g.mul(scr, 0.35), col, '#a9acb0')
    rough = g.add(0.18, g.mul(fade, 0.1), g.mul(scr, 0.15), g.mul(b, 0.06))
    metal = 1.0
    height = g.add(g.mul(scr, -0.2), g.mul(a, 0.02))
    return dict(color=col, rough=rough, metal=metal, height=height)


def _walnut_colour(g, seed):
    figure = g.noise(2.5, 6, 0.62, seed=seed, distortion=1.2, ru=0.35, rv=1.0)                     # flame figure
    lines = g.mapr(g.noise(38, 3, 0.55, seed=seed + 1, ru=0.04, rv=1.0), 0.5, 0.66)                 # grain lines along U
    col = g.ramp(g.add(g.mul(figure, 0.75), g.mul(lines, 0.25)), [(0.38, '#2f1a0e'), (0.46, '#4a2a16'), (0.53, '#62391f'), (0.6, '#7a4a29'), (0.68, '#8b5a33')])
    pores = g.mul(g.mapr(g.noise(260, 2, 0.5, seed=seed + 2, ru=0.02, rv=1.0), 0.62, 0.7), 0.8)     # open pores
    col = g.mix(pores, col, '#1f120a')
    return col, figure, lines, pores


def walnut(g):
    col, figure, lines, pores = _walnut_colour(g, 931)
    rub = g.mul(g.mapr(g.noise(2.2, 4, 0.55, seed=935), 0.55, 0.63), 0.35)                          # handled, darker and glossier
    col = g.mix(rub, col, '#3a2214')
    ding = _spots(g, 40, 936, 0.22, 0.26, 4, 0.55, 0.62)                                            # dings in the stock
    col = g.mix(g.mul(ding, 0.6), col, '#2a170c')
    rough = g.add(0.36, g.mul(pores, 0.25), g.mul(rub, -0.12), g.mul(lines, 0.06), g.mul(ding, 0.2))
    height = g.add(g.mul(pores, -0.4), g.mul(lines, -0.08), g.mul(ding, -0.5), g.mul(figure, 0.03))
    return dict(color=col, rough=rough, metal=0.0, height=height)


def _diag(g, k, sign):
    """|sin| bands on the diagonals u ± v, k per tile (seamless for integer k), 0 at a groove."""
    t = g.mul(g.add(g.u, g.mul(g.v, sign)), TAU * k)
    return g.m('ABSOLUTE', g.m('SINE', t))


def checker(g):
    col, figure, lines, pores = _walnut_colour(g, 941)
    d = g.m('MINIMUM', _diag(g, 22, 1.0), _diag(g, 22, -1.0))                                      # diamonds between the cuts
    peak = g.mapr(d, 0.0, 0.62)                                                                     # sharp, slightly flat-topped
    groove = g.sub(1.0, g.mapr(d, 0.0, 0.25))
    col = g.mix(g.mul(groove, 0.75), col, '#170d06')
    worn = g.mul(g.mapr(g.noise(3, 4, 0.55, seed=945), 0.56, 0.64), 0.6)                            # tops polished flat by hands
    col = g.mix(g.mul(worn, g.mapr(d, 0.4, 0.9)), col, '#6a4124')
    rough = g.add(0.42, g.mul(groove, 0.35), g.mul(worn, -0.15))
    height = g.add(g.mul(peak, 1.0), g.mul(worn, g.mul(g.mapr(d, 0.4, 0.9), -0.3)))
    return dict(color=col, rough=rough, metal=0.0, height=height)


def engraved(g):
    big = g.noise(2.2, 5, 0.6, seed=951)
    col = g.ramp(big, [(0.42, '#c7cace'), (0.5, '#d5d8db'), (0.58, '#e1e3e6')])
    f1 = g.noise(2.6, 1, 0.5, seed=952, distortion=0.9)                                              # scrolls: contour lines of a smooth swirled field
    c1 = g.mapr(g.m('ABSOLUTE', g.sub(g.m('FRACT', g.mul(f1, 7.0)), 0.5)), 0.455, 0.49)
    f2 = g.noise(7, 1, 0.5, seed=953, distortion=1.2)                                                # leaf veins inside the scrolls
    c2 = g.mapr(g.m('ABSOLUTE', g.sub(g.m('FRACT', g.mul(f2, 5.0)), 0.5)), 0.465, 0.495)
    shade = g.mul(g.mapr(g.noise(80, 2, 0.5, seed=954, ru=0.05, rv=1.0), 0.6, 0.66), g.mapr(f1, 0.45, 0.55))   # hatching beside the scrolls
    cut = g.m('MAXIMUM', c1, g.mul(c2, 0.7))
    cut = g.m('MAXIMUM', cut, g.mul(shade, 0.5))
    col = g.mix(g.mul(cut, 0.8), col, '#3b3d40')
    scr = _scratches(g, 955, 90)
    col = g.mix(g.mul(scr, 0.25), col, '#f1f2f3')
    rough = g.add(0.14, g.mul(cut, 0.4), g.mul(scr, 0.1))
    metal = g.sub(1.0, g.mul(cut, 0.15))
    height = g.add(g.mul(cut, -1.0), g.mul(scr, -0.15))
    return dict(color=col, rough=rough, metal=metal, height=height)


def horn(g):
    fib = g.noise(30, 4, 0.6, seed=961, ru=0.05, rv=1.0)
    col = g.ramp(fib, [(0.38, '#c9bfa9'), (0.5, '#e2d9c6'), (0.62, '#f1ebdd')])
    burr = g.mul(g.mapr(g.noise(6, 5, 0.6, seed=962, distortion=1.5), 0.56, 0.64), 0.6)              # the rough burr of stag
    col = g.mix(burr, col, '#a89679')
    crack = g.mul(g.mapr(g.noise(70, 2, 0.5, seed=963, ru=0.03, rv=1.0), 0.64, 0.68), 0.6)
    col = g.mix(crack, col, '#8a7a62')
    rough = g.add(0.3, g.mul(burr, 0.25), g.mul(crack, 0.2))
    height = g.add(g.mul(fib, 0.08), g.mul(burr, 0.4), g.mul(crack, -0.3))
    return dict(color=col, rough=rough, metal=0.0, height=height)


def leather(g):
    big = g.noise(2.0, 5, 0.6, seed=971); mid = g.noise(9, 4, 0.6, seed=972)
    col = g.ramp(g.add(g.mul(big, 0.6), g.mul(mid, 0.4)), [(0.42, '#3f2414'), (0.5, '#55321c'), (0.58, '#6b4226')])
    pebble = g.mapr(g.voronoi(140, seed=973), 0.05, 0.4)                                            # pebble grain
    crease = g.mapr(g.noise(22, 3, 0.55, seed=974, ru=1.0, rv=0.15), 0.6, 0.66)                      # creases across
    rub = g.mul(g.mapr(g.noise(3, 4, 0.55, seed=975), 0.55, 0.63), 0.6)                               # rubbed, lighter and smoother
    col = g.mix(g.mul(crease, 0.6), col, '#24140a')
    col = g.mix(rub, col, '#8a5d38')
    dark = g.mul(g.sub(1.0, pebble), 0.25)
    col = g.mix(dark, col, '#2a170c')
    rough = g.add(0.58, g.mul(crease, 0.15), g.mul(rub, -0.2), g.mul(pebble, 0.06))
    height = g.add(g.mul(pebble, 0.35), g.mul(crease, -0.6), g.mul(big, 0.05), g.mul(rub, -0.1))
    return dict(color=col, rough=rough, metal=0.0, height=height)


# name: (recipe, metres per repeat, relief depth in metres per height unit, cavity gain, cavity in albedo, cavity blur radius in metres)
GUN_MATS = {
    'blued': (blued, 0.12, 0.00012, 1.2, 0.25, 0.0008),
    'gunmetal': (gunmetal, 0.12, 0.00012, 1.2, 0.25, 0.0008),
    'casehard': (casehard, 0.06, 0.0001, 1.0, 0.2, 0.0006),
    'walnut': (walnut, 0.3, 0.00035, 1.3, 0.3, 0.0015),
    'checker': (checker, 0.04, 0.00035, 1.6, 0.35, 0.0004),
    'engraved': (engraved, 0.05, 0.00022, 1.6, 0.35, 0.0003),
    'horn': (horn, 0.1, 0.0003, 1.3, 0.3, 0.001),
    'leather': (leather, 0.25, 0.0005, 1.4, 0.3, 0.0015),
}
_vm['MATS'].update(GUN_MATS)


def bake(name, size=1024, samples=8):
    return _vm['bake_material'](name, size, samples)


def bake_all(size=1024):
    return [bake(n, size) for n in GUN_MATS]


def cleanup():
    return _vm.get('cleanup', lambda: None)()

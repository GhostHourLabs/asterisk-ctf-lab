"""Everything that stands in the den. Coordinates match STATIONS / ROOM / SCREEN in ../den.js."""
import math, bmesh
from kit import *
RX, RZ, RH = 4, 3.2, 3.1
WX, W0, W1 = 3.1, 1.0, 2.32
ST = [(-3.45, .7, math.pi / 2), (-2.6, -2.2, .7), (0, -2.7, 0), (2.6, -2.2, -.7), (3.45, .7, -math.pi / 2)]
SW, SH, SY = 1.12, .7, 1.24
LEDS = []; LAMPS = []
# name: (colour, roughness, metalness)
MAT = dict(
    concrete=((.42, .41, .40), .55, 0), brick=((.36, .2, .15), .88, 0), plaster=((.46, .455, .44), .9, 0), wood=((.42, .26, .15), .42, 0),
    leather=((.035, .033, .036), .5, 0), fabric=((.09, .10, .13), .95, 0), rug=((.17, .075, .09), 1, 0),
    steel=((.03, .031, .034), .42, 0), alu=((.62, .63, .65), .34, 1), chrome=((.75, .76, .78), .14, 1), galv=((.5, .52, .54), .42, 1), brass=((.75, .55, .24), .3, 1),
    abs=((.022, .022, .025), .48, 0), abs2=((.055, .057, .064), .55, 0), gloss=((.012, .012, .014), .12, 0), beige=((.52, .49, .41), .55, 0), white=((.72, .72, .70), .4, 0), radiator=((.62, .61, .57), .38, 0),
    key=((.04, .041, .046), .6, 0), key2=((.13, .135, .15), .6, 0), keyr=((.55, .07, .10), .5, 0), rubber=((.018, .018, .019), .85, 0),
    pcb=((.015, .13, .07), .35, 0), ic=((.02, .02, .022), .4, 0), gold=((.85, .62, .25), .25, 1), glass=((.03, .035, .04), .05, 0),
    cblue=((.03, .12, .5), .45, 0), cyellow=((.75, .5, .03), .45, 0), cred=((.5, .04, .04), .45, 0), cgrey=((.35, .36, .38), .5, 0), cgreen=((.05, .35, .13), .45, 0),
    paper=((.78, .76, .68), .85, 0), postit=((.85, .72, .2), .8, 0), postit2=((.85, .3, .5), .8, 0), card=((.42, .29, .17), .9, 0), book1=((.35, .05, .06), .7, 0), book2=((.05, .14, .25), .7, 0), book3=((.6, .52, .3), .7, 0),
    lampred=((.4, .03, .03), .3, 0), can=((.08, .5, .3), .25, 1), coffee=((.03, .014, .007), .15, 0), leaf=((.05, .16, .05), .5, 0), board=((.8, .8, .8), .2, 0),
    neon_mag=((1, .24, .78), .5, 0), neon_cyan=((0, .9, 1), .5, 0), neon_edge=((1, .24, .78), .5, 0), neon_ring=((0, .9, 1), .5, 0), bulb=((1, .75, .45), .5, 0), led_red=((1, .1, .08), .5, 0), exit=((.2, 1, .5), .5, 0))
def cable(pts, t=.004, mat='rubber', m=6, smooth=5): tube(pts, t, mat, m, smooth=smooth)
def local(v): return tuple(_local() @ Vector(v))
def _local(): import kit; return kit._stack[-1].inverted()
def spot(p, ry, q, rx=0):
    with at(p, ry, rx): w = here(q)
    return local(w)
def screw(p, r=(0, 0, 0), q=.004): cyl(q, .002, p, 'alu', 8, r)

# ---------------------------------------------------------------- shell
def shell():
    plane(2 * RX, 2 * RZ, (0, 0, 0), 'concrete', (-math.pi / 2, 0, 0), 'floor')
    plane(2 * RZ, RH, (-RX, RH / 2, 0), 'brick', (0, math.pi / 2, 0)); plane(2 * RZ, RH, (RX, RH / 2, 0), 'plaster', (0, -math.pi / 2, 0))
    plane(2 * RX, RH, (0, RH / 2, RZ), 'plaster', (0, math.pi, 0))
    plane(2 * RX, W0, (0, W0 / 2, -RZ), 'brick'); 
    with at((0, W1, 0)): plane(2 * RX, RH - W1, (0, (RH - W1) / 2, -RZ), 'brick')
    for s in (-1, 1): plane(RX - WX, W1 - W0, (s * (RX + WX) / 2, (W0 + W1) / 2, -RZ), 'brick')
    plane(2 * RX, 2 * RZ, (0, RH, 0), 'concrete2', (math.pi / 2, 0, 0))
    for z in (-1.6, 1.4): box(2 * RX, .22, .2, (0, RH - .11, z), 'concrete2', .012, kind='lm')
    for x, z in ((-RX + .13, -1.6), (RX - .13, -1.6), (-RX + .13, 2.35), (RX - .13, 2.35)): box(.26, RH - .2, .26, (x, (RH - .2) / 2, z), 'concrete2', .014, kind='lm')
    # window: reveal, steel frame with glazing bars, sill
    box(2 * WX + .02, .02, .34, (0, W1, -RZ - .15), 'plaster', 0, kind='lm'); box(2 * WX + .1, .045, .5, (0, W0 - .01, -RZ - .06), 'concrete2', .01, kind='lm')
    for s in (-1, 1): box(.02, W1 - W0, .34, (s * WX, (W0 + W1) / 2, -RZ - .15), 'plaster', 0, kind='lm')
    H = W1 - W0; my = (W0 + W1) / 2
    for y in (W0 + .04, W1 - .03): box(2 * WX, .06, .07, (0, y, -RZ - .2), 'steel', .006, cut=.25)
    for x in (-WX + .03, -1.55, 0, 1.55, WX - .03): box(.06, H, .08, (x, my, -RZ - .2), 'steel', .006, cut=.2)
    for i in range(12):
        x = -WX + (i + .5) * 2 * WX / 12
        if i % 3 != 1: box(.022, H, .035, (x + .13, my, -RZ - .2), 'steel', .004, cut=.2)
    box(2 * WX, .022, .035, (0, W1 - .42, -RZ - .2), 'steel', .004, cut=.2)
    for x in (-.8, 2.3): box(.03, .13, .02, (x, 1.42, -RZ - .15), 'alu', .006); box(.02, .02, .05, (x, 1.46, -RZ - .13), 'alu', .005)
    # half-drawn blind in the right-hand bay
    for i in range(17): box(1.42, .003, .05, (2.32, W1 - .09 - i * .038, -RZ - .06), 'alu2', .001, (.5, 0, .004 * math.sin(i * 2)), cut=.2, seg=1)
    box(1.46, .05, .06, (2.32, W1 - .035, -RZ - .06), 'white', .006)
    for x in (1.8, 2.85): tube([(x, W1 - .05, -RZ - .03), (x, W1 - .74, -RZ - .03)], .0012, 'white', 5, smooth=0)
    # skirting
    for s in (-1, 1): box(.018, .1, 2 * RZ, (s * (RX - .009), .05, 0), 'steel', .004, cut=.3)
    box(2 * RX, .1, .018, (0, .05, -RZ + .009), 'steel', .004, cut=.3); box(2 * RX, .1, .018, (0, .05, RZ - .009), 'steel', .004, cut=.3)
    # radiators under the window
    for x in (-1.33, 1.33):
        with at((x, .42, -RZ + .1)):
            for i in range(13): cushion(.05, .56, .1, ((i - 6) * .058, 0, 0), 'radiator', puff=.1, n=3)
            for y in (-.22, .22): cyl(.018, .8, (0, y, 0), 'radiator', 12, (0, 0, math.pi / 2))
            cyl(.02, .07, (.44, -.22, 0), 'brass', 12, (0, 0, math.pi / 2)); cyl(.024, .06, (.47, -.19, 0), 'white', 14); tube([(.47, -.22, 0), (.47, -.42, 0)], .011, 'radiator', 10, smooth=0)
    # ventilation duct (spiral-wound), sprinkler pipe, cable tray
    N = 150; prof = [(.15 + (.0045 if i % 3 == 0 else 0), -RZ + .02 + i * (2 * RZ - .04) / N) for i in range(N + 1)]
    with at((-1.9, RH - .46, 0), rx=math.pi / 2): lathe([(0, prof[0][1])] + prof + [(0, prof[-1][1])], (0, 0, 0), 'galv', 28)
    for z in (-2.3, -.2, 2.1): torus(.156, .006, (-1.9, RH - .46, z), 'steel', 32, 6); box(.006, .32, .03, (-1.9 - .15, RH - .2, z), 'steel', .001); box(.006, .32, .03, (-1.9 + .15, RH - .2, z), 'steel', .001)
    box(.34, .02, .16, (-1.9, RH - .615, .9), 'galv', .003)
    for i in range(9): box(.3, .003, .02, (-1.9, RH - .628, .835 + i * .016), 'steel', .001, (.6, 0, 0), seg=1)
    tube([(2.75, RH - .3, z) for z in (-3.18, -1, 1, 3.18)], .021, 'lampred', 14, smooth=3)
    for z in (-1.2, 1.9): cyl(.012, .08, (2.75, RH - .35, z), 'brass', 10); cyl(.024, .004, (2.75, RH - .395, z), 'brass', 14); torus(.028, .006, (2.75, RH - .3, z), 'galv', 16, 6)
    for x in (1.55, 1.95):
        for z0 in (-1,): box(.016, .055, 2 * RZ - .1, (x, RH - .42, 0), 'galv', .002, cut=.3)
    for i in range(26): box(.4, .012, .022, (1.75, RH - .44, -3 + i * .24), 'galv', .002, seg=1)
    for k in range(16):
        x = 1.6 + (k % 9) * .035; y = RH - .427 + (.014 if k > 8 else 0); f = R.random() * 6
        cable([(x + .012 * math.sin(f + z * 1.3), y + .006 * math.sin(f * 2 + z * 2), z) for z in [-3.22 + j * .537 for j in range(13)]], .0065, ['rubber', 'cgrey', 'cblue', 'cgrey', 'cyellow', 'rubber', 'cgrey'][k % 7], 6, 3)
    for z in (-2, 0, 2):
        for x in (1.54, 1.96): cyl(.004, .4, (x, RH - .21, z), 'galv', 8)
    for z in (-1, 1): box(.5, .16, .05, (1.75, RH - .4, z * (RZ - .02)), 'steel', .004)
    for s in (-1, 1): box(.34, .03, .2, (s * 3.82, RH - .012, -.72), 'steel', .004)   # ceiling sleeves over the racks
    tube([(2.1, 2.75, -RZ + .03), (2.1, RH + .01, -RZ + .03)], .009, 'galv', 10, smooth=0)
    # neon battens with holders
    for s, m in ((-1, 'neon_mag'), (1, 'neon_cyan')):
        x = s * (RX - .075); z0 = .45
        cyl(.013, 2.2, (x, 2.52, z0), m, 14, (math.pi / 2, 0, 0)); box(.02, .06, 2.4, (s * (RX - .012), 2.52, z0), 'steel', .003, cut=.3)
        for z in (-1.12, 1.12): box(.075, .035, .04, (s * (RX - .045), 2.52, z0 + z), 'abs', .008)
        cable([(s * (RX - .02), 2.5, z0 - 1.15), (s * (RX - .015), 2.3, z0 - 1.35), (s * (RX - .015), 1.4, z0 - 1.28), (s * (RX - .015), .35, z0 - 1.25)], .0045)
    # sign carrier
    for x in (-1.7, -.6, .6, 1.7): cyl(.006, .08, (x, 2.68, -RZ + .04), 'chrome', 8, (math.pi / 2, 0, 0))
    box(3.66, .012, .012, (0, 2.45, -RZ + .075), 'chrome', .002, cut=.3); box(3.66, .012, .012, (0, 2.91, -RZ + .075), 'chrome', .002, cut=.3)
    box(.2, .12, .07, (2.05, 2.7, -RZ + .04), 'abs2', .01); cable([(1.95, 2.7, -RZ + .05), (1.88, 2.62, -RZ + .06), (1.8, 2.68, -RZ + .07)], .004, 'cgrey')

def door():
    with at((2.35, 0, RZ)):
        with at(ry=math.pi):
            for x in (-.5, .5): box(.08, 2.14, .1, (x, 1.07, .02), 'steel', .006, cut=.25)
            box(1.08, .08, .1, (0, 2.14, .02), 'steel', .006, cut=.25); box(.92, 2.08, .045, (0, 1.05, .03), 'door', .004, kind='lm')
            for y in (.45, 1.05, 1.65): box(.7, .42, .006, (0, y, .054), 'door', .003, kind='lm')
            cyl(.026, .012, (.38, 1.02, .058), 'alu', 18, (math.pi / 2, 0, 0)); cyl(.009, .06, (.38, 1.02, .085), 'alu', 12, (math.pi / 2, 0, 0)); box(.13, .018, .018, (.325, 1.02, .115), 'alu', .008)
            cyl(.02, .02, (.38, .92, .06), 'brass', 14, (math.pi / 2, 0, 0)); box(.3, .06, .05, (.25, 1.98, .08), 'alu', .01); tube([(.12, 1.98, .1), (-.05, 2.0, .16), (-.2, 2.12, .08)], .007, 'alu', 8, smooth=0)
            for y in (.3, 1.05, 1.8): cyl(.012, .11, (-.465, y, .06), 'alu', 10)
            box(.36, .15, .05, (0, 2.36, .03), 'white', .01); box(.33, .12, .004, (0, 2.36, .057), 'exit', .001)
            box(.085, .085, .012, (-.72, 1.12, .006), 'white', .004); box(.035, .05, .008, (-.72, 1.12, .015), 'white', .003, (.12, 0, 0))
            box(.34, .46, .1, (-1.1, 1.5, .05), 'abs2', .01, cut=.12); box(.3, .4, .008, (-1.1, 1.5, .104), 'steel', .004); box(.02, .05, .02, (-1.0, 1.5, .115), 'alu', .005)
            for i in range(4): tube([(-1.2 + i * .06, 1.73, .04), (-1.2 + i * .06, 2.6, .03), (-1.2 + i * .06, RH, .03)], .011, 'galv', 10, smooth=0); box(.05, .02, .012, (-1.2 + i * .06, 2.2, .018), 'galv', .002)

# ---------------------------------------------------------------- hardware
def keyboard(p, ry=0, accent='keyr'):
    with at(p, ry):
        box(.445, .014, .15, (0, .008, 0), 'abs', .005, (.05, 0, 0)); box(.443, .004, .148, (0, .0165, 0), 'abs2', .001, (.05, 0, 0))
        u = .0191; rows = [[1] + [None] + [1] * 4 + [.5] + [1] * 4 + [.5] + [1] * 4, [1] * 13 + [2], [1.5] + [1] * 12 + [1.5], [1.75] + [1] * 11 + [2.25], [2.25] + [1] * 10 + [2.75], [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]]
        for r, row in enumerate(rows):
            z = -.0515 + r * u + (.004 if r else 0); x = -.213; y = .0225 - (z * .05) + (.0025 if r in (0, 5) else .0008 if r in (1, 4) else 0)
            for i, w in enumerate(row):
                if w is None: x += u; continue
                if w == .5 and r == 0: x += .5 * u; continue
                m = accent if (r == 0 and i == 0) or (r == 3 and i == len(row) - 1) else 'key2' if w > 1 and w < 6 else 'key'
                box(w * u - .0016, .009, u - .0016, (x + w * u / 2, y, z), m, .0016, (.06, 0, 0), seg=1, taper=(1 - .0045 / (w * u), .78)); x += w * u
            if r != 3:
                for i in range(3):
                    if r == 4 and i != 1: continue
                    box(u - .0016, .009, u - .0016, (.092 + i * u + .0095, y, z), 'key2', .0016, (.06, 0, 0), seg=1, taper=(.78, .78))
def mouse(p, ry=0):
    with at(p, ry):
        cushion(.062, .036, .108, (0, .016, 0), 'abs', puff=.35, n=8, bend=lambda c: Vector((c.x * (1 - .12 * math.cos(c.z * 40)), max(-.014, c.y), c.z)))
        box(.0012, .004, .05, (0, .0335, -.024), 'gloss', .0004, (.18, 0, 0)); cyl(.009, .007, (0, .031, -.028), 'rubber', 16, (0, 0, math.pi / 2))
def phone(p, ry=0):
    with at(p, ry):
        with at((0, .034, 0), rx=.32):
            box(.2, .03, .2, (0, 0, 0), 'abs', .009); box(.105, .004, .058, (.037, .0165, -.058), 'gloss', .003); 
            for i in range(12): box(.02, .007, .0145, (.009 + (i % 3) * .0265, .0175, .012 + (i // 3) * .0205), 'key2', .003, seg=1)
            for i in range(4): box(.017, .005, .009, (.001 + i * .024, .017, -.02), 'abs2', .002, seg=1)
            for i in range(5): box(.009, .004, .009, (.093, .0165, -.082 + i * .017), 'abs2', .002, seg=1)
            cyl(.014, .005, (.088, .017, .03), 'abs2', 16); 
            with at((-.066, .03, 0)):
                tube([(0, .008, z) for z in (-.085, -.05, 0, .05, .085)], lambda t: .0135 + .003 * math.cos(t * math.tau), 'abs', 12, smooth=4)
                for z in (-.08, .08):
                    cushion(.05, .034, .052, (0, -.003, z), 'abs', puff=.15, n=5)
        box(.13, .05, .02, (0, .02, -.075), 'abs2', .004)
        cable([(-.075 - .05 * math.sin(k / 90 * math.pi) + .0055 * math.cos(k * .9), .012 + .0055 * math.sin(k * .9), .1 - k * .0021) for k in range(91)], .0015, 'rubber', 5, 1)
def plug(p, m='abs'): box(.036, .03, .036, p, m, .008)
def probe(p, ry):
    with at(p, ry): cyl(.006, .07, (0, .007, 0), 'abs2', 12, (math.pi / 2, 0, 0)); cyl(.0085, .006, (0, .008, .02), 'abs2', 12, (math.pi / 2, 0, 0)); cyl(.0012, .02, (0, .007, .044), 'chrome', 6, (math.pi / 2, 0, 0))
def monitor(i):
    y = SY; fw, fh = SW + .024, SH + .024
    for s in (-1, 1): box(.012, fh, .016, (s * (SW / 2 + .006), y, -.003), 'abs', .003, cut=.15); box(fw, .012, .016, (0, y + s * (SH / 2 + .006), -.003), 'abs', .003, cut=.15)
    box(fw, fh, .02, (0, y, -.0185), 'abs', .005, cut=.12); box(fw * .72, fh * .62, .034, (0, y - .03, -.044), 'abs2', .014, cut=.12)
    for k in range(22): box(.014, .003, .003, (-.3 + k * .028, y + .13, -.0615), 'gloss', .0005, seg=1)
    box(.05, .008, .004, (0, y - fh / 2 + .0015, .006), 'alu', .001)
    box(.1, .1, .03, (0, y - .1, -.072), 'steel', .006); box(.055, .38, .022, (0, .965, -.095), 'alu', .006, (.04, 0, 0), cut=.08); box(.34, .009, .24, (0, .7805, -.05), 'alu', .004, cut=.1)
    cable([(.1, y - .15, -.06), (.12, y - .32, -.1), (.1, .84, -.17), (.12, .787, -.23), (.14, .73, -.268), (.26, .52, -.27), (.42, .4, -.22), (.45, .37, -.125)], .0045); cable([(-.12, y - .15, -.06), (-.1, y - .36, -.11), (-.08, .84, -.17), (-.09, .787, -.23), (-.1, .73, -.268), (-.11, .69, -.2), (-.113, .7, -.08), (-.113, .672, -.03)], .0035); plug((-.113, .655, -.03)); box(.03, .012, .02, (.45, .37, -.128), 'gloss', .002)
    plane(SW, SH, (0, y, .001), 'scr', kind='bake')
def tower(p, i):
    with at(p):
        box(.215, .45, .44, (0, 0, 0), 'steel', .006, cut=.1); box(.205, .44, .018, (0, 0, .227), 'abs', .005, cut=.1)
        for r in range(26):
            for c in (-1, 0, 1): box(.05, .006, .003, (c * .058, -.19 + r * .0118, .2365), 'gloss', .0025, seg=1)
        box(.17, .042, .004, (0, .16, .237), 'gloss', .003); box(.15, .004, .004, (0, .147, .24), 'abs2', .001); cyl(.009, .005, (.075, .2, .238), 'alu', 16, (math.pi / 2, 0, 0))
        for c in range(3): box(.013, .006, .004, (-.07 + c * .025, .2, .237), 'gloss', .001, seg=1)
        for x in (-.085, .085):
            for z in (-.17, .17): cyl(.014, .022, (x, -.235, z), 'rubber', 12)
        LEDS.append((tuple(here((.05, .2, .238))), i % 2))
        box(.05, .03, .006, (-.04, -.16, -.222), 'gloss', .002); box(.05, .13, .006, (.0, .12, -.222), 'galv', .002)
def lamp(p, ry):
    """architect's lamp; warm light comes from the bulb"""
    with at(p, ry):
        cyl(.075, .022, (0, .011, 0), 'lampred', 28, b=.005); a, b, c = (0, .022, 0), (-.03, .3, -.12), (.02, .5, .1)
        for dx in (-.009, .009): tube([(a[0] + dx, a[1], a[2]), (b[0] + dx, b[1], b[2])], .0035, 'chrome', 8, smooth=0); tube([(b[0] + dx, b[1], b[2]), (c[0] + dx, c[1], c[2])], .0035, 'chrome', 8, smooth=0)
        for q in (a, b, c): cyl(.011, .032, q, 'lampred', 12, (0, 0, math.pi / 2))
        with at(c, rx=-.45):
            lathe([(.018, .07), (.02, .03), (.028, .02), (.062, -.055), (.066, -.075), (.063, -.075), (.058, -.055), (.024, .016), (0, .018)], (0, 0, .02), 'lampred', 28); lathe([(0, -.05), (.018, -.042), (.024, -.026), (.018, -.008), (.01, .01)], (0, 0, .02), 'bulb', 16); LAMPS.append(tuple(here((0, -.075, .02))))
def mug(p, m='white'):
    with at(p, R.random() * 6): lathe([(0, .002), (.034, 0), (.038, .004), (.039, .088), (.0375, .091), (.0355, .088), (.0345, .07), (0, .07)], (0, 0, 0), m, 28); cyl(.0344, .001, (0, .0712, 0), 'coffee', 24, b=0); tube([(.037, .072, 0), (.058, .07, 0), (.064, .046, 0), (.054, .022, 0), (.037, .018, 0)], .0048, m, 8)
def can(p, m='can', r=(0, 0, 0)):
    lathe([(0, .004), (.02, .002), (.026, .008), (.0265, .012), (.0265, .145), (.0225, .156), (.0225, .159), (.021, .159), (.0205, .155), (0, .155)], p, m, 24, r); 
def books(p, n, ry=0):
    with at(p, ry):
        y = 0
        for k in range(n):
            t = R.uniform(.018, .038); w, d = R.uniform(.15, .18), R.uniform(.21, .25); a = R.uniform(-.2, .2)
            with at((0, y + t / 2, 0), a): box(w, .003, d, (0, t / 2 - .0015, 0), 'book%d' % (k % 3 + 1), .001); box(w, .003, d, (0, -t / 2 + .0015, 0), 'book%d' % (k % 3 + 1), .001); box(.004, t, d, (-w / 2, 0, 0), 'book%d' % (k % 3 + 1), .0015); box(w - .008, t - .006, d - .008, (0, 0, 0), 'paper', .0005)
            y += t
def headset(p, ry=0, r=(0, 0, 0)):
    with at(p, ry, *r[:1]):
        tube([(.082 * math.cos(a), .1 * math.sin(a) + .06, 0) for a in [math.pi * k / 12 for k in range(13)]], .006, 'abs', 8, smooth=2); tube([(.078 * math.cos(a), .094 * math.sin(a) + .06, 0) for a in [math.pi * (.2 + .6 * k / 8) for k in range(9)]], .0085, 'leather', 8, smooth=2)
        for s in (-1, 1): cyl(.038, .02, (s * .086, .045, 0), 'abs', 24, (0, 0, math.pi / 2), .005); torus(.03, .011, (s * .07, .045, 0), 'leather', 24, 8, (0, math.pi / 2, 0)); cyl(.026, .003, (s * .097, .045, 0), 'alu', 20, (0, 0, math.pi / 2))
        tube([(-.095, .03, .01), (-.09, 0, .05), (-.06, -.01, .085)], .0025, 'abs', 6); cushion(.018, .012, .012, (-.055, -.01, .09), 'rubber', n=3)
def scope(p, ry):
    """bench oscilloscope; its display is drawn by the page"""
    with at(p, ry):
        box(.31, .165, .12, (0, .0925, -.03), 'beige', .01, cut=.08); box(.3, .155, .01, (0, .0925, .033), 'abs2', .006); box(.17, .118, .006, (-.055, .1, .038), 'gloss', .003)
        for r in range(4):
            for c in range(2): cyl(.0095 if r % 2 else .013, .014, (.068 + c * .046, .15 - r * .034, .043), 'abs' if r % 2 else 'cgrey', 18, (math.pi / 2, 0, 0)); 
        for c in range(4): cyl(.008, .016, (-.1 + c * .034, .025, .043), 'chrome', 14, (math.pi / 2, 0, 0)); 
        for c in range(6): box(.012, .006, .004, (-.125 + c * .028, .168, .038), 'key2', .001, seg=1)
        for x in (-.12, .12): box(.02, .02, .06, (x, .006, -.03), 'rubber', .005)
        cable([(-.1, .025, .05), (-.11, .02, .11), (-.2, .006, .16), (-.27, .006, .13), (-.3, .008, .09)], .0028); probe((-.313, 0, .06), 3.5); cable([(-.066, .025, .05), (-.06, .015, .12), (-.12, .005, .17), (-.17, .008, .19)], .0028, 'cgrey'); probe((-.203, 0, .196), -1.4)
def board(p, ry):
    """single-board computer on a mat"""
    with at(p, ry):
        box(.3, .003, .22, (0, .0015, 0), 'mat', .001); box(.088, .0016, .058, (0, .014, 0), 'pcb', .0004)
        for x in (-.038, .038):
            for z in (-.023, .023): cyl(.0025, .012, (x, .008, z), 'brass', 8)
        box(.015, .0025, .015, (-.008, .016, 0), 'ic', .0005); box(.012, .0015, .01, (.012, .0155, -.01), 'ic', .0004); box(.01, .001, .01, (-.026, .0155, .008), 'alu', .0003)
        for z in (-.017, .001): box(.018, .015, .014, (.038, .0225, z), 'alu', .001)
        box(.021, .0135, .016, (.036, .0215, .02), 'alu', .001)
        for k in range(20): 
            for q in (0, 1): box(.0012, .008, .0012, (-.036 + k * .00254, .0185, -.0265 + q * .00254), 'gold', 0, seg=1)
        for k in range(26): box(R.uniform(.001, .0025), .0012, .0012, (R.uniform(-.035, .025), .0155, R.uniform(-.02, .025)), R.choice(['ic', 'cgrey', 'gold']), 0)
        for k, c in enumerate(('cred', 'cyellow', 'cgreen', 'cblue')): cable([(-.034 + k * .005, .023, -.0265), (-.04 + k * .006, .05, -.05), (-.09 + k * .008, .02, -.06 - k * .004), (-.115 + k * .007, .008, -.03)], .0008, c, 5)
        box(.055, .009, .082, (-.105, .008, -.005), 'white', .001)
        # soldering iron in its stand
        with at((.175, 0, .085), .3):
            box(.09, .045, .12, (0, .0225, 0), 'steel', .005); tube([(.018 * math.cos(k * .7), .05 + k * .0009, .018 * math.sin(k * .7) - .02 + k * .0013) for k in range(60)], .0014, 'chrome', 5, smooth=1); tube([(0, .07, .0), (0, .12, .09)], .009, 'cblue', 10, smooth=0); tube([(0, .12, .09), (0, .125, .16), (.09, .02, .13), (.09, .02, .05), (.044, .022, .02)], .003, 'rubber', 6)
SOCKET = [((-RX, .3, .75), (1, 0, 0)), ((-2.62, .3, -RZ), (0, 0, 1)), ((-.12, .3, -RZ), (0, 0, 1)), ((2.62, .3, -RZ), (0, 0, 1)), ((RX, .3, .75), (-1, 0, 0))]
class Whole:
    """a frame placed in the room, whatever frame we are in"""
    def __init__(s, p, ry): s.p, s.ry = tuple(p), ry
    def __enter__(s): import kit; kit._stack.append(Matrix.Translation(s.p) @ Matrix.Rotation(s.ry, 4, 'Y'))
    def __exit__(s, *a): import kit; kit._stack.pop()
def desk(i):
    box(1.56, .036, .78, (0, .757, .15), 'wood', .004, kind='lm')
    for s in (-1, 1):
        for z in (-.18, .48): box(.05, .7, .05, (s * .71, .37, z), 'steel', .003, cut=.1); cyl(.02, .02, (s * .71, .01, z), 'rubber', 14)
        box(.05, .05, .61, (s * .71, .714, .15), 'steel', .003, cut=.1); box(.05, .05, .61, (s * .71, .09, .15), 'steel', .003, cut=.1)
    box(1.37, .05, .03, (0, .714, -.18), 'steel', .003, cut=.1); box(1.37, .05, .03, (0, .714, .48), 'steel', .003, cut=.1)
    # wire basket, power strip and its cords
    for z in (-.12, -.06, 0, .06): cyl(.0025, 1.1, (0, .6 if z not in (-.12, .06) else .65, z), 'chrome', 6, (0, 0, math.pi / 2))
    for k in range(12): tube([(-.55 + k * .1, .735, -.12), (-.55 + k * .1, .6, -.115), (-.55 + k * .1, .6, .055), (-.55 + k * .1, .735, .06)], .002, 'chrome', 5, smooth=0)
    box(.36, .035, .055, (-.2, .62, -.03), 'white', .006)
    for k in range(6): cyl(.018, .003, (-.345 + k * .058, .638, -.03), 'abs2', 16)
    for k in range(4): plug((-.345 + k * .058, .655, -.03))
    side = (.61, .775, .17), -.5; back = spot(*side, (0, .05, -.092) if i in (1, 3) else (0, .11, -.012))
    P = lambda k: [(-.345 + k * .058, .672, -.03), (-.33 + k * .06, .71, -.06)]
    cable(P(0) + [(-.2, .69, -.15), (.1, .56, -.2), (.36, .2, -.21), (.42, .09, -.13)], .004)                              # computer
    cable(P(1) + [(-.1, .7, -.17), (.3, .7, -.275), (.56, .74, -.268), (.62, .787, -.22), (back[0] + .04, .79, .0), (back[0] + .02, back[1], back[2] - .05), back], .0032, 'rubber')   # instrument or side display
    # small switch in the basket: computer and phone go in, the wall lead goes out
    box(.16, .028, .09, (.2, .615, -.03), 'abs2', .004); [rj45(.14 + k * .024, .617, .0165) for k in range(5)]
    for k in range(3): LEDS.append((tuple(here((.14 + k * .024, .627, .0165))), 0))
    cable([(.14, .617, .02), (.14, .62, .05), (.06, .7, .06), (.12, .69, -.12), (.3, .5, -.23), (.47, .34, -.2), (.49, .3, -.125)], .003, 'cblue', 7)
    a = spot((-.57, .775, .27), .35, (.05, .02, -.09)); cable([a, (a[0] - .01, .782, .1), (-.5, .781, -.1), (-.46, .787, -.225), (-.44, .74, -.268), (-.3, .69, -.2), (.0, .69, -.14), (.15, .69, .03), (.164, .62, .05), (.164, .617, .02)], .0028, 'cgrey')
    # keyboard and mouse: round the monitor's foot, over the back edge, into the computer
    cable([(-.08, .789, .255), (-.09, .784, .18), (.05, .783, .12), (.2, .783, .08), (.23, .783, -.1), (.24, .787, -.23), (.26, .73, -.268), (.38, .5, -.25), (.445, .42, -.125)], .0025)
    cable([(.31, .791, .29), (.32, .784, .22), (.27, .783, .12), (.27, .783, -.1), (.28, .787, -.23), (.3, .73, -.268), (.41, .5, -.25), (.465, .42, -.125)], .0022)
    # wall box, and the leads that really end in it
    W, N = SOCKET[i]; N = Vector(N); T = Vector((N.z, 0, -N.x)); W = Vector(W); q = lambda t, y, n: local(W + T * t + N * n + Vector((0, y - W.y, 0)))
    with Whole(W, math.atan2(N.x, N.z)):
        box(.3, .1, .035, (0, 0, .0175), 'white', .004)
        for t in (-.105, -.035): cyl(.024, .003, (t, 0, .0355), 'abs2', 20, (math.pi / 2, 0, 0))
        for t in (.045, .075, .105): rj45(t, 0, .036)
        plug((-.105, 0, .05)); [box(.012, .011, .026, (t, 0, .048), 'cgrey', .002) for t in (.045, .105)]
    foot = lambda x, t: [(x, .02, -.24), tuple(Vector((x, .008, -.27)).lerp(Vector(q(t, .008, .14)), .5)), q(t, .008, .13)]
    cable([(-.38, .63, -.03), (-.44, .63, -.08), (-.44, .5, -.2), (-.43, .2, -.24)] + foot(-.4, -.105) + [q(-.105, .06, .09), q(-.105, W.y - .07, .1), q(-.105, W.y, .066)], .0045, 'rubber', 7, 6)
    cable([(.212, .617, .02), (.22, .62, .05), (.13, .7, .04), (-.05, .66, -.15), (-.33, .5, -.21), (-.4, .2, -.235)] + foot(-.37, .045) + [q(.045, .06, .09), q(.045, W.y - .07, .1), q(.045, W.y, .06)], .0038, 'cblue', 7, 6)
    cable([(.236, .617, .02), (.24, .62, .06), (.15, .7, .05), (-.04, .67, -.16), (-.32, .5, -.22), (-.385, .2, -.245)] + foot(-.35, .105) + [q(.105, .06, .1), q(.105, W.y - .07, .11), q(.105, W.y, .06)], .0038, 'cyellow', 7, 6)
    for y in (.45, .28, .13): cyl(.013, .02, (-.415 + (.45 - y) * .05, y, -.225), 'abs', 12)   # straps
    box(1.2, .004, .4, (.02, .777, .33), 'mat', .0015, cut=.08)
    monitor(i); keyboard((-.03, .779, .33), R.uniform(-.04, .04), ['keyr', 'cblue', 'keyr', 'cyellow', 'cblue'][i]); mouse((.31, .779, .34), R.uniform(-.25, .1)); phone((-.57, .775, .27), .35); tower((.46, .3, .12) if False else (.46, .247, .1), i)
    for k in range(R.choice([2, 3])):
        x = -.42 + k * .075 + R.uniform(0, .02); sheet(lambda u, v, x=x, a=R.uniform(-.1, .1): (x + (u - .5) * .055 + a * v * .05, SY - SH / 2 - .012 + .012 - v * .055 , .006 + .012 * v * v), 3, 5, 'postit' if k % 2 else 'postit2')
    with at((.61, .775, .17), -.5): scope((0, 0, 0), 0) if i in (1, 3) else side_display()
def side_display():
    box(.2, .012, .13, (0, .006, -.01), 'abs2', .004); box(.03, .12, .02, (0, .06, -.03), 'abs2', .005); box(.29, .19, .018, (0, .14, 0), 'abs', .005, cut=.07); 
def drawers(p):
    with at(p):
        box(.36, .56, .5, (0, .3, 0), 'cab', .006, kind='lm')
        for k, h in enumerate((.12, .12, .28)): y = [.51, .38, .17][k]; box(.345, h, .014, (0, y, .252), 'cab', .004, kind='lm'); box(.12, .012, .016, (0, y + h / 2 - .025, .264), 'alu', .004)
        for x in (-.14, .14):
            for z in (-.2, .2): cyl(.018, .02, (x, .018, z), 'rubber', 14, (0, 0, math.pi / 2))
def chair(p, ry):
    with at(p, ry):
        cushion(.5, .095, .48, (0, .475, 0), 'leather', puff=.35, bend=lambda c: Vector((c.x, c.y + .10 * c.x * c.x - .35 * max(0, -c.z - .13) ** 1.5, c.z))); box(.36, .025, .34, (0, .42, .02), 'abs', .01)
        B = lambda c: Vector((c.x * (1 - .25 * max(0, c.y)), c.y, c.z - .9 * c.x * c.x + .035 * math.sin(c.y * 7 + .6)))
        with at((0, .87, .27), rx=.14):
            cushion(.47, .64, .075, (0, 0, 0), 'leather', puff=.4, bend=B, n=18); cushion(.27, .13, .07, (0, .4, .015), 'leather', puff=.4, bend=lambda c: Vector((c.x, c.y, c.z - .9 * c.x * c.x)), n=10)
            for s in (-1, 1): tube([(s * .05, .27, .0), (s * .05, .38, .012)], .006, 'chrome', 8, smooth=0)
            for y in (-.12, .1): tube([(-.2 + .4 * k / 8, y, -.078 + .115 - .9 * (-.2 + .4 * k / 8) ** 2 + .035 * math.sin(y * 7 + .6) - .075) for k in range(9)], .0022, 'rubber', 5, smooth=0)
        tube([(0, .42, .1), (0, .42, .27), (0, .52, .335), (0, .8, .35)], .02, 'abs', 10)
        for s in (-1, 1): tube([(s * .2, .42, .02), (s * .3, .43, .03), (s * .31, .52, .04), (s * .3, .66, .03)], .014, 'abs', 10); cushion(.07, .03, .26, (s * .3, .675, .0), 'rubber', puff=.15, n=6)
        cyl(.028, .14, (0, .35, 0), 'abs', 18); cyl(.016, .16, (0, .23, 0), 'chrome', 16); cyl(.03, .1, (0, .13, 0), 'abs', 18); tube([(.1, .4, .02), (.24, .39, .02)], .005, 'chrome', 8, smooth=0)
        for k in range(5):
            with at((0, 0, 0), k * math.tau / 5 + .2):
                tube([(0, .115, .02), (0, .105, .12), (0, .078, .29)], lambda t: .024 - .009 * t, 'alu', 10); cyl(.006, .04, (0, .065, .29), 'chrome', 8)
                with at((0, .03, .3), R.random() * 6):
                    for s in (-1, 1): cyl(.029, .017, (s * .014, 0, 0), 'rubber', 18, (0, 0, math.pi / 2), .005)
                    cushion(.05, .034, .05, (0, .022, 0), 'abs', n=4)
def rj45(x, y, z, m='gloss'): box(.0125, .011, .003, (x, y, z), m, .0005, seg=1); box(.008, .002, .003, (x, y - .0065, z), m, 0)
def rack(p, ry, flip):
    with at(p, ry):
        W, D, H = .6, .62, 2.05
        for x in (-W / 2 + .02, W / 2 - .02):
            for z in (-D / 2 + .02, D / 2 - .02): box(.04, H, .04, (x, H / 2, z), 'steel', .003, cut=.15)
            box(.02, .05, D - .06, (x, H - .03, 0), 'steel', .003, cut=.1); box(.02, .05, D - .06, (x, .06, 0), 'steel', .003, cut=.1)
        for x in (-.247, .247):
            box(.022, 1.9, .012, (x, 1.03, .245), 'galv', .001, cut=.2)
            for k in range(60): box(.0085, .0085, .002, (x, .1 + k * .0316, .2515), 'gloss', 0)
        box(W, .025, D, (0, H - .01, 0), 'steel', .004, kind='lm'); box(W, .04, D, (0, .04, 0), 'steel', .004, kind='lm')
        for s in (-1, 1): box(.006, H - .1, D - .08, (s * (W / 2 - .005), H / 2, 0), 'steel', .001, kind='lm')
        box(W - .06, H - .1, .008, (0, H / 2, -D / 2 + .03), 'steel', .001, kind='lm')
        U = .0445; y = .13; F = .262
        def unit(u, m, d=.45): box(.482, u * U - .0016, .004, (0, y + u * U / 2, F), m, .001, cut=.1); box(.44, u * U - .004, d, (0, y + u * U / 2, F - d / 2), 'galv', .002, seg=1); [screw((s * .232, y + (k + .5) * u * U / 2, F + .003), (math.pi / 2, 0, 0)) for s in (-1, 1) for k in (0, 1)]
        def led(x, yy, c): LEDS.append((tuple(here((x, yy, F + .0125))), c))
        def ups(u=3):
            unit(u, 'abs2'); h = u * U
            for k in range(9): box(.17, .004, .004, (-.13, y + .02 + k * .011, F + .003), 'gloss', .001, seg=1)
            box(.09, .05, .004, (.08, y + h / 2, F + .003), 'gloss', .003); [cyl(.007, .005, (.16 + k * .022, y + h / 2, F + .004), 'cgrey', 12, (math.pi / 2, 0, 0)) for k in range(3)]; led(.16, y + h / 2 + .02, 0); led(.182, y + h / 2 + .02, 1)
        def server(u=2):
            unit(u, 'abs'); h = u * U; n = 8 if u == 2 else 4
            for k in range(n):
                x = -.195 + (k % 4) * .098; yy = y + (h * (.26 + .48 * (k // 4)) if u == 2 else h / 2)
                box(.094, .034, .008, (x, yy, F + .005), 'abs2', .002); box(.06, .014, .003, (x - .008, yy + .004, F + .01), 'gloss', .001); box(.01, .026, .005, (x + .037, yy, F + .011), 'alu', .002, (0, .25, 0)); [box(.05, .0016, .002, (x - .01, yy - .008 - q * .0035, F + .01), 'gloss', 0) for q in range(2)]; led(x + .026, yy + .009, 0); led(x + .026, yy + .003, R.choice([0, 1, 1]))
            box(.028, h - .012, .006, (.215, y + h / 2, F + .004), 'galv', .002); cyl(.0055, .004, (.215, y + h * .7, F + .008), 'gloss', 12, (math.pi / 2, 0, 0)); led(.215, y + h * .35, 1)
            for s in (-1, 1): tube([(s * .235, y + .008, F), (s * .235, y + .01, F + .028), (s * .235, y + h - .01, F + .028), (s * .235, y + h - .008, F)], .0035, 'alu', 8, smooth=0)
        def ports(kind):
            unit(1, 'abs' if kind == 'sw' else 'steel'); P = []
            for k in range(24):
                x = -.195 + k * .0146 + (k // 6) * .009; rj45(x, y + (.021 if kind == 'pp' else .018), F + .003); P.append((x, y + .02, F + .006))
                if kind == 'sw': led(x - .003, y + .031, 0); (k % 3 == 0) and led(x + .003, y + .031, 2)
                else: box(.011, .004, .001, (x, y + .034, F + .0025), 'paper', 0)
            if kind == 'sw': [box(.015, .011, .004, (.195 + k * .0, y + .013 + k * .016, F + .003), 'alu', .001) for k in range(2)]
            return P
        def blank(u=1):
            unit(u, 'steel', .01)
            if u > 1:
                for k in range(int(u * 4)): box(.36, .003, .002, (0, y + .015 + k * .0105, F + .0025), 'gloss', .001, seg=1)
        def lace(A, B, idx):
            for k in idx:
                a, b = A[k], B[(k + R.choice([-2, -1, 0, 0, 1, 2])) % 24]; bow = R.uniform(.035, .075); dx = R.uniform(-.015, .015); m = R.choice(['cblue', 'cblue', 'cgrey', 'cyellow', 'cred', 'cgreen'])
                for q in (a, b): box(.0112, .009, .02, (q[0], q[1], q[2] + .009), 'cgrey', .001, seg=1)
                cable([(a[0], a[1], a[2] + .016), (a[0], a[1] - .002, a[2] + .035), ((a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 - .012, a[2] + bow), (b[0], b[1] + .002, b[2] + .035), (b[0], b[1], b[2] + .016)], .0026, m, 6, 5)
        ups(); y += 3 * U; blank(); y += U
        for _ in range(3): server(2); y += 2 * U
        blank(2); y += 2 * U; server(1); y += U; server(1); y += U; blank(); y += U
        for _ in range(3 if flip else 2):
            A = ports('pp'); y += U; blank(1); yy = y; [torus(.018, .0025, (-.17 + k * .085, y + U / 2, F + .02), 'steel', 16, 5, (0, math.pi / 2, 0)) for k in range(5)]; y += U; B = ports('sw'); y += U
            lace(A, B, R.sample(range(24), 17))
        while y < 1.88: n = 2 if y < 1.8 else 1; (server(2) if R.random() < .5 and n == 2 else blank(n)); y += n * U
        for k in range(9): cable([(-.2 + k * .03, H - .05, -.1), (-.18 + k * .03, H + .1, -.12), (-.1 + k * .022, H + .35, -.16), (-.06 + k * .02, RH - .3, -.2), (-.05 + k * .02, RH + .02, -.2)], .006, ['cblue', 'rubber', 'cgrey', 'cyellow'][k % 4], 7)

def shelf():
    """steel shelving on the rear wall with spare hardware"""
    with at((-2.35, 0, RZ - .24), math.pi):
        W, D = 1.7, .4
        for x in (-W / 2, W / 2):
            for z in (-D / 2, D / 2): box(.035, 1.95, .035, (x, .975, z), 'galv', .002, cut=.12)
        Y = (.12, .62, 1.12, 1.6)
        for y in Y: box(W, .03, D, (0, y, 0), 'cab', .003, kind='lm')
        def carton(x, y, w, h, d, a=0):
            with at((x, y + .016 + h / 2, 0), a): box(w, h, d, (0, 0, 0), 'card', .003, kind='lm'); box(w * .16, .001, d + .002, (0, h / 2 + .0006, 0), 'tape', 0); box(w * .16, h * .3, .001, (0, h * .35, d / 2 + .0006), 'tape', 0); box(.07, .045, .001, (w * .28, -h * .1, d / 2 + .0006), 'paper', 0)
        carton(-.55, Y[0], .42, .32, .33, .05); carton(-.1, Y[0], .36, .26, .3, -.08); carton(.55, Y[0], .46, .36, .34, .03); carton(.5, Y[2], .34, .24, .28, .1); carton(-.62, Y[3], .3, .2, .28, -.1)
        for k in range(3): box(.44, .043, .28, (-.45, Y[1] + .04 + k * .047, .02 + .01 * k), ['beige', 'abs2', 'beige'][k], .003, (0, .03 * k, 0), cut=.1); [box(.012, .01, .002, (-.62 + q * .02, Y[1] + .04 + k * .047, .163 + .01 * k), 'gloss', 0) for q in range(16)]
        phone((.12, Y[1] + .015, .05), .2); phone((.42, Y[1] + .015, .03), -.3); phone((.68, Y[1] + .015, .05), .1)
        books((-.65, Y[2] + .015, 0), 5, .2); books((-.38, Y[2] + .015, .02), 3, -.1); box(.2, .05, .16, (-.05, Y[2] + .04, .04), 'abs', .01, cut=.06)
        for s in (-1, 0, 1): cyl(.005, .18, (-.05 + s * .08, Y[2] + .13, -.03), 'abs', 10, (0, 0, s * .15)); 
        headset((.05, Y[3] + .035, .03), .3)
        # coil of cable and a pot plant
        for k in range(7): torus(.1 + .004 * (k % 3), .006, (.42, Y[3] + .025 + k * .008, .02), 'cblue' if k % 5 else 'cgrey', 32, 6, (math.pi / 2, 0, 0))
        lathe([(0, 0), (.05, 0), (.07, .12), (.074, .12), (.074, .13), (.064, .13), (.062, .11), (0, .11)], (.74, Y[3] + .016, .02), 'card', 22)
        for k in range(26):
            a, l, u = R.random() * 6.28, R.uniform(.12, .3), R.uniform(.1, .28); X = (.74, Y[3] + .12, .02)
            sheet(lambda s, t, a=a, l=l, u=u: (X[0] + math.cos(a) * l * s - math.sin(a) * (t - .5) * .035 * math.sin(math.pi * min(1, s * .9 + .06)), X[1] + u * math.sin(s * 2.2) * 1.1 - .1 * s * s, X[2] + math.sin(a) * l * s * .6 + math.cos(a) * (t - .5) * .035 * math.sin(math.pi * min(1, s * .9 + .06))), 7, 2, 'leaf')
def frames():
    with at((.35, 1.62, RZ - .02), math.pi): [box(.03, 1.36, .035, (s * .665, 0, 0), 'abs', .004, cut=.15) for s in (-1, 1)]; [box(1.36, .03, .035, (0, s * .665, 0), 'abs', .004, cut=.15) for s in (-1, 1)]
    with at((RX - .02, 1.93, 1.73), -math.pi / 2): [box(.024, .888, .035, (s * .432, 0, 0), 'abs', .004, cut=.15) for s in (-1, 1)]; [box(.888, .024, .035, (0, s * .432, 0), 'abs', .004, cut=.15) for s in (-1, 1)]   # job board, screen added by the page
    with at((1.42, 1.62, RZ - .012), math.pi):   # whiteboard, between the poster and the door; the drawing is added by the page
        box(.64, .48, .014, (0, 0, 0), 'board', .002, kind='lm'); [box(.66, .018, .022, (0, s * .24, .002), 'alu', .004, cut=.15) for s in (-1, 1)]; [box(.018, .498, .022, (s * .33, 0, .002), 'alu', .004, cut=.15) for s in (-1, 1)]
        box(.34, .008, .06, (0, -.25, .035), 'alu', .002); [cyl(.007, .12, (-.1 + k * .07, -.238, .035), m, 10, (0, 0, math.pi / 2)) for k, m in enumerate(('cred', 'cblue', 'abs'))]
    lathe([(0, 0), (.14, 0), (.15, .008), (.15, .03), (.14, .034), (.138, .02), (0, .018)], (-RX, 2.28, 2.0), 'abs', 40, (0, 0, -math.pi / 2)); cyl(.137, .002, (-RX + .021, 2.28, 2.0), 'paper', 40, (0, 0, math.pi / 2))
    [box(.002, .02, .004, (-RX + .024, 2.28 + .115 * math.cos(k * math.tau / 12), 2.0 + .115 * math.sin(k * math.tau / 12)), 'abs', 0, (k * math.tau / 12, 0, 0)) for k in range(12)]
def rug():
    box(2.7, .009, 1.8, (0, .0045, .75), 'rug', .003, kind='lm'); box(2.5, .001, .012, (0, .0094, -.02), 'cream', 0, kind='lm'); box(2.5, .001, .012, (0, .0094, 1.52), 'cream', 0, kind='lm')
    for s in (-1, 1): box(.012, .001, 1.55, (s * 1.25, .0094, .75), 'cream', 0, kind='lm')
    for k in range(90):
        for s in (-1, 1): box(.03, .003, .006, (s * 1.363, .002, -.14 + k * .02), 'cream', 0, (0, R.uniform(-.4, .4), 0))
def sofa(p, ry):
    with at(p, ry):
        box(1.66, .1, .74, (0, .16, 0), 'steel', .01, cut=.2); [cyl(.022, .11, (x, .055, z), 'steel', 12) for x in (-.75, .75) for z in (-.3, .3)]
        for s in (-1, 1): cushion(.74, .2, .62, (s * .37, .33, .06), 'leather2', puff=.3, n=12); cushion(.74, .46, .2, (s * .37, .62, -.24), 'leather2', (-.2, 0, 0), puff=.4, n=12); cushion(.17, .44, .8, (s * .82, .39, .0), 'leather2', puff=.2, n=12)
        cushion(.42, .4, .13, (-.52, .6, -.03), 'postit2', (-.35, .3, .15), puff=.6, n=10)
        with at((.4, .452, .1), .35): box(.34, .035, .34, (0, 0, 0), 'card', .003); box(.2, .001, .2, (0, .0181, 0), 'lampred', 0)
def arcade(p, ry):
    """home-made cabinet; the page draws the game on its screen"""
    with at(p, ry):
        side = [(-.33, 0), (.3, 0), (.3, .78), (.36, .88), (.34, .98), (.12, 1.04), (.0, 1.5), (.2, 1.56), (.2, 1.74), (-.33, 1.74)]
        for s in (-1, 1):
            bm = bmesh.new(); A = [bm.verts.new((s * .29 - .012, y, z)) for z, y in side]; B = [bm.verts.new((s * .29 + .012, y, z)) for z, y in side]; n = len(side)
            bm.faces.new(A); bm.faces.new(B); [bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k])) for k in range(n)]; bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); emit(bm, 'cab', 'lm')
            for (z0, y0), (z1, y1) in zip(side[1:-1], side[2:]): tube([(s * .303, y0, z0), (s * .303, y1, z1)], .0045, 'neon_edge', 6, smooth=0)
        box(.56, .76, .02, (0, .39, .28), 'cab', .003, kind='lm'); box(.56, 1.7, .02, (0, .87, -.31), 'cab', .003, kind='lm'); box(.56, .02, .5, (0, 1.725, -.07), 'cab', .003, kind='lm')
        box(.56, .02, .25, (0, .985, .22), 'abs', .003, (.28, 0, 0), cut=.1); box(.56, .1, .02, (0, .92, .33), 'abs', .003, (-.3, 0, 0), cut=.1)
        with at((0, 1.27, .045), 0, -.254): box(.56, .5, .02, (0, 0, -.02), 'abs', .003, cut=.1); box(.45, .36, .006, (0, .0, -.008), 'gloss', .002)
        box(.56, .16, .015, (0, 1.645, .185), 'abs2', .003, cut=.1); box(.56, .02, .2, (0, 1.56, .1), 'abs', .003, cut=.1)
        with at((0, .997, .22), 0, .28):
            cyl(.028, .004, (-.17, .003, 0), 'gloss', 20); cyl(.006, .06, (-.17, .03, 0), 'chrome', 10); lathe([(0, .05), (.018, .056), (.022, .072), (.015, .088), (0, .093)], (-.17, 0, 0), 'lampred', 16)
            for k, m in enumerate(('cblue', 'cyellow', 'cgreen', 'lampred')): cyl(.017, .016, (.03 + (k % 2) * .06 + k // 2 * .06, .006, -.03 + (k % 2) * .025 + (k // 2) * .02), m, 18, b=.004)
        box(.2, .26, .01, (0, .5, .293), 'steel', .004); [box(.03, .05, .012, (s * .045, .54, .3), 'lampred', .004) for s in (-1, 1)]; box(.06, .05, .008, (0, .43, .3), 'gloss', .003)
        cable([(.1, .1, -.32), (.16, .03, -.37), (.36, .01, -.36), (.42, .12, -.375), (.42, .24, -.375)], .005)
def coffee(p, ry):
    """small fridge with the machine that keeps everybody going"""
    with at(p, ry):
        box(.5, .8, .5, (0, .43, 0), 'white', .012, kind='lm'); box(.49, .77, .04, (0, .43, .272), 'white', .012, kind='lm'); box(.02, .26, .03, (-.2, .6, .305), 'alu', .006); [cyl(.02, .03, (x, .015, z), 'rubber', 10) for x in (-.2, .2) for z in (-.2, .2)]
        for x, y, w, h, m, a in ((.05, .66, .1, .07, 'postit2', .2), (.14, .55, .07, .07, 'cblue', -.15), (.0, .5, .09, .05, 'can', .1), (.12, .36, .11, .06, 'cyellow', -.3), (-.05, .3, .06, .06, 'abs', .4)): box(w, h, .0015, (x, y, .2935), m, .0005, (0, 0, a))
        with at((-.08, .832, -.04)):
            box(.24, .03, .34, (0, .015, .0), 'steel', .006, cut=.1); box(.24, .33, .16, (0, .19, -.09), 'steel', .012, cut=.08); box(.24, .1, .3, (0, .32, -.01), 'chrome', .012, cut=.08); box(.18, .006, .15, (0, .033, .08), 'gloss', .002)
            cyl(.034, .03, (0, .258, .07), 'chrome', 20); cyl(.036, .025, (0, .235, .07), 'steel', 20); tube([(0, .235, .1), (0, .228, .21)], .011, 'abs', 10, smooth=0); [cyl(.013, .008, (-.07 + k * .035, .32, .144), 'alu', 14, (math.pi / 2, 0, 0)) for k in range(3)]; cyl(.022, .006, (.07, .32, .143), 'white', 18, (math.pi / 2, 0, 0))
            tube([(.1, .28, .1), (.115, .2, .12), (.11, .12, .13)], .004, 'chrome', 8); LEDS.append((tuple(here((-.07, .345, .143))), 0))
            for x in (-.07, 0, .07): mug((x, .37, -.05 + abs(x)), 'white' if x else 'cblue')
        mug((-.08, .868, .04)); lathe([(0, 0), (.05, 0), (.05, .15), (.03, .17), (0, .17)], (.16, .832, -.08), 'glass', 20); lathe([(0, .002), (.046, .002), (.046, .1), (0, .1)], (.16, .832, -.08), 'coffee', 16); cyl(.03, .02, (.16, 1.01, -.08), 'alu', 16)
        for q in (.1, .16): cable([(q, .9, -.12 if q < .12 else -.2), (q + .06, .87, -.24), (.29, .7, -.275), (.3, .4, -.278), (.3, .33, -.27)], .004)
def payphone(p, ry):
    with at(p, ry):
        box(.42, .66, .02, (0, 0, .01), 'galv', .006, cut=.1); box(.27, .5, .13, (0, 0, .085), 'steel', .012, cut=.08); box(.25, .48, .006, (0, 0, .152), 'chrome', .003, cut=.08)
        box(.12, .035, .004, (.04, .17, .156), 'gloss', .002); [box(.021, .017, .008, (.0 + (k % 3) * .034, .09 - (k // 3) * .03, .158), 'alu', .003, seg=1) for k in range(12)]; box(.05, .012, .01, (.06, .22, .157), 'gloss', .002); box(.08, .06, .02, (.05, -.17, .155), 'gloss', .006); cyl(.009, .008, (-.02, -.1, .157), 'brass', 12, (math.pi / 2, 0, 0))
        with at((-.095, .04, .17)):
            [box(.05, .02, .04, (0, y, .0), 'abs', .005) for y in (-.07, .1)]; tube([(0, -.1, .035), (0, -.05, .05), (0, .04, .052), (0, .1, .04), (0, .13, .03)], .0135, 'abs', 12); cushion(.052, .034, .05, (0, .12, .022), 'abs', (1.2, 0, 0), puff=.15, n=5); cushion(.052, .034, .05, (0, -.1, .024), 'abs', (1.8, 0, 0), puff=.15, n=5)
        cable([(-.095, -.075, .2), (-.1, -.18, .21), (-.08, -.36, .17), (.01, -.4, .14), (.04, -.32, .12), (.04, -.24, .1)], .0055, 'chrome', 8)
        tube([(0, .33, .02), (0, RH - p[1] + .01, .02)], .012, 'galv', 10, smooth=0); box(.05, .02, .012, (0, .8, .01), 'galv', .002)
def ell(p, q, mat, r=(0, 0, 0), n=22):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=n // 2 + 2, radius=1)
    for v in bm.verts: v.co = Vector((v.co.x * q[0], v.co.z * q[1], v.co.y * q[2]))
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])   # the swap of axes above turned them inside out
    emit(bm, mat, 'vx', p, r)
def cat(p, ry):
    """asleep; the page lets it breathe and moves its tail"""
    with at(p, ry):
        ell((0, .07, 0), (.17, .078, .125), 'cat'); ell((-.09, .068, .01), (.105, .08, .11), 'cat'); ell((.1, .075, .02), (.1, .078, .1), 'cat')
        ell((.135, .075, .085), (.056, .05, .054), 'cat', (.1, .4, 0)); ell((.152, .06, .125), (.024, .018, .022), 'cat'); ell((.156, .066, .144), (.006, .004, .004), 'postit2')
        for s_ in (-1, 1):
            lathe([(0, .042), (.003, .038), (.02, 0), (0, 0)], (.135 + s_ * .032, .112, .075), 'cat', 10, (.1, .4, -s_ * .3)); tube([(.142 + s_ * .02 - .012, .083, .1345 - s_ * .006), (.142 + s_ * .02, .079, .139 - s_ * .006), (.142 + s_ * .02 + .012, .083, .1335 - s_ * .006)], .0014, 'cgrey', 5)
        for k in (0, .045): ell((.05 + k, .022, .115 + k * .3), (.05, .02, .022), 'cat', (0, -.3, 0))
        with at((.108, .07, .05), .5, .2): torus(.054, .005, (0, 0, 0), 'cred', 24, 6)
        tube([(-.13, .065, -.05), (-.19, .05, .01), (-.195, .036, .08), (-.135, .032, .135), (-.055, .03, .152), (.012, .031, .15)], lambda t: (.021 + .009 * math.sin(min(1, t * 1.25) * math.pi * .8)) * math.sqrt(max(.02, min(1, (1 - t) / .1))), 'cattail', 14)   # thick and furry, curled against the body
def boombox(p, ry):
    with at(p, ry):
        box(.42, .4, .32, (0, .2, 0), 'card', .004, kind='lm'); [box(.425, .05, .012, (0, y, .163), 'wood', .002, cut=.1) for y in (.06, .2, .34)]
        with at((0, .4, .0)):
            box(.38, .2, .11, (0, .105, 0), 'steel', .012, cut=.07); box(.36, .012, .115, (0, .202, 0), 'chrome', .004, cut=.1); tube([(-.17, .19, 0), (-.17, .26, 0), (0, .27, 0), (.17, .26, 0), (.17, .19, 0)], .008, 'chrome', 8)
            for x in (-.12, .12): cyl(.064, .01, (x, .085, .056), 'chrome', 32, (math.pi / 2, 0, 0)); cyl(.056, .012, (x, .085, .057), 'gloss', 32, (math.pi / 2, 0, 0)); lathe([(0, .0), (.02, .002), (.05, .012), (.052, .01), (.02, -.002), (0, -.002)], (x, .085, .06), 'speaker', 28, (math.pi / 2, 0, 0)); cyl(.014, .008, (x, .085, .064), 'alu', 18, (math.pi / 2, 0, 0))
            box(.09, .062, .008, (0, .075, .056), 'gloss', .003); [torus(.011, .003, (x, .078, .061), 'cgrey', 14, 5) for x in (-.02, .02)]; [box(.014, .01, .012, (-.035 + k * .0175, .03, .057), 'alu', .002) for k in range(5)]; box(.2, .03, .006, (0, .17, .055), 'gloss', .002); cyl(.012, .012, (.14, .17, .058), 'alu', 16, (math.pi / 2, 0, 0)); cyl(.012, .012, (-.14, .17, .058), 'alu', 16, (math.pi / 2, 0, 0))
            tube([(.16, .2, -.03), (.3, .52, -.05)], .0025, 'chrome', 6, smooth=0); cable([(-.1, .03, -.055), (-.12, .0, -.12), (-.16, -.22, -.17), (-.26, -.26, -.15), (-.32, -.17, -.16), (-.325, -.1, -.135)], .004)
def sill():
    """things on the window sill: lava lamp (its wax is drawn by the page) and a cactus"""
    with at((-1.42, 1.0125, -RZ + .09)):
        lathe([(0, 0), (.05, 0), (.055, .01), (.034, .075), (.036, .08), (0, .08)], (0, 0, 0), 'alu', 28); lathe([(0, .25), (.022, .25), (.024, .255), (.012, .3), (0, .302)], (0, 0, 0), 'alu', 28)
        cable([(0, .012, -.05), (.05, .008, -.1), (.12, .006, .0), (.17, -.002, .1), (.18, -.08, .108), (.165, -.4, .05), (.16, -.62, .05), (.16, -.7, -.005)], .003)
    with Whole((-1.26, .3, -RZ), 0): box(.09, .09, .035, (0, 0, .0175), 'white', .004); plug((0, 0, .05))
    with at((1.05, 1.0125, -RZ + .07)):
        lathe([(0, 0), (.035, 0), (.048, .07), (.052, .07), (.052, .085), (.044, .085), (.042, .07), (0, .07)], (0, 0, 0), 'card', 22)
        for (x, y, h, q) in ((0, .06, .15, .028), (.035, .11, .07, .016), (-.034, .13, .05, .014)):
            lathe([(0, 0), (q, .01), (q * 1.05, h * .6), (q * .7, h * .92), (0, h)], (x, y, 0), 'leaf', 12)
def tripod(p):
    """directional antenna aimed out over the city, wired to the computer at desk 4"""
    x, z = p
    for k in range(3): a = k * math.tau / 3 + .5; tube([(x, .95, z), (x + .3 * math.cos(a), .012, z + .3 * math.sin(a))], .011, 'steel', 10, smooth=0); ell((x + .3 * math.cos(a), .012, z + .3 * math.sin(a)), (.018, .012, .018), 'rubber', n=12); tube([(x, .42, z), (x + .165 * math.cos(a), .44, z + .165 * math.sin(a))], .005, 'alu', 8, smooth=0)
    cyl(.014, .95, (x, .87, z), 'alu', 14); cyl(.026, .06, (x, .95, z), 'abs', 16)
    with at((x, 1.36, z), 0, .12):
        box(.022, .022, .74, (0, 0, -.1), 'alu', .003, cut=.1); box(.05, .06, .06, (0, -.02, .0), 'abs', .008); box(.05, .04, .06, (0, -.02, .17), 'abs2', .006)
        for k, w in enumerate((.34, .3, .27, .26, .25, .24, .235, .23)): cyl(.0035, w, (0, .014, .22 - k * .095), 'chrome', 8, (0, 0, math.pi / 2))
    with at((x + .05, .62, z + .02)): box(.09, .05, .13, (0, 0, 0), 'abs2', .006, cut=.06); LEDS.append((tuple(here((.02, .015, .066))), 0))   # receiver clamped to the mast
    cable([(x, 1.32, z + .16), (x + .04, 1.22, z + .15), (x + .03, .9, z + .06), (x + .05, .72, z + .12), (x + .05, .62, z + .088)], .004)
    with at((ST[3][0], 0, ST[3][1]), ST[3][2]): e = here((.42, .3, -.125)); f = here((.38, .012, -.3)); g_ = here((-.55, .01, -.34))
    cable([(x + .05, .62, z - .047), (x + .06, .5, z - .12), (x + .1, .06, z - .1), (x + .2, .01, z - .06), tuple(g_), tuple(f), (f.x * .5 + e.x * .5, .12, f.z * .8 + e.z * .2), tuple(e)], .004, 'cblue', 7)
def projector(p):
    """floor projector for the hologram; lead under a cable cover to the rear wall"""
    with at(p):
        lathe([(0, 0), (.5, 0), (.52, .02), (.52, .05), (.46, .11), (.42, .12), (.415, .105), (.34, .105), (.33, .115), (0, .115)], (0, 0, 0), 'steel', 64); torus(.378, .008, (0, .108, 0), 'neon_ring', 64, 8, (math.pi / 2, 0, 0)); torus(.515, .006, (0, .035, 0), 'chrome', 64, 6, (math.pi / 2, 0, 0))
        lathe([(0, .116), (.31, .116), (.31, .122), (.28, .124), (0, .124)], (0, 0, 0), 'glass', 48); lathe([(0, .12), (.07, .126), (.05, .134), (0, .138)], (0, 0, 0), 'gloss', 24)
        for k in range(8):
            with at((0, 0, 0), k * math.tau / 8 + .2): box(.09, .03, .05, (0, .085, .465), 'alu', .006, (.95, 0, 0)); cyl(.013, .008, (0, .101, .475), 'glass', 14, (.95, 0, 0))
        for k in range(24):
            with at((0, 0, 0), k * math.tau / 24): box(.03, .004, .004, (0, .035, .521), 'gloss', .001)
    for x0, z0, x1, z1 in ((p[0] + .5, p[2], 1.62, p[2]), (1.62, p[2], 1.62, RZ - .02)):
        L = math.hypot(x1 - x0, z1 - z0); box(L + .08 if z0 == z1 else .08, .016, .08 if z0 == z1 else L, ((x0 + x1) / 2, .008, (z0 + z1) / 2), 'rubber', .006, cut=.2)
    with Whole((1.62, .3, RZ), math.pi): box(.1, .1, .035, (0, 0, .0175), 'white', .004); cyl(.024, .003, (0, 0, .0355), 'abs2', 20, (math.pi / 2, 0, 0)); plug((0, 0, .05)); cable([(0, 0, .066), (0, -.08, .09), (0, -.26, .07), (0, -.288, .1)], .005)
def build():
    shell(); door(); shelf(); frames(); rug(); projector((0, .009, .45))
    sofa((.32, 0, RZ - .42), math.pi); arcade((-RX + .39, 0, 1.87), math.pi / 2); coffee((RX - .33, 0, 1.86), -math.pi / 2); payphone((-1.22, 1.35, RZ), math.pi); boombox((-1.02, 0, RZ - .24), math.pi - .12); cat((.35, .425, RZ - .5), math.pi + .15); sill(); tripod((1.36, -2.62))
    with Whole((-.7, .3, RZ), math.pi): box(.09, .09, .035, (0, 0, .0175), 'white', .004); plug((0, 0, .05))
    with Whole((-RX, .3, 1.45), math.pi / 2): box(.09, .09, .035, (0, 0, .0175), 'white', .004); plug((0, 0, .05))
    with Whole((RX, .3, 1.56), -math.pi / 2): box(.15, .09, .035, (0, 0, .0175), 'white', .004); plug((.0, 0, .05))
    for i, (x, z, ry) in enumerate(ST):
        with at((x, 0, z), ry):
            desk(i); chair((.62, 0, .98), [.75, .5, -.35, .9, .6][i])
            if i in (0, 2, 4): drawers((-.48, 0, .16))
            if i in (0, 3): lamp((-.695, .775, -.1), 0); cable([(-.695, .782, -.17), (-.64, .787, -.225), (-.62, .74, -.268), (-.5, .69, -.2), (-.27, .71, -.08), (-.229, .672, -.03)], .003)
            if i == 2: lamp((.695, .775, -.1), 0); cable([(.695, .782, -.17), (.55, .787, -.225), (.5, .74, -.268), (.2, .69, -.2), (-.18, .71, -.09), (-.229, .672, -.03)], .003); mug((-.33, .775, .1)); books((-.68, .775, -.1), 3, .05)
            if i == 0: mug((-.38, .775, .14), 'cblue'); can((.5, .775, .4)); headset((.37, .802, .15), .15)
            if i == 1: board((-.35, .775, .06), .1); can((.47, .775, .43), 'cred2')
            if i == 3: mug((-.36, .775, .12)); can((-.28, .775, .14)); can((-.35, .8, .45) if False else (-.48, .775, .06), 'cred2')
            if i == 4: books((-.68, .775, -.1), 4, -.04); headset((-.36, .802, .15), -.3); can((.47, .775, .42), 'cred2')
            sheet(lambda u, v, a=R.uniform(-.3, .3): (-.36 + (u - .5) * .148 * math.cos(a) - (v - .5) * .21 * math.sin(a), .7795 + .002 * math.sin(u * 3), .4 + (u - .5) * .148 * math.sin(a) + (v - .5) * .21 * math.cos(a)), 3, 3, 'paper')
    rack((-3.62, 0, -.72), math.pi / 2, 0); rack((3.62, 0, -.72), -math.pi / 2, 1)
    # bakeonly light sources that the page draws itself
    plane(3.4, .34, (0, 2.68, -RZ + .09), 'e_sign', kind='bake')
    plane(2 * WX, W1 - W0, (0, (W0 + W1) / 2, -RZ - .3), 'e_city', kind='bake')
MAT.update(cat=((.05, .043, .042), .9, 0), cattail=((.05, .043, .042), .9, 0), speaker=((.03, .03, .034), .6, 0), leather2=((.16, .055, .045), .45, 0), cream=((.5, .43, .33), .95, 0), concrete2=((.40, .39, .38), .8, 0), door=((.055, .11, .13), .45, 0), cab=((.16, .17, .18), .5, 0), mat=((.028, .03, .034), .8, 0), alu2=((.55, .55, .56), .45, 0), tape=((.5, .4, .25), .3, 0), cred2=((.5, .05, .06), .25, 1))

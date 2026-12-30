"""The mascot from the GhostHourSec intro video, modelled as a jointed figure for the hologram.
   python robot.py preview out.png [front|face|side]     python robot.py bake OUTDIR
Front is +z. Each joint is exported as its own node, so den.js can move head and arms."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, numpy as np, kit
from kit import *
mode, out = sys.argv[1], sys.argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; R = random.Random(11)
# joint: (parent, pivot in the figure's own space)
JOINT = dict(body=(None, (0, 0, 0)), head=('body', (0, 1.0, 0)), armL=('body', (.235, .885, 0)), foreL=('armL', (.27, .685, .01)), armR=('body', (-.235, .885, 0)), foreR=('armR', (-.27, .685, .01)))
MAT = dict(cloth=(.30, .33, .38), seam=(.03, .035, .045), dark=(.012, .012, .016), metal=(.42, .45, .5), gold=(.95, .62, .16), cord=(.45, .47, .52), plug=(.7, .74, .8), tag=(.95, .68, .04), eye=(.2, .75, 1), ring=(.1, .85, 1))
C = Vector
def ball(p, r, mat, J, sq=(1, 1, 1), n=24, f=None):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=n // 2 + 2, radius=1)
    for v in bm.verts:
        d = Vector((v.co.x, v.co.z, v.co.y)); c = Vector((d.x * r * sq[0], d.y * r * sq[1], d.z * r * sq[2])); v.co = f(d, c) if f else c
    emit(bm, mat, J, p)
def limb(a, b, ra, rb, mat, J, n=20, bulge=.12):
    tube([Vector(a).lerp(Vector(b), k / 14) for k in range(15)], lambda t: max(.002, (ra + (rb - ra) * t) * (1 + bulge * math.sin(math.pi * t)) * min(1, math.sqrt(max(0, 1 - (1 - min(1, t / .16)) ** 2)) + .02) * min(1, math.sqrt(max(0, 1 - (1 - min(1, (1 - t) / .16)) ** 2)) + .02)), mat, n, kind=J, smooth=2)
def stitch(line, J, w=.012, n=6, t=.0016):
    """cross stitches along a surface line"""
    tube(line, .0016, 'seam', 5, kind=J, smooth=3)
    for k in range(n):
        f = (k + .5) / n * (len(line) - 1); i = int(f); a, b = Vector(line[i]), Vector(line[i + 1]); p = a.lerp(b, f - i); d = (b - a).normalized(); o = Vector((-d.y, d.x, 0)); 
        if o.length < .1: o = Vector((1, 0, 0))
        o.normalize(); tube([p - o * w / 2, p + o * w / 2 + d * .002], t, 'seam', 5, kind=J, smooth=0)

# ---------------------------------------------------------------- head: a sculpted sphere
HC = Vector((0, 1.215, 0)); HR = .205
def g(d, x, y, s, sy=None): return math.exp(-((d.x - x) ** 2 / (2 * s * s) + (d.y - y) ** 2 / (2 * (sy or s) ** 2)))
def skull(d):
    r = HR * (1 + .05 * max(0, d.y)); w = 1 - .20 * max(0, -d.y - .15) ** 1.1 - .03 * abs(d.y)   # narrows to the chin
    c = Vector((d.x * r * .98 * w, d.y * r * (1.06 if d.y < 0 else 1.04), d.z * r * .97 * (1 - .1 * max(0, -d.y))))
    if d.z > 0:
        k = min(1, d.z * 2.2); h = 0
        for s in (-1, 1):
            q = Vector((d.x * s, d.y, d.z)); t = q.x * .92 + q.y * .38                                   # turned towards the scowl
            h += .021 * math.exp(-((q.y - (.10 + .42 * q.x)) ** 2 / .0065 + (q.x - .36) ** 2 / .055))    # brow ridge, low in the middle
            h -= .026 * math.exp(-((q.y - (-.07 + .25 * q.x)) ** 2 / .013 + (q.x - .37) ** 2 / .036))    # eye socket
            h += .022 * g(q, .50, -.40, .17, .15)                                                       # cheek
            h -= .006 * math.exp(-((q.y - .30) ** 2 / .05 + (q.x - .06) ** 2 / .0016))                   # frown lines
        h += .012 * g(d, 0, -.17, .10, .09) + .016 * g(d, 0, -.86, .22, .14)                              # nose hint, chin
        m = -.50 + .55 * d.x * d.x + .10 * d.x; h -= .015 * math.exp(-((d.y - m) ** 2) / .0035) * (1 if abs(d.x) < .52 else math.exp(-((abs(d.x) - .52) ** 2) / .004))
        c += d * h * k
    return c
def on(x, y, up=.001):
    """point on the face for a direction with the given x and y"""
    d = Vector((x, y, math.sqrt(max(.0, 1 - x * x - y * y)))); return HC + skull(d) + d * up
def head():
    ball(tuple(HC), 1, 'cloth', 'head', n=128, f=lambda d, c: skull(d.normalized()))
    for s in (-1, 1):
        # eye: dark almond with a glowing iris and slit; heavy brow above
        def lid(u, v, s=s, up=.004, a=.185, b=.085):
            x = (u - .5) * 2; y = (v - .5) * 2 * (1 - x * x) ** .8; X = .375 + x * a; Y = -.045 + .30 * x * a * 2.0 + y * b * (.62 if y > 0 else .95); return on(s * X, Y, up + .012 * (1 - x * x) * (1 - y * y * .6))
        sheet(lambda u, v: lid(u, v, up=.0015, a=.23, b=.125), 22, 10, 'dark', 'head')
        sheet(lambda u, v: lid(.5 + (u - .5) * .82, .5 + (v - .5) * .74, up=.0045), 18, 8, 'eye', 'head')
        p = on(s * .36, -.05, .0195); tube([p + Vector((0, y, -abs(y) * .1)) for y in (-.0085, 0, .0085)], lambda t: .0012 + .0042 * math.sin(math.pi * t), 'dark', 8, kind='head', smooth=3)
        tube([on(s * x, y, .004) for x, y in ((.13, .02), (.24, .085), (.38, .19), (.54, .30), (.66, .33))], lambda t: .004 + .0125 * math.sin(math.pi * min(1, t * .8 + .12)), 'dark', 10, kind='head', smooth=5)
        tube([on(s * x, y, .002) for x, y in ((.20, -.15), (.36, -.175), (.54, -.10))], .0022, 'seam', 6, kind='head')
        for x, y in ((.62, -.04), (.66, .02), (.60, -.10)): tube([on(s * x, y), on(s * (x + .07), y + .02)], .0014, 'seam', 5, kind='head', smooth=0)
        # headphones
        ear = Vector((s * .2, 1.2, -.005))
        for r, h, x, m in ((.068, .03, .0, 'dark'), (.062, .02, .022, 'metal'), (.045, .012, .036, 'dark')): cyl(r, h, tuple(ear + Vector((s * x, 0, 0))), m, 36, (0, 0, math.pi / 2), .006, kind='head')
        torus(.041, .0045, tuple(ear + Vector((s * .043, 0, 0))), 'ring', 36, 8, (0, math.pi / 2, 0), kind='head'); torus(.07, .007, tuple(ear + Vector((s * .012, 0, 0))), 'metal', 36, 8, (0, math.pi / 2, 0), kind='head')
        for k in range(3): cable = [ear + Vector((s * .01, -.06, -.02 - .012 * k)), ear + Vector((s * .03, -.14, -.05 - .01 * k)), Vector((s * (.13 - .02 * k), .99, -.1)), Vector((s * .08, .93, -.1))]; tube(cable, .0055, 'cord', 7, kind='head')
    # smile, running up into the cheeks, with a stitched corner
    M = lambda x: -.50 + .55 * x * x + .10 * x
    tube([on(x, M(x), .0005) for x in [-.56 + k * .1 for k in range(12)]], lambda t: .0022 + .0055 * math.sin(math.pi * t) ** .7, 'dark', 10, kind='head', smooth=4)
    tube([on(x, M(x) + .012, .0035) for x in [-.26 + k * .08 for k in range(9)]], lambda t: .0005 + .0026 * math.sin(math.pi * t), 'plug', 6, kind='head', smooth=3)
    for x in (-.56, -.49, -.42, -.35): tube([on(x, M(x) - .05, .002), on(x + .02, M(x) + .055, .002)], .0018, 'seam', 5, kind='head', smooth=0)
    # seams of the sack cloth and crosses
    tube([on(0, y, .0002) for y in (.18, .35, .5, .65, .8, .92, .985)], .0018, 'seam', 6, kind='head')
    for s in (-1, 1): tube([on(s * x, y, .0002) for x, y in ((.74, .3), (.68, .48), (.52, .7), (.3, .88))], .0016, 'seam', 6, kind='head')
    for x, y, q in ((-.30, .52, .075), (.34, .44, .06), (.52, -.52, .055), (.60, .16, .04)): tube([on(x - q, y - q), on(x + q, y + q)], .0026, 'seam', 6, kind='head', smooth=0); tube([on(x - q, y + q), on(x + q * .8, y - q)], .0026, 'seam', 6, kind='head', smooth=0)
    # hair: network leads with plugs, some with a yellow marker
    for k in range(34):
        a = k * 2.399; q = .62 * math.sqrt((k + .5) / 34); d = Vector((q * math.cos(a), 1, q * math.sin(a) * .8 - .12)).normalized(); p = HC + skull(d); L = R.uniform(.17, .31) * (1.12 - .35 * q)
        lean = Vector((d.x * 1.15 + R.uniform(-.12, .12), 1, d.z * .7 + R.uniform(-.15, .1))).normalized(); e = p + lean * L + Vector((d.x * .05, -.05 * q, 0)); m = p.lerp(e, .5) + Vector((R.uniform(-.018, .018), .02, R.uniform(-.015, .015)))
        t = R.uniform(.0062, .0085); tube([p - d * .01, p.lerp(m, .5) + d * .004, m, m.lerp(e, .55) + Vector((0, .004, 0)), e], t, 'cord', 8, kind='head', smooth=5)
        dirn = (e - m).normalized(); side = dirn.cross(Vector((0, 0, 1))).normalized(); up = side.cross(dirn); F = Matrix((side, dirn, up)).transposed().to_4x4(); F.translation = e
        kit._stack.append(F); box(.021, .034, .015, (0, .014, 0), 'plug', .002, kind='head'); box(.016, .02, .011, (0, -.008, 0), 'cord', .002, kind='head'); box(.007, .024, .004, (0, .012, .0095), 'plug', .001, (-.18, 0, 0), kind='head'); [box(.0012, .01, .001, (-.007 + i * .002, .027, -.0078), 'gold', 0, kind='head') for i in range(8)]; kit._stack.pop()
        if k % 3 == 1: a_, b_ = p.lerp(m, .35), m.lerp(e, .1); tube([a_, (a_ + b_) / 2 + (m - p.lerp(e, .5)) * .4, b_], t * 1.75, 'tag', 12, kind='head', smooth=4)
def body():
    limb((0, .94, 0), (0, 1.05, 0), .07, .06, 'dark', 'body')
    sheetring(.165, .135, .985, .022, 'cloth')                                                         # padded collar
    # chest and the stacked plates below it
    B = dict(kind='body')
    slab(.40, .20, .24, (0, .855, 0), .06); slab(.17, .10, .27, (0, .70, 0), .03); slab(.15, .10, .26, (0, .585, 0), .03)
    for y, w, d in ((.745, .37, .23), (.70, .33, .21), (.655, .35, .22), (.61, .32, .205), (.565, .34, .215), (.525, .30, .20)): slab(w, .024, d, (0, y, 0), .012)
    box(.24, .24, .13, (0, .64, 0), 'dark', .02, kind='body')
    for s in (-1, 1):
        cyl(.012, .25, (s * .135, .64, .04), 'metal', 12, kind='body'); cyl(.012, .25, (s * .135, .64, -.05), 'metal', 12, kind='body')
        # shoulder pad and steel joint
        kit._stack.append(Matrix.Translation((s * .25, .965, 0)) @ Matrix.Rotation(-s * .16, 4, 'Z')); pad(.115, .02, .105); kit._stack.pop()
        ball((s * .232, .885, 0), .052, 'metal', 'body', n=28)
        ball((s * .1, .40, 0), .112, 'cloth', 'body', (.95, .95, 1.0), 40); ball((s * .108, .245, .012), .098, 'cloth', 'body', (1, .85, 1.02), 36); ball((s * .112, .10, .03), .108, 'cloth', 'body', (.98, .86, 1.18), 36); ball((s * .112, .02, .03), .1, 'dark', 'body', (1, .2, 1.15), 28)
        torus(.074, .007, (s * .104, .318, .008), 'seam', 30, 6, (math.pi / 2, 0, 0), kind='body'); torus(.078, .007, (s * .11, .172, .02), 'seam', 30, 6, (math.pi / 2, 0, 0), kind='body')
        stitch([(s * .15, .45, .098), (s * .158, .40, .1), (s * .152, .35, .092)], 'body', n=4)
    slab(.27, .075, .21, (0, .478, 0), .03)
    for y in (.925, .885, .848): tube([(-.085, y, .108), (-.075, y + .003, .137), (-.02, y + .003, .143), (-.005, y, .115)], lambda t: .0055 + .0055 * math.sin(math.pi * t), 'metal', 10, kind='body')
    tube([(.0, .955, .118), (.005, .87, .1335), (.0, .79, .128)], .0017, 'seam', 6, kind='body'); stitch([(.09, .93, .113), (.12, .88, .12), (.135, .83, .11)], 'body', n=5)
    box(.075, .05, .008, (.105, .70, .118), 'dark', .003, kind='body'); [box(.012, .006, .003, (.082 + k * .016, .71, .1235), 'ring', .001, kind='body') for k in range(3)]
    chain([(-.135, .985, .075), (-.13, .9, .137), (-.1, .8, .155), (0, .705, .162), (.1, .8, .155), (.13, .9, .137), (.135, .985, .075)], .0115)
    chain([(-.155, .975, .05), (-.175, .85, .135), (-.15, .66, .15), (0, .50, .165), (.15, .66, .15), (.175, .85, .135), (.155, .975, .05)], .0135)
    # medallion with the initials
    torus(.012, .004, (0, .483, .172), 'gold', 16, 6, (0, math.pi / 2, 0), kind='body'); cyl(.05, .012, (0, .425, .176), 'gold', 44, (math.pi / 2, 0, 0), .003, kind='body'); torus(.043, .0035, (0, .425, .183), 'gold', 44, 6, kind='body')
    for pts in ([(-.006, .44), (-.02, .444), (-.03, .428), (-.024, .41), (-.008, .41), (-.008, .424), (-.016, .424)], [(.006, .444), (.006, .408)], [(.026, .444), (.026, .408)], [(.006, .426), (.026, .426)]): tube([(x, y, .1835) for x, y in pts], .0028, 'dark', 6, kind='body', smooth=0)
def slab(w, h, d, p, b): 
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co.x *= w; v.co.y *= h; v.co.z *= d
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > h * .5], offset=min(w, d) * .3, segments=6, affect='EDGES', profile=.5); bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6 and len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < .3], offset=min(b, h * .45), segments=4, affect='EDGES', profile=.5)
    emit(bm, 'cloth', 'body', p)
def pad(a, t, b): ball((0, 0, 0), 1, 'cloth', 'body', n=36, f=lambda d, c: Vector((d.x * a, math.copysign(abs(d.y) ** .55, d.y) * t - .16 * d.x * d.x * a, d.z * b))); torus_flat(a * 1.0, b * 1.0, .0025)
def torus_flat(a, b, t): tube([(a * math.cos(k / 36 * math.tau), -.16 * a * math.cos(k / 36 * math.tau) ** 2, b * math.sin(k / 36 * math.tau)) for k in range(36)], t, 'seam', 6, True, 'body', smooth=0)
def sheetring(a, b, y, t, mat):
    P = [(a * math.cos(k / 40 * math.tau), y + .012 * math.sin(k / 40 * math.tau) * -1, b * math.sin(k / 40 * math.tau)) for k in range(40)]; tube(P, t, mat, 14, True, 'body', smooth=0); ball((0, y - .005, 0), 1, mat, 'body', (a, .03, b), 32); tube([(p[0] * 1.13, p[1], p[2] * 1.15) for p in P], .0018, 'seam', 6, True, 'body', smooth=0)
def chain(pts, s):
    P = [Vector(p) for p in pts]; E = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; Q = []
    for i in range(1, len(E) - 2):
        a, b, c, d = E[i - 1:i + 3]
        for k in range(60): u = k / 60; Q.append(.5 * ((2 * b) + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    run = 0; n = 0; last = Q[0]
    for i in range(1, len(Q)):
        run += (Q[i] - Q[i - 1]).length
        if run < n * s * 1.32: continue
        T = (Q[min(i + 1, len(Q) - 1)] - Q[i - 1]).normalized(); N = Vector((0, 0, 1)); N = (N - T * N.dot(T)).normalized(); Bi = T.cross(N); an = .5 if n % 2 else -.5; U = Bi * math.cos(an) + N * math.sin(an)
        tube([Q[i] + T * math.cos(k / 12 * math.tau) * s + U * math.sin(k / 12 * math.tau) * s * .72 for k in range(12)], s * .27, 'gold', 6, True, 'body', smooth=0); n += 1
def arm(s):
    A, F = ('armL', 'foreL') if s > 0 else ('armR', 'foreR')
    limb((s * .238, .875, 0), (s * .268, .70, .008), .05, .053, 'cloth', A); torus(.043, .008, (s * .243, .842, .001), 'metal', 28, 8, (math.pi / 2, 0, -s * .16), kind=A)
    stitch([(s * .296, .80, .03), (s * .305, .765, .036), (s * .307, .73, .036)], A, n=4)
    ball((s * .27, .685, .01), .047, 'metal', A, n=26); cyl(.034, .11, (s * .27, .685, .01), 'cloth', 28, (0, 0, math.pi / 2), .006, kind=A); torus(.022, .003, (s * .327, .685, .01), 'dark', 24, 6, (0, math.pi / 2, 0), kind=A)
    # forearm hangs down from the elbow; cuff, mitt, fingers
    limb((s * .27, .675, .012), (s * .275, .49, .02), .05, .058, 'cloth', F); stitch([(s * .29, .63, .068), (s * .295, .59, .073), (s * .296, .55, .076)], F, n=4)
    for y in (.503, .474): torus(.07, .0145, (s * .275, y, .02), 'metal', 44, 12, (math.pi / 2, 0, 0), kind=F)
    torus(.079, .004, (s * .275, .4885, .02), 'dark', 44, 6, (math.pi / 2, 0, 0), kind=F); box(.035, .05, .03, (s * .355, .488, .02), 'metal', .005, kind=F); cyl(.006, .032, (s * .362, .488, .02), 'dark', 12, (math.pi / 2, 0, 0), kind=F)
    ball((s * .275, .415, .022), .05, 'cloth', F, (.8, 1.05, 1), 30)
    for k in range(4):   # curled fingers; the index finger of the right hand points
        z = .058 - k * .026; x = s * .275
        if s < 0 and k == 0: limb((x, .385, z), (x, .325, z + .004), .0145, .014, 'cloth', F, 12, 0); limb((x, .328, z + .004), (x, .272, z + .006), .0135, .0125, 'cloth', F, 12, 0); torus(.0135, .002, (x, .327, z + .004), 'seam', 14, 5, (math.pi / 2, 0, 0), kind=F)
        else: limb((x + s * .012, .392, z), (x + s * .004, .352, z), .0145, .0145, 'cloth', F, 12, 0); limb((x + s * .004, .354, z), (x - s * .036, .362, z), .014, .013, 'cloth', F, 12, 0)
    limb((x - s * .02, .425, .055), (x - s * .045, .378, .05), .0155, .013, 'cloth', F, 12, 0)
def build(): head(); body(); arm(1); arm(-1)
build()
TO = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
mats = {}
for n, c in MAT.items():
    m = mats[n] = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = .35 if n in ('metal', 'gold', 'plug') else .8
    if n in ('metal', 'gold'): b.inputs['Metallic'].default_value = .7 if mode == 'preview' else 0
    if n in ('eye', 'ring'): b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = 4
JO = {}
for j, (parent, p) in JOINT.items():
    e = JO[j] = bpy.data.objects.new(j, None); S.collection.objects.link(e); q = Vector(p) - (Vector(JOINT[parent][1]) if parent else Vector()); e.location = TO @ q
    if parent: e.parent = JO[parent]
parts = {}
for (j, mat), (V, F, U) in kit.BUCKET.items():
    me = bpy.data.meshes.new(f'{j}_{mat}'); piv = Vector(JOINT[j][1]); me.from_pydata([tuple(TO @ (Vector(v) - piv)) for v in V], [], F); me.materials.append(mats[mat]); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.set_sharp_from_angle(angle=math.radians(50)); me.update()
    o = bpy.data.objects.new(me.name, me); S.collection.objects.link(o); o.parent = JO[j]; parts.setdefault(j, []).append(o)
print('triangles', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for v in parts.values() for o in v))
def light(p, e, c, size): d = bpy.data.lights.new('l', 'AREA'); d.energy = e; d.color = c; d.size = size; o = bpy.data.objects.new('l', d); o.location = TO @ Vector(p); o.rotation_euler = (o.location - TO @ Vector((0, .85, 0))).to_track_quat('Z', 'Y').to_euler(); S.collection.objects.link(o)
light((-1.3, 1.5, .5), 26, (1, .16, .62), .5); light((1.3, 1.5, .4), 30, (.10, .62, 1), .5); light((.2, 1.9, 1.8), 34, (.62, .76, 1), .8); light((0, .1, .9), 6, (.2, .8, 1), .5)
S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True; S.world.node_tree.nodes['Background'].inputs[0].default_value = (.03, .035, .05, 1)
S.render.engine = 'CYCLES'; K = S.cycles; K.max_bounces = 3; K.samples = 32
if mode == 'preview':
    JO['armR'].rotation_euler = (.35, .1, .2); JO['foreR'].rotation_euler = (1.7, 0, 0)
    a, b, w = dict(front=((.25, 1.0, 3.0), (0, .78, 0), .62), face=((-.12, 1.2, 1.3), (0, 1.24, 0), .60), side=((1.9, 1.2, 1.6), (0, .9, 0), .7))[sys.argv[3] if len(sys.argv) > 3 else 'front']
    cd = bpy.data.cameras.new('c'); cd.lens_unit = 'FOV'; cd.angle = w; co = bpy.data.objects.new('c', cd); S.collection.objects.link(co); co.location = TO @ Vector(a); co.rotation_euler = (co.location - TO @ Vector(b)).to_track_quat('Z', 'Y').to_euler(); S.camera = co
    S.render.resolution_x = S.render.resolution_y = 760; K.use_denoising = True; S.render.filepath = out; bpy.ops.render.render(write_still=True); sys.exit()
os.makedirs(out, exist_ok=True); K.samples = 160
for j, obs in parts.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = 'm_' + j
    ca = o.data.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = ca
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'}, target='VERTEX_COLORS'); n = len(o.data.vertices); a = np.empty(n * 4, 'f4'); ca = o.data.color_attributes['bake']; ca.data.foreach_get('color', a); a = a.reshape(-1, 4)
    glow = np.zeros(n, bool)
    for p in o.data.polygons:
        if o.data.materials[p.material_index].name in ('eye', 'ring'): glow[list(p.vertices)] = True
    a[:, :3] = np.sqrt(np.clip(a[:, :3], 0, 1)); a[glow, :3] = 1; a[:, 3] = 1; ca.data.foreach_set('color', a.ravel()); print(j, n, a[:, :3].mean(0))
    o.data.materials.clear(); m = mats['cloth']; o.data.materials.append(m)
for o in list(bpy.data.objects):
    if o.type == 'LIGHT': bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=f'{out}/robot.glb', export_format='GLB', export_yup=True, export_image_format='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False, export_lights=False, export_cameras=False, export_apply=False)

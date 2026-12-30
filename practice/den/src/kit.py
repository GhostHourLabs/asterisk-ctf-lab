"""Small modelling kit: primitives are collected per material, in the web page's axes (x right, y up, z towards the viewer)."""
import bpy, bmesh, math, random
from mathutils import Matrix, Vector, Euler
R = random.Random(5)
BUCKET = {}            # (kind, material) -> [verts, faces, uvs]; kind: lm = lightmap, vx = light per vertex, bake = only lights the bake
_stack = [Matrix()]
class at:
    """with at((x,y,z), ry): nested local frame"""
    def __init__(s, p=(0, 0, 0), ry=0, rx=0, rz=0, k=1): s.m = Matrix.Translation(p) @ Euler((rx, ry, rz), 'YXZ').to_matrix().to_4x4() @ Matrix.Scale(k, 4)
    def __enter__(s): _stack.append(_stack[-1] @ s.m)
    def __exit__(s, *a): _stack.pop()
def here(p=(0, 0, 0)): return _stack[-1] @ Vector(p)

def emit(bm, mat, kind='vx', p=(0, 0, 0), r=(0, 0, 0), uv=None):
    loc = Matrix.Translation(p) @ Euler(r, 'YXZ').to_matrix().to_4x4(); w = _stack[-1] @ loc
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.index_update(); bm.normal_update()
    V, F, U = BUCKET.setdefault((kind, mat), ([], [], [])); o = len(V)
    L = [loc @ v.co for v in bm.verts]; V.extend(tuple(w @ v.co) for v in bm.verts)
    for f in bm.faces:
        F.append([o + v.index for v in f.verts]); n = loc.to_3x3() @ f.normal; a = [abs(c) for c in n]; k = a.index(max(a))
        for v in f.verts:
            c = L[v.index]; U.append(uv(v.co) if uv else ((c.z, c.y) if k == 0 else (c.x, c.z) if k == 1 else (c.x, c.y)))
    bm.free()

def box(w, h, d, p, mat, b=.004, r=(0, 0, 0), kind='vx', seg=2, cut=0, taper=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= w; v.co.y *= h; v.co.z *= d
        if taper and v.co.y > 0: v.co.x *= taper[0]; v.co.z *= taper[1]
    b = min(b, min(w, h, d) * .48); seg = 1 if min(w, h, d) < .013 or b < .0025 else seg
    if b > .0004: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, affect='EDGES', profile=.5)
    if cut:   # extra points so light stored per vertex can vary over big faces
        for ax, s in enumerate((w, h, d)):
            n = int(s / cut)
            for i in range(1, n + 1):
                co = Vector(); co[ax] = -s / 2 + s * i / (n + 1); no = Vector(); no[ax] = 1
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    emit(bm, mat, kind, p, r)
def lathe(prof, p, mat, n=24, r=(0, 0, 0), kind='vx'):
    """prof: [(radius, height)...] turned round the y axis"""
    bm = bmesh.new(); rings = []
    for (q, y) in prof:
        rings.append([bm.verts.new((0, y, 0))] if q < 1e-6 else [bm.verts.new((q * math.cos(i * math.tau / n), y, q * math.sin(i * math.tau / n))) for i in range(n)])
    for a, c in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(c) == 1: continue
            if len(a) == 1: bm.faces.new((a[0], c[i], c[j]))
            elif len(c) == 1: bm.faces.new((a[i], a[j], c[0]))
            else: bm.faces.new((a[i], a[j], c[j], c[i]))
    emit(bm, mat, kind, p, r)
def cyl(q, h, p, mat, n=20, r=(0, 0, 0), b=.002, q2=None, kind='vx', cut=0):
    q2 = q if q2 is None else q2; b = min(b, q * .4, q2 * .4, h * .4); m = max(0, int(h / cut)) if cut else 0
    mid = [(q + (q2 - q) * i / (m + 1), -h / 2 + h * i / (m + 1)) for i in range(1, m + 1)]
    lathe([(0, -h / 2), (q - b, -h / 2), (q, -h / 2 + b)] + mid + [(q2, h / 2 - b), (q2 - b, h / 2), (0, h / 2)], p, mat, n, r, kind)
def torus(q, t, p, mat, n=32, m=10, r=(0, 0, 0), arc=1.0, kind='vx'):
    pts = [(q * math.cos(i / n * math.tau * arc), q * math.sin(i / n * math.tau * arc), 0) for i in range(n + (arc < 1))]
    with at(p, r[1], r[0], r[2]): tube(pts, t, mat, m, arc >= 1, kind, smooth=0)
def tube(pts, t, mat, m=8, closed=False, kind='vx', smooth=6, cap=True):
    P = [Vector(p) for p in pts]
    if smooth and len(P) > 2:   # Catmull-Rom
        Q = []; E = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
        for i in range(1, len(E) - 2):
            a, b, c, d = E[i - 1:i + 3]
            for s in range(smooth):
                u = s / smooth; Q.append(.5 * ((2 * b) + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
        P = Q + [P[-1]]
    bm = bmesh.new(); N = len(P); rings = []; nrm = None; run = 0; L = []
    for i, c in enumerate(P):
        T = ((P[(i + 1) % N] - P[i - 1]) if closed else (P[min(i + 1, N - 1)] - P[max(i - 1, 0)])).normalized()
        if nrm is None: nrm = T.orthogonal().normalized()
        nrm = (nrm - T * nrm.dot(T)).normalized(); bi = T.cross(nrm); q = t(i / max(1, N - 1)) if callable(t) else t
        rings.append([bm.verts.new(c + (nrm * math.cos(k * math.tau / m) + bi * math.sin(k * math.tau / m)) * q) for k in range(m)])
    for i in range(N if closed else N - 1):
        a, c = rings[i], rings[(i + 1) % N]
        for k in range(m): bm.faces.new((a[k], a[(k + 1) % m], c[(k + 1) % m], c[k]))
    if not closed and cap: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    emit(bm, mat, kind)
def sheet(f, nu, nv, mat, kind='vx', thick=0, uv=1.0):
    """surface from f(u,v) with u,v in 0..1, optionally given thickness"""
    bm = bmesh.new(); G = [[bm.verts.new(f(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv): bm.faces.new((G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]))
    if thick: bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    emit(bm, mat, kind)
def cushion(w, h, d, p, mat, r=(0, 0, 0), bend=None, puff=.3, n=14):
    """upholstered block: a rounded box whose faces bulge"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=n, use_grid_fill=True)
    e = .22
    for v in bm.verts:
        x, y, z = v.co; S = [x, y, z]; dims = (w / 2, h / 2, d / 2); rad = min(dims) * .95; q = Vector([max(-dims[i] + rad, min(dims[i] - rad, S[i] * dims[i])) for i in range(3)])
        o = Vector([S[i] * dims[i] for i in range(3)]) - q; o = o.normalized() * rad if o.length > 1e-6 else o
        c = q + o; edge = (1 - abs(c[0] / dims[0]) ** 2.5) * (1 - abs(c[2 if h < d else 1] / dims[2 if h < d else 1]) ** 2.5)
        k = 1 if h < d else 2; c[k] *= 1 - puff * .6 + puff * max(0, edge)
        v.co = bend(c) if bend else c
    emit(bm, mat, 'vx', p, r)
def plane(w, h, p, mat, r=(0, 0, 0), kind='lm', cut=0):
    n = max(1, int(w / cut)) if cut else 1; m = max(1, int(h / cut)) if cut else 1
    bm = bmesh.new(); G = [[bm.verts.new((-w / 2 + w * i / n, -h / 2 + h * j / m, 0)) for j in range(m + 1)] for i in range(n + 1)]
    for i in range(n):
        for j in range(m): bm.faces.new((G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]))
    loc = Matrix.Translation(p) @ Euler(r, 'YXZ').to_matrix().to_4x4(); w_ = _stack[-1] @ loc
    V, F, U = BUCKET.setdefault((kind, mat), ([], [], [])); o = len(V); bm.verts.index_update(); V.extend(tuple(w_ @ v.co) for v in bm.verts)
    for f in bm.faces:
        F.append([o + v.index for v in f.verts]); U.extend((v.co.x, v.co.y) for v in f.verts)
    bm.free()

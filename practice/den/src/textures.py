"""Tileable surface textures for the den, generated from noise (no third-party images).
Usage: python textures.py OUTDIR      needs numpy + pillow"""
import sys, os, numpy as np
from PIL import Image
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)

def noise(n, beta, lo=1, hi=1e9, sx=1, sy=1):
    f = np.fft.fftfreq(n) * n; fx, fy = np.meshgrid(f * sx, f * sy); r = np.hypot(fx, fy); r[0, 0] = 1
    a = np.where((r >= lo) & (r <= hi), r ** -beta, 0); a[0, 0] = 0
    v = np.real(np.fft.ifft2(np.fft.fft2(rng.normal(size=(n, n))) * a)); return v / (v.std() + 1e-9)
def blur(a, s):
    n = a.shape[0]; f = np.fft.fftfreq(n); fx, fy = np.meshgrid(f, f)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (fx ** 2 + fy ** 2))))
def sm(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def save(name, rgb, h, k, q=82):
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype('uint8')).save(f'{OUT}/{name}.webp', quality=q, method=6)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    nn = np.stack([-dx, dy, np.ones_like(h)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    im = Image.fromarray(((nn * .5 + .5) * 255).astype('uint8')); im = im.resize((1024, 1024), Image.LANCZOS) if im.width > 1024 else im; im.save(f'{OUT}/{name}_n.webp', quality=66, method=6)
col = lambda *c: np.array(c)[None, None, :]
mix = lambda a, b, t: a + (b - a) * t[..., None]

def brick(n=1536, nx=8, ny=24):
    y, x = np.mgrid[0:n, 0:n] / n; wob = noise(n, 1.6, 2, 60) * .0016; row = np.floor((y + wob) * ny) % ny
    fx = ((x + noise(n, 1.6, 2, 60) * .0012) * nx + .5 * (row % 2)) % nx; c = np.floor(fx).astype(int); fy = ((y + wob) * ny) % 1; fx = fx % 1
    edge = np.minimum(np.minimum(fx, 1 - fx) * 225, np.minimum(fy, 1 - fy) * 75) - 5.2 + noise(n, 1.1, 20, 300) * .9
    m = sm(edge, 0, 2.6); r = row.astype(int); t = rng.random((ny, nx)); tint = t[r, c]; tilt = rng.normal(size=(ny, nx))[r, c]
    g = noise(n, 1.0, 4, 500); fine = noise(n, .5, 60, 700)
    b = mix(np.broadcast_to(col(.30, .135, .10), (n, n, 3)), col(.44, .235, .17), tint); b = mix(b, col(.16, .10, .10), sm(rng.random((ny, nx))[r, c], .82, .9) * .8)
    b = b * (1 + .13 * g + .07 * fine)[..., None]
    paint = sm(noise(n, 1.9, 1, 40) + .3 * g, .75, 1.15) * m; b = mix(b, col(.47, .45, .43), paint * .55)   # traces of old paint
    mort = col(.36, .34, .32) * (1 + .12 * fine + .1 * g)[..., None]
    save('brick', mix(mort, b, m) * (1 - .12 * sm(noise(n, 2, 1, 12), .2, 2))[..., None], m * 3.2 + g * .28 * m + fine * .2 + tilt * .25 * m, 1.1)

def concrete(n=1024):
    g = noise(n, 1.7, 1, 200); f = noise(n, .7, 40, 500); p = noise(n, 1.2, 25, 120)
    v = .40 + .045 * g + .02 * f; pits = sm(p, 2.1, 2.7); v -= .12 * pits
    for _ in range(70):
        x, y, a, l = rng.random() * n, rng.random() * n, rng.random() * 6.28, rng.integers(20, 240); s = np.arange(l)
        v[(y + s * np.sin(a)).astype(int) % n, (x + s * np.cos(a)).astype(int) % n] += rng.uniform(-.05, .07)
    save('concrete', np.stack([v, v * .985, v * .96], -1), f * .12 - pits * 1.5 + g * .1, .9)

def plaster(n=1024):
    g = noise(n, 1.8, 1, 200); f = noise(n, .9, 20, 400); v = .47 + .03 * g + .015 * f
    crack = np.exp(-np.abs(noise(n, 1.8, 3, 60)) * 90) * sm(noise(n, 2, 1, 6), .4, 1.2); v = v * (1 - .4 * crack)
    save('plaster', np.stack([v, v * .99, v * .97], -1), f * .5 + g * .3 - crack * 2, .7)

def wood(n=1024, planks=8):
    y, x = np.mgrid[0:n, 0:n] / n; p = np.floor(y * planks).astype(int); fy = (y * planks) % 1
    ring = noise(n, 1.5, 1, 400, sx=9); fib = noise(n, .6, 30, 512, sx=26); big = noise(n, 2, 1, 30, sx=4); t = rng.random(planks)[p]
    s = .5 + .5 * np.sin((fy * 7 + t * 20 + ring * .42) * 6.28 * .9)
    c = mix(np.broadcast_to(col(.34, .195, .105), (n, n, 3)), col(.52, .335, .20), s * .55 + t * .4) * (1 + .055 * fib + .05 * big)[..., None]
    gap = 1 - sm(np.minimum(fy, 1 - fy) * n / planks, .6, 2.2); c = c * (1 - .65 * gap)[..., None]
    save('wood', c, -gap * 1.6 + fib * .16 + s * .15, .8)

def fabric(n=512, k=64):
    y, x = np.mgrid[0:n, 0:n] / n; a = np.abs(np.sin(x * k * np.pi)); b = np.abs(np.sin(y * k * np.pi)); ch = (np.floor(x * k) + np.floor(y * k)) % 2
    h = np.where(ch > 0, a ** .6, b ** .6); v = .42 + .28 * h + .05 * noise(n, 1, 4, 200); save('fabric', np.stack([v] * 3, -1), h * 1.5, .9)

def leather(n=512):
    d = np.full((n, n), 9.); e = d.copy(); y, x = np.mgrid[0:n, 0:n] / n
    for px, py in rng.random((900, 2)):
        q = np.hypot((x - px + .5) % 1 - .5, (y - py + .5) % 1 - .5); e = np.where(q < d, d, np.minimum(e, q)); d = np.minimum(d, q)
    h = sm(e - d, 0, .013); v = .8 + .15 * h + .03 * noise(n, 1.5, 1, 60); save('leather', np.stack([v] * 3, -1), h * 1.5, .7)

def grain(n=512):   # moulded plastic and powder coat; the colour channel carries smudges
    f = blur(noise(n, .2, 40, 256), 1); s = noise(n, 1.8, 1, 90); v = .9 + .05 * s; save('grain', np.stack([v] * 3, -1), f * .8, .35, 78)
for fn in (brick, concrete, plaster, wood, fabric, leather, grain): fn()

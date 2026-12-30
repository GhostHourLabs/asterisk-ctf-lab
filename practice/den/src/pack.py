"""Turns the baked light into small images.  python pack.py BAKEDIR CITY.png TEXDIR ASSETDIR"""
import sys, os, shutil, glob, numpy as np
from PIL import Image
from pyoidn import Device, Filter, OIDN_FILTER_TYPE_RT_LIGHTMAP, OIDN_FORMAT_FLOAT3, OIDN_IMAGE_COLOR, OIDN_IMAGE_OUTPUT   # Intel Open Image Denoise
def clean(a):
    a = np.ascontiguousarray(a); b = np.zeros_like(a); d = Device(); d.commit(); f = Filter(d, OIDN_FILTER_TYPE_RT_LIGHTMAP); h, w = a.shape[:2]
    f.set_image(OIDN_IMAGE_COLOR, a, OIDN_FORMAT_FLOAT3, w, h); f.set_image(OIDN_IMAGE_OUTPUT, b, OIDN_FORMAT_FLOAT3, w, h); f.commit(); f.execute(); return b
bake, city, tex, out = sys.argv[1:]; os.makedirs(out, exist_ok=True); rng = np.random.default_rng(1)
for n, q in (('floor', 88), ('room', 88)):
    a = np.load(f'{bake}/lm_{n}.npy').astype('f4'); a = clean(a); v = np.sqrt(np.clip(a / 4, 0, 1)) * 255 + rng.uniform(-.5, .5, a.shape); Image.fromarray(np.clip(v + .5, 0, 255).astype('uint8')).save(f'{out}/light_{n}.webp', quality=q, method=6)
Image.open(city).convert('RGB').save(f'{out}/city.webp', quality=80, method=6)
for f in glob.glob(f'{tex}/*.webp'): shutil.copy(f, out)
shutil.copy(f'{bake}/den.json', out)

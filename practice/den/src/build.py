"""Builds the den and stores its light. Run with Blender's Python module:
   python build.py preview out.png [cam]     quick look
   python build.py bake OUTDIR [quality]     den.glb + lightmaps + leds.json"""
import sys, os, json, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import Matrix, Vector
import kit, model
mode, out = sys.argv[1], sys.argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
model.build()
TO = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # page axes -> Blender axes
GLOW = dict(neon_mag=(1, .07, .55, 17), neon_cyan=(.03, .72, 1, 17), neon_edge=(1, .07, .55, 5), neon_ring=(.03, .72, 1, 14), bulb=(1, .56, .25, 60), exit=(.1, 1, .35, 2.5), e_sign=(1, .10, .55, 1.6), e_city=(.32, .27, .75, 1.3), scr=(.45, .62, 1, .7), led_red=(1, .05, .03, 3))
def material(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    c, r, k = model.MAT.get(name, ((.5, .5, .5), .5, 0)); b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = k
    if name in GLOW: g = GLOW[name]; b.inputs['Emission Color'].default_value = (*g[:3], 1); b.inputs['Emission Strength'].default_value = g[3]
    return m
OBJ = {}
for (kind, mat), (V, F, U) in kit.BUCKET.items():
    me = bpy.data.meshes.new(f'{kind}_{mat}'); me.from_pydata([tuple(TO @ Vector(v)) for v in V], [], F); me.materials.append(bpy.data.materials.get(mat) or material(mat))
    uv = me.uv_layers.new(name='UV0'); uv.data.foreach_set('uv', [c for q in U for c in q]); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.set_sharp_from_angle(angle=math.radians(50 if kind == 'vx' else 30)); me.update()
    o = bpy.data.objects.new(me.name, me); S.collection.objects.link(o); OBJ[(kind, mat)] = o
    if kind != 'bake': w = o.modifiers.new('n', 'WEIGHTED_NORMAL'); w.keep_sharp = True
tris = {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in OBJ.items()}
print('triangles', sum(tris.values()), 'vertices', sum(len(o.data.vertices) for o in OBJ.values())); print(sorted(((v, k[1]) for k, v in tris.items()), reverse=True)[:14])
def light(name, kind, p, power, color, **k):
    d = bpy.data.lights.new(name, kind); d.energy = power; d.color = color; [setattr(d, a, b) for a, b in k.items()]; o = bpy.data.objects.new(name, d); o.location = TO @ Vector(p); S.collection.objects.link(o); return o
light('fill', 'AREA', (0, 2.95, .6), 22, (1, .80, .58), size=1.6)   # a dim ceiling panel over the rug
for k, p in enumerate(model.LAMPS): light(f'lamp{k}', 'POINT', p, 13, (1, .60, .29), shadow_soft_size=.02)
for s in (-1, 1): light(f'rack{s}', 'AREA', (s * 2.95, 2.3, -.72), 7, (.62, .78, 1), size=.5)   # work light in front of each rack; aimed below
for s in (-1, 1): o = bpy.data.objects[f'rack{s}']; o.rotation_euler = (o.location - TO @ Vector((s * 3.4, .9, -.72))).to_track_quat('Z', 'Y').to_euler()
S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True; S.world.node_tree.nodes['Background'].inputs[0].default_value = (.02, .02, .04, 1)
S.render.engine = 'CYCLES'; C = S.cycles; C.device = 'CPU'; C.max_bounces = 6; C.diffuse_bounces = 5; C.caustics_reflective = C.caustics_refractive = False; C.sample_clamp_indirect = 4; C.use_denoising = True
S.view_settings.view_transform = 'AgX'
if mode == 'preview':
    cams = dict(main=((0, 1.6, 2.6), (0, 1.35, -2)), left=((.9, 1.5, 1.6), (-3.2, 1.1, -.6)), desk=((.55, 1.45, -1.35), (-.15, .95, -2.7)), rack=((-1.9, 1.35, -.5), (-3.6, 1.1, -.75)), rear=((-.5, 1.6, -1.6), (-.6, 1.3, 3)), chair=((1.6, 1.3, -.7), (.6, .6, -1.9)), wires=((-1.2, .55, .3), (-2.5, .35, -3)), wires3=((.75, .5, -1.3), (-.15, .4, -3.2)), tail=((.1, 1.05, 1.95), (.38, .5, 2.75)), jobs=((1.4, 1.6, 1.2), (4, 1.65, 2.0)), n1=((-1.5, 1.35, .9), (-.5, .45, 3)), n2=((.2, 1.5, -1.2), (1.4, .95, -3)), n3=((-1.9, 1.45, -1.9), (-1.2, 1.1, -3.2)), n4=((-2.2, 1.5, 1.2), (-3.9, 1.0, .5)), w1=((-1.75, .55, -2.75), (-3.0, .4, -2.6)), w2=((.75, .55, -2.95), (-.4, .4, -2.95)), w3=((-3.1, .3, 1.35), (-3.85, .45, .5)), arcade=((-1.6, 1.5, .6), (-3.8, .9, 2.0)), coffee=((1.8, 1.5, .6), (4, .95, 2.0)), sofa=((0, 1.6, -.9), (0, .8, 3.2)))
    a, b = cams[sys.argv[3] if len(sys.argv) > 3 else 'main']; cd = bpy.data.cameras.new('c'); cd.lens_unit = 'FOV'; cd.angle = 1.45; co = bpy.data.objects.new('c', cd); S.collection.objects.link(co)
    co.location = TO @ Vector(a); co.rotation_euler = (co.location - TO @ Vector(b)).to_track_quat('Z', 'Y').to_euler(); S.camera = co
    S.render.resolution_x, S.render.resolution_y = 960, 560; C.samples = 40; S.render.filepath = out; t = time.time(); bpy.ops.render.render(write_still=True); print('render', time.time() - t)
    sys.exit()

# ---------------------------------------------------------------- bake
Q = float(sys.argv[3]) if len(sys.argv) > 3 else 1
os.makedirs(out, exist_ok=True); SCALE = 4.0
for m in bpy.data.materials:   # light arriving at the surface: treat metal as matt while baking
    m.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0
GLOWING = ('neon_mag', 'neon_cyan', 'neon_edge', 'neon_ring', 'bulb', 'exit')
def join(kind):
    obs = [o for (k, _), o in OBJ.items() if k == kind]; bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='n')
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = kind; return o
def solo(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
for n in GLOWING: OBJ[('vx', n)].name = n   # glowing parts stay separate
glow = {n: OBJ.pop(('vx', n)) for n in GLOWING}
OBJ.pop(('vx', 'led_red'), None)
fl, lm, vx = join('floor'), join('lm'), join('vx'); t = time.time()
C.samples = int(256 * Q); BK = dict(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=12, use_clear=True)
def bake_image(o, size, name):
    solo(o); me = o.data; me.uv_layers.new(name='UV1'); me.uv_layers.active = me.uv_layers['UV1']
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0025, area_weight=0, correct_aspect=True, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0022, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    im = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False)
    for s in o.material_slots:
        nt = s.material.node_tree; n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; nt.nodes.active = n
    if os.environ.get('REUSE'): return   # shapes of the large surfaces did not change: keep their light images
    bpy.ops.object.bake(**BK); a = np.empty(size * size * 4, 'f4'); im.pixels.foreach_get(a); np.save(f'{out}/{name}.npy', a.reshape(size, size, 4)[::-1, :, :3].astype('f2')); print(name, 'baked', round(time.time() - t)); 
bake_image(fl, int(1024 * min(1, Q * 2)), 'lm_floor'); bake_image(lm, int(2048 * min(1, Q * 2)), 'lm_room')
solo(vx); ca = vx.data.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT'); vx.data.color_attributes.active_color = ca; BK['target'] = 'VERTEX_COLORS'; del BK['margin']
bpy.ops.object.bake(**BK); n = len(vx.data.vertices); a = np.empty(n * 4, 'f4'); ca = vx.data.color_attributes['bake']; ca.data.foreach_get('color', a); a = a.reshape(-1, 4); print('vertices', n, 'baked', round(time.time() - t), 'mean', a[:, :3].mean(0), 'p99', np.percentile(a[:, :3], 99))
a[:, :3] = np.sqrt(np.clip(a[:, :3] / SCALE, 0, 1)); a[:, 3] = 1; ca.data.foreach_set('color', a.ravel())
for i, m in enumerate(model.MAT):
    if m in bpy.data.materials: bpy.data.materials[m].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = model.MAT[m][2]
for o in list(bpy.data.objects):
    if o not in (fl, lm, vx, *glow.values()): bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=f'{out}/raw.glb', export_format='GLB', export_yup=True, export_image_format='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False, export_lights=False, export_cameras=False, export_apply=False)
json.dump(dict(leds=[[*(round(c, 4) for c in p), k] for p, k in model.LEDS]), open(f'{out}/den.json', 'w'), separators=(',', ':')); print('done', round(time.time() - t))

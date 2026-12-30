"""Renders the night city outside the window.  python city.py OUT.png"""
import sys, math, random, bpy
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; R = random.Random(4)
def mat(name, build):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = lambda k, **p: (lambda n: ([setattr(n, a, b) for a, b in p.items()], n)[1])(t.nodes.new(k)); L = t.links.new
    col = build(N, L); cam = N('ShaderNodeCameraData'); mr = N('ShaderNodeMapRange'); mr.inputs[1].default_value = 60; mr.inputs[2].default_value = 900; L(cam.outputs['View Distance'], mr.inputs[0]); hz = N('ShaderNodeMath', operation='POWER'); hz.inputs[1].default_value = .75; L(mr.outputs[0], hz.inputs[0])
    mx = N('ShaderNodeMix', data_type='RGBA'); mx.inputs['B'].default_value = (.06, .036, .11, 1); L(hz.outputs[0], mx.inputs['Factor']); L(col, mx.inputs['A']); e = N('ShaderNodeEmission'); L(mx.outputs['Result'], e.inputs[0]); o = N('ShaderNodeOutputMaterial'); L(e.outputs[0], o.inputs[0]); return m
def facade(seed, dens, warm):
    def b(N, L):
        g = N('ShaderNodeNewGeometry'); sp = N('ShaderNodeSeparateXYZ'); L(g.outputs['Position'], sp.inputs[0]); ad = N('ShaderNodeMath', operation='ADD'); L(sp.outputs[0], ad.inputs[0]); L(sp.outputs[1], ad.inputs[1])
        def cell(src, w):
            d = N('ShaderNodeMath', operation='DIVIDE'); d.inputs[1].default_value = w; L(src, d.inputs[0]); f = N('ShaderNodeMath', operation='FLOOR'); L(d.outputs[0], f.inputs[0]); r = N('ShaderNodeMath', operation='FRACT'); L(d.outputs[0], r.inputs[0]); return f.outputs[0], r.outputs[0]
        cx, fx = cell(ad.outputs[0], 2.6 + seed % 3 * .5); cz, fz = cell(sp.outputs[2], 3.4); cv = N('ShaderNodeCombineXYZ'); L(cx, cv.inputs[0]); L(cz, cv.inputs[1]); cv.inputs[2].default_value = seed
        wn = N('ShaderNodeTexWhiteNoise'); L(cv.outputs[0], wn.inputs[0]); lit = N('ShaderNodeMath', operation='LESS_THAN'); lit.inputs[1].default_value = dens; L(wn.outputs[0], lit.inputs[0])
        def band(v, a, z): p = N('ShaderNodeMath', operation='GREATER_THAN'); p.inputs[1].default_value = a; L(v, p.inputs[0]); q = N('ShaderNodeMath', operation='LESS_THAN'); q.inputs[1].default_value = z; L(v, q.inputs[0]); m = N('ShaderNodeMath', operation='MULTIPLY'); L(p.outputs[0], m.inputs[0]); L(q.outputs[0], m.inputs[1]); return m.outputs[0]
        m1 = N('ShaderNodeMath', operation='MULTIPLY'); L(band(fx, .16, .84), m1.inputs[0]); L(band(fz, .3, .82), m1.inputs[1]); m2 = N('ShaderNodeMath', operation='MULTIPLY'); L(m1.outputs[0], m2.inputs[0]); ns = N('ShaderNodeSeparateXYZ'); L(g.outputs['True Normal'], ns.inputs[0]); wall = N('ShaderNodeMath', operation='LESS_THAN'); wall.inputs[1].default_value = .5; L(ns.outputs[2], wall.inputs[0]); lw = N('ShaderNodeMath', operation='MULTIPLY'); L(lit.outputs[0], lw.inputs[0]); L(wall.outputs[0], lw.inputs[1]); L(lw.outputs[0], m2.inputs[1])
        rmp = N('ShaderNodeValToRGB'); r = rmp.color_ramp; r.elements[0].color = (*warm, 1); r.elements[1].color = (.5, .7, 1, 1); r.elements.new(.7).color = (1, .72, .4, 1); wc = N('ShaderNodeSeparateColor'); L(wn.outputs[1], wc.inputs[0]); L(wc.outputs[1], rmp.inputs[0]); br = N('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); br.inputs['Factor'].default_value = 1; L(rmp.outputs[0], br.inputs['A']); L(wc.outputs[2], br.inputs['B'])
        mx = N('ShaderNodeMix', data_type='RGBA'); mx.inputs['A'].default_value = (.007, .007, .014, 1); L(m2.outputs[0], mx.inputs['Factor']); L(br.outputs['Result'], mx.inputs['B']); return mx.outputs['Result']
    return b
F = [mat(f'f{i}', facade(i, [.2, .33, .45, .27][i % 4], [(1, .5, .2), (1, .62, .3), (.95, .75, .5)][i % 3])) for i in range(8)]
def flat(c): 
    def b(N, L): n = N('ShaderNodeRGB'); n.outputs[0].default_value = (*c, 1); return n.outputs[0]
    return b
NE = [mat(f'n{i}', flat(c)) for i, c in enumerate([(5, .4, 2.6), (.3, 3.5, 5), (2.4, .7, 5), (5, .7, .35)])]; dark = mat('d', flat((.008, .008, .014))); red = mat('red', flat((6, .3, .2)))
def cube(p, s, m, a=0): bpy.ops.mesh.primitive_cube_add(size=1, location=p, rotation=(0, 0, a)); o = bpy.context.object; o.scale = s; o.data.materials.append(m)
for y in range(70, 900, 46):
    n = int(8 + y / 26)
    for k in range(n):
        x = (k - n / 2 + R.uniform(.1, .9)) * (34 + y * .012); 
        if abs(x) > y * 1.5: continue
        far = y / 900; h = R.uniform(22, 60) + far * R.uniform(10, 130) + (R.random() < .12) * 60 * far; w, d = R.uniform(15, 30), R.uniform(15, 28); m = R.choice(F); cube((x, y, h / 2 - 45), (w, d, h), m)
        if R.random() < .5: cube((x + R.uniform(-3, 3), y, h - 45 + 3), (w * .55, d * .55, 7), R.choice([dark, m]))
        if R.random() < .4: cube((x, y, h - 45 + 11), (.35, .35, 16), dark); cube((x, y, h - 45 + 19), (.9, .9, .9), red)
        if R.random() < .3 and y < 640:
            q = R.random(); c = R.choice(NE)
            if q < .5: cube((x - w / 2 + 2, y - d / 2 - .5, h - 45 - h * .22), (2.0, .5, h * R.uniform(.12, .25)), c)
            elif q < .8: cube((x, y - d / 2 - .4, h - 46.5), (w, .4, .7), c)
            else: cube((x, y - d / 2 - .5, h - 45 - 9), (w * .6, .5, 7), c)
w = S.world = bpy.data.worlds.new('w'); w.use_nodes = True; t = w.node_tree; g = t.nodes.new('ShaderNodeTexCoord'); s = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeValToRGB'); t.links.new(g.outputs['Generated'], s.inputs[0]); t.links.new(s.outputs[2], r.inputs[0]); t.links.new(r.outputs[0], t.nodes['Background'].inputs[0]); e = r.color_ramp.elements; e[0].position = 0; e[0].color = (.06, .04, .115, 1); e[1].position = .5; e[1].color = (.004, .005, .014, 1)
c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); S.collection.objects.link(o); o.location = (0, 0, 18); o.rotation_euler = (math.radians(91), 0, 0); S.camera = o; c.angle = math.radians(82); c.dof.use_dof = True; c.dof.focus_distance = 3000; c.dof.aperture_fstop = .035
S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.max_bounces = 0; S.cycles.use_denoising = False; S.render.resolution_x, S.render.resolution_y = 2048, 800; S.view_settings.view_transform = 'Standard'; S.render.filepath = sys.argv[1]; bpy.ops.render.render(write_still=True)

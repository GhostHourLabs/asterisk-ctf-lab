/* The living city behind the rainy window: one plane at the glass, everything beyond it is computed.
 * Buildings stand at real distances, so they shift against each other as you walk. */
import * as T from './three.min.js';

const FRAGMENT = `varying vec3 vW; uniform float time, flash, detail;
  float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float bar(float v, float a, float b, float e){ return smoothstep(a - e, a + e, v) - smoothstep(b - e, b + e, v); }
  // water on the glass: height of the film. Beads sit still and fade, larger drops run down and leave a trail
  float film(vec2 p){
    vec2 q = p * 26., c = floor(q), f = fract(q) - .5; float r = h2(c), life = fract(r * 7. + time * .035), s = 0.;
    s += smoothstep(.30, .0, length(f - (vec2(h2(c + 3.), h2(c + 9.)) - .5) * .5)) * step(.74, r) * smoothstep(0., .1, life) * smoothstep(1., .6, life) * .5;
    for (int k = 0; k < 2; k++) {
      float z = 5.5 + float(k) * 4.; vec2 u = vec2(p.x * z + float(k) * 17.3, p.y * z * .32); float col = floor(u.x), rr = h1(col + float(k) * 31.); u.y += time * (.07 + rr * .1) + rr * 9.;
      vec2 g = vec2(fract(u.x) - .5, fract(u.y)); float row = floor(u.y), on = step(.35, h2(vec2(col, row))), wob = (h2(vec2(col, row + 5.)) - .5) * .45 + sin(p.y * 21. + rr * 6.) * .06;
      float t = fract(time * (.05 + rr * .05) + rr), y = .5 + .38 * sin(t * 6.283 + sin(t * 6.283) * .8);
      vec2 d = vec2(g.x - wob, (g.y - y) * 3.1); s += on * smoothstep(.17, .02, length(d));
      s += on * smoothstep(.07, .0, abs(g.x - wob)) * smoothstep(y, y + .5, g.y) * smoothstep(1., .75, g.y) * .28 * step(.4, h2(vec2(col, floor(g.y * 26.) + row)));
    }
    return s;
  }
  vec3 neonHue(float r){ return r < .3 ? vec3(1., .12, .62) : r < .55 ? vec3(.08, .8, 1.) : r < .75 ? vec3(.55, .2, 1.) : r < .9 ? vec3(1., .42, .1) : vec3(.15, 1., .5); }
  vec3 sky(vec3 d){
    float up = max(d.y, 0.); vec2 c = d.xz / max(d.y + .12, .05); float n = noise(c * 1.3 + time * .02) * .6 + noise(c * 3.1 - time * .03) * .3;
    vec3 s = mix(vec3(.070, .034, .115), vec3(.010, .009, .026), smoothstep(0., .45, up)) + vec3(.07, .022, .08) * n * smoothstep(.55, .02, up);
    for (int k = 0; k < 2; k++) { float a = sin(time * (.11 + float(k) * .05) + float(k) * 2.) * .5 + float(k) * .9 - .5, x = d.x / -d.z - (float(k) * 1.1 - .7) - a * up * 2.2; s += vec3(.10, .12, .20) * smoothstep(.05 + up * .12, 0., abs(x)) * smoothstep(.45, .05, up) * .7; }
    return s + vec3(.62, .58, .95) * flash * (.25 + n) * smoothstep(-.05, .3, up);
  }
  void main(){
    vec3 d = normalize(vW - cameraPosition); float wet = 0.;
    if (detail > .5) { vec2 p = vW.xy, e = vec2(.0022, 0.); float a = film(p); vec2 n = vec2(film(p + e) - a, film(p + e.yx) - a); wet = a; d.xy -= clamp(n * .32, -.16, .16); d = normalize(d); }
    vec2 slope = d.xy / max(-d.z, .05); vec3 col = sky(d); vec3 haze = vec3(.050, .026, .088) + vec3(.2, .2, .32) * flash; bool hit = false;
    // a plane crosses the sky now and then
    { float u = fract(time / 47.), x = mix(-1.6, 1.6, u), y = .26 + .05 * sin(u * 3.); float q = length(slope - vec2(x, y)); col += (vec3(1., .9, .8) * .8 + vec3(3., .1, .1) * step(.6, fract(time * .9))) * smoothstep(.0065, .001, q); }
    float D = 34.;
    for (int i = 0; i < 6; i++) {
      float L = float(i), e = D * .0021; vec2 w = vW.xy + slope * D; float fog = 1. - exp(-D * .0040);
      if (i == 1) { // elevated road with traffic, lamps and a train behind it
        float y = w.y + 5.2; vec3 c = vec3(0.); float a = bar(y, -.9, 0., e);
        if (a > .01) c = vec3(.012, .012, .022) + vec3(.10, .05, .12) * bar(y, -.12, 0., e);
        for (int k = 0; k < 2; k++) { float s = k == 0 ? 1. : -1., v = w.x * s / 11. - time * (.55 + .12 * float(k)), id = floor(v), f = (fract(v) - .5) * 11., on = step(.38, h1(id + float(k) * 57.)), yy = y - .55 - .25 * float(k);
          float body = bar(f, -1.9, 1.9, e) * bar(yy, -.5, .45, e) * on; c = mix(c, vec3(.02, .02, .035), body); a = max(a, body);
          float lamp = on * exp(-(pow(f - 1.9, 2.) + pow(yy + .1, 2.)) * 7.), tail = on * exp(-(pow(f + 1.9, 2.) + pow(yy + .1, 2.)) * 9.); c += vec3(1.6, 1.4, 1.1) * lamp + vec3(1.8, .08, .1) * tail; a = max(a, min(1., lamp + tail)); }
        float px = mod(w.x, 23.) - 11.5, pole = bar(px, -.12, .12, e) * bar(y, 0., 4.6, e), bulb = exp(-(px * px + pow(y - 4.6, 2.)) * 3.); c = mix(c, vec3(.02), pole) + vec3(1.3, .75, .35) * bulb; a = max(a, max(pole, min(1., bulb * 1.4)));
        float pier = bar(mod(w.x + 6., 23.) - 11.5, -.9, .9, e) * step(y, -.8); a = max(a, pier);
        if (a > .01) { col = hit ? col : mix(col, c, a); if (a > .55) { col = c; hit = true; break; } }
      }
      if (i == 3) { float y = w.y - 1., run = fract(time / 26.) * 520. - 260., x = w.x - run; float car = bar(x, -62., 62., e) * bar(y, 0., 3., e), win = car * bar(y, 1.2, 2.3, e) * bar(fract(x / 3.1), .12, .88, e / 3.1) * step(.06, abs(fract(x / 24.8) - .5) * 2.); // night train
        if (bar(y, -.8, 0., e) > .5) { col = mix(vec3(.02, .017, .035), haze, fog); hit = true; break; } if (car > .5) { col = mix(vec3(.03, .035, .05) + vec3(1.15, .95, .6) * win, haze, fog * .6); hit = true; break; } }
      float W = 13. + L * 4.5, xx = w.x + L * 37.7, id = floor(xx / W), r = h1(id + L * 71.), r2 = h1(id * 3.3 + L * 13.), fx = xx - id * W, l = W * .05 * r2, rgt = W * (.86 + .13 * r);
      float top = -13. + L * 1.2 + r * (9. + L * 7.) + step(.86, r2) * (5. + L * 9.), tier = top + (r2 > .4 ? 2.5 + L : 0.), inx = bar(fx, l, rgt, e), intier = bar(fx, l + W * .2, rgt - W * .22, e);
      float solid = max(inx * smoothstep(top + e, top - e, w.y), intier * smoothstep(tier + e, tier - e, w.y));
      float mast = r > .5 ? bar(fx, W * .47, W * .47 + .22, e * .6) * step(w.y, tier + 6. + L) : 0.; vec2 tip = vec2(fx - W * .47 - .1, w.y - tier - 6. - L);
      if (r > .5) col += vec3(2.6, .14, .1) * exp(-dot(tip, tip) * (9. / (1. + L * L))) * smoothstep(.2, .9, sin(time * 1.7 + r * 40.) * .5 + .5) * (1. - fog * .5);
      if (max(solid, mast * .8) > .5) {
        vec3 c = vec3(.011, .010, .021) + vec3(.03, .012, .04) * smoothstep(8., -24., w.y);
        float cw = 1.25 + r2 * .9, ch = 2.6; vec2 g = vec2(fx / cw, w.y / ch), k = floor(g), f = fract(g); float rnd = h2(k + id * 7.3 + L * 19.), beat = floor(time / (9. + rnd * 40.) + rnd * 13.);
        float lit = step(1. - (.20 + .28 * r2), h2(k + beat * 3.1 + id)), wide = step(.72, r); // some floors are lit all the way
        lit = max(lit, wide * step(.8, h1(k.y + id * 5.))); vec2 ee = vec2(e / cw, e / ch) * 1.5; float win = bar(f.x, .14, .86, ee.x) * bar(f.y, .28, .82, ee.y) * lit * step(solid * .5, solid);
        float tv = step(.965, rnd); vec3 hue = mix(vec3(1., .62, .30), vec3(.62, .78, 1.), step(.72, h2(k + 4.))) * (.35 + .75 * h2(k + 11.)); hue = mix(hue, vec3(.25, .5, 1.) * (.5 + .5 * noise(vec2(time * 5., rnd * 90.))), tv);
        c += hue * win * .95;
        float q = h1(id * 9.1 + L * 3.); vec3 ne = neonHue(h1(id * 4.7 + L));
        if (q < .30) { float sx = bar(fx, l + .7, l + 2.3 + L * .5, e), sy = bar(w.y, top - 13. - L * 2., top - 2., e), gl = floor((w.y - top) / 1.9), on = step(.06, h2(vec2(gl, floor(time * 9.) * step(.92, h1(floor(time * .7) + id))))); // upright sign, one letter may flicker
          float ltr = bar(fract((w.y - top) / 1.9), .16, .84, e / 1.9) * (.45 + .55 * step(.4, h2(vec2(floor((fx - l - .7) * 3.), floor((w.y - top) * 3.2) + id)))); c = mix(c, vec3(.02, .01, .03), sx * sy); c += ne * 1.25 * sx * sy * ltr * on; }
        else if (q < .46 && L < 5.) { vec2 b = (vec2(fx, w.y) - vec2(W * .22, top - 9.5)) / vec2(W * .52, 6.6); // moving billboard
          if (b.x > 0. && b.x < 1. && b.y > 0. && b.y < 1.) { float s = floor(time / 7. + r * 9.), m = h1(s + id); vec3 n2 = neonHue(h1(s * 2.3 + id)); vec2 z = b - .5; float a = m < .33 ? .5 + .5 * sin(length(z * vec2(1.5, 1.)) * 34. - time * 4.) : m < .66 ? step(.5, fract(b.x * 3. + b.y * 1.5 - time * .5)) : smoothstep(.02, .0, abs(z.y - .28 * sin(b.x * 13. + time * 3.) * sin(b.x * 4.)) - .03); c = mix(ne * .16, n2 * .8, a) * (.9 + .1 * sin(w.y * 14.)); } }
        else if (q > .8) c += ne * 1.5 * bar(w.y, top - .75, top - .35, e) * inx;                         // lit roof line
        col = mix(c, haze + vec3(.11, .035, .075) * smoothstep(0., -30., w.y), fog); hit = true; break;
      }
      D *= 1.62;
    }
    if (!hit && slope.y < -.02) col = mix(col, haze * 1.6, .7);
    { vec2 r = vec2(vW.x * 9. + slope.x * 6., vW.y * .9 + slope.y * 6. + time * 5.5); col += vec3(.20, .20, .30) * step(.985, h2(vec2(floor(r.x * 5.), floor(r.y)))) * .16 * smoothstep(0., .4, fract(r.y)); } // falling rain
    col = col * 1.25 + wet * vec3(.020, .018, .034) + vec3(.3, .28, .5) * flash * .08;
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function makeCity(scene, win, z, { calm, thunder }) {
  const u = { time: { value: 20 }, flash: { value: 0 }, detail: { value: 1 } };
  const pane = new T.Mesh(new T.PlaneGeometry(win.x * 2, win.y1 - win.y0), new T.ShaderMaterial({ uniforms: u, fragmentShader: FRAGMENT, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }' }));
  pane.position.set(0, (win.y0 + win.y1) / 2, z); scene.add(pane);
  const sheet = new T.PointLight(0xb9b4ff, 0, 7, 1.2); sheet.position.set(0, 1.9, z + 0.6); scene.add(sheet);
  let next = 22, at = -9;
  return {
    pane, detail(on) { u.detail.value = on ? 1 : 0; },
    update(now) {
      if (calm) return;                                            // people who ask for less motion get a still night
      const t = now / 1000; u.time.value = t + 20;
      if (t > next) { at = t; next = t + 35 + Math.random() * 50; thunder?.(1.2 + Math.random() * 2); }
      const s = t - at, f = s < 1.4 ? Math.exp(-s * 3.2) * Math.min(1, s * 14) : 0; // one soft glow, never a strobe
      u.flash.value = f; sheet.intensity = f * 2.2;
    },
  };
}

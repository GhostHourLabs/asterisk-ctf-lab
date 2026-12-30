/* The mascot from the intro video as a hologram on the floor projector.
 * It looks at you, talks a little and cheers for solved flags. It never gives hints. */
import * as T from './three.min.js';

const VERTEX = `attribute vec3 color; varying vec3 vC, vN, vW; uniform float time, glitch;
  float h(float n){ return fract(sin(n * 91.7) * 43758.5); }
  void main(){
    vC = color; vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal);
    float slice = floor(w.y * 34.); w.x += (h(slice + floor(time * 18.)) - .5) * .12 * glitch * step(.72, h(slice * 1.7 + floor(time * 9.)));
    vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BODY = `varying vec3 vC, vN, vW; uniform float time, rise, glitch; uniform vec3 tint;
  void main(){
    if (vW.y > rise) discard;
    vec3 c = vC * vC, eye = normalize(cameraPosition - vW), n = normalize(vN); float l = dot(c, vec3(.3, .5, .2)), rim = pow(1. - abs(dot(n, eye)), 2.2);
    c = mix(vec3(l), c, 1.9); vec3 g = max(vec3(0.), mix(c * vec3(.8, .95, 1.1), tint * l * 1.5, .45)) * .62 + tint * rim * .3;
    if (min(vC.r, min(vC.g, vC.b)) > .985) g = tint * 1.7 + .12;                 // eyes and rings
    float line = .78 + .22 * sin(vW.y * 620. - time * 5.), sweep = exp(-pow(fract(vW.y * .45 - time * .16) - .5, 2.) * 900.);
    g *= line * (.94 + .06 * sin(time * 41.)) ; g += tint * (sweep * .08 + smoothstep(.05, 0., rise - vW.y) * 1.5 + .012);
    g *= .55 + .45 * smoothstep(.12, .5, vW.y);                                   // fades towards the projector
    gl_FragColor = vec4(g, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const BEAM = `varying vec2 vU; uniform float time; uniform vec3 tint;
  void main(){ float a = pow(1. - vU.y, 2.2) * (.75 + .25 * sin(vU.x * 188. + sin(time * .7) * 3.)) * (.9 + .1 * sin(vU.y * 90. - time * 7.));
    gl_FragColor = vec4(tint * a * .085, 1.); }`;
// joint angles [x, z] in radians
const POSES = {
  idle: { armL: [0.12, 0.34], foreL: [-0.95, -0.62], armR: [0.12, -0.34], foreR: [-0.95, 0.62] },
  point: { armL: [0.12, 0.36], foreL: [-0.95, -0.7], armR: [-1.05, -0.12], foreR: [-0.42, 0.06] },
  cheer: { armL: [-2.6, 0.45], foreL: [-0.4, 0], armR: [-2.6, -0.45], foreR: [-0.4, 0] },
  shrug: { armL: [-0.25, 0.4], foreL: [-1.35, 0.5], armR: [-0.25, -0.4], foreR: [-1.35, -0.5] },
};
const HELLO = 'so you think you can hack?';

export async function makeHologram(scene, spot, { calm, said }) {
  const uniforms = { time: { value: 0 }, rise: { value: 0 }, glitch: { value: 0 }, tint: { value: new T.Color(0.16, 0.78, 1) } };
  const root = new T.Group(); root.position.set(spot.x, spot.y, spot.z); scene.add(root);
  const { scene: model } = await new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).loadAsync('assets/robot.glb');
  const depth = new T.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: 'varying vec3 vW; uniform float rise; void main(){ if (vW.y > rise) discard; gl_FragColor = vec4(0.); }', colorWrite: false, transparent: true, side: T.DoubleSide });
  const glow = new T.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: BODY, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  const J = {}, skins = []; model.traverse(o => { if (POSES.idle[o.name] || o.name === 'head' || o.name === 'body') J[o.name] = o; if (o.isMesh) skins.push(o); });
  for (const o of skins) { const first = new T.Mesh(o.geometry, depth); first.renderOrder = 5; o.add(first); o.material = glow; o.renderOrder = 6; o.frustumCulled = first.frustumCulled = false; }
  const figure = new T.Group(); figure.scale.setScalar(0.84); figure.position.y = 0.035; figure.add(model); root.add(figure);

  const beam = new T.Mesh(new T.CylinderGeometry(0.62, 0.32, 1.75, 64, 1, true), new T.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: BEAM }));
  beam.position.y = 0.875; beam.renderOrder = 7; root.add(beam);

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return [c.getContext('2d'), t]; };
  const clear = map => new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  const [r, ringTex] = canvas(512, 512); r.translate(256, 256); r.strokeStyle = r.fillStyle = '#39d9ff'; r.lineWidth = 3;
  for (const q of [246, 176]) { r.beginPath(); r.arc(0, 0, q, 0, 7); r.stroke(); }
  for (let i = 0; i < 72; i++) { r.save(); r.rotate(i * Math.PI / 36); r.fillRect(-1, -240, 2, i % 6 ? 8 : 20); r.restore(); }
  r.font = 'bold 34px "DejaVu Sans Mono",monospace'; r.textAlign = 'center'; [...'GHOSTHOURSEC // GHOSTHOURSEC // '].forEach((ch, i, a) => { r.save(); r.rotate(i / a.length * Math.PI * 2); r.fillText(ch, 0, -188); r.restore(); });
  const rings = [[0.8, 0.02, 0.25], [1.02, 0.3, -0.12]].map(([size, y, speed]) => { const m = new T.Mesh(new T.PlaneGeometry(size, size), clear(ringTex)); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 7; m.material.opacity = 0.5; m.userData.speed = speed; root.add(m); return m; });

  const [g, words] = canvas(1024, 256), sign = new T.Mesh(new T.PlaneGeometry(1.5, 0.375), clear(words)); sign.position.y = 1.72; sign.renderOrder = 8; root.add(sign);
  const lamp = new T.PointLight(0x33ccff, 0.7, 3.2, 1.6); lamp.position.set(0, 0.7, 0); root.add(lamp);

  let line = '', since = 0, pose = 'idle', until = 0, hush = 0, turn = 0, glitchAt = 3, born = null, tint = 0, last = 0;
  function say(text, how = 'idle', secs = 3.5) {
    line = '> ' + text; since = uniforms.time.value; pose = how; hush = since + secs + text.length * 0.06; until = how === 'dance' ? since + 9 : hush; said?.(text);
    rows = ['']; g.font = FONT; for (const w of line.split(' ')) { const t = (rows.at(-1) + ' ' + w).trim(); if (g.measureText(t).width > 900) rows.push(w); else rows[rows.length - 1] = t; }
  }
  const FONT = 'italic bold 40px "DejaVu Sans Mono",monospace'; let rows = [];
  function write(n) { // typed out row by row, the last row resting just above the hair
    g.clearRect(0, 0, 1024, 256); if (n < 0) { words.needsUpdate = true; return; }
    g.font = FONT; g.textBaseline = 'middle'; g.fillStyle = tint ? '#6dffc4' : '#8ff0ff'; g.shadowColor = '#00c8ff'; g.shadowBlur = 12; let left = n;
    rows.forEach((t, i) => { const y = 222 - (rows.length - 1 - i) * 52, x = (1024 - g.measureText(t).width) / 2, part = t.slice(0, Math.max(0, left)); g.fillText(part, x, y); if (left >= 0 && (left <= t.length || i === rows.length - 1) && (left < t.length || Math.floor(uniforms.time.value * 2) % 2)) g.fillRect(x + g.measureText(part).width + 4, y - 20, 18, 38); left -= t.length + 1; });
    words.needsUpdate = true;
  }
  let attentive = false, near = false, shown = '';
  return {
    root, say, attend(on) { attentive = on; if (on) near = true; },
    solved(n, all) { say(n === all ? 'respect. the den is yours.' : `${n} down. ${all - n} to go.`, 'cheer', 7); uniforms.glitch.value = 1; tint = n === all ? 1 : 0; uniforms.tint.value.setRGB(...(tint ? [0.16, 1, 0.55] : [0.16, 0.78, 1])); },
    update(now, eye, quiet) {
      const dt = Math.min(0.5, (now - last) / 1000); last = now;
      const t = uniforms.time.value = now / 1000, U = uniforms; born ??= t;
      U.rise.value = calm ? 9 : spot.y + (t - born) * 0.9;
      const dx = eye.x - spot.x, dz = eye.z - spot.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, dz), ease = calm ? 1 : 1 - Math.exp(-dt * 4);
      const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), off = wrap(want - turn);
      if (Math.abs(off) > 0.5 || calm) turn += off * (calm ? 1 : 1 - Math.exp(-dt * 2)); figure.rotation.y = turn;               // the body follows slowly, the head at once
      J.head.rotation.y += (Math.max(-0.9, Math.min(0.9, wrap(want - turn))) - J.head.rotation.y) * ease;
      J.head.rotation.x += (Math.max(-0.3, Math.min(0.3, (1.15 - eye.y) / Math.max(d, 0.7) * 0.5)) - J.head.rotation.x) * ease;
      J.head.rotation.z = calm ? 0 : pose === 'dance' ? Math.sin(t * 8) * 0.16 : Math.sin(t * 0.7) * 0.05 + (attentive ? 0.07 : 0);
      if (!quiet && !near && d < 2.6 && t - born > 1.6) { near = true; if (t > hush) say(HELLO, 'point'); } else if (d > 3.2) near = false;
      if (t > until) pose = 'idle';
      const party = pose === 'dance'; for (let [k, [x, z]] of Object.entries(party ? POSES.cheer : POSES[pose])) { if (party) { const b = Math.sin(t * 8 + (k.endsWith('L') ? 0 : Math.PI)); x = k.startsWith('arm') ? -1.7 + b * 0.7 : -0.9 + b * 0.5; } const j = J[k], sway = calm ? 0 : Math.sin(t * 1.4 + (k.endsWith('L') ? 0 : 1)) * 0.03; j.rotation.x += (x + sway - j.rotation.x) * (calm ? 1 : 1 - Math.exp(-dt * 6)); j.rotation.z += (z - j.rotation.z) * (calm ? 1 : 1 - Math.exp(-dt * 6)); }
      if (!calm) {
        J.body.position.y = pose === 'dance' ? Math.abs(Math.sin(t * 8)) * 0.05 : Math.sin(t * 1.4) * 0.006; J.body.rotation.z = pose === 'dance' ? Math.sin(t * 4) * 0.07 : 0; if (t > glitchAt) { U.glitch.value = 0.8; glitchAt = t + 4 + Math.random() * 7; } U.glitch.value *= Math.exp(-dt * 6);
        rings.forEach(m => { m.rotation.z = t * m.userData.speed; }); lamp.intensity = 0.7 + Math.sin(t * 23) * 0.03 - U.glitch.value * 0.3;
      }
      const n = t < hush ? Math.min(line.length, Math.floor((t - since) * 26)) : -1, key = n + ':' + (n < 0 ? 0 : Math.floor(t * 2) % 2) + line; if (key !== shown) { shown = key; write(n); }
      sign.rotation.y = want; sign.visible = n >= 0;
    },
  };
}

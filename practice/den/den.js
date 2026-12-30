/* The den: a first-person room around the existing practice console.
 *
 * The room contains no lab logic for the Asterisk jobs. ../index.html runs unmodified in a same-origin
 * iframe, one for each job on the board (ctfs.json), and is the simulation engine. The warm-up job uses the
 * same console with its own machine in it (warmup.js). While you walk, each monitor shows a
 * canvas mirror of its own terminal lines; when you sit down, the real console is
 * laid exactly over that monitor so typing, selection and scrolling are native.
 */
import * as T from './three.min.js';
import { makeTerminal } from './terminal.js';
import { makeHologram } from './hologram.js';
import { makeCity } from './city.js';
import { makeGame } from './game.js';
import { makeMind } from './talk.js';
import { openWarmup } from './warmup.js';
import * as sound from './sound.js';

const $ = id => document.getElementById(id);
const canvas = $('room');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CYAN = 0x00e5ff, MAG = 0xff3cc8, GREEN = 0x3dffb0;
const EYE = 1.6, SCREEN = { w: 1.12, h: 0.7, y: 1.24 };
const ROOM = { x: 4, z: 3.2, h: 3.1 };

// Where the desks stand. What they are used for comes from the job on the board.
// Names in ctfs.json stay vague on purpose: no protocols, ports or techniques in the room.
const STATIONS = [
  { x: -3.45, z: 0.7,  ry: Math.PI / 2 }, { x: -2.6,  z: -2.2, ry: 0.7 }, { x: 0,     z: -2.7, ry: 0 },
  { x: 2.6,   z: -2.2, ry: -0.7 }, { x: 3.45,  z: 0.7,  ry: -Math.PI / 2 },
];
const jobs = await fetch('ctfs.json').then(r => r.json()).catch(e => { $('loading').textContent = 'The room could not be loaded. Reload the page, or use Classic view below.'; throw e; });
const stored = key => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
const solvedIn = j => j.store === 'ghl_lab_v4' ? stored(j.store).solved || {} : stored(j.store); // the consoles save there at once
const flagsOf = j => j.desks.flatMap(d => d.flags), tally = (flags, now) => flags.filter(f => now[f]).length;
const wanted = new URLSearchParams(location.search).get('job') || localStorage.getItem('den_job');
let job = jobs.find(j => j.id === wanted) || jobs[0], solved = solvedIn(job);
const desk = i => job.desks[i], deskDone = i => desk(i).flags.every(f => solved[f]);
const nextDesk = () => job.desks.findIndex((_, i) => !deskDone(i));
const label = i => '0' + (i + 1) + ' ' + desk(i).name;

let renderer;
try { renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('nogl').style.display = 'grid'; throw e; }
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new T.Scene();
scene.background = new T.Color(0x04050c);
const camera = new T.PerspectiveCamera(65, 1, 0.05, 40);
camera.rotation.order = 'YXZ';

const GAIN = (2.9).toFixed(1); // exposure of the stored light

/* ---------- helpers ---------- */
const hdr = (hex, k = 2.4) => new T.Color(hex).multiplyScalar(hex === MAG ? k * 1.7 : k); // brighter than white, so bloom picks it up
const neon = (hex, k) => new T.MeshBasicMaterial({ color: hdr(hex, k) });
function add(parent, geo, mat, x = 0, y = 0, z = 0) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; }
const box = (p, w, h, d, x, y, z, mat) => add(p, new T.BoxGeometry(w, h, d), mat, x, y, z);
const face = (p, w, h, x, y, z, mat, ry = 0) => { const m = add(p, new T.PlaneGeometry(w, h), mat, x, y, z); m.rotation.y = ry; return m; };
function drawn(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const redraw = () => { paint(c.getContext('2d'), w, h); tex.needsUpdate = true; };
  redraw(); return { tex, redraw };
}
const css = hex => '#' + hex.toString(16).padStart(6, '0');
const group = (x, y, z, ry = 0, rx = 0, parent = scene) => { const g = new T.Group(); g.position.set(x, y, z); g.rotation.set(rx, ry, 0, 'YXZ'); parent.add(g); return g; };
const loader = new T.TextureLoader().setPath('assets/'), waiting = [];
function image(name, colour, repeat) { // glTF texture orientation; colour = false for normals and stored light
  let done; waiting.push(new Promise((ok, no) => { done = [ok, no]; }));
  const t = loader.load(name + '.webp', done[0], undefined, () => done[1](new Error(name)));
  t.flipY = false; t.anisotropy = 8; if (colour) t.colorSpace = T.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1 / repeat, 1 / repeat); }
  return t;
}

/* ---------- the modelled room (see src/) ----------
 * Shape and light were worked out in Blender: bounced light and shadows are stored in two images for
 * large surfaces and per vertex for small parts. The browser only adds reflections and what changes. */
const lightRoom = image('light_room'), lightFloor = image('light_floor');
function lit(mat, map) { // surface colour x stored light, plus reflections that fade where little light arrives
  mat.onBeforeCompile = s => {
    if (map) s.uniforms.uStored = { value: map };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (map ? 'attribute vec2 storedUv; varying vec2 vStored;' : 'attribute vec3 stored; varying vec3 vStored;'))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStored = ' + (map ? 'storedUv;' : 'stored;'));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (map ? 'uniform sampler2D uStored; varying vec2 vStored;' : 'varying vec3 vStored;'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n#ifdef USE_MAP\nroughnessFactor = clamp(roughnessFactor + (.45 - dot(sampledDiffuseColor.rgb, vec3(.333))) * .5, .16, 1.);\n#else\nroughnessFactor = max(roughnessFactor, .2);\n#endif')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 kept = ${map ? 'texture2D(uStored, vStored).rgb' : 'clamp(vStored, 0., 1.)'}; kept *= kept * 4. * ${GAIN};
        reflectedLight.indirectDiffuse = kept * diffuseColor.rgb * (1. - metalnessFactor);
        reflectedLight.indirectSpecular *= clamp(dot(kept, vec3(.33)) * 2.2 + .06, 0., 1.4);`)
      .replace('#include <opaque_fragment>', 'outgoingLight = clamp(outgoingLight, 0., 1.); // only lamps glow, never stray sparks from tiny facets\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => map ? 'image' : 'vertex';
  return mat;
}
// surface textures: size of one tile in metres, strength of the relief
const TILE = { brick: ['brick', 1.8, 1.1], plaster: ['plaster', 2.2, 0.8], concrete: ['concrete', 2, 0.5], concrete2: ['concrete', 2.4, 1], wood: ['wood', 0.86, 0.6], leather: ['leather', 0.34, 0.55], leather2: ['leather', 0.5, 0.7, 1.1], rug: ['fabric', 0.3, 1.2, 3.2], cab: ['grain', 0.35, 0.7], steel: ['grain', 0.35, 0.7], door: ['grain', 0.5, 0.8], card: ['grain', 0.3, 0.5] };
const cache = {};
const tile = (n, size, colour) => cache[n + size] ??= image(n, colour, size);
function surface(src, map) {
  const n = src.name, m = new T.MeshStandardMaterial({ color: src.color, roughness: src.roughness, envMapIntensity: 1.7, metalness: src.metalness, side: T.DoubleSide }), t = TILE[n];
  if (t && (map || n.startsWith('leather'))) {
    m.map = tile(t[0], t[1], true); m.normalMap = tile(t[0] + '_n', t[1]); m.normalScale.set(t[2], t[2]);
    if (/brick|plaster|concrete|wood/.test(n)) m.color.setRGB(...({ wood: [1.15, 1.2, 1.25], brick: [1.5, 1.7, 1.75] }[n] ?? [1.6, 1.6, 1.6])); else if (t[3]) m.color.multiplyScalar(t[3]);
  }
  return lit(m, map);
}
const GLOWS = { neon_mag: [MAG, 2.2], neon_cyan: [CYAN, 2.8], neon_edge: [MAG, 1.5], neon_ring: [CYAN, 2.2], bulb: [0xffb46a, 7], exit: [0x2bff8a, 1.5] };
let dryFloor = null;
// The cat is made of overlapping shapes, and points hidden inside a neighbour are stored black.
// Each point takes the light of the brighter points around it that face the same way.
function evenLight(o) {
  const { position: p, normal: m, color: c } = o.geometry.attributes, n = p.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), out = new Float32Array(n * 3), v = new T.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(m, i).normalize().toArray(N, i * 3); v.fromBufferAttribute(c, i).toArray(C, i * 3);
  }
  for (let i = 0; i < n * 3; i += 3) {
    let sum = 1e-9, r = C[i] * 1e-9, g = C[i + 1] * 1e-9, b = C[i + 2] * 1e-9;
    for (let j = 0; j < n * 3; j += 3) {
      const x = P[i] - P[j], y = P[i + 1] - P[j + 1], z = P[i + 2] - P[j + 2], d = x * x + y * y + z * z; if (d > 0.01) continue;
      const face = N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2]; if (face <= 0) continue;
      const w = Math.exp(-d / 0.0018) * face * face * (C[j] + C[j + 1] + C[j + 2]) ** 3; sum += w; r += C[j] * w; g += C[j + 1] * w; b += C[j + 2] * w;
    }
    out[i] = r / sum; out[i + 1] = g / sum; out[i + 2] = b / sum;
  }
  return new T.Float32BufferAttribute(out, 3);
}
async function furnish() {
  const [gltf, info] = await Promise.all([new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).loadAsync('assets/den.glb'), fetch('assets/den.json').then(r => r.json())]);
  const made = {}, meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const g = o.geometry, n = o.material.name;
    if (n === 'cat' || n === 'cattail' || n === 'speaker') { // moves about its own middle
      o.material = surface(o.material, null); if (n !== 'speaker') o.material.color.multiplyScalar(2.6); g.setAttribute('stored', n === 'speaker' ? g.attributes.color : evenLight(o)); g.deleteAttribute('color'); scene.attach(o); const holder = new T.Group(); scene.add(holder);
      if (n === 'cattail') { holder.position.set(0.48, 0, 2.73); holder.updateMatrixWorld(); holder.attach(o); } else holder.attach(o); props[n] = holder; continue;
    }
    if (GLOWS[n]) { o.material = neon(...GLOWS[n]); scene.attach(o); continue; }
    const map = g.attributes.uv1 ? (n === 'concrete' ? lightFloor : lightRoom) : null;
    if (map) { g.setAttribute('storedUv', g.attributes.uv1); g.deleteAttribute('uv1'); } else { g.setAttribute('stored', g.attributes.color); g.deleteAttribute('color'); }
    o.material = made[n + !!map] ??= surface(o.material, map); scene.attach(o); o.matrixAutoUpdate = false; o.updateMatrix();
    if (n === 'concrete') dryFloor = o;
  }
  hangLeds(info.leds);
  await Promise.all(waiting);
}

const WIN = { x: 3.1, y0: 1.0, y1: 2.32 };
const wetFloor = new T.Reflector(new T.PlaneGeometry(ROOM.x * 2, ROOM.z * 2), { textureWidth: 1024, textureHeight: 640, multisample: 0, shader: {
  name: 'PolishedConcrete',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, map: { value: null }, light: { value: null }, toLight: { value: new T.Matrix3() } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vW;
    void main(){ vR = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform mat3 toLight; uniform sampler2D tDiffuse, map, light; varying vec4 vR; varying vec3 vW;
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    void main(){
      vec3 c = texture2D(map, vW.xz * .5).rgb * 1.7, k = texture2D(light, (toLight * vec3(vW.x, vW.z, 1.)).xy).rgb; k *= k * 4. * ${GAIN};
      float wear = smoothstep(.18, .34, c.r), spin = h(gl_FragCoord.xy) * 6.28;       // worn patches are duller
      float r = mix(.004, .016, wear); vec3 refl = vec3(0.);
      for (int i = 0; i < 14; i++) { float a = spin + float(i) * 2.4, d = sqrt((float(i) + .5) / 14.) * r; refl += min(texture2D(tDiffuse, vR.xy / vR.w + vec2(cos(a), sin(a) * 2.2) * d).rgb, vec3(3.)); }
      float graze = pow(1. - max(normalize(cameraPosition - vW).y, 0.), 4.);
      gl_FragColor = vec4(c * k + refl / 14. * (.06 + .8 * graze) * mix(1., .6, wear), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` } });
wetFloor.rotation.x = -Math.PI / 2; scene.add(wetFloor);

/* ---------- the city outside, seen through wet glass ---------- */
const city = makeCity(scene, WIN, -ROOM.z - 0.21, { calm, thunder: sound.thunder });

/* ---------- things on the walls ---------- */
const paper = (map, k = 0.32) => new T.MeshBasicMaterial({ map, color: new T.Color(k, k * 0.95, k * 0.92) });
const mascot = new T.TextureLoader().load('poster.jpg'); mascot.colorSpace = T.SRGBColorSpace; mascot.anisotropy = 8;
const print = (lines, a, b) => drawn(384, 512, (g, w, h) => {
  const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,240,225,.85)'; g.lineWidth = 5; for (let r = 30; r < 150; r += 26) { g.beginPath(); g.arc(w / 2, 190, r, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
  g.fillStyle = '#fff0e0'; g.beginPath(); g.arc(w / 2, 196, 12, 0, 7); g.fill();
  g.font = 'bold 46px "DejaVu Sans Mono",monospace'; g.textAlign = 'center'; lines.forEach((t, i) => g.fillText(t, w / 2, 340 + i * 56));
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, h / 2 - 1, w, 2); g.fillRect(w / 2 - 1, 0, 2, h); // fold marks
}).tex;
face(scene, 0.54, 0.72, -0.7, 1.62, ROOM.z - 0.012, paper(print(['LISTEN', 'FIRST'], '#7a2030', '#2a1030')), Math.PI);
face(scene, 0.54, 0.72, ROOM.x - 0.012, 1.62, 2.84, paper(print(['TRUST', 'NO TONE'], '#0d4a5e', '#1a1038')), -Math.PI / 2);
face(scene, 0.616, 0.436, 1.42, 1.62, ROOM.z - 0.024, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: drawn(768, 544, (g, w, h) => { // scribbles only, no hints
  g.lineWidth = 3.5; g.lineCap = 'round'; g.font = 'italic 26px "DejaVu Sans Mono",monospace';
  g.strokeStyle = g.fillStyle = '#1c2c6e'; g.strokeRect(70, 80, 150, 80); g.strokeRect(330, 60, 130, 90); g.beginPath(); g.ellipse(610, 130, 85, 55, 0, 0, 7); g.moveTo(222, 118); g.lineTo(325, 105); g.moveTo(462, 108); g.lineTo(522, 122); g.stroke(); g.fillText('them', 108, 128); g.fillText('?', 385, 115); g.fillText('us', 592, 138);
  g.strokeStyle = g.fillStyle = '#8a1f24'; g.beginPath(); g.moveTo(395, 155); g.bezierCurveTo(380, 240, 470, 250, 440, 320); g.stroke(); g.fillText('who is listening?', 440, 360);
  g.strokeStyle = g.fillStyle = '#222'; for (let i = 0; i < 4; i++) { g.strokeRect(75, 270 + i * 52, 24, 24); if (i < 2) { g.beginPath(); g.moveTo(78, 282 + i * 52); g.lineTo(88, 292 + i * 52); g.lineTo(106, 262 + i * 52); g.stroke(); } } ['coffee', 'read the man page', 'think', 'coffee'].forEach((t, i) => g.fillText(t, 118, 292 + i * 52));
}).tex, color: new T.Color(0.5, 0.5, 0.5) }), Math.PI);
face(scene, 1.3, 1.3, 0.35, 1.62, ROOM.z - 0.025, paper(mascot, 0.75), Math.PI);

// The sign lights up letter by letter as flags are recovered.
const sign = drawn(2048, 320, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.font = 'italic bold 208px "DejaVu Sans Mono",monospace'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const word = 'GHOSTHOURSEC', all = flagsOf(job);
  const on = Math.floor(word.length * tally(all, solved) / all.length), step = 160, x0 = (w - step * word.length) / 2;
  [...word].forEach((ch, i) => {
    const x = x0 + i * step, green = i < on;
    g.strokeStyle = g.shadowColor = green ? '#3dffb0' : '#ff3cc8'; g.shadowBlur = 26; g.lineWidth = 13; g.globalAlpha = 0.9; g.strokeText(ch, x, h / 2);
    g.shadowBlur = 0; g.globalAlpha = 1; g.lineWidth = 6; g.strokeStyle = green ? '#eafff6' : '#ffd9f3'; g.strokeText(ch, x, h / 2);
  });
});
face(scene, 3.5, 0.547, 0, 2.68, -ROOM.z + 0.085, new T.MeshBasicMaterial({ map: sign.tex, transparent: true, color: hdr(0xffffff, 1.35), depthWrite: false }));

/* ---------- small lights on the hardware ---------- */
const HUES = [GREEN, 0x3aa0ff, 0xffa030]; let leds = null, ledHue = [];
function hangLeds(list) {
  const o = new T.Object3D(); leds = new T.InstancedMesh(new T.BoxGeometry(0.0034, 0.0034, 0.0034), new T.MeshBasicMaterial(), list.length); scene.add(leds);
  list.forEach(([x, y, z, k], i) => { o.position.set(x, y, z); o.updateMatrix(); leds.setMatrixAt(i, o.matrix); ledHue.push(HUES[k]); leds.setColorAt(i, hdr(HUES[k])); }); leds.computeBoundingSphere();
}
function flicker() {
  if (!leds) return;
  for (let i = 0; i < 22; i++) { const n = Math.floor(Math.random() * ledHue.length); leds.setColorAt(n, hdr(ledHue[n], Math.random() > 0.35 ? 2.6 : 0.06)); }
  leds.instanceColor.needsUpdate = true;
}

/* ---------- the arcade cabinet ---------- */
const game = makeGame(sound.beep), cabinet = group(-ROOM.x + 0.39, 0, 1.87, Math.PI / 2);
const arcade = drawn(game.W * 2, game.H * 2, g => { g.setTransform(2, 0, 0, 2, 0, 0); game.paint(g); });
const tube = face(cabinet, 0.43, 0.344, 0, 1.27, 0.047, new T.MeshBasicMaterial({ map: arcade.tex, color: 0xdddddd })); tube.rotation.order = 'YXZ'; tube.rotation.x = -0.254;
face(cabinet, 0.54, 0.145, 0, 1.645, 0.194, new T.MeshBasicMaterial({ color: hdr(0xffffff, 1.05), map: drawn(540, 145, (g, w, h) => {
  const f = g.createLinearGradient(0, 0, w, 0); f.addColorStop(0, '#3a0b52'); f.addColorStop(1, '#07345e'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.font = 'italic bold 58px "DejaVu Sans Mono",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ff3cc8'; g.fillText('PHREAKERS', w / 2 - 3, h / 2 + 2); g.fillStyle = '#eafcff'; g.fillText('PHREAKERS', w / 2, h / 2);
}).tex }));

/* ---------- lights on the floor that lead to the next desk ---------- */
const trail = (() => {
  const s = new T.BufferGeometry(), m = new T.InstancedMesh(s, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }), 26);
  s.setAttribute('position', new T.Float32BufferAttribute([-0.075, 0, 0.05, 0, 0, -0.03, 0, 0, 0.03, 0, 0, 0.03, 0, 0, -0.03, 0.075, 0, 0.05, -0.075, 0, 0.05, 0, 0, 0.03, -0.075, 0, 0.11, 0.075, 0, 0.05, 0.075, 0, 0.11, 0, 0, 0.03], 3));
  m.frustumCulled = false; scene.add(m); return m;
})();
const arrow = new T.Object3D(), glow = new T.Color();
function guide(now) {
  const n = nextDesk(); trail.visible = n >= 0 && seated === null && (!visit || visit === 'talk'); if (!trail.visible) return;
  const s = STATIONS[n], tx = s.x + Math.sin(s.ry) * 0.95, tz = s.z + Math.cos(s.ry) * 0.95, x0 = camera.position.x, z0 = camera.position.z, len = Math.hypot(tx - x0, tz - z0), clear = 0.98;
  const at = d => { let x = x0 + (tx - x0) * d / len, z = z0 + (tz - z0) * d / len; const hx = x - HOLO.x, hz = z - HOLO.z, h = Math.hypot(hx, hz) || 1; if (h < clear) { x = HOLO.x + hx / h * clear; z = HOLO.z + hz / h * clear; } return [x, z]; }; // bends round the projector
  for (let i = 0; i < 26; i++) {
    const d = 0.7 + i * 0.27, on = d < len; if (on) { const [x, z] = at(d), [u, v] = at(d + 0.05); arrow.position.set(x, 0.03, z); arrow.rotation.set(0, Math.atan2(x - u, z - v), 0); } arrow.scale.setScalar(on ? 1 : 0); arrow.updateMatrix(); trail.setMatrixAt(i, arrow.matrix);
    trail.setColorAt(i, glow.setHex(CYAN).multiplyScalar(calm ? 0.9 : 0.35 + 1.9 * Math.max(0, Math.sin(d * 2.2 - now * 0.005)) ** 6));
  }
  trail.instanceMatrix.needsUpdate = trail.instanceColor.needsUpdate = true;
}

/* ---------- small moving things ---------- */
const props = {}; // meshes from the model that move: cat, cattail, speaker
const clock = [[0.075, 0.008], [0.105, 0.005]].map(([len, w], i) => { const hub = group(-ROOM.x + 0.026 + i * 0.002, 2.28, 2.0, Math.PI / 2), hand = box(hub, w, len, 0.002, 0, len / 2 - 0.012, 0, new T.MeshBasicMaterial({ color: 0x0c0c10 })), arm = new T.Group(); hub.add(arm); arm.add(hand); return arm; });
let shown = new Date().getMinutes(); // the minute that the screens show
function setClock() {
  const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60; clock[0].rotation.z = -(d.getHours() % 12 + m / 60) / 12 * Math.PI * 2; clock[1].rotation.z = -m / 60 * Math.PI * 2;
  if (d.getMinutes() !== shown) { shown = d.getMinutes(); lcd.redraw(); views.forEach(v => v.screen.redraw()); }
}
const lava = new T.Mesh(new T.CylinderGeometry(0.021, 0.033, 0.175, 28, 1, true), new T.ShaderMaterial({ uniforms: { time: { value: 0 } }, vertexShader: 'varying vec2 vU; varying vec3 vN, vV; void main(){ vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: `varying vec2 vU; varying vec3 vN, vV; uniform float time; void main(){ float face = dot(normalize(vN), normalize(vV)), x = sqrt(max(0., 1. - face * face)) * sign(vN.x), m = .035 / (vU.y * vU.y + .02) + .02 / ((1. - vU.y) * (1. - vU.y) + .03);
    for (int i = 0; i < 5; i++) { float k = float(i); vec2 c = vec2(sin(time * .21 + k * 2.1) * .35, .5 + .47 * sin(time * (.13 + k * .031) + k * 1.7)), d = vec2(x - c.x, (vU.y - c.y) * 3.1); m += (.05 + .018 * k) / (dot(d, d) + .02); }
    vec3 c = mix(vec3(.42, .05, .34), vec3(2.3, .55, .12), smoothstep(.95, 1.25, m)) * (.55 + .45 * face) * (1.25 - .5 * vU.y); gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }` }));
lava.position.set(-1.42, 1.0125 + 0.165, -ROOM.z + 0.09); scene.add(lava); const lavaGlow = new T.PointLight(0xff6a3a, 0.22, 1.3, 1.6); lavaGlow.position.set(-1.42, 1.2, -ROOM.z + 0.24); scene.add(lavaGlow);
const puff = drawn(64, 64, g => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,.5)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); }).tex;
const steam = [...Array(7)].map(() => { const m = new T.Mesh(new T.PlaneGeometry(0.07, 0.07), new T.MeshBasicMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0 })); scene.add(m); return m; }); let brewed = -99;
function animate(now) {
  const t = now / 1000; setClock(); if (calm) return; lava.material.uniforms.time.value = t;
  if (props.cat) { const k = 1 + Math.sin(t * 1.5) * 0.022; props.cat.scale.set(1, k, 1); props.cat.position.y = 0.425 * (1 - k); }
  if (props.cattail) props.cattail.rotation.y = Math.max(0, Math.sin(t * 0.37)) ** 6 * Math.sin(t * 5) * 0.12;
  if (props.speaker) props.speaker.position.z = -sound.pulse() * 0.004;
  const hot = t - brewed < 14 ? 1 : 0.35; steam.forEach((m, i) => { const f = (t * 0.22 + i / 7) % 1; m.position.set(3.67 + 0.02 * Math.sin(t + i * 2), 0.97 + f * 0.26, 1.78 + 0.02 * Math.cos(t * 0.8 + i)); m.scale.setScalar(0.4 + f); m.material.opacity = Math.sin(f * Math.PI) * 0.16 * hot; m.lookAt(camera.position); });
}

let holo = null; const HOLO = { x: 0, y: 0.147, z: 0.45 };
/* ---------- job board: every CTF this den works on, read from ctfs.json ---------- */
let hot = -1;
const jobLink = j => j.page[0] === '/' ? (/\.github\.io$/.test(location.hostname) ? '' : 'https://ghosthourlabs.github.io') + j.page : j.page;
const CARD = { top: 170, h: 236, gap: 22 };
const jobBoard = drawn(1024, 1024, (g, w, h) => {
  const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, '#0a1230'); f.addColorStop(1, '#1d0a2c'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,229,255,.07)'; for (let i = 0; i < w; i += 32) { g.strokeRect(i, -1, 0.1, h + 2); g.strokeRect(-1, i, w + 2, 0.1); }
  const mono = (px, style = '') => { g.font = `${style} ${px}px "DejaVu Sans Mono",monospace`; }; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#eafcff'; mono(64, 'italic bold'); g.fillText('JOB BOARD', 56, 104); mono(24); g.fillStyle = '#ff3cc8'; g.fillText('pick your poison', 58, 144);
  for (let i = 0; i < Math.min(jobs.length, 3); i++) {
    const j = jobs[i], y = CARD.top + i * (CARD.h + CARD.gap), here = j === job, of = flagsOf(j).length, n = tally(flagsOf(j), solvedIn(j)), ink = n === of ? '#3dffb0' : here ? '#00e5ff' : '#ff3cc8';
    g.fillStyle = hot === i ? 'rgba(40,70,140,.62)' : 'rgba(10,20,48,.82)'; g.fillRect(48, y, w - 96, CARD.h); g.strokeStyle = ink; g.lineWidth = hot === i ? 5 : 2.5; g.strokeRect(48, y, w - 96, CARD.h); g.fillStyle = ink; g.fillRect(48, y, 10, CARD.h);
    mono(20); g.fillText((j.tag + (here ? '  ·  on the desks now' : '')).toUpperCase(), 84, y + 42); mono(38, 'bold'); g.fillStyle = '#f2fbff'; g.fillText(j.title, 84, y + 92);
    mono(23); g.fillStyle = '#a9c6d8'; let line = '', row = 0; for (const word of j.text.split(' ')) { if (g.measureText(line + word).width > w - 190) { g.fillText(line, 84, y + 134 + row++ * 31); line = ''; } line += word + ' '; } g.fillText(line, 84, y + 134 + row * 31);
    { const bw = 560 / of; for (let k = 0; k < of; k++) { g.fillStyle = k < n ? '#3dffb0' : 'rgba(120,150,190,.25)'; g.fillRect(84 + k * bw, y + CARD.h - 32, bw - 6, 12); } g.fillStyle = '#d7f6ff'; g.fillText(`${n}/${of}`, 84 + 560 + 14, y + CARD.h - 18); }
    { g.textAlign = 'right'; g.fillStyle = ink; mono(23, 'bold'); g.fillText(n === of ? 'DONE' : here ? 'GO ON >' : n ? 'CONTINUE >' : 'START >', w - 78, y + CARD.h - 18); g.textAlign = 'left'; }
  }
  g.fillStyle = '#6d86a6'; mono(22, 'italic'); g.fillText('house rule: nobody moves the cat.', 56, h - 44);
});
const BOARD = { size: 0.84, x: ROOM.x - 0.025, y: 1.93, z: 1.73 };
const boardFace = face(scene, BOARD.size, BOARD.size, BOARD.x, BOARD.y, BOARD.z, new T.MeshBasicMaterial({ map: jobBoard.tex }), -Math.PI / 2);
function listJobs() { $('jobs').replaceChildren(...jobs.map(j => { const b = document.createElement('button'); b.textContent = j.title; b.className = j === job ? 'at' : ''; b.onclick = () => openJob(j); return b; })); }

const labs = {};     // one console per job, kept when you switch: { frame, win, doc, term, A, S, CWD, tty, sessions, used, active }
let lab = null;      // the console of the job on the desks, once it has started
const dirty = new Set(); // monitors to repaint

/* ---------- workstations: only the parts that change ---------- */
const EDGE = [MAG, CYAN, MAG, CYAN, MAG];
let phase = 0;
const scope = drawn(320, 208, (g, w, h) => { // decoration only: an abstract signal trace, never lab data
  g.fillStyle = '#02100c'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,220,190,.17)'; g.lineWidth = 1;
  for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 8; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  [[66, '#ffe14a'], [146, '#46d6ff']].forEach(([y, c], n) => { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= w; x += 2) g.lineTo(x, y + Math.sin(x * 0.07 + phase + n) * 30 * Math.sin(x * 0.021 + phase * 0.6 + n * 2) + Math.sin(x * 0.4 + phase * 3) * 4); g.stroke(); });
});
const lcd = drawn(192, 100, (g, w, h) => { g.fillStyle = '#5f8fa8'; g.fillRect(0, 0, w, h); g.fillStyle = '#0c1c26'; g.font = 'bold 40px "DejaVu Sans Mono",monospace'; g.textAlign = 'center'; g.fillText(new Date().toTimeString().slice(0, 5), w / 2, 56); g.fillRect(12, 74, w - 24, 3); });

const views = STATIONS.map((s, i) => {
  const g = group(s.x, 0, s.z, s.ry), rim = neon(EDGE[i], 2);
  box(g, SCREEN.w * 0.985, 0.0035, 0.004, 0, SCREEN.y - SCREEN.h / 2 - 0.0065, 0.0065, rim);
  const view = { g, rim, light: new T.PointLight(EDGE[i], 0.12, 1.6, 1.8) };
  view.light.position.set(0, SCREEN.y - 0.3, 0.22); g.add(view.light);
  view.screen = drawn(1024, 640, (c, w, h) => paintScreen(c, w, h, i));
  view.mesh = face(g, SCREEN.w, SCREEN.h, 0, SCREEN.y, 0.0025, new T.MeshBasicMaterial({ map: view.screen.tex })); view.mesh.userData.station = i;
  const side = group(0.61, 0.775, 0.17, -0.5, 0, g), show = new T.MeshBasicMaterial({ map: scope.tex });
  if (i % 2) face(side, 0.16, 0.106, -0.055, 0.1, 0.0415, show); else face(side, 0.272, 0.173, 0, 0.14, 0.0095, show);
  const phone = group(0, 0.034, 0, 0, 0.32, group(-0.57, 0.775, 0.27, 0.35, 0, g)), glass = face(phone, 0.095, 0.048, 0.037, 0.0187, -0.058, new T.MeshBasicMaterial({ map: lcd.tex, color: 0x999999 })); glass.rotation.x = -Math.PI / 2;
  view.tag = drawn(512, 72, (c, w, h) => { // printed label on top of the screen
    const ok = deskDone(i), next = i === nextDesk(), n = tally(desk(i).flags, solved), of = desk(i).flags.length; c.fillStyle = ok ? '#0d3a28' : next ? '#0b4a5c' : '#d8d4c4'; c.fillRect(0, 0, w, h); c.font = 'bold 40px "DejaVu Sans Mono",monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = ok ? '#7dffce' : next ? '#b8f6ff' : '#16161a'; c.fillText(label(i) + (ok ? '  ✓' : of > 1 ? `  ${n}/${of}` : ''), w / 2, h / 2 + 2);
  });
  face(g, 0.34, 0.048, 0, SCREEN.y + SCREEN.h / 2 + 0.037, -0.004, new T.MeshBasicMaterial({ map: view.tag.tex, color: 0x8a8a8a }));
  return view;
});

/* ---------- reflections: photograph the finished room once from its middle ---------- */
function reflectRoom() {
  const target = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType }), eye = new T.CubeCamera(0.05, 40, target); eye.position.set(0, 1.5, 0.2);
  wetFloor.visible = false; if (dryFloor) dryFloor.visible = true;
  eye.update(renderer, scene); const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromCubemap(target.texture).texture; pm.dispose(); target.dispose();
}

/* ---------- picture quality ---------- */
// 2 = reflections + glow, 1 = glow, 0 = plain. Drops by itself when the computer cannot keep up.
const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
const bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), 0.28, 0.45, 1);
composer.addPass(new T.RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new T.OutputPass());
const asked = { low: 0, medium: 1, high: 2 }[new URLSearchParams(location.search).get('q')];
let quality = asked ?? 2;
function setQuality(q) {
  quality = q; wetFloor.visible = q === 2; if (dryFloor) dryFloor.visible = q < 2;
  city.detail(q > 0);
  const ratio = Math.min(devicePixelRatio, [1, 1, 1.5][q]);
  renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio);
}
setQuality(quality);
const slow = { from: 0, frames: 0 };
function watchSpeed(now) { // average over two seconds of walking around
  if (asked !== undefined || quality === 0 || document.hidden || !dryFloor) return;
  if (!slow.from) { slow.from = now; slow.frames = 0; return; }
  slow.frames++;
  if (now - slow.from > 2000) { if (slow.frames / (now - slow.from) * 1000 < 28) { setQuality(quality - 1); resize(); } slow.from = 0; }
}
const draw = () => quality ? composer.render() : renderer.render(scene, camera);

/* ---------- bridge to the console in the iframe ---------- */
const copy = o => JSON.parse(JSON.stringify(o));

function paintScreen(c, w, h, i) {
  c.fillStyle = '#101010'; c.fillRect(0, 0, w, h); c.textBaseline = 'top';
  if (!lab?.used.has(i)) { // nobody has sat here yet
    const sky = c.createLinearGradient(0, 0, w, h); sky.addColorStop(0, '#0c1740'); sky.addColorStop(0.55, '#251548'); sky.addColorStop(1, '#4a1742'); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(160,190,255,.10)'; c.lineWidth = 2; for (let r = 60; r < 900; r += 46) { c.beginPath(); c.arc(w * 0.78, h * 1.05, r, 0, 7); c.stroke(); }
    c.textAlign = 'center'; c.fillStyle = '#e6ecff'; c.font = '300 128px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillText(new Date().toTimeString().slice(0, 5), w / 2, 190);
    c.font = '30px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillStyle = 'rgba(214,224,255,.75)'; c.fillText(label(i), w / 2, 345); const next = i === nextDesk(); c.fillStyle = next ? 'rgba(0,200,235,.45)' : 'rgba(255,255,255,.10)'; c.fillRect(w / 2 - 130, 412, 260, 44); c.font = '22px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillStyle = 'rgba(214,224,255,.5)'; c.fillText(job.title, w / 2, 560); c.fillStyle = 'rgba(230,236,255,.7)'; c.font = '20px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillText(deskDone(i) ? 'done' : next ? 'start here' : 'sit down to unlock', w / 2, 424);
    c.textAlign = 'left'; return;
  }
  c.fillStyle = '#2d2d2d'; c.fillRect(0, 0, w, 34); c.fillStyle = '#d6d6d6'; c.font = '600 17px "DejaVu Sans","Segoe UI",sans-serif'; c.textAlign = 'center'; c.fillText(lab.tty.title(i), w / 2, 8); c.textAlign = 'left';
  c.font = '19px "DejaVu Sans Mono",monospace'; const cw = c.measureText('M').width, rows = lab.tty.rows(i, Math.floor((w - 20) / cw), Math.floor((h - 46) / 24));
  rows.forEach((row, r) => row.forEach(([t, ink, at]) => { c.fillStyle = ink; c.fillText(t, 10 + at * cw, 41 + r * 24); }));
  const last = rows.at(-1), end = last.length ? last.at(-1)[2] + last.at(-1)[0].length : 0;
  c.strokeStyle = '#d3d7cf'; c.lineWidth = 1.5; c.strokeRect(10 + end * cw, 40 + (rows.length - 1) * 24, cw, 21);
}
const SESSION = ['box', 'mode', 'ami', 'rsup', 'hop'];
function snapshot(L) { const s = { cwd: copy(L.CWD) }; SESSION.forEach(k => s[k] = copy(L.A[k])); return s; }
function swap(L, i) {
  L.sessions[L.active] = snapshot(L);
  const s = copy(L.sessions[i] || L.fresh);
  SESSION.forEach(k => L.A[k] = s[k]); Object.assign(L.CWD, s.cwd); L.active = i;
}
// Let something that belongs to workstation i happen there, even if you have moved on.
function within(L, i, fn) {
  if (i === L.active) return fn();
  const here = L.active; swap(L, i);
  try { return fn(); } finally { swap(L, here); }
}
function own(i) { // hand the shell to workstation i
  if (!lab) return;
  if (i !== lab.active) { const from = lab.active; lab.tty.leave(from); swap(lab, i); lab.tty.enter(i); lab.win.setPS1(); views[from].screen.redraw(); }
  lab.tty.show(i);
  if (!lab.used.has(i)) { lab.used.add(i); brief(i).forEach(l => lab.win.out(esc(l))); }
}
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
/* What a desk is for: where to look and what counts, never how. */
function brief(i) {
  const d = desk(i), left = d.flags.length - tally(d.flags, solved), rows = [`${job.title} / ${label(i)}`, '', d.text];
  if (lab.tasks) for (const f of d.flags) { const c = lab.tasks.find(c => c.id === f); rows.push('', `[${solved[f] ? 'x' : ' '}] ${c.title} (~/${c.dir})`, '    ' + c.text); }
  return [...rows, '', left ? `Flags left at this desk: ${left}. Hand them in with: submit ${job.flag}` : 'Every flag at this desk is taken.', "'brief' shows this again, 'help' lists the tools." + (lab.tasks ? '' : ' The rules are in ~/engagement.txt.'), ''];
}
// Up close the neon frame would drown the text, so it dims for whoever sits there.
function glowRim(i) { views[i].rim.color.copy(hdr(deskDone(i) ? GREEN : EDGE[i], seated === i ? 0.5 : 2)); views[i].light.intensity = deskDone(i) ? 0.5 : 0.12; }
function sync() {
  dirty.forEach(i => views[i].screen.redraw()); dirty.clear();
  const now = solvedIn(job);
  if (JSON.stringify(now) === JSON.stringify(solved)) return;
  const all = flagsOf(job), before = tally(all, solved), was = job.desks.map((_, i) => deskDone(i)); solved = now;
  const done = tally(all, now); if (done > before) holo?.solved(done, all.length);
  if (seated !== null && deskDone(seated) && !was[seated]) { // point the way, a moment after the answer
    const i = seated, L = lab, n = nextDesk(); setTimeout(() => within(L, i, () => { L.win.out(''); L.win.out(esc(n < 0 ? 'Every flag is taken. Stand up (Esc) and pick a new job on the board.' : `This desk is done. Stand up (Esc) and follow the lights to ${label(n)}, or press Alt+${n + 1}.`)); L.tty.draw(); }), 400);
  }
  refresh();
}
function refresh() { // everything that shows progress or the names of the desks
  sign.redraw(); jobBoard.redraw(); listJobs(); const n = nextDesk();
  views.forEach((v, i) => {
    const ok = deskDone(i); glowRim(i); v.light.color.set(ok ? GREEN : EDGE[i]); v.tag.redraw(); if (!lab?.used.has(i)) v.screen.redraw();
    buttons[i].textContent = label(i); buttons[i].classList.toggle('done', ok); buttons[i].classList.toggle('next', i === n);
  });
  TIP = (n < 0 ? `${job.title}: every flag is taken. Pick a new job on the board.` : `${job.title} · next: ${label(n)}, follow the lights on the floor`) + '\n' + KEYS; tip('');
  $('classic').href = jobLink(job);
}
// Give the keyboard back to the room; the console focuses its own prompt.
function release(L) { if (!L) return; L.doc.getElementById('cmd')?.blur(); L.frame.blur(); window.focus(); }

/* ---------- jobs: the board decides what the five desks are used for ---------- */
function setJob(j) {
  if (j !== job) {
    job = j; localStorage.setItem('den_job', j.id); const q = new URLSearchParams(location.search); q.set('job', j.id); history.replaceState(null, '', '?' + q);
    lab?.frame.removeAttribute('id'); lab = null; solved = solvedIn(j); refresh(); useLab();
  }
}
function openJob(j) { setJob(j); leave(); announce(); }
function announce() {
  const j = job, n = nextDesk(); holo?.say(n < 0 ? 'you already own this one. pick another.' : `${j.title}. start at ${label(n)}. follow the lights.`, 'point', 5);
}
/* The intro: the original animation while the room loads, and the choice of what to start with.
 * An address with ?job= skips the choice, so other pages can link straight to one. */
let intro = $('intro'), ready = false, chosen = new URLSearchParams(location.search).has('job');
$('picks').replaceChildren(...jobs.map(j => {
  const b = document.createElement('button'), t = document.createElement('b'), d = document.createElement('span'), p = document.createElement('i'), all = flagsOf(j), n = tally(all, solvedIn(j));
  t.textContent = j.title; d.textContent = j.text; p.textContent = `${n}/${all.length} flags` + (j.tag === 'beginner' ? ' · new here? start with this' : ''); b.append(t, d, p);
  b.onclick = () => { setJob(j); chosen = true; intro.classList.add('chosen'); [...$('picks').children].forEach(x => x.classList.toggle('at', x === b)); enter(); };
  return b;
}));
if (chosen) intro.classList.add('chosen'); if (calm) $('film').pause(); else $('film').play().catch(() => {}); // the poster stays if the browser says no
function enter() {
  if (!ready || !chosen || !intro) return; const i = intro; intro = null; $('film').pause(); i.classList.add('gone'); setTimeout(() => i.remove(), 900);
  const url = new URLSearchParams(location.search); url.set('job', job.id); history.replaceState(null, '', '?' + url); localStorage.setItem('den_job', job.id);
  document.activeElement?.blur(); if (!calm) { place({ x: 2.4, y: 1.65, z: 2.95, yaw: 0.7, pitch: -0.05 }); glide({ ...me, y: EYE }, () => {}); }
  const hello = () => { if (seated === null && !visit) announce(); }; setTimeout(() => holo ? hello() : setTimeout(hello, 2500), 1200);
}
async function useLab() {
  const j = job, L = await (labs[j.id] ??= connect(j)); if (job !== j) return; // picked something else meanwhile
  if (j.store === 'ghl_lab_v4') { L.S.solved = solvedIn(j); L.win.renderLadder(); L.win.updateChips(); } // the two Asterisk jobs share flags
  lab = L; L.frame.id = 'shell'; views.forEach(v => v.screen.redraw());
  if (seated !== null) { own(seated); if (!tween) showShell(); } else { L.tty.show(L.active); release(L); }
}
async function connect(j) {
  const frame = document.createElement('iframe'); frame.className = 'shell'; frame.title = 'Console: ' + j.title; frame.src = '../index.html';
  await new Promise(ok => { frame.onload = ok; document.body.insertBefore(frame, $('lens')); });
  const win = frame.contentWindow, doc = frame.contentDocument;
  for (let n = 0; n < 200 && !win.eval('typeof DATA!=="undefined"&&!!DATA'); n++) await new Promise(r => setTimeout(r, 50));
  const term = doc.getElementById('term'), L = { frame, win, doc, term, A: win.eval('A'), S: win.eval('S'), sessions: [], used: new Set(), active: 0 };
  L.CWD = win.eval('CWD');
  L.tty = makeTerminal(win, { mon: () => L.active, within: (i, fn) => within(L, i, fn), stand, changed: i => { if (L !== lab) return; dirty.add(i); if (dirty.size === 1) queueMicrotask(sync); } });
  const track = L.S.track; win.eval('BOOTED=true'); await win.chooseTrack(j.engine === 'breach' ? 'breach' : 'voice');
  while (!win.eval('env()')) await new Promise(r => setTimeout(r, 50));
  if (track) { L.S.track = track; win.saveState(); } // the classic page keeps its own choice of track
  if (j.engine === 'warmup') L.tasks = await openWarmup(win, () => solvedIn(j));
  L.CWD = win.eval('CWD'); // starting a track replaces it
  win.eval('C').brief = (a, io) => brief(L.active).forEach(l => io.write(l));
  term.replaceChildren(); L.fresh = snapshot(L); // every desk opens with its own brief instead of the common banner
  doc.addEventListener('keydown', e => {
  if (intro) return;
    if (e.key === 'Escape') { e.preventDefault(); stand(); }
    else if (e.altKey && /^Digit[1-5]$/.test(e.code)) { e.preventDefault(); sit(+e.code[5] - 1); }
  }, true);
  return L;
}

/* ---------- moving, sitting, standing ---------- */
const me = { x: 2.2, z: 2.5, yaw: 0.86, pitch: -0.15 }; // just inside the door
// furniture to walk around: [x0, x1, z0, z1], body width included
const BLOCKS = [[-0.92, 1.56, 2.08, 9], [-9, -2.95, 1.25, 9], [3.05, 9, 1.3, 2.45], [-9, 0.5, 2.45, 9]];
let seated = null, tween = null;
const held = new Set();

function seatPose(i) {
  const s = STATIONS[i], v = Math.tan(camera.fov * Math.PI / 360);
  const d = Math.max(SCREEN.h / (2 * v * 0.84), SCREEN.w / (2 * v * camera.aspect * 0.94));
  return { x: s.x + Math.sin(s.ry) * d, y: SCREEN.y - 0.03, z: s.z + Math.cos(s.ry) * d, yaw: s.ry, pitch: 0 };
}
const pose = () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camera.rotation.y, pitch: camera.rotation.x });
function place(p) { camera.position.set(p.x, p.y, p.z); camera.rotation.set(p.pitch, p.yaw, 0); }
function glide(to, done) {
  const from = pose();
  to.yaw = from.yaw + Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  if (calm) { tween = null; place(to); done(); return; }
  tween = { from, to, start: performance.now(), done };
}
/* ---------- places to go besides the desks: 'game', 'board', 'talk' ---------- */
let visit = null;
const fit = (w, h, k) => { const v = Math.tan(camera.fov * Math.PI / 360); return Math.max(h / (2 * v * k), w / (2 * v * camera.aspect * k)); };
function visitPose(where) {
  if (where === 'game') { const d = fit(0.43, 0.344, 0.6), a = 0.254, l = 0.047 + Math.cos(a) * d; return { x: -ROOM.x + 0.39 + l, y: 1.27 + Math.sin(a) * d, z: 1.87, yaw: Math.PI / 2, pitch: -a }; }
  if (where === 'board') return { x: BOARD.x - fit(BOARD.size, BOARD.size, 0.84), y: BOARD.y - 0.02, z: BOARD.z, yaw: -Math.PI / 2, pitch: 0 };
  const dx = me.x - HOLO.x, dz = me.z - HOLO.z, d = Math.hypot(dx, dz) || 1, far = 2.1, x = HOLO.x + dx / d * far, z = HOLO.z + dz / d * far; return { x: Math.max(-3.2, Math.min(3.2, x)), y: 1.5, z: Math.min(2.7, z), yaw: Math.atan2(dx, dz), pitch: -0.2 };
}
function go(where) {
  if (visit === where) return; if (seated !== null) stand(); leave(true); visit = where; held.clear(); document.body.classList.add('visit'); document.body.dataset.visit = where;
  if (where === 'talk') { holo?.attend(true); if (holo) holo.say(mind.greet(), 'idle'); }
  glide(visitPose(where), () => { if (visit !== where) return; if (where === 'game') { game.start('play'); tip('← → to move · space to fire · Esc to leave', 0); } if (where === 'talk') $('say').focus({ preventScroll: true }); });
}
function leave(moving) {
  clearTimeout(onward); if (!visit) return; const was = visit; visit = null; hot = -1; document.body.classList.remove('visit'); delete document.body.dataset.visit; canvas.classList.remove('hot');
  if (was === 'game') game.start('demo'); if (was === 'board') jobBoard.redraw(); if (was === 'talk') { holo?.attend(false); $('say').blur(); } tip('');
  Object.assign(me, { game: { x: -2.6, z: 1.6, yaw: Math.PI / 2, pitch: -0.05 }, board: { x: 2.5, z: 1.6, yaw: -Math.PI / 2 + 0.9, pitch: -0.05 }, talk: { x: camera.position.x, z: camera.position.z, yaw: camera.rotation.y, pitch: -0.05 } }[was]);
  if (!moving) { tween = null; glide({ ...me, y: EYE }, () => {}); }
}
let onward = 0; const mind = makeMind({ done: () => tally(flagsOf(job), solved), total: () => flagsOf(job).length, next: () => nextDesk() < 0 ? null : label(nextDesk()) });
function converse(text) {
  if (!holo || !text.trim()) return; const { text: reply, act } = mind.answer(text); holo.say(reply, ['point', 'shrug', 'cheer', 'dance'].includes(act) ? act : 'idle');
  const log = $('log'); for (const [who, t] of [['you', text], ['ghost', reply]]) { const p = document.createElement('p'); p.className = who; p.textContent = t; log.append(p); } while (log.children.length > 6) log.firstChild.remove(); log.scrollTop = log.scrollHeight;
  if (act === 'music') { setSound(true); sound.music(true); } if (act === 'coffee') { brewed = performance.now() / 1000; sound.coffee(); } if (act === 'phone') sound.phone();
  clearTimeout(onward); // a new line cancels what the last one set in motion
  if (act === 'board' || act === 'game') onward = setTimeout(() => visit === 'talk' && go(act), 3200); if (act === 'bye') onward = setTimeout(() => visit === 'talk' && leave(), 2200);
}
$('chat').onsubmit = e => { e.preventDefault(); const t = $('say').value; $('say').value = ''; converse(t); };
$('say').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') leave(); });
const KEYS = $('tip').textContent; let tipTimer = 0, TIP = KEYS;
function tip(text, secs = 4) { $('tip').textContent = text || TIP; clearTimeout(tipTimer); if (text && secs) tipTimer = setTimeout(() => { $('tip').textContent = TIP; }, secs * 1000); }
const TOUCH = { // what a click does, and what the pointer says about it
  holo: ['Talk to the hologram', () => go('talk')], game: ['PHREAKERS: click to play', () => go('game')], board: ['Job board: pick a CTF', () => go('board')],
  boombox: ['Boombox', () => { const was = soundOn; setSound(true); tip(sound.music(was ? 'next' : true) ? `Now playing: ${sound.title()} · click again for the next tape` : 'Music off · click again to start it'); }],
  phone: ['Payphone', () => { sound.phone(); tip(sound.audible() ? 'The number you have dialed is listening.' : 'You lift the receiver. Turn the sound on to hear it.'); }],
  cat: ['Root, the cat', () => { sound.purr(); tip('Root purrs. She has seen worse operators.'); }], coffee: ['Coffee', () => { brewed = performance.now() / 1000; sound.coffee(); tip('Fresh cup. Back to work.'); }],
};

function sit(i) {
  if (intro) return;
  leave(true);
  if (seated === i) return;
  lab?.frame.classList.remove('on'); own(i); seated = i; document.body.classList.add('seated');
  buttons.forEach((b, n) => b.classList.toggle('at', n === i));
  views.forEach((_, n) => glowRim(n)); bloom.strength = 0.12;
  glide(seatPose(i), showShell);
}
function showShell() {
  if (seated === null || !lab) return;
  camera.updateMatrixWorld();
  const mesh = views[seated].mesh; mesh.updateWorldMatrix(true, false);
  const [a, b] = [[-1, 1], [1, -1]].map(([sx, sy]) => {
    const p = mesh.localToWorld(new T.Vector3(sx * SCREEN.w / 2, sy * SCREEN.h / 2, 0)).project(camera);
    return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
  });
  Object.assign(lab.frame.style, { left: a[0] + 'px', top: a[1] + 'px', width: b[0] - a[0] + 'px', height: b[1] - a[1] + 'px' });
  lab.frame.classList.add('on'); lab.tty.bottom();
  lab.frame.focus(); lab.doc.getElementById('cmd').focus();
}
function stand() {
  if (seated === null) return;
  const s = STATIONS[seated]; views[seated].screen.redraw(); seated = null; views.forEach((_, n) => glowRim(n)); bloom.strength = 0.28;
  lab?.frame.classList.remove('on'); release(lab);
  document.body.classList.remove('seated'); buttons.forEach(b => b.classList.remove('at'));
  Object.assign(me, { x: s.x + Math.sin(s.ry) * 1.5, z: s.z + Math.cos(s.ry) * 1.5, yaw: s.ry, pitch: -0.08 });
  glide({ ...me, y: EYE }, () => {});
}
const buttons = STATIONS.map((s, i) => {
  const b = document.createElement('button'); b.style.marginRight = '8px';
  b.onclick = () => sit(i); $('stations').append(b); return b;
});
$('stand').onclick = () => visit ? leave() : stand();

const PAD = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'f', ArrowUp: 'f', KeyW: 'f', Enter: 'f' };
for (const b of $('pad').children) { b.onpointerdown = e => { e.preventDefault(); game.press(b.dataset.k, true); }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => game.press(b.dataset.k, false); }
const MOVES = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
addEventListener('keydown', e => {
  if (visit === 'game' && PAD[e.code]) { game.press(PAD[e.code], true); e.preventDefault(); return; }
  if (e.key === 'Escape') { if (visit) leave(); else stand(); }
  else if (e.code === 'KeyT' && !visit && seated === null && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go('talk'); }
  else if (/^Digit[1-5]$/.test(e.code) && !e.ctrlKey && !e.metaKey) sit(+e.code[5] - 1);
  else if (MOVES[e.code] && seated === null && !visit) { held.add(MOVES[e.code]); e.preventDefault(); }
});
addEventListener('keyup', e => { held.delete(MOVES[e.code]); if (PAD[e.code]) game.press(PAD[e.code], false); });
addEventListener('blur', () => held.clear());

const targets = [['holo', 0.62, 1.6, 0.62, HOLO.x, 0.9, HOLO.z], ['game', 0.8, 1.75, 0.66, -ROOM.x + 0.4, 0.88, 1.87], ['boombox', 0.46, 0.34, 0.24, -1.02, 0.54, ROOM.z - 0.24], ['phone', 0.42, 0.75, 0.24, -1.22, 1.32, ROOM.z - 0.12], ['cat', 0.46, 0.24, 0.36, 0.33, 0.52, 2.7], ['coffee', 0.4, 0.5, 0.36, ROOM.x - 0.33, 1.05, 1.82]]
  .map(([name, w, h, d, x, y, z]) => { const m = box(scene, w, h, d, x, y, z, new T.MeshBasicMaterial({ visible: false })); m.userData.station = name; m.updateMatrixWorld(); return m; });
boardFace.userData.station = 'board'; targets.push(boardFace);
const ray = new T.Raycaster(); let grab = null;
function aim(e) {
  ray.setFromCamera(new T.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const hit = ray.intersectObjects([...views.map(v => v.mesh), ...targets])[0];
  aim.card = hit?.object === boardFace ? jobs.findIndex((_, i) => { const y = (1 - hit.uv.y) * 1024 - CARD.top - i * (CARD.h + CARD.gap); return y > 0 && y < CARD.h; }) : -1;
  return hit ? hit.object.userData.station : null; // a desk number, or a name in TOUCH
}
canvas.addEventListener('pointerdown', e => { grab = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (seated !== null || tween) return;
  if (visit === 'board') { aim(e); canvas.classList.toggle('hot', aim.card >= 0); if (hot !== aim.card) { hot = aim.card; jobBoard.redraw(); } return; } if (visit === 'game') return;
  if (!grab) { const w = visit ? null : aim(e); canvas.classList.toggle('hot', w !== null); if (w !== aim.last) { aim.last = w; if (TOUCH[w]) tip(TOUCH[w][0], 0); else if (!tipTimer || $('tip').textContent !== TIP) tip(''); } return; }
  if (visit) return;
  const dx = e.clientX - grab.x, dy = e.clientY - grab.y; grab.x = e.clientX; grab.y = e.clientY; grab.moved += Math.abs(dx) + Math.abs(dy);
  const k = e.pointerType === 'touch' ? 0.004 : -0.004; // a mouse turns the head, as in a game; a finger pulls the picture along
  me.yaw += dx * k; me.pitch = Math.max(-1.1, Math.min(1.1, me.pitch + dy * k));
});
canvas.addEventListener('pointerup', e => {
  const tap = grab && grab.moved < 6; grab = null;
  if (!tap || seated !== null || tween) return; const i = aim(e);
  if (visit === 'board') { if (aim.card >= 0) openJob(jobs[aim.card]); } else if (!visit) { if (TOUCH[i]) TOUCH[i][1](); else if (i !== null) sit(i); }
});
canvas.addEventListener('pointercancel', () => { grab = null; });

let roll = 0; // metres that the mouse wheel still has to walk
addEventListener('wheel', e => {
  if (e.ctrlKey || seated !== null || visit || tween || intro) return; e.preventDefault(); // ctrl + wheel is the browser's zoom
  roll = Math.max(-1.5, Math.min(1.5, roll - e.deltaY * [1, 33, 400][e.deltaMode] * 0.0045));
}, { passive: false });
function walk(dt) {
  const f = held.has('f') - held.has('b'), r = held.has('r') - held.has('l');
  if (f || r) step(f, r, 2.4 * dt);
  if (roll) { let d = roll * (1 - Math.exp(-9 * dt)); roll = Math.abs(roll) < 0.004 ? 0 : roll - d; for (; Math.abs(d) > 0.1; d -= Math.sign(d) * 0.1) step(Math.sign(d), 0, 0.1); if (d) step(Math.sign(d), 0, Math.abs(d)); } // short steps, so that nothing is walked through
  place({ ...me, y: EYE });
}
function step(f, r, far) {
  const k = far / Math.hypot(f, r), sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
  me.x += (-sin * f + cos * r) * k; me.z += (-cos * f - sin * r) * k;
  for (const s of STATIONS) { // keep out of the desks
    const dx = me.x - s.x, dz = me.z - s.z, d = Math.hypot(dx, dz);
    if (d < 1 && d > 0) { me.x = s.x + dx / d; me.z = s.z + dz / d; }
  }
  const hx = me.x - HOLO.x, hz = me.z - HOLO.z, hd = Math.hypot(hx, hz); if (hd < 0.85 && hd > 0) { me.x = HOLO.x + hx / hd * 0.85; me.z = HOLO.z + hz / hd * 0.85; }
  for (const [x0, x1, z0, z1] of BLOCKS) if (me.x > x0 && me.x < x1 && me.z > z0 && me.z < z1) {
    const out = [[me.x - x0, 'x', x0], [x1 - me.x, 'x', x1], [me.z - z0, 'z', z0], [z1 - me.z, 'z', z1]].sort((a, b) => a[0] - b[0])[0]; me[out[1]] = out[2];
  }
  me.x = Math.max(-ROOM.x + 0.4, Math.min(ROOM.x - 0.4, me.x));
  if (me.x > 0.95 && me.x < 1.77) me.z = Math.max(-2.1, me.z); // the antenna's tripod
  me.z = Math.max(-ROOM.z + 0.9, Math.min(ROOM.z - 0.4, me.z));
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (seated !== null && !tween) { place(seatPose(seated)); showShell(); }
  if (visit && visit !== 'talk' && !tween) place(visitPose(visit));
}
addEventListener('resize', resize); place({ ...me, y: EYE }); resize();

/* Sound and music start with the first click, unless the visitor has switched them off; the choice is remembered. */
let soundOn = false, wantSound = localStorage.getItem('den_sound') !== 'off';
function setSound(on, keep = true) {
  soundOn = sound.power(on); if (keep) { wantSound = on; localStorage.setItem('den_sound', on ? 'on' : 'off'); }
  $('sound').setAttribute('aria-pressed', soundOn); $('sound').textContent = soundOn ? 'Sound on' : 'Sound off';
}
$('sound').onclick = () => { const on = !soundOn; setSound(on); if (on) sound.music(true); }; 
$('hush').checked = wantSound; $('hush').onchange = e => { wantSound = e.target.checked; localStorage.setItem('den_sound', wantSound ? 'on' : 'off'); };
function firstTouch(e) {
  if (e.target.closest?.('#intro label, #intro a, #sound') || intro && !e.target.closest?.('#picks')) return; // still choosing
  removeEventListener('click', firstTouch, true); removeEventListener('keydown', firstTouch, true); if (wantSound && !soundOn) { setSound(true, false); sound.music(true); }
}
addEventListener('click', firstTouch, true); addEventListener('keydown', firstTouch, true);
const BOX = { x: -1.02, z: ROOM.z - 0.24 };
setInterval(() => { // the music comes from the boombox
  if (!sound.playing()) return; const dx = BOX.x - camera.position.x, dz = BOX.z - camera.position.z, d = Math.hypot(dx, dz) || 1, y = camera.rotation.y;
  sound.hear(Math.max(0, 1 - d / 6), (dx * Math.cos(y) - dz * Math.sin(y)) / d, seated !== null);
}, 200);

let last = 0, blink = 0, drawnAt = 0;
function floorLight() { // where the floor sits in its light image, read off the model's corners
  const p = dryFloor.geometry.attributes.position, u = dryFloor.geometry.attributes.storedUv, at = [0, 1, 2].map(i => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(dryFloor.matrixWorld));
  const from = new T.Matrix3().set(at[0].x, at[1].x, at[2].x, at[0].z, at[1].z, at[2].z, 1, 1, 1).invert(), to = new T.Matrix3().set(u.getX(0), u.getX(1), u.getX(2), u.getY(0), u.getY(1), u.getY(2), 1, 1, 1);
  return to.multiply(from);
}
furnish().then(() => {
  wetFloor.material.uniforms.map.value = tile('concrete', 2, true); wetFloor.material.uniforms.light.value = lightFloor; wetFloor.material.uniforms.toLight.value = floorLight();
  reflectRoom(); setQuality(quality); resize(); $('loading').remove(); ready = true; enter();
  makeHologram(scene, HOLO, { calm, said: t => sound.speak(t, visit === 'talk' && mind.swedish) }).then(h => { holo = h; }, e => console.warn('hologram not loaded', e)); // the room works without it
}).catch(e => { $('loading').textContent = 'The room could not be loaded. Use Classic view below, or reload the page.'; console.error(e); });
renderer.setAnimationLoop(now => {
  if (intro && ready) { last = now; return; } // the film covers everything
  const dt = Math.min(0.05, (now - last) / 1000);
  // Seated: the room is only a backdrop, so draw it 5 times a second.
  if (seated !== null && !tween && now - last < 200) return;
  last = now;
  if (tween) {
    const w = tween; w.t = Math.min(1, Math.max(0, (now - w.start) / 800)); // wall clock, so slow GPUs still arrive on time
    const k = w.t * w.t * (3 - 2 * w.t), p = {};
    for (const key in w.from) p[key] = w.from[key] + (w.to[key] - w.from[key]) * k;
    roll = 0; place(p); if (w.t === 1) { tween = null; w.done(); }
  } else if (seated === null && !visit) walk(dt); else roll = 0;
  if (!calm && now - blink > 90) { blink = now; phase += 0.12; flicker(); scope.redraw(); }
  if (visit === 'game' || (seated === null && !calm && now - drawnAt > 60)) { for (let k = Math.min(0.1, (now - drawnAt) / 1000); k > 0; k -= 1 / 60) game.step(Math.min(k, 1 / 60)); drawnAt = now; arcade.redraw(); }
  animate(now); guide(now);
  holo?.update(now, camera.position, seated !== null || !!visit || !!tween);
  city.update(now);
  if (seated === null && !tween && !visit) watchSpeed(now); else slow.from = 0;
  draw();
});

refresh(); useLab();

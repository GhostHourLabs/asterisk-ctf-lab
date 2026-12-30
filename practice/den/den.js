/* The den: a first-person room around the existing practice console.
 *
 * The room contains NO lab logic. ../index.html runs unmodified in one same-origin
 * iframe and stays the only simulation engine. While you walk, each monitor shows a
 * canvas mirror of its own terminal lines; when you sit down, the real console is
 * laid exactly over that monitor so typing, selection and scrolling are native.
 */
import * as T from './three.min.js';
import { makeTerminal } from './terminal.js';
import { makeHologram } from './hologram.js';

const $ = id => document.getElementById(id);
const canvas = $('room'), frame = $('shell');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CYAN = 0x00e5ff, MAG = 0xff3cc8, GREEN = 0x3dffb0;
const EYE = 1.6, SCREEN = { w: 1.12, h: 0.7, y: 1.24 };
const ROOM = { x: 4, z: 3.2, h: 3.1 };

// Names stay vague on purpose: no protocols, ports or techniques in the room.
const STATIONS = [
  { id: 'recon',  name: 'Recon',      x: -3.45, z: 0.7,  ry: Math.PI / 2 },
  { id: 'cti',    name: 'Signaling',  x: -2.6,  z: -2.2, ry: 0.7 },
  { id: 'sdes',   name: 'Decrypt I',  x: 0,     z: -2.7, ry: 0 },
  { id: 'dtls',   name: 'Decrypt II', x: 2.6,   z: -2.2, ry: -0.7 },
  { id: 'replay', name: 'Replay',     x: 3.45,  z: 0.7,  ry: -Math.PI / 2 },
];
const label = i => '0' + (i + 1) + ' ' + STATIONS[i].name;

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
async function furnish() {
  const [gltf, info] = await Promise.all([new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder).loadAsync('assets/den.glb'), fetch('assets/den.json').then(r => r.json())]);
  const made = {}, meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const g = o.geometry, n = o.material.name;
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
const cityTex = image('city', true); cityTex.flipY = true;
face(scene, 18, 7.03, 0, 1.75, -ROOM.z - 3.6, new T.MeshBasicMaterial({ map: cityTex, color: hdr(0xffffff, 1.5) }));
const rain = drawn(1024, 512, (g, w, h) => {
  const r = (() => { let s = 9; return (a, b = 0) => { s = (s * 16807) % 2147483647; return b + (a - b) * s / 2147483647; }; })();
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const q = r(2.2, 0.5), x = r(w), y = r(h); g.fillStyle = `rgba(190,200,235,${r(0.32, 0.05)})`; g.beginPath(); g.ellipse(x, y, q, q * 1.25, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - q * 0.3, y + q * 0.4, q * 0.5, q * 0.4); }
  for (let i = 0; i < 40; i++) { let x = r(w), y = r(h); g.strokeStyle = `rgba(190,205,240,${r(0.2, 0.06)})`; g.lineWidth = r(2, 1); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 12; k++) { x += r(2.5, -2.5); y += r(16, 6); g.lineTo(x, y); } g.stroke(); }
}).tex;
rain.wrapS = rain.wrapT = T.RepeatWrapping; rain.repeat.set(3, 1.3);
face(scene, WIN.x * 2, WIN.y1 - WIN.y0, 0, (WIN.y0 + WIN.y1) / 2, -ROOM.z - 0.21, new T.MeshBasicMaterial({ map: rain, transparent: true, opacity: 0.7, depthWrite: false }));

/* ---------- things on the walls ---------- */
const paper = (map, k = 0.32) => new T.MeshBasicMaterial({ map, color: new T.Color(k, k * 0.95, k * 0.92) });
const mascot = new T.TextureLoader().load('poster.jpg'); mascot.colorSpace = T.SRGBColorSpace; mascot.anisotropy = 8;
face(scene, 1.3, 1.3, 0.35, 1.62, ROOM.z - 0.025, paper(mascot, 0.75), Math.PI);
const print = (lines, a, b) => drawn(384, 512, (g, w, h) => {
  const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,240,225,.85)'; g.lineWidth = 5; for (let r = 30; r < 150; r += 26) { g.beginPath(); g.arc(w / 2, 190, r, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
  g.fillStyle = '#fff0e0'; g.beginPath(); g.arc(w / 2, 196, 12, 0, 7); g.fill();
  g.font = 'bold 46px "DejaVu Sans Mono",monospace'; g.textAlign = 'center'; lines.forEach((t, i) => g.fillText(t, w / 2, 340 + i * 56));
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, h / 2 - 1, w, 2); g.fillRect(w / 2 - 1, 0, 2, h); // fold marks
}).tex;
face(scene, 0.54, 0.72, -0.7, 1.62, ROOM.z - 0.012, paper(print(['LISTEN', 'FIRST'], '#7a2030', '#2a1030')), Math.PI);
face(scene, 0.54, 0.72, 1.42, 1.62, ROOM.z - 0.012, paper(print(['TRUST', 'NO TONE'], '#0d4a5e', '#1a1038')), Math.PI);
face(scene, 0.77, 0.545, ROOM.x - 0.024, 1.62, 1.74, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: drawn(768, 544, (g, w, h) => { // scribbles only, no hints
  g.lineWidth = 3.5; g.lineCap = 'round'; g.font = 'italic 26px "DejaVu Sans Mono",monospace';
  g.strokeStyle = g.fillStyle = '#1c2c6e'; g.strokeRect(70, 80, 150, 80); g.strokeRect(330, 60, 130, 90); g.beginPath(); g.ellipse(610, 130, 85, 55, 0, 0, 7); g.moveTo(222, 118); g.lineTo(325, 105); g.moveTo(462, 108); g.lineTo(522, 122); g.stroke(); g.fillText('them', 108, 128); g.fillText('?', 385, 115); g.fillText('us', 592, 138);
  g.strokeStyle = g.fillStyle = '#8a1f24'; g.beginPath(); g.moveTo(395, 155); g.bezierCurveTo(380, 240, 470, 250, 440, 320); g.stroke(); g.fillText('who is listening?', 440, 360);
  g.strokeStyle = g.fillStyle = '#222'; for (let i = 0; i < 4; i++) { g.strokeRect(75, 270 + i * 52, 24, 24); if (i < 2) { g.beginPath(); g.moveTo(78, 282 + i * 52); g.lineTo(88, 292 + i * 52); g.lineTo(106, 262 + i * 52); g.stroke(); } } ['coffee', 'read the man page', 'think', 'coffee'].forEach((t, i) => g.fillText(t, 118, 292 + i * 52));
}).tex, color: new T.Color(0.5, 0.5, 0.5) }), -Math.PI / 2);

// The sign lights up letter by letter as flags are recovered.
let solved = {};
const sign = drawn(2048, 320, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.font = 'italic bold 208px "DejaVu Sans Mono",monospace'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const word = 'GHOSTHOURSEC', n = STATIONS.filter(s => solved[s.id]).length;
  const on = Math.round(word.length * n / STATIONS.length), step = 160, x0 = (w - step * word.length) / 2;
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

/* ---------- the arcade cabinet plays by itself ---------- */
const BUG = ['0011100', '0111110', '1101011', '1111111', '0100010', '1010101'];
const game = { t: 0, x: 120, dead: new Set(), shot: null, score: 0 };
const cabinet = group(-ROOM.x + 0.39, 0, 1.87, Math.PI / 2);
const arcade = drawn(360, 288, (g, w, h) => {
  const s = game; s.t++; g.fillStyle = '#05030f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(170,200,255,${0.2 + (i % 5) * 0.12})`; g.fillRect((i * 97) % w, (i * 53 + s.t * (1 + i % 3) * 0.6) % h, 2, 2); }
  const ox = 60 + Math.sin(s.t * 0.04) * 38, oy = 52 + (s.t * 0.06) % 30, at = i => [ox + (i % 7) * 32, oy + Math.floor(i / 7) * 26];
  for (let i = 0; i < 28; i++) if (!s.dead.has(i)) { const [x, y] = at(i); g.fillStyle = ['#ff3cc8', '#ffc857', '#3dffb0', '#00e5ff'][Math.floor(i / 7)]; BUG.forEach((row, r) => [...row].forEach((c, k) => { if (c === '1' && !(r === 5 && (s.t >> 3) % 2)) g.fillRect(x + k * 3, y + r * 3, 3, 3); })); }
  const goal = [...Array(28).keys()].filter(i => !s.dead.has(i)).at(-1); if (goal === undefined) s.dead.clear(); else s.x += Math.max(-4, Math.min(4, at(goal)[0] + 10 - s.x));
  if (!s.shot) s.shot = [s.x, 246]; else { s.shot[1] -= 11; g.fillStyle = '#fff'; g.fillRect(s.shot[0] - 1, s.shot[1], 3, 9); for (let i = 27; i >= 0; i--) { const [x, y] = at(i); if (!s.dead.has(i) && Math.abs(x + 10 - s.shot[0]) < 13 && Math.abs(y + 9 - s.shot[1]) < 10) { s.dead.add(i); s.score += 10; s.shot = null; break; } } if (s.shot && s.shot[1] < 24) s.shot = null; }
  g.fillStyle = '#7dffce'; g.fillRect(s.x - 11, 256, 22, 6); g.fillRect(s.x - 3, 249, 6, 8);
  g.font = 'bold 15px "DejaVu Sans Mono",monospace'; g.fillStyle = '#d7f6ff'; g.textAlign = 'left'; g.fillText('SCORE ' + String(s.score).padStart(5, '0'), 12, 20); g.textAlign = 'right'; g.fillText('DEMO', w - 12, 20); g.textAlign = 'left';
});
const tube = face(cabinet, 0.43, 0.344, 0, 1.27, 0.047, new T.MeshBasicMaterial({ map: arcade.tex, color: 0xdddddd })); tube.rotation.order = 'YXZ'; tube.rotation.x = -0.254;
face(cabinet, 0.54, 0.145, 0, 1.645, 0.194, new T.MeshBasicMaterial({ color: hdr(0xffffff, 1.05), map: drawn(540, 145, (g, w, h) => {
  const f = g.createLinearGradient(0, 0, w, 0); f.addColorStop(0, '#3a0b52'); f.addColorStop(1, '#07345e'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.font = 'italic bold 58px "DejaVu Sans Mono",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ff3cc8'; g.fillText('PHREAKERS', w / 2 - 3, h / 2 + 2); g.fillStyle = '#eafcff'; g.fillText('PHREAKERS', w / 2, h / 2);
}).tex }));

let holo = null; const HOLO = { x: 0, y: 0.147, z: 0.45 };
let lab = null;      // { win, doc, term, A, S, CWD }
const used = new Set(), dirty = new Set(); // monitors someone has sat at; monitors to repaint
let active = 0;      // workstation that owns the shell right now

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
    c.fillStyle = solved[s.id] ? '#0d3a28' : '#d8d4c4'; c.fillRect(0, 0, w, h); c.font = 'bold 40px "DejaVu Sans Mono",monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = solved[s.id] ? '#7dffce' : '#16161a'; c.fillText(label(i) + (solved[s.id] ? '  ✓' : ''), w / 2, h / 2 + 2);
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
const sessions = []; // per-workstation shell position; files and progress are shared
const copy = o => JSON.parse(JSON.stringify(o));

function paintScreen(c, w, h, i) {
  c.fillStyle = '#101010'; c.fillRect(0, 0, w, h); c.textBaseline = 'top';
  if (!lab || !used.has(i)) { // nobody has sat here yet
    const sky = c.createLinearGradient(0, 0, w, h); sky.addColorStop(0, '#0c1740'); sky.addColorStop(0.55, '#251548'); sky.addColorStop(1, '#4a1742'); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(160,190,255,.10)'; c.lineWidth = 2; for (let r = 60; r < 900; r += 46) { c.beginPath(); c.arc(w * 0.78, h * 1.05, r, 0, 7); c.stroke(); }
    c.textAlign = 'center'; c.fillStyle = '#e6ecff'; c.font = '300 128px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillText(new Date().toTimeString().slice(0, 5), w / 2, 190);
    c.font = '30px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillStyle = 'rgba(214,224,255,.75)'; c.fillText(label(i), w / 2, 345); c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(w / 2 - 130, 412, 260, 44); c.fillStyle = 'rgba(230,236,255,.7)'; c.font = '20px "DejaVu Sans",Inter,"Segoe UI",sans-serif'; c.fillText('sit down to unlock', w / 2, 424);
    c.textAlign = 'left'; return;
  }
  c.fillStyle = '#2d2d2d'; c.fillRect(0, 0, w, 34); c.fillStyle = '#d6d6d6'; c.font = '600 17px "DejaVu Sans","Segoe UI",sans-serif'; c.textAlign = 'center'; c.fillText(lab.tty.title(i), w / 2, 8); c.textAlign = 'left';
  c.font = '19px "DejaVu Sans Mono",monospace'; const cw = c.measureText('M').width, rows = lab.tty.rows(i, Math.floor((w - 20) / cw), Math.floor((h - 46) / 24));
  rows.forEach((row, r) => row.forEach(([t, ink, at]) => { c.fillStyle = ink; c.fillText(t, 10 + at * cw, 41 + r * 24); }));
  const last = rows.at(-1), end = last.length ? last.at(-1)[2] + last.at(-1)[0].length : 0;
  c.strokeStyle = '#d3d7cf'; c.lineWidth = 1.5; c.strokeRect(10 + end * cw, 40 + (rows.length - 1) * 24, cw, 21);
}
const SESSION = ['box', 'mode', 'ami', 'rsup', 'hop'];
function snapshot() { const s = { cwd: copy(lab.CWD) }; SESSION.forEach(k => s[k] = copy(lab.A[k])); return s; }
function swap(i) {
  sessions[active] = snapshot();
  const s = copy(sessions[i] || sessions.fresh);
  SESSION.forEach(k => lab.A[k] = s[k]); Object.assign(lab.CWD, s.cwd); active = i;
}
// Let something that belongs to workstation i happen there, even if you have moved on.
function within(i, fn) {
  if (i === active) return fn();
  const here = active; swap(i);
  try { return fn(); } finally { swap(here); }
}
function own(i) { // hand the shell to workstation i
  if (!lab) return;
  if (i !== active) { const from = active; lab.tty.leave(from); swap(i); lab.tty.enter(i); lab.win.setPS1(); views[from].screen.redraw(); }
  lab.tty.show(i);
}
// Up close the neon frame would drown the text, so it dims for whoever sits there.
function glowRim(i) { views[i].rim.color.copy(hdr(solved[STATIONS[i].id] ? GREEN : EDGE[i], seated === i ? 0.5 : 2)); views[i].light.intensity = solved[STATIONS[i].id] ? 0.5 : 0.12; }
function sync() {
  dirty.forEach(i => views[i].screen.redraw()); dirty.clear();
  const now = lab.S.solved || {};
  if (JSON.stringify(now) === JSON.stringify(solved)) return;
  const before = Object.values(solved).filter(Boolean).length; solved = copy(now); sign.redraw();
  const done = STATIONS.filter(s => solved[s.id]).length; if (done > before) holo?.solved(done, STATIONS.length);
  views.forEach((v, i) => {
    const ok = !!solved[STATIONS[i].id];
    glowRim(i); v.light.color.set(ok ? GREEN : EDGE[i]); v.tag.redraw();
    buttons[i].classList.toggle('done', ok);
  });
}
// Give the keyboard back to the room; the console focuses its own prompt.
function release(doc) { doc.getElementById('cmd')?.blur(); frame.blur(); window.focus(); }
async function connect() {
  const win = frame.contentWindow, doc = frame.contentDocument;
  for (let n = 0; n < 200 && !win.eval('typeof DATA!=="undefined"&&!!DATA'); n++) await new Promise(r => setTimeout(r, 50));
  const term = doc.getElementById('term');
  lab = { win, doc, term, A: win.eval('A'), S: win.eval('S'), CWD: win.eval('CWD') };
  lab.tty = makeTerminal(win, { mon: () => active, within, stand, changed: i => { dirty.add(i); if (dirty.size === 1) queueMicrotask(sync); } });
  win.eval('BOOTED=true'); await win.chooseTrack('voice');
  while (!win.eval('env()')) await new Promise(r => setTimeout(r, 50));
  lab.CWD = win.eval('CWD'); // starting a track replaces it
  release(doc);
  sessions.fresh = snapshot();
  doc.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); stand(); }
    else if (e.altKey && /^Digit[1-5]$/.test(e.code)) { e.preventDefault(); sit(+e.code[5] - 1); }
  }, true);
  lab.tty.show(active); sync();
  if (seated !== null && !tween) showShell();
}

/* ---------- moving, sitting, standing ---------- */
const me = { x: -1.45, z: 2.25, yaw: -0.42, pitch: -0.1 };
// furniture to walk around: [x0, x1, z0, z1], body width included
const BLOCKS = [[-0.92, 1.56, 2.08, 9], [-9, -2.95, 1.25, 9], [3.05, 9, 1.3, 2.45], [-9, -1.2, 2.45, 9]];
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
function sit(i) {
  if (seated === i) return;
  frame.classList.remove('on'); used.add(i); own(i); seated = i; document.body.classList.add('seated');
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
  Object.assign(frame.style, { left: a[0] + 'px', top: a[1] + 'px', width: b[0] - a[0] + 'px', height: b[1] - a[1] + 'px' });
  frame.classList.add('on'); lab.tty.bottom();
  frame.focus(); lab.doc.getElementById('cmd').focus();
}
function stand() {
  if (seated === null) return;
  const s = STATIONS[seated]; views[seated].screen.redraw(); seated = null; views.forEach((_, n) => glowRim(n)); bloom.strength = 0.28;
  frame.classList.remove('on'); release(frame.contentDocument);
  document.body.classList.remove('seated'); buttons.forEach(b => b.classList.remove('at'));
  Object.assign(me, { x: s.x + Math.sin(s.ry) * 1.5, z: s.z + Math.cos(s.ry) * 1.5, yaw: s.ry, pitch: -0.08 });
  glide({ ...me, y: EYE }, () => {});
}
const buttons = STATIONS.map((s, i) => {
  const b = document.createElement('button'); b.textContent = label(i); b.style.marginRight = '8px';
  b.onclick = () => sit(i); $('stations').append(b); return b;
});
$('stand').onclick = stand;

const MOVES = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
addEventListener('keydown', e => {
  if (e.key === 'Escape') stand();
  else if (/^Digit[1-5]$/.test(e.code) && !e.ctrlKey && !e.metaKey) sit(+e.code[5] - 1);
  else if (MOVES[e.code] && seated === null) { held.add(MOVES[e.code]); e.preventDefault(); }
});
addEventListener('keyup', e => held.delete(MOVES[e.code]));
addEventListener('blur', () => held.clear());

const touch = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 1.6, 12), new T.MeshBasicMaterial({ visible: false })); touch.position.set(HOLO.x, 0.9, HOLO.z); touch.userData.station = 'holo'; scene.add(touch); touch.updateMatrixWorld();
const ray = new T.Raycaster(); let grab = null;
function aim(e) {
  ray.setFromCamera(new T.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const hit = ray.intersectObjects([...views.map(v => v.mesh), touch])[0];
  return hit ? hit.object.userData.station : null; // a number, or 'holo'
}
canvas.addEventListener('pointerdown', e => { grab = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (seated !== null || tween) return;
  if (!grab) { canvas.classList.toggle('hot', aim(e) !== null); return; }
  const dx = e.clientX - grab.x, dy = e.clientY - grab.y; grab.x = e.clientX; grab.y = e.clientY; grab.moved += Math.abs(dx) + Math.abs(dy);
  me.yaw += dx * 0.004; me.pitch = Math.max(-1.1, Math.min(1.1, me.pitch + dy * 0.004));
});
canvas.addEventListener('pointerup', e => {
  const tap = grab && grab.moved < 6; grab = null;
  if (tap && seated === null && !tween) { const i = aim(e); if (i === 'holo') holo?.poke(); else if (i !== null) sit(i); }
});
canvas.addEventListener('pointercancel', () => { grab = null; });

function walk(dt) {
  const f = held.has('f') - held.has('b'), r = held.has('r') - held.has('l');
  if (f || r) {
    const k = 2.4 * dt / Math.hypot(f, r), sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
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
    me.z = Math.max(-ROOM.z + 0.9, Math.min(ROOM.z - 0.4, me.z));
  }
  place({ ...me, y: EYE });
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (seated !== null && !tween) { place(seatPose(seated)); showShell(); }
}
addEventListener('resize', resize); place({ ...me, y: EYE }); resize();

/* ---------- sound: off until asked for; everything is synthesised ---------- */
let audio = null;
function blip() { // the hologram's voice
  if (audio?.state !== 'running') return;
  for (let i = 0; i < 7; i++) { const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * 0.07; o.type = 'square'; o.frequency.value = 180 + Math.random() * 260; v.gain.setValueAtTime(0.018, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.07); }
}
$('sound').onclick = () => {
  if (!audio) {
    audio = new AudioContext(); const b = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const [type, f, q, vol] of [['bandpass', 1500, 0.4, 0.035], ['lowpass', 150, 0.8, 0.16], ['bandpass', 420, 6, 0.03]]) { // rain, ventilation, server fans
      const n = audio.createBufferSource(), k = audio.createBiquadFilter(), v = audio.createGain(); n.buffer = b; n.loop = true; k.type = type; k.frequency.value = f; k.Q.value = q; v.gain.value = vol; n.connect(k).connect(v).connect(audio.destination); n.start(0, Math.random() * 3);
    }
  } else if (audio.state === 'running') audio.suspend(); else audio.resume();
  const on = $('sound').getAttribute('aria-pressed') !== 'true'; $('sound').setAttribute('aria-pressed', on); $('sound').textContent = on ? 'Sound on' : 'Sound off';
};

let last = 0, blink = 0;
function floorLight() { // where the floor sits in its light image, read off the model's corners
  const p = dryFloor.geometry.attributes.position, u = dryFloor.geometry.attributes.storedUv, at = [0, 1, 2].map(i => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(dryFloor.matrixWorld));
  const from = new T.Matrix3().set(at[0].x, at[1].x, at[2].x, at[0].z, at[1].z, at[2].z, 1, 1, 1).invert(), to = new T.Matrix3().set(u.getX(0), u.getX(1), u.getX(2), u.getY(0), u.getY(1), u.getY(2), 1, 1, 1);
  return to.multiply(from);
}
furnish().then(() => {
  wetFloor.material.uniforms.map.value = tile('concrete', 2, true); wetFloor.material.uniforms.light.value = lightFloor; wetFloor.material.uniforms.toLight.value = floorLight();
  reflectRoom(); setQuality(quality); resize(); $('loading').remove();
  makeHologram(scene, HOLO, { calm, said: blip }).then(h => { holo = h; }, e => console.warn('hologram not loaded', e)); // the room works without it
}).catch(e => { $('loading').textContent = 'The room could not be loaded. Use Classic view below, or reload the page.'; console.error(e); });
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - last) / 1000);
  // Seated: the room is only a backdrop, so draw it 5 times a second.
  if (seated !== null && !tween && now - last < 200) return;
  last = now;
  if (tween) {
    const w = tween; w.t = Math.min(1, Math.max(0, (now - w.start) / 800)); // wall clock, so slow GPUs still arrive on time
    const k = w.t * w.t * (3 - 2 * w.t), p = {};
    for (const key in w.from) p[key] = w.from[key] + (w.to[key] - w.from[key]) * k;
    place(p); if (w.t === 1) { tween = null; w.done(); }
  } else if (seated === null) walk(dt);
  if (!calm && now - blink > 90) { blink = now; phase += 0.12; flicker(); scope.redraw(); if (seated === null) arcade.redraw(); }
  holo?.update(now, camera.position, seated !== null || !!tween);
  if (!calm) rain.offset.y = (now * 0.000006) % 1;
  if (seated === null && !tween) watchSpeed(now); else slow.from = 0;
  draw();
});

if (frame.contentDocument.readyState === 'complete' && frame.contentWindow.location.href !== 'about:blank') connect();
else frame.addEventListener('load', connect, { once: true });

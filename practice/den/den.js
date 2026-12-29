/* The den: a first-person room around the existing practice console.
 *
 * The room contains NO lab logic. ../index.html runs unmodified in one same-origin
 * iframe and stays the only simulation engine. While you walk, each monitor shows a
 * canvas mirror of its own terminal lines; when you sit down, the real console is
 * laid exactly over that monitor so typing, selection and scrolling are native.
 */
import * as T from './three.min.js';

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
scene.fog = new T.FogExp2(0x070818, 0.045);
const camera = new T.PerspectiveCamera(65, 1, 0.05, 40);
camera.rotation.order = 'YXZ';

/* ---------- helpers ---------- */
const hdr = (hex, k = 2.4) => new T.Color(hex).multiplyScalar(hex === MAG ? k * 1.7 : k); // brighter than white, so bloom picks it up
const neon = (hex, k) => new T.MeshBasicMaterial({ color: hdr(hex, k) });
const std = (color, roughness, metalness, more) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
function add(parent, geo, mat, x = 0, y = 0, z = 0) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; }
const box = (p, w, h, d, x, y, z, mat) => add(p, new T.BoxGeometry(w, h, d), mat, x, y, z);
const soft = (p, w, h, d, x, y, z, mat, r = 0.012) => add(p, new T.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat, x, y, z);
const rod = (p, r, h, x, y, z, mat, r2 = r) => add(p, new T.CylinderGeometry(r2, r, h, 20), mat, x, y, z);
function tube(parent, pts, r, mat, seg = 40) {
  return add(parent, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), seg, r, 8), mat);
}
function drawn(w, h, paint, data) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new T.CanvasTexture(c); if (!data) tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const redraw = () => { paint(c.getContext('2d'), w, h); tex.needsUpdate = true; };
  redraw(); return { tex, redraw };
}
let seed = 7; // fixed seed: the room looks the same on every visit
const rnd = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (a - b) * (seed / 2147483647); };
const pick = list => list[Math.floor(rnd(list.length))];
const css = hex => '#' + hex.toString(16).padStart(6, '0');

/* Circuit-board traces: 45-degree runs that end in a ring, as on the hub's animation. */
function traces(g, x, y, dx, dy, n, color, len, gap = 16) {
  g.strokeStyle = g.shadowColor = color; g.shadowBlur = 9; g.lineWidth = 2.2; g.lineJoin = 'round';
  const bend = rnd(1) > 0.5 ? 1 : -1, runs = [rnd(0.42, 0.25), rnd(0.42, 0.25), 0.2], hop = len * 0.13; // one bend per bundle keeps the lines parallel
  for (let i = 0; i < n; i++) {
    let px = x - dy * i * gap, py = y + dx * i * gap;
    g.beginPath(); g.moveTo(px, py);
    for (let s = 0; s < 3; s++) {
      const a = len * runs[s] + (s === 2 ? len * rnd(0.3) : (bend * (s ? -1 : 1) * i * gap) * 0.41), b = hop;
      px += dx * a; py += dy * a; g.lineTo(px, py);
      if (s < 2) { const t = s ? -bend : bend; px += (dx - dy * t) * b; py += (dy + dx * t) * b; g.lineTo(px, py); }
    }
    g.stroke(); g.beginPath(); g.arc(px + dx * 5, py + dy * 5, 5, 0, 7); g.stroke();
  }
  g.shadowBlur = 0;
}
/* Dark metal wall panels. The same drawing also drives roughness and relief. */
function panels(g, w, h) {
  g.fillStyle = '#8a8a90'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd(1) > 0.5 ? '255,255,255' : '0,0,0'},${rnd(0.06)})`; g.fillRect(rnd(w), rnd(h), rnd(40, 2), 1.5); }
  for (let i = 0; i < 26; i++) { const x = rnd(w), l = rnd(260, 40), s = g.createLinearGradient(0, 0, 0, l); s.addColorStop(0, 'rgba(0,0,0,.3)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.translate(x, pick([0, h / 2])); g.fillStyle = s; g.fillRect(0, 0, rnd(16, 3), l); g.restore(); }
  for (let x = 0; x < w; x += w / 4) for (let y = 0; y < h; y += h / 2) {
    g.strokeStyle = '#17171a'; g.lineWidth = 7; g.strokeRect(x, y, w / 4, h / 2);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.strokeRect(x + 6, y + 6, w / 4 - 12, h / 2 - 12);
    g.fillStyle = '#2a2a30'; for (const [a, b] of [[20, 20], [w / 4 - 20, 20], [20, h / 2 - 20], [w / 4 - 20, h / 2 - 20]]) { g.beginPath(); g.arc(x + a, y + b, 5, 0, 7); g.fill(); }
  }
}

/* ---------- light and materials ---------- */
{ // a tiny neon studio, only used for reflections in metal and plastic
  const studio = new T.Scene(); studio.background = new T.Color(0x05060d);
  box(studio, 0.2, 3, 8, -5, 1, 0, neon(MAG, 5)); box(studio, 0.2, 3, 8, 5, 1, 0, neon(CYAN, 5));
  box(studio, 5, 0.1, 1, 0, 4, 0, neon(0x8fa8ff, 4)); box(studio, 7, 2, 0.1, 0, 1, -5, neon(0x4030a0, 2));
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(studio, 0.03).texture; pm.dispose();
}
scene.environmentIntensity = 0.5;
scene.add(new T.HemisphereLight(0x7d8fd0, 0x3a1c58, 0.95));
function lamp(hex, power, x, y, z, reach = 7) { const l = new T.PointLight(hex, power, reach, 1.7); l.position.set(x, y, z); scene.add(l); return l; }
lamp(MAG, 11, -3.2, 2.5, 0.3); lamp(CYAN, 9, 3.2, 2.5, 0.3); lamp(0x8a7bff, 7, 0, 2.7, 1.2);

const plate = drawn(1024, 512, panels), relief = drawn(1024, 512, panels, true);
for (const t of [plate.tex, relief.tex]) { t.wrapS = t.wrapT = T.RepeatWrapping; }
const M = {
  wall: std(0x3b3f55, 0.62, 0.55, { map: plate.tex, bumpMap: relief.tex, bumpScale: 2.5 }),
  frame: std(0x14151c, 0.45, 0.7), metal: std(0x5a6072, 0.32, 0.9), black: std(0x0d0e13, 0.42, 0.3),
  desk: std(0x1d1c24, 0.34, 0.45), leather: std(0x17151d, 0.55, 0.05), rubber: std(0x16171b, 0.75, 0),
  tape: std(0xd9a514, 0.55, 0), mug: std(0xb9bcc8, 0.25, 0.05), grey: std(0x4d515c, 0.7, 0),
};

/* ---------- shell of the room ---------- */
const WIN = { x: 3.1, y0: 1.0, y1: 2.32 };
{ // Floor drawing at 256 px per metre: rubber grid, plates, traces, light pools and contact shadows
  const S = 256, W = ROOM.x * 2 * S, H = ROOM.z * 2 * S;
  const at = (x, z) => [(x + ROOM.x) * S, (z + ROOM.z) * S];
  const pool = (g, x, z, r, color) => { const [a, b] = at(x, z), f = g.createRadialGradient(a, b, 0, a, b, r * S); f.addColorStop(0, color); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H); };
  var floorTex = drawn(W, H, g => {
    g.fillStyle = '#0c0e18'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(150,170,220,.055)'; for (let y = 0; y < H; y += 10) for (let x = (y / 10 % 2) * 5; x < W; x += 10) g.fillRect(x, y, 5, 4);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(190,200,255,${rnd(0.03)})`; g.fillRect(rnd(W), rnd(H), rnd(90, 6), rnd(3, 1)); }
    g.lineWidth = 5; g.strokeStyle = '#04050a'; for (let x = 0; x <= W; x += S) for (let y = 0; y <= H; y += S) g.strokeRect(x, y, S, S);
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(160,180,255,.14)'; for (let x = 0; x <= W; x += S) for (let y = 0; y <= H; y += S) g.strokeRect(x + 4, y + 4, S - 8, S - 8);
    pool(g, -3.4, 0.4, 3, 'rgba(255,40,180,.20)'); pool(g, 3.4, 0.4, 3, 'rgba(0,200,255,.18)'); pool(g, 0, -2.2, 2.6, 'rgba(110,80,255,.16)');
    const lead = [CYAN, MAG, CYAN, MAG, CYAN];
    STATIONS.forEach((s, i) => { // one bundle of traces runs out from every desk
      g.save(); g.translate(...at(s.x, s.z)); g.rotate(-s.ry); traces(g, 40, 0.75 * S, 0, 1, 5, css(lead[i]), 1.25 * S, 17); g.restore();
    });
    const [cx, cy] = at(0, 0.75); g.lineWidth = 4; g.strokeStyle = g.shadowColor = css(CYAN); g.shadowBlur = 14;
    for (const r of [150, 172]) { g.beginPath(); for (let k = 0; k <= 6; k++) g.lineTo(cx + r * Math.cos(k * Math.PI / 3), cy + r * Math.sin(k * Math.PI / 3)); g.stroke(); g.strokeStyle = 'rgba(0,229,255,.35)'; }
    g.shadowBlur = 0;
    const shade = (x, z, ry, w, d) => { g.save(); g.translate(...at(x, z)); g.rotate(-ry); g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 60; g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(-w * S / 2, -d * S / 2, w * S, d * S); g.restore(); };
    STATIONS.forEach(s => shade(s.x + Math.sin(s.ry) * 0.1, s.z + Math.cos(s.ry) * 0.1, s.ry, 1.45, 0.6));
    for (const s of [-1, 1]) shade(s * 3.62, -0.72, 0, 0.6, 0.6);
  }).tex;
}
const floorGeo = new T.PlaneGeometry(ROOM.x * 2, ROOM.z * 2);
const dryFloor = add(scene, floorGeo, new T.MeshBasicMaterial({ map: floorTex, color: hdr(0xffffff, 1.25) })); // when reflections are off
dryFloor.rotation.x = -Math.PI / 2;
const wetFloor = new T.Reflector(floorGeo, { textureWidth: 1024, textureHeight: 640, multisample: 0, shader: {
  name: 'WetFloor',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, map: { value: null } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vR; varying vec2 vUv; varying vec3 vW;
    void main(){ vUv = uv; vR = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse, map; varying vec4 vR; varying vec2 vUv; varying vec3 vW;
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    void main(){
      vec3 base = texture2D(map, vUv).rgb * 1.25;
      float damp = smoothstep(.42, .66, n(vW.xz * 1.7) * .7 + n(vW.xz * 5.) * .3); // puddles are sharp, dry rubber is dull
      vec2 uv = vR.xy / vR.w + (n(vW.xz * 22.) - .5) * mix(.004, .0008, damp);
      float r = mix(.011, .0016, damp); vec3 refl = vec3(0.);
      for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) refl += min(texture2D(tDiffuse, uv + vec2(x, y * 2) * r).rgb, vec3(4.));
      refl /= 25.;
      float graze = pow(1. - max(normalize(cameraPosition - vW).y, 0.), 3.);
      gl_FragColor = vec4(base + refl * mix(.10, .42, damp) * (.45 + graze), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` } });
wetFloor.material.uniforms.map.value = floorTex; wetFloor.rotation.x = -Math.PI / 2; scene.add(wetFloor);

function wall(w, h, x, y, z, ry) {
  const geo = new T.PlaneGeometry(w, h), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3.2, uv.getY(i) * h / 3.1);
  const m = add(scene, geo, M.wall, x, y, z); m.rotation.y = ry; return m;
}
const RX = ROOM.x, RZ = ROOM.z, RH = ROOM.h;
wall(RZ * 2, RH, -RX, RH / 2, 0, Math.PI / 2); wall(RZ * 2, RH, RX, RH / 2, 0, -Math.PI / 2); wall(RX * 2, RH, 0, RH / 2, RZ, Math.PI);
wall(RX * 2, WIN.y0, 0, WIN.y0 / 2, -RZ, 0); wall(RX * 2, RH - WIN.y1, 0, (RH + WIN.y1) / 2, -RZ, 0);
for (const s of [-1, 1]) wall(RX - WIN.x, WIN.y1 - WIN.y0, s * (RX + WIN.x) / 2, (WIN.y0 + WIN.y1) / 2, -RZ, 0);
add(scene, new T.PlaneGeometry(RX * 2, RZ * 2), std(0x15161f, 0.8, 0.3), 0, RH, 0).rotation.x = Math.PI / 2;
for (let z = -2.4; z <= 2.5; z += 1.2) box(scene, RX * 2, 0.16, 0.1, 0, RH - 0.08, z, M.frame); // ceiling beams
for (const x of [-1.9, 1.9]) { const d = rod(scene, 0.13, RZ * 2, x, RH - 0.3, 0, M.metal); d.rotation.x = Math.PI / 2; for (let z = -2.6; z < 3; z += 1.3) { const c = rod(scene, 0.145, 0.06, x, RH - 0.3, z, M.frame); c.rotation.x = Math.PI / 2; } }
for (const s of [-1, 1]) { // neon tubes in their holders, and skirting light
  const color = s < 0 ? MAG : CYAN;
  const t = rod(scene, 0.018, RZ * 1.7, s * (RX - 0.09), RH - 0.42, 0, neon(color, 3.2)); t.rotation.x = Math.PI / 2;
  for (const z of [-2.5, 0, 2.5]) box(scene, 0.1, 0.06, 0.05, s * (RX - 0.05), RH - 0.42, z, M.frame);
  box(scene, 0.015, 0.015, RZ * 2, s * (RX - 0.02), 0.09, 0, neon(color, 1.5));
}

/* ---------- the city outside, seen through wet glass ---------- */
{
  const city = drawn(4096, 1536, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#080a1c'); sky.addColorStop(0.6, '#1b1440'); sky.addColorStop(1, '#4a1c5c'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let layer = 0; layer < 3; layer++) {
      for (let x = -40; x < w;) {
        const bw = rnd(130, 55), bh = h * rnd([0.8, 0.68, 0.5][layer], [0.4, 0.3, 0.15][layer]), y = h - bh;
        g.fillStyle = ['#1a1740', '#100f2a', '#080818'][layer]; g.fillRect(x, y, bw, bh);
        const tone = pick(['#ffcf7a', '#7ad8ff', '#c79bff', '#ff8ad0']);
        for (let yy = y + 8; yy < h; yy += 12) for (let xx = x + 7; xx < x + bw - 7; xx += 9) if (rnd(1) < [0.3, 0.26, 0.2][layer]) { g.globalAlpha = rnd(0.95, 0.25); g.fillStyle = rnd(1) < 0.8 ? tone : '#fff'; g.fillRect(xx, yy, 4, 5); }
        g.globalAlpha = 1; g.shadowBlur = 22;
        if (rnd(1) < 0.4) { const c = pick([css(MAG), css(CYAN), '#8a5bff', '#ff5a4d']); g.fillStyle = g.shadowColor = c; if (rnd(1) < 0.5) g.fillRect(x + bw * 0.3, y + 20, rnd(16, 8), bh * 0.35); else g.fillRect(x + 6, y + 6, bw - 12, 5); }
        if (rnd(1) < 0.25) { g.fillStyle = g.shadowColor = '#ff4040'; g.fillRect(x + bw / 2, y - 26, 3, 26); g.beginPath(); g.arc(x + bw / 2 + 1, y - 27, 4, 0, 7); g.fill(); }
        g.shadowBlur = 0; x += bw + rnd(14);
      }
      g.fillStyle = 'rgba(90,40,130,.13)'; g.fillRect(0, 0, w, h); // haze between the layers
    }
    g.filter = 'blur(2px)'; g.drawImage(g.canvas, 0, 0); g.filter = 'none'; // out of focus behind the glass
  });
  add(scene, new T.PlaneGeometry(15, 5.6), new T.MeshBasicMaterial({ map: city.tex, color: hdr(0xffffff, 1.35), fog: false }), 0, 2.1, -RZ - 3.6);
  const drops = drawn(1024, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(200,215,255,${rnd(0.5, 0.08)})`; g.beginPath(); g.ellipse(rnd(w), rnd(h), rnd(2.4, 0.6), rnd(3.4, 0.8), 0, 0, 7); g.fill(); }
    for (let i = 0; i < 46; i++) { const x = rnd(w), y = rnd(h), l = rnd(150, 30), s = g.createLinearGradient(0, y, 0, y + l); s.addColorStop(0, 'rgba(200,215,255,0)'); s.addColorStop(1, 'rgba(215,228,255,.5)'); g.fillStyle = s; g.fillRect(x, y, 1.8, l); }
  });
  drops.tex.wrapS = drops.tex.wrapT = T.RepeatWrapping; drops.tex.repeat.set(2, 1);
  var rain = drops.tex;
  const mid = (WIN.y0 + WIN.y1) / 2, wh = WIN.y1 - WIN.y0;
  add(scene, new T.PlaneGeometry(WIN.x * 2, wh), new T.MeshBasicMaterial({ map: rain, transparent: true, opacity: 0.55, depthWrite: false }), 0, mid, -RZ - 0.06);
  for (const y of [WIN.y0, WIN.y1]) soft(scene, WIN.x * 2 + 0.16, 0.1, 0.2, 0, y, -RZ, M.frame);
  for (const x of [-WIN.x, -1.55, 0, 1.55, WIN.x]) soft(scene, 0.08, wh, 0.18, x, mid, -RZ, M.frame);
}

/* ---------- wall art ---------- */
function decal(w, h, x, y, z, ry, paint, px = 256, k = 1.5) {
  const d = drawn(Math.round(w * px), Math.round(h * px), paint);
  const m = add(scene, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: d.tex, transparent: true, color: hdr(0xffffff, k), depthWrite: false }), x, y, z);
  m.rotation.y = ry; return m;
}
decal(2.6, 1.7, RX - 0.015, 1.75, 1.55, -Math.PI / 2, (g, w, h) => { traces(g, 40, 30, 0, 1, 8, css(CYAN), h * 0.62, 26); traces(g, w - 60, h * 0.25, -1, 0, 5, css(CYAN), w * 0.34, 24); });
decal(1.9, 1.5, -RX + 0.015, 1.7, 2.1, Math.PI / 2, (g, w, h) => { traces(g, w - 70, 30, 0, 1, 6, css(MAG), h * 0.6, 26); });
function poster(x, y, z, ry, map, edge, w = 0.72, h = 0.96) {
  const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  soft(g, w + 0.05, h + 0.05, 0.025, 0, 0, 0, M.frame);
  add(g, new T.PlaneGeometry(w, h), std(0xffffff, 0.35, 0, { map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.35 }), 0, 0, 0.014);
  for (const s of [-1, 1]) { box(g, w + 0.09, 0.012, 0.012, 0, s * (h / 2 + 0.04), 0.012, neon(edge, 1.7)); box(g, 0.012, h + 0.09, 0.012, s * (w / 2 + 0.04), 0, 0.012, neon(edge, 1.7)); }
}
const mascot = new T.TextureLoader().load('poster.jpg'); mascot.colorSpace = T.SRGBColorSpace; mascot.anisotropy = 8;
poster(0, 1.65, RZ - 0.03, Math.PI, mascot, MAG, 1.5, 1.5);
const print = (lines, a, b) => drawn(384, 512, (g, w, h) => {
  const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 2);
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 5; for (let r = 30; r < 150; r += 26) { g.beginPath(); g.arc(w / 2, 190, r, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, 196, 12, 0, 7); g.fill();
  g.font = 'bold 46px "DejaVu Sans Mono",monospace'; g.textAlign = 'center'; lines.forEach((t, i) => g.fillText(t, w / 2, 340 + i * 56));
}).tex;
poster(-RX + 0.03, 1.95, -1.5, Math.PI / 2, print(['LISTEN', 'FIRST'], '#5a1060', '#0a1a4a'), MAG, 0.6, 0.8);
poster(RX - 0.03, 1.95, -1.5, -Math.PI / 2, print(['TRUST', 'NO TONE'], '#083a58', '#3a0a50'), CYAN, 0.6, 0.8);

// The sign lights up letter by letter as flags are recovered.
let solved = {};
const sign = drawn(1024, 160, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.font = 'italic bold 104px "DejaVu Sans Mono",monospace'; g.textBaseline = 'middle';
  const word = 'GHOSTHOURSEC', n = STATIONS.filter(s => solved[s.id]).length;
  const lit = Math.round(word.length * n / STATIONS.length), step = 80, x0 = (w - step * word.length) / 2;
  [...word].forEach((ch, i) => {
    const on = i < lit, x = x0 + i * step;
    g.lineWidth = 11; g.strokeStyle = g.shadowColor = on ? '#3dffb0' : '#ff3cc8'; g.shadowBlur = 16; g.globalAlpha = 0.85; g.strokeText(ch, x, h / 2);
    g.shadowBlur = 0; g.globalAlpha = 1; g.lineWidth = 4; g.strokeStyle = on ? '#eafff6' : '#ffd0f0'; g.strokeText(ch, x, h / 2);
  });
});
add(scene, new T.PlaneGeometry(3.5, 0.547), new T.MeshBasicMaterial({ map: sign.tex, transparent: true, color: hdr(0xffffff, 1.5), depthWrite: false }), 0, 2.68, -RZ + 0.08);
lamp(MAG, 3, 0, 2.6, -RZ + 0.5, 3);

/* ---------- server racks ---------- */
const dummy = new T.Object3D(), ledSpots = [];
for (const s of [-1, 1]) {
  const g = new T.Group(); g.position.set(s * 3.62, 0, -0.72); g.rotation.y = -s * Math.PI / 2; scene.add(g);
  for (const x of [-0.29, 0.29]) for (const z of [-0.29, 0.29]) box(g, 0.04, 2.05, 0.04, x, 1.025, z, M.frame);
  box(g, 0.62, 0.04, 0.62, 0, 2.05, 0, M.frame); box(g, 0.54, 1.95, 0.5, 0, 1.02, -0.05, M.black);
  for (let u = 0; u < 12; u++) {
    const y = 0.16 + u * 0.157; soft(g, 0.53, 0.14, 0.03, 0, y, 0.24, u % 3 ? M.desk : M.metal, 0.006);
    for (let v = 0; v < 6; v++) box(g, 0.03, 0.09, 0.006, 0.02 + v * 0.04, y, 0.257, M.black);
    for (let l = 0; l < 6; l++) { dummy.position.set(-0.23 + l * 0.028, y + 0.02, 0.258); dummy.updateMatrix(); g.updateMatrixWorld(); ledSpots.push([dummy.matrix.clone().premultiply(g.matrixWorld), l % 4 === 3 ? MAG : l % 2 ? CYAN : GREEN]); }
  }
  box(g, 0.012, 1.95, 0.012, s * 0.31, 1.02, 0.3, neon(s < 0 ? MAG : CYAN, 2));
  for (let c = 0; c < 5; c++) tube(scene, [[s * 3.55, 1.9, -0.95 + c * 0.05], [s * 3.5, 2.35, -1 + c * 0.05], [s * 3.62, 2.7, -1.3 + c * 0.04], [s * 3.75, 2.9, -2.4]], 0.014, c % 2 ? M.grey : M.rubber);
}
const leds = new T.InstancedMesh(new T.BoxGeometry(0.012, 0.012, 0.006), new T.MeshBasicMaterial(), ledSpots.length); scene.add(leds);
ledSpots.forEach(([m, c], i) => { leds.setMatrixAt(i, m); leds.setColorAt(i, hdr(c)); });
function flicker() {
  for (let i = 0; i < 10; i++) { const n = Math.floor(Math.random() * ledSpots.length); leds.setColorAt(n, hdr(ledSpots[n][1], Math.random() > 0.4 ? 2.4 : 0.08)); }
  leds.instanceColor.needsUpdate = true;
}

const INK = { g: '#3dffb0', c: '#00e5ff', m: '#ff3cc8', a: '#ffc857', r: '#ff4f6d', d: '#7fa3b8', ok: '#3dffb0', b: '#eafcff' };
let lab = null;      // { win, doc, term, A, S, CWD }
let active = 0;      // workstation that owns the shell right now

/* ---------- workstations ---------- */
const EDGE = [MAG, CYAN, MAG, CYAN, MAG];
const keyMesh = new T.InstancedMesh(new T.RoundedBoxGeometry(0.026, 0.012, 0.026, 1, 0.004), std(0xffffff, 0.5, 0), STATIONS.length * 70);
let keyCount = 0; scene.add(keyMesh);
// Decoration only: an abstract signal trace, never lab data.
let phase = 0;
const scope = drawn(256, 320, (g, w, h) => {
  g.fillStyle = '#03060d'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,229,255,.16)'; g.lineWidth = 1; for (let i = 0; i < 320; i += 32) { g.strokeRect(-1, i, w + 2, 32); g.strokeRect(i, -1, 32, h + 2); }
  [[90, CYAN], [220, MAG]].forEach(([y, c], n) => { g.strokeStyle = css(c); g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= w; x += 3) g.lineTo(x, y + Math.sin(x * 0.07 + phase + n) * 26 * Math.sin(x * 0.021 + phase * 0.6 + n * 2) + Math.sin(x * 0.4 + phase * 3) * 5); g.stroke(); });
  g.fillStyle = css(GREEN); for (let i = 0; i < 12; i++) { const b = 10 + 26 * Math.abs(Math.sin(i * 1.7 + phase * 1.3)); g.fillRect(12 + i * 20, h - 8 - b, 13, b); }
});

const views = STATIONS.map((s, i) => {
  const g = new T.Group(); g.position.set(s.x, 0, s.z); g.rotation.y = s.ry; scene.add(g); g.updateMatrixWorld();
  const rim = neon(EDGE[i], 2.6), other = EDGE[i] === MAG ? CYAN : MAG;
  // desk: thick top, steel legs, light strip under the front edge
  soft(g, 1.56, 0.05, 0.78, 0, 0.75, 0.15, M.desk, 0.015);
  for (const x of [-0.7, 0.7]) { soft(g, 0.05, 0.72, 0.05, x, 0.37, -0.14, M.metal); soft(g, 0.05, 0.72, 0.05, x, 0.37, 0.44, M.metal); soft(g, 0.05, 0.05, 0.62, x, 0.06, 0.15, M.metal); }
  box(g, 1.4, 0.3, 0.02, 0, 0.58, -0.18, M.frame); box(g, 1.48, 0.01, 0.01, 0, 0.72, 0.53, neon(other, 1.8));
  // screen
  soft(g, 0.34, 0.015, 0.22, 0, 0.782, -0.04, M.metal, 0.007); soft(g, 0.06, 0.34, 0.035, 0, 0.92, -0.1, M.metal);
  soft(g, SCREEN.w + 0.06, SCREEN.h + 0.06, 0.045, 0, SCREEN.y, -0.032, M.black, 0.015);
  const fw = SCREEN.w / 2 + 0.036, fh = SCREEN.h / 2 + 0.036;
  for (const q of [-1, 1]) { box(g, fw * 2, 0.009, 0.012, 0, SCREEN.y + q * fh, -0.012, rim); box(g, 0.009, fh * 2, 0.012, q * fw, SCREEN.y, -0.012, rim); }
  // a small tilted side panel
  const side = new T.Group(); side.position.set(0.6, 0.93, 0.2); side.rotation.y = -0.5; side.scale.setScalar(0.62); g.add(side);
  soft(side, 0.3, 0.37, 0.025, 0, 0, 0, M.black); add(side, new T.PlaneGeometry(0.27, 0.34), new T.MeshBasicMaterial({ map: scope.tex }), 0, 0, 0.014); soft(side, 0.05, 0.14, 0.03, 0, -0.2, -0.03, M.metal);
  // keyboard with lit keys, mouse on a mat
  soft(g, 0.92, 0.005, 0.32, 0.02, 0.778, 0.34, M.rubber, 0.002); soft(g, 0.46, 0.018, 0.16, -0.05, 0.79, 0.34, M.black, 0.006);
  for (let r = 0; r < 5; r++) for (let k = 0; k < 14; k++) {
    dummy.position.set(-0.256 + k * 0.0315, 0.803, 0.278 + r * 0.031); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    keyMesh.setMatrixAt(keyCount, dummy.matrix.clone().premultiply(g.matrixWorld)); const c = rnd(1);
    keyMesh.setColorAt(keyCount++, c < 0.12 ? hdr(MAG, 1.3) : c < 0.26 ? hdr(CYAN, 1.1) : c < 0.3 ? hdr(0xffc857, 1) : new T.Color(0x23252f));
  }
  soft(g, 0.055, 0.03, 0.095, 0.32, 0.795, 0.35, M.black, 0.014); box(g, 0.006, 0.003, 0.04, 0.32, 0.811, 0.33, rim);
  // desk phone: body, handset on its cradle, display, keypad, coiled cord
  const ph = new T.Group(); ph.position.set(-0.57, 0.775, 0.26); ph.rotation.y = 0.35; g.add(ph);
  const body = soft(ph, 0.21, 0.04, 0.2, 0, 0.035, 0, M.black, 0.012); body.rotation.x = 0.2;
  soft(ph, 0.045, 0.03, 0.2, -0.075, 0.075, 0, M.frame, 0.014); for (const z of [-0.075, 0.075]) soft(ph, 0.055, 0.04, 0.05, -0.075, 0.062, z, M.frame, 0.014);
  const lcd = box(ph, 0.1, 0.004, 0.045, 0.035, 0.069, -0.055, neon(CYAN, 0.7)); lcd.rotation.x = 0.2;
  for (let k = 0; k < 12; k++) soft(ph, 0.02, 0.006, 0.014, 0.008 + (k % 3) * 0.028, 0.062 - 0.0045 * Math.floor(k / 3), -0.012 + Math.floor(k / 3) * 0.021, M.grey, 0.002);
  tube(ph, Array.from({ length: 50 }, (_, k) => [-0.11 - Math.sin(k / 49 * 3.1) * 0.04 + Math.cos(k * 1.3) * 0.007, 0.03 + Math.sin(k * 1.3) * 0.007, 0.1 - k * 0.004]), 0.0028, M.rubber, 200);
  // PC tower
  const pc = new T.Group(); pc.position.set(0.44, 0.27, 0.12); g.add(pc);
  soft(pc, 0.22, 0.46, 0.46, 0, 0, 0, M.black, 0.015); box(pc, 0.008, 0.4, 0.008, -0.08, 0, 0.234, neon(other, 2));
  for (const y of [-0.11, 0.05]) { const f = add(pc, new T.TorusGeometry(0.06, 0.006, 8, 32), neon(EDGE[i], 1.6), 0.02, y, 0.232); f.scale.z = 0.4; }
  // clutter: mug or can
  if (i % 2) { rod(g, 0.036, 0.09, -0.36, 0.82, 0.12, M.mug); const h = add(g, new T.TorusGeometry(0.024, 0.006, 8, 20), M.mug, -0.4, 0.82, 0.12); h.rotation.y = 0.4; }
  else { rod(g, 0.026, 0.12, -0.36, 0.835, 0.1, M.metal); rod(g, 0.0265, 0.06, -0.36, 0.83, 0.1, std(EDGE[i], 0.3, 0.6)); }
  // cables with yellow markers, as in the animation
  for (let c = 0; c < 4; c++) {
    const x = -0.45 + c * 0.13, out = 0.45 + rnd(0.35);
    tube(g, [[x, 0.75, -0.2], [x + 0.03, 0.35, -0.16], [x - 0.1, 0.03, 0.05], [x - 0.25 + rnd(0.3), 0.018, out], [x - 0.6 + rnd(0.3), 0.018, out + 0.15]], 0.011, c % 2 ? M.grey : M.rubber);
    if (c % 2) rod(g, 0.0135, 0.07, x + 0.026, 0.42, -0.163, M.tape);
  }
  // chair: shell back, arm rests, gas lift, five-star base on casters
  const seat = new T.Group(); seat.position.set(0.66, 0, 1.02); seat.rotation.y = 0.75; g.add(seat);
  soft(seat, 0.48, 0.09, 0.47, 0, 0.47, 0, M.leather, 0.04); const back = soft(seat, 0.45, 0.62, 0.08, 0, 0.86, 0.24, M.leather, 0.038); back.rotation.x = 0.12;
  const pad = soft(seat, 0.28, 0.12, 0.09, 0, 1.08, 0.255, std(EDGE[i], 0.6, 0), 0.04); pad.rotation.x = 0.12;
  for (const q of [-1, 1]) { soft(seat, 0.05, 0.025, 0.26, q * 0.27, 0.68, 0.02, M.rubber); soft(seat, 0.03, 0.2, 0.04, q * 0.27, 0.58, 0.05, M.metal); }
  rod(seat, 0.03, 0.34, 0, 0.27, 0, M.metal);
  for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4, arm = new T.Group(); arm.rotation.y = a; seat.add(arm); soft(arm, 0.04, 0.03, 0.28, 0, 0.085, 0.14, M.metal); const w = rod(arm, 0.03, 0.035, 0, 0.032, 0.27, M.rubber); w.rotation.z = Math.PI / 2; }

  const view = { g, rim, light: new T.PointLight(EDGE[i], 1.6, 2.8, 1.7) };
  view.light.position.set(0, SCREEN.y - 0.05, 0.42); g.add(view.light);
  view.screen = drawn(1024, 640, (c, w, h) => paintScreen(c, w, h, i));
  view.mesh = add(g, new T.PlaneGeometry(SCREEN.w, SCREEN.h), new T.MeshBasicMaterial({ map: view.screen.tex, fog: false }), 0, SCREEN.y, 0);
  view.mesh.userData.station = i;
  view.tag = drawn(512, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.font = 'bold 34px "DejaVu Sans Mono",monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = solved[s.id] ? '#3dffb0' : '#eafcff'; c.fillText(label(i) + (solved[s.id] ? '  ✓' : ''), w / 2, h / 2);
  });
  const plate = new T.Group(); plate.position.set(0, SCREEN.y + SCREEN.h / 2 + 0.12, -0.02); g.add(plate);
  soft(plate, 0.62, 0.1, 0.02, 0, 0, 0, M.frame); add(plate, new T.PlaneGeometry(0.72, 0.09), new T.MeshBasicMaterial({ map: view.tag.tex, transparent: true }), 0, 0, 0.012);
  return view;
});
keyMesh.count = keyCount;

/* ---------- picture quality ---------- */
// 2 = reflections + glow, 1 = glow, 0 = plain. Drops by itself when the computer cannot keep up.
const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
const bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), 0.42, 0.5, 0.95);
composer.addPass(new T.RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new T.OutputPass());
const asked = { low: 0, medium: 1, high: 2 }[new URLSearchParams(location.search).get('q')];
let quality = asked ?? 2;
function setQuality(q) {
  quality = q; wetFloor.visible = q === 2; dryFloor.visible = q < 2;
  const ratio = Math.min(devicePixelRatio, [1, 1, 1.5][q]);
  renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio);
}
setQuality(quality);
const slow = { from: 0, frames: 0 };
function watchSpeed(now) { // average over two seconds of walking around
  if (asked !== undefined || quality === 0 || document.hidden) return;
  if (!slow.from) { slow.from = now; slow.frames = 0; return; }
  slow.frames++;
  if (now - slow.from > 2000) { if (slow.frames / (now - slow.from) * 1000 < 28) { setQuality(quality - 1); resize(); } slow.from = 0; }
}
const draw = () => quality ? composer.render() : renderer.render(scene, camera);

/* ---------- bridge to the console in the iframe ---------- */
const sessions = []; // per-workstation shell position; files and progress are shared
const copy = o => JSON.parse(JSON.stringify(o));

function paintScreen(c, w, h, i) {
  c.fillStyle = '#04060f'; c.fillRect(0, 0, w, h);
  c.font = '19px "DejaVu Sans Mono",monospace'; c.textBaseline = 'top';
  const cols = 84, rows = [];
  if (!lab || !lab.term.querySelector('.line[data-mon="' + i + '"]')) { // nobody has sat here yet
    c.fillStyle = '#12305e'; c.font = 'bold 300px "DejaVu Sans Mono",monospace'; c.textAlign = 'center';
    c.fillText('0' + (i + 1), w / 2, h / 2 - 150); c.textAlign = 'left'; c.font = '19px "DejaVu Sans Mono",monospace';
  }
  if (lab) for (const el of [...lab.term.querySelectorAll('.line[data-mon="' + i + '"]')].slice(-24)) {
    const ink = INK[el.classList[1]] || '#d7f6ff';
    for (const part of el.textContent.split('\n')) for (let p = 0; p === 0 || p < part.length; p += cols) rows.push([part.slice(p, p + cols), ink]);
  }
  const shown = rows.slice(-22);
  shown.forEach(([t, ink], r) => { c.fillStyle = ink; c.fillText(t, 22, 20 + r * 26); });
  c.fillStyle = '#00e5ff'; c.fillRect(22, 24 + shown.length * 26, 11, 18);
}
const SESSION = ['box', 'mode', 'ami', 'rsup', 'hop'];
function snapshot() { const s = { cwd: copy(lab.CWD) }; SESSION.forEach(k => s[k] = copy(lab.A[k])); return s; }
function own(i) { // hand the shell to workstation i
  if (!lab) return;
  if (i !== active) {
    sessions[active] = snapshot();
    const s = copy(sessions[i] || sessions.fresh);
    SESSION.forEach(k => lab.A[k] = s[k]); Object.assign(lab.CWD, s.cwd);
    active = i; lab.win.setPS1();
  }
  lab.filter.textContent = '#term .line:not([data-mon="' + i + '"]){display:none}';
  lab.term.scrollTop = lab.term.scrollHeight;
}
// Up close the neon frame would drown the text, so it dims for whoever sits there.
function glowRim(i) { views[i].rim.color.copy(hdr(solved[STATIONS[i].id] ? GREEN : EDGE[i], seated === i ? 0.45 : 2.6)); }
function sync() {
  views[active].screen.redraw();
  const now = lab.S.solved || {};
  if (JSON.stringify(now) === JSON.stringify(solved)) return;
  solved = copy(now); sign.redraw();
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
  const style = doc.createElement('style'), filter = doc.createElement('style');
  style.textContent = '#splash,#trackpick,#topbar,#dock,#mobilenote,#staticbg,.titlebar,.brief,.window:not(#win-asterisk){display:none!important}' +
    '#desktop{inset:0!important;padding:0!important}#win-asterisk{display:flex!important;position:fixed!important;inset:0!important;width:auto!important;height:auto!important;margin:0!important;border:0!important;border-radius:0!important}';
  doc.head.append(style, filter);
  const term = doc.getElementById('term');
  new win.MutationObserver(ms => {
    ms.forEach(m => m.addedNodes.forEach(n => { if (n.dataset && !n.dataset.mon) n.dataset.mon = active; }));
    if (lab) sync();
  }).observe(term, { childList: true });
  win.eval('BOOTED=true'); win.chooseTrack('voice');
  release(doc);
  lab = { win, doc, term, filter, A: win.eval('A'), S: win.eval('S'), CWD: win.eval('CWD') };
  sessions.fresh = snapshot();
  doc.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); stand(); }
    else if (e.altKey && /^Digit[1-5]$/.test(e.code)) { e.preventDefault(); sit(+e.code[5] - 1); }
  }, true);
  own(active); sync();
  if (seated !== null && !tween) showShell();
}

/* ---------- moving, sitting, standing ---------- */
const me = { x: 0, z: 2.3, yaw: 0, pitch: -0.05 };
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
  frame.classList.remove('on'); own(i); seated = i; document.body.classList.add('seated');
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
  frame.classList.add('on'); lab.term.scrollTop = lab.term.scrollHeight;
  frame.focus(); lab.doc.getElementById('cmd').focus();
}
function stand() {
  if (seated === null) return;
  const s = STATIONS[seated]; seated = null; views.forEach((_, n) => glowRim(n)); bloom.strength = 0.42;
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

const ray = new T.Raycaster(); let grab = null;
function aim(e) {
  ray.setFromCamera(new T.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const hit = ray.intersectObjects(views.map(v => v.mesh))[0];
  return hit ? hit.object.userData.station : null;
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
  if (tap && seated === null && !tween) { const i = aim(e); if (i !== null) sit(i); }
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

let last = 0, blink = 0;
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
  if (!calm && now - blink > 90) { blink = now; phase += 0.12; flicker(); scope.redraw(); }
  if (!calm) rain.offset.y = (now * 0.00002) % 1;
  if (seated === null && !tween) watchSpeed(now); else slow.from = 0;
  draw();
});

if (frame.contentDocument.readyState === 'complete' && frame.contentWindow.location.href !== 'about:blank') connect();
else frame.addEventListener('load', connect, { once: true });

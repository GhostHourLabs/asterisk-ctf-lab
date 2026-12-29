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
const ROOM = { x: 4, z: 3.2, h: 2.9 };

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
try { renderer = new T.WebGLRenderer({ canvas, antialias: true }); }
catch (e) { $('nogl').style.display = 'grid'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));

const scene = new T.Scene();
scene.background = new T.Color(0x05060f);
scene.fog = new T.Fog(0x05060f, 5, 13);
const camera = new T.PerspectiveCamera(65, 1, 0.05, 30);
camera.rotation.order = 'YXZ';

/* ---------- room ---------- */
const lam = (color, emissive = 0) => new T.MeshLambertMaterial({ color, emissive });
const glow = color => new T.MeshBasicMaterial({ color });
function box(parent, w, h, d, x, y, z, mat) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
function drawn(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const redraw = () => { paint(c.getContext('2d'), w, h); tex.needsUpdate = true; };
  redraw(); return { tex, redraw };
}
const M = { wall: lam(0x3a4470), desk: lam(0x6a4a52), metal: lam(0x56628c), dark: lam(0x262c48), seat: lam(0x6a4392) };

scene.add(new T.HemisphereLight(0x8fa8e8, 0x4a2a66, 2.6));
const floor = drawn(1024, 1024, (g, w, h) => {
  g.fillStyle = '#39406a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#5a6aa8'; g.lineWidth = 3;
  for (let i = 0; i <= 16; i++) { const p = i * 64; g.strokeRect(p, -4, 64, h + 8); g.strokeRect(-4, p, w + 8, 64); }
});
const ground = new T.Mesh(new T.PlaneGeometry(ROOM.x * 2, ROOM.z * 2), new T.MeshLambertMaterial({ map: floor.tex }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);
box(scene, ROOM.x * 2, 0.1, ROOM.z * 2, 0, ROOM.h, 0, M.dark);
box(scene, ROOM.x * 2, ROOM.h, 0.1, 0, ROOM.h / 2, -ROOM.z - 0.05, M.wall);
box(scene, ROOM.x * 2, ROOM.h, 0.1, 0, ROOM.h / 2, ROOM.z + 0.05, M.wall);
box(scene, 0.1, ROOM.h, ROOM.z * 2, -ROOM.x - 0.05, ROOM.h / 2, 0, M.wall);
box(scene, 0.1, ROOM.h, ROOM.z * 2, ROOM.x + 0.05, ROOM.h / 2, 0, M.wall);
for (const s of [-1, 1]) box(scene, 0.03, 0.03, ROOM.z * 2, s * (ROOM.x - 0.03), ROOM.h - 0.3, 0, glow(s < 0 ? MAG : CYAN));
for (const s of [-1, 1]) { const l = new T.PointLight(s < 0 ? MAG : CYAN, 9, 7, 1.4); l.position.set(s * 3.3, 2.4, 0.4); scene.add(l); }
for (let i = 0; i < 4; i++) { // cable runs under the ceiling
  const pipe = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, ROOM.x * 2, 8), M.metal);
  pipe.rotation.z = Math.PI / 2; pipe.position.set(0, ROOM.h - 0.12, -2.9 + i * 0.08); scene.add(pipe);
}
// The sign lights up letter by letter as flags are recovered.
let solved = {};
const sign = drawn(1024, 160, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.font = 'italic bold 104px "DejaVu Sans Mono",monospace'; g.textBaseline = 'middle';
  const word = 'GHOSTHOURSEC', n = STATIONS.filter(s => solved[s.id]).length;
  const lit = Math.round(word.length * n / STATIONS.length), step = 80, x0 = (w - step * word.length) / 2;
  [...word].forEach((ch, i) => {
    const on = i < lit;
    g.shadowColor = on ? '#3dffb0' : '#ff3cc8'; g.shadowBlur = on ? 26 : 12;
    g.fillStyle = on ? '#c9ffe9' : '#a83a8b'; g.fillText(ch, x0 + i * step, h / 2);
  });
});
const signMesh = new T.Mesh(new T.PlaneGeometry(3.2, 0.5), new T.MeshBasicMaterial({ map: sign.tex, transparent: true }));
signMesh.position.set(0, 2.28, -ROOM.z + 0.03); scene.add(signMesh);

const leds = [];
function rack(x, z, ry) {
  const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  box(g, 0.6, 2, 0.6, 0, 1, 0, M.dark);
  for (let u = 0; u < 9; u++) {
    box(g, 0.52, 0.15, 0.02, 0, 0.25 + u * 0.19, 0.305, M.metal);
    for (let l = 0; l < 4; l++) leds.push(box(g, 0.018, 0.018, 0.01, -0.2 + l * 0.05, 0.25 + u * 0.19, 0.32, glow(l % 3 ? GREEN : CYAN)));
  }
}
rack(-1.35, -2.85, 0); rack(1.35, -2.85, 0);

const INK = { g: '#3dffb0', c: '#00e5ff', m: '#ff3cc8', a: '#ffc857', r: '#ff4f6d', d: '#7fa3b8', ok: '#3dffb0', b: '#eafcff' };
let lab = null;      // { win, doc, term, A, S, CWD }
let active = 0;      // workstation that owns the shell right now

/* ---------- workstations ---------- */
const views = STATIONS.map((s, i) => {
  const g = new T.Group(); g.position.set(s.x, 0, s.z); g.rotation.y = s.ry; scene.add(g);
  box(g, 1.5, 0.05, 0.75, 0, 0.75, 0.15, M.desk);
  for (const lx of [-0.68, 0.68]) box(g, 0.05, 0.75, 0.6, lx, 0.375, 0.15, M.metal);
  box(g, 0.3, 0.02, 0.2, 0, 0.785, 0, M.metal); box(g, 0.05, 0.2, 0.04, 0, 0.86, -0.05, M.metal);
  const rim = glow(CYAN);
  box(g, SCREEN.w + 0.07, SCREEN.h + 0.07, 0.04, 0, SCREEN.y, -0.03, M.dark);
  box(g, SCREEN.w + 0.07, 0.012, 0.045, 0, SCREEN.y - SCREEN.h / 2 - 0.035, -0.027, rim);
  box(g, 0.46, 0.02, 0.15, 0, 0.785, 0.32, M.dark); box(g, 0.07, 0.025, 0.1, 0.35, 0.787, 0.32, M.dark);
  const phone = new T.Group(); phone.position.set(-0.55, 0.78, 0.25); phone.rotation.y = 0.35; g.add(phone);
  box(phone, 0.2, 0.05, 0.2, 0, 0.025, 0, M.dark); box(phone, 0.05, 0.045, 0.21, -0.07, 0.07, 0, M.metal);
  box(phone, 0.09, 0.005, 0.05, 0.04, 0.053, -0.05, rim);
  const seat = new T.Group(); seat.position.set(0.62, 0, 0.95); seat.rotation.y = 0.7; g.add(seat);
  box(seat, 0.44, 0.07, 0.44, 0, 0.47, 0, M.seat); box(seat, 0.42, 0.5, 0.06, 0, 0.78, 0.21, M.seat);
  box(seat, 0.05, 0.44, 0.05, 0, 0.22, 0, M.metal); box(seat, 0.4, 0.04, 0.4, 0, 0.03, 0, M.metal);
  const view = { g, rim, light: new T.PointLight(CYAN, 2.2, 3.2, 1.6) };
  view.light.position.set(0, SCREEN.y, 0.5); g.add(view.light);
  view.screen = drawn(1024, 640, (c, w, h) => paintScreen(c, w, h, i));
  view.mesh = new T.Mesh(new T.PlaneGeometry(SCREEN.w, SCREEN.h), new T.MeshBasicMaterial({ map: view.screen.tex, fog: false }));
  view.mesh.position.set(0, SCREEN.y, 0); view.mesh.userData.station = i; g.add(view.mesh);
  const tag = drawn(512, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.font = '34px "DejaVu Sans Mono",monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = solved[s.id] ? '#3dffb0' : '#d7f6ff'; c.fillText(label(i) + (solved[s.id] ? '  ✓' : ''), w / 2, h / 2);
  });
  view.tag = tag;
  const tagMesh = new T.Mesh(new T.PlaneGeometry(0.96, 0.12), new T.MeshBasicMaterial({ map: tag.tex, transparent: true }));
  tagMesh.position.set(0, SCREEN.y + SCREEN.h / 2 + 0.12, 0); g.add(tagMesh);
  return view;
});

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
function sync() {
  views[active].screen.redraw();
  const now = lab.S.solved || {};
  if (JSON.stringify(now) === JSON.stringify(solved)) return;
  solved = copy(now); sign.redraw();
  views.forEach((v, i) => {
    const ok = !!solved[STATIONS[i].id];
    v.rim.color.set(ok ? GREEN : CYAN); v.light.color.set(ok ? GREEN : CYAN); v.tag.redraw();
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
  const s = STATIONS[seated]; seated = null;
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
  renderer.setSize(innerWidth, innerHeight, false);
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
  if (!calm && now - blink > 180) { blink = now; for (let i = 0; i < 6; i++) { const l = leds[Math.random() * leds.length | 0]; l.visible = !l.visible; } }
  renderer.render(scene, camera);
});

if (frame.contentDocument.readyState === 'complete' && frame.contentWindow.location.href !== 'about:blank') connect();
else frame.addEventListener('load', connect, { once: true });

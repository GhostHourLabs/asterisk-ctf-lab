/* PHREAKERS: the arcade game in the corner. Plays itself until somebody takes the stick. */
const BUG = ['0011100', '0111110', '1101011', '1111111', '0100010', '1010101'], INK = ['#ff3cc8', '#ffc857', '#3dffb0', '#00e5ff'];
const W = 360, H = 288;

export function makeGame(sfx) {
  const s = { mode: 'demo', t: 0, stars: [...Array(44)].map((_, i) => [(i * 97) % W, (i * 53) % H, 6 + (i % 3) * 14]) }, held = new Set();
  let best = 0; try { best = +localStorage.getItem('den_phreakers') || 0; } catch { /* storage may be blocked */ }
  const beep = (...a) => s.mode !== 'demo' && sfx(...a);
  function wave(n) { s.wave = n; s.bugs = [...Array(28)].map((_, i) => ({ c: i % 7, r: Math.floor(i / 7) })); s.ox = 60; s.oy = 40 + Math.min(4, n - 1) * 8; s.dir = 1; s.bombs = []; s.shots = []; s.cool = 0; s.rest = 1; }
  function start(mode) { Object.assign(s, { mode, score: 0, lives: 3, x: W / 2, safe: 0, bits: [], ufo: null, ufoAt: 9 }); held.clear(); wave(1); }
  const at = b => [s.ox + b.c * 32, s.oy + b.r * 24];
  function burst(x, y, ink) { for (let i = 0; i < 10; i++) { const a = Math.random() * 6.3, v = 20 + Math.random() * 70; s.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.5, ink }); } }
  function add(n) { s.score += n; if (s.mode === 'play' && s.score > best) { best = s.score; try { localStorage.setItem('den_phreakers', best); } catch { /* ignore */ } } }
  function step(dt) {
    s.t += dt; for (const p of s.stars) p[1] = (p[1] + p[2] * dt) % H;
    s.bits = s.bits.filter(b => (b.t -= dt) > 0); for (const b of s.bits) { b.x += b.vx * dt; b.y += b.vy * dt; }
    if (s.mode === 'over') return; if (s.rest > 0) { s.rest -= dt; return; }
    let move = held.has('r') - held.has('l'), fire = held.has('f');
    if (s.mode === 'demo') { // dodge what falls close by, otherwise line up with the lowest bug
      const b = s.bugs.at(-1), danger = s.bombs.find(o => Math.abs(o.x - s.x) < 16 && o.y > 165), goal = b ? at(b)[0] + 10 + s.dir * 14 : s.x;
      move = danger ? (danger.x > s.x ? -1 : 1) : Math.abs(goal - s.x) > 4 ? Math.sign(goal - s.x) : 0; fire = true;
    }
    s.x = Math.max(14, Math.min(W - 14, s.x + move * 165 * dt)); s.cool -= dt; s.safe -= dt;
    if (fire && s.cool <= 0 && s.shots.length < 3) { s.shots.push({ x: s.x, y: 246 }); s.cool = 0.3; beep(880, 0.07, 'square', -500); }
    const speed = (16 + s.wave * 5) * (1 + (28 - s.bugs.length) / 9), xs = s.bugs.map(b => at(b)[0]); s.ox += s.dir * speed * dt;
    if (xs.length && (s.dir > 0 ? Math.max(...xs) > W - 32 : Math.min(...xs) < 10)) { s.dir *= -1; s.oy += 7; }
    if (Math.random() < dt * (0.5 + s.wave * 0.22) && s.bugs.length) { const [x, y] = at(s.bugs[Math.floor(Math.random() * s.bugs.length)]); s.bombs.push({ x: x + 10, y: y + 18 }); }
    if ((s.ufoAt -= dt) < 0 && !s.ufo) { s.ufo = { x: -20 }; s.ufoAt = 14 + Math.random() * 10; }
    if (s.ufo && (s.ufo.x += 60 * dt) > W + 20) s.ufo = null;
    for (const o of s.shots) {
      o.y -= 300 * dt; if (s.ufo && o.y < 36 && Math.abs(o.x - s.ufo.x) < 15) { burst(s.ufo.x, 28, '#fff'); add(100); s.ufo = null; o.y = -9; beep(300, 0.4, 'sawtooth', 700); }
      const k = s.bugs.findIndex(b => { const [x, y] = at(b); return Math.abs(x + 10 - o.x) < 13 && Math.abs(y + 9 - o.y) < 11; });
      if (k >= 0) { const [x, y] = at(s.bugs[k]); burst(x + 10, y + 9, INK[s.bugs[k].r]); add((4 - s.bugs[k].r) * 10); s.bugs.splice(k, 1); o.y = -9; beep(220, 0.12, 'square', -140); }
    }
    s.shots = s.shots.filter(o => o.y > 20); for (const b of s.bombs) b.y += (85 + s.wave * 9) * dt;
    const low = s.bugs.some(b => at(b)[1] > 226), hit = s.bombs.findIndex(b => b.y > 246 && b.y < 264 && Math.abs(b.x - s.x) < 11);
    if (low || (hit >= 0 && s.safe <= 0)) { burst(s.x, 254, '#7dffce'); s.lives -= low ? 9 : 1; s.bombs = []; s.safe = 2; s.rest = 0.7; beep(140, 0.5, 'sawtooth', -100); if (s.lives <= 0) { if (s.mode === 'demo') start('demo'); else { s.mode = 'over'; s.t = 0; } return; } }
    s.bombs = s.bombs.filter(b => b.y < H); if (!s.bugs.length) { wave(s.wave + 1); beep(520, 0.3, 'triangle', 400); }
  }
  function paint(g) {
    g.fillStyle = '#05030f'; g.fillRect(0, 0, W, H); s.stars.forEach(([x, y], i) => { g.fillStyle = `rgba(170,200,255,${0.2 + (i % 5) * 0.12})`; g.fillRect(x, y, 2, 2); });
    for (const b of s.bugs) { const [x, y] = at(b); g.fillStyle = INK[b.r]; BUG.forEach((row, r) => { for (let k = 0; k < 7; k++) if (row[k] === '1' && !(r === 5 && Math.floor(s.t * 3) % 2)) g.fillRect(x + k * 3, y + r * 3, 3, 3); }); }
    if (s.ufo) { g.fillStyle = '#ff5a5a'; g.fillRect(s.ufo.x - 12, 27, 24, 5); g.fillRect(s.ufo.x - 6, 22, 12, 5); }
    g.fillStyle = '#fff'; s.shots.forEach(o => g.fillRect(o.x - 1, o.y, 3, 9)); g.fillStyle = '#ffc857'; s.bombs.forEach(b => g.fillRect(b.x - 1, b.y, 3, 8)); s.bits.forEach(b => { g.fillStyle = b.ink; g.fillRect(b.x, b.y, 3, 3); });
    if (s.mode !== 'over' && (s.safe <= 0 || Math.floor(s.t * 10) % 2)) { g.fillStyle = '#7dffce'; g.fillRect(s.x - 11, 256, 22, 6); g.fillRect(s.x - 3, 249, 6, 8); }
    const text = (t, x, y, px, ink, a = 'center') => { g.font = `bold ${px}px "DejaVu Sans Mono",monospace`; g.textAlign = a; g.fillStyle = ink; g.fillText(t, x, y); };
    text('SCORE ' + String(s.score).padStart(5, '0'), 10, 17, 13, '#d7f6ff', 'left'); text('BEST ' + String(best).padStart(5, '0'), W - 10, 17, 13, '#d7f6ff', 'right'); g.fillStyle = '#7dffce'; if (s.mode === 'play') for (let i = 0; i < s.lives - 1; i++) g.fillRect(12 + i * 18, 274, 13, 5);
    if (s.mode === 'demo' && Math.floor(s.t * 1.2) % 2) text('CLICK TO PLAY', W / 2, 200, 19, '#fff'); if (s.mode === 'play' && s.rest > 0.3 && s.lives === 3) text('WAVE ' + s.wave, W / 2, 190, 22, '#fff');
    if (s.mode === 'over') { text('LINE DISCONNECTED', W / 2, 176, 24, '#ff3cc8'); text('SPACE TO REDIAL', W / 2, 204, 15, '#fff'); }
    g.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1); // picture tube lines
  }
  start('demo');
  return { W, H, step, paint, start, state: s, press(k, down) { if (s.mode === 'over' && down && k === 'f' && s.t > 0.8) { start('play'); return; } down ? held.add(k) : held.delete(k); } };
}

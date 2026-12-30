/* All sound is synthesised here. Nothing is heard until the visitor turns sound on. */
let ctx = null, noise = null, tune = null;
export const audible = () => ctx?.state === 'running';
function voice(freq, len, type = 'square', slide = 0, vol = 0.05, when = 0) {
  const t = ctx.currentTime + when, o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t + len);
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02);
}
function hiss(type, freq, q, vol, len = 0, when = 0, rise = 0.01) {
  const n = ctx.createBufferSource(), k = ctx.createBiquadFilter(), v = ctx.createGain(), t = ctx.currentTime + when; n.buffer = noise; n.loop = true; k.type = type; k.frequency.value = freq; k.Q.value = q; n.connect(k).connect(v).connect(ctx.destination); n.start(t, Math.random() * 3);
  if (len) { v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + rise); v.gain.exponentialRampToValueAtTime(0.0001, t + len); n.stop(t + len + 0.05); } else v.gain.value = vol;
}
export function toggle() {
  if (!ctx) {
    ctx = new AudioContext(); noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    hiss('bandpass', 1500, 0.4, 0.03); hiss('lowpass', 150, 0.8, 0.14); hiss('bandpass', 420, 6, 0.025); // rain, ventilation, server fans
    return true;
  }
  if (audible()) { ctx.suspend(); window.speechSynthesis?.cancel(); return false; } ctx.resume(); return true;
}
export const beep = (f, len, type, slide) => audible() && voice(f, len, type, slide, 0.035);
export const thunder = wait => { if (audible()) { hiss('lowpass', 110, 0.5, 0.5, 4.5, wait, 0.5); hiss('lowpass', 260, 0.5, 0.12, 2, wait + 0.2, 0.15); } };
export const coffee = () => { if (audible()) { hiss('bandpass', 2600, 1.2, 0.06, 3.2, 0, 0.4); hiss('lowpass', 190, 3, 0.25, 3, 0.2, 0.4); } };
export const purr = () => { if (audible()) for (let i = 0; i < 46; i++) hiss('lowpass', 130 + (i > 22 ? 30 : 0), 2, 0.2, 0.045, i * 0.05); };
export const phone = () => { if (!audible()) return; voice(425, 1.1, 'sine', 0, 0.05); [[770, 1336], [697, 1209], [852, 1477], [941, 1336], [697, 1336]].forEach((p, i) => p.forEach(f => voice(f, 0.13, 'sine', 0, 0.05, 1.2 + i * 0.19))); hiss('bandpass', 1900, 0.7, 0.02, 2.2, 2.4, 0.2); };
/** the hologram speaks, with a voice that is installed on this computer; otherwise it blips */
export function speak(text, sv) {
  if (!audible()) return; const synth = window.speechSynthesis, lang = sv ? 'sv' : 'en', v = synth?.getVoices().filter(o => o.localService && o.lang.toLowerCase().startsWith(lang))[0]; // local voices only: the words stay here
  if (v) { synth.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.pitch = 0.45; u.rate = 1.04; u.volume = 0.9; synth.speak(u); } else for (let i = 0; i < 7; i++) voice(180 + Math.random() * 260, 0.06, 'square', 0, 0.018, i * 0.07);
}
/** boombox: a small endless synthwave loop */
export function music(on = !tune) {
  if (!on) { clearInterval(tune?.id); tune = null; return false; }
  if (tune || !audible()) return !!tune; tune = { next: ctx.currentTime + 0.1, n: 0 }; const beat = 60 / 104 / 4, roots = [45, 41, 48, 43], hz = m => 440 * 2 ** ((m - 69) / 12);
  tune.id = setInterval(() => {
    if (!audible()) { if (tune) tune.next = ctx.currentTime + 0.1; return; }
    while (tune && tune.next < ctx.currentTime + 0.25) {
      const n = tune.n++, w = tune.next - ctx.currentTime, r = roots[Math.floor(n / 32) % 4], minor = r === 45 ? 3 : 4; tune.next += beat;
      if (n % 2 === 0) voice(hz(r - 12), beat * 1.8, 'sawtooth', 0, 0.028, w);
      if (n % 8 === 0) { voice(130, 0.16, 'sine', -90, 0.16, w); } if (n % 8 === 4) hiss('highpass', 1500, 0.6, 0.05, 0.14, w, 0.004); if (n % 4 === 2) hiss('highpass', 7000, 0.7, 0.018, 0.05, w, 0.003);
      if (n % 32 === 0) [0, minor, 7, 12].forEach(k => voice(hz(r + 12 + k), beat * 30, 'triangle', 0, 0.014, w));
      if ([0, 3, 6, 10, 12].includes(n % 16) && Math.floor(n / 64) % 2) voice(hz(r + 24 + [0, 7, minor, 12, 7][n % 5]), beat * 3, 'square', 0, 0.008, w);
    }
  }, 90); return true;
}
export const playing = () => !!tune && audible();

/* All sound is synthesised here. Nothing is heard before the visitor's first click, and never if sound is switched off. */
import { player, songs } from './music.js';
let ctx = null, noise = null;
export const audible = () => ctx?.state === 'running';
function voice(freq, len, type = 'square', slide = 0, vol = 0.05, when = 0) {
  const t = ctx.currentTime + when, o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t + len);
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02);
}
function hiss(type, freq, q, vol, len = 0, when = 0, rise = 0.01) {
  const n = ctx.createBufferSource(), k = ctx.createBiquadFilter(), v = ctx.createGain(), t = ctx.currentTime + when; n.buffer = noise; n.loop = true; k.type = type; k.frequency.value = freq; k.Q.value = q; n.connect(k).connect(v).connect(ctx.destination); n.start(t, Math.random() * 3);
  if (len) { v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + rise); v.gain.exponentialRampToValueAtTime(0.0001, t + len); n.stop(t + len + 0.05); } else v.gain.value = vol;
}
/** call from a click or a key press: browsers keep pages silent until then */
export function power(on) {
  if (!ctx && !on) return false;
  if (!ctx) {
    ctx = new AudioContext(); noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    hiss('bandpass', 1500, 0.4, 0.03); hiss('lowpass', 150, 0.8, 0.14); hiss('bandpass', 420, 6, 0.025); // rain, ventilation, server fans
    return true;
  }
  if (on) { ctx.resume(); return true; } ctx.suspend(); window.speechSynthesis?.cancel(); return false;
}
export const beep = (f, len, type, slide) => audible() && voice(f, len, type, slide, 0.035);
export const thunder = wait => { if (audible()) { hiss('lowpass', 110, 0.5, 0.5, 4.5, wait, 0.5); hiss('lowpass', 260, 0.5, 0.12, 2, wait + 0.2, 0.15); } };
export const coffee = () => { if (audible()) { hiss('bandpass', 2600, 1.2, 0.06, 3.2, 0, 0.4); hiss('lowpass', 190, 3, 0.25, 3, 0.2, 0.4); } };
export const purr = () => { if (audible()) for (let i = 0; i < 46; i++) hiss('lowpass', 130 + (i > 22 ? 30 : 0), 2, 0.2, 0.045, i * 0.05); };
export const phone = () => { if (!audible()) return; voice(425, 1.1, 'sine', 0, 0.05); [[770, 1336], [697, 1209], [852, 1477], [941, 1336], [697, 1336]].forEach((p, i) => p.forEach(f => voice(f, 0.13, 'sine', 0, 0.05, 1.2 + i * 0.19))); hiss('bandpass', 1900, 0.7, 0.02, 2.2, 2.4, 0.2); };
/** the hologram speaks, with a voice that is installed on this computer; otherwise it blips */
export function speak(text, sv) {
  if (!audible()) return; quiet = ctx.currentTime + 1 + text.length * 0.06; const synth = window.speechSynthesis, lang = sv ? 'sv' : 'en', v = synth?.getVoices().filter(o => o.localService && o.lang.toLowerCase().startsWith(lang))[0]; // local voices only: the words stay here
  if (v) { synth.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.pitch = 0.45; u.rate = 1.04; u.volume = 0.9; synth.speak(u); } else for (let i = 0; i < 7; i++) voice(180 + Math.random() * 260, 0.06, 'square', 0, 0.018, i * 0.07);
}
/* the boombox: tapes from music.js, heard from where it stands */
let deck = null, level = 0.6, side = 0, near = 1, quiet = 0; // deck = the player that runs now
export const title = () => deck?.title ?? '';
export const playing = () => !!deck && audible();
export const pulse = () => playing() ? deck.player.pulse(ctx.currentTime) : 0;
function insert(i) {
  eject(); const out = ctx.createGain(), pan = ctx.createStereoPanner(), box = ctx.createBiquadFilter(); box.type = 'lowpass'; box.frequency.value = 9000; out.gain.value = 0; out.connect(box).connect(pan).connect(ctx.destination);
  const d = { out, pan, box, i, title: songs[i].title }; d.player = player(ctx, out, s => { d.title = s.title; d.i = songs.indexOf(s); }); d.player.load(i, ctx.currentTime + 0.15);
  const fill = () => { if (audible()) { d.player.late(ctx.currentTime); d.player.fill(ctx.currentTime + (document.hidden ? 2.5 : 0.4)); } }; // hidden tabs get to run about once a second
  d.id = setInterval(fill, 120); d.fill = fill; document.addEventListener('visibilitychange', fill); deck = d; fill(); mix();
}
function eject() {
  if (!deck) return; const d = deck; deck = null; clearInterval(d.id); document.removeEventListener('visibilitychange', d.fill);
  d.out.gain.cancelScheduledValues(0); d.out.gain.setTargetAtTime(0, ctx.currentTime, 0.12); setTimeout(() => d.pan.disconnect(), 1500);
}
/** true plays, false stops, 'next' changes the tape and stops after the last one; answers whether it plays */
export function music(how = 'next') {
  if (!ctx) return false; if (how === true) { if (!deck) insert(0); } else if (how === false) eject(); else if (!deck) insert(0); else if (deck.i + 1 < songs.length) insert(deck.i + 1); else eject();
  return !!deck;
}
/** where the boombox is heard from: 0 to 1 for how near, -1 to 1 for the side, and whether somebody is working */
export function hear(n, s, working) { near = n; side = s; level = working ? 0.35 : 0.6; mix(); }
function mix() {
  if (!deck || !ctx) return; const t = ctx.currentTime, v = level * (0.45 + 0.55 * near) * (t < quiet ? 0.4 : 1);
  deck.out.gain.setTargetAtTime(v, t, 0.25); deck.pan.pan.setTargetAtTime(side * 0.6, t, 0.2); deck.box.frequency.setTargetAtTime(2600 + 9000 * near, t, 0.3);
}

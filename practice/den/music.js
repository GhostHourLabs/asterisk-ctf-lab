/* The tapes in the boombox. Written for this room and played live by the browser: no recordings, no downloads.
 * A song is a tempo, chords (one per bar), a bass and arpeggio pattern (16 steps to a bar), melodies and an
 * arrangement: one word per eight bars, one letter per part that plays. p pad, b bass, a arpeggio, d drums,
 * h hats, k keys, l lead, s sub bass, 1-4 one of the song's tunes, x the other
 * chords. `tone` changes the sound: filter of lead and arpeggio, strength of bass, sub (low) and drums, length of
 * the bass notes. Notes are MIDI numbers. */
const hz = m => 440 * 2 ** ((m - 69) / 12);
export const songs = [
  { title: 'Night shift', bpm: 92, swing: 0, // slow synthwave in A minor
    chords: [[45, 60, 64, 67, 71], [41, 60, 64, 67, 69], [48, 59, 62, 64, 67], [43, 59, 62, 66, 69], [45, 60, 64, 67, 71], [41, 60, 64, 65, 69], [38, 57, 60, 64, 65], [40, 59, 62, 64, 68]],
    bass: '0.0.0.7.0.0.c.7.', arp: '0.2.3.1.4.2.3.1.', kick: 'x.....x.x.......', snare: '....x.......x...', hat: '..x...x...x...x.', cutoff: 700,
    lead: [[0, 76, 6], [6, 74, 2], [8, 72, 8], [16, 69, 12], [32, 71, 6], [38, 72, 2], [40, 74, 8], [48, 71, 12], [64, 76, 6], [70, 79, 2], [72, 81, 8], [80, 79, 4], [84, 77, 4], [88, 76, 6], [96, 74, 8], [104, 72, 6], [112, 71, 14]],
    form: ['pa', 'pabh', 'pabdh', 'pabdhl', 'pbk', 'pabdhl', 'pabdh', 'pa'] },
  { title: 'Rain on tape', bpm: 74, swing: 0.3, // drowsy beat with electric piano in D minor
    chords: [[38, 57, 60, 64, 65], [46, 57, 60, 62, 65], [43, 58, 62, 65, 69], [45, 55, 61, 64, 70], [38, 57, 60, 64, 65], [41, 57, 60, 64, 67], [46, 57, 60, 62, 65], [45, 57, 61, 64, 67]],
    bass: '0......0..7.....', arp: '....4.......2...', kick: 'x......x..x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', cutoff: 420,
    lead: [[4, 69, 3], [7, 72, 3], [10, 74, 6], [36, 72, 3], [39, 70, 3], [42, 69, 6], [68, 69, 3], [71, 72, 3], [74, 77, 8], [100, 76, 4], [104, 74, 4], [112, 73, 10]],
    form: ['k', 'kbd', 'kbdh', 'kabdhl', 'pka', 'kabdhl', 'kbdh', 'pk'] },
  { title: 'Cold trace', bpm: 112, swing: 0, // tighter and darker, in E minor
    chords: [[40, 59, 62, 64, 66], [40, 59, 62, 64, 67], [36, 59, 60, 64, 67], [36, 59, 64, 66, 67], [45, 57, 60, 64, 67], [45, 57, 60, 64, 71], [47, 57, 59, 64, 66], [47, 57, 59, 63, 66]],
    bass: '0.00.00c0.00.0c7', arp: '0.1.2.3.4.3.2.1.', kick: 'x...x...x...x...', snare: '............x...', hat: '..x...x...x...xx', cutoff: 520,
    other: [[45, 60, 64, 67, 71], [45, 57, 60, 64, 67], [40, 59, 62, 64, 67], [40, 59, 62, 66, 67], [36, 59, 60, 64, 67], [38, 57, 62, 66, 69], [47, 57, 59, 64, 66], [47, 57, 59, 63, 66]],
    sub: [[0, 10], [10, 6]], // step and length
    tunes: { // 32 bars: a question, its answer, the climb over the other chords, and the way down
      1: [[0, 71, 14], [16, 67, 14], [32, 66, 6], [40, 67, 6], [48, 64, 14], [64, 72, 14], [80, 71, 14], [96, 69, 6], [104, 71, 6], [112, 66, 14]],
      2: [[0, 71, 6], [6, 74, 2], [8, 76, 8], [20, 74, 4], [24, 71, 8], [32, 72, 6], [38, 71, 2], [40, 67, 8], [52, 66, 4], [56, 67, 8], [64, 69, 6], [70, 71, 2], [72, 72, 8], [80, 76, 6], [86, 74, 2], [88, 72, 8], [96, 71, 8], [104, 69, 8], [112, 66, 6], [118, 69, 2], [120, 71, 8]],
      3: [[0, 76, 12], [12, 79, 4], [16, 78, 6], [22, 76, 2], [24, 72, 8], [32, 74, 4], [36, 71, 12], [48, 79, 8], [56, 78, 4], [60, 76, 4], [64, 76, 6], [70, 74, 2], [72, 72, 8], [80, 74, 6], [86, 76, 2], [88, 78, 8], [96, 76, 12], [108, 74, 4], [112, 75, 14]],
      4: [[0, 83, 10], [10, 79, 6], [16, 78, 6], [22, 79, 2], [24, 76, 8], [32, 79, 8], [40, 76, 8], [48, 74, 4], [52, 71, 12], [64, 72, 6], [70, 74, 2], [72, 76, 8], [80, 74, 4], [84, 72, 4], [88, 69, 8], [96, 71, 6], [102, 69, 2], [104, 66, 8], [112, 63, 6], [118, 66, 2], [120, 71, 8]],
    },
    form: ['p', 'pbs', 'pbsdh', 'pabsdh1', 'pabsdh2', 'pax', 'pabsdhx3', 'pabsdh4', 'pk1', 'pabsdh2', 'pabsdhx3', 'pabsdh4', 'pbsh', 'ps'] },
  { title: 'Cold trace (last call)', bpm: 76, swing: 0, close: true, // the same motif as a lament: the bass walks down, the middle stays dim
    tone: { lead: 560, arp: 600, bass: 2.2, low: 1.35, drums: 0.6, hold: 3 },
    chords: [[40, 55, 59, 62, 66], [38, 55, 59, 62, 64], [36, 55, 59, 60, 64], [35, 54, 57, 59, 63], [45, 55, 59, 60, 64], [43, 55, 59, 62, 64], [42, 52, 57, 60, 64], [35, 54, 57, 59, 63]],
    other: [[36, 55, 59, 60, 64], [35, 55, 59, 62, 67], [45, 57, 60, 64, 67], [40, 55, 59, 62, 64], [36, 55, 59, 60, 64], [38, 54, 57, 62, 66], [47, 52, 57, 59, 66], [47, 51, 57, 59, 66]],
    bass: '0.....0...0.....', arp: '0...2...3...1...', kick: 'x.........x.....', snare: '........x.......', hat: '....x.......x...', cutoff: 320, sub: [[0, 16]],
    tunes: {
      1: [[0, 71, 14], [16, 67, 14], [32, 66, 6], [38, 67, 8], [48, 66, 8], [56, 63, 6], [64, 72, 12], [80, 71, 6], [86, 67, 8], [96, 69, 8], [104, 64, 6], [112, 66, 14]],
      2: [[4, 67, 4], [8, 71, 8], [16, 74, 6], [22, 71, 8], [32, 72, 10], [42, 71, 4], [48, 69, 6], [54, 66, 8], [64, 69, 4], [68, 72, 10], [80, 71, 4], [84, 67, 10], [96, 66, 4], [100, 69, 10], [112, 66, 4], [116, 63, 10]],
      3: [[0, 76, 12], [12, 74, 4], [16, 74, 6], [22, 71, 8], [32, 72, 12], [44, 71, 4], [48, 67, 14], [64, 64, 4], [68, 67, 4], [72, 72, 8], [80, 74, 10], [90, 69, 6], [96, 76, 6], [102, 71, 8], [112, 69, 6], [118, 66, 10]],
      4: [[0, 71, 14], [16, 69, 4], [20, 67, 10], [32, 67, 4], [36, 64, 10], [48, 63, 6], [54, 66, 8], [64, 64, 4], [68, 60, 10], [80, 62, 4], [84, 59, 10], [96, 60, 6], [102, 57, 8], [112, 59, 14]],
    },
    form: ['pk', 'pks1', 'pkbsd1', 'pkbsdh2', 'pabsdhx3', 'pabsdh4', 'pk2', 'pabsdhx3', 'pkbsdh4', 'pks1'] },
];
const BARS = 8, HEX = { c: 12 };

/** plays into `out`; call fill(until) often enough and it writes the notes up to that time */
export function player(ctx, out, onsong = () => {}) {
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, f, to, q = 0.7) => { const k = ctx.createBiquadFilter(); k.type = type; k.frequency.value = f; k.Q.value = q; k.connect(to); return k; };
  const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -16; glue.ratio.value = 3; glue.attack.value = 0.012; glue.release.value = 0.2; glue.connect(out);
  const hall = ctx.createConvolver(), tail = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate); // a room to play in
  for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); let low = 0; for (let i = 0; i < d.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.35; d[i] = low * (1 - i / d.length) ** 3; } }
  hall.buffer = tail; hall.connect(gain(0.55, glue)); const wet = filter('highpass', 220, hall);
  const echo = ctx.createDelay(2), back = filter('lowpass', 2400, gain(0.42, echo)); echo.connect(back); echo.connect(gain(0.5, glue)); echo.connect(gain(0.3, wet)); // tape echo
  const pump = gain(1, glue), pumpWet = gain(0.5, wet); pump.connect(pumpWet); // the pad and bass give way to the kick
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  function env(t, a, hold, r, vol, to) { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r); g.connect(to); return g; }
  function osc(type, f, t, end, to, cents = 0) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.connect(to); o.start(t); o.stop(end); return o; }
  function pan(p, to) { const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(to); return n; }
  function burst(t, type, f, len, vol, to) { const s = ctx.createBufferSource(); s.buffer = noise; s.connect(filter(type, f, env(t, 0.002, 0, len, vol, to))); s.start(t, Math.random() * 1.5); s.stop(t + len + 0.05); }

  const play = {
    pad(t, len, notes, cut) {
      const e = env(t, len * 0.25, len * 0.6, len * 0.5, 0.07, pump), end = t + len * 1.4, k = filter('lowpass', cut, e, 0.9);
      k.frequency.setValueAtTime(cut, t); k.frequency.linearRampToValueAtTime(cut * 2, t + len * 0.6); k.frequency.linearRampToValueAtTime(cut, end);
      notes.forEach((m, i) => { const p = pan((i % 2 ? 1 : -1) * 0.5, k); osc('sawtooth', hz(m), t, end, p, -7); osc('sawtooth', hz(m), t, end, p, 7); });
    },
    sub(t, len, m, from, vol = 1) { // felt more than heard; the quiet overtones carry it on small speakers
      const e = env(t, 0.02, len - 0.09, 0.07, vol, pump), f = hz(m), end = t + len + 0.02;
      for (const [k, v] of [[1, 0.23], [2, 0.045], [3, 0.018]]) { const g = ctx.createGain(); g.gain.value = v; g.connect(e); const o = osc('sine', f * k, t, end, g); o.frequency.setValueAtTime(hz(from) * k, t); o.frequency.exponentialRampToValueAtTime(f * k, t + 0.09); }
    },
    bass(t, len, m, cut, thin, vol = 1) {
      const e = env(t, 0.006, len * 0.5, len * 0.5, 0.12 * vol, pump), end = t + len * 1.1, k = filter('lowpass', cut, e, 3);
      k.frequency.setValueAtTime(cut * 1.8, t); k.frequency.exponentialRampToValueAtTime(cut * 0.5, t + len);
      osc('sawtooth', hz(m), t, end, k, -4); if (!thin) osc('sine', hz(m), t, end, e);
    },
    arp(t, len, m, side, cut = 2600) {
      const e = env(t, 0.004, 0, len * 1.8, 0.13, pan(side, glue)), k = filter('lowpass', cut, e, 2); e.connect(echo);
      k.frequency.setValueAtTime(cut, t); k.frequency.exponentialRampToValueAtTime(cut / 5.2, t + len * 1.5); osc('sawtooth', hz(m), t, t + len * 2, k, 3); osc('square', hz(m), t, t + len * 2, k, -5);
    },
    keys(t, len, notes) { // electric piano: one sine bends another
      notes.forEach((m, i) => { const at = t + i * 0.014, f = hz(m), end = at + len, e = env(at, 0.005, 0, len, 0.19, pan(-0.35 + i * 0.2, glue)), o = osc('sine', f, at, end, e), g = ctx.createGain(); e.connect(wet); g.gain.setValueAtTime(f * 1.4, at); g.gain.exponentialRampToValueAtTime(f * 0.05, at + 0.7); g.connect(o.frequency); osc('sine', f * 2, at, end, g); });
    },
    lead(t, len, m, cut = 1900) {
      const e = env(t, 0.05, len * 0.7, len * 0.5 + 0.1, 0.062, glue), end = t + len * 1.3 + 0.2, k = filter('lowpass', cut, e, 1.5), wob = ctx.createGain(); e.connect(echo); e.connect(wet);
      wob.gain.setValueAtTime(0, t); wob.gain.linearRampToValueAtTime(9, t + len * 0.8); osc('sine', 5.1, t, end, wob);
      for (const o of [osc('sawtooth', hz(m), t, end, k, -6), osc('square', hz(m), t, end, k, 6)]) wob.connect(o.detune);
    },
    kick(t, vol = 1) {
      const e = env(t, 0.002, 0.04, 0.26, 0.55 * vol, glue), o = osc('sine', 130, t, t + 0.36, e); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
      pump.gain.setValueAtTime(1, t); pump.gain.linearRampToValueAtTime(0.45, t + 0.02); pump.gain.linearRampToValueAtTime(1, t + 0.26);
    },
    snare(t, vol = 1) { burst(t, 'bandpass', 1900, 0.2, 0.3 * vol, glue); burst(t, 'highpass', 900, 0.3, 0.07 * vol, wet); osc('triangle', 185, t, t + 0.14, env(t, 0.002, 0, 0.12, 0.16 * vol, glue)); },
    hat(t, hard) { burst(t, 'highpass', 7800, hard ? 0.07 : 0.035, hard ? 0.3 : 0.2, glue); },
  };

  let song = null, low = 28, n = 0, next = 0, kicks = [];
  function load(i, t) { song = songs[i]; n = 0; next = t; echo.delayTime.setValueAtTime(60 / song.bpm * 0.75, t); onsong(song, t); }
  function step() {
    const s = song, tone = s.tone ?? {}, len = 60 / s.bpm / 4, i = n % 16, bar = Math.floor(n / 16), t = next + (i % 2 ? len * s.swing : 0), has = c => s.form[Math.floor(bar / BARS)].includes(c), [root, ...up] = (has('x') ? s.other : s.chords)[bar % BARS], lastBar = bar % BARS === BARS - 1;
    if (i === 0 && has('p')) play.pad(t, len * 16, up, s.cutoff);
    if (has('k') && (i === 0 || i === 10 && bar % 2)) play.keys(t, len * (i ? 6 : 12), up);
    if (has('b') && s.bass[i] !== '.') { const r = root > 43 ? root - 12 : root; play.bass(t, len * 1.7 * (tone.hold ?? 1), r + (HEX[s.bass[i]] ?? +s.bass[i]), s.cutoff, has('s'), tone.bass); }
    if (has('s')) for (const [at, l] of s.sub) if (at === i) { const m = root - 12; play.sub(t, len * l, m, low, tone.low); low = m; } // the lowest octave, sliding from the last note
    if (has('a') && s.arp[i] !== '.') play.arp(t, len, up[s.arp[i] % up.length] + 12, i % (s.tone ? 8 : 4) ? 0.4 : -0.4, tone.arp);
    if (has('d')) { if (s.kick[i] === 'x') { play.kick(t, tone.drums); kicks.push(t); } if (s.snare[i] === 'x' || lastBar && !s.tone && i > 13) play.snare(t, tone.drums); }
    if (has('h') && s.hat[i] === 'x') play.hat(t, i % 4 === 2);
    const tune = has('l') ? s.lead : s.tunes?.[Object.keys(s.tunes).find(has)];
    if (tune) for (const [at, m, l] of tune) if (at === n % (16 * BARS)) play.lead(t, len * l, m, tone.lead);
    n++; next += len; if (n < s.form.length * BARS * 16) return;
    if (s.close) { const [r, ...c] = s.chords[0]; play.pad(next, len * 24, c, s.cutoff); play.keys(next, len * 24, c); play.sub(next, len * 28, r - 12, low, tone.low * 0.7); next += len * 32; } // comes home
    load((songs.indexOf(s) + 1) % songs.length, next + 1.5); // then the next tape
  }
  return {
    load, fill(until) { while (song && next < until) step(); },
    late(now) { if (next < now) next = now + 0.05; }, // the computer slept: go on from here
    pulse(now) { while (kicks.length > 1 && kicks[1] <= now) kicks.shift(); const d = now - (kicks[0] ?? now + 1); return d < 0 || d > 0.3 ? 0 : 1 - d / 0.3; },
  };
}

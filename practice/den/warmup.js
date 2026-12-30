/* The GhostHourSec warm-up as an ordinary computer in the room.
 * The console in ../index.html supplies the shell and file system. This file puts another machine in it:
 * real files (warmup/), and working versions of the small Unix tools the nine challenges need.
 * Progress is stored where the warm-up page (ghosthoursec-ctf) keeps it, so both show the same flags. */
const KEY = 'ghs_state';
export const progress = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

const DOCS = {
  base64: ['base64 [-d] [FILE]: encode or decode data', '1/base64.1'], tr: ['tr [-d] SET1 [SET2]: translate or delete characters', '1/tr.1'], xxd: ['xxd [-r] [-p] [FILE]: make a hex dump, or turn one back into bytes', '1/xxd.1'],
  strings: ['strings [-n LENGTH] FILE: print the readable text in a file', '1/strings.1'], grep: ['grep [-i] [-v] [-n] [-c] [-o] [-a] PATTERN [FILE]: print matching lines', '1/grep.1'], file: ['file FILE: say what kind of file it is', '1/file.1'],
  sort: ['sort [-n] [-r] [-u] [FILE]: sort lines', '1/sort.1'], uniq: ['uniq [-c]: merge repeated lines', '1/uniq.1'], cut: ['cut -d DELIM -f N, or cut -c N-M: pick out parts of each line', '1/cut.1'], wc: ['wc [-l] [-w] [-c] [FILE]: count lines, words and bytes', '1/wc.1'],
};
const KEEP = 'pwd cd ls head tail less more find mkdir touch rm cp mv clear whoami id uname hostname env export printenv history which date df ll exit logout sudo echo'.split(' ');

/* Runs a student's JavaScript in a worker: no page access, and it is stopped after three seconds. */
const SHIM = `const show = v => typeof v === 'string' ? v : v instanceof Uint8Array ? '<Buffer ' + [...v].map(b => b.toString(16).padStart(2, '0')).join(' ') + '>' : Array.isArray(v) ? v.length ? '[ ' + v.map(x => typeof x === 'string' ? "'" + x + "'" : show(x)).join(', ') + ' ]' : '[]' : v && typeof v === 'object' ? JSON.stringify(v) : String(v);
class Buffer extends Uint8Array {
  static from(v, enc) { if (typeof v !== 'string') return super.from(v); if (enc === 'hex') return super.from((v.match(/[0-9a-f]{2}/gi) || []).map(h => parseInt(h, 16))); if (enc === 'base64') return super.from(atob(v.trim()), c => c.charCodeAt(0)); return super.from(new TextEncoder().encode(v)); }
  toString(enc) { return enc === 'hex' ? [...this].map(b => b.toString(16).padStart(2, '0')).join('') : enc === 'base64' ? btoa(String.fromCharCode(...this)) : enc === 'latin1' ? String.fromCharCode(...this) : new TextDecoder().decode(this); }
}
onmessage = ({ data: { code, argv, files, cwd, print } }) => {
  const say = (...a) => postMessage(a.map(show).join(' ')), console = { log: say, error: say, info: say, warn: say }; let line = '';
  const read = (p, enc) => { const abs = p[0] === '/' ? p : cwd + '/' + p.replace(/^\\.\\//, ''); if (!(abs in files)) throw new Error("ENOENT: no such file or directory, open '" + p + "'"); const b = Buffer.from([...files[abs]].map(c => c.charCodeAt(0))); return enc ? b.toString(enc.encoding || enc) : b; };
  const process = { argv, env: {}, exit() { throw process; }, stdout: { write(t) { line += t; } } };
  const require = n => { n = n.replace('node:', ''); if (n === 'fs') return { readFileSync: read }; if (n === 'buffer') return { Buffer }; throw new Error("Cannot find module '" + n + "'"); };
  try { if (print) say((0, eval)('(function(require,process,console,Buffer){return (' + code + '\\n)})')(require, process, console, Buffer)); else new Function('require', 'process', 'console', 'Buffer', 'module', 'exports', code)(require, process, console, Buffer, { exports: {} }, {}); }
  catch (e) { if (e !== process) say('Uncaught ' + e); }
  setTimeout(() => { if (line) postMessage(line.replace(/\\n$/, '')); postMessage(null); }, 30);
};`;
function node(job) {
  return new Promise(done => {
    const url = URL.createObjectURL(new Blob([SHIM], { type: 'text/javascript' })), w = new Worker(url), rows = [];
    const end = extra => { clearTimeout(timer); w.terminate(); URL.revokeObjectURL(url); if (extra) rows.push(extra); done(rows); };
    const timer = setTimeout(() => end('Killed'), 3000); w.onerror = e => end(e.message);
    w.onmessage = e => { if (e.data === null) end(); else if (rows.push(...e.data.split('\n')) > 400) end('...'); }; w.postMessage(job);
  });
}

export async function openWarmup(win, solvedNow) {
  const get = f => fetch('warmup/' + f).then(r => { if (!r.ok) throw new Error(f); return r; });
  const list = await (await get('challenges.json')).json();
  const C = win.eval('C'), A = win.eval('A'), F = win.eval('F'), D = win.eval('D'), BOXUSER = win.eval('BOXUSER');
  const latin = b => { let s = ''; for (const c of new Uint8Array(b)) s += String.fromCharCode(c); return s; };
  const home = {}; // one folder per challenge
  await Promise.all(list.map(async c => { const ch = {}; for (const f of c.files) ch[f] = F(latin(await (await get(f)).arrayBuffer())); home[c.dir] = D(ch); }));

  /* ---------- the machine ---------- */
  const keep = Object.fromEntries(KEEP.map(n => [n, C[n]])); for (const n of Object.keys(C)) delete C[n]; Object.assign(C, keep);
  const read = (io, name, file) => { // text of a file, or what came through the pipe
    if (!file || file === '-') return (io.stdin || []).join('\n') + '\n';
    const n = win.getNode(win.normPath(file)); if (!n) { io.write(`${name}: ${file}: No such file or directory`); return null; } if (n.t === 'd') { io.write(`${name}: ${file}: Is a directory`); return null; } return n.c || '';
  };
  const split = a => ({ flags: a.filter(x => /^-./.test(x)), rest: a.filter(x => !/^-./.test(x)) });
  const rows = t => t.replace(/\n$/, '').split('\n'), binary = t => /[\0-\x08\x0e-\x1f]/.test(t);
  const text = t => { try { return decodeURIComponent(escape(t)); } catch { return t; } }; // bytes to UTF-8 text
  const show = (io, t) => { if (t !== '') io.write(io.buf ? t.replace(/\n$/, '') : text(t).replace(/\n$/, '').replace(/[\0-\x08\x0b-\x1f\x7f-\x9f]/g, '\ufffd')); };

  C.cat = (a, io) => { const { rest } = split(a); for (const f of rest.length ? rest : ['-']) { const t = read(io, 'cat', f); if (t !== null) show(io, binary(t) && !io.buf ? t.slice(0, 1500) : t); } };
  C.base64 = (a, io) => {
    const dec = a.some(x => /^(-d|-D|--decode)$/.test(x)), t = read(io, 'base64', split(a).rest[0]); if (t === null) return;
    if (!dec) { io.write(btoa(t).replace(/(.{76})(?=.)/g, '$1\n')); return; }
    try { show(io, atob(t.replace(/\s/g, ''))); } catch { io.write('base64: invalid input'); }
  };
  C.echo = (a, io) => io.write(a.filter((x, i) => i || x !== '-n').join(' '));
  const CLASS = { upper: 'A-Z', lower: 'a-z', alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', space: ' \t\n' };
  const set = s => s.replace(/\[:(\w+):\]/g, (m, k) => CLASS[k] ?? m).replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/(.)-(.)/gs, (m, x, y) => { let o = ''; for (let i = x.charCodeAt(0); i <= y.charCodeAt(0); i++) o += String.fromCharCode(i); return o || m; });
  C.tr = (a, io) => {
    const del = a[0] === '-d', [p, q] = (del ? a.slice(1) : a).map(set); if (p === undefined || (!del && q === undefined)) { io.write('tr: missing operand'); return; }
    show(io, [...read(io, 'tr')].map(c => { const i = p.lastIndexOf(c); return i < 0 ? c : del ? '' : q[Math.min(i, q.length - 1)]; }).join(''));
  };
  C.xxd = C.hexdump = (a, io) => {
    const { flags, rest } = split(a), f = flags.join(''), t = read(io, 'xxd', rest[0]); if (t === null) return; const plain = /p/.test(f);
    if (/r/.test(f)) { const hex = plain ? t : rows(t).map(l => l.replace(/^[0-9a-f]+:/i, '').split('  ')[0]).join(''); show(io, (hex.replace(/\s/g, '').match(/[0-9a-f]{2}/gi) || []).map(h => String.fromCharCode(parseInt(h, 16))).join('')); return; }
    const hex = [...t].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')); if (plain) { io.write(hex.join('').replace(/(.{60})(?=.)/g, '$1\n')); return; }
    for (let i = 0; i < Math.min(t.length, 4096); i += 16) io.write(i.toString(16).padStart(8, '0') + ': ' + hex.slice(i, i + 16).join('').replace(/(.{4})/g, '$1 ').padEnd(41) + t.slice(i, i + 16).replace(/[^ -~]/g, '.'));
  };
  C.strings = (a, io) => { const n = a.indexOf('-n'), len = n >= 0 ? +a[n + 1] || 4 : 4, file = a.filter((x, i) => x[0] !== '-' && (n < 0 || i !== n + 1))[0], t = read(io, 'strings', file); if (t !== null) (t.match(new RegExp(`[\\t -~]{${len},}`, 'g')) || []).forEach(l => io.write(l)); };
  C.grep = (a, io) => {
    const { flags, rest } = split(a), f = flags.join(''), pat = rest.shift(); if (pat === undefined) { io.write('Usage: grep [OPTION]... PATTERNS [FILE]...'); return; }
    let re; const g = 'g' + (/i/.test(f) ? 'i' : ''); try { re = new RegExp(pat, g); } catch { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), g); }
    for (const file of rest.length ? rest : ['-']) {
      const t = read(io, 'grep', file); if (t === null) continue; const lines = rows(t), hit = l => { re.lastIndex = 0; return re.test(l) !== /v/.test(f); }, name = rest.length > 1 ? file + ':' : '';
      if (binary(t) && !/a/.test(f)) { if (lines.some(hit)) io.write(`grep: ${file}: binary file matches`); continue; }
      if (/c/.test(f)) { io.write(name + lines.filter(hit).length); continue; }
      lines.forEach((l, i) => { if (hit(l)) (/o/.test(f) ? l.match(re) || [] : [l]).forEach(m => show(io, name + (/n/.test(f) ? i + 1 + ':' : '') + m)); });
    }
  };
  C.egrep = C.grep;
  C.file = (a, io) => a.forEach(f => { const t = read(io, 'file', f); if (t !== null) io.write(f + ': ' + (/^\x89PNG/.test(t) ? `PNG image data, ${t.charCodeAt(18) * 256 + t.charCodeAt(19)} x ${t.charCodeAt(22) * 256 + t.charCodeAt(23)}, 8-bit/color RGB, non-interlaced` : /^<!DOCTYPE html/i.test(t) ? 'HTML document, ASCII text' : f.endsWith('.js') ? 'JavaScript source, ASCII text' : 'ASCII text')); });
  C.sort = (a, io) => { const { flags, rest } = split(a), f = flags.join(''), t = read(io, 'sort', rest[0]); if (t === null) return; let l = rows(t).sort(/n/.test(f) ? (x, y) => (parseFloat(x) || 0) - (parseFloat(y) || 0) : undefined); if (/u/.test(f)) l = [...new Set(l)]; if (/r/.test(f)) l.reverse(); show(io, l.join('\n')); };
  C.uniq = (a, io) => { const t = read(io, 'uniq', split(a).rest[0]); if (t === null) return; const l = []; for (const x of rows(t)) if (l.at(-1)?.[1] === x) l.at(-1)[0]++; else l.push([1, x]); l.forEach(([n, x]) => show(io, a.includes('-c') ? String(n).padStart(7) + ' ' + x : x)); };
  C.cut = (a, io) => {
    const s = a.join('\u0001'), d = s.match(/(?:^|\u0001)-d\u0001?([^\u0001]*)/)?.[1] || '\t', m = s.match(/(?:^|\u0001)-([fc])\u0001?(\d*)(-?)(\d*)/); if (!m) { io.write('cut: you must specify a list of bytes, characters, or fields'); return; }
    const from = (+m[2] || 1) - 1, to = m[3] ? +m[4] || Infinity : from + 1, file = a.find((x, i) => x[0] !== '-' && !/^-[dfc]$/.test(a[i - 1] || '')), t = read(io, 'cut', file);
    if (t !== null) rows(t).forEach(l => show(io, m[1] === 'c' ? l.slice(from, to) : l.includes(d) ? l.split(d).slice(from, to).join(d) : l));
  };
  C.wc = (a, io) => { const { flags, rest } = split(a), t = read(io, 'wc', rest[0]), f = flags.join('') || '-lwc'; if (t !== null) io.write([/l/.test(f) && t.split('\n').length - 1, /w/.test(f) && (t.match(/\S+/g) || []).length, /[cm]/.test(f) && t.length].filter(x => x !== false).join(' ') + (rest[0] ? ' ' + rest[0] : '')); };
  C.rev = (a, io) => { const t = read(io, 'rev', a[0]); if (t !== null) rows(t).forEach(l => show(io, [...l].reverse().join(''))); };
  C.node = async (a, io) => {
    const files = {}; (function walk(n, p) { for (const k in n.ch) n.ch[k].t === 'd' ? walk(n.ch[k], p + '/' + k) : files[p + '/' + k] = n.ch[k].c || ''; })(win.getNode('/home'), '/home');
    const inline = /^(-e|-p|-pe|--eval|--print)$/.test(a[0]); if (!a.length || (inline && a[1] === undefined)) { io.write("usage: node FILE [ARG]...   or   node -e 'CODE'   or   node -p 'EXPRESSION'"); return; }
    if (a[0] === '-v' || a[0] === '--version') { io.write('v18.19.0'); return; }
    const code = inline ? a[1] : read(io, 'node', a[0]); if (code === null) return;
    (await node({ code, files, print: /p/.test(a[0]) && inline, cwd: win.normPath('.'), argv: ['/usr/bin/node', ...(inline ? a.slice(2) : [win.normPath(a[0]), ...a.slice(1)])] })).forEach(l => show(io, l));
  };
  C.man = (a, io) => { const d = DOCS[a[0]]; if (d) { io.write(d[0]); io.write('https://manpages.debian.org/bookworm/' + ({ base64: 'coreutils', tr: 'coreutils', sort: 'coreutils', uniq: 'coreutils', cut: 'coreutils', wc: 'coreutils', strings: 'binutils' }[a[0]] || a[0]) + '/' + d[1].slice(2) + '.en.html'); } else if (a[0] === 'node') { io.write("node FILE, node -e 'CODE', node -p 'EXPRESSION': run JavaScript"); io.write('https://nodejs.org/api/cli.html'); } else io.write(a[0] ? (C[a[0]] ? a[0] + ': see https://manpages.debian.org' : 'No manual entry for ' + a[0]) : 'What manual page do you want?'); };
  C.help = (a, io) => { io.write('files:   ls cd cat head tail file find cp mv rm mkdir'); io.write('text:    grep sort uniq cut tr rev wc'); io.write('bytes:   strings xxd base64'); io.write('code:    node'); io.write('mission: brief, hint, objectives, submit GHS{...}   (man TOOL for a tool)'); };
  C.objectives = (a, io) => { const s = solvedNow(); list.forEach(c => io.write(`  [${s[c.id] ? 'x' : ' '}] ${(c.dir + '/').padEnd(18)} ${String(c.pts).padStart(3)} p  ${c.title}`)); };
  C.hint = (a, io) => { const c = list.find(c => a[0]?.replace(/\/$/, '') === c.dir); io.write(c ? c.hint : 'usage: hint FOLDER   (' + list.map(c => c.dir).join(', ') + ')'); };
  C.submit = async (a, io) => {
    const f = a.join(' ').trim(); if (!/^GHS\{.*\}$/.test(f)) { io.write('usage: submit GHS{...}'); return; }
    const hash = await win.sha256(f), hit = list.find(c => c.hash === hash); if (!hit) { io.write('Wrong flag. GhostHourSec smirks.'); return; }
    const s = progress(); if (s[hit.id]) { io.write('already recorded: ' + hit.title); return; } s[hit.id] = 1; localStorage.setItem(KEY, JSON.stringify(s)); io.write(`${hit.title}: flag accepted. +${hit.pts} p`, 'ok');
  };
  C.reset = (a, io) => { localStorage.setItem(KEY, '{}'); io.write('progress cleared.'); };

  const names = Object.keys(C).filter(k => typeof C[k] === 'function' && !/^(brief|hint|objectives|submit|reset|help)$/.test(k)), bin = () => D(Object.fromEntries(names.map(n => [n, F('', true)]))), user = 'ctf', H = '/home/' + user;
  BOXUSER.warmup = user;
  const box = { root: D({ bin: bin(), etc: D({ hostname: F('warmup\n'), 'os-release': F('PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nID=debian\n'), passwd: F(`root:x:0:0:root:/root:/bin/bash\n${user}:x:1000:1000::${H}:/bin/bash\n`) }), home: D({ [user]: D(home) }), tmp: D({}), usr: D({ bin: bin() }), var: D({ log: D({}) }) }),
    user, ip: '127.0.0.1', mac: '', uname: 'Linux warmup 6.1.0-18-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.1.76-1 x86_64 GNU/Linux', env: { USER: user, HOME: H, SHELL: '/bin/bash', HOSTNAME: 'warmup', LANG: 'en_US.UTF-8', PATH: '/usr/bin:/bin', PWD: H, TERM: 'xterm-256color' } };
  win.eval('(b)=>{FS.warmup=b;ENV.warmup=b.env;CWD.warmup=b.env.HOME}')(box); A.box = 'warmup'; A.hop = []; win.setPS1();
  return list;
}

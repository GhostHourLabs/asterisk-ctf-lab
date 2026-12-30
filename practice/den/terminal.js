/* Makes the practice console look and behave like an ordinary terminal window inside the room.
 * The engine in ../index.html is not changed: its commands and output are the same, this file
 * only replaces how lines are drawn, how keys are handled and when the prompt comes back. */
const CSS = `
#splash,#trackpick,#topbar,#dock,#mobilenote,#staticbg,.titlebar,.brief,.prompt-row .ps1,.window:not(#win-asterisk){display:none!important}
body::before{display:none!important}
#desktop{inset:0!important;padding:0!important}
#win-asterisk{display:flex!important;flex-direction:column;position:fixed!important;inset:0!important;width:auto!important;height:auto!important;margin:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:#101010!important}
#win-asterisk .winbody{flex:1 1 0!important;height:auto!important;min-height:0!important;display:flex!important}
#tbar{flex:none;height:30px;display:flex;align-items:center;background:#2d2d2d;color:#d6d6d6;font:600 12.5px Cantarell,"DejaVu Sans","Segoe UI",system-ui,sans-serif;border-bottom:1px solid #1b1b1b}
#tbar span{flex:1;text-align:center;padding-left:38px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tbar button{width:20px;height:20px;margin:0 9px;padding:0;border:0;border-radius:50%;background:#454545;color:#eee;font-size:11px;line-height:20px;cursor:pointer}
#tbar button:hover{background:#5a5a5a}
.term-wrap{flex:1 1 0!important;height:auto!important;min-height:0!important;display:block!important;overflow-y:auto!important;background:#101010!important;padding:5px 7px;cursor:text;scrollbar-color:#555 #101010}
.term{overflow:visible!important;padding:0!important;height:auto!important}
.term .line,#live{font:14px/1.25 "DejaVu Sans Mono",ui-monospace,Menlo,Consolas,monospace!important;color:#d3d7cf!important;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all;min-height:1.25em;text-shadow:none!important}
.term .line span:not(.sh){color:inherit!important;text-shadow:none!important}
.term .line.ok{color:#8ae234!important;font-weight:400!important}
.sh.u,.sh.x{color:#8ae234;font-weight:700}.sh.p{color:#729fcf;font-weight:700}
#cur{background:#d3d7cf;color:#101010;animation:cur 1.2s steps(1) infinite}
#live:not(.on) #cur{background:none;color:inherit;outline:1px solid #d3d7cf;outline-offset:-1px;animation:none}
@keyframes cur{50%{background:none;color:inherit}}
@media (prefers-reduced-motion:reduce){#cur{animation:none}}
.prompt-row{position:fixed!important;left:0;right:0;bottom:0;height:20px;padding:0!important;border:0!important;opacity:0;pointer-events:none}`;

/* room = { mon(): monitor that owns the shell, within(mon, fn): run fn as that monitor, stand(), changed(mon) } */
export function makeTerminal(win, room) {
  const doc = win.document, $ = id => doc.getElementById(id), term = $('term'), cmd = $('cmd'), wrap = term.parentElement;
  const A = win.eval('A'), C = win.eval('C');
  const setHist = win.eval('h=>{HIST=h;hp=h.length}'), getHist = win.eval('()=>HIST');
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const jobs = {}, hists = {}; // per monitor: the running command and what was typed meanwhile
  const job = m => jobs[m] ||= { busy: false, timers: new Map(), queue: [], line: '' };

  const style = doc.createElement('style'), filter = doc.createElement('style'); style.textContent = CSS; doc.head.append(style, filter);
  const bar = doc.createElement('div'); bar.id = 'tbar'; bar.innerHTML = '<span></span><button type="button" title="Stand up (Esc)" aria-label="Stand up">✕</button>';
  $('win-asterisk').querySelector('.winbody').before(bar); bar.lastChild.addEventListener('click', room.stand);
  const live = doc.createElement('div'); live.id = 'live'; live.setAttribute('aria-hidden', 'true'); term.after(live);

  const USERS = win.eval('BOXUSER'), who = () => (USERS[A.box] || A.box) + '@' + A.box;
  const promptHtml = () => A.mode === 'ami' ? '' : A.mode ? '&gt; ' : `<span class="sh u">${esc(who())}</span>:<span class="sh p">${esc(win.shortPath())}</span>$ `;
  const bottom = () => { wrap.scrollTop = wrap.scrollHeight; };
  function draw() {
    if (!win.eval('env()')) return; // the track is still loading
    const v = cmd.value, at = cmd.selectionStart ?? v.length;
    live.innerHTML = (job(room.mon()).busy ? '' : promptHtml()) + esc(v.slice(0, at)) + `<span id="cur">${esc(v[at] || ' ')}</span>` + esc(v.slice(at + 1));
    live.classList.toggle('on', doc.activeElement === cmd && doc.hasFocus());
    bar.firstChild.textContent = who() + ': ' + win.shortPath();
  }

  const engine = { out: win.out, run: win.run, setPS1: win.setPS1, ls: C.ls, setTimeout: win.setTimeout.bind(win), clearTimeout: win.clearTimeout.bind(win) };
  win.out = (html, cls) => { engine.out(html, cls); term.lastChild.dataset.mon = room.mon(); bottom(); room.changed(room.mon()); };
  win.setPS1 = () => { engine.setPS1(); draw(); };
  win.echoCmd = line => win.out(promptHtml() + esc(line));

  // The engine answers slow commands from a timer. Follow those timers, so the prompt stays away
  // until the command is done and the answer lands on the monitor where it was started.
  win.setTimeout = (fn, ms, ...rest) => {
    const m = room.mon(), j = job(m); if (!j.starting || typeof fn !== 'function') return engine.setTimeout(fn, ms, ...rest);
    const fire = () => { j.timers.delete(id); room.within(m, () => fn(...rest)); settle(m); }, id = engine.setTimeout(fire, ms);
    j.timers.set(id, { fire, waits: !A.mode }); return id;
  };
  function settle(m) {
    const j = job(m); if (j.starting || [...j.timers.values()].some(t => t.waits)) return;
    j.busy = false; room.changed(m);
    if (j.queue.length) room.within(m, () => win.run(j.queue.shift()));
    draw(); bottom();
  }
  win.run = async raw => {
    const m = room.mon(), j = job(m);
    if (j.busy) { j.queue.push(raw); win.out(esc(raw)); return; }
    if (!A.mode && !raw.trim()) { win.echoCmd(''); draw(); return; }
    Object.assign(j, { busy: true, starting: true, line: raw });
    try { await engine.run(raw); } finally { j.starting = false; settle(m); }
  };
  function interrupt() {
    const m = room.mon(), j = job(m), typed = cmd.value; cmd.value = ''; j.queue = [];
    if (j.busy) {
      win.out('^C');
      // tcpdump writes what it has when it is stopped; everything else just dies
      for (const [id, t] of [...j.timers]) if (t.waits) { engine.clearTimeout(id); /^\s*(sudo\s+)?tcpdump\b/.test(j.line) ? t.fire() : j.timers.delete(id); }
      settle(m);
    } else { win.out(promptHtml() + esc(typed) + '^C'); if (A.mode) { A.mode = null; A.ami = {}; A.rsup = {}; win.setPS1(); } }
    draw(); bottom();
  }

  C.clear = () => { term.querySelectorAll(`.line[data-mon="${room.mon()}"]`).forEach(l => l.remove()); room.changed(room.mon()); };
  C.ls = (args, io) => { // colours like Debian's own ls, only when it writes to the screen
    const rows = [], tty = !io.buf; engine.ls(args, { ...io, write: (t, c) => rows.push([String(t), c]) });
    const long = args.some(a => /^-\w*l/.test(a)), where = args.filter(a => a[0] !== '-');
    if (long && where.length < 2 && win.getNode(win.normPath(where[0]))?.t === 'd') rows.unshift(['total ' + 4 * rows.length]);
    for (const [t, c] of rows) {
      if (!tty) { io.write(t.replace(/\/(?=\s|$)/g, ''), c); continue; }
      const html = esc(t).replace(/(\S+)\/(?=\s|$)/g, '<span class="sh p">$1</span>');
      win.out(long && /^-rwx/.test(t) ? html.replace(/(\S+)$/, '<span class="sh x">$1</span>') : html);
    }
  };

  let lastTab = '';
  function complete() {
    const at = cmd.selectionStart, left = cmd.value.slice(0, at), word = left.match(/\S*$/)[0], before = left.slice(0, at - word.length);
    if (A.mode || (!word && !before.trim())) return;
    let names, stem = word;
    if (/(^|\|)\s*((sudo|man|which)\s+)?$/.test(before) && !word.includes('/')) names = Object.keys(C).filter(k => typeof C[k] === 'function').map(k => k + ' ');
    else {
      const cut = word.lastIndexOf('/') + 1; stem = word.slice(cut);
      const dir = win.getNode(win.normPath(word.slice(0, cut) || '.')); if (dir?.t !== 'd') return;
      names = Object.keys(dir.ch).filter(n => n[0] !== '.' || stem[0] === '.').map(n => n + (dir.ch[n].t === 'd' ? '/' : ' '));
    }
    names = names.filter(n => n.startsWith(stem)).sort(); if (!names.length) return;
    let add = names[0]; for (const n of names) while (!n.startsWith(add)) add = add.slice(0, -1);
    if (add.length > stem.length) { cmd.value = left + add.slice(stem.length) + cmd.value.slice(at); const p = at + add.length - stem.length; cmd.setSelectionRange(p, p); }
    else if (lastTab === cmd.value) { win.echoCmd(cmd.value); win.out(names.map(n => esc(n.trim())).join('  ')); }
    lastTab = cmd.value;
  }
  function edit(from, to) { cmd.value = cmd.value.slice(0, from) + cmd.value.slice(to); cmd.setSelectionRange(from, from); }
  cmd.addEventListener('keydown', e => {
    const at = cmd.selectionStart, end = cmd.value.length, k = e.key.toLowerCase();
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); complete(); }
    else if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      if (k === 'c' && !String(win.getSelection())) interrupt();
      else if (k === 'l') C.clear();
      else if (k === 'a') cmd.setSelectionRange(0, 0);
      else if (k === 'e') cmd.setSelectionRange(end, end);
      else if (k === 'u') edit(0, at);
      else if (k === 'k') edit(at, end);
      else if (k === 'd') { if (!end && (A.mode || A.hop?.length)) win.run('exit'); else if (at < end) edit(at, at + 1); }
      else return;
      e.preventDefault();
    }
    draw(); bottom(); win.requestAnimationFrame(draw);
  });
  for (const ev of ['input', 'keyup', 'focus', 'blur']) cmd.addEventListener(ev, draw);
  doc.addEventListener('selectionchange', draw);
  wrap.addEventListener('click', () => { if (!String(win.getSelection())) cmd.focus(); });

  // One canvas row per terminal row, as [text, colour] pieces, for the monitors seen from the room.
  function rows(m, cols, max) {
    const all = [], ink = el => win.getComputedStyle(el).color;
    const add = el => {
      let row = [], n = 0; all.push(row);
      const walk = node => { for (const c of node.childNodes) {
        if (c.nodeType === 1) { walk(c); continue; }
        for (const ch of c.data) { if (ch === '\n' || n === cols) { row = []; n = 0; all.push(row); if (ch === '\n') continue; }
          const colour = ink(c.parentElement), last = row.at(-1); if (last && last[1] === colour) last[0] += ch; else row.push([ch, colour, n]); n++; }
      } };
      walk(el);
    };
    [...term.querySelectorAll(`.line[data-mon="${m}"]`)].slice(-max).forEach(add);
    const p = doc.createElement('div'); p.className = 'line'; term.append(p);
    if (!job(m).busy) room.within(m, () => { p.innerHTML = promptHtml(); }); add(p); p.remove();
    return all.slice(-max);
  }
  return {
    rows, draw, bottom, title: m => { let t; room.within(m, () => { t = who() + ': ' + win.shortPath(); }); return t; },
    show(m) { filter.textContent = `#term .line:not([data-mon="${m}"]){display:none}`; draw(); bottom(); },
    leave(m) { hists[m] = getHist(); cmd.value = ''; }, enter(m) { setHist(hists[m] || []); },
  };
}

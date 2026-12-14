#!/usr/bin/env node
// Headless smoke of the browser practice range (practice/index.html).
// Serves the practice/ dir over HTTP (GitHub-Pages-like), loads it in Chromium,
// enters the lab, and checks: no JS errors, every dock window opens, lab-data.json
// loads, and a few real shell commands produce flag-bearing output.
//
// Usage:  node practice-smoke.js <practice-dir>
// Exit 0 = all good; prints a JSON report. Needs playwright (chromium).
const http = require('http');
const fs = require('fs');
const path = require('path');

const dir = path.resolve(process.argv[2] || '.');
const MIME = { '.html':'text/html', '.json':'application/json', '.js':'text/javascript',
               '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png',
               '.jpg':'image/jpeg', '.mp4':'video/mp4' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/' || p.endsWith('/')) p += 'index.html';
      const fp = path.join(dir, p);
      if (!fp.startsWith(dir) || !fs.existsSync(fp)) { res.statusCode = 404; return res.end('nf'); }
      res.setHeader('Content-Type', MIME[path.extname(fp)] || 'application/octet-stream');
      fs.createReadStream(fp).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  let chromium;
  try { ({ chromium } = require('playwright')); }
  catch (e) { console.log(JSON.stringify({ skipped: true, reason: 'playwright not installed' })); process.exit(2); }

  const srv = await serve();
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}/index.html`;
  const errors = [];
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));

  const report = { base, errors, windows: {}, commands: {}, ok: false };
  try {
    await page.goto(base, { waitUntil: 'load' });
    // enter the lab: call bootLab/chooseTrack if present, else click the splash.
    await page.evaluate(() => {
      if (typeof chooseTrack === 'function') { try { chooseTrack('voice'); } catch (e) {} }
      if (typeof bootLab === 'function') { try { bootLab(); } catch (e) {} }
    });
    await page.waitForTimeout(600);

    // open every dock window and confirm it becomes visible
    report.windows = await page.evaluate(() => {
      const r = {};
      const docks = [...document.querySelectorAll('.dock-btn')].map(d => d.getAttribute('data-win')).filter(Boolean);
      for (const id of docks) {
        try { if (typeof openWin === 'function') openWin(id); } catch (e) {}
        const w = document.getElementById('win-' + id);
        r[id] = w ? (getComputedStyle(w).display !== 'none') : null; // null = window missing
      }
      return r;
    });

    // run a few real commands in the terminal
    async function run(c) {
      await page.fill('#cmd', c);
      await page.press('#cmd', 'Enter');
      await page.waitForTimeout(250);
    }
    const probe = ['help', 'ls /opt/ctf/tools', 'objectives'];
    for (const c of probe) { try { await run(c); } catch (e) {} }
    const tail = await page.evaluate(() => (document.getElementById('term')?.innerText || '').slice(-1500));
    report.commands = {
      help: /recon|tools|shell/i.test(tail),
      tools: /nmap|svmap|srtp|tshark/i.test(tail),
      objectives: /Recon|SRTP|Replay/i.test(tail),
    };

    const windowsOk = Object.values(report.windows).every(v => v === true);
    const cmdsOk = Object.values(report.commands).every(Boolean);
    report.ok = errors.length === 0 && windowsOk && cmdsOk;
  } catch (e) {
    report.fatal = String(e);
  } finally {
    await browser.close();
    srv.close();
  }
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
})();

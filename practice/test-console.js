#!/usr/bin/env node
/*
 * Console usability test: can a student actually reach and use the prompt?
 *
 * test-practice.js proves both tracks can be solved in a large window with a
 * fast connection. This covers what it cannot see: small screens, a slow or
 * failed lab-data.json, keyboard-only start, and the landing page terminal.
 *
 * Run through ./test-practice.sh, or: BASE=http://127.0.0.1:8099 node test-console.js
 * LANDING (optional) is the URL of the landing page that links to practice/.
 */
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://127.0.0.1:8099').replace(/\/$/, '');
const LANDING = process.env.LANDING;
const BIG = { width: 1440, height: 900 };

const CASES = [
  { name: 'desktop 1440x900', viewport: BIG },
  { name: 'laptop 1366x625', viewport: { width: 1366, height: 625 } },
  { name: 'small 1024x500', viewport: { width: 1024, height: 500 } },
  { name: 'narrow 900x700', viewport: { width: 900, height: 700 } },
  { name: 'phone 390x844', viewport: { width: 390, height: 844 } },
  { name: 'keyboard only', viewport: BIG, keyboard: true },
  { name: 'slow data, new visitor', viewport: BIG, delay: 1500 },
  { name: 'slow data, returning visitor', viewport: BIG, delay: 1500, saved: true },
  { name: 'data fails once, Enter retries', viewport: BIG, failFirst: true },
];

async function runCase(browser, c) {
  const page = await browser.newPage({ viewport: c.viewport });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  if (c.saved) await page.addInitScript(() => localStorage.setItem('ghl_lab_v4', '{"track":"voice"}'));
  let hits = 0;
  await page.route('**/lab-data.json', async route => {
    if (c.failFirst && ++hits === 1) return route.abort();
    if (c.delay) await new Promise(r => setTimeout(r, c.delay));
    return route.continue();
  });
  await page.goto(BASE + '/index.html');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  if (!c.saved) {
    if (c.keyboard) await page.keyboard.press('Enter');
    else await page.click('.trackcard[data-track="voice"]');
  }
  if (c.failFirst) { await page.waitForTimeout(300); await page.keyboard.press('Enter'); }
  await page.waitForFunction(() => document.getElementById('ps1').textContent.includes('attacker'), null, { timeout: 5000 });
  // no click on the input: it must already have focus
  for (const line of ['help', 'cat /etc/passwd', 'whoami']) {
    await page.keyboard.type(line); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  }
  const r = await page.evaluate(() => {
    const b = document.getElementById('cmd').getBoundingClientRect();
    return { visible: b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth && b.width > 80,
      last: document.getElementById('term').textContent };
  });
  await page.close();
  const problems = [...errors];
  if (!r.visible) problems.push('prompt is outside the screen');
  if (!/whoami\s*\S+$/.test(r.last.trim())) problems.push('typed command gave no output');
  return problems;
}

async function runLanding(browser) {
  const page = await browser.newPage({ viewport: BIG });
  await page.goto(LANDING);
  await page.click('#term');
  await page.waitForURL('**/practice/', { timeout: 5000 });
  await page.close();
  return [];
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const jobs = CASES.map(c => [c.name, () => runCase(browser, c)]);
  if (LANDING) jobs.push(['landing terminal opens the range', () => runLanding(browser)]);
  const results = await Promise.all(jobs.map(async ([name, job]) => {
    try { return [name, await job()]; } catch (e) { return [name, [e.message.split('\n')[0]]]; }
  }));
  await browser.close();
  results.forEach(([name, p]) => console.log((p.length ? 'FAIL ' : 'PASS ') + name + (p.length ? ': ' + p.join('; ') : '')));
  process.exit(results.some(([, p]) => p.length) ? 1 : 0);
})();

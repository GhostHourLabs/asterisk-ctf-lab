#!/usr/bin/env node
/* Uses the things in the 3D room that are not workstations: the hologram, the arcade cabinet, the job board.
 *   cd practice && python3 -m http.server 8099 &   then   node den/test-room.js [folder for screenshots] */
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://127.0.0.1:8099').replace(/\/$/, ''), SHOTS = process.argv[2], Q = process.env.Q || 'low';

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: SHOTS ? { width: 1280, height: 760 } : { width: 800, height: 480 }, locale: 'en-US' }), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) process.exitCode = 1; };
  const at = where => page.waitForFunction(w => (document.body.dataset.visit || '') === w, where, { timeout: 20000 });
  const shot = async name => { if (SHOTS) { await page.waitForTimeout(3500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
  await page.goto(`${BASE}/den/?q=${Q}&job=voice`);
  await page.waitForFunction(() => !document.getElementById('intro'), null, { timeout: 60000 });
  await page.waitForFunction(() => performance.getEntriesByName(new URL('assets/robot.glb', location).href).length, null, { timeout: 30000 }); await page.waitForTimeout(1500);

  const say = async t => { await page.fill('#say', t); await page.press('#say', 'Enter'); return page.textContent('#log p:last-child'); };
  await page.keyboard.press('t'); await at('talk'); await page.waitForFunction(() => document.activeElement.id === 'say', null, { timeout: 20000 });
  check(await page.inputValue('#say') === '', 'the key that opens the chat is not typed into it');
  check(/man page|write down|know for sure|last command/i.test(await say('give me a hint please')), 'asks for a hint, gets a question back');
  check(/[åäö]/.test(await say('vem är du?')), 'answers in Swedish'); check(/^0 av 5/.test(await say('hur går det för mig?')), 'knows the progress');
  const data = JSON.stringify(await (await page.request.get(BASE + '/lab-data.json')).json()), talk = await (await page.request.get(BASE + '/den/talk.js')).text();
  check(!/\b\d+\.\d+\.\d+\.\d+\b|FLAG\{/.test(talk) && data.length > 0, 'no addresses or flags in what it can say');
  await say('Are you an AI?'); await shot('talk');
  await page.keyboard.press('Escape'); await at(''); check(!await page.locator('#talk').isVisible(), 'Esc ends the conversation');

  await page.keyboard.press('t'); await at('talk'); await page.waitForTimeout(1500); await say('can I play a game?'); await at('game'); check(true, 'the hologram sends you to the arcade cabinet');
  await page.waitForTimeout(3000); for (let i = 0; i < 8; i++) { await page.keyboard.down('Space'); await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight', { delay: 250 }); await page.keyboard.up('Space'); } await shot('game');
  await page.keyboard.press('Escape'); await at(''); await page.waitForTimeout(1500);
  await page.keyboard.press('t'); await at('talk'); await page.waitForTimeout(1500); await say('what other ctfs are there?'); await at('board'); await page.waitForTimeout(1500);
  const jobs = await page.locator('#jobs button').allTextContents(); check(jobs.length >= 3, 'job board: ' + jobs.join(', ')); await shot('board');
  await page.keyboard.press('Escape'); await at(''); await page.waitForTimeout(1500); await page.keyboard.press('1'); await page.waitForSelector('#shell.on', { timeout: 20000 }); check(true, 'the desks still work afterwards');
  check(!errors.length, 'no JavaScript errors ' + errors.join(' | ')); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

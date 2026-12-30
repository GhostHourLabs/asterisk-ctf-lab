#!/usr/bin/env node
/* Mouse direction, and when sound and music play.
 *   cd practice && python3 -m http.server 8099 &   then   node den/test-sound.js */
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://127.0.0.1:8099').replace(/\/$/, '');
let bad = 0; const errors = [], ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 900, height: 560 } }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.route('**/den.js', async r => r.fulfill({ contentType: 'text/javascript', body: await (await r.fetch()).text() + '\nwindow.__t = { me, sound, touch: k => TOUCH[k][1](), sit, stand };' }));
  const label = () => p.textContent('#sound'), playing = () => p.evaluate(() => __t.sound.playing()), title = () => p.evaluate(() => __t.sound.title());
  const inside = () => p.waitForFunction(() => window.__t && !document.getElementById('intro') && __t.sound, null, { timeout: 90000 });
  await p.goto(BASE + '/den/?q=low'); await p.waitForFunction(() => window.__t, null, { timeout: 90000 });
  ok(await label() === 'Sound off' && !await playing(), 'silent before the first click');
  await p.click('#picks button'); await p.waitForTimeout(500); await inside(); await p.waitForTimeout(3500);
  ok(await label() === 'Sound on' && await playing() && await title() === 'Night shift', 'music starts when a job is picked');
  const drag = async (dx, dy) => { const a = await p.evaluate(() => ({ ...__t.me })); await p.mouse.move(450, 250); await p.mouse.down(); await p.mouse.move(450 + dx, 250 + dy, { steps: 4 }); await p.mouse.up(); const z = await p.evaluate(() => ({ ...__t.me })); return [z.yaw - a.yaw, z.pitch - a.pitch]; };
  ok((await drag(100, 0))[0] < 0, 'mouse to the right looks to the right'); ok((await drag(-100, 0))[0] > 0, 'mouse to the left looks to the left');
  ok((await drag(0, -80))[1] > 0, 'mouse up looks up'); ok((await drag(0, 80))[1] < 0, 'mouse down looks down');
  const tapes = []; for (let i = 0; i < 5; i++) { await p.evaluate(() => __t.touch('boombox')); tapes.push(await playing() ? await title() : 'off'); }
  ok(tapes.join() === 'Rain on tape,Cold trace,Cold trace (last call),off,Night shift', 'the boombox changes tape: ' + tapes.join(', '));
  await p.click('#sound'); await p.waitForTimeout(400); ok(await label() === 'Sound off' && !await playing(), 'the switch silences everything');
  await p.reload(); await inside(); await p.waitForTimeout(3500); await p.mouse.click(450, 60); await p.waitForTimeout(500);
  ok(await label() === 'Sound off' && !await playing(), 'the choice is remembered');
  await p.click('#sound'); await p.waitForTimeout(400); ok(await playing(), 'the switch brings the music back');
  await p.reload(); await inside(); await p.waitForTimeout(3500); ok(!await playing(), 'a direct link is silent at first'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500); ok(await playing(), 'and plays from the first key press');
  await p.evaluate(() => localStorage.clear()); await p.goto(BASE + '/den/?q=low'); await p.waitForFunction(() => window.__t, null, { timeout: 90000 }); await p.uncheck('#hush'); await p.click('#picks button'); await inside(); await p.waitForTimeout(500); ok(await label() === 'Sound off' && !await playing(), 'the box in the intro keeps the room silent');
  ok(!errors.length, 'no JavaScript errors ' + errors.join(' | ')); await b.close(); process.exit(bad ? 1 : 0);
})();

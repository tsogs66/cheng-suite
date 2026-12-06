#!/usr/bin/env node
'use strict';
/* ECA page: four steps (data entry, plan and print, record, reports); typing in the record keeps the cursor moving from field to
   field (the form is not drawn again, which closed the keypad); total ROB of the tanks listed; the commencement consumption is
   residual fuel; Copy ROB from previous step; the keypad's Next key reaches the read-only date/time field and carries on after it.
   Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), path = require('path');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; try { pw = require('playwright-core'); } catch (e) { /* skipped */ }
if (!chrome || !pw) { console.log('eca steps e2e: skipped (' + (!chrome ? 'no Chrome' : 'no playwright-core') + ')'); process.exit(0); }
const root = path.join(__dirname, '..', 'modules/voyage/www');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
let fails = 0; const ck = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok ? '' : ': expected ' + JSON.stringify(e) + ' got ' + JSON.stringify(a))); if (!ok) fails++; };
srv.listen(0, async () => {
  const port = srv.address().port; const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1100, height: 1100 } });
  await ctx.addInitScript(() => { window.print = () => {}; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(`http://localhost:${port}/voyage_manager.html`); await p.waitForTimeout(1200);
  await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
  await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(3500);
  await p.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); switchTab('eca'); }); await p.waitForTimeout(1500);
  const vis = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }), sel);
  const set = (id, v) => p.evaluate(([i, x]) => { const e = document.getElementById(i); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
  console.log('== four steps');
  ck('step 1 shows the data entry only', [await vis('#co_sHigh'), await vis('#co_ecaHours'), await vis('#co_euArrive'), await vis('#coCurveTable'), await vis('#changeoverLogHost')].join(), 'true,true,true,false,false');
  await set('co_sHigh', '0.48'); await set('co_sLow', '0.07'); await set('co_volume', '5'); await set('co_consMtHr', '1.02'); await set('co_ecaAt', '2026-12-05T10:00');
  await p.click('#btnCoCalc'); await p.waitForTimeout(1500);
  ck('Calculate goes to step 2: results, plan preview, no entry fields', [await vis('#coCurveTable'), await vis('#coPlanPreview iframe'), await vis('#co_sHigh')].join(), 'true,true,false');
  await p.click('#btnCoToRecord2'); await p.waitForTimeout(1500);
  ck('Start the record goes to step 3: the stages', [await vis('[data-fcl-stage]'), await vis('#coCurveTable')].join(), 'true,false');
  console.log('== the record keeps the cursor');
  const flow = await p.evaluate(async () => {
    const st = document.querySelector('[data-fcl-stage="1"]'); const els = ['dateLT', 'timeLT', 'latDeg', 'latMin', 'lonDeg', 'lonMin', 'signName', 'remarks'].map((k) => st.querySelector('[data-fcl="' + k + '"]'));
    return els.map((e) => !!e).join();
  });
  ck('the stage fields are there', flow, 'true,true,true,true,true,true,true,true');
  await p.click('[data-fcl-stage="1"] [data-fcl="latDeg"]'); await p.keyboard.type('30'); await p.keyboard.press('Tab');
  let a1 = await p.evaluate(() => { const a = document.activeElement; return { f: a && a.getAttribute('data-fcl'), ok: !!(a && a.isConnected) }; });
  ck('Tab after typing goes on to the next field, still on the page', a1, { f: 'latMin', ok: true });
  await p.keyboard.type('11.5'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.type('123');
  a1 = await p.evaluate(() => { const a = document.activeElement; return { f: a && a.getAttribute('data-fcl'), v: a && a.value }; });
  ck('and on through the position fields', a1, { f: 'lonDeg', v: '123' });
  console.log('== total ROB and Copy ROB from previous step');
  const robIds = await p.evaluate(() => [...document.querySelectorAll('[data-fcl-stage="1"] [data-fcl-rob]')].map((e) => e.getAttribute('data-fcl-rob')));
  ck('the ship has tanks to list', robIds.length >= 1, true);
  const typeRob = async (stage, id, v) => { const sel = `[data-fcl-stage="${stage}"] [data-fcl-rob="${id}"]`; await p.click(sel); await p.keyboard.type(String(v)); await p.keyboard.press('Tab'); };
  await typeRob(1, robIds[0], 10.5); if (robIds[1]) await typeRob(1, robIds[1], 4.25);
  const exp = robIds[1] ? '14.75' : '10.5';
  const tot = () => p.evaluate((n) => (document.querySelector(`[data-fcl-stage="${n}"] [data-fcl-total]`) || {}).textContent || '', 1);
  ck('the total of the listed tanks shows at once', (await tot()).includes(exp + ' MT'), true);
  ck('stage 1 has the Get tank ROB button, the later ones Copy ROB from previous step', await p.evaluate(() => [1, 2, 3].map((n) => { const s = document.querySelector(`[data-fcl-stage="${n}"]`); return s.querySelector('[data-fcl-act="fillrob"]') ? 'get' : s.querySelector('[data-fcl-act="copyprev"]') ? 'copy' : 'none'; }).join()), 'get,copy,copy');
  await p.evaluate(() => document.querySelector('[data-fcl-stage="2"] [data-fcl-act="copyprev"]').click()); await p.waitForTimeout(500);
  ck('Copy ROB from previous step gives stage 2 the figures of stage 1', (await p.evaluate((n) => (document.querySelector(`[data-fcl-stage="${n}"] [data-fcl-total]`) || {}).textContent || '', 2)).includes(exp + ' MT'), true);
  await p.evaluate(() => document.querySelector('[data-fcl-stage="3"] [data-fcl-act="copyprev"]').click()); await p.waitForTimeout(500);
  ck('and stage 3 takes stage 2', (await p.evaluate((n) => (document.querySelector(`[data-fcl-stage="${n}"] [data-fcl-total]`) || {}).textContent || '', 3)).includes(exp + ' MT'), true);
  console.log('== reports');
  await p.click('[data-eca="4"]'); await p.waitForTimeout(1500);
  ck('step 4 lists the saved record with a preview', [await vis('.fcl-list tbody tr'), await vis('[data-fcl-preview] iframe'), await vis('[data-fcl-stage]')].join(), 'true,true,false');
  ck('and it says it was not printed', await p.evaluate(() => document.querySelector('.fcl-list tbody tr td:nth-child(5)').textContent), 'not printed');
  await p.click('.fcl-list [data-fcl-act="print"]'); await p.waitForTimeout(1500);
  ck('printing is recorded', await p.evaluate(() => /^1 ×/.test(document.querySelector('.fcl-list tbody tr td:nth-child(5)').textContent)), true);
  const prev = await p.evaluate(() => { const f = document.querySelector('[data-fcl-preview] iframe'); try { return f.contentDocument.body.innerHTML; } catch (e) { return ''; } });
  ck('the preview is the printed sheet, with Total ROB beside the consumption', /Total cons\./.test(prev) && /Total ROB/.test(prev) && prev.includes(exp), true);
  await p.click('.fcl-list [data-fcl-act="open"]'); await p.waitForTimeout(800);
  ck('Edit goes back to the record', [await vis('[data-fcl-stage]'), await vis('.fcl-list')].join(), 'true,false');
  ck('no page errors', errs, []);
  await ctx.close();
  console.log('== the keypad Next key on a touch screen');
  const tctx = await b.newContext({ viewport: { width: 900, height: 1100 }, hasTouch: true, isMobile: true });
  await tctx.addInitScript(() => { window.print = () => {}; });
  const t = await tctx.newPage(); t.on('pageerror', (e) => errs.push(e.message)); t.on('dialog', (d) => d.accept());
  await t.goto(`http://localhost:${port}/voyage_manager.html`); await t.waitForTimeout(1200);
  await t.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
  await t.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await t.waitForTimeout(3500);
  await t.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); switchTab('eca'); }); await t.waitForTimeout(1500);
  await t.evaluate(() => { const e = document.getElementById('co_density'); e.scrollIntoView({ block: 'center' }); e.focus(); }); await t.waitForTimeout(900);
  await t.keyboard.press('Tab'); await t.waitForTimeout(700);
  ck('Next from Density opens the date/time picker instead of closing the keypad', await t.evaluate(() => !!document.querySelector('.ccp-overlay')), true);
  await t.keyboard.press('Escape'); await t.waitForTimeout(500);
  ck('and when it closes the field after it has the focus', await t.evaluate(() => document.activeElement && document.activeElement.id), 'co_ecaLatDeg');
  await t.evaluate(() => { const e = document.getElementById('co_density'); e.focus(); }); await t.waitForTimeout(900);
  await t.keyboard.press('Tab'); await t.waitForTimeout(700);
  await t.evaluate(() => document.querySelector('[data-ccp-cancel]').click()); await t.waitForTimeout(500);
  ck('also when the picker is closed with its own button', await t.evaluate(() => document.activeElement && document.activeElement.id), 'co_ecaLatDeg');
  ck('no page errors on the touch screen', errs, []);
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'eca steps e2e: all ok'); process.exit(fails ? 1 : 0);
});

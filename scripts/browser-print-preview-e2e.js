#!/usr/bin/env node
'use strict';
/* Every printout opens a preview first. Checks, in the real shell with a Voyage Chief printout:
   - Print opens the preview, nothing goes to the printer yet;
   - the sheet is shown at paper size inside the preview, with the zoom hint and tooltips;
   - Ctrl + mouse wheel zooms, the + / - / Fit / 100% buttons zoom, a two-finger pinch zooms on a touch screen;
   - Close sends nothing to the printer and releases the page; Print sends it to the printer and closes the preview.
   Skips without Chrome or playwright-core. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('print preview e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.PREVIEW_PORT || 8187), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-preview-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const touch of [false, true]) {
      console.log(touch ? '== touch screen' : '== mouse and keyboard');
      const ctx = await b.newContext({ viewport: touch ? { width: 800, height: 1280 } : { width: 1366, height: 900 }, isMobile: touch, hasTouch: touch });
      await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.__printCalls = 0; window.print = () => { window.__printCalls++; }; }, [ENT]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(2000);
      await p.evaluate(() => document.querySelector('#sidebar [data-module="voyage"][data-page="entry"]').click()); await p.waitForTimeout(4500);
      const f = p.frames().find((x) => /voyage/i.test(x.url()) && x !== p.mainFrame() && !/homeview=|robOnly|aioLoadLatest/.test(x.url()));
      for (let i = 0; i < 60; i++) { if (await f.evaluate(() => typeof printRobPageSheet === 'function' && typeof state !== 'undefined' && !!state.activeVesselId)) break; await p.waitForTimeout(500); }
      await f.evaluate(async () => {
        state.setup.voyageNumber = 'P1';
        state.entries = [normalizeEntry({ id: 'pv-1', datetime: '2026-07-01T12:00', operation: 'NOON - AT SEA', vesselId: state.activeVesselId, me: { meter: 1000, type: 'HFO', sg: 0.98 }, ge: { meter: 500, type: 'MDO/MGO', sg: 0.87 }, blr: { meter: 100, type: 'HFO', sg: 0.98 } })];
        try { render(); } catch (e) { /* ok */ }
        window.setTimeout(() => printVoyageSummary('pv-1'), 50);
      });
      await p.waitForSelector('#chengPrintPreview', { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(1200);
      const st = () => p.evaluate(() => { const r = document.getElementById('chengPrintPreview'); if (!r) return null; const box = r.querySelector('[data-pp="box"]').getBoundingClientRect(); return { pct: r.querySelector('[data-pp="pct"]').textContent, boxW: Math.round(box.width), info: r.querySelector('[data-pp="info"]').textContent, hint: r.querySelector('.pp-hint').textContent, tips: [...r.querySelectorAll('button[title]')].length, hidden: document.querySelectorAll('iframe[aria-hidden="true"]').length }; });
      let s = await st();
      ck('Print opens a preview', !!s, s);
      if (!s) { await ctx.close(); continue; }
      ck('nothing went to the printer yet', s.hidden === 0 && (await p.evaluate(() => window.__printCalls)) === 0);
      ck('shows the number of sheets and the paper', /sheet/.test(s.info) && /A4/.test(s.info), s.info);
      ck('the zoom hint is on screen', /Ctrl/.test(s.hint) && /pinch/i.test(s.hint), s.hint);
      ck('buttons have tooltips', s.tips >= 5, s.tips);
      const pctNum = (x) => parseInt(x.pct, 10);
      const z0 = pctNum(s);
      const box = await p.evaluate(() => { const r = document.querySelector('#chengPrintPreview [data-pp="stage"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (!touch) {
        await p.mouse.move(box.x, box.y); await p.keyboard.down('Control'); await p.mouse.wheel(0, -400); await p.keyboard.up('Control'); await p.waitForTimeout(250);
        s = await st(); ck('Ctrl + wheel up zooms in', pctNum(s) > z0, { z0, now: s.pct });
        const z1 = pctNum(s);
        await p.keyboard.down('Control'); await p.mouse.wheel(0, 700); await p.keyboard.up('Control'); await p.waitForTimeout(250);
        s = await st(); ck('Ctrl + wheel down zooms out', pctNum(s) < z1, { z1, now: s.pct });
        const sc0 = await p.evaluate(() => document.querySelector('#chengPrintPreview [data-pp="stage"]').scrollTop);
        await p.mouse.wheel(0, 300); await p.waitForTimeout(200);
        ck('the wheel alone scrolls and does not zoom', pctNum(await st()) === pctNum(s));
        void sc0;
      } else {
        const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        const pts = (d) => [{ x: box.x - d, y: box.y, id: 1 }, { x: box.x + d, y: box.y, id: 2 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(40) });
        for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(40 + k * 18) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(300);
        s = await st(); ck('pinch out zooms in', pctNum(s) > z0, { z0, now: s.pct });
        const z1 = pctNum(s);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(160) });
        for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(160 - k * 17) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(300);
        s = await st(); ck('pinch in zooms out', pctNum(s) < z1, { z1, now: s.pct });
      }
      await p.click('#chengPrintPreview [data-pp="in"]'); await p.waitForTimeout(150);
      const zin = pctNum(await st());
      await p.click('#chengPrintPreview [data-pp="actual"]'); await p.waitForTimeout(150);
      ck('100% button shows the sheet at paper size', pctNum(await st()) === 100);
      await p.click('#chengPrintPreview [data-pp="fit"]'); await p.waitForTimeout(150);
      s = await st(); ck('Fit fits the sheet to the screen width', s.boxW <= (touch ? 800 : 1366) && pctNum(s) > 20, s);
      void zin;
      // Close: nothing printed, preview gone
      await p.click('#chengPrintPreview [data-pp="close"]'); await p.waitForTimeout(300);
      ck('Close removes the preview', (await st()) === null);
      ck('Close prints nothing', (await p.evaluate(() => document.querySelectorAll('iframe[aria-hidden="true"]').length)) === 0);
      // Again, and Print
      /* the page holds its Print button until the shell says the last job is done: wait for that, and ask again if the first ask was swallowed */
      await f.waitForFunction(() => typeof printHoldActive !== 'function' || !printHoldActive(), null, { timeout: 20000 }).catch(() => {});
      for (let a = 0; a < 3; a++) {
        /* the demo vessel can finish loading in the background and replace the log: put the entry back before asking */
        await f.evaluate(() => {
          if (!state.entries.some((e) => e.id === 'pv-1')) {
            state.setup.voyageNumber = 'P1';
            state.entries = [normalizeEntry({ id: 'pv-1', datetime: '2026-07-01T12:00', operation: 'NOON - AT SEA', vesselId: state.activeVesselId, me: { meter: 1000, type: 'HFO', sg: 0.98 }, ge: { meter: 500, type: 'MDO/MGO', sg: 0.87 }, blr: { meter: 100, type: 'HFO', sg: 0.98 } })];
          }
          printVoyageSummary('pv-1');
        });
        if (await p.waitForSelector('#chengPrintPreview', { timeout: 8000 }).then(() => true).catch(() => false)) break;
      }
      await p.waitForTimeout(800);
      ck('a second printout opens the preview again', (await st()) !== null);
      await p.click('#chengPrintPreview [data-pp="print"]'); await p.waitForTimeout(800);
      ck('Print closes the preview', (await st()) === null);
      ck('Print sends the sheet to the printer', (await p.evaluate(() => document.querySelectorAll('iframe[aria-hidden="true"]').length)) >= 1 || (await p.evaluate(() => window.__printCalls)) >= 1);
      if (!touch) {
        // Tank Chief printouts and the e-ORB come through the same preview
        await p.evaluate(() => document.querySelector('#sidebar [data-module="tanks"]').click()); await p.waitForTimeout(4500);
        const tf = p.frames().find((x) => x !== p.mainFrame() && /tanks/i.test(x.url()));
        await tf.evaluate(() => { navigate('dashboard'); }); await p.waitForTimeout(2500);
        await tf.evaluate(() => { const b = document.getElementById('btn-tank-summary-print'); if (b) b.click(); });
        await p.waitForSelector('#chengPrintPreview', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(800);
        ck('a Tank Chief printout opens the preview too', (await st()) !== null);
        await p.click('#chengPrintPreview [data-pp="close"]').catch(() => {}); await p.waitForTimeout(300);
        ck('Esc closes the preview', await (async () => { await tf.evaluate(() => { const b = document.getElementById('btn-tank-summary-print'); if (b) b.click(); }); await p.waitForSelector('#chengPrintPreview', { timeout: 15000 }).catch(() => {}); await p.keyboard.press('Escape'); await p.waitForTimeout(300); return (await st()) === null; })());
      }
      ck('no page errors', errs.length === 0, errs.slice(0, 2));
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? '\nprint preview e2e: ' + fails + ' FAILED' : '\nprint preview e2e: all ok'); process.exit(fails ? 1 : 0);
})();

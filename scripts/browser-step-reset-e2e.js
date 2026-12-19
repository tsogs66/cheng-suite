#!/usr/bin/env node
'use strict';
/* A page of steps starts at step 1 again once its work was printed: ECA and Spares (Voyage Chief), Daily Soundings (Tank Chief).
   Left on step 3 and printed, the page is on step 1 the next time it is opened; left on step 3 without printing, it is still on
   step 3. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('step reset e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.SRESET_PORT || 8187), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-sreset-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.__noSplash = true; }, [ENT]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
    const open = async (mod, page, ready) => {
      for (let a = 0; a < 3; a++) {
        await p.evaluate(([m, pg]) => { const x = document.querySelector('#sidebar [data-module="' + m + '"]' + (pg ? '[data-page="' + pg + '"]' : '')); if (x) x.click(); }, [mod, page]);
        await p.waitForTimeout(2200);
        const f = p.frames().find((x) => x !== p.mainFrame() && !/aioLoadLatest|robOnly/.test(x.url()) && new RegExp(mod === 'eca' || mod === 'spares' ? 'voyage' : mod, 'i').test(x.url()));
        if (f && await f.waitForSelector(ready, { state: 'attached', timeout: 9000 }).then(() => true).catch(() => false)) return f;
      }
      return null;
    };
    const printed = (f) => f.evaluate(() => window.postMessage({ type: 'chengaio-print-done', printed: true }, '*'));
    const away = async () => { await p.evaluate(() => document.querySelector('#sidebar [data-module="home"]').click()); await p.waitForTimeout(1200); };

    /* ECA */
    let f = await open('eca', '', '#ecaSteps .es-btn');
    ck('ECA opened', !!f);
    if (f) {
      await f.click('#ecaSteps .es-btn[data-eca="3"]'); await p.waitForTimeout(300);
      ck('ECA on step 3', await f.evaluate(() => ecaStep === 3));
      await away();
      f = await open('eca', '', '#ecaSteps .es-btn');
      ck('ECA left on step 3 without printing is still on step 3', !!f && await f.evaluate(() => ecaStep === 3), f && await f.evaluate(() => ecaStep));
      await printed(f); await p.waitForTimeout(200);
      ck('printing does not move the page by itself', await f.evaluate(() => ecaStep === 3));
      await away();
      f = await open('eca', '', '#ecaSteps .es-btn');
      ck('ECA printed on step 3 starts at step 1 next time', !!f && await f.evaluate(() => ecaStep === 1), f && await f.evaluate(() => ecaStep));
      /* working again after the print means the job is not finished */
      await f.click('#ecaSteps .es-btn[data-eca="2"]'); await p.waitForTimeout(200);
      await printed(f); await f.click('#ecaSteps .es-btn[data-eca="3"]'); await p.waitForTimeout(200);
      await away();
      f = await open('eca', '', '#ecaSteps .es-btn');
      ck('going through the steps again after a print cancels the reset', !!f && await f.evaluate(() => ecaStep === 3), f && await f.evaluate(() => ecaStep));
    }

    /* Spares */
    f = await open('spares', '', '#spTabs [data-sptab]');
    ck('Spares opened', !!f);
    if (f) {
      await f.click('#spTabs [data-sptab="3"]'); await p.waitForTimeout(300);
      await printed(f); await p.waitForTimeout(200);
      await away();
      f = await open('spares', '', '#spTabs [data-sptab]');
      ck('Spares printed on tab 3 starts on tab 1 next time', !!f && await f.evaluate(() => spTab === '1'), f && await f.evaluate(() => spTab));
    }

    /* Daily Soundings (Tank Chief): the frame stays while Tank Chief pages change */
    f = await open('tanks', 'fuel-report', '[data-fr-step]');
    ck('Daily Soundings opened', !!f);
    if (f) {
      await f.click('[data-fr-step="3"]'); await p.waitForTimeout(300);
      await printed(f); await p.waitForTimeout(200);
      await f.evaluate(() => navigate('dashboard')); await p.waitForTimeout(500);
      await f.evaluate(() => navigate('fuel-report')); await p.waitForTimeout(800);
      ck('Daily Soundings printed on step 3 starts at step 1 when entered again', await f.evaluate(() => !!document.querySelector('.fuel-report-page.fr-s1')), await f.evaluate(() => (document.querySelector('.fuel-report-page') || {}).className));
      await f.click('[data-fr-step="3"]'); await p.waitForTimeout(300);
      await f.evaluate(() => navigate('dashboard')); await p.waitForTimeout(500);
      await f.evaluate(() => navigate('fuel-report')); await p.waitForTimeout(800);
      ck('Daily Soundings left on step 3 without printing stays on step 3', await f.evaluate(() => !!document.querySelector('.fuel-report-page.fr-s3')));
    }
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'step reset e2e: ' + fails + ' FAILED' : 'step reset e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

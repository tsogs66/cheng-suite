#!/usr/bin/env node
'use strict';
/* The Back button (Android Back, browser Back) inside a stepped page goes back one step; at step 1 it leaves the page as before.
   ECA (Voyage Chief frame) and Daily Soundings (Tank Chief frame) inside the shell. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('step back e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.STEPBACK_PORT || 8179), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-stepback-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, screen: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('[data-module]', { state: 'attached' }); await p.waitForTimeout(1500);
    const open = (sel) => p.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, sel);
    const frame = async (re) => { for (let i = 0; i < 60; i++) { const f = p.frames().find((x) => re.test(x.url())); if (f) return f; await p.waitForTimeout(250); } return null; };
    const where = () => p.evaluate(() => { const a = document.querySelector('#sidebar .nav-item.active'); return a ? a.dataset.module + (a.dataset.page ? ':' + a.dataset.page : '') : null; });

    console.log('== ECA (Voyage Chief frame)');
    await open('#sidebar .nav-item[data-module="eca"]'); await p.waitForTimeout(3500);
    let f = await frame(/voyage/);
    ck('the ECA page is open in a frame', !!f);
    await f.waitForSelector('#ecaNext', { state: 'attached', timeout: 20000 });
    const step = () => f.evaluate(() => (typeof ecaStep !== 'undefined' ? ecaStep : (document.getElementById('ecaBack').disabled ? 1 : 2)));
    await p.waitForTimeout(1500);
    ck('it starts on step 1 with Back disabled', (await step()) === 1 && (await f.evaluate(() => document.getElementById('ecaBack').disabled)));
    /* the page is ready once it has written the first step's hint; before that its buttons are not wired yet (slower on a busy machine) */
    await f.waitForFunction(() => { const h = document.getElementById('ecaHint'); return !!(h && h.textContent.trim()); }, null, { timeout: 60000 }).catch(() => {});
    /* then press Next until it takes */
    for (let i = 0; i < 12 && (await step()) !== 2; i++) { await f.evaluate(() => document.getElementById('ecaNext').click()); await p.waitForTimeout(700); }
    ck('Next goes to step 2', (await step()) === 2, await f.evaluate(() => ({ step: typeof ecaStep !== 'undefined' ? ecaStep : null, hint: (document.getElementById('ecaHint') || {}).textContent, steps: document.querySelectorAll('#ecaSteps .es-btn').length, nextHidden: document.getElementById('ecaNext').hidden, nextDisabled: document.getElementById('ecaNext').disabled })));
    await p.goBack(); await p.waitForTimeout(700);
    ck('Back goes back one step, not off the page', (await step()) === 1 && (await where()) === 'eca', { step: await step(), where: await where() });
    await p.goBack(); await p.waitForTimeout(1500);
    ck('Back at step 1 leaves the page as before', (await where()) !== 'eca', await where());
    await p.goForward().catch(() => {}); await p.waitForTimeout(800);

    console.log('== Daily Soundings (Tank Chief frame)');
    await open('#sidebar .nav-item[data-module="tanks"][data-page="fuel-report"]'); await p.waitForTimeout(3500);
    f = null;
    for (let i = 0; i < 80 && !f; i++) { for (const x of p.frames()) { if (!/tanks/.test(x.url())) continue; if (await x.evaluate(() => !!document.querySelector('[data-fr-go="1"]')).catch(() => false)) { f = x; break; } } if (!f) await p.waitForTimeout(250); }
    ck('Daily Soundings is open in a frame', !!f);
    if (!f) { await b.close(); srv.kill(); process.exit(1); }
    const frStep = () => f.evaluate(() => { const b = document.querySelector('[data-fr-go="-1"]'); return b && !b.hidden ? 2 : 1; });
    ck('it starts on step 1', (await frStep()) === 1);
    for (let i = 0; i < 12 && (await frStep()) !== 2; i++) { await f.evaluate(() => { const n = document.querySelector('[data-fr-go="1"]'); if (n) n.click(); }); await p.waitForTimeout(700); }
    ck('Next goes to step 2', (await frStep()) === 2);
    const before = await where();
    await p.goBack(); await p.waitForTimeout(800);
    ck('Back goes back one step, not off the page', (await frStep()) === 1 && (await where()) === before, { step: await frStep(), where: await where(), before });
    ck('no page errors', errs.length === 0, errs);
    await ctx.close(); await b.close();
  } finally { try { srv.kill(); } catch (e) { /* gone */ } }
  console.log(fails ? 'step back e2e: ' + fails + ' FAILED' : 'step back e2e: all ok');
  process.exit(fails ? 1 : 0);
})();

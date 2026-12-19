#!/usr/bin/env node
'use strict';
/* Bunkering (five steps): the page buttons sit in the delivery row under the steps, not in a block of their own, and still work.
   Skips when Chrome or playwright-core is absent. */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null;
for (const name of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(name); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('bunker actions e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }

const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.BUNKACT_PORT || 8173);
const root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-bunkact-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : '')); if (!ok) fails++; };
const planFile = () => path.join(DATA, 'vessels', fs.readdirSync(path.join(DATA, 'vessels'))[0], 'bunker-plan.json');
const stored = () => JSON.parse(fs.readFileSync(planFile(), 'utf8'));

(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) {
      try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); }
    }
    const browser = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript((raw) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } }, ENT);
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e.message || e)));
    page.on('dialog', (d) => d.accept());
    const frame = async () => { for (let i = 0; i < 40; i++) { const f = page.frames().find((x) => x !== page.mainFrame() && !/robOnly|aioLoadLatest/.test(x.url()) && /\/tanks\//.test(x.url())); if (f) return f; await page.waitForTimeout(250); } return null; };
    const open = async () => {
      await page.goto('http://127.0.0.1:' + PORT + '/');
      await page.waitForSelector('#sidebar .nav-item', { state: 'attached' });
      await page.waitForTimeout(1500);
      await page.evaluate(() => { const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'bunkeringplan'); if (el) el.click(); });
      await page.waitForTimeout(4500);
      return frame();
    };
    const hasLine = (f) => f.evaluate(() => !!document.getElementById('bp-remove-distillate'));

    let f = await open();
    for (let i = 0; i < 24 && !(await f.evaluate(() => !!document.getElementById('bp-save')).catch(() => false)); i++) {
      await page.waitForTimeout(1000); f = await frame();
      if (i === 8 || i === 16) { await page.evaluate(() => { const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'bunkeringplan'); if (el) el.click(); }); await page.waitForTimeout(2500); f = await frame(); }
    }
    if (!(await f.evaluate(() => !!document.getElementById('bp-save')).catch(() => false))) console.log('DEBUG frame', f.url(), JSON.stringify(await f.evaluate(() => ({ t: document.body.innerText.slice(0, 200), main: (document.getElementById('main') || {}).children && [...document.getElementById('main').children].map((c) => c.tagName + '.' + c.className).slice(0, 6) })).catch((e) => String(e))), 'frames', page.frames().map((x) => x.url().replace(/^.*\/\/[^/]+/, '')).join(' | '));
    const where = () => f.evaluate(() => {
      const ids = ['bp-print-save', 'bp-save', 'bp-print-only', 'bp-new'];
      const bar = document.querySelector('.bk-actions');
      const head = [...document.querySelectorAll('.page-head .btn-row')].find((x) => x.offsetParent && x.querySelector('button:not([id$="-menu"])'));
      const r = (document.querySelector('.fuel-report-page') || document.body).getBoundingClientRect();
      const nav = document.querySelector('.bk-ops');
      return { inBar: ids.map((i) => !!(bar && bar.querySelector('#' + i))), headHasButtons: !!head, firstPanelGap: Math.round(r.top - (nav ? nav.getBoundingClientRect().bottom : 0)) };
    });
    let r = await where();
    check('Print & Save, Save only, Print only and New plan are in the save-and-print panel', r.inBar.every(Boolean), JSON.stringify(r.inBar));
    check('no button block under the title', !r.headHasButtons);
    check('the page starts close under the delivery row (title only between)', r.firstPanelGap < 90, String(r.firstPanelGap));
    await f.evaluate(() => document.getElementById('bp-save').scrollIntoView({ block: 'center' }));
    await f.click('#bp-save'); await page.waitForTimeout(2500); f = await frame();
    check('Save only still saves the plan', fs.existsSync(planFile()));
    check('the buttons are still in the panel after the page refreshed', (await where()).inBar.every(Boolean));
    check('Capture from photo sits at the top of the sheet', await f.evaluate(() => { const c = document.getElementById('bp-capture'); return !c || !!c.closest('.bk-inputbar'); }));
    check('no page errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  } finally { srv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'bunker actions e2e: all ok'); process.exit(fails ? 1 : 0);
})();

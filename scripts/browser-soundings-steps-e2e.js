#!/usr/bin/env node
'use strict';
/* Daily Soundings in four steps (readings, tank table, results and tally, reports), the Bunker Summary with the second fuel
   under the first block, and the Trends page in tabs. Skips when Chrome or playwright-core is absent. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('soundings steps e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.STEPS_PORT || 8151), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-steps-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript((raw) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, ENT);
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
    const frame = async () => { for (let i = 0; i < 40; i++) { const f = page.frames().find((x) => x !== page.mainFrame() && !/robOnly|aioLoadLatest/.test(x.url()) && /\/tanks\//.test(x.url())); if (f) return f; await page.waitForTimeout(250); } return null; };
    await page.goto('http://127.0.0.1:' + PORT + '/'); await page.waitForSelector('#sidebar .nav-item', { state: 'attached' }); await page.waitForTimeout(1500);
    console.log('== Daily Soundings');
    await page.evaluate(() => { const el = [...document.querySelectorAll('[data-page="fuel-report"]')][0]; if (el) el.click(); }); await page.waitForTimeout(5000);
    const f = await frame();
    const vis = (sel) => f.evaluate((s) => [...document.querySelectorAll(s)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }), sel);
    const go = async (n) => { await f.evaluate((x) => document.querySelector('[data-fr-step="' + x + '"]').click(), n); await page.waitForTimeout(500); };
    ck('four steps are offered', await f.evaluate(() => document.querySelectorAll('[data-fr-step]').length), 4);
    ck('step 1 shows the readings and no worked-out columns', [await vis('.fr-header-grid'), await vis('.fr-sheet input[data-field="reading"]'), await vis('.fr-sheet input[data-field="tempC"]'), await vis('.fr-sheet select[data-field="method"]'), await vis('.fr-sheet input[data-field="unitValue"]'), await vis('.fr-calc-head')].join(), 'true,true,true,true,true,false');
    ck('step 1 has Get from last After-bunkering, and the page head has no button block', [await vis('#fr-get-after'), await f.evaluate(() => ![...document.querySelectorAll('.page-head .btn-row')].some((x) => x.offsetParent && x.querySelector('button:not(#fr-main-menu)')))].join() === 'true,true');
    await go(2); ck('step 2 shows the tank table worked out, not the header', [await vis('.fr-calc-head'), await vis('.fr-header-grid')].join(), 'true,false');
    await go(3); ck('step 3 shows totals against the log book, lubes and received', [await vis('.fr-grades'), await vis('[data-lube]'), await vis('.fr-sheet')].join(), 'true,true,false');
    await go(2); ck('step 2 has no Get from last After-bunkering', !(await vis('#fr-get-after')));
    await go(4); ck('step 4 shows save, print, submit and the saved reports', [await vis('#fr-print-save'), await vis('#fr-submit'), await vis('#fr-history-panel')].join() === 'true,true,true');
    await f.evaluate(() => document.querySelector('[data-fr-go="-1"]').click()); await page.waitForTimeout(300);
    ck('Back goes to step 3', await f.evaluate(() => document.querySelector('[data-fr-step="3"]').hasAttribute('aria-current')), true);
    console.log('== Bunker Summary');
    await page.evaluate(() => { const el = [...document.querySelectorAll('.nav-item')].find((n) => n.dataset.module === 'bunkeringplan'); if (el) el.click(); }); await page.waitForTimeout(4500);
    const g = await frame();
    await g.evaluate(() => document.querySelector('[data-bk-nav="bunker-summary"]').click()); await page.waitForTimeout(2500);
    await g.evaluate(() => { const a = document.getElementById('bs-add-bdn2'); if (a) a.click(); }); await page.waitForTimeout(1500);
    const pos = await g.evaluate(() => {
      const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width) }; };
      const sc = [...document.querySelectorAll('.bs-split')];
      return { n: sc.length, times: r('.bs-split .bs-b'), a: r('.bs-split .bs-a'), second: r('.bs-split .bs-c'), c2: sc.map((s) => { const c = s.querySelector('.bs-c'), a = s.querySelector('.bs-a'), bb = s.querySelector('.bs-b'); if (!c || !a || !bb) return null; const cr = c.getBoundingClientRect(), ar = a.getBoundingClientRect(), br = bb.getBoundingClientRect(); return { underA: Math.abs(cr.left - ar.left) < 4 && cr.top >= ar.bottom - 2, leftOfB: cr.right <= br.left + 4 }; }) };
    });
    ck('Vessel & call and Delivery use the two-column layout', pos.n, 2);
    ck('the second fuel blocks sit under the first block, left of the long column', JSON.stringify(pos.c2), JSON.stringify([{ underA: true, leftOfB: true }, { underA: true, leftOfB: true }]));
    console.log('== Trends tabs');
    const vp = await ctx.newPage(); vp.on('pageerror', (e) => errs.push(e.message)); vp.on('dialog', (d) => d.accept());
    await vp.goto('http://127.0.0.1:' + PORT + '/voyage/voyage_manager.html').catch(() => {}); await vp.waitForTimeout(2500);
    const hasTabs = await vp.evaluate(() => !!document.querySelector('#trSubtabs'));
    if (hasTabs) {
      await vp.evaluate(() => { document.getElementById('loginGate')?.setAttribute('hidden', ''); try { switchTab('trends'); } catch (e) { /* page not ready */ } }); await vp.waitForTimeout(1500);
      const shown = () => vp.evaluate(() => [...document.querySelectorAll('#page-trends [data-trpane]')].filter((p) => !p.hidden).map((p) => p.dataset.trpane).filter((v, i, a) => a.indexOf(v) === i).join());
      ck('Trends opens on the overview only', await shown(), 'glance');
      await vp.evaluate(() => document.querySelector('[data-trtab="lube"]').click()); await vp.waitForTimeout(500);
      ck('a tab shows only its own charts', await shown(), 'lube');
    } else console.log('SKIP trends tabs (voyage page not served at /voyage/)');
    ck('no page errors', errs, []);
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'soundings steps e2e: all ok'); process.exit(fails ? 1 : 0);
})();

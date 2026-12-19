#!/usr/bin/env node
'use strict';
/* Voyage Chief in the suite: Load Selected Leg and Load Vessel ask before they change what is on screen. Saying no changes
   nothing; saying yes files the current leg first and loads. The question is intercepted (no native dialog is involved), and
   its text is checked. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('voyage confirm e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.VCONFIRM_PORT || 8181), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-vconfirm-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelector('#sidebar [data-module="voyage"][data-page="summary"]').click()); await p.waitForTimeout(3500);
    const f = p.frames().find((x) => /voyage/i.test(x.url()) && x !== p.mainFrame() && !/homeview=|robOnly|aioLoadLatest/.test(x.url()));
    ck('Voyage page open', !!f);
    // The demo ship arrives in the background a few seconds after start; let it land before building on top of it.
    for (let i = 0; i < 80; i++) { if (await f.evaluate(() => state.entries.length > 0)) break; await p.waitForTimeout(500); }
    await p.waitForTimeout(2500);
    // Build two filed legs ourselves (T1, then T2 on screen), so the test does not depend on demo data loading in the background.
    const setup = await f.evaluate(async () => {
      const mk = (vn, n) => { state.setup.voyageNumber = vn; state.setup.shipCondition = 'B'; state.entries = []; for (let i = 0; i < n; i++) state.entries.push(normalizeEntry({ id: 'qa-' + vn + '-' + i, datetime: '2026-07-0' + (i + 1) + 'T12:00', operation: 'NOON - AT SEA', vesselId: state.activeVesselId })); };
      mk('T1', 2); await archiveActiveVoyageLeg();
      mk('T2', 1); await archiveActiveVoyageLeg();
      return { vn: 'T1', cond: 'B', n: 2 };
    });
    ck('two legs are filed and T2 is on screen', await f.evaluate(async () => state.setup.voyageNumber === 'T2' && (await listVoyageLegsForVessel(state.activeVesselId)).length >= 2));
    await f.evaluate(() => { window.__asked = []; window.__answer = false; window.askConfirm = async (m, ok) => { window.__asked.push({ m, ok }); return window.__answer; }; });
    const before = await f.evaluate(() => ({ vn: state.setup.voyageNumber, cond: state.setup.shipCondition, n: state.entries.length }));
    await f.evaluate(async (s) => { switchTab('setup'); await renderVoyageLibrary(); const sel = document.getElementById('s_voyageSelect'); sel.value = s.vn; document.getElementById('s_legCondition').value = s.cond; }, setup);
    await f.evaluate(() => document.getElementById('btnLoadVoyageLeg').click()); await p.waitForTimeout(800);
    let a = await f.evaluate(() => window.__asked);
    ck('Load Selected Leg asks even though the current leg is already saved', a.length === 1 && /^Load voyage /.test(a[0].m) && a[0].ok === 'Load voyage', a);
    ck('the question says the current leg is saved first and nothing is deleted', a.length === 1 && /saved to the Voyage Library first/.test(a[0].m) && /Nothing is deleted/.test(a[0].m) && /What will happen/.test(a[0].m), a[0] && a[0].m);
    const afterNo = await f.evaluate(() => ({ vn: state.setup.voyageNumber, cond: state.setup.shipCondition, n: state.entries.length }));
    ck('answering No changes nothing', JSON.stringify(afterNo) === JSON.stringify(before), { before, afterNo });
    await f.evaluate(() => { window.__asked = []; window.__answer = true; });
    await f.evaluate(() => document.getElementById('btnLoadVoyageLeg').click()); await p.waitForTimeout(2500);
    a = await f.evaluate(() => window.__asked);
    const after = await f.evaluate(() => ({ vn: state.setup.voyageNumber, cond: state.setup.shipCondition, n: state.entries.length }));
    ck('answering Yes loads the leg', a.length === 1 && after.vn === 'T1' && after.n === 2, { a: a.length, after });
    ck('the library still holds the leg', await f.evaluate(async (s) => (await listVoyageLegsForVessel(state.activeVesselId)).some((l) => (l.voyageNumber || '').trim() === s.vn), setup));
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'voyage confirm e2e: ' + fails + ' FAILED' : 'voyage confirm e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

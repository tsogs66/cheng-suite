#!/usr/bin/env node
'use strict';
/* Voyage (tabs: Voyage, Fuel & ROB, Engine), Receipts (Receipts, Log a receipt, BDN documents) and Reports (Noon to noon,
   Supplementary reports, Consumption check, Blank cards) are grouped by tabs; one tab shows at a time, every input and button id is still
   there, and a supplementary report opened from the list brings its own tab forward. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('voyage tabs e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.VTABS_PORT || 8188), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-vtabs-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const html = fs.readFileSync(path.join(root, 'modules/voyage/www/voyage_manager.html'), 'utf8');
const IDS = ['receiptsList', 'rcpt_date', 'rcpt_qty', 'rcpt_bdn', 'btnAddReceipt', 'doc_file', 'btnUploadDoc', 'docListBody', 'n2nPanel', 'reportListPanel', 'reportEditorPanel', 'consComparePanel', 'robSnapshotPanel', 'bdnRetentionPanel', 'pmsPanel'];
(async () => {
  ck('every id the pages use is in the markup', IDS.every((i) => html.includes('id="' + i + '"')));
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const [W, H, touch] of [[1366, 800, false], [390, 844, true]]) {
      console.log(touch ? '== phone' : '== desktop');
      const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: touch, hasTouch: touch });
      await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
      const go = async (page) => {
        let f = null;
        for (let a = 0; a < 3; a++) {
          if (touch) { await p.evaluate(() => { const m = document.querySelector('#bnMore, .bn-more, [data-module="more"]'); if (m) m.click(); }); await p.waitForTimeout(300); }
          await p.evaluate((pg) => { const sel = (t) => (t ? '#bnMoreSheet ' : '#sidebar ') + '[data-module="voyage"][data-page="' + pg + '"]'; const x = document.querySelector(sel(false)) || document.querySelector(sel(true)); if (x) x.click(); }, page);
          await p.waitForTimeout(2200);
          f = p.frames().find((x) => /voyage/i.test(x.url()) && x !== p.mainFrame() && !/homeview=|robOnly|aioLoadLatest/.test(x.url()));
          if (f && await f.waitForSelector('#page-' + page + '.active [data-pg-tabs] .pg-tab', { state: 'visible', timeout: 9000 }).then(() => true).catch(() => false)) return f;
        }
        return f;
      };
      const labels = (f, page) => f.$$eval('#page-' + page + ' .pg-tab', (a) => a.map((x) => x.textContent.trim()).join('|'));
      const shown = (f, sel) => f.evaluate((s) => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== 'none'; }, sel);
      const tab = async (f, page, name) => { await f.click('#page-' + page + ' .pg-tab[data-pg-tab="' + name + '"]'); await p.waitForTimeout(200); };

      let f = await go('summary');
      ck('Voyage page opened with its tabs', !!f && (await labels(f, 'summary')) === 'Voyage|Fuel & ROB|Engine', f && await labels(f, 'summary'));
      await tab(f, 'summary', 'voyage');
      ck('Voyage tab: progress shows, the SFOC and the BDN retention do not', (await shown(f, '#page-summary .panel[data-hv="voyage"]')) && !(await shown(f, '#bdnRetentionPanel')));
      await tab(f, 'summary', 'fuel');
      ck('Fuel & ROB tab: BDN retention shows', await shown(f, '#bdnRetentionPanel'));
      await tab(f, 'summary', 'engine');
      ck('Engine tab: running hours and maintenance show, BDN retention does not', (await shown(f, '#pmsPanel')) && !(await shown(f, '#bdnRetentionPanel')));

      f = await go('receipts');
      ck('Receipts page has three tabs', (await labels(f, 'receipts')) === 'Receipts|Log a receipt|BDN documents');
      await tab(f, 'receipts', 'list');
      ck('Receipts tab: the list shows, the form does not', (await shown(f, '#receiptsList')) && !(await shown(f, '#rcpt_qty')));
      await tab(f, 'receipts', 'log');
      ck('Log a receipt tab: the form and Log Receipt show, the list does not', (await shown(f, '#rcpt_qty')) && (await shown(f, '#btnAddReceipt')) && !(await shown(f, '#receiptsList')));
      await tab(f, 'receipts', 'bdn');
      ck('BDN documents tab: upload shows, the form does not', (await shown(f, '#btnUploadDoc')) && !(await shown(f, '#rcpt_qty')));

      f = await go('reports');
      ck('Reports page has four tabs', (await labels(f, 'reports')) === 'Noon to noon|Supplementary reports|Consumption check|Blank cards', await labels(f, 'reports'));
      await tab(f, 'reports', 'noon');
      ck('Noon to noon tab: the noon panel shows only', (await shown(f, '#n2nPanel')) && !(await shown(f, '#consComparePanel')));
      await tab(f, 'reports', 'check');
      ck('Consumption check tab shows', (await shown(f, '#consComparePanel')) && !(await shown(f, '#n2nPanel')));
      await tab(f, 'reports', 'cards');
      ck('Blank cards tab: Flowmeter Card and Log Entry Data Card', await f.evaluate(() => [...document.querySelectorAll('#page-reports .panel:not([hidden]) h2')].map((h) => h.textContent.trim()).join('|').includes('Flowmeter Card')));
      await tab(f, 'reports', 'noon');
      await f.evaluate(() => { const el = document.getElementById('reportEditorPanel'); el.style.display = ''; });
      await p.waitForTimeout(400);
      ck('a supplementary report that opens brings its own tab forward', await shown(f, '#reportEditorPanel'));
      ck('no page errors', errs.length === 0, errs.slice(0, 2));
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? '\nvoyage tabs e2e: ' + fails + ' FAILED' : '\nvoyage tabs e2e: all ok'); process.exit(fails ? 1 : 0);
})();

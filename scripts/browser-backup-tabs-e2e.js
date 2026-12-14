#!/usr/bin/env node
'use strict';
/* Backup & Sync in four tabs (Server & sync, Main database, Voyage data, Tank data). Every id the page's code and the other
   pages use is still there, one tab shows at a time, nothing spills sideways on a phone or an Android tablet (both ways), and
   the old "Setup" / "Tank backup" menu entries are gone while the pages they led to still open from the tabs. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('backup tabs e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.BKTABS_PORT || 8179), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-bktabs-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const IDS = ['bk-live-sync-host', 'bk-suite-url', 'bk-suite-token', 'bk-voy-sync-vessel', 'bk-voy-sync-device', 'bk-suite-save', 'bk-suite-test', 'bk-suite-status', 'bk-suite-summary',
  'bk-check-voyage', 'bk-check-tanks', 'bk-check-misc', 'bk-consistency-apply', 'bk-consistency-list', 'bk-lib-refresh', 'bk-lib-list',
  'bk-suite-all', 'bk-suite-restore', 'bk-suite-merge', 'bk-suite-file', 'bk-misc-export', 'bk-misc-restore', 'bk-misc-merge', 'bk-misc-file',
  'bk-tank-full', 'bk-tank-import', 'bk-tank-file', 'bk-tank-vessel', 'bk-tank-vessel-import', 'bk-tank-vessel-file', 'bk-tank-status',
  'bk-voyage-db', 'bk-voyage-restore', 'bk-voyage-merge', 'bk-voyage-db-file', 'bk-voyage-vessel', 'bk-voyage-vessel-import', 'bk-voyage-vessel-file', 'bk-voyage-status', 'bk-voyage-bridge-host'];
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const open = async (W, H, touch) => {
      const ctx = await b.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, isMobile: !!touch, hasTouch: !!touch });
      await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
      return { ctx, p, errs };
    };
    const goBackup = async (p, touch) => {
      if (touch) { await p.evaluate(() => { const m = document.querySelector('#bnMore, .bn-more, [data-module="more"]'); if (m) m.click(); }); await p.waitForTimeout(300); }
      await p.evaluate(() => { const a = document.querySelector('[data-module="backup"]'); a.click(); });
      await p.waitForSelector('.backup-page .bk-tab', { timeout: 8000 }); await p.waitForTimeout(500);
    };
    const visibleTab = (p) => p.evaluate(() => [...document.querySelectorAll('.bk-pane')].filter((x) => !x.hidden).map((x) => x.id));

    console.log('== desktop');
    let { ctx, p, errs } = await open(1366, 800, false);
    const menu = await p.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].map((a) => a.textContent.trim()));
    ck('no "Setup" entry any more', !menu.includes('Setup'), menu);
    ck('no "Tank backup" entry any more', !menu.includes('Tank backup'), menu);
    ck('the renamed entries are there', ['Fleet Register', 'Fuel & Machinery Setup', 'Superintendent summary', 'Tank Voyage Report', 'Tank guide'].every((n) => menu.includes(n)), menu);
    await goBackup(p, false);
    ck('four tabs', (await p.$$eval('.bk-tab', (a) => a.map((x) => x.textContent.trim()))).join('|') === 'Server & sync|Main database|Voyage data|Tank data');
    const missing = await p.evaluate((ids) => ids.filter((i) => !document.getElementById(i)), IDS);
    ck('every id the code uses is still on the page', missing.length === 0, missing);
    ck('only one tab shows at a time', (await visibleTab(p)).length === 1, await visibleTab(p));
    for (const [t, pane] of [['main', 'bk-pane-main'], ['voyage', 'bk-pane-voyage'], ['tank', 'bk-pane-tank'], ['server', 'bk-pane-server']]) {
      await p.click('#bk-tab-' + t); await p.waitForTimeout(150);
      ck('tab ' + t + ' shows its own section', (await visibleTab(p)).join() === pane, await visibleTab(p));
    }
    await p.click('#bk-tab-tank'); await p.waitForTimeout(100);
    ck('the Tank tab holds the tank backup buttons', await p.evaluate(() => { const v = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().height > 0; }; return v('bk-tank-full') && v('bk-tank-import') && v('bk-tank-vessel-import'); }));
    ck('the Voyage tab is not showing them', await p.evaluate(() => document.getElementById('bk-voyage-db').getBoundingClientRect().height === 0));
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(100);
    ck('arrow keys move between tabs', (await visibleTab(p)).join() === 'bk-pane-voyage', await visibleTab(p));
    await p.reload(); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500); await goBackup(p, false);
    ck('the chosen tab is remembered', (await visibleTab(p)).join() === 'bk-pane-voyage', await visibleTab(p));
    await p.click('#bk-open-voyage-tools'); await p.waitForTimeout(2500);
    const vf = p.frames().find((f) => /voyage/i.test(f.url()) && f !== p.mainFrame());
    if (vf) await vf.waitForSelector('#page-data.active .vt-tab', { timeout: 10000 }).catch(() => {});
    ck('"Open Voyage data tools" opens the voyage tools page', !!vf && await vf.evaluate(() => { const pg = document.getElementById('page-data'); return !!pg && pg.classList.contains('active'); }).catch(() => false));
    if (vf) {
      ck('voyage tools: server fields and duplicate backups are hidden, leg sync and tools stay', await vf.evaluate(() => { const vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().height > 0; }; return !vis('sync_serverUrl') && !vis('vesselLibraryPanel') && !vis('btnDbBackup') && vis('btnSyncNow') && vis('btnSaveSyncSettings') && vis('sync_auto'); }) || await vf.evaluate(() => ['sync_serverUrl','vesselLibraryPanel','btnDbBackup','btnSyncNow','btnSaveSyncSettings','sync_auto'].map((id) => { const e = document.getElementById(id); return id + ':' + (e ? Math.round(e.getBoundingClientRect().height) : 'none'); }).join(' ')));
      await vf.click('.vt-tab[data-vt-tab="safety"]'); await p.waitForTimeout(150);
      ck('voyage tools: Undo & history tab', await vf.evaluate(() => { const vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().height > 0; }; return vis('btnUndoLastOverwrite') && vis('btnRefreshSyncLog') && vis('btnPurgeDeletedBackup') && !vis('btnSyncNow'); }));
      await vf.click('.vt-tab[data-vt-tab="exports"]'); await p.waitForTimeout(150);
      ck('voyage tools: Exports tab', await vf.evaluate(() => { const vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().height > 0; }; return vis('btnExportCSVLog') && vis('btnExportDcs') && vis('btnHandoverPack') && vis('btnRecalculateAllData'); }));
      await vf.click('#vtBackToBackup'); await p.waitForSelector('.backup-page .bk-tab', { timeout: 8000 });
      ck('the back button returns to Backup & Sync', true);
    }
    await p.click('#bk-tab-tank'); await p.click('#bk-open-tank-tools'); await p.waitForTimeout(2500);
    const tf = p.frames().find((f) => /tanks\/.*page=settings/i.test(f.url()));
    if (tf) await tf.waitForSelector('#btn-push', { timeout: 8000 }).catch(() => {});
    ck('"Open Tank peer sync" opens the tank page with only peer tools', !!tf && await tf.evaluate(() => { const vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().height > 0; }; return vis('btn-push') && vis('btn-pull') && vis('btn-flush') && !vis('btn-backup') && !vis('btn-import') && !vis('btn-export-vessel') && !vis('sync-url'); }).catch(() => false));
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await ctx.close();

    for (const [name, W, H, touch] of [['phone', 390, 800, true], ['Android tablet portrait', 800, 1280, true], ['Android tablet landscape', 1280, 800, true]]) {
      console.log('== ' + name);
      ({ ctx, p, errs } = await open(W, H, touch));
      await goBackup(p, touch);
      for (const t of ['server', 'main', 'voyage', 'tank']) {
        await p.click('#bk-tab-' + t); await p.waitForTimeout(200);
        const m = await p.evaluate(() => {
          const r = (e) => e.getBoundingClientRect(); const pane = [...document.querySelectorAll('.bk-pane')].find((x) => !x.hidden);
          const over = [...pane.querySelectorAll('button, input, select, .field')].filter((e) => r(e).width > 0 && (r(e).right > innerWidth + 1 || r(e).left < -1)).map((e) => e.id || e.className);
          const small = [...pane.querySelectorAll('button')].filter((e) => r(e).width > 0 && r(e).height < 40).map((e) => e.id || e.textContent.trim());
          const tabs = [...document.querySelectorAll('.bk-tab')].map((e) => r(e).height);
          return { over, small, tabH: Math.min(...tabs), docW: document.documentElement.scrollWidth, vw: innerWidth };
        });
        ck(name + ' / ' + t + ': nothing outside the screen', m.over.length === 0 && m.docW <= m.vw + 1, m);
        ck(name + ' / ' + t + ': buttons are finger-sized', m.small.length === 0 && m.tabH >= 44, m);
      }
      ck(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'backup tabs e2e: ' + fails + ' FAILED' : 'backup tabs e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

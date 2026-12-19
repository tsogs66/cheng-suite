#!/usr/bin/env node
'use strict';
/* Log Entry steps 2 to 4 say "Step 1 has changes that are not filed yet" only when the person changed step 1 after the watch
   was filed. After Add Entry / Update Entry, or when the program itself re-fills a field a moment later (fuel properties from
   Tank Chief, defaults), the note must go away and stay away. Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('step note e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.STEPNOTE_PORT || 8183), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-stepnote-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { if (process.env.STEPNOTE_DEBUG) console.log('ALERT', d.message().slice(0, 160)); d.accept(); });
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(2000);
    await p.evaluate(() => document.querySelector('#sidebar [data-module="voyage"][data-page="entry"]').click()); await p.waitForTimeout(4500);
    const f = p.frames().find((x) => /voyage/i.test(x.url()) && x !== p.mainFrame() && !/homeview=|robOnly|aioLoadLatest/.test(x.url()));
    /* the program has finished starting (its last step) and the splash is gone: a late redraw of the form is what made step 1 look empty */
    for (let i = 0; i < 60; i++) { if (await f.evaluate(() => typeof esUpdateStale === 'function' && !!document.getElementById('esStale') && /ready/.test((document.getElementById('dbStatus') || {}).textContent || '') && !document.documentElement.classList.contains('loading-splash-open'))) break; await p.waitForTimeout(500); }
    await p.waitForTimeout(1500);
    // an entry on screen with its summary open (steps 2 to 4 show the saved watch)
    const openEntry = () => f.evaluate(async () => {
      state.setup.voyageNumber = state.setup.voyageNumber || 'N1';
      const e = normalizeEntry({ id: 'qa-note-1', datetime: '2026-07-01T12:00', operation: 'NOON - AT SEA', vesselId: state.activeVesselId, me: { meter: 1000, type: 'HFO', sg: 0.98 }, ge: { meter: 500, type: 'MDO/MGO', sg: 0.87 }, blr: { meter: 200, type: 'MDO/MGO', sg: 0.87 } });
      state.entries = [e];
      render();
      loadEntryIntoForm(e.id);
      openVoyageSummary(e.id);
      esSetStep(2, { quiet: true });
      await new Promise((r) => setTimeout(r, 700));
      return { editing: !!editingId, open: esSummaryOpen(), step: esStep };
    });
    // the demo vessel can finish loading in the background a moment later and redraw the page: ask again until the entry stays open
    let ready = await openEntry();
    for (let i = 0; i < 6 && !(ready.editing && ready.open && ready.step === 2); i++) { await p.waitForTimeout(1500); ready = await openEntry(); }
    ck('an entry is open on step 2', ready.editing && ready.open && ready.step === 2, ready);
    const shown = () => f.evaluate(() => { esUpdateStale(); const el = document.getElementById('esStale'); return !!el && !el.hidden; });
    ck('nothing changed: the note is not shown', !(await shown()));
    // the program re-fills a field on its own a moment after the save (no one touched the form)
    await f.evaluate(() => { const el = document.getElementById('me_sg') || document.querySelector('#logEntryFormPanel input[type="number"]'); el.value = String((parseFloat(el.value) || 0) + 0.123); });
    ck('a field filled by the program, untouched by the person: still no note', !(await shown()));
    await f.evaluate(() => { esStep = 2; esRender(); });
    ck('…and it stays away after the screen is redrawn', !(await shown()));
    // now the person edits step 1
    let sel = null;
    for (let i = 0; i < 20 && !sel; i++) {
      await f.evaluate(() => { esSetStep(1, { quiet: true }); }); await p.waitForTimeout(600);
      sel = await f.evaluate(() => { const vis = (n) => n.offsetWidth > 0 && n.offsetHeight > 0; const el = [...document.querySelectorAll('#logEntryFormPanel input:not([type="hidden"]):not([type="checkbox"]):not([readonly]):not([disabled])')].find(vis); if (!el) return null; el.id = el.id || 'qa-edit'; return '#' + el.id; });
    }
    if (!sel) console.log('DEBUG step 1 has no visible field', JSON.stringify(await f.evaluate(() => ({ step: esStep, panel: !!document.getElementById('logEntryFormPanel'), inputs: document.querySelectorAll('#logEntryFormPanel input').length, vis: [...document.querySelectorAll('#logEntryFormPanel input')].filter((n) => n.offsetWidth > 0).length, hidden: (document.getElementById('logEntryFormPanel') || {}).hidden, html: (document.getElementById('logEntryFormPanel') || { innerHTML: '' }).innerHTML.slice(0, 160) }))));
    await f.click(sel); await p.keyboard.type('7');
    await f.evaluate(() => esSetStep(2, { quiet: true }));
    ck('the person changed step 1: the note appears', await shown());
    // Update Entry files it
    await f.evaluate(() => document.getElementById('esUpdate').click()); await p.waitForTimeout(2500);
    ck('after Update Entry the note is gone', !(await shown()));
    await f.evaluate(() => esSetStep(3, { quiet: true })); await p.waitForTimeout(700);
    ck('…and stays gone on the next step a moment later', !(await shown()));
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'step note e2e: ' + fails + ' FAILED' : 'step note e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

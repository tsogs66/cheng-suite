#!/usr/bin/env node
'use strict';
/* Leaving a page that holds typing the program would lose asks first: Stay here / Save and leave / Leave without saving.
   Pages with nothing typed (or only values the program filled in itself) never ask. Checked on the Fleet Register, Notes,
   Voyage Setup (inside Voyage Chief) and Add Tank (inside Tank Chief). Skips without Chrome. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('unsaved guard e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.UNSAVED_PORT || 8182), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-unsaved-'));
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
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(2500);
    /* the demo vessel loads in the background and redraws the forms: wait until that is over before touching a page */
    const quiet = async () => {
      for (let i = 0; i < 40; i++) {
        const busy = () => p.evaluate(() => document.documentElement.classList.contains('loading-splash-open') || document.documentElement.classList.contains('aio-vessel-load-locked'));
        if (!(await busy())) { await p.waitForTimeout(700); if (!(await busy())) return; }
        await p.waitForTimeout(500);
      }
    };
    await quiet();
    const go = async (key) => { await quiet(); return p.evaluate((k) => { const [m, pg] = k.split(':'); const a = [...document.querySelectorAll('#sidebar .nav-item')].find((x) => x.dataset.module === m && (x.dataset.page || '') === (pg || '')); a.click(); }, key); };
    const active = () => p.evaluate(() => { const a = document.querySelector('#sidebar .nav-item.active'); return a ? a.dataset.module + (a.dataset.page ? ':' + a.dataset.page : '') : null; });
    const dialog = () => p.evaluate(() => { const d = document.querySelector('[data-dirty-dialog]'); return d ? { text: d.querySelector('p').textContent, buttons: [...d.querySelectorAll('button')].map((x) => x.textContent) } : null; });
    const pick = async (a) => { await p.evaluate((x) => document.querySelector('[data-dirty-dialog] [data-a="' + x + '"]').click(), a); await p.waitForTimeout(900); };
    const frame = (re) => p.frames().find((x) => re.test(x.url()) && x !== p.mainFrame());

    console.log('== Fleet Register (the vessel form)');
    await go('vessel'); await p.waitForTimeout(2500);
    await go('home'); await p.waitForTimeout(1200);
    ck('an untouched form lets you leave without a question', (await active()) === 'home' && !(await dialog()), await active());
    await go('vessel'); await p.waitForTimeout(2500);
    await p.fill('#vesselForm [name="company"]', 'Typed Shipping Co'); await p.waitForTimeout(200);
    await go('home'); await p.waitForTimeout(800);
    let dlg = await dialog();
    ck('typed text asks first', !!dlg && /unsaved changes in the vessel details/.test(dlg.text), dlg);
    ck('the three choices are offered', !!dlg && dlg.buttons.join('|') === 'Leave without saving|Save and leave|Stay here', dlg && dlg.buttons);
    await pick('stay');
    ck('Stay here keeps you on the page with the text still there', (await active()) === 'vessel' && (await p.inputValue('#vesselForm [name="company"]')) === 'Typed Shipping Co');
    await go('home'); await p.waitForTimeout(800); await pick('discard');
    ck('Leave without saving leaves', (await active()) === 'home');

    console.log('== Notes');
    await go('notes'); await p.waitForTimeout(1500);
    await p.fill('#noteTitle', 'Check the purifier'); await p.waitForTimeout(150);
    await go('home'); await p.waitForTimeout(800);
    dlg = await dialog(); ck('a note typed but not saved asks first', !!dlg && /the note you are writing/.test(dlg.text), dlg);
    await pick('save');
    ck('Save and leave saves the note and leaves', (await active()) === 'home');
    await go('notes'); await p.waitForTimeout(1500);
    ck('the note is in the list', await p.evaluate(() => /Check the purifier/.test(document.body.innerText)));
    await go('home'); await p.waitForTimeout(800);
    ck('nothing typed any more: no question', (await active()) === 'home' && !(await dialog()));

    console.log('== Voyage Setup (inside Voyage Chief)');
    await go('voyage:voyagesetup'); await p.waitForTimeout(4500);
    let f = frame(/voyage/i);
    /* the page can finish loading after the first click and start on its first page: ask for Voyage Setup again until it shows */
    for (let i = 0; i < 4; i++) {
      const vis0 = await f.waitForSelector('#s_voyageNumber', { state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      if (vis0) break;
      await go('voyage:voyagesetup'); await p.waitForTimeout(2500); f = frame(/voyage/i);
    }
    /* saving needs the active vessel: give the background load of the demo vessel time to finish before typing */
    await f.waitForFunction(() => typeof state !== 'undefined' && !!state.activeVesselId, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(2500);
    await f.focus('#s_voyageNumber'); await f.fill('#s_voyageNumber', 'GUARD-1'); await p.waitForTimeout(200);
    await go('voyage:entry'); await p.waitForTimeout(900);
    dlg = await dialog(); ck('an edited Voyage Setup form asks first', !!dlg && /unsaved changes in the Voyage Setup form/.test(dlg.text), dlg);
    await pick('stay');
    ck('Stay keeps the page and the typing', (await active()) === 'voyage:voyagesetup' && (await f.inputValue('#s_voyageNumber')) === 'GUARD-1');
    await go('voyage:entry'); await p.waitForTimeout(900); await pick('save');
    for (let i = 0; i < 20 && (await active()) !== 'voyage:entry'; i++) await p.waitForTimeout(400);
    ck('Save and leave moves on', (await active()) === 'voyage:entry', await active());
    f = frame(/voyage/i);
    ck('…and the voyage number was saved', await f.evaluate(() => state.setup.voyageNumber === 'GUARD-1'));
    await go('voyage:reports'); await p.waitForTimeout(1500);
    ck('a read-only page (Reports) never asks', (await active()) === 'voyage:reports' && !(await dialog()));
    await go('home'); await p.waitForTimeout(1200);
    ck('leaving it never asks either', (await active()) === 'home' && !(await dialog()));

    console.log('== Add Tank (inside Tank Chief)');
    await go('tanks:add-tank'); await p.waitForTimeout(4500);
    f = frame(/tanks\/.*page=add-tank/i) || frame(/tanks/i);
    for (let i = 0; i < 3; i++) {
      const ok = await f.waitForSelector('#t-name', { state: 'visible', timeout: 12000 }).then(() => true).catch(() => false);
      if (ok) break;
      await go('tanks:add-tank'); await p.waitForTimeout(3000); f = frame(/tanks\/.*page=add-tank/i) || frame(/tanks/i);
    }
    await f.waitForSelector('#t-name', { timeout: 20000 });
    const nameSel = '#t-name';
    await f.focus(nameSel); await f.fill(nameSel, 'Test tank X'); await p.waitForTimeout(200);
    await go('home'); await p.waitForTimeout(900);
    dlg = await dialog(); ck('an Add Tank form with typing asks first', !!dlg && /unsaved changes in the Add Tank form/.test(dlg.text), dlg);
    await pick('discard'); ck('Leave without saving leaves', (await active()) === 'home');
    await go('tanks:add-tank'); await p.waitForTimeout(4000);
    await go('home'); await p.waitForTimeout(900);
    ck('the same form, untouched: no question', (await active()) === 'home' && !(await dialog()));
    ck('no page errors', errs.length === 0, errs.slice(0, 3));
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? 'unsaved guard e2e: ' + fails + ' FAILED' : 'unsaved guard e2e: ok');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

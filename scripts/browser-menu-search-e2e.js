#!/usr/bin/env node
'use strict';
/* "Find a page": the search box above the menu. Type part of a page's name or what you want to do, press Enter or tap a result.
   Desktop side menu and the phone More sheet; Ctrl+K and "/" focus it; Escape clears it. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('menu search e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.MENUSEARCH_PORT || 8178), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-menusearch-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const activeKey = (p) => p.evaluate(() => { const a = document.querySelector('#sidebar .nav-item.active'); return a ? (a.dataset.module + (a.dataset.page ? ':' + a.dataset.page : '')) : null; });
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const make = async (W, H, touch) => {
      const ctx = await b.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, isMobile: !!touch, hasTouch: !!touch });
      await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(1500);
      return { ctx, p, errs };
    };

    console.log('== desktop side menu');
    let { ctx, p, errs } = await make(1366, 800, false);
    ck('the search box is above the menu', await p.evaluate(() => { const i = document.getElementById('menuSearch'); const n = document.querySelector('#sidebar nav'); return !!i && n.firstElementChild.contains(i) && i.getBoundingClientRect().height >= 44; }));
    ck('the box has a name', await p.evaluate(() => document.getElementById('menuSearch').getAttribute('aria-label') === 'Find a page'));
    await p.fill('#menuSearch', 'noon'); await p.waitForTimeout(150);
    let res = await p.evaluate(() => [...document.querySelectorAll('#menuSearchResults .ms-result')].map((b) => b.querySelector('.ms-label').textContent));
    ck('"noon" finds Log Entry first', res[0] === 'Log Entry', res);
    ck('the groups are hidden while searching', await p.evaluate(() => !document.querySelector('#sidebar .nav-group') || getComputedStyle(document.querySelector('#sidebar .nav-group')).display === 'none'));
    await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
    ck('Enter opens it', (await activeKey(p)) === 'voyage:entry', await activeKey(p));
    ck('the box is cleared and the menu is back', await p.evaluate(() => document.getElementById('menuSearch').value === '' && getComputedStyle(document.querySelector('#sidebar .nav-group')).display !== 'none'));
    await p.fill('#menuSearch', 'oil record'); await p.waitForTimeout(150);
    ck('"oil record" finds e-ORB', await p.evaluate(() => document.querySelector('#menuSearchResults .ms-result .ms-label').textContent === 'e-ORB'));
    await p.click('#menuSearchResults .ms-result'); await p.waitForTimeout(1200);
    ck('tapping a result opens it', (await activeKey(p)) === 'eorb', await activeKey(p));
    await p.fill('#menuSearch', 'zzzzqq'); await p.waitForTimeout(150);
    ck('nothing found says so', await p.evaluate(() => /No page matches/.test(document.querySelector('#sidebar .ms-note').textContent)));
    await p.keyboard.press('Escape');
    ck('Escape clears the box', await p.evaluate(() => document.getElementById('menuSearch').value === ''));
    await p.fill('#menuSearch', 'a'); await p.waitForTimeout(100);
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(50);
    ck('arrow keys move the choice', await p.evaluate(() => { const i = document.getElementById('menuSearch'); const a = document.getElementById(i.getAttribute('aria-activedescendant')); return !!a && a.classList.contains('on') && a.id.endsWith('R1'); }));
    await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Control+k'); await p.waitForTimeout(100);
    ck('Ctrl+K puts the cursor in the box', await p.evaluate(() => document.activeElement && document.activeElement.id === 'menuSearch'));
    await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('/'); await p.waitForTimeout(100);
    ck('"/" does too', await p.evaluate(() => document.activeElement && document.activeElement.id === 'menuSearch'));
    await p.keyboard.type('x'); ck('and the "/" is not typed into it', await p.evaluate(() => document.getElementById('menuSearch').value === 'x'));
    ck('no page errors', errs.length === 0, errs); await ctx.close();

    console.log('== phone More sheet');
    ({ ctx, p, errs } = await make(390, 800, true));
    await p.evaluate(() => document.querySelector('.bottom-item[data-module="more"]').click()); await p.waitForTimeout(500);
    ck('the sheet has the search box on top', await p.evaluate(() => { const g = document.querySelector('#bnMoreSheet .bn-more-grid'); const i = document.getElementById('moreSearch'); return !!i && g.firstElementChild.contains(i) && i.getBoundingClientRect().width > 150; }));
    await p.fill('#moreSearch', 'slip'); await p.waitForTimeout(150);
    ck('"slip" finds Performance', await p.evaluate(() => document.querySelector('#moreSearchResults .ms-result .ms-label').textContent === 'Performance'));
    ck('a result is finger-sized', await p.evaluate(() => document.querySelector('#moreSearchResults .ms-result').getBoundingClientRect().height >= 40));
    await p.click('#moreSearchResults .ms-result'); await p.waitForTimeout(1500);
    ck('tapping it opens the page and closes the sheet', await p.evaluate(() => document.getElementById('bnMoreSheet').getAttribute('aria-hidden') === 'true' || !document.getElementById('bnMoreSheet').classList.contains('open')));
    ck('the page is Performance', await p.evaluate(() => { const t = (document.querySelector('.main h2, .main h1') || {}).textContent || ''; return /perform/i.test(t) || /perform/i.test(document.querySelector('.topbar')?.textContent || ''); }));
    await p.evaluate(() => document.querySelector('.bottom-item[data-module="more"]').click()); await p.waitForTimeout(400);
    ck('a reopened sheet starts with an empty box', await p.evaluate(() => document.getElementById('moreSearch').value === ''));
    ck('no page errors', errs.length === 0, errs); await ctx.close();
    await b.close();
  } finally { try { srv.kill(); } catch (e) { /* gone */ } }
  console.log(fails ? 'menu search e2e: ' + fails + ' FAILED' : 'menu search e2e: all ok');
  process.exit(fails ? 1 : 0);
})();

#!/usr/bin/env node
'use strict';
/* The shell and Tank Chief keep their arrangement when the keypad shortens the screen. A soft keyboard makes an upright tablet
   "landscape" (and a tablet held sideways too short), and the navigation bar used to jump between the bottom and the left edge
   while a box was being typed in. A box is focused, the viewport is shrunk the way a keyboard does it, and the bar and the panels
   are compared. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('shell keypad e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.SHELLKEY_PORT || 8172), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-shellkey-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); console.log((ok ? 'PASS ' : 'FAIL ') + l + (ok ? '' : ': expected ' + JSON.stringify(e) + ' got ' + JSON.stringify(a))); if (!ok) fails++; };
const SIG = `(() => { const nav = document.querySelector('.bottom-nav'); const r = nav ? nav.getBoundingClientRect() : null;
  const panel = document.querySelector('.main .panel, .main .form-panel'); const pr = panel ? panel.getBoundingClientRect() : null;
  return { rail: document.documentElement.classList.contains('tablet-rail'), navLeft: r ? Math.round(r.left) : null, navTop: r ? (r.top > innerHeight / 2 ? 'bottom' : 'top') : null, navW: r ? Math.round(r.width / 8) : null, panelLeft: pr ? Math.round(pr.left) : null, panelW: pr ? Math.round(pr.width) : null }; })()`;
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const [label, W, H, KH] of [['upright tablet', 820, 1180, 640], ['tablet held sideways', 1180, 820, 430]]) {
      console.log('== ' + label);
      const ctx = await b.newContext({ viewport: { width: W, height: H }, screen: { width: W, height: H }, isMobile: true, hasTouch: true });
      await ctx.addInitScript(([raw, w, h]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ }
        Object.defineProperty(window.screen, 'width', { get: () => w }); Object.defineProperty(window.screen, 'height', { get: () => h }); window.print = () => {}; }, [ENT, W, H]);
      const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
      await page.goto('http://127.0.0.1:' + PORT + '/'); await page.waitForSelector('[data-module]', { state: 'attached' }); await page.waitForTimeout(1500);
      const open = (m) => page.evaluate((x) => { const el = [...document.querySelectorAll('.nav-item,.bottom-item,.bn-more-item,[data-module]')].filter((n) => (n.dataset.module || '') === x); const e = el.find((n) => n.classList.contains('nav-item')) || el[0]; if (e) e.click(); }, m);
      await open('backup'); await page.waitForTimeout(2500);
      const focused = await page.evaluate(() => { const e = [...document.querySelectorAll('.main input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([readonly]):not([disabled])')].find((x) => x.offsetParent !== null); if (e) e.focus(); return !!e; });
      ck('a box on the Backup page takes the focus', focused, true);
      const a = await page.evaluate(SIG); await page.setViewportSize({ width: W, height: KH }); await page.waitForTimeout(900); const k = await page.evaluate(SIG);
      ck('the bar stays where it was while the keypad is up', { rail: k.rail, navTop: k.navTop, navLeft: k.navLeft }, { rail: a.rail, navTop: a.navTop, navLeft: a.navLeft });
      ck('and so does the page', { left: k.panelLeft, w: k.panelW }, { left: a.panelLeft, w: a.panelW });
      await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
      await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(900); const c = await page.evaluate(SIG);
      ck('and after it closes', { rail: c.rail, panelW: c.panelW }, { rail: a.rail, panelW: a.panelW });
      ck('no page errors', errs, []);
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'shell keypad e2e: all ok'); process.exit(fails ? 1 : 0);
})();

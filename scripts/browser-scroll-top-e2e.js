#!/usr/bin/env node
'use strict';
/* Every next / back / step / tab change lands at the top of the page (Voyage Chief log entry, ECA, Spares, Trends; Tank Chief
   Daily Soundings), and the sounding method reads Ullage / Innage. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('scroll top e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const root = path.join(__dirname, '..');
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const vroot = path.join(root, 'modules/voyage/www');
const vsrv = http.createServer((q, r) => { let f = path.join(vroot, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.SCROLLTOP_PORT || 8175);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-scrolltop-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
/* the page scrolls either in the document or in a .main box; the highest of them counts */
const y = (p) => p.evaluate(() => Math.round(Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0, ...[...document.querySelectorAll('.main, #main')].map((e) => e.scrollTop || 0))));
const scrollDown = (p, n) => p.evaluate((v) => { window.scrollTo(0, v); document.querySelectorAll('.main, #main').forEach((e) => { e.scrollTop = v; }); }, n);
(async () => {
  const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  await new Promise((r) => vsrv.listen(0, r)); const vport = vsrv.address().port;
  console.log('== Voyage Chief');
  const ctx = await b.newContext({ viewport: { width: 1180, height: 700 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(`http://localhost:${vport}/voyage_manager.html`); await p.waitForTimeout(1200);
  await p.evaluate(() => document.getElementById('loginGate')?.setAttribute('hidden', ''));
  await p.evaluate(async () => { await installTestFleet({ switchToFirst: true }); }); await p.waitForTimeout(3500);
  await p.evaluate(() => { document.getElementById('chengLicenseLock')?.remove(); });
  const down = async () => { await scrollDown(p, 600); await p.waitForTimeout(150); };
  await p.evaluate(() => switchTab('entry')); await p.waitForTimeout(800);
  await p.evaluate(() => { const s = document.getElementById('in_selectEntry'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500);
  for (const [name, act] of [['log entry: Next', () => p.evaluate(() => document.getElementById('esNext').click())], ['log entry: step button', () => p.evaluate(() => document.querySelector('#entrySteps [data-es="3"]').click())], ['log entry: Back', () => p.evaluate(() => document.getElementById('esBack').click())]]) {
    await down(); const before = await y(p); await act(); await p.waitForTimeout(300);
    ck(name + ' goes to the top (was ' + before + ')', before > 100 && (await y(p)) === 0, { before, after: await y(p) });
  }
  await p.evaluate(() => switchTab('spares')); await p.waitForTimeout(600);
  await down(); await p.evaluate(() => document.querySelector('#spTabs [data-sptab="2"]').click()); await p.waitForTimeout(300);
  ck('spares tab goes to the top', (await y(p)) === 0);
  await p.evaluate(() => switchTab('trends')); await p.waitForTimeout(800);
  await down(); await p.evaluate(() => document.querySelector('#trSubtabs [data-trtab="fuel"]').click()); await p.waitForTimeout(300);
  ck('trends tab goes to the top', (await y(p)) === 0);
  await p.evaluate(() => switchTab('eca')); await p.waitForTimeout(800);
  await down(); await p.evaluate(() => document.getElementById('ecaNext').click()); await p.waitForTimeout(300);
  ck('ECA Next goes to the top', (await y(p)) === 0);
  ck('no page errors', errs.length === 0, errs.slice(0, 2));
  await ctx.close(); vsrv.close();

  console.log('== Tank Chief');
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const c2 = await b.newContext({ viewport: { width: 1180, height: 700 } });
    await c2.addInitScript((raw) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } }, ENT);
    const t = await c2.newPage(); const errs2 = []; t.on('pageerror', (e) => errs2.push(e.message)); t.on('dialog', (d) => d.accept());
    await t.goto('http://127.0.0.1:' + PORT + '/tanks/'); await t.waitForTimeout(3500);
    await t.evaluate(() => navigate('fuel-report')); await t.waitForTimeout(2500);
    await scrollDown(t, 800); await t.waitForTimeout(150);
    const before = await y(t);
    await t.evaluate(() => document.querySelector('[data-fr-go="1"]').click()); await t.waitForTimeout(400);
    ck('Daily Soundings Next goes to the top (was ' + before + ')', before > 100 && (await y(t)) === 0, { before, after: await y(t) });
    await scrollDown(t, 800); await t.waitForTimeout(150);
    await t.evaluate(() => document.querySelector('[data-fr-step="1"]').click()); await t.waitForTimeout(400);
    ck('Daily Soundings step button goes to the top', (await y(t)) === 0);
    await t.evaluate(() => document.querySelector('[data-fr-step="1"]').click()); await t.waitForTimeout(300);
    const methods = await t.evaluate(() => [...new Set([...document.querySelectorAll('select[data-field="method"] option')].map((o) => o.textContent.trim().toUpperCase()))]);
    ck('the sounding method list is Ullage and Innage', methods.includes('INNAGE') && methods.includes('ULLAGE') && !methods.includes('DIP'), methods);
    ck('no page errors', errs2.length === 0, errs2.slice(0, 2));
    await c2.close();
  } finally { srv.kill(); }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'scroll top e2e: all ok'); process.exit(fails ? 1 : 0);
})();

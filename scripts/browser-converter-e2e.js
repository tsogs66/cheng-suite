#!/usr/bin/env node
'use strict';
/* The Converter page in the shell: every tab opens, a value converts, the formula cards answer, the tables show, a tab change goes to the
   top, and the active vessel fills the engine boxes. Skips when Chrome or playwright-core is missing. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('converter e2e: skipped (no Chrome or playwright-core)'); process.exit(0); }
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.CONVERTER_PORT || 8176), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-converter-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
let fails = 0; const ck = (l, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + l + (ok || d === undefined ? '' : ' ' + JSON.stringify(d))); if (!ok) fails++; };
(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const [label, W, H] of [['tablet', 1180, 820], ['phone', 412, 915]]) {
      console.log('== ' + label);
      const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: W < 700, hasTouch: W < 700 });
      await ctx.addInitScript((raw) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); localStorage.removeItem('chengConverter'); } catch (e) { /* no storage */ } }, ENT);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
      await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('[data-module]', { state: 'attached' }); await p.waitForTimeout(1500);
      await p.evaluate(() => { const el = [...document.querySelectorAll('[data-module="converter"]')]; const e = el.find((n) => n.getBoundingClientRect().width > 2) || el[0]; if (e) e.click(); });
      await p.waitForSelector('#cvTabs', { timeout: 8000 });
      const tabs = await p.evaluate(() => [...document.querySelectorAll('#cvTabs [data-cv]')].map((x) => x.dataset.cv));
      ck('the tabs are there (length ... formulas, tables)', tabs.length >= 18 && tabs.includes('length') && tabs.includes('pressure') && tabs.includes('temperature') && tabs.includes('volume') && tabs.includes('formulas') && tabs.includes('tables'), tabs);
      for (const t of tabs) { await p.evaluate((k) => document.querySelector('#cvTabs [data-cv="' + k + '"]').click(), t); await p.waitForTimeout(60); }
      ck('every tab opened without an error', errs.length === 0, errs.slice(0, 2));
      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="length"]').click()); await p.waitForTimeout(150);
      await p.fill('.cv-unit [data-cv-val]', '2'); await p.selectOption('.cv-unit [data-cv-from]', 'nm'); await p.waitForTimeout(150);
      const km = await p.evaluate(() => [...document.querySelectorAll('.cv-table tr')].find((r) => r.children[0].textContent === 'km').children[2].textContent);
      ck('2 nm shows as 3.704 km', km === '3.704', km);
      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="temperature"]').click()); await p.waitForTimeout(150);
      await p.fill('.cv-unit [data-cv-val]', '100'); await p.waitForTimeout(150);
      const f = await p.evaluate(() => [...document.querySelectorAll('.cv-table tr')].find((r) => r.children[0].textContent === '°F').children[2].textContent);
      ck('100 °C shows as 212 °F', f === '212', f);
      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="viscosity"]').click()); await p.waitForTimeout(150);
      ck('viscosity has the kinematic and the dynamic block', (await p.evaluate(() => document.querySelectorAll('.cv-unit').length)) === 2);
      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="angle"]').click()); await p.waitForTimeout(150);
      await p.fill('[data-pos="dd"]', '-33.865'); await p.waitForTimeout(100);
      const dm = await p.evaluate(() => [document.querySelector('[data-pos="dm-d"]').value, document.querySelector('[data-pos="dm-m"]').value, document.querySelector('[data-pos="dm-h"]').value].join('|'));
      ck('-33.865 ° is 33 ° 51.9 ′ S', dm === '33|51.9|-1', dm);

      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="formulas"]').click()); await p.waitForTimeout(200);
      ck('the formula cards of our pages are listed', (await p.evaluate(() => document.querySelectorAll('.cv-card').length)) >= 30);
      await p.fill('.cv-card[data-f="engSpeed"] [data-k="rpm"]', '80'); await p.fill('.cv-card[data-f="engSpeed"] [data-k="pitch"]', '5.85'); await p.waitForTimeout(150);
      const sp = await p.evaluate(() => document.querySelector('.cv-card[data-f="engSpeed"] [data-out] b').textContent);
      ck('engine speed of 80 rpm and 5.85 m pitch is 15.16 kn', sp === '15.16', sp);
      await p.fill('.cv-card[data-f="slip"] [data-k="eng"]', '300'); await p.fill('.cv-card[data-f="slip"] [data-k="ship"]', '285'); await p.waitForTimeout(150);
      ck('slip of 5 %', (await p.evaluate(() => document.querySelector('.cv-card[data-f="slip"] [data-out] b').textContent)) === '5.00');
      /* the demo ship has no engine data: give it some for this check */
      await p.evaluate(() => { const real = ChengPro.api.fetch.bind(ChengPro.api); ChengPro.api.fetch = async (u, o) => (/\/api\/shell\/vessels\//.test(u) ? { vessel: { id: 'x', name: 'Test ship', pitch: 5.85, mcrRpm: 91, mcrKw: 18630, sfoc100: 170 } } : real(u, o)); });
      await p.evaluate(() => { document.querySelectorAll('.cv-card[data-f="engSpeed"] [data-k="pitch"]').forEach((i) => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); });
      await p.click('#cvVessel'); await p.waitForTimeout(1200);
      const filled = await p.evaluate(() => [...document.querySelectorAll('.cv-card[data-f="engSpeed"] [data-k="pitch"], .cv-card[data-f="engDistRevs"] [data-k="pitch"], .cv-card[data-f="mcr"] [data-k="mcrRpm"], .cv-card[data-f="mcr"] [data-k="mcrKw"]')].map((i) => i.value));
      ck('the active vessel fills the pitch, the MCR rpm and the MCR kW', JSON.stringify(filled) === JSON.stringify(['5.85', '5.85', '91', '18630']), filled);

      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="tables"]').click()); await p.waitForTimeout(200);
      const rows = await p.evaluate(() => document.querySelectorAll('.cv-ref tbody tr').length);
      ck('the tables tab opens on Beaufort with 13 forces', rows === 13, rows);
      await p.evaluate(() => document.querySelector('#cvChips [data-table="marpol"]').click()); await p.waitForTimeout(150);
      ck('another table can be chosen', /MARPOL/.test(await p.evaluate(() => document.querySelector('.cv-page h3').textContent)));

      await p.evaluate(() => { window.scrollTo(0, 600); document.querySelectorAll('.main').forEach((e) => { e.scrollTop = 600; }); });
      await p.evaluate(() => document.querySelector('#cvTabs [data-cv="pressure"]').click()); await p.waitForTimeout(250);
      const y = await p.evaluate(() => Math.max(window.scrollY || 0, ...[...document.querySelectorAll('.main')].map((e) => e.scrollTop)));
      ck('a tab change goes to the top', y === 0, y);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
      ck('no sideways scroll of the page', !wide);
      ck('no page errors', errs.length === 0, errs.slice(0, 2));
      await ctx.close();
    }
    await b.close();
  } finally { srv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'converter e2e: all ok'); process.exit(fails ? 1 : 0);
})();

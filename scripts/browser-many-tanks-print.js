#!/usr/bin/env node
'use strict';
/* A vessel with many fuel tanks: how many sheets do Tank Condition (Monitoring), After Bunkering and Tank Summary print on?
   (up to 25 tanks: one portrait sheet; 26 to 40: the tank tables on one sheet with taller rows, the rest on a second; more: tank tables share sheets of up to 40 rows, then the rest)
   Seeds a 30-tank vessel, prints each report to PDF with the page's own print CSS and counts the sheets.
   Skips when Chrome or playwright-core is absent. Run: node scripts/browser-many-tanks-print.js [tankCount] */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const chrome = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null;
for (const name of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(name); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('many tanks print: skipped (no Chrome or playwright-core)'); process.exit(0); }
const COUNT = Number(process.argv[2] || 30);
const PORT = Number(process.env.MANYTANKS_PORT || 8157);
const root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-many-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const seed = path.join(root, 'modules', 'tanks', 'seed');
const pages = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;

(async () => {
  Object.assign(process.env, env);
  const store = require('../modules/tanks/server/store');
  store.ensureDirs();
  const vessel = JSON.parse(fs.readFileSync(path.join(seed, 'vessel.json'), 'utf8'));
  const tanksIn = JSON.parse(fs.readFileSync(path.join(seed, 'tanks.json'), 'utf8'));
  const readIn = JSON.parse(fs.readFileSync(path.join(seed, 'readings.json'), 'utf8'));
  const base = tanksIn.fuel; const fuel = []; const readings = {};
  for (let i = 0; i < COUNT; i++) {
    const src = base[i % base.length]; const id = i < base.length ? src.id : `fuel${i + 1}`;
    fuel.push(Object.assign({}, src, { id, name: i < base.length ? src.name : `NO.${i + 1} ${/MDO|MGO/i.test(src.name) ? 'M.G.O.' : 'H.F.O.'} TANK (${i % 2 ? 'S' : 'P'})` }));
    if (readIn[src.id]) readings[id] = readIn[src.id];
  }
  const created = store.createVessel({ id: 'many-tanks', name: 'MANY TANKS TEST', imo: vessel.imo, callSign: vessel.callSign, flag: vessel.flag, type: vessel.type, owner: vessel.owner, dwt: vessel.dwt, tanks: Object.assign({}, tanksIn, { fuel }), readings });
  store.setActiveVessel(created.id);
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  let fails = 0;
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const browser = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript((raw) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } }, ENT);
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.goto('http://127.0.0.1:' + PORT + '/tanks/');
    await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.bundle && STATE.bundle.tanks, null, { timeout: 30000 });
    console.log('fuel tanks in the app:', await page.evaluate(() => STATE.bundle.tanks.fuel.length));
    /* print: the page builds the real print document (the one the printer gets) and hands it to a print bridge; keep it
       and print that document to PDF in a clean page with the printer's own page rules */
    await page.evaluate(() => { window.__html = null; window.__CHENG_ANDROID_PRINT__ = true; window.ChengAioPrint = { printHtmlDocument: (html) => { window.__html = html; } }; Branding.beginPrintHold = () => {}; Branding.endPrintHold = () => {}; });
    const printer = await ctx.newPage();
    const count = async (label, go, arg) => {
      await page.evaluate(() => { window.__html = null; });
      await page.evaluate(go, arg); await page.waitForTimeout(1500);
      const html = await page.evaluate(() => window.__html);
      if (!html) { console.log(label.padEnd(34), 'NO PRINT DOCUMENT'); fails++; return 0; }
      await printer.setContent(html, { waitUntil: 'load' }); await printer.waitForTimeout(500);
      await printer.emulateMedia({ media: 'print' }); await printer.setViewportSize({ width: 794, height: 1123 });
      const heights = await printer.evaluate(() => [...document.querySelectorAll('.fr-tc-page, .calib-print-page')].map((e) => Math.round(e.scrollHeight / 3.7795)));
      console.log(label.padEnd(34), 'sheet content height (mm):', heights.join(', '), ' [A4 portrait 297, landscape 210]');
      const pdf = await printer.pdf({ preferCSSPageSize: true, printBackground: true });
      const n = pages(pdf);
      console.log(label.padEnd(34), 'PDF pages:', n);
      fs.writeFileSync(path.join(DATA, label.replace(/\W+/g, '-') + '.pdf'), pdf);
      return n;
    };
    const goto = async (p) => { await page.evaluate((x) => navigate(x), p); await page.waitForTimeout(1500); };
    await goto('fuel-report');
    await count('Tank Condition (Monitoring)', () => document.getElementById('fr-print-only').click());
    await goto('bunker-after');
    await count('After Bunkering', () => document.getElementById('ba-print-only').click());
    await goto('dashboard');
    const sumBtn = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /summary/i.test(x.id + x.textContent) && /print|pdf/i.test(x.id + x.textContent)); return b ? (b.id || b.textContent.trim()) : null; });
    console.log('summary print button:', sumBtn);
    if (sumBtn) await count('Tank Summary', (id) => (document.getElementById(id) || [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === id)).click(), sumBtn);
    console.log('PDFs kept in', DATA);
    await browser.close();
  } finally { srv.kill(); }
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

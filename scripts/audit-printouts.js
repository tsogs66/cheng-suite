#!/usr/bin/env node
'use strict';
/* Printout audit. Calls every Voyage Chief print function with demo data of a chosen size ("small", "normal", "extreme"),
   catches the HTML that would go to the printer, renders it on A4 in Chrome and reports for each printout:
   - sheets (A4 pages) it takes,
   - the smallest text on paper in pt (the zoom-to-fit steps included),
   - the lowest zoom the page applied to squeeze it in.
   Options: --size=small|normal|extreme  --only=name,name  --json  Skips without Chrome or playwright-core. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const chrome = ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
let pw = null; for (const n of ['playwright-core', 'playwright']) { if (!pw) { try { pw = require(n); } catch (e) { pw = null; } } }
if (!chrome || !pw) { console.log('printout audit: skipped (no Chrome or playwright-core)'); process.exit(0); }
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const SIZE = opt('size', 'normal'), ONLY = opt('only', '').split(',').filter(Boolean), AS_JSON = args.includes('--json');
const ENT = JSON.stringify({ sku: 'cheng-aio', email: 'qa@test.local', master: true, addons: ['master'], graceUntil: '2027-12-31T00:00:00.000Z', expiresAt: '2027-12-31T00:00:00.000Z' });
const PORT = Number(process.env.AUDIT_PORT || 8199), root = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cheng-printaudit-'));
const env = Object.assign({}, process.env, { PORT: String(PORT), CHENG_PRO_DATA_DIR: DATA, TMS_DATA_DIR: DATA, SYNC_ADMIN_PASSWORD: 'qa', SYNC_API_TOKEN: 'qa' });
const COUNTS = { small: 1, normal: 6, extreme: 40 };

/* runs inside a captured printout document: the smallest text on paper (pt) and the lowest zoom applied */
function measureDoc() {
  let minPt = 99, minZoom = 1, where = ''; const samples = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (!el.childNodes.length) continue;
    let hasText = false; for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { hasText = true; break; }
    if (!hasText) continue;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    let z = 1; for (let p = el; p && p !== document.documentElement; p = p.parentElement) { const zz = parseFloat(getComputedStyle(p).zoom); if (zz && zz > 0) z *= zz; }
    const pt = parseFloat(cs.fontSize) * z * 0.75;
    samples.push([pt, el.textContent.trim().length]);
    if (pt < minPt) { minPt = pt; where = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '') + ' "' + el.textContent.trim().slice(0, 24) + '"'; }
    if (z < minZoom) minZoom = z;
  }
  samples.sort((a, b) => a[0] - b[0]); const tot = samples.reduce((a, x) => a + x[1], 0); let acc = 0, body = 0; for (const x of samples) { acc += x[1]; if (acc >= tot / 2) { body = x[0]; break; } }
  return { minPt: Math.round(minPt * 10) / 10, bodyPt: Math.round(body * 10) / 10, minZoom: Math.round(minZoom * 100) / 100, where };
}

(async () => {
  execFileSync(process.execPath, ['scripts/seed-demo.js'], { cwd: root, env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
  const rows = [];
  try {
    for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => http.get('http://127.0.0.1:' + PORT + '/', (r) => { r.resume(); res(); }).on('error', rej)); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }
    const b = await chromium_launch();
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.addInitScript(([raw]) => { try { localStorage.setItem('chengAioLicenseEntitlement', raw); localStorage.setItem('chengAioLicenseEntitlementFb', raw); } catch (e) { /* no storage */ } window.print = () => {}; }, [ENT]);
    const p = await ctx.newPage(); p.on('dialog', (d) => d.accept());
    await p.goto('http://127.0.0.1:' + PORT + '/'); await p.waitForSelector('#menuSearch', { state: 'attached' }); await p.waitForTimeout(2000);
    await p.evaluate(() => document.querySelector('#sidebar [data-module="voyage"][data-page="entry"]').click()); await p.waitForTimeout(4500);
    const f = p.frames().find((x) => /voyage/i.test(x.url()) && x !== p.mainFrame() && !/homeview=|robOnly|aioLoadLatest/.test(x.url()));
    for (let i = 0; i < 60; i++) { if (await f.evaluate(() => typeof printVoyageSummary === 'function' && typeof state !== 'undefined')) break; await p.waitForTimeout(500); }
    const n = COUNTS[SIZE] || 6;
    const caught = await f.evaluate(async ({ n, only }) => {
      window.__prints = []; let current = '';
      window.ChengAioPrint = { printHtmlDocument(html, title) { window.__prints.push({ name: current, title, html }); } };
      const long = 'SUPERLONG-NAME '.repeat(n > 10 ? 6 : 1);
      state.setup.voyageNumber = 'T1'; state.setup.shipCondition = 'B';
      state.entries = [];
      for (let i = 0; i < n; i++) {
        const d = new Date(Date.UTC(2026, 6, 1 + i, 12)).toISOString().slice(0, 16);
        state.entries.push(normalizeEntry({ id: 'pa-' + i, datetime: d, operation: i === 0 ? 'DEPARTURE - SBE' : 'NOON - AT SEA', vesselId: state.activeVesselId,
          me: { meter: 1000 + i * 40, type: 'HFO', sg: 0.98 }, ge: { meter: 500 + i * 6, type: 'MDO/MGO', sg: 0.87 }, blr: { meter: 100 + i * 2, type: 'HFO', sg: 0.98 }, remarks: i % 3 === 0 ? long : '' }));
      }
      try { render(); } catch (e) { /* page may not need it */ }
      const last = state.entries[state.entries.length - 1], first = state.entries[0];
      const calls = {
        printVoyageSummary: () => printVoyageSummary(last.id),
        printNoonToNoon: () => printNoonToNoon(last.id),
        printNoonToNoonBatch: () => printNoonToNoonBatch(first.id, last.id),
        printRobPageSheet: () => printRobPageSheet(),
        printRangeTotalsSheet: () => printRangeTotalsSheet(),
        printRequisitionSummary: () => {
          const rows = ensureRequisitions();
          if (!rows.length) {
            ['Mooring rope 48 mm x 220 m', 'Welding rods E7018, 5 kg', 'Fuel injector, M/E no. 3', 'Gasket set, purifier', 'Cylinder liner O-rings', 'Paint, anti-corrosive 20 L', 'Safety boots, size 43', 'Hydraulic hose 3/4 in'].forEach((d, i) => rows.push({ id: 'rq_a' + i, kind: i % 3 === 2 ? 'store' : 'spare', description: d, status: ['sent', 'sent', 'received', 'sent'][i % 4], sentDate: '2026-07-0' + (1 + i % 5), receiveDate: i % 4 === 2 ? '2026-07-09' : '', receivePort: i % 4 === 2 ? 'Singapore' : '', files: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));
          }
          return printRequisitionSummary();
        },
        printDepArrRobSheet: () => printDepArrRobSheet(),
        printFlowmeterRecord: () => printFlowmeterRecord('all'),
        printLogEntryDataRecord: () => printLogEntryDataRecord(),
        printHandoverPack: () => printHandoverPack(),
        printOrbEntries: () => printOrbEntries([last], 'range'),
      };
      const out = [];
      for (const [name, fn] of Object.entries(calls)) {
        if (only.length && !only.includes(name)) continue;
        current = name; const before = window.__prints.length;
        try { await Promise.race([Promise.resolve(fn()), new Promise((r) => setTimeout(r, 6000))]); await new Promise((r) => setTimeout(r, 900)); } catch (e) { out.push({ name, error: String(e && e.message || e).slice(0, 120) }); }
        if (window.__prints.length === before && !out.find((o) => o.name === name)) out.push({ name, error: 'nothing was sent to print' });
      }
      return { prints: window.__prints, errors: out };
    }, { n, only: ONLY });
    /* the Consumption Plan page: add destinations, press Print */
    if (!ONLY.length || ONLY.includes('consumptionPlan')) {
      await p.evaluate(() => document.querySelector('#sidebar [data-module="bunkerplan"]').click()); await p.waitForTimeout(5000);
      const g = p.frames().find((x) => x !== p.mainFrame() && /voyage/i.test(x.url()) && x !== f) || f;
      const sizing = SIZE === 'small' ? { voy: 1, lines: 3 } : SIZE === 'normal' ? { voy: 2, lines: 6 } : { voy: 6, lines: 14 };
      const res = await g.evaluate(async ({ sizing }) => {
        window.__prints = []; window.ChengAioPrint = { printHtmlDocument(html, title) { window.__prints.push({ name: 'consumptionPlan', title, html }); } };
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const plan = _bunkerPlanCtl.plan();
        const ports = ['Singapore', 'Port Hedland', 'Qingdao', 'Rotterdam', 'Fujairah', 'Santos', 'Cape Town', 'Houston'];
        const mkLines = (k0) => Array.from({ length: sizing.lines }, (_, i) => ({ port: i % 4 === 3, from: ports[(k0 + i) % 8], to: ports[(k0 + i + 1) % 8], distance: 800 + i * 55, speed: 12.5, days: null, fuels: [{ grade: 'HFO', daily: 28 + i }, { grade: 'MDO/MGO', daily: 2.5 }] }));
        plan.voyageNo = 'V-100'; plan.date = '2026-07-01'; plan.legs = mkLines(0);
        plan.extra = Array.from({ length: sizing.voy - 1 }, (_, v) => ({ legTitle: 'Voyage leg ' + (v + 2), legs: mkLines(v + 1), stocks: {} }));
        plan.stocks = { HFO: { label: 'HFO', currentRob: 900 }, 'MDO/MGO': { label: 'MDO/MGO', currentRob: 120 } };
        try { _bunkerPlanCtl.render(); } catch (e) { /* ok */ }
        await sleep(400);
        const pb = document.querySelector('[data-btn="print"]'); if (!pb) return { error: 'no Print button on the plan page' };
        pb.click(); await sleep(3000); return { n: window.__prints.length, prints: window.__prints };
      }, { sizing }).catch((e) => ({ error: String(e.message).slice(0, 100) }));
      if (res.error || !res.n) rows.push({ name: 'consumptionPlan', error: res.error || 'nothing was sent to print' }); else caught.prints.push(...res.prints);
    }
    /* Tank Chief pages: open the page, press its Print button */
    const tankTargets = [
      { name: 'tankSummary', page: 'dashboard', btn: '#btn-tank-summary-print' },
      { name: 'fuelReport', page: 'fuel-report', btn: '#fr-print-only' },
      { name: 'bunkerPlan', mod: 'bunkeringplan', page: 'bunker-plan', btn: '#bp-print-only' },
      { name: 'bunkerAfter', page: 'bunker-after', btn: '#ba-print-only' },
      { name: 'bunkerSummary', page: 'bunker-summary', btn: '#bs-print-only' },
      { name: 'calibrationBook', page: 'calibration', btn: '#btn-print-fuel-book' },
      { name: 'tankVoyageReport', page: 'report', btn: '#btn-print-voy-only' },
      { name: 'soundingCard', page: 'sounding-card', btn: '#btn-tsc-print' },
    ];
    for (const tt of tankTargets) {
      if (ONLY.length && !ONLY.includes(tt.name)) continue;
      await p.evaluate((m) => document.querySelector('#sidebar [data-module="' + m + '"]').click(), tt.mod || 'tanks'); await p.waitForTimeout(tt.mod ? 5000 : 2500);
      const tf = p.frames().find((x) => x !== p.mainFrame() && /tanks/i.test(x.url()) && (!tt.mod || /bunker-plan/i.test(x.url()))) || p.frames().find((x) => x !== p.mainFrame() && /tanks/i.test(x.url()));
      if (!tf) { rows.push({ name: tt.name, error: 'Tank Chief frame not found' }); continue; }
      const r = await tf.evaluate(async ({ tt }) => {
        window.__prints = []; window.ChengAioPrint = { printHtmlDocument(html, title) { window.__prints.push({ name: tt.name, title, html }); } };
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        try { navigate(tt.page); } catch (e) { return { error: 'navigate failed' }; }
        await sleep(2500);
        let b = document.querySelector(tt.btn);
        for (let i = 0; i < 20 && !b; i++) { await sleep(500); b = document.querySelector(tt.btn); }
        if (!b) return { error: 'no ' + tt.btn + ' on the page' };
        b.click(); await sleep(3500); return { n: window.__prints.length, prints: window.__prints };
      }, { tt }).catch((e) => ({ error: String(e.message).slice(0, 100) }));
      if (r.error || !r.n) rows.push({ name: tt.name, error: r.error || 'nothing was sent to print' }); else caught.prints.push(...r.prints);
    }
    for (const e of caught.errors) rows.push({ name: e.name, error: e.error });
    for (const pr of caught.prints) {
      const isLand = /<body[^>]*\bprinting-calib\b/i.test(pr.html) || /@page\s*\{\s*size\s*:\s*A4\s+landscape/i.test(pr.html);
      const pg = await ctx.newPage();
      await pg.setViewportSize({ width: isLand ? 1123 : 794, height: isLand ? 794 : 1123 });
      await pg.emulateMedia({ media: 'print' });
      await pg.setContent(pr.html, { waitUntil: 'load' }); await pg.waitForTimeout(600);
      if (process.env.DUMP_DIR) { fs.mkdirSync(process.env.DUMP_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.DUMP_DIR, pr.name + '.html'), pr.html); }
      const m = await pg.evaluate(measureDoc);
      const pdf = await pg.pdf({ preferCSSPageSize: true, printBackground: true });
      const sheets = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      const landscape = isLand;
      rows.push({ name: pr.name, title: pr.title, sheets, landscape, minPt: m.minPt, bodyPt: m.bodyPt, minZoom: m.minZoom, where: m.where });
      await pg.close();
    }
    await b.close();
  } finally { srv.kill(); }
  if (AS_JSON) { console.log(JSON.stringify(rows, null, 1)); return; }
  console.log('printout audit, data size: ' + SIZE);
  for (const r of rows) console.log(r.error ? '  ERR   ' + r.name + ': ' + r.error : '  ' + (r.name + '                           ').slice(0, 28) + (r.landscape ? 'land ' : 'port ') + 'sheets=' + r.sheets + '  body text=' + r.bodyPt + 'pt  smallest=' + r.minPt + 'pt  lowest zoom=' + r.minZoom + '  (' + r.where + ')');
  async function chromium_launch() { return pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] }); }
})();

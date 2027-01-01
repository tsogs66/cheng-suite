/* Tank tables on the printed reports: up to 25 tanks the report is one sheet; with more, the tank tables take the
   sheet(s) to themselves (never more than 40 rows to a sheet, shared evenly) and the cards, signature and footer
   follow on a sheet of their own. Every tank is printed exactly once and the totals sit under the last part of a table.
   Run: node scripts/test-tank-print-pages.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const ctx = {
  window: {}, document: {}, console, navigator: { userAgent: '' },
  Branding: { APP_NAME: 'CHENG', escPrint: (s) => String(s) },
  STATE: { bundle: { vessel: { name: 'MV TEST' }, tanks: { fuel: [] } } },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('modules/tanks/public/js/fuel-report-core.js'), ctx);
vm.runInContext(read('modules/tanks/public/js/fuel-report.js') + '\n;this.__FR = FuelReport;', ctx);
const UI = ctx.__FR;

const FIELDS = ['capacity100M3', 'measuredM3', 'weightAirMT'];
function computed(count) {
  const mk = (i, id) => ({ tankId: id + i, name: `NO.${i} TANK`, fuelTypeLabel: 'HFO', reading: 100, methodLabel: 'Ullage', tempC: 40, capacity100M3: 100, measuredM3: 50, volumePercent: 50, density15: 0.95, vcf: 0.99, gsv15M3: 49, wcf: 0.94, weightAirMT: 46 });
  const half = Math.ceil(count / 2);
  const resid = Array.from({ length: half }, (_, i) => mk(i + 1, 'r'));
  const dist = Array.from({ length: count - half }, (_, i) => mk(i + 1, 'd'));
  const totals = (rows) => ({ tanks: rows.length, capacity100M3: 1, capacity100MT: 1, capacity85MT: 1, measuredM3: 1, gsv15M3: 1, weightAirMT: 1, soundedWithoutWeight: [], tanksWeighed: rows.length });
  return {
    vessel: { name: 'MV TEST', imo: '1' }, header: { reportType: 'Monitoring', dateTime: 'now' }, options: { capacityMtFactor: 0.9, safeFillRatio: 0.85 },
    signature: { preparedBy: 'C/E', rank: 'Chief Engineer' },
    sections: [
      { id: 'fuel', title: 'HFO / VLSFO', totalLabel: 'TOTAL HFO', rows: resid, totals: totals(resid) },
      { id: 'do', title: 'MO / MGO / LSMGO', totalLabel: 'TOTAL DO', rows: dist, totals: totals(dist) },
    ],
  };
}
const sheets = (html) => html.split('<section class="calib-print-page').length - 1;
const names = (html) => (html.match(/class="fr-print-name">NO\.\d+ TANK/g) || []).length;
const after = '<div class="fr-tc-cards">CARDS</div>';
const run = (n) => UI.printConditionSheets(computed(n), { after, footerLabel: 'x' });

assert.strictEqual(UI.MAX_TANK_ROWS, 25);
for (const n of [1, 10, 25]) {
  const html = run(n);
  assert.strictEqual(sheets(html), 1, n + ' tanks: one sheet');
  assert.strictEqual(names(html), n, n + ' tanks: every tank once');
  assert.ok(html.includes('CARDS') && html.includes('fr-tc-signoff'), n + ' tanks: cards and signature on the sheet');
}
assert.ok(run(25).includes('fr-tight') && !run(10).includes('fr-tight'), 'rows are packed closer only for a fuller sheet');

for (const n of [26, 40]) {
  const html = run(n);
  assert.strictEqual(sheets(html), 2, n + ' tanks: tank tables on one sheet, the rest on the next');
  assert.strictEqual(names(html), n, n + ' tanks: every tank once');
  const [tables, rest] = html.split('<section class="calib-print-page fr-tc-page">').slice(-2).length === 2 ? [html.slice(0, html.lastIndexOf('<section class="calib-print-page fr-tc-page">')), html.slice(html.lastIndexOf('<section class="calib-print-page fr-tc-page">'))] : ['', ''];
  assert.ok(!tables.includes('CARDS') && !tables.includes('fr-tc-signoff'), n + ' tanks: nothing but tank tables on the first sheet');
  assert.ok(rest.includes('CARDS') && rest.includes('fr-tc-signoff'), n + ' tanks: cards and signature on the last sheet');
  assert.ok(tables.includes('fr-tc-stretch'), n + ' tanks: the rows are made taller to use the sheet');
  assert.strictEqual((tables.match(/<tfoot>/g) || []).length, 2, n + ' tanks: each table keeps its totals');
}
for (const n of [41, 60, 100]) {
  const html = run(n);
  const sheetCount = Math.ceil(n / 40) + 1;
  assert.strictEqual(sheets(html), sheetCount, n + ' tanks: ' + sheetCount + ' sheets');
  assert.strictEqual(names(html), n, n + ' tanks: every tank once');
  const perSheet = html.split('<section class="calib-print-page').slice(1).slice(0, -1).map((s) => (s.match(/class="fr-print-name">NO\.\d+ TANK/g) || []).length);
  assert.ok(Math.max(...perSheet) <= 40, n + ' tanks: no sheet over 40 rows (' + perSheet.join(', ') + ')');
  const feet = (html.match(/<tfoot>/g) || []).length;
  assert.ok(feet >= 2, n + ' tanks: every table has its totals');
}
/* one table too long for a sheet carries over: it says so, and its totals are printed once, under the last part */
{
  const c = computed(90);
  const all = c.sections[0].rows.concat(c.sections[1].rows);
  c.sections = [{ ...c.sections[0], rows: all, totals: { ...c.sections[0].totals, tanks: all.length } }];
  const html = UI.printConditionSheets(c, { after, footerLabel: 'x' });
  assert.strictEqual(sheets(html), 4, 'one 90-tank table: three tank sheets and the rest');
  assert.strictEqual(names(html), 90);
  assert.strictEqual((html.match(/\(continued\)/g) || []).length, 2, 'the carried-over parts are marked');
  assert.strictEqual((html.match(/Continued on the next sheet\./g) || []).length, 2);
  assert.strictEqual((html.match(/<tfoot>/g) || []).length, 1, 'totals once, under the last part');
}
/* the tank summary is portrait now (it was the only tank report on a landscape sheet) */
const app = read('modules/tanks/public/js/app.js');
assert.ok(!/printHtml\(pages,\s*\{\s*landscape:\s*true\s*\}\)/.test(app.slice(app.indexOf('printTankSummary'), app.indexOf('printTankSummary') + 4000)), 'tank summary prints portrait');
/* bunker plan and monitoring print A4 landscape, on two sheets */
const bunker = read('modules/tanks/public/js/bunkering-report.js');
assert.ok(/UI\.printHtml\(planPrintPages\(printPlans\(\)\), \{ landscape: true \}\)/.test(bunker), 'bunker plan prints landscape');
assert.ok(bunker.includes('bp-plan-print'), 'bunker plan print table is marked for the landscape sheet');
assert.ok(bunker.includes("UI.masthead('SEQUENCE TANKS — BEFORE & AFTER BUNKERING'"),
  'sequence tanks keep their own sheet header');
assert.ok(bunker.includes('before & after bunkering') && !bunker.includes('before &amp; after bunkering'),
  'sequence-tanks footer is not double-escaped');
assert.ok((bunker.match(/calib-print-page bp-plan-page/g) || []).length >= 2,
  'plan sheet and sequence-tank sheet are separate pages');
assert.ok((bunker.match(/UI\.printSignatureBlock\(\)/g) || []).length >= 2,
  'each bunker plan sheet keeps its own signature');
const brand = read('modules/tanks/public/js/branding.js');
assert.ok(brand.includes("@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0; }"),
  'a landscape print job asks for A4 landscape');
assert.ok(bunker.includes('class="bp-plan-target"'),
  'target ullage and innage cells are marked to stand out');
const planCss = read('modules/tanks/public/css/app.css');
assert.ok(planCss.includes('td.bp-plan-target') && /bp-plan-target[\s\S]{0,180}font-weight:\s*700/.test(planCss),
  'target ullage and innage print bold');
assert.ok(/bp-plan-print th,[\s\S]{0,120}padding:\s*3\.5px/.test(planCss),
  'loading sequence rows are a little taller');
assert.ok(/UI\.printHtml\(afterPrintPages\(recomputeAfter\(\)\)\)/.test(bunker),
  'tank condition after bunkering prints without a landscape flag');
assert.ok(/UI\.printHtml\(summaryPrintPages\(recomputeSummary\(\)\)\)/.test(bunker),
  'bunker summary prints without a landscape flag');
assert.ok(!/printHtml\(afterPrintPages\([^)]*\),\s*\{\s*landscape/.test(bunker)
  && !/printHtml\(summaryPrintPages\([^)]*\),\s*\{\s*landscape/.test(bunker),
  'after bunkering and bunker summary stay portrait');
const fuel = read('modules/tanks/public/js/fuel-report.js');
assert.ok(/printHtml\(buildPrintPages\(computed\)\)/.test(fuel),
  'every tank condition report type prints without a landscape flag');
console.log('tank print pages: ok');

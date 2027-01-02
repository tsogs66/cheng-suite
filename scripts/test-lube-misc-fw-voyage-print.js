#!/usr/bin/env node
'use strict';
/* Lube oil, miscellaneous and fresh water keep their sounding sheets, and the
   Tank Report print is the all-tanks report rather than the fuel-only
   Tank Condition / Monitoring sheet.
   Run: node scripts/test-lube-misc-fw-voyage-print.js */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'modules/tanks/public/js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'apps/web/index.html'), 'utf8');
const tanksHtml = fs.readFileSync(path.join(root, 'modules/tanks/public/index.html'), 'utf8');

function grab(src, name) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' is in app.js');
  const rest = src.slice(at);
  const next = rest.slice(name.length + 10).search(/\nfunction |\nasync function /);
  return next > 0 ? rest.slice(0, name.length + 10 + next) : rest.slice(0, 8000);
}

assert.match(html, /data-module="tanks" data-page="lube"/, 'AIO menu still opens Lube Oil');
assert.match(html, /data-module="tanks" data-page="misc"/, 'AIO menu still opens Misc / Bilge');
assert.match(html, /data-module="tanks" data-page="water"/, 'AIO menu still opens Fresh Water');
assert.match(html, /data-module="tanks" data-page="report"[^>]*>[\s\S]*?Tank Report/, 'AIO menu names the page Tank Report');
assert.doesNotMatch(html, /Tank Voyage Report/, 'AIO menu no longer says Tank Voyage Report');
assert.match(tanksHtml, /data-page="report"/, 'Tank Chief still has the Tank Report page');
assert.match(tanksHtml, /aria-label="Tank Report"/, 'Tank Chief bottom bar names the page Tank Report');
assert.match(app, /mk\('report', 'Tank Report'/, 'Tank Chief sidebar names the page Tank Report');
assert.match(app, /<h1>Tank Report<\/h1>/, 'the page heading is Tank Report');

assert.match(app, /BOOT_PAGES = new Set\(\[[^\]]*'lube'[^\]]*'misc'[^\]]*'water'/,
  'lube, misc and fresh water stay bootable sounding pages');
assert.match(app, /CATS\.some\(\(c\) => c\.id === page\) && !STATE\.route\.tankId\) renderCategory/,
  'each tank group still opens its category page');

const category = grab(app, 'renderCategory');
assert.match(category, /catId !== 'fuel'/, 'fuel stays on Daily Soundings; the other groups get a sounding sheet');
assert.match(category, /buildCategorySoundingSheet\(catId, tanks\)/,
  'lube, misc and fresh water category pages build a sounding sheet');

const sheet = grab(app, 'buildCategorySoundingSheet');
assert.match(sheet, /dataset\.catSounding = catId/, 'the sounding sheet is marked with its tank group');
assert.match(sheet, /data-sound-field="reading"/, 'the sounding sheet takes a reading for every tank');
assert.match(sheet, /Save soundings/, 'the sounding sheet can save the round');
assert.match(sheet, /sounding sheet/, 'the page is named as a sounding sheet');

const printVoyage = app.slice(app.indexOf('const printVoyage'), app.indexOf('const printVoyage') + 1800);
assert.match(printVoyage, /voyageAllTanksPrintHtml\(voyage, computed\)/,
  'Tank Report print uses the all-tanks builder');
assert.doesNotMatch(printVoyage, /tankConditionPrintHtml\(computed, 'VOYAGE REPORT'\)/,
  'Tank Report print is no longer the Tank Condition / Monitoring sheet');
assert.match(printVoyage, /printHtml\(pages, \{ title: 'Tank Report' \}\)/, 'the print document title is Tank Report');
assert.match(printVoyage, /title: 'Tank Report'/, 'the print fallback document title is Tank Report');

const voyagePrint = grab(app, 'voyageAllTanksPrintHtml');
assert.match(voyagePrint, /TANK REPORT/, 'the printout is titled as the tank report');
assert.doesNotMatch(voyagePrint, /VOYAGE REPORT/, 'the printout heading is no longer VOYAGE REPORT');
assert.match(voyagePrint, /voyage-all-tanks-page/, 'the printout is marked as the all-tanks tank report');
assert.match(voyagePrint, /tank report · all tanks/, 'the footer says tank report and all tanks');

const groups = grab(app, 'voyageReportPrintGroups');
assert.match(groups, /c\.id === 'fuel'/, 'fuel tanks stay on the tank report print');
assert.match(app, /for \(const c of CATS\)/, 'tank report print walks every tank group');
assert.match(groups, /groups\.push\(\{ id: c\.id, title: c\.label, tanks \}\)/,
  'lube, misc and fresh water are printed as their own groups');

assert.match(app, /Print is the full tank report: every tank group, including lube oil, miscellaneous and fresh water/,
  'the on-screen hint matches the all-tanks print');

console.log('lube / misc / fresh water sounding pages and all-tanks tank report print: ok');

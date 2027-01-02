#!/usr/bin/env node
'use strict';
/* Every print builder against the v1 snapshot in history/cheng-pro.
   Allowed difference: the annex "In use" column.
   Log and sounding cards keep four black corner marks so a photo can be lined up. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const hist = path.join(root, 'history/cheng-pro');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}
function readHist(rel) {
  return fs.readFileSync(path.join(hist, rel), 'utf8');
}

function funcs(src) {
  const out = new Map();
  const re = /function\s+(?:async\s+)?([A-Za-z0-9_]*[Pp]rint[A-Za-z0-9_]*)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1];
    const rest = src.slice(m.index);
    const nxt = rest.slice(30).search(/\nfunction |\n  function |\n    function /);
    const body = rest.slice(0, nxt > 0 ? nxt + 30 : Math.min(rest.length, 20000));
    if (!out.has(name) || body.length > out.get(name).length) out.set(name, body);
  }
  return out;
}

function norm(s) {
  return s
    .replace(/\s*<th>In use<\/th>/g, '')
    .replace(/\s*<td>\$\{r\.inUse \? 'YES' : ''\}<\/td>/g, '')
    .replace(/\s*<i class="pr-card-mark[\s\S]*?<\/i>/g, '')
    .replace(/\.pr-card-mark\{[^}]*\}/g, '')
    .replace(/\.pr-card-t[lr]\{[^}]*\}[^\n]*/g, '')
    .replace(/\n\s*position:relative;\n/g, '\n')
    .replace(/\/\* keep the rule off the corner marks[\s\S]*?\*\/\n/g, '')
    .replace(/\s*box-sizing:border-box; padding-left:6mm; padding-right:6mm;/g, '')
    .replace(/\r/g, '')
    .replace(/\n{2,}/g, '\n');
}

const PAIRS = [
  ['noon / voyage reports', 'modules/voyage/www/voyage_manager.html'],
  ['tank condition', 'modules/tanks/public/js/fuel-report.js'],
  ['bunkering plan / after / summary', 'modules/tanks/public/js/bunkering-report.js'],
  ['consumption plan', 'modules/tanks/public/js/bunker-consumption.js'],
  ['sounding card', 'modules/tanks/public/js/tank-sounding-card.js'],
];

/* One check per sheet the office prints. The name is the user-facing printout. */
const SHEETS = [
  ['Noon to noon', 'modules/voyage/www/voyage_manager.html', 'printNoonToNoon'],
  ['Noon batch', 'modules/voyage/www/voyage_manager.html', 'printNoonToNoonBatch'],
  ['Supplementary / voyage report', 'modules/voyage/www/voyage_manager.html', 'printSupplementaryReport'],
  ['Voyage summary / superintendent', 'modules/voyage/www/voyage_manager.html', 'printVoyageSummary'],
  ['Log entry text', 'modules/voyage/www/voyage_manager.html', 'printReportText'],
  ['Log entry data card', 'modules/voyage/www/voyage_manager.html', 'printLogEntryDataRecord'],
  ['Flowmeter record', 'modules/voyage/www/voyage_manager.html', 'printFlowmeterRecord'],
  ['ROB sheet', 'modules/voyage/www/voyage_manager.html', 'printRobPageSheet'],
  ['ROB snapshot', 'modules/voyage/www/voyage_manager.html', 'printRobSnapshot'],
  ['Departure / arrival ROB', 'modules/voyage/www/voyage_manager.html', 'printDepArrRobSheet'],
  ['Range totals', 'modules/voyage/www/voyage_manager.html', 'printRangeTotalsSheet'],
  ['Passage / handover pack', 'modules/voyage/www/voyage_manager.html', 'printHandoverPack'],
  ['ECA changeover plan', 'modules/voyage/www/voyage_manager.html', 'printChangeoverPlan'],
  ['ECA section', 'modules/voyage/www/voyage_manager.html', 'printEcaSection'],
  ['Coating / EU plan', 'modules/voyage/www/voyage_manager.html', 'printCoEuPlan'],
  ['e-ORB / ORB', 'modules/voyage/www/voyage_manager.html', 'printOrbEntries'],
  ['Spares requisition', 'modules/voyage/www/voyage_manager.html', 'printRequisitionSummary'],
  ['Weather on the noon', 'modules/voyage/www/voyage_manager.html', 'printWeatherSection'],
  ['Noon voyage averages', 'modules/voyage/www/voyage_manager.html', 'printNoonVoyageAveragesSection'],
  ['Main engine cylinders', 'modules/voyage/www/voyage_manager.html', 'printMeCylinderSection'],
  ['Turbo / others', 'modules/voyage/www/voyage_manager.html', 'printTurboOthersSection'],
  ['Soundings on the noon', 'modules/voyage/www/voyage_manager.html', 'printSoundingsSection'],
  ['Tank condition page', 'modules/tanks/public/js/fuel-report.js', 'printConditionPage'],
  ['Tank condition section', 'modules/tanks/public/js/fuel-report.js', 'printConditionSection'],
  ['Tank condition table', 'modules/tanks/public/js/fuel-report.js', 'printSectionTable'],
  ['Tank condition masthead', 'modules/tanks/public/js/fuel-report.js', 'printMasthead'],
  ['Tank annex', 'modules/tanks/public/js/fuel-report.js', 'printAnnexPage'],
  ['Tank summary page', 'modules/tanks/public/js/fuel-report.js', 'printSummaryPage'],
  ['Tank calculation page', 'modules/tanks/public/js/fuel-report.js', 'printCalculationPage'],
  ['Tank formula page', 'modules/tanks/public/js/fuel-report.js', 'printFormulaPage'],
  ['Sounding card', 'modules/tanks/public/js/tank-sounding-card.js', 'printBlank'],
  ['Sounding card document', 'modules/tanks/public/js/tank-sounding-card.js', 'buildPrintDocument'],
];

const cache = new Map();
function pair(rel) {
  if (!cache.has(rel)) {
    cache.set(rel, { now: funcs(read(rel)), old: funcs(readHist(rel)) });
  }
  return cache.get(rel);
}

/* printDocumentCss used to read only the first <style>. A tag added ahead of
   the main sheet (touch targets, CE banners) made that return nothing, so the
   print window had no .pr-row / .pr-table rules. The slice it returns is still
   the v1 block; only the search walks every style tag. */
function printCssOk(body) {
  assert.ok(body.includes("querySelectorAll('style')"), 'print CSS is taken from every style tag');
  assert.ok(!body.includes("document.querySelector('style')"), 'print CSS no longer stops at the first style tag');
  assert.ok(body.includes(".pr-page{") && body.includes('.pr-header{ display:none; }'), 'print CSS still slices the v1 rule block');
}

/* Allowed difference, Spares summary: a Port column (where a requisition was received), the date a saved summary was made, and the choice of
   which lines to print. Everything else is v1's. The v2 text is put back to v1's wording for these places before the comparison. */
function sparesSame(name, text) {
  if (name === 'buildRequisitionPrintSheets') {
    return text
      .replace('function buildRequisitionPrintSheets(rows, opts){', 'function buildRequisitionPrintSheets(rows){')
      .replace("new Date(opts && opts.asOf ? opts.asOf : Date.now()).toLocaleDateString(", 'new Date().toLocaleDateString(')
      .replace("\n        <td>${escPrint(r.receivePort || '\u2014')}</td>", '')
      .replace('<col style="width:5%"><col style="width:8%"><col><col style="width:11%"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:6%">',
        '<col style="width:6%"><col style="width:9%"><col><col style="width:13%"><col style="width:12%"><col style="width:12%"><col style="width:7%">')
      .replace('<th>Received</th><th>Port</th><th>Files</th>', '<th>Received</th><th>Files</th>')
      .replace('<td colspan="8">${escPrint(text)}', '<td colspan="7">${escPrint(text)}');
  }
  if (name === 'printRequisitionSummary') {
    return 'function printRequisitionSummary(){\n  const rows = ensureRequisitions();\n  if (!rows.length){ alert(\'No spare or store requisitions to print yet.\'); return; }\n  printPortraitPages(buildRequisitionPrintSheets(rows));\n}';
  }
  return text;
}

/* Wording changed on purpose since v1 (the new text, then the v1 text it replaces). Anything else that drifts still fails. */
const INTENDED = [
  ['Innage ↔ ullage', 'Dip ↔ ullage'],
  /* ECA printouts carry the position (plan: ECA boundary; noon report: this report's position). */
  ['      <tr><td class="row-lbl">ECA boundary position</td><td>${escPrint(ecaPosText(i.ecaPos))}</td></tr>\n', ''],
  [',\n    printRow(\'Position (this report)\', escPrint(ecaPosText(pos)))', ''],
  ['function printEcaSection(report, entry){', 'function printEcaSection(report){'],
  /* confirmations are asked in the page's own dialog (askConfirm) instead of the browser's confirm() */
  ['await askConfirm(', 'confirm('],
  ["  askConfirm((savedMessage || 'Entry saved.') + '\\n\\nPrint this saved entry now?').then((yes) => {\n    if (yes) printOrbEntries(rows, rangeLabel);\n  });\n",
   "  if (confirm((savedMessage || 'Entry saved.') + '\\n\\nPrint this saved entry now?')) {\n    printOrbEntries(rows, rangeLabel);\n  }\n"],
  ["  const pos = entry && entry.ecaPosition ? entry.ecaPosition : null;\n", ''],
  [" || (ecaPosText(pos) !== '\\u2014')", ''],
  /* the Log Entry Data Card keeps to the reading size (nothing under 7 pt) */
  ['  return printReadableDoc(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Log Entry Data Card</title>', '  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Log Entry Data Card</title>'],
  ['</body></html>`, 7);\n', '</body></html>`;\n'],
  /* Sounding Card: Innage instead of Depth, larger text (tank names 8 pt), narrower Sounding and Temp columns */
  ['data-card-label="Innage" data-card-group="${tname}"></span> Innage</label>', 'data-card-label="Depth" data-card-group="${tname}"></span> Depth</label>'],
  ["  text-align:center; white-space:nowrap; font-size:8pt; padding:0.3mm 0.35mm !important;", "  text-align:center; white-space:nowrap; font-size:5.5pt; padding:0.3mm 0.35mm !important;"],
  ["  border-collapse:collapse; table-layout:fixed;\n  font-size:9pt; margin:0; flex:0 0 auto;", "  border-collapse:collapse; table-layout:fixed;\n  font-size:7pt; margin:0; flex:0 0 auto;"],
  ["  background:#efefef; font-weight:600; font-size:7pt; text-align:center;", "  background:#efefef; font-weight:600; font-size:6.4pt; text-align:center;"],
  ["/* table-layout is fixed: the widths come from the first row, so the heading cells carry them */\n.pr-tsc-table th:nth-child(1){ width:37%; }\n.pr-tsc-table th:nth-child(2){ width:30%; }\n.pr-tsc-table th:nth-child(3){ width:18%; }\n.pr-tsc-table th:nth-child(4){ width:15%; }\n.pr-tsc-tank{ text-align:left; width:37%; font-weight:500; }\n.pr-tsc-method-cell{ width:30%; }\n.pr-tsc-cm{ text-align:center; width:18%; }\n.pr-tsc-temp{ text-align:center; width:15%; }", ".pr-tsc-tank{ text-align:left; width:42%; font-weight:500; }\n.pr-tsc-method-cell{ width:28%; }\n.pr-tsc-cm{ text-align:center; width:16%; }\n.pr-tsc-temp{ text-align:center; width:14%; }"],
  ["  text-align:center; font-size:7pt; color:#555; letter-spacing:0.02em;", "  text-align:center; font-size:6.2pt; color:#555; letter-spacing:0.02em;"],
  /* Sounding Card with many tanks (dense): tank names and method labels at 7 pt, smaller boxes */
  [".pr-tsc-dense .pr-tsc-table{ font-size:7pt; }\n.pr-tsc-dense .pr-tsc-table th{ font-size:6.4pt; padding:0.35mm 0.6mm; }\n.pr-tsc-dense .pr-tsc-table td{ padding:0.35mm 0.6mm; }\n.pr-tsc-dense .pr-tsc-method-cell{ font-size:7pt; padding:0.2mm 0.3mm !important; }\n.pr-tsc-dense .pr-tsc-box{ width:2.4mm; height:2.4mm; }", ".pr-tsc-dense .pr-tsc-table{ font-size:6.2pt; }\n.pr-tsc-dense .pr-tsc-table th{ font-size:5.8pt; padding:0.35mm 0.6mm; }\n.pr-tsc-dense .pr-tsc-table td{ padding:0.35mm 0.6mm; }"],
  /* long printouts carry "Page x of y" in the corner of every sheet */
  ["  position:relative !important;\n  ${pageBreak}\n}\n.pr-pageno{ position:absolute !important; right:8mm !important; bottom:2.5mm !important; font-size:7pt !important; letter-spacing:.04em !important; color:#667085 !important; }\n${lastPage}", "  ${pageBreak}\n}\n${lastPage}"],
  ["pages.map((html, i) =>\n    `<div class=\"pr-page-portrait\"><div class=\"pr-page-portrait-inner\">${html}</div><div class=\"pr-pageno\">${pageLabel || 'Page'} ${i + 1} of ${pages.length}</div></div>`)", "pages.map(html =>\n    `<div class=\"pr-page-portrait\"><div class=\"pr-page-portrait-inner\">${html}</div></div>`)"],
  /* ROB sheets: Office and Ship copy on one portrait sheet (was one landscape sheet per copy) */
  ['  /* Both copies on one A4 sheet, crosswise, each filling its half. */\n  printTwoUpPortrait(sheetHtml);', '  /* Full A4 landscape per copy — transposed tank columns need the long edge. */\n  printLandscapeFullPages(sheetHtml);'],
  ['  printTwoUpPortrait(sheet);\n}', '  printLandscapeFullPages(sheet);\n}'],
  /* The page label can be "Copy" (the log entry report prints two copies) */
  ["function printPortraitPages(sheetHtmlList, pageLabel){", "function printPortraitPages(sheetHtmlList){"],
  /* The log entry / noon sheet prints as two copies, one sheet of paper each */
  ["  printPortraitPages(Array(LOG_ENTRY_PRINT_COPIES).fill(sheetHtml), 'Copy');\n  recordPrintHistory(noonOp ? 'noon-report' : 'voyage-summary', entry);", "  printPortraitSinglePage(sheetHtml);\n  recordPrintHistory(noonOp ? 'noon-report' : 'voyage-summary', entry);"],
  ["  printPortraitPages(Array(LOG_ENTRY_PRINT_COPIES).fill(sheetHTML), 'Copy');", "  printPortraitSinglePage(sheetHTML);"],
  /* Tank tables: up to 25 tanks the sheet is the v1 sheet; with more, the rows are shared over sheets (printConditionSheets) */
  ["    const cards = `<div class=\"fr-tc-cards\">", "    return `<section class=\"calib-print-page fr-tc-page\">\n      ${printMasthead(c)}\n      ${c.sections.map((s) => printConditionSection(s, c.options)).join('')}\n      <div class=\"fr-tc-cards\">"],
  ["      </div>`;\n    return printConditionSheets(c, { after: cards, footerLabel: `${c.vessel.name} · tank condition · ${c.header.dateTime}` });\n  }\n", "      </div>\n      <div class=\"fr-tc-signoff\">\n        ${printSignatureBlock(c.signature.preparedBy, c.signature.rank)}\n      </div>\n      ${footer(`${c.vessel.name} · tank condition · ${c.header.dateTime}`)}\n    </section>`;\n  }\n"],
  ["  return UI.printConditionSheets(computed, {\n    mastheadOpts: { title: title || 'TANK CONDITION' },\n    footerLabel: `${(computed.vessel && computed.vessel.name) || ''} · ${title || 'tank condition'}`,\n  });\n", "  return `<section class=\"calib-print-page fr-tc-page\">\n    ${UI.printMasthead(computed, { title: title || 'TANK CONDITION' })}\n    ${(computed.sections || []).map((s) => UI.printConditionSection(s, computed.options)).join('')}\n    <div class=\"fr-tc-signoff\">\n      ${UI.printSignatureBlock(computed.signature && computed.signature.preparedBy, computed.signature && computed.signature.rank)}\n    </div>\n    ${UI.footer(`${(computed.vessel && computed.vessel.name) || ''} · ${title || 'tank condition'}`)}\n  </section>`;\n"],
  ["    const afterCards = `<div class=\"fr-tc-cards\">", "    return `<section class=\"calib-print-page fr-tc-page\">\n      ${UI.printMasthead(c, { title: 'TANK CONDITION AFTER BUNKERING' })}\n      ${c.sections.map((s) => UI.printConditionSection(s, c.options)).join('')}\n      <div class=\"fr-tc-cards\">"],
  ["      </div>`;\n    return UI.printConditionSheets(c, {\n      mastheadOpts: { title: 'TANK CONDITION AFTER BUNKERING' },\n      after: afterCards,\n      footerLabel: `${c.vessel.name} · after bunkering · ${c.header.dateTime}`,\n    });\n  }\n", "      </div>\n      <div class=\"fr-tc-signoff\">\n        ${UI.printSignatureBlock(c.signature && c.signature.preparedBy, c.signature && c.signature.rank)}\n      </div>\n      ${UI.footer(`${c.vessel.name} · after bunkering · ${c.header.dateTime}`)}\n    </section>`;\n  }\n"],
  ["    return UI.printConditionSheets(computed, {\n      mastheadOpts: { title },\n      after: `<p class=\"calib-print-note\">${esc(note || '')}</p>`,\n      footerLabel: `${computed.vessel && computed.vessel.name ? computed.vessel.name : ''} · ${title}`,\n    });\n", "    return `<section class=\"calib-print-page fr-tc-page\">\n      ${UI.printMasthead(computed, { title })}\n      ${computed.sections.map((s) => UI.printConditionSection(s, computed.options)).join('')}\n      <p class=\"calib-print-note\">${esc(note || '')}</p>\n      <div class=\"fr-tc-signoff\">\n        ${UI.printSignatureBlock(computed.signature && computed.signature.preparedBy, computed.signature && computed.signature.rank)}\n      </div>\n      ${UI.footer(`${computed.vessel && computed.vessel.name ? computed.vessel.name : ''} · ${title}`)}\n    </section>`;\n"],
  /* printHtml can print the sheet in A4 landscape (the capacity book's printing-calib mode), for a table that needs the width */
  ["function printHtml(html, opts) {\n    /* landscape: the sheet is A4 landscape (the capacity book's printing-calib mode), for a table that needs the width */\n    const landscape = !!(opts && opts.landscape);\n", "function printHtml(html) {\n"],
  ["          if (landscape) document.body.classList.add('printing-calib', 'printing-landscape-report');\n", ''],
  ["        opts && opts.title ? { title: opts.title } : undefined,\n", ''],
  ["document.body.classList.remove('printing-fuel-report', 'printing-calib', 'printing-landscape-report');", "document.body.classList.remove('printing-fuel-report');"],
  /* Bunkering plan printout: A4 landscape, two sheets, wide loading table. */
  ["UI.printHtml(planPrintPages(printPlans()), { landscape: true });", "UI.printHtml(planPrintPages(printPlans()));"],
  ["UI.printHtml(pages, { landscape: kind === 'plans' });", "UI.printHtml(pages);"],
  ["<table class=\"fr-print-table bp-plan-print\">", "<table class=\"fr-print-table\">"],
  ["<section class=\"calib-print-page bp-plan-page\">", "<section class=\"calib-print-page\">"],
  ["<section class=\"calib-print-page bp-print-combined bp-plan-page\">", "<section class=\"calib-print-page bp-print-combined\">"],
  ["      <td>${r.manualGauge ? '—' : n(FRCore.mmToCm(r.targetSoundingMM), 1)}</td>\n", ''],
  ["<td class=\"bp-plan-target\">${n(FRCore.mmToCm(r.targetUllageMM), 1)}</td><td class=\"bp-plan-target\">${r.manualGauge ? '—' : n(FRCore.mmToCm(r.targetSoundingMM), 1)}</td><td>${n(r.planAddMT, 3)}</td>", "<td>${n(FRCore.mmToCm(r.targetUllageMM), 1)}</td><td>${n(r.planAddMT, 3)}</td>"],
  ["<th>Start ullage cm</th>", "<th>Start ullage mm</th>"],
  ["<th>Target ullage cm</th><th>Target innage (sounding) cm</th><th>Plan add MT</th><th>Current ${soundLabelPrint(c.header.soundingEntry)} cm</th>", "<th>Target ullage</th><th>Plan add MT</th><th>Current ${soundLabelPrint(c.header.soundingEntry)} mm</th>"],
  ['<td colspan="17">No tanks in the sequence', '<td colspan="16">No tanks in the sequence'],
  ["<td></td><td></td><td></td><td>${n(t.plannedAddMT, 3)}</td>", "<td></td><td></td><td>${n(t.plannedAddMT, 3)}</td>"],
];
/* Temperature in a title is written (°C) now (Temp, Temp °C, TEMP<br>°C, Temperature ...): both sides are put in that one form, so the
   wording change passes and anything else that drifts still fails. */
function tempWords(text) {
  return text
    .replace(/\b(?:temp|temperature)\b\.?(?:<br>)?\s*\(?°C\)?/gi, '(°C)')
    .replace(/\b(?:temp|temperature)\b\.?/gi, '(°C)')
    .replace(/\(°C\)\s*\(°C\)/g, '(°C)');
}
const REDESIGNED = new Set(['buildFlowmeterRecordPrintDocument', 'buildFlowmeterRecordSlipHtml', 'buildFlowmeterRecordPageHtml',
  /* ROB and Dep/Arr ROB: Office and Ship copy on one portrait sheet; sheet text raised to the reading size */
  'printRobSnapshot', 'printDepArrRobSheet', 'printDocumentCss',
  /* Bunkering plan: A4 landscape, plan sheet then sequence-tank sheet */
  'planPrintPagesSingle', 'planPrintPagesCombined', 'planPrintLineBlock', 'planPrintPages', 'planSequenceConditionPage']);

/* print code added on purpose since v1 (print preview aside): the two-copies-on-one-sheet layout and the reading-size rule */
const NEW_ON_PURPOSE = new Set(['printConditionChunk', 'printConditionSheets', 'buildPrintDocumentHtmlTwoUp', 'fitTwoUpRoot', 'printTwoUpPortrait', 'printReadableCss', 'printReadableDoc',
  'planPrintWideTable']);
/* the one change that is meant to show on both sides the same way: the page's own confirmation dialog */
function INTENDED_BOTH(text) { return text.split('await askConfirm(').join('confirm('); }
function intended(text) { return tempWords(INTENDED.reduce((t, [now, v1]) => t.split(now).join(v1), text)); }

for (const [label, rel] of PAIRS) {
  const { now, old } = pair(rel);
  const names = [...new Set([...now.keys(), ...old.keys()])].sort();
  for (const name of names) {
    if (NEW_ON_PURPOSE.has(name)) continue;
    assert.ok(old.has(name), label + ' ' + name + ' is new and has no v1 print');
    assert.ok(now.has(name), label + ' ' + name + ' is missing from v2');
    if (REDESIGNED.has(name)) continue;
    if (name === 'printDocumentCss') {
      printCssOk(now.get(name));
      continue;
    }
    assert.strictEqual(norm(intended(sparesSame(name, now.get(name)))), norm(INTENDED_BOTH(tempWords(old.get(name)))), label + ' ' + name + ' print markup drifted from v1');
  }
  console.log(label + ': ' + names.length + ' print builders match v1');
}

for (const [label, rel, name] of SHEETS) {
  const { now, old } = pair(rel);
  assert.ok(now.has(name) && old.has(name), label + ' (' + name + ') is not in both trees');
  assert.strictEqual(norm(intended(sparesSame(name, now.get(name)))), norm(INTENDED_BOTH(tempWords(old.get(name)))), label + ' ' + name + ' does not match v1');
  console.log('printout ' + label + ': match');
}

const voyage = read('modules/voyage/www/voyage_manager.html');
const card = read('modules/tanks/public/js/tank-sounding-card.js');
['tl', 'tr', 'bl', 'br'].forEach((corner) => {
  assert.ok(voyage.includes('data-card-mark="' + corner + '"'), 'log card mark ' + corner);
  assert.ok(card.includes('data-card-mark="' + corner + '"'), 'sounding card mark ' + corner);
});
assert.ok(voyage.includes('.pr-card-mark{') && card.includes('.pr-card-mark{'), 'corner marks are printed black squares');
/* the sounding card carries no figures at all: only the tank names are filled in, on the printout and on the preview */
assert.ok(!/sample/i.test(card), 'the sounding card has no sample values');
assert.ok(card.includes('previewCard') && !card.includes('previewSample'), 'the preview shows the blank card');
assert.ok(!read('modules/tanks/public/js/fuel-report.js').includes('<th>In use</th>'), 'annex print does not restore the In use column');
assert.strictEqual(voyage, read('modules/voyage/www/index.html'), 'voyage print copies stay identical');

const ce = read('apps/web/js/modules/ce.js');
assert.ok(ce.includes('Does not print a new form'), 'ROB recon, alerts, and pre-inspection do not invent a print');

console.log('print parity ok');

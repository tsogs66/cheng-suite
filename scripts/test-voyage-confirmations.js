#!/usr/bin/env node
'use strict';
/* Buttons on the Voyage pages that replace, remove or switch data must ask first, in plain words, and say what will happen.
   Static check: the confirmation comes before the change in each handler. A confirmation that is skipped when there is nothing
   to lose (no stamp, no signature) is fine. Run: node scripts/test-voyage-confirmations.js */
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'modules/voyage/www/voyage_manager.html'), 'utf8');
assert.strictEqual(html, fs.readFileSync(path.join(__dirname, '..', 'modules/voyage/www/index.html'), 'utf8'), 'voyage HTML copies diverged');
let fails = 0; const ck = (n, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + n + (ok || d === undefined ? '' : ': ' + d)); if (!ok) fails++; };
function from(marker, len) { const i = html.indexOf(marker); assert.ok(i >= 0, 'missing ' + marker); return html.slice(i, i + (len || 2600)); }
function confirmsBefore(marker, mutation, len) {
  const h = from(marker, len); const a = h.indexOf('askConfirm('); const m = h.indexOf(mutation);
  return a > 0 && m > 0 && a < m;
}
console.log('== ask first, then change');
ck('Load Selected Leg (and the library row buttons) ask, even when the current leg is already saved', confirmsBefore('async function loadSelectedVoyageLeg', 'await activateVoyageLeg(', 4200));
ck('…and say the current leg is saved first and nothing is deleted', /saved to the Voyage Library first/.test(from('async function loadSelectedVoyageLeg', 4200)) && /Nothing is deleted/.test(from('async function loadSelectedVoyageLeg', 4200)));
ck('Load Vessel asks first and says the open ship is saved first', confirmsBefore("getElementById('btnLoadVessel').addEventListener", 'await switchVessel(', 1500) && /is saved first/.test(from("getElementById('btnLoadVessel').addEventListener", 1500)));
ck('Replace Active Leg from Backup asks, files the current leg first, then replaces', (() => { const h = from("getElementById('fileImport').addEventListener", 4200); const a = h.indexOf('askConfirm('); const f = h.indexOf('await archiveActiveVoyageLeg()'); const r = h.indexOf('state.entries = (payload.entries'); return a > 0 && f > a && r > f; })());
ck('…and warns when the current leg has no voyage number and would be lost', /WARNING: the current leg has no voyage number/.test(from("getElementById('fileImport').addEventListener", 4200)));
ck('Import Setup Only asks, files the current leg, then replaces the setup', (() => { const h = from("getElementById('fileImportSetup').addEventListener", 3000); const a = h.indexOf('askConfirm('); const f = h.indexOf('await archiveActiveVoyageLeg()'); const r = h.indexOf('state.setup = migrateSetup'); return a > 0 && f > a && r > f; })());
ck('Remove vessel stamp asks first', confirmsBefore("getElementById('btnRemoveVesselStamp')?.addEventListener", 'state.setup.vesselStamp = null', 900));
ck('Remove Chief Engineer signature asks first', confirmsBefore("getElementById('btnRemoveChEngSignature')?.addEventListener", 'delete chEngSignatureMap()', 900));
ck('Reset consumption override asks first', confirmsBefore("getElementById('btnVsResetConsOverride')?.addEventListener", 'entry.consOverride = {}', 1200));
ck('Use current meters as next-report reference asks first', confirmsBefore("getElementById('btnLoadMetersFromLastEntry')?.addEventListener", 'snapshotMetersAsNextReportReference();', 1400));
console.log('== every explanation lists what will happen');
for (const m of ["getElementById('btnLoadVessel').addEventListener", "getElementById('fileImport').addEventListener", "getElementById('fileImportSetup').addEventListener", "getElementById('btnLoadMetersFromLastEntry')", 'async function loadSelectedVoyageLeg'])
  ck(m.replace(/getElementById\('|'\)|\.addEventListener/g, '') + ': "What will happen"', /What will happen/.test(from(m, 4200)));
ck('Cancel leaves the file picker empty so the same file can be chosen again', (from("getElementById('fileImport').addEventListener", 4200).match(/ev\.target\.value = ''/g) || []).length >= 1);
console.log('== already confirmed, still so');
for (const [n, m, len] of [['Recalculate all data', 'async function recalculateAllProgramData', 2500], ['Recalculate from opening meters', 'async function recalculateFromOpeningMetersAndRob', 2500], ['Undo a recalculation', 'async function undoVoyageRecalculate', 2500]]) ck(n, /askConfirm\(/.test(from(m, len)));
console.log(fails ? 'voyage confirmations: ' + fails + ' FAILED' : 'voyage confirmations: ok');
process.exit(fails ? 1 : 0);

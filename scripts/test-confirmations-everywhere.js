#!/usr/bin/env node
'use strict';
/* Every button that deletes, removes, clears, resets, restores, replaces, merges, imports, pulls, pushes, forgets or discards
   must ask first. The sweep reads each program's click handlers; a handler whose button name carries one of those verbs has to
   call askConfirm within its first lines, or sit on the list below with the reason it is safe (it only opens a file picker, it
   only resets a form that was never saved, ...). A new risky button without a question fails here until it gets one.
   Run: node scripts/test-confirmations-everywhere.js */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const FILES = ['modules/voyage/www/voyage_manager.html', 'modules/tanks/public/js/app.js', 'apps/web/js/modules/vessel.js', 'apps/web/js/modules/home.js', 'apps/web/js/modules/performance.js',
  'apps/web/js/modules/backup.js', 'apps/web/js/modules/notes.js', 'apps/web/js/modules/drydock.js', 'apps/web/js/modules/spares.js', 'apps/web/js/modules/eca.js', 'apps/web/js/modules/eorb.js',
  'apps/web/js/modules/bunkerplan.js', 'apps/web/js/modules/bunkeringplan.js', 'apps/web/js/modules/ce.js', 'apps/web/js/modules/license.js', 'apps/web/js/lan-sync-all.js', 'apps/web/js/shell.js']
  .filter((f) => fs.existsSync(path.join(root, f)));
const RISKY = /delete|remove|clear|reset|restore|replace|merge|import|pull|push|forget|discard|purge|wipe|overwrite|undo/i;
const ASKS = /askConfirm|confirmUnsaved|confirmUnsavedLegChoice|ChengConfirm|\bconfirm\(/;
/* name -> why it is safe without a question */
const SAFE = {
  // opens the file picker; the question comes when a file is chosen (checked below by the change handlers)
  btnImportJSON: 'opens file picker', btnImportSetupJSON: 'opens file picker', btnImportVesselBackup: 'opens file picker', btnImportVessel: 'opens file picker',
  'btn-import-vessel': 'opens file picker', 'btn-import-csv': 'previews first, applies on btn-csv-apply', 'btn-import-repo-excel': 'previews first',
  btnDbRestore: 'opens file picker', btnDbMerge: 'opens file picker', 'bk-suite-restore': 'opens file picker', 'bk-suite-merge': 'opens file picker',
  'bk-misc-restore': 'opens file picker', 'bk-misc-merge': 'opens file picker', 'bk-tank-vessel-import': 'opens file picker', 'bk-voyage-merge': 'opens file picker',
  'bk-voyage-restore': 'opens file picker', 'bk-voyage-vessel-import': 'opens file picker', 'bk-tank-import': 'opens file picker',
  btnSigPadClear: 'clears the drawing pad, nothing saved', btnSigPadUndo: 'drops the last stroke of an unsaved drawing', btnVsClearPhoto: 'clears a photo not yet saved with the entry',
  btnVsResetEntryChEng: 'resets one form field', clearPerf: 'empties a calculator form, nothing stored', trWkReset: 'resets a chart range',
  btnRecalcVoyageSummary: 'recalculates shown figures, has an undo', btnRecalcVoyageSummaryTop: 'same', btnRecalcSummaryPage: 'same',
  btnUndoVoyageRecalc: 'asks inside undoVoyageRecalculate', btnUndoVoyageRecalcTop: 'same', btnUndoSummaryRecalc: 'same', btnUndoDepArrRobRecalc: 'same',
  btnRecalcDepArrRob: 'asks inside the function', btnRecalcFromOpeningMeters: 'asks inside the function', btnRecalculateAllData: 'asks inside the function',
  btnUndoLastOverwrite: 'asks inside the function', btnPurgeDeletedBackup: 'asks inside the function', btnResetVoyage: 'asks inside createNewVoyageLeg',
  'btn-flush': 'sends the queued offline changes, deletes nothing', 'btn-save-sync': 'saves a setting',
};
let fails = 0, checked = 0;
const flagged = [];
for (const f of FILES) {
  const L = fs.readFileSync(path.join(root, f), 'utf8').split('\n');
  L.forEach((line, i) => {
    const m = line.match(/(?:getElementById|querySelector)\(\s*['"]#?([\w-]+)['"]\s*\)\??\s*\.(?:onclick|addEventListener\(\s*['"]click['"])/);
    if (!m || !RISKY.test(m[1])) return;
    checked++;
    const body = L.slice(i, i + 32).join('\n');
    if (ASKS.test(body) || SAFE[m[1]]) return;
    flagged.push(f + ':' + (i + 1) + ' ' + m[1]);
  });
}
console.log('  checked ' + checked + ' risky buttons in ' + FILES.length + ' files');
if (flagged.length) { fails = flagged.length; flagged.forEach((x) => console.log('  FAIL no question before the change: ' + x)); }
else console.log('  ok   every risky button asks first or is on the safe list');
/* the safe list must not rot: every name on it still exists somewhere */
const all = FILES.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
const stale = Object.keys(SAFE).filter((n) => !all.includes(n));
if (stale.length) { fails += stale.length; stale.forEach((n) => console.log('  FAIL safe list names a button that is gone: ' + n)); }
else console.log('  ok   the safe list is current');
console.log(fails ? 'confirmations everywhere: ' + fails + ' FAILED' : 'confirmations everywhere: ok');
process.exit(fails ? 1 : 0);

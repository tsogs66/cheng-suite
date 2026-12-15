#!/usr/bin/env node
'use strict';
/* New Voyage Leg is only allowed when the last log entry is a departure (from port, or from the anchorage for a ship-to-ship
   operation). Anything else gets an explanation and nothing is created. "ECA - DEPARTURE" is an ECA mark, not a departure.
   The check sits in all three places a leg can start from: the Log Entry button, the dialog's Create button, and the pipeline
   that Voyage Setup also uses; and it runs before the confirmation and before anything is archived. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'modules/voyage/www/voyage_manager.html'), 'utf8');
assert.strictEqual(html, fs.readFileSync(path.join(__dirname, '..', 'modules/voyage/www/index.html'), 'utf8'), 'voyage HTML copies diverged');
let fails = 0; const ck = (n, ok, d) => { console.log((ok ? '  ok   ' : '  FAIL ') + n + (ok || d === undefined ? '' : ': ' + d)); if (!ok) fails++; };
function slice(a, b) { const i = html.indexOf(a); assert.ok(i >= 0, 'missing ' + a); const j = html.indexOf(b, i + a.length); assert.ok(j > i, 'missing ' + b); return html.slice(i, j); }

const src = [slice('const OPERATION_GROUPS = [', 'const DEFAULT_OPERATION'), slice('const LEGACY_OPERATION_ALIASES', '/** Fill the Log Entry operation select'),
  ].join('\n');
function box(entries) {
  const b = { sortedEntries: () => entries };
  vm.createContext(b); vm.runInContext(src, b); return b;
}
const at = (op) => [{ operation: op, datetime: '2026-07-01T08:00' }];
const NOT = ['NOON - AT SEA', 'NOON - AT PORT', 'ARRIVAL - FIRST LINE', 'START OF SEA PASSAGE', 'END OF SEA PASSAGE', 'BUNKERING', 'ECA - DEPARTURE', 'ECA - EXIT', 'SHIFTING STATIONS', 'PILOT ONBOARD', 'DRIFTING - START', '', undefined];
const OK = ['DEPARTURE - STANDBY', 'DEPARTURE - LAST LINE', 'DEPARTURE - PORT', 'DEPARTURE - ANCHORAGE', 'DEPARTURE - PILOT ONBOARD', 'LAST LINE - DEPARTURE', 'PILOT ONBOARD - DEPARTURE'];

console.log('== the rule');
for (const op of OK) ck('allowed after ' + op, box(at(op)).newVoyageDepartureBlock() === '');
for (const op of NOT) { const m = box(at(op)).newVoyageDepartureBlock(); ck('blocked after ' + String(op || '(none)'), typeof m === 'string' && m.length > 0); }
ck('no entries: left to the existing "no log entries" message', box([]).newVoyageDepartureBlock() === '');
const msg = box(at('NOON - AT SEA')).newVoyageDepartureBlock();
ck('the message names the last operation and its time', /NOON - AT SEA/.test(msg) && /2026-07-01 08:00/.test(msg), msg);
ck('it says departure from port or from anchor for ship-to-ship', /from port, or from the anchorage in the case of a ship-to-ship operation/.test(msg));
ck('it says what to do and why', /What to do:/.test(msg) && /Why:/.test(msg));
const two = [{ operation: 'DEPARTURE - PORT', datetime: '2026-07-01T08:00' }, { operation: 'NOON - AT SEA', datetime: '2026-07-01T12:00' }];
ck('only the LAST entry counts (departure earlier, noon since: blocked)', box(two).newVoyageDepartureBlock() !== '');

console.log('== where it is applied');
const open = slice('function openNewVoyageLegDialog', 'async function acceptNewVoyageLegDialog');
const accept = slice('async function acceptNewVoyageLegDialog', 'function getRobRows');
const create = slice('async function createNewVoyageLeg', "document.getElementById('btnResetVoyage')");
ck('Log Entry button checks before the dialog opens', open.indexOf('newVoyageDepartureBlock()') > 0 && open.indexOf('newVoyageDepartureBlock()') < open.indexOf('overlay.hidden = false'));
ck('the dialog checks again before it creates anything', accept.indexOf('newVoyageDepartureBlock()') > 0 && accept.indexOf('newVoyageDepartureBlock()') < accept.indexOf('createNewVoyageLeg'));
ck('the pipeline (Voyage Setup uses it too) checks before the confirmation and the archive', create.indexOf('newVoyageDepartureBlock()') > 0 && create.indexOf('newVoyageDepartureBlock()') < create.indexOf('askConfirm(') && create.indexOf('newVoyageDepartureBlock()') < create.indexOf('archiveActiveVoyageLeg()'));
console.log('== the explanation before confirming');
for (const [n, re] of [['what is ending and starting', /Ending: voyage[\s\S]*Starting: voyage/], ['saved to the Voyage Library', /saved to the Voyage Library/], ['backup and abstract download', /backup file and a Voyage Abstract/], ['ROB and meters from the last entry', /ROB and meter readings of the last log entry/], ['log and receipts cleared but kept in the Library', /cleared from the screen\. They stay in the Library/]]) ck(n, re.test(create));
ck('the dialog text says a departure is needed first', /Available after a departure entry/.test(html));
console.log(fails ? 'new voyage departure: ' + fails + ' FAILED' : 'new voyage departure: ok');
process.exit(fails ? 1 : 0);

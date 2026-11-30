#!/usr/bin/env node
'use strict';
/* Log Entry form: the operation is chosen before the date and time, the Parameters step keeps the
   boiler / incinerator / generator row at tablet widths whichever way the tablet is held, and the first
   watch of a new voyage leg does not throw when its consumption is typed (it has no earlier row in the log). */
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'modules/voyage/www/voyage_manager.html'), 'utf8');
let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) { bad++; } };
ok(html.indexOf('id="in_operation"') > 0 && html.indexOf('id="in_operation"') < html.indexOf('id="in_datetime"'), 'the operation is above the date and time');
ok(/@media \(min-width:640px\)\{\s*html \.vs-ge-blr-inc-grid\{display:grid !important; grid-template-columns:repeat\(5/.test(html), 'boiler, incinerator and generators share one row at tablet widths in either orientation');
ok(/const book = \(priorEntry \? robAsOfEntry\(priorEntry\.id\) : null\)\s*\|\| \{ rob: state\.setup\.rob/.test(html), 'the first watch of a new leg falls back to the setup R.O.B.');
const same = fs.readFileSync(path.join(__dirname, '..', 'modules/voyage/www/index.html'), 'utf8') === html;
ok(same, 'index.html is a byte copy of voyage_manager.html');
if (bad) process.exit(1);
console.log('log entry form: ok');

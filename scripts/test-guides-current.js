#!/usr/bin/env node
'use strict';
/* The guides say what the program does now: where the save and print buttons are, Innage, the Spares tabs and pop-up, the printed cards, the
   Converter; and every button they name is on the page. */
const assert = require('assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const voyageGuide = read('modules/voyage/www/guide.js'), tankGuide = read('modules/tanks/public/js/guide.js'), shellGuide = read('apps/web/js/modules/about-guide.js');
const voyageHtml = read('modules/voyage/www/voyage_manager.html'), converterPage = read('apps/web/js/modules/converter.js');
let n = 0; const ok = (name, cond) => { n++; assert.ok(cond, name); };
const prose = (s) => s.replace(/ullage: 'dip innage sounding', sounding: 'ullage dip innage'/g, '');

for (const [name, g] of [['Voyage guide', voyageGuide], ['Tank guide', tankGuide], ['Shell guide', shellGuide]]) {
  ok(name + ' does not call the method Dip', !/\bDip\b|\bdip\b(?! innage)/.test(prose(g).replace(/dip innage|ullage dip innage/g, '')));
  ok(name + ' parses', (() => { new Function(g); return true; })());
}
for (const [name, g] of [['Voyage guide', voyageGuide], ['Shell guide', shellGuide]]) {
  ok(name + ' describes the four Spares tabs', /Receiving queue/.test(g) && /Print & saved/.test(g) && /Add ticked to queue/.test(g) && /Edit ticked/.test(g) && /pop-up over the list/.test(g));
  ok(name + ' no longer says "Under Requisition"', !/Under Requisition,/.test(g));
}
ok('Voyage guide describes the cards four to an A4', /four to an A4/.test(voyageGuide) && /P: S:/.test(voyageGuide));
ok('Tank guide says where Save and Print are', /step 4 Reports/.test(tankGuide) && /Save and print panel/.test(tankGuide));
ok('Shell guide says where Save and Print are, and that steps go to the top', /Save and print panel/.test(shellGuide) && /takes you to the top of the page/.test(shellGuide));
ok('Shell guide has the Converter', /group: 'Converter'/.test(shellGuide) && /'Converter',\n    'Backup and handover'/.test(shellGuide));
ok('Shell guide says Innage on the sounding card', /Ullage or Innage/.test(shellGuide));

/* every button the new guide text names exists */
for (const label of ['Print summary', 'Save this summary', 'Mark the queue as received', 'Empty the queue', 'Add ticked to queue', 'Edit ticked', 'Save requisition', 'Take picture',
  'Print All Meters + Rev. Counter', 'Print Fuel Meters Only', 'Show Sample', 'Print Blank Form (A4 Landscape ÷2)', 'Preview Blank Form']) {
  ok('button "' + label + '" is on the Voyage Chief page', voyageHtml.includes('>' + label + '<'));
}
for (const [name, g] of [['Voyage guide', voyageGuide], ['Shell guide', shellGuide]]) {
  ok(name + ' explains the print preview and its zoom', /preview of the A4 sheets/.test(g) && /Ctrl and turn the mouse wheel/.test(g) && /pinch out/.test(g) && /Esc/.test(g));
}
ok('Voyage guide says the ROB sheet is Office and Ship copy on one sheet and gives the lube order', /Office copy and the Ship copy come out together on one portrait A4 sheet/.test(voyageGuide) && /ME system, GE system, Cyl high, Cyl low/.test(voyageGuide));
ok('Fill from the active vessel is on the Converter page', /Fill from the active vessel/.test(converterPage));
console.log('guides: ' + n + ' checks passed');

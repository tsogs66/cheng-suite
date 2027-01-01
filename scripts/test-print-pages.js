#!/usr/bin/env node
'use strict';
/* Printouts of several sheets say "Page x of y" on every sheet, and nothing on paper is smaller than the reading size:
   Voyage Chief sheets are numbered in the corner, the Tank Chief bunker summary and capacity book through the page margin box
   (switched on only when there is more than one sheet), and the Log Entry Data Card and the e-ORB book raise tiny type to 7 pt. */
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let n = 0; const ok = (name, cond) => { n++; assert.ok(cond, name); console.log('  ok   ' + name); };
const vm = read('modules/voyage/www/voyage_manager.html'), br = read('modules/tanks/public/js/branding.js'), orb = read('modules/voyage/www/eorb.js');
ok('Voyage multi-sheet printouts number their sheets', /\$\{pageLabel \|\| .Page.\} \$\{i \+ 1\} of \$\{pages\.length\}/.test(vm) && /\.pr-pageno\{/.test(vm));
ok('a one-sheet Voyage printout is not numbered (it goes through the single-page path)', /if \(pages\.length === 1\) return printPortraitSinglePage/.test(vm));
ok('Tank Chief numbers its multi-sheet printouts with the page margin box', /@bottom-right \{ content: "Page " counter\(page\) " of " counter\(pages\)/.test(br));
ok('…only when there is more than one sheet', /querySelectorAll\('\.calib-print-page'\)\.length>1\)document\.body\.classList\.add\('pr-multisheet'\)/.test(br) && /body\.pr-multisheet \.calib-print-page \{ page: numbered-portrait/.test(br));
ok('a portrait Tank Chief printout does not carry an unused landscape page size', /landscape \? `@page numbered-landscape/.test(br) && /stripNamedLandscapePage/.test(br));
ok('the Log Entry Data Card keeps to the reading size', /return printReadableDoc\(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Log Entry Data Card/.test(vm));
ok('the e-ORB book keeps to the reading size', /readableOrbCss\(css\)/.test(orb));
console.log('print pages: ' + n + ' checks passed');

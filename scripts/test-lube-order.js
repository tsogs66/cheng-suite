#!/usr/bin/env node
'use strict';
/* Lube oils are listed in one order everywhere: ME system, GE system, cylinder high, cylinder low.
   Checks the lists the program builds its forms, tables, printouts and reports from. */
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let fails = 0; const ck = (l, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + l); if (!ok) fails++; };
const inOrder = (text, names) => { let at = -1; for (const n of names) { const i = text.indexOf(n, at + 1); if (i < 0 || i < at) return false; at = i; } return true; };

const vm = read('modules/voyage/www/voyage_manager.html');
ck('LUBE_TYPES order', /const LUBE_TYPES = \["ME SYS OIL","GE SYS OIL","CYL HIGH","CYL LOW","FRESH WATER"\]/.test(vm));
ck('LUBE_KINDS order', /const LUBE_KINDS = \['meSys','geSys','cylHigh','cylLow'\]/.test(vm));
ck('default lube tanks order', inOrder(vm.slice(vm.indexOf('const DEFAULT_LUBE_TANKS')), ["id:'mesysoil'", "id:'gesysoil'", "id:'cylhigh'", "id:'cyllow'"]));
ck('saved vessels are listed in the same order', /sortLubeTanksByKind\(state\.setup\.lubeTanks\?\.length/.test(vm));
ck('no list still starts with the cylinder oils', !/"CYL HIGH"\s*,\s*"CYL LOW"\s*,\s*"ME SYS OIL"/.test(vm) && !/'CYL HIGH'\s*,\s*'CYL LOW'\s*,\s*'ME SYS OIL'/.test(vm) && !/cylhigh:\s*[\d.]+\s*,\s*cyllow:[^}]*mesysoil/.test(vm));
ck('consumption table columns: ME LO, GE LO, Cyl oil', vm.includes('<th>ME LO</th><th>GE LO</th><th>Cyl Oil Cons (Grade)</th>') && !vm.includes('<th>Cyl Oil Cons (Grade)</th><th>ME LO</th>'));
ck('lube guide cards: ME, GE, cyl high, cyl low', inOrder(vm.slice(vm.indexOf('class="lube-equiv"')), ['ME SYS OIL ·', 'GE SYS OIL ·', 'CYL HIGH ·', 'CYL LOW ·']));
const vb = read('apps/web/js/voyage-bridge.js');
ck('voyage bridge tanks order', inOrder(vb, ["id: 'mesysoil'", "id: 'gesysoil'", "id: 'cylhigh'", "id: 'cyllow'"]));
const fr = read('modules/tanks/public/js/fuel-report-core.js');
ck('Tank Chief lube fields order', inOrder(fr.slice(fr.indexOf('const LUBE_FIELDS')), ["id: 'meSystem'", "id: 'dgSystem'", "id: 'cylHigh'", "id: 'cylLow'"]));
console.log(fails ? '\nFAILED' : '\nlube order: all ok'); process.exit(fails ? 1 : 0);

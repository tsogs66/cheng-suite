#!/usr/bin/env node
'use strict';
/* The sight glass down the left of the panels (the ticks of a gauge, then the fuel colours) is on the panels of every program, not
   only Tank Chief's: Voyage Chief's panels (Voyage group, ECA, e-ORB, Spares ...), the suite pages (Fleet Register, Backup, Notes,
   Performance, Converter) and the cards of the Consumption Plan carry the same plate. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let fails = 0; const ck = (l, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + l); if (!ok) fails++; };
const TANK = rd('modules/tanks/public/css/app.css');
const tankGlass = /\.card::before,\s*\n\.form-panel::before[\s\S]*?linear-gradient\(180deg, rgba\(233,228,214,\.16\) 0 30%, #f0c14a 30% 33%, #c8960a 33% 55%, #6b3a1f 55% 100%\)/.exec(TANK);
ck('Tank Chief has the glass (the pattern to copy)', !!tankGlass);
const GLASS = 'linear-gradient(180deg, rgba(233,228,214,.16) 0 30%, #f0c14a 30% 33%, #c8960a 33% 55%, #6b3a1f 55% 100%)';
const TICKS = 'repeating-linear-gradient(180deg, rgba(255,255,255,.8) 0 1px, transparent 1px 8px) 0 0 / 100% 30% no-repeat';
const V = rd('modules/voyage/www/voyage_manager.html');
ck('Voyage Chief panels carry the glass (same colours, same ticks)', /\.panel::after\{[^}]*width:11px/.test(V) && V.includes(GLASS) && V.includes(TICKS));
ck('and a bright-theme version', /html\.bright \.panel::after/.test(V));
ck('the rivets moved onto the top rail, so ::after is free', /\.panel::before\{height:15px; background:\s*radial-gradient/.test(V));
ck('panels inside a page card stay plain', /\.pg-card \.panel\{border-left-width:0 !important;\}/.test(V) && /\.pg-card \.panel::before,\.pg-card \.panel::after\{display:none\}/.test(V));
ck('the Voyage Chief index.html is the same page', V === rd('modules/voyage/www/index.html'));
const SH = rd('apps/web/css/shell.css');
const shellRule = /html\.aio-suite \.main \.panel::after \{[\s\S]*?\n\}/.exec(SH);
ck('the suite pages carry the same glass (was a different, rainbow one)', !!shellRule && shellRule[0].includes(GLASS) && shellRule[0].includes('width: 11px') && !/#7ec8ff/.test(shellRule[0]));
const CP = rd('modules/voyage/www/consumption-plan.js');
ck('the Consumption Plan cards carry the glass', /\.cp-card::before, \.cp-optcard::before, \.cp-acc::before/.test(CP) && CP.includes(GLASS));
ck('Voyage Chief and Tank Chief carry the same consumption-plan.js', CP === rd('modules/tanks/public/js/consumption-plan.js'));
console.log(fails ? 'left edge: ' + fails + ' FAILED' : 'left edge ok');
process.exit(fails ? 1 : 0);

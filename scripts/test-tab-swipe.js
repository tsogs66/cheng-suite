#!/usr/bin/env node
'use strict';
/* Swipe to change tab or step on a touch screen (tab-swipe.js): the suite shell, Voyage Chief and Tank Chief carry the same copy,
   load it, and cache it for offline; the rules that keep it out of the way are in the file. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let fails = 0; const ck = (l, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + l); if (!ok) fails++; };
const A = rd('apps/web/js/tab-swipe.js');
ck('shell, Voyage Chief and Tank Chief carry the same tab-swipe.js', A === rd('modules/voyage/www/tab-swipe.js') && A === rd('modules/tanks/public/js/tab-swipe.js'));
ck('the shell loads it', /js\/tab-swipe\.js/.test(rd('apps/web/index.html')));
ck('Voyage Chief loads it', /<script src="tab-swipe\.js"><\/script>/.test(rd('modules/voyage/www/voyage_manager.html')) && rd('modules/voyage/www/voyage_manager.html') === rd('modules/voyage/www/index.html'));
ck('Tank Chief loads it', /js\/tab-swipe\.js/.test(rd('modules/tanks/public/index.html')));
ck('both service workers and the Android asset list cache it', /tab-swipe\.js/.test(rd('modules/voyage/www/sw.js')) && /tab-swipe\.js/.test(rd('modules/tanks/public/sw.js')) && /'\.\/tab-swipe\.js'/.test(rd('modules/voyage/www/voyage_manager.html')));
ck('it needs a touch screen', /touchScreen\(\)/.test(A) && /pointer: coarse/.test(A));
ck('it keeps out of text fields, tables that scroll sideways, the map, the print preview, dialogs and the screen edge', /input, textarea, select/.test(A) && /scrollsSideways/.test(A) && /leaflet-container/.test(A) && /chengPrintPreview/.test(A) && /EDGE/.test(A));
ck('it does not take a mostly vertical swipe', /1\.6 \* Math\.abs\(dy\)/.test(A));
ck('it turns the page with a 3D rotation and respects reduced motion', /rotateY/.test(A) && /prefers-reduced-motion/.test(A));
ck('listeners are passive, so scrolling is never held back', (A.match(/passive: true/g) || []).length >= 4);
ck('the page also turns when the tab or step changes by itself (an observer on the rows of tabs and steps)', /function flipIn\(/.test(A) && /new MutationObserver\(function \(list\)/.test(A) && /ChengFlipTest|__chengFlipTest/.test(A));
ck('the swipe and the turn do not both run (busy)', /if \(!el \|\| !el\.animate \|\| busy \|\| !flipAllowed\(\)\) return;/.test(A));
ck('the page still starting is not turned', /< 4000/.test(A));
console.log(fails ? 'tab swipe: ' + fails + ' FAILED' : 'tab swipe ok');
process.exit(fails ? 1 : 0);

#!/usr/bin/env node
'use strict';
/* The loading splash goes up as soon as the page has a body, not at DOMContentLoaded (Voyage Chief is a 2 MB page: the screen stayed
   empty until all of it was read). The three programs carry the same loading-splash.js. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let fails = 0; const ck = (l, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + l); if (!ok) fails++; };
const A = rd('apps/web/js/loading-splash.js');
ck('shell, Tank Chief and Voyage Chief carry the same loading-splash.js', A === rd('modules/tanks/public/js/loading-splash.js') && A === rd('modules/voyage/www/loading-splash.js'));
ck('it starts when the body appears (MutationObserver on the document element)', /new MutationObserver\(go\)/.test(A) && /observe\(document\.documentElement, \{ childList: true \}\)/.test(A));
ck('and still at DOMContentLoaded, once, whichever comes first', /addEventListener\('DOMContentLoaded', go, \{ once: true \}\)/.test(A) && /if \(started \|\| !document\.body\) return;/.test(A));
ck('the observer is let go once it has started', /watcher\.disconnect\(\)/.test(A));
ck('Tank Chief loads the new version', /loading-splash\.js\?v=3/.test(rd('modules/tanks/public/index.html')));
console.log(fails ? 'splash early: ' + fails + ' FAILED' : 'splash early ok');
process.exit(fails ? 1 : 0);

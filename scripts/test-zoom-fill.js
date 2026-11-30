#!/usr/bin/env node
'use strict';
/* A page zoomed below 100 % must still be as tall as the window (the CSS zoom scales every px length), and the
   embedded-frame fit must allow for it. The three copies of ui-zoom.js carry the same rule. */
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) bad++; };
['apps/web/js/ui-zoom.js', 'modules/voyage/www/ui-zoom.js', 'modules/tanks/public/js/ui-zoom.js'].forEach((f) => {
  const s = read(f);
  ok(/function fill\(\)/.test(s) && /innerHeight \|\| 0\) \/ level/.test(s) && /style\.minHeight = h/.test(s), f + ' keeps the zoomed page as tall as the window');
});
ok(read('modules/voyage/www/ui-zoom.js') === read('modules/tanks/public/js/ui-zoom.js'), 'Voyage Chief and Tank Chief share one ui-zoom.js');
ok(/Math\.floor\(room \/ z\)/.test(read('apps/web/js/embed-fit.js')), 'the embedded-frame fit divides by the page zoom');
const ah = read('apps/web/js/app-height.js');
ok(/--chrome-h/.test(ah) && /getBoundingClientRect\(\)/.test(ah), 'the real header height is measured into --chrome-h');
ok(/var\(--chrome-h, var\(--topbar-h\)\) - var\(--bottom-h\)\);\s*\n\s*padding-bottom: 8px;/.test(read('apps/web/css/shell.css')), 'the Home tabs are sized from the measured header');
if (bad) process.exit(1);
console.log('zoom fill: ok');

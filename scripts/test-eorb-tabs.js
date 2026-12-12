#!/usr/bin/env node
'use strict';
/* e-ORB New Entry and Vessel Setup are three-step sequences, like Log Entry. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'modules/voyage/www/voyage_manager.html'), 'utf8');
const index = fs.readFileSync(path.join(root, 'modules/voyage/www/index.html'), 'utf8');
assert.strictEqual(html, index, 'voyage HTML copies diverged');

assert.match(html, /function setupOrbNewTabs/);
assert.match(html, /function setupOrbSetupTabs/);
assert.match(html, /Select operation/);
assert.match(html, /Fill operation/);
assert.match(html, /Preview, save & print/);
assert.match(html, /ORB vessel setup/);
assert.match(html, /Engine officers/);
assert.match(html, /function orbEntryNeedsGuard/);
assert.match(html, /function orbResolveLeave/);
assert.match(html, /data-a="discard"/);
assert.match(html, /data-a="save"/);
assert.match(html, /data-a="stay"/);
assert.match(html, /window\.chengGoTop && window\.chengGoTop\(\)/);
assert.match(html, /#orbPanelNew\[data-nstep="2"\] \[data-nstep="3"\]/);
assert.match(html, /#orbPanelSetup\[data-sstep="2"\] > \[data-sstep\]:not\(\[data-sstep="2"\]\)/);
assert.match(html, /id="btnOrbSaveSetup"/);
assert.match(html, /id="btnOrbSaveEntry"/);
assert.match(html, /id="orbPreview"/);
assert.match(html, /data-orb-save-setup|dataset\.orbSaveSetup/);
assert.match(html, /if \(window\.setOrbNewStep\) window\.setOrbNewStep\(2\)/);
assert.match(html, /pageName !== 'orb' && window\.orbEntryNeedsGuard/);
assert.match(html, /name !== 'new' && window\.orbEntryNeedsGuard/);

console.log('eorb tabs: ok');

#!/usr/bin/env node
'use strict';
/* The server installer, its docs and the About page's update check must point at tsogs66/cheng-suite (the repo that carries
   ChEng AIO), not at the old tsogs66/Cheng-Pro, and an install made from the old repo is switched over on the next run
   without touching data/. Run: node scripts/test-installer-repo.js */
const fs = require('fs'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let fails = 0; const ck = (n, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + n); if (!ok) fails++; };
const inst = read('deploy/proxmox-install.sh');
ck('installer clones cheng-suite by default', /REPO_URL="\$\{REPO_URL:-https:\/\/github\.com\/tsogs66\/cheng-suite\.git\}"/.test(inst));
ck('installer re-runs itself from cheng-suite', /INSTALL_URL="\$\{INSTALL_URL:-https:\/\/raw\.githubusercontent\.com\/tsogs66\/cheng-suite\//.test(inst));
const upd = inst.slice(inst.indexOf('if [[ -d "$APP_DIR/.git" ]]'), inst.indexOf('mkdir -p "$APP_DIR/data"'));
ck('an existing clone is switched to REPO_URL before it is fetched', upd.indexOf('remote set-url origin "$REPO_URL"') > 0 && upd.indexOf('remote set-url origin "$REPO_URL"') < upd.indexOf('fetch origin'));
ck('the update still keeps data/ and the env file', /clean -fd -e data -e 'data\/\*\*'/.test(upd) && !/rm -rf "\$APP_DIR\/data/.test(upd));
ck('README install command uses cheng-suite', /raw\.githubusercontent\.com\/tsogs66\/cheng-suite\/main\/deploy\/proxmox-install\.sh/.test(read('README.md')) && !/tsogs66\/Cheng-Pro/.test(read('README.md')));
ck('diagnose.sh uses cheng-suite', !/Cheng-Pro\/main/.test(read('deploy/diagnose.sh')));
ck('the About page checks cheng-suite releases', /repos\/tsogs66\/cheng-suite\/releases\/latest/.test(read('apps/web/js/modules/about.js')) && !/tsogs66\/Cheng-Pro/.test(read('apps/web/js/modules/about.js')));
console.log(fails ? 'installer repo: ' + fails + ' FAILED' : 'installer repo: ok');
process.exit(fails ? 1 : 0);

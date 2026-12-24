#!/usr/bin/env node
'use strict';
/* Drydocking: vessel-scoped records, summary counters, filters, backup merge, print HTML, and shell wiring.
   Run: node scripts/test-drydock.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const D = require('../apps/web/js/drydock-logic.js');
const extra = require('../apps/web/js/backup-extra.js');
const Lan = require('../apps/web/js/lan-compare.js');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let n = 0;
const ok = (name, cond) => { n += 1; assert.ok(cond, name); };

function memoryStorage(seed) {
  const data = Object.assign({}, seed || {});
  return {
    get length() { return Object.keys(data).length; },
    key(i) { return Object.keys(data)[i] || null; },
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
  };
}

const storage = memoryStorage();
const a = D.emptyProject('ship-a');
a.meta.dockyard = 'Keppel';
a.meta.dockingType = 'Special Survey';
a.jobs.push(D.normalizeJob({ id: 'j1', specNo: 'H-1', category: 'Hull & Painting', title: 'Boot top', status: 'Planned', estCost: 1200, actualCost: 0, updatedAt: '2026-12-01T00:00:00Z' }));
a.jobs.push(D.normalizeJob({ id: 'j2', specNo: 'S-2', category: 'Sea Chests & Valves', title: 'High sea chest', status: 'Waiting Spares', estCost: 800, actualCost: 150, updatedAt: '2026-12-02T00:00:00Z' }));
a.jobs.push(D.normalizeJob({ id: 'j3', specNo: 'T-3', category: 'Tailshaft / Propeller / Rudder', title: 'Weardown', status: 'Completed', estCost: 400, actualCost: 420, updatedAt: '2026-12-03T00:00:00Z' }));
a.checklist[0].done = true;
a.records.push(D.normalizeRecord({ id: 'r1', kind: 'pintle', location: 'Lower pintle', radial: '0.8', axial: '1.2', updatedAt: '2026-12-03T00:00:00Z' }));
D.saveProject(storage, a);

const b = D.emptyProject('ship-b');
b.meta.dockyard = 'Other yard';
b.jobs.push(D.normalizeJob({ id: 'jb', title: 'Other ship job', status: 'In Progress', estCost: 10 }));
D.saveProject(storage, b);

ok('vessel A keeps its dockyard', D.getProject(storage, 'ship-a').meta.dockyard === 'Keppel');
ok('vessel B keeps its own dockyard', D.getProject(storage, 'ship-b').meta.dockyard === 'Other yard');
ok('switching vessel does not show the other ship jobs', D.getProject(storage, 'ship-a').jobs.every((j) => j.id !== 'jb'));
ok('an unknown vessel starts empty of jobs', D.getProject(storage, 'ship-c').jobs.length === 0);
ok('a new project seeds the default checklist', D.getProject(storage, 'ship-c').checklist.length === D.DEFAULT_CHECKLIST.length);

const sum = D.summary(D.getProject(storage, 'ship-a'));
ok('summary counts jobs by status', sum.counts.total === 3 && sum.counts.planned === 1 && sum.counts.waitingSpares === 1 && sum.counts.completed === 1);
ok('summary adds estimated and actual cost', sum.estBudget === 2400 && sum.actualBudget === 570);
ok('checklist readiness counts ticked items', sum.ready === 1 && sum.readyTotal === D.DEFAULT_CHECKLIST.length);

const filtered = D.filterJobs(D.getProject(storage, 'ship-a').jobs, { search: 'sea chest', category: 'Sea Chests & Valves', status: 'Waiting Spares' });
ok('search and filters keep the matching job', filtered.length === 1 && filtered[0].id === 'j2');
ok('a filter that matches nothing is empty', D.filterJobs(D.getProject(storage, 'ship-a').jobs, { status: 'Deferred' }).length === 0);

const html = D.printHtml(D.getProject(storage, 'ship-a'), { name: 'MV TEST', imo: '1234567', chiefEngineer: 'Chief' });
ok('print report names the ship and the dockyard', /MV TEST/.test(html) && /Keppel/.test(html) && /Boot top/.test(html) && /Lower pintle/.test(html));
ok('print report is A4 portrait', /A4 portrait/.test(html));

const local = D.collectAll(storage);
const incoming = { vessels: { 'ship-a': D.normalizeProject({ vesselId: 'ship-a', updatedAt: '2099-12-10T00:00:00Z', meta: { dockyard: 'Sembawang' }, jobs: [{ id: 'j1', title: 'Boot top repaired', updatedAt: '2099-12-10T00:00:00Z' }, { id: 'j9', title: 'New job', updatedAt: '2099-12-10T00:00:00Z' }], checklist: a.checklist, records: a.records }, 'ship-a') } };
D.applyAll(storage, incoming, true);
const merged = D.getProject(storage, 'ship-a');
ok('merge keeps the newer job title', merged.jobs.find((j) => j.id === 'j1').title === 'Boot top repaired');
ok('merge keeps a job that exists on only one side', merged.jobs.some((j) => j.id === 'j2') && merged.jobs.some((j) => j.id === 'j9'));
ok('merge leaves the other vessel alone', D.getProject(storage, 'ship-b').meta.dockyard === 'Other yard');
ok('merge takes the newer dockyard', merged.meta.dockyard === 'Sembawang');

const store2 = memoryStorage();
D.saveProject(store2, D.getProject(storage, 'ship-b'));
D.applyAll(store2, local, false);
ok('restore replaces the store with the file', D.getProject(store2, 'ship-a').jobs.length >= 3 && D.getProject(store2, 'ship-b').meta.dockyard === 'Other yard');

const companionStore = memoryStorage({ 'chengAioDrydock:v1': storage.getItem(D.STORE_KEY) });
const companion = extra.collectCompanion(companionStore);
ok('suite companion carries drydocking', companion.drydock && companion.drydock.vessels['ship-a']);
const blank = memoryStorage();
extra.applyCompanion(blank, companion, false);
ok('restore of the companion writes drydocking back', JSON.parse(blank.getItem('chengAioDrydock:v1')).vessels['ship-b'].meta.dockyard === 'Other yard');

const stampA = D.lanStamp(D.collectAll(storage));
const stampSame = D.lanStamp(D.collectAll(storage));
ok('LAN stamp is stable for the same store', stampA.count === stampSame.count && stampA.stamp === stampSame.stamp);
const cmp = Lan.compareDrydock({ stamp: { count: 4, stamp: '2026-12-01', vessels: 1 } }, { stamp: { count: 6, stamp: '2026-12-11', vessels: 2 } });
ok('LAN compare lists drydocking when the copies differ', cmp.rows.length === 1 && cmp.rows[0].suggest === 'pull');
ok('LAN compare stays quiet when the copies match', Lan.compareDrydock({ stamp: stampA }, { stamp: stampSame }).rows.length === 0);

const page = read('apps/web/js/modules/drydock.js');
const htmlPage = read('apps/web/index.html');
ok('the shell registers the Drydocking module', /ChengProModules\.drydock/.test(page));
ok('the page uses the four working tabs', /Overview & Schedule/.test(page) && /Repair Spec \/ Jobs/.test(page) && /Readiness Checklist/.test(page) && /Clearances & Measurements/.test(page));
ok('print uses the suite print preview', /ChengAioPrint\.printHtmlDocument/.test(page));
ok('delete and reset ask in the page dialog', /askConfirm\(/.test(page) && !/(^|[^.\w$])confirm\s*\(/.test(page.replace(/askConfirm/g, '')));
ok('index loads drydock logic before the page', htmlPage.indexOf('/js/drydock-logic.js') < htmlPage.indexOf('/js/modules/drydock.js'));
ok('sidebar and More both list Drydocking', (htmlPage.match(/data-module="drydock"/g) || []).length >= 2);
ok('menu group includes drydock', /'drydock'/.test(read('apps/web/js/menu-groups.js')));
ok('menu search knows drydock', /'drydock':/.test(read('apps/web/js/menu-search.js')));
ok('backup companion collects drydocking', /chengAioDrydock:v1/.test(read('apps/web/js/backup-extra.js')));
ok('LAN compare can ask for drydocking', /shell-drydock/.test(read('apps/web/js/lan-compare.js')));
ok('Backup page hands drydocking to LAN compare', /shell: drydockLan/.test(read('apps/web/js/modules/backup.js')));
ok('license keeps Drydocking available', /moduleId === 'drydock'/.test(read('apps/web/js/license.js')));

console.log('drydock: ' + n + ' checks passed');

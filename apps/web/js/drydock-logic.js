/* Drydocking records for the active ship: spec jobs, readiness, clearances.
   Plain data in, plain data out. The page and the backup/LAN paths call these. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChengDrydock = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const STORE_KEY = 'chengAioDrydock:v1';
  const DOCKING_TYPES = ['Special Survey', 'Intermediate', 'Emergency', 'Repair'];
  const CATEGORIES = [
    'Hull & Painting', 'Sea Chests & Valves', 'Tailshaft / Propeller / Rudder',
    'Main Engine', 'Auxiliary Engines', 'Boilers & Piping', 'Tanks & Cleaning',
    'Electrical & Automation', 'Class / Statutory Survey', 'Other',
  ];
  const RESPONSIBILITIES = ['Yard', "Ship's Crew", 'Maker', 'Class'];
  const PRIORITIES = ['Critical', 'High', 'Normal'];
  const STATUSES = ['Planned', 'In Progress', 'Waiting Spares', 'Class Inspected', 'Completed', 'Deferred'];
  const RECORD_KINDS = [
    ['pintle', 'Rudder pintle & neck bush'],
    ['weardown', 'Tailshaft weardown'],
    ['seal', 'Propeller & stern tube seal'],
    ['valve', 'Sea valve overhaul'],
    ['anode', 'Zinc / aluminium anode'],
  ];
  const DEFAULT_CHECKLIST = [
    { id: 'dd-ck-gasfree', text: 'Fuel, sludge and bilge tanks gas-free and cleaned as required' },
    { id: 'dd-ck-trim', text: 'Docking trim and ballast condition agreed with the yard' },
    { id: 'dd-ck-valves', text: 'Sea valves and anode inventory listed for the dock' },
    { id: 'dd-ck-shore', text: 'Shore power and cooling-water hook-up arranged' },
    { id: 'dd-ck-fire', text: 'Fire watch and hot-work permits ready' },
    { id: 'dd-ck-spares', text: 'Critical spares onboard or ordered' },
    { id: 'dd-ck-plans', text: 'Docking plan and plug plan ready' },
    { id: 'dd-ck-class', text: 'Class surveyor and superintendent notified of the docking dates' },
    { id: 'dd-ck-shaft', text: 'Shaft locking, turning gear and stern-tube arrangements confirmed' },
    { id: 'dd-ck-pollution', text: 'SOPEP / pollution readiness and drip trays in place for the dock' },
  ];

  function nowIso() { return new Date().toISOString(); }
  function uid(prefix) {
    return (prefix || 'dd') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function str(v) { return String(v == null ? '' : v).trim(); }
  function num(v) {
    if (v == null || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  function money(v) {
    const n = num(v);
    return n == null ? 0 : Math.round(n * 100) / 100;
  }
  function pick(list, value, fallback) {
    const s = str(value);
    return list.indexOf(s) >= 0 ? s : fallback;
  }

  function emptyMeta() {
    return {
      dockyard: '', location: '', dockingType: 'Special Survey',
      plannedArrival: '', plannedOnBlocks: '', plannedRefloat: '', plannedDeparture: '',
      actualArrival: '', actualOnBlocks: '', actualRefloat: '', actualDeparture: '',
      superintendent: '', superintendentPhone: '',
      classSurveyor: '', classSurveyorPhone: '',
      remarks: '',
    };
  }

  function seedChecklist() {
    const stamp = nowIso();
    return DEFAULT_CHECKLIST.map((row) => ({
      id: row.id, text: row.text, done: false, notes: '', custom: false, updatedAt: stamp,
    }));
  }

  function emptyProject(vesselId) {
    return {
      vesselId: str(vesselId),
      updatedAt: nowIso(),
      meta: emptyMeta(),
      jobs: [],
      checklist: seedChecklist(),
      records: [],
    };
  }

  function normalizeMeta(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const meta = emptyMeta();
    Object.keys(meta).forEach((k) => { if (src[k] != null) meta[k] = str(src[k]); });
    meta.dockingType = pick(DOCKING_TYPES, meta.dockingType, 'Special Survey');
    return meta;
  }

  function normalizeJob(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      id: str(src.id) || uid('job'),
      specNo: str(src.specNo),
      category: pick(CATEGORIES, src.category, 'Other'),
      title: str(src.title),
      responsibility: pick(RESPONSIBILITIES, src.responsibility, 'Yard'),
      priority: pick(PRIORITIES, src.priority, 'Normal'),
      status: pick(STATUSES, src.status, 'Planned'),
      estCost: money(src.estCost),
      actualCost: money(src.actualCost),
      remarks: str(src.remarks),
      updatedAt: str(src.updatedAt) || nowIso(),
    };
  }

  function normalizeCheck(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      id: str(src.id) || uid('ck'),
      text: str(src.text),
      done: !!src.done,
      notes: str(src.notes),
      custom: !!src.custom,
      updatedAt: str(src.updatedAt) || nowIso(),
    };
  }

  function normalizeRecord(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const kind = RECORD_KINDS.some((k) => k[0] === src.kind) ? src.kind : 'pintle';
    return {
      id: str(src.id) || uid('rec'),
      kind: kind,
      location: str(src.location),
      radial: src.radial == null || src.radial === '' ? '' : String(src.radial),
      axial: src.axial == null || src.axial === '' ? '' : String(src.axial),
      before: src.before == null || src.before === '' ? '' : String(src.before),
      after: src.after == null || src.after === '' ? '' : String(src.after),
      notes: str(src.notes),
      valve: str(src.valve),
      work: str(src.work),
      material: pick(['Zinc', 'Aluminium'], src.material, 'Zinc'),
      count: src.count == null || src.count === '' ? '' : String(src.count),
      remarks: str(src.remarks),
      updatedAt: str(src.updatedAt) || nowIso(),
    };
  }

  function normalizeProject(raw, vesselId) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const id = str(vesselId || src.vesselId);
    const checklist = Array.isArray(src.checklist) ? src.checklist.map(normalizeCheck).filter((r) => r.text) : [];
    return {
      vesselId: id,
      updatedAt: str(src.updatedAt) || nowIso(),
      meta: normalizeMeta(src.meta),
      jobs: Array.isArray(src.jobs) ? src.jobs.map(normalizeJob) : [],
      checklist: checklist.length ? checklist : seedChecklist(),
      records: Array.isArray(src.records) ? src.records.map(normalizeRecord) : [],
    };
  }

  function readStore(storage) {
    try {
      const raw = storage && storage.getItem ? storage.getItem(STORE_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && parsed.vessels && typeof parsed.vessels === 'object') return parsed;
    } catch (e) { /* broken store */ }
    return { vessels: {} };
  }

  function writeStore(storage, store) {
    if (!storage || !storage.setItem) return store;
    storage.setItem(STORE_KEY, JSON.stringify(store && store.vessels ? store : { vessels: {} }));
    return store;
  }

  function getProject(storage, vesselId) {
    const id = str(vesselId);
    if (!id) return emptyProject('');
    const store = readStore(storage);
    const row = store.vessels[id];
    return row ? normalizeProject(row, id) : emptyProject(id);
  }

  function saveProject(storage, project) {
    const next = normalizeProject(project, project && project.vesselId);
    next.updatedAt = nowIso();
    const store = readStore(storage);
    if (next.vesselId) store.vessels[next.vesselId] = next;
    writeStore(storage, store);
    return next;
  }

  function stampOf(row) {
    return str(row && (row.updatedAt || row.createdAt));
  }

  function mergeById(local, incoming) {
    const byId = new Map();
    (local || []).forEach((row) => { if (row && row.id) byId.set(String(row.id), row); });
    (incoming || []).forEach((row) => {
      if (!row || !row.id) return;
      const id = String(row.id);
      const prev = byId.get(id);
      if (!prev || stampOf(row) >= stampOf(prev)) byId.set(id, row);
    });
    return [...byId.values()];
  }

  function mergeProject(local, incoming) {
    if (!incoming) return local ? normalizeProject(local, local.vesselId) : null;
    if (!local) return normalizeProject(incoming, incoming.vesselId);
    const a = normalizeProject(local, local.vesselId || incoming.vesselId);
    const b = normalizeProject(incoming, incoming.vesselId || local.vesselId);
    const newer = stampOf(b) >= stampOf(a) ? b : a;
    const older = newer === b ? a : b;
    return {
      vesselId: a.vesselId || b.vesselId,
      updatedAt: stampOf(newer) || nowIso(),
      meta: stampOf(b) >= stampOf(a) ? b.meta : a.meta,
      jobs: mergeById(older.jobs, newer.jobs).map(normalizeJob),
      checklist: mergeById(older.checklist, newer.checklist).map(normalizeCheck),
      records: mergeById(older.records, newer.records).map(normalizeRecord),
    };
  }

  function collectAll(storage) {
    const store = readStore(storage);
    const vessels = {};
    Object.keys(store.vessels || {}).forEach((id) => {
      vessels[id] = normalizeProject(store.vessels[id], id);
    });
    return { vessels: vessels };
  }

  function applyAll(storage, payload, merge) {
    const incoming = payload && payload.vessels && typeof payload.vessels === 'object' ? payload.vessels : {};
    const current = collectAll(storage);
    const next = { vessels: merge ? Object.assign({}, current.vessels) : {} };
    Object.keys(incoming).forEach((id) => {
      const row = normalizeProject(incoming[id], id);
      next.vessels[id] = merge && current.vessels[id] ? mergeProject(current.vessels[id], row) : row;
    });
    if (merge) {
      Object.keys(current.vessels).forEach((id) => {
        if (!next.vessels[id]) next.vessels[id] = current.vessels[id];
      });
    }
    writeStore(storage, next);
    return next;
  }

  function summary(project) {
    const p = normalizeProject(project, project && project.vesselId);
    const counts = { total: p.jobs.length, planned: 0, inProgress: 0, waitingSpares: 0, classInspected: 0, completed: 0, deferred: 0 };
    let est = 0, actual = 0;
    p.jobs.forEach((job) => {
      est += money(job.estCost);
      actual += money(job.actualCost);
      if (job.status === 'Planned') counts.planned += 1;
      else if (job.status === 'In Progress') counts.inProgress += 1;
      else if (job.status === 'Waiting Spares') counts.waitingSpares += 1;
      else if (job.status === 'Class Inspected') counts.classInspected += 1;
      else if (job.status === 'Completed') counts.completed += 1;
      else if (job.status === 'Deferred') counts.deferred += 1;
    });
    const ready = p.checklist.filter((c) => c.done).length;
    const readyTotal = p.checklist.length;
    return {
      counts: counts,
      estBudget: Math.round(est * 100) / 100,
      actualBudget: Math.round(actual * 100) / 100,
      ready: ready,
      readyTotal: readyTotal,
      readyPct: readyTotal ? Math.round(ready / readyTotal * 100) : 0,
    };
  }

  function filterJobs(jobs, query) {
    const q = query || {};
    const text = str(q.search).toLowerCase();
    return (jobs || []).filter((job) => {
      if (q.category && job.category !== q.category) return false;
      if (q.status && job.status !== q.status) return false;
      if (!text) return true;
      const hay = [job.specNo, job.title, job.category, job.responsibility, job.priority, job.status, job.remarks].join(' ').toLowerCase();
      return hay.indexOf(text) >= 0;
    });
  }

  function lanStamp(store) {
    const vessels = (store && store.vessels) || {};
    let count = 0, stamp = '';
    Object.keys(vessels).forEach((id) => {
      const p = vessels[id] || {};
      count += 1 + (Array.isArray(p.jobs) ? p.jobs.length : 0) + (Array.isArray(p.records) ? p.records.length : 0);
      const s = str(p.updatedAt);
      if (s > stamp) stamp = s;
    });
    return { count: count, stamp: stamp, vessels: Object.keys(vessels).length };
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function moneyText(v) {
    const n = money(v);
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function printHtml(project, vessel) {
    const p = normalizeProject(project, project && project.vesselId);
    const sum = summary(p);
    const ship = vessel || {};
    const meta = p.meta;
    const jobs = p.jobs.slice().sort((a, b) => String(a.specNo).localeCompare(String(b.specNo), undefined, { numeric: true }));
    const recLabel = (kind) => (RECORD_KINDS.find((k) => k[0] === kind) || [kind, kind])[1];
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Drydocking Specification &amp; Readiness Report</title>' +
      '<style>@page{size:A4 portrait;margin:12mm}body{font:11pt/1.35 "Segoe UI",sans-serif;color:#111}' +
      'h1{font-size:16pt;margin:0 0 4px}h2{font-size:12pt;margin:14px 0 6px;border-bottom:1px solid #999}' +
      'table{width:100%;border-collapse:collapse;margin:0 0 8px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}' +
      'th{background:#eee;font-size:9pt}.muted{color:#444;font-size:9pt}.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px}' +
      '.k{color:#444}</style></head><body>' +
      '<h1>Drydocking Specification &amp; Readiness Report</h1>' +
      '<p class="muted">' + esc(ship.name || 'Vessel') + (ship.imo ? ' · IMO ' + esc(ship.imo) : '') +
      (ship.chiefEngineer ? ' · Chief Engineer ' + esc(ship.chiefEngineer) : '') + '</p>' +
      '<h2>Docking particulars</h2><div class="grid">' +
      '<div><span class="k">Dockyard</span> ' + esc(meta.dockyard || '—') + '</div>' +
      '<div><span class="k">Location</span> ' + esc(meta.location || '—') + '</div>' +
      '<div><span class="k">Docking type</span> ' + esc(meta.dockingType) + '</div>' +
      '<div><span class="k">Superintendent</span> ' + esc(meta.superintendent || '—') + (meta.superintendentPhone ? ' · ' + esc(meta.superintendentPhone) : '') + '</div>' +
      '<div><span class="k">Class surveyor</span> ' + esc(meta.classSurveyor || '—') + (meta.classSurveyorPhone ? ' · ' + esc(meta.classSurveyorPhone) : '') + '</div>' +
      '<div><span class="k">Planned</span> Arr ' + esc(meta.plannedArrival || '—') + ' · Blocks ' + esc(meta.plannedOnBlocks || '—') +
      ' · Refloat ' + esc(meta.plannedRefloat || '—') + ' · Dep ' + esc(meta.plannedDeparture || '—') + '</div>' +
      '<div><span class="k">Actual</span> Arr ' + esc(meta.actualArrival || '—') + ' · Blocks ' + esc(meta.actualOnBlocks || '—') +
      ' · Refloat ' + esc(meta.actualRefloat || '—') + ' · Dep ' + esc(meta.actualDeparture || '—') + '</div>' +
      '</div>' + (meta.remarks ? '<p>' + esc(meta.remarks) + '</p>' : '') +
      '<h2>Summary</h2><p>Spec jobs ' + sum.counts.total +
      ' · Planned ' + sum.counts.planned + ' · In progress ' + sum.counts.inProgress +
      ' · Waiting spares ' + sum.counts.waitingSpares + ' · Class inspected ' + sum.counts.classInspected +
      ' · Completed ' + sum.counts.completed + ' · Deferred ' + sum.counts.deferred +
      '<br>Checklist ' + sum.ready + ' / ' + sum.readyTotal + ' (' + sum.readyPct + '%)' +
      ' · Estimated ' + moneyText(sum.estBudget) + ' · Actual ' + moneyText(sum.actualBudget) + '</p>' +
      '<h2>Repair specification</h2><table><thead><tr><th>No.</th><th>Category</th><th>Job</th><th>By</th><th>Pri</th><th>Status</th><th>Est.</th><th>Actual</th></tr></thead><tbody>' +
      (jobs.length ? jobs.map((j) => '<tr><td>' + esc(j.specNo) + '</td><td>' + esc(j.category) + '</td><td>' + esc(j.title) +
        (j.remarks ? '<div class="muted">' + esc(j.remarks) + '</div>' : '') + '</td><td>' + esc(j.responsibility) +
        '</td><td>' + esc(j.priority) + '</td><td>' + esc(j.status) + '</td><td>' + moneyText(j.estCost) +
        '</td><td>' + moneyText(j.actualCost) + '</td></tr>').join('') : '<tr><td colspan="8">No specification jobs entered.</td></tr>') +
      '</tbody></table>' +
      '<h2>Readiness checklist</h2><table><thead><tr><th>Item</th><th>Ready</th><th>Notes</th></tr></thead><tbody>' +
      p.checklist.map((c) => '<tr><td>' + esc(c.text) + '</td><td>' + (c.done ? 'Yes' : 'No') + '</td><td>' + esc(c.notes) + '</td></tr>').join('') +
      '</tbody></table>' +
      '<h2>Clearances and measurements</h2><table><thead><tr><th>Record</th><th>Detail</th><th>Figures</th><th>Remarks</th></tr></thead><tbody>' +
      (p.records.length ? p.records.map((r) => {
        let detail = r.location || r.valve || r.material || '';
        let figures = '';
        if (r.kind === 'pintle') figures = 'Radial ' + (r.radial || '—') + ' · Axial ' + (r.axial || '—');
        else if (r.kind === 'weardown') figures = 'Before ' + (r.before || '—') + ' · After ' + (r.after || '—');
        else if (r.kind === 'anode') figures = (r.material || '') + ' × ' + (r.count || '—');
        else figures = r.work || r.notes || '';
        return '<tr><td>' + esc(recLabel(r.kind)) + '</td><td>' + esc(detail) + '</td><td>' + esc(figures) + '</td><td>' + esc(r.remarks || r.notes) + '</td></tr>';
      }).join('') : '<tr><td colspan="4">No clearance or measurement records entered.</td></tr>') +
      '</tbody></table></body></html>';
  }

  return {
    STORE_KEY, DOCKING_TYPES, CATEGORIES, RESPONSIBILITIES, PRIORITIES, STATUSES, RECORD_KINDS, DEFAULT_CHECKLIST,
    emptyMeta, emptyProject, seedChecklist, normalizeProject, normalizeJob, normalizeCheck, normalizeRecord,
    readStore, writeStore, getProject, saveProject, collectAll, applyAll, mergeProject, mergeById,
    summary, filterJobs, lanStamp, printHtml, uid, money,
  };
});

/* Drydocking: specification, readiness and Class measurements for the active ship. */
window.ChengProModules = window.ChengProModules || {};

(function () {
  const D = window.ChengDrydock;
  const TAB_KEY = 'chengDrydockTab';

  function vessel() {
    try {
      return (window.ChengPro && ChengPro.vessel && ChengPro.vessel.getActive && ChengPro.vessel.getActive()) || null;
    } catch (e) { return null; }
  }
  function vesselId() {
    const v = vessel();
    return v && v.id ? String(v.id) : '';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(m) {
    try { if (window.ChengPro && ChengPro.toast) ChengPro.toast(m); } catch (e) { /* ignore */ }
  }
  function storage() { return window.localStorage; }
  function project() { return D.getProject(storage(), vesselId()); }
  function save(p) { return D.saveProject(storage(), p); }

  function options(list, current) {
    return list.map((v) => '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>').join('');
  }
  function field(id, label, value, type) {
    return '<label class="dd-f"><span>' + esc(label) + '</span><input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value || '') + '"></label>';
  }
  function selectField(id, label, list, current) {
    return '<label class="dd-f"><span>' + esc(label) + '</span><select id="' + id + '">' + options(list, current) + '</select></label>';
  }

  function currentTab() {
    try {
      const t = localStorage.getItem(TAB_KEY);
      if (t === 'jobs' || t === 'checklist' || t === 'records' || t === 'overview') return t;
    } catch (e) { /* ignore */ }
    return 'overview';
  }
  function setTab(tab) {
    try { localStorage.setItem(TAB_KEY, tab); } catch (e) { /* ignore */ }
  }

  function countersHtml(sum) {
    const c = sum.counts;
    const cells = [
      ['Spec jobs', c.total], ['Planned', c.planned], ['In progress', c.inProgress],
      ['Waiting spares', c.waitingSpares], ['Class inspected', c.classInspected],
      ['Completed', c.completed], ['Deferred', c.deferred],
      ['Checklist', sum.ready + ' / ' + sum.readyTotal],
      ['Est. budget', D.money(sum.estBudget).toFixed(2)],
      ['Actual budget', D.money(sum.actualBudget).toFixed(2)],
    ];
    return '<div class="dd-counters">' + cells.map((x) =>
      '<div class="dd-count"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
  }

  function overviewHtml(p) {
    const m = p.meta;
    return countersHtml(D.summary(p)) +
      '<h3>Docking particulars</h3>' +
      '<form class="dd-form" id="ddMetaForm">' +
        field('ddDockyard', 'Dockyard', m.dockyard) +
        field('ddLocation', 'Location', m.location) +
        selectField('ddType', 'Docking type', D.DOCKING_TYPES, m.dockingType) +
        field('ddPlanArr', 'Planned arrival', m.plannedArrival, 'date') +
        field('ddPlanBlocks', 'Planned on blocks', m.plannedOnBlocks, 'date') +
        field('ddPlanRefloat', 'Planned refloat', m.plannedRefloat, 'date') +
        field('ddPlanDep', 'Planned departure', m.plannedDeparture, 'date') +
        field('ddActArr', 'Actual arrival', m.actualArrival, 'date') +
        field('ddActBlocks', 'Actual on blocks', m.actualOnBlocks, 'date') +
        field('ddActRefloat', 'Actual refloat', m.actualRefloat, 'date') +
        field('ddActDep', 'Actual departure', m.actualDeparture, 'date') +
        field('ddSupt', 'Superintendent', m.superintendent) +
        field('ddSuptPhone', 'Superintendent phone', m.superintendentPhone) +
        field('ddClass', 'Class surveyor', m.classSurveyor) +
        field('ddClassPhone', 'Class surveyor phone', m.classSurveyorPhone) +
        '<label class="dd-f span2"><span>Remarks</span><textarea id="ddRemarks">' + esc(m.remarks) + '</textarea></label>' +
        '<div class="form-actions span2"><button type="submit" class="btn primary" id="ddSaveMeta">Save docking particulars</button></div>' +
      '</form>';
  }

  function jobFormHtml(job) {
    const j = job || D.normalizeJob({});
    return '<form class="dd-form" id="ddJobForm">' +
      field('ddSpecNo', 'Spec / job number', j.specNo) +
      selectField('ddCat', 'Category', D.CATEGORIES, j.category) +
      selectField('ddResp', 'Responsibility', D.RESPONSIBILITIES, j.responsibility) +
      selectField('ddPri', 'Priority', D.PRIORITIES, j.priority) +
      selectField('ddStat', 'Status', D.STATUSES, j.status) +
      field('ddEst', 'Estimated cost', j.estCost, 'number') +
      field('ddAct', 'Actual cost', j.actualCost, 'number') +
      '<label class="dd-f span2"><span>Title / description</span><textarea id="ddTitle">' + esc(j.title) + '</textarea></label>' +
      '<label class="dd-f span2"><span>Class / work remarks</span><textarea id="ddJobRemarks">' + esc(j.remarks) + '</textarea></label>' +
      '<div class="form-actions span2"><button type="submit" class="btn primary" id="ddSaveJob">' + (job ? 'Save job' : 'Add job') + '</button>' +
      '<button type="button" class="btn" id="ddCancelJob">Cancel</button></div></form>';
  }

  function jobsHtml(p, host) {
    const q = {
      search: host.dataset.search || '',
      category: host.dataset.category || '',
      status: host.dataset.status || '',
    };
    const rows = D.filterJobs(p.jobs, q);
    const editing = host.dataset.editJob ? p.jobs.find((j) => j.id === host.dataset.editJob) : null;
    const showForm = host.dataset.jobForm === '1' || !!editing;
    return '<div class="dd-toolbar">' +
        '<label class="dd-f"><span>Search</span><input id="ddSearch" type="search" value="' + esc(q.search) + '" placeholder="Spec, title, remarks"></label>' +
        '<label class="dd-f"><span>Category</span><select id="ddFilterCat"><option value="">All categories</option>' + options(D.CATEGORIES, q.category) + '</select></label>' +
        '<label class="dd-f"><span>Status</span><select id="ddFilterStat"><option value="">All statuses</option>' + options(D.STATUSES, q.status) + '</select></label>' +
        '<button type="button" class="btn primary" id="ddAddJob">Add job</button>' +
      '</div>' +
      (showForm ? jobFormHtml(editing) : '') +
      (rows.length ? '<div class="table-scroll"><table class="dd-table"><thead><tr><th>No.</th><th>Job</th><th>Status</th><th>Cost</th><th></th></tr></thead><tbody>' +
        rows.map((j) => '<tr>' +
          '<td data-label="No.">' + esc(j.specNo || '—') + '</td>' +
          '<td data-label="Job"><strong>' + esc(j.title || 'Untitled job') + '</strong><div class="dd-meta">' +
            esc(j.category) + ' · ' + esc(j.responsibility) + ' · ' + esc(j.priority) +
            (j.remarks ? '<br>' + esc(j.remarks) : '') + '</div></td>' +
          '<td data-label="Status"><select data-dd-status="' + esc(j.id) + '">' + options(D.STATUSES, j.status) + '</select></td>' +
          '<td class="dd-num" data-label="Cost">' + D.money(j.estCost).toFixed(2) + ' / ' + D.money(j.actualCost).toFixed(2) + '</td>' +
          '<td data-label=""><div class="dd-actions"><button type="button" class="btn" data-dd-edit="' + esc(j.id) + '">Edit</button>' +
            '<button type="button" class="btn danger" data-dd-del="' + esc(j.id) + '">Delete</button></div></td>' +
        '</tr>').join('') + '</tbody></table></div>'
        : '<p class="dd-empty">No repair jobs match this filter.</p>');
  }

  function checklistHtml(p) {
    return '<div class="dd-toolbar">' +
        '<button type="button" class="btn" id="ddResetChecklist">Reset default checklist</button>' +
      '</div>' +
      '<form class="dd-form" id="ddCheckForm">' +
        '<label class="dd-f span2"><span>Custom item for this ship</span><input id="ddCheckText" type="text" maxlength="240" placeholder="Vessel-specific readiness item"></label>' +
        '<div class="form-actions span2"><button type="submit" class="btn primary" id="ddAddCheck">Add checklist item</button></div>' +
      '</form>' +
      p.checklist.map((c) => '<article class="dd-check">' +
        '<input type="checkbox" data-dd-done="' + esc(c.id) + '"' + (c.done ? ' checked' : '') + ' aria-label="Ready">' +
        '<div><strong>' + esc(c.text) + '</strong>' +
          '<label class="dd-f"><span>Notes</span><input type="text" data-dd-note="' + esc(c.id) + '" value="' + esc(c.notes) + '"></label>' +
          (c.custom ? '<div class="dd-actions"><button type="button" class="btn danger" data-dd-check-del="' + esc(c.id) + '">Delete</button></div>' : '') +
        '</div></article>').join('');
  }

  function recordFormHtml(rec) {
    const r = rec || D.normalizeRecord({ kind: 'pintle' });
    const kinds = D.RECORD_KINDS.map((k) => '<option value="' + k[0] + '"' + (k[0] === r.kind ? ' selected' : '') + '>' + esc(k[1]) + '</option>').join('');
    return '<form class="dd-form" id="ddRecForm">' +
      '<label class="dd-f"><span>Record type</span><select id="ddRecKind">' + kinds + '</select></label>' +
      field('ddRecLoc', 'Location / item', r.location) +
      field('ddRecRadial', 'Pintle radial clearance (mm)', r.radial) +
      field('ddRecAxial', 'Pintle axial clearance (mm)', r.axial) +
      field('ddRecBefore', 'Weardown before (mm)', r.before) +
      field('ddRecAfter', 'Weardown after (mm)', r.after) +
      field('ddRecValve', 'Sea valve', r.valve) +
      field('ddRecWork', 'Overhaul / seal notes', r.work || r.notes) +
      selectField('ddRecMat', 'Anode material', ['Zinc', 'Aluminium'], r.material) +
      field('ddRecCount', 'Anode count', r.count, 'number') +
      '<label class="dd-f span2"><span>Remarks</span><textarea id="ddRecRemarks">' + esc(r.remarks) + '</textarea></label>' +
      '<div class="form-actions span2"><button type="submit" class="btn primary" id="ddSaveRec">' + (rec ? 'Save record' : 'Add record') + '</button>' +
      '<button type="button" class="btn" id="ddCancelRec">Cancel</button></div></form>';
  }

  function recordsHtml(p, host) {
    const editing = host.dataset.editRec ? p.records.find((r) => r.id === host.dataset.editRec) : null;
    const showForm = host.dataset.recForm === '1' || !!editing;
    const label = (kind) => (D.RECORD_KINDS.find((k) => k[0] === kind) || [kind, kind])[1];
    return '<div class="dd-toolbar"><button type="button" class="btn primary" id="ddAddRec">Add measurement</button></div>' +
      (showForm ? recordFormHtml(editing) : '') +
      (p.records.length ? '<div class="table-scroll"><table class="dd-table"><thead><tr><th>Record</th><th>Detail</th><th>Figures</th><th></th></tr></thead><tbody>' +
        p.records.map((r) => {
          let figures = r.remarks || r.notes || '';
          if (r.kind === 'pintle') figures = 'Radial ' + (r.radial || '—') + ' mm · Axial ' + (r.axial || '—') + ' mm';
          else if (r.kind === 'weardown') figures = 'Before ' + (r.before || '—') + ' · After ' + (r.after || '—');
          else if (r.kind === 'anode') figures = (r.material || '') + ' × ' + (r.count || '—');
          else if (r.work || r.notes) figures = r.work || r.notes;
          return '<tr><td data-label="Record">' + esc(label(r.kind)) + '</td>' +
            '<td data-label="Detail">' + esc(r.location || r.valve || r.material || '—') + '</td>' +
            '<td data-label="Figures">' + esc(figures) + (r.remarks ? '<div class="dd-meta">' + esc(r.remarks) + '</div>' : '') + '</td>' +
            '<td data-label=""><div class="dd-actions"><button type="button" class="btn" data-dd-rec-edit="' + esc(r.id) + '">Edit</button>' +
            '<button type="button" class="btn danger" data-dd-rec-del="' + esc(r.id) + '">Delete</button></div></td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="dd-empty">No clearance or measurement records yet.</p>');
  }

  function paint(host) {
    const v = vessel();
    const id = vesselId();
    const tab = currentTab();
    if (!id) {
      host.innerHTML = '<section class="panel dd-page"><div class="section-head"><h2>Drydocking</h2></div>' +
        '<p class="dd-need">Select a vessel in Fleet Register before planning a drydocking. Records stay with that ship.</p></section>';
      return;
    }
    const p = project();
    const tabs = [['overview', 'Overview & Schedule'], ['jobs', 'Repair Spec / Jobs'], ['checklist', 'Readiness Checklist'], ['records', 'Clearances & Measurements']];
    let body = '';
    if (tab === 'jobs') body = jobsHtml(p, host);
    else if (tab === 'checklist') body = checklistHtml(p);
    else if (tab === 'records') body = recordsHtml(p, host);
    else body = overviewHtml(p);
    host.innerHTML = '<section class="panel dd-page">' +
      '<div class="dd-head"><div class="section-head"><div><h2>Drydocking</h2>' +
      '<p class="dd-lead">Plan and follow the dock for ' + esc(v && v.name ? v.name : 'this ship') +
      '. Specification, readiness and Class measurements stay with the active vessel.</p></div></div>' +
      '<div class="dd-head-actions"><button type="button" class="btn primary" id="ddPrint">Print report</button></div></div>' +
      '<div class="dd-tabs" role="tablist" aria-label="Drydocking">' +
        tabs.map((t) => '<button type="button" role="tab" data-dd-tab="' + t[0] + '"' +
          (t[0] === tab ? ' class="on" aria-selected="true"' : ' aria-selected="false"') + '>' + esc(t[1]) + '</button>').join('') +
      '</div>' +
      '<p class="dd-status hint" id="ddStatus" role="status">' + esc(host.dataset.status || '') + '</p>' +
      '<div id="ddBody">' + body + '</div></section>';
    bind(host);
  }

  function say(host, text) {
    host.dataset.status = text;
    const el = host.querySelector('#ddStatus');
    if (el) el.textContent = text;
  }

  function readMeta(host) {
    const g = (id) => (host.querySelector('#' + id) || {}).value || '';
    return {
      dockyard: g('ddDockyard'), location: g('ddLocation'), dockingType: g('ddType'),
      plannedArrival: g('ddPlanArr'), plannedOnBlocks: g('ddPlanBlocks'), plannedRefloat: g('ddPlanRefloat'), plannedDeparture: g('ddPlanDep'),
      actualArrival: g('ddActArr'), actualOnBlocks: g('ddActBlocks'), actualRefloat: g('ddActRefloat'), actualDeparture: g('ddActDep'),
      superintendent: g('ddSupt'), superintendentPhone: g('ddSuptPhone'),
      classSurveyor: g('ddClass'), classSurveyorPhone: g('ddClassPhone'),
      remarks: g('ddRemarks'),
    };
  }

  function bind(host) {
    host.querySelectorAll('[data-dd-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTab(btn.getAttribute('data-dd-tab'));
        delete host.dataset.jobForm;
        delete host.dataset.editJob;
        delete host.dataset.recForm;
        delete host.dataset.editRec;
        paint(host);
      });
    });
    const printBtn = host.querySelector('#ddPrint');
    if (printBtn) printBtn.addEventListener('click', () => {
      const html = D.printHtml(project(), vessel() || {});
      if (window.ChengAioPrint && ChengAioPrint.printHtmlDocument) ChengAioPrint.printHtmlDocument(html, 'Drydocking Specification & Readiness Report');
      else toast('Print preview is not available.');
    });

    const metaForm = host.querySelector('#ddMetaForm');
    if (metaForm) metaForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const p = project();
      p.meta = readMeta(host);
      save(p);
      say(host, 'Docking particulars saved.');
      paint(host);
    });

    const search = host.querySelector('#ddSearch');
    if (search) search.addEventListener('input', () => { host.dataset.search = search.value; paint(host); host.querySelector('#ddSearch').focus(); });
    const cat = host.querySelector('#ddFilterCat');
    if (cat) cat.addEventListener('change', () => { host.dataset.category = cat.value; paint(host); });
    const st = host.querySelector('#ddFilterStat');
    if (st) st.addEventListener('change', () => { host.dataset.status = st.value; paint(host); });

    const addJob = host.querySelector('#ddAddJob');
    if (addJob) addJob.addEventListener('click', () => {
      host.dataset.jobForm = '1';
      delete host.dataset.editJob;
      paint(host);
    });
    const cancelJob = host.querySelector('#ddCancelJob');
    if (cancelJob) cancelJob.addEventListener('click', () => {
      delete host.dataset.jobForm;
      delete host.dataset.editJob;
      paint(host);
    });
    const jobForm = host.querySelector('#ddJobForm');
    if (jobForm) jobForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = (host.querySelector('#ddTitle').value || '').trim();
      if (!title) { host.querySelector('#ddTitle').focus(); return; }
      const p = project();
      const editing = host.dataset.editJob;
      const row = D.normalizeJob({
        id: editing || D.uid('job'),
        specNo: host.querySelector('#ddSpecNo').value,
        category: host.querySelector('#ddCat').value,
        title: title,
        responsibility: host.querySelector('#ddResp').value,
        priority: host.querySelector('#ddPri').value,
        status: host.querySelector('#ddStat').value,
        estCost: host.querySelector('#ddEst').value,
        actualCost: host.querySelector('#ddAct').value,
        remarks: host.querySelector('#ddJobRemarks').value,
        updatedAt: new Date().toISOString(),
      });
      if (editing) p.jobs = p.jobs.map((j) => j.id === editing ? row : j);
      else p.jobs.push(row);
      save(p);
      delete host.dataset.jobForm;
      delete host.dataset.editJob;
      say(host, editing ? 'Job updated.' : 'Job added.');
      paint(host);
    });

    host.querySelectorAll('[data-dd-status]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const p = project();
        const row = p.jobs.find((j) => j.id === sel.getAttribute('data-dd-status'));
        if (!row) return;
        row.status = sel.value;
        row.updatedAt = new Date().toISOString();
        save(p);
        say(host, 'Status updated.');
        paint(host);
      });
    });
    host.querySelectorAll('[data-dd-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        host.dataset.editJob = btn.getAttribute('data-dd-edit');
        host.dataset.jobForm = '1';
        paint(host);
      });
    });
    host.querySelectorAll('[data-dd-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-dd-del');
        const p = project();
        const row = p.jobs.find((j) => j.id === id);
        if (!await askConfirm('Delete job “' + ((row && (row.specNo || row.title)) || 'this job') + '”?')) return;
        p.jobs = p.jobs.filter((j) => j.id !== id);
        save(p);
        say(host, 'Job deleted.');
        paint(host);
      });
    });

    const addCheck = host.querySelector('#ddCheckForm');
    if (addCheck) addCheck.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = (host.querySelector('#ddCheckText').value || '').trim();
      if (!text) { host.querySelector('#ddCheckText').focus(); return; }
      const p = project();
      p.checklist.push(D.normalizeCheck({ id: D.uid('ck'), text: text, custom: true, done: false, notes: '', updatedAt: new Date().toISOString() }));
      save(p);
      say(host, 'Checklist item added.');
      paint(host);
    });
    host.querySelectorAll('[data-dd-done]').forEach((box) => {
      box.addEventListener('change', () => {
        const p = project();
        const row = p.checklist.find((c) => c.id === box.getAttribute('data-dd-done'));
        if (!row) return;
        row.done = box.checked;
        row.updatedAt = new Date().toISOString();
        save(p);
        paint(host);
      });
    });
    host.querySelectorAll('[data-dd-note]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const p = project();
        const row = p.checklist.find((c) => c.id === inp.getAttribute('data-dd-note'));
        if (!row) return;
        row.notes = inp.value;
        row.updatedAt = new Date().toISOString();
        save(p);
      });
    });
    host.querySelectorAll('[data-dd-check-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-dd-check-del');
        if (!await askConfirm('Delete this checklist item?')) return;
        const p = project();
        p.checklist = p.checklist.filter((c) => c.id !== id);
        save(p);
        say(host, 'Checklist item deleted.');
        paint(host);
      });
    });
    const resetBtn = host.querySelector('#ddResetChecklist');
    if (resetBtn) resetBtn.addEventListener('click', async () => {
      if (!await askConfirm('Reset the readiness checklist to the default items for a new drydocking?\n\nCustom items and ticks on this ship will be replaced.')) return;
      const p = project();
      p.checklist = D.seedChecklist();
      save(p);
      say(host, 'Default checklist restored.');
      paint(host);
    });

    const addRec = host.querySelector('#ddAddRec');
    if (addRec) addRec.addEventListener('click', () => {
      host.dataset.recForm = '1';
      delete host.dataset.editRec;
      paint(host);
    });
    const cancelRec = host.querySelector('#ddCancelRec');
    if (cancelRec) cancelRec.addEventListener('click', () => {
      delete host.dataset.recForm;
      delete host.dataset.editRec;
      paint(host);
    });
    const recForm = host.querySelector('#ddRecForm');
    if (recForm) recForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const p = project();
      const editing = host.dataset.editRec;
      const row = D.normalizeRecord({
        id: editing || D.uid('rec'),
        kind: host.querySelector('#ddRecKind').value,
        location: host.querySelector('#ddRecLoc').value,
        radial: host.querySelector('#ddRecRadial').value,
        axial: host.querySelector('#ddRecAxial').value,
        before: host.querySelector('#ddRecBefore').value,
        after: host.querySelector('#ddRecAfter').value,
        valve: host.querySelector('#ddRecValve').value,
        work: host.querySelector('#ddRecWork').value,
        notes: host.querySelector('#ddRecWork').value,
        material: host.querySelector('#ddRecMat').value,
        count: host.querySelector('#ddRecCount').value,
        remarks: host.querySelector('#ddRecRemarks').value,
        updatedAt: new Date().toISOString(),
      });
      if (editing) p.records = p.records.map((r) => r.id === editing ? row : r);
      else p.records.push(row);
      save(p);
      delete host.dataset.recForm;
      delete host.dataset.editRec;
      say(host, editing ? 'Record updated.' : 'Record added.');
      paint(host);
    });
    host.querySelectorAll('[data-dd-rec-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        host.dataset.editRec = btn.getAttribute('data-dd-rec-edit');
        host.dataset.recForm = '1';
        paint(host);
      });
    });
    host.querySelectorAll('[data-dd-rec-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-dd-rec-del');
        if (!await askConfirm('Delete this measurement record?')) return;
        const p = project();
        p.records = p.records.filter((r) => r.id !== id);
        save(p);
        say(host, 'Record deleted.');
        paint(host);
      });
    });
  }

  window.ChengProModules.drydock = {
    title: 'Drydocking',
    async render(main) {
      main.innerHTML = '<div id="aioDrydockHost"></div>';
      paint(main.querySelector('#aioDrydockHost'));
    },
  };
})();

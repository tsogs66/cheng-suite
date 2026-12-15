window.ChengProModules = window.ChengProModules || {};

window.ChengProModules.home = {
  title: 'Home',
  async render(root) {
    const active = ChengPro.vessel.getActive();
    const vessels = ChengPro.vessel.getListSync();
    const firstRun = !vessels.length;
    /* Soft gate: when license is inactive, still show Home panels (nav soft-allows programs).
       Only hide when a valid seat explicitly excludes Voyage/Tanks. */
    const hasVoyage = moduleSoftAllowed('voyage');
    const hasTanks = moduleSoftAllowed('tanks');
    const hasConsPlan = moduleSoftAllowed('bunkerplan');
    const hasBunkerPlan = moduleSoftAllowed('bunkeringplan');
    const Dash = window.ChengProHomeDashboard;

    root.innerHTML = `
      ${firstRun ? `
      <section class="panel">
        <div class="form-actions">
          <button type="button" class="btn primary" data-go="vessel">Set up this vessel</button>
        </div>
        <p class="hint" style="margin-top:10px">Start with the ship name and IMO. Home becomes an operational dashboard once a vessel is active.</p>
      </section>` : ''}

      ${(() => {
        const note = !firstRun && window.ChengStorageCare ? ChengStorageCare.backupNote() : null;
        return note ? `<section class="panel home-backup-note${note.stale ? ' stale' : ''}" role="status"><span>${note.text}</span> <button type="button" class="btn small" data-go="backup">Back up now</button></section>` : '';
      })()}

      <nav class="home-pane-nav" id="homePaneNav" aria-label="Home screens">
        <button type="button" data-pane="voyage" class="on">Voyage</button>
        <button type="button" data-pane="fuel">Fuel</button>
        <button type="button" data-pane="tanks">Tanks</button>
        <button type="button" data-pane="engine">Engine</button>
      </nav>
      <div class="home-pane-dots" id="homePaneDots" aria-hidden="true"><i class="on"></i><i></i><i></i><i></i></div>
      <div class="home-panes" id="homePanes">
      <section class="panel home-pane" id="homeVoyagePanel" data-pane="voyage">
        <div class="section-head">
          <h2>Voyage progress</h2>
          <div class="sub" id="homeVoyageSub">${hasVoyage ? 'Loading…' : 'Voyage not on this license'}</div>
        </div>
        ${hasVoyage ? `
        <div class="toggle-row" id="homeVoyageActions">
          <button type="button" class="home-action" id="goVoyageFromHome" title="Open Voyage Chief"><img class="illu" alt="" src="/icons/emoji/compass.svg">Voyage Chief</button>
          <button type="button" class="home-action" id="goLogEntryFromHome" title="Open Log Entry"><img class="illu" alt="" src="/icons/emoji/memo.svg">Log Entry</button>
          ${hasConsPlan ? '<button type="button" class="home-action" id="goConsPlanFromHome" title="Open Consumption Plan"><img class="illu" alt="" src="/icons/emoji/chartup.svg">Consumption Plan</button>' : ''}
        </div>
        <div id="voyageProgressViz"></div>
        <div class="home-voyage-strip" id="homeVoyageProgressStrip" hidden></div>
        <div id="ceHomeBand"></div>
        <!-- the Calculated ROB gauges are drawn by Voyage Chief's own Summary panel below; this copy only feeds the other screens -->
        <div class="gauge-grid" id="fuelDualGauges" hidden></div>` : `
        <p class="home-warn">Voyage Chief is not on this license — ask the office to include it on your ChEng AIO key.</p>`}
        <div class="home-pane-embed" data-embed="voyage"></div>
      </section>

      <section class="panel home-pane" id="homeGaugesPanel" data-pane="fuel">
        <div class="section-head">
          <h2>Fuel</h2>
          <div class="sub">Remaining on board, bunkers, consumption</div>
        </div>
        <div class="toggle-row" style="margin-bottom:8px">
          <button type="button" class="home-action" id="goRobFromHome" title="Open Voyage Chief ROB"><img class="illu" alt="" src="/icons/emoji/pump.svg">ROB</button>
        </div>
        <div class="home-pane-embed" data-embed="fuel"></div>
        <div class="home-pane-embed" data-embed="fuel2"></div>
      </section>

      <section class="panel home-pane" id="homeTanksPanel" data-pane="tanks">
        <div class="section-head">
          <h2>Vessel tank overview</h2>
          <div class="sub">Fuel tanks only</div>
        </div>
        ${hasTanks ? `
        <div class="toggle-row home-tank-actions">
          <button type="button" class="home-action" id="goTanksFromHome" title="Open Tank Chief"><img class="illu" alt="" src="/icons/emoji/drum.svg">Tank Chief</button>
          <button type="button" class="home-action" id="goMonitoringFromHome" title="Open Monitoring"><img class="illu" alt="" src="/icons/emoji/pump.svg">Monitoring</button>
          ${hasBunkerPlan ? '<button type="button" class="home-action" id="goBunkerPlanFromHome" title="Open Bunkering Plan"><img class="illu" alt="" src="/icons/emoji/inbox.svg">Bunkering Plan</button>' : ''}
          <button type="button" class="home-action" id="rearrangeHomeTanks" title="Drag tanks on this overview only">Rearrange</button>
          <button type="button" class="home-action" id="resetHomeTankLayout" hidden title="Put the overview back to the default port / starboard layout">Reset layout</button>
        </div>
        <p class="hint" id="homeTankRearrangeHint" hidden>Drag ⋮⋮ to place a tank on this overview. Monitoring and sounding lists stay as they are.</p>
        <div class="cards-row" id="homeFuelSummary"></div>
        <div class="tg-grid" id="homeFuelGrid"></div>` : `
        <p class="home-warn">Tank Chief is not on this license — ask the office to include it on your ChEng AIO key.</p>`}
      </section>
      <section class="panel home-pane" id="homeEnginePanel" data-pane="engine">
        <div class="section-head">
          <h2>Engine</h2>
          <div class="sub">Noon, performance, notes, oil record</div>
        </div>
        <p class="hint home-engine-note">Running hours, RPM, load and speed are read from the latest noon. SFOC and CII stay on Performance.</p>
        <div class="cards-row" id="homeEngineStats"></div>
        <div class="toggle-row">
          <button type="button" class="home-action" data-go="performance"><img class="illu" alt="" src="/icons/emoji/gauge.svg">Performance</button>
          <button type="button" class="home-action" data-go="notes"><img class="illu" alt="" src="/icons/emoji/notepad.svg">Notes</button>
          <button type="button" class="home-action" data-go="eorb"><img class="illu" alt="" src="/icons/emoji/book.svg">e-ORB</button>
          <button type="button" class="home-action" data-go="backup"><img class="illu" alt="" src="/icons/emoji/sync.svg">Backup &amp; Sync</button>
        </div>
        <div class="home-pane-embed" data-embed="engine"></div>
      </section>
      </div>
    `;

    root.querySelectorAll('[data-go]').forEach((btn) => {
      btn.onclick = () =>
        window.dispatchEvent(new CustomEvent('chengpro:navigate', { detail: btn.dataset.go }));
    });
    const homePanes = root.querySelector('#homePanes');
    const paneNames = ['voyage', 'fuel', 'tanks', 'engine'];
    /* Voyage, Fuel and Engine show Voyage Chief's own pages, so the figures, buttons and prints are v1's:
         Voyage = the Summary without the engine figures, Fuel = the R.O.B. page (with its print buttons),
         Engine = the engine figures of the Summary. Tanks keeps the tank overview. A page loads when its tab is first shown. */
    const EMBED = { voyage: ['voyage'], fuel: ['rob', 'fuel'], engine: ['engine'] };
    let currentPane = 'voyage';
    function ensureEmbed(name) {
      const kinds = EMBED[name];
      if (!kinds || !hasVoyage) return;
      const pane = root.querySelector('.home-pane[data-pane="' + name + '"]');
      if (!pane) return;
      const hosts = pane.querySelectorAll('.home-pane-embed');
      kinds.forEach((kind, n) => {
        const host = hosts[n];
        if (!host || host.querySelector('iframe')) return;
        mountEmbed(pane, host, name, kind);
      });
    }
    function mountEmbed(pane, host, name, kind) {
      const f = document.createElement('iframe');
      f.className = 'home-embed-frame';
      f.title = kind === 'rob' ? 'Remaining on board' : kind === 'fuel' ? 'Fuel summary' : kind === 'engine' ? 'Engine' : 'Voyage summary';
      f.setAttribute('allow', 'clipboard-read; clipboard-write');
      f.src = ChengPro.voyageEmbedUrl({ page: kind === 'rob' ? 'rob' : 'summary' }) + '&homeview=' + kind;
      f.scrolling = 'no';
      /* Tall as the page inside: the tab (or the desktop page) scrolls, not a second scroller inside it. */
      const fit = () => {
        try {
          const d = f.contentDocument;
          const w = d && (d.querySelector('.wrap') || d.body);
          if (!w) return;
          const h = Math.ceil(w.getBoundingClientRect().height + 28);
          if (h > 60 && Math.abs(h - (parseInt(f.style.height, 10) || 0)) > 2) f.style.height = h + 'px';
        } catch (e) { /* the page is not ours */ }
      };
      f.addEventListener('load', () => {
        fit();
        try {
          const d = f.contentDocument;
          const w = d && (d.querySelector('.wrap') || d.body);
          if (w && f.contentWindow.ResizeObserver) new f.contentWindow.ResizeObserver(fit).observe(w);
        } catch (e) { /* ignore */ }
      });
      host.appendChild(f);
      pane.classList.add('home-embedded');
    }
    function markPane(name) {
      currentPane = name;
      ensureEmbed(name);
      /* Windows shows one tab at a time too (the touch layout slides between them). */
      root.querySelectorAll('.home-pane').forEach((pn) => pn.classList.toggle('is-active', pn.dataset.pane === name));
      root.querySelectorAll('#homePaneNav [data-pane]').forEach((b) => {
        b.classList.toggle('on', b.dataset.pane === name);
      });
      root.querySelectorAll('#homePaneDots i').forEach((dot, n) => {
        dot.classList.toggle('on', paneNames[n] === name);
      });
    }
    root.querySelectorAll('#homePaneNav [data-pane]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pane = root.querySelector('.home-pane[data-pane="' + btn.dataset.pane + '"]');
        if (pane && homePanes && document.documentElement.classList.contains('phone-panes')) pane.scrollIntoView({ inline: 'start', block: 'nearest' });
        markPane(btn.dataset.pane);
        try { window.scrollTo(0, 0); root.scrollTop = 0; } catch (_e) { /* ignore */ }
      });
    });
    if (homePanes) {
      homePanes.addEventListener('scroll', () => {
        const w = homePanes.clientWidth || 1;
        const idx = Math.round(homePanes.scrollLeft / w);
        if (paneNames[idx]) markPane(paneNames[idx]);
      }, { passive: true });
    }
    markPane('voyage');
    if (root.__homeResize) window.removeEventListener('resize', root.__homeResize);
    root.__homeResize = () => { ensureEmbed(currentPane); };
    window.addEventListener('resize', root.__homeResize);
    root.querySelector('#goVoyageFromHome')?.addEventListener('click', () => ChengPro.openVoyage());
    root.querySelector('#goLogEntryFromHome')?.addEventListener('click', () => ChengPro.openVoyage({ page: 'entry' }));
    root.querySelector('#goRobFromHome')?.addEventListener('click', () => ChengPro.openVoyage({ page: 'rob' }));
    root.querySelector('#goTanksFromHome')?.addEventListener('click', () => ChengPro.openTanks());
    root.querySelector('#goMonitoringFromHome')?.addEventListener('click', () => ChengPro.openTanks({ page: 'fuel-report' }));
    root.querySelector('#goConsPlanFromHome')?.addEventListener('click', () =>
      window.dispatchEvent(new CustomEvent('chengpro:navigate', { detail: 'bunkerplan' })));
    root.querySelector('#goBunkerPlanFromHome')?.addEventListener('click', () =>
      window.dispatchEvent(new CustomEvent('chengpro:navigate', { detail: 'bunkeringplan' })));
    if (window.ChengCeUI) ChengCeUI.paintHome(root);

    let voyageSnap = null;

    function paintVoyage() {
      const viz = root.querySelector('#voyageProgressViz');
      const sub = root.querySelector('#homeVoyageSub');
      const strip = root.querySelector('#homeVoyageProgressStrip');
      if (!hasVoyage || !Dash) return;
      if (!voyageSnap || !voyageSnap.ok) {
        if (sub) sub.textContent = 'No Voyage Chief data on this device yet';
        if (viz) {
          viz.innerHTML = `<div class="hint">Open Voyage Chief once for this vessel to populate progress and weather.</div>`;
        }
        if (Dash.renderVoyageProgressStrip) Dash.renderVoyageProgressStrip(strip, null);
        const gauges = root.querySelector('#fuelDualGauges');
        if (gauges) gauges.innerHTML = `<div class="hint">Open Voyage Chief to load fuel ROB gauges.</div>`;
        return;
      }
      const total = voyageSnap.totalDistance;
      if (sub) {
        if (total > 0) {
          sub.textContent = `${voyageSnap.departPort || 'Departure'} → ${voyageSnap.arrivePort || 'Arrival'} · ${Number(total).toLocaleString()} nm`;
        } else {
          sub.textContent = 'Set voyage distance in Voyage Setup';
        }
      }
      Dash.renderVoyageProgressViz(viz, voyageSnap);
      if (Dash.renderVoyageProgressStrip) Dash.renderVoyageProgressStrip(strip, voyageSnap);
      Dash.renderFuelGauges(root.querySelector('#fuelDualGauges'), voyageSnap);
    }

    if (hasVoyage && window.ChengProVoyageBridge && typeof ChengProVoyageBridge.readHomeSnapshot === 'function') {
      try {
        voyageSnap = await ChengProVoyageBridge.readHomeSnapshot(active);
      } catch (err) {
        console.warn('Home voyage snapshot:', err);
        voyageSnap = null;
      }
    }
    function paintEngine() {
      const el = root.querySelector('#homeEngineStats');
      if (!el) return;
      const fmt = (n, digits, unit) => {
        const v = Number(n);
        if (n == null || n === '' || !Number.isFinite(v)) return '—';
        return v.toFixed(digits) + (unit ? ' ' + unit : '');
      };
      if (!voyageSnap || !voyageSnap.ok) {
        el.innerHTML = '<p class="hint">Open Voyage Chief once for this vessel. The cards then show the latest noon.</p>';
        return;
      }
      const last = (voyageSnap.entries || []).slice(-1)[0] || {};
      /* Ship speed is the latest noon’s own speed. lastSpeed is distance
         divided by the hours back to the previous stamp, which is a knot or
         two when that stamp is the voyage start rather than the last noon. */
      const noonSpeed = last.speedShip != null && last.speedShip !== '' ? Number(last.speedShip) : voyageSnap.lastSpeed;
      const cards = [
        ['Status', voyageSnap.shipStatus || '—'],
        ['Voyage hours', fmt(voyageSnap.totalHrs, 1, 'h')],
        ['Latest RPM', fmt(voyageSnap.lastRpm, 1)],
        ['Slip', fmt(voyageSnap.lastSlip, 1, '%')],
        ['Load', fmt(voyageSnap.lastKw, 0, 'kW')],
        ['% MCR', fmt(voyageSnap.lastMcrPct, 1, '%')],
        ['Ship speed', fmt(noonSpeed, 2, 'kn')],
      ];
      el.innerHTML = cards.map(([label, value]) =>
        `<div class="card"><div class="label">${label}</div><div class="value">${value}</div></div>`).join('');
    }
    paintVoyage();
    paintEngine();

    if (hasTanks && active) {
      try {
        const bundle = await loadTankBundleForActive(active);
        const fuelReport = bundle ? await loadFuelReportForBundle(bundle, active) : null;
        const tankVesselId = (bundle && bundle.vessel && bundle.vessel.id)
          || (bundle && bundle.id)
          || '';
        let rearranging = false;

        function paintTankOverview() {
          if (!Dash || !bundle) return;
          Dash.renderFuelTankOverview(
            root.querySelector('#homeFuelSummary'),
            root.querySelector('#homeFuelGrid'),
            bundle,
            fuelReport,
            { rearrange: rearranging, vesselId: tankVesselId }
          );
          syncTankLayoutButtons();
        }

        function syncTankLayoutButtons() {
          const toggle = root.querySelector('#rearrangeHomeTanks');
          const reset = root.querySelector('#resetHomeTankLayout');
          if (toggle) {
            toggle.textContent = rearranging ? 'Done' : 'Rearrange';
            toggle.classList.toggle('on', rearranging);
            toggle.setAttribute('aria-pressed', rearranging ? 'true' : 'false');
          }
          if (reset) {
            const custom = Dash && typeof Dash.hasFuelGridLayout === 'function'
              && Dash.hasFuelGridLayout(tankVesselId);
            reset.hidden = !custom;
          }
          const hint = root.querySelector('#homeTankRearrangeHint');
          if (hint) hint.hidden = !rearranging;
        }

        root.querySelector('#rearrangeHomeTanks')?.addEventListener('click', () => {
          rearranging = !rearranging;
          paintTankOverview();
        });
        root.querySelector('#resetHomeTankLayout')?.addEventListener('click', async () => {
          if (!await askConfirm('Reset the tank layout on Home?\n\nThe tank cards you rearranged go back to the standard order. No tank data is changed.', 'Reset layout')) return;
          if (Dash && typeof Dash.clearFuelGridLayout === 'function') {
            Dash.clearFuelGridLayout(tankVesselId);
          }
          paintTankOverview();
        });
        root.querySelector('#homeFuelGrid')?.addEventListener('chengpro:fuel-grid-layout', syncTankLayoutButtons);

        if (Dash && bundle) {
          paintTankOverview();
        } else if (Dash) {
          const grid = root.querySelector('#homeFuelGrid');
          const summary = root.querySelector('#homeFuelSummary');
          if (summary) summary.innerHTML = '';
          if (grid) {
            grid.innerHTML = `<div class="hint">No Tank Chief vessel matches ${esc(active.name || active.id)} yet (tried IMO / name ignoring MV). Open Tank Chief once for this ship.</div>`;
          }
        }
      } catch (err) {
        const grid = root.querySelector('#homeFuelGrid');
        const summary = root.querySelector('#homeFuelSummary');
        if (summary) summary.innerHTML = '';
        if (grid) {
          grid.innerHTML = `<div class="hint">Could not load Tank Chief data (${esc(err.message || 'offline')}).</div>`;
        }
      }
    } else if (hasTanks && !active) {
      const grid = root.querySelector('#homeFuelGrid');
      if (grid) grid.innerHTML = `<div class="hint">Select an active vessel to see fuel tanks.</div>`;
    }
  },
};

/** Match Tank Chief / shell-local: license email isolates offline data under users/<slug>/. */
function applyTankOfflineScope() {
  try {
    if (typeof StoreCore === 'undefined' || typeof StoreCore.setUserScope !== 'function') return;
    if (!window.ChengLicense) return;
    StoreCore.setUserScope({
      email: ChengLicense.licenseEmail() || null,
      master: !!ChengLicense.isMaster(),
    });
  } catch { /* ignore */ }
}

async function listTankVessels() {
  applyTankOfflineScope();
  /* Bundled offline: ChengProApi is patched by shell-local to LocalApi WITH scope. */
  if (window.ChengProApi && ChengProApi.api) {
    try {
      const st = await ChengProApi.api('/tanks/api/status');
      if (st && Array.isArray(st.vessels) && st.vessels.length) return st.vessels;
    } catch { /* ignore */ }
    try {
      const data = await ChengProApi.api('/tanks/api/vessels');
      const list = Array.isArray(data) ? data : ((data && data.vessels) || []);
      if (list.length) return list;
    } catch { /* fall through */ }
  }
  if (typeof LocalApi !== 'undefined' && LocalApi.start && LocalApi.handle) {
    try {
      await LocalApi.start();
      applyTankOfflineScope();
      const st = await LocalApi.handle('GET', '/api/status');
      if (st.status < 400 && st.body && Array.isArray(st.body.vessels)) return st.body.vessels;
      const list = await LocalApi.handle('GET', '/api/vessels');
      if (list.status < 400 && list.body) {
        return Array.isArray(list.body) ? list.body : (list.body.vessels || []);
      }
    } catch { /* ignore */ }
  }
  return [];
}

/** Candidate Tank folder ids for a shell vessel (legacy mv- prefix + slugify). */
function tankIdCandidates(active) {
  if (!active) return [];
  const out = [];
  const push = (id) => {
    const s = String(id || '').trim();
    if (!s || out.includes(s)) return;
    out.push(s);
  };
  push(active.id);
  push(active.voyageSlug);
  push(active.slug);
  if (active.id && /^mv-/i.test(active.id)) push(active.id.replace(/^mv-/i, ''));
  else if (active.id) push('mv-' + active.id);
  const slugFn = window.ChengProVoyageBridge && ChengProVoyageBridge.slugify;
  if (typeof slugFn === 'function' && active.name) {
    const core = slugFn(active.name);
    push(core);
    push('mv-' + core);
  }
  return out;
}

/**
 * Map AIO shell vessel → Tank folder id via IMO, then slug/name (ignore MV),
 * then legacy mv- folder aliases.
 */
async function resolveTankVesselId(active) {
  if (!active) return null;
  const vessels = await listTankVessels();
  if (vessels.length && window.ChengProVoyageBridge
      && typeof ChengProVoyageBridge.resolveFromList === 'function') {
    const match = ChengProVoyageBridge.resolveFromList(vessels, active);
    if (match && match.id) return match.id;
  }
  for (const id of tankIdCandidates(active)) {
    if (vessels.some((v) => v.id === id)) return id;
  }
  /* List empty / unresolved — still try active id and aliases on load. */
  return active.id || null;
}


async function loadFuelReport(vesselId) {
  if (!vesselId) return null;
  applyTankOfflineScope();
  function usable(report) {
    if (!report) return null;
    const computed = report.computed || report;
    if (computed && Array.isArray(computed.sections) && computed.sections.length) return report;
    if (Array.isArray(report.sections) && report.sections.length) return report;
    return null;
  }
  function withFormOnly(report) {
    if (!report) return null;
    if (usable(report)) return usable(report);
    if (report.form) return { form: report.form, computed: report.computed || null };
    return null;
  }
  async function fromServer() {
    if (!(window.ChengProApi && ChengProApi.api)) return null;
    try {
      const viaApi = await ChengProApi.api('/tanks/api/vessels/' + encodeURIComponent(vesselId) + '/fuel-report');
      const ok = usable(viaApi);
      if (ok) return ok;
      /* Form saved but not computed yet — ask the tanks module to compute. */
      if (viaApi && viaApi.form) {
        try {
          const computed = await ChengProApi.api(
            '/tanks/api/vessels/' + encodeURIComponent(vesselId) + '/fuel-report/compute',
            { method: 'POST', body: { form: viaApi.form } }
          );
          const wrapped = computed && (computed.computed || computed);
          if (usable({ computed: wrapped })) return { form: viaApi.form, computed: wrapped };
        } catch { /* fall through */ }
        return { form: viaApi.form, computed: viaApi.computed || null };
      }
      return withFormOnly(viaApi);
    } catch { return null; }
  }
  async function fromDevice() {
    if (!(typeof LocalApi !== 'undefined' && LocalApi.start && LocalApi.handle)) return null;
    try {
      await LocalApi.start();
      applyTankOfflineScope();
      const res = await LocalApi.handle('GET', '/api/vessels/' + encodeURIComponent(vesselId) + '/fuel-report');
      const ok = usable(res && res.body);
      if (res.status < 400 && ok) return ok;
      if (res.status < 400 && res.body && res.body.form) {
        try {
          const cRes = await LocalApi.handle(
            'POST',
            '/api/vessels/' + encodeURIComponent(vesselId) + '/fuel-report/compute',
            { form: res.body.form }
          );
          const wrapped = cRes && cRes.body && (cRes.body.computed || cRes.body);
          if (cRes.status < 400 && usable({ computed: wrapped })) {
            return { form: res.body.form, computed: wrapped };
          }
        } catch { /* fall through */ }
        return { form: res.body.form, computed: (res.body && res.body.computed) || null };
      }
    } catch { /* ignore */ }
    return null;
  }
  /* Read Monitoring from the database Tank Chief writes to, so the dashboard
     shows the soundings on that page rather than the server's older copy. */
  const order = tankDataOnDevice() ? [fromDevice, fromServer] : [fromServer, fromDevice];
  for (const source of order) {
    const report = await source();
    if (report) return report;
  }
  return null;
}

/** Prefer the resolved tank folder id from the loaded bundle when asking for Monitoring totals. */
async function loadFuelReportForBundle(bundle, active) {
  const ids = [];
  if (bundle && bundle.vessel && bundle.vessel.id) ids.push(bundle.vessel.id);
  if (bundle && bundle.id) ids.push(bundle.id);
  for (const id of tankIdCandidates(active || {})) ids.push(id);
  const tried = new Set();
  for (const id of ids) {
    if (!id || tried.has(id)) continue;
    tried.add(id);
    try {
      const report = await loadFuelReport(id);
      if (report) return report;
    } catch { /* try next */ }
  }
  /* Last resort: vessel bundle may already carry a Monitoring form. */
  if (bundle && bundle.fuelReport) {
    return { form: bundle.fuelReport, computed: bundle.fuelReport.computed || null };
  }
  return null;
}

async function loadTankBundle(vesselId) {
  if (!vesselId) return null;
  applyTankOfflineScope();
  async function fromServer() {
    if (!(window.ChengProApi && ChengProApi.api)) return null;
    try {
      const viaApi = await ChengProApi.api('/tanks/api/vessels/' + encodeURIComponent(vesselId));
      if (viaApi && (viaApi.vessel || viaApi.tanks)) return viaApi;
    } catch { /* fall through */ }
    return null;
  }
  async function fromDevice() {
    if (!(typeof LocalApi !== 'undefined' && LocalApi.start && LocalApi.handle)) return null;
    try {
      await LocalApi.start();
      applyTankOfflineScope();
      const res = await LocalApi.handle('GET', '/api/vessels/' + encodeURIComponent(vesselId));
      if (res.status < 400 && res.body) return res.body;
    } catch { /* ignore */ }
    return null;
  }
  const order = tankDataOnDevice() ? [fromDevice, fromServer] : [fromServer, fromDevice];
  for (const source of order) {
    const bundle = await source();
    if (bundle) return bundle;
  }
  return null;
}

/* The packaged phone reads the on-device copy. A page served by the server
   reads that server. There is no database picker: Update to the newest of
   both, and Pull, move the active vessel's files. */
function tankDataOnDevice() {
  if (typeof LocalApi === 'undefined' || typeof LocalApi.handle !== 'function') return false;
  try { if (window.CHENG_PRO_BUNDLED) return true; } catch { /* ignore */ }
  try {
    if (window.ChengProBundled && ChengProBundled.isBundledClient && ChengProBundled.isBundledClient()) return true;
  } catch { /* ignore */ }
  try {
    const cap = window.Capacitor;
    if (cap && ((cap.isNativePlatform && cap.isNativePlatform())
      || (cap.getPlatform && cap.getPlatform() !== 'web'))) return true;
  } catch { /* ignore */ }
  return typeof location !== 'undefined' && !/^https?:$/.test(location.protocol || '');
}

/** Resolve then try alias folder ids until a Tank bundle loads. */
async function loadTankBundleForActive(active) {
  if (!active) return null;
  const tried = new Set();
  const ordered = [];
  const primary = await resolveTankVesselId(active);
  if (primary) ordered.push(primary);
  for (const id of tankIdCandidates(active)) ordered.push(id);

  let lastErr = null;
  for (const id of ordered) {
    if (!id || tried.has(id)) continue;
    tried.add(id);
    try {
      const bundle = await loadTankBundle(id);
      if (bundle && (bundle.vessel || bundle.tanks)) return bundle;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

function moduleSoftAllowed(moduleId) {
  if (!window.ChengLicense) return true;
  try {
    const ent = ChengLicense.loadEntitlement();
    if (!ChengLicense.isValid(ent)) return true;
    return ChengLicense.moduleAllowed(moduleId, ent);
  } catch {
    return true;
  }
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

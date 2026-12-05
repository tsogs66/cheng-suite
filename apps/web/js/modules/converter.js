/**
 * Converter page: units in tabs, the formulas our own pages use, and seafarer reference tables.
 * The numbers and tables are in /js/converter.js (window.ChengConvert).
 */
window.ChengProModules = window.ChengProModules || {};

window.ChengProModules.converter = {
  title: 'Converter',
  render(root) {
    const C = window.ChengConvert;
    const KEY = 'chengConverter';
    const store = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } })();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage blocked */ } };
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const toast = (m) => { try { if (window.ChengPro && ChengPro.toast) ChengPro.toast(m); else if (typeof window.showToast === 'function') window.showToast(m); } catch (e) { /* ignore */ } };
    const top = () => { try { window.scrollTo(0, 0); document.querySelectorAll('.main, #main').forEach((e) => { e.scrollTop = 0; }); } catch (e) { /* ignore */ } };

    /* the number as it is read: no long tails, exponent only for very large and very small */
    const fmt = (v, dp) => {
      if (typeof v === 'string') return esc(v);
      if (!isFinite(v)) return '—';
      if (dp != null) return v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp, useGrouping: false });
      if (v === 0) return '0';
      const a = Math.abs(v);
      if (a >= 1e9 || a < 1e-4) return v.toExponential(5).replace(/\.?0+e/, 'e');
      return String(parseFloat(v.toPrecision(8)));
    };

    const TABS = [
      ['length', 'Length'], ['distance', 'Distance'], ['area', 'Area'], ['volume', 'Volume'], ['mass', 'Mass'], ['density', 'Density'],
      ['pressure', 'Pressure'], ['temperature', 'Temperature'], ['speed', 'Speed'], ['flow', 'Flow'], ['power', 'Power'], ['torque', 'Torque'],
      ['energy', 'Energy'], ['calorific', 'Heating value'], ['viscosity', 'Viscosity'], ['time', 'Time'], ['angle', 'Angle & position'],
      ['sfoc', 'Specific consumption'], ['formulas', 'Formulas'], ['tables', 'Tables']
    ];
    let tab = store.tab && TABS.some((t) => t[0] === store.tab) ? store.tab : 'length';

    root.innerHTML = `
      <section class="panel cv-page">
        <div class="section-head"><div><h2>Converter</h2>
          <p>Units for the engine room and the bridge, the formulas Voyage Chief, Tank Chief and Performance use, and reference tables. Works without a connection.</p></div></div>
        <div class="cv-tabs" id="cvTabs" role="tablist" aria-label="Converter">${TABS.map((t) =>
          `<button type="button" role="tab" data-cv="${t[0]}">${esc(t[1])}</button>`).join('')}</div>
        <div id="cvBody"></div>
      </section>`;

    const tabsEl = root.querySelector('#cvTabs');

    /* ------------------------------------------------------------ unit tabs */
    function unitBlock(key, label) {
      const def = C.UNITS[key];
      const st = (store.units = store.units || {})[key] || {};
      const from = st.from && def.units.some((u) => u[0] === st.from) ? st.from : def.units[0][0];
      const val = st.val != null ? st.val : '1';
      return `<div class="cv-unit" data-unit="${key}">
        ${label ? `<h3>${esc(label)}</h3>` : ''}
        <div class="cv-entry">
          <label class="cv-f"><span>Value</span><input type="text" inputmode="decimal" data-cv-val value="${esc(val)}"></label>
          <label class="cv-f"><span>From</span><select data-cv-from>${def.units.map((u) =>
            `<option value="${esc(u[0])}"${u[0] === from ? ' selected' : ''}>${esc(u[0])} — ${esc(u[1])}</option>`).join('')}</select></label>
        </div>
        <table class="cv-table"><tbody data-cv-out></tbody></table>
        <div class="cv-extra" data-cv-extra></div>
      </div>`;
    }
    function fillUnit(block) {
      const key = block.dataset.unit, def = C.UNITS[key];
      const inp = block.querySelector('[data-cv-val]'), sel = block.querySelector('[data-cv-from]');
      const v = parseFloat(String(inp.value).replace(',', '.'));
      (store.units = store.units || {})[key] = { val: inp.value, from: sel.value };
      save();
      const out = block.querySelector('[data-cv-out]');
      const rows = C.convertAll(key, v, sel.value);
      out.innerHTML = rows.length
        ? rows.map((r) => `<tr${r.symbol === sel.value ? ' class="is-from"' : ''}><td class="cv-sym">${esc(r.symbol)}</td><td class="cv-nm">${esc(r.name)}</td><td class="cv-val" data-copy="${esc(fmt(r.value))}">${esc(fmt(r.value))}</td></tr>`).join('')
        : '<tr><td colspan="3" class="cv-empty">Type a number.</td></tr>';
      const extra = block.querySelector('[data-cv-extra]');
      if (key === 'kinematic' && extra) {
        const cst = rows.find((r) => r.symbol === 'cSt');
        const s = cst ? C.viscosityScales(cst.value) : null;
        extra.innerHTML = s ? `<div class="cv-note"><b>Other scales (approximate, for fuel oil above about 50 cSt):</b> Redwood No. 1 ≈ ${fmt(s.redwood1, 0)} s · Saybolt Universal ≈ ${fmt(s.saybolt, 0)} s · Engler ≈ ${fmt(s.engler, 1)} °E</div>` : '';
      } else if (extra) extra.innerHTML = '';
      if (def.base && key === 'pressure' && extra) extra.innerHTML = '<div class="cv-note">Gauge pressure + 1.013 bar = absolute pressure.</div>';
      if (key === 'density' && extra) extra.innerHTML = '<div class="cv-note">Fuel density is quoted at 15 °C. For API gravity and the correction to the temperature in the tank, use Formulas &rarr; Fuel, tanks &amp; bunkering.</div>';
      if (key === 'temperature' && extra) extra.innerHTML = '<div class="cv-note">0 °C = 32 °F = 273.15 K.</div>';
    }
    /* ------------------------------------------------------------ angle and position */
    function positionBlock() {
      return `<div class="cv-pos"><h3>Latitude and longitude</h3>
        <p class="cv-note">Enter it in any of the three forms; the others follow.</p>
        <div class="cv-pos-grid">
          <div class="cv-row"><span class="cv-lbl">Decimal degrees</span><input type="text" inputmode="decimal" data-pos="dd" placeholder="e.g. -12.3456 (S and W are negative)"></div>
          <div class="cv-row"><span class="cv-lbl">Degrees, minutes</span><input type="text" inputmode="decimal" data-pos="dm-d" placeholder="°"><input type="text" inputmode="decimal" data-pos="dm-m" placeholder="′ (decimal)"><select data-pos="dm-h"><option value="1">N / E</option><option value="-1">S / W</option></select></div>
          <div class="cv-row"><span class="cv-lbl">Degrees, minutes, seconds</span><input type="text" inputmode="decimal" data-pos="dms-d" placeholder="°"><input type="text" inputmode="decimal" data-pos="dms-m" placeholder="′"><input type="text" inputmode="decimal" data-pos="dms-s" placeholder="″"><select data-pos="dms-h"><option value="1">N / E</option><option value="-1">S / W</option></select></div>
        </div></div>`;
    }
    /* ------------------------------------------------------------ formulas */
    let vessel = null;
    async function loadVessel() {
      if (vessel) return vessel;
      try {
        const active = window.ChengPro && ChengPro.vessel && ChengPro.vessel.getActive();
        if (!active) return null;
        let v = active;
        try { const shared = await ChengPro.api.fetch('/api/shell/vessels/' + encodeURIComponent(active.id)); v = (shared && shared.vessel) || active; } catch (e) { /* the local copy */ }
        vessel = v; return v;
      } catch (e) { return null; }
    }
    function formulasHtml() {
      const groups = [];
      C.FORMULAS.forEach((f) => { if (groups.indexOf(f.group) < 0) groups.push(f.group); });
      return `<div class="cv-formula-head">
          <p class="cv-note">The same formulas the program uses on its pages. Type what you have; the answer follows. Cards that start from the ship's engine data can be filled from the active vessel.</p>
          <button type="button" class="btn" id="cvVessel">Fill from the active vessel</button></div>
        ${groups.map((g) => `<h3 class="cv-group">${esc(g)}</h3><div class="cv-cards">${C.FORMULAS.filter((f) => f.group === g).map((f) => `
          <article class="cv-card" data-f="${f.id}">
            <h4>${esc(f.title)}</h4>
            <div class="cv-formula">${esc(f.formula)}</div>
            <div class="cv-in">${f.in.map((d) => `<label class="cv-f"><span>${esc(d[1])}${d[2] ? ' <i>(' + esc(d[2]) + ')</i>' : ''}</span>
              <input type="text" inputmode="decimal" data-k="${d[0]}"${d[5] != null ? ' placeholder="' + esc(d[5]) + '"' : ''}${d[4] ? ' data-opt="1"' : ''}></label>`).join('')}</div>
            <div class="cv-result" data-out></div>
            <div class="cv-where">Used in: ${esc(f.where)}</div>
          </article>`).join('')}</div>`).join('')}`;
    }
    /* ------------------------------------------------------------ tables */
    function tablesHtml() {
      const keys = Object.keys(C.TABLES);
      const cur = store.table && C.TABLES[store.table] ? store.table : keys[0];
      const t = C.TABLES[cur];
      return `<div class="cv-chips" id="cvChips">${keys.map((k) => `<button type="button" class="${k === cur ? 'on' : ''}" data-table="${k}">${esc(C.TABLES[k].label)}</button>`).join('')}</div>
        <h3>${esc(t.label)}</h3>
        <div class="cv-scroll"><table class="cv-table cv-ref"><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        ${t.note ? `<p class="cv-note">${esc(t.note)}</p>` : ''}`;
    }

    /* ------------------------------------------------------------ the tab */
    let body = root.querySelector('#cvBody');
    function open(next, scroll) {
      tab = next; store.tab = next; save();
      tabsEl.querySelectorAll('[data-cv]').forEach((b) => { const on = b.dataset.cv === next; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      const fresh = body.cloneNode(false); body.replaceWith(fresh); body = fresh;   /* a fresh box carries no old listeners */
      if (next === 'formulas') { body.innerHTML = formulasHtml(); bindFormulasOn(body); }
      else if (next === 'tables') { body.innerHTML = tablesHtml(); bindTablesOn(body); }
      else if (next === 'viscosity') { body.innerHTML = unitBlock('kinematic', 'Kinematic viscosity') + unitBlock('dynamic', 'Dynamic viscosity'); bindUnitsOn(body); }
      else if (next === 'angle') { body.innerHTML = unitBlock('angle', '') + positionBlock(); bindUnitsOn(body); bindPositionOn(body); }
      else { body.innerHTML = unitBlock(next, ''); bindUnitsOn(body); }
      if (scroll) top();
    }

    function bindUnitsOn(el) {
      el.querySelectorAll('.cv-unit').forEach((b) => { fillUnit(b); b.addEventListener('input', () => fillUnit(b)); b.addEventListener('change', () => fillUnit(b)); });
      el.addEventListener('click', copyHandler);
    }
    function copyHandler(e) {
      const c = e.target.closest('[data-copy]'); if (!c) return;
      try { navigator.clipboard.writeText(c.dataset.copy); toast('Copied ' + c.dataset.copy); } catch (er) { /* clipboard blocked */ }
    }
    function bindTablesOn(el) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-table]'); if (!b) return;
        store.table = b.dataset.table; save();
        el.innerHTML = tablesHtml();
      });
    }
    function bindFormulasOn(el) {
      const run = (card) => {
        const f = C.FORMULAS.find((x) => x.id === card.dataset.f);
        const raw = {}; card.querySelectorAll('[data-k]').forEach((i) => { raw[i.dataset.k] = i.value; });
        const res = C.runFormula(f, raw);
        card.querySelector('[data-out]').innerHTML = res && res.length
          ? res.map((r) => `<div class="cv-res"><span>${esc(r[0])}</span><b data-copy="${esc(fmt(r[1], r[3]))}">${esc(fmt(r[1], r[3]))}</b><i>${esc(r[2] || '')}</i></div>`).join('')
          : '<div class="cv-res cv-res-empty">Fill in the boxes above.</div>';
      };
      el.querySelectorAll('.cv-card').forEach((c) => { run(c); c.addEventListener('input', () => run(c)); });
      el.addEventListener('click', copyHandler);
      const btn = el.querySelector('#cvVessel');
      if (btn) btn.onclick = async () => {
        const v = await loadVessel();
        if (!v) { toast('Select an active vessel first (Vessel Setup).'); return; }
        let n = 0;
        C.FORMULAS.forEach((f) => {
          const card = el.querySelector('.cv-card[data-f="' + f.id + '"]'); if (!card) return;
          f.in.forEach((d) => {
            const key = d[3]; if (!key) return;
            const val = v[key]; if (val == null || val === '') return;
            const inp = card.querySelector('[data-k="' + d[0] + '"]'); if (inp) { inp.value = String(val); n++; }
          });
          run(card);
        });
        toast(n ? 'Filled ' + n + ' boxes from ' + (v.name || 'the vessel') : 'The vessel has no engine data yet.');
      };
    }
    function bindPositionOn(el) {
      const q = (k) => el.querySelector('[data-pos="' + k + '"]');
      const num = (k) => { const v = parseFloat(String(q(k).value).replace(',', '.')); return isFinite(v) ? v : 0; };
      const setDm = (dd) => { const dm = C.ddToDm(dd); q('dm-d').value = dm.deg; q('dm-m').value = String(parseFloat(dm.min.toFixed(4))); q('dm-h').value = dd < 0 ? '-1' : '1'; };
      const setDms = (dd) => { const d = C.ddToDms(dd); q('dms-d').value = d.deg; q('dms-m').value = d.min; q('dms-s').value = String(parseFloat(d.sec.toFixed(2))); q('dms-h').value = dd < 0 ? '-1' : '1'; };
      q('dd').addEventListener('input', () => { const v = parseFloat(String(q('dd').value).replace(',', '.')); if (isFinite(v)) { setDm(v); setDms(v); } });
      ['dm-d', 'dm-m', 'dm-h'].forEach((k) => q(k).addEventListener('input', () => { const dd = C.dmsToDd(num('dm-d'), num('dm-m'), 0, Number(q('dm-h').value)); q('dd').value = fmt(dd, 6); setDms(dd); }));
      ['dms-d', 'dms-m', 'dms-s', 'dms-h'].forEach((k) => q(k).addEventListener('input', () => { const dd = C.dmsToDd(num('dms-d'), num('dms-m'), num('dms-s'), Number(q('dms-h').value)); q('dd').value = fmt(dd, 6); setDm(dd); }));
    }

    tabsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-cv]'); if (b) open(b.dataset.cv, true); });
    open(tab, false);
  }
};

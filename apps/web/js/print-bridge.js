/**
 * Top-level print delivery for ChEng AIO.
 *
 * Embedded Voyage/Tank iframes post a full HTML document here. On Android the
 * Capacitor WebView has no window.print(), so we call ChengAndroidPrint
 * (PrintManager). On desktop/Electron we open a hidden iframe in this top
 * window and call the system printer dialog — never window.open preview.
 */
(function installChengAioPrintBridge() {
  if (window.__chengAioPrintBridgeInstalled) return;
  window.__chengAioPrintBridgeInstalled = true;

  /* printed: true when the sheet really went to the printer (not when the preview was only closed). The page that asked
     uses it to start its steps again from the first one. */
  function notifyDone(source, printed) {
    try {
      if (source && source !== window) {
        source.postMessage({ type: 'chengaio-print-done', printed: !!printed }, '*');
      }
    } catch (_) { /* ignore */ }
    try {
      window.dispatchEvent(new CustomEvent('chengaio-print-done', { detail: { printed: !!printed } }));
    } catch (_) { /* ignore */ }
  }

  function printViaHiddenIframe(html, title, source) {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    const text = String(html || '');
    /* Capacity book marks the body printing-calib. A named landscape page
       left in a portrait tank-summary sheet must not flip the job. */
    const landscape = /<body[^>]*\bprinting-calib\b/i.test(text)
      || /@page\s*\{\s*size\s*:\s*A4\s+landscape/i.test(text);
    const box = landscape ? 'width:297mm;height:210mm' : 'width:210mm;height:297mm';
    /* Keep a tiny on-screen box — fully off-screen/opacity-0 iframes often never print. */
    iframe.style.cssText =
      'position:fixed;right:0;bottom:0;' + box + ';border:0;opacity:0.01;z-index:-1;pointer-events:none;';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    doc.open();
    doc.write(html);
    doc.close();
    if (title) {
      try { doc.title = title; } catch (_) { /* ignore */ }
    }
    const win = iframe.contentWindow;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { win.removeEventListener('afterprint', finish); } catch (_) { /* ignore */ }
      try { window.removeEventListener('afterprint', finish); } catch (_) { /* ignore */ }
      try { iframe.remove(); } catch (_) { /* ignore */ }
      notifyDone(source, true);
    };
    try { win.addEventListener('afterprint', finish); } catch (_) { /* ignore */ }
    try { window.addEventListener('afterprint', finish); } catch (_) { /* ignore */ }
    const kick = () => {
      try {
        win.focus();
        win.print();
      } catch (err) {
        console.warn('AIO print iframe failed', err);
        finish();
        return;
      }
      setTimeout(finish, 120000);
    };
    /* Prefer immediate print (keeps gesture when message was sync from click). */
    try { kick(); } catch (_) { setTimeout(kick, 50); }
  }

  function sendToPrinter(html, title, source) {
    const job = title || 'ChEng AIO';
    const text = String(html || '');
    try {
      if (window.ChengAndroidPrint) {
        const bridge = window.ChengAndroidPrint;
        if (typeof bridge.beginPrintJob === 'function'
          && typeof bridge.appendPrintChunk === 'function'
          && typeof bridge.finishPrintJob === 'function') {
          const CHUNK = 200000;
          bridge.beginPrintJob(String(job), text.length);
          for (let i = 0; i < text.length; i += CHUNK) {
            bridge.appendPrintChunk(text.slice(i, i + CHUNK));
          }
          bridge.finishPrintJob();
          setTimeout(() => notifyDone(source, true), 1500);
          return;
        }
        if (typeof bridge.printHtml === 'function') {
          bridge.printHtml(text, String(job));
          setTimeout(() => notifyDone(source, true), 1500);
          return;
        }
      }
    } catch (err) {
      console.warn('Android PrintManager bridge failed', err);
    }
    printViaHiddenIframe(text, job, source);
  }

  /* ---------- Print preview ----------
     Every printout of the suite (Voyage, Tanks, e-ORB, plans, reports) arrives here as a finished HTML document.
     It is shown first on paper-sized sheets, zoomable with Ctrl + mouse wheel or a two-finger pinch, and goes to the
     printer only when Print is pressed. Closing it sends nothing. */
  const PX_MM = 96 / 25.4;
  let previewEl = null;

  function ensurePreviewStyles() {
    if (document.getElementById('chengPrintPreviewCss')) return;
    const st = document.createElement('style');
    st.id = 'chengPrintPreviewCss';
    st.textContent = `
#chengPrintPreview{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#2b2f36;color:#e8ecf2;font:14px/1.3 system-ui,Segoe UI,Roboto,sans-serif}
#chengPrintPreview .pp-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;background:#1b1e24;border-bottom:1px solid #3d424c}
#chengPrintPreview .pp-title{font-weight:600;margin-right:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:36vw}
#chengPrintPreview .pp-info{opacity:.75;font-size:12.5px;white-space:nowrap}
#chengPrintPreview button{min-height:40px;min-width:40px;padding:6px 12px;border-radius:8px;border:1px solid #4a505c;background:#2f343d;color:inherit;font:inherit;cursor:pointer}
#chengPrintPreview button:hover{background:#3a404b}
#chengPrintPreview button.pp-primary{background:#d9a441;border-color:#d9a441;color:#1b1608;font-weight:700}
#chengPrintPreview .pp-zoom{display:flex;align-items:center;gap:4px}
#chengPrintPreview .pp-pct{min-width:54px;text-align:center;font-variant-numeric:tabular-nums}
#chengPrintPreview .pp-hint{padding:5px 12px;background:#23272e;border-bottom:1px solid #3d424c;font-size:12.5px;opacity:.85}
#chengPrintPreview .pp-stage{flex:1;min-height:0;overflow:auto;padding:16px;touch-action:pan-x pan-y;-webkit-overflow-scrolling:touch}
#chengPrintPreview .pp-box{position:relative;margin:0 auto;background:#fff;box-shadow:0 4px 22px rgba(0,0,0,.55)}
#chengPrintPreview iframe{position:absolute;left:0;top:0;border:0;background:#fff;transform-origin:0 0;pointer-events:none}
@media (max-width:640px){#chengPrintPreview .pp-title{max-width:100%;flex-basis:100%}}
`;
    document.head.appendChild(st);
  }

  function closePreview() {
    if (!previewEl) return;
    const el = previewEl; previewEl = null;
    try { document.removeEventListener('keydown', el._onKey, true); } catch (_) { /* ignore */ }
    try { el.remove(); } catch (_) { /* ignore */ }
  }

  function showPreview(html, title, source) {
    ensurePreviewStyles();
    if (previewEl) { const prevSource = previewEl._source; closePreview(); notifyDone(prevSource); }
    const text = String(html || '');
    const landscape = /<body[^>]*\bprinting-calib\b/i.test(text)
      || /@page\s*\{\s*size\s*:\s*A4\s+landscape/i.test(text);
    const pageW = Math.round((landscape ? 297 : 210) * PX_MM), pageH = Math.round((landscape ? 210 : 297) * PX_MM);
    const root = document.createElement('div');
    root.id = 'chengPrintPreview';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Print preview');
    root._source = source;
    root.innerHTML = `
      <div class="pp-bar">
        <div class="pp-title"></div>
        <span class="pp-info" data-pp="info"></span>
        <div class="pp-zoom" role="group" aria-label="Zoom">
          <button type="button" data-pp="out" title="Zoom out (Ctrl + mouse wheel down, or pinch in)" aria-label="Zoom out">&minus;</button>
          <span class="pp-pct" data-pp="pct" aria-live="polite">100%</span>
          <button type="button" data-pp="in" title="Zoom in (Ctrl + mouse wheel up, or pinch out)" aria-label="Zoom in">+</button>
          <button type="button" data-pp="fit" title="Fit the sheet to the screen width">Fit</button>
          <button type="button" data-pp="actual" title="Show at actual paper size (100%)">100%</button>
        </div>
        <button type="button" class="pp-primary" data-pp="print" title="Send to the printer or save as PDF">Print</button>
        <button type="button" data-pp="close" title="Close without printing (Esc)">Close</button>
      </div>
      <div class="pp-hint">Zoom: hold <b>Ctrl</b> and turn the mouse wheel, or <b>pinch</b> with two fingers on a touch screen. Scroll to see every sheet.</div>
      <div class="pp-stage" data-pp="stage"><div class="pp-box" data-pp="box"><iframe title="Printout preview" data-pp="frame"></iframe></div></div>`;
    root.querySelector('.pp-title').textContent = title || 'Print preview';
    const q = (n) => root.querySelector('[data-pp="' + n + '"]');
    const stage = q('stage'), box = q('box'), frame = q('frame'), pct = q('pct'), info = q('info');
    let zoom = 1, contentH = pageH;
    const clamp = (z) => Math.max(0.25, Math.min(4, z));
    const apply = (z, anchor) => {
      const old = zoom; zoom = clamp(z);
      let ax = 0, ay = 0, px = 0, py = 0;
      if (anchor) { const r = stage.getBoundingClientRect(); ax = anchor.x - r.left; ay = anchor.y - r.top; px = (stage.scrollLeft + ax) / old; py = (stage.scrollTop + ay) / old; }
      box.style.width = Math.round(pageW * zoom) + 'px';
      box.style.height = Math.round(contentH * zoom) + 'px';
      frame.style.width = pageW + 'px'; frame.style.height = contentH + 'px';
      frame.style.transform = 'scale(' + zoom + ')';
      pct.textContent = Math.round(zoom * 100) + '%';
      if (anchor) { stage.scrollLeft = px * zoom - ax; stage.scrollTop = py * zoom - ay; }
    };
    const fitZoom = () => clamp(Math.min(1.6, (stage.clientWidth - 32) / pageW));
    frame.addEventListener('load', () => {
      try {
        const d = frame.contentDocument;
        contentH = Math.max(pageH, d.documentElement.scrollHeight, d.body ? d.body.scrollHeight : 0);
        const sheets = Math.max(1, Math.round(contentH / pageH));
        info.textContent = sheets + (sheets === 1 ? ' sheet' : ' sheets') + ' · A4 ' + (landscape ? 'landscape' : 'portrait');
      } catch (_) { /* keep the default height */ }
      apply(fitZoom());
    });
    frame.srcdoc = text;
    stage.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      apply(zoom * Math.exp(-e.deltaY * 0.0018), { x: e.clientX, y: e.clientY });
    }, { passive: false });
    let pinch = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    stage.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: zoom }; }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !pinch) return;
      e.preventDefault();
      const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      apply(pinch.z * dist(e.touches) / pinch.d, { x: cx, y: cy });
    }, { passive: false });
    stage.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; }, { passive: true });
    const centre = () => { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    q('in').addEventListener('click', () => apply(zoom * 1.2, centre()));
    q('out').addEventListener('click', () => apply(zoom / 1.2, centre()));
    q('fit').addEventListener('click', () => apply(fitZoom()));
    q('actual').addEventListener('click', () => apply(1));
    q('close').addEventListener('click', () => { closePreview(); notifyDone(source); });
    q('print').addEventListener('click', () => { closePreview(); sendToPrinter(text, title, source); });
    root._onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closePreview(); notifyDone(source); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); apply(zoom * 1.2, centre()); }
      else if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); apply(zoom / 1.2, centre()); }
      else if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); apply(fitZoom()); }
    };
    document.addEventListener('keydown', root._onKey, true);
    window.addEventListener('resize', () => { if (previewEl === root && zoom <= fitZoom() + 0.001) apply(fitZoom()); });
    document.body.appendChild(root);
    previewEl = root;
    apply(fitZoom());
    setTimeout(() => { try { q('print').focus(); } catch (_) { /* ignore */ } }, 50);
  }

  function printHtmlDocument(html, title, source) { showPreview(html, title, source); }

  window.ChengAioPrint = {
    printHtmlDocument: (html, title) => printHtmlDocument(html, title, null),
    /* straight to the printer, no preview (tests, or a caller that has shown its own preview) */
    printHtmlDocumentNow: (html, title) => sendToPrinter(html, title, null),
  };

  window.addEventListener('message', (ev) => {
    const msg = ev.data || {};
    if (msg.type !== 'chengaio-print' || typeof msg.html !== 'string') return;
    printHtmlDocument(msg.html, msg.title, ev.source);
  });
})();

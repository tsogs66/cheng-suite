/* A question with OK / Cancel drawn by the page: askConfirm(message, okLabel) -> Promise<boolean>.
   The browser's own confirm() is refused (it answers "no") inside some embedded frames and apps, so a button that asks first
   would silently do nothing. Enter answers yes, Escape and a tap outside answer no, line breaks in the message are kept, and
   focus goes back to where it was. A page that already defines askConfirm keeps its own. */
(function (root) {
  'use strict';
  if (typeof root.askConfirm === 'function') return;
  function askConfirm(message, okLabel) {
    return new Promise(function (resolve) {
      var doc = root.document;
      var before = doc.activeElement;
      var ov = doc.createElement('div');
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
      ov.setAttribute('data-ask-confirm', '');
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483100;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;';
      ov.innerHTML = '<div style="background:#13283b;color:#fff;padding:18px 20px;border-radius:10px;max-width:460px;width:calc(100% - 32px);box-shadow:0 10px 40px rgba(0,0,0,.5);font:15px/1.4 system-ui,Segoe UI,sans-serif">' +
        '<p style="margin:0 0 14px;line-height:1.4;white-space:pre-line"></p>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end">' +
        '<button type="button" data-a="no" style="min-height:44px;padding:0 16px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;font:inherit;cursor:pointer">Cancel</button>' +
        '<button type="button" data-a="yes" style="min-height:44px;padding:0 16px;border-radius:8px;border:1px solid #4f9cd6;background:#2a6fa8;color:#fff;font:inherit;font-weight:600;cursor:pointer"></button>' +
        '</div></div>';
      var yes = ov.querySelector('[data-a="yes"]');
      var no = ov.querySelector('[data-a="no"]');
      ov.querySelector('p').textContent = String(message == null ? '' : message);
      yes.textContent = okLabel || 'OK';
      function done(v) {
        doc.removeEventListener('keydown', onKey, true);
        ov.remove();
        try { if (before && before.focus && doc.contains(before)) before.focus(); } catch (e) { /* ignore */ }
        resolve(v);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(doc.activeElement === no ? false : true); }
        else if (e.key === 'Tab') { e.preventDefault(); (doc.activeElement === yes ? no : yes).focus(); }
      }
      ov.addEventListener('click', function (e) {
        var a = e.target.dataset && e.target.dataset.a;
        if (a) done(a === 'yes'); else if (e.target === ov) done(false);
      });
      doc.addEventListener('keydown', onKey, true);
      doc.body.appendChild(ov);
      yes.focus();
    });
  }
  root.askConfirm = askConfirm;
}(typeof window !== 'undefined' ? window : this));

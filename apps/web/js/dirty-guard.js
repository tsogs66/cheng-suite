/* Unsaved-edit guard. Leaving a page that holds typing the program would lose (a form that was never saved) asks first:
   Stay here / Save and leave / Leave without saving. Pages with nothing typed, and pages whose work the program already
   keeps (the Log Entry draft), never ask.

   Three parts, all in this file so the shell and the pages agree:
   - ChengDirty.watch(container, {label, save}): remembers what a form held when it was opened or last saved and says it is
     dirty only when a value now differs (a prefilled value, or typing that was put back, is not an edit).
   - ChengDirty.register(id, spec) / installFrame(spec): a native module, or a page inside a frame, tells the guard whether
     it is dirty ({isDirty(), label, save()}). The shell asks the open frame by message ("chengaio-dirty-query").
   - ChengDirty.confirmLeave({module, frame}): the shell calls it before it leaves; resolves true when it may go on. */
(function (root) {
  'use strict';
  if (root.ChengDirty) return;
  var natives = {};
  var QUERY_MS = 700;

  function valueOf(el) {
    var t = (el.type || '').toLowerCase();
    if (t === 'checkbox' || t === 'radio') return el.checked ? '1' : '0';
    return String(el.value == null ? '' : el.value);
  }
  function fieldsOf(container) {
    var out = [];
    if (!container || !container.querySelectorAll) return out;
    var list = container.querySelectorAll('input, select, textarea');
    for (var i = 0; i < list.length; i++) {
      var el = list[i], t = (el.type || '').toLowerCase();
      if (t === 'file' || t === 'button' || t === 'submit' || t === 'reset' || t === 'hidden') continue;
      if (el.closest && el.closest('[data-dirty-ignore]')) continue;
      out.push(el);
    }
    return out;
  }
  function snapshotOf(container) {
    var snap = {}, seen = {};
    fieldsOf(container).forEach(function (el, i) {
      var name = el.id || el.name || '';
      var key = name ? name : '#' + i;
      if (name) { seen[name] = (seen[name] || 0) + 1; if (seen[name] > 1) key = name + '#' + seen[name]; }
      snap[key] = valueOf(el);
    });
    return snap;
  }
  /** A form's dirty test. containerOrGetter may be an element or a function returning it (pages that redraw). */
  function watch(containerOrGetter, opts) {
    opts = opts || {};
    var get = typeof containerOrGetter === 'function' ? containerOrGetter : function () { return containerOrGetter; };
    var base = null;
    var handle = {
      label: opts.label || 'this page',
      rebase: function () { base = snapshotOf(get()); },
      isDirty: function () {
        var c = get();
        if (!c || !c.isConnected) return false;
        if (base == null) { base = snapshotOf(c); return false; }
        /* Only fields that were there when the form was opened count: one added later (a block filled in a moment after the page
           opened) is not something the person typed. */
        var now = snapshotOf(c), k;
        for (k in base) if (Object.prototype.hasOwnProperty.call(base, k) && Object.prototype.hasOwnProperty.call(now, k) && base[k] !== now[k]) return true;
        return false;
      },
      save: opts.save || null
    };
    return handle;
  }

  function register(id, spec) { natives[id] = spec; }
  function unregister(id) { delete natives[id]; }

  /* ---- the question ---- */
  function ask(message, canSave) {
    return new Promise(function (resolve) {
      var doc = root.document, before = doc.activeElement;
      var ov = doc.createElement('div');
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('data-dirty-dialog', '');
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483200;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;';
      var btn = 'min-height:44px;padding:0 16px;border-radius:8px;font:inherit;cursor:pointer;';
      ov.innerHTML = '<div style="background:#13283b;color:#fff;padding:18px 20px;border-radius:10px;max-width:480px;width:calc(100% - 32px);box-shadow:0 10px 40px rgba(0,0,0,.5);font:15px system-ui,sans-serif">' +
        '<p style="margin:0 0 14px;line-height:1.45;white-space:pre-line"></p>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">' +
        '<button type="button" data-a="discard" style="' + btn + 'border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff">Leave without saving</button>' +
        (canSave ? '<button type="button" data-a="save" style="' + btn + 'border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff">Save and leave</button>' : '') +
        '<button type="button" data-a="stay" style="' + btn + 'border:1px solid #4f9cd6;background:#2a6fa8;color:#fff;font-weight:600">Stay here</button>' +
        '</div></div>';
      ov.querySelector('p').textContent = message;
      function done(v) {
        doc.removeEventListener('keydown', onKey, true);
        ov.remove();
        try { if (before && before.focus && doc.contains(before)) before.focus(); } catch (e) { /* ignore */ }
        resolve(v);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done('stay'); } }
      ov.addEventListener('click', function (e) { var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a'); if (a) done(a); else if (e.target === ov) done('stay'); });
      doc.addEventListener('keydown', onKey, true);
      doc.body.appendChild(ov);
      var stay = ov.querySelector('[data-a="stay"]'); if (stay) stay.focus();
    });
  }

  /* ---- a page inside a frame answers the shell ---- */
  function installFrame(spec) {
    if (!root.parent || root.parent === root || root.__chengDirtyFrame) return;
    root.__chengDirtyFrame = spec;
    root.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object') return;
      var reply = function (o) { try { ev.source.postMessage(Object.assign({ nonce: d.nonce || '' }, o), '*'); } catch (e) { /* gone */ } };
      if (d.type === 'chengaio-dirty-query') {
        var r = null;
        try { r = spec.isDirty(); } catch (e) { r = null; }
        reply({ type: 'chengaio-dirty-reply', dirty: !!(r && r.dirty), label: (r && r.label) || '', canSave: !!(r && r.canSave) });
      } else if (d.type === 'chengaio-dirty-save') {
        Promise.resolve().then(function () { return spec.save ? spec.save() : false; }).then(function (ok) {
          reply({ type: 'chengaio-dirty-saved', ok: ok !== false });
        }).catch(function () { reply({ type: 'chengaio-dirty-saved', ok: false }); });
      }
    });
  }

  /* ---- the shell side ---- */
  function exchange(frame, out, replyType) {
    return new Promise(function (resolve) {
      var win = frame && frame.contentWindow;
      if (!win) { resolve(null); return; }
      var nonce = 'dg' + Math.random().toString(36).slice(2);
      var timer = setTimeout(function () { root.removeEventListener('message', on); resolve(null); }, QUERY_MS);
      function on(ev) {
        var d = ev && ev.data;
        if (!d || d.type !== replyType || d.nonce !== nonce) return;
        clearTimeout(timer); root.removeEventListener('message', on); resolve(d);
      }
      root.addEventListener('message', on);
      try { win.postMessage(Object.assign({ nonce: nonce }, out), '*'); } catch (e) { clearTimeout(timer); root.removeEventListener('message', on); resolve(null); }
    });
  }
  async function check(ctx) {
    ctx = ctx || {};
    var n = natives[ctx.module];
    if (n) {
      var d = false;
      try { d = !!n.isDirty(); } catch (e) { d = false; }
      if (d) return { dirty: true, label: n.label || 'this page', canSave: typeof n.save === 'function', save: n.save ? function () { return Promise.resolve(n.save()).then(function (ok) { return ok !== false; }); } : null };
    }
    if (ctx.frame) {
      var r = await exchange(ctx.frame, { type: 'chengaio-dirty-query' }, 'chengaio-dirty-reply');
      if (r && r.dirty) return { dirty: true, label: r.label || 'this page', canSave: !!r.canSave, save: r.canSave ? function () { return exchange(ctx.frame, { type: 'chengaio-dirty-save' }, 'chengaio-dirty-saved').then(function (a) { return !!(a && a.ok); }); } : null };
    }
    return { dirty: false };
  }
  /** Resolves true when the shell may leave. */
  async function confirmLeave(ctx) {
    var c = await check(ctx);
    if (!c.dirty) return true;
    var choice = await ask('You have unsaved changes in ' + c.label + '.\n\nIf you leave now they will be lost.', !!c.canSave);
    if (choice === 'discard') return true;
    if (choice === 'save' && c.save) {
      var ok = false;
      try { ok = await c.save(); } catch (e) { ok = false; }
      if (!ok && root.alert) root.alert('The changes could not be saved, so you are still on the page.');
      return !!ok;
    }
    return false;
  }
  /* Closing the window with a dirty native form: the browser's own prompt. */
  root.addEventListener('beforeunload', function (e) {
    for (var id in natives) {
      var n = natives[id], d = false;
      try { d = !!n.isDirty(); } catch (x) { d = false; }
      if (d) { e.preventDefault(); e.returnValue = ''; return ''; }
    }
  });

  root.ChengDirty = { watch: watch, register: register, unregister: unregister, installFrame: installFrame, check: check, confirmLeave: confirmLeave, ask: ask, snapshotOf: snapshotOf, _natives: natives };
})(window);

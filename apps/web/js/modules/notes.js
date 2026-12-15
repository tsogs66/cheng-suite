/* Notes and reminders for the active ship. A ticked line appears when the program opens. */
window.ChengProModules = window.ChengProModules || {};

(function () {
  const KEY = 'chengAioNotes:v1';

  function vesselId() {
    try {
      const v = window.ChengPro && ChengPro.vessel && ChengPro.vessel.getActive && ChengPro.vessel.getActive();
      return v && v.id ? String(v.id) : '';
    } catch (e) {
      return '';
    }
  }

  function loadAll() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((n) => n && n.id) : [];
    } catch (e) {
      return [];
    }
  }

  function saveAll(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
  }

  function forVessel(list) {
    const id = vesselId();
    return list.filter((n) => String(n.vesselId || '') === id);
  }

  function uid() {
    return 'n-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function deadlineState(value) {
    if (!value) return '';
    const t = new Date(value).getTime();
    if (Number.isNaN(t)) return '';
    const now = Date.now();
    if (t < now) return 'overdue';
    if (t - now < 24 * 60 * 60 * 1000) return 'soon';
    return 'later';
  }

  function deadlineLabel(value) {
    if (!value) return 'No deadline';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'No deadline';
    const when = d.toLocaleString([], {
      year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });
    const state = deadlineState(value);
    if (state === 'overdue') return 'Overdue · ' + when;
    if (state === 'soon') return 'Due within a day · ' + when;
    return 'Deadline · ' + when;
  }

  function sortNotes(list) {
    return list.slice().sort((a, b) => {
      const ae = a.deadline ? new Date(a.deadline).getTime() : Infinity;
      const be = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      const an = Number.isNaN(ae) ? Infinity : ae;
      const bn = Number.isNaN(be) ? Infinity : be;
      if (an !== bn) return an - bn;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }

  function R() { return window.ChengReminders; }

  function reminderHint() {
    const how = R() ? R().platform() : 'web';
    if (how === 'android') return 'The alarm is set with the phone, so it rings with this app closed. The note is put in the calendar for you (the phone asks for calendar access the first time), and editing the note updates that same entry.';
    if (how === 'desktop') return 'The alarm shows on screen and as a Windows notification while this program is running. The calendar entry opens in your calendar program and alerts you even when this program is closed.';
    return 'Needs a deadline. The alarm rings while this page is open; the calendar entry is a file to open in your calendar.';
  }

  function reminderBadges(n) {
    if (!R() || !n.deadline) return '';
    const w = R().wants(n);
    const bits = [];
    if (w.calendar) bits.push('Calendar');
    if (w.alarm) bits.push('Alarm' + (R().leadMin(n) ? ' · ' + R().leadWords(R().leadMin(n)).toLowerCase() : ''));
    return bits.length ? '<div class="note-badges">' + bits.map((b) => '<span class="note-badge">' + esc(b) + '</span>').join('') + '</div>' : '';
  }

  function vesselName() {
    try {
      const v = window.ChengPro && ChengPro.vessel && ChengPro.vessel.getActive && ChengPro.vessel.getActive();
      return v && v.name ? String(v.name) : '';
    } catch (e) { return ''; }
  }

  /** Alarms are kept for every ship, so one set on another ship still rings. */
  function syncAlarms() {
    if (R()) R().syncAlarms(loadAll());
  }

  function ensureStyle() {
    if (document.getElementById('cheng-notes-style')) return;
    const style = document.createElement('style');
    style.id = 'cheng-notes-style';
    style.textContent = [
      '.note-lead{margin:0 0 12px;color:var(--muted,#a9a292);line-height:1.5;}',
      '.note-form{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:12px;}',
      '.note-form .span2{grid-column:1 / -1;}',
      '.note-form textarea{min-height:88px;resize:vertical;width:100%;box-sizing:border-box;}',
      '.note-form input[type="text"],.note-form input[type="datetime-local"]{width:100%;box-sizing:border-box;}',
      '.note-check{display:flex;align-items:flex-start;gap:10px;min-height:44px;line-height:1.4;}',
      '.note-check input{width:20px;height:20px;margin-top:2px;flex:0 0 auto;}',
      '.note-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:start;padding:12px 0;border-top:1px solid var(--line,rgba(255,255,255,.12));}',
      '.note-main{min-width:0;}',
      '.note-main strong{display:block;line-height:1.35;}',
      '.note-main p{margin:4px 0 0;white-space:pre-wrap;line-height:1.45;color:var(--muted,#a9a292);}',
      '.note-when{margin-top:6px;font-size:12px;letter-spacing:.02em;}',
      '.note-when.overdue{color:var(--danger,#e06a4c);font-weight:700;}',
      '.note-when.soon{color:var(--brass,#c99a53);font-weight:700;}',
      '.note-actions{display:flex;flex-direction:column;gap:6px;}',
      '.note-when-box{border:1px solid var(--line,rgba(255,255,255,.12));border-radius:10px;padding:8px 12px 10px;margin:0;display:grid;gap:4px;}',
      '.note-when-box legend{padding:0 6px;font-size:12px;letter-spacing:.04em;color:var(--muted,#a9a292);}',
      '.note-when-box select{width:100%;box-sizing:border-box;min-height:44px;}',
      '.note-badges{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}',
      '.note-badge{font-size:11px;letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:999px;border:1px solid var(--brass,#c99a53);color:var(--brass,#c99a53);}',
      '.note-status{min-height:1.2em;}',
      '.note-empty{margin:8px 0 0;}',
      '.note-pop{position:fixed;inset:0;z-index:8000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(4,10,18,.62);}',
      '.note-pop-card{width:min(560px,100%);max-height:min(80vh,720px);overflow:auto;background:var(--panel-solid,#122238);color:var(--text,#e9e4d6);border:1px solid var(--line-strong,rgba(255,255,255,.28));border-radius:14px;padding:16px 16px 14px;box-shadow:0 18px 50px rgba(0,0,0,.35);}',
      '.note-pop-card h2{margin:0 0 6px;}',
      '.note-pop-item{padding:10px 0;border-top:1px solid var(--line,rgba(255,255,255,.12));}',
      '.note-pop-item p{margin:4px 0 0;white-space:pre-wrap;}',
      '@media (max-width:700px){.note-form{grid-template-columns:1fr;}.note-row{grid-template-columns:auto minmax(0,1fr);}.note-actions{grid-column:1 / -1;flex-direction:row;flex-wrap:wrap;}}'
    ].join('');
    document.head.appendChild(style);
  }

  function say(host, text) {
    host.dataset.status = text;
    const el = host.querySelector('#noteStatus');
    if (el) el.textContent = text;
  }

  function report(host) {
    return (res) => say(host, res.ok ? res.detail : 'Calendar: ' + res.detail);
  }

  function paint(host) {
    if (!host) return;
    ensureStyle();
    const editing = host.dataset.editId || '';
    const all = loadAll();
    const mine = sortNotes(forVessel(all));
    const current = mine.find((n) => n.id === editing) || null;
    const remindCount = mine.filter((n) => n.remind).length;
    host.innerHTML =
      '<p class="note-lead">Save a note for this ship. Tick <b>Show when the program opens</b> and it is listed at startup, with its deadline.</p>' +
      '<form class="note-form" id="noteForm">' +
        '<div class="field"><label for="noteTitle">Title</label><input id="noteTitle" type="text" maxlength="160" value="' + esc(current ? current.title : '') + '" placeholder="Survey, certificate, spare, call"></div>' +
        '<div class="field"><label for="noteDeadline">Deadline</label><input id="noteDeadline" type="datetime-local" value="' + esc(current && current.deadline ? current.deadline : '') + '"></div>' +
        '<div class="field span2"><label for="noteBody">Note</label><textarea id="noteBody" maxlength="4000" placeholder="What has to be done">' + esc(current ? current.body : '') + '</textarea></div>' +
        '<label class="note-check span2"><input id="noteRemind" type="checkbox"' + ((current ? current.remind : true) ? ' checked' : '') + '><span>Show when the program opens</span></label>' +
        '<fieldset class="note-when-box span2"><legend>At the deadline</legend>' +
          '<label class="note-check"><input id="noteCalendar" type="checkbox"' + (current && current.calendar ? ' checked' : '') + '><span>Add to the calendar</span></label>' +
          '<label class="note-check"><input id="noteAlarm" type="checkbox"' + (current && current.alarm ? ' checked' : '') + '><span>Sound an alarm</span></label>' +
          '<div class="field"><label for="noteLead">Alert</label><select id="noteLead">' +
            R().LEADS.map((l) => '<option value="' + l.min + '"' + (current && R().leadMin(current) === l.min ? ' selected' : '') + '>' + esc(l.label) + '</option>').join('') +
          '</select></div>' +
          '<p class="hint" id="noteReminderHint">' + esc(reminderHint()) + '</p>' +
        '</fieldset>' +
        '<div class="form-actions span2"><button type="submit" class="btn primary" id="noteSave">' + (current ? 'Save changes' : 'Save note') + '</button><button type="button" class="btn" id="noteClear">Clear</button></div>' +
      '</form>' +
      '<p class="note-status hint" id="noteStatus" role="status" aria-live="polite">' + esc(host.dataset.status || '') + '</p>' +
      '<p class="hint">' + remindCount + (remindCount === 1 ? ' reminder appears' : ' reminders appear') + ' when this program opens.</p>' +
      '<div id="noteList"></div>';
    const list = host.querySelector('#noteList');
    if (!mine.length) {
      list.innerHTML = '<p class="note-empty hint">No notes for this ship yet.</p>';
    } else {
      list.innerHTML = mine.map((n) => {
        const state = deadlineState(n.deadline);
        return '<article class="note-row">' +
          '<label class="note-check"><input type="checkbox" data-remind="' + esc(n.id) + '"' + (n.remind ? ' checked' : '') + '><span>Show at open</span></label>' +
          '<div class="note-main"><strong>' + esc(n.title || 'Note') + '</strong>' +
            (n.body ? '<p>' + esc(n.body) + '</p>' : '') +
            '<div class="note-when ' + state + '">' + esc(deadlineLabel(n.deadline)) + '</div>' +
            reminderBadges(n) + '</div>' +
          '<div class="note-actions">' +
            (n.deadline ? '<button type="button" class="btn" data-calendar="' + esc(n.id) + '">Add to calendar</button>' : '') +
            '<button type="button" class="btn" data-edit="' + esc(n.id) + '">Edit</button>' +
            '<button type="button" class="btn danger" data-delete="' + esc(n.id) + '">Delete</button></div>' +
        '</article>';
      }).join('');
    }

    /* Leaving Notes with a note typed but not saved asks first (js/dirty-guard.js). */
    if (window.ChengDirty) {
      const watch = ChengDirty.watch(() => host.querySelector('#noteForm'), { label: 'the note you are writing' });
      watch.rebase();
      host._noteWatch = watch;
      ChengDirty.register('notes', {
        label: 'the note you are writing',
        isDirty: () => watch.isDirty() && !!((host.querySelector('#noteTitle') || {}).value || (host.querySelector('#noteBody') || {}).value),
        save: async () => {
          const f = host.querySelector('#noteForm');
          if (!f) return false;
          const filled = !!(host.querySelector('#noteTitle').value.trim() || host.querySelector('#noteBody').value.trim());
          if (!filled) return false;
          if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true }));
          await new Promise((r) => setTimeout(r, 150));
          return true;
        },
      });
    }

    host.querySelector('#noteForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = host.querySelector('#noteTitle').value.trim();
      const body = host.querySelector('#noteBody').value.trim();
      const deadline = host.querySelector('#noteDeadline').value;
      const remind = host.querySelector('#noteRemind').checked;
      const calendar = host.querySelector('#noteCalendar').checked;
      const alarm = host.querySelector('#noteAlarm').checked;
      const leadMin = Number(host.querySelector('#noteLead').value) || 0;
      if (!title && !body) {
        host.querySelector('#noteTitle').focus();
        return;
      }
      const now = new Date().toISOString();
      const next = loadAll();
      let saved = null;
      let hadCalendar = false;
      if (editing) {
        const row = next.find((n) => n.id === editing);
        if (row) {
          hadCalendar = !!row.calendar;
          row.title = title;
          row.body = body;
          row.deadline = deadline || '';
          row.remind = remind;
          row.calendar = calendar;
          row.alarm = alarm;
          row.leadMin = leadMin;
          row.vesselId = vesselId();
          row.updatedAt = now;
          saved = row;
        }
      } else {
        saved = {
          id: uid(),
          vesselId: vesselId(),
          title: title,
          body: body,
          deadline: deadline || '',
          remind: remind,
          calendar: calendar,
          alarm: alarm,
          leadMin: leadMin,
          createdAt: now,
          updatedAt: now
        };
        next.push(saved);
      }
      saveAll(next);
      syncAlarms();
      delete host.dataset.editId;
      host.dataset.status = editing ? 'Note updated.' : 'Note saved.';
      if (saved && (calendar || alarm) && !deadline) host.dataset.status = 'Saved. Add a deadline to use the calendar or the alarm.';
      paint(host);
      if (saved && calendar && deadline && R()) {
        if (alarm) R().askPermission();
        R().placeInCalendar(saved, { vesselName: vesselName() }).then(report(host));
      } else if (saved && hadCalendar && R()) {
        R().removeFromCalendar(saved.id).then(report(host));
      } else if (saved && alarm && deadline && R()) {
        R().askPermission();
        say(host, 'Alarm set for ' + new Date(R().fireMs(saved)).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + '.');
      }
    });
    host.querySelector('#noteClear').addEventListener('click', () => {
      delete host.dataset.editId;
      paint(host);
    });
    list.addEventListener('click', async (e) => {
      const edit = e.target.closest('[data-edit]');
      const del = e.target.closest('[data-delete]');
      const cal = e.target.closest('[data-calendar]');
      if (cal) {
        const row = mine.find((n) => n.id === cal.getAttribute('data-calendar'));
        if (row && R()) R().placeInCalendar(row, { vesselName: vesselName() }).then(report(host));
      } else if (edit) {
        host.dataset.editId = edit.getAttribute('data-edit');
        paint(host);
        host.querySelector('#noteTitle').focus();
      } else if (del) {
        const id = del.getAttribute('data-delete');
        const row = mine.find((n) => n.id === id);
        const name = row && row.title ? row.title : 'this note';
        if (!await askConfirm('Delete “' + name + '”?')) return;
        saveAll(loadAll().filter((n) => n.id !== id));
        host.dataset.status = 'Note deleted.';
        if (R() && row && row.calendar) R().removeFromCalendar(id);
        syncAlarms();
        if (host.dataset.editId === id) delete host.dataset.editId;
        paint(host);
      }
    });
    list.addEventListener('change', (e) => {
      const box = e.target.closest('[data-remind]');
      if (!box) return;
      const id = box.getAttribute('data-remind');
      const next = loadAll();
      const row = next.find((n) => n.id === id);
      if (!row) return;
      row.remind = box.checked;
      row.updatedAt = new Date().toISOString();
      saveAll(next);
      const hint = host.querySelector('.hint');
      const count = forVessel(next).filter((n) => n.remind).length;
      if (hint) hint.textContent = count + (count === 1 ? ' reminder appears' : ' reminders appear') + ' when this program opens.';
    });
  }

  let prompted = false;

  function promptOnOpen() {
    if (prompted) return;
    prompted = true;
    const due = sortNotes(forVessel(loadAll()).filter((n) => n.remind));
    if (!due.length) return;
    ensureStyle();
    const pop = document.createElement('div');
    pop.className = 'note-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-modal', 'true');
    pop.setAttribute('aria-label', 'Reminders');
    pop.innerHTML =
      '<div class="note-pop-card"><h2>Reminders</h2>' +
      '<p class="note-lead">Ticked notes for this ship. Close leaves them set for the next time the program opens.</p>' +
      due.map((n) => {
        const state = deadlineState(n.deadline);
        return '<div class="note-pop-item"><strong>' + esc(n.title || 'Note') + '</strong>' +
          (n.body ? '<p>' + esc(n.body) + '</p>' : '') +
          '<div class="note-when ' + state + '">' + esc(deadlineLabel(n.deadline)) + '</div>' +
          '<div class="form-actions"><button type="button" class="btn" data-stop="' + esc(n.id) + '">Stop reminding</button></div></div>';
      }).join('') +
      '<div class="form-actions"><button type="button" class="btn" id="notePopClose">Close</button>' +
      '<button type="button" class="btn primary" id="notePopOpen">Open notes</button></div></div>';
    document.body.appendChild(pop);
    const close = () => { pop.remove(); };
    pop.querySelector('#notePopClose').addEventListener('click', close);
    pop.querySelector('#notePopOpen').addEventListener('click', () => {
      close();
      const btn = document.querySelector('[data-module="notes"]');
      if (btn) btn.click();
    });
    pop.addEventListener('click', (e) => {
      if (e.target === pop) close();
      const stop = e.target.closest('[data-stop]');
      if (!stop) return;
      const id = stop.getAttribute('data-stop');
      const next = loadAll();
      const row = next.find((n) => n.id === id);
      if (row) {
        row.remind = false;
        row.updatedAt = new Date().toISOString();
        saveAll(next);
      }
      const item = stop.closest('.note-pop-item');
      if (item) item.remove();
      if (!pop.querySelector('.note-pop-item')) close();
      const host = document.getElementById('aioNotesHost');
      if (host) paint(host);
    });
    const first = pop.querySelector('#notePopClose');
    if (first) first.focus();
  }

  /* Alarms ring from the moment the program opens, not only while Notes is on screen. */
  if (window.ChengReminders) {
    window.ChengReminders.start(loadAll);
    syncAlarms();
  }

  window.ChengNotes = { promptOnOpen: promptOnOpen };
  window.ChengProModules.notes = {
    title: 'Notes',
    async render(main) {
      ensureStyle();
      main.innerHTML = '<section class="panel"><div class="section-head"><h2>Notes</h2></div><div id="aioNotesHost"></div></section>';
      paint(main.querySelector('#aioNotesHost'));
    }
  };
})();

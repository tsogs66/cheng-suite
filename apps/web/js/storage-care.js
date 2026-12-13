/* Keeps the offline data safe: asks the browser not to evict it, remembers when the whole program was last backed up, and says
   how long ago that was. Everything is wrapped so blocked storage never stops the app. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChengStorageCare = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEY = 'chengLastBackupAt';
  var PERSIST_KEY = 'chengStoragePersisted';
  var STALE_DAYS = 7;
  var DAY = 86400000;

  function store(ls) { try { return ls || (typeof localStorage !== 'undefined' ? localStorage : null); } catch (e) { return null; } }

  /** Ask the browser to keep this site's data (IndexedDB, local storage) when space runs short. Safe to call every start. */
  function requestPersist(nav, ls) {
    var n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    if (!n || !n.storage || typeof n.storage.persist !== 'function') return Promise.resolve(null);
    return Promise.resolve().then(function () {
      return typeof n.storage.persisted === 'function' ? n.storage.persisted() : false;
    }).then(function (already) {
      return already ? true : n.storage.persist();
    }).then(function (ok) {
      var s = store(ls); try { if (s) s.setItem(PERSIST_KEY, ok ? '1' : '0'); } catch (e) { /* ignore */ }
      return !!ok;
    }).catch(function () { return null; });
  }

  function markBackup(now, ls) {
    var s = store(ls); if (!s) return false;
    try { s.setItem(KEY, String(now == null ? Date.now() : now)); return true; } catch (e) { return false; }
  }

  function lastBackupAt(ls) {
    var s = store(ls); if (!s) return null;
    try { var v = Number(s.getItem(KEY)); return isFinite(v) && v > 0 ? v : null; } catch (e) { return null; }
  }

  /** { text, stale } for the Home reminder; null when nothing should be shown (a fresh install with no data yet). */
  function backupNote(now, ls, hasData) {
    if (hasData === false) return null;
    var t = lastBackupAt(ls);
    var n = now == null ? Date.now() : now;
    if (t == null) return { text: 'This device has no backup of the whole program yet.', stale: true, days: null };
    var days = Math.max(0, Math.floor((n - t) / DAY));
    var text = days === 0 ? 'Whole program backed up today.' : days === 1 ? 'Whole program backed up yesterday.' : 'Whole program last backed up ' + days + ' days ago.';
    return { text: text, stale: days >= STALE_DAYS, days: days };
  }

  return { requestPersist: requestPersist, markBackup: markBackup, lastBackupAt: lastBackupAt, backupNote: backupNote, STALE_DAYS: STALE_DAYS };
}));

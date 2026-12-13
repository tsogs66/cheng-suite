#!/usr/bin/env node
'use strict';
/* Persistent-storage request and the backup reminder. Run: node scripts/test-storage-care.js */
const assert = require('assert'), fs = require('fs'), path = require('path');
const care = require('../apps/web/js/storage-care.js');
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m }; };
const DAY = 86400000, NOW = Date.UTC(2026, 11, 13, 12);
let n = 0; const ok = (l) => { n++; console.log('  ok   ' + l); };

(async () => {
  let ls = mem();
  assert.strictEqual(care.lastBackupAt(ls), null); ok('no backup recorded at first');
  let note = care.backupNote(NOW, ls, true);
  assert.ok(note.stale && /no backup/.test(note.text) && note.days === null); ok('never backed up: reminder shows and is marked stale');
  assert.strictEqual(care.backupNote(NOW, ls, false), null); ok('a fresh install with no data shows nothing');
  assert.ok(care.markBackup(NOW, ls) && care.lastBackupAt(ls) === NOW); ok('a backup is remembered');
  note = care.backupNote(NOW, ls, true); assert.ok(!note.stale && /today/.test(note.text)); ok('same day reads "today"');
  note = care.backupNote(NOW + DAY, ls, true); assert.ok(!note.stale && /yesterday/.test(note.text)); ok('next day reads "yesterday"');
  note = care.backupNote(NOW + 6 * DAY, ls, true); assert.ok(!note.stale && /6 days/.test(note.text)); ok('6 days: shown, not yet stale');
  note = care.backupNote(NOW + 7 * DAY, ls, true); assert.ok(note.stale && /7 days/.test(note.text)); ok('7 days: stale');
  ls.setItem('chengLastBackupAt', 'junk'); assert.strictEqual(care.lastBackupAt(ls), null); ok('a damaged value counts as no backup');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.strictEqual(care.markBackup(NOW, blocked), false); assert.strictEqual(care.lastBackupAt(blocked), null); ok('blocked storage never throws');

  ls = mem(); let calls = 0;
  const nav = { storage: { persisted: async () => false, persist: async () => { calls++; return true; } } };
  assert.strictEqual(await care.requestPersist(nav, ls), true); assert.strictEqual(calls, 1); assert.strictEqual(ls._m.chengStoragePersisted, '1'); ok('asks the browser to keep the data and records the answer');
  const already = { storage: { persisted: async () => true, persist: async () => { calls++; return true; } } };
  await care.requestPersist(already, ls); assert.strictEqual(calls, 1); ok('does not ask again when already persistent');
  assert.strictEqual(await care.requestPersist({}, ls), null); ok('a browser without the feature is left alone');
  assert.strictEqual(await care.requestPersist({ storage: { persist: async () => { throw new Error('no'); } } }, ls), null); ok('a refused request does not throw');
  assert.strictEqual(await care.requestPersist({ storage: { persisted: async () => false, persist: async () => false } }, ls), false); assert.strictEqual(ls._m.chengStoragePersisted, '0'); ok('a "no" from the browser is recorded');

  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'apps/web/index.html'), 'utf8');
  assert.ok(html.indexOf('/js/storage-care.js') > 0 && html.indexOf('/js/storage-care.js') < html.indexOf('/js/modules/backup.js')); ok('page loads storage-care before the backup page');
  assert.ok(/ChengStorageCare\.markBackup\(\)/.test(fs.readFileSync(path.join(root, 'apps/web/js/modules/backup.js'), 'utf8'))); ok('a saved whole-program backup is recorded');
  assert.ok(/ChengStorageCare\.backupNote\(\)/.test(fs.readFileSync(path.join(root, 'apps/web/js/modules/home.js'), 'utf8'))); ok('Home shows the reminder');
  assert.ok(/ChengStorageCare\.requestPersist\(\)/.test(fs.readFileSync(path.join(root, 'apps/web/js/shell.js'), 'utf8'))); ok('the shell asks for persistent storage at start');
  console.log('storage care: ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });

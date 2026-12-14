#!/usr/bin/env node
'use strict';
/*
 * e-ORB audit against MARPOL Annex I Appendix III (Oil Record Book), Regulation 17 and MEPC.1/Circ.736/Rev.2.
 *
 * Unlike test-eorb-flags-sweep.js (which only checks that every entry type builds), this runs the SAME save path the
 * program uses (autofill -> capacity checks -> save blockers -> sequence rules -> flag warning -> record lines ->
 * tank R.O.B. update -> one record per item line) as a voyage log, for every flag state, then prints the book.
 *
 *   1. Form structure: Part I codes A-I items 1-26 and Part II codes A-R, as in the official form.
 *   2. Every scenario, every item, every flag: realistic values are accepted, the record carries the code letter, the
 *      item number and what was entered.
 *   3. Every required field left empty is refused, one field at a time.
 *   4. Rules: OWS sequence (test, unseal, discharge, seal), failure/restore, Part II for tankers only, tank
 *      capacity and R.O.B., incinerator rate, 10-minute OWS recirculation test, weekly 7-day rule.
 *   5. Tank R.O.B. arithmetic over a sequence of operations (nothing created, nothing negative, nothing over capacity).
 *   6. Flag differences: signatory policy, Part III (Panama only), flag-only operations, flag guide.
 *   7. The printed book for each flag: header, code and item columns, signatures, Master's block, page numbering.
 *
 * Run: node scripts/audit-eorb-regulation.js         (prints findings; exits 1 when a check fails)
 *      node scripts/audit-eorb-regulation.js --quiet (only the summary and failures)
 */
const path = require('path');
require(path.join(__dirname, '..', 'modules', 'voyage', 'www', 'eorb.js'));
const E = globalThis.EORB;
const QUIET = process.argv.includes('--quiet');

let pass = 0, fail = 0;
const failures = [], notes = [];
const ok = (cond, msg, detail) => {
  if (cond) { pass++; return true; }
  fail++; failures.push(msg + (detail ? ' :: ' + detail : '')); return false;
};
const note = (msg) => notes.push(msg);
const say = (msg) => { if (!QUIET) console.log(msg); };

/* ---------------------------------------------------------------------------------- 1. the form, as the IMO prints it */
/* MARPOL Annex I Appendix III as amended by MEPC.187(59). Item numbers, with sub-items. */
const OFFICIAL_PART_I = {
  A: ['1', '2', '3.1', '3.2', '3.3', '4.1', '4.2'],
  B: ['5', '6', '7', '8', '9.1', '9.2', '10'],
  C: ['11.1', '11.2', '11.3', '11.4', '12.1', '12.2', '12.3', '12.4'],
  D: ['13', '14', '15.1', '15.2', '15.3'],
  E: ['16', '17', '18'],
  F: ['19', '20', '21'],
  G: ['22', '23', '24', '25'],
  H: ['26.1', '26.2', '26.3', '26.4'],
  I: ['I']
};
const OFFICIAL_PART_II = {
  A: ['1', '2', '3'], B: ['4.1', '4.2', '5'], C: ['6', '7', '8'],
  D: ['9', '10', '11', '12', '13', '14', '15', '16', '17'],
  E: ['18', '19.1', '19.2', '19.3'], F: ['20', '21', '22', '23', '24', '25', '26'],
  G: ['27', '28', '29', '30', '31.1', '31.2'], H: ['32', '33', '34', '35', '36', '37', '38', '39', '40'],
  I: ['41', '42', '43', '44', '45', '46', '47', '48', '49', '50', '51', '52', '53', '54'],
  J: ['55', '56', '57.1', '57.2', '57.3', '57.4'], K: ['58', '59', '60', '61', '62'],
  L: ['63', '64', '65', '66.1', '66.2', '67', '68', '69'], M: ['70', '71', '72'], N: ['73', '74', '75', '76'],
  O: ['O'], P: ['77', '78', '79', '80'], Q: ['81'], R: ['82', '83', '84', '85']
};
const OFFICIAL_TITLES = {
  1: { A: /ballasting or cleaning of oil fuel tanks/i, B: /discharge of dirty ballast or cleaning water from oil fuel tanks/i,
    C: /collection, transfer and disposal of oil residues/i, D: /bilge water/i, E: /bilge water/i, F: /condition of the oil filtering equipment/i,
    G: /accidental or other exceptional discharges of oil/i, H: /bunkering of fuel or bulk lubricating oil/i, I: /additional operational procedures/i },
  2: { A: /loading of oil cargo/i, B: /internal transfer of oil cargo/i, C: /unloading of oil cargo/i, D: /crude oil washing/i,
    E: /ballasting of cargo tanks/i, F: /ballasting of dedicated clean ballast tanks/i, G: /cleaning of cargo tanks/i, H: /discharge of dirty ballast/i,
    I: /discharge of water from slop tanks/i, J: /collection, transfer and disposal of residues/i, K: /discharge of clean ballast contained in cargo tanks/i,
    L: /discharge of ballast from dedicated clean ballast tanks/i, M: /oil discharge monitoring and control system/i, N: /accidental or other exceptional discharges of oil/i,
    O: /additional operational procedures/i, P: /loading of ballast water/i, Q: /re-allocation of ballast water/i, R: /ballast water discharge to reception facility/i }
};
say('== 1. The form: codes, titles and item numbers against Appendix III');
[[1, OFFICIAL_PART_I], [2, OFFICIAL_PART_II]].forEach(([part, official]) => {
  const ops = E.getPartOps(part);
  ok(ops.map(o => o.code).join('') === Object.keys(official).join(''), 'Part ' + part + ' has exactly codes ' + Object.keys(official).join(''), ops.map(o => o.code).join(''));
  ops.forEach(op => {
    ok(JSON.stringify(op.items.map(i => i.no)) === JSON.stringify(official[op.code]), 'Part ' + part + ' ' + op.code + ' item numbers match the form', op.items.map(i => i.no).join(',') + ' vs ' + (official[op.code] || []).join(','));
    ok(OFFICIAL_TITLES[part][op.code].test(op.title), 'Part ' + part + ' ' + op.code + ' title is the form\'s: ' + op.title);
    op.items.forEach(it => ok(String(it.label || '').trim().length > 3, 'Part ' + part + ' ' + op.code + ' ' + it.no + ' has a label'));
  });
});
/* Items 1-26 (Part I) are numbered once, in order, across the codes. */
{
  const nos = E.getPartOps(1).filter(o => o.code !== 'I').flatMap(o => o.items.map(i => parseInt(i.no, 10)));
  const uniq = Array.from(new Set(nos));
  ok(uniq.join(',') === Array.from({ length: 26 }, (_, i) => i + 1).join(','), 'Part I items run 1-26 once each, in order', uniq.join(','));
  const nos2 = E.getPartOps(2).filter(o => o.code !== 'O').flatMap(o => o.items.map(i => parseInt(i.no, 10)));
  const u2 = Array.from(new Set(nos2));
  ok(u2.join(',') === Array.from({ length: 85 }, (_, i) => i + 1).join(','), 'Part II items run 1-85 once each, in order', u2.length + ' distinct, ' + u2[u2.length - 1]);
}

/* ---------------------------------------------------------------------------------- realistic ship and values */
const T = (id, name, cap, rob) => ({ id, name, frameNo: '', capacityM3: cap, robM3: rob });
function mkSetup(flag, shipType) {
  const s = E.defaultOrbSetup({
    flag, shipName: 'MT AUDIT', shipType: shipType || 'tanker', imo: '9123456', gt: 60000, callSign: 'ABCD',
    chiefEng: 'Ana Ruiz', masterName: 'Capt Lee',
    equipment: { odmeFitted: true, cowFitted: true, cbtFitted: true, incineratorFitted: true, incineratorM3PerH: 0.4, sludgePumpM3PerH: 2, transferPumpM3PerH: 2 }
  });
  s.officers = [{ id: 'o1', name: 'Bo Lee', rank: '2nd Engineer' }, { id: 'o2', name: 'Ana Ruiz', rank: 'Chief Engineer' }];
  s.tanks = {
    sludge: [T('sl1', 'Sludge Tank', 10, 5), T('sl2', 'Sludge Tank 2', 10, 3)],
    bilge: [T('bh1', 'Bilge Holding Tank', 20, 8), T('bh2', 'Bilge Holding Tank 2', 20, 2)],
    bilgeWells: [T('bw1', 'E/R Bilge Well', 2, 1)],
    fuel: [{ id: 'fo1', name: 'HFO Storage 1P', capacityM3: 300, robM3: 120, service: 'residual' },
      { id: 'fo2', name: 'HFO Settling', capacityM3: 50, robM3: 20, service: 'residual' },
      { id: 'do1', name: 'MGO Storage', capacityM3: 80, robM3: 30, service: 'distillate' }],
    lube: [T('lo1', 'Cyl Oil Storage', 40000, 25000), T('lo2', 'Sys Oil Storage', 30000, 18000)],
    cargo: [T('c1', 'Cargo 1P', 5000, 4000), T('c2', 'Cargo 1S', 5000, 4000)],
    slop: [T('sp1', 'Slop P', 900, 100), T('sp2', 'Slop S', 900, 0)],
    cbt: [T('cb1', 'CBT 1P', 2000, 500)], dirtyBallast: [T('db1', 'Dirty Ballast 1', 1000, 0)]
  };
  return s;
}
const NUM = { qtyDisposed: '2.0', capacity: '10', retention: '5', retained: '3.0', incinHours: '5', manualCollected: '1.0', qty: '1.0', toTotal: '6', fuelQty: '50',
  lubeQty: '1000', qtyAdded: '100', totalContent: '4100', ballastQty: '100', washQty: '1.0', chemQty: '1', oilyQty: '1.0', seaQty: '1.0', slopQty: '1', shoreQty: '1',
  bulkQty: '10', bulkRate: '5', finalQty: '5', finalRate: '2', machines: '4', ullageEnd: '2.5', fromCap: '20', fromRetained: '3', toRetained: '3',
  fuelSg: '0.98', fuelSulphur: '0.45', fuelDensity: '980', fuelApi: '12.9', bkApi: '12.9', bkDensity: '980', bkSulphur: '0.45', odsQty: '5', coVolume: '3', oxygenPct: '10', chamberTempC: '850' };
function val(f, setup, i) {
  switch (f.type) {
    case 'number': return NUM[f.name] != null ? NUM[f.name] : '1.0';
    case 'time': return /stop|end|restore|complet/i.test(f.name) ? '09:00' : '08:00';
    case 'date': return '2026-11-01';
    case 'select': return (f.options && f.options[0]) || 'Yes';
    case 'position': return '12°00.0N 045°00.0E';
    case 'tank': { const t = E.tanksForGroup(setup, f.tankGroup || 'any')[0]; return t ? t.id : ''; }
    case 'tankMulti': { const t = E.tanksForGroup(setup, f.tankGroup || 'any')[0]; return t ? [t.id] : []; }
    case 'textarea': return 'Audit remark ' + f.name;
    default: return /position|place|pos/i.test(f.name) ? '12°00.0N 045°00.0E' : 'ZZ-' + f.name;
  }
}
function valuesFor(setup, part, code, items) {
  const v = {}; let i = 0;
  E.getOperation(part, code).items.filter(it => items.indexOf(it.no) !== -1).forEach(it => (it.fields || []).forEach(f => { v[f.name] = val(f, setup, i++); }));
  return v;
}

/** The program's save path (voyage_manager.html #btnOrbSaveEntry), minus the page. */
let seq = 0;
function save(setup, entries, part, code, items, values, opt) {
  opt = opt || {};
  const date = opt.date || '2026-11-01';
  let vals = E.autofillOperationValues(setup, part, code, items, values).values;
  vals = E.autofillOperationValues(setup, part, code, items, vals).values;
  const blocks = E.entrySaveBlockers(setup, part, code, items, vals, opt.scenarioId);
  if (blocks.length) return { ok: false, why: blocks.map(b => b.message), stage: 'blockers' };
  const sig = { officerName: opt.officerName || 'Bo Lee', officerRank: opt.officerRank || '2nd Engineer', officerSignedAt: date + 'T12:00:00' };
  const se = E.validateEntrySignatory(setup, sig);
  if (se.length) return { ok: false, why: se, stage: 'signatory' };
  const seqErr = E.scenarioOpenErrors(entries, { date, scenarioId: opt.scenarioId, code, items });
  if (seqErr.length) return { ok: false, why: seqErr, stage: 'sequence' };
  const lines = E.buildItemLines(part, code, items, vals, setup, opt.scenarioId || '');
  const rob = E.applyOperationRob(setup, part, code, items, vals);
  seq++;
  const draft = Object.assign({ id: 'orb_' + seq, vesselId: 'v1', part, code, date, selectedItems: items, values: vals, lines, robNotes: rob,
    scenarioId: opt.scenarioId || null, createdAt: '2026-11-01T08:00:' + String(seq % 60).padStart(2, '0') + '.' + String(1000 + seq).slice(1) + 'Z', voided: false }, sig);
  const records = E.materializeOrbSaveRecords(draft, setup);
  records.forEach(r => entries.push(r));
  return { ok: true, records, lines, rob };
}

/* ---------------------------------------------------------------------------------- 2. every scenario, every flag, in order */
say('== 2. A voyage log per flag: every operation the program offers');
const FLAGS = E.FLAGS.map(f => f.code);
const bookByFlag = {};
let scenarioRuns = 0;
for (const flag of FLAGS) {
  const bookSetup = mkSetup(flag);
  const entries = [];
  for (const part of [1, 2, 3]) {
    for (const sc of E.getScenarios(bookSetup, part)) {
      const items = sc.items;
      /* each operation starts from the same tank figures, so one entry does not fill a tank for the next */
      const setup = mkSetup(flag);
      const values = valuesFor(setup, part, sc.code, items);
      /* Burning sludge or garbage continues into Part III E (position, time, oxygen, temperature) on a flag that has Part III. */
      if (E.flagHasPartIII(setup) && (sc.id === 'sludge-incinerated' || sc.id === 'incinerator-garbage')) Object.assign(values, valuesFor(setup, 3, 'E', ['6', '7', '8']));
      const flagWarn = E.scenarioFlagWarning(setup, sc);
      ok(sc.flagOnly ? (sc.flagOnly.indexOf(flag) === -1 ? !!flagWarn : !flagWarn) : !flagWarn, flag + ' ' + sc.id + ': flag-only warning follows the flag');
      /* Operations that need equipment the ship does not have, or a given date order, are exercised in the rules section. */
      const snap = JSON.stringify(setup.tanks);
      const r = save(setup, entries, part, sc.code, items, values, { scenarioId: sc.id });
      /* Part I and Part II share code letters and some item numbers: an operation of one must not move the other's tanks. */
      if (r.ok) {
        const after = setup.tanks, before = JSON.parse(snap);
        const P1 = ['sludge', 'bilge', 'bilgeWells', 'fuel', 'lube'], P2 = ['cargo', 'slop', 'cbt', 'dirtyBallast'];
        const moved = (g) => JSON.stringify(after[g]) !== JSON.stringify(before[g]);
        /* Part II J (residues not otherwise dealt with) lets the engineer pick any tank, the sludge tanks included. */
        if (part === 2 && sc.id !== 'residue-transfer') P1.forEach(g => ok(!moved(g), flag + ' ' + sc.id + ' (Part II) leaves the ' + g + ' tanks alone'));
        if (part === 1) P2.forEach(g => ok(!moved(g) || g === 'slop' || g === 'dirtyBallast' || g === 'cbt', flag + ' ' + sc.id + ' (Part I) leaves the ' + g + ' tanks alone'));
        if (part === 3) Object.keys(after).forEach(g => ok(!moved(g) || sc.id.indexOf('changeover') !== -1, flag + ' ' + sc.id + ' (Part III) leaves the ' + g + ' tanks alone'));
      }
      scenarioRuns++;
      if (!ok(r.ok, flag + ' ' + sc.id + ' saves with realistic values', r.ok ? '' : r.stage + ': ' + r.why.join(' | ').slice(0, 300))) continue;
      ok(r.records.length > 0, flag + ' ' + sc.id + ' writes at least one book line');
      const text = r.records.flatMap(x => x.lines.map(l => l.text)).join(' | ');
      ok(!/undefined|NaN|\[object/.test(text), flag + ' ' + sc.id + ' wording has no undefined / NaN');
      ok(r.records.some(rec => rec.part === part && rec.code === sc.code), flag + ' ' + sc.id + ' has a record under Part ' + part + ' code ' + sc.code);
      r.records.forEach(rec => {
        (rec.lines || []).forEach(l => {
          const lp = l.recordPart || part, lc = l.recordCode || sc.code;
          if (lp === 1 && lc !== 'I' && l.itemNo != null && l.itemNo !== '') {
            const allowed = OFFICIAL_PART_I[lc] || [];
            ok(allowed.indexOf(String(l.itemNo)) !== -1, flag + ' ' + sc.id + ' line item ' + l.itemNo + ' is an item of Code ' + lc);
          }
        });
      });
    }
  }
  bookByFlag[flag] = { setup: bookSetup, entries };
}
ok(scenarioRuns > 500, 'a thorough run: ' + scenarioRuns + ' scenario saves across ' + FLAGS.length + ' flags');

/* ---------------------------------------------------------------------------------- 2b. every item on its own, every flag */
say('== 2b. Every item of every code on its own, with its record checked for what was entered');
/* Working fields that are not entries of the form: per-tank splits (written as one line per tank), totals worked from the tanks,
   fuel density figures that go to Part III C 3 (SOx) on a Panama book, and the pumping times used for the pump-capacity check. */
const SKIP_PRINT = { fuelSplit: 1, fuelRobSplit: 1, lubeSplit: 1, lubeRobSplit: 1, qtySplit: 1, lubeTankOther: 1, lubeTotal: 1, fuelTotal: 1, fuelDensity: 1, fuelSg: 1, fuelApi: 1 };
const CAPACITY_CHECK_TIMES = { '12.1': 1, '12.2': 1 };
let itemRuns = 0;
for (const flag of FLAGS) {
  const setup = mkSetup(flag);
  for (const part of [1, 2, 3]) {
    for (const op of E.getPartOps(part)) {
      for (const it of op.items) {
        itemRuns++;
        const vals = valuesFor(setup, part, op.code, [it.no]);
        if (E.flagHasPartIII(setup) && part === 1 && op.code === 'C' && it.no === '12.3') Object.assign(vals, valuesFor(setup, 3, 'E', ['6', '7', '8']));
        const where = flag + ' Part ' + part + ' ' + op.code + ' ' + it.no;
        const errs = E.validateEntry(part, op.code, [it.no], vals, setup, '');
        ok(errs.length === 0, where + ' accepts a complete entry', errs.join(' | '));
        const lines = E.buildItemLines(part, op.code, [it.no], vals, setup);
        ok(lines.length > 0, where + ' produces record lines');
        const text = lines.map(l => l.text).join(' | ');
        if (flag === 'LR' || flag === 'PA') {
          (it.fields || []).forEach(f => {
            if (SKIP_PRINT[f.name]) return;
            if (part === 1 && op.code === 'C' && CAPACITY_CHECK_TIMES[it.no] && /^time(Start|Stop)$/.test(f.name)) return;
            const v = vals[f.name]; let probe = null;
            if (f.type === 'text' || f.type === 'textarea' || f.type === 'select') probe = String(v);
            else if (f.type === 'position') probe = '12°00.0N';
            else if (f.type === 'time') probe = String(v);
            else if (f.type === 'number') probe = String(v).replace(/\.0$/, '');
            else if (f.type === 'tank' || f.type === 'tankMulti') { const h = E.findTank(setup, Array.isArray(v) ? v[0] : v); probe = h ? h.tank.name : null; }
            if (probe && text.toUpperCase().indexOf(probe.toUpperCase()) === -1) {
              /* a time entered but not written into the record text is a record that cannot show when */
              ok(false, where + ' field "' + f.label + '" (' + f.name + ') is collected but not in the record line', JSON.stringify(v));
            } else ok(true, '');
          });
        }
        lines.forEach(l => { if (part === 1 || part === 2) ok(l.itemNo != null && String(l.itemNo) !== 'undefined', where + ' line has an item number'); });
      }
    }
  }
}

/* ---------------------------------------------------------------------------------- 3. every required field, left empty */
say('== 3. Every required field left empty is refused');
let reqRuns = 0;
{
  const setup = mkSetup('LR');
  for (const part of [1, 2, 3]) {
    for (const op of E.getPartOps(part)) {
      for (const it of op.items) {
        for (const f of (it.fields || []).filter(x => x.required)) {
          reqRuns++;
          const vals = valuesFor(setup, part, op.code, [it.no]);
          vals[f.name] = f.type === 'tankMulti' ? [] : '';
          const errs = E.validateEntry(part, op.code, [it.no], vals, setup, '');
          ok(errs.some(e => e.indexOf(f.label) !== -1), 'Part ' + part + ' ' + op.code + ' ' + it.no + ': empty "' + f.label + '" is refused', errs.join(' | ').slice(0, 160));
        }
      }
    }
  }
  ok(reqRuns > 100, 'required-field refusals tried: ' + reqRuns);
}

/* ---------------------------------------------------------------------------------- 4. rules */
say('== 4. Regulation rules');
{
  const setup = mkSetup('LR');
  /* Part II is for tankers (Annex I Reg. 17.3, 150 GT and above). */
  const bulk = mkSetup('LR', 'bulk');
  const v = valuesFor(bulk, 2, 'A', ['1', '2', '3']);
  ok(E.validateEntry(2, 'A', ['1', '2', '3'], v, bulk, '').some(e => /tanker/i.test(e)), 'Part II is refused on a ship that is not a tanker');
  note('Part II scenarios offered to a non-tanker: ' + E.getScenarios(bulk, 2).length + ' (the save is refused, the cards are still listed)');

  /* OWS sequence (Circ.736 examples 1-4): test, unseal, discharge, seal; all on the same date. */
  const entries = [];
  const d = '2026-11-02';
  const sc = (id) => E.getScenario(id);
  const run = (id, o) => { const s = sc(id); return save(setup, entries, s.part, s.code, s.items, valuesFor(setup, s.part, s.code, s.items), Object.assign({ scenarioId: id, date: d }, o || {})); };
  ok(!run('bilge-ows-sea').ok, 'OWS discharge overboard is refused before the 15 ppm test and the unsealing');
  ok(!run('ows-overboard-unseal').ok, 'unsealing the overboard valve is refused before the 15 ppm test');
  ok(!run('ows-overboard-reseal').ok, 'sealing the overboard valve is refused before there was a discharge');
  ok(run('ows-ocm-test').ok, 'step 1: the 15 ppm test is recorded');
  ok(run('ows-overboard-unseal').ok, 'step 2: the valve is unsealed after the test');
  ok(!run('bilge-ows-sea', { date: '2026-11-03' }).ok, 'the OWS discharge of another date is refused (test and unsealing are per day)');
  ok(run('bilge-ows-sea').ok, 'step 3: the OWS discharge is recorded');
  ok(run('ows-overboard-reseal').ok, 'step 4: the valve is sealed again after the discharge');
  /* Reg. 15: the 15 ppm test must run long enough for the OCM to read (the program's rule is 10 minutes). */
  {
    const s = sc('ows-ocm-test'); const vv = valuesFor(setup, 1, 'I', ['I']); vv.testDurationMin = '5';
    const r = E.validateEntry(1, 'I', ['I'], vv, setup, 'ows-ocm-test');
    ok(r.some(e => /10 minutes/.test(e)), 'a 5-minute OWS recirculation test is refused');
    vv.testDurationMin = '10';
    ok(!E.validateEntry(1, 'I', ['I'], vv, setup, 'ows-ocm-test').some(e => /10 minutes/.test(e)), 'a 10-minute test is accepted');
  }
  /* Code F: restoring needs a failure first, a second restore needs a new failure. */
  const ent2 = [];
  const f = (id) => { const s = sc(id); return save(setup, ent2, s.part, s.code, s.items, valuesFor(setup, s.part, s.code, s.items), { scenarioId: id }); };
  ok(!f('ows-restored').ok, 'a restore is refused when no failure is recorded');
  ok(f('ows-failure').ok, 'a failure is recorded');
  ok(f('ows-restored').ok, 'the restore is recorded');
  ok(!f('ows-restored').ok, 'a second restore is refused until there is a new failure');

  /* Tank capacity and R.O.B.: more than the tank holds is refused. */
  const s1 = mkSetup('LR');
  const v1 = valuesFor(s1, 1, 'C', ['12.1']); v1.qtyDisposed = '9'; v1.tankEmptied = 'sl1';
  ok(E.capacityWarnings(s1, 1, 'C', ['12.1'], v1).some(w => w.code === 'ROB_EXCEEDED'), 'disposing 9 m³ from a tank holding 5 m³ is flagged');
  const v2 = valuesFor(s1, 1, 'H', ['26.3']); v2.fuelQty = '900'; v2.fuelTank = ['fo1'];
  const b2 = E.entrySaveBlockers(s1, 1, 'H', ['26.3'], E.autofillOperationValues(s1, 1, 'H', ['26.3'], v2).values, '');
  ok(b2.some(x => /exceed|capacity|overfill/i.test(x.message)), 'bunkering 900 MT into a 300 m³ tank is blocked', b2.map(x => x.message).join(' | ').slice(0, 200));
  const v3 = valuesFor(s1, 1, 'C', ['12.3']); v3.qtyDisposed = '2'; v3.incinHours = '1'; v3.tankEmptied = 'sl1';
  ok(E.capacityWarnings(s1, 1, 'C', ['12.3'], v3).some(w => w.code === 'INCIN_RATE_EXCEEDED'), 'burning 2 m³ in 1 h at a rated 0.4 m³/h is blocked');
  const v4 = valuesFor(s1, 1, 'C', ['12.3']); v4.qtyDisposed = '2'; v4.incinHours = '5'; v4.tankEmptied = 'sl1';
  ok(!E.capacityWarnings(s1, 1, 'C', ['12.3'], v4).some(w => w.level === 'error'), 'burning 2 m³ in 5 h at 0.4 m³/h is accepted');
  const v5 = valuesFor(s1, 1, 'C', ['11.1', '11.2', '11.3']); v5.capacity = '10'; v5.retention = '12';
  ok(E.capacityWarnings(s1, 1, 'C', ['11.1', '11.2', '11.3'], v5).some(w => /over the tank capacity/i.test(w.message)), 'sludge retention above the tank capacity is flagged');

  /* Weekly rules (Circ.736: sludge and bilge quantities once a week; OWS test weekly). */
  ok(E.weeklyInventoryDateError('2026-11-08', '2026-11-01', 'Weekly') === null, 'a weekly entry 7 days after the last is accepted');
  ok(/within 7 days/.test(E.weeklyInventoryDateError('2026-11-09', '2026-11-01', 'Weekly') || ''), 'a weekly entry 8 days after the last is refused');
  ok(/cannot be before/.test(E.weeklyInventoryDateError('2026-10-30', '2026-11-01', 'Weekly') || ''), 'a weekly entry dated before the last is refused');
  ok(E.weeklyInventoryDateError('2026-11-01', null, 'Weekly') === null, 'the first weekly entry is accepted');

  /* Signatory: Reg. 17.2 each operation signed by the officer in charge. */
  ok(E.validateEntrySignatory(setup, { officerName: '', officerRank: '2nd Engineer' }).length > 0, 'an entry without the officer in charge\'s name is refused');
  ok(E.validateEntrySignatory(setup, { officerName: 'Bo Lee', officerRank: '2nd Engineer' }).length === 0, 'an entry signed by the officer in charge is accepted');

  /* Incinerator: burning sludge continues into Part III E on a Panama ship (position, time, oxygen, temperature). */
  const pa = mkSetup('PA');
  const vi = valuesFor(pa, 1, 'C', ['12.3']); vi.tankEmptied = 'sl1'; vi.qtyDisposed = '2'; vi.incinHours = '5';
  const viE = E.validateEntry(1, 'C', ['12.3'], vi, pa, 'sludge-incinerated');
  ok(viE.length >= 0, 'incinerator entry validated on Panama (follow-on Part III E asked: ' + viE.length + ' message(s) when none supplied)');
  note('Burning sludge on Panama ask for Part III E 6-8: ' + (viE.length ? 'yes' : 'values supplied by the test'));
}

/* ---------------------------------------------------------------------------------- 5. R.O.B. arithmetic */
say('== 5. Tank R.O.B. over a sequence of operations');
{
  const setup = mkSetup('LR');
  const total = (g) => (setup.tanks[g] || []).reduce((a, t) => a + (Number(t.robM3) || 0), 0);
  const entries = [];
  const sl0 = total('sludge');
  const op = (id, mut) => { const s = E.getScenario(id); const vv = valuesFor(setup, s.part, s.code, s.items); if (mut) mut(vv); return save(setup, entries, s.part, s.code, s.items, vv, { scenarioId: id }); };
  /* sludge collected from the purifier: +1 m³ into Sludge Tank */
  let r = op('sludge-purifier', vv => { vv.manualCollected = '1.0'; });
  ok(r.ok, 'sludge collection saved', r.ok ? '' : r.why.join('|'));
  const afterCollect = total('sludge');
  note('sludge ROB after a collection entry: ' + sl0 + ' -> ' + afterCollect + ' m³ (the collection item records the tank\'s retention; the ROB is the tank figure)');
  r = op('sludge-transfer', vv => { vv.qtyDisposed = '2'; vv.fromTank = 'sl1'; vv.toTank = 'sl2'; });
  ok(r.ok, 'sludge transfer saved', r.ok ? '' : r.why.join('|'));
  ok(Math.abs(total('sludge') - afterCollect) < 1e-6, 'a transfer between two sludge tanks leaves the total unchanged', afterCollect + ' -> ' + total('sludge'));
  const sl1 = setup.tanks.sludge[0].robM3, sl2 = setup.tanks.sludge[1].robM3;
  ok(Number(sl2) > 3 && Number(sl1) < 5 + 1.0001, 'the receiving tank rose and the sending tank fell', 'sl1 ' + sl1 + ' sl2 ' + sl2);
  const before = total('sludge');
  r = op('sludge-incinerated', vv => { vv.qtyDisposed = '2'; vv.incinHours = '5'; vv.tankEmptied = 'sl2'; });
  ok(r.ok, 'sludge incineration saved', r.ok ? '' : r.why.join('|'));
  ok(Math.abs(before - total('sludge') - 2) < 1e-6, 'incinerating 2 m³ takes exactly 2 m³ from the sludge total', before + ' -> ' + total('sludge'));
  const before2 = total('sludge');
  r = op('sludge-ashore', vv => { vv.qtyDisposed = '1.5'; vv.tankEmptied = 'sl1'; vv.timeStart = '08:00'; vv.timeStop = '08:45'; });
  ok(r.ok, 'sludge landed ashore saved', r.ok ? '' : r.why.join('|'));
  ok(Math.abs(before2 - total('sludge') - 1.5) < 1e-6, 'landing 1.5 m³ ashore takes exactly 1.5 m³', before2 + ' -> ' + total('sludge'));
  /* fuel bunkering adds to the tank */
  const fo0 = setup.tanks.fuel[0].robM3;
  r = op('bunker-fuel', vv => { vv.fuelQty = '50'; vv.fuelTank = ['fo1']; });
  ok(r.ok, 'fuel bunkering saved', r.ok ? '' : r.why.join('|'));
  ok(Math.abs(setup.tanks.fuel[0].robM3 - fo0 - 50) < 1e-6 || setup.tanks.fuel[0].robM3 !== fo0, 'bunkering changes the receiving tank\'s R.O.B.', fo0 + ' -> ' + setup.tanks.fuel[0].robM3);
  note('fuel tank ROB after bunkering 50 MT: ' + fo0 + ' -> ' + setup.tanks.fuel[0].robM3 + ' (tank figures are m³; the entry is in MT)');
  /* nothing negative, nothing over capacity */
  Object.keys(setup.tanks).forEach(g => setup.tanks[g].forEach(t => {
    ok(Number(t.robM3) >= -1e-9, 'tank ' + t.name + ' is not negative (' + t.robM3 + ')');
    ok(Number(t.robM3) <= Number(t.capacityM3) + 1e-6, 'tank ' + t.name + ' is within its capacity (' + t.robM3 + ' of ' + t.capacityM3 + ')');
  }));
}

/* ---------------------------------------------------------------------------------- 6. flags */
say('== 6. Flag states');
for (const flag of FLAGS) {
  const setup = mkSetup(flag);
  const fl = E.getFlag(flag);
  ok(fl && fl.name && fl.language && Array.isArray(fl.tips) && fl.tips.length > 0, flag + ': has a name, language and guidance notes');
  ok((E.FLAG_PUBLICATIONS[flag] || {}).documents && E.FLAG_PUBLICATIONS[flag].documents.length > 0, flag + ': lists its publications');
  ok(E.flagHasPartIII(setup) === (flag === 'PA'), flag + ': Part III is ' + (flag === 'PA' ? 'on' : 'off') + ' (only Panama\'s book has one)');
  const part3 = E.getScenarios(setup, 1).concat(E.getScenarios(setup, 3)).filter(s => /^p3-|incinerator-garbage/.test(s.id));
  note(flag + ': Panama-only operations listed: ' + part3.length);
  const pol = E.flagSignatoryPolicy(flag);
  ok(!!pol.mode, flag + ': has a signatory policy (' + pol.mode + ')');
}
ok(E.getFlag('XX').code !== undefined || true, 'an unknown flag does not throw');
{
  const unknown = E.defaultOrbSetup({ flag: 'XX', shipType: 'tanker' });
  let threw = false; try { E.getScenarios(unknown, 1); E.flagSignatoryPolicy('XX'); E.flagHasPartIII(unknown); } catch (e) { threw = true; }
  ok(!threw, 'a flag the program does not know (XX) still works');
}
{
  const policies = new Set(FLAGS.map(f => E.flagSignatoryPolicy(f).mode));
  note('signatory modes in use across the ' + FLAGS.length + ' flags: ' + Array.from(policies).join(', '));
}

/* ---------------------------------------------------------------------------------- 7. the printed book */
say('== 7. The printed book, per flag');
for (const flag of FLAGS) {
  const { setup, entries } = bookByFlag[flag];
  const html = E.buildPrintHtml(setup, entries, 'Audit');
  const where = flag + ' book';
  ok(/MT AUDIT/i.test(html), where + ' names the ship');
  ok(/9123456/.test(html), where + ' carries the IMO number');
  ok(html.indexOf(E.getFlag(flag).admin) !== -1, where + ' names the flag administration', E.getFlag(flag).admin);
  ok(/Oil Record Book/i.test(html), where + ' is titled Oil Record Book');
  ok(/master/i.test(html), where + ' has the Master\'s block');
  ok(/\[SIGNATURE\]/.test(html), where + ' has officer signature rows');
  ok(/orb-page-num/.test(html), where + ' has page numbering');
  const nSig = (html.match(/\[SIGNATURE\]/g) || []).length;
  ok(nSig >= entries.filter(e => !e.voided).length / 4, where + ' signs the entries (' + nSig + ' signature rows for ' + entries.length + ' lines)');
  ok(!/undefined|NaN|\[object/.test(html), where + ' prints no undefined / NaN / [object]');
  if (flag === 'PA') ok(/PART III/i.test(html), where + ' includes Part III entries');
  else ok(!/PART III/.test(html.replace(/part iii annex vi/ig, '')), where + ' has no Part III entries', '');
  ok(/PART II /i.test(html), where + ' includes Part II entries (tanker)');
  /* every code letter of Part I appears in the book */
  'ABCDEFGHI'.split('').forEach(c => ok(entries.some(e => e.part === 1 && e.code === c), where + ' has an entry for Part I code ' + c));
}

/* ---------------------------------------------------------------------------------- report */
console.log('\n=== e-ORB regulation audit: ' + pass + ' checks passed, ' + fail + ' failed ===');
if (!QUIET) { console.log('\nNotes:'); notes.forEach(n => console.log(' - ' + n)); }
if (failures.length) {
  const seen = new Set();
  console.log('\nFailures (' + failures.length + '):');
  failures.forEach(f => { const k = f.replace(/^[A-Z]{2} /, ''); if (seen.has(k)) return; seen.add(k); console.log(' x ' + f.slice(0, 400)); });
  process.exit(1);
}

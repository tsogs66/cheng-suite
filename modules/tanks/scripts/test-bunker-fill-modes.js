/**
 * Bunkering plan: choosing the tanks and spreading the delivery over them.
 *  - the tank list for a delivery is storage tanks only (settling and service tanks are left out)
 *  - a tank already holding 5 MT or more is flagged, because the new fuel will mix with it
 *  - a residual tank holding more than 10 MT is never suggested; the emptiest tank is suggested first
 *  - "fill to 85% first" fills the emptiest tank to its limit and passes the rest on; "equal split" gives each chosen tank
 *    the same volume, capped at its own limit
 */
'use strict';
const assert = require('assert');
const Core = require('../public/js/bunkering-core.js');
let pass = 0; let failed = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); } }

const mk = (id, name, role, cap) => ({ id, name, fuelGrade: 'hfo', side: 'port', fuelRole: role, tankNo: 1, capacity: cap, capacityM3: cap,
  calibration: {}, calcType: 'doubleInterpManual', soundingMethod: 'doubleInterpManual' });
const tanks = [mk('t1', 'NO.1 HFO', 'storage', 500), mk('t2', 'NO.2 HFO', 'storage', 500), mk('t3', 'NO.3 HFO', 'storage', 400),
  mk('t4', 'HFO SETTLING', 'settling', 60), mk('t5', 'HFO SERVICE', 'service', 60), mk('t6', 'NO.4 HFO', 'storage', 300)];
const rob = { t1: 12, t2: 2, t3: 200, t4: 30, t5: 30, t6: 6 };   // m3 in each tank before the delivery
const rows = {};
for (const t of tanks) rows[t.id] = { reading: rob[t.id], fuelType: 'hfo', unitValue: 0.98, tempC: 40 };
const bundle = { vessel: { name: 'T' }, voyage: {}, readings: {}, tanks: { fuel: tanks }, fuelReport: { header: {}, rows } };
const base = { fuelType: 'hfo', density15: 0.98, tempC: 40 };
const cand = Core.fillCandidates(bundle, 'hfo');
const by = (id) => cand.find((c) => c.tankId === id);

check('settling and service tanks are not offered', () => {
  assert.deepStrictEqual(cand.map((c) => c.tankId).sort(), ['t1', 't2', 't3', 't6']);
});
check('the weight in each tank is known (the 5 and 10 MT rules need it)', () => {
  assert.ok(by('t3').robMT > 150 && by('t6').robMT > 4, JSON.stringify(cand.map((c) => c.robMT)));
});
check('a tank holding 5 MT or more is flagged as mixing', () => {
  assert.strictEqual(by('t6').mixWarn, by('t6').robMT >= 5);
  assert.strictEqual(by('t2').mixWarn, false);
  assert.strictEqual(by('t3').mixWarn, true);
});
check('a residual tank over 10 MT is not suggested', () => {
  assert.strictEqual(by('t3').notSuggested, true);
  assert.strictEqual(by('t2').notSuggested, false);
});
const sug = Core.suggestFillTanks(bundle, { ...base, quantityMT: 700 });
check('the suggestion is the emptiest first and leaves out the full tank', () => {
  assert.deepStrictEqual(sug.tankIds.slice(0, 2), ['t2', 't6'].filter((id) => !by(id).notSuggested));
  assert.ok(!sug.tankIds.includes('t3'));
  assert.ok(sug.skipped.some((k) => /NO.3/.test(k.name)));
});
check('only as many tanks as the parcel needs', () => {
  const small = Core.suggestFillTanks(bundle, { ...base, quantityMT: 100 });
  assert.strictEqual(small.tankIds.length, 1);
  assert.strictEqual(small.tankIds[0], 't2');
});

const fill = Core.distributeToSequence(bundle, { ...base, quantityMT: 700, mode: 'fill85' });
check('fill to 85% first: the emptiest tank is filled to its limit, the rest goes on', () => {
  const [a, b] = fill.sequence;
  assert.strictEqual(a.tankId, 't2');
  assert.ok(Math.abs(a.targetVolumeM3 - 425) < 0.01, 'first tank to 85% of 500, got ' + a.targetVolumeM3);
  assert.ok(b.targetVolumeM3 > rob[b.tankId], 'the second tank takes the rest');
});
check('what is placed adds up to the parcel', () => {
  const added = fill.sequence.reduce((sum, s) => sum + (s.targetVolumeM3 - rob[s.tankId]), 0);
  assert.ok(added > 700 * 0.95 && added < 700 * 1.1, 'added m3 ' + added);
});
check('a tank with 5 MT or more in it is warned about when it takes fuel', () => {
  assert.ok(fill.warnings.some((w) => /mix with it/.test(w) && /NO.4/.test(w)) || by('t6').robMT < 5, fill.warnings.join(' | '));
});
check('a tank with 10 MT or more is never part of the suggestion', () => {
  assert.ok(!fill.sequence.some((s) => s.tankId === 't3'));
});

const eq = Core.distributeToSequence(bundle, { ...base, quantityMT: 300, mode: 'equal-split', tankIds: ['t1', 't2'] });
check('equal split: the same volume goes into each chosen tank', () => {
  const adds = eq.sequence.map((s) => s.targetVolumeM3 - rob[s.tankId]);
  assert.strictEqual(adds.length, 2);
  assert.ok(Math.abs(adds[0] - adds[1]) < 0.01, adds.join(' vs '));
});
check('equal split: a tank that cannot take its share is capped and the rest handed on', () => {
  const capped = Core.distributeToSequence(bundle, { ...base, quantityMT: 700, mode: 'equal-split', tankIds: ['t2', 't6'] });
  const t6 = capped.sequence.find((s) => s.tankId === 't6');
  assert.ok(Math.abs(t6.targetVolumeM3 - 255) < 0.01, '85% of 300 is 255, got ' + t6.targetVolumeM3);
});
check('ticked tanks are used as they are, even with fuel already in them', () => {
  const r = Core.distributeToSequence(bundle, { ...base, quantityMT: 50, mode: 'fill85', tankIds: ['t3'] });
  assert.strictEqual(r.sequence[0].tankId, 't3');
  assert.ok(r.warnings.some((w) => /mix with it/.test(w)));
});
check('a parcel that does not fit says how much is left over', () => {
  const r = Core.distributeToSequence(bundle, { ...base, quantityMT: 5000, mode: 'fill85' });
  assert.ok(r.warnings.some((w) => /short of this parcel/.test(w)), r.warnings.join(' | '));
});
check('the plan rows carry the target as a weight and as a dip', () => {
  const plan = Core.normalizePlan(bundle, { header: { fuelType: 'hfo', bunkerQuantityMT: 100, density15: 0.98, tempC: 40 },
    sequence: [{ tankId: 't2', targetVolumeM3: 100 }] }, null);
  const r = Core.computeBunkerPlan(bundle, plan, null).rows[0];
  assert.ok(r.targetVolumeMT > 90 && r.targetVolumeMT < 110, 'target MT ' + r.targetVolumeMT);
  assert.ok('targetSoundingMM' in r);
});

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

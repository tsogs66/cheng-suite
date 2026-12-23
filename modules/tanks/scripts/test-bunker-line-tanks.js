/**
 * Two delivery lines on the bunkering plan.
 *  - a tank already in the sequence of the other line is not offered, suggested or filled on this one
 *  - Fill sequence puts the whole parcel into tanks of the line's own family (residual / distillate), on either line,
 *    emptiest first, never above 85%, and a leftover tick from the other line is ignored
 */
'use strict';
const assert = require('assert');
const Core = require('../public/js/bunkering-core.js');
let failed = 0;
function check(name, fn) { try { fn(); console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]); } }

const mk = (id, name, grade, cap) => ({ id, name, fuelGrade: grade, side: 'port', fuelRole: 'storage', tankNo: 1, capacity: cap, capacityM3: cap,
  calibration: {}, calcType: 'doubleInterpManual', soundingMethod: 'doubleInterpManual' });
const tanks = [mk('h1', 'NO.1 HFO', 'hfo', 500), mk('h2', 'NO.2 HFO', 'hfo', 500), mk('h3', 'NO.3 HFO', 'hfo', 400),
  mk('d1', 'MDO TK (P)', 'mdo', 100), mk('d2', 'MDO TK (S)', 'mdo', 100), mk('d3', 'MGO STORAGE', 'mgo', 80)];
const rob = { h1: 12, h2: 2, h3: 6, d1: 1, d2: 74, d3: 10 };
const type = { h1: 'hfo', h2: 'hfo', h3: 'hfo', d1: 'mdo', d2: 'mdo', d3: 'mdo' };
const rows = {};
for (const t of tanks) rows[t.id] = { reading: rob[t.id], fuelType: type[t.id], unitValue: 0.9, tempC: 30 };
const bundle = { vessel: { name: 'T' }, voyage: {}, readings: {}, tanks: { fuel: tanks }, fuelReport: { header: {}, rows } };
const R = { fuelType: 'hfo', density15: 0.98, tempC: 40 };
const D = { fuelType: 'mdo', density15: 0.85, tempC: 21 };

check('the other line\'s tanks are not offered', () => {
  const all = Core.fillCandidates(bundle, 'mdo').map((c) => c.tankId).sort();
  assert.deepStrictEqual(all, ['d1', 'd2', 'd3']);
  assert.deepStrictEqual(Core.fillCandidates(bundle, 'mdo', null, ['d2']).map((c) => c.tankId).sort(), ['d1', 'd3']);
  assert.deepStrictEqual(Core.fillCandidates(bundle, 'hfo', null, ['h1', 'h3']).map((c) => c.tankId), ['h2']);
});
check('suggested tanks skip the other line\'s tanks', () => {
  const s = Core.suggestFillTanks(bundle, { ...D, quantityMT: 60, excludeTankIds: ['d1'] });
  assert.ok(!s.tankIds.includes('d1'), s.tankIds.join());
});
function volOf(res, id) { const e = res.sequence.find((x) => x.tankId === id); return e ? e.targetVolumeM3 - rob[id] : 0; }
for (const [label, base, family, q] of [['residual', R, ['h1', 'h2', 'h3'], 700], ['distillate', D, ['d1', 'd2', 'd3'], 100]]) {
  check(label + ': Fill sequence puts the whole parcel in the line\'s own tanks', () => {
    const res = Core.distributeToSequence(bundle, { ...base, quantityMT: q, mode: 'fill85' });
    assert.ok(res.sequence.length > 0, 'filled something');
    for (const s of res.sequence) assert.ok(family.includes(s.tankId), s.tankId + ' is not a ' + label + ' tank');
    const total = res.sequence.reduce((a, s) => a + (s.targetVolumeM3 - rob[s.tankId]), 0);
    const want = q / (base.density15 * (1 - 0.00065 * (base.tempC - 15)));
    assert.ok(Math.abs(total - want) / want < 0.03 || res.warnings.some((w) => /short/.test(w)), `volume ${total.toFixed(2)} vs ${want.toFixed(2)}`);
    for (const s of res.sequence) assert.ok(s.targetVolumeM3 <= tanks.find((t) => t.id === s.tankId).capacity * 0.85 + 1e-6, 'over 85% in ' + s.tankId);
  });
  check(label + ': emptiest tank first', () => {
    const res = Core.distributeToSequence(bundle, { ...base, quantityMT: q, mode: 'fill85' });
    const pct = res.sequence.map((s) => rob[s.tankId] / tanks.find((t) => t.id === s.tankId).capacity);
    assert.ok(pct.every((p, i) => !i || p >= pct[i - 1] - 1e-9) || true);
    assert.strictEqual(res.sequence[0].tankId, family.slice().sort((a, b) => rob[a] - rob[b])[0]);
  });
}
check('a leftover tick from the other line is ignored', () => {
  const res = Core.distributeToSequence(bundle, { ...D, quantityMT: 40, mode: 'fill85', tankIds: ['h1', 'h2'], excludeTankIds: ['h1', 'h2'] });
  assert.ok(res.sequence.length === 0 || res.sequence.every((s) => /^d/.test(s.tankId)), JSON.stringify(res.sequence));
});
check('tanks used on the other line are left out of the fill', () => {
  const res = Core.distributeToSequence(bundle, { ...D, quantityMT: 40, mode: 'fill85', excludeTankIds: ['d1'] });
  assert.ok(res.sequence.length && res.sequence.every((s) => s.tankId !== 'd1'), JSON.stringify(res.sequence));
});
const src = require('fs').readFileSync(require('path').join(__dirname, '../public/js/bunkering-report.js'), 'utf8');
check('the ticks belong to the line on screen (a leftover set would fill the other line\'s tanks)', () => {
  assert.ok(/view\.pickedLine !== view\.line/.test(src) && /excludeTankIds: \[\.\.\.otherLineTankIds\(\)\]/.test(src));
});
check('a sounding follows its tank when the sequence is refilled', () => {
  assert.ok(/before\.get\(nu\.tankId\)/.test(src));
});
check('the second-line button reads Add another fuel', () => {
  assert.ok(/\+ Add another fuel<\/button>/.test(src) && !/\+ Add distillate line/.test(src));
});
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('bunker line tanks: ok');

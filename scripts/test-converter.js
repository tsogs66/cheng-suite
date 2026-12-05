#!/usr/bin/env node
'use strict';
/* The Converter: unit factors, the formulas used on our own pages, and the reference tables. */
const assert = require('assert');
const C = require('../apps/web/js/converter.js');
let n = 0; const ok = (name, cond, detail) => { n++; assert.ok(cond, name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? Math.abs(b) * 1e-6 + 1e-9 : tol);
const conv = (tab, v, from, to) => C.convertAll(tab, v, from).find((r) => r.symbol === to).value;

/* every tab: a unit converted to itself and back is the same number, and a symbol appears once */
Object.keys(C.UNITS).forEach((tab) => {
  const syms = C.UNITS[tab].units.map((u) => u[0]);
  ok(tab + ' symbols are unique', new Set(syms).size === syms.length, syms);
  C.UNITS[tab].units.forEach((u) => {
    C.UNITS[tab].units.forEach((w) => {
      const there = conv(tab, 37.5, u[0], w[0]), back = conv(tab, there, w[0], u[0]);
      ok(tab + ' ' + u[0] + ' to ' + w[0] + ' and back', near(back, 37.5, 37.5 * 1e-9 + 1e-9), [there, back]);
    });
  });
});

/* known values */
ok('1 nm = 1852 m', near(conv('length', 1, 'nm', 'm'), 1852));
ok('1 nm = 1.852 km', near(conv('distance', 1, 'nm', 'km'), 1.852));
ok('10 cables = 1 nm', near(conv('distance', 10, 'cable', 'nm'), 1));
ok('1 bar = 14.5038 psi', near(conv('pressure', 1, 'bar', 'psi'), 14.5037738, 1e-5));
ok('1 bar = 10.1972 m of water', near(conv('pressure', 1, 'bar', 'mH₂O'), 10.19716, 1e-4));
ok('1 atm = 101.325 kPa', near(conv('pressure', 1, 'atm', 'kPa'), 101.325));
ok('100 °C = 212 °F = 373.15 K', near(conv('temperature', 100, '°C', '°F'), 212) && near(conv('temperature', 100, '°C', 'K'), 373.15));
ok('-40 °C = -40 °F', near(conv('temperature', -40, '°C', '°F'), -40));
ok('12 kn = 22.224 km/h', near(conv('speed', 12, 'kn', 'km/h'), 22.224));
ok('1 US barrel = 158.987 L = 42 US gal', near(conv('volume', 1, 'bbl', 'L'), 158.987295, 1e-4) && near(conv('volume', 1, 'bbl', 'US gal'), 42));
ok('1 kW = 1.35962 PS = 1.34102 hp', near(conv('power', 1, 'kW', 'PS'), 1.359622, 1e-5) && near(conv('power', 1, 'kW', 'hp'), 1.341022, 1e-5));
ok('1 kWh = 3600 kJ', near(conv('energy', 1, 'kWh', 'kJ'), 3600));
ok('1 long ton = 1.01605 t', near(conv('mass', 1, 'LT', 't'), 1.0160469, 1e-6));
ok('1 kcal/kg = 4.184 kJ/kg', near(conv('calorific', 1, 'kcal/kg', 'kJ/kg'), 4.184));
ok('1 St = 100 cSt', near(conv('kinematic', 1, 'St', 'cSt'), 100));
ok('1 P = 100 cP', near(conv('dynamic', 1, 'P', 'cP'), 100));
ok('1 rad = 57.2958 °', near(conv('angle', 1, 'rad', '°'), 57.29578, 1e-5));
ok('1 lb/hp·h = 608.28 g/kWh', near(conv('sfoc', 1, 'lb/hp·h', 'g/kWh'), 608.2774, 1e-3));
ok('380 cSt on the other scales', (() => { const s = C.viscosityScales(380); return near(s.redwood1, 1539, 1) && near(s.engler, 50, 0.5); })());

/* positions */
ok('12.5 ° = 12 ° 30 ′', (() => { const d = C.ddToDm(12.5); return d.deg === 12 && near(d.min, 30); })());
ok('-33 ° 51 ′ 54 ″ = -33.865 °', near(C.dmsToDd(33, 51, 54, -1), -33.865));
ok('dms back from decimal', (() => { const d = C.ddToDms(51.5074); return d.deg === 51 && d.min === 30 && near(d.sec, 26.64, 0.01); })());

/* formulas used on our pages */
const f = (id) => C.FORMULAS.find((x) => x.id === id);
const run = (id, raw) => C.runFormula(f(id), raw);
const val = (res, label) => res.find((r) => r[0] === label)[1];
ok('engine speed 80 rpm, pitch 5.85 m = 15.16 kn', near(val(run('engSpeed', { rpm: 80, pitch: 5.85 }), 'Engine speed'), 15.16199, 1e-4));
ok('engine distance from revs', near(val(run('engDistRevs', { pitch: 5.85, revs: 115200 }), 'Engine distance'), 363.89, 0.01));
ok('engine distance from rpm and hours matches revs', near(val(run('engDistRpm', { rpm: 80, pitch: 5.85, hrs: 24 }), 'Engine distance'), val(run('engDistRevs', { pitch: 5.85, revs: 80 * 60 * 24 }), 'Engine distance')));
ok('rpm from revs', near(val(run('rpmRevs', { revs: 115200, hrs: 24 }), 'Average RPM'), 80));
ok('ship speed', near(val(run('shipSpeed', { dist: 360, hrs: 24 }), 'Ship speed'), 15));
ok('slip 5 %', near(val(run('slip', { eng: 300, ship: 285 }), 'Slip'), 5));
ok('negative slip when the ship beats the propeller', val(run('slip', { eng: 300, ship: 306 }), 'Slip') < 0);
ok('% MCR and kW from rpm (cube law)', (() => { const r = run('mcr', { rpm: 80, mcrRpm: 91, mcrKw: 18630 }); return near(val(r, '% MCR'), 67.943, 1e-3) && near(val(r, 'Power'), 12657.8, 0.1); })());
ok('the exponent can be changed', near(val(run('mcr', { rpm: 90, mcrRpm: 100, mcrKw: 1000, exp: 2 }), '% MCR'), 81));
ok('rpm for a given % MCR returns the same rpm', near(val(run('rpmFromMcr', { pct: 67.94316660274878, mcrRpm: 91, mcrKw: 18630 }), 'RPM'), 80, 1e-6));
ok('shaft power from torque', near(val(run('shaftKw', { rpm: 60, tq: 1000 }), 'Shaft power'), 6283.19, 0.01));
ok('SFOC measured 170 g/kWh', near(val(run('sfocActual', { mt: 48.96, kw: 12000, hrs: 24 }), 'SFOC'), 170));
ok('reference SFOC default curve at 100 %', near(val(run('sfocRef', { s100: 170, load: 100 }), 'Reference SFOC'), 170));
ok('reference SFOC with the 85 % point is calibrated to it', near(val(run('sfocRef', { s100: 170, s85: 168, load: 85 }), 'Reference SFOC'), 168, 0.05));
ok('SFOC ISO correction', near(val(run('isoSfoc', { sfoc: 170, ref: 42700, act: 40500 }), 'SFOC (ISO)'), 179.23, 0.01));
ok('expected fuel', near(val(run('fuelExpected', { sfoc: 170, kw: 12000, hrs: 24 }), 'Fuel'), 48.96));
ok('MT per day', near(val(run('mtDay', { mt: 20, hrs: 12 }), 'Consumption'), 40));
ok('generator load', near(val(run('geLoad', { kw: 222, max: 650 }), 'Load'), 34.1538, 1e-3));
ok('generator fuel share', near(val(run('geShare', { tot: 1, hrs: 22, all: 32 }), 'Fuel share'), 0.6875));
ok('volume to weight uses the 54B factor', (() => { const r = run('volToMt', { vol: 100, d15: 950, t: 60 }); return val(r, 'VCF 54B') > 0.96 && val(r, 'VCF 54B') < 0.975 && near(val(r, 'Weight in air'), val(r, 'GSV @15 °C') * 0.9489, 1e-4); })());
ok('weight to volume reverses volume to weight', (() => { const a = run('volToMt', { vol: 100, d15: 950, t: 60 }); const b = run('mtToVol', { mt: val(a, 'Weight in air'), d15: 950, t: 60 }); return near(val(b, 'Observed volume'), 100, 1e-6); })());
ok('API gravity of 1.0 SG is 10', near(val(run('api', { sg: 1 }), 'API gravity'), 10));
ok('SG from API 10 is 1', near(val(run('api', { api: 10 }), 'Specific gravity'), 1));
ok('ullage and innage', near(val(run('innage', { pipe: 1000, u: 250 }), 'Innage'), 750) && near(val(run('innage', { pipe: 1000, i: 750 }), 'Ullage'), 250));
ok('tank filling', (() => { const r = run('fill', { vol: 800, cap: 1000, lim: 85 }); return near(val(r, 'Filled'), 80) && near(val(r, 'Room to the limit'), 50); })());
ok('time to bunker', near(val(run('bunkerTime', { q: 700, rate: 350 }), 'Time'), 2));
ok('ROB', near(val(run('rob', { prev: 1000, rec: 500, cons: 40 }), 'ROB'), 1460));
ok('days of fuel', near(val(run('days', { rob: 600, day: 30 }), 'Days'), 20));
ok('fuel for a leg', near(val(run('voyFuel', { dist: 3600, v: 15, day: 30 }), 'Fuel'), 300));
ok('fresh water allowance', near(val(run('fwa', { disp: 50000, tpc: 50 }), 'FWA'), 250));
ok('dock water allowance in sea water is zero', near(val(run('fwa', { disp: 50000, tpc: 50, dens: 1025 }), 'DWA'), 0));
ok('TPC', near(val(run('tpc', { awp: 7000 }), 'TPC'), 71.75));
ok('three-phase current', (() => { const r = run('elec', { v: 450, p: 500 }); return near(val(r, 'Current'), 500 * 1000 / (Math.sqrt(3) * 450 * 0.8), 1e-6); })());
ok('pump affinity laws', (() => { const r = run('pump', { n1: 1000, n2: 1100, q: 100, h: 50, p: 20 }); return near(val(r, 'New flow'), 110) && near(val(r, 'New head'), 60.5) && near(val(r, 'New power'), 26.62, 1e-3); })());
ok('great circle: 1 degree of latitude is 60 nm', near(val(run('gc', { la1: 0, lo1: 0, la2: 1, lo2: 0 }), 'Great-circle distance'), 60.04, 0.05));
ok('a formula gives nothing until its boxes are filled', run('engSpeed', { rpm: 80 }) === null && run('engSpeed', { rpm: '', pitch: '' }) === null);
ok('optional boxes may stay empty', run('sfocRef', { s100: 170, load: 90 }) !== null);
ok('a comma is a decimal point', near(val(run('engSpeed', { rpm: '80,5', pitch: '5,85' }), 'Engine speed'), 80.5 * 5.85 * 60 / 1852, 1e-6));

/* tables */
ok('Beaufort has force 0 to 12', C.TABLES.beaufort.rows.length === 13);
ok('Douglas sea state has 0 to 9', C.TABLES.douglasSea.rows.length === 10 && C.TABLES.douglasSwell.rows.length === 10);
ok('every table row has as many cells as its head', Object.keys(C.TABLES).every((k) => C.TABLES[k].rows.every((r) => r.length === C.TABLES[k].head.length)), Object.keys(C.TABLES).filter((k) => C.TABLES[k].rows.some((r) => r.length !== C.TABLES[k].head.length)));
ok('the spelling alphabet has 36 entries', C.TABLES.phonetic.rows.length === 36);
ok('every formula names where it is used', C.FORMULAS.every((x) => x.where && x.formula && x.title));
ok('formula ids are unique', new Set(C.FORMULAS.map((x) => x.id)).size === C.FORMULAS.length);
console.log('converter: ' + n + ' checks passed');

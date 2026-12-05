/**
 * Converter — unit conversions, the formulas Voyage Chief / Tank Chief / Performance use, and seafarer reference tables.
 *
 * Pure data and pure functions live here (window.ChengConvert) so they can be tested without a browser; the page
 * itself is apps/web/js/modules/converter.js.
 *
 * Every factor is exact or the usual defined value (1 nm = 1852 m, 1 lb = 0.45359237 kg, 1 US gal = 3.785411784 L ...).
 */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------------- units
     [symbol, name, factor to the tab's base unit]. A factor of null means the tab converts with functions (temperature). */
  var UNITS = {
    length: { label: 'Length', base: 'm', units: [
      ['mm', 'millimetre', 0.001], ['cm', 'centimetre', 0.01], ['m', 'metre', 1], ['km', 'kilometre', 1000],
      ['in', 'inch', 0.0254], ['ft', 'foot', 0.3048], ['yd', 'yard', 0.9144], ['fm', 'fathom (6 ft)', 1.8288],
      ['cable', 'cable (1/10 nm)', 185.2], ['mi', 'statute mile', 1609.344], ['nm', 'nautical mile', 1852]] },
    distance: { label: 'Distance', base: 'nm', units: [
      ['nm', 'nautical mile', 1], ['km', 'kilometre', 1 / 1.852], ['mi', 'statute mile', 1609.344 / 1852],
      ['cable', 'cable (1/10 nm)', 0.1], ['m', 'metre', 1 / 1852], ['ft', 'foot', 0.3048 / 1852], ['′', 'minute of latitude', 1]] },
    area: { label: 'Area', base: 'm²', units: [
      ['mm²', 'square millimetre', 1e-6], ['cm²', 'square centimetre', 1e-4], ['m²', 'square metre', 1], ['ha', 'hectare', 10000],
      ['km²', 'square kilometre', 1e6], ['in²', 'square inch', 0.00064516], ['ft²', 'square foot', 0.09290304],
      ['yd²', 'square yard', 0.83612736], ['acre', 'acre', 4046.8564224], ['nm²', 'square nautical mile', 3429904]] },
    volume: { label: 'Volume', base: 'm³', units: [
      ['mL', 'millilitre', 1e-6], ['L', 'litre', 1e-3], ['m³', 'cubic metre', 1], ['in³', 'cubic inch', 1.6387064e-5],
      ['ft³', 'cubic foot', 0.028316846592], ['yd³', 'cubic yard', 0.764554857984], ['US gal', 'US gallon', 0.003785411784],
      ['imp gal', 'imperial gallon', 0.00454609], ['US qt', 'US quart', 0.000946352946], ['bbl', 'barrel (42 US gal)', 0.158987294928]] },
    mass: { label: 'Mass / weight', base: 'kg', units: [
      ['g', 'gram', 0.001], ['kg', 'kilogram', 1], ['t', 'tonne (MT, metric)', 1000], ['lb', 'pound', 0.45359237],
      ['oz', 'ounce', 0.028349523125], ['LT', 'long ton (2240 lb)', 1016.0469088], ['ST', 'short ton (2000 lb)', 907.18474]] },
    density: { label: 'Density', base: 'kg/m³', units: [
      ['kg/m³', 'kilogram per cubic metre', 1], ['g/cm³', 'gram per cubic centimetre', 1000], ['kg/L', 'kilogram per litre', 1000],
      ['t/m³', 'tonne per cubic metre', 1000], ['lb/ft³', 'pound per cubic foot', 16.01846337396],
      ['lb/US gal', 'pound per US gallon', 119.826427316], ['lb/bbl', 'pound per barrel', 2.853010174]] },
    pressure: { label: 'Pressure', base: 'Pa', units: [
      ['Pa', 'pascal', 1], ['kPa', 'kilopascal', 1e3], ['MPa', 'megapascal', 1e6], ['bar', 'bar', 1e5], ['mbar', 'millibar', 100],
      ['kgf/cm²', 'kilogram-force per cm² (at)', 98066.5], ['atm', 'standard atmosphere', 101325], ['psi', 'pound per square inch', 6894.757293168],
      ['mH₂O', 'metre of water', 9806.65], ['mmH₂O', 'millimetre of water', 9.80665], ['mmHg', 'millimetre of mercury', 133.322387415],
      ['inHg', 'inch of mercury', 3386.389]] },
    temperature: { label: 'Temperature', base: '°C', units: [['°C', 'degree Celsius', null], ['°F', 'degree Fahrenheit', null], ['K', 'kelvin', null], ['°R', 'degree Rankine', null]] },
    speed: { label: 'Speed', base: 'm/s', units: [
      ['kn', 'knot', 1852 / 3600], ['m/s', 'metre per second', 1], ['km/h', 'kilometre per hour', 1 / 3.6], ['mph', 'mile per hour', 0.44704],
      ['ft/s', 'foot per second', 0.3048], ['ft/min', 'foot per minute', 0.00508]] },
    flow: { label: 'Flow', base: 'm³/h', units: [
      ['m³/h', 'cubic metre per hour', 1], ['m³/s', 'cubic metre per second', 3600], ['m³/day', 'cubic metre per day', 1 / 24],
      ['L/min', 'litre per minute', 0.06], ['L/h', 'litre per hour', 0.001], ['US gpm', 'US gallon per minute', 0.227124707],
      ['imp gpm', 'imperial gallon per minute', 0.272765400], ['bbl/h', 'barrel per hour', 0.158987294928], ['bbl/day', 'barrel per day', 0.158987294928 / 24],
      ['ft³/min', 'cubic foot per minute', 1.699010796]] },
    power: { label: 'Power', base: 'kW', units: [
      ['W', 'watt', 0.001], ['kW', 'kilowatt', 1], ['MW', 'megawatt', 1000], ['hp', 'horsepower (mechanical, 550 ft·lbf/s)', 0.74569987158],
      ['PS', 'metric horsepower (CV, ch)', 0.73549875], ['kcal/h', 'kilocalorie per hour', 4.184 / 3600], ['BTU/h', 'BTU per hour', 0.00029307107],
      ['ft·lbf/s', 'foot-pound per second', 0.0013558179]] },
    torque: { label: 'Torque', base: 'N·m', units: [
      ['N·m', 'newton metre', 1], ['kN·m', 'kilonewton metre', 1000], ['kgf·m', 'kilogram-force metre', 9.80665],
      ['lbf·ft', 'pound-force foot', 1.3558179483], ['lbf·in', 'pound-force inch', 0.1129848290]] },
    energy: { label: 'Energy / work', base: 'kJ', units: [
      ['J', 'joule', 0.001], ['kJ', 'kilojoule', 1], ['MJ', 'megajoule', 1000], ['kWh', 'kilowatt-hour', 3600], ['kcal', 'kilocalorie', 4.184],
      ['BTU', 'British thermal unit (IT)', 1.05505585262], ['ft·lbf', 'foot-pound force', 0.0013558179], ['hp·h', 'horsepower-hour', 2684.5195]] },
    calorific: { label: 'Heating value', base: 'kJ/kg', units: [
      ['kJ/kg', 'kilojoule per kilogram', 1], ['MJ/kg', 'megajoule per kilogram', 1000], ['kcal/kg', 'kilocalorie per kilogram', 4.184],
      ['BTU/lb', 'BTU per pound', 2.326], ['kWh/kg', 'kilowatt-hour per kilogram', 3600]] },
    kinematic: { label: 'Viscosity (kinematic)', base: 'cSt', units: [
      ['cSt', 'centistokes (mm²/s)', 1], ['mm²/s', 'square millimetre per second', 1], ['St', 'stokes', 100], ['m²/s', 'square metre per second', 1e6],
      ['ft²/s', 'square foot per second', 92903.04]] },
    dynamic: { label: 'Viscosity (dynamic)', base: 'mPa·s', units: [
      ['mPa·s', 'millipascal second', 1], ['cP', 'centipoise', 1], ['Pa·s', 'pascal second', 1000], ['P', 'poise', 100],
      ['lb/(ft·s)', 'pound per foot second', 1488.1639]] },
    time: { label: 'Time', base: 's', units: [
      ['s', 'second', 1], ['min', 'minute', 60], ['h', 'hour', 3600], ['day', 'day', 86400], ['week', 'week', 604800],
      ['year', 'year (365 days)', 31536000]] },
    angle: { label: 'Angle', base: '°', units: [
      ['°', 'degree', 1], ['′', 'arc minute', 1 / 60], ['″', 'arc second', 1 / 3600], ['rad', 'radian', 180 / Math.PI], ['grad', 'gradian', 0.9],
      ['turn', 'full turn', 360], ['pt', 'compass point (1/32 turn)', 11.25]] },
    sfoc: { label: 'Specific consumption', base: 'g/kWh', units: [
      ['g/kWh', 'gram per kilowatt-hour', 1], ['kg/MWh', 'kilogram per megawatt-hour', 1], ['g/MJ', 'gram per megajoule', 3.6],
      ['lb/hp·h', 'pound per horsepower-hour', 608.2774], ['g/PS·h', 'gram per metric horsepower-hour', 1 / 0.73549875]] }
  };

  /* Temperature goes through Celsius. */
  function tempToC(v, u) { return u === '°F' ? (v - 32) * 5 / 9 : u === 'K' ? v - 273.15 : u === '°R' ? (v - 491.67) * 5 / 9 : v; }
  function tempFromC(c, u) { return u === '°F' ? c * 9 / 5 + 32 : u === 'K' ? c + 273.15 : u === '°R' ? (c + 273.15) * 9 / 5 : c; }

  /** All units of a tab for one entered value. Returns [{symbol,name,value}]. */
  function convertAll(tab, value, fromSymbol) {
    var def = UNITS[tab]; if (!def || !isFinite(value)) return [];
    var from = null; def.units.forEach(function (u) { if (u[0] === fromSymbol) from = u; });
    if (!from) from = def.units[0];
    if (tab === 'temperature') {
      var c = tempToC(value, from[0]);
      return def.units.map(function (u) { return { symbol: u[0], name: u[1], value: tempFromC(c, u[0]) }; });
    }
    var base = value * from[2];
    return def.units.map(function (u) { return { symbol: u[0], name: u[1], value: base / u[2] }; });
  }

  /* Kinematic viscosity in other scales (approximate, for the high viscosities of fuel oil: above about 50 cSt). */
  function viscosityScales(cSt) {
    if (!isFinite(cSt) || cSt <= 0) return null;
    return { redwood1: cSt * 4.05, saybolt: cSt * 4.632, engler: cSt / 7.6 };
  }

  /* ---------------------------------------------------------------- fuel and tank helpers (ASTM 54B as in Tank Chief) */
  function vcf(d15kgm3, tempC) {
    var d = d15kgm3 / 1000;
    if (typeof root.vcf54B === 'function') { try { var v = root.vcf54B(d, tempC); if (isFinite(v)) return v; } catch (e) { /* use own */ } }
    var J = Math.round(d15kgm3 * 100) / 100;
    var a = d < 0.7705 ? 346.4228 / (J * J) + 0.4388 / J
      : d < 0.7875 ? -0.00336312 + 2680.3206 / (J * J)
        : d < 0.839 ? 594.5418 / (J * J)
          : d < 1.075 ? 186.9696 / (J * J) + 0.4862 / J : 330.301 / (J * J);
    var dT = tempC - 15;
    return Math.exp(-a * dT - 0.8 * a * a * dT * dT);
  }
  /** Weight correction factor (weight in air per m³ at 15 °C, t/m³): density − 0.0011. */
  function wcf(d15kgm3) { return d15kgm3 / 1000 - 0.0011; }
  function apiFromSg(sg60) { return 141.5 / sg60 - 131.5; }
  function sgFromApi(api) { return 141.5 / (api + 131.5); }

  /* ---------------------------------------------------------------- the formulas used on our own pages
     in: [key, label, unit, vesselKey?, optional?, default?]   out(v) returns [[label, value, unit, decimals]] or null. */
  var NM = 1852;
  function n(v) { return typeof v === 'number' && isFinite(v); }
  var FORMULAS = [
    { group: 'Engine & ship', id: 'engSpeed', title: 'Engine speed', formula: 'Engine speed (kn) = RPM × pitch (m) × 60 ÷ 1852',
      where: 'Voyage Summary, Performance, Trends', in: [['rpm', 'RPM', 'rpm'], ['pitch', 'Propeller pitch', 'm', 'pitch']],
      out: function (v) { return [['Engine speed', v.rpm * v.pitch * 60 / NM, 'kn', 2]]; } },
    { group: 'Engine & ship', id: 'engDistRevs', title: 'Engine distance from revolutions', formula: 'Engine distance (nm) = pitch (m) × Δrevs ÷ 1852',
      where: 'Noon report (rev counter), Voyage Summary', in: [['pitch', 'Propeller pitch', 'm', 'pitch'], ['revs', 'Revolutions in the period (Δ rev counter)', 'revs']],
      out: function (v) { return [['Engine distance', v.pitch * v.revs / NM, 'nm', 2]]; } },
    { group: 'Engine & ship', id: 'engDistRpm', title: 'Engine distance from RPM and hours', formula: 'Engine distance (nm) = RPM × pitch × 60 ÷ 1852 × hours',
      where: 'Used only when the rev counter is not known', in: [['rpm', 'RPM', 'rpm'], ['pitch', 'Propeller pitch', 'm', 'pitch'], ['hrs', 'Hours the engine ran', 'h']],
      out: function (v) { return [['Engine distance', v.rpm * v.pitch * 60 / NM * v.hrs, 'nm', 2]]; } },
    { group: 'Engine & ship', id: 'rpmRevs', title: 'Average RPM from revolutions', formula: 'RPM = Δrevs ÷ (run hours × 60)',
      where: 'Log Entry (RPM and Rev. Counter are linked)', in: [['revs', 'Revolutions in the period', 'revs'], ['hrs', 'Run hours', 'h']],
      out: function (v) { return v.hrs > 0 ? [['Average RPM', v.revs / (v.hrs * 60), 'rpm', 1]] : null; } },
    { group: 'Engine & ship', id: 'shipSpeed', title: 'Ship speed', formula: 'Ship speed (kn) = ship distance (nm) ÷ hours',
      where: 'Noon report, Voyage Summary', in: [['dist', 'Distance by ship (observed)', 'nm'], ['hrs', 'Hours', 'h']],
      out: function (v) { return v.hrs > 0 ? [['Ship speed', v.dist / v.hrs, 'kn', 2]] : null; } },
    { group: 'Engine & ship', id: 'slip', title: 'Propeller slip', formula: 'Slip % = (engine distance − ship distance) ÷ engine distance × 100',
      where: 'Noon report, Trends (engine & speed)', in: [['eng', 'Engine distance', 'nm'], ['ship', 'Ship distance', 'nm']],
      out: function (v) { return v.eng > 0 ? [['Slip', (v.eng - v.ship) / v.eng * 100, '%', 2]] : null; } },
    { group: 'Engine & ship', id: 'mcr', title: '% MCR and power from RPM (propeller law)', formula: '% MCR = (RPM ÷ MCR RPM)ⁿ × 100     kW = (RPM ÷ MCR RPM)ⁿ × MCR kW     (n = 3)',
      where: 'Voyage Summary, Performance, Trends', in: [['rpm', 'RPM', 'rpm'], ['mcrRpm', 'MCR RPM', 'rpm', 'mcrRpm'], ['mcrKw', 'MCR power', 'kW', 'mcrKw'], ['exp', 'Exponent n', '', 'propLawExp', false, 3]],
      out: function (v) { var r = Math.pow(v.rpm / v.mcrRpm, v.exp); return [['% MCR', r * 100, '%', 1], ['Power', r * v.mcrKw, 'kW', 0]]; } },
    { group: 'Engine & ship', id: 'rpmFromMcr', title: 'RPM for a given % MCR', formula: 'RPM = MCR RPM × (% MCR ÷ 100)^(1/n)',
      where: 'Performance (scramble solver)', in: [['pct', '% MCR wanted', '%'], ['mcrRpm', 'MCR RPM', 'rpm', 'mcrRpm'], ['mcrKw', 'MCR power', 'kW', 'mcrKw'], ['exp', 'Exponent n', '', 'propLawExp', false, 3]],
      out: function (v) { var r = Math.pow(v.pct / 100, 1 / v.exp); return [['RPM', v.mcrRpm * r, 'rpm', 1], ['Power', v.pct / 100 * v.mcrKw, 'kW', 0]]; } },
    { group: 'Engine & ship', id: 'shaftKw', title: 'Shaft power from torque', formula: 'P (kW) = 2π × N (rpm) × T (kN·m) ÷ 60',
      where: 'Torsionmeter / shaft power meter readings', in: [['rpm', 'RPM', 'rpm'], ['tq', 'Torque', 'kN·m']],
      out: function (v) { return [['Shaft power', 2 * Math.PI * v.rpm * v.tq / 60, 'kW', 0]]; } },
    { group: 'Engine & ship', id: 'adm', title: 'Admiralty coefficient', formula: 'C = Δ^(2/3) × V³ ÷ P     (Δ displacement t, V knots, P kW)',
      where: 'Comparing ship performance at different speeds', in: [['disp', 'Displacement', 't'], ['v', 'Speed', 'kn'], ['p', 'Power', 'kW']],
      out: function (v) { return v.p > 0 ? [['Admiralty coefficient', Math.pow(v.disp, 2 / 3) * Math.pow(v.v, 3) / v.p, '', 1]] : null; } },

    { group: 'Engine fuel', id: 'sfocActual', title: 'Specific fuel consumption (measured)', formula: 'SFOC (g/kWh) = fuel (MT) × 1 000 000 ÷ (kW × run hours)',
      where: 'Voyage Summary, Performance, Trends', in: [['mt', 'M/E fuel burned', 'MT'], ['kw', 'M/E power', 'kW'], ['hrs', 'Hours the engine ran', 'h']],
      out: function (v) { return v.kw * v.hrs > 0 ? [['SFOC', v.mt * 1e6 / (v.kw * v.hrs), 'g/kWh', 1]] : null; } },
    { group: 'Engine fuel', id: 'sfocRef', title: 'Reference SFOC at a load', formula: 'SFOC(L) = SFOC100 × (a + b × L²), L = load as a fraction;  a = 1 − b,  b = (1 − SFOC85 ÷ SFOC100) ÷ 0.2775  (default a 0.25, b 0.75)',
      where: 'Performance, Voyage Summary (SFOC against reference)', in: [['s100', 'SFOC at 100 % MCR', 'g/kWh', 'sfoc100'], ['s85', 'SFOC at 85 % MCR (optional)', 'g/kWh', 'sfoc85', true], ['load', 'Load', '% MCR']],
      out: function (v) {
        var a = 0.25, b = 0.75;
        if (n(v.s85) && v.s85 > 0) { b = (1 - v.s85 / v.s100) / 0.2775; a = 1 - b; }
        var L = Math.max(10, Math.min(110, v.load)) / 100;
        return [['Reference SFOC', v.s100 * (a + b * L * L), 'g/kWh', 1]];
      } },
    { group: 'Engine fuel', id: 'isoSfoc', title: 'SFOC corrected to the reference heating value (ISO)', formula: 'SFOC ISO = measured SFOC × LCV ref ÷ LCV actual   (LCV ref 42 700 kJ/kg)',
      where: 'Performance, Voyage Summary', in: [['sfoc', 'Measured SFOC', 'g/kWh'], ['ref', 'LCV reference', 'kJ/kg', 'lcvRef', false, 42700], ['act', 'LCV of the fuel burned', 'kJ/kg', 'lcvActual']],
      out: function (v) { return v.act > 0 ? [['SFOC (ISO)', v.sfoc * v.ref / v.act, 'g/kWh', 1]] : null; } },
    { group: 'Engine fuel', id: 'fuelExpected', title: 'Expected fuel for a power and time', formula: 'Fuel (MT) = SFOC (g/kWh) × kW × hours ÷ 1 000 000',
      where: 'Voyage Summary (expected against burned)', in: [['sfoc', 'SFOC', 'g/kWh'], ['kw', 'Power', 'kW'], ['hrs', 'Hours', 'h']],
      out: function (v) { return [['Fuel', v.sfoc * v.kw * v.hrs / 1e6, 'MT', 3], ['per day', v.sfoc * v.kw * 24 / 1e6, 'MT/day', 2]]; } },
    { group: 'Engine fuel', id: 'mtDay', title: 'Daily consumption from a period', formula: 'MT/day = consumed (MT) ÷ hours × 24',
      where: 'Noon report, Consumption Plan, Trends', in: [['mt', 'Consumed', 'MT'], ['hrs', 'Hours in the period', 'h']],
      out: function (v) { return v.hrs > 0 ? [['Consumption', v.mt / v.hrs * 24, 'MT/day', 2], ['per hour', v.mt / v.hrs * 1000, 'kg/h', 1]] : null; } },
    { group: 'Engine fuel', id: 'geLoad', title: 'Generator load', formula: 'Load % = average kW ÷ maximum kW × 100',
      where: 'Voyage Summary (Generators, Boiler & Incinerator)', in: [['kw', 'Average load', 'kW'], ['max', 'Maximum (nameplate)', 'kW']],
      out: function (v) { return v.max > 0 ? [['Load', v.kw / v.max * 100, '%', 1]] : null; } },
    { group: 'Engine fuel', id: 'geShare', title: 'Generator fuel share', formula: 'Share (MT) = total G/E fuel × unit run hours ÷ total run hours of all units',
      where: 'Voyage Summary (fuel share is calculated)', in: [['tot', 'Total G/E fuel', 'MT'], ['hrs', 'Hours this generator ran', 'h'], ['all', 'Hours all generators ran together', 'h']],
      out: function (v) { return v.all > 0 ? [['Fuel share', v.tot * v.hrs / v.all, 'MT', 3]] : null; } },

    { group: 'Fuel, tanks & bunkering', id: 'volToMt', title: 'Volume to weight in air (ASTM 54B / 56)', formula: 'GSV @15 = observed volume × VCF;  weight in air (MT) = GSV × (density @15 ÷ 1000 − 0.0011)',
      where: 'Tank sounding tables, Daily Soundings, Bunker Summary', in: [['vol', 'Observed volume', 'm³'], ['d15', 'Density @15 °C', 'kg/m³'], ['t', 'Temperature', '°C']],
      out: function (v) { var f = vcf(v.d15, v.t); var g = v.vol * f; return [['VCF 54B', f, '', 4], ['GSV @15 °C', g, 'm³', 3], ['Weight in air', g * wcf(v.d15), 'MT', 3]]; } },
    { group: 'Fuel, tanks & bunkering', id: 'mtToVol', title: 'Weight in air to volume', formula: 'Observed volume = MT ÷ ((density @15 ÷ 1000 − 0.0011) × VCF)',
      where: 'Bunkering Plan (MT to fill), Consumption Plan', in: [['mt', 'Weight in air', 'MT'], ['d15', 'Density @15 °C', 'kg/m³'], ['t', 'Temperature', '°C']],
      out: function (v) { var f = vcf(v.d15, v.t); return [['VCF 54B', f, '', 4], ['Observed volume', v.mt / (wcf(v.d15) * f), 'm³', 3], ['Volume @15 °C', v.mt / wcf(v.d15), 'm³', 3]]; } },
    { group: 'Fuel, tanks & bunkering', id: 'api', title: 'API gravity and specific gravity', formula: '°API = 141.5 ÷ SG(60/60 °F) − 131.5',
      where: 'Bunker delivery notes from American suppliers', in: [['sg', 'Specific gravity (60/60 °F)', '', null, true], ['api', 'or API gravity', '°API', null, true]],
      out: function (v) { if (n(v.sg) && v.sg > 0) return [['API gravity', apiFromSg(v.sg), '°API', 2]]; if (n(v.api)) return [['Specific gravity', sgFromApi(v.api), '', 4]]; return null; } },
    { group: 'Fuel, tanks & bunkering', id: 'innage', title: 'Ullage and innage', formula: 'Innage = sounding pipe height − ullage      Ullage = sounding pipe height − innage',
      where: 'Sounding method Ullage / Innage on every sounding page', in: [['pipe', 'Sounding pipe height', 'cm'], ['u', 'Ullage', 'cm', null, true], ['i', 'or innage', 'cm', null, true]],
      out: function (v) { if (n(v.u)) return [['Innage', v.pipe - v.u, 'cm', 1]]; if (n(v.i)) return [['Ullage', v.pipe - v.i, 'cm', 1]]; return null; } },
    { group: 'Fuel, tanks & bunkering', id: 'fill', title: 'Tank content and filling limit', formula: 'Filled % = volume ÷ 100 % capacity × 100;  room to the limit = capacity × limit % − volume',
      where: 'Bunkering Plan (85 % and 95 % limits)', in: [['vol', 'Volume now', 'm³'], ['cap', '100 % capacity', 'm³'], ['lim', 'Filling limit', '%', null, false, 85]],
      out: function (v) { return v.cap > 0 ? [['Filled', v.vol / v.cap * 100, '%', 1], ['Room to the limit', v.cap * v.lim / 100 - v.vol, 'm³', 2]] : null; } },
    { group: 'Fuel, tanks & bunkering', id: 'bunkerTime', title: 'Time to bunker', formula: 'Hours = quantity ÷ delivery rate',
      where: 'Bunkering Plan (time to bunker, time remaining)', in: [['q', 'Quantity to take', 'MT'], ['rate', 'Delivery rate', 'MT/h']],
      out: function (v) { if (!(v.rate > 0)) return null; var h = v.q / v.rate; return [['Time', h, 'h', 2], ['as h:min', Math.floor(h) + ' h ' + Math.round((h % 1) * 60) + ' min', '', null]]; } },
    { group: 'Fuel, tanks & bunkering', id: 'rob', title: 'Remaining on board', formula: 'ROB = previous ROB + received − consumed',
      where: 'Every ROB line of the noon report', in: [['prev', 'Previous ROB', 'MT'], ['rec', 'Received', 'MT'], ['cons', 'Consumed', 'MT']],
      out: function (v) { return [['ROB', v.prev + v.rec - v.cons, 'MT', 3]]; } },
    { group: 'Fuel, tanks & bunkering', id: 'days', title: 'Days of fuel left', formula: 'Days = ROB ÷ consumption per day',
      where: 'Short-bunker warning, Consumption Plan', in: [['rob', 'ROB', 'MT'], ['day', 'Consumption', 'MT/day']],
      out: function (v) { return v.day > 0 ? [['Days', v.rob / v.day, 'days', 1], ['Hours', v.rob / v.day * 24, 'h', 0]] : null; } },
    { group: 'Fuel, tanks & bunkering', id: 'voyFuel', title: 'Fuel for a leg', formula: 'Time = distance ÷ speed;   fuel = time ÷ 24 × MT/day',
      where: 'Consumption Plan', in: [['dist', 'Distance', 'nm'], ['v', 'Speed', 'kn'], ['day', 'Consumption', 'MT/day']],
      out: function (v) { if (!(v.v > 0)) return null; var h = v.dist / v.v; return [['Steaming time', h, 'h', 1], ['Days', h / 24, 'days', 2], ['Fuel', h / 24 * v.day, 'MT', 2]]; } },
    { group: 'Fuel, tanks & bunkering', id: 'speedFor', title: 'Speed needed for an ETA', formula: 'Speed (kn) = distance ÷ hours available',
      where: 'Consumption Plan, voyage planning', in: [['dist', 'Distance to go', 'nm'], ['hrs', 'Hours available', 'h']],
      out: function (v) { return v.hrs > 0 ? [['Speed', v.dist / v.hrs, 'kn', 2]] : null; } },

    { group: 'Ship & general', id: 'fwa', title: 'Fresh water allowance', formula: 'FWA (mm) = displacement (t) ÷ (4 × TPC);   dock water allowance DWA = FWA × (1025 − dock density) ÷ 25',
      where: 'Load line, draft survey', in: [['disp', 'Displacement at summer draft', 't'], ['tpc', 'Tonnes per cm immersion', 't/cm'], ['dens', 'Dock water density (optional)', 'kg/m³', null, true]],
      out: function (v) { if (!(v.tpc > 0)) return null; var f = v.disp / (4 * v.tpc); var o = [['FWA', f, 'mm', 0]]; if (n(v.dens)) o.push(['DWA', f * (1025 - v.dens) / 25, 'mm', 0]); return o; } },
    { group: 'Ship & general', id: 'tpc', title: 'Tonnes per centimetre immersion', formula: 'TPC = waterplane area (m²) × water density (t/m³) ÷ 100',
      where: 'Draft survey', in: [['awp', 'Waterplane area', 'm²'], ['rho', 'Water density', 't/m³', null, false, 1.025]],
      out: function (v) { return [['TPC', v.awp * v.rho / 100, 't/cm', 2]]; } },
    { group: 'Ship & general', id: 'heat', title: 'Heat to warm a liquid', formula: 'Q = mass × specific heat × ΔT      (fuel oil about 1.9 kJ/kg·K, water 4.19)',
      where: 'Fuel heating, settling tank', in: [['m', 'Mass', 'kg'], ['cp', 'Specific heat', 'kJ/kg·K', null, false, 1.9], ['dt', 'Temperature rise', '°C']],
      out: function (v) { var q = v.m * v.cp * v.dt; return [['Heat', q, 'kJ', 0], ['Heat', q / 3600, 'kWh', 2]]; } },
    { group: 'Ship & general', id: 'pump', title: 'Pump and fan affinity laws', formula: 'Q₂ = Q₁ × N₂/N₁      H₂ = H₁ × (N₂/N₁)²      P₂ = P₁ × (N₂/N₁)³',
      where: 'Changing the speed of a pump or fan', in: [['n1', 'Speed now', 'rpm'], ['n2', 'New speed', 'rpm'], ['q', 'Flow now', 'm³/h'], ['h', 'Head now', 'm'], ['p', 'Power now', 'kW']],
      out: function (v) { var r = v.n2 / v.n1; return [['New flow', v.q * r, 'm³/h', 1], ['New head', v.h * r * r, 'm', 1], ['New power', v.p * r * r * r, 'kW', 2]]; } },
    { group: 'Ship & general', id: 'elec', title: 'Three-phase power and current', formula: 'P (kW) = √3 × V × I × cos φ ÷ 1000;   I = P × 1000 ÷ (√3 × V × cos φ)',
      where: 'Generators, motors, switchboard', in: [['v', 'Line voltage', 'V'], ['i', 'Current', 'A', null, true], ['pf', 'Power factor cos φ', '', null, false, 0.8], ['p', 'or power', 'kW', null, true]],
      out: function (v) {
        var r3 = Math.sqrt(3);
        if (n(v.i)) { var kw = r3 * v.v * v.i * v.pf / 1000; return [['Power', kw, 'kW', 1], ['Apparent power', kw / v.pf, 'kVA', 1]]; }
        if (n(v.p) && v.v > 0 && v.pf > 0) return [['Current', v.p * 1000 / (r3 * v.v * v.pf), 'A', 1], ['Apparent power', v.p / v.pf, 'kVA', 1]];
        return null;
      } },
    { group: 'Ship & general', id: 'gc', title: 'Distance between two positions (great circle)', formula: 'd = R × acos(sin φ₁ sin φ₂ + cos φ₁ cos φ₂ cos Δλ),  R = 3440.065 nm',
      where: 'Routes, Consumption Plan (shortest route)', in: [['la1', 'From latitude (+N / −S)', '°'], ['lo1', 'From longitude (+E / −W)', '°'], ['la2', 'To latitude', '°'], ['lo2', 'To longitude', '°']],
      out: function (v) {
        var r = Math.PI / 180, c = Math.sin(v.la1 * r) * Math.sin(v.la2 * r) + Math.cos(v.la1 * r) * Math.cos(v.la2 * r) * Math.cos((v.lo2 - v.lo1) * r);
        var d = 3440.065 * Math.acos(Math.max(-1, Math.min(1, c)));
        return [['Great-circle distance', d, 'nm', 1]];
      } }
  ];

  /** Run a formula with the entered values. Returns null until every required input is a number. */
  function runFormula(f, raw) {
    var v = {};
    for (var i = 0; i < f.in.length; i++) {
      var d = f.in[i], key = d[0], optional = !!d[4];
      var x = raw[key];
      if (x === '' || x == null) x = d[5] != null ? d[5] : null;
      var num = x == null ? NaN : (typeof x === 'number' ? x : parseFloat(String(x).replace(',', '.')));
      if (isFinite(num)) v[key] = num; else if (!optional) return null;
    }
    try { return f.out(v); } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------- position formats */
  function ddToDm(dd) { var a = Math.abs(dd), d = Math.floor(a), m = (a - d) * 60; return { sign: dd < 0 ? -1 : 1, deg: d, min: m }; }
  function ddToDms(dd) { var o = ddToDm(dd), m = Math.floor(o.min); return { sign: o.sign, deg: o.deg, min: m, sec: (o.min - m) * 60 }; }
  function dmsToDd(deg, min, sec, sign) { return (sign < 0 ? -1 : 1) * (Math.abs(deg) + (min || 0) / 60 + (sec || 0) / 3600); }

  /* ---------------------------------------------------------------- reference tables */
  var TABLES = {
    beaufort: { label: 'Beaufort wind scale', head: ['Force', 'Description', 'Knots', 'm/s', 'Wave height (m)'], rows: [
      ['0', 'Calm', '< 1', '0–0.2', '0'], ['1', 'Light air', '1–3', '0.3–1.5', '0.1'], ['2', 'Light breeze', '4–6', '1.6–3.3', '0.2 (0.3)'],
      ['3', 'Gentle breeze', '7–10', '3.4–5.4', '0.6 (1)'], ['4', 'Moderate breeze', '11–16', '5.5–7.9', '1 (1.5)'], ['5', 'Fresh breeze', '17–21', '8.0–10.7', '2 (2.5)'],
      ['6', 'Strong breeze', '22–27', '10.8–13.8', '3 (4)'], ['7', 'Near gale', '28–33', '13.9–17.1', '4 (5.5)'], ['8', 'Gale', '34–40', '17.2–20.7', '5.5 (7.5)'],
      ['9', 'Strong gale', '41–47', '20.8–24.4', '7 (10)'], ['10', 'Storm', '48–55', '24.5–28.4', '9 (12.5)'], ['11', 'Violent storm', '56–63', '28.5–32.6', '11.5 (16)'],
      ['12', 'Hurricane force', '≥ 64', '≥ 32.7', '14+']],
      note: 'Wave heights are the usual open-sea figures; the figure in brackets is the maximum.' },
    douglasSea: { label: 'Douglas sea state', head: ['Code', 'Description', 'Wave height (m)'], rows: [
      ['0', 'Calm (glassy)', '0'], ['1', 'Calm (rippled)', '0–0.1'], ['2', 'Smooth (wavelets)', '0.1–0.5'], ['3', 'Slight', '0.5–1.25'], ['4', 'Moderate', '1.25–2.5'],
      ['5', 'Rough', '2.5–4'], ['6', 'Very rough', '4–6'], ['7', 'High', '6–9'], ['8', 'Very high', '9–14'], ['9', 'Phenomenal', 'over 14']] },
    douglasSwell: { label: 'Douglas swell', head: ['Code', 'Description', 'Swell'], rows: [
      ['0', 'No swell', '—'], ['1', 'Very low', 'under 2 m, short or average'], ['2', 'Low', 'under 2 m, long'], ['3', 'Light', '2–4 m, short'],
      ['4', 'Moderate', '2–4 m, average'], ['5', 'Moderate rough', '2–4 m, long'], ['6', 'Rough', 'over 4 m, short'], ['7', 'High', 'over 4 m, average'],
      ['8', 'Very high', 'over 4 m, long'], ['9', 'Confused', 'height and length cannot be told']] },
    marpol: { label: 'MARPOL Annex VI limits', head: ['Item', 'Limit', 'Applies'], rows: [
      ['Sulphur in fuel, global', '0.50 % m/m', 'since 1 Jan 2020'], ['Sulphur in fuel, in an ECA', '0.10 % m/m', 'Baltic Sea, North Sea (with the Channel), North America, US Caribbean Sea, Mediterranean Sea (from 1 May 2025)'],
      ['NOx Tier I (engines built 2000–2010)', '17.0 g/kWh below 130 rpm; 45 × n^−0.2 from 130 to 1999 rpm; 9.8 g/kWh from 2000 rpm', 'worldwide'],
      ['NOx Tier II (built from 1 Jan 2011)', '14.4 g/kWh below 130 rpm; 44 × n^−0.23 from 130 to 1999 rpm; 7.7 g/kWh from 2000 rpm', 'worldwide'],
      ['NOx Tier III (built from 1 Jan 2016, in NOx ECAs)', '3.4 g/kWh below 130 rpm; 9 × n^−0.2 from 130 to 1999 rpm; 1.96 g/kWh from 2000 rpm', 'North America, US Caribbean Sea (and later NOx ECAs)']],
      note: 'Reference only. Check the current IMO text and your flag State and Class instructions; ECA lists change.' },
    iso8217: { label: 'ISO 8217 fuel grades (typical limits)', head: ['Grade', 'Density @15 °C max (kg/m³)', 'Viscosity max (cSt)', 'at'], rows: [
      ['DMX', '—', '5.5 (min 1.4)', '40 °C'], ['DMA', '890', '6.0 (min 2.0)', '40 °C'], ['DMZ', '890', '6.0 (min 3.0)', '40 °C'], ['DMB', '900', '11.0 (min 2.0)', '40 °C'],
      ['RMA 10', '920', '10', '50 °C'], ['RMB 30', '960', '30', '50 °C'], ['RMD 80', '975', '80', '50 °C'], ['RME 180', '991', '180', '50 °C'],
      ['RMG 180 / 380 / 500 / 700', '991', '180 / 380 / 500 / 700', '50 °C'], ['RMK 380 / 500 / 700', '1010', '380 / 500 / 700', '50 °C']],
      note: 'Flash point minimum 60 °C (DMX 43 °C). Sulphur: the statutory limit applies. Read the supplier\'s specification; this is a memory aid.' },
    water: { label: 'Water density', head: ['°C', 'Fresh water (kg/m³)', 'Sea water 35 ‰ (kg/m³)'], rows: [
      ['0', '999.84', '1028.1'], ['5', '999.97', '1027.7'], ['10', '999.70', '1026.9'], ['15', '999.10', '1025.9'], ['20', '998.21', '1024.8'], ['25', '997.05', '1023.3'],
      ['30', '995.65', '1021.7'], ['35', '994.03', '—'], ['40', '992.22', '—']],
      note: 'Fresh water is densest near 4 °C (999.97 kg/m³). Dock water is between fresh and sea water: use the density you measure.' },
    steam: { label: 'Saturated steam', head: ['Pressure (bar abs)', 'Temperature (°C)', 'Latent heat (kJ/kg)'], rows: [
      ['1', '99.6', '2257'], ['2', '120.2', '2202'], ['3', '133.5', '2164'], ['4', '143.6', '2133'], ['5', '151.8', '2107'], ['6', '158.8', '2085'], ['7', '165.0', '2066'],
      ['8', '170.4', '2048'], ['9', '175.4', '2032'], ['10', '179.9', '2015'], ['12', '188.0', '—'], ['15', '198.3', '—'], ['20', '212.4', '—'], ['25', '224.0', '—'], ['30', '233.9', '—']],
      note: 'Absolute pressure = gauge pressure + 1.013 bar.' },
    loadline: { label: 'Load line marks', head: ['Mark', 'Meaning'], rows: [
      ['TF', 'Tropical Fresh water'], ['F', 'Fresh water'], ['T', 'Tropical sea water'], ['S', 'Summer (the reference mark)'], ['W', 'Winter'], ['WNA', 'Winter North Atlantic (ships up to 100 m)'],
      ['Fresh water allowance', 'FWA (mm) = displacement ÷ (4 × TPC): how much deeper the ship floats in fresh water than in sea water']] },
    flags: { label: 'Single-letter flag signals', head: ['Flag', 'Meaning'], rows: [
      ['A Alfa', 'I have a diver down; keep well clear at slow speed'], ['B Bravo', 'I am taking in, discharging or carrying dangerous goods'], ['C Charlie', 'Yes (affirmative)'],
      ['D Delta', 'Keep clear of me; I am manoeuvring with difficulty'], ['E Echo', 'I am altering my course to starboard'], ['F Foxtrot', 'I am disabled; communicate with me'],
      ['G Golf', 'I require a pilot'], ['H Hotel', 'I have a pilot on board'], ['I India', 'I am altering my course to port'], ['J Juliett', 'I am on fire and have dangerous cargo on board: keep well clear of me'],
      ['K Kilo', 'I wish to communicate with you'], ['L Lima', 'You should stop your vessel instantly'], ['M Mike', 'My vessel is stopped and making no way through the water'], ['N November', 'No (negative)'],
      ['O Oscar', 'Man overboard'], ['P Papa', 'In harbour: all persons should report on board as the vessel is about to proceed to sea'], ['Q Quebec', 'My vessel is healthy and I request free pratique'],
      ['S Sierra', 'My engines are going astern'], ['T Tango', 'Keep clear of me; I am engaged in pair trawling'], ['U Uniform', 'You are running into danger'], ['V Victor', 'I require assistance'],
      ['W Whiskey', 'I require medical assistance'], ['X X-ray', 'Stop carrying out your intentions and watch for my signals'], ['Y Yankee', 'I am dragging my anchor'], ['Z Zulu', 'I require a tug']],
      note: 'International Code of Signals. R has no single-letter meaning in the 1969 Code.' },
    phonetic: { label: 'Spelling alphabet and Morse', head: ['Letter', 'Word', 'Morse'], rows: [
      ['A', 'Alfa', '·−'], ['B', 'Bravo', '−···'], ['C', 'Charlie', '−·−·'], ['D', 'Delta', '−··'], ['E', 'Echo', '·'], ['F', 'Foxtrot', '··−·'], ['G', 'Golf', '−−·'],
      ['H', 'Hotel', '····'], ['I', 'India', '··'], ['J', 'Juliett', '·−−−'], ['K', 'Kilo', '−·−'], ['L', 'Lima', '·−··'], ['M', 'Mike', '−−'], ['N', 'November', '−·'],
      ['O', 'Oscar', '−−−'], ['P', 'Papa', '·−−·'], ['Q', 'Quebec', '−−·−'], ['R', 'Romeo', '·−·'], ['S', 'Sierra', '···'], ['T', 'Tango', '−'], ['U', 'Uniform', '··−'],
      ['V', 'Victor', '···−'], ['W', 'Whiskey', '·−−'], ['X', 'X-ray', '−··−'], ['Y', 'Yankee', '−·−−'], ['Z', 'Zulu', '−−··'],
      ['0', 'Nadazero', '−−−−−'], ['1', 'Unaone', '·−−−−'], ['2', 'Bissotwo', '··−−−'], ['3', 'Terrathree', '···−−'], ['4', 'Kartefour', '····−'], ['5', 'Pantafive', '·····'],
      ['6', 'Soxisix', '−····'], ['7', 'Setteseven', '−−···'], ['8', 'Oktoeight', '−−−··'], ['9', 'Novenine', '−−−−·']] },
    prefixes: { label: 'SI prefixes', head: ['Prefix', 'Symbol', 'Factor'], rows: [
      ['tera', 'T', '10¹²'], ['giga', 'G', '10⁹'], ['mega', 'M', '10⁶'], ['kilo', 'k', '10³'], ['hecto', 'h', '10²'], ['deca', 'da', '10'], ['deci', 'd', '10⁻¹'],
      ['centi', 'c', '10⁻²'], ['milli', 'm', '10⁻³'], ['micro', 'µ', '10⁻⁶'], ['nano', 'n', '10⁻⁹'], ['pico', 'p', '10⁻¹²']] },
    facts: { label: 'Handy figures', head: ['Fact', 'Value'], rows: [
      ['1 nautical mile', '1852 m = 1′ of latitude'], ['1 knot', '1 nm per hour = 0.5144 m/s = 1.852 km/h'], ['1 cable', '0.1 nm = 185.2 m'], ['1 fathom', '6 ft = 1.8288 m'],
      ['1 US barrel', '42 US gallons = 158.987 L'], ['1 bar', '100 kPa = 14.504 psi = 1.0197 kgf/cm²'], ['1 kW', '1.3596 PS = 1.3410 hp'], ['1 kWh', '3600 kJ'],
      ['Gauge to absolute pressure', 'add 1.013 bar (atmosphere)'], ['Heavy fuel oil density', 'about 0.95–0.99 t/m³ at 15 °C'], ['Marine gas oil density', 'about 0.84–0.89 t/m³ at 15 °C'],
      ['Fuel oil heating value', 'about 40 000–42 700 kJ/kg (lower heating value)'], ['Propeller law', 'power varies with the cube of the shaft speed']] }
  };

  root.ChengConvert = {
    UNITS: UNITS, FORMULAS: FORMULAS, TABLES: TABLES,
    convertAll: convertAll, tempToC: tempToC, tempFromC: tempFromC, viscosityScales: viscosityScales,
    vcf: vcf, wcf: wcf, apiFromSg: apiFromSg, sgFromApi: sgFromApi, runFormula: runFormula,
    ddToDm: ddToDm, ddToDms: ddToDms, dmsToDd: dmsToDd
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ChengConvert;
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * AIO Home operational dashboard helpers — voyage progress weather + dual gauges.
 * Weather sizing matches the approved sample (smaller curved wind tails).
 */
(function (root) {
  'use strict';

  const WIND_MAP = {
    N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5,
    S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5,
  };
  /* WMO Beaufort force names — gale (8), storm (10), hurricane (12). */
  const BF_LABELS = [
    'Calm', 'Light air', 'Light breeze', 'Gentle breeze', 'Moderate breeze', 'Fresh breeze',
    'Strong breeze', 'Near gale', 'Gale', 'Strong gale', 'Storm', 'Violent storm', 'Hurricane',
  ];
  const BF_KN = [0.5, 2, 5, 8.5, 13.5, 19, 24.5, 30.5, 37, 44, 51.5, 59.5, 68];
  const SEA_LABELS = [
    'Glassy', 'Rippled', 'Wavelets', 'Slight', 'Moderate', 'Rough', 'Very rough', 'High', 'Very high', 'Phenomenal',
  ];

  /** Wind particles, precipitation and mid-range knots keyed to Beaufort — rain is not always on. */
  function beaufortProfile(bft) {
    const n = Math.max(0, Math.min(12, Math.round(Number(bft) || 0)));
    const label = BF_LABELS[n];
    const knots = BF_KN[n];
    const windN = n === 0 ? 0 : Math.round(3 + n * 2.2 + n * n * 0.45);
    let precip = 'none';
    let rainN = 0;
    let weatherNote = 'Fair';
    /* Rain / spray only from BF 7 (near gale) onward — lower forces are wind-only. */
    if (n >= 12) {
      precip = 'hurricane'; rainN = 170; weatherNote = 'Hurricane — torrential rain & spray';
    } else if (n >= 10) {
      precip = 'storm'; rainN = 110 + (n - 10) * 25; weatherNote = 'Storm — heavy rain & spray';
    } else if (n >= 8) {
      precip = 'gale'; rainN = 65 + (n - 8) * 18; weatherNote = 'Gale — driving rain';
    } else if (n >= 7) {
      precip = 'rain'; rainN = 36; weatherNote = 'Near gale — rain';
    } else if (n >= 1) {
      weatherNote = 'Fair';
    } else {
      weatherNote = 'Calm';
    }
    return { bft: n, label, knots, windN, rainN, precip, weatherNote };
  }

  const GAUGE_GEOM = { cx: 80, cy: 78, r: 58, startDeg: -135, sweepDeg: 270 };
  let gaugeUid = 0;

  function windAngleDeg(dir) {
    const key = String(dir || '').toUpperCase().trim();
    return Object.prototype.hasOwnProperty.call(WIND_MAP, key) ? WIND_MAP[key] : null;
  }
  function bfLabel(bft) {
    if (bft == null || isNaN(bft)) return '';
    return BF_LABELS[Math.max(0, Math.min(12, Math.round(Number(bft))))] || '';
  }
  function seaLabel(sea) {
    if (sea == null || isNaN(sea)) return '';
    return SEA_LABELS[Math.max(0, Math.min(9, Math.round(Number(sea))))] || '';
  }
  function fmt(n, d) {
    if (n == null || isNaN(n)) return '—';
    return Number(n).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
  }
  function fmtFuel(n) {
    if (n == null || isNaN(n)) return '—';
    return Number(n).toFixed(3);
  }
  function unitSpan(u) {
    return u ? ` <span class="unit">${esc(String(u))}</span>` : '';
  }
  function withUnit(formatted, u) {
    if (formatted == null || formatted === '' || formatted === '—') return (formatted == null || formatted === '') ? '—' : formatted;
    if (!u) return String(formatted);
    return `${formatted}${unitSpan(u)}`;
  }
  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function rnd(seed) {
    let t = (seed * 9301 + 49297) % 233280;
    return t / 233280;
  }
  function rndRange(seed, a, b) {
    return a + rnd(seed) * (b - a);
  }

  function windPath(dir, len, bend, kind) {
    const L = len * dir;
    const b = bend;
    const b2 = bend * 0.55;
    if (kind === 0) {
      return `M 0 0
        C ${L * 0.18} ${b * 0.15}  ${L * 0.32} ${b}  ${L * 0.52} ${b * 0.92}
        C ${L * 0.72} ${b * 0.78}  ${L * 0.88} ${b * 0.25}  ${L} ${b * 0.08}`;
    }
    if (kind === 1) {
      return `M 0 0
        C ${L * 0.2} ${b}  ${L * 0.38} ${b * 1.05}  ${L * 0.5} ${b * 0.2}
        C ${L * 0.62} ${-b2}  ${L * 0.82} ${-b2 * 0.4}  ${L} ${b * 0.05}`;
    }
    return `M 0 ${b * 0.35}
      C ${L * 0.15} ${b * 0.9}  ${L * 0.4} ${b * 1.15}  ${L * 0.62} ${b * 0.55}
      C ${L * 0.78} ${b * 0.15}  ${L * 0.92} ${-b * 0.2}  ${L * 1.05} ${-b * 0.35}
      Q ${L * 1.12} ${-b * 0.42}  ${L * 1.18} ${-b * 0.18}`;
  }
  function windArrow(dir, tipX, tipY, size) {
    const back = size * dir;
    return `M ${tipX - back} ${tipY - size * 0.55}
            L ${tipX} ${tipY}
            L ${tipX - back} ${tipY + size * 0.55}`;
  }

  function windLayer(ctx, xL, xR, count) {
    const { windDirX, skyTop, skyBottom, bftEff, windSpeed } = ctx;
    const parts = [];
    const speed = Math.max(0.25, windSpeed || 1);
    for (let i = 0; i < count; i++) {
      const sx = rndRange(i * 17 + 3, xL, xR);
      const sy = rndRange(i * 31 + 11, skyTop + 14, skyBottom - 48);
      const len = rndRange(i * 13 + 5, 18, 36);
      const thick = rndRange(i * 19 + 2, 0.9, 1.5);
      const opBase = rndRange(i * 23 + 7, 0.32, 0.62);
      const op = Math.min(0.85, opBase * (0.75 + 0.05 * (bftEff || 2)));
      const dur = Math.max(0.7, Math.min(7, rndRange(i * 29 + 9, 4.5, 7.0) / speed));
      const delay = (-rndRange(i * 41 + 1, 0, dur)).toFixed(2);
      const travel = rndRange(i * 37 + 4, 70, 140) * speed * windDirX;
      const bob = rndRange(i * 43 + 6, -6, 9);
      const bend = rndRange(i * 47 + 8, 5, 12) * (rnd(i * 51) > 0.5 ? 1 : -1);
      const kind = Math.floor(rnd(i * 57 + 9) * 3);
      const d = windPath(windDirX, len, bend, kind);
      const d2 = windPath(windDirX, len * 0.82, bend * 0.72, kind);
      const tipX = len * windDirX * (kind === 2 ? 1.18 : 1);
      const tipY = kind === 2 ? -bend * 0.18 : bend * 0.08;
      const arrow = windArrow(windDirX, tipX, tipY, rndRange(i * 61 + 3, 2.25, 3.75));
      const midX = len * windDirX * 0.55;
      const midY = bend * (kind === 1 ? 0.2 : 0.7);
      const midArrow = windArrow(windDirX, midX, midY, 1.75);
      parts.push(`<g transform="translate(${sx.toFixed(1)}, ${sy.toFixed(1)})" opacity="${op.toFixed(2)}">
        <g>
          <animateTransform attributeName="transform" type="translate"
            from="0 0" to="${travel.toFixed(1)} ${bob.toFixed(1)}"
            dur="${dur.toFixed(2)}s" begin="${delay}s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0;${op.toFixed(2)};${op.toFixed(2)};0"
            keyTimes="0;0.1;0.8;1" dur="${dur.toFixed(2)}s" begin="${delay}s" repeatCount="indefinite"/>
          <path d="${d}" fill="none" stroke="var(--paper)" stroke-width="${thick.toFixed(2)}"
            stroke-linecap="round" stroke-linejoin="round"/>
          <path d="${d2}" fill="none" stroke="var(--paper-dim)" stroke-width="${(thick * 0.45).toFixed(2)}"
            stroke-linecap="round" opacity="0.55" transform="translate(0, ${(bend > 0 ? 2.5 : -2.5)})"/>
          <path d="${arrow}" fill="none" stroke="var(--paper)" stroke-width="${Math.max(1.2, thick * 0.85).toFixed(2)}"
            stroke-linecap="round" stroke-linejoin="round"/>
          <path d="${midArrow}" fill="none" stroke="var(--paper)" stroke-width="1.1"
            stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>
        </g>
      </g>`);
    }
    return parts.join('');
  }

  function rainLayer(ctx, xL, xR, count) {
    const { windDirX, skyTop, skyBottom, bftEff, windSpeed } = ctx;
    const parts = [];
    const lean = windDirX * (6 + bftEff * 1.2);
    const speed = Math.max(0.25, windSpeed || 1);
    for (let i = 0; i < count; i++) {
      const sx = rndRange(i * 53 + 8, xL - 10, xR + 10);
      const sy = rndRange(i * 59 + 14, skyTop - 20, skyBottom - 50);
      const dropH = rndRange(i * 61 + 3, 4.5, 9.5);
      const dropW = rndRange(i * 67 + 5, 0.9, 1.7);
      const fall = Math.max(30, skyBottom - sy - 4);
      const drift = windDirX * fall * rndRange(i * 71 + 2, 0.12, 0.32) * Math.min(1.8, 0.7 + speed * 0.15);
      const dur = Math.max(0.45, Math.min(2.2, rndRange(i * 73 + 9, 0.85, 1.85) / speed));
      const delay = (-rndRange(i * 79 + 4, 0, dur * 2.5)).toFixed(2);
      const op = rndRange(i * 83 + 6, 0.35, 0.7);
      parts.push(`<g transform="translate(${sx.toFixed(1)}, ${sy.toFixed(1)}) rotate(${lean.toFixed(1)})">
        <g opacity="${op.toFixed(2)}">
          <animateTransform attributeName="transform" type="translate"
            from="0 0" to="${drift.toFixed(1)} ${fall.toFixed(1)}"
            dur="${dur.toFixed(2)}s" begin="${delay}s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0;${op.toFixed(2)};${op.toFixed(2)};0"
            keyTimes="0;0.08;0.82;1" dur="${dur.toFixed(2)}s" begin="${delay}s" repeatCount="indefinite"/>
          <ellipse cx="0" cy="${(dropH / 2).toFixed(1)}" rx="${(dropW / 2).toFixed(2)}" ry="${(dropH / 2).toFixed(2)}"
            fill="var(--paper-dim)"/>
        </g>
      </g>`);
    }
    return parts.join('');
  }

  function seaChop(xL, xR, y, localAmp, chopY, seaDur) {
    let localSea = `M ${xL} ${y + 20}`;
    for (let x = xL; x <= xR; x += 14) localSea += ` q 7 ${localAmp} 14 0`;
    let localSea2 = `M ${xL + 4} ${y + 28}`;
    for (let x = xL + 4; x <= xR; x += 14) localSea2 += ` q 7 ${localAmp * 0.75} 14 0`;
    return `<g class="voyage-sea-local" style="--chop-y:${chopY}px; --sea-dur:${seaDur}s;">
      <path d="${localSea}" fill="none" stroke="var(--teal)" stroke-width="1.8" opacity="0.45"/>
      <path d="${localSea2}" fill="none" stroke="var(--teal)" stroke-width="1.2" opacity="0.28"/>
    </g>`;
  }

  function renderVoyageProgressViz(el, snap) {
    if (!el) return;
    const total = snap && snap.totalDistance;
    if (total == null || !(total > 0)) {
      el.innerHTML = `<div class="hint">Set Total Voyage Distance in Voyage Chief → Voyage Setup to see progress here.</div>`;
      return;
    }
    const traveled = Math.max(0, Number(snap.traveled) || 0);
    const pct = Math.max(0, Math.min(1, traveled / total));
    const x0 = 70;
    const x1 = 830;
    const y = 160;
    const shipX = x0 + pct * (x1 - x0);
    const wx = snap.weather || {};
    const windDir = wx.windDir || '';
    let windBft = wx.windBft != null && wx.windBft !== '' ? Number(wx.windBft) : null;
    let seaState = wx.seaState != null && wx.seaState !== '' ? Number(wx.seaState) : null;
    const windAngle = windAngleDeg(windDir);
    const bftEff = windBft != null ? windBft : (windDir ? 3 : 2);
    const seaEff = seaState != null ? seaState : Math.min(9, Math.max(0, Math.round(bftEff * 0.7)));
    const skyTop = y - 188;
    const skyBottom = y - 10;
    const angleFrom = windAngle != null ? windAngle : 270;
    const blowToDeg = (angleFrom + 180) % 360;
    const windDirX = Math.sin(blowToDeg * Math.PI / 180) >= 0 ? 1 : -1;
    const bfProfile = beaufortProfile(bftEff);
    /* Animation tempo from Beaufort mid-range knots (WMO), relative to BF 2 (~5 kn). */
    const windSpeed = ((bfProfile.knots || 5) / 5) * 0.5;
    const ctx = { windDirX, skyTop, skyBottom, bftEff, windSpeed };
    const chopY = 2 + seaEff * 0.9;
    const seaDur = Math.max(1.1, 3.6 - seaEff * 0.22 - bftEff * 0.08);
    const localAmp = 3 + seaEff * 1.1;
    const trackAmp = 5 + seaEff * 1.4;
    let wave1 = `M ${x0 - 20} ${y + 22}`;
    let wave2 = `M ${x0 - 20} ${y + 34}`;
    for (let x = x0 - 20; x <= x1 + 20; x += 24) {
      wave1 += ` q 12 ${trackAmp} 24 0`;
      wave2 += ` q 12 ${trackAmp * 0.85} 24 0`;
    }
    /* Full-track weather always — Beaufort profile drives wind density and precip. */
    const sea = seaChop(x0, x1, y, localAmp, chopY, seaDur);
    const weather = (bfProfile.windN > 0 || bfProfile.rainN > 0)
      ? `<g clip-path="url(#homeSkyAboveSea)" pointer-events="none">${
          windLayer(ctx, x0, x1, bfProfile.windN)
        }${
          rainLayer(ctx, x0, x1, bfProfile.rainN)
        }</g>`
      : '';
    const dep = esc(snap.departPort || 'Departure');
    const arr = esc(snap.arrivePort || 'Arrival');
    const knTxt = bfProfile.knots != null ? `~${fmt(bfProfile.knots, 0)} kn` : '';
    const bfTxt = windBft != null
      ? `BF ${fmt(windBft, 0)}${windDir ? ' · ' + windDir : ''}${knTxt ? ' · ' + knTxt : ''}`
      : (windDir || '');
    const bfName = bfLabel(windBft);
    const wxNote = bfProfile.weatherNote || '';
    /* Always show Douglas sea — log value when present, else derived from Beaufort (incl. samples). */
    const seaTxt = `Sea ${fmt(seaEff, 0)}${seaLabel(seaEff) ? ' · ' + seaLabel(seaEff) : ''}`;
    const wxLines = [];
    if (bfTxt) wxLines.push({ text: bfTxt, fill: '#e0b56a', size: 11, weight: 600 });
    if (bfName) wxLines.push({ text: bfName, fill: '#f4f0e6', size: 10, weight: 500 });
    if (wxNote && wxNote !== bfName) wxLines.push({ text: wxNote, fill: '#f4f0e6', size: 10, weight: 500 });
    if (seaTxt) wxLines.push({ text: seaTxt, fill: '#7ed4cb', size: 10, weight: 500 });
    const wxWidth = wxLines.length
      ? Math.max(118, Math.min(280, Math.ceil(Math.max(...wxLines.map((l) => l.text.length)) * 6.6) + 20))
      : 0;
    const wxHeight = wxLines.length ? Math.max(22, 8 + wxLines.length * 14) : 0;
    let badgeX = shipX + 60;
    if (badgeX + wxWidth > 896) badgeX = Math.max(4, shipX - 70 - wxWidth);
    let badgeY = y - Math.floor(wxHeight / 2);
    let badgeSvg = '';
    if (wxLines.length) {
      badgeSvg = `<g pointer-events="none">
        <rect x="${badgeX}" y="${badgeY}" width="${wxWidth}" height="${wxHeight}" rx="5"
          fill="rgba(8,16,28,0.92)" stroke="rgba(233,228,214,0.35)"/>
        ${wxLines.map((line, i) =>
          `<text x="${badgeX + 10}" y="${badgeY + 16 + i * 14}" fill="${line.fill}"
            font-family="'IBM Plex Mono',monospace" font-size="${line.size}" font-weight="${line.weight}">${esc(line.text)}</text>`
        ).join('')}
      </g>`;
    }
    const upperHull = `M ${shipX - 44} ${y + 9} L ${shipX - 44} ${y + 4} L ${shipX + 24} ${y + 4} L ${shipX + 46} ${y + 9} Z`;
    const lowerHull = `M ${shipX - 44} ${y + 18} L ${shipX - 44} ${y + 9} L ${shipX + 46} ${y + 9} L ${shipX + 24} ${y + 18} Z`;
    const speedTxt = snap.lastSpeed != null ? `${fmt(snap.lastSpeed, 1)} kn` : '';
    const rpmTxt = snap.lastRpm != null && isFinite(snap.lastRpm) ? `${fmt(snap.lastRpm, 0)} RPM` : '';
    const slipTxt = snap.lastSlip != null && isFinite(snap.lastSlip) ? `Slip ${fmt(snap.lastSlip, 1)}%` : '';
    const kwTxt = snap.lastKw != null && isFinite(snap.lastKw) ? `${fmt(snap.lastKw, 0)} kW` : '';
    const mcrTxt = snap.lastMcrPct != null && isFinite(snap.lastMcrPct) ? `${fmt(snap.lastMcrPct, 0)}% MCR` : '';
    const avgTxt = snap.avgSpeed != null && isFinite(snap.avgSpeed) ? `Average Speed: ${fmt(snap.avgSpeed, 1)} kn` : '';
    const underway = snap.shipStatus !== 'PORT' && snap.shipStatus !== 'ANCHORED' && snap.shipStatus !== 'DRIFTING';
    const statusTitle = snap.shipStatus === 'ANCHORED' ? 'AT ANCHOR'
      : (snap.shipStatus === 'PORT' ? 'AT PORT'
        : (snap.shipStatus === 'DRIFTING' ? 'DRIFTING' : ''));
    const cx = 852, cy = 42, r = 28;
    const fromLabel = windDir || (windAngle != null ? String(Math.round(windAngle)) + '°' : '—');
    /* Bow = diagram North. Wind FROM rotates around the ship (met degrees, N=0 CW). */
    const windFromDeg = windAngle != null ? windAngle : 0;
    const shipWindSvg = `<g class="voyage-ship-wind" pointer-events="none">
      <text x="${cx}" y="${cy - r - 7}" text-anchor="middle" fill="#e0b56a" font-family="monospace" font-size="9" font-weight="600">FROM ${esc(fromLabel)}</text>
      <circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="rgba(8,16,28,0.78)" stroke="rgba(233,228,214,0.28)" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--paper-dim)" stroke-width="1" opacity="0.55"/>
      <!-- Top-view vessel: bow toward North (up) -->
      <path d="M ${cx} ${cy - 17}
        L ${cx + 7.5} ${cy - 2}
        L ${cx + 8} ${cy + 8}
        L ${cx + 6} ${cy + 16}
        L ${cx - 6} ${cy + 16}
        L ${cx - 8} ${cy + 8}
        L ${cx - 7.5} ${cy - 2} Z"
        fill="#1a2a3d" stroke="var(--brass)" stroke-width="1.2"/>
      <path d="M ${cx} ${cy - 17} L ${cx + 5} ${cy - 1} L ${cx - 5} ${cy - 1} Z" fill="#7a1f2b" stroke="var(--ink)" stroke-width="0.6"/>
      <rect x="${cx - 4}" y="${cy + 1}" width="8" height="6" rx="1" fill="var(--paper)" stroke="var(--ink)" stroke-width="0.7"/>
      <rect x="${cx - 2.2}" y="${cy + 9}" width="4.4" height="4" rx="0.6" fill="#0d0d0d" stroke="var(--brass)" stroke-width="0.6"/>
      <line x1="${cx}" y1="${cy - 17}" x2="${cx}" y2="${cy - 20.5}" stroke="var(--brass)" stroke-width="1.2" stroke-linecap="round"/>
      <text x="${cx}" y="${cy - r + 9}" text-anchor="middle" fill="var(--brass)" font-family="Georgia,serif" font-size="8" font-weight="700">BOW</text>
      <!-- Wind FROM: shaft from rim toward hull, tip at ship -->
      <g transform="rotate(${windFromDeg} ${cx} ${cy})">
        <line x1="${cx}" y1="${cy - r + 3}" x2="${cx}" y2="${cy - 12}" stroke="#e0b56a" stroke-width="2" stroke-linecap="round"/>
        <path d="M ${cx} ${cy - 9} L ${cx - 4} ${cy - 15.5} L ${cx + 4} ${cy - 15.5} Z" fill="#e0b56a"/>
      </g>
    </g>`;
    const gapToArr = x1 - shipX;
    const gapToDep = shipX - x0;
    const nearDep = gapToDep < 180;
    const nearArr = gapToArr < 180;
    const veryNearArr = gapToArr < 100;
    const veryNearDep = gapToDep < 100;
    const crowdedEnd = gapToArr <= 180 || gapToDep <= 180 || !underway;

    /* Reposition weather badge with arrival/compass awareness. */
    {
      const leftX = Math.max(4, shipX - 70 - wxWidth);
      const rightX = shipX + 60;
      const fitsLeft = leftX >= 4;
      const fitsRight = rightX + wxWidth <= 896;
      const wantLeft = nearArr || (!nearDep && gapToArr <= gapToDep);
      if (wxLines.length) {
        if (wantLeft && fitsLeft) badgeX = leftX;
        else if (!wantLeft && fitsRight) badgeX = rightX;
        else if (fitsRight) badgeX = rightX;
        else badgeX = leftX;
        if (badgeX + wxWidth > 800 && badgeY < 78) {
          if (fitsLeft) badgeX = leftX;
          else badgeY = Math.max(78, badgeY);
        }
        badgeSvg = `<g pointer-events="none">
          <rect x="${badgeX}" y="${badgeY}" width="${wxWidth}" height="${wxHeight}" rx="5"
            fill="rgba(8,16,28,0.92)" stroke="rgba(233,228,214,0.35)"/>
          ${wxLines.map((line, i) =>
            `<text x="${badgeX + 10}" y="${badgeY + 16 + i * 14}" fill="${line.fill}"
              font-family="'IBM Plex Mono',monospace" font-size="${line.size}" font-weight="${line.weight}">${esc(line.text)}</text>`
          ).join('')}
        </g>`;
      }
    }

    /* RPM / kn / slip: nudge away from Magdalla / Zhuhai when near that end. */
    const perfX = nearArr
      ? Math.max(x0 + 90, shipX - (veryNearArr ? 72 : 48))
      : (nearDep ? Math.min(x1 - 90, shipX + (veryNearDep ? 72 : 48)) : shipX);
    const depNameY = nearDep ? (y - 98) : (y - 46);
    const depNmY = nearDep ? (y - 82) : (y - 28);
    const arrNameY = nearArr ? (y - 98) : (y - 46);
    const arrNmY = nearArr ? (y - 82) : (y - 28);

    /* Centered under-ship column: nm to go → power → nm sailed → % → Average Speed.
       Days at Sea / Days To Go / ETA live in #homeVoyageProgressStrip below the SVG. */
    const metricsX = crowdedEnd
      ? Math.max(x0 + 60, Math.min(x1 - 60, shipX + (nearArr ? -48 : (nearDep ? 48 : 0))))
      : shipX;
    const underBase = crowdedEnd ? (y + 54) : (y + 48);
    const togoY = underBase;
    const togoX = metricsX;
    let row = underBase + 18;
    const kwY = row;
    const mcrY = row + 18;
    row = (underway && kwTxt) ? (row + 40) : (row + 20);
    const distY = row;
    const pctY = row + 18;
    const avgY = Math.min(328, pctY + 26);

    el.innerHTML = `
      <svg viewBox="0 0 900 340" class="home-voyage-svg" style="width:100%;height:auto;max-height:360px;background:rgba(18,34,56,.03);border-radius:12px">
        <defs><clipPath id="homeSkyAboveSea"><rect x="0" y="0" width="900" height="${y - 8}"/></clipPath></defs>
        <g class="voyage-wave"><path d="${wave1}" fill="none" stroke="var(--teal)" stroke-width="1.5" opacity="0.28"/></g>
        <g class="voyage-wave" style="animation-delay:-2.5s"><path d="${wave2}" fill="none" stroke="var(--teal)" stroke-width="1.5" opacity="0.16"/></g>
        ${sea}
        ${weather}
        ${shipWindSvg}
        <line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="var(--line-strong)" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/>
        <line x1="${x0}" y1="${y}" x2="${shipX}" y2="${y}" stroke="var(--brass)" stroke-width="3" stroke-linecap="round"/>
        <circle cx="${x0}" cy="${y}" r="7" fill="var(--teal)"/>
        <circle cx="${x1}" cy="${y}" r="7" fill="none" stroke="var(--paper-dim)" stroke-width="2"/>
        <text x="${x0}" y="${depNameY}" text-anchor="start" fill="var(--paper)" font-family="Georgia,serif" font-size="15" font-weight="600">${dep}</text>
        <text x="${x0}" y="${depNmY}" text-anchor="start" fill="var(--paper-dim)" font-family="monospace" font-size="11">0 nm</text>
        <text x="${x1}" y="${arrNameY}" text-anchor="end" fill="var(--paper)" font-family="Georgia,serif" font-size="15" font-weight="600">${arr}</text>
        <text x="${x1}" y="${arrNmY}" text-anchor="end" fill="var(--paper-dim)" font-family="monospace" font-size="11">${fmt(total, 0)} nm</text>
        <g class="voyage-ship">
          <path d="${upperHull}" fill="#7a1f2b" stroke="var(--ink)" stroke-width="1"/>
          <path d="${lowerHull}" fill="#0d0d0d" stroke="var(--ink)" stroke-width="1"/>
          <line x1="${shipX - 44}" y1="${y + 9}" x2="${shipX + 46}" y2="${y + 9}" stroke="var(--brass)" stroke-width="2"/>
          <rect x="${shipX - 40}" y="${y - 8}" width="20" height="12" fill="var(--paper)" stroke="var(--ink)"/>
          <rect x="${shipX - 35}" y="${y - 16}" width="12" height="8" fill="var(--paper)" stroke="var(--ink)"/>
          <rect x="${shipX - 31}" y="${y - 25}" width="6" height="9" fill="var(--ink)"/>
        </g>
        ${badgeSvg}
        ${underway ? `
        ${rpmTxt ? `<text x="${perfX}" y="${y - 70}" text-anchor="middle" fill="var(--paper-dim)" font-family="monospace" font-size="10">${rpmTxt}</text>` : ''}
        ${speedTxt ? `<text x="${perfX}" y="${y - 56}" text-anchor="middle" fill="var(--teal)" font-family="monospace" font-size="11" font-weight="600">${speedTxt}</text>` : ''}
        ${slipTxt ? `<text x="${perfX}" y="${y - 42}" text-anchor="middle" fill="var(--paper-dim)" font-family="monospace" font-size="10">${slipTxt}</text>` : ''}
        ` : (statusTitle ? `
        <text x="${perfX}" y="${y - 56}" text-anchor="middle" fill="var(--teal)" font-family="Georgia,serif" font-size="13" font-weight="600" letter-spacing="0.06em">${statusTitle}</text>
        ` : '')}
        <text x="${togoX}" y="${togoY}" text-anchor="middle" fill="var(--paper-dim)" font-family="monospace" font-size="11">${fmt(Math.max(0, total - traveled), 0)} nm to go</text>
        ${underway && kwTxt ? `<text x="${metricsX}" y="${kwY}" text-anchor="middle" fill="var(--brass)" font-family="monospace" font-size="11" font-weight="600">${kwTxt}</text>` : ''}
        ${underway && mcrTxt ? `<text x="${metricsX}" y="${mcrY}" text-anchor="middle" fill="var(--paper-dim)" font-family="monospace" font-size="10">${mcrTxt}</text>` : ''}
        <text x="${metricsX}" y="${distY}" text-anchor="middle" fill="var(--brass)" font-family="monospace" font-size="12" font-weight="600">${fmt(traveled, 0)} nm</text>
        <text x="${metricsX}" y="${pctY}" text-anchor="middle" fill="var(--paper-dim)" font-family="monospace" font-size="10">${(pct * 100).toFixed(1)}% complete</text>
        ${avgTxt ? `<text x="${metricsX}" y="${avgY}" text-anchor="middle" fill="var(--paper-dim)" font-family="monospace" font-size="11">${avgTxt}</text>` : ''}
      </svg>`;
  }

  /**
   * Voyage Chief–style progress strip: Days at Sea, Days To Go, ETA.
   */
  function renderVoyageProgressStrip(el, snap) {
    if (!el) return;
    if (!snap || !snap.ok) {
      el.innerHTML = '';
      el.hidden = true;
      el.setAttribute('hidden', '');
      return;
    }
    el.hidden = false;
    el.removeAttribute('hidden');
    const daysAtSea = snap.daysAtSea != null && isFinite(snap.daysAtSea)
      ? fmt(snap.daysAtSea, 2)
      : '0.00';
    const daysToGo = snap.daysToGo != null && isFinite(snap.daysToGo)
      ? fmt(snap.daysToGo, 2)
      : '—';
    const eta = snap.etaLabel || '—';
    el.innerHTML = `
      <div class="stat"><div class="num">${withUnit(daysAtSea, 'days')}</div><div class="lbl">Days at Sea</div></div>
      <div class="stat"><div class="num">${withUnit(daysToGo, daysToGo === '—' ? '' : 'days')}</div><div class="lbl">Days To Go</div></div>
      <div class="stat"><div class="num">${esc(eta)}</div><div class="lbl">ETA</div></div>`;
  }

  function gaugePctToDeg(p) {
    return GAUGE_GEOM.startDeg + Math.max(0, Math.min(1, p || 0)) * GAUGE_GEOM.sweepDeg;
  }
  function gaugePolar(cx, cy, radius, deg) {
    const rad = deg * Math.PI / 180;
    return { x: cx + Math.cos(rad) * radius, y: cy + Math.sin(rad) * radius };
  }
  function gaugeNeedle(cx, cy, r, deg) {
    const tip = gaugePolar(cx, cy, r, deg);
    return `<g><line x1="${cx}" y1="${cy}" x2="${tip.x}" y2="${tip.y}" stroke="#e9e4d6" stroke-width="2" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="7" fill="#c99a53" stroke="#8a6b3c" stroke-width="1.5"/>
      <circle cx="${cx}" cy="${cy}" r="2.5" fill="#1a2433"/></g>`;
  }
  function gaugeStartMarker(cx, cy, r, deg) {
    const inner = gaugePolar(cx, cy, r - 14, deg);
    const outer = gaugePolar(cx, cy, r + 2, deg);
    return `<line x1="${inner.x}" y1="${inner.y}" x2="${outer.x}" y2="${outer.y}" stroke="#e9e4d6" stroke-width="3" stroke-linecap="round"/>`;
  }
  function gaugeTicks(cx, cy, r) {
    let ticks = '';
    for (let i = 0; i <= 10; i++) {
      const deg = gaugePctToDeg(i / 10);
      const outer = gaugePolar(cx, cy, r - 4, deg);
      const inner = gaugePolar(cx, cy, r - (i % 2 === 0 ? 12 : 7), deg);
      ticks += `<line x1="${outer.x}" y1="${outer.y}" x2="${inner.x}" y2="${inner.y}" stroke="rgba(233,228,214,${i % 2 === 0 ? 0.55 : 0.28})" stroke-width="${i % 2 === 0 ? 1.6 : 1}"/>`;
    }
    return ticks;
  }
  function gaugeArcPath(cx, cy, r, endDeg, largeArc) {
    const start = gaugePolar(cx, cy, r, GAUGE_GEOM.startDeg);
    const end = gaugePolar(cx, cy, r, endDeg);
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc ? 1 : 0} 1 ${end.x} ${end.y}`;
  }
  function dualGaugeSVG(startPct, currentPct, colorOverride) {
    startPct = Math.max(0, Math.min(1, startPct || 0));
    currentPct = Math.max(0, Math.min(1, currentPct || 0));
    const curDeg = gaugePctToDeg(currentPct);
    const startDeg = gaugePctToDeg(startPct);
    const arcColor = colorOverride || (currentPct < 0.15 ? '#c1573a' : (currentPct < 0.35 ? '#c99a53' : '#57b3ab'));
    const gid = ++gaugeUid;
    const { cx, cy, r } = GAUGE_GEOM;
    const endPt = GAUGE_GEOM.startDeg + GAUGE_GEOM.sweepDeg;
    const large = (curDeg - GAUGE_GEOM.startDeg) > 180;
    return `<svg class="analog-gauge" viewBox="0 0 160 150">
      <defs><radialGradient id="home-bezel-${gid}" cx="35%" cy="30%"><stop offset="0%" stop-color="#4a5568"/><stop offset="100%" stop-color="#0a1018"/></radialGradient></defs>
      <ellipse cx="${cx}" cy="${cy + 18}" rx="46" ry="8" fill="rgba(0,0,0,0.35)"/>
      <circle cx="${cx}" cy="${cy}" r="${r + 10}" fill="url(#home-bezel-${gid})" stroke="#2a3545" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="${r + 2}" fill="#0e1c30" stroke="rgba(233,228,214,0.08)"/>
      ${gaugeTicks(cx, cy, r)}
      <path d="${gaugeArcPath(cx, cy, r, endPt, 1)}" fill="none" stroke="rgba(233,228,214,0.1)" stroke-width="9" stroke-linecap="round"/>
      <path d="${gaugeArcPath(cx, cy, r, curDeg, large)}" fill="none" stroke="${arcColor}" stroke-width="7" stroke-linecap="round"/>
      ${gaugeStartMarker(cx, cy, r, startDeg)}
      ${gaugeNeedle(cx, cy, r, curDeg)}
    </svg>`;
  }

  function tankCap(capacity, tank) {
    if (!tank) return 0;
    if (capacity && capacity[tank.id] != null) return Number(capacity[tank.id]) || 0;
    return Number(tank.capacity) || 0;
  }
  function tankRob(rob, tank) {
    if (!tank || !rob) return 0;
    return Number(rob[tank.id]) || 0;
  }
  /* Same pipe hues as the tank drawings and Voyage Chief ROB.
     Residual fuel brown, distillate pale red / orange / pink, lube yellow, water blue. */
  function gaugeColor(tank) {
    const g = String(tank.grade || tank.name || '').toUpperCase();
    if (g.includes('LSMGO')) return '#E8A8B8';
    if (g.includes('MGO') && !g.includes('MDO')) return '#E8926A';
    if (g.includes('MGO') || g.includes('MDO') || g.includes('DO')) return '#E07A7A';
    if (g.includes('CYL') || g.includes('LUBE') || g.includes('SYS')) return '#F0C14A';
    if (g.includes('WATER') || g.includes('FW')) return '#1F6FB2';
    if (g.includes('LS')) return '#8A5530';
    return '#6B3A1F';
  }

  function renderFuelGauges(el, snap) {
    if (!el) return;
    const tanks = (snap && snap.fuelTanks) || [];
    if (!tanks.length) {
      el.innerHTML = `<div class="hint">No fuel tanks in Voyage setup yet — open Voyage Chief → Vessel Data.</div>`;
      return;
    }
    el.innerHTML = tanks.map((t) => {
      const cap = tankCap(snap.capacity, t) || 1;
      const startVal = tankRob(snap.robStart, t);
      const curVal = tankRob(snap.robCurrent, t);
      const used = (snap.robUsed && snap.robUsed[t.id] != null)
        ? Math.max(0, Number(snap.robUsed[t.id]) || 0)
        : Math.max(0, startVal - curVal);
      const corr = snap.robSurveyCorr && snap.robSurveyCorr[t.id];
      const corrBit = (corr != null && Math.abs(Number(corr)) >= 1e-9)
        ? ` · corr ${Number(corr) > 0 ? '+' : '−'}${fmtFuel(Math.abs(Number(corr)))}`
        : '';
      const ink = gaugeColor(t);
      return `<div class="gauge-box" style="--gauge-ink:${ink}">${dualGaugeSVG(startVal / cap, curVal / cap, ink)}
        <div class="gauge-value">${withUnit(fmtFuel(curVal), 'MT')}</div>
        <div class="gauge-cap">start ${withUnit(fmtFuel(startVal), 'MT')} · used ${withUnit(fmtFuel(used), 'MT')}${corrBit}</div>
        <div class="gauge-label">${esc(t.name || t.id)}</div></div>`;
    }).join('');
  }

  function fmtNum(n, d) {
    if (n == null || isNaN(n)) return '—';
    return Number(n).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
  }

  function isDistillateFuelType(fuelType) {
    const g = String(fuelType || '').toLowerCase();
    return g === 'mdo' || g === 'mgo' || g === 'lsmgo' || g === 'do' || g === 'distillate';
  }

  function isDistillateFuel(tank) {
    const g = String((tank && tank.fuelGrade) || '').toLowerCase();
    if (g === 'mdo' || g === 'mgo' || g === 'lsmgo') return true;
    const u = String((tank && tank.name) || '').toUpperCase().replace(/\./g, '');
    if (/\bHFO\b|VLSFO|LSFO/.test(u) && !/\bMGO\b|\bMDO\b|\bLSMGO\b/.test(u)) return false;
    return /\bLSMGO\b|\bMGO\b|\bMDO\b|GAS OIL/.test(u);
  }

  /** Pull observed volume / air weight from a tank sounding when Monitoring left the cell blank. */
  function readingVolWt(readings, tankId) {
    const r = readings && tankId != null ? readings[tankId] : null;
    const res = r && r.result;
    if (!res) return { vol: null, wt: null };
    return {
      vol: res.volumeObserved != null ? Number(res.volumeObserved) : null,
      wt: res.weightMT != null ? Number(res.weightMT) : null,
    };
  }

  /** Dip 0 is empty; ullage 0 is full. Stored fillPercent is often the ullage answer. */
  function fillPercentFromSounding(method, reading, volume, capacity, stored) {
    const m = String(method || '').toLowerCase();
    const dip = /dip|innage|sound|depth/.test(m);
    const r = reading === '' || reading == null ? null : Number(reading);
    if (r === 0 && Number.isFinite(r)) {
      if (dip) return 0;
      if (/ullage/.test(m)) return 100;
    }
    if (volume != null && Number(capacity) > 0) {
      return (Number(volume) / Number(capacity)) * 100;
    }
    return stored;
  }

  /**
   * Same sheet Tank Chief Summary uses. Android Home used to trust stored
   * readings (ullage 0 cm = 100%) while the iframe recomputed from form.method.
   */
  function homeComputedReport(bundle, fuelReport) {
    const Core = typeof FuelReportCore !== 'undefined' ? FuelReportCore : null;
    if (!Core || typeof Core.computeFuelReport !== 'function') return null;
    if (typeof computeTank !== 'function') return null;
    try {
      const form = (fuelReport && fuelReport.form)
        || (bundle && bundle.fuelReport)
        || null;
      const computed = Core.computeFuelReport(bundle, form, null);
      if (computed && Array.isArray(computed.sections) && computed.sections.length) return computed;
    } catch (err) {
      console.warn('Home monitoring compute', err);
    }
    return null;
  }

  /**
   * When Monitoring form exists but computed.sections is missing, still bucket by
   * carried fuelType / pinned section so HFO tanks holding distillate land in MDO/MGO.
   * Heavy tanks first (Monitoring order), then distillate — moved HFO tanks at the
   * start of the distillate block (e.g. LS H.F.O. SERVICE).
   */
  function fuelFamilyTotalsFromForm(form, tanks, readings) {
    const out = {
      heavy: { capacity: 0, volume: 0, weight: 0, withReading: 0, count: 0 },
      distillate: { capacity: 0, volume: 0, weight: 0, withReading: 0, count: 0 },
    };
    const formRows = (form && form.rows) || {};
    const heavyRows = [];
    const distillateRows = [];
    for (const tank of tanks || []) {
      const fr = formRows[tank.id] || {};
      const pinned = fr.section === 'do' || fr.section === 'fuel' ? fr.section : '';
      const fuelType = fr.fuelType || tank.fuelGrade || '';
      const homeDistillate = isDistillateFuel(tank);
      const isDist = pinned === 'do'
        ? true
        : (pinned === 'fuel' ? false : isDistillateFuelType(fuelType));
      const moved = isDist !== homeDistillate;
      const fromReading = readingVolWt(readings, tank.id);
      const method = fr.method || fr.entryMethod || tank.soundingMethod || '';
      const reading = fr.reading !== undefined && fr.reading !== ''
        ? Number(fr.reading)
        : (readings && readings[tank.id] && readings[tank.id].reading);
      let vol = fromReading.vol;
      let wt = fromReading.wt;
      let volumePercent = null;
      if (Number(reading) === 0 && Number.isFinite(Number(reading))) {
        if (/dip|innage|sound|depth/i.test(String(method))) {
          vol = 0;
          if (wt == null) wt = 0;
          volumePercent = 0;
        } else if (/ullage/i.test(String(method))) {
          volumePercent = 100;
        }
      }
      const row = {
        tankId: tank.id,
        name: tank.name || tank.id,
        capacity100M3: tank.capacity,
        measuredM3: vol,
        weightAirMT: wt,
        volumePercent,
        method,
        reading,
        moved,
        sectionMismatch: moved,
        fuelType,
      };
      (isDist ? distillateRows : heavyRows).push({ row, distillate: isDist });
      const bucket = isDist ? out.distillate : out.heavy;
      bucket.count += 1;
      bucket.capacity += Number(tank.capacity) || 0;
      if (vol != null || wt != null) {
        bucket.volume += Number(vol) || 0;
        bucket.weight += Number(wt) || 0;
        bucket.withReading += 1;
      }
    }
    return { fam: out, rows: heavyRows.concat(distillateRows) };
  }

  /**
   * Monitoring sheet totals first so Home matches Tank Summary after a reload.
   * Stored soundings fill a blank sheet cell only.
   */
  function fuelFamilyTotalsFromReport(fuelReport, readings, tanks) {
    const out = {
      heavy: { capacity: 0, volume: 0, weight: 0, withReading: 0, count: 0 },
      distillate: { capacity: 0, volume: 0, weight: 0, withReading: 0, count: 0 },
    };
    const computed = fuelReport && (fuelReport.computed || fuelReport);
    const sections = (computed && computed.sections) || [];
    const rows = [];
    let sawSheet = false;
    for (const section of sections) {
      const list = section.rows || [];
      const totals = section.totals;
      if (!list.length && !totals) continue;
      sawSheet = true;
      const distillate = section.id === 'do' || section.id === 'distillate';
      const bucket = distillate ? out.distillate : out.heavy;
      bucket.count += list.length || (totals && totals.tanks) || 0;
      for (const raw of list) {
        const fromReading = readingVolWt(readings, raw && raw.tankId);
        const vol = raw && raw.measuredM3 != null ? Number(raw.measuredM3) : fromReading.vol;
        const wt = raw && raw.weightAirMT != null ? Number(raw.weightAirMT) : fromReading.wt;
        bucket.capacity += Number((raw && (raw.capacity100M3 != null ? raw.capacity100M3 : raw.capacityM3)) || 0);
        if (vol != null || wt != null) {
          bucket.volume += Number(vol) || 0;
          bucket.weight += Number(wt) || 0;
          bucket.withReading += 1;
        }
        rows.push({ row: raw, distillate });
      }
    }
    if (sawSheet) return { fam: out, rows };
    const form = fuelReport && fuelReport.form;
    if (form && tanks && tanks.length) return fuelFamilyTotalsFromForm(form, tanks, readings);
    return { fam: out, rows };
  }

  function fuelFamilyTotals(tanks, readings) {
    const out = {
      heavy: { capacity: 0, volume: 0, weight: 0, withReading: 0, count: 0 },
      distillate: { capacity: 0, volume: 0, weight: 0, withReading: 0, count: 0 },
    };
    for (const tank of tanks) {
      const bucket = isDistillateFuel(tank) ? out.distillate : out.heavy;
      bucket.count += 1;
      bucket.capacity += Number(tank.capacity) || 0;
      const r = readings[tank.id];
      if (r && r.result) {
        bucket.volume += Number(r.result.volumeObserved) || 0;
        bucket.weight += Number(r.result.weightMT) || 0;
        bucket.withReading += 1;
      }
    }
    return out;
  }

  function byTankNoThenName(a, b) {
    const an = a.tankNo == null || a.tankNo === '' || Number.isNaN(Number(a.tankNo)) ? 1e9 : Number(a.tankNo);
    const bn = b.tankNo == null || b.tankNo === '' || Number.isNaN(Number(b.tankNo)) ? 1e9 : Number(b.tankNo);
    if (an !== bn) return an - bn;
    return String(a.name || '').localeCompare(String(b.name || ''));
  }

  function byTankName(a, b) {
    return String(a.name || '').localeCompare(String(b.name || ''));
  }

  function tankSideKey(tank) {
    return String((tank && tank.side) || '').toLowerCase();
  }

  function tankRoleOf(tank) {
    if (typeof TankGraphics !== 'undefined' && typeof TankGraphics.roleOf === 'function') {
      return TankGraphics.roleOf(tank);
    }
    return String((tank && tank.fuelRole) || 'storage').toLowerCase();
  }

  /** Port: numbered storage → settling → overflow. Starboard: numbered storage → service → other. */
  function arrangeFuelSideRow(familyTanks, side) {
    const numbered = familyTanks
      .filter((t) => tankRoleOf(t) === 'storage' && tankSideKey(t) === side)
      .sort(byTankNoThenName);

    if (side === 'port') {
      const settling = familyTanks.filter((t) => tankRoleOf(t) === 'settling').sort(byTankName);
      const overflow = familyTanks.filter((t) => tankRoleOf(t) === 'overflow').sort(byTankName);
      return numbered.concat(settling, overflow);
    }

    const service = familyTanks.filter((t) => tankRoleOf(t) === 'service').sort(byTankName);
    const claimed = new Set(numbered.concat(service).map((t) => t.id));
    for (const t of familyTanks) {
      const r = tankRoleOf(t);
      if (r === 'settling' || r === 'overflow') claimed.add(t.id);
      if (r === 'storage' && tankSideKey(t) === 'port') claimed.add(t.id);
    }
    const other = familyTanks.filter((t) => !claimed.has(t.id)).sort(byTankNoThenName);
    return numbered.concat(service, other);
  }

  const FUEL_GRID_LAYOUT_PREFIX = 'chengpro.homeFuelGrid.';
  const FUEL_GRID_COLS = ['hfo-port', 'hfo-stbd', 'dist-port', 'dist-stbd'];

  function fuelGridLayoutKey(vesselId) {
    const id = String(vesselId || '').trim();
    return id ? FUEL_GRID_LAYOUT_PREFIX + id : '';
  }

  function loadFuelGridLayout(vesselId) {
    const key = fuelGridLayoutKey(vesselId);
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveFuelGridLayout(vesselId, layout) {
    const key = fuelGridLayoutKey(vesselId);
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(layout));
    } catch { /* private mode */ }
  }

  function clearFuelGridLayout(vesselId) {
    const key = fuelGridLayoutKey(vesselId);
    if (!key) return;
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }

  function hasFuelGridLayout(vesselId) {
    return !!loadFuelGridLayout(vesselId);
  }

  function collectFuelGridLayout(gridEl) {
    const layout = {};
    FUEL_GRID_COLS.forEach((key) => { layout[key] = []; });
    if (!gridEl) return layout;
    gridEl.querySelectorAll('.tg-schematic-col').forEach((col) => {
      const key = col.getAttribute('data-col');
      if (!layout[key]) layout[key] = [];
      layout[key] = [...col.querySelectorAll('.tg-card')]
        .map((el) => el.getAttribute('data-tank-id'))
        .filter(Boolean);
    });
    return layout;
  }

  /** How many neighbours the pointer has passed — insert index among them. */
  function dropIndex(midpoints, pointerY) {
    let at = 0;
    for (const middle of (midpoints || [])) {
      if (pointerY > middle) at += 1;
      else break;
    }
    return at;
  }

  function applySavedFuelGridLayout(cols, saved, tankById) {
    if (!saved) return cols;
    const used = new Set();
    const next = cols.map((col) => {
      const ids = Array.isArray(saved[col.key]) ? saved[col.key] : [];
      const tanks = [];
      ids.forEach((id) => {
        const tank = tankById[id];
        if (tank && !used.has(tank.id)) {
          tanks.push(tank);
          used.add(tank.id);
        }
      });
      return { key: col.key, title: col.title, tanks };
    });
    cols.forEach((col, i) => {
      col.tanks.forEach((tank) => {
        if (!used.has(tank.id)) next[i].tanks.push(tank);
      });
    });
    return next;
  }

  function markEmptyFuelColumns(gridEl) {
    if (!gridEl) return;
    gridEl.querySelectorAll('.tg-schematic-col-tanks').forEach((stack) => {
      const hasCard = !!stack.querySelector('.tg-card');
      const empty = stack.querySelector('.tg-schematic-empty');
      if (hasCard) {
        if (empty) empty.remove();
        return;
      }
      if (!empty) stack.innerHTML = '<div class="tg-schematic-empty">—</div>';
    });
  }

  /**
   * Viewing-only: drag cards around the four overview columns.
   * Does not write Tank Chief sounding / Monitoring order.
   */
  function attachFuelGridRearrange(gridEl, vesselId) {
    if (!gridEl || gridEl.dataset.rearrangeBound === '1') return;
    gridEl.dataset.rearrangeBound = '1';

    let card = null;
    let pointerId = null;
    let lastX = 0;
    let lastY = 0;
    let scrolling = null;

    const EDGE = 72;
    const SPEED = 14;

    const columnAt = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      return hit && hit.closest ? hit.closest('.tg-schematic-col') : null;
    };

    const placeAt = (x, y) => {
      if (!card) return;
      card.style.pointerEvents = 'none';
      const col = columnAt(x, y);
      card.style.pointerEvents = '';
      if (!col || !gridEl.contains(col)) return;
      const stack = col.querySelector('.tg-schematic-col-tanks');
      if (!stack) return;
      const others = [...stack.querySelectorAll('.tg-card')].filter((el) => el !== card);
      const middles = others.map((el) => {
        const box = el.getBoundingClientRect();
        return box.top + box.height / 2;
      });
      const at = dropIndex(middles, y);
      const before = others[at] || null;
      stack.querySelectorAll('.tg-schematic-empty').forEach((el) => el.remove());
      if (before) stack.insertBefore(card, before);
      else stack.appendChild(card);
      markEmptyFuelColumns(gridEl);
      gridEl.querySelectorAll('.tg-schematic-col').forEach((el) => {
        el.classList.toggle('drop-target', el === col);
      });
    };

    const follow = () => {
      if (!card) { scrolling = null; return; }
      const top = lastY - EDGE;
      const bottom = lastY - (window.innerHeight - EDGE);
      let by = 0;
      if (top < 0) by = Math.max(-SPEED, (top / EDGE) * SPEED);
      else if (bottom > 0) by = Math.min(SPEED, (bottom / EDGE) * SPEED);
      if (by) {
        window.scrollBy(0, by);
        placeAt(lastX, lastY);
      }
      scrolling = requestAnimationFrame(follow);
    };

    const stop = (ev) => {
      if (!card) return;
      const moved = card;
      try {
        if (pointerId != null && moved.hasPointerCapture && moved.hasPointerCapture(pointerId)) {
          moved.releasePointerCapture(pointerId);
        }
      } catch { /* already gone */ }
      moved.classList.remove('dragging');
      document.body.classList.remove('home-grid-dragging');
      gridEl.querySelectorAll('.tg-schematic-col').forEach((el) => el.classList.remove('drop-target'));
      if (scrolling) cancelAnimationFrame(scrolling);
      scrolling = null;
      card = null;
      pointerId = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onStop);
      window.removeEventListener('pointercancel', onStop);
      if (ev) ev.preventDefault();
      saveFuelGridLayout(vesselId, collectFuelGridLayout(gridEl));
      gridEl.dispatchEvent(new CustomEvent('chengpro:fuel-grid-layout', { bubbles: true }));
    };

    const onMove = (ev) => {
      if (!card || ev.pointerId !== pointerId) return;
      lastX = ev.clientX;
      lastY = ev.clientY;
      placeAt(lastX, lastY);
      ev.preventDefault();
    };

    const onStop = (ev) => {
      if (!card || (ev && ev.pointerId !== pointerId)) return;
      stop(ev);
    };

    gridEl.addEventListener('pointerdown', (ev) => {
      if (!ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      const grip = ev.target.closest('.tg-card-grip');
      if (!grip || !gridEl.contains(grip)) return;
      card = grip.closest('.tg-card');
      if (!card) return;
      pointerId = ev.pointerId;
      lastX = ev.clientX;
      lastY = ev.clientY;
      try { card.setPointerCapture(pointerId); } catch { /* keep dragging */ }
      card.classList.add('dragging');
      document.body.classList.add('home-grid-dragging');
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onStop);
      window.addEventListener('pointercancel', onStop);
      scrolling = requestAnimationFrame(follow);
      ev.preventDefault();
    });
  }

  function renderHomeTankCard(tank, reading, reportMeta, rearrange) {
    const r = reading || {};
    const res = r.result || {};
    const sheet = reportMeta && reportMeta.row;
    let fill = res.fillPercent;
    let vol = res.volumeObserved;
    let mt = res.weightMT;
    let temp = r.tempC;
    const method = (sheet && (sheet.method || sheet.entryMethod))
      || r.entryMethod || r.method || tank.soundingMethod || '';
    const sounding = sheet && sheet.reading !== undefined && sheet.reading !== ''
      ? sheet.reading
      : r.reading;
    if (sheet) {
      if (sheet.measuredM3 != null) vol = sheet.measuredM3;
      if (sheet.weightAirMT != null) mt = sheet.weightAirMT;
      if (sheet.volumePercent != null) fill = sheet.volumePercent;
      const cap = Number(sheet.capacity100M3 != null ? sheet.capacity100M3 : (sheet.capacityM3 != null ? sheet.capacityM3 : tank.capacity)) || 0;
      fill = fillPercentFromSounding(method, sounding, vol, cap, fill);
      if (sheet.tempC !== '' && sheet.tempC != null) temp = sheet.tempC;
    } else {
      fill = fillPercentFromSounding(method, sounding, vol, tank.capacity, fill);
    }
    if (fill == null && vol != null && Number(tank.capacity) > 0) {
      fill = (Number(vol) / Number(tank.capacity)) * 100;
    }
    const pct = fill != null && !Number.isNaN(Number(fill)) ? Number(fill) : null;
    const role = tankRoleOf(tank);
    const meaning = (typeof TankGraphics !== 'undefined' && TankGraphics.ROLE_MEANING && TankGraphics.ROLE_MEANING[role]) || role;
    const moved = reportMeta && (reportMeta.row.moved || reportMeta.row.sectionMismatch);
    const carried = reportMeta && reportMeta.row ? reportMeta.row.fuelType : '';
    const drawTank = (typeof TankGraphics !== 'undefined' && typeof TankGraphics.withIdentity === 'function')
      ? TankGraphics.withIdentity(tank, carried)
      : tank;
    const content = (typeof TankGraphics !== 'undefined' && typeof TankGraphics.contentLabel === 'function')
      ? TankGraphics.contentLabel(drawTank)
      : (carried === 'lsmgo' ? 'LSMGO' : (reportMeta && reportMeta.distillate ? 'MGO' : 'HFO'));
    const details = {
      grade: content,
      pct: pct != null ? Math.round(pct) + '%' : '—',
      volume: vol != null ? fmtNum(vol, 1) + ' m³' : '',
      weight: mt != null ? fmtNum(mt, 2) + ' MT' : '',
      temp: temp != null && temp !== '' ? fmtNum(temp, 1) + '°C' : '',
    };
    const svg = (typeof TankGraphics !== 'undefined' && typeof TankGraphics.tankSvg === 'function')
      ? TankGraphics.tankSvg(drawTank, pct, { safeFill: 85, details })
      : '';
    const grip = rearrange
      ? '<span class="tg-card-grip" title="Drag to move" aria-hidden="true">⋮⋮</span>'
      : '';
    return `<div class="tg-card" data-tank-id="${esc(tank.id)}" title="${esc(tank.name || tank.id)} — ${esc(meaning)}${moved ? ' · counted under distillate this voyage' : ''}">
      ${grip}
      <div class="tg-name">${esc(tank.name || tank.id)}${moved ? '<span class="hint"> · moved</span>' : ''}</div>
      <div class="tg-art">${svg}</div>
    </div>`;
  }

  function renderFuelTankOverview(summaryEl, gridEl, bundle, fuelReport, options) {
    const opts = options || {};
    const rearrange = !!opts.rearrange;
    const vesselId = opts.vesselId
      || (bundle && bundle.vessel && bundle.vessel.id)
      || (bundle && bundle.id)
      || '';
    const tanks = (bundle && bundle.tanks && bundle.tanks.fuel) || [];
    const readings = (bundle && bundle.readings) || {};
    const live = homeComputedReport(bundle, fuelReport);
    const reportForTotals = live
      ? { form: (fuelReport && fuelReport.form) || (bundle && bundle.fuelReport) || null, computed: live }
      : fuelReport;
    const fromReport = reportForTotals ? fuelFamilyTotalsFromReport(reportForTotals, readings, tanks) : null;
    const fam = (fromReport && fromReport.fam && fromReport.rows && fromReport.rows.length)
      ? fromReport.fam
      : fuelFamilyTotals(tanks, readings);
    const withReading = fam.heavy.withReading + fam.distillate.withReading;
    const pct = (b) => (b.capacity ? (b.volume / b.capacity) * 100 : 0);
    if (summaryEl) {
      /* Let the figures count to their new values rather than jump. The grid
         is replaced wholesale, so ChengCountUp reads the old ones off first —
         see js/count-up.js. Absent (a stripped build, a stale cache), the
         render happens exactly as before. */
      const paint = () => {
      summaryEl.innerHTML = `
        <div class="card"><div class="label"><span class="cat-dot cat-fuel"></span>HFO / VLSFO Volume</div>
          <div class="value">${fmtNum(fam.heavy.volume, 1)}<span class="unit">m³ / ${fmtNum(fam.heavy.capacity, 0)}</span></div>
          <div class="sub">${fam.heavy.withReading}/${fam.heavy.count} logged · ${fmtNum(pct(fam.heavy), 1)}% full</div></div>
        <div class="card"><div class="label">HFO / VLSFO Weight (air)</div>
          <div class="value">${fmtNum(fam.heavy.weight, 1)}<span class="unit">MT</span></div></div>
        <div class="card"><div class="label"><span class="cat-dot cat-diesel"></span>MDO / MGO / LSMGO Volume</div>
          <div class="value">${fmtNum(fam.distillate.volume, 1)}<span class="unit">m³ / ${fmtNum(fam.distillate.capacity, 0)}</span></div>
          <div class="sub">${fam.distillate.withReading}/${fam.distillate.count} logged · ${fmtNum(pct(fam.distillate), 1)}% full</div></div>
        <div class="card"><div class="label">MDO / MGO / LSMGO Weight (air)</div>
          <div class="value">${fmtNum(fam.distillate.weight, 1)}<span class="unit">MT</span></div></div>
        <div class="card"><div class="label">Fuel Readings</div>
          <div class="value">${withReading}<span class="unit">/ ${fromReport && fromReport.rows.length ? (fam.heavy.count + fam.distillate.count) : tanks.length}</span></div></div>`;
      };
      if (window.ChengCountUp) ChengCountUp.through(summaryEl, paint);
      else paint();
    }
    if (!gridEl) return;
    if (!tanks.length) {
      gridEl.className = 'tg-schematic';
      gridEl.innerHTML = `<div class="hint">No fuel tanks on this vessel in Tank Chief yet.</div>`;
      return;
    }

    const reportById = Object.create(null);
    if (fromReport && fromReport.rows.length) {
      fromReport.rows.forEach(({ row, distillate }) => {
        if (row && row.tankId) reportById[row.tankId] = { row, distillate };
      });
    }

    const heavy = [];
    const distillate = [];
    tanks.forEach((tank) => {
      const meta = reportById[tank.id];
      const isDist = meta ? !!meta.distillate : isDistillateFuel(tank);
      (isDist ? distillate : heavy).push(tank);
    });

    const tankById = Object.create(null);
    tanks.forEach((tank) => { if (tank && tank.id) tankById[tank.id] = tank; });

    let cols = [
      { key: 'hfo-port', title: 'HFO / VLSFO — Port', tanks: arrangeFuelSideRow(heavy, 'port') },
      { key: 'hfo-stbd', title: 'HFO / VLSFO — Starboard', tanks: arrangeFuelSideRow(heavy, 'starboard') },
      { key: 'dist-port', title: 'MDO / MGO / LSMGO — Port', tanks: arrangeFuelSideRow(distillate, 'port') },
      { key: 'dist-stbd', title: 'MDO / MGO / LSMGO — Starboard', tanks: arrangeFuelSideRow(distillate, 'starboard') },
    ];
    cols = applySavedFuelGridLayout(cols, loadFuelGridLayout(vesselId), tankById);

    gridEl.className = 'tg-schematic' + (rearrange ? ' tg-schematic-rearrange' : '');
    delete gridEl.dataset.rearrangeBound;
    gridEl.innerHTML = cols.map((col) => {
      const cards = col.tanks.length
        ? col.tanks.map((tank) => renderHomeTankCard(tank, readings[tank.id], reportById[tank.id] || null, rearrange)).join('')
        : '<div class="tg-schematic-empty">—</div>';
      return `<div class="tg-schematic-col" data-col="${esc(col.key)}">
        <div class="tg-schematic-head">${esc(col.title)}</div>
        <div class="tg-schematic-col-tanks">${cards}</div>
      </div>`;
    }).join('');
    if (rearrange) attachFuelGridRearrange(gridEl, vesselId);
  }

  root.ChengProHomeDashboard = {
    renderVoyageProgressViz,
    renderVoyageProgressStrip,
    renderFuelGauges,
    renderFuelTankOverview,
    hasFuelGridLayout,
    clearFuelGridLayout,
    windAngleDeg,
    bfLabel,
    seaLabel,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);

import { AIRFRAMES } from '../data/airframes.js';
import { BIOMES } from '../data/biomes.js';
import { SORTIES } from '../data/sortieCatalog.js';
import { WEATHER_RULES } from '../data/weatherRules.js';
import { renderBiomeThumb } from './worldRenderer.js';

function drawAirframeSilhouette(cv, af) {
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, cv.width, cv.height);
  const poly = (pts, fill, stroke) => {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  };
  ctx.fillStyle = af.strutColor; ctx.fillRect(28, 12, 3, 9); ctx.fillRect(46, 12, 3, 9);
  ctx.lineWidth = 1.1;
  poly([[20, 10], [54, 10], [52, 14], [22, 14]], af.deckColor, '#1b3550');
  ctx.fillStyle = '#1f2b36'; ctx.fillRect(42, 8, 9, 5);
  ctx.strokeStyle = 'rgba(27,53,80,.55)'; ctx.beginPath(); ctx.moveTo(52, 5); ctx.lineTo(52, 16); ctx.stroke();
  poly([[10, 18], [15, 6], [22, 17]], af.hullColor, '#1b3550');
  poly([[12, 19], [66, 16], [74, 21], [66, 26], [42, 26], [38, 24], [14, 22]], af.hullColor, '#1b3550');
  poly([[24, 17], [63, 16], [66, 19], [24, 19]], af.deckColor);
  ctx.fillStyle = af.accentColor; ctx.fillRect(24, 20, 42, 2.2);
  poly([[53, 16], [60, 13], [65, 16]], '#6ec1d4', '#1b3550');
  ctx.fillStyle = af.hullColor; ctx.beginPath(); ctx.ellipse(36, 28, 7, 2.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function buildAltitudeSvg(session) {
  const hist = session.profileHistory?.length
    ? session.profileHistory
    : [{ t: 0, altFt: Math.round(session.aircraft.altitudeFt), squallFt: null }];
  const W = 432, H = 148, pL = 34, pR = 12, pT = 14, pB = 22, pw = W - pL - pR, ph = H - pT - pB;
  const maxT = Math.max(10, hist[hist.length - 1].t || 10);
  const px = (t) => (pL + (t / maxT) * pw).toFixed(1);
  const py = (alt) => (pT + ph - (Math.min(440, Math.max(0, alt)) / 440) * ph).toFixed(1);
  const geY = py(120);
  const altPts = hist.map((s) => `${px(s.t)},${py(s.altFt)}`).join(' ');

  let sqSvg = '';
  const sqPts = hist.filter((s) => s.squallFt !== null);
  if (sqPts.length >= 2) {
    const bot = sqPts.map((s) => `${px(s.t)},${py(s.squallFt)}`).join(' ');
    const top = sqPts.map((s) => `${px(s.t)},${pT}`).reverse().join(' ');
    sqSvg = `<polygon points="${bot} ${top}" fill="rgba(41,67,94,0.24)"/><polyline points="${bot}" fill="none" stroke="#2c4e70" stroke-width="2" stroke-dasharray="4 3"/>`;
  }

  const dots = [0.28, 0.62, 0.96].map((f, idx) => {
    const s = hist[Math.min(hist.length - 1, Math.floor(f * (hist.length - 1)))];
    const col = session.world.waypoints[idx]?.cleared ? '#e08b22' : '#7b8c9e';
    return `<circle cx="${px(s.t)}" cy="${py(s.altFt)}" r="4.2" fill="${col}" stroke="#1b3550" stroke-width="1.3"/>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="profile-svg" aria-label="Altitude vs Squall Wall Profile">` +
    `<rect x="${pL}" y="${pT}" width="${pw}" height="${ph}" fill="#fbf6ea" stroke="#c7b99a"/>` +
    `<rect x="${pL}" y="${geY}" width="${pw}" height="${(pT + ph - Number(geY)).toFixed(1)}" fill="rgba(46,145,96,0.16)"/>` +
    `<line x1="${pL}" y1="${geY}" x2="${pL + pw}" y2="${geY}" stroke="#268757" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    sqSvg +
    `<polyline points="${altPts}" fill="none" stroke="#c63b2d" stroke-width="2.6" stroke-linejoin="round"/>` +
    dots +
    `<text x="${pL + 6}" y="${(pT + ph - 5).toFixed(1)}" font-size="8.5" font-weight="800" fill="#1e6b45">GROUND EFFECT &lt;120 FT (-28% FUEL)</text>` +
    (sqPts.length >= 2 ? `<text x="${pL + pw - 6}" y="${pT + 12}" text-anchor="end" font-size="8.5" font-weight="800" fill="#244260">SQUALL CEILING</text>` : '') +
    `<text x="${pL - 4}" y="${pT + 8}" text-anchor="end" font-size="9" fill="#41566b">400</text>` +
    `<text x="${pL - 4}" y="${(Number(geY) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#1e6b45">120</text>` +
    `<text x="${pL - 4}" y="${pT + ph}" text-anchor="end" font-size="9" fill="#41566b">0 FT</text>` +
    `<text x="${pL}" y="${H - 6}" font-size="9" fill="#41566b">0S</text>` +
    `<text x="${pL + pw}" y="${H - 6}" text-anchor="end" font-size="9" fill="#41566b">${Math.round(maxT)}S</text></svg>`;
}

export function renderChartOverlay(container, session, handlers) {
  if (!container) return;
  const activeSortie = session.sortie;

  const afHtml = AIRFRAMES.map((af) =>
    `<button type="button" class="airframe-card ${af.id === session.airframe.id ? 'is-selected' : ''}" data-airframe="${af.id}">` +
    `<canvas class="airframe-canvas" width="84" height="32" data-af-id="${af.id}"></canvas>` +
    `<div class="airframe-meta"><strong>${af.name}</strong><span>${af.cruiseKt} KT · STALL ${af.stallKt}</span></div></button>`
  ).join('');

  const biomeHtml = BIOMES.map((biome) => {
    const bs = SORTIES.filter((s) => s.biomeId === biome.id);
    const pips = WEATHER_RULES.map((rule) => {
      const s = bs.find((x) => x.ruleId === rule.id);
      const cls = `rule-pip ${session.completedSorties.has(s.id) ? 'is-done' : ''} ${s.id === activeSortie.id ? 'is-current' : ''}`;
      return `<button type="button" class="${cls}" data-sortie-idx="${s.index}" title="#${s.number} ${biome.name} × ${rule.name}"><span class="pip-num">${s.number}</span><span>${rule.code}</span></button>`;
    }).join('');
    return `<div class="biome-card"><div class="biome-thumb-wrap"><canvas class="biome-thumb" width="218" height="118" data-biome-id="${biome.id}"></canvas><div class="biome-badge">${biome.region}</div></div>` +
      `<div class="biome-title-row"><strong>${biome.name}</strong><span>${bs.filter((s) => session.completedSorties.has(s.id)).length}/6</span></div>` +
      `<div class="biome-sub">${biome.tagline}</div><div class="biome-pips">${pips}</div></div>`;
  }).join('');

  const ringsLbl = `${session.ringsCleared}/${session.ringsTotal} RINGS`;
  const gradeLbl = session.landingGrade ? `${session.landingGrade} ${session.landingFpm} FPM` : `${Math.round(session.aircraft.vsiFpm)} FPM`;
  const fuelLbl = session.debriefActive ? `FUEL +${session.fuelSavedPct}%` : `FUEL ${Math.round(session.aircraft.fuelPct)}%`;
  const chartLbl = `${session.completedSorties.size}/36 CHART`;
  const mm = String(Math.floor(session.elapsedSec / 60)).padStart(2, '0');
  const ss = String(Math.round(session.elapsedSec % 60)).padStart(2, '0');

  container.innerHTML =
    `<div class="chart-sheet"><div class="chart-header"><div class="chart-title-block">` +
    `<div class="chart-kicker">NORDIC ARCHIPELAGO POSTAL SECTOR · HARBOR ATLAS</div><h2>KEELWING NAVIGATION CHART</h2></div>` +
    `<div class="airframe-strip">${afHtml}</div>` +
    `<button type="button" class="fly-btn" id="btnFlySortie">${session.debriefActive ? 'NEXT SORTIE ▶' : 'FLY SORTIE ▶'}</button></div>` +
    `<div class="chart-body"><div class="atlas-grid">${biomeHtml}</div><aside class="debrief-panel">` +
    `<div class="debrief-head"><span class="debrief-tag">${session.debriefActive ? 'SORTIE COMPLETE' : 'SORTIE BRIEFING'}</span>` +
    `<strong>#${activeSortie.number} ${session.biome.name.toUpperCase()} × ${session.rule.name.toUpperCase()}</strong><p>${session.rule.description}</p></div>` +
    `<div class="headline-tiles">` +
    `<div class="h-tile tile-gold"><span class="t-val">${ringsLbl}</span><span class="t-sub">ROUTE GOALS</span></div>` +
    `<div class="h-tile tile-green"><span class="t-val">${gradeLbl}</span><span class="t-sub">TOUCHDOWN</span></div>` +
    `<div class="h-tile tile-teal"><span class="t-val">${fuelLbl}</span><span class="t-sub">GE SAVINGS</span></div>` +
    `<div class="h-tile tile-navy"><span class="t-val">${chartLbl}</span><span class="t-sub">ATLAS LOG</span></div></div>` +
    `<div class="ledger-row"><div><span>SCORE</span><strong>${session.score.toLocaleString('en-US')}</strong></div><div><span>TIME</span><strong>${mm}:${ss}</strong></div>` +
    `<div><span>HULL</span><strong>${Math.round(session.damage.hullPct)}%</strong></div><div><span>FUEL REM</span><strong>${Math.round(session.aircraft.fuelPct)}%</strong></div></div>` +
    `<div class="profile-box"><div class="profile-cap">ALTITUDE VS. SQUALL WALL PROFILE</div>${buildAltitudeSvg(session)}</div>` +
    `<div class="debrief-actions"><button type="button" class="sec-btn" id="btnReflySortie">REFLY #${activeSortie.number} [R]</button>` +
    `<button type="button" class="sec-btn" id="btnResumeFlight">${session.debriefActive ? 'VIEW HARBOR [P]' : 'RESUME FLIGHT [P]'}</button></div>` +
    `</aside></div></div>`;

  container.querySelectorAll('canvas.biome-thumb').forEach((cv) => {
    const b = BIOMES.find((x) => x.id === cv.dataset.biomeId);
    if (b) renderBiomeThumb(cv, b);
  });
  container.querySelectorAll('canvas.airframe-canvas').forEach((cv) => {
    const af = AIRFRAMES.find((x) => x.id === cv.dataset.afId);
    if (af) drawAirframeSilhouette(cv, af);
  });
  container.querySelectorAll('[data-airframe]').forEach((el) => el.addEventListener('click', () => handlers.onSelectAirframe(el.dataset.airframe)));
  container.querySelectorAll('[data-sortie-idx]').forEach((el) => el.addEventListener('click', () => handlers.onSelectSortie(Number(el.dataset.sortieIdx))));
  container.querySelector('#btnFlySortie')?.addEventListener('click', () => handlers.onFlySortie());
  container.querySelector('#btnReflySortie')?.addEventListener('click', () => handlers.onReflySortie());
  container.querySelector('#btnResumeFlight')?.addEventListener('click', () => handlers.onToggleChart());
}

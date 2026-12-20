import { getCameraBasis } from '../engine/cameraRig.js';
import { computeFuelRangeM } from '../engine/flightPhysics.js';
import { clamp } from '../engine/math.js';
import { evaluateSortieBonuses, getActiveTarget } from '../engine/sortieState.js';
import { queueChaseAircraft, queueWaterShadowAndWake, renderCockpitInterior } from './aircraftModel.js';
import { createViewport, DrawQueue, makeFogColor, mixHex, projectPoint } from './projection3d.js';
import { queueClouds, queueSquallWall, renderScreenWeatherFX, renderSkyAndHorizon } from './skyWeather.js';
import { queueHarborRunway, queueLighthouses, queueRescueRafts, queueSeaArches, queueTargetRings, queueTerrainFeatures, renderOceanSurface } from './terrainMesh.js';

const MONO = 'ui-monospace,Consolas,monospace', sharedQueue = new DrawQueue();

function drawOffscreenChevron(ctx, vp, session) {
  const wp = getActiveTarget(session);
  if (!wp) return;
  const p = projectPoint(vp, wp.x, wp.y, wp.z, 1);
  if (p && p.x > 48 && p.x < vp.w - 48 && p.y > 24 && p.y < vp.h - 32) return;
  const dx = wp.x - session.aircraft.x, dz = wp.z - session.aircraft.z, rel = ((Math.atan2(dx, dz) - session.camera.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const side = rel >= 0 ? 1 : -1, ex = side > 0 ? vp.w - 28 : 28, ey = vp.h * 0.44;
  ctx.fillStyle = 'rgba(20,35,46,0.78)'; ctx.strokeStyle = '#ff9f43'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(ex - 22, ey - 18, 44, 36, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffb84d'; ctx.beginPath(); ctx.moveTo(ex + side * 11, ey - 3); ctx.lineTo(ex - side * 5, ey - 10); ctx.lineTo(ex - side * 5, ey + 4); ctx.closePath(); ctx.fill();
  ctx.font = `700 9px ${MONO}`; ctx.textAlign = 'center'; ctx.fillStyle = '#f4ecda'; ctx.fillText(`${Math.round(Math.hypot(dx, dz))}M`, ex, ey + 14);
}

function drawDockedPill(ctx, x, y, w, h, bg, border, fg, text) {
  ctx.fillStyle = bg; ctx.strokeStyle = border; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + w * 0.5, y + h * 0.5 + 0.5);
}

function drawBottomCoamingStrips(ctx, w, h, session) {
  const { damage, aircraft, camera, eventBanner, eventTimer } = session;
  if (damage?.damageBanner && damage.bannerTimer > 0) {
    ctx.fillStyle = 'rgba(138,28,26,0.92)'; ctx.fillRect(0, h - 28, w, 28); ctx.fillStyle = '#ffb347'; ctx.fillRect(0, h - 28, w, 2);
    ctx.font = `800 13px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3e6'; ctx.fillText(`▲  ${damage.damageBanner}  ▲`, w * 0.5, h - 13);
    return;
  }
  const pill = (txt, x, bg, bd, fg, bold = 0) => {
    ctx.font = `${bold ? 900 : 700} ${bold ? 13 : 12}px ${MONO}`; const tw = ctx.measureText(txt).width + 26;
    drawDockedPill(ctx, x === null ? (w - tw) * 0.5 : w - tw - 16, h - (bold ? 34 : 32), tw, bold ? 26 : 24, bg, bd, fg, txt);
  };
  if (session.landingGrade || (camera.mode === 'cockpit' && aircraft.altitudeFt <= 18)) {
    pill(`TOUCHDOWN ${Math.round(aircraft.vsiFpm)} FPM · ${session.landingGrade || 'GREASED'} +500 · ${aircraft.fuelPct <= 30 ? 'BINGO LANDING' : 'SAFE SLIPWAY'}`, null, 'rgba(12,72,46,0.96)', '#6bffb0', '#ffffff', 1);
    return;
  }
  if (camera.mode === 'cockpit' && aircraft.flaps > 0 && aircraft.vsiFpm < -80) pill(`${Math.round(aircraft.vsiFpm)} FPM · FLAPS ${aircraft.flaps}° · FLARE READY`, 1, 'rgba(18,30,38,0.82)', 'rgba(232,168,56,0.82)', '#f8e6be');
  if (eventBanner && eventTimer > 0) pill(eventBanner, null, 'rgba(18,38,48,0.86)', '#63f59b', '#e8fff0');
}

function renderFuelRangeArc(ctx, vp, session) {
  const { camera, aircraft, airframe, rule, damage } = session;
  const radM = clamp(185 + (computeFuelRangeM(aircraft, airframe, rule, damage) / 18500) * 300, 175, 510);
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const a = aircraft.heading + (i / 16 - 0.5) * 1.82, pt = projectPoint(vp, aircraft.x + Math.sin(a) * radM, 0.22, aircraft.z + Math.cos(a) * radM, 4);
    if (pt && pt.y > 0 && pt.y < vp.h + 24) pts.push(pt);
  }
  if (pts.length < 3) return;
  ctx.save(); ctx.setLineDash([12, 9]); ctx.lineCap = 'round';
  for (const [col, lw] of [['rgba(10,20,30,0.82)', 6], [aircraft.fuelPct <= 30 ? 'rgba(255,146,72,0.96)' : 'rgba(255,212,92,0.96)', 3.2]]) {
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const midPt = pts[Math.floor(pts.length * 0.5)];
  if (midPt) { ctx.strokeStyle = '#ffd45c'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(midPt.x, midPt.y - 10); ctx.lineTo(midPt.x, midPt.y + 6); ctx.stroke(); }
  const tagPt = pts[Math.min(pts.length - 1, Math.floor(pts.length * (camera.mode === 'cockpit' ? 0.88 : 0.06)))];
  if (tagPt && tagPt.x > 80 && tagPt.x < vp.w - 90 && tagPt.y < vp.h - 42) {
    const txt = aircraft.inGroundEffect ? 'FUEL ENDS HERE · GE +39%' : aircraft.fuelPct <= 30 ? 'BINGO RANGE' : 'FUEL ENDS HERE';
    ctx.font = `800 10px ${MONO}`; const tw = ctx.measureText(txt).width + 14;
    drawDockedPill(ctx, tagPt.x - tw * 0.5, tagPt.y - 9, tw, 18, 'rgba(14,26,38,0.88)', '#ffd45c', '#ffe9a3', txt);
  }
  ctx.restore();
}
function drawPinnedChaseOverlays(ctx, vp, session) {
  session.forkHitBoxes = [];
  if (session.camera.mode !== 'chase' || session.damage?.damageBanner) return;
  const { chain, bonuses } = evaluateSortieBonuses(session);
  ctx.fillStyle = 'rgba(11,22,34,0.88)'; ctx.strokeStyle = 'rgba(255,209,102,0.68)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(10, 10, 202, 70, 5); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `800 8.5px ${MONO}`;
  let cx = 17;
  for (let i = 0; i < chain.length; i++) {
    const s = chain[i], txt = `${s.state === 'done' ? '✓' : s.state === 'active' ? '▶' : '○'}${s.label}${i < chain.length - 1 ? '·' : ''}`;
    ctx.fillStyle = s.state === 'done' ? '#6bffb0' : s.state === 'active' ? '#ffd166' : '#9ab0c2';
    ctx.fillText(txt, cx, 22); cx += ctx.measureText(txt).width;
  }
  ctx.font = `800 9.5px ${MONO}`;
  for (let i = 0; i < bonuses.length; i++) { ctx.fillStyle = bonuses[i].met ? '#6bffb0' : '#f4ecda'; ctx.fillText(`${bonuses[i].met ? '☑' : '□'} ${bonuses[i].label}`, 17, 38 + i * 13.5); }
  if (session.squall?.active) drawDockedPill(ctx, 918, 12, 176, 24, 'rgba(26,20,24,0.86)', '#ffb838', '#ffe3a3', `SQUALL CLOSING ${clamp(Math.round((1 - (session.squall.distanceM ?? 500) / 1100) * 100), 5, 99)}%`);
  const wp = session.world.waypoints[session.activeLegIndex], rw = session.world.harborRunway, pressTarget = wp && wp.type !== 'landing' ? wp : session.world.waypoints[0];
  const ringPt = pressTarget ? projectPoint(vp, pressTarget.x, pressTarget.y, pressTarget.z, 2) : null, harbPt = rw ? projectPoint(vp, rw.thresholdX, 12, rw.thresholdZ, 2) : null, isDivert = session.tacticalMode === 'divert';
  const c1x = clamp((ringPt?.x ?? vp.w * 0.56) - 79, 272, 680), c1y = clamp((ringPt?.y ?? 205) - 96, 52, 126);
  const c2x = clamp((harbPt?.x ?? vp.w * 0.78) - 79, Math.max(c1x + 170, 720), vp.w - 170), c2y = clamp((harbPt?.y ?? 225) - 86, 56, 146);
  for (const c of [
    { mode: 'press', x: c1x, y: c1y, pt: ringPt, bd: '#ffd166', on: !isDivert, l1: `[1] PRESS ${pressTarget?.type === 'rescue' ? 'HOIST' : 'RING'}`, l2: '+600 PTS · 14S EARLY' },
    { mode: 'divert', x: c2x, y: c2y, pt: harbPt, bd: '#48e8d8', on: isDivert, l1: '[2] DIVERT STRIP', l2: 'SAFE · +24% FUEL' },
  ]) {
    if (c.pt && c.pt.x > 0 && c.pt.x < vp.w) { ctx.strokeStyle = c.bd; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(c.x + 79, c.y + 38); ctx.lineTo(c.pt.x, c.pt.y); ctx.stroke(); }
    ctx.fillStyle = c.on ? '#0e2030' : 'rgba(14,32,48,0.82)'; ctx.strokeStyle = c.on ? c.bd : '#4c6578'; ctx.lineWidth = c.on ? 2 : 1.2;
    ctx.beginPath(); ctx.roundRect(c.x, c.y, 158, 38, 5); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = c.on ? '#fff8e6' : '#c6d6e2'; ctx.font = `800 10.5px ${MONO}`; ctx.fillText(c.l1, c.x + 79, c.y + 12);
    ctx.fillStyle = c.bd; ctx.font = `700 9.5px ${MONO}`; ctx.fillText(c.l2, c.x + 79, c.y + 27);
    session.forkHitBoxes.push({ mode: c.mode, x: c.x, y: c.y, w: 158, h: 38 });
  }
}

export function renderWorldFrame(canvas, session) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const vp = createViewport(getCameraBasis(session.camera, session.aircraft), w, h);
  const fogRgb = makeFogColor(session.biome, session.rule, session.squall);

  renderSkyAndHorizon(ctx, vp, session);
  renderOceanSurface(ctx, vp, session, fogRgb);
  renderFuelRangeArc(ctx, vp, session);

  sharedQueue.items.length = 0;
  queueClouds(sharedQueue, vp, session, fogRgb);
  queueTerrainFeatures(sharedQueue, vp, session, fogRgb);
  queueSeaArches(sharedQueue, vp, session, fogRgb);
  queueSquallWall(sharedQueue, vp, session);
  queueLighthouses(sharedQueue, vp, session, fogRgb);
  queueHarborRunway(sharedQueue, vp, session, fogRgb);
  queueRescueRafts(sharedQueue, vp, session);
  queueTargetRings(sharedQueue, vp, session);
  queueWaterShadowAndWake(sharedQueue, vp, session);
  if (session.camera.mode !== 'cockpit') queueChaseAircraft(sharedQueue, vp, session);
  sharedQueue.flush(ctx);

  if (session.camera.mode === 'cockpit') renderCockpitInterior(ctx, vp, session);
  renderScreenWeatherFX(ctx, vp, session);
  drawPinnedChaseOverlays(ctx, vp, session);
  drawOffscreenChevron(ctx, vp, session);
  drawBottomCoamingStrips(ctx, w, h, session);
}

export function renderBiomeThumb(canvas, biome) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height, hy = Math.round(h * 0.56), k = h / 68, ink = '#162636';
  const poly = (pts, fill, stroke = null) => {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath(); ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
  };
  const sky = ctx.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, biome.skyTop); sky.addColorStop(0.55, mixHex(biome.skyTop, biome.skyHorizon, 0.52)); sky.addColorStop(1, biome.skyHorizon);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hy);

  const sx = w * 0.68, sy = hy * 0.54, sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, 34 * k);
  sg.addColorStop(0, '#fffce6'); sg.addColorStop(0.35, biome.sunColor); sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 34 * k, 0, Math.PI * 2); ctx.fill();

  for (const [cx0, cy0, rx, ry] of [[w * 0.24, hy * 0.34, 24, 7 * k], [w * 0.34, hy * 0.28, 17, 5.5 * k], [w * 0.82, hy * 0.3, 19, 5 * k]]) {
    ctx.fillStyle = biome.cloudShade; ctx.beginPath(); ctx.ellipse(cx0 + 2, cy0 + 2.5, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = biome.cloudColor; ctx.beginPath(); ctx.ellipse(cx0, cy0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  const sea = ctx.createLinearGradient(0, hy, 0, h);
  sea.addColorStop(0, biome.waterShallow); sea.addColorStop(1, biome.waterDeep);
  ctx.fillStyle = sea; ctx.fillRect(0, hy, w, h - hy);

  ctx.strokeStyle = mixHex(biome.sunColor, '#fff6cf', 0.4, 0.78); ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) { const yy = hy + (5 + i * 5.2) * k, sp = (16 + i * 9.5) * k; ctx.beginPath(); ctx.moveTo(sx - sp * 0.5, yy); ctx.lineTo(sx + sp * 0.5, yy); ctx.stroke(); }

  const st = biome.terrainStyle;
  if (st === 'basalt') {
    poly([[14, hy + 2], [14, hy - 28 * k], [27, hy - 28 * k], [27, hy + 2]], biome.cliffShade, ink);
    poly([[48, hy + 2], [48, hy - 28 * k], [61, hy - 28 * k], [61, hy + 2]], biome.cliffBase, ink);
    poly([[10, hy - 27 * k], [10, hy - 35 * k], [66, hy - 35 * k], [66, hy - 27 * k]], biome.cliffRim, ink);
    poly([[w - 46, hy + 2], [w - 44, hy - 38 * k], [w - 30, hy - 38 * k], [w - 24, hy + 2]], biome.cliffBase, ink);
  } else if (st === 'glacier') {
    poly([[8, hy + 2], [18, hy - 24 * k], [42, hy - 24 * k], [45, hy + 2]], biome.cliffBase, ink);
    poly([[42, hy - 24 * k], [66, hy - 24 * k], [76, hy + 2], [45, hy + 2]], biome.cliffShade, ink);
    poly([[18, hy - 24 * k], [24, hy - 29 * k], [62, hy - 29 * k], [66, hy - 24 * k]], biome.capColor, ink);
  } else if (st === 'atoll') {
    ctx.fillStyle = biome.cliffRim; ctx.beginPath(); ctx.ellipse(48, hy + 1, 36, 8 * k, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = biome.capColor; ctx.beginPath(); ctx.ellipse(48, hy - 3 * k, 23, 8 * k, 0, Math.PI, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    poly([[0, hy + 2], [28, hy - 36 * k], [40, hy + 2]], biome.cliffBase, ink);
    poly([[28, hy - 36 * k], [62, hy + 2], [40, hy + 2]], biome.cliffShade, ink);
    poly([[26, hy + 2], [54, hy - 26 * k], [72, hy + 2]], biome.cliffBase, ink);
    poly([[54, hy - 26 * k], [88, hy + 2], [72, hy + 2]], biome.cliffShade, ink);
    poly([[18, hy - 21 * k], [28, hy - 36 * k], [38, hy - 20 * k]], biome.capColor, ink);
  }
  const lx = w - 28, ly = hy + 2, by = ly - 32 * k;
  poly([[lx - 20, ly], [lx - 7, ly - 10 * k], [lx + 16, ly - 8 * k], [lx + 26, ly]], biome.cliffShade, ink);
  for (let b = 0; b < 4; b++) { ctx.fillStyle = b % 2 === 0 ? biome.lighthouseColor : '#f5efe2'; ctx.fillRect(lx - 4, ly - (14 + b * 5.2) * k, 8, 5.4 * k); }
  ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.strokeRect(lx - 4, ly - 29.6 * k, 8, 21.6 * k);
  const lg = ctx.createRadialGradient(lx, by, 1, lx, by, 12 * k);
  lg.addColorStop(0, '#fff9d6'); lg.addColorStop(0.4, biome.beaconColor); lg.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, by, 12 * k, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff9d6'; ctx.beginPath(); ctx.arc(lx, by, 2.8 * k, 0, Math.PI * 2); ctx.fill();
}

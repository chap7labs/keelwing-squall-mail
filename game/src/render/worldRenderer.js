import { getCameraBasis } from '../engine/cameraRig.js';
import { queueChaseAircraft, queueWaterShadowAndWake, renderCockpitInterior } from './aircraftModel.js';
import { createViewport, DrawQueue, makeFogColor, mixHex, projectPoint } from './projection3d.js';
import { queueClouds, queueSquallWall, renderScreenWeatherFX, renderSkyAndHorizon } from './skyWeather.js';
import {
  queueHarborRunway,
  queueLighthouses,
  queueRescueRafts,
  queueSeaArches,
  queueTargetRings,
  queueTerrainFeatures,
  renderOceanSurface,
} from './terrainMesh.js';

const sharedQueue = new DrawQueue();

function drawOffscreenChevron(ctx, vp, session) {
  const wp = session.world.waypoints[session.activeLegIndex];
  if (!wp) return;
  const p = projectPoint(vp, wp.x, wp.y, wp.z, 1);
  if (p && p.x > 48 && p.x < vp.w - 48 && p.y > 24 && p.y < vp.h - 32) return;

  const dx = wp.x - session.aircraft.x, dz = wp.z - session.aircraft.z;
  const rel = ((Math.atan2(dx, dz) - session.camera.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const side = rel >= 0 ? 1 : -1, ex = side > 0 ? vp.w - 28 : 28, ey = vp.h * 0.44;

  ctx.fillStyle = 'rgba(20,35,46,0.78)'; ctx.strokeStyle = '#ff9f43'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(ex - 22, ey - 18, 44, 36, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath(); ctx.moveTo(ex + side * 11, ey - 3); ctx.lineTo(ex - side * 5, ey - 10); ctx.lineTo(ex - side * 5, ey + 4); ctx.closePath(); ctx.fill();
  ctx.font = '700 9px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#f4ecda';
  ctx.fillText(`${Math.round(Math.hypot(dx, dz))}M`, ex, ey + 14);
}

function drawDockedPill(ctx, x, y, w, h, bg, border, fg, text) {
  ctx.fillStyle = bg; ctx.strokeStyle = border; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w * 0.5, y + h * 0.5 + 0.5);
}

function drawBottomCoamingStrips(ctx, w, h, session) {
  const { damage, aircraft, camera, eventBanner, eventTimer } = session;
  if (damage?.damageBanner && damage.bannerTimer > 0) {
    ctx.fillStyle = 'rgba(138,28,26,0.92)'; ctx.fillRect(0, h - 28, w, 28);
    ctx.fillStyle = '#ffb347'; ctx.fillRect(0, h - 28, w, 2);
    ctx.font = '800 13px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3e6'; ctx.fillText(`▲  ${damage.damageBanner}  ▲`, w * 0.5, h - 13);
    return;
  }
  if (camera.mode === 'cockpit' && aircraft.flaps > 0 && aircraft.vsiFpm < -80) {
    const lbl = `${Math.round(aircraft.vsiFpm)} FPM · FLAPS ${aircraft.flaps}° · FLARE READY`;
    ctx.font = '700 12px ui-monospace, Consolas, monospace';
    const tw = ctx.measureText(lbl).width + 22;
    drawDockedPill(ctx, w - tw - 16, h - 32, tw, 24, 'rgba(18,30,38,0.82)', 'rgba(232,168,56,0.82)', '#f8e6be', lbl);
  }
  if (eventBanner && eventTimer > 0) {
    ctx.font = '700 12px ui-monospace, Consolas, monospace';
    const tw = ctx.measureText(eventBanner).width + 28;
    drawDockedPill(ctx, (w - tw) * 0.5, h - 32, tw, 24, 'rgba(18,38,48,0.86)', '#63f59b', '#e8fff0', eventBanner);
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
  drawOffscreenChevron(ctx, vp, session);
  drawBottomCoamingStrips(ctx, w, h, session);
}

export function renderBiomeThumb(canvas, biome) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height, hy = Math.round(h * 0.56), k = h / 68;

  const sky = ctx.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, biome.skyTop); sky.addColorStop(1, biome.skyHorizon);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hy);

  const sx = w * 0.68, sy = hy * 0.58;
  const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, 28 * k);
  sg.addColorStop(0, '#fff9df'); sg.addColorStop(0.4, biome.sunColor); sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 28 * k, 0, Math.PI * 2); ctx.fill();

  const sea = ctx.createLinearGradient(0, hy, 0, h);
  sea.addColorStop(0, biome.waterShallow); sea.addColorStop(1, biome.waterDeep);
  ctx.fillStyle = sea; ctx.fillRect(0, hy, w, h - hy);

  ctx.strokeStyle = mixHex(biome.sunColor, biome.waterFoam, 0.35, 0.55); ctx.lineWidth = 1.7;
  for (let i = 0; i < 5; i++) {
    const yy = hy + (6 + i * 6.5) * k, sp = (18 + i * 9) * k;
    ctx.beginPath(); ctx.moveTo(sx - sp * 0.5, yy); ctx.lineTo(sx + sp * 0.5, yy); ctx.stroke();
  }

  const st = biome.terrainStyle;
  if (st === 'basalt') {
    ctx.fillStyle = biome.cliffShade; ctx.fillRect(14, hy - 28 * k, 13, 30 * k); ctx.fillRect(48, hy - 28 * k, 13, 30 * k); ctx.fillRect(10, hy - 34 * k, 56, 9 * k);
    ctx.fillStyle = biome.cliffBase; ctx.fillRect(w - 42, hy - 38 * k, 22, 40 * k);
  } else if (st === 'glacier') {
    ctx.fillStyle = biome.cliffBase;
    ctx.beginPath(); ctx.moveTo(10, hy + 2); ctx.lineTo(18, hy - 22 * k); ctx.lineTo(66, hy - 22 * k); ctx.lineTo(74, hy + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = biome.capColor; ctx.fillRect(18, hy - 26 * k, 48, 5 * k);
  } else if (st === 'atoll') {
    ctx.fillStyle = biome.cliffBase; ctx.beginPath(); ctx.ellipse(46, hy + 1, 34, 7 * k, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = biome.capColor; ctx.beginPath(); ctx.ellipse(46, hy - 3 * k, 22, 7 * k, 0, Math.PI, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = biome.cliffShade; ctx.beginPath(); ctx.moveTo(0, hy + 2); ctx.lineTo(28, hy - 34 * k); ctx.lineTo(62, hy + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = biome.cliffBase; ctx.beginPath(); ctx.moveTo(26, hy + 2); ctx.lineTo(54, hy - 25 * k); ctx.lineTo(88, hy + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = biome.capColor; ctx.beginPath(); ctx.moveTo(19, hy - 21 * k); ctx.lineTo(28, hy - 34 * k); ctx.lineTo(37, hy - 20 * k); ctx.closePath(); ctx.fill();
  }

  const lx = w - 28, ly = hy + 2;
  ctx.fillStyle = biome.cliffShade;
  ctx.beginPath(); ctx.moveTo(lx - 20, ly); ctx.lineTo(lx - 7, ly - 10 * k); ctx.lineTo(lx + 16, ly - 8 * k); ctx.lineTo(lx + 26, ly); ctx.closePath(); ctx.fill();
  for (let b = 0; b < 4; b++) {
    ctx.fillStyle = b % 2 === 0 ? biome.lighthouseColor : '#f5efe2';
    ctx.fillRect(lx - 3.5, ly - (14 + b * 5.2) * k, 7, 5.4 * k);
  }
  ctx.fillStyle = biome.beaconColor; ctx.beginPath(); ctx.arc(lx, ly - 32 * k, 3 * k, 0, Math.PI * 2); ctx.fill();
}

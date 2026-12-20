import { activeTargetDistanceM, getActiveTarget } from '../engine/math.js';
import {
  clamp,
  faceNormal,
  foggedColor,
  hexToRgb,
  mixRgb,
  projectPoint,
  projectPoly,
  shadeRgb,
  sunVector,
} from './projection3d.js';

function drawWaveLine(ctx, vp, x, z, len, rx, rz, col) {
  const p0 = projectPoint(vp, x - rx * len, 0.08, z - rz * len, 2);
  const p1 = projectPoint(vp, x + rx * len, 0.08, z + rz * len, 2);
  if (!p0 || !p1) return;
  ctx.strokeStyle = col;
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();
}

export function renderOceanSurface(ctx, vp, session, fogRgb) {
  const { biome, rule, squall, aircraft } = session, night = rule?.nightFactor ?? 0;
  const chop = clamp(0.25 + (rule?.windBaseMps ?? 2) * 0.08 + (squall?.intensity ?? 0) * 0.75, 0.2, 1.2);
  const sv = sunVector(biome), foamRgb = mixRgb(hexToRgb(biome.waterFoam), [110, 130, 152], night * 0.72);
  const deepRgb = mixRgb(hexToRgb(biome.waterDeep), [10, 20, 32], night * 0.75);
  const sunRgb = mixRgb(hexToRgb(biome.sunColor), [195, 215, 245], night * 0.75), cell = 105;
  const gx0 = Math.floor(aircraft.x / cell) * cell, gz0 = Math.floor(aircraft.z / cell) * cell;
  const wa = (rule?.crosswindAngle ?? 0.8) + Math.PI * 0.5, rx = Math.cos(wa), rz = -Math.sin(wa), ph = (squall?.clock || 0) * 1.4;

  for (let ix = -11; ix <= 11; ix++) {
    for (let iz = -11; iz <= 11; iz++) {
      const wx = gx0 + ix * cell + Math.sin(iz * 1.9 + ix * 0.7) * 26, wz = gz0 + iz * cell + Math.cos(ix * 2.1 - iz * 0.5) * 26;
      const dx = wx - vp.pos[0], dz = wz - vp.pos[2], dist = Math.hypot(dx, dz);
      if (dist < 16 || dist > 1450 || (dx * vp.forward[0] + dz * vp.forward[2]) / dist < 0.2) continue;

      const glint = Math.pow(Math.max(0, (dx * sv[0] + dz * sv[2]) / dist), 8) * (1 - (squall?.intensity ?? 0) * 0.55);
      const len = 18 + dist * 0.024 * chop, drift = Math.sin(ph + ix * 0.8 + iz * 1.1) * 5, sw = clamp(420 / dist, 1.4, 5.5);
      if (glint > 0.06) {
        ctx.lineWidth = sw * 1.4;
        drawWaveLine(ctx, vp, wx + drift, wz, len * 1.5, rx, rz, foggedColor(sunRgb, fogRgb, dist, 1700, clamp(0.24 + glint * 0.58, 0, 0.78)));
      } else if (Math.abs(ix * 7 + iz * 13) % 2 === 0) {
        const isFoam = Math.abs(ix * 5 + iz * 11) % 3 === 0;
        ctx.lineWidth = isFoam ? sw * 0.75 : sw * 1.15;
        drawWaveLine(ctx, vp, wx + drift, wz, len, rx, rz, isFoam
          ? foggedColor(foamRgb, fogRgb, dist, 1450, clamp(0.14 + chop * 0.24, 0.12, 0.42))
          : foggedColor(deepRgb, fogRgb, dist, 1450, 0.22));
      }
    }
  }
}

function addFace(queue, vp, pts, baseRgb, sv, fogRgb, dist, rimRgb = null, shadeRgbCol = null) {
  const proj = projectPoly(vp, pts, 1.5);
  if (!proj) return;
  const n = faceNormal(pts[0], pts[1], pts[2]);
  const ndotl = clamp(n[0] * sv[0] + n[1] * sv[1] + n[2] * sv[2], -0.6, 1);
  let col = shadeRgb(baseRgb, 0.54 + Math.max(0, ndotl) * 0.64);
  if (rimRgb && ndotl > 0.28) col = mixRgb(col, rimRgb, (ndotl - 0.28) * 0.72);
  else if (shadeRgbCol && ndotl < 0.08) col = mixRgb(col, shadeRgbCol, clamp((0.08 - ndotl) * 0.78, 0, 0.58));
  const ink = dist < 1700 ? foggedColor([23, 37, 52], fogRgb, dist, 2200, 0.75) : null;
  queue.addPoly(proj.pts, proj.depth, foggedColor(col, fogRgb, dist, 2700, 1), ink, 1.25);
}

export function queueTerrainFeatures(queue, vp, session, fogRgb) {
  const { world, biome, rule } = session;
  const night = rule?.nightFactor ?? 0;
  const sv = sunVector(biome);
  const rockRgb = mixRgb(hexToRgb(biome.cliffBase), [24, 30, 40], night * 0.76);
  const shadeCol = mixRgb(hexToRgb(biome.cliffShade), [14, 18, 26], night * 0.78);
  const capRgb = mixRgb(hexToRgb(biome.capColor), [38, 48, 62], night * 0.78);
  const rimRgb = mixRgb(hexToRgb(biome.cliffRim), [60, 74, 96], night * 0.75);
  const foamRgb = mixRgb(hexToRgb(biome.waterFoam), [90, 108, 128], night * 0.72);
  const shlRgb = mixRgb(hexToRgb(biome.waterShallow), [18, 34, 48], night * 0.75);
  const st = biome.terrainStyle;

  for (let i = 0; i < world.terrainFeatures.length; i++) {
    const f = world.terrainFeatures[i], dist = Math.hypot(f.x - vp.pos[0], f.z - vp.pos[2]);
    if (dist > 2800 || (f.x - vp.pos[0]) * vp.forward[0] + (f.z - vp.pos[2]) * vp.forward[2] < -f.radius * 1.4) continue;

    const sides = f.sides || 6, isIce = f.kind === 'iceberg', flatTop = isIce || st === 'basalt' || st === 'atoll';
    const topRatio = isIce ? 0.76 : st === 'basalt' ? 0.56 : st === 'atoll' ? 0.62 : 0.42, shH = isIce ? f.height * 0.88 : f.height * 0.64;
    const base = [], top = [];
    for (let s = 0; s < sides; s++) {
      const a = f.rotation + (s / sides) * Math.PI * 2, jag = isIce ? 0.92 + ((s * 3 + i) % 3) * 0.08 : 0.82 + ((s * 5 + i) % 4) * 0.11;
      const r0 = f.radius * jag, r1 = r0 * topRatio;
      base.push([f.x + Math.cos(a) * r0, -0.5, f.z + Math.sin(a) * r0]);
      top.push([f.x + Math.cos(a) * r1, isIce ? f.height : shH, f.z + Math.sin(a) * r1]);
    }
    const scalePoly = (sc, y, dOff, col) => {
      const p = projectPoly(vp, base.map((pt) => [f.x + (pt[0] - f.x) * sc, y, f.z + (pt[2] - f.z) * sc]), 2);
      if (p) queue.addPoly(p.pts, p.depth + dOff, col);
    };
    if (dist < 1750) scalePoly(1.12, 0.09, 10, foggedColor(foamRgb, fogRgb, dist, 2200, 0.34));
    if (st === 'atoll' && dist < 1600) scalePoly(1.32, 0.05, 12, foggedColor(shlRgb, fogRgb, dist, 2400, 0.75));

    const sideRgb = isIce ? mixRgb(rockRgb, [155, 200, 224], 0.55) : rockRgb;
    for (let s = 0; s < sides; s++) addFace(queue, vp, [base[s], base[(s + 1) % sides], top[(s + 1) % sides], top[s]], sideRgb, sv, fogRgb, dist, rimRgb, shadeCol);
    if (flatTop) {
      const crown = projectPoly(vp, top, 1.5);
      if (crown) queue.addPoly(crown.pts, crown.depth - 1, foggedColor(capRgb, fogRgb, dist, 2600, 1));
    } else {
      const rOff = f.radius * 0.14, peak = [f.x + Math.cos(f.rotation) * rOff, f.height, f.z + Math.sin(f.rotation) * rOff];
      for (let s = 0; s < sides; s++) addFace(queue, vp, [top[s], top[(s + 1) % sides], peak], capRgb, sv, fogRgb, dist, rimRgb, shadeCol);
    }
  }
}

export function queueSeaArches(queue, vp, session, fogRgb) {
  const { world, biome, rule } = session;
  if (!world.arches?.length) return;
  const night = rule?.nightFactor ?? 0, sv = sunVector(biome);
  const stone = mixRgb(hexToRgb(biome.cliffBase), [24, 28, 36], night * 0.75);
  const cap = mixRgb(hexToRgb(biome.capColor), [36, 44, 54], night * 0.75);
  const rim = mixRgb(hexToRgb(biome.cliffRim), [55, 68, 88], night * 0.7);

  for (const ar of world.arches) {
    const dist = Math.hypot(ar.x - vp.pos[0], ar.z - vp.pos[2]);
    if (dist > 2600) continue;
    const rx = Math.cos(ar.heading), rz = -Math.sin(ar.heading), fx = Math.sin(ar.heading), fz = Math.cos(ar.heading);
    const hs = ar.span * 0.5, pr = ar.pillarRadius, h = ar.height;

    for (const side of [-1, 1]) {
      const px = ar.x + rx * side * hs, pz = ar.z + rz * side * hs;
      const b = [
        [px - rx * pr - fx * pr, -0.5, pz - rz * pr - fz * pr], [px + rx * pr - fx * pr, -0.5, pz + rz * pr - fz * pr],
        [px + rx * pr + fx * pr, -0.5, pz + rz * pr + fz * pr], [px - rx * pr + fx * pr, -0.5, pz - rz * pr + fz * pr],
      ];
      const t = b.map((p) => [p[0], h, p[2]]);
      for (let k = 0; k < 4; k++) addFace(queue, vp, [b[k], b[(k + 1) % 4], t[(k + 1) % 4], t[k]], stone, sv, fogRgb, dist, rim);
    }
    const lx = ar.x - rx * (hs + pr), lz = ar.z - rz * (hs + pr), rrx = ar.x + rx * (hs + pr), rrz = ar.z + rz * (hs + pr);
    addFace(queue, vp, [[lx - fx * pr, h - 13, lz - fz * pr], [rrx - fx * pr, h - 13, rrz - fz * pr], [rrx - fx * pr, h + 5, rrz - fz * pr], [lx - fx * pr, h + 5, lz - fz * pr]], stone, sv, fogRgb, dist, rim);
    addFace(queue, vp, [[lx + fx * pr, h + 5, lz + fz * pr], [rrx + fx * pr, h + 5, rrz + fz * pr], [rrx - fx * pr, h + 5, rrz - fz * pr], [lx - fx * pr, h + 5, lz - fz * pr]], cap, sv, fogRgb, dist);
  }
}

function fillCircle(ctx, x, y, r, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function quadPath(ctx, pts, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
}

export function queueLighthouses(queue, vp, session, fogRgb) {
  const { world, biome, rule, squall } = session, night = rule?.nightFactor ?? 0;
  const towerRgb = mixRgb(hexToRgb(biome.lighthouseColor), [64, 48, 48], night * 0.65);
  const whiteRgb = mixRgb([246, 240, 226], [105, 112, 122], night * 0.68);
  const beacon = biome.beaconColor || '#ffd166', beamAngle = (squall?.clock || 0) * 1.1;

  for (const lh of world.lighthouses) {
    const dist = Math.hypot(lh.x - vp.pos[0], lh.z - vp.pos[2]);
    if (dist > 2800) continue;
    const base = projectPoint(vp, lh.x, lh.baseHeight * 0.78, lh.z, 3);
    const top = projectPoint(vp, lh.x, lh.baseHeight * 0.78 + lh.towerHeight, lh.z, 3);
    if (!base || !top) continue;
    const col0 = foggedColor(towerRgb, fogRgb, dist, 2800, 1), col1 = foggedColor(whiteRgb, fogRgb, dist, 2800, 1);
    const wb = Math.max(4, 6.2 * base.s), wt = Math.max(2.5, 3.6 * top.s);

    queue.addCustom(base.z, (ctx) => {
      for (let b = 0; b < 5; b++) {
        const t0 = b / 5, t1 = (b + 1) / 5, y0 = base.y + (top.y - base.y) * t0, y1 = base.y + (top.y - base.y) * t1;
        const w0 = wb + (wt - wb) * t0, w1 = wb + (wt - wb) * t1;
        quadPath(ctx, [[base.x - w0, y0], [base.x + w0, y0], [top.x + w1, y1], [top.x - w1, y1]], b % 2 === 0 ? col0 : col1);
      }
      ctx.strokeStyle = '#172534'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(base.x - wb, base.y); ctx.lineTo(top.x - wt, top.y); ctx.lineTo(top.x + wt, top.y); ctx.lineTo(base.x + wb, base.y); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = '#1d262e';
      ctx.fillRect(top.x - wt * 1.45, top.y - 2, wt * 2.9, Math.max(2.5, wt * 0.45));
      const lampY = top.y - Math.max(3, wt * 0.85), rg = Math.max(7, wt * 3.8 * (1 + night * 0.8));
      const g = ctx.createRadialGradient(top.x, lampY, 1, top.x, lampY, rg);
      g.addColorStop(0, '#fff9de'); g.addColorStop(0.35, beacon); g.addColorStop(1, 'rgba(255,209,102,0)');
      fillCircle(ctx, top.x, lampY, rg, g);
      const sw = Math.cos(beamAngle + lh.phase);
      quadPath(ctx, [[top.x, lampY], [top.x + sw * 130 - 18, lampY - 14], [top.x + sw * 130 + 18, lampY + 12]],
        night > 0.4 ? 'rgba(255,224,130,0.24)' : 'rgba(255,232,165,0.14)');
    });
  }
}

export function queueHarborRunway(queue, vp, session, fogRgb) {
  const { world, aircraft, rule } = session;
  const rw = world.harborRunway;
  if (!rw || Math.hypot(rw.x - vp.pos[0], rw.z - vp.pos[2]) > 3200) return;

  const night = rule?.nightFactor ?? 0;
  const fx = Math.sin(rw.heading), fz = Math.cos(rw.heading);
  const rx = Math.cos(rw.heading), rz = -Math.sin(rw.heading);
  const hw = rw.width * 0.46;

  const lane = projectPoly(vp, [
    [rw.thresholdX - rx * hw, 0.12, rw.thresholdZ - rz * hw], [rw.thresholdX + rx * hw, 0.12, rw.thresholdZ + rz * hw],
    [rw.thresholdX + fx * rw.length + rx * hw, 0.12, rw.thresholdZ + fz * rw.length + rz * hw],
    [rw.thresholdX + fx * rw.length - rx * hw, 0.12, rw.thresholdZ + fz * rw.length - rz * hw],
  ], 3);
  if (lane) queue.addPoly(lane.pts, lane.depth + 20, 'rgba(235,248,250,0.11)', 'rgba(245,250,252,0.25)', 1.2);

  for (const off of [-18, -8, 8, 18]) {
    const bx = rw.thresholdX + rx * off, bz = rw.thresholdZ + rz * off;
    const bar = projectPoly(vp, [[bx - rx * 2.2, 0.18, bz - rz * 2.2], [bx + rx * 2.2, 0.18, bz + rz * 2.2], [bx + fx * 16 + rx * 2.2, 0.18, bz + fz * 16 + rz * 2.2], [bx + fx * 16 - rx * 2.2, 0.18, bz + fz * 16 - rz * 2.2]], 2);
    if (bar) queue.addPoly(bar.pts, bar.depth, 'rgba(248,250,252,0.72)');
  }

  const dx = rw.thresholdX + fx * (rw.length + 28), dz = rw.thresholdZ + fz * (rw.length + 28);
  const dock = projectPoly(vp, [[dx - rx * 28, 1.4, dz - rz * 28], [dx + rx * 28, 1.4, dz + rz * 28], [dx + fx * 22 + rx * 28, 1.4, dz + fz * 22 + rz * 28], [dx + fx * 22 - rx * 28, 1.4, dz + fz * 22 - rz * 28]], 3);
  if (dock) queue.addPoly(dock.pts, dock.depth, '#78573c', '#3c2a1c', 1.2);

  for (const b of rw.buoys) {
    const d = Math.hypot(b.x - vp.pos[0], b.z - vp.pos[2]);
    if (d > 2600) continue;
    const p = projectPoint(vp, b.x, 0.8, b.z, 2);
    if (!p) continue;
    const r = clamp(2.1 * p.s, 2.2, 11), col = foggedColor(hexToRgb(b.side < 0 ? '#e04f3e' : '#35b878'), fogRgb, d, 2600, 1);
    const lamp = b.side < 0 ? '#ff7c6b' : '#7cf2a8';
    queue.addCustom(p.z, (ctx) => {
      ctx.fillStyle = '#222d36'; ctx.fillRect(p.x - r * 0.9, p.y, r * 1.8, Math.max(2, r * 0.5));
      quadPath(ctx, [[p.x - r * 0.65, p.y], [p.x + r * 0.65, p.y], [p.x, p.y - r * 1.6]], col);
      if (b.isGate || night > 0.3 || d < 950) {
        fillCircle(ctx, p.x, p.y - r * 1.65, Math.max(2.6, r * 0.72), b.side < 0 ? 'rgba(255,124,107,0.36)' : 'rgba(124,242,168,0.36)');
        fillCircle(ctx, p.x, p.y - r * 1.65, Math.max(1.8, r * 0.42), lamp);
      }
    });
  }

  const dThr = Math.max(18, Math.hypot(aircraft.x - rw.thresholdX, aircraft.z - rw.thresholdZ));
  const deltaDeg = ((Math.atan2(Math.max(0.5, aircraft.y - 1.5), dThr) - 0.12) * 180) / Math.PI;
  const greenCount = deltaDeg > 2.4 ? 4 : deltaDeg > 0.9 ? 3 : deltaDeg > -0.9 ? 2 : deltaDeg > -2.4 ? 1 : 0;

  for (let i = 0; i < 4; i++) {
    const pt = projectPoint(vp, rw.papiX - rx * (i * 7.2), 1.6, rw.papiZ - rz * (i * 7.2), 2);
    if (!pt) continue;
    const ok = i < greenCount, rad = clamp(2.8 * pt.s, 4.4, 9.5);
    queue.addCustom(pt.z - 2, (ctx) => {
      fillCircle(ctx, pt.x, pt.y, rad * 1.48, '#141b21');
      fillCircle(ctx, pt.x, pt.y, rad * 2.2, ok ? 'rgba(99,245,155,0.44)' : 'rgba(255,184,56,0.46)');
      fillCircle(ctx, pt.x, pt.y, rad, ok ? '#63f59b' : '#ffb838');
    });
  }
}

export function queueRescueRafts(queue, vp, session) {
  const { world, squall } = session, clock = squall?.clock || 0;
  for (const raft of world.rescueRafts) {
    if (Math.hypot(raft.x - vp.pos[0], raft.z - vp.pos[2]) > 1800) continue;
    const pts = [];
    for (let s = 0; s < 8; s++) { const a = (s / 8) * Math.PI * 2; pts.push([raft.x + Math.cos(a) * 5.4, 0.35, raft.z + Math.sin(a) * 5.4]); }
    const proj = projectPoly(vp, pts, 2);
    if (proj) queue.addPoly(proj.pts, proj.depth, raft.hoisted ? '#49b675' : '#ff6b2b', '#2c1910', 1.6);
    if (raft.hoisted) continue;
    const basePt = projectPoint(vp, raft.x, 1.0, raft.z, 2), topPt = projectPoint(vp, raft.x - 6, 36, raft.z - 4, 2);
    if (!basePt || !topPt) continue;

    queue.addCustom(basePt.z - 1, (ctx) => {
      for (let p = 0; p < 7; p++) {
        const t = p / 6;
        fillCircle(ctx, basePt.x + (topPt.x - basePt.x) * t + Math.sin(clock * 2.4 + p) * (3 + t * 7),
          basePt.y + (topPt.y - basePt.y) * t, clamp((2.6 + t * 6.5) * basePt.s, 4, 24),
          `rgba(255,${Math.round(138 + t * 35)},56,${(0.56 * (1 - t * 0.65)).toFixed(2)})`);
      }
      const rg = Math.max(10, basePt.s * 5.5), g = ctx.createRadialGradient(basePt.x, basePt.y, 1, basePt.x, basePt.y, rg);
      g.addColorStop(0, '#fff7cf'); g.addColorStop(0.35, '#ff7b29'); g.addColorStop(1, 'rgba(255,107,43,0)');
      fillCircle(ctx, basePt.x, basePt.y, rg, g);
    });
  }
}

function drawDistPill(ctx, x, y, text, border) {
  ctx.font = '700 11px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(20,35,46,0.78)';
  ctx.fillRect(x - 28, y - 10, 56, 16);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 28, y - 10, 56, 16);
  ctx.fillStyle = '#fff0c7';
  ctx.fillText(text, x, y + 2);
}

export function queueTargetRings(queue, vp, session) {
  const { world } = session, activeWp = getActiveTarget(session), activeDistM = Math.round(activeTargetDistanceM(session));
  for (const wp of world.waypoints) {
    if (wp.cleared || wp.type === 'landing') continue;
    const isActive = activeWp && wp.index === activeWp.index && session.tacticalMode !== 'divert';
    if (Math.hypot(wp.x - vp.pos[0], wp.z - vp.pos[2]) > 2600) continue;

    if (wp.type === 'rescue') {
      if (isActive) {
        const tag = projectPoint(vp, wp.x, 42, wp.z, 3);
        if (tag) queue.addCustom(tag.z - 2, (ctx) => drawDistPill(ctx, tag.x, tag.y, `${activeDistM}M`, '#ff8a3d'));
      }
      continue;
    }

    const rx = Math.cos(wp.heading), rz = -Math.sin(wp.heading), segs = 20, rOut = wp.radius * 0.62, rIn = rOut * 0.84;
    const center = projectPoint(vp, wp.x, wp.y, wp.z, 3);
    if (!center) continue;
    const outer = [], inner = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const po = projectPoint(vp, wp.x + rx * ca * rOut, wp.y + sa * rOut, wp.z + rz * ca * rOut, 2);
      const pi = projectPoint(vp, wp.x + rx * ca * rIn, wp.y + sa * rIn, wp.z + rz * ca * rIn, 2);
      if (!po || !pi) { outer.length = 0; break; }
      outer.push(po); inner.push(pi);
    }
    if (outer.length !== segs) continue;

    queue.addCustom(center.z, (ctx) => {
      ctx.strokeStyle = isActive ? 'rgba(255,209,102,0.36)' : 'rgba(232,168,56,0.18)';
      ctx.lineWidth = Math.max(4, (outer[0].s || 1) * 4.5);
      ctx.beginPath(); ctx.moveTo(outer[0].x, outer[0].y);
      for (let s = 1; s < segs; s++) ctx.lineTo(outer[s].x, outer[s].y);
      ctx.closePath(); ctx.stroke();

      for (let s = 0; s < segs; s++) {
        const n = (s + 1) % segs;
        quadPath(ctx, [[outer[s].x, outer[s].y], [outer[n].x, outer[n].y], [inner[n].x, inner[n].y], [inner[s].x, inner[s].y]],
          s % 2 === 0 ? (isActive ? '#ffd166' : '#d49b3b') : (isActive ? '#f29f29' : '#b57b24'));
      }
      if (isActive) drawDistPill(ctx, center.x, Math.max(...outer.map((p) => p.y)) + 16, `${activeDistM}M`, '#ffd166');
    });
  }
}

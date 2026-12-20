import { clamp, foggedColor, hexToRgb, mixHex, mixRgb, projectPoint, projectPoly, rgbCss, sunVector } from './projection3d.js';

export function renderSkyAndHorizon(ctx, vp, session) {
  const { biome, rule, squall } = session;
  const night = rule?.nightFactor ?? 0;
  const storm = squall?.intensity ?? 0;
  const flash = squall?.lightningFlash ?? 0;

  const hPt = projectPoint(vp, vp.pos[0] + vp.forward[0] * 1000, vp.pos[1], vp.pos[2] + vp.forward[2] * 1000, 1);
  const rollAngle = Math.atan2(vp.right[1], Math.hypot(vp.right[0], vp.right[2]));
  const horizY = hPt ? hPt.y : vp.cy + Math.tan(-session.camera.pitch) * vp.focal;

  ctx.save();
  ctx.translate(vp.cx, horizY);
  ctx.rotate(-rollAngle);

  // Keep sky colors as [r,g,b] arrays so gradient stops are always valid CSS rgb()
  const midPreset = biome.id === 'basalt-archipelago'
    ? [154, 111, 117]
    : biome.id === 'glacier-channel'
      ? [111, 150, 182]
      : biome.id === 'fjord-sound'
        ? [131, 184, 223]
        : mixRgb(hexToRgb(biome.skyTop), hexToRgb(biome.skyHorizon), 0.56);

  let topRgb = mixRgb(hexToRgb(biome.skyTop), [13, 25, 43], night * 0.85);
  let midRgb = mixRgb(midPreset, [26, 40, 62], night * 0.83);
  let horRgb = mixRgb(hexToRgb(biome.skyHorizon), [39, 58, 82], night * 0.82);

  const skyStorm = clamp((storm - 0.35) * 0.72, 0, 0.52);
  if (skyStorm > 0.01) {
    topRgb = mixRgb(topRgb, [36, 56, 76], skyStorm);
    midRgb = mixRgb(midRgb, [66, 88, 108], skyStorm);
    horRgb = mixRgb(horRgb, [104, 124, 142], skyStorm * 0.85);
  }
  if (flash > 0.05) {
    const fl = clamp(flash * 0.42, 0, 0.48);
    topRgb = mixRgb(topRgb, [220, 233, 247], fl);
    midRgb = mixRgb(midRgb, [232, 242, 252], fl);
    horRgb = mixRgb(horRgb, [238, 245, 255], fl * 0.8);
  }

  const topCol = rgbCss(topRgb[0], topRgb[1], topRgb[2]), midCol = rgbCss(midRgb[0], midRgb[1], midRgb[2]), horCol = rgbCss(horRgb[0], horRgb[1], horRgb[2]);
  const skyG = ctx.createLinearGradient(0, -vp.h * 0.95, 0, 12);
  skyG.addColorStop(0, topCol); skyG.addColorStop(0.55, midCol); skyG.addColorStop(1, horCol);
  ctx.fillStyle = skyG; ctx.fillRect(-vp.w * 1.4, -vp.h * 1.6, vp.w * 2.8, vp.h * 1.65 + 30);

  if (night > 0.4) {
    ctx.fillStyle = `rgba(240,246,255,${(night - 0.35) * 0.85})`;
    for (let i = 0; i < 40; i++) {
      const s = i % 4 === 0 ? 2 : 1.3;
      ctx.fillRect(((i * 293 + 71) % 1600) - 800, -40 - ((i * 157 + 29) % 360), s, s);
    }
  }

  const seaTopRgb = mixRgb(hexToRgb(biome.waterShallow), [13, 27, 41], night * 0.82);
  const seaBotRgb = mixRgb(hexToRgb(biome.waterDeep), [7, 16, 25], night * 0.85);
  const seaHorRgb = mixRgb(seaTopRgb, horRgb, biome.id === 'basalt-archipelago' ? 0.52 : 0.34);
  const seaG = ctx.createLinearGradient(0, -2, 0, vp.h * 1.05);
  seaG.addColorStop(0, rgbCss(seaHorRgb[0], seaHorRgb[1], seaHorRgb[2]));
  seaG.addColorStop(0.18, rgbCss(seaTopRgb[0], seaTopRgb[1], seaTopRgb[2]));
  seaG.addColorStop(1, rgbCss(seaBotRgb[0], seaBotRgb[1], seaBotRgb[2]));
  ctx.fillStyle = seaG; ctx.fillRect(-vp.w * 1.4, -2, vp.w * 2.8, vp.h * 1.5);

  const hazeG = ctx.createLinearGradient(0, -24, 0, 18);
  hazeG.addColorStop(0, rgbCss(horRgb[0], horRgb[1], horRgb[2], 0));
  hazeG.addColorStop(0.55, rgbCss(horRgb[0], horRgb[1], horRgb[2], 0.42));
  hazeG.addColorStop(1, rgbCss(horRgb[0], horRgb[1], horRgb[2], 0));
  ctx.fillStyle = hazeG; ctx.fillRect(-vp.w * 1.4, -24, vp.w * 2.8, 42);
  ctx.restore();

  const sv = sunVector(biome);
  const sunPt = projectPoint(vp, vp.pos[0] + sv[0] * 1800, vp.pos[1] + sv[1] * 1800, vp.pos[2] + sv[2] * 1800, 10);
  if (sunPt && sunPt.x > -240 && sunPt.x < vp.w + 240 && sunPt.y > -200 && sunPt.y < vp.h + 80) {
    const vis = clamp(1 - storm * 0.72, 0.2, 1);
    const r = night > 0.5 ? 78 : 135;
    const g = ctx.createRadialGradient(sunPt.x, sunPt.y, 4, sunPt.x, sunPt.y, r);
    const sc = night > 0.5 ? [192, 214, 242] : hexToRgb(biome.sunColor);
    g.addColorStop(0, rgbCss(255, 252, 238, 0.96 * vis));
    g.addColorStop(0.22, rgbCss(sc[0], sc[1], sc[2], (night > 0.5 ? 0.42 : 0.58) * vis));
    g.addColorStop(1, rgbCss(sc[0], sc[1], sc[2], 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sunPt.x, sunPt.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function queueClouds(queue, vp, session, fogRgb) {
  const { world, biome, rule, squall } = session;
  const night = rule?.nightFactor ?? 0;
  const storm = squall?.intensity ?? 0;
  const litBase = mixRgb(hexToRgb(biome.cloudColor), [44, 58, 76], night * 0.76 + storm * 0.35);
  const shdBase = mixRgb(hexToRgb(biome.cloudShade), [22, 30, 44], night * 0.8 + storm * 0.42);

  for (let i = 0; i < world.clouds.length; i++) {
    const cl = world.clouds[i];
    const p = projectPoint(vp, cl.x, cl.y, cl.z, 25);
    if (!p || p.z > 2800 || p.x < -220 || p.x > vp.w + 220) continue;
    const sx = cl.rx * p.s;
    const sy = cl.ry * p.s;
    const lit = foggedColor(litBase, fogRgb, p.z, 2800, 0.9);
    const shd = foggedColor(shdBase, fogRgb, p.z, 2800, 0.86);
    queue.addCustom(p.z, (ctx) => {
      ctx.fillStyle = shd;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + sy * 0.25, sx * 0.95, sy * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.ellipse(p.x - sx * 0.34, p.y, sx * 0.46, sy * 0.62, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x + sx * 0.04, p.y - sy * 0.22, sx * 0.54, sy * 0.78, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x + sx * 0.38, p.y + sy * 0.04, sx * 0.42, sy * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

export function queueSquallWall(queue, vp, session) {
  const { squall, aircraft } = session;
  if (!squall?.active || squall.distanceM > 3000) return;
  const tx = -squall.nz;
  const tz = squall.nx;
  const alongAc = (aircraft.x - squall.planeX) * tx + (aircraft.z - squall.planeZ) * tz;
  const bx = squall.planeX + tx * alongAc;
  const bz = squall.planeZ + tz * alongAc;
  const flash = squall.lightningFlash ?? 0;

  for (let i = 0; i < 11; i++) {
    const u0 = (i / 11 - 0.22) * 1800;
    const u1 = ((i + 1) / 11 - 0.22) * 1800;
    const x0 = bx + tx * u0, z0 = bz + tz * u0;
    const x1 = bx + tx * u1, z1 = bz + tz * u1;
    // Dark choppy storm-shadowed water band directly underneath squall edge
    const wakePoly = projectPoly(vp, [
      [x0, 0.12, z0], [x1, 0.12, z1],
      [x1 - squall.nx * 140, 0.12, z1 - squall.nz * 140],
      [x0 - squall.nx * 140, 0.12, z0 - squall.nz * 140],
    ], 4);
    if (wakePoly) queue.addPoly(wakePoly.pts, wakePoly.depth + 6, 'rgba(18,34,50,0.68)', 'rgba(218,236,248,0.22)', 1);

    const poly = projectPoly(vp, [
      [x0, 0, z0], [x1, 0, z1],
      [x1 - squall.nx * 105, 460, z1 - squall.nz * 105],
      [x0 - squall.nx * 105, 460, z0 - squall.nz * 105],
    ], 4);
    if (!poly) continue;
    queue.addCustom(poly.depth, (ctx) => {
      const p = poly.pts;
      let minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9;
      for (const pt of p) {
        if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1]; if (pt[1] > maxY) maxY = pt[1];
      }
      const a = i === 0 ? 0.36 : i === 1 ? 0.68 : 0.92;
      const g = ctx.createLinearGradient(0, minY, 0, maxY);
      g.addColorStop(0, rgbCss(24, 38, 58, a));
      g.addColorStop(0.38, rgbCss(38, 58, 84, a * 0.92));
      g.addColorStop(0.84, rgbCss(58, 84, 112, a * 0.62));
      g.addColorStop(1, rgbCss(148, 178, 200, a * 0.24));
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(p[0][0] - 2, p[0][1]);
      for (let k = 1; k < p.length; k++) ctx.lineTo(p[k][0] + (k < 3 ? 2 : 0), p[k][1]);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = `rgba(208,228,244,${(0.28 * a).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      const step = Math.max(10, (maxX - minX) / 7);
      const drift = ((squall.clock || 0) * 150) % step;
      ctx.beginPath();
      for (let rx = minX - 20 + drift; rx < maxX + 80; rx += step) {
        ctx.moveTo(rx, minY + (maxY - minY) * 0.22);
        ctx.lineTo(rx - 68, maxY);
      }
      ctx.stroke();
      if (i === 3 || i === 5) {
        const lx = (minX + maxX) * 0.52, ly0 = minY + (maxY - minY) * 0.28, ly1 = minY + (maxY - minY) * 0.86;
        ctx.strokeStyle = 'rgba(255,235,172,0.9)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(lx, ly0);
        ctx.lineTo(lx - 11, ly0 + (ly1 - ly0) * 0.34);
        ctx.lineTo(lx + 7, ly0 + (ly1 - ly0) * 0.56);
        ctx.lineTo(lx - 13, ly1);
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    });
  }
}

export function renderScreenWeatherFX(ctx, vp, session) {
  const { squall, rule, damage } = session;
  const rain = squall?.rainDensity ?? 0;
  if (rain > 0.14) {
    const n = Math.round(rain * 85);
    const t = (squall.clock || 0) * 900;
    ctx.strokeStyle = `rgba(210,230,245,${clamp(rain * 0.36, 0.08, 0.38)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const rx = ((i * 173 + t * 0.35) % (vp.w + 160)) - 80;
      const ry = ((i * 97 + t) % (vp.h + 120)) - 60;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 18 - rain * 16, ry + 32 + rain * 22);
    }
    ctx.stroke();
  }
  if ((rule?.nightFactor ?? 0) > 0.5) {
    const g = ctx.createRadialGradient(vp.cx, vp.h * 0.62, 10, vp.cx, vp.h * 0.62, 240);
    g.addColorStop(0, 'rgba(255,242,200,0.14)');
    g.addColorStop(1, 'rgba(255,242,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vp.w, vp.h);
  }
  if ((damage?.impactFlash ?? 0) > 0.04) {
    ctx.fillStyle = `rgba(212,54,42,${clamp(damage.impactFlash * 0.22, 0, 0.25)})`;
    ctx.fillRect(0, 0, vp.w, vp.h);
  }
}

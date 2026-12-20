import { clamp, faceNormal, hexToRgb, mixRgb, projectPoint, projectPoly, rgbCss, shadeRgb, sunVector } from './projection3d.js';

export function makeAircraftFrame(ac) {
  const cp = Math.cos(ac.pitch), sp = Math.sin(ac.pitch), sh = Math.sin(ac.heading), ch = Math.cos(ac.heading), cr = Math.cos(ac.roll), sr = Math.sin(ac.roll);
  const forward = [sh * cp, sp, ch * cp], r0 = [ch, 0, -sh], u0 = [-sh * sp, cp, -ch * sp];
  return {
    origin: [ac.x, ac.y, ac.z], forward,
    right: [r0[0] * cr - u0[0] * sr, r0[1] * cr - u0[1] * sr, r0[2] * cr - u0[2] * sr],
    up: [u0[0] * cr + r0[0] * sr, u0[1] * cr + r0[1] * sr, u0[2] * cr + r0[2] * sr],
  };
}
const toW = (f, lx, ly, lz) => [
  f.origin[0] + f.right[0] * lx + f.up[0] * ly + f.forward[0] * lz,
  f.origin[1] + f.right[1] * lx + f.up[1] * ly + f.forward[1] * lz,
  f.origin[2] + f.right[2] * lx + f.up[2] * ly + f.forward[2] * lz,
];

function qPart(queue, vp, f, localPts, baseRgb, sv, alpha = 1, stroke = '#101b28') {
  const wPts = localPts.map((p) => toW(f, p[0], p[1], p[2])), proj = projectPoly(vp, wPts, 0.5);
  if (!proj) return;
  const n = faceNormal(wPts[0], wPts[1], wPts[2]), ndotl = clamp(n[0] * sv[0] + n[1] * sv[1] + n[2] * sv[2], -0.45, 1);
  const c = shadeRgb(baseRgb, 0.62 + Math.max(0, ndotl) * 0.48);
  queue.addPoly(proj.pts, proj.depth, rgbCss(c[0], c[1], c[2], alpha), stroke, 1.55);
}

export function queueWaterShadowAndWake(queue, vp, session) {
  const ac = session.aircraft, af = session.airframe, altM = Math.max(0.5, ac.y);
  const fx = Math.sin(ac.heading), fz = Math.cos(ac.heading), rx = Math.cos(ac.heading), rz = -Math.sin(ac.heading);

  if (altM < 95) {
    const sp = 1 + altM * 0.016, span = (af.wingspan || 22) * 0.56 * sp, len = (af.hullLen || 15) * 0.58 * sp, sx = ac.x + 2.4, sz = ac.z + 2;
    const sh = projectPoly(vp, [[sx + fx * len, 0.16, sz + fz * len], [sx + fx * 1.2 + rx * span, 0.16, sz + fz * 1.2 + rz * span], [sx - fx * 1.6 + rx * span * 0.88, 0.16, sz - fz * 1.6 + rz * span * 0.88], [sx - fx * len * 1.12, 0.16, sz - fz * len * 1.12], [sx - fx * 1.6 - rx * span * 0.88, 0.16, sz - fz * 1.6 - rz * span * 0.88], [sx + fx * 1.2 - rx * span, 0.16, sz + fz * 1.2 - rz * span]], 1);
    if (sh) queue.addPoly(sh.pts, sh.depth + 4, `rgba(7,16,24,${clamp(0.48 * (1 - altM / 95), 0.08, 0.48).toFixed(2)})`);
  }
  const spray = Math.max(ac.sprayIntensity || 0, (session.damage?.splashTimer || 0) * 0.9);
  if (spray > 0.08 && altM < 44) {
    const t = session.squall?.clock || 0;
    for (const side of [-1, -0.45, 0, 0.45, 1]) {
      const pts = [], wLen = (side === 0 ? 44 : 34) * clamp(spray, 0.35, 1.25);
      for (let k = 0; k < 7; k++) {
        const u = k / 6, back = 2 + u * wLen, lat = side * (3.6 + u * 3.8) + Math.sin(t * 9 + k + side) * 0.35;
        const pt = projectPoint(vp, ac.x - fx * back + rx * lat, 0.22 + u * 0.55, ac.z - fz * back + rz * lat, 1);
        if (pt) pts.push(pt);
      }
      if (pts.length >= 2) queue.addCustom(pts[0].z + 2, (ctx) => {
        ctx.lineCap = 'round';
        for (let k = 0; k < pts.length - 1; k++) {
          ctx.strokeStyle = `rgba(242,251,255,${clamp((1 - k / pts.length) * spray * (Math.abs(side) < 0.6 ? 0.6 : 0.42), 0.06, 0.72).toFixed(2)})`;
          ctx.lineWidth = Math.max(2, (pts[k].s || 1) * (1.35 + k * 0.52));
          ctx.beginPath(); ctx.moveTo(pts[k].x, pts[k].y); ctx.lineTo(pts[k + 1].x, pts[k + 1].y); ctx.stroke();
        }
      });
    }
  }
}

function drawPropBlur(ctx, cx, cy, r, angle, sv, hx, hy) {
  ctx.fillStyle = 'rgba(218,228,236,0.22)'; ctx.strokeStyle = 'rgba(245,248,252,0.40)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (let b = 0; b < 3; b++) {
    const a = angle + (b * Math.PI * 2) / 3;
    ctx.strokeStyle = b === 0 ? 'rgba(255,244,205,0.5)' : 'rgba(32,38,44,0.42)';
    ctx.lineWidth = Math.max(1.5, r * 0.15);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94); ctx.stroke();
  }
  if (hx !== undefined) {
    ctx.fillStyle = sv[1] > 0.2 ? '#d8a648' : '#7b6232';
    ctx.beginPath(); ctx.arc(hx, hy, Math.max(2, r * 0.22), 0, Math.PI * 2); ctx.fill();
  }
}

function drawVortex(queue, vp, f, xT, yT, ac) {
  if (Math.abs(ac.roll) <= 0.1 && !ac.inGroundEffect) return;
  const pts = [];
  for (let k = 0; k < 5; k++) {
    const pt = projectPoint(vp, ...toW(f, xT, yT + Math.sin(k * 0.8 + ac.propAngle) * 0.18, -0.55 - k * 2.8), 0.5);
    if (pt) pts.push(pt);
  }
  if (pts.length < 2) return;
  queue.addCustom(pts[0].z + 0.4, (ctx) => {
    ctx.lineCap = 'round';
    for (let k = 0; k < pts.length - 1; k++) {
      ctx.strokeStyle = `rgba(226,246,255,${(0.46 * (1 - k / pts.length)).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.2, (pts[k].s || 1) * (0.45 - k * 0.07));
      ctx.beginPath(); ctx.moveTo(pts[k].x, pts[k].y); ctx.lineTo(pts[k + 1].x, pts[k + 1].y); ctx.stroke();
    }
  });
}

export function queueChaseAircraft(queue, vp, session) {
  const ac = session.aircraft, af = session.airframe, night = session.rule?.nightFactor ?? 0;
  const sv = sunVector(session.biome), f = makeAircraftFrame(ac);
  const sW = (af.wingspan || 22) / 22, sL = (af.hullLen || 15) / 15;
  const hullCol = mixRgb(hexToRgb(af.hullColor), [46, 56, 68], night * 0.55);
  const deckCol = mixRgb(hexToRgb(af.deckColor), [95, 108, 122], night * 0.62);
  const accCol = mixRgb(hexToRgb(af.accentColor), [150, 125, 70], night * 0.45);
  const keelCol = [24, 42, 62], strutCol = hexToRgb(af.strutColor || '#2c353d');

  const nose = [0, 0.25 * sL, 6.6 * sL], stepZ = 0.6 * sL, stern = [0, 0.78 * sL, -7.2 * sL];
  const fL = [-1.28, -0.62, stepZ], fR = [1.28, -0.62, stepZ], mL = [-1.12, 0.68, 2.4 * sL], mR = [1.12, 0.68, 2.4 * sL], tL = [-0.48, 0.96, -6.2 * sL], tR = [0.48, 0.96, -6.2 * sL];
  for (const tri of [[nose, fL, [0, -1.25, stepZ]], [nose, [0, -1.25, stepZ], fR], [fL, stern, [0, -0.92, stepZ]], [[0, -0.92, stepZ], stern, fR]]) qPart(queue, vp, f, tri, keelCol, sv);
  for (const quad of [[nose, mL, fL], [nose, fR, mR], [fL, mL, tL, stern], [fR, stern, tR, mR]]) qPart(queue, vp, f, quad, hullCol, sv);
  qPart(queue, vp, f, [nose, mR, mL], deckCol, sv);
  qPart(queue, vp, f, [mL, mR, tR, tL], deckCol, sv);
  qPart(queue, vp, f, [[-0.45, 0.71, 2.4 * sL], [0.45, 0.71, 2.4 * sL], [0.28, 0.99, -6.0 * sL], [-0.28, 0.99, -6.0 * sL]], accCol, sv);
  qPart(queue, vp, f, [[-0.78, 0.68, 3.8 * sL], [0.78, 0.68, 3.8 * sL], [0.64, 1.52, 2.2 * sL], [-0.64, 1.52, 2.2 * sL]], [94, 174, 194], sv, 0.94, '#1d2b36');
  qPart(queue, vp, f, [[-0.64, 1.52, 2.2 * sL], [0.64, 1.52, 2.2 * sL], [0.54, 1.24, 0.2 * sL], [-0.54, 1.24, 0.2 * sL]], deckCol, sv);
  qPart(queue, vp, f, [[-0.58, 1.15, 1.5], [0.58, 1.15, 1.5], [0.52, 1.72, 1.5], [-0.52, 1.72, 1.5]], hullCol, sv);

  const elev = (ac.elevator || 0) * 0.28, rud = (ac.rudder || 0) * 0.45;
  qPart(queue, vp, f, [[-3.8 * sW, 1.16, -5.6 * sL], [3.8 * sW, 1.16, -5.6 * sL], [3.3 * sW, 1.16 + elev, -7.0 * sL], [-3.3 * sW, 1.16 + elev, -7.0 * sL]], deckCol, sv, 1, '#263038');
  qPart(queue, vp, f, [[0, 0.94, -4.2 * sL], [0, 3.85, -5.8 * sL], [rud, 3.6, -7.2 * sL], [rud * 0.7, 0.85, -7.1 * sL]], hullCol, sv, 1, '#1d252c');
  qPart(queue, vp, f, [[rud * 0.2, 2.6, -5.2 * sL], [rud * 0.5, 3.45, -6.1 * sL], [rud * 0.9, 3.3, -7.0 * sL], [rud * 0.6, 2.45, -6.8 * sL]], accCol, sv);

  const hs = 10.8 * sW, dih = (af.wingDihedral || 0.06) * hs * 1.45, wY = 1.76, fDrop = (ac.flaps || 0) * 0.012;
  for (const side of [-1, 1]) {
    const xIn = side * 0.55, xM = side * hs * 0.68, xT = side * hs, yM = wY + dih * 0.68, yT = wY + dih, ail = side * (ac.aileron || 0) * 0.22;
    qPart(queue, vp, f, [[xIn, wY, 2.05], [xM, yM, 1.65], [xM, yM - fDrop, -1.05], [xIn, wY - fDrop, -1.18]], deckCol, sv, 1, '#2c353d');
    qPart(queue, vp, f, [[xM, yM, 1.65], [xT, yT, 1.12], [xT, yT + ail, -0.58], [xM, yM, -1.05]], hullCol, sv, 1, '#242c33');
    qPart(queue, vp, f, [[side, 0.15, 0.7], [side * hs * 0.44, wY + dih * 0.42 - 0.15, 0.6], [side * hs * 0.44, wY + dih * 0.42 - 0.15, 0.25], [side, 0.15, 0.35]], strutCol, sv);
    const fxP = side * hs * 0.62, fyW = wY + dih * 0.62;
    qPart(queue, vp, f, [[fxP - 0.14, fyW, 0.6], [fxP + 0.14, fyW, 0.6], [fxP + 0.14, -0.05, 0.4], [fxP - 0.14, -0.05, 0.4]], strutCol, sv);
    qPart(queue, vp, f, [[fxP, -0.2, 2], [fxP + 0.48, -0.15, 0.3], [fxP, -0.2, -1.6], [fxP - 0.48, -0.15, 0.3]], hullCol, sv, 1, '#1d242a');
    const ex = side * 3.05 * sW, ey = wY + dih * 0.24;
    qPart(queue, vp, f, [[ex - 0.66, ey + 0.5, 3], [ex + 0.66, ey + 0.5, 3], [ex + 0.54, ey + 0.4, 0.1], [ex - 0.54, ey + 0.4, 0.1]], deckCol, sv, 1, '#263038');
    qPart(queue, vp, f, [[ex - 0.66, ey - 0.52, 3], [ex + 0.66, ey - 0.52, 3], [ex + 0.66, ey + 0.5, 3], [ex - 0.66, ey + 0.5, 3]], [30, 38, 46], sv);
    const pc = projectPoint(vp, ...toW(f, ex, ey, 3.18), 0.5), ph = projectPoint(vp, ...toW(f, ex, ey, 3.48), 0.5);
    if (pc) queue.addCustom(pc.z - 0.1, (ctx) => drawPropBlur(ctx, pc.x, pc.y, 1.56 * sW * pc.s, ac.propAngle + side * 0.8, sv, ph?.x, ph?.y));
    const nav = projectPoint(vp, ...toW(f, xT, yT + 0.12, 0.4), 0.5);
    if (nav) queue.addCustom(nav.z - 0.2, (ctx) => { ctx.fillStyle = side < 0 ? '#ff4d42' : '#4ef28c'; ctx.beginPath(); ctx.arc(nav.x, nav.y, clamp(1.1 * nav.s, 2.2, 5), 0, Math.PI * 2); ctx.fill(); });
    drawVortex(queue, vp, f, xT, yT, ac);
  }
  const tailPt = projectPoint(vp, ...toW(f, 0, 3.65, -6.2 * sL), 0.5);
  if (tailPt) queue.addCustom(tailPt.z - 0.2, (ctx) => { ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(tailPt.x, tailPt.y, clamp(0.9 * tailPt.s, 2, 4.5), 0, Math.PI * 2); ctx.fill(); });
  const spkT = session.damage?.floatSparkTimer ?? 0;
  if (spkT > 0.04) {
    const rSide = (session.damage.zones.rightFloat ?? 1) <= (session.damage.zones.leftFloat ?? 1) ? 1 : -1;
    const spPt = projectPoint(vp, ...toW(f, rSide * hs * 0.64, -0.58, -0.8), 0.5);
    if (spPt) queue.addCustom(spPt.z + 0.4, (ctx) => {
      const sc = clamp(spPt.s * 0.92, 1.3, 6.8); ctx.lineCap = 'round';
      for (let k = 0; k < 10; k++) {
        const a = Math.PI * 0.55 + (k / 9) * Math.PI * 0.65, len = (10 + (k % 3) * 7) * sc;
        ctx.strokeStyle = `rgba(244,252,255,${(0.62 * spkT).toFixed(2)})`; ctx.lineWidth = (3.8 - (k % 3) * 0.8) * sc * 0.35;
        ctx.beginPath(); ctx.moveTo(spPt.x, spPt.y); ctx.lineTo(spPt.x + Math.cos(a) * len, spPt.y + Math.sin(a) * len * 0.55); ctx.stroke();
      }
      for (let k = 0; k < 12; k++) {
        const a = Math.PI * 0.12 + (k / 11) * Math.PI * 1.15, len = (11 + ((k * 7) % 13)) * sc;
        ctx.strokeStyle = k % 2 === 0 ? '#ffe484' : '#ff7b29'; ctx.lineWidth = k % 2 === 0 ? 2.5 : 1.8;
        ctx.beginPath(); ctx.moveTo(spPt.x, spPt.y); ctx.lineTo(spPt.x + Math.cos(a) * len, spPt.y + Math.sin(a) * len * 0.72); ctx.stroke();
      }
    });
  }
}

export function renderCockpitInterior(ctx, vp, session) {
  const ac = session.aircraft, af = session.airframe, night = session.rule?.nightFactor ?? 0, rain = session.squall?.rainDensity ?? 0;
  const w = vp.w, h = vp.h, f = makeAircraftFrame(ac), sW = (af.wingspan || 22) / 22, sv = sunVector(session.biome);

  for (const side of [-1, 1]) {
    const ePt = projectPoint(vp, ...toW(f, side * 2.55 * sW, 1.45, 3.0), 0.2);
    const wOut = projectPoint(vp, ...toW(f, side * 9.5 * sW, 1.85, 1.2), 0.2), wIn = projectPoint(vp, ...toW(f, side * 0.65, 1.35, 2.5), 0.2);
    if (!ePt || !wOut || !wIn) continue;
    ctx.strokeStyle = night > 0.4 ? '#6e767d' : af.deckColor; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(wIn.x, wIn.y); ctx.lineTo(wOut.x, wOut.y); ctx.stroke();
    const rx = Math.max(30, 1.48 * ePt.s);
    ctx.fillStyle = '#1e252c'; ctx.beginPath(); ctx.arc(ePt.x, ePt.y, rx * 0.48, 0, Math.PI * 2); ctx.fill();
    drawPropBlur(ctx, ePt.x, ePt.y, rx, ac.propAngle + side * 0.8, sv, ePt.x, ePt.y);
  }

  const glare = ctx.createLinearGradient(0, 0, w * 0.65, h);
  glare.addColorStop(0, 'rgba(255,250,238,0.08)'); glare.addColorStop(1, 'rgba(20,35,46,0.06)');
  ctx.fillStyle = glare; ctx.fillRect(0, 0, w, h);

  if (rain > 0.14) {
    ctx.fillStyle = 'rgba(225,242,255,0.38)';
    for (let i = 0; i < 24; i++) { ctx.beginPath(); ctx.ellipse(((i * 199 + 41) % (w - 160)) + 80, ((i * 113 + 27) % (h - 140)) + 40, 2, 4.5, 0.25, 0, Math.PI * 2); ctx.fill(); }
  }

  if (ac.altitudeFt <= 18 || (session.damage?.splashTimer ?? 0) > 0.2) {
    for (const side of [-1, 1]) {
      const sx = side < 0 ? 48 : w - 48;
      for (let k = 0; k < 8; k++) {
        const a = (side < 0 ? -0.45 : -2.69) + (k - 3.5) * 0.13;
        const r = 82 + (k % 3) * 34;
        ctx.strokeStyle = k % 2 === 0 ? 'rgba(244,252,255,0.72)' : 'rgba(210,240,250,0.52)';
        ctx.lineWidth = 4.2 - (k % 3);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(sx, h - 18); ctx.lineTo(sx + Math.cos(a) * r, h - 18 + Math.sin(a) * r * 0.75); ctx.stroke();
      }
    }
  }

  const frameCol = night > 0.4 ? '#1b201d' : '#242925', bevelCol = night > 0.4 ? '#363d38' : '#404841';
  ctx.fillStyle = frameCol; ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w - 34, h);
  ctx.lineTo(w - 76, 46); ctx.lineTo(76, 46); ctx.lineTo(34, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  for (const [x0, y0, x1, y1] of [[186, 0, 148, h], [w - 186, 0, w - 148, h]]) {
    ctx.strokeStyle = frameCol; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = bevelCol; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 4, y0); ctx.lineTo(x1 + 4, y1); ctx.stroke();
  }
  ctx.fillStyle = '#6c736b';
  for (let rx = 92; rx <= w - 92; rx += 54) { ctx.beginPath(); ctx.arc(rx, 24, 2.2, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = night > 0.4 ? '#5c5852' : af.deckColor; ctx.beginPath();
  ctx.moveTo(w * 0.36, h - 18); ctx.quadraticCurveTo(w * 0.5, h - 38, w * 0.64, h - 18); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = af.hullColor; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(w * 0.5, h - 28); ctx.lineTo(w * 0.5, h - 18); ctx.stroke();
  ctx.fillStyle = '#1b201c'; ctx.fillRect(0, h - 18, w, 18);
  ctx.fillStyle = night > 0.4 ? 'rgba(255,184,77,0.16)' : 'rgba(255,230,175,0.05)'; ctx.fillRect(0, h - 22, w, 22);
  const cx = w * 0.5, cy = h - 26;
  ctx.fillStyle = '#1d221f'; ctx.strokeStyle = '#535b54'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#101412'; ctx.fillRect(cx - 14, cy - 7, 28, 14);
  ctx.fillStyle = '#ffb84d'; ctx.font = '700 9px ui-monospace,Consolas,monospace'; ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(ac.headingDeg)).padStart(3, '0')}°`, cx, cy + 3);
}

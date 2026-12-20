import { getDamageDragMult } from '../engine/collisionDamage.js';
import { computeCruiseRangesKm } from '../engine/flightPhysics.js';
import { clamp } from '../engine/math.js';
import { activeTargetDistanceM, getActiveTarget } from '../engine/sortieState.js';

const MONO = 'ui-monospace,Consolas,monospace';
const tickLine = (ctx, x0, y0, x1, y1, col, lw) => {
  ctx.strokeStyle = col; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
};
const rRect = (ctx, x, y, w, h, rad, fill, stroke) => {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, rad);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
};
const fillCirc = (ctx, x, y, r, fill) => {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
};

function drawBezel(ctx, cx, cy, r, night) {
  fillCirc(ctx, cx, cy, r + 4.5, '#121613');
  const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, '#5a645a'); rim.addColorStop(1, '#1b1f1c');
  ctx.strokeStyle = rim; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.arc(cx, cy, r + 1.8, 0, Math.PI * 2); ctx.stroke();
  const face = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
  face.addColorStop(0, night > 0.3 ? '#252c23' : '#1e2420'); face.addColorStop(1, '#0e110f');
  fillCirc(ctx, cx, cy, r, face);
  const lamp = ctx.createRadialGradient(cx, cy - r * 0.45, 4, cx, cy, r);
  lamp.addColorStop(0, `rgba(255,198,108,${(0.12 + night * 0.14).toFixed(2)})`); lamp.addColorStop(1, 'rgba(255,190,96,0)');
  fillCirc(ctx, cx, cy, r, lamp);
  const sc = r * 0.94;
  for (const [sx, sy] of [[-sc, -sc], [sc, -sc], [-sc, sc], [sc, sc]]) fillCirc(ctx, cx + sx, cy + sy, 2, '#5b635b');
}

function drawGlassAndDrum(ctx, cx, cy, r, title, valStr, valCol = '#ffcf70', drumW = 34) {
  ctx.fillStyle = '#9db0a0'; ctx.font = '700 7.5px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(title, cx, cy - 14);
  if (valStr !== null) { ctx.fillStyle = '#090c0a'; ctx.fillRect(cx - drumW * 0.5, cy + 11, drumW, 13); ctx.fillStyle = valCol; ctx.font = `700 9.5px ${MONO}`; ctx.fillText(valStr, cx, cy + 18); }
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(cx, cy, r - 4, -Math.PI * 0.82, -Math.PI * 0.35); ctx.stroke();
}
function drawNeedle(ctx, cx, cy, angle, len, tail = 9, color = '#f6f1e4', width = 2.2) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle); ctx.lineCap = 'round';
  tickLine(ctx, -tail + 1.5, 1.5, len + 1.5, 1.5, 'rgba(0,0,0,0.55)', width + 1.1);
  tickLine(ctx, -tail, 0, len, 0, color, width); fillCirc(ctx, 0, 0, 4.2, '#2c312d'); ctx.restore();
}
function drawASI(ctx, cx, cy, r, ac, af, night) {
  drawBezel(ctx, cx, cy, r, night);
  const kToA = (k) => Math.PI * 0.72 + clamp((k - 20) / 170, 0, 1) * Math.PI * 1.56;
  ctx.lineWidth = 3.8;
  for (const [k0, k1, col] of [[20, af.stallKt, '#d9483b'], [af.stallKt, af.cruiseKt + 24, '#38b578'], [af.cruiseKt + 24, af.redlineKt, '#e8a838'], [af.redlineKt, 190, '#e04538']]) {
    ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(cx, cy, r - 5.5, kToA(k0), kToA(k1)); ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 8.5px ${MONO}`;
  for (let k = 20; k <= 180; k += 20) {
    const a = kToA(k), ca = Math.cos(a), sa = Math.sin(a);
    tickLine(ctx, cx + ca * (r - 11), cy + sa * (r - 11), cx + ca * (r - 3.5), cy + sa * (r - 3.5), '#efe8d8', 1.4);
    ctx.fillStyle = '#efe8d8'; ctx.fillText(String(k), cx + ca * (r - 19), cy + sa * (r - 19));
  }
  drawGlassAndDrum(ctx, cx, cy, r, 'ASI KT', String(Math.round(ac.airspeedKt)), '#ffcf70', 28);
  drawNeedle(ctx, cx, cy, kToA(ac.airspeedKt), r - 12, 8);
}
function drawAI(ctx, cx, cy, r, ac, night) {
  drawBezel(ctx, cx, cy, r, night);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-ac.roll);
  const ps = clamp(ac.pitch * 90, -r * 0.7, r * 0.7);
  ctx.fillStyle = night > 0.4 ? '#22476b' : '#3a7fb8'; ctx.fillRect(-r * 1.5, -r * 1.5 + ps, r * 3, r * 1.5);
  ctx.fillStyle = night > 0.4 ? '#2b241d' : '#634f39'; ctx.fillRect(-r * 1.5, ps, r * 3, r * 1.5);
  tickLine(ctx, -r, ps, r, ps, '#f8f2e4', 1.8);
  for (const d of [-20, -10, 10, 20]) { const hw = Math.abs(d) === 20 ? 14 : 9; tickLine(ctx, -hw, ps - d * 1.15, hw, ps - d * 1.15, '#f8f2e4', 1.2); }
  ctx.restore();
  for (const b of [-30, -15, 0, 15, 30]) {
    const a = -Math.PI * 0.5 + (b * Math.PI) / 180;
    tickLine(ctx, cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9), cx + Math.cos(a) * (r - 3.5), cy + Math.sin(a) * (r - 3.5), '#efe8d8', 1.3);
  }
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(cx - 20, cy); ctx.lineTo(cx - 6, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx + 20, cy); ctx.stroke();
  drawGlassAndDrum(ctx, cx, cy, r, '', null);
}
function drawALT(ctx, cx, cy, r, ac, night) {
  drawBezel(ctx, cx, cy, r, night);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 9.5px ${MONO}`;
  for (let i = 0; i < 50; i++) {
    const a = -Math.PI * 0.5 + (i / 50) * Math.PI * 2, maj = i % 5 === 0, ca = Math.cos(a), sa = Math.sin(a);
    tickLine(ctx, cx + ca * (r - (maj ? 10 : 6)), cy + sa * (r - (maj ? 10 : 6)), cx + ca * (r - 3), cy + sa * (r - 3), '#efe8d8', maj ? 1.5 : 0.9);
    if (maj) { ctx.fillStyle = '#efe8d8'; ctx.fillText(String(i / 5), cx + ca * (r - 17), cy + sa * (r - 17)); }
  }
  drawGlassAndDrum(ctx, cx, cy, r, 'ALT FT', String(Math.round(ac.altitudeFt)), '#ffcf70', 36);
  drawNeedle(ctx, cx, cy, -Math.PI * 0.5 + ((ac.altitudeFt % 10000) / 10000) * Math.PI * 2, r * 0.56, 7, '#e8a838', 3.2);
  drawNeedle(ctx, cx, cy, -Math.PI * 0.5 + ((ac.altitudeFt % 1000) / 1000) * Math.PI * 2, r - 9, 9);
}

function drawHDG(ctx, cx, cy, r, ac, wpBrg, night) {
  drawBezel(ctx, cx, cy, r, night);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate((-ac.headingDeg * Math.PI) / 180);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 8.5px ${MONO}`;
  for (let deg = 0; deg < 360; deg += 15) {
    const a = -Math.PI * 0.5 + (deg * Math.PI) / 180, maj = deg % 30 === 0, ca = Math.cos(a), sa = Math.sin(a);
    tickLine(ctx, ca * (r - (maj ? 9 : 5)), sa * (r - (maj ? 9 : 5)), ca * (r - 3), sa * (r - 3), '#efe8d8', maj ? 1.4 : 0.9);
    if (maj) { ctx.fillStyle = deg % 90 === 0 ? '#ffd166' : '#efe8d8'; ctx.fillText(deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10), ca * (r - 17), sa * (r - 17)); }
  }
  if (wpBrg !== null) { const ba = -Math.PI * 0.5 + (wpBrg * Math.PI) / 180; fillCirc(ctx, Math.cos(ba) * (r - 5.5), Math.sin(ba) * (r - 5.5), 4, '#ff8a2b'); }
  ctx.restore();
  ctx.fillStyle = '#ff9f43'; ctx.beginPath(); ctx.moveTo(cx, cy - r + 4); ctx.lineTo(cx - 4, cy - r - 2); ctx.lineTo(cx + 4, cy - r - 2); ctx.closePath(); ctx.fill();
  tickLine(ctx, cx, cy - 10, cx, cy + 10, '#f6f1e4', 2); tickLine(ctx, cx - 11, cy - 2, cx + 11, cy - 2, '#f6f1e4', 2); tickLine(ctx, cx - 4.5, cy + 7.5, cx + 4.5, cy + 7.5, '#f6f1e4', 2);
  drawGlassAndDrum(ctx, cx, cy, r, '', null);
}

function drawVSI(ctx, cx, cy, r, ac, night) {
  drawBezel(ctx, cx, cy, r, night);
  const fpm = clamp(ac.vsiFpm, -2000, 2000), fToA = (v) => Math.PI + (v / 2000) * Math.PI * 0.82;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 8.5px ${MONO}`;
  for (const v of [-2000, -1000, 0, 1000, 2000]) {
    const a = fToA(v), ca = Math.cos(a), sa = Math.sin(a);
    tickLine(ctx, cx + ca * (r - 10), cy + sa * (r - 10), cx + ca * (r - 3), cy + sa * (r - 3), v < -1000 ? '#ff7666' : '#efe8d8', 1.5);
    if (v !== 1000) { ctx.fillStyle = '#efe8d8'; ctx.fillText(String(Math.abs(v / 1000)), cx + ca * (r - 17), cy + sa * (r - 17)); }
  }
  drawGlassAndDrum(ctx, cx + 13, cy + 2, r, 'VSI', String(Math.round(ac.vsiFpm)), fpm < -480 ? '#ff8a7a' : '#ffcf70', 33);
  drawNeedle(ctx, cx, cy, fToA(fpm), r - 9, 8);
}

const zCol = (v) => (v >= 0.78 ? '#48c77e' : v >= 0.45 ? '#f2ad3d' : '#ff4f42');

function drawAnnunciatorBar(ctx, session) {
  const { aircraft, squall, damage } = session, rDmg = (damage?.zones?.rightFloat ?? 1) < 0.7, hullDmg = (damage?.hullPct ?? 100) < 85;
  const lamps = [
    ['GRND EFF', Boolean(aircraft.inGroundEffect), '#165a3c', '#2ee68a', '#c4ffe3'],
    [`FLAPS ${aircraft.flaps}°`, aircraft.flaps > 0, '#155252', '#48d8c8', '#c8fff8'],
    ['SQUALL', Boolean(squall.active && squall.distanceM < 650), '#593811', '#ffb838', '#ffe4a8'],
    ['BINGO FUEL', aircraft.fuelPct <= 30, '#662018', '#ff5a47', '#ffd8d2'],
    ['HI SINK', aircraft.vsiFpm < -480, '#661919', '#ff4238', '#ffd6d6'],
    [rDmg ? 'R FLOAT' : 'HULL DMG', rDmg || hullDmg, '#661919', '#ff4238', '#ffd6d6'],
  ];
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 10px ${MONO}`;
  for (let i = 0; i < 6; i++) {
    const [lbl, on, bg, bd, fg] = lamps[i], x = 18 + i * 210;
    ctx.lineWidth = 1.4; rRect(ctx, x, 5, 198, 18, 3, on ? bg : '#121613', on ? bd : '#2d342e');
    ctx.fillStyle = on ? fg : '#4b544d'; ctx.fillText(lbl, x + 99, 14.5);
  }
}

function drawTacticalBay(ctx, session, wpBrg) {
  const target = getActiveTarget(session), distM = Math.round(activeTargetDistanceM(session)), isDivert = session.tacticalMode === 'divert';
  const curWp = session.world.waypoints[session.activeLegIndex], pressWord = curWp?.type === 'rescue' ? 'HOIST' : curWp?.type === 'arch' ? 'ARCH' : 'RING';
  ctx.lineWidth = 1.4; rRect(ctx, 626, 29, 312, 100, 6, '#151a17', '#3b423c');
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const legStr = target ? `${target.index + 1}/${session.world.waypoints.length} ${target.label}` : 'HARBOR';
  ctx.fillStyle = '#f4ecda'; ctx.font = `800 11.5px ${MONO}`;
  ctx.fillText(`${legStr} · ${distM}M · ${wpBrg !== null ? String(Math.round(wpBrg)).padStart(3, '0') : '---'}°`, 638, 48);
  const sqPart = session.squall.active ? (session.squall.etaSec > 0 ? `SQUALL T-${session.squall.etaSec}S` : 'SQUALL CORE') : session.rule.name.toUpperCase();
  const effPart = session.aircraft.inGroundEffect ? 'GE +39% RNG' : session.aircraft.fuelPct <= 30 ? 'BINGO FUEL' : 'CRUISE';
  ctx.fillStyle = session.squall.active && session.squall.distanceM < 260 ? '#ff9d6e' : '#8ecbe0'; ctx.font = `700 10px ${MONO}`;
  ctx.fillText(`${sqPart} · ${effPart}`, 638, 66);

  const drawBtn = (x, bg, bd, fg1, l1, fg2, l2, lw) => {
    ctx.lineWidth = lw;
    rRect(ctx, x, 76, 144, 44, 4, bg, bd);
    ctx.fillStyle = fg1; ctx.font = `800 10.5px ${MONO}`; ctx.fillText(l1, x + 72, 91);
    ctx.fillStyle = fg2; ctx.font = `800 9px ${MONO}`; ctx.fillText(l2, x + 72, 108);
  };
  const bentFloat = !session.damage?.floatPatched && ((session.damage?.zones?.rightFloat ?? 1) < 0.7 || (session.damage?.zones?.leftFloat ?? 1) < 0.7);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (bentFloat) {
    drawBtn(634, '#16454d', '#48e8d8', '#d6fffb', '[G] PATCH FLOAT', '#7ff0e4', '-18% FUEL · FIX DRAG', 2.2);
    drawBtn(786, '#3d2814', '#ffb838', '#fff1c2', 'FLY ON BENT', '#ffd166', '+14% DRAG · +350 PTS', 2.2);
    return;
  }
  drawBtn(634, !isDivert ? '#3d3014' : '#1b201c', !isDivert ? '#ffd166' : '#39423a', !isDivert ? '#fff1c2' : '#7d8a7f', `[1] PRESS ${pressWord}`, !isDivert ? '#ffd166' : '#667268', '+600 PTS / -18% FUEL', !isDivert ? 2.2 : 1.2);
  drawBtn(786, isDivert ? '#16454d' : '#1b201c', isDivert ? '#48e8d8' : '#39423a', isDivert ? '#d6fffb' : '#7d8a7f', '[2] DIVERT HARBOR', isDivert ? '#7ff0e4' : '#667268', 'SAFE / -200 PTS', isDivert ? 2.2 : 1.2);
}

function drawEngineFuelSchematic(ctx, x0, session) {
  const { aircraft, damage } = session, y0 = 29, px = x0 + 10, bw = 142;
  ctx.lineWidth = 1.5;
  rRect(ctx, x0, y0, 312, 100, 6, '#151916', '#3b423c');

  ctx.font = `700 9px ${MONO}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#9aa89c'; ctx.fillText(`THR ${Math.round(aircraft.throttle * 100)}%`, px, y0 + 15);
  ctx.fillStyle = '#252c27'; ctx.fillRect(px, y0 + 19, bw, 7);
  ctx.fillStyle = '#63b8e8'; ctx.fillRect(px, y0 + 19, bw * clamp(aircraft.manifold, 0, 1), 7);

  const fp = clamp(aircraft.fuelPct, 0, 100), bingo = fp <= 30;
  ctx.fillStyle = bingo ? '#ffd166' : '#9aa89c';
  ctx.fillText(bingo ? `BINGO ${Math.round(fp)}%` : `FUEL ${Math.round(fp)}%`, px, y0 + 37);
  ctx.fillStyle = '#252c27'; ctx.fillRect(px, y0 + 41, bw, 8);
  ctx.fillStyle = fp < 16 ? '#ff5247' : bingo ? '#f5a623' : '#57cf87';
  ctx.fillRect(px, y0 + 41, (bw * fp) / 100, 8);

  const cr = computeCruiseRangesKm(aircraft, session.airframe, { ...session.rule, payloadMassMult: session.payload?.massMult ?? 1 }, damage);
  ctx.fillStyle = '#c2d6e3'; ctx.font = `700 7.6px ${MONO}`;
  ctx.fillText(`100%:${cr.full.toFixed(1)} · 62%:${cr.eco.toFixed(1)} · GE:${cr.ge.toFixed(1)}K`, px, y0 + 61);

  const ge = Boolean(aircraft.inGroundEffect);
  ctx.lineWidth = 1.4;
  rRect(ctx, px, y0 + 69, bw, 22, 4, ge ? '#16583c' : '#1b201c', ge ? '#63f5aa' : '#353d37');
  ctx.fillStyle = ge ? '#b8ffe0' : '#59635b'; ctx.font = `800 9px ${MONO}`; ctx.textAlign = 'center';
  ctx.fillText(ge ? 'GRND EFF -28% BURN' : 'ALT > 120 FT', px + bw * 0.5, y0 + 83);

  ctx.lineWidth = 1.4; rRect(ctx, x0 + 158, y0 + 6, 146, 88, 5, '#1f2e3b', '#56728a');
  const sx = x0 + 231, sy = y0 + 52, z = damage?.zones || {};
  ctx.fillStyle = '#eef6fb'; ctx.font = `800 9.5px ${MONO}`; ctx.fillText(`HULL ${Math.round(damage?.hullPct ?? 100)}%`, sx, y0 + 18);
  for (const [rx, ry, rw, rh, k] of [[-52, -8, 46, 11, 'leftWing'], [6, -8, 46, 11, 'rightWing'], [-22, -14, 7, 10, 'leftEng'], [15, -14, 7, 10, 'rightEng'], [-38, -5, 7, 16, 'leftFloat'], [31, -5, 7, 16, 'rightFloat']]) {
    const val = z[k] ?? 1;
    ctx.fillStyle = zCol(val); ctx.fillRect(sx + rx, sy + ry, rw, rh);
    ctx.strokeStyle = val < 0.7 ? '#ffb8b0' : '#0d161e'; ctx.lineWidth = val < 0.7 ? 1.6 : 1; ctx.strokeRect(sx + rx, sy + ry, rw, rh);
  }
  ctx.fillStyle = '#7c8f9c'; ctx.fillRect(sx - 16, sy + 24, 32, 6);
  ctx.strokeStyle = '#0d161e'; ctx.lineWidth = 1; ctx.strokeRect(sx - 16, sy + 24, 32, 6);
  const hv = z.hull ?? 1;
  ctx.fillStyle = zCol(hv); ctx.beginPath(); ctx.moveTo(sx, sy - 27); ctx.lineTo(sx + 7, sy - 12); ctx.lineTo(sx + 5, sy + 26); ctx.lineTo(sx - 5, sy + 26); ctx.lineTo(sx - 7, sy - 12); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = hv < 0.7 ? '#ffb8b0' : '#0d161e'; ctx.lineWidth = hv < 0.7 ? 1.6 : 1; ctx.stroke();
  if (getDamageDragMult(damage) > 1.01) { ctx.fillStyle = '#ff7266'; ctx.font = `800 8.5px ${MONO}`; ctx.fillText((z.rightFloat ?? 1) < 0.7 ? 'R FLOAT BENT' : 'L FLOAT BENT', sx, y0 + 89); }
}

export function renderInstrumentPanel(canvas, session) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height, night = session.rule?.nightFactor ?? 0, bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#2c322d'); bg.addColorStop(0.14, '#232824'); bg.addColorStop(1, '#171b18');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#474f48'; ctx.fillRect(0, 0, w, 2); ctx.fillStyle = 'rgba(232,168,56,0.38)'; ctx.fillRect(0, 2, w, 1);
  drawAnnunciatorBar(ctx, session);
  const wp = getActiveTarget(session), wpBrg = wp ? ((Math.atan2(wp.x - session.aircraft.x, wp.z - session.aircraft.z) * 180) / Math.PI + 360) % 360 : null;
  drawASI(ctx, 76, 81, 49, session.aircraft, session.airframe, night);
  drawAI(ctx, 196, 81, 49, session.aircraft, night);
  drawALT(ctx, 316, 81, 49, session.aircraft, night);
  drawHDG(ctx, 436, 81, 49, session.aircraft, wpBrg, night);
  drawVSI(ctx, 556, 81, 49, session.aircraft, night);
  drawTacticalBay(ctx, session, wpBrg); drawEngineFuelSchematic(ctx, 950, session);
}

export function renderCompassTape(canvas, headingDeg, targetBearingDeg) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height, pxPerDeg = 4.2, cx = w * 0.5;
  ctx.fillStyle = '#0d1821'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(232,168,56,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 10px ${MONO}`;
  for (let d = Math.floor((headingDeg - 45) / 5) * 5; d <= Math.ceil((headingDeg + 45) / 5) * 5; d += 5) {
    const wr = ((d % 360) + 360) % 360, x = cx + (d - headingDeg) * pxPerDeg;
    if (x < 6 || x > w - 6) continue;
    const maj = wr % 10 === 0;
    tickLine(ctx, x, h - 2, x, h - (maj ? 10 : 6), maj ? '#d8e3eb' : '#587082', maj ? 1.5 : 1);
    if (wr % 30 === 0) {
      ctx.fillStyle = wr % 90 === 0 ? '#ffd166' : '#c6d6e2';
      ctx.fillText(wr === 0 ? 'N' : wr === 90 ? 'E' : wr === 180 ? 'S' : wr === 270 ? 'W' : String(wr).padStart(3, '0'), x, 11);
    }
  }
  ctx.fillStyle = '#0d1821'; ctx.fillRect(cx - 52, 1, 104, h - 5);
  ctx.lineWidth = 1.8; rRect(ctx, cx - 47, 5, 94, 26, 4, '#18344f', '#ffd166');
  ctx.fillStyle = '#fff7df'; ctx.font = `800 14px ${MONO}`; ctx.fillText(`HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, cx, 18.5);
  if (targetBearingDeg !== null) {
    const rel = ((targetBearingDeg - headingDeg + 540) % 360) - 180, bx = clamp(cx + rel * pxPerDeg, 10, w - 10);
    ctx.fillStyle = '#ff8a2b'; ctx.beginPath(); ctx.moveTo(bx, h - 1); ctx.lineTo(bx - 5.5, h - 7); ctx.lineTo(bx + 5.5, h - 7); ctx.closePath(); ctx.fill();
  }
}

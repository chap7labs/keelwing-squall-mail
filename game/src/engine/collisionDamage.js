import { clamp } from './math.js';

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function createDamageState() {
  return {
    hullPct: 100, zones: { hull: 1, leftFloat: 1, rightFloat: 1, leftWing: 1, rightWing: 1, leftEng: 1, rightEng: 1 },
    cooldownSec: 0, floatSparkTimer: 0, splashTimer: 0, impactFlash: 0,
    damageBanner: '', bannerTimer: 0, lastImpactReason: '', floatPatched: false, crashed: false,
  };
}

export function getDamageDragMult(damage) {
  if (!damage || damage.floatPatched) return 1.0;
  const z = damage.zones || {};
  return (z.rightFloat ?? 1) < 0.7 || (z.leftFloat ?? 1) < 0.7 ? 1.14 : 1.0;
}

export function applyFieldPatch(aircraft, damage, airframe) {
  if (!aircraft || !damage || damage.floatPatched) return false;
  const z = damage.zones || {};
  if ((z.rightFloat ?? 1) >= 0.7 && (z.leftFloat ?? 1) >= 0.7) return false;
  const cap = Math.max(1, airframe?.fuelCap ?? 100);
  aircraft.fuel = Math.max(0, aircraft.fuel - cap * 0.18);
  aircraft.fuelPct = (aircraft.fuel / cap) * 100; aircraft.fuelBingo = aircraft.fuelPct <= 30;
  if ((z.rightFloat ?? 1) < 0.7) z.rightFloat = 0.85;
  if ((z.leftFloat ?? 1) < 0.7) z.leftFloat = 0.85;
  damage.hullPct = Math.min(100, Math.round((damage.hullPct + 10) * 10) / 10);
  z.hull = clamp(damage.hullPct / 100, 0, 1);
  damage.floatPatched = true; damage.floatSparkTimer = 0; damage.damageBanner = ''; damage.bannerTimer = 0;
  return true;
}

function applyDamage(damage, airframe, zone, hullLossPct, reason) {
  const scaled = hullLossPct * (100 / Math.max(80, airframe.hullMax));
  damage.hullPct = clamp(Math.round((damage.hullPct - scaled) * 10) / 10, 0, 100);
  if (damage.zones[zone] !== undefined) damage.zones[zone] = clamp(damage.zones[zone] - scaled / 28, 0.08, 1);
  damage.zones.hull = clamp(damage.hullPct / 100, 0, 1);
  damage.cooldownSec = 0.85; damage.impactFlash = 1.0; damage.damageBanner = reason; damage.lastImpactReason = reason; damage.bannerTimer = 3.2;
  if (damage.hullPct <= 0.5) { damage.hullPct = 0; damage.crashed = true; }
}

export function isInsideHarborRunway(aircraft, runway) {
  if (!runway) return false;
  const dx = aircraft.x - runway.x, dz = aircraft.z - runway.z;
  const fx = Math.sin(runway.heading), fz = Math.cos(runway.heading), rx = Math.cos(runway.heading), rz = -Math.sin(runway.heading);
  return Math.abs(dx * fx + dz * fz) <= runway.length * 0.56 && Math.abs(dx * rx + dz * rz) <= runway.width * 0.65;
}

export function gradeWaterLanding(aircraft, runway, damage) {
  const sinkFpm = Math.abs(Math.min(0, aircraft.vsiFpm)), bankDeg = Math.abs((aircraft.roll * 180) / Math.PI);
  const hdgErrDeg = Math.abs((wrapAngle(aircraft.heading - runway.heading) * 180) / Math.PI);
  let grade = 'FIRM';
  if (sinkFpm < 260 && bankDeg < 6 && hdgErrDeg < 14) grade = 'GREASED';
  else if (sinkFpm >= 480 || bankDeg >= 12 || hdgErrDeg >= 24) {
    grade = 'HARD';
    applyDamage(damage, { hullMax: 100 }, 'hull', 14, `HARD TOUCHDOWN · -14% HULL · SINK ${Math.round(sinkFpm)} FPM`);
  }
  return { grade, sinkFpm: -Math.round(sinkFpm), bankDeg: Math.round(bankDeg), hdgErrDeg: Math.round(hdgErrDeg) };
}

export function checkWorldCollisions(aircraft, world, squall, airframe, damage, dt) {
  const step = clamp(dt, 0.001, 0.05);
  damage.cooldownSec = Math.max(0, damage.cooldownSec - step);
  damage.floatSparkTimer = Math.max(0, damage.floatSparkTimer - step * 0.9);
  damage.splashTimer = Math.max(0, damage.splashTimer - step * 1.1);
  damage.impactFlash = Math.max(0, damage.impactFlash - step * 2.2);
  damage.bannerTimer = Math.max(0, damage.bannerTimer - step);
  if (damage.bannerTimer <= 0 && !damage.crashed) damage.damageBanner = '';

  const sinkFpm = Math.abs(Math.min(0, aircraft.vsiFpm)), bankDeg = (aircraft.roll * 180) / Math.PI, absBank = Math.abs(bankDeg);
  const floatTipY = aircraft.y - Math.abs(Math.sin(aircraft.roll)) * (airframe.wingspan * 0.44);
  if (floatTipY <= 1.2 && absBank >= 12 && damage.cooldownSec <= 0) {
    const loss = clamp(Math.round(10 + (absBank - 12) * 0.9 + sinkFpm / 140), 10, 26);
    damage.floatPatched = false; damage.floatSparkTimer = 1; damage.splashTimer = 1;
    aircraft.vy = Math.max(aircraft.vy, 3.4); aircraft.y = Math.max(aircraft.y, 3.2); aircraft.roll *= 0.6;
    applyDamage(damage, airframe, bankDeg >= 0 ? 'rightFloat' : 'leftFloat', loss, `GRAZED FLOAT · -${loss}% HULL · SINK ${Math.round(sinkFpm)} FPM / BANK ${Math.round(absBank)}°`);
    return { event: 'graze', landing: null };
  }
  if (aircraft.y <= 1.6) {
    if (isInsideHarborRunway(aircraft, world.harborRunway) && sinkFpm < 560 && absBank < 15) {
      aircraft.y = 1.2; aircraft.vy = 0; aircraft.onWater = true; damage.splashTimer = 0.8;
      return { event: 'landed', landing: gradeWaterLanding(aircraft, world.harborRunway, damage) };
    }
    if (damage.cooldownSec <= 0) {
      const loss = sinkFpm > 460 || absBank > 13 ? 18 : 8;
      damage.floatSparkTimer = 0.85; damage.splashTimer = 1;
      aircraft.vy = Math.max(3.6, Math.abs(aircraft.vy) * 0.45); aircraft.y = 2.4;
      applyDamage(damage, airframe, 'hull', loss, `ROUGH WAVE STRIKE · -${loss}% HULL · SINK ${Math.round(sinkFpm)} FPM / BANK ${Math.round(absBank)}°`);
      return { event: 'wave-strike', landing: null };
    }
  }
  if (damage.cooldownSec <= 0 && world?.terrainFeatures?.length) {
    for (const f of world.terrainFeatures) {
      const dx = aircraft.x - f.x, dz = aircraft.z - f.z, dist = Math.hypot(dx, dz), hitR = f.radius * 0.82 + 6;
      if (dist < hitR && aircraft.y < f.height + 3) {
        const nx = dx / Math.max(0.1, dist), nz = dz / Math.max(0.1, dist), loss = f.kind === 'iceberg' ? 22 : 26;
        aircraft.x = f.x + nx * (hitR + 4); aircraft.z = f.z + nz * (hitR + 4);
        aircraft.y = Math.max(aircraft.y, f.height * 0.45); aircraft.vy = Math.max(aircraft.vy, 4.5); damage.floatSparkTimer = 1;
        applyDamage(damage, airframe, aircraft.roll >= 0 ? 'rightWing' : 'leftWing', loss,
          `${f.kind === 'iceberg' ? 'ICEBERG' : 'CLIFF'} IMPACT · -${loss}% HULL · ALT ${Math.round(aircraft.altitudeFt)} FT`);
        return { event: 'terrain', landing: null };
      }
    }
  }
  if (damage.cooldownSec <= 0 && world?.arches?.length) {
    for (const ar of world.arches) {
      const dx = aircraft.x - ar.x, dz = aircraft.z - ar.z, fx = Math.sin(ar.heading), fz = Math.cos(ar.heading), rx = Math.cos(ar.heading), rz = -Math.sin(ar.heading);
      if (Math.abs(dx * fx + dz * fz) < ar.pillarRadius && Math.abs(Math.abs(dx * rx + dz * rz) - ar.span * 0.5) < ar.pillarRadius && aircraft.y < ar.height) {
        aircraft.vy = Math.max(aircraft.vy, 4);
        applyDamage(damage, airframe, 'leftWing', 20, 'ARCH PILLAR CLIP · -20% HULL');
        return { event: 'arch-pillar', landing: null };
      }
    }
  }
  return { event: null, landing: null };
}

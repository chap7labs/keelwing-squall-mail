function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function createDamageState() {
  return {
    hullPct: 100,
    zones: {
      hull: 1,
      leftFloat: 1,
      rightFloat: 1,
      leftWing: 1,
      rightWing: 1,
      leftEng: 1,
      rightEng: 1,
    },
    cooldownSec: 0,
    floatSparkTimer: 0,
    splashTimer: 0,
    impactFlash: 0,
    damageBanner: '',
    bannerTimer: 0,
    lastImpactReason: '',
    crashed: false,
  };
}

function applyDamage(damage, airframe, zone, hullLossPct, reason) {
  const scaled = hullLossPct * (100 / Math.max(80, airframe.hullMax));
  damage.hullPct = clamp(Math.round((damage.hullPct - scaled) * 10) / 10, 0, 100);
  if (damage.zones[zone] !== undefined) {
    damage.zones[zone] = clamp(damage.zones[zone] - scaled / 28, 0.08, 1);
  }
  damage.zones.hull = clamp(damage.hullPct / 100, 0, 1);
  damage.cooldownSec = 0.85;
  damage.impactFlash = 1.0;
  damage.damageBanner = reason;
  damage.lastImpactReason = reason;
  damage.bannerTimer = 3.2;
  if (damage.hullPct <= 0.5) {
    damage.hullPct = 0;
    damage.crashed = true;
  }
}

export function isInsideHarborRunway(aircraft, runway) {
  if (!runway) return false;
  const dx = aircraft.x - runway.x;
  const dz = aircraft.z - runway.z;
  const fx = Math.sin(runway.heading);
  const fz = Math.cos(runway.heading);
  const rx = Math.cos(runway.heading);
  const rz = -Math.sin(runway.heading);
  const along = dx * fx + dz * fz;
  const across = dx * rx + dz * rz;
  return Math.abs(along) <= runway.length * 0.56 && Math.abs(across) <= runway.width * 0.65;
}

export function gradeWaterLanding(aircraft, runway, damage) {
  const sinkFpm = Math.abs(Math.min(0, aircraft.vsiFpm));
  const bankDeg = Math.abs((aircraft.roll * 180) / Math.PI);
  const hdgErrDeg = Math.abs((wrapAngle(aircraft.heading - runway.heading) * 180) / Math.PI);

  let grade = 'FIRM';
  if (sinkFpm < 260 && bankDeg < 6 && hdgErrDeg < 14) {
    grade = 'GREASED';
  } else if (sinkFpm < 480 && bankDeg < 12 && hdgErrDeg < 24) {
    grade = 'FIRM';
  } else {
    grade = 'HARD';
    applyDamage(
      damage,
      { hullMax: 100 },
      'hull',
      14,
      `HARD TOUCHDOWN · -14% HULL · SINK ${Math.round(sinkFpm)} FPM`,
    );
  }
  return {
    grade,
    sinkFpm: -Math.round(sinkFpm),
    bankDeg: Math.round(bankDeg),
    hdgErrDeg: Math.round(hdgErrDeg),
  };
}

export function checkWorldCollisions(aircraft, world, squall, airframe, damage, dt) {
  const step = clamp(dt, 0.001, 0.05);
  damage.cooldownSec = Math.max(0, damage.cooldownSec - step);
  damage.floatSparkTimer = Math.max(0, damage.floatSparkTimer - step * 0.9);
  damage.splashTimer = Math.max(0, damage.splashTimer - step * 1.1);
  damage.impactFlash = Math.max(0, damage.impactFlash - step * 2.2);
  damage.bannerTimer = Math.max(0, damage.bannerTimer - step);
  if (damage.bannerTimer <= 0 && !damage.crashed) {
    damage.damageBanner = '';
  }

  const sinkFpm = Math.abs(Math.min(0, aircraft.vsiFpm));
  const bankDeg = (aircraft.roll * 180) / Math.PI;
  const absBankDeg = Math.abs(bankDeg);

  // Wingtip / pontoon wave graze check
  const floatTipY = aircraft.y - Math.abs(Math.sin(aircraft.roll)) * (airframe.wingspan * 0.44);
  if (floatTipY <= 1.2 && absBankDeg >= 12 && damage.cooldownSec <= 0) {
    const sideZone = bankDeg >= 0 ? 'rightFloat' : 'leftFloat';
    const loss = clamp(Math.round(10 + (absBankDeg - 12) * 0.9 + sinkFpm / 140), 10, 26);
    damage.floatSparkTimer = 1.0;
    damage.splashTimer = 1.0;
    aircraft.vy = Math.max(aircraft.vy, 3.4);
    aircraft.y = Math.max(aircraft.y, 3.2);
    aircraft.roll *= 0.6;
    applyDamage(
      damage,
      airframe,
      sideZone,
      loss,
      `GRAZED FLOAT · -${loss}% HULL · SINK ${Math.round(sinkFpm)} FPM / BANK ${Math.round(absBankDeg)}°`,
    );
    return { event: 'graze', landing: null };
  }

  // Water contact check
  if (aircraft.y <= 1.6) {
    const inRunway = isInsideHarborRunway(aircraft, world.harborRunway);
    if (inRunway && sinkFpm < 560 && absBankDeg < 15) {
      aircraft.y = 1.2;
      aircraft.vy = 0;
      aircraft.onWater = true;
      damage.splashTimer = 0.8;
      const landing = gradeWaterLanding(aircraft, world.harborRunway, damage);
      return { event: 'landed', landing };
    }
    if (damage.cooldownSec <= 0) {
      const loss = sinkFpm > 460 || absBankDeg > 13 ? 18 : 8;
      damage.floatSparkTimer = 0.85;
      damage.splashTimer = 1.0;
      aircraft.vy = Math.max(3.6, Math.abs(aircraft.vy) * 0.45);
      aircraft.y = 2.4;
      applyDamage(
        damage,
        airframe,
        'hull',
        loss,
        `ROUGH WAVE STRIKE · -${loss}% HULL · SINK ${Math.round(sinkFpm)} FPM / BANK ${Math.round(absBankDeg)}°`,
      );
      return { event: 'wave-strike', landing: null };
    }
  }

  // Coastal headland & iceberg collision check
  if (damage.cooldownSec <= 0 && world?.terrainFeatures?.length) {
    for (let i = 0; i < world.terrainFeatures.length; i++) {
      const f = world.terrainFeatures[i];
      const dx = aircraft.x - f.x;
      const dz = aircraft.z - f.z;
      const dist = Math.hypot(dx, dz);
      const hitRadius = f.radius * 0.82 + 6;
      if (dist < hitRadius && aircraft.y < f.height + 3) {
        const nx = dx / Math.max(0.1, dist);
        const nz = dz / Math.max(0.1, dist);
        aircraft.x = f.x + nx * (hitRadius + 4);
        aircraft.z = f.z + nz * (hitRadius + 4);
        aircraft.y = Math.max(aircraft.y, f.height * 0.45);
        aircraft.vy = Math.max(aircraft.vy, 4.5);
        const loss = f.kind === 'iceberg' ? 22 : 26;
        damage.floatSparkTimer = 1.0;
        applyDamage(
          damage,
          airframe,
          aircraft.roll >= 0 ? 'rightWing' : 'leftWing',
          loss,
          `${f.kind === 'iceberg' ? 'ICEBERG' : 'CLIFF'} IMPACT · -${loss}% HULL · ALT ${Math.round(aircraft.altitudeFt)} FT`,
        );
        return { event: 'terrain', landing: null };
      }
    }
  }

  // Arch pillar collision check
  if (damage.cooldownSec <= 0 && world?.arches?.length) {
    for (let i = 0; i < world.arches.length; i++) {
      const arch = world.arches[i];
      const dx = aircraft.x - arch.x;
      const dz = aircraft.z - arch.z;
      const fx = Math.sin(arch.heading);
      const fz = Math.cos(arch.heading);
      const rx = Math.cos(arch.heading);
      const rz = -Math.sin(arch.heading);
      const along = dx * fx + dz * fz;
      const across = Math.abs(dx * rx + dz * rz);
      if (Math.abs(along) < arch.pillarRadius && Math.abs(across - arch.span * 0.5) < arch.pillarRadius && aircraft.y < arch.height) {
        aircraft.vy = Math.max(aircraft.vy, 4.0);
        applyDamage(damage, airframe, 'leftWing', 20, 'ARCH PILLAR CLIP · -20% HULL');
        return { event: 'arch-pillar', landing: null };
      }
    }
  }

  return { event: null, landing: null };
}

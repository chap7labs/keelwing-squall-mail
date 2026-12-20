function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createSquallState(sortie, rule, spawn) {
  const active = Boolean(rule?.squallActive);
  const hdg = spawn?.heading ?? 0;
  // Squall front sweeps inward from starboard-ahead flank
  const nx = Math.sin(hdg - 1.18);
  const nz = Math.cos(hdg - 1.18);
  const startOffset = active ? 840 : 9999;
  const planeX = (spawn?.x ?? 0) - nx * startOffset;
  const planeZ = (spawn?.z ?? 0) - nz * startOffset;

  return {
    active,
    planeX,
    planeZ,
    nx,
    nz,
    speedMps: rule?.squallSpeedMps ?? 0,
    distanceM: startOffset,
    etaSec: active ? Math.round(startOffset / Math.max(1, rule.squallSpeedMps)) : null,
    intensity: 0,
    crosswindMps: 0,
    downdraftMps: 0,
    visibility: rule?.visibilityKm ?? 16,
    lightningFlash: 0,
    rainDensity: 0,
    clock: 0,
  };
}

export function sampleSquallAt(squall, x, z, rule) {
  if (!squall.active) {
    return {
      distanceM: 9999,
      intensity: 0,
      crosswindMps: 0,
      downdraftMps: 0,
      rainDensity: 0,
    };
  }
  // Signed distance: > 0 means clear air ahead of squall wall; <= 0 inside storm
  const signedDist = (x - squall.planeX) * squall.nx + (z - squall.planeZ) * squall.nz;
  const intensity = clamp(1 - signedDist / 340, 0, 1);
  return {
    distanceM: signedDist,
    intensity,
    crosswindMps: intensity * (rule?.windBaseMps ?? 6) * 1.45,
    downdraftMps: intensity * 3.1,
    rainDensity: clamp(intensity * 1.15, 0, 1),
  };
}

export function stepSquall(squall, aircraft, rule, dt) {
  const step = clamp(dt, 0.001, 0.05);
  squall.clock += step;
  if (!squall.active) {
    squall.intensity = 0;
    squall.rainDensity = 0;
    squall.lightningFlash = 0;
    squall.crosswindMps = 0;
    squall.downdraftMps = 0;
    return squall;
  }

  squall.planeX += squall.nx * squall.speedMps * step;
  squall.planeZ += squall.nz * squall.speedMps * step;

  const sample = sampleSquallAt(squall, aircraft.x, aircraft.z, rule);
  squall.distanceM = sample.distanceM;
  squall.intensity = sample.intensity;
  squall.crosswindMps = sample.crosswindMps;
  squall.downdraftMps = sample.downdraftMps;
  squall.rainDensity = sample.rainDensity;
  squall.visibility = Math.max(2.2, (rule.visibilityKm ?? 9) * (1 - squall.intensity * 0.65));

  const closure = Math.max(
    2.5,
    squall.speedMps - (aircraft.vx * squall.nx + aircraft.vz * squall.nz),
  );
  squall.etaSec = squall.distanceM > 0 ? Math.ceil(squall.distanceM / closure) : 0;

  // Deterministic pulse lightning near storm core
  const pulse = Math.sin(squall.clock * 7.3) * Math.sin(squall.clock * 3.1);
  squall.lightningFlash = squall.intensity > 0.45 && pulse > 0.92 ? (pulse - 0.92) * 12 : 0;

  return squall;
}

import { clamp } from './math.js';

export const FT_PER_M = 3.28084;
export const KT_PER_MPS = 1.94384;
export const FPM_PER_MPS = 196.85;
export const GROUND_EFFECT_ALT_FT = 120;
export const HIGH_ALT_PENALTY_FT = 800;

const GRAVITY = 9.81;

export function createAircraftState(airframe, spawn) {
  const cruiseMps = airframe.cruiseKt / KT_PER_MPS;
  const hdg = spawn.heading ?? 0;
  return {
    x: spawn.x ?? 0,
    y: spawn.y ?? 42,
    z: spawn.z ?? 0,
    vx: Math.sin(hdg) * cruiseMps,
    vy: 0,
    vz: Math.cos(hdg) * cruiseMps,
    heading: hdg,
    pitch: 0.02,
    roll: 0,
    throttle: 0.72,
    targetThrottle: 0.72,
    flaps: 0,
    airbrake: false,
    fuel: airframe.fuelCap,
    fuelPct: 100,
    fuelBurnPerSec: 0,
    fuelSavedInGe: 0,
    airspeedMps: cruiseMps,
    airspeedKt: airframe.cruiseKt,
    altitudeFt: (spawn.y ?? 42) * FT_PER_M,
    vsiFpm: 0,
    headingDeg: ((hdg * 180) / Math.PI + 360) % 360,
    aoaDeg: 2.2,
    inGroundEffect: false,
    groundEffectFactor: 0,
    sprayIntensity: 0,
    stallWarning: false,
    overspeedWarning: false,
    fuelBingo: false,
    propAngle: 0,
    engineTemp: 0.62,
    manifold: 0.72,
    aileron: 0,
    elevator: 0,
    rudder: 0,
    onWater: false,
  };
}

export function stepFlightPhysics(state, input, airframe, weather, world, dt) {
  const step = clamp(dt, 0.001, 0.05);

  // Throttle & control surface smoothing
  if (input.throttleDelta) {
    state.targetThrottle = clamp(state.targetThrottle + input.throttleDelta * step * 0.75, 0, 1);
  }
  if (state.fuel <= 0.01) {
    state.targetThrottle = 0;
  }
  state.throttle += (state.targetThrottle - state.throttle) * Math.min(1, step * 5.0);
  state.manifold += (state.throttle - state.manifold) * Math.min(1, step * 3.5);
  state.engineTemp += ((0.35 + state.manifold * 0.55) - state.engineTemp) * Math.min(1, step * 0.9);
  state.propAngle = (state.propAngle + (14 + state.manifold * 44) * step) % (Math.PI * 2);

  const rollInput = clamp(input.roll ?? 0, -1, 1);
  const pitchInput = clamp(input.pitch ?? 0, -1, 1);
  const yawInput = clamp(input.yaw ?? 0, -1, 1);

  state.aileron += (rollInput - state.aileron) * Math.min(1, step * 10);
  state.elevator += (pitchInput - state.elevator) * Math.min(1, step * 10);
  state.rudder += (yawInput - state.rudder) * Math.min(1, step * 10);

  // Authority stays crisp even during low-speed flare
  const speedRatio = clamp(state.airspeedKt / airframe.cruiseKt, 0.52, 1.35);
  state.roll = clamp(state.roll + state.aileron * airframe.rollRate * speedRatio * step, -1.15, 1.15);
  if (Math.abs(rollInput) < 0.05) {
    // Natural wing dihedral self-righting tendency
    state.roll *= Math.max(0, 1 - airframe.wingDihedral * 4.5 * step);
  }

  state.pitch = clamp(state.pitch + state.elevator * airframe.pitchRate * speedRatio * step, -0.68, 0.74);
  if (Math.abs(pitchInput) < 0.05) {
    state.pitch += (0.015 - state.pitch) * Math.min(1, step * 0.65);
  }

  // Coordinated turn yaw from bank + rudder input
  const bankTurnRate = Math.sin(state.roll) * 0.64 * clamp(airframe.cruiseKt / Math.max(42, state.airspeedKt), 0.7, 1.3);
  state.heading = (state.heading + (bankTurnRate + state.rudder * 0.52) * step + Math.PI * 2) % (Math.PI * 2);

  // Forward flight vector
  const cosP = Math.cos(state.pitch);
  const fx = Math.sin(state.heading) * cosP;
  const fy = Math.sin(state.pitch);
  const fz = Math.cos(state.heading) * cosP;

  // Ambient wind + thermals + squall shear
  const windMps = (weather.windBaseMps ?? 2) + Math.sin(state.x * 0.004 + state.z * 0.003) * (weather.gustMps ?? 0);
  const windAngle = weather.crosswindAngle ?? 0.9;
  const windX = Math.sin(windAngle) * windMps + (weather.squallWindX ?? 0);
  const windZ = Math.cos(windAngle) * windMps + (weather.squallWindZ ?? 0);

  let thermalVy = -(weather.squallDowndraft ?? 0);
  if (world?.thermals?.length) {
    for (let i = 0; i < world.thermals.length; i++) {
      const th = world.thermals[i];
      const d = Math.hypot(state.x - th.x, state.z - th.z);
      if (d < th.radius) {
        thermalVy += th.strength * (1 - d / th.radius);
      }
    }
  }

  // Relative airspeed along nose
  const relVx = state.vx - windX;
  const relVy = state.vy - thermalVy;
  const relVz = state.vz - windZ;
  const airspeedMps = Math.max(6, Math.hypot(relVx, relVy, relVz));
  const airspeedKt = airspeedMps * KT_PER_MPS;

  // Ground effect (< 120 ft)
  const altitudeFt = Math.max(0, state.y * FT_PER_M);
  const inGe = altitudeFt < GROUND_EFFECT_ALT_FT;
  const geFactor = inGe ? clamp(1 - altitudeFt / GROUND_EFFECT_ALT_FT, 0, 1) : 0;

  // Angle of attack approximation
  const flightPitch = Math.asin(clamp(relVy / airspeedMps, -0.95, 0.95));
  const aoaRad = clamp(state.pitch - flightPitch, -0.45, 0.55);
  const aoaDeg = (aoaRad * 180) / Math.PI;

  // Mass & aerodynamics
  const mass = airframe.massKg * (weather.massMult ?? 1.0);
  const stallMps = airframe.stallKt / KT_PER_MPS;
  const flapLiftBonus = state.flaps === 30 ? 0.34 : state.flaps === 15 ? 0.18 : 0;
  const flapDrag = state.flaps === 30 ? 0.036 : state.flaps === 15 ? 0.016 : 0;
  const brakeDrag = state.airbrake ? 0.058 : 0;

  const q = 0.5 * 1.225 * airspeedMps * airspeedMps;
  const wingArea = 34;
  const stallDrop = airspeedKt < airframe.stallKt ? clamp((airframe.stallKt - airspeedKt) / 14, 0, 0.65) : 0;
  const cl = (airframe.liftCoeff * (0.48 + aoaRad * 2.4) + flapLiftBonus) * (1 - stallDrop);
  const liftN = q * wingArea * Math.max(0, cl) * (1 + geFactor * 0.24) * Math.cos(state.roll);

  const cd = (airframe.dragCoeff + flapDrag + brakeDrag + aoaRad * aoaRad * 0.35) * (1 - geFactor * 0.18);
  const dragN = q * wingArea * cd;
  const thrustN = state.fuel > 0 ? airframe.thrustMax * (0.14 + state.manifold * 0.92) : 0;

  // Directional velocity alignment toward nose (weathervane stability)
  const alignRate = clamp(airspeedMps / Math.max(12, stallMps), 0.7, 2.2) * 1.55;
  const targetVx = fx * airspeedMps + windX * 0.42;
  const targetVz = fz * airspeedMps + windZ * 0.42;

  const ax = ((thrustN - dragN) * fx) / mass + (targetVx - state.vx) * alignRate;
  const az = ((thrustN - dragN) * fz) / mass + (targetVz - state.vz) * alignRate;
  const ay =
    (liftN + thrustN * fy - dragN * fy) / mass -
    GRAVITY +
    (thermalVy - state.vy * 0.35) * 0.85;

  state.vx += ax * step;
  state.vy += ay * step;
  state.vz += az * step;

  // Soft ceiling & gentle cruise damping
  if (state.y > 680 && state.vy > 0) state.vy *= 0.92;

  state.x += state.vx * step;
  state.y = Math.max(0.4, state.y + state.vy * step);
  state.z += state.vz * step;

  // Recompute telemetry
  const postSpeed = Math.hypot(state.vx - windX * 0.4, state.vy, state.vz - windZ * 0.4);
  state.airspeedMps = postSpeed;
  state.airspeedKt = postSpeed * KT_PER_MPS;
  state.altitudeFt = Math.max(0, state.y * FT_PER_M);
  state.vsiFpm = state.vy * FPM_PER_MPS;
  state.headingDeg = ((state.heading * 180) / Math.PI + 360) % 360;
  state.aoaDeg = aoaDeg;
  state.inGroundEffect = state.altitudeFt < GROUND_EFFECT_ALT_FT;
  state.groundEffectFactor = state.inGroundEffect ? clamp(1 - state.altitudeFt / GROUND_EFFECT_ALT_FT, 0, 1) : 0;
  state.sprayIntensity = state.inGroundEffect
    ? clamp(state.groundEffectFactor * (0.45 + 0.55 * clamp(state.airspeedKt / 95, 0, 1.1)), 0, 1)
    : 0;
  state.stallWarning = state.airspeedKt < airframe.stallKt + 5 && state.y > 3.5;
  state.overspeedWarning = state.airspeedKt > airframe.redlineKt;

  // Fuel burn: 28% saving in Ground Effect (<120 ft), penalty above 800 ft
  const baseBurn = 0.28 * airframe.burnRate * (0.28 + state.manifold * 0.88);
  const altMult = state.inGroundEffect
    ? 0.72
    : state.altitudeFt > HIGH_ALT_PENALTY_FT
      ? 1 + Math.min(0.24, (state.altitudeFt - HIGH_ALT_PENALTY_FT) / 2200)
      : 1.0;
  const burnPerSec = baseBurn * altMult;
  if (state.inGroundEffect) {
    state.fuelSavedInGe += baseBurn * 0.28 * step;
  }
  state.fuelBurnPerSec = burnPerSec;
  state.fuel = Math.max(0, state.fuel - burnPerSec * step);
  state.fuelPct = (state.fuel / airframe.fuelCap) * 100;
  state.fuelBingo = state.fuelPct <= 30;

  return state;
}

export function computeFuelRangeM(aircraft, airframe, weather) {
  const baseBurn = 0.28 * airframe.burnRate * (0.28 + (aircraft.manifold ?? 0.6) * 0.88);
  const altMult = aircraft.inGroundEffect
    ? 0.72
    : (aircraft.altitudeFt ?? 150) > HIGH_ALT_PENALTY_FT
      ? 1 + Math.min(0.24, (aircraft.altitudeFt - HIGH_ALT_PENALTY_FT) / 2200)
      : 1.0;
  const burn = Math.max(0.06, baseBurn * altMult * (weather?.massMult ?? 1));
  const windPenalty = Math.max(0.75, 1 - (weather?.windBaseMps ?? 2) * 0.012);
  const speed = Math.max(18, aircraft.airspeedMps || airframe.cruiseKt / KT_PER_MPS) * windPenalty;
  return (aircraft.fuel / burn) * speed;
}

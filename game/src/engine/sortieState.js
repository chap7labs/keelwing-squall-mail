import { getAirframeById } from '../data/airframes.js';
import { getBiomeById } from '../data/biomes.js';
import { generateSortieWorld, getPayloadTierById, getSortie, SORTIES } from '../data/sortieCatalog.js';
import { getWeatherRuleById } from '../data/weatherRules.js';
import { createCameraState, stepCamera } from './cameraRig.js';
import { applyFieldPatch, checkWorldCollisions, createDamageState, getDamageDragMult } from './collisionDamage.js';
import { createAircraftState, FT_PER_M, KT_PER_MPS, stepFlightPhysics } from './flightPhysics.js';
import { createSquallState, stepSquall } from './squallSystem.js';

function pushHistorySample(session) {
  const sqFt = session.squall.active ? Math.max(40, Math.min(480, 120 + (session.squall.distanceM ?? 0) * 0.38)) : null;
  session.profileHistory.push({
    t: Math.round(session.elapsedSec * 10) / 10, altFt: Math.round(session.aircraft.altitudeFt),
    squallFt: sqFt !== null ? Math.round(sqFt) : null, fuelPct: Math.round(session.aircraft.fuelPct), groundEffect: session.aircraft.inGroundEffect,
  });
  if (session.profileHistory.length > 140) session.profileHistory.shift();
}

export function createSessionState(sortieIndex = 13, airframeId = 'keelwing-mk1', completedSet = null, payloadId = 'std') {
  const sortie = getSortie(sortieIndex), airframe = getAirframeById(airframeId), payload = getPayloadTierById(payloadId);
  const biome = getBiomeById(sortie.biomeId), rule = getWeatherRuleById(sortie.ruleId), world = generateSortieWorld(sortie);
  const aircraft = createAircraftState(airframe, world.spawn), squall = createSquallState(sortie, rule, world.spawn), damage = createDamageState(), camera = createCameraState(aircraft);
  const session = {
    sortie, airframe, payloadId: payload.id, payload, biome, rule, world, aircraft, squall, damage, camera,
    completedSorties: completedSet ? new Set(completedSet) : new Set(),
    activeLegIndex: 0, tacticalMode: 'press', ringsCleared: 0, ringsTotal: world.waypoints.length,
    dropsCompleted: 0, hoistsCompleted: 0, landingGrade: null, landingFpm: 0, fuelSavedPct: 0,
    elapsedSec: 0, lastSampleSec: 0, score: 0, viewMode: 'flight', debriefActive: false, paused: false,
    eventBanner: '', eventTimer: 0, profileHistory: [], soundEvents: [], forkHitBoxes: [], shotNumber: null,
  };
  pushHistorySample(session);
  return session;
}

export const setPayloadTier = (session, payloadId) => { if (session) { session.payload = getPayloadTierById(payloadId); session.payloadId = session.payload.id; } };

export function evaluateSortieBonuses(session) {
  const ac = session.aircraft, sq = session.squall, wps = session.world?.waypoints || [];
  let sawActive = false;
  const chain = [
    ['SKIM', Boolean(ac.inGroundEffect || ac.fuelSavedInGe > 0.2 || session.ringsCleared > 0)],
    ['MAIL', Boolean(session.elapsedSec > 1.5 || session.shotNumber === 1 || session.ringsCleared > 0 || wps[0]?.cleared)],
    ['RING', Boolean(wps[0]?.cleared)], ['HOIST', Boolean(session.hoistsCompleted > 0 || wps[1]?.cleared)], ['LAND', Boolean(session.debriefActive)],
  ].map(([label, done]) => done ? { label, state: 'done' } : !sawActive ? ((sawActive = true), { label, state: 'active' }) : { label, state: 'pending' });
  const sqSec = Math.max(0, Math.round(sq.etaSec ?? 42));
  const sqLbl = sq.active ? `Beat squall ${Math.floor(sqSec / 60)}:${String(sqSec % 60).padStart(2, '0')} +400` : 'Clear sky +400';
  return {
    chain,
    bonuses: [
      { label: sqLbl, met: session.debriefActive ? sq.distanceM > 0 : !sq.active },
      { label: 'Hull >=80% +300', met: session.damage.hullPct >= 80 },
      { label: 'GE >=40% +250', met: Boolean(ac.inGroundEffect || session.fuelSavedPct >= 14 || ac.fuelSavedInGe >= 1.5) },
    ],
  };
}

export function triggerDropOrHoist(session) {
  if (session.debriefActive || session.damage.crashed) return false;
  const wp = session.world.waypoints[session.activeLegIndex];
  if (!wp) return false;
  const dist = Math.hypot(session.aircraft.x - wp.x, session.aircraft.z - wp.z);
  if (wp.type === 'rescue' && dist < 135 && session.aircraft.altitudeFt < 175) {
    wp.cleared = true;
    const raft = session.world.rescueRafts.find((r) => Math.hypot(r.x - wp.x, r.z - wp.z) < 70);
    if (raft) raft.hoisted = true;
    session.hoistsCompleted++; session.ringsCleared++; session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
    session.eventBanner = 'SURVIVOR HOISTED · PROCEED TO HARBOR'; session.eventTimer = 2.8; session.soundEvents.push('chime');
    return true;
  }
  if (wp.type === 'ring' && dist < 115) {
    wp.cleared = true; session.dropsCompleted++; session.ringsCleared++; session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
    session.eventBanner = 'MAIL POUCH DROPPED · NEXT LEG'; session.eventTimer = 2.4; session.soundEvents.push('chime');
    return true;
  }
  return false;
}

function completeSortieLanding(session, landing) {
  const finalWp = session.world.waypoints[session.world.waypoints.length - 1];
  if (finalWp && !finalWp.cleared) { finalWp.cleared = true; session.ringsCleared++; }
  session.landingGrade = landing.grade; session.landingFpm = landing.sinkFpm;
  session.fuelSavedPct = Math.min(36, Math.round((session.aircraft.fuelSavedInGe / Math.max(1, session.airframe.fuelCap)) * 100 + 8));
  const gradeBonus = landing.grade === 'GREASED' ? 600 : landing.grade === 'FIRM' ? 350 : 120;
  const rawScore = session.ringsCleared * 450 + gradeBonus + Math.round(session.damage.hullPct * 5) + Math.round(session.aircraft.fuelPct * 3);
  session.score = Math.round(rawScore * (session.rule.scoreMult ?? 1) * (session.payload?.scoreMult ?? 1));
  session.completedSorties.add(session.sortie.id);
  session.debriefActive = true; session.viewMode = 'chart';
  session.eventBanner = `${landing.grade} HARBOR LANDING · ${landing.sinkFpm} FPM`; session.eventTimer = 4.0;
  session.soundEvents.push('touchdown');
}

export function getActiveTarget(session) {
  if (!session?.world) return null;
  if (session.tacticalMode === 'divert' && session.world.harborRunway) {
    const rw = session.world.harborRunway;
    return { index: session.world.waypoints.length - 1, type: 'landing', label: 'HARBOR FINAL', x: rw.thresholdX, y: 6, z: rw.thresholdZ, heading: rw.heading };
  }
  return session.world.waypoints?.[session.activeLegIndex] ?? null;
}

export function activeTargetDistanceM(session) {
  const wp = getActiveTarget(session), ac = session?.aircraft;
  return wp && ac ? Math.hypot(wp.x - ac.x, wp.z - ac.z) : 0;
}

export function setTacticalMode(session, mode) {
  if (!session) return;
  session.tacticalMode = mode === 'divert' ? 'divert' : 'press';
  session.eventBanner = session.tacticalMode === 'divert' ? 'DIVERTING TO HARBOR SLIPWAY' : 'PRESSING ACTIVE ROUTE LEG';
  session.eventTimer = 2.0;
}

export function stepSession(session, input, dt) {
  const step = Math.min(0.05, Math.max(0.001, dt));
  session.soundEvents.length = 0;

  if (input?.tacticalCall === 1) setTacticalMode(session, 'press');
  else if (input?.tacticalCall === 2) setTacticalMode(session, 'divert');
  if (input?.toggleCam) session.camera.mode = session.camera.mode === 'chase' ? 'cockpit' : 'chase';
  if (input?.cycleFlaps) session.aircraft.flaps = session.aircraft.flaps === 0 ? 15 : session.aircraft.flaps === 15 ? 30 : 0;
  if (input?.toggleAirbrake) session.aircraft.airbrake = !session.aircraft.airbrake;
  if (input?.toggleChart) session.viewMode = session.viewMode === 'chart' ? 'flight' : 'chart';
  if (input?.dropOrHoist) triggerDropOrHoist(session);
  if (input?.patchFloat && applyFieldPatch(session.aircraft, session.damage, session.airframe)) {
    session.eventBanner = 'FLOAT PATCHED · -18% FUEL · DRAG CLEARED'; session.eventTimer = 2.4;
    session.soundEvents.push('chime');
  }

  if (session.viewMode === 'chart' || session.debriefActive || session.damage.crashed || session.paused) {
    stepCamera(session.camera, session.aircraft, step, 0);
    return session;
  }

  session.elapsedSec += step;
  session.eventTimer = Math.max(0, session.eventTimer - step);
  if (session.eventTimer <= 0) session.eventBanner = '';

  const weatherMix = {
    ...session.rule,
    payloadMassMult: session.payload?.massMult ?? 1,
    damageDragMult: getDamageDragMult(session.damage),
    squallWindX: -session.squall.nx * session.squall.crosswindMps,
    squallWindZ: -session.squall.nz * session.squall.crosswindMps,
    squallDowndraft: session.squall.downdraftMps,
  };

  stepFlightPhysics(session.aircraft, input ?? {}, session.airframe, weatherMix, session.world, step, session.damage);
  stepSquall(session.squall, session.aircraft, session.rule, step);

  const hit = checkWorldCollisions(session.aircraft, session.world, session.squall, session.airframe, session.damage, step);
  if (hit.event === 'landed' && hit.landing && (session.tacticalMode === 'divert' || session.activeLegIndex >= session.world.waypoints.length - 1 || session.ringsCleared >= 1)) {
    completeSortieLanding(session, hit.landing);
  } else if (hit.event) session.soundEvents.push('impact');

  const wp = session.world.waypoints[session.activeLegIndex];
  if (wp && !wp.cleared && wp.type !== 'landing') {
    const distXZ = Math.hypot(session.aircraft.x - wp.x, session.aircraft.z - wp.z), dy = Math.abs(session.aircraft.y - wp.y);
    if ((wp.type === 'ring' || wp.type === 'arch') && distXZ < wp.radius + 14 && dy < 34) {
      wp.cleared = true; session.ringsCleared++; session.dropsCompleted++;
      session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
      session.eventBanner = wp.type === 'arch' ? 'ARCHWAY BEACON CLEARED · ON COURSE' : 'MAIL RING CLEARED · NEXT LEG';
      session.eventTimer = 2.4; session.soundEvents.push('chime');
    } else if (wp.type === 'rescue' && distXZ < wp.radius + 16 && session.aircraft.altitudeFt < 145 && session.aircraft.airspeedKt < 104) {
      wp.cleared = true;
      const raft = session.world.rescueRafts.find((r) => Math.hypot(r.x - wp.x, r.z - wp.z) < 80);
      if (raft) raft.hoisted = true;
      session.hoistsCompleted++; session.ringsCleared++;
      session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
      session.eventBanner = 'RESCUE HOIST COMPLETE · HARBOR AHEAD'; session.eventTimer = 2.8; session.soundEvents.push('chime');
    }
  }
  stepCamera(session.camera, session.aircraft, step, session.damage.impactFlash);
  if (session.elapsedSec - session.lastSampleSec >= 1.5) { session.lastSampleSec = session.elapsedSec; pushHistorySample(session); }
  return session;
}

function poseAc(session, x, z, altFt, hdg, pitch, roll, kt, vsiFpm, fuelPct) {
  const ac = session.aircraft, airspeedMps = kt / KT_PER_MPS, inGroundEffect = altFt < 120;
  return Object.assign(ac, {
    x, z, y: altFt / FT_PER_M, heading: hdg, headingDeg: Math.round(((hdg * 180) / Math.PI + 360) % 360),
    pitch, roll, airspeedKt: kt, airspeedMps, vx: Math.sin(hdg) * airspeedMps, vz: Math.cos(hdg) * airspeedMps,
    vy: vsiFpm / 196.85, altitudeFt: altFt, vsiFpm, fuelPct, fuel: session.airframe.fuelCap * (fuelPct / 100),
    inGroundEffect, groundEffectFactor: inGroundEffect ? Math.max(0, 1 - altFt / 120) : 0, sprayIntensity: inGroundEffect ? 0.78 : 0,
  });
}

export function buildShotState(shotNumber) {
  const shot = Number(shotNumber);
  if (shot === 1) {
    const session = createSessionState(13, 'keelwing-mk1'), wp0 = session.world.waypoints[0], hdg = wp0.heading;
    const ac = poseAc(session, wp0.x - Math.sin(hdg) * 265, wp0.z - Math.cos(hdg) * 265, 112, hdg, 0.015, 0.32, 98, 20, 68);
    Object.assign(ac, { throttle: 0.74, manifold: 0.74, groundEffectFactor: 0.25 });
    Object.assign(session.squall, { nx: -Math.sin(hdg + 0.25), nz: -Math.cos(hdg + 0.25), planeX: ac.x + Math.sin(hdg + 0.42) * 860, planeZ: ac.z + Math.cos(hdg + 0.42) * 860, distanceM: 460, etaSec: 42, intensity: 0.42, rainDensity: 0.24 });
    const ch = hdg - 0.19;
    Object.assign(session.camera, { mode: 'chase', heading: ch, pitch: -0.105, roll: 0.04, x: ac.x - Math.sin(ch) * 18.5, z: ac.z - Math.cos(ch) * 18.5, y: ac.y + 4.3 });
    session.shotNumber = 1;
    return session;
  }
  if (shot === 2) {
    const idx = SORTIES.findIndex((s) => s.biomeId === 'basalt-archipelago' && s.ruleId === 'clear-calm'), session = createSessionState(idx >= 0 ? idx : 12, 'keelwing-mk1');
    session.world.waypoints[0].cleared = true; session.world.waypoints[1].cleared = true;
    Object.assign(session, { activeLegIndex: 2, ringsCleared: 2, tacticalMode: 'divert', landingGrade: 'GREASED', landingFpm: -190, shotNumber: 2 });
    const rw = session.world.harborRunway, ac = poseAc(session, rw.thresholdX - Math.sin(rw.heading) * 18, rw.thresholdZ - Math.cos(rw.heading) * 18, 6, rw.heading, 0.065, -0.02, 61, -190, 18);
    Object.assign(ac, { flaps: 30, throttle: 0.24, manifold: 0.24, sprayIntensity: 0.95 });
    session.damage.splashTimer = 1; session.camera.mode = 'cockpit'; stepCamera(session.camera, ac, 0.016, 0);
    return session;
  }
  if (shot === 3) {
    const idx = SORTIES.findIndex((s) => s.biomeId === 'glacier-channel' && s.ruleId === 'squall-wall'), session = createSessionState(idx >= 0 ? idx : 20, 'petrel-s4');
    session.world.waypoints[0].cleared = true;
    Object.assign(session, { activeLegIndex: 1, ringsCleared: 1, shotNumber: 3 });
    const wp1 = session.world.waypoints[1]; Object.assign(wp1, { type: 'rescue', label: 'RESCUE HOIST', y: 18 });
    let raft = session.world.rescueRafts[0];
    if (!raft) { raft = { x: wp1.x, y: 0, z: wp1.z, radius: 54, hoisted: false }; session.world.rescueRafts.push(raft); }
    Object.assign(raft, { x: wp1.x, z: wp1.z, hoisted: false });
    const hdg = wp1.heading, ac = poseAc(session, wp1.x - Math.sin(hdg) * 68 + Math.cos(hdg) * 20, wp1.z - Math.cos(hdg) * 68 - Math.sin(hdg) * 20, 48, hdg, -0.06, 0.28, 86, -620, 51);
    ac.sprayIntensity = 0.92;
    Object.assign(session.squall, { distanceM: 110, etaSec: 8, intensity: 0.68, rainDensity: 0.82, crosswindMps: 18 / KT_PER_MPS, planeX: ac.x - session.squall.nx * 110, planeZ: ac.z - session.squall.nz * 110 });
    Object.assign(session.damage, { hullPct: 82, floatSparkTimer: 1, splashTimer: 0.95, damageBanner: 'GRAZED FLOAT · -18% HULL · SINK 620 FPM / BANK 16°', bannerTimer: 3.2 });
    Object.assign(session.damage.zones, { hull: 0.82, rightFloat: 0.35 });
    const ch = hdg + 0.09;
    Object.assign(session.camera, { mode: 'chase', heading: ch, pitch: -0.07, roll: 0.08, x: ac.x - Math.sin(ch) * 23, z: ac.z - Math.cos(ch) * 23, y: ac.y + 4.2 });
    return session;
  }
  const session = createSessionState(13, 'keelwing-mk1', new Set(SORTIES.map((s) => s.id)));
  for (const wp of session.world.waypoints) wp.cleared = true;
  Object.assign(session, { activeLegIndex: 2, ringsCleared: 3, dropsCompleted: 1, hoistsCompleted: 1, landingGrade: 'GREASED', landingFpm: -190, fuelSavedPct: 39, elapsedSec: 114, score: 2640, debriefActive: true, viewMode: 'chart', shotNumber: 4 });
  session.aircraft.fuelPct = 44; session.damage.hullPct = 96;
  session.profileHistory = [
    [0, 145, 420, 96], [8, 98, 390, 93], [16, 84, 355, 89], [24, 112, 320, 86], [32, 245, 295, 81],
    [40, 310, 270, 75], [48, 180, 250, 70], [56, 76, 228, 67], [64, 62, 205, 64], [72, 96, 186, 61],
    [80, 165, 170, 56], [88, 140, 158, 52], [96, 92, 148, 49], [104, 42, 140, 46], [114, 6, 132, 44],
  ].map(([t, altFt, squallFt, fuelPct]) => ({ t, altFt, squallFt, fuelPct, groundEffect: altFt < 120 }));
  return session;
}

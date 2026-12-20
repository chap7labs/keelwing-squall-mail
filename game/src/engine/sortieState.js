import { getAirframeById } from '../data/airframes.js';
import { getBiomeById } from '../data/biomes.js';
import { generateSortieWorld, getSortie, SORTIES } from '../data/sortieCatalog.js';
import { getWeatherRuleById } from '../data/weatherRules.js';
import { createCameraState, stepCamera } from './cameraRig.js';
import { checkWorldCollisions, createDamageState } from './collisionDamage.js';
import {
  createAircraftState,
  FT_PER_M,
  KT_PER_MPS,
  stepFlightPhysics,
} from './flightPhysics.js';
import { createSquallState, stepSquall } from './squallSystem.js';

function pushHistorySample(session) {
  const squallFt = session.squall.active
    ? Math.max(40, Math.min(480, 120 + (session.squall.distanceM ?? 0) * 0.38))
    : null;
  session.profileHistory.push({
    t: Math.round(session.elapsedSec * 10) / 10,
    altFt: Math.round(session.aircraft.altitudeFt),
    squallFt: squallFt !== null ? Math.round(squallFt) : null,
    groundEffect: session.aircraft.inGroundEffect,
  });
  if (session.profileHistory.length > 140) {
    session.profileHistory.shift();
  }
}

export function createSessionState(sortieIndex = 13, airframeId = 'keelwing-mk1', completedSet = null) {
  const sortie = getSortie(sortieIndex);
  const airframe = getAirframeById(airframeId);
  const biome = getBiomeById(sortie.biomeId);
  const rule = getWeatherRuleById(sortie.ruleId);
  const world = generateSortieWorld(sortie);
  const aircraft = createAircraftState(airframe, world.spawn);
  const squall = createSquallState(sortie, rule, world.spawn);
  const damage = createDamageState();
  const camera = createCameraState(aircraft);

  const session = {
    sortie,
    airframe,
    biome,
    rule,
    world,
    aircraft,
    squall,
    damage,
    camera,
    completedSorties: completedSet ? new Set(completedSet) : new Set(),
    activeLegIndex: 0,
    ringsCleared: 0,
    ringsTotal: world.waypoints.length,
    dropsCompleted: 0,
    hoistsCompleted: 0,
    landingGrade: null,
    landingFpm: 0,
    fuelSavedPct: 0,
    elapsedSec: 0,
    lastSampleSec: 0,
    score: 0,
    viewMode: 'flight',
    debriefActive: false,
    paused: false,
    eventBanner: '',
    eventTimer: 0,
    profileHistory: [],
    soundEvents: [],
    shotNumber: null,
  };

  pushHistorySample(session);
  return session;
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
    session.hoistsCompleted++;
    session.ringsCleared++;
    session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
    session.eventBanner = 'SURVIVOR HOISTED · PROCEED TO HARBOR';
    session.eventTimer = 2.8;
    session.soundEvents.push('chime');
    return true;
  }

  if (wp.type === 'ring' && dist < 115) {
    wp.cleared = true;
    session.dropsCompleted++;
    session.ringsCleared++;
    session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
    session.eventBanner = 'MAIL POUCH DROPPED · NEXT LEG';
    session.eventTimer = 2.4;
    session.soundEvents.push('chime');
    return true;
  }
  return false;
}

function completeSortieLanding(session, landing) {
  const finalWp = session.world.waypoints[session.world.waypoints.length - 1];
  if (finalWp && !finalWp.cleared) {
    finalWp.cleared = true;
    session.ringsCleared++;
  }
  session.landingGrade = landing.grade;
  session.landingFpm = landing.sinkFpm;
  session.fuelSavedPct = Math.min(
    36,
    Math.round((session.aircraft.fuelSavedInGe / Math.max(1, session.airframe.fuelCap)) * 100 + 8),
  );
  const gradeBonus = landing.grade === 'GREASED' ? 600 : landing.grade === 'FIRM' ? 350 : 120;
  const rawScore =
    session.ringsCleared * 450 +
    gradeBonus +
    Math.round(session.damage.hullPct * 5) +
    Math.round(session.aircraft.fuelPct * 3);
  session.score = Math.round(rawScore * (session.rule.scoreMult ?? 1));
  session.completedSorties.add(session.sortie.id);
  session.debriefActive = true;
  session.viewMode = 'chart';
  session.eventBanner = `${landing.grade} HARBOR LANDING · ${landing.sinkFpm} FPM`;
  session.eventTimer = 4.0;
  session.soundEvents.push('touchdown');
}

export function stepSession(session, input, dt) {
  const step = Math.min(0.05, Math.max(0.001, dt));
  session.soundEvents.length = 0;

  if (input?.toggleCam) {
    session.camera.mode = session.camera.mode === 'chase' ? 'cockpit' : 'chase';
  }
  if (input?.cycleFlaps) {
    session.aircraft.flaps = session.aircraft.flaps === 0 ? 15 : session.aircraft.flaps === 15 ? 30 : 0;
  }
  if (input?.toggleAirbrake) {
    session.aircraft.airbrake = !session.aircraft.airbrake;
  }
  if (input?.toggleChart) {
    session.viewMode = session.viewMode === 'chart' ? 'flight' : 'chart';
  }
  if (input?.dropOrHoist) {
    triggerDropOrHoist(session);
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
    squallWindX: -session.squall.nx * session.squall.crosswindMps,
    squallWindZ: -session.squall.nz * session.squall.crosswindMps,
    squallDowndraft: session.squall.downdraftMps,
  };

  stepFlightPhysics(session.aircraft, input ?? {}, session.airframe, weatherMix, session.world, step);
  stepSquall(session.squall, session.aircraft, session.rule, step);

  const hit = checkWorldCollisions(
    session.aircraft,
    session.world,
    session.squall,
    session.airframe,
    session.damage,
    step,
  );
  if (hit.event === 'landed' && hit.landing) {
    if (session.activeLegIndex >= session.world.waypoints.length - 1 || session.ringsCleared >= 1) {
      completeSortieLanding(session, hit.landing);
    }
  } else if (hit.event) {
    session.soundEvents.push('impact');
  }

  // Objective proximity checks
  const wp = session.world.waypoints[session.activeLegIndex];
  if (wp && !wp.cleared && wp.type !== 'landing') {
    const distXZ = Math.hypot(session.aircraft.x - wp.x, session.aircraft.z - wp.z);
    const dy = Math.abs(session.aircraft.y - wp.y);
    if (wp.type === 'ring' || wp.type === 'arch') {
      if (distXZ < wp.radius + 14 && dy < 34) {
        wp.cleared = true;
        session.ringsCleared++;
        session.dropsCompleted++;
        session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
        session.eventBanner =
          wp.type === 'arch' ? 'ARCHWAY BEACON CLEARED · ON COURSE' : 'MAIL RING CLEARED · NEXT LEG';
        session.eventTimer = 2.4;
        session.soundEvents.push('chime');
      }
    } else if (wp.type === 'rescue') {
      if (distXZ < wp.radius + 16 && session.aircraft.altitudeFt < 145 && session.aircraft.airspeedKt < 104) {
        wp.cleared = true;
        const raft = session.world.rescueRafts.find((r) => Math.hypot(r.x - wp.x, r.z - wp.z) < 80);
        if (raft) raft.hoisted = true;
        session.hoistsCompleted++;
        session.ringsCleared++;
        session.activeLegIndex = Math.min(session.world.waypoints.length - 1, session.activeLegIndex + 1);
        session.eventBanner = 'RESCUE HOIST COMPLETE · HARBOR AHEAD';
        session.eventTimer = 2.8;
        session.soundEvents.push('chime');
      }
    }
  }

  stepCamera(session.camera, session.aircraft, step, session.damage.impactFlash);

  if (session.elapsedSec - session.lastSampleSec >= 1.5) {
    session.lastSampleSec = session.elapsedSec;
    pushHistorySample(session);
  }

  return session;
}

export function buildShotState(shotNumber) {
  const shot = Number(shotNumber);

  if (shot === 1) {
    // Shot 1: Fjord Sound x Squall Wall, Keelwing Mk.I in chase view banking toward gold ring in Ground Effect
    const session = createSessionState(13, 'keelwing-mk1');
    const wp0 = session.world.waypoints[0];
    const hdg = wp0.heading;
    const fx = Math.sin(hdg);
    const fz = Math.cos(hdg);
    const ac = session.aircraft;
    ac.x = wp0.x - fx * 265;
    ac.z = wp0.z - fz * 265;
    ac.y = 112 / FT_PER_M;
    ac.heading = hdg;
    ac.headingDeg = Math.round(((hdg * 180) / Math.PI + 360) % 360);
    ac.pitch = 0.015;
    ac.roll = 0.22;
    ac.airspeedKt = 98;
    ac.airspeedMps = 98 / KT_PER_MPS;
    ac.vx = fx * ac.airspeedMps;
    ac.vz = fz * ac.airspeedMps;
    ac.vy = 0.1;
    ac.altitudeFt = 112;
    ac.vsiFpm = 20;
    ac.fuelPct = 68;
    ac.fuel = session.airframe.fuelCap * 0.68;
    ac.inGroundEffect = true;
    ac.groundEffectFactor = 0.25;
    ac.sprayIntensity = 0.78;
    ac.throttle = 0.74;
    ac.manifold = 0.74;
    session.squall.distanceM = 560;
    session.squall.etaSec = 42;
    session.squall.intensity = 0.24;
    session.squall.rainDensity = 0.18;
    session.squall.planeX = ac.x - session.squall.nx * 255;
    session.squall.planeZ = ac.z - session.squall.nz * 255;
    session.camera.mode = 'chase';
    session.camera.heading = hdg - 0.19;
    session.camera.pitch = -0.105;
    session.camera.roll = 0.04;
    session.camera.x = ac.x - Math.sin(session.camera.heading) * 18.5;
    session.camera.z = ac.z - Math.cos(session.camera.heading) * 18.5;
    session.camera.y = ac.y + 4.3;
    session.shotNumber = 1;
    return session;
  }

  if (shot === 2) {
    // Shot 2: Basalt Archipelago cockpit final approach toward buoy-lined harbor water-runway + PAPI
    const idx = SORTIES.findIndex((s) => s.biomeId === 'basalt-archipelago' && s.ruleId === 'clear-calm');
    const session = createSessionState(idx >= 0 ? idx : 12, 'keelwing-mk1');
    session.world.waypoints[0].cleared = true;
    session.world.waypoints[1].cleared = true;
    session.activeLegIndex = 2;
    session.ringsCleared = 2;
    const rw = session.world.harborRunway;
    const fx = Math.sin(rw.heading);
    const fz = Math.cos(rw.heading);
    const ac = session.aircraft;
    ac.x = rw.thresholdX - fx * 305;
    ac.z = rw.thresholdZ - fz * 305;
    ac.y = 145 / FT_PER_M;
    ac.heading = rw.heading;
    ac.headingDeg = Math.round(((rw.heading * 180) / Math.PI + 360) % 360);
    ac.pitch = -0.048;
    ac.roll = -0.04;
    ac.flaps = 30;
    ac.airspeedKt = 74;
    ac.airspeedMps = 74 / KT_PER_MPS;
    ac.vx = fx * ac.airspeedMps;
    ac.vz = fz * ac.airspeedMps;
    ac.vy = -260 / 196.85;
    ac.altitudeFt = 145;
    ac.vsiFpm = -260;
    ac.fuelPct = 28;
    ac.fuel = session.airframe.fuelCap * 0.28;
    ac.inGroundEffect = false;
    ac.throttle = 0.42;
    ac.manifold = 0.42;
    session.camera.mode = 'cockpit';
    stepCamera(session.camera, ac, 0.016, 0);
    session.shotNumber = 2;
    return session;
  }

  if (shot === 3) {
    // Shot 3: Glacier Channel x Squall Wall, low right-bank pass past orange rescue flare raft + float graze
    const idx = SORTIES.findIndex((s) => s.biomeId === 'glacier-channel' && s.ruleId === 'squall-wall');
    const session = createSessionState(idx >= 0 ? idx : 20, 'petrel-s4');
    session.world.waypoints[0].cleared = true;
    session.activeLegIndex = 1;
    session.ringsCleared = 1;
    const wp1 = session.world.waypoints[1];
    wp1.type = 'rescue';
    wp1.label = 'RESCUE HOIST';
    wp1.y = 18;
    let raft = session.world.rescueRafts[0];
    if (!raft) {
      raft = { x: wp1.x, y: 0, z: wp1.z, radius: 54, hoisted: false };
      session.world.rescueRafts.push(raft);
    }
    raft.x = wp1.x;
    raft.z = wp1.z;
    raft.hoisted = false;
    const hdg = wp1.heading;
    const fx = Math.sin(hdg);
    const fz = Math.cos(hdg);
    const rx = Math.cos(hdg);
    const rz = -Math.sin(hdg);
    const ac = session.aircraft;
    ac.x = wp1.x - fx * 68 + rx * 20;
    ac.z = wp1.z - fz * 68 + rz * 20;
    ac.y = 48 / FT_PER_M;
    ac.heading = hdg;
    ac.headingDeg = Math.round(((hdg * 180) / Math.PI + 360) % 360);
    ac.pitch = -0.06;
    ac.roll = 0.28;
    ac.airspeedKt = 86;
    ac.airspeedMps = 86 / KT_PER_MPS;
    ac.vx = fx * ac.airspeedMps;
    ac.vz = fz * ac.airspeedMps;
    ac.vy = -620 / 196.85;
    ac.altitudeFt = 48;
    ac.vsiFpm = -620;
    ac.fuelPct = 51;
    ac.fuel = session.airframe.fuelCap * 0.51;
    ac.inGroundEffect = true;
    ac.groundEffectFactor = 0.6;
    ac.sprayIntensity = 0.92;
    session.squall.distanceM = 110;
    session.squall.etaSec = 8;
    session.squall.intensity = 0.68;
    session.squall.rainDensity = 0.82;
    session.squall.crosswindMps = 18 / KT_PER_MPS;
    session.squall.planeX = ac.x - session.squall.nx * 110;
    session.squall.planeZ = ac.z - session.squall.nz * 110;
    session.damage.hullPct = 82;
    session.damage.zones.hull = 0.82;
    session.damage.zones.rightFloat = 0.35;
    session.damage.floatSparkTimer = 1.0;
    session.damage.splashTimer = 0.95;
    session.damage.damageBanner = 'GRAZED FLOAT · -18% HULL · SINK 620 FPM / BANK 16°';
    session.damage.bannerTimer = 3.2;
    session.camera.mode = 'chase';
    session.camera.heading = hdg + 0.09;
    session.camera.pitch = -0.07;
    session.camera.roll = 0.08;
    session.camera.x = ac.x - Math.sin(session.camera.heading) * 23;
    session.camera.z = ac.z - Math.cos(session.camera.heading) * 23;
    session.camera.y = ac.y + 4.2;
    session.shotNumber = 3;
    return session;
  }

  // Shot 4: Cream Nautical Chart & Sortie Complete Debrief
  const completedAll = new Set(SORTIES.map((s) => s.id));
  const session = createSessionState(13, 'keelwing-mk1', completedAll);
  for (const wp of session.world.waypoints) wp.cleared = true;
  session.activeLegIndex = 2;
  session.ringsCleared = 3;
  session.dropsCompleted = 1;
  session.hoistsCompleted = 1;
  session.landingGrade = 'GREASED';
  session.landingFpm = -210;
  session.fuelSavedPct = 19;
  session.elapsedSec = 114;
  session.score = 2640;
  session.aircraft.fuelPct = 44;
  session.damage.hullPct = 96;
  session.debriefActive = true;
  session.viewMode = 'chart';
  session.profileHistory = [
    { t: 0, altFt: 145, squallFt: 420, groundEffect: false },
    { t: 8, altFt: 98, squallFt: 390, groundEffect: true },
    { t: 16, altFt: 84, squallFt: 355, groundEffect: true },
    { t: 24, altFt: 112, squallFt: 320, groundEffect: true },
    { t: 32, altFt: 245, squallFt: 295, groundEffect: false },
    { t: 40, altFt: 310, squallFt: 270, groundEffect: false },
    { t: 48, altFt: 180, squallFt: 250, groundEffect: false },
    { t: 56, altFt: 76, squallFt: 228, groundEffect: true },
    { t: 64, altFt: 62, squallFt: 205, groundEffect: true },
    { t: 72, altFt: 96, squallFt: 186, groundEffect: true },
    { t: 80, altFt: 165, squallFt: 170, groundEffect: false },
    { t: 88, altFt: 140, squallFt: 158, groundEffect: false },
    { t: 96, altFt: 92, squallFt: 148, groundEffect: true },
    { t: 104, altFt: 42, squallFt: 140, groundEffect: true },
    { t: 114, altFt: 6, squallFt: 132, groundEffect: true },
  ];
  session.shotNumber = 4;
  return session;
}

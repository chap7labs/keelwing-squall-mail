import { BIOMES, getBiomeById } from './biomes.js';
import { WEATHER_RULES, getWeatherRuleById } from './weatherRules.js';

export const GOAL_TYPES = {
  ring: {
    id: 'ring',
    label: 'Mail Ring Relay',
    shortLabel: 'MAIL RING',
    prompt: 'Fly through gold postal ring',
  },
  rescue: {
    id: 'rescue',
    label: 'Sea Rescue Hoist',
    shortLabel: 'RESCUE HOIST',
    prompt: 'Pass low (< 130 FT) & slow (< 96 KT) over flare raft or press [F]',
  },
  arch: {
    id: 'arch',
    label: 'Archway Beacon',
    shortLabel: 'ARCH GATE',
    prompt: 'Thread the coastal sea-arch beacon',
  },
  landing: {
    id: 'landing',
    label: 'Harbor Slipway',
    shortLabel: 'HARBOR LANDING',
    prompt: 'Align with PAPI & touch down smoothly between harbor buoys',
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSortieCatalog() {
  const list = [];
  let idx = 0;
  for (let b = 0; b < BIOMES.length; b++) {
    for (let w = 0; w < WEATHER_RULES.length; w++) {
      const biome = BIOMES[b];
      const rule = WEATHER_RULES[w];
      const leg1 = (b + w) % 2 === 0 ? 'ring' : 'arch';
      const leg2 = (b * 2 + w) % 3 === 1 ? 'rescue' : leg1 === 'ring' ? 'arch' : 'ring';
      list.push({
        index: idx,
        number: idx + 1,
        id: `${biome.id}__${rule.id}`,
        title: `${biome.name} — ${rule.name}`,
        biomeId: biome.id,
        ruleId: rule.id,
        seed: 11047 + b * 197 + w * 43,
        legs: [leg1, leg2, 'landing'],
        parTimeSec: 128 + b * 8 + w * 6,
      });
      idx++;
    }
  }
  // Natural grid places Fjord Sound x Squall Wall at index 13 (Sortie 14) with sequential 1..36 numbers
  list[13].legs = ['ring', 'rescue', 'landing'];
  return list;
}

export const SORTIES = buildSortieCatalog();

export function getSortie(indexOrId) {
  if (typeof indexOrId === 'number') {
    const wrapped = ((Math.floor(indexOrId) % SORTIES.length) + SORTIES.length) % SORTIES.length;
    return SORTIES[wrapped];
  }
  return SORTIES.find((s) => s.id === indexOrId) ?? SORTIES[13];
}

function pointSegDistXZ(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const len2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / len2));
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return Math.hypot(dx, dz);
}

function distToCorridor(x, z, anchors) {
  let best = Infinity;
  for (let i = 0; i < anchors.length - 1; i++) {
    const d = pointSegDistXZ(x, z, anchors[i].x, anchors[i].z, anchors[i + 1].x, anchors[i + 1].z);
    if (d < best) best = d;
  }
  return best;
}

export function generateSortieWorld(sortie) {
  const rng = mulberry32(sortie.seed);
  const biome = getBiomeById(sortie.biomeId);
  const rule = getWeatherRuleById(sortie.ruleId);

  const baseHeading = sortie.number === 14 ? 1.117 : 0.35 + (sortie.index % 7) * 0.41;
  const legDist = 780 + (sortie.index % 4) * 90;

  const spawn = {
    x: 0,
    y: 44,
    z: 0,
    heading: baseHeading,
  };

  const p1Hdg = baseHeading + (rng() - 0.5) * 0.22;
  const p2Hdg = p1Hdg + (rng() - 0.5) * 0.36;
  const p3Hdg = p2Hdg + (rng() - 0.5) * 0.28;

  const wp1Pos = {
    x: Math.sin(p1Hdg) * legDist,
    y: sortie.legs[0] === 'arch' ? 28 : 34,
    z: Math.cos(p1Hdg) * legDist,
  };
  const wp2Pos = {
    x: wp1Pos.x + Math.sin(p2Hdg) * (legDist * 1.05),
    y: sortie.legs[1] === 'rescue' ? 18 : 36,
    z: wp1Pos.z + Math.cos(p2Hdg) * (legDist * 1.05),
  };
  const wp3Pos = {
    x: wp2Pos.x + Math.sin(p3Hdg) * (legDist * 1.05),
    y: 4,
    z: wp2Pos.z + Math.cos(p3Hdg) * (legDist * 1.05),
  };

  const runwayLen = 440;
  const runwayWidth = 72;
  const runwayCenterX = wp3Pos.x + Math.sin(p3Hdg) * (runwayLen * 0.45);
  const runwayCenterZ = wp3Pos.z + Math.cos(p3Hdg) * (runwayLen * 0.45);

  const buoys = [];
  const buoyCount = 7;
  const rx = Math.cos(p3Hdg);
  const rz = -Math.sin(p3Hdg);
  const fx = Math.sin(p3Hdg);
  const fz = Math.cos(p3Hdg);
  for (let i = 0; i < buoyCount; i++) {
    const along = (i / (buoyCount - 1) - 0.5) * runwayLen;
    for (const side of [-1, 1]) {
      buoys.push({
        x: runwayCenterX + fx * along + rx * (side * (runwayWidth * 0.5)),
        z: runwayCenterZ + fz * along + rz * (side * (runwayWidth * 0.5)),
        side,
        isGate: i === 0 || i === buoyCount - 1,
      });
    }
  }

  const harborRunway = {
    x: runwayCenterX,
    z: runwayCenterZ,
    heading: p3Hdg,
    length: runwayLen,
    width: runwayWidth,
    thresholdX: wp3Pos.x,
    thresholdZ: wp3Pos.z,
    papiX: wp3Pos.x + fx * 35 - rx * (runwayWidth * 0.72),
    papiZ: wp3Pos.z + fz * 35 - rz * (runwayWidth * 0.72),
    buoys,
  };

  const waypoints = [
    {
      index: 0,
      type: sortie.legs[0],
      label: GOAL_TYPES[sortie.legs[0]].shortLabel,
      x: wp1Pos.x,
      y: wp1Pos.y,
      z: wp1Pos.z,
      heading: p1Hdg,
      radius: 42,
      cleared: false,
    },
    {
      index: 1,
      type: sortie.legs[1],
      label: GOAL_TYPES[sortie.legs[1]].shortLabel,
      x: wp2Pos.x,
      y: wp2Pos.y,
      z: wp2Pos.z,
      heading: p2Hdg,
      radius: sortie.legs[1] === 'rescue' ? 54 : 42,
      cleared: false,
    },
    {
      index: 2,
      type: 'landing',
      label: GOAL_TYPES.landing.shortLabel,
      x: wp3Pos.x,
      y: 6,
      z: wp3Pos.z,
      heading: p3Hdg,
      radius: 68,
      cleared: false,
    },
  ];

  const corridor = [
    spawn,
    wp1Pos,
    wp2Pos,
    wp3Pos,
    { x: runwayCenterX + fx * 260, z: runwayCenterZ + fz * 260 },
  ];

  const arches = [];
  for (const wp of waypoints) {
    if (wp.type === 'arch') {
      arches.push({
        x: wp.x,
        z: wp.z,
        heading: wp.heading,
        span: 86,
        height: 62,
        pillarRadius: 15,
      });
    }
  }

  const rescueRafts = [];
  for (const wp of waypoints) {
    if (wp.type === 'rescue') {
      rescueRafts.push({
        x: wp.x,
        y: 0,
        z: wp.z,
        radius: 54,
        hoisted: false,
      });
    }
  }
  if (rescueRafts.length === 0) {
    rescueRafts.push({
      x: (wp1Pos.x + wp2Pos.x) * 0.5 + rx * 95,
      y: 0,
      z: (wp1Pos.z + wp2Pos.z) * 0.5 + rz * 95,
      radius: 50,
      hoisted: false,
      bonus: true,
    });
  }

  const terrainFeatures = [];
  const featureCount = 46;
  let minX = Math.min(spawn.x, wp1Pos.x, wp2Pos.x, runwayCenterX);
  let maxX = Math.max(spawn.x, wp1Pos.x, wp2Pos.x, runwayCenterX);
  let minZ = Math.min(spawn.z, wp1Pos.z, wp2Pos.z, runwayCenterZ);
  let maxZ = Math.max(spawn.z, wp1Pos.z, wp2Pos.z, runwayCenterZ);

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanR = Math.max(maxX - minX, maxZ - minZ) * 0.72 + 950;

  let attempts = 0;
  while (terrainFeatures.length < featureCount && attempts < 400) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const dist = 240 + rng() * spanR;
    const tx = cx + Math.cos(angle) * dist;
    const tz = cz + Math.sin(angle) * dist;
    const radius = 55 + rng() * 115;
    const height = biome.terrainStyle === 'atoll' ? 24 + rng() * 68 : 72 + rng() * 175;
    const clearance = distToCorridor(tx, tz, corridor);
    if (clearance < radius + 145) continue;

    terrainFeatures.push({
      x: tx,
      z: tz,
      radius,
      height,
      sides: biome.terrainStyle === 'basalt' ? 6 : 5 + Math.floor(rng() * 3),
      rotation: rng() * Math.PI * 2,
      kind: biome.terrainStyle === 'glacier' && rng() > 0.35 ? 'iceberg' : 'headland',
    });
    minX = Math.min(minX, tx - radius);
    maxX = Math.max(maxX, tx + radius);
    minZ = Math.min(minZ, tz - radius);
    maxZ = Math.max(maxZ, tz + radius);
  }

  // Harbor framing lighthouses
  const lighthouses = [
    {
      x: wp3Pos.x - rx * 145 + fx * 110,
      z: wp3Pos.z - rz * 145 + fz * 110,
      baseHeight: 16,
      towerHeight: 42,
      phase: 0.4,
    },
    {
      x: wp1Pos.x + Math.cos(p1Hdg) * 185,
      z: wp1Pos.z - Math.sin(p1Hdg) * 185,
      baseHeight: 22,
      towerHeight: 38,
      phase: 2.1,
    },
  ];

  // Ensure a small headland sits under each lighthouse without touching corridor
  for (const lh of lighthouses) {
    terrainFeatures.push({
      x: lh.x,
      z: lh.z,
      radius: 44,
      height: lh.baseHeight,
      sides: 7,
      rotation: 0.3,
      kind: 'headland',
    });
  }

  const clouds = [];
  for (let i = 0; i < 24; i++) {
    const t = i / 24;
    const base = corridor[Math.min(corridor.length - 1, Math.floor(t * (corridor.length - 1)))];
    const side = (i % 2 === 0 ? 1 : -1) * (240 + rng() * 680);
    clouds.push({
      x: base.x + rx * side + (rng() - 0.5) * 420,
      y: 165 + rng() * 210,
      z: base.z + rz * side + (rng() - 0.5) * 420,
      rx: 65 + rng() * 85,
      ry: 20 + rng() * 24,
      rz: 55 + rng() * 75,
      drift: 1.5 + rng() * 2.5,
    });
  }

  const thermals = [];
  if (rule.thermalStrength > 0) {
    for (let i = 0; i < 6; i++) {
      const seg = i < 3 ? wp1Pos : wp2Pos;
      thermals.push({
        x: (seg.x + (i % 2 === 0 ? wp1Pos.x : wp2Pos.x)) * 0.5 + (rng() - 0.5) * 260,
        z: (seg.z + (i % 2 === 0 ? wp1Pos.z : wp2Pos.z)) * 0.5 + (rng() - 0.5) * 260,
        radius: 95,
        strength: rule.thermalStrength,
      });
    }
  }

  return {
    sortie,
    biome,
    rule,
    spawn,
    waypoints,
    harborRunway,
    arches,
    rescueRafts,
    terrainFeatures,
    lighthouses,
    clouds,
    thermals,
    routeBounds: {
      minX: minX - 250,
      maxX: maxX + 250,
      minZ: minZ - 250,
      maxZ: maxZ + 250,
    },
  };
}

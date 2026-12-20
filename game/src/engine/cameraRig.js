function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

export function createCameraState(aircraft) {
  const hdg = aircraft?.heading ?? 0;
  return {
    mode: 'chase',
    x: (aircraft?.x ?? 0) - Math.sin(hdg) * 26,
    y: (aircraft?.y ?? 40) + 6,
    z: (aircraft?.z ?? 0) - Math.cos(hdg) * 26,
    heading: hdg,
    pitch: 0,
    roll: 0,
    fovDeg: 62,
    shake: 0,
  };
}

export function stepCamera(cam, aircraft, dt, shakeImpact = 0) {
  const step = clamp(dt, 0.001, 0.05);
  cam.shake = Math.max(shakeImpact, Math.max(0, cam.shake - step * 2.4));

  if (cam.mode === 'cockpit') {
    const cosP = Math.cos(aircraft.pitch);
    const fx = Math.sin(aircraft.heading) * cosP;
    const fy = Math.sin(aircraft.pitch);
    const fz = Math.cos(aircraft.heading) * cosP;
    const ux = -Math.sin(aircraft.heading) * Math.sin(aircraft.pitch) * Math.cos(aircraft.roll) + Math.cos(aircraft.heading) * Math.sin(aircraft.roll);
    const uy = Math.cos(aircraft.pitch) * Math.cos(aircraft.roll);
    const uz = -Math.cos(aircraft.heading) * Math.sin(aircraft.pitch) * Math.cos(aircraft.roll) - Math.sin(aircraft.heading) * Math.sin(aircraft.roll);

    cam.x = aircraft.x + fx * 1.45 + ux * 1.25;
    cam.y = aircraft.y + fy * 1.45 + uy * 1.25;
    cam.z = aircraft.z + fz * 1.45 + uz * 1.25;
    cam.heading = aircraft.heading;
    cam.pitch = aircraft.pitch;
    cam.roll = aircraft.roll;
    cam.fovDeg = 68;
    return cam;
  }

  // Elastic chase camera trailing gently behind & slightly above
  cam.heading = lerpAngle(cam.heading, aircraft.heading, Math.min(1, step * 5.2));
  cam.pitch += (aircraft.pitch * 0.45 - 0.08 - cam.pitch) * Math.min(1, step * 4.5);
  cam.roll += (aircraft.roll * 0.24 - cam.roll) * Math.min(1, step * 4.8);

  const dist = 25.5;
  const heightOffset = aircraft.inGroundEffect ? 4.4 : 6.2;
  const targetX = aircraft.x - Math.sin(cam.heading) * dist;
  const targetZ = aircraft.z - Math.cos(cam.heading) * dist;
  const targetY = Math.max(3.2, aircraft.y + heightOffset - Math.sin(aircraft.pitch) * 3.5);

  const spring = Math.min(1, step * 9.5);
  cam.x += (targetX - cam.x) * spring;
  cam.y += (targetY - cam.y) * spring;
  cam.z += (targetZ - cam.z) * spring;
  cam.fovDeg = 60 + clamp((aircraft.airspeedKt - 70) * 0.12, -4, 10);
  return cam;
}

export function getCameraBasis(cam, aircraft) {
  const h = cam.heading;
  const p = cam.pitch;
  const r = cam.roll;

  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const sinH = Math.sin(h);
  const cosH = Math.cos(h);
  const cosR = Math.cos(r);
  const sinR = Math.sin(r);

  const forward = [sinH * cosP, sinP, cosH * cosP];
  const right0 = [cosH, 0, -sinH];
  const up0 = [-sinH * sinP, cosP, -cosH * sinP];

  const right = [
    right0[0] * cosR - up0[0] * sinR,
    right0[1] * cosR - up0[1] * sinR,
    right0[2] * cosR - up0[2] * sinR,
  ];
  const up = [
    up0[0] * cosR + right0[0] * sinR,
    up0[1] * cosR + right0[1] * sinR,
    up0[2] * cosR + right0[2] * sinR,
  ];

  const jx = cam.shake > 0 ? Math.sin((aircraft?.propAngle ?? 0) * 5.7) * cam.shake * 0.35 : 0;
  const jy = cam.shake > 0 ? Math.cos((aircraft?.propAngle ?? 0) * 6.3) * cam.shake * 0.25 : 0;

  return {
    pos: [cam.x + right[0] * jx + up[0] * jy, cam.y + right[1] * jx + up[1] * jy, cam.z + right[2] * jx + up[2] * jy],
    forward,
    right,
    up,
    fovRad: (cam.fovDeg * Math.PI) / 180,
  };
}

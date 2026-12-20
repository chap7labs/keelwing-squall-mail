import { clamp } from './math.js';

const lerpAngle = (a, b, t) => a + (((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * t;

export function createCameraState(aircraft) {
  const hdg = aircraft?.heading ?? 0;
  return {
    mode: 'chase', x: (aircraft?.x ?? 0) - Math.sin(hdg) * 26, y: (aircraft?.y ?? 40) + 6, z: (aircraft?.z ?? 0) - Math.cos(hdg) * 26,
    heading: hdg, pitch: 0, roll: 0, fovDeg: 62, shake: 0,
  };
}

export function stepCamera(cam, aircraft, dt, shakeImpact = 0) {
  const step = clamp(dt, 0.001, 0.05);
  cam.shake = Math.max(shakeImpact, Math.max(0, cam.shake - step * 2.4));

  if (cam.mode === 'cockpit') {
    const cp = Math.cos(aircraft.pitch), sp = Math.sin(aircraft.pitch), sh = Math.sin(aircraft.heading), ch = Math.cos(aircraft.heading);
    const cr = Math.cos(aircraft.roll), sr = Math.sin(aircraft.roll);
    const fx = sh * cp, fy = sp, fz = ch * cp;
    const ux = -sh * sp * cr + ch * sr, uy = cp * cr, uz = -ch * sp * cr - sh * sr;
    cam.x = aircraft.x + fx * 1.45 + ux * 1.25; cam.y = aircraft.y + fy * 1.45 + uy * 1.25; cam.z = aircraft.z + fz * 1.45 + uz * 1.25;
    cam.heading = aircraft.heading; cam.pitch = aircraft.pitch; cam.roll = aircraft.roll; cam.fovDeg = 68;
    return cam;
  }

  cam.heading = lerpAngle(cam.heading, aircraft.heading, Math.min(1, step * 5.2));
  cam.pitch += (aircraft.pitch * 0.45 - 0.08 - cam.pitch) * Math.min(1, step * 4.5);
  cam.roll += (aircraft.roll * 0.24 - cam.roll) * Math.min(1, step * 4.8);
  const dist = 25.5, hOff = aircraft.inGroundEffect ? 4.4 : 6.2, spring = Math.min(1, step * 9.5);
  cam.x += (aircraft.x - Math.sin(cam.heading) * dist - cam.x) * spring;
  cam.y += (Math.max(3.2, aircraft.y + hOff - Math.sin(aircraft.pitch) * 3.5) - cam.y) * spring;
  cam.z += (aircraft.z - Math.cos(cam.heading) * dist - cam.z) * spring;
  cam.fovDeg = 60 + clamp((aircraft.airspeedKt - 70) * 0.12, -4, 10);
  return cam;
}

export function getCameraBasis(cam, aircraft) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), sh = Math.sin(cam.heading), ch = Math.cos(cam.heading);
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const forward = [sh * cp, sp, ch * cp], r0 = [ch, 0, -sh], u0 = [-sh * sp, cp, -ch * sp];
  const right = [r0[0] * cr - u0[0] * sr, r0[1] * cr - u0[1] * sr, r0[2] * cr - u0[2] * sr];
  const up = [u0[0] * cr + r0[0] * sr, u0[1] * cr + r0[1] * sr, u0[2] * cr + r0[2] * sr];
  const jx = cam.shake > 0 ? Math.sin((aircraft?.propAngle ?? 0) * 5.7) * cam.shake * 0.35 : 0;
  const jy = cam.shake > 0 ? Math.cos((aircraft?.propAngle ?? 0) * 6.3) * cam.shake * 0.25 : 0;
  return {
    pos: [cam.x + right[0] * jx + up[0] * jy, cam.y + right[1] * jx + up[1] * jy, cam.z + right[2] * jx + up[2] * jy],
    forward, right, up, fovRad: (cam.fovDeg * Math.PI) / 180,
  };
}

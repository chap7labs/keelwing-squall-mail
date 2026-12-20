export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function getActiveTarget(session) {
  if (!session?.world) return null;
  if (session.tacticalMode === 'divert' && session.world.harborRunway) {
    const rw = session.world.harborRunway;
    return {
      index: session.world.waypoints.length - 1,
      type: 'landing',
      label: 'HARBOR FINAL',
      x: rw.thresholdX,
      y: 6,
      z: rw.thresholdZ,
      heading: rw.heading,
    };
  }
  return session.world.waypoints?.[session.activeLegIndex] ?? null;
}

export function activeTargetDistanceM(session) {
  const wp = getActiveTarget(session);
  const ac = session?.aircraft;
  if (!wp || !ac) return 0;
  return Math.hypot(wp.x - ac.x, wp.z - ac.z);
}

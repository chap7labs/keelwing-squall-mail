export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function activeTargetDistanceM(session) {
  const wp = session?.world?.waypoints?.[session.activeLegIndex];
  const ac = session?.aircraft;
  if (!wp || !ac) return 0;
  return Math.hypot(wp.x - ac.x, wp.z - ac.z);
}

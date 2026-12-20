export const WEATHER_RULES = [
  {
    id: 'clear-calm', name: 'Clear Calm', badge: 'CALM', code: 'CLM',
    description: 'Calm air & clear horizon.',
    windBaseMps: 2.0, gustMps: 0.8, crosswindAngle: 0.7, squallActive: false, squallSpeedMps: 0,
    massMult: 1.0, nightFactor: 0.0, thermalStrength: 0.0, visibilityKm: 18, scoreMult: 1.0,
  },
  {
    id: 'squall-wall', name: 'Squall Wall', badge: 'SQUALL', code: 'SQL',
    description: 'Storm front with flank shear & rain.',
    windBaseMps: 5.5, gustMps: 3.8, crosswindAngle: 1.25, squallActive: true, squallSpeedMps: 13.5,
    massMult: 1.0, nightFactor: 0.14, thermalStrength: 0.0, visibilityKm: 9, scoreMult: 1.3,
  },
  {
    id: 'crosswind-gusts', name: 'Crosswind Gusts', badge: 'X-WIND', code: 'XWD',
    description: 'Beam gusts demand crabbed flares.',
    windBaseMps: 7.5, gustMps: 4.5, crosswindAngle: 1.48, squallActive: false, squallSpeedMps: 0,
    massMult: 1.0, nightFactor: 0.0, thermalStrength: 0.0, visibilityKm: 14, scoreMult: 1.15,
  },
  {
    id: 'heavy-mail', name: 'Heavy Mail', badge: '+22% MASS', code: 'HVY',
    description: 'Heavy mail cargo (+22% mass).',
    windBaseMps: 3.2, gustMps: 1.4, crosswindAngle: 0.9, squallActive: false, squallSpeedMps: 0,
    massMult: 1.22, nightFactor: 0.0, thermalStrength: 0.0, visibilityKm: 16, scoreMult: 1.25,
  },
  {
    id: 'night-beacon', name: 'Night Beacon Run', badge: 'NIGHT', code: 'NGT',
    description: 'Dusk channel & harbor beacons.',
    windBaseMps: 3.6, gustMps: 1.6, crosswindAngle: 1.1, squallActive: false, squallSpeedMps: 0,
    massMult: 1.0, nightFactor: 0.78, thermalStrength: 0.0, visibilityKm: 11, scoreMult: 1.35,
  },
  {
    id: 'thermal-updrafts', name: 'Thermal Updrafts', badge: 'THERMALS', code: 'THM',
    description: 'Cliff thermals boost fuel range.',
    windBaseMps: 4.0, gustMps: 2.2, crosswindAngle: 0.55, squallActive: false, squallSpeedMps: 0,
    massMult: 1.0, nightFactor: 0.0, thermalStrength: 3.4, visibilityKm: 16, scoreMult: 1.2,
  },
];

export function getWeatherRuleById(id) {
  return WEATHER_RULES.find((w) => w.id === id) ?? WEATHER_RULES[0];
}

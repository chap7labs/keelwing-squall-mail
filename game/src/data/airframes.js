export const AIRFRAMES = [
  {
    id: 'keelwing-mk1', name: 'Keelwing Mk.I',
    hullColor: '#c63b2d', deckColor: '#f4efe4', accentColor: '#e8a838', strutColor: '#2c353d',
    cruiseKt: 98, stallKt: 48, redlineKt: 165, fuelCap: 100, burnRate: 1.0, hullMax: 100,
    wingspan: 22, hullLen: 15, massKg: 2650, liftCoeff: 1.18, dragCoeff: 0.044,
    thrustMax: 9200, rollRate: 1.55, pitchRate: 1.12, wingDihedral: 0.06,
  },
  {
    id: 'petrel-s4', name: 'Petrel S-4',
    hullColor: '#2e6f73', deckColor: '#f0ece1', accentColor: '#f27c2c', strutColor: '#233238',
    cruiseKt: 88, stallKt: 41, redlineKt: 152, fuelCap: 92, burnRate: 0.88, hullMax: 88,
    wingspan: 19, hullLen: 13.5, massKg: 2180, liftCoeff: 1.32, dragCoeff: 0.048,
    thrustMax: 7900, rollRate: 1.88, pitchRate: 1.34, wingDihedral: 0.08,
  },
  {
    id: 'albatross-h8', name: 'Albatross H-8',
    hullColor: '#27415c', deckColor: '#ece6d8', accentColor: '#d95b38', strutColor: '#1f2833',
    cruiseKt: 106, stallKt: 54, redlineKt: 176, fuelCap: 132, burnRate: 1.18, hullMax: 128,
    wingspan: 26, hullLen: 17.5, massKg: 3580, liftCoeff: 1.08, dragCoeff: 0.041,
    thrustMax: 11800, rollRate: 1.24, pitchRate: 0.94, wingDihedral: 0.045,
  },
];

export function getAirframeById(id) {
  return AIRFRAMES.find((a) => a.id === id) ?? AIRFRAMES[0];
}

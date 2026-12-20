export const BIOMES = [
  {
    id: 'amber-atoll', name: 'Amber Atoll', region: 'Coral Shoal', terrainStyle: 'atoll',
    skyTop: '#3278b8', skyHorizon: '#f7e5b7', hazeColor: '#e5efe9', sunColor: '#fff3c4',
    sunAzimuth: 0.72, sunElevation: 0.56, waterDeep: '#136e82', waterShallow: '#38b5b0',
    waterFoam: '#f5fbf7', cliffBase: '#b89468', cliffShade: '#7d6247', cliffRim: '#f3d7a3',
    capColor: '#4c7a52', cloudColor: '#fffaf0', cloudShade: '#cbd8e2', lighthouseColor: '#d95b38', beaconColor: '#ffe082',
  },
  {
    id: 'basalt-archipelago', name: 'Basalt Archipelago', region: 'Lantern Straits', terrainStyle: 'basalt',
    skyTop: '#3d507a', skyHorizon: '#f7c580', hazeColor: '#e8b68c', sunColor: '#ffbe6b',
    sunAzimuth: 1.92, sunElevation: 0.16, waterDeep: '#1f364d', waterShallow: '#3d5d75',
    waterFoam: '#f6d7b0', cliffBase: '#3c4048', cliffShade: '#23262d', cliffRim: '#f09e5d',
    capColor: '#697254', cloudColor: '#f5c79e', cloudShade: '#78687f', lighthouseColor: '#f4efe4', beaconColor: '#ffb74d',
  },
  {
    id: 'fjord-sound', name: 'Fjord Sound', region: 'North Sea', terrainStyle: 'fjord',
    skyTop: '#3c7bb8', skyHorizon: '#f4e6ca', hazeColor: '#dbe7ec', sunColor: '#fff0cc',
    sunAzimuth: 1.08, sunElevation: 0.34, waterDeep: '#1e5d6d', waterShallow: '#388999',
    waterFoam: '#e6f4f5', cliffBase: '#4d606f', cliffShade: '#32404d', cliffRim: '#e8c49a',
    capColor: '#edf3f6', cloudColor: '#f7f3eb', cloudShade: '#c7d3de', lighthouseColor: '#c63b2d', beaconColor: '#ffd166',
  },
  {
    id: 'glacier-channel', name: 'Glacier Channel', region: 'Drift-Ice', terrainStyle: 'glacier',
    skyTop: '#335982', skyHorizon: '#c6dceb', hazeColor: '#c2d6e3', sunColor: '#f2f7ff',
    sunAzimuth: 2.35, sunElevation: 0.28, waterDeep: '#183e5c', waterShallow: '#2f6f91',
    waterFoam: '#eef7fc', cliffBase: '#8fb4cc', cliffShade: '#547894', cliffRim: '#ffffff',
    capColor: '#f4f9fc', cloudColor: '#edf2f7', cloudShade: '#9db1c4', lighthouseColor: '#e85d35', beaconColor: '#ffcf5c',
  },
  {
    id: 'volcanic-caldera', name: 'Volcanic Caldera', region: 'Obsidian Rim', terrainStyle: 'caldera',
    skyTop: '#413e63', skyHorizon: '#df7b57', hazeColor: '#c48974', sunColor: '#ffb076',
    sunAzimuth: 1.45, sunElevation: 0.2, waterDeep: '#164c4d', waterShallow: '#2f7c73',
    waterFoam: '#ecd0b8', cliffBase: '#3a343b', cliffShade: '#211d22', cliffRim: '#e08456',
    capColor: '#59504b', cloudColor: '#ebbaa0', cloudShade: '#69566e', lighthouseColor: '#d9483b', beaconColor: '#ffab40',
  },
  {
    id: 'monsoon-delta', name: 'Monsoon Delta', region: 'Jade Estuary', terrainStyle: 'delta',
    skyTop: '#406c7a', skyHorizon: '#e5d4a6', hazeColor: '#c4d2c7', sunColor: '#ffe7b3',
    sunAzimuth: 0.92, sunElevation: 0.38, waterDeep: '#1e544f', waterShallow: '#398074',
    waterFoam: '#e4efe3', cliffBase: '#4f624c', cliffShade: '#2f3d2e', cliffRim: '#d9c48c',
    capColor: '#6d8a55', cloudColor: '#f2ead9', cloudShade: '#8d9fa1', lighthouseColor: '#f0e6d2', beaconColor: '#ffd54f',
  },
];

export function getBiomeById(id) {
  return BIOMES.find((b) => b.id === id) ?? BIOMES[0];
}

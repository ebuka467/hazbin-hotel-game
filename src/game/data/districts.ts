import type { DistrictDefinition, DistrictId } from '../types';

export const DISTRICTS: Record<DistrictId, DistrictDefinition> = {
  hotel: {
    id: 'hotel',
    name: 'Hazbin Hotel',
    shortName: 'The Hotel',
    eyebrow: 'SAFE HUB // STORY BASE',
    description: 'A little redemption, complimentary turndown service, and the only roof in Hell that does not want you dead. Usually.',
    position: [0, 0],
    color: '#e9b96e',
    secondary: '#a52c46',
    safe: true,
    level: 1,
    buff: 'Sanctuary: rapidly restore health while inside the hotel plaza.',
    towerName: 'Hotel Concierge',
    lieutenant: '',
    reward: { souls: 0, power: 0 },
    unlocks: ['vaggie'],
    headlines: ['Happy Hotel re-opens; local betting pool gives it a week.'],
  },
  downtown: {
    id: 'downtown',
    name: 'Pentagram City Downtown',
    shortName: 'Downtown',
    eyebrow: 'CONTESTED TURF // LV. 01',
    description: 'Art-deco monoliths, loan sharks, and enough neon to give a sinner a second migraine. The relays belong to whoever hits hardest.',
    position: [0, -205],
    color: '#ed3654',
    secondary: '#f0b35b',
    level: 1,
    buff: 'City Shakedown: +20% souls from every defeated enemy.',
    towerName: '666 Propaganda Relay',
    lieutenant: 'Marty “The Margin” Maw',
    reward: { souls: 180, power: 120 },
    unlocks: ['alastor'],
    headlines: ['Radio static drowns out 666 News.', 'Downtown turf changes hands; advertisers furious.'],
  },
  cannibal: {
    id: 'cannibal',
    name: 'Cannibal Town',
    shortName: 'Cannibal Town',
    eyebrow: 'CONTESTED TURF // LV. 02',
    description: 'Cobblestones, genteel manners, and suspiciously fresh barbeque. Mind your pleases, thank-yous, and extremities.',
    position: [215, -45],
    color: '#e8cfa8',
    secondary: '#84354b',
    level: 2,
    buff: 'Hospitality: restore 5% of direct-hit damage as health.',
    towerName: 'Old Town Dinner Bell',
    lieutenant: 'Martha Mayhem',
    reward: { souls: 210, power: 140 },
    unlocks: ['rosie'],
    headlines: ['Cannibal Town potluck gains an unexpected main course.'],
  },
  vee: {
    id: 'vee',
    name: 'Vee Tower District',
    shortName: 'Vee Tower',
    eyebrow: 'HIGH THREAT // LV. 03',
    description: 'VoxTek owns the screens, the narrative, and half the sidewalk. Break the signal before it upgrades your terms of service.',
    position: [-215, -45],
    color: '#27d9ef',
    secondary: '#e33eac',
    level: 3,
    buff: 'Bandwidth Theft: signature skill cooldowns recover 15% faster.',
    towerName: 'VoxTek Uplink Spire',
    lieutenant: 'Chad, VP of Synergy',
    reward: { souls: 250, power: 170 },
    unlocks: ['vox'],
    headlines: ['VoxTek stock dips after “unauthorized organic feedback”.', 'Local TV head denies catastrophic skill issue.'],
  },
  carmine: {
    id: 'carmine',
    name: 'Carmilla’s Weapons Sector',
    shortName: 'Weapons Sector',
    eyebrow: 'INDUSTRIAL ZONE // LV. 04',
    description: 'Angelic steel, blast furnaces, and very firm no-return policies. Carmine enforcers test every shipment on the street.',
    position: [0, 215],
    color: '#f29b55',
    secondary: '#8b96a8',
    level: 4,
    buff: 'Carmine Edge: all outgoing damage increased by 15%.',
    towerName: 'Carmine Foundry Control',
    lieutenant: 'Briggs, Steel Broker',
    reward: { souls: 240, power: 160 },
    unlocks: ['pentious', 'carmilla'],
    headlines: ['Unlicensed weapons demonstration levels three city blocks.'],
  },
  border: {
    id: 'border',
    name: 'Extermination Border',
    shortName: 'The Border',
    eyebrow: 'ANNUAL EVENT // LV. 05',
    description: 'Where Pentagram City ends and Heaven begins its spring cleaning. Survive the sixty-second Extermination drill.',
    position: [255, 210],
    color: '#f3e5bd',
    secondary: '#9eb8ff',
    event: true,
    level: 5,
    buff: 'Heaven’s Scorn: +20% ultimate charge from combat.',
    towerName: 'Extermination Beacon',
    lieutenant: 'Exorcist Vanguard',
    reward: { souls: 360, power: 250 },
    unlocks: ['lucifer'],
    headlines: ['Heaven reschedules Extermination after unforeseen demonic paperwork.'],
  },
};

export const DISTRICT_LIST = Object.values(DISTRICTS);

export function getDistrictAt(x: number, z: number): DistrictDefinition {
  let closest = DISTRICTS.hotel;
  let best = Number.POSITIVE_INFINITY;
  for (const district of DISTRICT_LIST) {
    const dx = x - district.position[0];
    const dz = z - district.position[1];
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq < best) {
      best = distanceSq;
      closest = district;
    }
  }
  return closest;
}

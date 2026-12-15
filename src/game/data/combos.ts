import type { CharacterId, MoveSpec } from '../types';

export interface ComboRoute {
  /** Display names for J → J → J → J → J. */
  moves: [string, string, string, string, string];
  /** K after light beat 2, 3 or 4 branches; J resumes at the following beat. */
  branch: MoveSpec;
  finisher: string;
}

const branch = (name: string, description: string): MoveSpec => ({ name, input: 'After hit 2–4: K → J', description });

/** Original combat choreography inspired by each fighter's on-screen weapon and movement language. */
export const COMBO_ROUTES: Record<CharacterId, ComboRoute> = {
  charlie: {
    moves: ['Pitchfork Hello', 'Royal Backbeat', 'Razzle Ribbon', 'Dazzle Rising', 'Morningstar Finale'],
    branch: branch('Crescendo Cancel', 'Vault off the trident into a spinning firework launcher, then continue the string.'),
    finisher: 'A rising trident spiral detonates a homing firework over every struck rival.',
  },
  alastor: {
    moves: ['Cane Courtesy', 'Dial-Turn Cross', 'Voodoo Backhand', 'Dead-Air Portal', 'The Radio Demon’s Little Friends'],
    branch: branch('Static on the Downbeat', 'Plant the microphone cane as a minion drags nearby rivals into a shadow snap.'),
    finisher: 'The tiny shadow crew dogpiles the target before a voodoo portal snaps shut.',
  },
  lucifer: {
    moves: ['Royal Tap', 'Cane Conductor', 'Duck-Feint Jab', 'Seraphim Skip', 'King of the Big Finish'],
    branch: branch('Rubber-Duck Rondo', 'A golden duck construct launches the target and bounces once. Tactically essential.'),
    finisher: 'Six wings conduct a downward column of golden angelic fire.',
  },
  vox: {
    moves: ['Hard-Light Hook', 'Cable Crossfade', 'Screen-Smash Ratings', 'Shok.wav Release', 'Hostile Broadcast'],
    branch: branch('Shark-Jump Cut', 'Shok.wav hits from the blind side while Vox channels an electromagnetic uppercut.'),
    finisher: 'Vox grabs the signal with both hands; Shok.wav delivers a charged breach bite.',
  },
  rosie: {
    moves: ['Parasol Please', 'Tea-Time Thrust', 'Courtesy Cross', 'Emporium Upturn', 'Dinner Is Served'],
    branch: branch('Waltz of the Cannibals', 'A parasol waltz-step lifts guards while the town swarm takes a bite.'),
    finisher: 'A polite curtsy conceals a parasol whirl and a hungry homing swarm.',
  },
  valentino: {
    moves: ['Studio Backhand', 'Mothwing Cut', 'Pistol-Whip Take', 'Contract Chokehold', 'Final Director’s Cut'],
    branch: branch('Smoke on the Lens', 'Exhale corrosive heart-smoke through a rising mothwing strike.'),
    finisher: 'Twin heart beams pin the target inside a poisonous studio seal.',
  },
  velvette: {
    moves: ['Catwalk Check', 'Clapback Cross', 'Phone-Flash Slash', 'Runway Roundhouse', 'Cancelled Live'],
    branch: branch('Trend-Hijack Spin', 'A holographic runway spin launches and marks every nearby rival.'),
    finisher: 'Mirror doubles repeat a five-angle slash before the feed cuts to black.',
  },
  vaggie: {
    moves: ['Spear Check', 'Hotel Sweep', 'X-Mark Thrust', 'Fallen Rising', 'Protect This Hotel'],
    branch: branch('Exorcist Intercept', 'Catch the combo into a precise anti-air vault and spear drill.'),
    finisher: 'A diving angelic spear pierces the entire line and juggles airborne targets.',
  },
  angel: {
    moves: ['Four-Hand Hello', 'Tommy-Gun Tango', 'Web-String Slap', 'Heel Over Head', 'Eight-Armed Encore'],
    branch: branch('Bullet-Ballet Cancel', 'Web-vault into a four-gun upward volley and keep the string alive.'),
    finisher: 'Every available arm unloads in a pink crossfire around a snapping web mine.',
  },
  husk: {
    moves: ['Sleeve Card', 'Blackjack Claw', 'Whiskey Feint', 'Wing-Beat Raise', 'House Takes All'],
    branch: branch('Loaded Launch', 'A bottle-bottom feint becomes an exploding fan of razor cards.'),
    finisher: 'A royal-flush ring detonates with an increased critical chance.',
  },
  pentious: {
    moves: ['Cobra Cane Tap', 'Tail-Coil Takedown', 'Inventor’s Elbow', 'Egg Boi Firing Line', 'Mark IX Meltdown'],
    branch: branch('Eggspress Artillery', 'Frank marks the target while the Egg Boiz launch a bouncing shell barrage.'),
    finisher: 'The cobra hood flares as every Egg Boi bombards the Death Ray impact point.',
  },
  carmilla: {
    moves: ['Pointe Check', 'Ribbon Pirouette', 'Steel Arabesque', 'Grand Jeté Split', 'Swan’s Last Measure'],
    branch: branch('Carmine En Pointe', 'Flow from the second strike into a bladed ballet spin; cancel back into light attacks.'),
    finisher: 'A soaring split-kick becomes an angelic-steel guillotine arc, lethal to exorcists.',
  },
  zestial: {
    moves: ['Ancient Courtesy', 'Cloak-Limb Cross', 'Green Sigil Rend', 'Spider’s Reversal', 'Thou Art Dismissed'],
    branch: branch('Elder’s Interruption', 'Unfurl the cloak’s red eyes into a conjured cross-slash and fear pulse.'),
    finisher: 'Spectral spider limbs pin the area while Zestial cleaves it with ancient green fire.',
  },
  custom: {
    moves: ['Opening Clause', 'Fine-Print Cross', 'Signature Seizure', 'Hostile Amendment', 'Self-Owned Showstopper'],
    branch: branch('Loophole Launcher', 'Spend the string’s momentum on your customized soul-sigil launcher.'),
    finisher: 'Stamp your glowing contract into the street and detonate every clause at once.',
  },
};

export function getComboRoute(id: CharacterId): ComboRoute {
  return COMBO_ROUTES[id];
}

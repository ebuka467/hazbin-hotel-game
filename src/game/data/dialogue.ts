import type { CharacterId, DialogueMessage, DistrictId } from '../types';

export const BRIEFING: DialogueMessage[] = [
  {
    speaker: 'Vaggie',
    characterId: 'vaggie',
    text: 'All right, new blood. VoxTek’s relays are bleeding into every district, and the Hotel is not becoming another billboard. Take Downtown first: drop the enforcers, smash the relay, and sign the block.',
  },
  {
    speaker: 'Charlie',
    characterId: 'charlie',
    text: 'What she means is: welcome! Believe in yourself, try not to lose a limb, and if you do—front desk has a complimentary sewing kit!',
  },
  {
    speaker: 'Alastor',
    characterId: 'alastor',
    radio: true,
    text: 'A new contender stepping onto the airwaves! Do give them a show worth broadcasting. I do so hate dead air.',
  },
];

export const DISTRICT_INTROS: Partial<Record<DistrictId, DialogueMessage>> = {
  downtown: { speaker: 'Vaggie', characterId: 'vaggie', text: 'Downtown. Kill the four relay guards to drop its shield, break the tower, then deal with whatever middle-management nightmare crawls out.' },
  cannibal: { speaker: 'Rosie', characterId: 'rosie', text: 'Welcome to Cannibal Town, sweetie! Do wipe your feet before wrecking the dinner bell. We have standards, even if the entrées didn’t.' },
  vee: { speaker: 'Vox', characterId: 'vox', text: 'Congratulations! You’ve opted into getting your ass beat in 4K. Smash my uplink and I’ll personally monetize your funeral.' },
  carmine: { speaker: 'Sir Pentious', characterId: 'pentious', text: 'Carmine steel! With thisss technology, I shall be unstoppable! Assuming nobody hits the very exposed control tower. Which I just told you about. Blast.' },
  border: { speaker: 'Lucifer', characterId: 'lucifer', text: 'Oh, hey, the annual murder-beam festival! Ring the beacon when you’re ready. Sixty seconds, no crying, and maybe I’ll bring celebratory ducks.' },
};

export const DISTRICT_CLEARS: Partial<Record<DistrictId, DialogueMessage>> = {
  downtown: { speaker: 'Alastor', characterId: 'alastor', radio: true, text: 'What a splendid broadcast! Downtown is yours—for now. Let us see whether your ambition survives better company.' },
  cannibal: { speaker: 'Rosie', characterId: 'rosie', text: 'Darling, that was deliciously decisive! The block is yours. Come by my Emporium sometime; I’ll make room for you on the roster.' },
  vee: { speaker: 'Vox', characterId: 'vox', text: 'Fine! You want the shitty district? Take it! This changes nothing about our Q4 dominance, you walking signal interruption!' },
  carmine: { speaker: 'Carmilla', characterId: 'carmilla', text: 'You fight with ambition, but your balance needs work. Keep the foundry intact and I may teach you how to make angelic steel dance.' },
  border: { speaker: 'Lucifer', characterId: 'lucifer', text: 'Ha! You survived Heaven’s worst customer service! That’s my kid’s hotel crew for you. Need an absurdly powerful short king on the team?' },
};

export const COMBAT_BARKS: Record<CharacterId, string[]> = {
  charlie: ['Okay! That one’s on me!', 'Redemption can wait ten seconds!', 'And a one, two—DUCK!'],
  alastor: ['Ha-ha! Marvelous!', 'You’re on the air!', 'What a tiresome little signal.'],
  lucifer: ['Ta-da! King stuff!', 'Duck season!', 'Still got it, baby!'],
  vox: ['You’re trending now!', 'Ratioed. Idiot.', 'Zero retention!'],
  rosie: ['Mind the jacket, dear.', 'Seconds, anyone?', 'How terribly rude!'],
  valentino: ['Love the angle, baby.', 'Cut! Try dying better.', 'That’s a wrap.'],
  velvette: ['Tragic fit. Tragic fight.', 'You’re done. Next!', 'Caught in 4K, babe.'],
  vaggie: ['Focus. Hit. Move.', 'Not in my hotel.', 'You’re wide open!'],
  angel: ['Suck it, sweetheart!', 'Four hands, no waiting!', 'I make this look good.'],
  husk: ['Should’ve folded.', 'House wins.', 'Yeah, yeah. Jackpot.'],
  pentious: ['Tremble before me!', 'Excellent shot, Egg Boi!', 'Frank, thessse idiots first!'],
  carmilla: ['Pointe. Pivot. Strike.', 'Your guard is afraid.', 'Steel remembers every step.'],
  zestial: ['How quaint.', 'Thou art out of thy depth.', 'Behold an elder’s craft.'],
  custom: ['Read the contract.', 'This block’s mine.', 'Hell’s under new management.'],
};

export const NPC_REACTIONS = {
  film: ['[REC] Going viral!', 'OMG, actual Overlord!', 'Chat, are you seeing this?'],
  cower: ['Please, not the face!', 'I just paid this suit off!', 'Nope. Nope. Nope!'],
  taunt: ['Wrong block, tourist.', 'Nice coat. Shame about you.', 'You lost, little sinner?'],
  hotel: ['Room service here means duck.', 'Try the bar. Tip Husk.', 'Five stars. Zero survivors.'],
};

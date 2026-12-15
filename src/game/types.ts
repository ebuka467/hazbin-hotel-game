import type { Vector3 } from 'three';

export type CharacterId =
  | 'charlie'
  | 'alastor'
  | 'lucifer'
  | 'vox'
  | 'rosie'
  | 'valentino'
  | 'velvette'
  | 'vaggie'
  | 'angel'
  | 'husk'
  | 'pentious'
  | 'carmilla'
  | 'zestial'
  | 'custom';

export type CanonCharacterId = Exclude<CharacterId, 'custom'>;
export type DistrictId = 'hotel' | 'downtown' | 'cannibal' | 'vee' | 'carmine' | 'border';
export type SkillKind =
  | 'tendrils'
  | 'meteors'
  | 'hypnosis'
  | 'fireworks'
  | 'charm'
  | 'acid'
  | 'viral'
  | 'spear'
  | 'webBarrage'
  | 'cards'
  | 'ray'
  | 'bladeDance'
  | 'ancientMagic';
export type DefenseKind = 'teleport' | 'barrier' | 'glitch' | 'shield' | 'counter';
export type Archetype = 'demonic' | 'animalistic' | 'avian' | 'tv' | 'arachnid' | 'skeletal';
export type GameView = 'title' | 'roster' | 'creator' | 'playing' | 'paused' | 'map';

export interface MoveSpec {
  name: string;
  input: string;
  description: string;
}

export interface SkillSpec extends MoveSpec {
  kind: SkillKind;
  cooldown: number;
  damage: number;
  color: string;
}

export interface DefenseSpec extends MoveSpec {
  kind: DefenseKind;
  cooldown: number;
}

export interface UltimateSpec extends MoveSpec {
  form: string;
  duration: number;
  color: string;
}

export type CompanionKind = 'shokwav' | 'shadows' | 'eggs';

export interface CompanionSpec {
  kind: CompanionKind;
  name: string;
  count: number;
  description: string;
}

export interface CharacterDefinition {
  id: CharacterId;
  name: string;
  shortName: string;
  epithet: string;
  role: string;
  quote: string;
  bio: string;
  unlockHint: string;
  colors: {
    primary: string;
    secondary: string;
    skin: string;
    hair: string;
    accent: string;
    glow: string;
  };
  stats: {
    power: number;
    speed: number;
    range: number;
    difficulty: 1 | 2 | 3;
    maxHealth: number;
    moveSpeed: number;
  };
  light: MoveSpec;
  heavy: MoveSpec;
  skill: SkillSpec;
  defense: DefenseSpec;
  traversal: MoveSpec & { speed: number };
  ultimate: UltimateSpec;
  passive: { name: string; description: string };
  comboDamage: [number, number, number, number, number];
  companion?: CompanionSpec;
  heavyDamage: number;
  archetype: Archetype;
}

export interface CustomCharacterConfig {
  name: string;
  archetype: Archetype;
  primary: string;
  secondary: string;
  skin: string;
  hair: string;
  glow: string;
  horns: 'none' | 'curved' | 'antlers' | 'spikes';
  wings: 'none' | 'bat' | 'feathered' | 'moth';
  tail: 'none' | 'spade' | 'serpent';
  suit: 'modern' | 'victorian' | 'showman';
  face: 'grin' | 'fangs' | 'skull';
}

export interface DistrictDefinition {
  id: DistrictId;
  name: string;
  shortName: string;
  eyebrow: string;
  description: string;
  position: [number, number];
  color: string;
  secondary: string;
  safe?: boolean;
  event?: boolean;
  level: number;
  buff: string;
  towerName: string;
  lieutenant: string;
  reward: { souls: number; power: number };
  unlocks: CanonCharacterId[];
  headlines: string[];
}

export interface GameSettings {
  audio: boolean;
  music: boolean;
  bloom: boolean;
  outlines: boolean;
  shake: boolean;
  quality: 'performance' | 'cinema';
  sensitivity: number;
}

export interface UpgradeState {
  vitality: number;
  ferocity: number;
  flow: number;
}

export interface SaveData {
  version: 1;
  selected: CharacterId;
  unlocked: CharacterId[];
  souls: number;
  power: number;
  claimed: DistrictId[];
  briefingComplete: boolean;
  exterminationSurvived: boolean;
  killsByDistrict: Partial<Record<DistrictId, number>>;
  bestCombo: number;
  upgrades: UpgradeState;
  custom: CustomCharacterConfig;
  settings: GameSettings;
}

export interface ObjectiveSnapshot {
  chapter: string;
  title: string;
  detail: string;
  current: number;
  total: number;
  distance?: number;
}

export interface MinimapBlip {
  id: string;
  x: number;
  z: number;
  kind: 'enemy' | 'civilian' | 'tower' | 'objective' | 'npc';
}

export interface GameSnapshot {
  characterId: CharacterId;
  health: number;
  maxHealth: number;
  ultimate: number;
  ultimateActive: boolean;
  ultimateTime: number;
  skillCooldown: number;
  skillCooldownMax: number;
  defenseCooldown: number;
  defenseCooldownMax: number;
  power: number;
  souls: number;
  rank: string;
  combo: number;
  bestCombo: number;
  style: string;
  styleLabel: string;
  styleScore: number;
  districtId: DistrictId;
  discovered: DistrictId[];
  objective: ObjectiveSnapshot;
  interaction: { label: string; detail?: string } | null;
  waypoint: { x: number; y: number; visible: boolean; behind: boolean; distance: number; label: string } | null;
  minimap: { x: number; z: number; yaw: number; blips: MinimapBlip[] };
  claimed: DistrictId[];
  unlocked: CharacterId[];
  extermination: { active: boolean; time: number; wave: number; kills: number } | null;
  dead: boolean;
  hitStatic: number;
  playerPosition: { x: number; y: number; z: number };
  combat: {
    action: string;
    moveName: string;
    comboStep: number;
    comboWindow: boolean;
    branchReady: boolean;
    companion: {
      name: string;
      count: number;
      state: 'following' | 'hunting' | 'winding' | 'attacking' | 'recovering' | 'regrouping';
      status: string;
      cooldown: number;
      cooldownMax: number;
      attacks: number;
    } | null;
  };
}

export interface DialogueMessage {
  speaker: string;
  characterId?: CharacterId;
  text: string;
  radio?: boolean;
}

export interface ToastMessage {
  id: number;
  eyebrow: string;
  title: string;
  detail: string;
  tone?: 'gold' | 'crimson' | 'cyan';
}

export interface EnemySnapshot {
  id: string;
  position: Vector3;
  health: number;
  maxHealth: number;
  dead: boolean;
}

export type ActionName = 'light' | 'heavy' | 'skill' | 'defense' | 'jump' | 'ultimate' | 'interact';

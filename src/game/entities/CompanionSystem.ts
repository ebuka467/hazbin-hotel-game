import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { CompanionSpec } from '../types';
import type { World } from '../world/World';
import type { VFXSystem } from '../systems/VFXSystem';
import type { AudioManager } from '../core/AudioManager';
import type { NPC, NPCManager } from './NPC';
import { CharacterRig } from './CharacterFactory';
import { createCleanCapsuleGeometry } from './CharacterGeometry';

export type CompanionState = 'following' | 'hunting' | 'winding' | 'attacking' | 'recovering' | 'regrouping';
type AssistStyle = 'auto' | 'combo' | 'showstopper';

export interface CompanionSnapshot {
  name: string;
  count: number;
  state: CompanionState;
  status: string;
  cooldown: number;
  cooldownMax: number;
  attacks: number;
}

export interface CompanionUpdateContext {
  playerPosition: Vector3;
  playerForward: Vector3;
  playerYaw: number;
  action: string;
  actionSequence: number;
  focusTarget: NPC | null;
  demon: boolean;
  dead: boolean;
  preview: boolean;
}

interface CompanionDamageOptions {
  knockback?: number;
  launch?: number;
  stun?: number;
  slow?: number;
  poison?: number;
  origin?: Vector3;
}

interface CompanionVisual {
  rig: CharacterRig;
  motion: Group;
  jaw: Group | null;
  tail: Group | null;
  arms: Group[];
  legs: Group[];
  fins: Group[];
  baseY: number;
}

interface CompanionUnit {
  id: string;
  label: string;
  index: number;
  visual: CompanionVisual;
  state: CompanionState;
  stateTime: number;
  cooldown: number;
  cooldownMax: number;
  target: NPC | null;
  style: AssistStyle;
  attackCount: number;
  hitApplied: boolean;
  melee: boolean;
  shell: boolean;
  dashDirection: Vector3;
  pounceStart: Vector3;
  pounceTarget: Vector3;
  formation: Vector3;
}

interface CompanionCallbacks {
  damage: (npc: NPC, amount: number, options: CompanionDamageOptions) => void;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smooth = (value: number): number => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const scratchA = new Vector3();
const scratchB = new Vector3();

function triangleGeometry(points: [number, number, number][]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  geometry.computeVertexNormals();
  return geometry;
}

function eggGeometry(): SphereGeometry {
  const geometry = new SphereGeometry(0.32, 14, 10);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    const taper = 1 - Math.max(0, y / 0.32) * 0.2;
    position.setXYZ(i, position.getX(i) * taper, y * 1.22, position.getZ(i) * taper);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function grinGeometry(width: number, y: number, z: number): TubeGeometry {
  const curve = new CatmullRomCurve3([
    new Vector3(-width * 0.5, y + 0.025, z),
    new Vector3(0, y - 0.025, z + 0.012),
    new Vector3(width * 0.5, y + 0.035, z),
  ]);
  return new TubeGeometry(curve, 8, 0.012, 5, false);
}

function newVisual(height: number): CompanionVisual {
  const rig = new CharacterRig(height);
  const motion = new Group();
  rig.visual.add(motion);
  return { rig, motion, jaw: null, tail: null, arms: [], legs: [], fins: [], baseY: 0 };
}

function buildShokwav(): CompanionVisual {
  const visual = newVisual(2.2);
  const { rig, motion } = visual;
  visual.baseY = 1.3;
  const armor = rig.material('#153343', '#4cf4ff');
  const dark = rig.material('#09151f', '#2cb3ce');
  const belly = rig.material('#76939a', '#c9fcff');
  const metal = rig.material('#45515c', '#78f6ff', '#2cd9f0', 0.08);
  const cyan = rig.glow('#42ecff', 1.45);
  const red = rig.glow('#ff365c', 1.55);
  const teeth = rig.material('#edf8ed', '#a7fbff');
  // Long pointed shark profile, pale jaw, visible mouth cavity and articulated bite.
  rig.part(new SphereGeometry(0.62, 14, 10), armor, motion, { scale: [0.82, 0.72, 1.8], ink: 1.8 });
  rig.part(new SphereGeometry(0.48, 12, 8), belly, motion, { position: [0, -0.24, 0.2], scale: [0.83, 0.42, 1.85], outline: false });
  rig.part(new ConeGeometry(0.43, 0.78, 8), armor, motion, { position: [0, 0.04, 1.02], rotation: [Math.PI / 2, 0, 0], scale: [1.08, 1, 0.75], ink: 1.6 });
  rig.part(new BoxGeometry(0.64, 0.14, 0.62), dark, motion, { position: [0, -0.16, 0.93], rotation: [-0.08, 0, 0], outline: false });
  const jaw = new Group(); jaw.position.set(0, -0.18, 0.62); motion.add(jaw); visual.jaw = jaw;
  rig.part(new BoxGeometry(0.59, 0.16, 0.72), belly, jaw, { position: [0, -0.09, 0.29], rotation: [0.07, 0, 0], ink: 1.4 });
  for (const side of [-1, 1]) for (let i = 0; i < 4; i += 1) {
    const z = 0.12 + i * 0.15;
    rig.part(new ConeGeometry(0.035, 0.13, 4), teeth, motion, { position: [side * (0.27 - i * 0.025), -0.12, 0.72 + i * 0.14], rotation: [0, 0, Math.PI], outline: false });
    rig.part(new ConeGeometry(0.033, 0.12, 4), teeth, jaw, { position: [side * (0.25 - i * 0.024), 0.015, z], outline: false });
  }
  // Cybernetic gill plates, bolts and mismatched demonic/CRT eyes.
  for (const side of [-1, 1]) {
    rig.part(new BoxGeometry(0.055, 0.42, 0.74), metal, motion, { position: [side * 0.5, 0.02, 0.05], rotation: [0, side * 0.12, side * -0.08], ink: 1.2 });
    for (let i = 0; i < 3; i += 1) rig.part(new BoxGeometry(0.025, 0.23, 0.035), cyan, motion, { position: [side * 0.535, 0.03, 0.28 - i * 0.17], rotation: [0, 0, side * -0.24], outline: false });
    rig.part(new BoxGeometry(0.055, 0.17, 0.24), dark, motion, { position: [side * 0.43, 0.18, 0.66], rotation: [0, side * -0.35, 0], outline: false });
    rig.part(new BoxGeometry(0.06, 0.09, 0.15), side < 0 ? red : cyan, motion, { position: [side * 0.455, 0.19, 0.69], rotation: [0, side * -0.35, side * -0.14], outline: false });
    for (const z of [-0.2, 0.25]) rig.part(new SphereGeometry(0.035, 6, 5), cyan, motion, { position: [side * 0.54, -0.13, z], outline: false });
    const fin = new Group(); fin.position.set(side * 0.43, -0.13, 0.1); motion.add(fin); visual.fins.push(fin);
    const finMat = rig.material('#1b4557', '#4cf4ff'); finMat.side = DoubleSide;
    rig.part(triangleGeometry([[0, 0, 0.25], [side * 0.92, -0.28, -0.32], [0, 0, -0.4]]), finMat, fin, { ink: 1.4 });
  }
  const dorsalMat = rig.material('#102b39', '#4cf4ff'); dorsalMat.side = DoubleSide;
  rig.part(triangleGeometry([[0, 0.35, 0.2], [0, 1.1, -0.32], [0, 0.32, -0.58]]), dorsalMat, motion, { ink: 1.6 });
  rig.part(new RingGeometry(0.18, 0.22, 12), cyan, motion, { position: [0, 0.47, -0.12], rotation: [-Math.PI / 2, 0, 0], outline: false });
  const tail = new Group(); tail.position.set(0, 0, -0.98); motion.add(tail); visual.tail = tail;
  rig.part(new CylinderGeometry(0.15, 0.3, 0.9, 8), metal, tail, { position: [0, 0, -0.35], rotation: [Math.PI / 2, 0, 0], ink: 1.4 });
  rig.part(triangleGeometry([[0, 0, -0.7], [0, 0.86, -1.14], [0, 0.08, -1.22]]), dorsalMat, tail, { ink: 1.4 });
  rig.part(triangleGeometry([[0, 0, -0.7], [0, -0.58, -1.1], [0, 0.06, -1.22]]), dorsalMat, tail, { ink: 1.4 });
  rig.part(new BoxGeometry(0.08, 0.08, 0.62), cyan, tail, { position: [0, 0, -0.38], outline: false });
  rig.batchStaticMeshes();
  return visual;
}

function buildShadow(index: number): CompanionVisual {
  const visual = newVisual(1.05);
  const { rig, motion } = visual;
  visual.baseY = 0.08;
  const shadow = rig.material(index === 1 ? '#17111e' : '#100e18', '#8dffb0');
  const eye = rig.glow(index === 1 ? '#ff586d' : '#f4f0c9', 1.3);
  const grin = rig.glow(index === 2 ? '#7dff9e' : '#ecd88b', 1.25);
  rig.part(new ConeGeometry(0.24, 0.56, 7), shadow, motion, { position: [0, 0.35, 0], rotation: [0, 0, Math.PI], ink: 1.5 });
  rig.part(new SphereGeometry(0.25, 12, 8), shadow, motion, { position: [0, 0.69, 0.02], scale: [0.92, 1.03, 0.82], ink: 1.6 });
  rig.part(new SphereGeometry(0.13, 10, 7), shadow, motion, { position: [0, 0.61, 0.19], scale: [0.9, 0.65, 1], outline: false });
  for (const side of [-1, 1]) {
    rig.part(new SphereGeometry(0.075, 8, 6), eye, motion, { position: [side * 0.095, 0.73, 0.205], scale: [0.9, 1.15, 0.32], outline: false });
    rig.part(new SphereGeometry(0.022, 6, 5), shadow, motion, { position: [side * 0.095, 0.73, 0.232], scale: [0.6, 1.4, 0.25], outline: false });
    const horn = new CatmullRomCurve3([new Vector3(side * 0.12, 0.87, 0), new Vector3(side * (0.2 + index * 0.025), 1.07, -0.02), new Vector3(side * (0.16 + index * 0.05), 1.2 + index * 0.035, 0)]);
    rig.part(new TubeGeometry(horn, 8, 0.032, 5, false), shadow, motion, { ink: 1.2 });
    if (index === 0) rig.segment(motion, new Vector3(side * 0.18, 1.04, 0), new Vector3(side * 0.31, 1.1, 0), 0.018, shadow, false);
    const arm = new Group(); arm.position.set(side * 0.18, 0.5, 0); motion.add(arm); visual.arms.push(arm);
    rig.part(createCleanCapsuleGeometry(0.025, 0.32, 3, 6), shadow, arm, { position: [0, -0.17, 0], rotation: [0, 0, side * -0.25], outline: false });
    for (let finger = -1; finger <= 1; finger += 1) rig.part(new ConeGeometry(0.012, 0.1, 4), grin, arm, { position: [finger * 0.028, -0.38, 0.02], rotation: [0, 0, Math.PI], outline: false });
    const leg = new Group(); leg.position.set(side * 0.09, 0.17, 0); motion.add(leg); visual.legs.push(leg);
    rig.part(createCleanCapsuleGeometry(0.032, 0.2, 3, 6), shadow, leg, { position: [0, -0.11, 0], outline: false });
    rig.part(new SphereGeometry(0.055, 7, 5), shadow, leg, { position: [0, -0.23, 0.055], scale: [0.75, 0.45, 1.35], outline: false });
  }
  rig.part(grinGeometry(0.25, 0.6, 0.292), grin, motion, { outline: false });
  for (let i = -2; i <= 2; i += 1) rig.part(new BoxGeometry(0.018, 0.038, 0.012), shadow, motion, { position: [i * 0.043, 0.598 + Math.abs(i) * 0.008, 0.305], outline: false });
  if (index === 1) {
    const tie = new Shape(); tie.moveTo(0, 0.06); tie.lineTo(-0.09, 0.11); tie.lineTo(-0.09, -0.03); tie.lineTo(0, 0.02); tie.lineTo(0.09, -0.03); tie.lineTo(0.09, 0.11); tie.closePath();
    rig.part(new ShapeGeometry(tie), rig.material('#a91f3e'), motion, { position: [0, 0.43, 0.2], scale: [0.65, 0.65, 0.65], outline: false });
  }
  const tail = new Group(); tail.position.set(0, 0.28, -0.12); motion.add(tail); visual.tail = tail;
  const tailCurve = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.18, 0.04, -0.25), new Vector3(0.08, 0.24, -0.4)]);
  rig.part(new TubeGeometry(tailCurve, 8, 0.022, 5, false), shadow, tail, { outline: false });
  rig.batchStaticMeshes();
  return visual;
}

function buildEgg(index: number): CompanionVisual {
  const visual = newVisual(1.05);
  const { rig, motion } = visual;
  visual.baseY = 0.43;
  const shell = rig.material(index === 0 ? '#f3e7ce' : '#e8dcc4', '#ffd582');
  const dark = rig.material('#211923', '#d18b67');
  const gold = rig.material('#a66a32', '#ffd177');
  const eye = rig.glow('#ffd54d', 1.2);
  rig.part(eggGeometry(), shell, motion, { ink: 1.7 });
  // Egg Boiz have tiny yellow eyes, cracks and spindly black cartoon limbs.
  for (const side of [-1, 1]) {
    rig.part(new SphereGeometry(0.045, 8, 6), eye, motion, { position: [side * 0.095, 0.06, 0.28], scale: [0.85, 1.35, 0.28], outline: false });
    const arm = new Group(); arm.position.set(side * 0.27, -0.02, 0); motion.add(arm); visual.arms.push(arm);
    rig.part(createCleanCapsuleGeometry(0.027, 0.25, 3, 6), dark, arm, { position: [0, -0.12, 0], rotation: [0, 0, side * -0.3], outline: false });
    const leg = new Group(); leg.position.set(side * 0.12, -0.32, 0); motion.add(leg); visual.legs.push(leg);
    rig.part(createCleanCapsuleGeometry(0.03, 0.17, 3, 6), dark, leg, { position: [0, -0.09, 0], outline: false });
    rig.part(new SphereGeometry(0.065, 7, 5), dark, leg, { position: [0, -0.19, 0.055], scale: [0.85, 0.45, 1.3], outline: false });
  }
  rig.part(grinGeometry(0.15, -0.055, 0.3), dark, motion, { outline: false });
  rig.segment(motion, new Vector3(-0.21, 0.21, 0.21), new Vector3(-0.13, 0.14, 0.285), 0.009, dark, false);
  rig.segment(motion, new Vector3(-0.13, 0.14, 0.285), new Vector3(-0.18, 0.09, 0.29), 0.009, dark, false);
  if (index === 0) {
    // Frank: cracked officer cap and red leader's bow tie.
    rig.part(new CylinderGeometry(0.24, 0.27, 0.1, 10), dark, motion, { position: [0, 0.37, -0.01], rotation: [0.06, 0, -0.12], ink: 1.2 });
    rig.part(new BoxGeometry(0.3, 0.025, 0.17), gold, motion, { position: [0, 0.34, 0.15], rotation: [0.06, 0, -0.12], outline: false });
    rig.part(new SphereGeometry(0.045, 7, 5), eye, motion, { position: [0, 0.39, 0.225], scale: [1, 1, 0.3], outline: false });
    const bow = new Shape(); bow.moveTo(0, 0); bow.lineTo(-0.11, 0.07); bow.lineTo(-0.1, -0.07); bow.lineTo(0, 0); bow.lineTo(0.1, -0.07); bow.lineTo(0.11, 0.07); bow.closePath();
    rig.part(new ShapeGeometry(bow), rig.material('#b92e42'), motion, { position: [0, -0.18, 0.25], outline: false });
  } else {
    const helmet = rig.material(index === 1 ? '#444239' : '#343c43', '#e6bc6d');
    rig.part(new SphereGeometry(0.3, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.48), helmet, motion, { position: [0, 0.15, -0.015], scale: [1.04, 0.85, 1.04], ink: 1.3 });
    rig.part(new CylinderGeometry(0.32, 0.32, 0.035, 12), helmet, motion, { position: [0, 0.17, 0], outline: false });
  }
  // Every Boiz carries a comically oversized Pentious popgun; Frank's is brass-trimmed.
  const gun = new Group(); gun.position.set(0, -0.2, 0.1); visual.arms[1].add(gun);
  rig.part(new BoxGeometry(0.11, 0.13, 0.32), index === 0 ? gold : dark, gun, { position: [0, 0, 0.12], ink: 1.1 });
  rig.part(new CylinderGeometry(0.045, 0.055, 0.28, 7), dark, gun, { position: [0, 0.015, 0.38], rotation: [Math.PI / 2, 0, 0], outline: false });
  rig.part(new TorusGeometry(0.056, 0.012, 5, 10), eye, gun, { position: [0, 0.015, 0.52], outline: false });
  rig.batchStaticMeshes();
  return visual;
}

function createUnit(spec: CompanionSpec, index: number): CompanionUnit {
  const visual = spec.kind === 'shokwav' ? buildShokwav() : spec.kind === 'shadows' ? buildShadow(index) : buildEgg(index);
  const id = `${spec.kind}-${index}`;
  const label = spec.kind === 'shokwav' ? 'Shok.wav' : spec.kind === 'eggs'
    ? index === 0 ? 'Frank' : `Egg Boiz ${index === 1 ? '#47' : '#83'}`
    : `Little Shadow ${['I', 'II', 'III'][index]}`;
  visual.rig.root.name = `companion-${id}`;
  visual.rig.root.userData.companionKind = spec.kind;
  visual.rig.root.userData.companionName = label;
  return {
    id, label, index, visual, state: 'following', stateTime: 0,
    cooldown: 0.7 + index * 0.45, cooldownMax: spec.kind === 'shokwav' ? 3.2 : spec.kind === 'eggs' ? 2.25 : 2.6,
    target: null, style: 'auto', attackCount: 0, hitApplied: false, melee: false, shell: false,
    dashDirection: new Vector3(), pounceStart: new Vector3(), pounceTarget: new Vector3(), formation: new Vector3(),
  };
}

export class CompanionSystem {
  readonly group = new Group();
  private units: CompanionUnit[] = [];
  private spec: CompanionSpec | null = null;
  private lastSequence = -1;
  private active = true;
  private totalAttacks = 0;
  private lastStatus = 'IN FORMATION · READY';

  constructor(
    scene: Scene,
    private readonly world: World,
    private readonly npcs: NPCManager,
    private readonly vfx: VFXSystem,
    private readonly audio: AudioManager,
    private readonly callbacks: CompanionCallbacks,
  ) {
    this.group.name = 'player-companions';
    scene.add(this.group);
  }

  configure(spec: CompanionSpec | undefined, outlines: boolean, position: Vector3, yaw: number): void {
    this.clearUnits();
    this.spec = spec ?? null;
    this.lastSequence = -1;
    this.totalAttacks = 0;
    if (!spec) { this.lastStatus = ''; return; }
    for (let i = 0; i < spec.count; i += 1) {
      const unit = createUnit(spec, i);
      this.formationPosition(unit, position, yaw, true, unit.formation);
      unit.visual.rig.root.position.copy(unit.formation);
      unit.visual.rig.root.rotation.y = yaw;
      unit.visual.rig.setOutlines(outlines);
      this.group.add(unit.visual.rig.root);
      this.units.push(unit);
    }
    this.lastStatus = 'SOUL CONTRACT · READY';
  }

  private clearUnits(): void {
    for (const unit of this.units) {
      this.vfx.clearTrail(`companion-${unit.id}`);
      unit.visual.rig.dispose();
    }
    this.units = [];
    this.group.clear();
  }

  setOutlines(enabled: boolean): void {
    this.units.forEach((unit) => unit.visual.rig.setOutlines(enabled));
  }

  get snapshot(): CompanionSnapshot | null {
    if (!this.spec || !this.units.length) return null;
    const priority: CompanionState[] = ['attacking', 'winding', 'hunting', 'recovering', 'regrouping', 'following'];
    const state = priority.find((candidate) => this.units.some((unit) => unit.state === candidate)) ?? 'following';
    const active = this.units.find((unit) => unit.state === state) ?? this.units[0];
    const cooldown = Math.max(0, ...this.units.map((unit) => unit.cooldown));
    const cooldownMax = Math.max(...this.units.map((unit) => unit.cooldownMax));
    let status = this.lastStatus;
    if (state === 'attacking') status = this.spec.kind === 'shokwav' ? 'BREACH BITE // LIVE' : this.spec.kind === 'shadows' ? `${active.label.toUpperCase()} // DOGPILE` : active.shell ? 'SHELL VOLLEY // LIVE' : `${active.label.toUpperCase()} // FIRING`;
    else if (state === 'winding') status = this.spec.kind === 'shokwav' ? 'SHOK.WAV // CHARGING BREACH' : this.spec.kind === 'shadows' ? 'VOODOO CREW // CONJURING' : active.shell ? 'EGG BOIZ // SHELLING TARGET' : 'EGG BOIZ // TAKING AIM';
    else if (state === 'hunting') status = `${active.label.toUpperCase()} // ENGAGING`;
    else if (state === 'recovering') status = `ASSIST LANDED · ${cooldown.toFixed(1)}s`;
    else if (state === 'regrouping') status = 'REGROUPING TO MASTER';
    return { name: this.spec.name, count: this.units.length, state, status, cooldown, cooldownMax, attacks: this.totalAttacks };
  }

  get debugUnits(): { id: string; label: string; state: CompanionState; attacks: number; position: [number, number, number] }[] {
    return this.units.map((unit) => ({ id: unit.id, label: unit.label, state: unit.state, attacks: unit.attackCount, position: unit.visual.rig.root.position.toArray() }));
  }

  update(dt: number, time: number, context: CompanionUpdateContext): void {
    if (!this.active || !this.spec || !this.units.length) return;
    if (context.preview) {
      this.units.forEach((unit) => {
        unit.state = 'following'; unit.target = null;
        this.formationPosition(unit, context.playerPosition, context.playerYaw, true, unit.formation);
        unit.visual.rig.root.position.lerp(unit.formation, 1 - Math.exp(-dt * 10));
        const previewYaw = context.playerYaw + (this.spec?.kind === 'shokwav' ? -0.72 : 0);
        unit.visual.rig.root.rotation.y += Math.atan2(Math.sin(previewYaw - unit.visual.rig.root.rotation.y), Math.cos(previewYaw - unit.visual.rig.root.rotation.y)) * (1 - Math.exp(-dt * 8));
        this.animateUnit(unit, time, dt, 0, context.demon, true);
      });
      this.lastStatus = 'SOUL CONTRACT · POSED';
      return;
    }
    const validFocus = context.focusTarget && !context.focusTarget.dead && context.focusTarget.root.visible ? context.focusTarget : null;
    const target = context.dead ? null : validFocus ?? this.npcs.nearestEnemy(context.playerPosition, this.spec.kind === 'eggs' ? 16 : 13.5);
    if (context.actionSequence !== this.lastSequence) {
      const previous = this.lastSequence;
      this.lastSequence = context.actionSequence;
      if (previous >= 0 && target) this.onPlayerAction(context.action, target, context.playerPosition);
    }
    for (const unit of this.units) {
      unit.cooldown = Math.max(0, unit.cooldown - dt * (context.demon ? 1.35 : 1));
      if (unit.target && (unit.target.dead || !unit.target.root.visible)) {
        unit.target = null;
        if (unit.state !== 'following') { unit.state = 'regrouping'; unit.stateTime = 0.35; }
      }
      this.formationPosition(unit, context.playerPosition, context.playerYaw, false, unit.formation);
      if (context.dead) {
        unit.state = 'regrouping'; unit.target = null;
        this.moveToward(unit, unit.formation, dt, 10);
        this.animateUnit(unit, time, dt, 0.2, context.demon, false);
        continue;
      }
      const distanceToPlayer = unit.visual.rig.root.position.distanceTo(context.playerPosition);
      if (distanceToPlayer > 24) {
        unit.visual.rig.root.position.copy(unit.formation);
        this.vfx.ring(unit.formation, this.spec.kind === 'shokwav' ? '#4cf4ff' : this.spec.kind === 'shadows' ? '#72ff9e' : '#ffd45d', 1.1, 0.25);
        unit.state = 'following'; unit.stateTime = 0;
      }
      if (unit.state === 'following' || unit.state === 'regrouping') {
        if (unit.state === 'regrouping') {
          unit.stateTime -= dt;
          if (unit.stateTime <= 0) unit.state = 'following';
        }
        const rangedHolding = this.spec.kind === 'eggs' && target && unit.cooldown > 0;
        const speed = this.spec.kind === 'shokwav' ? 9 : this.spec.kind === 'shadows' ? 8.5 : 7.5;
        const moved = this.moveToward(unit, rangedHolding ? unit.formation : unit.formation, dt, speed);
        if (target && unit.cooldown <= 0 && unit.state === 'following') this.beginAssist(unit, target, 'auto', context.playerPosition);
        this.animateUnit(unit, time, dt, moved, context.demon, false);
      } else if (unit.state === 'hunting') {
        const victim = unit.target;
        if (!victim) { unit.state = 'regrouping'; unit.stateTime = 0.2; continue; }
        const distance = unit.visual.rig.root.position.distanceTo(victim.root.position);
        const strikeRange = this.spec.kind === 'shokwav' ? 5.8 : 2.8;
        if (distance > strikeRange) {
          scratchA.copy(victim.root.position).sub(unit.visual.rig.root.position).setY(0).normalize();
          scratchB.copy(victim.root.position).addScaledVector(scratchA, -strikeRange * 0.75);
          const moved = this.moveToward(unit, scratchB, dt, this.spec.kind === 'shokwav' ? 12 : 10);
          this.animateUnit(unit, time, dt, moved, context.demon, false);
          if (distance > 19) { unit.state = 'regrouping'; unit.stateTime = 0.3; unit.target = null; }
        } else {
          unit.state = 'winding'; unit.stateTime = this.spec.kind === 'shokwav' ? 0.24 : 0.17;
          this.face(unit, victim.root.position, dt, 18);
          this.animateUnit(unit, time, dt, 0, context.demon, false);
        }
      } else if (unit.state === 'winding') {
        unit.stateTime -= dt;
        if (unit.target) this.face(unit, unit.target.root.position, dt, 20);
        this.animateUnit(unit, time, dt, 0, context.demon, false);
        if (unit.stateTime <= 0) this.executeAssist(unit);
      } else if (unit.state === 'attacking') {
        unit.stateTime += dt;
        this.updateAttackMovement(unit, context, dt);
        this.animateUnit(unit, time, dt, 1, context.demon, false);
      } else if (unit.state === 'recovering') {
        unit.stateTime -= dt;
        const moved = this.moveToward(unit, unit.formation, dt, 7.5);
        this.animateUnit(unit, time, dt, moved * 0.5, context.demon, false);
        if (unit.stateTime <= 0) { unit.state = 'following'; unit.target = null; unit.shell = false; }
      }
    }
  }

  private onPlayerAction(action: string, target: NPC, playerPosition: Vector3): void {
    if (!this.spec) return;
    const showstopper = action === 'light4' || action === 'skill' || action === 'ultimate' || action.startsWith('branch');
    const comboCall = action === 'light2' || action === 'light3';
    if (!showstopper && !comboCall) return;
    for (const unit of this.units) {
      if (showstopper && unit.state === 'attacking') continue; // Never cancel a bite already dealing damage.
      if (!showstopper && unit.state !== 'following' && unit.state !== 'recovering') continue;
      if (!showstopper && this.spec.kind === 'shokwav' && unit.index !== 0) continue;
      if (!showstopper && this.spec.kind === 'eggs' && action === 'light2' && unit.index !== 0) continue;
      if (showstopper || unit.cooldown <= 0.8) {
        unit.cooldown = 0;
        unit.state = 'following';
        unit.target = null;
        this.beginAssist(unit, target, showstopper ? 'showstopper' : 'combo', playerPosition);
      }
    }
  }

  private beginAssist(unit: CompanionUnit, target: NPC, style: AssistStyle, playerPosition: Vector3): void {
    if (!this.spec || unit.visual.rig.root.position.distanceTo(playerPosition) > 21) return;
    unit.target = target;
    unit.style = style;
    unit.hitApplied = false;
    unit.shell = this.spec.kind === 'eggs' && style === 'showstopper';
    const distance = unit.visual.rig.root.position.distanceTo(target.root.position);
    if (this.spec.kind === 'shokwav') {
      if (distance > 5.8) { unit.state = 'hunting'; return; }
      unit.state = 'winding'; unit.stateTime = style === 'showstopper' ? 0.18 : 0.25;
    } else if (this.spec.kind === 'shadows') {
      unit.melee = style === 'showstopper' || ((unit.attackCount + unit.index) % 3 !== 2 && distance < 7.5);
      if (unit.melee && distance > 2.8) { unit.state = 'hunting'; return; }
      unit.state = 'winding'; unit.stateTime = style === 'showstopper' ? 0.14 + unit.index * 0.055 : 0.24;
    } else {
      if (distance > 18.5) return;
      unit.state = 'winding'; unit.stateTime = style === 'showstopper' ? 0.16 + unit.index * 0.07 : 0.28 + unit.index * 0.04;
    }
  }

  private executeAssist(unit: CompanionUnit): void {
    if (!this.spec || !unit.target || !this.active) { unit.state = 'regrouping'; unit.stateTime = 0.3; return; }
    const target = unit.target;
    unit.state = 'attacking';
    unit.stateTime = 0;
    unit.attackCount += 1;
    this.totalAttacks += 1;
    const origin = unit.visual.rig.root.position.clone();
    const targetPoint = target.root.position.clone();
    if (this.spec.kind === 'shokwav') {
      unit.dashDirection.copy(targetPoint).sub(origin).setY(0).normalize();
      this.face(unit, targetPoint, 1, 100);
      this.vfx.ring(origin, '#4cf4ff', unit.style === 'showstopper' ? 2.2 : 1.4, 0.3);
      this.audio.play('static', unit.style === 'showstopper' ? 1.2 : 0.8);
    } else if (this.spec.kind === 'shadows' && unit.melee) {
      unit.pounceStart.copy(origin);
      unit.pounceTarget.copy(targetPoint).add(new Vector3((unit.index - 1) * 0.45, 0, 0.35));
      unit.dashDirection.copy(unit.pounceTarget).sub(origin).setY(0).normalize();
      this.audio.play('swing', 1.55 + unit.index * 0.08);
    } else if (this.spec.kind === 'shadows') {
      const muzzle = origin.clone().add(new Vector3(0, 0.72, 0));
      const direction = targetPoint.clone().add(new Vector3(0, 1.1, 0)).sub(muzzle).normalize();
      const damage = unit.style === 'showstopper' ? 11 : unit.style === 'combo' ? 9 : 7;
      this.vfx.spawnProjectile({
        position: muzzle, velocity: direction.multiplyScalar(17), color: unit.index === 1 ? '#ff536f' : '#77ff9f',
        damage, radius: 0.42, life: 1.6, pierce: unit.style === 'showstopper', homing: 5.5,
        targetProvider: () => target.dead ? null : target.root.position.clone().add(new Vector3(0, 1.05, 0)),
        status: { slow: unit.style === 'showstopper' ? 2 : 0.8, stun: 0.18 },
      });
      this.vfx.impact(muzzle, '#78ff9c', 5, 2.2);
      unit.hitApplied = true;
      unit.stateTime = -0.16;
    } else {
      const muzzle = origin.clone().add(new Vector3(unit.index === 0 ? 0.3 : 0.34, 0.62, 0.35));
      const aim = targetPoint.clone().add(new Vector3(0, 0.95, 0));
      if (unit.shell) {
        const flight = 0.72 + unit.index * 0.05;
        const gravity = 10;
        const velocity = aim.clone().sub(muzzle).multiplyScalar(1 / flight);
        velocity.y += gravity * flight * 0.5;
        this.vfx.spawnProjectile({
          position: muzzle, velocity, color: '#ffbe4f', damage: 8 + (unit.index === 0 ? 2 : 0), radius: 0.52,
          life: 1.5, gravity, shape: 'orb', status: { stun: 0.35 },
          onGround: this.active ? (point) => {
            if (!this.active) return;
            this.vfx.explosion(point, '#ffb346', 2.3);
            for (const enemy of this.npcs.query(point, 2.6)) this.callbacks.damage(enemy, 9, { origin: point, knockback: 4.5, stun: 0.45, poison: 1.5 });
          } : undefined,
        });
      } else {
        const direction = aim.sub(muzzle).normalize();
        this.vfx.spawnProjectile({
          position: muzzle, velocity: direction.multiplyScalar(23), color: unit.index === 0 ? '#fff0a0' : '#ffc557',
          damage: (unit.style === 'combo' ? 7 : 5) + (unit.index === 0 ? 1 : 0), radius: 0.36, life: 1.5,
          homing: 2.8, targetProvider: () => target.dead ? null : target.root.position.clone().add(new Vector3(0, 0.95, 0)),
          status: { stun: 0.12 },
        });
      }
      this.vfx.impact(muzzle, '#ffd56b', 4, 1.8);
      unit.hitApplied = true;
      unit.stateTime = -0.14;
      if (unit.index === 0) this.audio.play(unit.shell ? 'heavy' : 'impact', 0.55);
    }
  }

  private updateAttackMovement(unit: CompanionUnit, context: CompanionUpdateContext, dt: number): void {
    if (!this.spec) return;
    const duration = this.spec.kind === 'shokwav' ? 0.36 : unit.melee ? 0.32 : 0.16;
    if (this.spec.kind === 'shokwav') {
      const speed = unit.style === 'showstopper' ? 23 : 19;
      unit.visual.rig.root.position.addScaledVector(unit.dashDirection, speed * dt);
      this.world.resolveCollision(unit.visual.rig.root.position, 0.45);
      const victim = unit.target;
      if (victim && !unit.hitApplied && unit.stateTime >= 0.11 && unit.visual.rig.root.position.distanceTo(victim.root.position) < 3.3) {
        unit.hitApplied = true;
        const empowered = unit.style === 'showstopper';
        const marked = victim.stun > 0.1 || victim.marked > 0;
        this.callbacks.damage(victim, (empowered ? 25 : 16) * (marked ? 1.2 : 1), {
          origin: unit.visual.rig.root.position, stun: empowered ? 1.1 : 0.6,
          launch: empowered ? 4.2 : 0, knockback: empowered ? 6 : 3.5,
        });
        victim.marked = Math.max(victim.marked, 2.5);
        this.vfx.slash(victim.root.position, unit.visual.rig.root.rotation.y, '#4cf4ff', empowered, 1);
        const chained = this.npcs.query(victim.root.position, 4).find((npc) => npc !== victim);
        if (chained) {
          this.vfx.beam(victim.root.position.clone().add(new Vector3(0, 1.2, 0)), chained.root.position.clone().add(new Vector3(0, 1.2, 0)), '#73f5ff', 0.1, 0.2);
          this.callbacks.damage(chained, empowered ? 12 : 7, { origin: victim.root.position, stun: 0.55, knockback: 1 });
        }
      }
    } else if (this.spec.kind === 'shadows' && unit.melee) {
      const t = clamp01(Math.max(0, unit.stateTime) / duration);
      unit.visual.rig.root.position.lerpVectors(unit.pounceStart, unit.pounceTarget, smooth(t));
      if (unit.target && !unit.hitApplied && t >= 0.55) {
        unit.hitApplied = true;
        const empowered = unit.style === 'showstopper';
        this.callbacks.damage(unit.target, empowered ? 10 : unit.style === 'combo' ? 8 : 6, {
          origin: unit.pounceStart, slow: empowered ? 2.2 : 1.1, stun: empowered ? 0.45 : 0.22, knockback: 1.5,
        });
        this.vfx.ring(unit.target.root.position, unit.index === 1 ? '#ff536f' : '#76ff9e', empowered ? 1.9 : 1.15, 0.28);
      }
    }
    const trailColor = this.spec.kind === 'shokwav' ? '#4cf4ff' : unit.index === 1 ? '#ff536f' : '#76ff9e';
    if (this.spec.kind !== 'eggs') {
      scratchA.copy(unit.visual.rig.root.position).add(new Vector3(0, this.spec.kind === 'shokwav' ? 1.3 : 0.45, 0));
      this.vfx.trail(`companion-${unit.id}`, scratchA, trailColor, unit.stateTime >= 0 && unit.stateTime < duration, this.spec.kind === 'shokwav' ? 0.45 : 0.18);
    }
    if (unit.stateTime >= duration) {
      const demonFactor = context.demon ? 0.78 : 1;
      unit.cooldownMax = (this.spec.kind === 'shokwav' ? unit.style === 'showstopper' ? 2.7 : 3.4 : this.spec.kind === 'shadows' ? 2.45 + unit.index * 0.22 : unit.shell ? 3.1 : 2.15 + unit.index * 0.2) * demonFactor;
      unit.cooldown = unit.cooldownMax;
      this.vfx.clearTrail(`companion-${unit.id}`);
      unit.state = 'recovering';
      unit.stateTime = this.spec.kind === 'shokwav' ? 0.55 : 0.35;
    }
  }

  private formationPosition(unit: CompanionUnit, player: Vector3, yaw: number, preview: boolean, target: Vector3): Vector3 {
    if (!this.spec) return target.copy(player);
    let localX = 0;
    let localZ = -1.7;
    if (this.spec.kind === 'shokwav') { localX = preview ? -1.55 : -1.9; localZ = preview ? 0.05 : -0.75; }
    else if (this.spec.kind === 'shadows') {
      localX = (unit.index - 1) * (preview ? 0.95 : 0.8);
      localZ = preview ? (unit.index === 1 ? 0.48 : -0.02) : -1.15 - (unit.index === 1 ? 0.55 : 0);
    } else {
      localX = (unit.index - 1) * (preview ? 0.88 : 1.05);
      localZ = preview ? (unit.index === 0 ? 0.25 : -0.05) : -1.55 - (unit.index === 0 ? 0.45 : 0);
    }
    const sin = Math.sin(yaw); const cos = Math.cos(yaw);
    target.set(player.x + localX * cos + localZ * sin, 0, player.z - localX * sin + localZ * cos);
    return target;
  }

  private moveToward(unit: CompanionUnit, destination: Vector3, dt: number, speed: number): number {
    const position = unit.visual.rig.root.position;
    scratchA.copy(destination).sub(position).setY(0);
    const distance = scratchA.length();
    if (distance < 0.04) return 0;
    const step = Math.min(distance, speed * dt * (distance > 5 ? 1.35 : 1));
    scratchA.multiplyScalar(1 / distance);
    position.addScaledVector(scratchA, step);
    this.world.resolveCollision(position, this.spec?.kind === 'shokwav' ? 0.48 : 0.22);
    this.face(unit, destination, dt, 9);
    return clamp01(distance / 2.5);
  }

  private face(unit: CompanionUnit, destination: Vector3, dt: number, speed: number): void {
    scratchA.copy(destination).sub(unit.visual.rig.root.position).setY(0);
    if (scratchA.lengthSq() < 0.001) return;
    const yaw = Math.atan2(scratchA.x, scratchA.z);
    const delta = Math.atan2(Math.sin(yaw - unit.visual.rig.root.rotation.y), Math.cos(yaw - unit.visual.rig.root.rotation.y));
    unit.visual.rig.root.rotation.y += delta * Math.min(1, dt * speed);
  }

  private animateUnit(unit: CompanionUnit, time: number, dt: number, move: number, demon: boolean, preview: boolean): void {
    if (!this.spec) return;
    const { motion, jaw, tail, arms, legs, fins } = unit.visual;
    const phase = time * (this.spec.kind === 'eggs' ? 11 : 8) + unit.index * 1.9;
    const attacking = unit.state === 'attacking';
    const winding = unit.state === 'winding';
    if (this.spec.kind === 'shokwav') {
      motion.position.y = 1.3 + Math.sin(time * 2.7) * 0.12 + (attacking ? Math.sin(clamp01(unit.stateTime / 0.36) * Math.PI) * 0.55 : 0);
      motion.rotation.x = winding ? -0.22 : attacking ? 0.16 : Math.sin(time * 2) * 0.035;
      motion.rotation.z = Math.sin(time * 2.1) * 0.04;
      if (jaw) jaw.rotation.x += (((winding || attacking) ? 0.62 : 0.06 + Math.sin(time * 3) * 0.025) - jaw.rotation.x) * (1 - Math.exp(-dt * 20));
      if (tail) tail.rotation.y = Math.sin(time * (attacking ? 22 : 7)) * (attacking ? 0.5 : 0.28);
      fins.forEach((fin, index) => { fin.rotation.z = (index ? -1 : 1) * (0.12 + Math.sin(time * 4 + index) * 0.12 + (attacking ? 0.35 : 0)); });
    } else if (this.spec.kind === 'shadows') {
      const hop = Math.abs(Math.sin(phase)) * move * 0.16;
      motion.position.y = 0.08 + hop + Math.sin(time * 3 + unit.index) * 0.018 + (attacking && unit.melee ? Math.sin(clamp01(unit.stateTime / 0.32) * Math.PI) * 0.65 : 0);
      motion.rotation.x = winding ? 0.18 : attacking ? -0.2 : 0;
      motion.scale.setScalar((demon ? 1.16 : 1) * (winding ? 0.92 : 1));
      legs.forEach((leg, index) => { leg.rotation.x = Math.sin(phase + index * Math.PI) * move * 0.8; });
      arms.forEach((arm, index) => {
        const casting = winding || (attacking && !unit.melee) || (preview && unit.index === 2 && Math.sin(time * 0.8) > 0.55);
        arm.rotation.x += ((casting ? -1.7 : attacking ? -2.2 : -Math.sin(phase + index * Math.PI) * move * 0.65) - arm.rotation.x) * (1 - Math.exp(-dt * 18));
        arm.rotation.z = (index ? -1 : 1) * (casting ? 0.35 : 0.15);
      });
      if (tail) tail.rotation.y = Math.sin(time * 5 + unit.index) * 0.45;
    } else {
      const hop = Math.abs(Math.sin(phase)) * move * 0.18;
      motion.position.y = 0.43 + hop;
      motion.rotation.z = Math.sin(phase) * move * 0.07 + (winding ? (unit.index - 1) * 0.04 : 0);
      motion.rotation.x = attacking ? -0.18 : 0;
      legs.forEach((leg, index) => { leg.rotation.x = Math.sin(phase + index * Math.PI) * move * 0.9; });
      arms.forEach((arm, index) => {
        const aiming = winding || attacking || (preview && index === 1);
        arm.rotation.x += ((aiming ? -1.38 : Math.sin(phase + index * Math.PI) * move * 0.55) - arm.rotation.x) * (1 - Math.exp(-dt * 18));
      });
    }
  }

  dispose(): void {
    this.active = false;
    this.clearUnits();
    this.group.removeFromParent();
  }
}

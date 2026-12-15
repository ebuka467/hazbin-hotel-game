import {
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import type { AudioManager } from '../core/AudioManager';
import type { InputManager } from '../core/InputManager';
import type { VFXSystem } from '../systems/VFXSystem';
import type { World } from '../world/World';
import type { ActionName, CharacterDefinition, CustomCharacterConfig } from '../types';
import { createCharacterRig, type CharacterRig } from './CharacterFactory';
import type { NPC, NPCManager } from './NPC';

type PlayerAction = 'idle' | 'light' | 'heavy' | 'skill' | 'defense' | 'ultimate' | 'hurt' | 'dead';
export type DefenseResult = 'hit' | 'dodged' | 'blocked' | 'countered' | 'dead';

export interface CombatModifiers {
  bonusHealth: number;
  damage: number;
  cooldown: number;
  lifesteal: number;
  ultimateGain: number;
}

export interface PlayerCallbacks {
  onTowerAttack: (damage: number, range: number, forward: Vector3) => void;
  onCombo: (combo: number) => void;
  onUltimate: () => void;
  onDeath: () => void;
  onShake: (amount: number) => void;
  onBark: () => void;
}

const LIGHT_DURATIONS = [0.29, 0.3, 0.34, 0.47];
const ACTION_BUFFER = 0.19;

export class Player {
  definition: CharacterDefinition;
  rig: CharacterRig;
  health = 150;
  maxHealth = 150;
  ultimate = 0;
  ultimateTime = 0;
  demon = false;
  skillCooldown = 0;
  defenseCooldown = 0;
  combo = 0;
  comboTimer = 0;
  styleScore = 0;
  hitStatic = 0;
  damageFlash = 0;
  dead = false;
  grounded = true;
  traversal = false;
  modifiers: CombatModifiers = { bonusHealth: 0, damage: 1, cooldown: 1, lifesteal: 0, ultimateGain: 1 };
  private custom?: CustomCharacterConfig;
  private action: PlayerAction = 'idle';
  private actionTime = 0;
  private actionDuration = 0;
  private hitTime = 0;
  private hitDone = false;
  private comboStep = 0;
  private comboWindow = 0;
  private comboQueued = false;
  private readonly buffers = new Map<ActionName, number>();
  private verticalVelocity = 0;
  private coyote = 0.12;
  private airJumps = 0;
  private invulnerable = 0;
  private parryWindow = 0;
  private squash = 0;
  private defenseDash = 0;
  private readonly defenseDirection = new Vector3();
  private lastMove = new Vector3(0, 0, -1);
  private charlieBuff = 0;
  private demonPulse = 0;
  private barkCooldown = 0;
  private lastAttackKind = '';
  private readonly defenseVisual = new Group();
  private readonly defenseMaterial: MeshBasicMaterial;

  constructor(
    definition: CharacterDefinition,
    custom: CustomCharacterConfig | undefined,
    private readonly scene: Scene,
    private readonly world: World,
    private readonly npcs: NPCManager,
    private readonly vfx: VFXSystem,
    private readonly audio: AudioManager,
    private readonly callbacks: PlayerCallbacks,
  ) {
    this.definition = definition;
    this.custom = custom;
    this.rig = createCharacterRig(definition, custom);
    this.rig.root.position.set(0, 0, 12);
    this.rig.root.rotation.y = Math.PI;
    scene.add(this.rig.root);
    this.maxHealth = definition.stats.maxHealth;
    this.health = this.maxHealth;


    this.defenseMaterial = new MeshBasicMaterial({
      color: new Color(definition.colors.glow).multiplyScalar(1.5), transparent: true, opacity: 0.55,
      side: DoubleSide, depthWrite: false,
    });
    this.defenseMaterial.toneMapped = false;
    const ring = new Mesh(new RingGeometry(0.78, 0.92, 6), this.defenseMaterial);
    const disc = new Mesh(new CircleGeometry(0.78, 6), this.defenseMaterial.clone());
    (disc.material as MeshBasicMaterial).opacity = 0.12;
    this.defenseVisual.add(ring, disc);
    if (definition.id === 'charlie') {
      for (const side of [-1, 1]) {
        const minion = new Mesh(new SphereGeometry(0.2, 10, 8), this.defenseMaterial);
        minion.position.set(side * 0.85, 0.15, 0);
        this.defenseVisual.add(minion);
      }
    }
    this.defenseVisual.position.set(0, 1.45, 0.95);
    this.defenseVisual.visible = false;
    this.rig.root.add(this.defenseVisual);
  }

  get position(): Vector3 {
    return this.rig.root.position;
  }

  get forward(): Vector3 {
    const yaw = this.rig.root.rotation.y;
    return new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  }

  get currentAction(): string {
    return this.action === 'light' ? `light${this.comboStep}` : this.action;
  }

  get skillCooldownMax(): number {
    return this.definition.skill.cooldown * this.modifiers.cooldown * (this.demon ? 0.62 : 1);
  }

  get defenseCooldownMax(): number {
    return this.definition.defense.cooldown * (this.demon ? 0.72 : 1);
  }

  get style(): { rank: string; label: string } {
    if (this.styleScore >= 92) return { rank: 'SSS', label: 'SATANIC SHOWSTOPPER' };
    if (this.styleScore >= 72) return { rank: 'S', label: 'SHOWSTOPPER' };
    if (this.styleScore >= 52) return { rank: 'A', label: 'ABOMINABLE' };
    if (this.styleScore >= 32) return { rank: 'B', label: 'BLOODY BRILLIANT' };
    if (this.styleScore >= 14) return { rank: 'C', label: 'CHAOTIC' };
    return { rank: 'D', label: 'DREADFUL' };
  }

  get isReflecting(): boolean {
    return this.action === 'defense' && this.definition.defense.kind === 'barrier' && this.actionTime < 0.78;
  }

  setModifiers(modifiers: CombatModifiers): void {
    const healthRatio = this.maxHealth > 0 ? this.health / this.maxHealth : 1;
    this.modifiers = modifiers;
    this.maxHealth = this.definition.stats.maxHealth + modifiers.bonusHealth;
    this.health = Math.min(this.maxHealth, Math.max(1, this.maxHealth * healthRatio));
  }

  setCharacter(definition: CharacterDefinition, custom?: CustomCharacterConfig): void {
    const oldPosition = this.position.clone();
    const oldRotation = this.rig.root.rotation.y;
    const healthRatio = this.health / this.maxHealth;
    const outlines = this.rig.outlines[0]?.visible ?? true;
    const demon = this.demon;
    this.rig.root.remove(this.defenseVisual);
    this.rig.dispose();
    this.definition = definition;
    this.custom = custom;
    this.rig = createCharacterRig(definition, custom);
    this.rig.root.position.copy(oldPosition);
    this.rig.root.rotation.y = oldRotation;
    this.rig.setOutlines(outlines);
    this.rig.setDemon(demon);
    this.rig.root.add(this.defenseVisual);
    this.scene.add(this.rig.root);
    this.defenseMaterial.color.set(definition.colors.glow).multiplyScalar(1.5);
    this.maxHealth = definition.stats.maxHealth + this.modifiers.bonusHealth;
    this.health = Math.max(1, this.maxHealth * healthRatio);
    this.action = 'idle';
    this.skillCooldown = Math.max(this.skillCooldown, 1.5);
  }

  setOutlines(enabled: boolean): void {
    this.rig.setOutlines(enabled);
  }

  queueAction(action: ActionName): void {
    this.buffers.set(action, ACTION_BUFFER);
  }

  teleport(position: Vector3, yaw = Math.PI): void {
    this.position.copy(position);
    this.rig.root.rotation.y = yaw;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.action = 'idle';
    this.invulnerable = 0.8;
    this.vfx.clearProjectiles();
    this.vfx.clearTrail('player');
  }

  respawn(): void {
    this.dead = false;
    this.health = this.maxHealth;
    this.ultimate = Math.max(25, this.ultimate * 0.5);
    this.endDemon();
    this.teleport(new Vector3(0, 0, 13), Math.PI);
    this.combo = 0;
    this.styleScore = 0;
    this.damageFlash = 0;
    this.rig.visual.rotation.z = 0;
    this.rig.visual.position.y = 0;
    this.invulnerable = 1.5;
  }

  heal(amount: number, showNumber = false): void {
    if (this.dead || amount <= 0 || this.health >= this.maxHealth) return;
    const actual = Math.min(amount, this.maxHealth - this.health);
    this.health += actual;
    if (showNumber && actual >= 1) this.vfx.damageNumber(this.position.clone().add(new Vector3(0, 2.8, 0)), actual, 'heal');
  }

  private consume(action: ActionName): boolean {
    if (!this.buffers.has(action)) return false;
    this.buffers.delete(action);
    return true;
  }

  private faceSoftTarget(maxDistance: number, minDot = -0.2): NPC | null {
    const target = this.npcs.nearestEnemy(this.position, maxDistance, this.forward, minDot);
    if (!target) return null;
    const direction = target.root.position.clone().sub(this.position).setY(0);
    this.rig.root.rotation.y = Math.atan2(direction.x, direction.z);
    return target;
  }

  private startLight(step: number): void {
    this.comboStep = step;
    this.action = 'light';
    this.actionTime = 0;
    this.actionDuration = LIGHT_DURATIONS[step] / (this.demon ? 1.3 : 1);
    this.hitTime = this.actionDuration * (step === 3 ? 0.46 : 0.38);
    this.hitDone = false;
    this.comboQueued = false;
    this.comboWindow = 0;
    this.faceSoftTarget(5.2, -0.35);
    this.audio.play('swing', 0.92 + step * 0.1);
  }

  private startHeavy(): void {
    this.action = 'heavy';
    this.actionTime = 0;
    this.actionDuration = this.demon ? 0.5 : 0.64;
    this.hitTime = this.actionDuration * 0.44;
    this.hitDone = false;
    this.comboWindow = 0;
    this.faceSoftTarget(5.8, -0.3);
    this.audio.play('heavy');
  }

  private startSkill(): void {
    this.action = 'skill';
    this.actionTime = 0;
    this.actionDuration = 0.72;
    this.hitTime = 0.27;
    this.hitDone = false;
    this.skillCooldown = this.skillCooldownMax;
    this.faceSoftTarget(16, -1);
    this.audio.play(this.definition.id === 'alastor' || this.definition.id === 'vox' ? 'static' : 'skill', 0.9 + this.definition.stats.power * 0.05);
    if (this.barkCooldown <= 0) {
      this.callbacks.onBark();
      this.barkCooldown = 5;
    }
  }

  private startDefense(): void {
    const kind = this.definition.defense.kind;
    this.action = 'defense';
    this.actionTime = 0;
    this.actionDuration = kind === 'teleport' || kind === 'glitch' ? 0.36 : kind === 'shield' ? 1.15 : kind === 'barrier' ? 0.9 : 0.68;
    this.hitDone = true;
    this.parryWindow = kind === 'barrier' ? 0.55 : kind === 'shield' ? 0.28 : 0.34;
    this.defenseCooldown = this.defenseCooldownMax;
    this.defenseVisual.visible = kind === 'shield' || kind === 'barrier';
    this.defenseDirection.copy(this.forward);
    if (kind === 'teleport' || kind === 'glitch') {
      this.invulnerable = this.actionDuration + 0.1;
      this.defenseDash = kind === 'glitch' ? 8 : 6.5;
      this.vfx.explosion(this.position.clone().add(new Vector3(0, 0.8, 0)), this.definition.colors.glow, 1.2);
      this.hitStatic = this.definition.id === 'alastor' || this.definition.id === 'vox' ? 0.75 : 0.18;
      if (this.definition.id === 'angel') {
        // The web decoy remains at departure and snares pursuers crossing it.
        for (const enemy of this.npcs.query(this.position, 2.6)) {
          this.hitEnemy(enemy, 4, { slow: 3, stun: 0.25, knockback: 0, color: '#f7d8ed', attackKind: 'decoy' });
        }
      }
      this.audio.play('static');
    } else if (this.definition.id === 'rosie') {
      this.defenseDirection.set(Math.cos(this.rig.root.rotation.y), 0, -Math.sin(this.rig.root.rotation.y));
      this.defenseDash = 2.1;
      this.invulnerable = 0.18;
    } else {
      if (kind === 'counter') this.vfx.ring(this.position.clone().add(new Vector3(0, 0.7, 0)), this.definition.colors.glow, 1.8, 0.28);
      this.audio.play('swing', 1.45);
    }
  }

  private startUltimate(): void {
    this.ultimate = 0;
    this.demon = true;
    this.ultimateTime = this.definition.ultimate.duration;
    this.rig.setDemon(true);
    this.action = 'ultimate';
    this.actionTime = 0;
    this.actionDuration = 1;
    this.hitTime = 0.32;
    this.hitDone = false;
    this.invulnerable = 1.1;
    this.hitStatic = this.definition.id === 'alastor' || this.definition.id === 'vox' ? 1.6 : 0.2;
    this.demonPulse = 0.4;
    if (this.definition.id === 'charlie') this.charlieBuff = this.definition.ultimate.duration;
    this.audio.play('ultimate');
    this.callbacks.onUltimate();
    this.callbacks.onShake(1.1);
  }

  private endDemon(): void {
    this.demon = false;
    this.ultimateTime = 0;
    this.rig.setDemon(false);
  }

  private canCancelAction(): boolean {
    if (this.action === 'idle') return true;
    if (this.action === 'hurt' || this.action === 'dead' || this.action === 'ultimate') return false;
    return this.hitDone && this.actionTime > this.hitTime + 0.045;
  }

  update(dt: number, time: number, input: InputManager, cameraYaw: number): void {
    for (const [action, remaining] of this.buffers) {
      const next = remaining - dt;
      if (next <= 0) this.buffers.delete(action);
      else this.buffers.set(action, next);
    }
    this.skillCooldown = Math.max(0, this.skillCooldown - dt);
    this.defenseCooldown = Math.max(0, this.defenseCooldown - dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.parryWindow = Math.max(0, this.parryWindow - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.hitStatic = Math.max(0, this.hitStatic - dt * 1.4);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.charlieBuff = Math.max(0, this.charlieBuff - dt);
    this.barkCooldown = Math.max(0, this.barkCooldown - dt);
    this.squash += (0 - this.squash) * (1 - Math.exp(-dt * 14));

    if (this.combo > 0) {
      this.comboTimer -= dt * (this.definition.id === 'velvette' ? 0.6 : 1);
      if (this.comboTimer <= 0) this.combo = 0;
    }
    const styleDecay = this.definition.id === 'velvette' ? 0.6 : 1;
    this.styleScore = Math.max(0, this.styleScore - dt * (this.combo > 0 ? 1.2 : 5.5) * styleDecay);

    if (this.demon) {
      this.ultimateTime -= dt;
      this.demonPulse -= dt;
      if (this.demonPulse <= 0) {
        this.demonPulse = 1.35;
        this.vfx.ring(this.position, this.definition.ultimate.color, 2.4, 0.45);
        if (this.definition.id === 'vox' || this.definition.id === 'alastor') this.hitStatic = Math.max(this.hitStatic, 0.22);
        if (this.definition.id === 'rosie') {
          for (const enemy of this.npcs.query(this.position, 5.5)) {
            enemy.charmed = Math.max(enemy.charmed, 2.2);
            enemy.setReaction('charm', 1.5);
          }
          this.fireHomingSwarm(2, 10, this.definition.ultimate.color);
        } else if (this.definition.id === 'husk') {
          this.fireFan(5, 0.16, 10, 'card');
        } else if (this.definition.id === 'pentious') {
          this.fireFan(3, 0.22, 14, 'orb');
        }
      }
      if (this.ultimateTime <= 0) this.endDemon();
    }

    if (this.dead) {
      this.rig.animate(time, dt, { move: 0, grounded: true, action: 'dead', progress: 1, comboStep: 0, demon: this.demon, traversal: false, squash: 0 });
      return;
    }

    if (this.buffers.has('ultimate') && !this.demon && this.ultimate >= 100 && this.action !== 'hurt') {
      this.consume('ultimate');
      this.startUltimate();
    }
    if (this.canCancelAction()) {
      if (this.buffers.has('defense') && this.defenseCooldown <= 0) {
        this.consume('defense');
        this.startDefense();
      } else if (this.buffers.has('skill') && this.skillCooldown <= 0) {
        this.consume('skill');
        this.startSkill();
      } else if (this.buffers.has('heavy')) {
        this.consume('heavy');
        this.startHeavy();
      } else if (this.action === 'idle' && this.buffers.has('light')) {
        this.consume('light');
        this.startLight(this.comboWindow > 0 ? Math.min(3, this.comboStep + 1) : 0);
      }
    }
    if (this.action === 'light' && this.buffers.has('light') && this.actionTime >= this.hitTime * 0.8) {
      this.consume('light');
      this.comboQueued = true;
    }

    this.updateMovement(dt, input, cameraYaw);
    this.updateAction(dt);

    const targetScale = this.demon ? (this.definition.id === 'alastor' ? 1.3 : 1.1) : 1;
    const scale = this.rig.root.scale.x + (targetScale - this.rig.root.scale.x) * (1 - Math.exp(-dt * 9));
    this.rig.root.scale.setScalar(scale);
    this.defenseVisual.visible = this.action === 'defense' && ['shield', 'barrier'].includes(this.definition.defense.kind);
    if (this.defenseVisual.visible) {
      this.defenseVisual.rotation.z = time * 0.8;
      this.defenseMaterial.opacity = 0.45 + Math.sin(time * 12) * 0.15;
    }

    const progress = this.actionDuration > 0 ? this.actionTime / this.actionDuration : 0;
    const axes = input.axes;
    const moveAmount = Math.min(1, Math.hypot(axes.x, axes.y));
    this.rig.animate(time, dt, {
      move: this.action === 'idle' ? moveAmount : 0,
      grounded: this.grounded,
      action: this.currentAction,
      progress,
      comboStep: this.comboStep,
      demon: this.demon,
      traversal: this.traversal,
      squash: this.squash,
    });

    const trailPosition = new Vector3();
    if (this.traversal) trailPosition.copy(this.position).addScaledVector(this.forward, -0.55).add(new Vector3(0, 1.25, 0));
    else this.rig.getTrailOrigin(trailPosition);
    const trailActive = this.traversal || (['light', 'heavy'].includes(this.action) && this.actionTime > this.hitTime * 0.45 && this.actionTime < this.hitTime + 0.16);
    this.vfx.trail('player', trailPosition, this.definition.colors.glow, trailActive, this.demon ? 0.65 : 0.36);

  }

  private updateMovement(dt: number, input: InputManager, cameraYaw: number): void {
    const axes = input.axes;
    const length = Math.min(1, Math.hypot(axes.x, axes.y));
    const cameraForward = new Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const cameraRight = new Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const desired = cameraForward.multiplyScalar(axes.y).addScaledVector(cameraRight, axes.x);
    if (desired.lengthSq() > 1) desired.normalize();
    if (length > 0.05) this.lastMove.copy(desired).normalize();

    const actionLocksMovement = ['skill', 'ultimate', 'hurt'].includes(this.action);
    const attackMultiplier = this.action === 'light' || this.action === 'heavy' ? 0.22 : this.action === 'defense' ? 0.1 : 1;
    this.traversal = input.sprinting && length > 0.1 && this.action === 'idle';
    let speed = this.traversal ? this.definition.traversal.speed : this.definition.stats.moveSpeed;
    if (this.demon) speed *= 1.15;
    if (this.charlieBuff > 0) speed *= 1.1;
    if (!this.grounded) speed *= 0.82;
    if (!actionLocksMovement && length > 0.05) {
      this.position.addScaledVector(desired.normalize(), speed * attackMultiplier * dt);
      if (this.action === 'idle') {
        const targetYaw = Math.atan2(desired.x, desired.z);
        const difference = Math.atan2(Math.sin(targetYaw - this.rig.root.rotation.y), Math.cos(targetYaw - this.rig.root.rotation.y));
        this.rig.root.rotation.y += difference * Math.min(1, dt * (this.traversal ? 11 : 17));
      }
    }

    if (this.action === 'light' && this.actionTime < this.hitTime) this.position.addScaledVector(this.forward, dt * (this.comboStep === 3 ? 4.5 : 2.6));
    if (this.action === 'heavy' && this.actionTime > this.hitTime * 0.55 && this.actionTime < this.hitTime + 0.08) this.position.addScaledVector(this.forward, dt * 7);
    if (this.defenseDash > 0 && this.action === 'defense') {
      const dashSpeed = this.definition.defense.kind === 'glitch' ? 40 : this.definition.id === 'rosie' ? 14 : 32;
      const step = Math.min(this.defenseDash, dashSpeed * dt);
      this.position.addScaledVector(this.defenseDirection, step);
      this.defenseDash -= step;
      if (this.definition.defense.kind === 'glitch') {
        for (const enemy of this.npcs.query(this.position, 1.5)) {
          if (enemy.stun < 0.4) this.hitEnemy(enemy, 14, { stun: 0.9, color: this.definition.colors.glow });
        }
      }
    }

    if (this.grounded) this.coyote = 0.12;
    else this.coyote = Math.max(0, this.coyote - dt);
    const extraJump = (this.definition.id === 'lucifer' || this.custom?.wings === 'feathered') ? 1 : 0;
    if (this.grounded) this.airJumps = extraJump;
    if (this.buffers.has('jump') && this.action !== 'hurt' && this.action !== 'skill' && this.action !== 'ultimate') {
      if (this.coyote > 0) {
        this.consume('jump');
        this.verticalVelocity = this.definition.id === 'charlie' ? 9.4 : 8.8;
        this.grounded = false;
        this.coyote = 0;
        this.squash = 0.15;
        this.audio.play('swing', 1.6);
      } else if (this.airJumps > 0) {
        this.consume('jump');
        this.airJumps -= 1;
        this.verticalVelocity = 8.5;
        this.vfx.ring(this.position.clone().add(new Vector3(0, 0.4, 0)), this.definition.colors.glow, 2, 0.35);
      }
    }

    const canGlide = ['lucifer', 'rosie', 'husk', 'angel'].includes(this.definition.id) || (this.custom?.wings ?? 'none') !== 'none';
    if (!this.grounded) {
      const gliding = canGlide && (input.sprinting || input.isDown('Space')) && this.verticalVelocity < 0;
      this.verticalVelocity -= (gliding ? 4.2 : 24) * dt;
      if (gliding) this.verticalVelocity = Math.max(this.verticalVelocity, -2.1);
      this.position.y += this.verticalVelocity * dt;
      if (this.position.y <= 0) {
        this.position.y = 0;
        this.verticalVelocity = 0;
        this.grounded = true;
        this.squash = -0.18;
        this.vfx.impact(this.position, '#d99875', 5, 2);
      }
    }
    this.world.resolveCollision(this.position, 0.55);
  }

  private updateAction(dt: number): void {
    if (this.action === 'idle') return;
    this.actionTime += dt;
    if (!this.hitDone && this.actionTime >= this.hitTime) {
      this.hitDone = true;
      if (this.action === 'light') this.executeLight();
      else if (this.action === 'heavy') this.executeHeavy();
      else if (this.action === 'skill') this.executeSkill();
      else if (this.action === 'ultimate') this.executeUltimateBlast();
    }
    if (this.actionTime >= this.actionDuration) {
      if (this.action === 'light' && (this.comboQueued || this.buffers.has('light')) && this.comboStep < 3) {
        this.consume('light');
        this.startLight(this.comboStep + 1);
      } else {
        if (this.action === 'light' && this.comboStep < 3) this.comboWindow = 0.55;
        if (this.action === 'light' && this.comboStep === 3) this.comboWindow = 0;
        this.action = 'idle';
        this.actionTime = 0;
        this.comboQueued = false;
      }
    }
  }

  private executeLight(): void {
    const finisher = this.comboStep === 3;
    const range = finisher || this.demon ? 3.8 : 3.15;
    const forward = this.forward;
    this.vfx.slash(this.position, this.rig.root.rotation.y, this.definition.colors.glow, finisher, this.comboStep);
    const targets = this.npcs.query(this.position, range, forward, finisher ? -0.35 : 0.05);
    for (const target of targets) {
      this.hitEnemy(target, this.definition.comboDamage[this.comboStep], {
        knockback: finisher ? 8.5 : 2.8,
        stun: finisher ? 0.38 : 0.14,
        color: this.definition.colors.glow,
        attackKind: `light${this.comboStep}`,
      });
      if (this.definition.id === 'vox') {
        this.vfx.lightning(this.position.clone().add(new Vector3(0, 1.35, 0)), target.root.position.clone().add(new Vector3(0, 1.2, 0)), this.definition.colors.glow);
      }
    }
    if (finisher && targets.length) {
      this.callbacks.onShake(0.38);
      if (this.definition.id === 'angel') this.fireFan(this.demon ? 5 : 1, this.demon ? 0.12 : 0, this.demon ? 10 : 15, 'orb');
      if (this.definition.id === 'charlie') this.heal(7 + targets.length * 2, true);
      if (this.definition.id === 'alastor') {
        const point = targets[0].root.position.clone();
        this.vfx.tendrils(point, this.definition.colors.glow, 3, 2.2);
        for (const enemy of this.npcs.query(point, 2.6)) {
          if (!targets.includes(enemy)) this.hitEnemy(enemy, 12, { color: this.definition.colors.glow, attackKind: 'echo' });
        }
      }
      if (this.demon && ['alastor', 'vox', 'valentino', 'velvette', 'vaggie'].includes(this.definition.id)) {
        for (const enemy of targets) this.demonFollowUp(enemy);
      }
      if (Math.random() < 0.25 && this.barkCooldown <= 0) {
        this.callbacks.onBark();
        this.barkCooldown = 4;
      }
    }
    this.callbacks.onTowerAttack(this.modifiedDamage(this.definition.comboDamage[this.comboStep]), range, forward);
  }

  private executeHeavy(): void {
    const forward = this.forward;
    this.vfx.slash(this.position, this.rig.root.rotation.y, this.definition.colors.glow, true, 1);
    this.vfx.ring(this.position.clone().addScaledVector(forward, 1.4), this.definition.colors.glow, 3.4, 0.38);
    const targets = this.npcs.query(this.position.clone().addScaledVector(forward, 0.8), 3.5, forward, -0.15);
    for (const target of targets) {
      this.hitEnemy(target, this.definition.heavyDamage, {
        knockback: 5.5,
        launch: this.demon ? 10.5 : 8.4,
        stun: 0.75,
        color: this.definition.colors.glow,
        attackKind: 'heavy',
      });
      if (this.demon) this.demonFollowUp(target);
    }
    if (targets.length) this.callbacks.onShake(0.65);
    this.callbacks.onTowerAttack(this.modifiedDamage(this.definition.heavyDamage * 1.2), 4.1, forward);
  }

  private executeSkill(): void {
    const { skill } = this.definition;
    const forward = this.forward;
    const origin = this.position.clone().add(new Vector3(0, 1.55, 0)).addScaledVector(forward, 0.65);
    const locked = this.npcs.nearestEnemy(this.position, 17, forward, -0.5);
    const targetPoint = locked ? locked.root.position.clone() : this.position.clone().addScaledVector(forward, 7);
    targetPoint.y = 0;
    const radius = this.demon ? 1.35 : 1;
    const damage = skill.damage;
    const color = skill.color;
    const homingTarget = (position: Vector3): Vector3 | null => {
      const enemy = this.npcs.nearestEnemy(position, 18);
      return enemy ? enemy.root.position.clone().add(new Vector3(0, 1.2, 0)) : null;
    };

    if (skill.kind === 'tendrils') {
      this.vfx.tendrils(targetPoint, color, this.demon ? 13 : 8, 5.5 * radius);
      for (const enemy of this.npcs.query(targetPoint, 5.8 * radius)) {
        this.hitEnemy(enemy, damage, { stun: 1.35, knockback: 1, color, attackKind: 'skill' });
        enemy.velocity.add(targetPoint.clone().sub(enemy.root.position).setY(0).normalize().multiplyScalar(5));
      }
    } else if (skill.kind === 'meteors') {
      for (let i = 0; i < (this.demon ? 8 : 5); i += 1) {
        const offset = new Vector3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8);
        const destination = targetPoint.clone().add(offset);
        const start = destination.clone().add(new Vector3(-3 + i, 16 + i * 1.5, 3));
        const velocity = destination.clone().sub(start).normalize().multiplyScalar(23);
        this.vfx.spawnProjectile({
          position: start, velocity, color, damage: damage * (i === 0 ? 1 : 0.58), radius: 0.9, gravity: 4, life: 2,
          onGround: (point) => {
            this.vfx.explosion(point, color, 3.2);
            for (const enemy of this.npcs.query(point, 3.2)) this.hitEnemy(enemy, damage * 0.55, { knockback: 6, launch: i === 0 ? 5 : 0, color, attackKind: 'meteor' });
          },
        });
      }
    } else if (skill.kind === 'hypnosis') {
      this.vfx.ring(this.position, color, 10, 0.65);
      const targets = this.npcs.query(this.position, 10.5 * radius, forward, 0.25);
      for (const enemy of targets) {
        const end = enemy.root.position.clone().add(new Vector3(0, 1.5, 0));
        this.vfx.lightning(origin, end, color);
        this.hitEnemy(enemy, damage, { stun: 2.6, color, attackKind: 'skill' });
      }
      if (this.definition.id === 'vox') {
        // Vox follows the hypnotic cable cone with autonomous shark-drone constructs.
        const droneCount = this.demon ? 4 : 2;
        for (let i = 0; i < droneCount; i += 1) {
          const side = i % 2 === 0 ? -1 : 1;
          const right = new Vector3(forward.z, 0, -forward.x);
          const velocity = forward.clone().multiplyScalar(16).addScaledVector(right, side * (2 + i));
          velocity.y = 1.2 + i * 0.25;
          this.vfx.spawnProjectile({
            position: origin.clone().addScaledVector(right, side * 0.8).add(new Vector3(0, 0.35, 0)),
            velocity, color, damage: this.demon ? 24 : 18, radius: 0.72, life: 2.8,
            homing: 6.5, targetProvider: homingTarget, pierce: this.demon, shape: 'drone', status: { stun: 0.4 },
          });
        }
      } else {
        this.fireFan(this.demon ? 5 : 3, 0.22, 13, 'orb');
      }
    } else if (skill.kind === 'fireworks') {
      this.vfx.explosion(this.position, color, 5.5 * radius);
      for (const enemy of this.npcs.query(this.position, 5.8 * radius)) this.hitEnemy(enemy, damage, { knockback: 6, launch: 4.5, color, attackKind: 'skill' });
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2;
        this.vfx.spawnProjectile({ position: origin, velocity: new Vector3(Math.cos(angle) * 10, 3, Math.sin(angle) * 10), color, damage: damage * 0.42, homing: 5.5, targetProvider: homingTarget, life: 2.2 });
      }
      this.charlieBuff = 5;
    } else if (skill.kind === 'charm') {
      this.vfx.ring(this.position, color, 8 * radius, 0.8);
      const targets = this.npcs.query(this.position, 8 * radius);
      for (const enemy of targets) {
        enemy.charmed = 5.5;
        enemy.setReaction('charm', 5);
        this.hitEnemy(enemy, damage, { stun: 0.7, knockback: 0, color, attackKind: 'skill' });
      }
      this.fireHomingSwarm(5, 12, color);
    } else if (skill.kind === 'acid') {
      this.vfx.explosion(targetPoint, color, 4);
      const targets = this.npcs.query(this.position, 10 * radius, forward, 0.42);
      for (const enemy of targets) {
        this.vfx.beam(origin, enemy.root.position.clone().add(new Vector3(0, 1, 0)), color, 0.12, 0.3);
        this.hitEnemy(enemy, damage, { poison: 5, slow: 2.5, knockback: 2, color, attackKind: 'skill' });
      }
    } else if (skill.kind === 'viral') {
      this.vfx.explosion(this.position, color, 7.5 * radius);
      for (const enemy of this.npcs.query(this.position, 8 * radius)) {
        enemy.marked = 7;
        enemy.setReaction('marked', 6);
        this.vfx.lightning(origin, enemy.root.position.clone().add(new Vector3(0, 2.4, 0)), color);
        this.hitEnemy(enemy, damage, { stun: 0.55, knockback: 0, color, attackKind: 'skill' });
      }
    } else if (skill.kind === 'spear') {
      this.vfx.spawnProjectile({ position: origin, velocity: forward.clone().multiplyScalar(31), color, damage, radius: 0.85, pierce: true, life: 1.4, shape: 'spear', status: { launch: 5 } });
      this.vfx.beam(origin, origin.clone().addScaledVector(forward, 3), color, 0.08, 0.22);
    } else if (skill.kind === 'webBarrage') {
      this.vfx.spawnProjectile({ position: origin, velocity: forward.clone().multiplyScalar(18), color: '#f7d8ed', damage: 18, radius: 1.15, pierce: true, life: 1.2, shape: 'web', status: { slow: 4, stun: 0.5 } });
      this.fireFan(this.demon ? 11 : 7, 0.11, damage * 0.2, 'orb');
    } else if (skill.kind === 'cards') {
      this.fireFan(this.demon ? 7 : 5, 0.14, damage * 0.48, 'card');
    } else if (skill.kind === 'ray') {
      const end = origin.clone().addScaledVector(forward, 20);
      this.vfx.beam(origin, end, color, this.demon ? 0.48 : 0.3, 0.55);
      for (const enemy of this.npcs.activeEnemies()) {
        const relative = enemy.root.position.clone().sub(this.position);
        const along = relative.dot(forward);
        const perpendicular = relative.clone().addScaledVector(forward, -along).length();
        if (along > 0 && along < 20 && perpendicular < 2.1 * radius) this.hitEnemy(enemy, damage, { stun: 0.8, knockback: 7, color, attackKind: 'skill' });
      }
      this.fireFan(3, 0.32, 12, 'orb');
    }
    if (this.definition.id === 'pentious') this.fireFan(1, 0, 16, 'orb');
    this.callbacks.onTowerAttack(this.modifiedDamage(damage), locked ? this.position.distanceTo(targetPoint) + 3 : 8, forward);
    this.callbacks.onShake(0.55);
  }

  private fireHomingSwarm(count: number, damage: number, color: string): void {
    const forward = this.forward;
    const right = new Vector3(forward.z, 0, -forward.x);
    for (let i = 0; i < count; i += 1) {
      const offset = i - (count - 1) / 2;
      const start = this.position.clone().add(new Vector3(0, 0.9, 0)).addScaledVector(right, offset * 0.65).addScaledVector(forward, -0.4);
      const velocity = forward.clone().multiplyScalar(13).addScaledVector(right, offset * 2.2);
      velocity.y = 1.5;
      this.vfx.spawnProjectile({
        position: start, velocity, color, damage, radius: 0.5, life: 2.4, homing: 4.5,
        targetProvider: (position) => {
          const enemy = this.npcs.nearestEnemy(position, 18);
          return enemy ? enemy.root.position.clone().add(new Vector3(0, 1.2, 0)) : null;
        },
      });
    }
  }

  private fireFan(count: number, spread: number, damage: number, shape: 'orb' | 'card'): void {
    const forward = this.forward;
    const origin = this.position.clone().add(new Vector3(0, 1.5, 0)).addScaledVector(forward, 0.7);
    const baseYaw = Math.atan2(forward.x, forward.z);
    for (let i = 0; i < count; i += 1) {
      const angle = baseYaw + (i - (count - 1) / 2) * spread;
      const velocity = new Vector3(Math.sin(angle) * 25, 0, Math.cos(angle) * 25);
      this.vfx.spawnProjectile({ position: origin, velocity, color: this.definition.skill.color, damage, radius: 0.5, pierce: shape === 'card', life: 1.4, shape });
    }
  }

  private executeUltimateBlast(): void {
    const color = this.definition.ultimate.color;
    const radius = this.definition.id === 'alastor' || this.definition.id === 'vox' ? 11 : 8.5;
    if (this.definition.id === 'alastor') this.vfx.tendrils(this.position, color, 16, radius);
    else this.vfx.explosion(this.position, color, radius);
    for (const enemy of this.npcs.query(this.position, radius)) {
      this.hitEnemy(enemy, 52 + this.definition.stats.power * 4, {
        launch: 9, knockback: 10, stun: 1.5, color, attackKind: 'ultimate',
        poison: this.definition.id === 'valentino' ? 6 : undefined,
      });
      if (this.definition.id === 'rosie') enemy.charmed = Math.max(enemy.charmed, 4);
      if (this.definition.id === 'velvette') enemy.marked = Math.max(enemy.marked, 6);
      this.demonFollowUp(enemy);
    }
    this.vfx.scorch(this.position, '#210c1b', radius * 0.45);
  }

  private demonFollowUp(enemy: NPC): void {
    const target = enemy.root.position.clone().add(new Vector3(0, 1.3, 0));
    if (this.definition.id === 'vox' || this.definition.id === 'velvette') {
      this.vfx.lightning(this.position.clone().add(new Vector3(0, 2.4, 0)), target, this.definition.ultimate.color);
      this.hitEnemy(enemy, 12, { stun: 0.35, knockback: 0, color: this.definition.ultimate.color, attackKind: 'demon' });
    } else if (this.definition.id === 'lucifer') {
      this.vfx.beam(target.clone().add(new Vector3(0, 12, 0)), target, this.definition.ultimate.color, 0.3, 0.3);
      this.hitEnemy(enemy, 16, { launch: 6, knockback: 3, color: this.definition.ultimate.color, attackKind: 'meteorDive' });
    } else if (this.definition.id === 'vaggie') {
      this.vfx.beam(this.position.clone().add(new Vector3(0, 1.6, 0)), target, this.definition.ultimate.color, 0.16, 0.22);
      this.hitEnemy(enemy, 18, { launch: 6.5, knockback: 4, color: this.definition.ultimate.color, attackKind: 'impale' });
    } else if (this.definition.id === 'valentino') {
      this.vfx.beam(this.position.clone().add(new Vector3(0, 1.8, 0)), target, this.definition.ultimate.color, 0.2, 0.28);
      this.hitEnemy(enemy, 14, { poison: 4, knockback: 2, color: this.definition.ultimate.color, attackKind: 'heartBeam' });
    }
  }

  private modifiedDamage(base: number): number {
    let multiplier = this.modifiers.damage;
    if (this.demon) multiplier *= 1.45;
    if (this.charlieBuff > 0) multiplier *= 1.1;
    return base * multiplier;
  }

  hitEnemy(
    npc: NPC,
    baseDamage: number,
    options: { knockback?: number; launch?: number; stun?: number; poison?: number; slow?: number; color?: string; attackKind?: string } = {},
  ): number {
    let damage = this.modifiedDamage(baseDamage);
    let critical = false;
    if (this.definition.id === 'husk' && Math.random() < (this.demon ? 0.5 : 0.15)) {
      damage *= 2;
      critical = true;
    }
    if (this.definition.id === 'lucifer' && !this.grounded) damage *= 1.25;
    if (this.definition.id === 'vaggie' && (npc.launched || npc.root.position.y > 0.2)) damage *= 1.2;
    if (this.definition.id === 'vox' && npc.stun > 0.1) damage *= 1.2;
    const dealt = this.npcs.damage(npc, damage, this.position, {
      knockback: options.knockback,
      launch: options.launch,
      stun: options.stun,
      poison: options.poison,
      slow: options.slow,
      color: options.color ?? this.definition.colors.glow,
      critical,
      hitStopDuration: this.definition.id === 'velvette' && npc.marked > 0 ? (options.launch ? 0.12 : 0.095) : undefined,
    });
    if (dealt <= 0) return 0;
    this.combo += 1;
    this.comboTimer = 3.5;
    const variety = options.attackKind && options.attackKind !== this.lastAttackKind ? 3.5 : 0;
    this.lastAttackKind = options.attackKind ?? '';
    this.styleScore = Math.min(100, this.styleScore + 2.5 + dealt * 0.11 + variety + (critical ? 5 : 0));
    this.ultimate = Math.min(100, this.ultimate + (dealt * 0.34 + (npc.dead ? 8 : 0)) * this.modifiers.ultimateGain);
    if (this.modifiers.lifesteal > 0) this.heal(dealt * this.modifiers.lifesteal);
    this.callbacks.onCombo(this.combo);
    this.audio.play('impact', critical ? 1.35 : 0.9 + Math.min(0.3, this.combo * 0.01));
    return dealt;
  }

  hitProjectileEnemy(projectile: { damage: number; color: string; status?: { stun?: number; slow?: number; poison?: number; launch?: number } }, npc: NPC): void {
    this.hitEnemy(npc, projectile.damage, {
      color: projectile.color,
      stun: projectile.status?.stun,
      slow: projectile.status?.slow,
      poison: projectile.status?.poison,
      launch: projectile.status?.launch,
      knockback: 2.5,
      attackKind: 'projectile',
    });
  }

  receiveAttack(amount: number, origin: Vector3, source: NPC | null, aoe = false, projectile = false): DefenseResult {
    if (this.dead) return 'dead';
    // Rosie's sidestep grace must not swallow an early perfect counter. Evasive
    // teleport/glitch defenses still consume attacks as dodges below.
    if (this.invulnerable > 0 && !(this.action === 'defense' && this.definition.defense.kind === 'counter')) return 'dodged';
    if (this.action === 'defense') {
      const kind = this.definition.defense.kind;
      const perfect = this.parryWindow > 0 || (kind === 'barrier' && this.actionTime < 0.72);
      if (perfect) {
        this.audio.play('parry');
        this.vfx.ring(this.position, this.definition.colors.glow, 3.5, 0.42);
        this.vfx.impact(this.position.clone().add(new Vector3(0, 1.4, 0)), '#fff0ba', 20, 6);
        this.ultimate = Math.min(100, this.ultimate + 18 * this.modifiers.ultimateGain);
        this.styleScore = Math.min(100, this.styleScore + 13);
        this.callbacks.onShake(0.5);
        if (source && !projectile && source.root.position.distanceTo(this.position) < 5.5) {
          this.hitEnemy(source, this.definition.id === 'rosie' ? 38 : 28, { stun: 1.5, knockback: 7, color: '#fff0ba', attackKind: 'counter' });
        }
        const healing = this.definition.id === 'rosie' ? 22 : this.definition.id === 'charlie' ? 14 : 5;
        this.heal(healing, true);
        if (this.definition.id === 'rosie') {
          this.comboStep = 0;
          this.comboWindow = 0;
          this.comboQueued = false;
        }
        return 'countered';
      }
      if (kind === 'shield' && !aoe) {
        const chip = amount * 0.22;
        this.health = Math.max(1, this.health - chip);
        this.invulnerable = 0.22;
        this.vfx.impact(this.position.clone().add(new Vector3(0, 1.3, 0)).addScaledVector(this.forward, 0.7), this.definition.colors.glow, 8, 3);
        this.audio.play('impact', 0.7);
        return 'blocked';
      }
    }
    const actual = amount * (this.demon ? 0.72 : 1);
    this.health = Math.max(0, this.health - actual);
    this.invulnerable = 0.58;
    this.damageFlash = 0.85;
    this.combo = 0;
    this.comboTimer = 0;
    this.styleScore *= 0.35;
    this.action = this.health <= 0 ? 'dead' : 'hurt';
    this.actionTime = 0;
    this.actionDuration = this.demon ? 0.18 : 0.34;
    this.hitDone = true;
    const push = this.position.clone().sub(origin).setY(0).normalize();
    this.position.addScaledVector(push, aoe ? 1.1 : 0.55);
    this.audio.play('hurt');
    this.callbacks.onShake(aoe ? 0.85 : 0.5);
    if (this.health <= 0) {
      this.dead = true;
      this.endDemon();
      this.callbacks.onDeath();
      return 'dead';
    }
    return 'hit';
  }

  animatePreview(time: number, dt: number): void {
    this.rig.animate(time, dt, { move: 0, grounded: true, action: 'idle', progress: 0, comboStep: 0, demon: this.demon, traversal: false, squash: Math.sin(time * 2) * 0.008 });
  }

  dispose(): void {
    this.rig.dispose();
    this.defenseMaterial.dispose();
  }
}

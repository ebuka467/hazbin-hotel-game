import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { DISTRICTS } from '../data/districts';
import type { DistrictDefinition, DistrictId, MinimapBlip } from '../types';
import type { VFXSystem } from '../systems/VFXSystem';
import type { World } from '../world/World';
import { createNPCRig, type CharacterRig, type NPCArchetype } from './CharacterFactory';

export type NPCRole = 'civilian' | 'guard' | 'ambusher' | 'lieutenant' | 'exorcist';
type NPCState = 'idle' | 'wander' | 'chase' | 'windup' | 'recover' | 'stunned' | 'flee' | 'cower' | 'film' | 'dead';
type Reaction = 'film' | 'cower' | 'taunt' | 'charm' | 'marked' | null;

export interface NPCCallbacks {
  damagePlayer: (source: NPC, damage: number, origin: Vector3, aoe: boolean) => void;
  fireEnemyProjectile: (source: NPC, origin: Vector3, target: Vector3, damage: number) => void;
  onKill: (npc: NPC) => void;
  onHitStop: (duration: number) => void;
}

export interface NPCUpdateContext {
  playerPosition: Vector3;
  playerAlive: boolean;
  playerPower: number;
  playerDemon: boolean;
  combatHeat: boolean;
  claimed: boolean;
  camera: PerspectiveCamera;
}

export class NPC {
  readonly root: Group;
  readonly velocity = new Vector3();
  readonly home = new Vector3();
  health: number;
  state: NPCState = 'wander';
  stateTimer = Math.random() * 2;
  attackCooldown = 0.8 + Math.random();
  verticalVelocity = 0;
  launched = false;
  flash = 0;
  stun = 0;
  charmed = 0;
  poison = 0;
  poisonTick = 0;
  marked = 0;
  slow = 0;
  dead = false;
  hidden = false;
  attackCount = 0;
  isEventEnemy = false;
  private reaction: Reaction = null;
  private reactionTimer = 0;
  readonly healthBar = new Group();
  private readonly healthFill: Mesh;
  readonly telegraph: Mesh;
  readonly reactionSprite: Sprite;
  private readonly phone: Mesh;
  private windupDuration = 0.65;
  private windingAoe = false;

  constructor(
    readonly id: string,
    readonly displayName: string,
    readonly district: DistrictId,
    readonly role: NPCRole,
    readonly archetype: NPCArchetype,
    readonly rig: CharacterRig,
    position: Vector3,
    readonly maxHealth: number,
    readonly damage: number,
    readonly moveSpeed: number,
    readonly soulReward: number,
    private readonly textures: Map<string, CanvasTexture>,
  ) {
    this.root = rig.root;
    this.root.position.copy(position);
    this.home.copy(position);
    this.health = maxHealth;

    const barBack = new Mesh(new PlaneGeometry(role === 'lieutenant' ? 2 : 1.25, 0.105), new MeshBasicMaterial({ color: '#160c16', depthTest: false }));
    const fillGeometry = new PlaneGeometry(role === 'lieutenant' ? 1.92 : 1.17, 0.06);
    fillGeometry.translate((role === 'lieutenant' ? 1.92 : 1.17) / 2, 0, 0);
    this.healthFill = new Mesh(fillGeometry, new MeshBasicMaterial({ color: role === 'exorcist' ? '#f4df9f' : role === 'lieutenant' ? '#ffb757' : '#ef405d', depthTest: false }));
    this.healthFill.position.x = -(role === 'lieutenant' ? 1.92 : 1.17) / 2;
    this.healthBar.add(barBack, this.healthFill);
    this.healthBar.position.y = rig.height + 0.35;
    this.healthBar.renderOrder = 30;
    this.healthBar.visible = false;
    this.root.add(this.healthBar);

    const telegraphMaterial = new MeshBasicMaterial({ color: '#ff3b51', transparent: true, opacity: 0.45, depthWrite: false, side: 2 });
    telegraphMaterial.toneMapped = false;
    this.telegraph = new Mesh(new RingGeometry(0.82, 1, 32), telegraphMaterial);
    this.telegraph.rotation.x = -Math.PI / 2;
    this.telegraph.position.y = 0.04;
    this.telegraph.visible = false;
    this.root.add(this.telegraph);

    const spriteMaterial = new SpriteMaterial({ depthTest: false, transparent: true });
    spriteMaterial.toneMapped = false;
    this.reactionSprite = new Sprite(spriteMaterial);
    this.reactionSprite.position.y = rig.height + 0.85;
    this.reactionSprite.scale.set(1.7, 0.43, 1);
    this.reactionSprite.visible = false;
    this.root.add(this.reactionSprite);

    this.phone = new Mesh(new BoxGeometry(0.13, 0.22, 0.035), new MeshBasicMaterial({ color: '#52ecff' }));
    this.phone.position.set(0, -0.76, 0.18);
    this.phone.visible = false;
    rig.leftArm.add(this.phone);
  }

  get civilian(): boolean {
    return this.role === 'civilian';
  }

  get hostile(): boolean {
    return !this.civilian && !this.dead;
  }

  get isRanged(): boolean {
    return this.archetype === 'drone' || this.archetype === 'exorcist';
  }

  get attackRange(): number {
    return this.isRanged ? 12 : this.role === 'lieutenant' ? 3.3 : 2.25;
  }

  setReaction(reaction: Reaction, duration = 2.2): void {
    this.reaction = reaction;
    this.reactionTimer = duration;
    this.reactionSprite.visible = Boolean(reaction);
    if (reaction) {
      (this.reactionSprite.material as SpriteMaterial).map = this.textures.get(reaction) ?? null;
      (this.reactionSprite.material as SpriteMaterial).needsUpdate = true;
    }
  }

  faceDirection(direction: Vector3, dt: number, speed = 12): void {
    if (direction.lengthSq() < 0.0001) return;
    const target = Math.atan2(direction.x, direction.z);
    const difference = Math.atan2(Math.sin(target - this.root.rotation.y), Math.cos(target - this.root.rotation.y));
    this.root.rotation.y += difference * Math.min(1, dt * speed);
  }

  animate(time: number, dt: number, camera: PerspectiveCamera, distance: number): void {
    const moving = ['wander', 'chase', 'flee'].includes(this.state) ? (this.state === 'wander' ? 0.35 : 0.85) : 0;
    const action = this.dead ? 'dead' : this.state === 'windup' ? (this.windingAoe ? 'heavy' : 'skill') : this.state === 'stunned' ? 'hurt' : 'idle';
    this.rig.animate(time + this.home.x, dt, {
      move: moving,
      grounded: !this.launched,
      action,
      progress: this.state === 'windup' ? 1 - this.stateTimer / this.windupDuration : this.state === 'stunned' ? 0.5 : 0,
      comboStep: 0,
      demon: this.role === 'lieutenant',
      traversal: this.state === 'flee',
      squash: this.state === 'cower' ? -0.14 : 0,
    });
    this.rig.setFlash(Math.max(0, this.flash * 6));
    if (this.state === 'film') {
      this.rig.leftArm.rotation.x = -1.75;
      this.rig.headPivot.rotation.y = Math.sin(time * 2) * 0.08;
    }
    if (this.archetype === 'exorcist' && !this.dead) this.rig.visual.position.y = 1.05 + Math.sin(time * 3 + this.home.x) * 0.18;
    if (this.archetype === 'drone' && !this.dead) this.rig.visual.position.y = 0.2 + Math.sin(time * 4 + this.home.z) * 0.12;
    this.phone.visible = this.state === 'film';
    this.healthBar.visible = this.hostile && distance < (this.role === 'lieutenant' ? 60 : 22) && (this.health < this.maxHealth || distance < 14 || this.role === 'lieutenant');
    if (this.healthBar.visible) {
      this.healthBar.quaternion.copy(camera.quaternion);
      this.healthFill.scale.x = Math.max(0.001, this.health / this.maxHealth);
    }
    this.reactionSprite.visible = Boolean(this.reaction) && this.reactionTimer > 0 && !this.dead;
    if (this.state === 'windup') {
      this.reactionSprite.visible = true;
      (this.reactionSprite.material as SpriteMaterial).map = this.textures.get('taunt') ?? null;
    }
  }

  beginWindup(aoe: boolean): void {
    this.state = 'windup';
    this.windingAoe = aoe;
    this.windupDuration = aoe ? 1.05 : this.isRanged ? 0.85 : 0.62;
    this.stateTimer = this.windupDuration;
    const radius = aoe ? 4.8 : this.isRanged ? 1.25 : this.attackRange;
    this.telegraph.scale.setScalar(radius);
    this.telegraph.visible = true;
  }

  finishWindup(): void {
    this.telegraph.visible = false;
    this.state = 'recover';
    this.stateTimer = this.role === 'lieutenant' ? 0.38 : 0.48;
    this.attackCooldown = this.role === 'lieutenant' ? 1.05 : 1.45 + Math.random() * 0.65;
    this.attackCount += 1;
  }

  get windingUpAoe(): boolean {
    return this.windingAoe;
  }

  get windupProgress(): number {
    return 1 - this.stateTimer / this.windupDuration;
  }

  tickReaction(dt: number): void {
    this.reactionTimer -= dt;
    if (this.reactionTimer <= 0 && this.state !== 'windup') this.reaction = null;
    (this.telegraph.material as MeshBasicMaterial).opacity = 0.28 + Math.sin(this.windupProgress * 28) * 0.18;
  }
}

function makeReactionTexture(text: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgba(19, 8, 18, .88)';
  context.beginPath();
  context.roundRect(3, 3, 250, 54, 12);
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 3;
  context.stroke();
  context.fillStyle = color;
  context.font = '800 25px Arial, sans-serif';
  context.textAlign = 'center';
  context.fillText(text, 128, 40);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export class NPCManager {
  readonly npcs: NPC[] = [];
  private activeDistrict: DistrictId = 'hotel';
  private gameplayVisible = false;
  private readonly textures = new Map<string, CanvasTexture>([
    ['film', makeReactionTexture('● REC  LIVE!', '#55edff')],
    ['cower', makeReactionTexture('!!  NOPE  !!', '#ff7d91')],
    ['taunt', makeReactionTexture('!', '#ffbe69')],
    ['charm', makeReactionTexture('♥  INVITED', '#ff9cb4')],
    ['marked', makeReactionTexture('#  TRENDING', '#ff78b5')],
  ]);
  private nextId = 1;
  private combatHeatTimer = 0;
  private outlinesEnabled = true;
  private readonly populated = new Set<DistrictId>();

  constructor(
    private readonly scene: Scene,
    private readonly world: World,
    private readonly vfx: VFXSystem,
    private readonly callbacks: NPCCallbacks,
  ) {
    this.populateDistrict(DISTRICTS.hotel);
    this.activate('hotel');
  }

  private spawn(
    district: DistrictDefinition,
    role: NPCRole,
    archetype: NPCArchetype,
    position: Vector3,
    name?: string,
  ): NPC {
    const id = `npc-${this.nextId++}`;
    const level = district.level;
    const lieutenant = role === 'lieutenant';
    const maxHealth = role === 'civilian' ? 40 : lieutenant ? 290 + level * 65 : role === 'exorcist' ? 95 + level * 8 : 62 + level * 22;
    const damage = lieutenant ? 21 + level * 2 : role === 'exorcist' ? 17 : 10 + level * 2.5;
    const speed = role === 'civilian' ? 1.4 : archetype === 'drone' ? 4.6 : lieutenant ? 4.5 : 3.8 + level * 0.15;
    const rig = createNPCRig(archetype, district.secondary, district.color);
    rig.setOutlines(this.outlinesEnabled);
    if (lieutenant) rig.root.scale.setScalar(1.2);
    const displayName = name ?? (role === 'civilian'
      ? ({ cannibal: 'Polite Local', drone: 'VoxTek Camera Drone', imp: 'Underpaid Imp', exorcist: 'Exorcist', enforcer: 'Enforcer', sinner: 'Low-Rank Sinner' })[archetype]
      : role === 'exorcist' ? 'Exorcist Scout' : ({ drone: 'VoxTek Enforcer', cannibal: 'Dinner Enthusiast', enforcer: 'Turf Enforcer', imp: 'Imp Bruiser', exorcist: 'Exorcist', sinner: 'Loan Shark' })[archetype]);
    const npc = new NPC(id, displayName, district.id, role, archetype, rig, position, maxHealth, damage, speed, lieutenant ? 90 + level * 20 : role === 'civilian' ? 0 : 16 + level * 6, this.textures);
    this.scene.add(npc.root);
    this.npcs.push(npc);
    return npc;
  }

  private populateDistrict(district: DistrictDefinition): void {
    if (this.populated.has(district.id)) return;
    this.populated.add(district.id);
    const [cx, cz] = district.position;
    if (district.id === 'hotel') {
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2;
        this.spawn(district, 'civilian', i % 3 === 0 ? 'imp' : 'sinner', new Vector3(Math.cos(angle) * 19, 0, Math.sin(angle) * 19 + 3));
      }
      return;
    }
    const civilianCount = district.id === 'border' ? 4 : 9;
    for (let i = 0; i < civilianCount; i += 1) {
      const onVertical = i % 2 === 0;
      const lane = i % 4 < 2 ? -6.5 : 6.5;
      const along = -72 + (i / Math.max(1, civilianCount - 1)) * 144;
      const position = onVertical ? new Vector3(cx + lane, 0, cz + along) : new Vector3(cx + along, 0, cz + lane);
      const archetype: NPCArchetype = district.id === 'cannibal' ? 'cannibal' : district.id === 'vee' && i % 3 === 0 ? 'drone' : i % 4 === 0 ? 'imp' : 'sinner';
      this.spawn(district, 'civilian', archetype, position);
    }
    if (district.id === 'border' || district.safe) return;
    const guardCount = district.level >= 3 ? 5 : 4;
    for (let i = 0; i < guardCount; i += 1) {
      const angle = (i / guardCount) * Math.PI * 2 + 0.35;
      const radius = 11 + (i % 2) * 4;
      const archetype: NPCArchetype = district.id === 'vee' && i % 2 === 0 ? 'drone' : district.id === 'cannibal' ? 'cannibal' : 'enforcer';
      this.spawn(district, 'guard', archetype, new Vector3(cx + Math.cos(angle) * radius, 0, cz + Math.sin(angle) * radius));
    }
    // Street ambushers are hostile but are not linked to the relay shield. They
    // populate outer blocks and make Vee's eight-enforcer side contract reachable.
    const ambusherCount = district.id === 'vee' ? 4 : 2;
    for (let i = 0; i < ambusherCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const along = (i < 2 ? -1 : 1) * (46 + (i % 2) * 17);
      const archetype: NPCArchetype = district.id === 'vee' && i % 2 === 0 ? 'drone' : district.id === 'cannibal' ? 'cannibal' : 'enforcer';
      this.spawn(district, 'ambusher', archetype, new Vector3(cx + side * 6.5, 0, cz + along));
    }
  }

  setGameplayVisible(visible: boolean): void {
    this.gameplayVisible = visible;
    this.activate(this.activeDistrict);
  }

  setOutlines(enabled: boolean): void {
    this.outlinesEnabled = enabled;
    for (const npc of this.npcs) npc.rig.setOutlines(enabled);
  }

  private ensureDistrict(district: DistrictId): void {
    if (!this.populated.has(district)) this.populateDistrict(DISTRICTS[district]);
  }

  applyClaimed(claimed: DistrictId[]): void {
    for (const id of claimed) {
      this.ensureDistrict(id);
      for (const npc of this.npcs) {
        if (npc.district === id && npc.role === 'guard') {
          npc.dead = true;
          npc.hidden = true;
          npc.root.visible = false;
        }
      }
    }
  }

  activate(district: DistrictId): void {
    this.ensureDistrict(district);
    this.activeDistrict = district;
    for (const npc of this.npcs) {
      npc.root.visible = this.gameplayVisible && npc.district === district && !npc.hidden;
    }
    const guards = this.aliveGuards(district).length;
    this.world.towers.get(district)?.setGuardCount(guards);
  }

  aliveGuards(district: DistrictId): NPC[] {
    this.ensureDistrict(district);
    return this.npcs.filter((npc) => npc.district === district && npc.role === 'guard' && !npc.dead);
  }

  getLieutenant(district: DistrictId): NPC | undefined {
    return this.npcs.find((npc) => npc.district === district && npc.role === 'lieutenant');
  }

  spawnLieutenant(districtId: DistrictId): NPC {
    const existing = this.getLieutenant(districtId);
    if (existing) return existing;
    const district = DISTRICTS[districtId];
    const tower = this.world.towers.get(districtId)!;
    tower.lieutenantSpawned = true;
    const position = tower.position.clone().add(new Vector3(0, 0, 8));
    const archetype: NPCArchetype = districtId === 'vee' ? 'drone' : districtId === 'cannibal' ? 'cannibal' : 'enforcer';
    const npc = this.spawn(district, 'lieutenant', archetype, position, district.lieutenant);
    npc.root.visible = this.gameplayVisible && this.activeDistrict === districtId;
    npc.setReaction('taunt', 4);
    npc.rig.setDemon(true);
    this.vfx.tendrils(position, district.color, 6, 3);
    return npc;
  }

  spawnExorcistWave(wave: number): NPC[] {
    const district = DISTRICTS.border;
    const spawned: NPC[] = [];
    const count = Math.min(8, 3 + wave);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + wave * 0.7;
      const radius = 24 + (i % 3) * 5;
      const position = new Vector3(district.position[0] + Math.cos(angle) * radius, 0, district.position[1] + Math.sin(angle) * radius);
      const npc = this.spawn(district, 'exorcist', 'exorcist', position, wave >= 5 && i === 0 ? 'Exorcist Vanguard' : 'Exorcist Scout');
      npc.isEventEnemy = true;
      npc.root.visible = this.gameplayVisible;
      npc.state = 'chase';
      spawned.push(npc);
      this.vfx.beam(position.clone().add(new Vector3(0, 30, 0)), position.clone().add(new Vector3(0, 1, 0)), '#fff0c9', 0.35, 0.5);
    }
    return spawned;
  }

  clearExtermination(): void {
    for (const npc of this.npcs) {
      if (!npc.isEventEnemy || npc.dead) continue;
      this.vfx.beam(npc.root.position.clone().add(new Vector3(0, 1, 0)), npc.root.position.clone().add(new Vector3(0, 28, 0)), '#fff0c9', 0.25, 0.45);
      npc.dead = true;
      npc.hidden = true;
      npc.root.visible = false;
    }
  }

  activeEnemies(): NPC[] {
    return this.npcs.filter((npc) => npc.district === this.activeDistrict && npc.hostile && npc.root.visible);
  }

  nearestEnemy(position: Vector3, maxDistance = 12, forward?: Vector3, minDot = -1): NPC | null {
    let nearest: NPC | null = null;
    let best = maxDistance * maxDistance;
    for (const npc of this.activeEnemies()) {
      const offset = npc.root.position.clone().sub(position);
      const distanceSq = offset.lengthSq();
      if (distanceSq >= best) continue;
      if (forward && distanceSq > 0.01 && offset.setY(0).normalize().dot(forward) < minDot) continue;
      best = distanceSq;
      nearest = npc;
    }
    return nearest;
  }

  query(position: Vector3, radius: number, forward?: Vector3, minDot = -1): NPC[] {
    const results: NPC[] = [];
    const radiusSq = radius * radius;
    for (const npc of this.activeEnemies()) {
      const offset = npc.root.position.clone().sub(position);
      if (offset.lengthSq() > radiusSq) continue;
      if (forward && offset.lengthSq() > 0.02 && offset.setY(0).normalize().dot(forward) < minDot) continue;
      results.push(npc);
    }
    return results;
  }

  damage(
    npc: NPC,
    rawAmount: number,
    sourcePosition: Vector3,
    options: { knockback?: number; launch?: number; color?: string; critical?: boolean; stun?: number; poison?: number; slow?: number; hitStop?: boolean; hitStopDuration?: number } = {},
  ): number {
    if (npc.dead) return 0;
    const amount = rawAmount * (npc.marked > 0 ? 1.3 : 1);
    npc.health = Math.max(0, npc.health - amount);
    npc.flash = 0.16;
    const direction = npc.root.position.clone().sub(sourcePosition).setY(0);
    if (direction.lengthSq() < 0.001) direction.set(0, 0, 1);
    direction.normalize();
    npc.velocity.addScaledVector(direction, options.knockback ?? 4);
    if (options.launch) {
      npc.verticalVelocity = options.launch;
      npc.launched = true;
    }
    npc.stun = Math.max(npc.stun, options.stun ?? (options.launch ? 0.6 : 0.16));
    npc.state = 'stunned';
    npc.stateTimer = npc.stun;
    npc.telegraph.visible = false;
    if (options.poison) npc.poison = Math.max(npc.poison, options.poison);
    if (options.slow) npc.slow = Math.max(npc.slow, options.slow);
    const hitPosition = npc.root.position.clone().add(new Vector3(0, npc.launched ? 1.8 : 1.4, 0));
    this.vfx.impact(hitPosition, options.color ?? '#ff6b7e', options.critical ? 20 : 9, options.critical ? 8 : 5);
    this.vfx.damageNumber(hitPosition.clone().add(new Vector3(0, 0.6, 0)), amount, options.critical ? 'critical' : options.launch ? 'heavy' : 'normal');
    this.combatHeatTimer = 5;
    this.alert(npc.root.position, 18);
    if (options.hitStop !== false) this.callbacks.onHitStop(options.hitStopDuration ?? (options.launch ? 0.085 : options.critical ? 0.075 : 0.042));
    if (npc.health <= 0) this.kill(npc);
    return amount;
  }

  private kill(npc: NPC): void {
    npc.dead = true;
    npc.state = 'dead';
    npc.stateTimer = 2.1;
    npc.healthBar.visible = false;
    npc.reactionSprite.visible = false;
    npc.telegraph.visible = false;
    this.vfx.explosion(npc.root.position.clone().add(new Vector3(0, 0.5, 0)), npc.role === 'exorcist' ? '#fff0bf' : '#f5bd67', npc.role === 'lieutenant' ? 3.2 : 1.3);
    this.callbacks.onKill(npc);
    if (npc.role === 'guard') this.world.towers.get(npc.district)?.setGuardCount(this.aliveGuards(npc.district).length);
    if (npc.role === 'lieutenant') {
      const tower = this.world.towers.get(npc.district);
      if (tower) tower.readyToClaim = true;
    }
  }

  alert(position: Vector3, radius: number): void {
    const radiusSq = radius * radius;
    for (const npc of this.npcs) {
      if (!npc.civilian || npc.dead || npc.district !== this.activeDistrict) continue;
      if (npc.root.position.distanceToSquared(position) > radiusSq) continue;
      const films = (Number(npc.id.split('-')[1]) % 3 === 0);
      npc.state = films ? 'film' : 'flee';
      npc.stateTimer = films ? 4 : 3;
      npc.setReaction(films ? 'film' : 'cower', 3);
    }
  }

  update(dt: number, time: number, context: NPCUpdateContext): void {
    this.combatHeatTimer = Math.max(0, this.combatHeatTimer - dt);
    const heat = context.combatHeat || this.combatHeatTimer > 0;
    const active = this.npcs.filter((npc) => npc.root.visible && npc.district === this.activeDistrict);
    for (const npc of active) {
      const distance = npc.root.position.distanceTo(context.playerPosition);
      if (distance > 135 && !npc.dead) continue;
      npc.flash = Math.max(0, npc.flash - dt);
      npc.attackCooldown -= dt;
      npc.tickReaction(dt);
      if (npc.dead) {
        npc.stateTimer -= dt;
        if (npc.stateTimer < 0.7) npc.root.position.y -= dt * 1.4;
        if (npc.stateTimer <= 0) {
          npc.hidden = true;
          npc.root.visible = false;
        }
        npc.animate(time, dt, context.camera, distance);
        continue;
      }

      if (npc.poison > 0) {
        npc.poison -= dt;
        npc.poisonTick -= dt;
        if (npc.poisonTick <= 0) {
          npc.poisonTick = 0.65;
          this.damage(npc, 5, npc.root.position.clone().add(new Vector3(0, 0, 1)), { color: '#f45cb9', knockback: 0, hitStop: false });
        }
      }
      npc.marked = Math.max(0, npc.marked - dt);
      npc.charmed = Math.max(0, npc.charmed - dt);
      npc.slow = Math.max(0, npc.slow - dt);
      if (npc.marked > 0 && Math.random() < dt * 2) npc.setReaction('marked', 0.8);

      if (npc.launched || npc.root.position.y > 0) {
        npc.verticalVelocity -= 23 * dt;
        npc.root.position.y += npc.verticalVelocity * dt;
        if (npc.root.position.y <= 0) {
          npc.root.position.y = 0;
          npc.verticalVelocity = 0;
          npc.launched = false;
          npc.stun = Math.max(npc.stun, 0.45);
          this.vfx.impact(npc.root.position, '#f4c987', 10, 3.5);
        }
      }

      npc.root.position.addScaledVector(npc.velocity, dt);
      npc.velocity.multiplyScalar(Math.exp(-dt * 7));
      if (npc.stun > 0) {
        npc.stun -= dt;
        npc.state = 'stunned';
        npc.telegraph.visible = false;
      } else if (npc.civilian) {
        this.updateCivilian(npc, dt, context, heat, distance);
      } else {
        this.updateEnemy(npc, dt, context, distance, active);
      }
      this.world.resolveCollision(npc.root.position, npc.role === 'lieutenant' ? 0.7 : 0.48);
      npc.animate(time, dt, context.camera, distance);
    }

    // Low-cost crowd separation prevents stacked silhouettes during ambushes.
    for (let i = 0; i < active.length; i += 1) {
      const a = active[i];
      if (a.dead) continue;
      for (let j = i + 1; j < active.length; j += 1) {
        const b = active[j];
        if (b.dead) continue;
        const delta = a.root.position.clone().sub(b.root.position).setY(0);
        const distanceSq = delta.lengthSq();
        if (distanceSq > 0.001 && distanceSq < 0.72) {
          const push = delta.normalize().multiplyScalar((0.85 - Math.sqrt(distanceSq)) * 0.5);
          a.root.position.add(push);
          b.root.position.sub(push);
        }
      }
    }
  }

  private updateCivilian(npc: NPC, dt: number, context: NPCUpdateContext, heat: boolean, distance: number): void {
    const frightening = context.playerDemon || context.playerPower >= 250;
    if ((heat && distance < 18) || (frightening && distance < 8)) {
      if (npc.state !== 'film' && npc.state !== 'flee' && npc.state !== 'cower') {
        const films = Number(npc.id.split('-')[1]) % 3 === 0 && distance > 4;
        npc.state = films ? 'film' : 'flee';
        npc.stateTimer = 2.8;
        npc.setReaction(films ? 'film' : 'cower');
      }
    }
    npc.stateTimer -= dt;
    const away = npc.root.position.clone().sub(context.playerPosition).setY(0).normalize();
    if (npc.state === 'flee') {
      npc.root.position.addScaledVector(away, dt * 5.2);
      npc.faceDirection(away, dt);
      if (npc.stateTimer <= 0) {
        npc.state = 'cower';
        npc.stateTimer = 1.8;
      }
    } else if (npc.state === 'film') {
      npc.faceDirection(context.playerPosition.clone().sub(npc.root.position), dt, 7);
      if (npc.stateTimer <= 0 && !heat) npc.state = 'wander';
    } else if (npc.state === 'cower') {
      if (npc.stateTimer <= 0) npc.state = 'wander';
    } else {
      if (context.playerPower >= 100 && distance < 4.5 && Math.random() < dt * 0.7) {
        npc.state = 'cower';
        npc.stateTimer = 1.4;
        npc.setReaction('cower', 1.4);
        return;
      }
      if (npc.stateTimer <= 0 || npc.root.position.distanceToSquared(npc.home) > 90) {
        npc.stateTimer = 2 + Math.random() * 4;
        const angle = Math.random() * Math.PI * 2;
        const target = npc.home.clone().add(new Vector3(Math.cos(angle) * 4, 0, Math.sin(angle) * 4));
        npc.root.userData.patrolTarget = target;
      }
      const target = (npc.root.userData.patrolTarget as Vector3 | undefined) ?? npc.home;
      const direction = target.clone().sub(npc.root.position).setY(0);
      if (direction.lengthSq() > 0.3) {
        direction.normalize();
        npc.root.position.addScaledVector(direction, dt * npc.moveSpeed * 0.65);
        npc.faceDirection(direction, dt, 5);
      }
    }
  }

  private updateEnemy(npc: NPC, dt: number, context: NPCUpdateContext, distance: number, active: NPC[]): void {
    let targetPosition = context.playerPosition;
    let charmTarget: NPC | null = null;
    if (npc.charmed > 0) {
      let best = Number.POSITIVE_INFINITY;
      for (const candidate of active) {
        if (candidate === npc || !candidate.hostile) continue;
        const d = candidate.root.position.distanceToSquared(npc.root.position);
        if (d < best) { best = d; charmTarget = candidate; }
      }
      if (charmTarget) targetPosition = charmTarget.root.position;
      if (Math.random() < dt * 1.5) npc.setReaction('charm', 1);
    }
    const direction = targetPosition.clone().sub(npc.root.position).setY(0);
    const targetDistance = direction.length();
    if (!context.playerAlive && !charmTarget) {
      npc.state = 'wander';
      return;
    }

    if (npc.state === 'windup') {
      npc.stateTimer -= dt;
      npc.faceDirection(direction, dt, 8);
      if (npc.stateTimer <= 0) {
        const aoe = npc.windingUpAoe;
        if (charmTarget) {
          if (targetDistance < npc.attackRange + 1) this.damage(charmTarget, npc.damage * 1.35, npc.root.position, { color: '#ff9eb5', knockback: 4 });
        } else if (npc.isRanged && !aoe) {
          const origin = npc.root.position.clone().add(new Vector3(0, 1.65, 0));
          this.callbacks.fireEnemyProjectile(npc, origin, context.playerPosition.clone().add(new Vector3(0, 1.1, 0)), npc.damage);
        } else if (aoe) {
          this.vfx.explosion(npc.root.position, '#ff4c59', 4.6);
          if (distance < 5.2) this.callbacks.damagePlayer(npc, npc.damage * 1.35, npc.root.position, true);
        } else if (distance < npc.attackRange + 0.85) {
          this.callbacks.damagePlayer(npc, npc.damage, npc.root.position, false);
        }
        npc.finishWindup();
      }
      return;
    }
    if (npc.state === 'recover' || npc.state === 'stunned') {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) npc.state = 'chase';
      return;
    }
    const aggroRange = npc.isEventEnemy ? 90 : context.claimed ? 0 : npc.role === 'lieutenant' ? 38 : 19;
    if (targetDistance < aggroRange || npc.state === 'chase' || npc.health < npc.maxHealth || npc.charmed > 0) {
      if (npc.state !== 'chase' && !charmTarget) npc.setReaction('taunt', 1.4);
      npc.state = 'chase';
      const aoe = npc.role === 'lieutenant' && npc.attackCount % 3 === 2;
      const inRange = aoe ? targetDistance < 4.4 : npc.isRanged ? targetDistance < 12 && targetDistance > 3.8 : targetDistance < npc.attackRange;
      if (inRange && npc.attackCooldown <= 0) {
        npc.beginWindup(aoe);
        return;
      }
      const move = direction.clone().normalize();
      if (npc.isRanged && !aoe && targetDistance < 6.5) move.multiplyScalar(-0.8);
      if ((npc.isRanged && targetDistance >= 6.5 && targetDistance < 10.5) || (inRange && npc.attackCooldown > 0)) move.set(0, 0, 0);
      const slowMultiplier = npc.slow > 0 ? 0.48 : 1;
      npc.root.position.addScaledVector(move, dt * npc.moveSpeed * slowMultiplier * (npc.role === 'lieutenant' ? 1.08 : 1));
      npc.faceDirection(direction, dt);
    } else {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        npc.stateTimer = 2 + Math.random() * 3;
        const angle = Math.random() * Math.PI * 2;
        npc.root.userData.patrolTarget = npc.home.clone().add(new Vector3(Math.cos(angle) * 3.5, 0, Math.sin(angle) * 3.5));
      }
      const target = (npc.root.userData.patrolTarget as Vector3 | undefined) ?? npc.home;
      const patrol = target.clone().sub(npc.root.position).setY(0);
      if (patrol.lengthSq() > 0.4) {
        patrol.normalize();
        npc.root.position.addScaledVector(patrol, dt * 1.25);
        npc.faceDirection(patrol, dt, 5);
      }
    }
  }

  minimapBlips(playerPosition: Vector3): MinimapBlip[] {
    const blips: MinimapBlip[] = [];
    for (const npc of this.npcs) {
      if (npc.dead || npc.district !== this.activeDistrict || !npc.root.visible) continue;
      if (npc.root.position.distanceToSquared(playerPosition) > 95 * 95) continue;
      blips.push({ id: npc.id, x: npc.root.position.x, z: npc.root.position.z, kind: npc.civilian ? 'civilian' : 'enemy' });
    }
    return blips;
  }

  dispose(): void {
    this.npcs.forEach((npc) => npc.rig.dispose());
    this.textures.forEach((texture) => texture.dispose());
  }
}

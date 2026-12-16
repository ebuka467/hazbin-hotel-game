import {
  ACESFilmicToneMapping,
  Color,
  FogExp2,
  Mesh,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { AudioManager } from './core/AudioManager';
import { CameraRig, type CinematicShot } from './core/CameraRig';
import { InputManager } from './core/InputManager';
import { CHARACTERS, getCharacter } from './data/characters';
import { BRIEFING, COMBAT_BARKS, DISTRICT_CLEARS, DISTRICT_INTROS } from './data/dialogue';
import { DISTRICTS } from './data/districts';
import { Player, type CombatModifiers } from './entities/Player';
import { NPC, NPCManager } from './entities/NPC';
import { PostFX } from './rendering/PostFX';
import { updateCelRendering } from './rendering/CelMaterial';
import { StageLighting } from './rendering/StageLighting';
import { updateVolumetricRendering } from './rendering/VolumetricMaterial';
import { ProgressionStore } from './systems/ProgressionStore';
import { VFXSystem, type Projectile } from './systems/VFXSystem';
import { World } from './world/World';
import type {
  ActionName,
  CharacterId,
  CustomCharacterConfig,
  DialogueMessage,
  DistrictDefinition,
  DistrictId,
  GameSettings,
  GameSnapshot,
  GameView,
  MinimapBlip,
  ObjectiveSnapshot,
  ToastMessage,
  UpgradeState,
} from './types';

const FIXED_STEP = 1 / 60;
const ACTIONS: ActionName[] = ['light', 'heavy', 'skill', 'defense', 'jump', 'ultimate', 'interact'];
const CONTRACT_ORDER: DistrictId[] = ['downtown', 'cannibal', 'vee', 'carmine', 'border'];

interface GameCallbacks {
  onSnapshot: (snapshot: GameSnapshot) => void;
  onViewChange: (view: GameView) => void;
  onDialogue: (messages: DialogueMessage[] | null) => void;
  onToast: (toast: ToastMessage) => void;
  onBark: (text: string, characterId: CharacterId) => void;
  onStoreChange: () => void;
  onContractsOpen: () => void;
}

interface QueuedDialogue {
  messages: DialogueMessage[];
  onComplete?: () => void;
}

export const UPGRADES: { id: keyof UpgradeState; name: string; description: string; costs: number[] }[] = [
  { id: 'vitality', name: 'Borrowed Vitality', description: '+25 maximum health per rank.', costs: [90, 170, 280] },
  { id: 'ferocity', name: 'Sharpened Clause', description: '+10% outgoing damage per rank.', costs: [110, 200, 320] },
  { id: 'flow', name: 'Broadcast Eternity', description: '-8% signature cooldown per rank.', costs: [100, 190, 300] },
];

export class Game {
  readonly store = new ProgressionStore();
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(47, 1, 0.1, 900);
  private readonly world: World;
  private readonly vfx: VFXSystem;
  private readonly audio = new AudioManager();
  private readonly npcs: NPCManager;
  private readonly player: Player;
  private readonly input: InputManager;
  private readonly cameraRig: CameraRig;
  private readonly postFX: PostFX;
  private readonly stageLighting: StageLighting;
  private readonly resizeObserver: ResizeObserver;
  private view: GameView = 'title';
  private overlayReturn: 'title' | 'paused' = 'title';
  private pausedTransform: { position: Vector3; yaw: number } | null = null;
  private previewDemon = false;
  private lastFrame = performance.now();
  private elapsed = 0;
  private accumulator = 0;
  private snapshotTimer = 0;
  private hitStop = 0;
  private activeDistrict: DistrictDefinition = DISTRICTS.hotel;
  private readonly discovered = new Set<DistrictId>(['hotel']);
  private readonly introSeen = new Set<DistrictId>();
  private objectiveTarget: Vector3 | null = null;
  private interaction: GameSnapshot['interaction'] = null;
  private pendingLieutenant: { district: DistrictId; delay: number } | null = null;
  private shieldToastCooldown = 0;
  private dialogueActive = false;
  private dialogueQueue: QueuedDialogue[] = [];
  private currentDialogue: QueuedDialogue | null = null;
  private dialogueLineIndex = 0;
  private interactQueued = false;
  private extermination: { active: boolean; time: number; wave: number; nextWave: number; kills: number } | null = null;
  private toastId = 1;
  private disposed = false;
  private readonly cinematicShot: CinematicShot = { kind: 'dialogue', target: new Vector3(), forward: new Vector3(0, 0, 1) };
  private readonly stageFocus = new Vector3();

  constructor(private readonly container: HTMLElement, private readonly callbacks: GameCallbacks) {
    const settings = this.store.data.settings;
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Pride Ring 3D game viewport');
    container.appendChild(this.renderer.domElement);

    this.world = new World(this.scene);
    this.vfx = new VFXSystem(this.scene, container);
    this.audio.configure(settings.audio, settings.music);
    this.npcs = new NPCManager(this.scene, this.world, this.vfx, {
      damagePlayer: (source, damage, origin, aoe) => { this.player.receiveAttack(damage, origin, source, aoe); },
      fireEnemyProjectile: (source, origin, target, damage) => {
        const velocity = target.clone().sub(origin).normalize().multiplyScalar(source.role === 'exorcist' ? 17 : 14);
        this.vfx.spawnProjectile({ owner: 'enemy', position: origin, velocity, color: source.role === 'exorcist' ? '#fff0bd' : '#4beaff', damage, radius: 0.55, life: 3 });
      },
      onKill: (npc) => this.handleKill(npc),
      onHitStop: (duration) => { this.hitStop = Math.max(this.hitStop, duration); },
    });
    const definition = getCharacter(this.store.data.selected, this.store.data.custom);
    this.player = new Player(definition, definition.id === 'custom' ? this.store.data.custom : undefined, this.scene, this.world, this.npcs, this.vfx, this.audio, {
      onTowerAttack: (damage, range, forward) => this.handleTowerAttack(damage, range, forward),
      onCombo: (combo) => { if (combo > this.store.data.bestCombo) this.handleUnlocks(this.store.recordCombo(combo)); },
      onUltimate: () => {
        this.toast('FULL DEMON FORM', this.player.definition.ultimate.name, this.player.definition.ultimate.form, 'crimson');
      },
      onDeath: () => {
        if (this.extermination?.active) this.failExtermination('Your contract got prematurely terminated.');
        this.input.release();
        this.emitSnapshot();
      },
      onShake: (amount) => this.cameraRig.addShake(amount),
      onBark: () => {
        const lines = COMBAT_BARKS[this.player.definition.id];
        this.callbacks.onBark(lines[Math.floor(Math.random() * lines.length)], this.player.definition.id);
      },
    });
    this.vfx.projectileHitTest = (projectile, position) => this.handleProjectileHit(projectile, position);
    this.cameraRig = new CameraRig(this.camera, this.world);
    this.cameraRig.shakeEnabled = settings.shake;
    this.stageLighting = new StageLighting(this.scene);
    this.scene.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
      const material = object.material as typeof object.material & { isMeshStandardMaterial?: boolean; transparent?: boolean };
      if (material.isMeshStandardMaterial && !material.transparent) object.receiveShadow = true;
    });
    this.postFX = new PostFX(this.renderer, this.scene, this.camera, settings.quality === 'cinema');
    this.input = new InputManager(this.renderer.domElement, {
      onPause: () => this.handleEscape(),
      onMap: () => this.toggleMap(),
      onMute: () => this.updateSettings({ audio: !this.store.data.settings.audio }),
    });
    this.store.subscribe(() => this.callbacks.onStoreChange());
    this.applySettings();
    this.world.setClaimed(this.store.data.claimed);
    this.npcs.applyClaimed(this.store.data.claimed);
    this.store.data.claimed.forEach((id) => this.discovered.add(id));
    this.applyModifiers();
    this.showTitle(true);
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.renderer.setAnimationLoop((now) => this.frame(now));
    if (import.meta.env.DEV) (window as Window & { __hazbinGame?: Game }).__hazbinGame = this;
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    const ratio = this.renderer.getPixelRatio();
    this.postFX.setSize(width, height, ratio);
  }

  private applySettings(): void {
    const settings = this.store.data.settings;
    const ratio = Math.min(window.devicePixelRatio || 1, settings.quality === 'cinema' ? 1.4 : 1);
    this.renderer.setPixelRatio(ratio);
    this.postFX.bloom.enabled = settings.bloom;
    this.postFX.bloom.strength = settings.quality === 'cinema' ? 0.44 : 0.28;
    this.postFX.bloom.threshold = settings.quality === 'cinema' ? 1.12 : 1.2;
    this.postFX.bloom.radius = settings.quality === 'cinema' ? 0.38 : 0.3;
    const cinema = settings.quality === 'cinema';
    this.postFX.setQuality(cinema);
    this.renderer.shadowMap.enabled = cinema;
    this.renderer.shadowMap.needsUpdate = true;
    this.stageLighting.setQuality(cinema);
    this.player.setOutlines(settings.outlines);
    this.world.hotelActors.forEach((actor) => actor.rig?.setOutlines(settings.outlines));
    this.npcs.setOutlines(settings.outlines);
    this.cameraRig.shakeEnabled = settings.shake;
    this.input.sensitivity = settings.sensitivity;
    this.audio.configure(settings.audio, settings.music);
    this.resize();
  }

  updateSettings(settings: Partial<GameSettings>): void {
    this.store.updateSettings(settings);
    this.applySettings();
  }

  triggerAction(action: ActionName): void {
    if (this.view !== 'playing' || this.dialogueActive) return;
    // Touch interaction shares the keyboard F path; combat actions use the 190 ms buffer.
    if (action === 'interact') this.interactQueued = true;
    else this.player.queueAction(action);
  }

  setVirtualMove(x: number, y: number, sprint = false): void {
    if (this.view === 'playing' && !this.dialogueActive) this.input.setVirtualMove(x, y, sprint);
  }

  private setView(view: GameView): void {
    this.view = view;
    const playing = view === 'playing' && !this.dialogueActive;
    this.input.enabled = playing;
    if (!playing) this.input.reset();
    this.callbacks.onViewChange(view);
  }

  showTitle(snap = false): void {
    this.closeDialogue(false);
    this.previewDemon = false;
    this.player.demon = false;
    this.player.rig.setDemon(false);
    const selected = this.store.data.selected;
    const definition = getCharacter(selected, this.store.data.custom);
    if (this.player.definition.id !== selected) this.player.setCharacter(definition, selected === 'custom' ? this.store.data.custom : undefined);
    this.player.teleport(new Vector3(2.2, 0, 16), 0.1);
    this.player.rig.root.scale.setScalar(1.9);
    this.world.setMenuMode(true);
    this.npcs.setGameplayVisible(false);
    this.world.setObjective(null);
    this.cameraRig.setMode('title', snap);
    this.input.release();
    this.setView('title');
  }

  openRoster(): void {
    const inGameOverlay = this.view === 'paused' || this.view === 'map';
    this.overlayReturn = inGameOverlay ? 'paused' : 'title';
    this.pausedTransform = inGameOverlay ? { position: this.player.position.clone(), yaw: this.player.rig.root.rotation.y } : null;
    this.world.setMenuMode(true, true);
    this.npcs.setGameplayVisible(false);
    this.player.teleport(new Vector3(0, 0, 8), 0);
    this.player.rig.root.scale.setScalar(1.12);
    this.cameraRig.setMode('preview', true);
    this.input.release();
    this.setView('roster');
  }

  openCreator(): void {
    this.overlayReturn = this.view === 'paused' ? 'paused' : 'title';
    this.previewCharacter('custom');
    this.setView('creator');
  }

  closeOverlay(): void {
    this.previewDemon = false;
    this.player.demon = false;
    this.player.rig.setDemon(false);
    if (this.overlayReturn === 'paused') {
      const selected = this.store.data.selected;
      const definition = getCharacter(selected, this.store.data.custom);
      if (this.player.definition.id !== selected) this.player.setCharacter(definition, selected === 'custom' ? this.store.data.custom : undefined);
      if (this.pausedTransform) this.player.teleport(this.pausedTransform.position, this.pausedTransform.yaw);
      this.pausedTransform = null;
      this.player.rig.root.scale.setScalar(1);
      this.world.setMenuMode(false);
      this.world.setActiveCharacter(selected);
      this.npcs.setGameplayVisible(true);
      this.cameraRig.setMode('play');
      this.setView('paused');
    } else this.showTitle();
  }

  previewCharacter(id: CharacterId): void {
    if (this.view !== 'roster' && this.view !== 'creator') this.openRoster();
    const definition = getCharacter(id, this.store.data.custom);
    if (this.player.definition.id !== id || id === 'custom') this.player.setCharacter(definition, id === 'custom' ? this.store.data.custom : undefined);
    this.player.setOutlines(this.store.data.settings.outlines);
    this.player.teleport(new Vector3(0, 0, 8), 0);
    this.player.demon = this.previewDemon;
    this.player.rig.setDemon(this.previewDemon);
    this.player.rig.root.scale.setScalar(1.12);
    this.world.setMenuMode(true, true);
    this.npcs.setGameplayVisible(false);
    this.cameraRig.setMode('preview', true);
    this.audio.play('ui', 1.05);
  }

  togglePreviewDemon(): void {
    this.previewDemon = !this.previewDemon;
    this.player.demon = this.previewDemon;
    this.player.rig.setDemon(this.previewDemon);
    this.audio.play(this.previewDemon ? 'ultimate' : 'ui');
  }

  updateCustom(config: CustomCharacterConfig): void {
    this.store.data.custom = structuredClone(config);
    this.store.commit();
    if (this.view === 'creator') this.previewCharacter('custom');
  }

  startGame(id: CharacterId = this.store.data.selected): void {
    if (!this.store.data.unlocked.includes(id)) return;
    this.audio.unlock();
    this.closeDialogue(false);
    const fromPausedPreview = (this.view === 'roster' || this.view === 'creator') && this.overlayReturn === 'paused' && this.pausedTransform !== null;
    const fromMenu = !fromPausedPreview && (this.view === 'title' || this.view === 'roster' || this.view === 'creator');
    const changed = this.player.definition.id !== id || id === 'custom';
    this.store.data.selected = id;
    this.store.commit();
    const definition = getCharacter(id, this.store.data.custom);
    if (changed) this.player.setCharacter(definition, id === 'custom' ? this.store.data.custom : undefined);
    this.previewDemon = false;
    this.player.demon = false;
    this.player.rig.setDemon(false);
    this.player.rig.root.scale.setScalar(1);
    if (fromPausedPreview && this.pausedTransform) {
      this.player.teleport(this.pausedTransform.position, this.pausedTransform.yaw);
      this.pausedTransform = null;
    } else if (fromMenu) {
      this.player.teleport(new Vector3(0, 0, 13), Math.PI);
      this.player.skillCooldown = 0;
      this.player.defenseCooldown = 0;
      if (!this.player.dead) this.player.health = this.player.maxHealth;
    }
    if (this.player.dead) this.player.respawn();
    this.applyModifiers();
    this.world.setMenuMode(false);
    this.world.setActiveCharacter(id);
    this.npcs.setGameplayVisible(true);
    this.activeDistrict = this.world.updateStreaming(this.player.position, true);
    this.npcs.activate(this.activeDistrict.id);
    this.cameraRig.setMode('play');
    this.cameraRig.snapBehind(this.player.position, 0);
    this.setView('playing');
    void this.input.capture();
    if (!this.store.data.briefingComplete) {
      this.toast('WELCOME TO THE HAPPY HOTEL', 'Talk to Vaggie', 'Follow the gold marker • WASD to move • F to interact', 'gold');
    } else {
      this.toast('BACK ON THE AIR', this.player.definition.name, `${this.store.data.claimed.length}/5 districts under contract`, 'crimson');
    }
    this.emitSnapshot();
  }

  pause(): void {
    if (this.view !== 'playing') return;
    if (this.dialogueActive) this.closeDialogue();
    this.input.release();
    this.setView('paused');
  }

  resume(): void {
    if (this.view !== 'paused' && this.view !== 'map') return;
    this.setView('playing');
    void this.input.capture();
  }

  toggleMap(): void {
    if (this.dialogueActive) return;
    if (this.view === 'playing') {
      this.input.release();
      this.setView('map');
    } else if (this.view === 'map') this.resume();
  }

  openContracts(): void {
    this.callbacks.onContractsOpen();
    if (this.view === 'playing') this.toggleMap();
  }

  private handleEscape(): void {
    if (this.dialogueActive) { this.closeDialogue(); return; }
    if (this.view === 'playing') this.pause();
    else if (this.view === 'map') this.resume();
    else if (this.view === 'roster' || this.view === 'creator') this.closeOverlay();
    else if (this.view === 'paused') this.resume();
  }

  fastTravel(id: DistrictId): void {
    if (this.extermination?.active) {
      this.toast('EVENT IN PROGRESS', 'Heaven has locked the roads', 'Survive the current Extermination wave first.', 'crimson');
      return;
    }
    const district = DISTRICTS[id];
    const position = id === 'hotel'
      ? new Vector3(0, 0, 13)
      : new Vector3(district.position[0], 0, district.position[1] + 14);
    this.player.teleport(position, Math.PI);
    this.discovered.add(id);
    this.activeDistrict = this.world.updateStreaming(position, true);
    this.npcs.activate(id);
    this.world.setActiveCharacter(this.store.data.selected);
    this.cameraRig.setMode('play');
    this.cameraRig.snapBehind(position, 0);
    this.vfx.explosion(position, '#e8b967', 2.2);
    this.audio.play('ui', 0.75);
    this.setView('playing');
    this.toast('666 TAXI // COMPLIMENTARY', district.name, district.safe ? 'Safe hub • health restoration active' : `Threat level ${district.level} • no seatbelts, no refunds`, district.id === 'vee' ? 'cyan' : 'gold');
    if (!this.introSeen.has(id) && !district.safe) this.showDistrictIntro(id);
    if (!this.dialogueActive) void this.input.capture();
  }

  purchaseUpgrade(id: keyof UpgradeState): void {
    const upgrade = UPGRADES.find((item) => item.id === id)!;
    const rank = this.store.data.upgrades[id];
    if (rank >= 3) return;
    const cost = upgrade.costs[rank];
    if (this.store.purchaseUpgrade(id, cost)) {
      this.applyModifiers();
      this.audio.play('soul', 1.2 + rank * 0.15);
      this.toast('CONTRACT UPGRADED', `${upgrade.name} // Rank ${rank + 1}`, upgrade.description, 'gold');
    } else {
      this.audio.play('ui', 0.6);
      this.toast('INSUFFICIENT SOULS', `${cost} souls required`, 'Rough break. Try aggressive urban redevelopment.', 'crimson');
    }
  }

  resetSave(): void {
    this.store.reset();
    window.location.reload();
  }

  private applyModifiers(): void {
    const { upgrades, claimed } = this.store.data;
    const modifiers: CombatModifiers = {
      bonusHealth: upgrades.vitality * 25,
      damage: (1 + upgrades.ferocity * 0.1) * (claimed.includes('carmine') ? 1.15 : 1),
      cooldown: Math.max(0.5, (1 - upgrades.flow * 0.08) * (claimed.includes('vee') ? 0.85 : 1)),
      lifesteal: claimed.includes('cannibal') ? 0.05 : 0,
      ultimateGain: claimed.includes('border') ? 1.2 : 1,
    };
    this.player.setModifiers(modifiers);
  }

  private frame(now: number): void {
    if (this.disposed) return;
    const realDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.elapsed += realDt;
    const inGameplay = this.view === 'playing' && !this.dialogueActive;

    if (inGameplay) {
      const look = this.input.consumeLook();
      this.cameraRig.addLook(look.x, look.y, look.zoom);
      for (const action of ACTIONS) {
        if (!this.input.consume(action)) continue;
        if (action === 'interact') this.interactQueued = true;
        else this.player.queueAction(action);
      }
      if (this.hitStop > 0) {
        this.hitStop -= realDt;
        this.vfx.update(realDt * 0.08, this.camera);
      } else {
        this.accumulator = Math.min(this.accumulator + realDt, FIXED_STEP * 5);
        while (this.accumulator >= FIXED_STEP) {
          this.fixedUpdate(FIXED_STEP);
          this.accumulator -= FIXED_STEP;
          if (this.hitStop > 0 || this.dialogueActive || this.view !== 'playing') {
            this.accumulator = 0;
            break;
          }
        }
      }
    } else if (this.view === 'playing' && this.dialogueActive) {
      this.player.animatePreview(this.elapsed, realDt);
      this.vfx.update(realDt * 0.12, this.camera);
    } else if (this.view === 'title' || this.view === 'roster' || this.view === 'creator') {
      this.player.rig.root.rotation.y = this.view === 'title' ? 0.1 + Math.sin(this.elapsed * 0.3) * 0.08 : Math.sin(this.elapsed * 0.42) * 0.32;
      this.player.animatePreview(this.elapsed, realDt);
      this.vfx.update(realDt, this.camera);
    }

    const cameraDt = this.view === 'paused' || this.view === 'map' ? realDt * 0.15 : realDt;
    let shot: CinematicShot | null = null;
    let shotRig = this.player.rig;
    this.stageFocus.copy(this.player.position);
    if (this.dialogueActive && this.view === 'playing') {
      const speaker = this.currentDialogue?.messages[this.dialogueLineIndex]?.characterId ?? this.currentDialogue?.messages[0]?.characterId;
      const actor = this.world.hotelActors.find((candidate) => candidate.id === speaker && candidate.rig?.root.visible);
      shotRig = actor?.rig ?? this.player.rig;
      if (actor) this.stageFocus.copy(actor.position);
      shotRig.headPivot.getWorldPosition(this.cinematicShot.target);
      this.cinematicShot.kind = 'dialogue';
      this.cinematicShot.forward.set(Math.sin(shotRig.root.rotation.y), 0, Math.cos(shotRig.root.rotation.y));
      shot = this.cinematicShot;
    } else if (this.view === 'playing' && this.player.currentAction === 'ultimate' && this.player.actionProgress < 0.32) {
      this.player.rig.headPivot.getWorldPosition(this.cinematicShot.target);
      this.cinematicShot.kind = 'ultimate';
      this.cinematicShot.forward.copy(this.player.forward);
      shot = this.cinematicShot;
    }
    if (shot) this.world.objectiveMarker.visible = false;
    this.cameraRig.update(cameraDt, this.elapsed, this.player.position, this.player.traversal, this.player.demon, shot);
    const stageMode = this.view === 'title' ? 'title' : this.view === 'roster' || this.view === 'creator' ? 'preview' : 'play';
    const stageDefinition = shotRig === this.player.rig ? this.player.definition : getCharacter(shotRig.characterId as CharacterId, this.store.data.custom);
    this.stageLighting.update({
      dt: realDt,
      time: this.elapsed,
      camera: this.camera,
      focus: this.stageFocus,
      height: shotRig.height * shotRig.root.scale.y,
      mode: stageMode,
      district: this.activeDistrict.id,
      characterId: stageDefinition.id,
      characterGlow: stageDefinition.colors.glow,
      demon: shotRig === this.player.rig && this.player.demon,
      cinematic: Boolean(shot),
      cinemaQuality: this.store.data.settings.quality === 'cinema',
    });
    this.world.update(this.elapsed, realDt, this.camera.position);
    updateVolumetricRendering(this.elapsed);
    this.postFX.setCinematicFocus(this.cameraRig.focusDistance, this.cameraRig.cinematicStrength);
    if (this.scene.fog instanceof FogExp2) {
      updateCelRendering(this.elapsed, this.container.clientWidth, this.container.clientHeight, this.scene.fog.color, this.scene.fog.density);
    } else {
      updateCelRendering(this.elapsed, this.container.clientWidth, this.container.clientHeight, new Color('#270916'), 0.0048);
    }
    if (this.store.data.settings.quality === 'performance' && !this.store.data.settings.bloom) {
      this.renderer.render(this.scene, this.camera);
    } else {
      const cinematicStatic = 1 - this.cameraRig.cinematicStrength * 0.82;
      this.postFX.render(this.elapsed, Math.min(1, this.player.hitStatic) * cinematicStatic, this.player.damageFlash);
    }
    this.snapshotTimer -= realDt;
    if (this.snapshotTimer <= 0) {
      this.snapshotTimer = 0.075;
      if (this.view === 'playing') this.emitSnapshot();
    }
  }

  private fixedUpdate(dt: number): void {
    this.shieldToastCooldown = Math.max(0, this.shieldToastCooldown - dt);
    if (this.interactQueued) {
      this.interactQueued = false;
      this.handleInteraction();
      if (this.dialogueActive || this.view !== 'playing') return;
    }
    this.player.update(dt, this.elapsed, this.input, this.cameraRig.yaw);
    const district = this.world.updateStreaming(this.player.position);
    if (district.id !== this.activeDistrict.id) {
      this.activeDistrict = district;
      this.npcs.activate(district.id);
      if (!this.discovered.has(district.id)) {
        this.discovered.add(district.id);
        this.toast('DISTRICT DISCOVERED', district.name, district.eyebrow, district.id === 'vee' ? 'cyan' : 'gold');
      }
      if (!district.safe && !this.introSeen.has(district.id)) this.showDistrictIntro(district.id);
    }
    if (this.dialogueActive) return;

    if (this.pendingLieutenant) {
      this.pendingLieutenant.delay -= dt;
      if (this.pendingLieutenant.delay <= 0) {
        const npc = this.npcs.spawnLieutenant(this.pendingLieutenant.district);
        this.pendingLieutenant = null;
        this.toast('RIVAL LIEUTENANT', npc.displayName, 'Break their contract. Keep the nice suit.', 'crimson');
      }
    }
    if (this.activeDistrict.id === 'hotel' && !this.player.dead) this.player.heal(dt * 18);
    this.updateExtermination(dt);
    this.npcs.update(dt, this.elapsed, {
      playerPosition: this.player.position,
      playerAlive: !this.player.dead,
      playerPower: this.store.data.power,
      playerDemon: this.player.demon,
      combatHeat: this.player.combo > 0 || this.player.damageFlash > 0,
      claimed: this.store.data.claimed.includes(this.activeDistrict.id),
      camera: this.camera,
    });
    this.vfx.update(dt, this.camera);
    this.updateObjectiveAndInteraction();
  }

  private handleProjectileHit(projectile: Projectile, position: Vector3): boolean {
    if (projectile.owner === 'enemy') {
      if (this.player.dead || this.view !== 'playing') return false;
      const playerCenter = this.player.position.clone().add(new Vector3(0, 1.25, 0));
      if (position.distanceToSquared(playerCenter) > (projectile.radius + 0.65) ** 2) return false;
      if (this.player.isReflecting) {
        projectile.owner = 'player';
        projectile.velocity.multiplyScalar(-1.4);
        projectile.damage *= 1.6;
        projectile.color = '#ffe29a';
        projectile.hitIds.clear();
        this.player.receiveAttack(0, position, null, false, true);
        return false;
      }
      const result = this.player.receiveAttack(projectile.damage, position, null, false, true);
      return result !== 'dodged';
    }
    for (const enemy of this.npcs.activeEnemies()) {
      if (projectile.hitIds.has(enemy.id) || enemy.dead) continue;
      const center = enemy.root.position.clone().add(new Vector3(0, enemy.archetype === 'exorcist' ? 2 : 1.25, 0));
      const hitRadius = projectile.radius + (enemy.role === 'lieutenant' ? 0.95 : 0.65);
      if (position.distanceToSquared(center) > hitRadius * hitRadius) continue;
      projectile.hitIds.add(enemy.id);
      this.player.hitProjectileEnemy(projectile, enemy);
      if (!projectile.pierce) return true;
    }
    if (position.y < 6.5) {
      const tower = this.world.towers.get(this.activeDistrict.id);
      if (tower && !tower.district.event && !projectile.hitIds.has(tower.district.id)) {
        const horizontal = Math.hypot(position.x - tower.position.x, position.z - tower.position.z);
        if (horizontal < 2.4 + projectile.radius) {
          projectile.hitIds.add(tower.district.id);
          this.damageTower(tower, projectile.damage * this.player.modifiers.damage);
          if (!projectile.pierce) return true;
        }
      }
    }
    return false;
  }

  private handleTowerAttack(damage: number, range: number, forward: Vector3): void {
    const tower = this.world.towers.get(this.activeDistrict.id);
    if (!tower || tower.district.event || tower.claimed || tower.destroyed) return;
    const offset = tower.position.clone().sub(this.player.position).setY(0);
    const distance = offset.length();
    if (distance > range + 2.3 || (distance > 0.1 && offset.normalize().dot(forward) < -0.1)) return;
    this.damageTower(tower, damage);
  }

  private damageTower(tower: NonNullable<ReturnType<World['towers']['get']>>, damage: number): void {
    const hitPosition = tower.position.clone().add(new Vector3(0, 2.6, 0));
    const result = tower.takeDamage(damage);
    if (result === 'shielded') {
      this.vfx.ring(tower.position, tower.district.color, 4.5, 0.3);
      this.vfx.lightning(hitPosition, hitPosition.clone().add(new Vector3(0, 3, 0)), tower.district.color);
      this.audio.play('parry', 0.65);
      if (this.shieldToastCooldown <= 0) {
        this.shieldToastCooldown = 3;
        const guards = this.npcs.aliveGuards(tower.district.id).length;
        this.toast('RELAY SHIELDED', `${guards} guard${guards === 1 ? '' : 's'} still linked`, 'Clear the marked enforcers to drop the signal shield.', 'cyan');
      }
      return;
    }
    if (result === 'inactive') return;
    this.vfx.impact(hitPosition, tower.district.color, 14, 6);
    this.vfx.damageNumber(hitPosition, damage, 'heavy');
    this.hitStop = Math.max(this.hitStop, 0.045);
    this.cameraRig.addShake(0.35);
    this.audio.play('impact', 0.7);
    if (result === 'destroyed') {
      this.vfx.explosion(tower.position.clone().add(new Vector3(0, 2, 0)), tower.district.color, 6);
      this.vfx.scorch(tower.position, '#160b16', 4.5);
      this.audio.play('tower');
      this.hitStop = 0.14;
      this.pendingLieutenant = { district: tower.district.id, delay: 1.25 };
      this.toast('SIGNAL SEVERED', `${tower.district.towerName} destroyed`, 'Rival lieutenant inbound. Conveniently furious.', 'gold');
    }
  }

  private handleKill(npc: NPC): void {
    if (npc.soulReward > 0) {
      const bonus = this.player.definition.id === 'valentino' && npc.poison > 0 ? 1.25 : 1;
      this.handleUnlocks(this.store.recordKill(npc.district, Math.round(npc.soulReward * bonus)));
      this.audio.play('soul', 0.9 + Math.random() * 0.25);
    }
    if (npc.isEventEnemy && this.extermination) this.extermination.kills += 1;
    if (npc.role === 'guard' && this.npcs.aliveGuards(npc.district).length === 0) {
      this.toast('SIGNAL EXPOSED', 'Relay shield offline', `Destroy the ${DISTRICTS[npc.district].towerName}.`, 'cyan');
    }
    if (npc.role === 'lieutenant') {
      this.toast('LIEUTENANT EVISCERATED', npc.displayName, 'Return to the gold beacon and press F to sign the block.', 'gold');
      this.cameraRig.addShake(0.8);
    }
  }

  private handleUnlocks(ids: CharacterId[]): void {
    for (const id of ids) {
      const character = CHARACTERS[id as keyof typeof CHARACTERS];
      if (!character) continue;
      this.toast('NEW PLAYABLE CHARACTER', character.name, `${character.epithet} • Select from the roster`, 'gold');
      this.audio.play('claim');
    }
  }

  private claimDistrict(id: DistrictId): void {
    const tower = this.world.towers.get(id);
    if (!tower || this.store.data.claimed.includes(id)) return;
    const unlocked = this.store.claimDistrict(id);
    this.world.setClaimed(this.store.data.claimed);
    this.applyModifiers();
    this.audio.play('claim');
    this.vfx.explosion(tower.position, '#f6d58b', 8);
    this.vfx.ring(tower.position, '#fff0b8', 18, 1.1);
    this.cameraRig.addShake(0.9);
    const district = DISTRICTS[id];
    this.toast('SOUL CONTRACT SIGNED', `${district.shortName} claimed`, `+${this.store.districtPowerReward(id)} Power • +${district.reward.souls} Souls • ${district.buff}`, 'gold');
    this.handleUnlocks(unlocked);
    const line = DISTRICT_CLEARS[id];
    if (line) this.showDialogue([line]);
  }

  private showDistrictIntro(id: DistrictId): void {
    this.introSeen.add(id);
    const line = DISTRICT_INTROS[id];
    if (line) this.showDialogue([line]);
  }

  private updateObjectiveAndInteraction(): { objective: ObjectiveSnapshot; interaction: GameSnapshot['interaction'] } {
    this.interaction = null;
    this.objectiveTarget = null;
    let objective: ObjectiveSnapshot;
    if (!this.store.data.briefingComplete) {
      const vaggie = this.world.hotelActors.find((actor) => actor.id === 'vaggie')!;
      this.objectiveTarget = vaggie.position.clone().add(new Vector3(0, 4.1, 0));
      objective = { chapter: 'PROLOGUE // CHECK-IN', title: 'A Little Hotel Orientation', detail: 'Talk to Vaggie in the Hotel plaza • F to interact', current: 0, total: 1 };
    } else {
      const currentId = this.activeDistrict.id;
      const targetId = currentId !== 'hotel' && !this.store.data.claimed.includes(currentId)
        ? currentId
        : CONTRACT_ORDER.find((id) => !this.store.data.claimed.includes(id));
      if (!targetId) {
        objective = { chapter: 'FREE ROAM // PRIDE RING ICON', title: 'Hell Is Your Stage', detail: 'All districts secured • Finish roster feats or replay the Extermination', current: 5, total: 5 };
      } else {
        const district = DISTRICTS[targetId];
        const tower = this.world.towers.get(targetId)!;
        this.objectiveTarget = tower.position.clone().add(new Vector3(0, district.event ? 9.5 : 11.5, 0));
        if (district.event) {
          if (this.extermination?.active) {
            this.objectiveTarget = null;
            objective = { chapter: 'EVENT // EXTERMINATION', title: 'Survive Heaven’s Spring Cleaning', detail: `Wave ${this.extermination.wave} • ${Math.ceil(this.extermination.time)}s remaining • ${this.extermination.kills} exorcists dropped`, current: 60 - this.extermination.time, total: 60 };
          } else {
            objective = { chapter: 'FINALE // EXTERMINATION BORDER', title: 'Ring the Extermination Beacon', detail: 'Reach the Border beacon and press F • survive for 60 seconds', current: 0, total: 1 };
          }
        } else {
          const guards = this.npcs.aliveGuards(targetId);
          const totalGuards = district.level >= 3 ? 5 : 4;
          const lieutenant = this.npcs.getLieutenant(targetId);
          if (guards.length > 0) {
            objective = { chapter: `CONTRACT // ${district.shortName.toUpperCase()}`, title: `Cut the ${district.towerName}’s Guard Link`, detail: `${guards.length} relay guard${guards.length === 1 ? '' : 's'} remain • gold marker marks the relay plaza`, current: totalGuards - guards.length, total: totalGuards };
          } else if (!tower.destroyed) {
            objective = { chapter: `CONTRACT // ${district.shortName.toUpperCase()}`, title: `Destroy the ${district.towerName}`, detail: `Shield offline • relay integrity ${Math.ceil(tower.health / tower.maxHealth * 100)}%`, current: tower.maxHealth - tower.health, total: tower.maxHealth };
          } else if (lieutenant && !lieutenant.dead) {
            this.objectiveTarget = lieutenant.root.position.clone().add(new Vector3(0, 4.8, 0));
            objective = { chapter: `BOSS // ${district.shortName.toUpperCase()}`, title: `Defeat ${district.lieutenant}`, detail: `Rival lieutenant • ${Math.ceil(lieutenant.health / lieutenant.maxHealth * 100)}% health • watch for red slam rings`, current: lieutenant.maxHealth - lieutenant.health, total: lieutenant.maxHealth };
          } else {
            objective = { chapter: `SIGN // ${district.shortName.toUpperCase()}`, title: `Claim ${district.shortName}`, detail: 'Approach the gold beacon and press F to sign the soul contract', current: 0, total: 1 };
          }
        }
      }
    }

    if (!this.player.dead && !this.dialogueActive) {
      if (this.activeDistrict.id === 'hotel') {
        const actor = this.world.nearestHotelActor(this.player.position, this.store.data.selected);
        if (actor) {
          if (actor.id === 'vaggie') this.interaction = { label: this.store.data.briefingComplete ? 'Talk to Vaggie' : 'Complete Vaggie’s briefing', detail: this.store.data.briefingComplete ? 'Hotel tactical advice' : '+50 souls • unlock Vaggie' };
          else if (actor.id === 'husk') this.interaction = { label: 'Talk to Husk', detail: 'Free drink. Questionable encouragement.' };
          else this.interaction = { label: 'Browse soul contracts', detail: 'Upgrades, roster feats & district map' };
        }
      } else {
        const tower = this.world.towers.get(this.activeDistrict.id);
        if (tower && tower.position.distanceTo(this.player.position) < 6.5) {
          if (tower.district.event && !this.extermination?.active) this.interaction = { label: this.store.data.claimed.includes('border') ? 'Replay Extermination drill' : 'Ring the Extermination beacon', detail: '60 seconds • escalating exorcist waves' };
          else if (tower.readyToClaim && !tower.claimed) this.interaction = { label: `Sign ${tower.district.shortName} soul contract`, detail: `+${tower.district.reward.power} Power • +${tower.district.reward.souls} Souls` };
        }
      }
    }
    if (objective.distance !== undefined || this.objectiveTarget) {
      objective.distance = this.objectiveTarget ? Math.round(this.objectiveTarget.distanceTo(this.player.position)) : undefined;
    }
    this.world.setObjective(this.objectiveTarget);
    return { objective, interaction: this.interaction };
  }

  private handleInteraction(): void {
    this.updateObjectiveAndInteraction();
    if (!this.interaction) return;
    if (this.activeDistrict.id === 'hotel') {
      const actor = this.world.nearestHotelActor(this.player.position, this.store.data.selected);
      if (!actor) return;
      this.audio.play('ui');
      if (actor.id === 'board') {
        this.openContracts();
      } else if (actor.id === 'vaggie') {
        if (!this.store.data.briefingComplete) {
          this.showDialogue(BRIEFING, () => {
            if (this.store.completeBriefing()) {
              this.handleUnlocks(['vaggie']);
              this.toast('PROLOGUE COMPLETE', 'Welcome to the Hotel crew', '+50 souls • Downtown contract unlocked • TAB opens the map', 'gold');
            }
          });
        } else {
          this.showDialogue([{ speaker: 'Vaggie', characterId: 'vaggie', text: this.store.data.claimed.length < 5 ? 'Relay guards shield the tower. Tower calls the lieutenant. Lieutenant drops the contract. Simple plan—please don’t improvise a musical number.' : 'Every district is holding. Charlie’s planning a celebration. I’m ordering more barricades.' }]);
        }
      } else if (actor.id === 'husk') {
        this.player.heal(this.player.maxHealth, true);
        this.showDialogue([{ speaker: 'Husk', characterId: 'husk', text: 'On the house. You look like you’ve been making Hell’s problem everybody else’s. Keep it up and the good whiskey comes out.' }]);
      }
      return;
    }
    const tower = this.world.towers.get(this.activeDistrict.id);
    if (!tower || tower.position.distanceTo(this.player.position) >= 6.5) return;
    if (tower.district.event) this.startExtermination();
    else if (tower.readyToClaim && !tower.claimed) this.claimDistrict(tower.district.id);
  }

  private startExtermination(): void {
    if (this.extermination?.active) return;
    this.extermination = { active: true, time: 60, wave: 1, nextWave: 50, kills: 0 };
    this.npcs.spawnExorcistWave(1);
    this.audio.play('ultimate');
    this.toast('EXTERMINATION STARTED', 'Sixty seconds until dawn retreats', 'Stay in the Border district • defeat or evade six exorcist waves', 'crimson');
  }

  private updateExtermination(dt: number): void {
    const event = this.extermination;
    if (!event?.active) return;
    event.time -= dt;
    if (event.time <= event.nextWave && event.wave < 6) {
      event.wave += 1;
      event.nextWave -= 10;
      this.npcs.spawnExorcistWave(event.wave);
      this.toast(`EXTERMINATION // WAVE ${event.wave}`, event.wave >= 5 ? 'The Vanguard has entered the chat' : 'More wings. Worse attitudes.', `${Math.ceil(event.time)} seconds remaining`, 'crimson');
    }
    const border = DISTRICTS.border;
    const distance = Math.hypot(this.player.position.x - border.position[0], this.player.position.z - border.position[1]);
    if (distance > 100) {
      this.failExtermination('You left the Border before the final bell.');
      return;
    }
    if (event.time <= 0) {
      event.active = false;
      this.npcs.clearExtermination();
      const replay = this.store.data.claimed.includes('border');
      this.extermination = null;
      if (!replay) this.claimDistrict('border');
      else {
        this.store.data.souls += 100;
        this.store.commit();
        this.toast('DRILL SURVIVED', '+100 souls', 'Heaven remains spectacularly bad at follow-through.', 'gold');
      }
    }
  }

  private failExtermination(reason: string): void {
    this.npcs.clearExtermination();
    this.extermination = null;
    this.toast('EXTERMINATION FAILED', 'Heaven wins this round', `${reason} Ring the beacon to retry.`, 'crimson');
  }

  /** Keeps cinematic framing/lighting synchronized with React's active dialogue line. */
  setDialogueLine(index: number): void {
    if (!this.currentDialogue) return;
    this.dialogueLineIndex = Math.max(0, Math.min(this.currentDialogue.messages.length - 1, Math.floor(index)));
  }

  private showDialogue(messages: DialogueMessage[], onComplete?: () => void): void {
    this.dialogueQueue.push({ messages, onComplete });
    if (!this.dialogueActive) this.nextDialogue();
  }

  private nextDialogue(): void {
    const next = this.dialogueQueue.shift();
    if (!next) {
      this.dialogueActive = false;
      this.currentDialogue = null;
      this.callbacks.onDialogue(null);
      if (this.view === 'playing') {
        this.input.enabled = true;
        void this.input.capture();
      }
      return;
    }
    this.dialogueActive = true;
    this.currentDialogue = next;
    this.dialogueLineIndex = 0;
    this.input.enabled = false;
    this.input.reset();
    this.input.release();
    this.callbacks.onDialogue(next.messages);
  }

  closeDialogue(runCallback = true): void {
    if (!this.dialogueActive && !this.currentDialogue) {
      if (!runCallback) this.dialogueQueue.length = 0;
      return;
    }
    const complete = this.currentDialogue?.onComplete;
    this.currentDialogue = null;
    if (runCallback) complete?.();
    else this.dialogueQueue.length = 0;
    this.nextDialogue();
  }

  private toast(eyebrow: string, title: string, detail: string, tone: ToastMessage['tone'] = 'gold'): void {
    this.callbacks.onToast({ id: this.toastId++, eyebrow, title, detail, tone });
  }

  private emitSnapshot(): void {
    const { objective } = this.updateObjectiveAndInteraction();
    const style = this.player.style;
    const blips: MinimapBlip[] = this.npcs.minimapBlips(this.player.position);
    const tower = this.world.towers.get(this.activeDistrict.id);
    if (tower && !tower.claimed) blips.push({ id: `tower-${tower.district.id}`, x: tower.position.x, z: tower.position.z, kind: 'tower' });
    for (const actor of this.world.hotelActors) {
      if (this.activeDistrict.id === 'hotel' && actor.id !== this.store.data.selected) blips.push({ id: `hotel-${actor.id}`, x: actor.position.x, z: actor.position.z, kind: 'npc' });
    }
    let waypoint: GameSnapshot['waypoint'] = null;
    if (this.objectiveTarget) {
      const projected = this.objectiveTarget.clone().project(this.camera);
      const behind = projected.z > 1;
      const rawX = (projected.x * 0.5 + 0.5) * 100;
      const rawY = (-projected.y * 0.5 + 0.5) * 100;
      waypoint = {
        x: Math.max(7, Math.min(93, behind ? (projected.x > 0 ? 7 : 93) : rawX)),
        y: Math.max(15, Math.min(80, behind ? 48 : rawY)),
        visible: !behind && rawX > 3 && rawX < 97 && rawY > 8 && rawY < 86,
        behind,
        distance: Math.round(this.objectiveTarget.distanceTo(this.player.position)),
        label: objective.title,
      };
    }
    this.callbacks.onSnapshot({
      characterId: this.player.definition.id,
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      ultimate: this.player.demon ? (this.player.ultimateTime / this.player.definition.ultimate.duration) * 100 : this.player.ultimate,
      ultimateActive: this.player.demon,
      ultimateTime: this.player.ultimateTime,
      skillCooldown: this.player.skillCooldown,
      skillCooldownMax: this.player.skillCooldownMax,
      defenseCooldown: this.player.defenseCooldown,
      defenseCooldownMax: this.player.defenseCooldownMax,
      power: this.store.data.power,
      souls: this.store.data.souls,
      rank: this.store.rank,
      combo: this.player.combo,
      bestCombo: this.store.data.bestCombo,
      style: style.rank,
      styleLabel: style.label,
      styleScore: this.player.styleScore,
      districtId: this.activeDistrict.id,
      discovered: Array.from(this.discovered),
      objective,
      interaction: this.interaction,
      waypoint,
      minimap: { x: this.player.position.x, z: this.player.position.z, yaw: this.cameraRig.yaw, blips },
      claimed: this.store.data.claimed,
      unlocked: this.store.data.unlocked,
      extermination: this.extermination ? { active: this.extermination.active, time: this.extermination.time, wave: this.extermination.wave, kills: this.extermination.kills } : null,
      dead: this.player.dead,
      hitStatic: this.player.hitStatic,
      playerPosition: { x: this.player.position.x, y: this.player.position.y, z: this.player.position.z },
      combat: this.player.combatSnapshot,
    });
  }

  respawn(): void {
    if (this.extermination) this.failExtermination('You died dramatically before the timer ran out.');
    this.player.respawn();
    this.activeDistrict = this.world.updateStreaming(this.player.position, true);
    this.npcs.activate('hotel');
    this.cameraRig.snapBehind(this.player.position, 0);
    this.setView('playing');
    this.toast('BACK BY POPULAR DEMAND', 'Respawned at the Hazbin Hotel', 'Contracts and district progress preserved', 'gold');
    void this.input.capture();
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.player.dispose();
    this.npcs.dispose();
    this.vfx.dispose();
    this.audio.dispose();
    this.stageLighting.dispose();
    this.world.dispose();
    this.postFX.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

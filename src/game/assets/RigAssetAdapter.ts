import {
  AnimationMixer,
  Bone,
  Box3,
  Group,
  LoopOnce,
  LoopRepeat,
  MathUtils,
  Mesh,
  Object3D,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Material,
  type Texture,
} from 'three';
import { clone as cloneWithSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { CharacterRig, type RigAnimationState } from '../entities/CharacterFactory';
import { CelMaterial, OutlineMaterial, type CelMaterialOptions, type CharacterSurface } from '../rendering/CelMaterial';

/** Semantic clips consumed by Player; map these to your DCC clip names. */
export type RigClipKey =
  | 'idle' | 'run' | 'sprint' | 'jump' | 'fall' | 'demonIdle'
  | 'light1' | 'light2' | 'light3' | 'light4' | 'light5'
  | 'branch1' | 'branch2' | 'branch3'
  | 'heavy' | 'skill' | 'defense' | 'ultimate' | 'hurt' | 'dead';

export interface RigMaterialStyle extends Partial<CelMaterialOptions> {
  /** Set false for eyes, teeth, pupils, screens, and alpha-cutout facial cards. */
  outline?: boolean;
  /** Authored fine-contour weight; 2.0 is approximately 0.5 CSS px (recommended 1.5–2.5). */
  thickness?: number;
  /** White keeps ink; black removes it. Usually NoColorSpace/linear data. */
  inkMask?: Texture | null;
}

export interface RigAssetManifest {
  /** Final runtime height in metres. The source is uniformly normalized to this. */
  height?: number;
  /** Radians around Y if the source was not authored facing +Z. */
  yawOffset?: number;
  clips: Partial<Record<RigClipKey, string>>;
  /** Canonical socket name -> bone/empty name in the GLB/FBX. */
  sockets?: Record<string, string>;
  /** Source material name -> satin surface treatment. */
  materials?: Record<string, RigMaterialStyle>;
  /** Optional hidden subtree enabled only during Full Demon. */
  demonNode?: string;
  /** Optional blend shape driven 0..1 during Full Demon. */
  demonMorph?: string;
  /** Dimensional facial morphs driven by combat effort and procedural blinks. */
  expressionMorphs?: { express?: string; blink?: string };
  /** Legacy flat facial cards to hide when the GLB also contains sculpted facial geometry. */
  hideFacialCards?: string[];
}

export interface LoadedRigAsset {
  readonly scene: Group;
  readonly animations: AnimationClip[];
}

export interface ModuleAttachOptions {
  socket?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  demonOnly?: boolean;
}

interface SocketBinding {
  source: Object3D;
  mount: Group;
}

const CLIP_ALIASES: Record<RigClipKey, string[]> = {
  idle: ['idle', 'breathing'], run: ['run', 'walk', 'locomotion'], sprint: ['sprint', 'dash', 'run_fast'],
  jump: ['jump', 'jump_start'], fall: ['fall', 'air', 'glide'], demonIdle: ['demon_idle', 'full_demon_idle'],
  light1: ['light1', 'light_1', 'attack1', 'combo_1'], light2: ['light2', 'light_2', 'attack2', 'combo_2'],
  light3: ['light3', 'light_3', 'attack3', 'combo_3'], light4: ['light4', 'light_4', 'attack4', 'combo_4'],
  light5: ['light5', 'light_5', 'attack5', 'combo_5', 'finisher', 'showstopper'],
  branch1: ['branch1', 'branch_1', 'heavy_branch_1', 'cancel_1'],
  branch2: ['branch2', 'branch_2', 'heavy_branch_2', 'cancel_2'],
  branch3: ['branch3', 'branch_3', 'heavy_branch_3', 'cancel_3'],
  heavy: ['heavy', 'launcher', 'attack_heavy'], skill: ['skill', 'signature', 'cast'],
  defense: ['defense', 'parry', 'block', 'counter'], ultimate: ['ultimate', 'full_demon', 'transform'],
  hurt: ['hurt', 'hit', 'damage'], dead: ['dead', 'death', 'ko'],
};

const DEFAULT_SOCKETS: Record<string, string[]> = {
  root: ['root', 'armature', 'hips', 'pelvis'],
  head: ['socket_head', 'head', 'mixamorighead'],
  weapon: ['socket_weapon', 'weapon_r', 'hand_r', 'righthand', 'mixamorig_righthand', 'mixamorig:righthand'],
  trail: ['socket_trail', 'weapon_tip', 'trail_tip'],
  leftArm: ['socket_lefthand', 'hand_l', 'lefthand', 'mixamorig_lefthand', 'mixamorig:lefthand'],
  rightArm: ['socket_righthand', 'hand_r', 'righthand', 'mixamorig_righthand', 'mixamorig:righthand'],
  back: ['socket_back', 'spine_03', 'spine2', 'spine'],
};

function normalizedName(value: string): string {
  return value.toLowerCase().replace(/[\s.\-]+/g, '_');
}

/** Load a GLB or FBX without adding either loader to the initial game bundle. */
async function loadModel(url: string): Promise<LoadedRigAsset> {
  if (/\.fbx(?:$|\?)/i.test(url)) {
    const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
    const scene = await new FBXLoader().loadAsync(url);
    return { scene, animations: scene.animations };
  }
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  return { scene: gltf.scene, animations: gltf.animations };
}

/**
 * A drop-in CharacterRig backed by GPU-skinned GLB/FBX geometry and AnimationMixer.
 * Geometry and source textures remain shared by RigAssetLibrary; each instance
 * owns only its cloned node hierarchy, mixer, cel materials, and ink hulls.
 */
export class ExternalCharacterRig extends CharacterRig {
  readonly mixer: AnimationMixer;
  readonly model: Group;
  readonly calibration = new Group();
  private readonly actions = new Map<RigClipKey, AnimationAction>();
  private readonly socketSources = new Map<string, Object3D>();
  private readonly socketBindings: SocketBinding[] = [];
  private readonly materialCache = new Map<string, CelMaterial>();
  private readonly outlineCache = new Map<string, OutlineMaterial>();
  private readonly morphMeshes: SkinnedMesh[] = [];
  private readonly clips = new Map<RigClipKey, AnimationClip>();
  private readonly manifest: RigAssetManifest;
  private currentAction: AnimationAction | null = null;
  private currentClip: RigClipKey | null = null;
  private demonNode: Object3D | null = null;
  private demonMorphValue = 0;
  private demonActive = false;
  private readonly inverseParent = new Quaternion();
  private readonly worldQuaternion = new Quaternion();

  constructor(asset: LoadedRigAsset, manifest: RigAssetManifest) {
    super(manifest.height ?? 3.15);
    this.manifest = manifest;
    this.model = cloneWithSkeleton(asset.scene) as Group;
    this.mixer = new AnimationMixer(this.model);

    // The procedural pivot hierarchy is replaced by the imported skeleton.
    this.hips.removeFromParent();
    this.visual.add(this.calibration);
    this.calibration.add(this.model);
    this.normalizeModel();
    this.collectSockets();
    this.collectDemonNodes();
    this.convertImportedMeshes(this.model);
    this.buildActions(asset.animations);
    this.bindCanonicalSockets();
  }

  private normalizeModel(): void {
    this.model.rotation.y = this.manifest.yawOffset ?? 0;
    this.model.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(this.model);
    const size = bounds.getSize(new Vector3());
    if (!Number.isFinite(size.y) || size.y < 0.0001) {
      throw new Error('RigAssetAdapter: model has no measurable Y bounds. Export mesh geometry, not only an armature.');
    }
    const scale = this.height / size.y;
    const center = bounds.getCenter(new Vector3());
    // Offset in the wrapper, not model-local space: FBX roots often carry 0.01 scale.
    this.calibration.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    this.calibration.scale.setScalar(scale);
  }

  private collectSockets(): void {
    const named = new Map<string, Object3D>();
    this.model.traverse((node) => {
      named.set(normalizedName(node.name), node);
      const extraSocket = node.userData.hazbinSocket;
      if (typeof extraSocket === 'string') this.socketSources.set(extraSocket, node);
      if (node.name.startsWith('SOCKET_')) this.socketSources.set(node.name.slice(7), node);
    });
    for (const [canonical, sourceName] of Object.entries(this.manifest.sockets ?? {})) {
      const source = named.get(normalizedName(sourceName));
      if (!source) throw new Error(`RigAssetAdapter: socket "${canonical}" references missing node "${sourceName}".`);
      this.socketSources.set(canonical, source);
    }
    for (const [canonical, aliases] of Object.entries(DEFAULT_SOCKETS)) {
      if (this.socketSources.has(canonical)) continue;
      for (const alias of aliases) {
        const source = named.get(normalizedName(alias));
        if (source) { this.socketSources.set(canonical, source); break; }
      }
    }
  }

  private collectDemonNodes(): void {
    if (this.manifest.demonNode) {
      this.demonNode = this.model.getObjectByName(this.manifest.demonNode) ?? null;
      if (!this.demonNode) throw new Error(`RigAssetAdapter: missing demonNode "${this.manifest.demonNode}".`);
      this.demonNode.visible = false;
    }
    if (!this.manifest.demonMorph) return;
    this.model.traverse((node) => {
      if (node instanceof SkinnedMesh && node.morphTargetDictionary?.[this.manifest.demonMorph!] !== undefined) {
        this.morphMeshes.push(node);
      }
    });
    if (this.morphMeshes.length === 0) throw new Error(`RigAssetAdapter: missing morph target "${this.manifest.demonMorph}".`);
  }

  private styleFor(material: Material): RigMaterialStyle {
    return this.manifest.materials?.[material.name] ?? {};
  }

  private surfaceFor(source: Material, standard: { metalness?: number }): CharacterSurface {
    const explicit = this.styleFor(source).surface;
    if (explicit) return explicit;
    const name = normalizedName(source.name);
    if (/eye|iris|pupil|sclera|cornea/.test(name)) return 'eye';
    if (/tooth|teeth|fang|grin/.test(name)) return 'teeth';
    if (/screen|crt|led|monitor|display/.test(name)) return 'screen';
    if (/hair|fur|brow|lash/.test(name)) return 'hair';
    if (/skin|face|cheek|tongue|mouth_inner/.test(name)) return 'skin';
    if ((standard.metalness ?? 0) > 0.5 || /metal|gold|steel|silver|brass|chrome|bezel/.test(name)) return 'metal';
    return 'fabric';
  }

  private convertMaterial(source: Material, mesh: Mesh): CelMaterial {
    const cached = this.materialCache.get(source.uuid);
    if (cached) return cached;
    const standard = source as Material & {
      color?: { getHexString(): string };
      map?: Texture | null;
      emissive?: { getHexString(): string };
      emissiveMap?: Texture | null;
      emissiveIntensity?: number;
      metalness?: number;
      roughness?: number;
    };
    const style = this.styleFor(source);
    const surface = this.surfaceFor(source, standard);
    const material = new CelMaterial({
      color: style.color ?? `#${standard.color?.getHexString() ?? 'ffffff'}`,
      shadow: style.shadow,
      rim: style.rim,
      emissive: style.emissive ?? (standard.emissive ? `#${standard.emissive.getHexString()}` : '#000000'),
      emissiveStrength: style.emissiveStrength ?? (standard.emissiveMap ? Math.max(1, standard.emissiveIntensity ?? 1) : standard.emissiveIntensity ?? 0),
      rimStrength: style.rimStrength,
      ambient: style.ambient,
      surface,
      specular: style.specular,
      roughness: style.roughness ?? (surface === 'metal' ? 0.25 : surface === 'fabric' ? MathUtils.clamp(standard.roughness ?? 0.65, 0.55, 0.75) : undefined),
      metallic: style.metallic ?? (surface === 'metal' ? 0.9 : undefined),
      clearcoat: style.clearcoat ?? (surface === 'eye' ? 1.0 : undefined),
      sheen: style.sheen,
      subsurface: style.subsurface,
      gradient: style.gradient,
      map: style.map !== undefined ? style.map : standard.map,
      emissiveMap: style.emissiveMap !== undefined ? style.emissiveMap : standard.emissiveMap,
    });
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (bounds && Number.isFinite(bounds.min.y) && bounds.max.y - bounds.min.y > 0.0001) material.uniforms.uGradientRange.value.set(bounds.min.y, bounds.max.y);
    this.materialCache.set(source.uuid, material);
    this.materials.push(material);
    this.ownedMaterials.add(material);
    return material;
  }

  private outlineFor(source: Material): OutlineMaterial {
    const style = this.styleFor(source);
    const thickness = style.thickness ?? 2;
    const mask = style.inkMask ?? null;
    const key = `${thickness}:${mask?.uuid ?? 'white'}:${style.outline === false}`;
    const cached = this.outlineCache.get(key);
    if (cached) return cached;
    const outline = new OutlineMaterial(thickness, mask);
    if (style.outline === false) {
      outline.colorWrite = false;
      outline.depthWrite = false;
    }
    this.outlineCache.set(key, outline);
    this.ownedMaterials.add(outline);
    return outline;
  }

  private convertImportedMeshes(root: Object3D): void {
    const meshes: Mesh[] = [];
    const hiddenCards = new Set((this.manifest.hideFacialCards ?? []).map(normalizedName));
    root.traverse((node) => {
      if (hiddenCards.has(normalizedName(node.name)) || node.userData.hazbinFacialCard === true) { node.visible = false; return; }
      if (node instanceof Mesh && !node.userData.hazbinNoInkHull) meshes.push(node);
    });
    for (const mesh of meshes) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const sources = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const converted = sources.map((source) => this.convertMaterial(source, mesh));
      mesh.material = Array.isArray(mesh.material) ? converted : converted[0];
      const dictionary = mesh.morphTargetDictionary;
      if (dictionary && !this.expressionMeshes.includes(mesh)) {
        const expressName = this.manifest.expressionMorphs?.express ?? 'Express';
        const blinkName = this.manifest.expressionMorphs?.blink ?? 'Blink';
        mesh.userData.expressMorphIndex = dictionary[expressName] ?? -1;
        mesh.userData.blinkMorphIndex = dictionary[blinkName] ?? -1;
        if (dictionary[expressName] !== undefined || dictionary[blinkName] !== undefined) this.expressionMeshes.push(mesh);
      }
      const noInk = mesh.userData.hazbinNoInk === true || sources.every((source) => {
        const style = this.styleFor(source);
        const glossyFacial = ['eye', 'teeth', 'screen'].includes(this.surfaceFor(source, source as Material & { metalness?: number }));
        return source.userData.hazbinNoInk === true || style.outline === false || (style.outline === undefined && glossyFacial);
      });
      if (noInk) continue;
      const hullMaterials = sources.map((source) => this.outlineFor(source));
      const hullMaterial = Array.isArray(mesh.material) ? hullMaterials : hullMaterials[0];
      let hull: Mesh;
      if (mesh instanceof SkinnedMesh) {
        if (!mesh.parent) continue;
        const skinnedHull = new SkinnedMesh(mesh.geometry, hullMaterial);
        skinnedHull.position.copy(mesh.position);
        skinnedHull.quaternion.copy(mesh.quaternion);
        skinnedHull.scale.copy(mesh.scale);
        skinnedHull.bindMode = mesh.bindMode;
        skinnedHull.bind(mesh.skeleton, mesh.bindMatrix);
        skinnedHull.frustumCulled = false; // Animated bounds are cheaper than stale culled attacks.
        mesh.parent.add(skinnedHull);
        hull = skinnedHull;
      } else {
        hull = new Mesh(mesh.geometry, hullMaterial);
        mesh.add(hull);
      }
      hull.name = 'ink-hull';
      hull.userData.hazbinNoInkHull = true;
      hull.renderOrder = -1;
      this.outlines.push(hull);
    }
  }

  private buildActions(sourceClips: AnimationClip[]): void {
    for (const key of Object.keys(CLIP_ALIASES) as RigClipKey[]) {
      const requested = this.manifest.clips[key];
      const clip = requested
        ? sourceClips.find((candidate) => candidate.name === requested)
        : sourceClips.find((candidate) => CLIP_ALIASES[key].includes(normalizedName(candidate.name)));
      if (requested && !clip) throw new Error(`RigAssetAdapter: animation clip "${requested}" (${key}) was not found.`);
      if (!clip) continue;
      this.clips.set(key, clip);
      const action = this.mixer.clipAction(clip);
      const looping = ['idle', 'run', 'sprint', 'fall', 'demonIdle'].includes(key);
      action.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1);
      action.clampWhenFinished = !looping;
      this.actions.set(key, action);
    }
  }

  private bindCanonicalSockets(): void {
    this.bindExistingSocketGroup('weapon', this.weapon);
    this.bindExistingSocketGroup('head', this.headPivot);
    this.bindExistingSocketGroup('leftArm', this.leftArm);
    this.bindExistingSocketGroup('rightArm', this.rightArm);
  }

  private bindExistingSocketGroup(name: string, mount: Group): void {
    const source = this.socketSources.get(name);
    if (!source) return;
    mount.removeFromParent();
    mount.position.set(0, 0, 0);
    mount.quaternion.identity();
    mount.scale.set(1, 1, 1);
    this.visual.add(mount);
    this.socketBindings.push({ source, mount });
  }

  /** Return missing semantic clips; useful in CI asset validation. */
  missingClips(required: RigClipKey[] = ['idle', 'run', 'light1', 'light2', 'light3', 'light4', 'light5', 'branch1', 'branch2', 'branch3', 'heavy', 'skill', 'defense', 'ultimate', 'hurt', 'dead']): RigClipKey[] {
    return required.filter((key) => !this.clips.has(key));
  }

  private resolveClip(key: RigClipKey): RigClipKey | null {
    if (this.actions.has(key)) return key;
    const fallbacks: Partial<Record<RigClipKey, RigClipKey[]>> = {
      sprint: ['run'], demonIdle: ['idle'], jump: ['fall'], fall: ['jump'],
      light5: ['light4', 'heavy'], branch1: ['light3', 'heavy'], branch2: ['heavy'], branch3: ['heavy', 'light4'],
    };
    return fallbacks[key]?.find((candidate) => this.actions.has(candidate)) ?? null;
  }

  private clipForState(state: RigAnimationState): RigClipKey {
    if (state.action !== 'idle') {
      const light = /^light([0-4])$/.exec(state.action);
      if (light) return `light${Number(light[1]) + 1}` as RigClipKey;
      if (/^branch[1-3]$/.test(state.action)) return state.action as RigClipKey;
      return state.action as RigClipKey;
    }
    if (!state.grounded) return this.actions.has('fall') ? 'fall' : 'jump';
    if (state.move > 0.05) return state.traversal ? 'sprint' : 'run';
    return state.demon && this.actions.has('demonIdle') ? 'demonIdle' : 'idle';
  }

  private play(key: RigClipKey, fade: number): void {
    if (this.currentClip === key) return;
    const resolved = this.resolveClip(key);
    if (!resolved) return;
    const next = this.actions.get(resolved)!;
    next.reset();
    next.timeScale = 1;
    next.setEffectiveWeight(1).play();
    if (this.currentAction && this.currentAction !== next) next.crossFadeFrom(this.currentAction, fade, false);
    this.currentAction = next;
    this.currentClip = key;
  }

  override animate(time: number, dt: number, state: RigAnimationState): void {
    const requested = this.clipForState(state);
    const actionState = !['idle', 'run', 'sprint', 'fall', 'jump', 'demonIdle'].includes(requested);
    const playable = this.resolveClip(requested) ? requested : 'idle';
    this.play(playable, actionState ? 0.045 : 0.09);
    if (actionState && this.currentAction && this.currentClip === playable) {
      // Scrub to the simulation's normalized action clock. DCC clip length can
      // never push the visible contact pose away from Player's exact hit frame.
      this.currentAction.timeScale = 0;
      this.currentAction.time = MathUtils.clamp(state.progress, 0, 1) * this.currentAction.getClip().duration;
    }
    this.mixer.update(dt);
    this.updateExpressions(time, dt, state);

    // Preserve the responsive gameplay squash without fighting imported bone scale.
    this.visual.scale.set(1 + state.squash * 0.3, 1 - state.squash * 0.5, 1 + state.squash * 0.3);
    if (this.morphMeshes.length > 0) {
      this.demonMorphValue = MathUtils.damp(this.demonMorphValue, this.demonActive ? 1 : 0, 12, dt);
      const index = this.manifest.demonMorph!;
      for (const mesh of this.morphMeshes) {
        const morphIndex = mesh.morphTargetDictionary![index];
        if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[morphIndex] = this.demonMorphValue;
      }
    }
    this.syncSockets();
  }

  override getTrailOrigin(target: Vector3): Vector3 {
    const tip = this.socketSources.get('trail');
    return tip ? tip.getWorldPosition(target) : super.getTrailOrigin(target);
  }

  private syncSockets(): void {
    if (this.socketBindings.length === 0) return;
    this.root.updateMatrixWorld(true);
    for (const { source, mount } of this.socketBindings) {
      const parent = mount.parent ?? this.visual;
      source.getWorldPosition(mount.position);
      parent.worldToLocal(mount.position);
      source.getWorldQuaternion(this.worldQuaternion);
      parent.getWorldQuaternion(this.inverseParent).invert();
      mount.quaternion.copy(this.inverseParent).multiply(this.worldQuaternion);
    }
  }

  override setDemon(active: boolean): void {
    super.setDemon(active);
    this.demonActive = active;
    if (this.demonNode) this.demonNode.visible = active;
  }

  /**
   * Attach a rigid prop to a named socket, or rebind a skinned outfit exported
   * against the exact same skeleton/bind pose. Rigid parts stay in metre space.
   */
  attachModule(asset: LoadedRigAsset, options: ModuleAttachOptions = {}): Object3D {
    const module = cloneWithSkeleton(asset.scene) as Group;
    const skinned: SkinnedMesh[] = [];
    module.traverse((node) => { if (node instanceof SkinnedMesh) skinned.push(node); });
    if (skinned.length > 0) {
      const targetBones = new Map<string, Object3D>();
      this.model.traverse((node) => { if (node instanceof Bone) targetBones.set(node.name, node); });
      for (const mesh of skinned) {
        const bones = mesh.skeleton.bones.map((bone) => {
          const target = targetBones.get(bone.name);
          if (!(target instanceof Bone)) throw new Error(`RigAssetAdapter: modular skin requires missing bone "${bone.name}". Export all skins on the shared base armature.`);
          return target;
        });
        mesh.bind(new Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
        mesh.frustumCulled = false;
      }
      this.calibration.add(module);
      this.convertImportedMeshes(module);
      return module;
    }

    const socketName = options.socket ?? 'root';
    const mount = new Group();
    mount.name = `module:${socketName}`;
    (options.demonOnly ? this.demonGroup : this.visual).add(mount);
    mount.add(module);
    if (options.position) module.position.set(...options.position);
    if (options.rotation) module.rotation.set(...options.rotation);
    if (Array.isArray(options.scale)) module.scale.set(...options.scale);
    else module.scale.setScalar(options.scale ?? 1);
    const source = this.socketSources.get(socketName);
    if (!source && socketName !== 'root') throw new Error(`RigAssetAdapter: missing module socket "${socketName}". Add SOCKET_${socketName} or manifest.sockets.`);
    if (source) this.socketBindings.push({ source, mount });
    this.convertImportedMeshes(module);
    this.syncSockets();
    return module;
  }

  override dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    super.dispose();
  }
}

/** Preload once, instantiate many times; suitable for roster switching and NPCs. */
export class RigAssetLibrary {
  private readonly assets = new Map<string, Promise<LoadedRigAsset>>();

  load(key: string, url: string): Promise<LoadedRigAsset> {
    const existing = this.assets.get(key);
    if (existing) return existing;
    const pending = loadModel(url).catch((error) => {
      this.assets.delete(key); // Permit retry after a transient network failure.
      throw error;
    });
    this.assets.set(key, pending);
    return pending;
  }

  has(key: string): boolean {
    return this.assets.has(key);
  }

  async createRig(key: string, url: string, manifest: RigAssetManifest): Promise<ExternalCharacterRig> {
    const asset = await this.load(key, url);
    this.fulfilled.set(key, asset);
    return new ExternalCharacterRig(asset, manifest);
  }

  /** Synchronous path used by setCharacterRigResolver after preload(). */
  instantiate(key: string, manifest: RigAssetManifest): ExternalCharacterRig {
    const pending = this.assets.get(key);
    if (!pending) throw new Error(`RigAssetLibrary: "${key}" must be awaited before synchronous instantiation.`);
    // Promises retain their fulfilled value only asynchronously; preloaded entries
    // are mirrored here by preload(), so accidental unresolved access is impossible.
    const asset = this.fulfilled.get(key);
    if (!asset) throw new Error(`RigAssetLibrary: "${key}" is still loading. Await preload() before constructing Game.`);
    return new ExternalCharacterRig(asset, manifest);
  }

  private readonly fulfilled = new Map<string, LoadedRigAsset>();

  async preload(entries: Record<string, string>): Promise<void> {
    await Promise.all(Object.entries(entries).map(async ([key, url]) => {
      this.fulfilled.set(key, await this.load(key, url));
    }));
  }

  async attachModule(rig: ExternalCharacterRig, url: string, options?: ModuleAttachOptions): Promise<Object3D> {
    const key = `module:${url}`;
    const asset = await this.load(key, url);
    this.fulfilled.set(key, asset);
    return rig.attachModule(asset, options);
  }

  /** Call after all rigs using these shared textures/materials are disposed. */
  async dispose(): Promise<void> {
    const assets = await Promise.all(this.assets.values());
    const geometries = new Set<unknown>();
    const materials = new Set<Material>();
    const textures = new Set<Texture>();
    for (const asset of assets) {
      asset.scene.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        geometries.add(node.geometry);
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          materials.add(material);
          for (const value of Object.values(material)) {
            if (value && typeof value === 'object' && 'isTexture' in value) textures.add(value as Texture);
          }
        }
      });
    }
    textures.forEach((texture) => texture.dispose());
    materials.forEach((material) => material.dispose());
    (geometries as Set<{ dispose(): void }>).forEach((geometry) => geometry.dispose());
    this.assets.clear();
    this.fulfilled.clear();
  }
}

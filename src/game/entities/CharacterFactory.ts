import {
  AdditiveBlending,
  NormalBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Float32BufferAttribute,
  IcosahedronGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  RGBAFormat,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
  type Material,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CelMaterial, OutlineMaterial, createCharacterDepthMaterial, type CharacterSurface } from '../rendering/CelMaterial';
import type { CharacterDefinition, CustomCharacterConfig } from '../types';
import { addIllustratedFace, addNPCFace, addScreenFace, applyFabricPattern, applyPaintedGradient } from './CharacterFaces';
import { addCharacterDetails, taperedTube, type CharacterDimensions } from './CharacterDetails';
import {
  createArticulatedLimbGeometry,
  createCuffGeometry,
  createCleanCapsuleGeometry,
  createEarGeometry,
  createHairCapGeometry,
  createHairLockGeometry,
  createHandGeometry,
  createHeadGeometry,
  createLoftGeometry,
  createPanelGeometry,
  createShoeGeometry,
  createSerpentBodyGeometry,
  createShoulderPadGeometry,
  sculptHeadPoint,
  createSkirtGeometry,
  createTailoredPanelGeometry,
  tailoredFrontZ,
  createTorsoGeometry,
} from './CharacterGeometry';
import { animateCharacterRig } from './CharacterAnimation';

let contactTexture: DataTexture | null = null;
function getContactTexture(): DataTexture {
  if (contactTexture) return contactTexture;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const dx = (x + 0.5) / size * 2 - 1;
    const dy = (y + 0.5) / size * 2 - 1;
    const alpha = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    const index = (y * size + x) * 4;
    data[index] = data[index + 1] = data[index + 2] = 255;
    data[index + 3] = Math.round(alpha * alpha * 210);
  }
  contactTexture = new DataTexture(data, size, size, RGBAFormat);
  contactTexture.minFilter = contactTexture.magFilter = LinearFilter;
  contactTexture.needsUpdate = true;
  return contactTexture;
}

interface SwayBinding {
  node: Object3D;
  axis: 'x' | 'y' | 'z';
  base: number;
  amount: number;
  phase: number;
}

interface SoftJointBinding {
  joint: Group;
  material: CelMaterial;
  ink: OutlineMaterial | null;
}

export interface RigAnimationState {
  move: number;
  grounded: boolean;
  action: string;
  progress: number;
  comboStep: number;
  demon: boolean;
  traversal: boolean;
  squash: number;
  verticalVelocity?: number;
}

interface PartOptions {
  position?: [number, number, number];
  scale?: [number, number, number];
  rotation?: [number, number, number];
  outline?: boolean;
  ink?: number;
  noBatch?: boolean;
}

export class CharacterRig {
  readonly root = new Group();
  readonly visual = new Group();
  readonly hips = new Group();
  readonly torsoPivot = new Group();
  readonly headPivot = new Group();
  readonly leftArm = new Group();
  readonly rightArm = new Group();
  readonly extraArms: Group[] = [];
  readonly leftElbow = new Group();
  readonly rightElbow = new Group();
  readonly extraElbows: Group[] = [];
  readonly leftKnee = new Group();
  readonly rightKnee = new Group();
  readonly leftLeg = new Group();
  readonly rightLeg = new Group();
  readonly weapon = new Group();
  readonly demonGroup = new Group();
  readonly materials: CelMaterial[] = [];
  readonly outlines: Mesh[] = [];
  readonly ownedMaterials = new Set<Material>();
  readonly ownedTextures = new Set<Texture>();
  readonly ownedGeometries = new Set<BufferGeometry>();
  readonly height: number;
  characterId: CharacterDefinition['id'] | 'npc' = 'npc';
  /** Lower-body motion contract for floor-length tailoring or flying NPCs. */
  legStyle: 'free' | 'gown' | 'hover' = 'free';
  armLength = 1;
  legLength = 1.1;
  idleProp: Object3D | null = null;
  antlers: Group | null = null;
  normalWings: Group | null = null;
  tail: Group | null = null;
  readonly wristProps: Group[] = [];
  readonly demonOverlays: Object3D[] = [];
  readonly expressionMeshes: Mesh[] = [];
  private readonly swayBindings: SwayBinding[] = [];
  private readonly softJoints: SoftJointBinding[] = [];
  private readonly scrollingTextures: { texture: Texture; speed: number }[] = [];
  private readonly proceduralMaterialCache = new Map<string, CelMaterial>();
  private readonly proceduralGlowCache = new Map<string, MeshBasicMaterial>();
  readonly footAnchors: Object3D[] = [];
  private readonly contactShadow: Mesh;
  private readonly contactMaterial: MeshBasicMaterial;
  private readonly footContact: Mesh;
  private readonly footContactMaterial: MeshBasicMaterial;
  private readonly footContactPositions: Float32BufferAttribute;
  private readonly footWorld = new Vector3();

  constructor(height = 3.15) {
    this.height = height;
    this.root.add(this.visual);
    this.visual.add(this.hips, this.demonGroup);
    this.hips.add(this.torsoPivot, this.leftLeg, this.rightLeg);
    this.torsoPivot.add(this.headPivot, this.leftArm, this.rightArm);
    this.leftArm.add(this.leftElbow); this.rightArm.add(this.rightElbow);
    this.leftLeg.add(this.leftKnee); this.rightLeg.add(this.rightKnee);
    this.demonGroup.visible = false;
    this.contactMaterial = new MeshBasicMaterial({
      map: getContactTexture(), color: '#100811', transparent: true, opacity: 0.72,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    });
    const shadowGeometry = new PlaneGeometry(1.35, 0.85);
    this.contactShadow = new Mesh(shadowGeometry, this.contactMaterial);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.025;
    this.contactShadow.renderOrder = 1;
    this.root.add(this.contactShadow);
    this.ownedGeometries.add(shadowGeometry);
    this.ownedMaterials.add(this.contactMaterial);
    const footGeometry = new BufferGeometry();
    this.footContactPositions = new Float32BufferAttribute(new Float32Array(8 * 3), 3);
    this.footContactPositions.setUsage(DynamicDrawUsage);
    const uv = new Float32Array(8 * 2); const indices: number[] = [];
    for (let foot = 0; foot < 2; foot += 1) {
      uv.set([0, 0, 0, 1, 1, 1, 1, 0], foot * 8);
      const base = foot * 4; indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    footGeometry.setAttribute('position', this.footContactPositions);
    footGeometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    footGeometry.setIndex(indices);
    this.footContactMaterial = new MeshBasicMaterial({
      map: getContactTexture(), color: '#070308', transparent: true, opacity: 0.84,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    });
    this.footContact = new Mesh(footGeometry, this.footContactMaterial);
    this.footContact.frustumCulled = false; this.footContact.renderOrder = 2; this.footContact.visible = false;
    this.root.add(this.footContact);
    this.ownedGeometries.add(footGeometry); this.ownedMaterials.add(this.footContactMaterial);
  }

  registerTextureScroll(texture: Texture, speed: number): void {
    this.scrollingTextures.push({ texture, speed });
  }

  registerSway(node: Object3D, axis: 'x' | 'y' | 'z' = 'z', amount = 0.08, phase = 0): void {
    this.swayBindings.push({ node, axis, base: node.rotation[axis], amount, phase });
  }

  material(color: string, rim?: string, emissive?: string, emissiveStrength = 0, surface: CharacterSurface = 'fabric'): CelMaterial {
    const key = `${color}|${rim ?? '#ff5f87'}|${emissive ?? ''}|${emissiveStrength}|${surface}`;
    const cached = this.proceduralMaterialCache.get(key);
    if (cached) return cached;
    const material = new CelMaterial({ color, rim: rim ?? '#ff5f87', emissive, emissiveStrength, surface });
    this.proceduralMaterialCache.set(key, material);
    this.materials.push(material);
    this.ownedMaterials.add(material);
    return material;
  }

  glow(color: string, intensity = 1.5, opacity = 1): MeshBasicMaterial {
    const key = `${color}|${intensity}|${opacity}`;
    const cached = this.proceduralGlowCache.get(key);
    if (cached) return cached;
    const material = new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(intensity), transparent: opacity < 1, opacity,
      blending: opacity < 1 ? AdditiveBlending : NormalBlending, depthWrite: opacity >= 1, side: DoubleSide,
    });
    material.toneMapped = false;
    this.proceduralGlowCache.set(key, material);
    this.ownedMaterials.add(material);
    return material;
  }

  part(
    geometry: BufferGeometry,
    material: Material,
    parent: Object3D,
    options: PartOptions = {},
  ): Mesh {
    this.ownedGeometries.add(geometry);
    if (!geometry.getAttribute('aCavity')) {
      geometry.setAttribute('aCavity', new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1));
    }
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = material instanceof CelMaterial && !material.transparent;
    mesh.receiveShadow = material instanceof CelMaterial;
    if (options.position) mesh.position.set(...options.position);
    if (options.scale) mesh.scale.set(...options.scale);
    if (options.rotation) mesh.rotation.set(...options.rotation);
    mesh.userData.ownedByRig = true;
    if (options.noBatch) mesh.userData.noBatch = true;
    parent.add(mesh);
    if (options.outline !== false) {
      const ink = new OutlineMaterial(options.ink ?? 2);
      this.ownedMaterials.add(ink);
      const hull = new Mesh(geometry, ink);
      hull.name = 'ink-hull';
      hull.renderOrder = -1;
      hull.castShadow = false; hull.receiveShadow = false;
      mesh.add(hull);
      this.outlines.push(hull);
    }
    return mesh;
  }

  deriveMaterial(source: CelMaterial): CelMaterial {
    const material = source.fork();
    this.materials.push(material); this.ownedMaterials.add(material);
    return material;
  }

  /** Attach a continuous limb to an existing elbow/knee pivot with a broad deformation falloff. */
  registerSoftJoint(mesh: Mesh, joint: Group, pivot: number, width: number): void {
    const source = mesh.material as CelMaterial;
    const material = this.deriveMaterial(source);
    mesh.material = material;
    material.uniforms.uBendPivot.value = pivot;
    material.uniforms.uBendWidth.value = width;
    const depth = createCharacterDepthMaterial(material);
    mesh.customDepthMaterial = depth;
    this.ownedMaterials.add(depth);
    mesh.userData.noBatch = true;
    mesh.userData.continuousJoint = true;
    const hull = mesh.children.find((node) => node.name === 'ink-hull') as Mesh | undefined;
    const ink = hull?.material instanceof OutlineMaterial ? hull.material : null;
    if (ink) {
      ink.uniforms.uBendPivot.value = pivot;
      ink.uniforms.uBendWidth.value = width;
    }
    this.softJoints.push({ joint, material, ink });
  }

  registerExpressionMesh(mesh: Mesh, center: Vector3, role: 'eye' | 'lid' | 'brow' | 'mouth'): void {
    const source = mesh.geometry.getAttribute('position');
    const express = new Float32Array(source.count * 3);
    const blink = new Float32Array(source.count * 3);
    const point = new Vector3();
    for (let i = 0; i < source.count; i += 1) {
      point.fromBufferAttribute(source, i);
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      const dz = point.z - center.z;
      let ex = point.x + dx * 0.07;
      let ey = point.y + dy * 0.10;
      let ez = point.z + dz * 0.04;
      let bx = point.x;
      let by = point.y;
      let bz = point.z;
      if (role === 'brow') { ey += 0.028 + dx * 0.08; by -= 0.012; }
      else if (role === 'lid') { ey += 0.008; by = center.y + dy * 0.08; }
      else if (role === 'eye') { bx = center.x + dx * 1.02; by = center.y + dy * 0.09; bz = center.z + dz * 0.35; }
      else if (role === 'mouth') { ex = point.x + dx * 0.10; ey = point.y + dy * 0.16; ez += 0.006; }
      express.set([ex, ey, ez], i * 3);
      blink.set([bx, by, bz], i * 3);
    }
    const expressAttribute = new Float32BufferAttribute(express, 3); expressAttribute.name = 'Express';
    const blinkAttribute = new Float32BufferAttribute(blink, 3); blinkAttribute.name = 'Blink';
    mesh.geometry.morphAttributes.position = [expressAttribute, blinkAttribute];
    mesh.geometry.morphTargetsRelative = false;
    mesh.userData.expressMorphIndex = 0;
    mesh.userData.blinkMorphIndex = 1;
    mesh.userData.noBatch = true;
    mesh.updateMorphTargets();
    this.expressionMeshes.push(mesh);
  }

  segment(parent: Object3D, from: Vector3, to: Vector3, radius: number, material: Material, outline = true): Mesh {
    const direction = to.clone().sub(from);
    const mesh = this.part(new CylinderGeometry(radius * 0.72, radius, direction.length(), 6), material, parent, { outline });
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    return mesh;
  }

  setOutlines(enabled: boolean): void {
    this.outlines.forEach((outline) => { outline.visible = enabled; });
  }

  /** World-space weapon trail emitter; external rigs may override with SOCKET_Trail. */
  getTrailOrigin(target: Vector3): Vector3 {
    return this.weapon.getWorldPosition(target);
  }

  setFlash(value: number): void {
    this.materials.forEach((material) => material.setFlash(value));
  }

  setDemon(active: boolean): void {
    this.demonGroup.visible = active;
    this.materials.forEach((material) => material.setDemon(active ? 1 : 0));
    this.demonOverlays.forEach((overlay) => { overlay.visible = active; });
    if (this.antlers) { const base = this.antlers.userData.baseScale ?? 0.7; this.antlers.scale.setScalar(base * (active ? 2.5 : 1)); }
    if (this.normalWings) {
      const base = this.normalWings.userData.baseScale ?? 1;
      const demonScale = this.normalWings.userData.demonScale as [number, number, number] | undefined;
      if (demonScale) this.normalWings.scale.set(base * (active ? demonScale[0] : 1), base * (active ? demonScale[1] : 1), base * (active ? demonScale[2] : 1));
      else this.normalWings.scale.setScalar(base * (active ? 1.65 : 1));
    }
  }

  protected updateExpressions(time: number, dt: number, state: RigAnimationState): void {
    const smoothing = 1 - Math.exp(-dt * 20);
    const actionPose = !['idle', 'run', 'sprint', 'jump', 'fall'].includes(state.action);
    const effortTarget = state.action === 'ultimate' || state.action === 'hurt' ? 1
      : actionPose ? Math.exp(-Math.pow((state.progress - 0.44) / 0.24, 2)) * 0.88 : state.demon ? 0.32 : 0;
    const blinkClock = (time * 0.41 + this.height * 0.137) % 1;
    const blinkTarget = actionPose && state.action !== 'idle' ? 0 : blinkClock > 0.965 ? Math.sin((blinkClock - 0.965) / 0.035 * Math.PI) : 0;
    for (const mesh of this.expressionMeshes) {
      if (!mesh.morphTargetInfluences) continue;
      const expressIndex = (mesh.userData.expressMorphIndex as number | undefined) ?? 0;
      const blinkIndex = (mesh.userData.blinkMorphIndex as number | undefined) ?? 1;
      if (mesh.morphTargetInfluences[expressIndex] !== undefined) mesh.morphTargetInfluences[expressIndex] += (effortTarget - mesh.morphTargetInfluences[expressIndex]) * smoothing;
      if (mesh.morphTargetInfluences[blinkIndex] !== undefined) mesh.morphTargetInfluences[blinkIndex] += (blinkTarget - mesh.morphTargetInfluences[blinkIndex]) * Math.min(1, smoothing * 1.8);
    }
  }

  animate(time: number, dt: number, state: RigAnimationState): void {
    animateCharacterRig(this, state, time, dt);
    for (const binding of this.softJoints) {
      const { x, y, z } = binding.joint.rotation;
      binding.material.uniforms.uBendRotation.value.set(x, y, z);
      binding.ink?.uniforms.uBendRotation.value.set(x, y, z);
    }
    this.updateExpressions(time, dt, state);
    const smoothing = 1 - Math.exp(-dt * 20);
    const moving = state.grounded ? state.move : 0;
    for (const entry of this.scrollingTextures) entry.texture.offset.y = (time * entry.speed) % 1;
    for (const binding of this.swayBindings) {
      const gust = state.traversal ? 1.9 : 1;
      binding.node.rotation[binding.axis] = binding.base + Math.sin(time * (2.4 + moving * 5) * gust + binding.phase) * binding.amount * (0.35 + moving * 0.65) * gust;
    }
    if (this.normalWings) {
      const flap = Math.sin(time * (state.traversal ? 13 : 2.6)) * (state.traversal ? 0.22 : 0.045 + moving * 0.06);
      this.normalWings.rotation.x += (flap - this.normalWings.rotation.x) * smoothing;
    }
    const altitude = Math.max(0, this.root.position.y);
    this.contactShadow.position.y = (-altitude + 0.025) / Math.max(0.01, this.root.scale.y);
    const shadowScale = 1 / (1 + altitude * 0.32);
    this.contactShadow.scale.setScalar(shadowScale);
    this.contactMaterial.opacity = 0.34 * Math.max(0.12, 1 - altitude * 0.24);
    this.footContact.visible = this.footAnchors.length >= 2;
    if (this.footContact.visible) {
      const groundY = (-altitude + 0.018) / Math.max(0.01, this.root.scale.y);
      const spread = 1 / (1 + altitude * 0.42);
      for (let foot = 0; foot < 2; foot += 1) {
        this.footAnchors[foot].getWorldPosition(this.footWorld);
        this.root.worldToLocal(this.footWorld);
        const x = this.footWorld.x; const z = this.footWorld.z;
        const w = 0.165 * spread; const l = 0.255 * spread;
        this.footContactPositions.array.set([
          x - w, groundY, z - l, x - w, groundY, z + l, x + w, groundY, z + l, x + w, groundY, z - l,
        ], foot * 12);
      }
      this.footContactPositions.needsUpdate = true;
      this.footContactMaterial.opacity = 0.84 * Math.max(0.08, 1 - altitude * 0.36);
    }
    if (state.demon) {
      this.demonGroup.children.forEach((child) => {
        if (child.userData.spin) child.rotation.z = time * child.userData.spin;
        if (child.userData.float) {
          const floaters = this.demonGroup.children.filter((entry) => entry.userData.float);
          const slot = floaters.indexOf(child); const count = Math.max(1, floaters.length - 1);
          const angle = Math.PI + slot / count * Math.PI + Math.sin(time * 0.65 + slot * 0.7) * 0.18;
          const radius = (child.userData.orbitRadius as number | undefined) ?? 1.18;
          child.position.x = Math.cos(angle) * radius;
          child.position.z = Math.sin(angle) * 0.62 - 0.28;
          child.position.y = child.userData.baseY + Math.sin(time * 2.4 + slot) * 0.09;
        }
      });
    }
  }

  /** Bake same-pivot decorative pieces into batches; articulated groups stay independent. */
  batchStaticMeshes(): void {
    const groups: Group[] = [];
    this.root.traverse((object) => { if (object instanceof Group && !object.userData.float) groups.push(object); });
    for (const parent of groups) {
      const buckets = new Map<string, Mesh[]>();
      for (const child of [...parent.children]) {
        if (!(child instanceof Mesh) || !child.userData.ownedByRig || child.userData.noBatch || child.userData.float || child.userData.spin) continue;
        if (Array.isArray(child.material) || child.material.transparent || child.children.some((node) => node.name !== 'ink-hull')) continue;
        const hull = child.children.find((node) => node.name === 'ink-hull') as Mesh | undefined;
        const thickness = hull ? (hull.material as OutlineMaterial).uniforms.uThickness.value as number : 0;
        const key = `${child.material.uuid}|${thickness}|${child.renderOrder}`;
        const bucket = buckets.get(key) ?? []; bucket.push(child); buckets.set(key, bucket);
      }
      for (const meshes of buckets.values()) {
        if (meshes.length < 2) continue;
        const baseParts: BufferGeometry[] = []; const inkParts: BufferGeometry[] = [];
        let thickness = 0;
        const retainIndices = meshes.every((mesh) => Boolean(mesh.geometry.index));
        for (const mesh of meshes) {
          mesh.updateMatrix();
          const transformed = retainIndices ? mesh.geometry.clone() : (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone());
          transformed.applyMatrix4(mesh.matrix);
          // Preserve baked sculpt/root occlusion; dense lofts retain indices to avoid 3x vertex expansion.
          for (const attribute of Object.keys(transformed.attributes)) if (!['position', 'normal', 'uv', 'aCavity'].includes(attribute)) transformed.deleteAttribute(attribute);
          baseParts.push(transformed);
          const hull = mesh.children.find((node) => node.name === 'ink-hull') as Mesh | undefined;
          if (hull) {
            thickness = (hull.material as OutlineMaterial).uniforms.uThickness.value as number;
            inkParts.push(transformed.clone());
          }
        }
        const geometry = mergeGeometries(baseParts, false);
        const inkGeometry = inkParts.length ? mergeGeometries(inkParts, false) : null;
        baseParts.forEach((part) => part.dispose()); inkParts.forEach((part) => part.dispose());
        if (!geometry || (inkParts.length > 0 && !inkGeometry)) { geometry?.dispose(); inkGeometry?.dispose(); continue; }
        const merged = new Mesh(geometry, meshes[0].material);
        merged.userData.ownedByRig = true; merged.renderOrder = meshes[0].renderOrder;
        this.ownedGeometries.add(geometry);
        for (const mesh of meshes) {
          const hull = mesh.children.find((node) => node.name === 'ink-hull') as Mesh | undefined;
          if (hull) {
            const index = this.outlines.indexOf(hull); if (index >= 0) this.outlines.splice(index, 1);
            this.ownedMaterials.delete(hull.material as Material); (hull.material as Material).dispose();
          }
          mesh.removeFromParent();
        }
        if (inkGeometry) {
          const ink = new OutlineMaterial(thickness); this.ownedMaterials.add(ink);
          const hull = new Mesh(inkGeometry, ink); hull.name = 'ink-hull'; hull.renderOrder = -1;
          merged.add(hull); this.outlines.push(hull); this.ownedGeometries.add(inkGeometry);
        }
        parent.add(merged);
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedMaterials.forEach((material) => material.dispose());
    this.ownedTextures.forEach((texture) => texture.dispose());
  }
}

function heartGeometry(size = 1): ShapeGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.42 * size);
  shape.bezierCurveTo(-0.12 * size, -0.26 * size, -0.55 * size, 0.04 * size, -0.42 * size, 0.34 * size);
  shape.bezierCurveTo(-0.3 * size, 0.58 * size, -0.02 * size, 0.5 * size, 0, 0.28 * size);
  shape.bezierCurveTo(0.02 * size, 0.5 * size, 0.3 * size, 0.58 * size, 0.42 * size, 0.34 * size);
  shape.bezierCurveTo(0.55 * size, 0.04 * size, 0.12 * size, -0.26 * size, 0, -0.42 * size);
  return new ShapeGeometry(shape, 8);
}

function wingGeometry(kind: 'bat' | 'feathered' | 'moth', side: number): ShapeGeometry {
  const s = side;
  const shape = new Shape();
  shape.moveTo(0, 0);
  if (kind === 'moth') {
    shape.bezierCurveTo(0.4 * s, 0.8, 1.4 * s, 1.25, 1.45 * s, 0.45);
    shape.bezierCurveTo(1.5 * s, -0.1, 0.75 * s, -0.45, 0.1 * s, -0.3);
  } else if (kind === 'feathered') {
    shape.lineTo(0.55 * s, 0.85);
    shape.lineTo(0.72 * s, 0.45);
    shape.lineTo(1.05 * s, 0.68);
    shape.lineTo(1.03 * s, 0.22);
    shape.lineTo(1.42 * s, 0.32);
    shape.lineTo(1.12 * s, -0.42);
    shape.lineTo(0.35 * s, -0.2);
  } else {
    shape.lineTo(0.58 * s, 1.0);
    shape.lineTo(0.72 * s, 0.32);
    shape.lineTo(1.35 * s, 0.62);
    shape.lineTo(1.08 * s, 0.02);
    shape.lineTo(1.42 * s, -0.22);
    shape.lineTo(0.72 * s, -0.34);
  }
  shape.lineTo(0, 0);
  return new ShapeGeometry(shape, 6);
}

function facialAnchor(
  radius: number,
  id: CharacterDefinition['id'],
  scale: [number, number, number],
  px: number,
  py: number,
  offset: number,
): { point: Vector3; normal: Vector3 } {
  const phi = Math.PI / 2 - 1.18 + px / 512 * 2.36;
  const theta = 0.62 + py / 512 * 1.98;
  const sphereNormal = new Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
  const point = sphereNormal.clone().multiplyScalar(radius);
  sculptHeadPoint(point, radius, id, true);
  point.addScaledVector(sphereNormal, offset);
  point.set(point.x * scale[0], point.y * scale[1], point.z * scale[2]);
  const normal = new Vector3(sphereNormal.x / scale[0], sphereNormal.y / scale[1], sphereNormal.z / scale[2]).normalize();
  return { point, normal };
}

function addFace(
  rig: CharacterRig,
  definition: CharacterDefinition,
  headRadius: number,
  headScale: [number, number, number],
  custom?: CustomCharacterConfig,
): void {
  addIllustratedFace(rig, definition, headRadius, headScale, custom);
  const { id } = definition;
  if (id === 'alastor') {
    const anchor = facialAnchor(headRadius, id, headScale, 346, 204, 0.056);
    const gold = rig.material('#35101f', '#b33a50', undefined, 0, 'metal');
    const monocle = rig.part(new TorusGeometry(0.071, 0.0065, 12, 56), gold, rig.headPivot, { outline: false });
    monocle.position.copy(anchor.point);
    monocle.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), anchor.normal);
    monocle.scale.set(1, 1.10, 1);
    const ringX = new Vector3(1, 0, 0).applyQuaternion(monocle.quaternion);
    const ringY = new Vector3(0, 1, 0).applyQuaternion(monocle.quaternion);
    const chainStart = anchor.point.clone().addScaledVector(ringX, 0.071 * 0.72).addScaledVector(ringY, -0.071 * 0.76);
    const chain = new CatmullRomCurve3([
      chainStart,
      facialAnchor(headRadius, id, headScale, 397, 264, 0.040).point,
      facialAnchor(headRadius, id, headScale, 427, 307, 0.022).point,
      facialAnchor(headRadius, id, headScale, 442, 342, -0.012).point,
    ]);
    const linkGeometry = new TorusGeometry(0.0075, 0.0018, 6, 12);
    const basis = new Matrix4(); const sideAxis = new Vector3(); const linkNormal = new Vector3();
    for (let i = 0; i < 18; i += 1) {
      const t = i / 17;
      const tangent = chain.getTangentAt(t).normalize();
      sideAxis.crossVectors(tangent, anchor.normal).normalize();
      if (sideAxis.lengthSq() < 0.01) sideAxis.set(1, 0, 0);
      linkNormal.crossVectors(sideAxis, tangent).normalize();
      basis.makeBasis(sideAxis, tangent, linkNormal);
      const link = rig.part(linkGeometry.clone(), gold, rig.headPivot, { outline: false });
      link.position.copy(chain.getPointAt(t));
      link.quaternion.setFromRotationMatrix(basis);
      if (i % 2) link.rotateY(Math.PI / 2);
      link.scale.set(0.72, 1.18, 1);
      link.castShadow = false;
    }
    linkGeometry.dispose();
  }
  if (id === 'valentino') {
    const glass = rig.glow('#ee466e', 1.15, 0.58);
    const rim = rig.material('#e6ad5c', '#ffd6a0', undefined, 0, 'metal');
    for (const eyeX of [166, 346]) {
      const anchor = facialAnchor(headRadius, id, headScale, eyeX, 204, 0.058);
      const frame = rig.part(heartGeometry(0.34), rim, rig.headPivot, { outline: false });
      frame.position.copy(anchor.point); frame.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), anchor.normal);
      const lens = rig.part(heartGeometry(0.275), glass, rig.headPivot, { outline: false });
      lens.position.copy(anchor.point).addScaledVector(anchor.normal, 0.006); lens.quaternion.copy(frame.quaternion);
    }
    const left = facialAnchor(headRadius, id, headScale, 232, 202, 0.064).point;
    const right = facialAnchor(headRadius, id, headScale, 280, 202, 0.064).point;
    const middle = left.clone().add(right).multiplyScalar(0.5).add(new Vector3(0, 0.008, 0.008));
    rig.part(new TubeGeometry(new CatmullRomCurve3([left, middle, right]), 12, 0.009, 10, false), rim, rig.headPivot, { outline: false });
  }
}

function addAntlers(rig: CharacterRig, parent: Group, material: Material, y: number, scale = 1): Group {
  const antlers = new Group();
  antlers.position.y = y;
  antlers.scale.setScalar(scale);
  antlers.userData.baseScale = scale;
  parent.add(antlers);
  for (const side of [-1, 1]) {
    const p0 = new Vector3(side * 0.2, 0, 0);
    const p1 = new Vector3(side * 0.33, 0.42, -0.02);
    const p2 = new Vector3(side * 0.48, 0.73, -0.06);
    rig.segment(antlers, p0, p1, 0.052, material);
    rig.segment(antlers, p1, p2, 0.04, material);
    rig.segment(antlers, p1, new Vector3(side * 0.62, 0.48, -0.03), 0.033, material);
    rig.segment(antlers, p2, new Vector3(side * 0.42, 0.94, -0.04), 0.026, material);
    rig.segment(antlers, new Vector3(side * 0.41, 0.6, -0.04), new Vector3(side * 0.68, 0.76, -0.03), 0.025, material);
  }
  return antlers;
}

function addWings(rig: CharacterRig, parent: Group, kind: 'bat' | 'feathered' | 'moth', color: string, y: number, scale = 1, glow = false, detailed = true): Group {
  const wings = new Group();
  wings.position.set(0, y, -0.24);
  wings.scale.setScalar(scale);
  wings.userData.baseScale = scale;
  parent.add(wings);
  const material = glow ? rig.glow(color, 1.35, 0.68) : rig.material(color, '#ff809c');
  const detailMaterial = glow ? rig.glow('#fff0cf', 1.15, 0.52) : rig.material(new Color(color).multiplyScalar(0.62).getStyle(), color);
  for (const side of [-1, 1]) {
    const wing = new Group();
    wing.rotation.set(0.08, side * -0.18, side * 0.1);
    wings.add(wing);
    rig.part(wingGeometry(kind, side), material, wing, { outline: !glow, ink: 1.8 });
    if (!detailed) continue;
    if (kind === 'moth') {
      rig.part(wingGeometry('moth', side), detailMaterial, wing, { position: [side * 0.1, -0.28, -0.015], scale: [0.66, 0.58, 1], outline: !glow, ink: 1.3 });
      rig.part(new TorusGeometry(0.18, 0.035, 6, 24), detailMaterial, wing, { position: [side * 0.83, 0.38, 0.025], scale: [1, 1.25, 1], outline: false });
      rig.part(new SphereGeometry(0.09, 10, 8), glow ? material : rig.glow('#ffbadf', 0.8), wing, { position: [side * 0.83, 0.38, 0.03], scale: [1, 1.3, 0.15], outline: false });
    } else if (kind === 'feathered') {
      for (let i = 0; i < 5; i += 1) {
        rig.part(createCleanCapsuleGeometry(0.065, 0.55 + i * 0.045, 3, 6), detailMaterial, wing, {
          position: [side * (0.33 + i * 0.19), 0.12 + Math.sin(i * 0.7) * 0.16, 0.022],
          rotation: [0, 0, side * (-0.28 - i * 0.1)], scale: [1, 1, 0.22], outline: false,
        });
      }
    } else {
      for (const [tx, ty] of [[0.58, 0.92], [1.28, 0.56], [1.32, -0.18]]) {
        rig.segment(wing, new Vector3(0.06, 0, 0.018), new Vector3(side * tx, ty, 0.018), 0.018, detailMaterial, false);
      }
    }
  }
  return wings;
}

function addTail(rig: CharacterRig, parent: Group, color: string, serpent = false): void {
  const tail = new Group();
  parent.add(tail);
  rig.tail = tail;
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0.15, -0.18),
    new Vector3(0.18, -0.05, -0.6),
    new Vector3(serpent ? 0.8 : 0.5, -0.35, -0.9),
    new Vector3(serpent ? 1.1 : 0.72, serpent ? -0.5 : 0.05, -1.2),
  ]);
  const material = rig.material(color);
  rig.part(new TubeGeometry(curve, 16, serpent ? 0.12 : 0.045, 7, false), material, tail, { ink: 1.6 });
  if (!serpent) {
    rig.part(heartGeometry(0.28), material, tail, {
      position: [0.72, 0.05, -1.2], rotation: [0, 0, -0.5], ink: 1.5,
    });
  }
}

function addHat(rig: CharacterRig, color: string, bandColor: string, y: number, wide = false): Group {
  const hat = new Group();
  hat.position.set(0, y, -0.02);
  hat.rotation.z = -0.08;
  rig.headPivot.add(hat);
  const felt = rig.material(color, '#cc718a');
  rig.part(new CylinderGeometry(wide ? 0.73 : 0.5, wide ? 0.76 : 0.52, 0.055, 20), felt, hat, { ink: 1.8 });
  rig.part(new CylinderGeometry(wide ? 0.34 : 0.34, wide ? 0.42 : 0.39, wide ? 0.26 : 0.57, 14), felt, hat, {
    position: [0, wide ? 0.15 : 0.3, 0], ink: 1.8,
  });
  rig.part(new CylinderGeometry(wide ? 0.425 : 0.395, wide ? 0.43 : 0.4, 0.09, 14), rig.material(bandColor), hat, {
    position: [0, wide ? 0.07 : 0.1, 0], outline: false,
  });
  return hat;
}

function darkEyeMaterial(rig: CharacterRig): CelMaterial {
  return rig.material('#120d18', '#4b263e');
}

function addWeapon(rig: CharacterRig, id: CharacterDefinition['id'], colors: CharacterDefinition['colors']): void {
  rig.weapon.position.set(0, -rig.armLength * 0.52 + 0.07, 0.13);
  rig.rightElbow.add(rig.weapon);
  const metal = rig.material('#2a1b28', '#ff9aaf', undefined, 0, 'metal');
  const gold = rig.material('#d8aa5d', '#ffe4a1', '#7a4210', 0.1, 'metal');
  const glow = rig.glow(colors.glow, id === 'vox' || id === 'charlie' ? 0.88 : 1.4);
  if (id === 'alastor') {
    rig.part(new CylinderGeometry(0.026, 0.032, 1.75, 8), metal, rig.weapon, { position: [0, -0.48, 0], ink: 1.5 });
    const radioCore = rig.material('#183426', '#7dff9b', '#63ff83', 0.65, 'metal');
    rig.part(createCleanCapsuleGeometry(0.108, 0.17, 6, 12), radioCore, rig.weapon, { position: [0, 0.47, 0], ink: 1.4 });
    for (let y = 0.355; y < 0.60; y += 0.04) {
      rig.part(new TorusGeometry(0.109, 0.009, 5, 16), metal, rig.weapon, { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    }
    rig.part(new TorusGeometry(0.165, 0.009, 5, 24), rig.glow('#7dff8a', 1.05), rig.weapon, { position: [0, 0.47, 0], rotation: [0.35, 0, 0], outline: false });
  } else if (id === 'charlie') {
    rig.part(new CylinderGeometry(0.025, 0.03, 1.8, 8), gold, rig.weapon, { position: [0, -0.45, 0], ink: 1.4 });
    for (const x of [-0.14, 0, 0.14]) {
      rig.part(new ConeGeometry(0.048, x === 0 ? 0.38 : 0.29, 6), glow, rig.weapon, { position: [x, x === 0 ? 0.58 : 0.52, 0], outline: false });
    }
    rig.part(new BoxGeometry(0.32, 0.045, 0.045), gold, rig.weapon, { position: [0, 0.38, 0], outline: false });
  } else if (id === 'lucifer') {
    rig.part(new CylinderGeometry(0.027, 0.032, 1.65, 8), rig.material('#f4eee0', '#ffd76a'), rig.weapon, { position: [0, -0.48, 0], ink: 1.5 });
    rig.part(new SphereGeometry(0.14, 12, 8), rig.material('#c72f3f', '#ffd76a'), rig.weapon, { position: [0, 0.4, 0], ink: 1.5 });
    rig.part(new TorusGeometry(0.11, 0.022, 5, 12, Math.PI * 1.4), gold, rig.weapon, { position: [0.04, 0.52, 0], rotation: [0, 0, 0.5], outline: false });
  } else if (id === 'vaggie') {
    rig.part(new CylinderGeometry(0.025, 0.028, 2.05, 8), metal, rig.weapon, { position: [0, -0.38, 0], ink: 1.4 });
    rig.part(new ConeGeometry(0.09, 0.42, 4), rig.glow('#fff0d5', 1.55), rig.weapon, { position: [0, 0.82, 0], outline: false });
  } else if (id === 'rosie') {
    rig.part(new CylinderGeometry(0.022, 0.025, 1.65, 8), gold, rig.weapon, { position: [0, -0.42, 0], outline: false });
    const parasolCloth = rig.material(colors.primary, colors.glow);
    const foldedCanopy = createLoftGeometry([
      [0, 0.012, 0.012], [0.10, 0.062, 0.062], [0.74, 0.108, 0.108], [1, 0.072, 0.072],
    ], 0.88, {
      ascending: true, rows: 28, radial: 32, label: 'folded-pleated-parasol-canopy',
      wave: (_t, angle) => Math.cos(angle * 8) * 0.075,
      cavity: (_t, angle) => Math.pow(0.5 - 0.5 * Math.cos(angle * 8), 2) * 0.22,
    });
    rig.part(foldedCanopy, parasolCloth, rig.weapon, { position: [0, -0.40, 0], ink: 1.1 });
    rig.part(new TorusGeometry(0.072, 0.012, 6, 20), darkEyeMaterial(rig), rig.weapon, { position: [0, 0.22, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    rig.part(new TorusGeometry(0.075, 0.018, 7, 22, Math.PI * 1.25), gold, rig.weapon, { position: [0.065, -1.24, 0], rotation: [0, 0, -0.35], outline: false });
    rig.part(new ConeGeometry(0.035, 0.2, 6), glow, rig.weapon, { position: [0, -1.32, 0], rotation: [0, 0, Math.PI], outline: false });
  } else if (id === 'angel') {
    for (const arm of [rig.rightElbow, rig.leftElbow, ...rig.extraElbows.slice(0, 2)]) {
      const gun = new Group();
      gun.position.set(0, -rig.armLength * 0.48, 0.04);
      arm.add(gun);
      rig.wristProps.push(gun);
      rig.part(new BoxGeometry(0.12, 0.16, 0.42), metal, gun, { position: [0, 0, 0.16], ink: 1.3 });
      rig.part(new CylinderGeometry(0.035, 0.035, 0.32, 6), gold, gun, { position: [0, 0.015, 0.44], rotation: [Math.PI / 2, 0, 0], outline: false });
    }
  } else if (id === 'husk') {
    for (let i = -1; i <= 1; i += 1) {
      rig.part(new BoxGeometry(0.18, 0.27, 0.012), rig.material('#f2e6d2'), rig.weapon, {
        position: [i * 0.08, 0.05, 0], rotation: [0, 0, i * -0.25], outline: false,
      });
      rig.part(heartGeometry(0.08), rig.glow(i === 0 ? '#231520' : '#c73c49', 1), rig.weapon, {
        position: [i * 0.08, 0.05, 0.01], outline: false,
      });
    }
  } else if (id === 'pentious') {
    const cane = new Group(); cane.position.set(0, -rig.armLength * 0.48, 0.04); rig.leftElbow.add(cane);
    rig.part(new CylinderGeometry(0.022, 0.03, 1.45, 7), gold, cane, { position: [0, -0.42, 0], ink: 1.2 });
    rig.part(new SphereGeometry(0.12, 10, 7), rig.material(colors.accent, colors.glow), cane, { position: [0, 0.33, 0.02], scale: [1.25, 0.85, 0.55], ink: 1.2 });
    rig.part(new SphereGeometry(0.025, 6, 5), glow, cane, { position: [0, 0.35, 0.085], scale: [1.8, 0.55, 0.3], outline: false });
    rig.part(new CylinderGeometry(0.14, 0.19, 0.7, 10), metal, rig.weapon, { position: [0, 0, 0.22], rotation: [Math.PI / 2, 0, 0], ink: 1.5 });
    rig.part(new TorusGeometry(0.17, 0.035, 6, 12), glow, rig.weapon, { position: [0, 0, 0.58], outline: false });
  } else if (id === 'velvette') {
    rig.part(new BoxGeometry(0.2, 0.34, 0.045), metal, rig.weapon, { position: [0, 0.03, 0], ink: 1.2 });
    rig.part(new PlaneGeometry(0.16, 0.27), glow, rig.weapon, { position: [0, 0.03, 0.026], outline: false });
  } else if (id === 'valentino') {
    rig.part(new BoxGeometry(0.14, 0.2, 0.42), gold, rig.weapon, { position: [0, 0, 0.16], ink: 1.3 });
    rig.part(new CylinderGeometry(0.045, 0.045, 0.3, 8), glow, rig.weapon, { position: [0, 0.03, 0.46], rotation: [Math.PI / 2, 0, 0], outline: false });
  } else if (id === 'vox') {
    const curve = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.12, -0.2, 0.4), new Vector3(-0.08, -0.1, 0.95)]);
    rig.part(new TubeGeometry(curve, 14, 0.026, 8, false), rig.material('#07111b', '#193447'), rig.weapon, { outline: false });
    rig.part(new IcosahedronGeometry(0.055, 1), glow, rig.weapon, { position: [-0.08, -0.1, 0.95], outline: false });
  } else {
    rig.part(new CylinderGeometry(0.035, 0.045, 1.6, 8), metal, rig.weapon, { position: [0, -0.4, 0], ink: 1.4 });
    rig.part(new IcosahedronGeometry(0.16, 0), glow, rig.weapon, { position: [0, 0.46, 0], outline: false });
  }
}

export type CharacterRigResolver = (
  definition: CharacterDefinition,
  custom?: CustomCharacterConfig,
) => CharacterRig | null;

let externalRigResolver: CharacterRigResolver | null = null;

/**
 * Install a preloaded GLB/FBX resolver before constructing Game. Return null to
 * fall back to the zero-dependency procedural rig for any character or module.
 */
export function setCharacterRigResolver(resolver: CharacterRigResolver | null): void {
  externalRigResolver = resolver;
}

export function createCharacterRig(definition: CharacterDefinition, custom?: CustomCharacterConfig): CharacterRig {
  return externalRigResolver?.(definition, custom) ?? createProceduralCharacterRig(definition, custom);
}

function slenderShoulder(id: CharacterDefinition['id']): boolean {
  return ['alastor', 'zestial', 'vox', 'carmilla'].includes(id);
}

function createProceduralCharacterRig(definition: CharacterDefinition, custom?: CustomCharacterConfig): CharacterRig {
  const { id, colors } = definition;
  const towering = id === 'zestial';
  const tall = ['alastor', 'angel', 'valentino', 'pentious', 'vox', 'carmilla', 'rosie'].includes(id);
  const petite = id === 'velvette';
  const legLength = towering ? 1.62 : id === 'rosie' ? 1.56 : id === 'alastor' ? 1.62 : id === 'vox' ? 1.52 : id === 'carmilla' ? 1.5 : id === 'charlie' ? 1.48 : tall ? 1.43 : petite ? 1.08 : 1.22;
  const torsoHeight = towering ? 1.32 : id === 'rosie' ? 1.20 : id === 'charlie' ? 0.94 : id === 'alastor' || id === 'vox' ? 1.08 : tall ? 1.2 : petite ? 1 : 1.08;
  const hipsY = legLength + 0.18;
  const headY = torsoHeight + (id === 'carmilla' ? 0.71 : towering ? 0.68 : id === 'charlie' ? 0.50 : id === 'alastor' ? 0.49 : id === 'rosie' ? 0.56 : 0.61);
  const rig = new CharacterRig(hipsY + headY + 0.44);
  rig.characterId = id;
  rig.legLength = legLength;
  rig.hips.position.y = hipsY;
  rig.hips.userData.baseY = hipsY;

  const primary = rig.material(colors.primary, colors.glow);
  applyFabricPattern(rig, primary, id);
  const secondary = rig.material(colors.secondary, '#bd5a83');
  applyPaintedGradient(rig, secondary, 'fabric');
  const skin = rig.material(colors.skin, '#ffc2c5', undefined, 0, 'skin');
  applyPaintedGradient(rig, skin, 'skin');
  const headSkin = rig.deriveMaterial(skin); headSkin.vertexColors = true;
  const hair = rig.material(colors.hair, colors.glow, undefined, 0, 'hair');
  applyPaintedGradient(rig, hair, 'hair');
  const accent = rig.material(colors.accent, colors.glow, colors.glow, id === 'vox' ? 0.18 : 0.025, id === 'lucifer' ? 'metal' : 'fabric');

  const regionalMaterial = (bands: [number, number, string][], verticalStripes = false): CelMaterial => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 256;
    const context = canvas.getContext('2d')!;
    if (verticalStripes) {
      bands.forEach(([, , color], index) => { context.fillStyle = color; context.fillRect(index * 8, 0, 8, 256); });
    } else {
      for (let y = 0; y < 256; y += 1) {
        const t = 1 - y / 255; const band = bands.find(([start, end]) => t >= start && t <= end) ?? bands[bands.length - 1];
        context.fillStyle = band[2]; context.fillRect(0, y, 64, 1);
      }
    }
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
    texture.minFilter = texture.magFilter = LinearFilter; rig.ownedTextures.add(texture);
    // A unique fork is essential: cached white materials are shared by gloves, shoes and props.
    const material = rig.deriveMaterial(primary); material.uniforms.uBaseColor.value.set('#ffffff');
    material.uniforms.uBaseMap.value = texture; material.uniforms.uGradient.value = 0.18; return material;
  };
  const angelStripes = (): [number, number, string][] => Array.from({ length: 8 }, (_, band) => [band / 8, (band + 1) / 8 + 0.001, band % 2 ? '#f1e8e6' : '#dfa0b7']);
  const valentinoMesh = (): CelMaterial => {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 256;
    const context = canvas.getContext('2d')!; context.fillStyle = '#bda4c6'; context.fillRect(0, 0, 128, 256);
    context.strokeStyle = 'rgba(53, 24, 61, 0.62)'; context.lineWidth = 2.2;
    for (let offset = -256; offset < 384; offset += 24) {
      context.beginPath(); context.moveTo(offset, 0); context.lineTo(offset + 256, 256); context.stroke();
      context.beginPath(); context.moveTo(offset + 256, 0); context.lineTo(offset, 256); context.stroke();
    }
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; rig.ownedTextures.add(texture);
    const material = rig.deriveMaterial(skin); material.uniforms.uBaseColor.value.set('#ffffff'); material.uniforms.uBaseMap.value = texture;
    material.uniforms.uGradient.value = 0.22; return material;
  };
  const torsoMaterial = id === 'vaggie' ? regionalMaterial([[0, 0.14, colors.secondary], [0.14, 0.48, colors.skin], [0.48, 1, colors.primary]])
    : id === 'velvette' ? regionalMaterial([[0, 0.14, '#1c2438'], [0.14, 0.50, colors.skin], [0.50, 1, '#11141f']])
      : id === 'angel' ? regionalMaterial(angelStripes()) : id === 'valentino' ? valentinoMesh() : primary;
  // Continuous tailored torso and overlapping curved garment layers.
  rig.part(createTorsoGeometry(torsoHeight, id), torsoMaterial, rig.torsoPivot, { ink: 1.65 });
  const suited = !['carmilla', 'zestial', 'angel', 'vaggie', 'rosie', 'velvette', 'valentino'].includes(id) || Boolean(custom);
  const shirt = rig.material('#f4eadb', '#ffd4c7');
  if (suited) {
    const lapelSource = id === 'vox' ? rig.material('#8bd8df', colors.glow) : id === 'alastor' ? rig.material('#a92b40', colors.glow) : secondary;
    const satinLapel = rig.deriveMaterial(lapelSource);
    satinLapel.uniforms.uRoughness.value = 0.44;
    satinLapel.uniforms.uSpecular.value = 0.30;
    satinLapel.uniforms.uSheen.value = 0.28;
    const frontMaterial = id === 'vox' ? rig.material('#b82347', colors.glow) : id === 'alastor' ? rig.material('#8f2035', colors.glow) : shirt;
    const opening = id === 'charlie' ? 0.125 : id === 'vox' ? 0.180 : id === 'alastor' ? 0.095 : 0.105;
    rig.part(createTailoredPanelGeometry([
      [-opening, torsoHeight * 0.985], [opening, torsoHeight * 0.985], [opening * 1.05, torsoHeight * 0.30],
      [0, torsoHeight * 0.17], [-opening * 1.05, torsoHeight * 0.30],
    ], torsoHeight, id, 0.026, 0.007), frontMaterial, rig.torsoPivot, { outline: false });
    const trim = id === 'alastor' ? rig.material('#f2dfcf', '#ffd6ca') : rig.material('#d72c55', colors.glow);
    for (const side of [-1, 1]) {
      const lapelPoints: [number, number][] = id === 'vox' ? [
        [side * 0.155, torsoHeight * 0.90], [side * 0.310, torsoHeight * 0.86],
        [side * 0.235, torsoHeight * 0.78], [side * 0.280, torsoHeight * 0.735],
        [side * 0.165, torsoHeight * 0.45], [side * 0.135, torsoHeight * 0.62],
      ] : id === 'charlie' ? [
        [side * 0.115, torsoHeight * 0.90], [side * 0.270, torsoHeight * 0.86],
        [side * 0.190, torsoHeight * 0.77], [side * 0.245, torsoHeight * 0.735],
        [side * 0.125, torsoHeight * 0.43], [side * 0.100, torsoHeight * 0.62],
      ] : [
        [side * 0.065, torsoHeight * 0.89], [side * 0.265, torsoHeight * 0.86],
        [side * 0.175, torsoHeight * 0.77], [side * 0.245, torsoHeight * 0.735],
        [side * 0.065, torsoHeight * 0.45], [side * 0.025, torsoHeight * 0.62],
      ];
      rig.part(createTailoredPanelGeometry(lapelPoints, torsoHeight, id, 0.036, 0.009, 0.024), id === 'lucifer' ? accent : satinLapel, rig.torsoPivot, { outline: false });
      if (id === 'alastor' || id === 'vox') {
        const edge = lapelPoints.slice(0, 5).map(([x, y]) => new Vector3(x, y, tailoredFrontZ(torsoHeight, id, x, y) + 0.056));
        for (let index = 0; index < edge.length - 1; index += 1) rig.segment(rig.torsoPivot, edge[index], edge[index + 1], 0.009, trim, false);
      }
      if (custom?.suit === 'showman') rig.part(createShoulderPadGeometry(side), primary, rig.torsoPivot, {
        position: [side * 0.235, torsoHeight * 0.885, -0.015], rotation: [-0.18, 0, side * -0.06], ink: 1.0,
      });
    }
  }

  if (id === 'rosie') {
    rig.legStyle = 'gown';
    rig.part(createSkirtGeometry(hipsY + 0.02, 0.36, 0.58, 14, { style: 'mermaid', hemWave: 0.016 }), primary, rig.hips, {
      position: [0, 0.12, 0], ink: 1.55,
    });
  } else if (custom?.suit === 'victorian') {
    rig.part(createSkirtGeometry(legLength * 0.72, 0.28, 0.47, 12, { style: 'bell', hemWave: 0.015 }), primary, rig.hips, {
      position: [0, 0.12, 0], ink: 1.5,
    });
  }
  if (custom?.suit === 'victorian' || id === 'alastor' || id === 'lucifer') {
    for (const side of [-1, 1]) {
      rig.part(createPanelGeometry([[-0.145, 0.38], [0.145, 0.38], [0.16, -0.36], [side * 0.055, -0.91], [-0.14, -0.48]], 0.055, 0.009), primary, rig.hips, {
        position: [side * 0.18, -0.12, -0.23], rotation: [-0.15, 0, side * 0.08], ink: 1.5,
      });
    }
  }

  // Limbs use pivots at the joint, allowing snappy procedural animation now and
  // direct replacement with AnimationMixer clips when a GLB/FBX rig is supplied.
  const legCloth = id === 'lucifer' ? primary : id === 'valentino' ? rig.material('#eee7e2', colors.glow) : id === 'carmilla' ? rig.material('#2a242d', '#b74b64')
    : id === 'velvette' ? regionalMaterial(Array.from({ length: 8 }, (_, i) => [0, 1, i % 2 ? '#9d294f' : '#1c2438'] as [number, number, string]), true)
      : id === 'vaggie' ? regionalMaterial([[0, 0.24, colors.skin], [0.24, 0.28, colors.accent], [0.28, 1, '#292532']])
        : ['charlie', 'zestial'].includes(id) ? primary : secondary;
  let shoeMaterial = ['velvette', 'vaggie', 'rosie', 'lucifer', 'valentino'].includes(id) ? rig.material('#17131e', colors.glow) : id === 'carmilla' ? rig.material('#f3eee7', colors.glow, '#fff0e8', 0.16)
    : ['charlie', 'alastor', 'vox'].includes(id) ? rig.material(id === 'vox' ? '#102b43' : '#170f19', colors.glow) : legCloth;
  if (id === 'charlie' || id === 'alastor' || id === 'vox') {
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = id === 'vox' ? '#56d9e5' : id === 'charlie' ? '#f4ede2' : '#dc4b68'; context.fillRect(0, 0, 8, 20);
    context.fillStyle = id === 'vox' ? '#102b43' : '#170f19'; context.fillRect(0, 20, 8, 44);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
    texture.minFilter = texture.magFilter = LinearFilter; rig.ownedTextures.add(texture);
    shoeMaterial = rig.material('#ffffff', colors.glow);
    shoeMaterial.uniforms.uBaseMap.value = texture;
  }
  const setupLeg = (leg: Group, knee: Group, side: number) => {
    const upper = legLength * 0.5;
    const lower = legLength - upper;
    leg.position.set(side * (id === 'zestial' ? 0.15 : 0.18), 0, 0);
    knee.position.set(0, -upper, 0);
    const trouserGeometry = createArticulatedLimbGeometry(id === 'carmilla' ? 'stocking' : 'trouser', legLength, id === 'zestial' ? 0.095 : id === 'velvette' ? 0.125 : 0.108, side);
    if (id === 'charlie' || id === 'alastor' || id === 'vox') {
      const positions = trouserGeometry.getAttribute('position');
      const taper = id === 'vox' ? 0.10 : 0.20;
      for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const t = Math.max(0, Math.min(1, -positions.getY(vertex) / legLength));
        const lower = Math.max(0, Math.min(1, (t - 0.42) / 0.58));
        const factor = 1 - lower * lower * (3 - 2 * lower) * taper;
        positions.setX(vertex, positions.getX(vertex) * factor);
        positions.setZ(vertex, positions.getZ(vertex) * factor);
      }
      positions.needsUpdate = true; trouserGeometry.computeVertexNormals();
    }
    const limb = rig.part(trouserGeometry, legCloth, leg, { ink: 1.25 });
    rig.registerSoftJoint(limb, knee, -upper, 0.18);
    rig.part(createShoeGeometry(id === 'zestial' ? 0.18 : 0.21, 0.14, id === 'carmilla' ? 0.53 : 0.47, id === 'carmilla'), shoeMaterial, knee, {
      position: [0, -lower - 0.10, 0.1], ink: 1.25,
    });
    const footAnchor = new Object3D(); footAnchor.position.set(0, -lower - 0.10, 0.15); knee.add(footAnchor); rig.footAnchors.push(footAnchor);
  };
  setupLeg(rig.leftLeg, rig.leftKnee, -1);
  setupLeg(rig.rightLeg, rig.rightKnee, 1);

  const armLength = towering ? 1.38 : id === 'alastor' ? 1.28 : id === 'vox' ? 1.22 : id === 'charlie' ? 1.14 : tall ? 1.18 : petite ? 0.98 : 1.06;
  rig.armLength = armLength;
  const setupArm = (arm: Group, elbow: Group, side: number, y: number, z = 0) => {
    const upper = armLength * 0.48;
    const upperTorso = y > torsoHeight * 0.70;
    const attachmentX = upperTorso ? (slenderShoulder(id) ? 0.39 : 0.41) : (slenderShoulder(id) ? 0.28 : 0.31);
    arm.position.set(side * attachmentX, y, z);
    elbow.position.set(0, -upper, 0);
    const furArm = id === 'angel' || id === 'husk';
    const limbRadius = furArm ? 0.088 : slenderShoulder(id) ? 0.086 : 0.098;
    const armMaterial = id === 'angel' ? regionalMaterial(angelStripes())
      : id === 'valentino' ? (upperTorso ? rig.material('#eee7e2', colors.glow) : rig.material('#39233d', colors.glow))
        : id === 'vaggie' ? regionalMaterial([[0, 0.24, colors.primary], [0.24, 0.38, colors.skin], [0.38, 1, '#211d29']])
      : id === 'velvette' ? regionalMaterial([[0, 0.24, colors.skin], ...Array.from({ length: 10 }, (_, band): [number, number, string] => {
        const start = 0.24 + band * 0.076; return [start, start + 0.077, band % 2 ? '#171522' : side > 0 ? '#eee5dc' : '#a92b50'];
      })]) : primary;
    const limb = rig.part(createArticulatedLimbGeometry(furArm ? 'fur' : 'sleeve', armLength, limbRadius, side), furArm && id !== 'angel' ? skin : armMaterial, arm, { ink: 1.05 });
    rig.registerSoftJoint(limb, elbow, -upper, 0.17);
  };
  setupArm(rig.leftArm, rig.leftElbow, -1, torsoHeight * 0.87);
  setupArm(rig.rightArm, rig.rightElbow, 1, torsoHeight * 0.87);
  if (id === 'angel' || id === 'zestial' || id === 'valentino' || custom?.archetype === 'arachnid') {
    for (const side of [-1, 1]) {
      const arm = new Group();
      const elbow = new Group();
      rig.torsoPivot.add(arm);
      setupArm(arm, elbow, side, torsoHeight * 0.56, -0.04);
      rig.extraArms.push(arm);
      rig.extraElbows.push(elbow);
    }
  }

  rig.headPivot.position.set(0, headY, 0);
  if (id === 'vox' || custom?.archetype === 'tv') {
    const casing = rig.material('#101824', colors.glow, undefined, 0, 'metal');
    rig.part(new RoundedBoxGeometry(0.9, 0.74, 0.58, 4, 0.055), casing, rig.headPivot, { ink: 2.0 });
    addScreenFace(rig, definition, custom);
    const broadcastHat = addHat(rig, '#101522', '#b9234b', 0.39);
    broadcastHat.scale.setScalar(0.43);
    broadcastHat.position.x = -0.035;
    broadcastHat.rotation.z = -0.13;
    const broadcastInk = rig.glow('#f02c62', 0.9);
    for (const radius of [0.11, 0.18]) rig.part(new TorusGeometry(radius, 0.018, 6, 24, Math.PI), broadcastInk, broadcastHat, {
      position: [0, 0.16, 0.405], outline: false,
    });
    rig.part(new SphereGeometry(0.028, 10, 8), broadcastInk, broadcastHat, { position: [0, 0.12, 0.41], outline: false });
    for (const side of [-1, 1]) {
      rig.segment(rig.headPivot, new Vector3(side * 0.085, 0.51, -0.01), new Vector3(side * 0.22, 0.84, -0.01), 0.014, secondary);
      rig.part(new SphereGeometry(0.036, 10, 8), rig.glow('#f13b76', 0.9), rig.headPivot, { position: [side * 0.22, 0.84, -0.01], outline: false });
    }
  } else {
    const headRadius = id === 'carmilla' ? 0.36 : id === 'zestial' ? 0.365 : id === 'pentious' ? 0.38 : 0.39;
    const headScale: [number, number, number] = id === 'pentious' ? [1.02, 0.90, 0.88]
      : id === 'charlie' ? [0.96, 0.98, 0.84]
        : id === 'alastor' ? [0.84, 1.12, 0.79]
      : id === 'zestial' ? [0.8, 1.15, 0.77]
        : id === 'carmilla' ? [0.82, 1.1, 0.78]
          : id === 'angel' ? [0.96, 1.02, 0.84]
            : id === 'husk' ? [1, 0.98, 0.85] : [0.90, 1.04, 0.82];
    rig.part(createHeadGeometry(headRadius, id), headSkin, rig.headPivot, {
      scale: headScale, ink: 2.1,
    });
    addFace(rig, definition, headRadius, headScale, custom);
    if (!['rosie', 'pentious', 'husk', 'carmilla', 'zestial'].includes(id)) {
      rig.part(createHairCapGeometry(headRadius, id), hair, rig.headPivot, {
        scale: headScale, ink: 1.15,
      });
    }
    if (id === 'angel') {
      rig.part(createCuffGeometry(0.27, 0.19, 1.32), skin, rig.torsoPivot, {
        position: [0, torsoHeight * 0.98, 0.015], scale: [1.18, 1, 1.08], outline: false,
      });
      for (let i = -2; i <= 2; i += 1) {
        rig.part(createHairLockGeometry([
          new Vector3(i * 0.085, 0.30, 0.02), new Vector3(i * 0.12, 0.43 - Math.abs(i) * 0.025, 0.13),
          new Vector3(i * 0.15 + 0.04, 0.28 - Math.abs(i) * 0.035, 0.28),
        ], 0.105, 'hero'), hair, rig.headPivot, { ink: 1.0 });
      }
    }
  }

  if (id === 'alastor') {
    const innerEar = rig.material('#ee7890', colors.glow, undefined, 0, 'skin');
    const earCanvas = document.createElement('canvas'); earCanvas.width = 8; earCanvas.height = 64;
    const earContext = earCanvas.getContext('2d')!;
    earContext.fillStyle = '#25121e'; earContext.fillRect(0, 0, 8, 16);
    earContext.fillStyle = colors.hair; earContext.fillRect(0, 16, 8, 48);
    const earTexture = new CanvasTexture(earCanvas); earTexture.colorSpace = SRGBColorSpace;
    earTexture.minFilter = earTexture.magFilter = LinearFilter; rig.ownedTextures.add(earTexture);
    const earOuter = rig.material('#ffffff', colors.glow, undefined, 0, 'hair'); earOuter.uniforms.uBaseMap.value = earTexture;
    for (const side of [-1, 1]) {
      const rotation: [number, number, number] = [0.08, side * 0.10, side * -0.24];
      rig.part(createEarGeometry(side, 1.52), earOuter, rig.headPivot, { position: [side * 0.265, 0.35, -0.035], rotation, ink: 1.25 });
      rig.part(createEarGeometry(side, 1.08), innerEar, rig.headPivot, { position: [side * 0.292, 0.385, 0.005], rotation, outline: false });
    }
    rig.antlers = addAntlers(rig, rig.headPivot, rig.material('#24121d', '#ff8799'), 0.43, 0.22);
  }
  if (id === 'lucifer') {
    const hat = addHat(rig, '#f3ecdc', '#a72840', 0.36);
    rig.part(new SphereGeometry(0.075, 8, 6), accent, hat, { position: [0.08, 0.25, 0.35], outline: false });
  }
  if (id === 'zestial') {
    const hat = addHat(rig, '#151a17', '#34463a', 0.46);
    hat.scale.set(0.88, 1.55, 0.88);
    rig.part(new BoxGeometry(0.18, 0.22, 0.025), rig.material('#777d74'), hat, { position: [-0.08, 0.27, 0.345], rotation: [0, 0, -0.08], outline: false });
    rig.part(new SphereGeometry(0.075, 8, 6), rig.material('#a4a79b'), hat, { position: [0.1, 0.1, 0.37], scale: [1, 0.85, 0.3], outline: false });
    const feather = new Group(); feather.position.set(0.3, 0.36, 0); feather.rotation.z = -0.42; hat.add(feather);
    for (let i = 0; i < 5; i += 1) rig.part(new ConeGeometry(0.055 - i * 0.005, 0.19, 5), i % 2 ? accent : rig.glow(colors.glow, 0.9), feather, { position: [0, i * 0.13, 0], outline: false });
  }
  if (id === 'rosie') {
    const hat = addHat(rig, '#7d203d', '#24151e', 0.31, true);
    hat.rotation.set(0.06, -0.04, -0.16); hat.scale.set(1.06, 0.86, 1.0);
    const blackPlume = rig.material('#1a121c', colors.glow, undefined, 0, 'hair');
    const pinkPlume = rig.material('#a82d50', colors.glow, undefined, 0, 'hair');
    for (let plume = 0; plume < 5; plume += 1) {
      rig.part(createHairLockGeometry([
        new Vector3(0.24, 0.18, -0.04 - plume * 0.018),
        new Vector3(0.46 + plume * 0.055, 0.48 + plume * 0.06, -0.10 - plume * 0.025),
        new Vector3(0.55 + plume * 0.085, 0.83 + plume * 0.055, -0.18 - plume * 0.02),
      ], 0.085 - plume * 0.006, 'hero'), plume === 1 ? pinkPlume : blackPlume, hat, { ink: 0.9 });
    }
    for (let rose = 0; rose < 3; rose += 1) rig.part(new SphereGeometry(0.065, 14, 10), accent, hat, {
      position: [0.13 + rose * 0.075, 0.16 + (rose % 2) * 0.035, 0.34], scale: [1.1, 0.85, 0.48], outline: false,
    });
  }
  if (id === 'valentino') {
    rig.normalWings = addWings(rig, rig.torsoPivot, 'moth', '#681b43', torsoHeight * 0.56, 0.64);
    rig.normalWings.position.z = -0.36;
    const studioHat = new Group(); studioHat.position.set(0, 0.35, -0.015); studioHat.rotation.z = -0.055; rig.headPivot.add(studioHat);
    const hatRed = rig.material('#a52650', colors.glow); const ink = rig.material('#18121e', colors.glow);
    const featherWhite = rig.material('#f1e8e3', colors.glow, undefined, 0, 'hair');
    rig.part(new CylinderGeometry(0.74, 0.77, 0.052, 36), hatRed, studioHat, { ink: 1.6 });
    rig.part(new CylinderGeometry(0.36, 0.425, 0.62, 32), hatRed, studioHat, { position: [0, 0.33, 0], ink: 1.6 });
    const stripedBand = regionalMaterial(Array.from({ length: 8 }, (_, i) => [0, 1, i % 2 ? '#f2e9e2' : '#17131d'] as [number, number, string]), true);
    rig.part(new CylinderGeometry(0.431, 0.435, 0.135, 32, 1, true), stripedBand, studioHat, { position: [0, 0.115, 0], outline: false });
    const featherPath = [new Vector3(-0.20, 0.45, -0.01), new Vector3(-0.37, 0.78, 0.015), new Vector3(-0.31, 1.14, 0.045)];
    rig.part(createHairLockGeometry(featherPath, 0.115, 'hero'), featherWhite, studioHat, { ink: 1.0 });
    for (const [x, y, size, angle] of [[-0.28, 0.68, 0.13, -0.35], [-0.35, 0.90, 0.14, 0.2], [-0.30, 1.08, 0.12, -0.2]] as const) {
      rig.part(heartGeometry(size), ink, studioHat, { position: [x, y, 0.105], rotation: [0, 0, angle], outline: false });
    }
    const heartStem = new CatmullRomCurve3([new Vector3(0.24, 0.49, -0.02), new Vector3(0.43, 0.69, 0.01), new Vector3(0.37, 0.88, 0.03)]);
    rig.part(new TubeGeometry(heartStem, 16, 0.014, 8, false), ink, studioHat, { outline: false });
    rig.part(heartGeometry(0.16), ink, studioHat, { position: [0.38, 0.89, 0.045], rotation: [0, 0, 0.22], outline: false });
    rig.part(heartGeometry(0.11), ink, studioHat, { position: [0.48, 0.69, 0.045], rotation: [0, 0, -0.28], outline: false });
  }
  if (id === 'husk') {
    for (const side of [-1, 1]) {
      rig.part(createEarGeometry(side, 1.18), secondary, rig.headPivot, { position: [side * 0.23, 0.35, -0.02], rotation: [0, side * 0.1, side * -0.22], ink: 1.3 });
      rig.part(createPanelGeometry([[-0.09, 0], [0.09, 0], [0.07, 0.045], [-0.07, 0.045]], 0.025, 0.007), accent, rig.headPivot, { position: [side * 0.15, 0.2, 0.31], rotation: [0, 0, side * 0.28], outline: false });
    }
    rig.part(new SphereGeometry(0.17, 32, 22), rig.material('#d8c4aa', '#ffc59f', undefined, 0, 'skin'), rig.headPivot, { position: [0, -0.1, 0.3], scale: [1.2, 0.65, 0.55], outline: false });
    rig.normalWings = addWings(rig, rig.torsoPivot, 'feathered', '#3b2b3c', torsoHeight * 0.65, 0.68);
  }
  if (id === 'pentious') {
    const hoodMaterial = rig.material('#303643', colors.glow);
    rig.part(createPanelGeometry([
      [-0.12, -0.40], [-0.50, -0.25], [-0.72, 0.06], [-0.58, 0.31], [-0.25, 0.22],
      [0, 0.11], [0.25, 0.22], [0.58, 0.31], [0.72, 0.06], [0.50, -0.25], [0.12, -0.40],
    ], 0.075, 0.022, 0.06), hoodMaterial, rig.headPivot, { position: [0, -0.02, -0.19], ink: 1.8 });
    for (const side of [-1, 1]) for (const [eyeY, eyeScale] of [[0.10, 1], [-0.105, 0.72]] as const) {
      const eyeX = side * (eyeY > 0 ? 0.49 : 0.43); const tilt = side * -0.28;
      rig.part(new SphereGeometry(0.10, 18, 12), accent, rig.headPivot, { position: [eyeX, eyeY, -0.105], scale: [1.05 * eyeScale, 1.25 * eyeScale, 0.14], rotation: [0, 0, tilt], outline: false });
      rig.part(new SphereGeometry(0.040, 12, 8), darkEyeMaterial(rig), rig.headPivot, { position: [eyeX, eyeY, -0.090], scale: [0.34 * eyeScale, 1.18 * eyeScale, 0.10], rotation: [0, 0, tilt], outline: false });
    }
    const cobraHat = addHat(rig, '#272733', '#b34c70', 0.40);
    rig.part(new SphereGeometry(0.075, 14, 10), accent, cobraHat, { position: [0, 0.30, 0.37], scale: [1.2, 0.85, 0.25], outline: false });
    rig.part(new SphereGeometry(0.032, 10, 8), darkEyeMaterial(rig), cobraHat, { position: [0, 0.30, 0.392], scale: [0.38, 1.1, 0.15], outline: false });
    rig.leftLeg.visible = false; rig.rightLeg.visible = false;
    const serpent = new Group(); rig.hips.add(serpent); rig.tail = serpent;
    const serpentMaterial = rig.material('#ffffff', colors.glow); serpentMaterial.vertexColors = true;
    rig.part(createSerpentBodyGeometry(hipsY), serpentMaterial, serpent, { ink: 1.5 });
    rig.registerSway(serpent, 'y', 0.025, 0.4);
  }

  // Modular custom-sinner anatomy.
  if (custom) {
    if (custom.horns === 'antlers') rig.antlers = addAntlers(rig, rig.headPivot, secondary, 0.32, 0.75);
    if (custom.horns === 'curved' || custom.horns === 'spikes') {
      for (const side of [-1, 1]) {
        rig.part(new ConeGeometry(custom.horns === 'spikes' ? 0.1 : 0.13, custom.horns === 'spikes' ? 0.55 : 0.42, 7), accent, rig.headPivot, {
          position: [side * 0.25, 0.42, -0.02], rotation: [0, 0, side * -0.55], ink: 1.6,
        });
      }
    }
    if (custom.wings !== 'none') rig.normalWings = addWings(rig, rig.torsoPivot, custom.wings, colors.secondary, torsoHeight * 0.68, 0.72);
    if (custom.tail !== 'none') addTail(rig, rig.hips, colors.primary, custom.tail === 'serpent');
    if (custom.archetype === 'animalistic') {
      for (const side of [-1, 1]) rig.part(new ConeGeometry(0.15, 0.36, 4), hair, rig.headPivot, { position: [side * 0.24, 0.39, 0], rotation: [0, 0, side * -0.2], ink: 1.5 });
    }
    if (custom.archetype === 'avian') addWings(rig, rig.hips, 'feathered', colors.hair, -0.05, 0.38);
    if (custom.archetype === 'skeletal' || custom.face === 'skull') {
      for (let y = 0.32; y < 0.9; y += 0.18) rig.part(new TorusGeometry(0.25, 0.028, 5, 10, Math.PI), skin, rig.torsoPivot, { position: [0, y, 0.24], rotation: [0, 0, Math.PI], outline: false });
    }
  }

  // Ultimate silhouette layer. These meshes are cheap when hidden and avoid
  // rebuilding materials mid-combat.
  const demonMat = rig.glow(colors.glow, 0.92, 0.46);
  if (id === 'lucifer') {
    for (let tier = 0; tier < 3; tier += 1) {
      const wings = addWings(rig, rig.demonGroup, 'feathered', '#f4e5c4', 1.45 + tier * 0.33, 1.05 - tier * 0.14, false);
      wings.rotation.z = tier === 0 ? 0.25 : tier === 2 ? -0.25 : 0;
    }
    rig.part(new TorusGeometry(0.43, 0.035, 8, 32), demonMat, rig.demonGroup, { position: [0, rig.height + 0.22, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
  } else if (id === 'alastor') {
    for (const side of [-1, 0, 1]) {
      const curve = new CatmullRomCurve3([new Vector3(side * 0.3, 0.4, -0.2), new Vector3(side * 1.1, 1.2, -0.45), new Vector3(side * 0.8, 2.5 + Math.abs(side) * 0.3, -0.2), new Vector3(side * 1.45, 3.1, 0.2)]);
      rig.part(taperedTube(curve, 0.14, 24, 8), rig.material('#160f20', colors.glow), rig.demonGroup, { ink: 1.8 });
    }
  } else {
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const shard = rig.part(new IcosahedronGeometry(0.085 + (i % 2) * 0.03, 0), demonMat, rig.demonGroup, {
        position: [Math.cos(angle) * 0.85, 1.1 + (i % 3) * 0.55, Math.sin(angle) * 0.85], outline: false,
      });
      shard.userData.float = true;
      shard.userData.baseY = shard.position.y;
    }
  }
  rig.part(new RingGeometry(0.85, 1.05, 40), demonMat, rig.demonGroup, { position: [0, 0.04, 0], rotation: [-Math.PI / 2, 0, 0], outline: false });
  if (id === 'alastor') {
    rig.part(new TorusGeometry(1.35, 0.025, 6, 48), demonMat, rig.demonGroup, { position: [0, 1.75, -0.35], outline: false });
  }

  const dimensions: CharacterDimensions = { torsoHeight, legLength, armLength, hipsY, headY };
  addCharacterDetails(rig, definition, dimensions, custom);
  addWeapon(rig, id, colors);
  rig.batchStaticMeshes();
  rig.root.userData.rig = rig;
  return rig;
}

export type NPCArchetype = 'sinner' | 'cannibal' | 'drone' | 'imp' | 'enforcer' | 'exorcist';

export function createNPCRig(kind: NPCArchetype, primaryColor: string, accentColor: string): CharacterRig {
  const short = kind === 'imp';
  const rig = new CharacterRig(short ? 1.8 : 2.85);
  const hipsY = short ? 0.72 : 1.18;
  const torsoH = short ? 0.65 : 0.95;
  rig.hips.position.y = hipsY;
  rig.hips.userData.baseY = hipsY;
  const primary = rig.material(primaryColor, accentColor);
  const dark = rig.material('#211620', '#8e4564');
  const skinColor = kind === 'exorcist' ? '#eee9df' : kind === 'cannibal' ? '#ead8c9' : kind === 'imp' ? '#c84d50' : '#ba8e9f';
  const skin = rig.material(skinColor, '#ffc0c8', undefined, 0, 'skin');
  applyPaintedGradient(rig, skin, 'skin');
  const npcHeadSkin = rig.deriveMaterial(skin); npcHeadSkin.vertexColors = true;
  const glow = rig.glow(accentColor, 1.45);

  rig.characterId = 'npc';
  const npcLegLength = short ? 0.68 : 1.08;
  const npcArmLength = short ? 0.58 : 0.86;
  rig.legLength = npcLegLength; rig.armLength = npcArmLength;
  const shoulderWidth = short ? 0.28 : 0.35;
  rig.part(createLoftGeometry([
    [0, 0.25, 0.18], [0.20, short ? 0.22 : 0.24, 0.175], [0.62, shoulderWidth * 0.92, 0.21],
    [0.88, shoulderWidth, 0.20], [1, 0.13, 0.11],
  ], torsoH, { ascending: true, rows: 20, radial: 24, label: 'crowd-tailored-torso', cavity: (t) => Math.exp(-Math.pow((t - 0.94) / 0.09, 2)) * 0.16 }), primary, rig.torsoPivot, { ink: 1.35 });
  for (const [leg, knee, side] of [[rig.leftLeg, rig.leftKnee, -1], [rig.rightLeg, rig.rightKnee, 1]] as const) {
    const upper = npcLegLength * 0.5; const lower = upper;
    leg.position.set(side * 0.17, 0, 0); knee.position.set(0, -upper, 0);
    const limb = rig.part(createArticulatedLimbGeometry('trouser', npcLegLength, short ? 0.09 : 0.105, side, 'crowd'), dark, leg, { ink: 1.0 });
    rig.registerSoftJoint(limb, knee, -upper, 0.14);
    const shoeOffset = 0.08 - (hipsY - npcLegLength);
    rig.part(createShoeGeometry(short ? 0.17 : 0.20, short ? 0.12 : 0.14, short ? 0.34 : 0.43), dark, knee, {
      position: [0, -lower + shoeOffset, 0.075], ink: 1.0,
    });
    const footAnchor = new Object3D(); footAnchor.position.set(0, -lower + shoeOffset, 0.12); knee.add(footAnchor); rig.footAnchors.push(footAnchor);
  }
  for (const [arm, elbow, side] of [[rig.leftArm, rig.leftElbow, -1], [rig.rightArm, rig.rightElbow, 1]] as const) {
    const upper = npcArmLength * 0.48; const lower = npcArmLength - upper;
    arm.position.set(side * (short ? 0.32 : 0.43), torsoH * 0.82, 0); elbow.position.set(0, -upper, 0);
    const limb = rig.part(createArticulatedLimbGeometry('sleeve', npcArmLength, short ? 0.078 : 0.09, side, 'crowd'), primary, arm, { ink: 1.0 });
    rig.registerSoftJoint(limb, elbow, -upper, 0.13);
    rig.part(createHandGeometry(side), skin, elbow, { position: [0, -lower * 0.89, 0.01], scale: [short ? 0.46 : 0.54, short ? 0.46 : 0.54, short ? 0.46 : 0.54], ink: 0.9 });
  }
  rig.headPivot.position.set(0, torsoH + (short ? 0.4 : 0.48), 0);

  if (kind === 'drone') {
    rig.part(new RoundedBoxGeometry(0.72, 0.56, 0.45, 3, 0.045), dark, rig.headPivot, { ink: 1.8 });
    rig.part(new PlaneGeometry(0.57, 0.4), glow, rig.headPivot, { position: [0, 0, 0.232], outline: false });
    rig.part(new BoxGeometry(0.3, 0.05, 0.02), dark, rig.headPivot, { position: [0, 0.03, 0.245], outline: false });
  } else if (kind === 'exorcist') {
    rig.part(createHeadGeometry(0.38, 'charlie', 'crowd', false), npcHeadSkin, rig.headPivot, { scale: [0.9, 1, 0.75], ink: 1.5 });
    rig.part(new SphereGeometry(0.385, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.43), dark, rig.headPivot, { position: [0, 0.035, -0.035], scale: [0.9, 1, 0.76], outline: false });
    addNPCFace(rig, 'exorcist', '#ffd76a', 0.38, [0.9, 1, 0.75]);
    addWings(rig, rig.torsoPivot, 'feathered', '#e6e4df', torsoH * 0.7, 0.65, false, false);
    const haloGold = rig.material('#e8bd5e', '#fff1b0', '#ffd76a', 1.6, 'metal');
    rig.part(new TorusGeometry(0.34, 0.018, 8, 32), haloGold, rig.headPivot, { position: [0, 0.52, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
  } else {
    rig.part(createHeadGeometry(short ? 0.32 : 0.37, 'charlie', 'crowd', false), npcHeadSkin, rig.headPivot, { scale: [0.9, 1, 0.8], ink: 1.5 });
    const npcHeadRadius = short ? 0.32 : 0.37;
    addNPCFace(rig, kind, accentColor, npcHeadRadius, [0.9, 1, 0.8]);
    if (kind === 'sinner' || kind === 'enforcer') {
      rig.part(createHairCapGeometry(npcHeadRadius, 'charlie'), dark, rig.headPivot, { scale: [0.9, 1, 0.8], ink: 1.0 });
    }
    if (kind === 'cannibal') addHat(rig, '#dfd2bd', '#4b2430', 0.29, true);
    if (kind === 'imp') {
      for (const side of [-1, 1]) rig.part(new ConeGeometry(0.09, 0.38, 6), dark, rig.headPivot, { position: [side * 0.18, 0.33, 0], rotation: [0, 0, side * -0.35], ink: 1.4 });
    }
    if (kind === 'enforcer') {
      rig.part(new RoundedBoxGeometry(0.9, 0.15, 0.35, 3, 0.055), dark, rig.torsoPivot, { position: [0, torsoH * 0.86, 0], ink: 1.3 });
      rig.part(new CylinderGeometry(0.055, 0.07, 1.25, 7), dark, rig.rightArm, { position: [0, -0.65, 0.28], rotation: [0.3, 0, 0], ink: 1.4 });
    }
  }
  const collar = rig.material(kind === 'exorcist' ? '#f3eee2' : '#dbc9c2', accentColor);
  for (const side of [-1, 1]) {
    const w = short ? 0.045 : 0.06; const h = torsoH * 0.225;
    rig.part(createPanelGeometry([[-w, -h], [w, -h], [w, h], [-w, h]], 0.028, 0.006), kind === 'exorcist' ? primary : dark, rig.torsoPivot, {
      position: [side * (short ? 0.075 : 0.1), torsoH * 0.68, short ? 0.2 : 0.25], rotation: [0, 0, side * -0.35], outline: false,
    });
  }
  rig.part(createPanelGeometry([[-(short ? 0.06 : 0.075), 0], [short ? 0.06 : 0.075, 0], [0, -(short ? 0.24 : 0.34)]], 0.032, 0.008), collar, rig.torsoPivot, { position: [0, torsoH * 0.76, short ? 0.21 : 0.26], outline: false });
  if (kind === 'exorcist') {
    rig.legStyle = 'hover';
    rig.part(createSkirtGeometry(0.85, 0.35, 0.48, 10, { style: 'a-line', hemWave: 0.008 }), primary, rig.hips, { position: [0, 0.12, 0], ink: 1.3 });
    rig.part(new CylinderGeometry(0.025, 0.03, 1.8, 7), dark, rig.rightArm, { position: [0, -0.72, 0.22], rotation: [0.18, 0, 0], ink: 1.2 });
    rig.part(new ConeGeometry(0.085, 0.34, 4), glow, rig.rightArm, { position: [0, 0.25, 0.05], rotation: [0.18, 0, 0], outline: false });
  } else if (kind === 'drone') {
    for (const side of [-1, 1]) {
      rig.segment(rig.headPivot, new Vector3(side * 0.16, 0.27, 0), new Vector3(side * 0.28, 0.58, 0), 0.015, dark, false);
      rig.part(new SphereGeometry(0.035, 7, 5), glow, rig.headPivot, { position: [side * 0.28, 0.58, 0], outline: false });
    }
  } else if (kind === 'imp') {
    addTail(rig, rig.hips, '#a93248');
  } else {
    for (let i = 0; i < 2; i += 1) rig.part(new SphereGeometry(0.025, 7, 5), collar, rig.torsoPivot, { position: [0, torsoH * (0.35 + i * 0.15), short ? 0.21 : 0.26], outline: false });
  }
  rig.batchStaticMeshes();
  return rig;
}

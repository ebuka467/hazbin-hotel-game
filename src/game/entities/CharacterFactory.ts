import {
  AdditiveBlending,
  NormalBlending,
  BoxGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  Float32BufferAttribute,
  IcosahedronGeometry,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  RGBAFormat,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CelMaterial, OutlineMaterial, type CharacterSurface } from '../rendering/CelMaterial';
import type { CharacterDefinition, CustomCharacterConfig } from '../types';
import { addIllustratedFace, addNPCFace, addScreenFace, applyFabricPattern, applyPaintedGradient } from './CharacterFaces';
import { addCharacterDetails, taperedTube, type CharacterDimensions } from './CharacterDetails';
import { createHeadGeometry, createPanelGeometry, createShoeGeometry, createTorsoGeometry } from './CharacterGeometry';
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
  private readonly scrollingTextures: { texture: Texture; speed: number }[] = [];
  private readonly proceduralMaterialCache = new Map<string, CelMaterial>();
  private readonly proceduralGlowCache = new Map<string, MeshBasicMaterial>();
  private readonly contactShadow: Mesh;
  private readonly contactMaterial: MeshBasicMaterial;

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
    const mesh = new Mesh(geometry, material);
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
      mesh.add(hull);
      this.outlines.push(hull);
    }
    return mesh;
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

  segment(parent: Object3D, from: Vector3, to: Vector3, radius: number, material: Material, outline = true): void {
    const direction = to.clone().sub(from);
    const mesh = this.part(new CylinderGeometry(radius * 0.72, radius, direction.length(), 6), material, parent, { outline });
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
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
    this.contactMaterial.opacity = 0.72 * Math.max(0.16, 1 - altitude * 0.2);
    if (state.demon) {
      this.demonGroup.children.forEach((child, index) => {
        if (child.userData.spin) child.rotation.z = time * child.userData.spin;
        if (child.userData.float) {
          const angle = time * 0.8 + index * (Math.PI * 2 / 8);
          child.position.x = Math.cos(angle) * 0.85;
          child.position.z = Math.sin(angle) * 0.85;
          child.position.y = child.userData.baseY + Math.sin(time * 3 + index) * 0.12;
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
        for (const mesh of meshes) {
          mesh.updateMatrix();
          const transformed = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          transformed.applyMatrix4(mesh.matrix);
          // Standard procedural primitives all carry exactly position/normal/uv.
          for (const attribute of Object.keys(transformed.attributes)) if (!['position', 'normal', 'uv'].includes(attribute)) transformed.deleteAttribute(attribute);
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

function addFace(
  rig: CharacterRig,
  definition: CharacterDefinition,
  headRadius: number,
  headScale: [number, number, number],
  custom?: CustomCharacterConfig,
): void {
  addIllustratedFace(rig, definition, headRadius, headScale, custom);
  const { id } = definition;
  const frontZ = headRadius * 0.81;
  if (id === 'alastor') {
    const dark = rig.material('#281520', '#ff9a9a');
    rig.part(new TorusGeometry(0.092, 0.011, 8, 28), rig.material('#d9a65e', '#fff0b0'), rig.headPivot, {
      position: [headRadius * 0.38, 0.055, frontZ + 0.07], rotation: [0, -0.08, 0], outline: false,
    });
    const chain = new CatmullRomCurve3([
      new Vector3(0.24, 0.01, frontZ + 0.06), new Vector3(0.31, -0.16, frontZ + 0.02), new Vector3(0.25, -0.31, frontZ - 0.04),
    ]);
    rig.part(new TubeGeometry(chain, 12, 0.007, 5, false), dark, rig.headPivot, { outline: false });
  }
  if (id === 'valentino') {
    const glass = rig.glow('#ee466e', 1.15, 0.58);
    const rim = rig.material('#e6ad5c', '#ffd6a0');
    for (const side of [-1, 1]) {
      rig.part(heartGeometry(0.34), rim, rig.headPivot, {
        position: [side * 0.145, 0.07, frontZ + 0.066], rotation: [0, side * -0.08, 0], outline: false,
      });
      rig.part(heartGeometry(0.275), glass, rig.headPivot, {
        position: [side * 0.145, 0.072, frontZ + 0.074], rotation: [0, side * -0.08, 0], outline: false,
      });
    }
    rig.part(new BoxGeometry(0.08, 0.018, 0.018), rim, rig.headPivot, { position: [0, 0.08, frontZ + 0.075], outline: false });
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
        rig.part(new CapsuleGeometry(0.065, 0.55 + i * 0.045, 3, 6), detailMaterial, wing, {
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

function addWeapon(rig: CharacterRig, id: CharacterDefinition['id'], colors: CharacterDefinition['colors']): void {
  rig.weapon.position.set(0, -rig.armLength * 0.52 + 0.07, 0.13);
  rig.rightElbow.add(rig.weapon);
  const metal = rig.material('#2a1b28', '#ff9aaf', undefined, 0, 'metal');
  const gold = rig.material('#d8aa5d', '#ffe4a1', '#7a4210', 0.1, 'metal');
  const glow = rig.glow(colors.glow, 1.4);
  if (id === 'alastor') {
    rig.part(new CylinderGeometry(0.026, 0.032, 1.75, 8), metal, rig.weapon, { position: [0, -0.48, 0], ink: 1.5 });
    const radioCore = rig.material('#183426', '#7dff9b', '#63ff83', 1.65, 'metal');
    rig.part(new CapsuleGeometry(0.108, 0.17, 6, 12), radioCore, rig.weapon, { position: [0, 0.47, 0], ink: 1.4 });
    for (let y = 0.355; y < 0.60; y += 0.04) {
      rig.part(new TorusGeometry(0.109, 0.009, 5, 16), metal, rig.weapon, { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    }
    rig.part(new TorusGeometry(0.165, 0.009, 5, 24), rig.glow('#7dff8a', 1.8), rig.weapon, { position: [0, 0.47, 0], rotation: [0.35, 0, 0], outline: false });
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
    rig.part(new ConeGeometry(0.42, 0.25, 14, 1, true), rig.material(colors.primary), rig.weapon, {
      position: [0, 0.5, 0], rotation: [0, 0, Math.PI], ink: 1.5,
    });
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
    rig.part(new TubeGeometry(curve, 10, 0.028, 6, false), glow, rig.weapon, { outline: false });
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
  const tall = ['alastor', 'angel', 'valentino', 'pentious', 'vox', 'carmilla'].includes(id);
  const petite = id === 'velvette';
  const legLength = towering ? 1.62 : id === 'carmilla' ? 1.5 : tall ? 1.43 : petite ? 1.08 : 1.22;
  const torsoHeight = towering ? 1.32 : tall ? 1.2 : petite ? 1 : 1.08;
  const hipsY = legLength + 0.18;
  const headY = torsoHeight + (id === 'carmilla' ? 0.71 : towering ? 0.68 : 0.61);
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
  const hair = rig.material(colors.hair, colors.glow, undefined, 0, 'hair');
  applyPaintedGradient(rig, hair, 'hair');
  const accent = rig.material(colors.accent, colors.glow, colors.glow, id === 'vox' ? 0.18 : 0.025, id === 'lucifer' ? 'metal' : 'fabric');

  // Sharp-shouldered satin suit block, pinched waist and long needle limbs.
  rig.part(createTorsoGeometry(torsoHeight, id), primary, rig.torsoPivot, { ink: 2.2 });
  rig.part(new BoxGeometry(0.2, torsoHeight * 0.66, 0.035), secondary, rig.torsoPivot, {
    position: [0, torsoHeight * 0.57, 0.265], outline: false,
  });
  // Angular lapels and bow tie.
  if (!['carmilla', 'zestial'].includes(id)) for (const side of [-1, 1]) {
    rig.part(createPanelGeometry([[side * -0.07, 0.29], [side * 0.09, 0.18], [side * 0.045, -0.3], [side * -0.025, -0.08]], 0.035, 0.006), id === 'lucifer' ? accent : secondary, rig.torsoPivot, {
      position: [side * 0.14, torsoHeight * 0.72, 0.292], rotation: [0, 0, side * -0.28], outline: false,
    });
    rig.part(new ConeGeometry(0.16, 0.32, 4), primary, rig.torsoPivot, {
      position: [side * 0.46, torsoHeight * 0.91, 0], rotation: [0, 0, side * -Math.PI / 2], ink: 1.5,
    });
    rig.part(new ConeGeometry(0.095, 0.18, 4), accent, rig.torsoPivot, {
      position: [side * 0.085, torsoHeight * 0.91, 0.31], rotation: [0, 0, side * Math.PI / 2], outline: false,
    });
  }

  if (id === 'rosie' || id === 'velvette' || custom?.suit === 'victorian') {
    rig.part(new CylinderGeometry(0.28, id === 'rosie' ? 0.65 : 0.48, legLength * 0.82, 12), primary, rig.hips, {
      position: [0, 0.05, 0], scale: [1, 1, 0.78], ink: 2,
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
  const legCloth = id === 'carmilla' ? rig.material('#2a242d', '#b74b64') : id === 'zestial' ? primary : secondary;
  const shoeMaterial = id === 'carmilla' ? rig.material('#f3eee7', colors.glow, '#fff0e8', 0.16) : legCloth;
  const setupLeg = (leg: Group, knee: Group, side: number) => {
    const upper = legLength * 0.5;
    const lower = legLength - upper;
    leg.position.set(side * (id === 'zestial' ? 0.15 : 0.18), 0, 0);
    knee.position.set(0, -upper, 0);
    rig.part(new CylinderGeometry(0.115, id === 'carmilla' ? 0.085 : 0.095, upper * 0.94, 12), legCloth, leg, {
      position: [0, -upper * 0.48, 0], ink: 1.65,
    });
    rig.part(new SphereGeometry(0.092, 12, 8), legCloth, knee, { scale: [0.9, 0.78, 0.86], outline: false });
    rig.part(new CylinderGeometry(0.095, id === 'carmilla' ? 0.055 : 0.068, lower * 0.92, 12), legCloth, knee, {
      position: [0, -lower * 0.47, 0], ink: 1.55,
    });
    rig.part(createShoeGeometry(id === 'zestial' ? 0.18 : 0.21, 0.14, id === 'carmilla' ? 0.53 : 0.47, id === 'carmilla'), shoeMaterial, knee, {
      position: [0, -lower - 0.045, 0.1], ink: 1.65,
    });
  };
  setupLeg(rig.leftLeg, rig.leftKnee, -1);
  setupLeg(rig.rightLeg, rig.rightKnee, 1);

  const armLength = towering ? 1.38 : tall ? 1.18 : petite ? 0.98 : 1.06;
  rig.armLength = armLength;
  const setupArm = (arm: Group, elbow: Group, side: number, y: number, z = 0) => {
    const upper = armLength * 0.48;
    const lower = armLength - upper;
    arm.position.set(side * (slenderShoulder(id) ? 0.43 : 0.47), y, z);
    elbow.position.set(0, -upper, 0);
    rig.part(new CylinderGeometry(0.098, 0.073, upper * 0.94, 12), primary, arm, {
      position: [0, -upper * 0.48, 0], ink: 1.55,
    });
    rig.part(new SphereGeometry(0.073, 12, 8), primary, elbow, { scale: [0.95, 0.8, 0.9], outline: false });
    rig.part(new CylinderGeometry(0.074, 0.052, lower * 0.9, 8), primary, elbow, {
      position: [0, -lower * 0.45, 0], ink: 1.45,
    });
    rig.part(new SphereGeometry(0.105, 14, 10), skin, elbow, {
      position: [0, -lower * 0.94, 0.015], scale: [0.74, id === 'carmilla' ? 1.5 : 1.22, 0.66], ink: 1.35,
    });
  };
  setupArm(rig.leftArm, rig.leftElbow, -1, torsoHeight * 0.87);
  setupArm(rig.rightArm, rig.rightElbow, 1, torsoHeight * 0.87);
  if (id === 'angel' || id === 'zestial' || custom?.archetype === 'arachnid') {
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
    for (const side of [-1, 1]) {
      rig.segment(rig.headPivot, new Vector3(side * 0.18, 0.34, 0), new Vector3(side * 0.32, 0.72, 0), 0.018, secondary);
      rig.part(new SphereGeometry(0.045, 8, 6), rig.glow(colors.glow, 1.5), rig.headPivot, { position: [side * 0.32, 0.72, 0], outline: false });
    }
  } else {
    const headRadius = id === 'carmilla' ? 0.36 : id === 'zestial' ? 0.365 : id === 'pentious' ? 0.38 : 0.39;
    const headScale: [number, number, number] = id === 'pentious' ? [0.84, 1.2, 0.84]
      : id === 'zestial' ? [0.8, 1.15, 0.77]
        : id === 'carmilla' ? [0.82, 1.1, 0.78]
          : id === 'angel' ? [0.96, 1.02, 0.84]
            : id === 'husk' ? [1, 0.98, 0.85] : [0.88, 1.09, 0.8];
    rig.part(createHeadGeometry(headRadius, id), skin, rig.headPivot, {
      scale: headScale, ink: 2.1,
    });
    addFace(rig, definition, headRadius, headScale, custom);
    if (!['rosie', 'pentious', 'husk', 'carmilla', 'zestial'].includes(id)) {
      const croppedHair = id === 'alastor' || id === 'lucifer';
      rig.part(new SphereGeometry(croppedHair ? 0.415 : 0.44, 24, 18), hair, rig.headPivot, {
        position: [0, croppedHair ? 0.1 : 0.08, croppedHair ? -0.075 : -0.095], scale: croppedHair ? [0.93, 0.88, 0.66] : [0.96, 0.96, 0.74], ink: 1.8,
      });
    }
    if (id === 'vaggie') {
      rig.part(new CapsuleGeometry(0.24, 0.72, 6, 12), hair, rig.headPivot, {
        position: [0, -0.36, -0.29], scale: [0.92, 1, 0.46], ink: 1.8,
      });
    }
    if (id === 'velvette') {
      for (const side of [-1, 1]) {
        rig.part(new SphereGeometry(0.26, 20, 14), hair, rig.headPivot, { position: [side * 0.33, 0.32, -0.04], ink: 1.7 });
      }
    }
    if (id === 'angel') {
      rig.part(new SphereGeometry(0.33, 22, 14), hair, rig.headPivot, { position: [0, 0.27, -0.02], scale: [1.15, 0.6, 0.85], ink: 1.7 });
      for (let i = 0; i < 5; i += 1) {
        rig.part(new SphereGeometry(0.19, 14, 10), skin, rig.torsoPivot, {
          position: [(i - 2) * 0.13, torsoHeight * 0.88 + Math.abs(i - 2) * -0.03, 0.21], outline: false,
        });
      }
    }
    // Graphic bangs sit in front of the hair shell and do not receive ink that
    // could bleed into the eyes.
    if (!['charlie', 'vaggie', 'alastor', 'lucifer', 'carmilla', 'zestial', 'angel'].includes(id)) for (const side of [-1, 0, 1]) {
      rig.part(new ConeGeometry(0.13, 0.34, 5), hair, rig.headPivot, {
        position: [side * 0.16, 0.27 - Math.abs(side) * 0.03, 0.245], rotation: [0.38, 0, Math.PI + side * 0.22], outline: false,
      });
    }
  }

  if (id === 'alastor') {
    for (const side of [-1, 1]) {
      rig.part(new ConeGeometry(0.13, 0.34, 5), hair, rig.headPivot, { position: [side * 0.3, 0.38, -0.02], rotation: [0, 0, side * -0.35], ink: 1.5 });
      rig.part(new ConeGeometry(0.075, 0.17, 5), secondary, rig.headPivot, { position: [side * 0.36, 0.53, -0.02], rotation: [0, 0, side * -0.35], outline: false });
    }
    rig.antlers = addAntlers(rig, rig.headPivot, rig.material('#351c28', '#7dff9b'), 0.36, 0.7);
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
    const hat = addHat(rig, '#e7d9c8', '#26151e', 0.34, true);
    rig.part(new ConeGeometry(0.07, 0.58, 6), accent, hat, { position: [0.31, 0.32, 0], rotation: [0, 0, -0.48], ink: 1.3 });
  }
  if (id === 'valentino') {
    rig.normalWings = addWings(rig, rig.torsoPivot, 'moth', colors.primary, torsoHeight * 0.65, 0.8);
    for (const side of [-1, 1]) {
      const curve = new CatmullRomCurve3([new Vector3(side * 0.14, 0.35, 0), new Vector3(side * 0.26, 0.65, 0.02), new Vector3(side * 0.42, 0.69, 0.05)]);
      rig.part(new TubeGeometry(curve, 8, 0.02, 5, false), secondary, rig.headPivot, { outline: false });
    }
    for (let i = 0; i < 7; i += 1) {
      rig.part(new IcosahedronGeometry(0.16, 1), rig.material('#e5b6cc'), rig.torsoPivot, {
        position: [(i - 3) * 0.12, torsoHeight * 0.88, 0.12], outline: false,
      });
    }
  }
  if (id === 'vaggie') {
    const ribbon = rig.part(heartGeometry(0.28), accent, rig.headPivot, { position: [0.27, 0.15, -0.26], rotation: [0, 0, -0.4], outline: false });
    ribbon.scale.set(1, 1.8, 1);
  }
  if (id === 'husk') {
    for (const side of [-1, 1]) {
      rig.part(new ConeGeometry(0.17, 0.4, 4), secondary, rig.headPivot, { position: [side * 0.25, 0.38, -0.02], rotation: [0, 0, side * -0.18], ink: 1.6 });
      rig.part(new BoxGeometry(0.18, 0.045, 0.04), accent, rig.headPivot, { position: [side * 0.15, 0.2, 0.31], rotation: [0, 0, side * 0.28], outline: false });
    }
    rig.part(new SphereGeometry(0.17, 10, 8), rig.material('#d8c4aa'), rig.headPivot, { position: [0, -0.1, 0.3], scale: [1.2, 0.65, 0.55], outline: false });
    rig.normalWings = addWings(rig, rig.torsoPivot, 'feathered', '#3b2b3c', torsoHeight * 0.65, 0.68);
  }
  if (id === 'pentious') {
    rig.part(new SphereGeometry(0.62, 12, 10), secondary, rig.headPivot, { position: [0, 0, -0.2], scale: [1.2, 1, 0.28], ink: 2 });
    for (const side of [-1, 1]) {
      rig.part(new SphereGeometry(0.12, 8, 6), accent, rig.headPivot, { position: [side * 0.37, 0.08, -0.025], scale: [1, 1.3, 0.15], outline: false });
      rig.part(new SphereGeometry(0.05, 8, 6), secondary, rig.headPivot, { position: [side * 0.37, 0.08, -0.005], outline: false });
    }
    addHat(rig, '#272733', '#b34c70', 0.43);
    addTail(rig, rig.hips, colors.skin, true);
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
  const demonMat = rig.glow(colors.glow, 1.55, 0.72);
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
      const shard = rig.part(new IcosahedronGeometry(0.12 + (i % 2) * 0.05, 0), demonMat, rig.demonGroup, {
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
  const glow = rig.glow(accentColor, 1.45);

  rig.part(new CylinderGeometry(short ? 0.28 : 0.34, 0.25, torsoH, 7), primary, rig.torsoPivot, { position: [0, torsoH * 0.5, 0], scale: [1, 1, 0.72], ink: 1.8 });
  for (const [leg, side] of [[rig.leftLeg, -1], [rig.rightLeg, 1]] as const) {
    leg.position.set(side * 0.17, 0, 0);
    rig.part(new CapsuleGeometry(0.085, short ? 0.35 : 0.72, 3, 6), dark, leg, { position: [0, short ? -0.35 : -0.57, 0], outline: false });
    rig.part(new BoxGeometry(0.18, 0.12, 0.32), dark, leg, { position: [0, short ? -0.67 : -1.08, 0.07], outline: false });
  }
  for (const [arm, side] of [[rig.leftArm, -1], [rig.rightArm, 1]] as const) {
    arm.position.set(side * (short ? 0.32 : 0.43), torsoH * 0.82, 0);
    rig.part(new CapsuleGeometry(0.075, short ? 0.38 : 0.64, 3, 6), primary, arm, { position: [0, short ? -0.29 : -0.44, 0], outline: false });
    rig.part(new SphereGeometry(0.09, 8, 6), skin, arm, { position: [0, short ? -0.55 : -0.83, 0], outline: false });
  }
  rig.headPivot.position.set(0, torsoH + (short ? 0.4 : 0.48), 0);

  if (kind === 'drone') {
    rig.part(new RoundedBoxGeometry(0.72, 0.56, 0.45, 3, 0.045), dark, rig.headPivot, { ink: 1.8 });
    rig.part(new PlaneGeometry(0.57, 0.4), glow, rig.headPivot, { position: [0, 0, 0.232], outline: false });
    rig.part(new BoxGeometry(0.3, 0.05, 0.02), dark, rig.headPivot, { position: [0, 0.03, 0.245], outline: false });
  } else if (kind === 'exorcist') {
    rig.part(new SphereGeometry(0.38, 24, 18), skin, rig.headPivot, { scale: [0.9, 1, 0.75], ink: 1.8 });
    rig.part(new SphereGeometry(0.385, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.43), dark, rig.headPivot, { position: [0, 0.035, -0.035], scale: [0.9, 1, 0.76], outline: false });
    addNPCFace(rig, 'exorcist', '#ffd76a', 0.38, [0.9, 1, 0.75]);
    addWings(rig, rig.torsoPivot, 'feathered', '#e6e4df', torsoH * 0.7, 0.65, false, false);
    const haloGold = rig.material('#e8bd5e', '#fff1b0', '#ffd76a', 1.6, 'metal');
    rig.part(new TorusGeometry(0.34, 0.018, 8, 32), haloGold, rig.headPivot, { position: [0, 0.52, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
  } else {
    rig.part(new SphereGeometry(short ? 0.32 : 0.37, 24, 18), skin, rig.headPivot, { scale: [0.9, 1, 0.8], ink: 1.8 });
    const npcHeadRadius = short ? 0.32 : 0.37;
    addNPCFace(rig, kind, accentColor, npcHeadRadius, [0.9, 1, 0.8]);
    if (kind === 'sinner' || kind === 'enforcer') {
      rig.part(new SphereGeometry(npcHeadRadius * 1.025, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.42), dark, rig.headPivot, { position: [0, 0.025, -0.025], scale: [0.9, 1, 0.8], outline: false });
    }
    if (kind === 'cannibal') addHat(rig, '#dfd2bd', '#4b2430', 0.29, true);
    if (kind === 'imp') {
      for (const side of [-1, 1]) rig.part(new ConeGeometry(0.09, 0.38, 6), dark, rig.headPivot, { position: [side * 0.18, 0.33, 0], rotation: [0, 0, side * -0.35], ink: 1.4 });
    }
    if (kind === 'enforcer') {
      rig.part(new BoxGeometry(0.9, 0.15, 0.35), dark, rig.torsoPivot, { position: [0, torsoH * 0.86, 0], ink: 1.5 });
      rig.part(new CylinderGeometry(0.055, 0.07, 1.25, 7), dark, rig.rightArm, { position: [0, -0.65, 0.28], rotation: [0.3, 0, 0], ink: 1.4 });
    }
  }
  const collar = rig.material(kind === 'exorcist' ? '#f3eee2' : '#dbc9c2', accentColor);
  for (const side of [-1, 1]) {
    rig.part(new BoxGeometry(short ? 0.09 : 0.12, torsoH * 0.45, 0.025), kind === 'exorcist' ? primary : dark, rig.torsoPivot, {
      position: [side * (short ? 0.075 : 0.1), torsoH * 0.68, short ? 0.2 : 0.25], rotation: [0, 0, side * -0.35], outline: false,
    });
  }
  rig.part(new ConeGeometry(short ? 0.07 : 0.085, short ? 0.24 : 0.34, 4), collar, rig.torsoPivot, { position: [0, torsoH * 0.64, short ? 0.21 : 0.26], rotation: [0, 0, Math.PI], outline: false });
  if (kind === 'exorcist') {
    rig.part(new CylinderGeometry(0.27, 0.48, 0.85, 10), primary, rig.hips, { position: [0, -0.15, 0], scale: [1, 1, 0.72], ink: 1.5 });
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

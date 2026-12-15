import {
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CharacterRig } from './CharacterFactory';
import { sculptHeadPoint } from './CharacterGeometry';
import { CelMaterial, SURFACE_PROFILES, type CharacterSurface } from '../rendering/CelMaterial';
import type { CharacterDefinition, CharacterId, CustomCharacterConfig } from '../types';

const INK = '#120912';
const PHI_START = Math.PI / 2 - 1.18;
const PHI_LENGTH = 2.36;
const THETA_START = 0.62;
const THETA_LENGTH = 1.98;
const DEPTH_SCALE = 0.0032;

type ExpressionRole = 'eye' | 'lid' | 'brow' | 'mouth';
type MappedPoint = { point: Vector3; normal: Vector3 };
type Mapper = (x: number, y: number, offset: number) => MappedPoint;
type Point2 = [number, number];


function rotatePoints(points: Point2[], x: number, y: number, angle: number): Point2[] {
  const cos = Math.cos(angle); const sin = Math.sin(angle);
  return points.map(([px, py]) => [x + px * cos - py * sin, y + px * sin + py * cos]);
}

function ellipsePoints(x: number, y: number, rx: number, ry: number, tilt = 0, count = 28): Point2[] {
  const points: Point2[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = i / count * Math.PI * 2;
    points.push([Math.cos(angle) * rx, Math.sin(angle) * ry]);
  }
  return rotatePoints(points, x, y, tilt);
}

function almondPoints(x: number, y: number, width: number, height: number, tilt = 0): Point2[] {
  const points: Point2[] = [];
  const segments = 14;
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments; const u = 1 - t;
    points.push([
      u * u * u * (-width * 0.5) + 3 * u * u * t * (-width * 0.24) + 3 * u * t * t * (width * 0.25) + t * t * t * (width * 0.5),
      3 * u * u * t * (-height * 0.72) + 3 * u * t * t * (-height * 0.72),
    ]);
  }
  for (let i = 1; i <= segments; i += 1) {
    const t = i / segments; const u = 1 - t;
    points.push([
      u * u * u * (width * 0.5) + 3 * u * u * t * (width * 0.24) + 3 * u * t * t * (-width * 0.24) + t * t * t * (-width * 0.5),
      3 * u * u * t * (height * 0.62) + 3 * u * t * t * (height * 0.62),
    ]);
  }
  return rotatePoints(points, x, y, tilt);
}

function quadraticPoints(a: Point2, b: Point2, c: Point2, segments = 14): Point2[] {
  const points: Point2[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments; const u = 1 - t;
    points.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
  }
  return points;
}

function strokePoints(points: Point2[], width: number): Point2[] {
  const left: Point2[] = []; const right: Point2[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const before = points[Math.max(0, i - 1)]; const after = points[Math.min(points.length - 1, i + 1)];
    const dx = after[0] - before[0]; const dy = after[1] - before[1];
    const length = Math.max(0.0001, Math.hypot(dx, dy));
    const taper = Math.min(1, 0.38 + Math.sin(i / Math.max(1, points.length - 1) * Math.PI) * 0.75);
    const nx = -dy / length * width * 0.5 * taper; const ny = dx / length * width * 0.5 * taper;
    left.push([points[i][0] + nx, points[i][1] + ny]);
    right.push([points[i][0] - nx, points[i][1] - ny]);
  }
  return [...left, ...right.reverse()];
}

function polygonShape(points: Point2[]): Shape {
  const shape = new Shape();
  points.forEach(([x, y], index) => { if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  return shape;
}

function headMapper(radius: number, id: CharacterId | null): Mapper {
  return (x, y, offset) => {
    const phi = PHI_START + x / 512 * PHI_LENGTH;
    const theta = THETA_START + y / 512 * THETA_LENGTH;
    const normal = new Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
    const point = normal.clone().multiplyScalar(radius);
    if (id) sculptHeadPoint(point, radius, id, true);
    point.addScaledVector(normal, offset);
    return { point, normal };
  };
}

function screenMapper(x: number, y: number, offset: number): MappedPoint {
  const px = (x - 256) / 512 * 0.70;
  const py = (256 - y) / 512 * 0.53;
  const nx = px / 0.35; const ny = py / 0.265;
  const bulge = Math.max(0, (1 - nx * nx) * (1 - ny * ny));
  const normal = new Vector3(nx * 0.20, ny * 0.20, 1).normalize();
  const point = new Vector3(px, py, 0.304 + bulge * 0.036).addScaledVector(normal, offset);
  return { point, normal };
}

function orientClosedGeometry(geometry: BufferGeometry): void {
  if (!geometry.index) return;
  const position = geometry.getAttribute('position');
  const center = new Vector3();
  for (let i = 0; i < position.count; i += 1) center.add(new Vector3().fromBufferAttribute(position, i));
  center.multiplyScalar(1 / Math.max(1, position.count));
  const index = geometry.index.array;
  const a = new Vector3(); const b = new Vector3(); const c = new Vector3();
  const ab = new Vector3(); const ac = new Vector3(); const cross = new Vector3();
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(position, index[i]).sub(center);
    b.fromBufferAttribute(position, index[i + 1]).sub(center);
    c.fromBufferAttribute(position, index[i + 2]).sub(center);
    ab.subVectors(b, a); ac.subVectors(c, a); cross.crossVectors(ab, ac);
    volume += a.dot(cross);
  }
  if (volume < 0) {
    for (let i = 0; i < index.length; i += 3) {
      const swap = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = swap;
    }
    geometry.index.needsUpdate = true;
  }
}

function bakeExpression(geometry: BufferGeometry, center: Vector3, role: ExpressionRole): void {
  const source = geometry.getAttribute('position');
  const express = new Float32Array(source.count * 3);
  const blink = new Float32Array(source.count * 3);
  const point = new Vector3();
  for (let i = 0; i < source.count; i += 1) {
    point.fromBufferAttribute(source, i);
    const dx = point.x - center.x; const dy = point.y - center.y; const dz = point.z - center.z;
    let ex = point.x + dx * 0.07; let ey = point.y + dy * 0.10; let ez = point.z + dz * 0.04;
    let bx = point.x; let by = point.y; let bz = point.z;
    if (role === 'brow') { ey += 0.028 + dx * 0.08; by -= 0.012; }
    else if (role === 'lid') { ey += 0.008; by = center.y + dy * 0.08; }
    else if (role === 'eye') { bx = center.x + dx * 1.02; by = center.y + dy * 0.09; bz = center.z + dz * 0.35; }
    else if (role === 'mouth') { ex = point.x + dx * 0.10; ey = point.y + dy * 0.16; ez += 0.006; }
    express.set([ex, ey, ez], i * 3);
    blink.set([bx, by, bz], i * 3);
  }
  geometry.morphAttributes.position = [new Float32BufferAttribute(express, 3), new Float32BufferAttribute(blink, 3)];
  geometry.morphTargetsRelative = false;
}

class DimensionalFaceBuilder {
  readonly root = new Group();
  private readonly faceParts: BufferGeometry[] = [];
  private faceMaterial: CelMaterial | null = null;
  private readonly cavityMaterial: MeshBasicMaterial;

  constructor(
    private readonly rig: CharacterRig,
    private readonly mapper: Mapper,
    parent: Group,
    scale: [number, number, number] = [1, 1, 1],
  ) {
    this.root.scale.set(...scale);
    parent.add(this.root);
    this.cavityMaterial = new MeshBasicMaterial({ color: '#030104', side: DoubleSide });
    this.cavityMaterial.toneMapped = false;
    rig.ownedMaterials.add(this.cavityMaterial);
  }

  material(color: string, surface: CharacterSurface = 'fabric', rim = '#ff6f91', emissive?: string, strength = 0): Material {
    return this.rig.material(color, rim, emissive, strength, surface);
  }

  geometry(shape: Shape, offset: number, depth = 4, bevel = 0.7): BufferGeometry {
    const source = new ExtrudeGeometry(shape, {
      depth, steps: 1, curveSegments: 10,
      bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
    });
    source.deleteAttribute('normal');
    const geometry = mergeVertices(source, 0.0001);
    source.dispose();
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i); const y = position.getY(i);
      const z = (position.getZ(i) - depth * 0.5) * DEPTH_SCALE;
      const mapped = this.mapper(x, y, offset + z);
      position.setXYZ(i, mapped.point.x, mapped.point.y, mapped.point.z);
      uv.setXY(i, x / 512, 1 - y / 512);
    }
    position.needsUpdate = true; uv.needsUpdate = true;
    orientClosedGeometry(geometry);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  staticPart(shape: Shape, material: Material, offset: number, depth = 4, bevel = 0.7): Mesh {
    return this.rig.part(this.geometry(shape, offset, depth, bevel), material, this.root, { outline: false });
  }

  private attachFaceAttributes(geometry: BufferGeometry, material: Material): void {
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    const surfaces = new Float32Array(count * 4);
    const emissions = new Float32Array(count * 4);
    let color = new Color('#ffffff');
    let profile = SURFACE_PROFILES.eye;
    let rim = profile.rim;
    let emission = new Color('#000000'); let strength = 0;
    if (material instanceof CelMaterial) {
      color = material.uniforms.uBaseColor.value.clone();
      profile = SURFACE_PROFILES[material.surface];
      rim = material.uniforms.uRimStrength.value;
      emission = material.uniforms.uEmissive.value.clone();
      strength = material.uniforms.uEmissiveStrength.value;
      if (!this.faceMaterial) {
        const rimColor = material.uniforms.uRimColor.value.getHex();
        this.faceMaterial = new CelMaterial({ color: '#ffffff', rim: `#${rimColor.toString(16).padStart(6, '0')}`, surface: 'eye', faceAttributes: true });
        this.faceMaterial.side = DoubleSide;
        this.rig.materials.push(this.faceMaterial);
        this.rig.ownedMaterials.add(this.faceMaterial);
      }
    } else if (material instanceof MeshBasicMaterial && material !== this.cavityMaterial) {
      color = new Color('#000000');
      emission = material.color.clone(); strength = 1; rim = 0.08;
    } else {
      color = new Color('#000000'); profile = { roughness: 1, specular: 0, subsurface: 0, gradient: 0, rim: 0 }; rim = 0;
    }
    for (let i = 0; i < count; i += 1) {
      colors.set([color.r, color.g, color.b], i * 3);
      surfaces.set([profile.roughness, profile.specular, profile.subsurface, rim], i * 4);
      emissions.set([emission.r, emission.g, emission.b, strength], i * 4);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aFaceSurface', new Float32BufferAttribute(surfaces, 4));
    geometry.setAttribute('aFaceEmission', new Float32BufferAttribute(emissions, 4));
  }

  lensPart(points: Point2[], material: Material, offset: number, dome: number, center: Point2, role: ExpressionRole): void {
    const ringPoints = points.slice(0, -1);
    const rings = [1, 0.72, 0.36];
    const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (const radius of rings) {
      for (const [x, y] of ringPoints) {
        const px = center[0] + (x - center[0]) * radius; const py = center[1] + (y - center[1]) * radius;
        const mapped = this.mapper(px, py, offset + dome * (1 - radius * radius));
        vertices.push(mapped.point.x, mapped.point.y, mapped.point.z); uvs.push(px / 512, 1 - py / 512);
      }
    }
    const centerMapped = this.mapper(center[0], center[1], offset + dome);
    const centerIndex = vertices.length / 3;
    vertices.push(centerMapped.point.x, centerMapped.point.y, centerMapped.point.z); uvs.push(center[0] / 512, 1 - center[1] / 512);
    const count = ringPoints.length;
    const a = new Vector3().fromArray(vertices, 0); const b = new Vector3().fromArray(vertices, 3); const c = new Vector3().fromArray(vertices, count * 3);
    const winding = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).dot(centerMapped.normal);
    for (let ring = 0; ring < rings.length - 1; ring += 1) {
      for (let i = 0; i < count; i += 1) {
        const next = (i + 1) % count;
        const p0 = ring * count + i; const p1 = ring * count + next; const p2 = (ring + 1) * count + next; const p3 = (ring + 1) * count + i;
        if (winding >= 0) indices.push(p0, p1, p3, p1, p2, p3); else indices.push(p0, p3, p1, p1, p3, p2);
      }
    }
    const inner = (rings.length - 1) * count;
    for (let i = 0; i < count; i += 1) {
      const next = (i + 1) % count;
      if (winding >= 0) indices.push(inner + i, inner + next, centerIndex); else indices.push(inner + i, centerIndex, inner + next);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3)); geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    this.attachFaceAttributes(geometry, material);
    bakeExpression(geometry, centerMapped.point, role);
    this.faceParts.push(geometry);
  }

  morphPart(shape: Shape, material: Material, offset: number, depth: number, center: Point2, role: ExpressionRole, bevel = 0.7): void {
    const geometry = this.geometry(shape, offset, depth, bevel);
    this.attachFaceAttributes(geometry, material);
    bakeExpression(geometry, this.mapper(center[0], center[1], offset).point, role);
    this.faceParts.push(geometry);
  }

  rawMorphPart(geometry: BufferGeometry, material: Material, center: Point2, role: ExpressionRole): void {
    this.attachFaceAttributes(geometry, material);
    bakeExpression(geometry, this.mapper(center[0], center[1], 0).point, role);
    this.faceParts.push(geometry);
  }

  flush(): void {
    if (!this.faceParts.length || !this.faceMaterial) return;
    const geometry = this.faceParts.length === 1 ? this.faceParts[0] : mergeGeometries(this.faceParts, false);
    if (!geometry) return;
    if (this.faceParts.length > 1) this.faceParts.forEach((part) => part.dispose());
    this.faceParts.length = 0;
    // mergeGeometries() creates fresh attributes, so restore semantic morph names before
    // Mesh.updateMorphTargets() rebuilds the dictionary used by animation/tools.
    const morphs = geometry.morphAttributes.position;
    if (morphs?.[0]) morphs[0].name = 'Express';
    if (morphs?.[1]) morphs[1].name = 'Blink';
    const mesh = this.rig.part(geometry, this.faceMaterial, this.root, { outline: false, noBatch: true });
    mesh.userData.expressMorphIndex = 0;
    mesh.userData.blinkMorphIndex = 1;
    mesh.updateMorphTargets();
    this.rig.expressionMeshes.push(mesh);
  }

  eye(x: number, y: number, width: number, height: number, options: {
    sclera?: string; iris?: string; pupil?: string; tilt?: number; lashes?: boolean;
    slit?: boolean; look?: number; emission?: number; socket?: string; voidEye?: boolean; radioEyes?: boolean;
  } = {}): void {
    const {
      sclera = '#fff0df', iris = '#db4662', pupil = INK, tilt = 0, lashes = false,
      slit = false, look = 0, emission = 1.0, socket = '#4a2334', voidEye = false, radioEyes = false,
    } = options;
    const socketMat = voidEye || radioEyes ? this.cavityMaterial : this.material(socket, 'eye', iris);
    const socketOutline = almondPoints(x, y, width * (radioEyes ? 1.12 : 1.055), height * (radioEyes ? 1.17 : 1.09), tilt);
    this.morphPart(polygonShape(socketOutline), socketMat, 0.005, 5, [x, y], 'eye', 1.0);
    const eyeCenter: Point2 = [x + look, y];
    if (voidEye) {
      const dot = this.material('#fff0d2', 'eye', iris, '#ffe8b4', 1.8);
      this.lensPart(ellipsePoints(x + 3, y - 2, height * 0.10, height * 0.18), dot, 0.018, 0.004, [x + 3, y - 2], 'eye');
    } else if (radioEyes) {
      const well = this.material('#22030a', 'eye', '#a80f27');
      const ring = this.material('#8f0508', 'eye', '#ff4a32', '#ff2214', 2.5);
      const core = this.material('#ff9f42', 'eye', '#ff7045', '#ff9f42', 2.5);
      this.lensPart(almondPoints(x, y, width * 0.96, height * 0.94, tilt), well, 0.012, 0.010, [x, y], 'eye');
      const ringShape = new Shape();
      ellipsePoints(x + look, y + 2, height * 0.215, height * 0.275, tilt, 32).forEach(([px, py], index) => { if (index === 0) ringShape.moveTo(px, py); else ringShape.lineTo(px, py); });
      ringShape.closePath();
      const hole = new Shape();
      ellipsePoints(x + look, y + 2, height * 0.125, height * 0.175, tilt, 32).reverse().forEach(([px, py], index) => { if (index === 0) hole.moveTo(px, py); else hole.lineTo(px, py); });
      hole.closePath(); ringShape.holes.push(hole);
      this.morphPart(ringShape, ring, 0.028, 3, eyeCenter, 'eye', 0.35);
      this.lensPart(ellipsePoints(x + look, y + 2, height * 0.060, height * 0.105, tilt, 20), core, 0.035, 0.003, eyeCenter, 'eye');
    } else {
      const scleraMat = this.material(sclera, 'eye', '#ffd8df');
      const irisMat = this.material(iris, 'eye', iris, iris, emission);
      const pupilMat = this.material(pupil, 'eye', iris);
      const shineMat = this.rig.glow('#fffaf0', 1.45);
      this.lensPart(almondPoints(x, y, width, height, tilt), scleraMat, 0.012, 0.016, [x, y], 'eye');
      const irisX = x + look;
      this.lensPart(ellipsePoints(irisX, y + height * 0.025, height * 0.29, height * 0.36, tilt, 28), irisMat, 0.031, 0.005, [irisX, y], 'eye');
      this.lensPart(ellipsePoints(irisX, y + height * 0.035, height * (slit ? 0.058 : 0.125), height * 0.28, tilt, 22), pupilMat, 0.038, 0.003, [irisX, y], 'eye');
      this.lensPart(ellipsePoints(irisX - height * 0.10, y - height * 0.13, height * 0.052, height * 0.070, tilt, 16), shineMat, 0.044, 0.001, [irisX - height * 0.1, y - height * 0.13], 'eye');
    }
    const almond = almondPoints(0, 0, width, height, 0);
    const lidPoints = rotatePoints(almond.slice(0, 15), x, y, tilt);
    const lowerPoints = rotatePoints(almond.slice(14), x, y, tilt);
    const lidMat = this.material(INK, 'hair', '#4b1a35');
    const lowerLidMat = this.material(radioEyes ? '#4b0c19' : '#71384a', 'skin', '#d7838e');
    this.morphPart(polygonShape(strokePoints(lidPoints, lashes ? 10 : 8.5)), lidMat, 0.048, 5, [x, y], 'lid', 0.8);
    this.morphPart(polygonShape(strokePoints(lowerPoints, 4.2)), lowerLidMat, 0.042, 4, [x, y], 'lid', 0.55);
    if (lashes) {
      const side = x < 256 ? -1 : 1;
      for (let i = 0; i < 3; i += 1) {
        const lx = x + side * (width * 0.35 + i * 7); const ly = y - height * (0.22 - i * 0.08);
        const lash = strokePoints([[lx, ly], [lx + side * (16 - i * 2), ly - 17 + i * 4]], 6.0);
        this.morphPart(polygonShape(lash), lidMat, 0.049, 4, [x, y], 'lid', 0.4);
      }
    }
  }

  brow(x: number, y: number, width: number, angle: number, color = INK, thickness = 13): void {
    const curve = quadraticPoints([-width * 0.5, 4], [0, -11], [width * 0.5, 0]);
    const points = rotatePoints(curve, x, y, angle);
    const material = this.material(color, 'hair', '#6c2949');
    this.morphPart(polygonShape(strokePoints(points, thickness)), material, 0.025, 6, [x, y], 'brow', 1.0);
  }

  nose(y = 278, color?: string): void {
    const mapped = this.mapper(259, y, 0.002);
    const material = color ? this.material(color, 'skin', '#ff9eaa') : this.rig.material('#d4979b', '#ffc2c5', undefined, 0, 'skin');
    const geometry = new ConeGeometry(0.042, 0.105, 4, 1);
    geometry.rotateZ(Math.PI * 0.25);
    const mesh = this.rig.part(geometry, material, this.root, { outline: false });
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), mapped.normal);
    mesh.position.copy(mapped.point).addScaledVector(mapped.normal, 0.041);
  }

  cheek(x: number, y: number, color: string, rx = 37, ry = 22): void {
    const material = this.material(color, 'skin', '#ffb5b3', '#ff7e86', 0.08);
    this.staticPart(polygonShape(ellipsePoints(x, y, rx, ry, 0, 24)), material, 0.0015, 1.4, 0.5);
  }

  mouth(options: {
    width?: number; height?: number; y?: number; teeth?: string; fangs?: boolean;
    goldTooth?: boolean; radio?: boolean; smirk?: number; closed?: boolean; emission?: number; toothMaterial?: Material;
  } = {}): void {
    const {
      width = 190, height = 75, y = 344, teeth = '#fff0d2', fangs = false,
      goldTooth = false, radio = false, smirk = 0, closed = false, emission = 0.06,
      toothMaterial,
    } = options;
    if (closed) {
      const curve = rotatePoints(quadraticPoints([-width * 0.42, 0], [0, height * 0.34], [width * 0.42, -5]), 256, y, smirk);
      const lip = this.material(INK, 'hair', '#6a2745');
      this.morphPart(polygonShape(strokePoints(curve, 9)), lip, 0.014, 5, [256, y], 'mouth', 0.8);
      return;
    }

    const top = quadraticPoints([-width * 0.5, -height * 0.2], [0, height * 0.08], [width * 0.5, -height * 0.28], 20);
    const bottom: Point2[] = [];
    for (let i = 1; i <= 22; i += 1) {
      const t = i / 22; const u = 1 - t;
      bottom.push([
        u * u * u * width * 0.5 + 3 * u * u * t * width * 0.38 + 3 * u * t * t * (-width * 0.32) + t * t * t * (-width * 0.5),
        u * u * u * (-height * 0.28) + 3 * u * u * t * (height * 0.78) + 3 * u * t * t * (height * 0.84) + t * t * t * (-height * 0.2),
      ]);
    }
    const outline = rotatePoints([...top, ...bottom], 256, y, smirk);
    const rings = [1, 0.82, 0.53, 0.18];
    const offsets = [0.012, 0.008, 0.005, 0.003];
    const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let ring = 0; ring < rings.length; ring += 1) {
      for (const [ox, oy] of outline) {
        const px = 256 + (ox - 256) * rings[ring]; const py = y + (oy - y) * rings[ring];
        const mapped = this.mapper(px, py, offsets[ring]);
        vertices.push(mapped.point.x, mapped.point.y, mapped.point.z);
        uvs.push(px / 512, 1 - py / 512);
      }
    }
    const count = outline.length;
    const center = this.mapper(256, y + height * 0.08, 0.002);
    const centerIndex = vertices.length / 3;
    vertices.push(center.point.x, center.point.y, center.point.z); uvs.push(0.5, 0.34);
    const expectedNormal = center.normal;
    const a = new Vector3().fromArray(vertices, 0);
    const b = new Vector3().fromArray(vertices, 3);
    const c = new Vector3().fromArray(vertices, count * 3);
    const winding = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).dot(expectedNormal);
    for (let ring = 0; ring < rings.length - 1; ring += 1) {
      for (let i = 0; i < count; i += 1) {
        const next = (i + 1) % count;
        const p0 = ring * count + i; const p1 = ring * count + next;
        const p2 = (ring + 1) * count + next; const p3 = (ring + 1) * count + i;
        if (winding >= 0) indices.push(p0, p1, p3, p1, p2, p3);
        else indices.push(p0, p3, p1, p1, p3, p2);
      }
    }
    const inner = (rings.length - 1) * count;
    for (let i = 0; i < count; i += 1) {
      const next = (i + 1) % count;
      if (winding >= 0) indices.push(inner + i, inner + next, centerIndex);
      else indices.push(inner + i, centerIndex, inner + next);
    }
    const cavity = new BufferGeometry();
    cavity.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    cavity.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    cavity.setIndex(indices); cavity.computeVertexNormals();
    this.rawMorphPart(cavity, this.cavityMaterial, [256, y], 'mouth');

    const toothMat = toothMaterial ?? this.material(teeth, 'teeth', radio ? '#8cff9a' : '#ffd5c2', radio ? '#ffc447' : '#ffdba0', radio ? 0.55 : emission);
    const goldMat = this.material('#f3c866', 'metal', '#fff0a8', '#ffcf58', 0.28);
    const upperCount = radio ? 11 : 8;
    for (let i = 0; i < upperCount; i += 1) {
      const t = (i + 0.5) / upperCount;
      const x = -width * 0.45 + t * width * 0.90;
      const topY = -height * 0.17 + Math.sin(t * Math.PI) * height * 0.13 - t * height * 0.06;
      const toothW = width * 0.90 / upperCount * (radio ? 0.78 : 0.84);
      const toothH = height * (radio ? 0.32 + (i % 2) * 0.055 : 0.29);
      const local: Point2[] = radio
        ? [[x - toothW * 0.5, topY], [x + toothW * 0.5, topY - 1], [x + toothW * 0.36, topY + toothH * 0.76], [x, topY + toothH], [x - toothW * 0.38, topY + toothH * 0.74]]
        : [[x - toothW * 0.5, topY], [x + toothW * 0.5, topY], [x + toothW * 0.44, topY + toothH], [x - toothW * 0.44, topY + toothH * 1.04]];
      const points = rotatePoints(local, 256, y, smirk);
      const material = goldTooth && i === upperCount - 3 ? goldMat : toothMat;
      this.morphPart(polygonShape(points), material, 0.020 + (i % 2) * 0.001, 6, [256, y], 'mouth', 0.65);
    }
    if (radio) {
      for (let i = 0; i < 8; i += 1) {
        const t = (i + 0.5) / 8; const x = -width * 0.38 + t * width * 0.76;
        const baseY = height * (0.46 + Math.sin(t * Math.PI) * 0.07);
        const w = width * 0.068; const h = height * 0.21;
        const points = rotatePoints([[x - w * 0.5, baseY], [x + w * 0.5, baseY], [x, baseY - h]], 256, y, smirk);
        this.morphPart(polygonShape(points), toothMat, 0.017, 5, [256, y], 'mouth', 0.5);
      }
    } else {
      const tongue = this.material('#a92f50', 'skin', '#ff8096');
      const tongueShape = polygonShape(rotatePoints(ellipsePoints(0, 0, width * 0.24, height * 0.14, -0.08, 20).map(([px, py]) => [px, py] as Point2), 264, y + height * 0.47, smirk));
      this.morphPart(tongueShape, tongue, 0.006, 3, [256, y], 'mouth', 0.4);
    }
    if (fangs) {
      const fangMat = this.material('#fff8e8', 'teeth', '#ffe6d4');
      for (const side of [-1, 1]) {
        const x = side * width * 0.32;
        const points = rotatePoints([[x - 11, -height * 0.02], [x + 11, 0], [x, height * 0.43]], 256, y, smirk);
        this.morphPart(polygonShape(points), fangMat, 0.026, 7, [256, y], 'mouth', 0.8);
      }
    }
    const lipPoints = [...outline, outline[0]];
    const lipMat = this.material(radio ? '#2a1119' : '#3a1728', 'skin', '#c55c78');
    this.morphPart(polygonShape(strokePoints(lipPoints, 5.5)), lipMat, 0.014, 4, [256, y], 'mouth', 0.5);
  }
}

interface EyeLayout {
  x: number; y: number; width: number; height: number; tilt?: number; sclera?: string;
  iris?: string; pupil?: string; lashes?: boolean; slit?: boolean; emission?: number; socket?: string; voidEye?: boolean; radioEyes?: boolean;
}

function addDemonEyes(rig: CharacterRig, mapper: Mapper, parent: Group, scale: [number, number, number], definition: CharacterDefinition, eyes: EyeLayout[]): void {
  const demonic = ['charlie', 'custom', 'alastor', 'lucifer', 'angel', 'husk', 'velvette', 'pentious', 'carmilla', 'zestial'].includes(definition.id);
  if (!demonic) return;
  const overlay = new Group();
  overlay.visible = false;
  parent.add(overlay);
  rig.demonOverlays.push(overlay);
  const builder = new DimensionalFaceBuilder(rig, mapper, overlay, scale);
  for (const eye of eyes) {
    const radio = definition.id === 'alastor';
    builder.eye(eye.x, eye.y, eye.width * 0.98, eye.height * 0.98, {
      sclera: radio ? '#3d030d' : definition.id === 'lucifer' ? '#fff1b8' : '#b9183c',
      iris: radio ? '#ff3d43' : definition.id === 'lucifer' ? '#ffc13b' : definition.colors.glow,
      pupil: radio ? '#ff9b55' : '#260713', slit: true, lashes: eye.lashes, tilt: eye.tilt,
      emission: radio ? 2.5 : 2.2, socket: radio ? '#19040a' : '#270713', radioEyes: radio,
    });
  }
  builder.flush();
}

/** True extruded/warped facial geometry; retained export name for rig compatibility. */
export function addIllustratedFace(
  rig: CharacterRig,
  definition: CharacterDefinition,
  headRadius: number,
  headScale: [number, number, number],
  custom?: CustomCharacterConfig,
): void {
  const id = definition.id;
  const mapper = headMapper(headRadius, id);
  const builder = new DimensionalFaceBuilder(rig, mapper, rig.headPivot, headScale);
  const eyes: EyeLayout[] = [];

  if (id === 'rosie') {
    for (const x of [166, 346]) {
      eyes.push({ x, y: 207, width: 98, height: 138, voidEye: true });
      builder.brow(x, 116, 75, x < 256 ? -0.12 : 0.12, '#6e5860', 9);
    }
    builder.nose(275); builder.mouth({ width: 130, height: 48, y: 337, closed: true, smirk: -0.04 });
  } else if (id === 'vaggie') {
    eyes.push({ x: 347, y: 204, width: 108, height: 76, iris: '#ff5f9f', lashes: true, tilt: -0.08, emission: 1.25 });
    builder.brow(347, 116, 102, -0.2, '#d9d3d0');
    const patch = builder.material('#21121f', 'fabric', '#ff77b0');
    builder.staticPart(polygonShape(ellipsePoints(164, 207, 58, 70, 0.08)), patch, 0.022, 7, 1.2);
    const xMat = builder.material('#ee629e', 'fabric', '#ff9bc5', '#ff4f9a', 0.45);
    for (const flip of [-1, 1]) builder.staticPart(polygonShape(strokePoints([[140, 207 - flip * 29], [189, 207 + flip * 30]], 12)), xMat, 0.035, 5, 0.8);
    builder.nose(278); builder.mouth({ width: 125, height: 43, y: 345, closed: true, smirk: -0.1 });
  } else if (id === 'carmilla') {
    const mask = builder.material('#554b58', 'skin', '#ff8ca1');
    builder.staticPart(polygonShape([[66,180],[150,130],[256,172],[362,130],[446,180],[396,263],[300,230],[256,246],[212,230],[116,263]]), mask, 0.001, 4, 1.2);
    for (const side of [-1, 1]) {
      const x = side < 0 ? 166 : 346;
      eyes.push({ x, y: 202, width: 116, height: 61, sclera: '#ba1f3c', iris: '#fff2e8', pupil: '#1c101b', slit: true, lashes: true, tilt: side * -0.13, emission: 2.0, socket: '#231b26' });
      builder.brow(x, 132, 98, side * -0.16, INK, 11);
    }
    builder.nose(280, '#8d7d8d'); builder.mouth({ width: 132, height: 38, y: 351, closed: true, smirk: -0.08 });
  } else if (id === 'zestial') {
    const mask = builder.material('#242e26', 'skin', '#9cff6a');
    builder.staticPart(polygonShape([[90,156],[220,118],[256,165],[292,118],[422,156],[376,270],[136,270]]), mask, 0.001, 5, 1.2);
    for (const side of [-1, 1]) {
      eyes.push({ x: side < 0 ? 172 : 340, y: 211, width: 102, height: 58, sclera: '#8acb4c', iris: '#d8ff93', pupil: '#24301f', slit: true, tilt: side * -0.08, emission: 2.0, socket: '#101710' });
      eyes.push({ x: side < 0 ? 196 : 316, y: 119, width: 58, height: 38, sclera: '#7bbd43', iris: '#ff5360', pupil: '#241015', slit: true, tilt: side * 0.06, emission: 1.8, socket: '#101710' });
    }
    builder.nose(282, '#37463b'); builder.mouth({ width: 172, height: 46, y: 351, teeth: '#d7dfc9', smirk: -0.03 });
  } else {
    const lashes = ['charlie', 'angel', 'velvette'].includes(id);
    const alastor = id === 'alastor';
    const sclera = alastor ? '#31050d' : id === 'husk' || id === 'pentious' ? '#f5d88f' : '#fff0dc';
    const iris = id === 'charlie' ? '#dca248' : alastor ? '#ff3947' : id === 'lucifer' ? '#e9b84f' : definition.colors.glow;
    const pupil = alastor ? '#ff9a52' : INK;
    const emission = alastor ? 2.5 : id === 'charlie' ? 0.55 : id === 'lucifer' ? 1.45 : 1.05;
    for (const side of [-1, 1]) {
      const x = side < 0 ? 166 : 346;
      const tilt = id === 'husk' ? side * 0.16 : alastor ? side * -0.04 : side * -0.035;
      const width = id === 'angel' ? 110 : alastor ? 110 : id === 'charlie' ? 102 : 96;
      const height = alastor ? 84 : id === 'charlie' ? 78 : 71;
      eyes.push({ x, y: 204, width, height, sclera, iris, pupil, lashes, tilt, slit: ['pentious','lucifer','husk'].includes(id), emission, socket: alastor ? '#160309' : '#4a2334', radioEyes: alastor });
      const angle = id === 'husk' ? side * 0.24 : alastor ? side * -0.16 : id === 'velvette' ? side * 0.13 : side * -0.05;
      builder.brow(x, id === 'angel' ? 146 : id === 'husk' ? 132 : 124, 94, angle, id === 'charlie' || id === 'lucifer' ? '#9b7137' : INK, alastor ? 12 : 14);
    }
    if (id === 'angel') for (const x of [213, 299]) eyes.push({ x, y: 103, width: 48, height: 39, sclera: '#f7d7e3', iris: '#ff5b98', pupil: INK, emission: 1.2 });
    if (id === 'charlie' || id === 'lucifer') {
      builder.cheek(112, 284, id === 'charlie' ? '#e97880' : '#e7867c');
      builder.cheek(400, 284, id === 'charlie' ? '#e97880' : '#e7867c');
    }
    if (id === 'husk') {
      const nose = builder.material('#4b2d32', 'skin', '#d7887c');
      builder.staticPart(polygonShape([[235,273],[277,273],[256,295]]), nose, 0.025, 8, 1.2);
    } else if (custom?.face === 'skull') {
      builder.staticPart(polygonShape([[256,263],[232,299],[280,299]]), builder.material(INK, 'eye'), 0.012, 6, 0.8);
    } else builder.nose();

    if (alastor) builder.mouth({ width: 282, height: 96, y: 342, radio: true, toothMaterial: builder.material('#d9a72f', 'teeth', '#8dff9d', '#ffc64a', 0.32) });
    else if (id === 'angel') builder.mouth({ width: 248, height: 92, y: 348, fangs: true, goldTooth: true });
    else if (id === 'charlie') builder.mouth({ width: 190, height: 83, y: 344, fangs: true });
    else if (id === 'husk') builder.mouth({ width: 160, height: 46, y: 341, closed: true, smirk: 0.05 });
    else if (id === 'velvette') builder.mouth({ width: 164, height: 55, y: 344, smirk: -0.12, goldTooth: true });
    else if (id === 'valentino') builder.mouth({ width: 206, height: 75, y: 345, goldTooth: true, fangs: true });
    else if (id === 'pentious') builder.mouth({ width: 172, height: 68, y: 347, fangs: true });
    else if (custom?.face === 'skull') builder.mouth({ width: 220, height: 65, y: 346, teeth: '#e8dcc8', radio: true });
    else builder.mouth({ width: 190, height: 75, y: 344, fangs: custom?.face === 'fangs' || id === 'lucifer', smirk: id === 'lucifer' ? -0.06 : 0 });
  }

  for (const eye of eyes) builder.eye(eye.x, eye.y, eye.width, eye.height, eye);
  builder.flush();
  addDemonEyes(rig, mapper, rig.headPivot, headScale, definition, eyes.filter((eye) => eye.y > 150 || id === 'zestial'));
}

/** Curved CRT glass plus extruded LED eyes, physical tooth silhouettes and 3D brows. */
export function addScreenFace(rig: CharacterRig, definition: CharacterDefinition, custom?: CustomCharacterConfig): void {
  const glow = custom?.glow ?? definition.colors.glow;
  const screenGeometry = new PlaneGeometry(0.72, 0.55, 24, 18);
  const position = screenGeometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i); const y = position.getY(i);
    const bulge = Math.max(0, (1 - Math.pow(x / 0.36, 2)) * (1 - Math.pow(y / 0.275, 2)));
    position.setZ(i, 0.304 + bulge * 0.036);
  }
  position.needsUpdate = true; screenGeometry.computeVertexNormals();
  const screen = rig.material('#04111d', glow, '#063347', 0.55, 'screen');
  rig.part(screenGeometry, screen, rig.headPivot, { outline: false });

  const builder = new DimensionalFaceBuilder(rig, screenMapper, rig.headPivot);
  const eyeColor = definition.id === 'vox' ? '#ff3f9f' : glow;
  const led = rig.material(eyeColor, glow, eyeColor, 3.5, 'screen');
  const socket = builder.material('#06111c', 'screen', glow);
  for (const side of [-1, 1]) {
    const x = side < 0 ? 164 : 348;
    const tilt = side * -0.16;
    builder.morphPart(polygonShape(almondPoints(x, 202, 142, 88, tilt)), socket, 0.006, 5, [x, 202], 'eye', 1.2);
    builder.morphPart(polygonShape(almondPoints(x, 202, 124, 70, tilt)), led, 0.014, 4, [x, 202], 'eye', 1.0);
    builder.brow(x, 116, 112, side * 0.18, '#050a12', 15);
    const lower = rotatePoints(quadraticPoints([-48, 9], [0, 28], [48, 5]), x, 210, tilt);
    builder.morphPart(polygonShape(strokePoints(lower, 5)), rig.glow(glow, 2.4), 0.022, 3, [x, 202], 'lid', 0.3);
  }
  const teeth = rig.material('#8cf8ff', glow, '#55eaff', 3.5, 'screen');
  builder.mouth({ width: 230, height: 74, y: 347, radio: true, smirk: -0.04, toothMaterial: teeth });
  builder.flush();
}

/** Soft painted vertical AO/gradient map, without pores, noise or gritty texture. */
export function applyPaintedGradient(rig: CharacterRig, material: import('../rendering/CelMaterial').CelMaterial, surface: 'skin' | 'hair' | 'fabric'): void {
  if (material.userData.paintedGradient) return;
  material.userData.paintedGradient = surface;
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 256;
  const context = canvas.getContext('2d')!;
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  if (surface === 'hair') {
    gradient.addColorStop(0, '#e6cbd3'); gradient.addColorStop(0.28, '#fff7f2'); gradient.addColorStop(0.72, '#f8e9e6'); gradient.addColorStop(1, '#cda9b8');
  } else if (surface === 'skin') {
    gradient.addColorStop(0, '#f3e3e3'); gradient.addColorStop(0.42, '#fffaf5'); gradient.addColorStop(1, '#e8cfd4');
  } else {
    gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(0.58, '#fbf4f0'); gradient.addColorStop(1, '#dbc8d2');
  }
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 256);
  if (surface === 'fabric') {
    const fold = context.createLinearGradient(0, 0, 64, 0);
    fold.addColorStop(0, 'rgba(62,30,52,.16)'); fold.addColorStop(0.18, 'rgba(255,255,255,0)'); fold.addColorStop(0.82, 'rgba(255,255,255,0)'); fold.addColorStop(1, 'rgba(62,30,52,.16)');
    context.fillStyle = fold; context.fillRect(0, 0, 64, 256);
  }
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter; texture.anisotropy = 4;
  rig.ownedTextures.add(texture);
  material.uniforms.uBaseMap.value = texture;
}

/** Clean pinstripe/scale tailoring over an airbrushed vertical AO gradient. */
export function applyFabricPattern(rig: CharacterRig, material: import('../rendering/CelMaterial').CelMaterial, id: CharacterDefinition['id']): void {
  applyPaintedGradient(rig, material, 'fabric');
  const source = material.uniforms.uBaseMap.value.image as HTMLCanvasElement;
  const context = source.getContext('2d')!;
  if (id === 'alastor' || id === 'vox') {
    context.strokeStyle = id === 'alastor' ? 'rgba(85,35,52,.26)' : 'rgba(45,130,150,.22)';
    context.lineWidth = id === 'alastor' ? 1.5 : 2.5;
    for (let x = 5; x < 64; x += id === 'alastor' ? 8 : 12) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 256); context.stroke(); }
  } else if (id === 'pentious') {
    context.strokeStyle = 'rgba(55,45,60,.14)'; context.lineWidth = 1.2;
    for (let y = 0; y < 270; y += 18) for (let x = -8; x < 72; x += 16) {
      context.beginPath(); context.arc(x + (Math.floor(y / 18) % 2) * 8, y, 8, 0, Math.PI); context.stroke();
    }
  }
  material.uniforms.uBaseMap.value.needsUpdate = true;
}

type NPCFaceKind = 'sinner' | 'cannibal' | 'imp' | 'enforcer' | 'exorcist';

export function addNPCFace(
  rig: CharacterRig,
  kind: NPCFaceKind,
  accent: string,
  radius: number,
  scale: [number, number, number],
): void {
  const builder = new DimensionalFaceBuilder(rig, headMapper(radius, null), rig.headPivot, scale);
  if (kind === 'exorcist') {
    const mask = builder.material('#f3eee4', 'eye', '#ffd76a');
    const black = builder.material('#010002', 'eye', '#5b4224');
    builder.staticPart(polygonShape(almondPoints(256, 218, 326, 182)), mask, 0.006, 5, 1.2);
    for (const side of [-1, 1]) {
      const x = side < 0 ? 170 : 342;
      builder.morphPart(polygonShape(almondPoints(x, 205, 104, 104, side * -0.08)), black, 0.017, 5, [x, 205], 'eye', 0.8);
      const gold = builder.material('#f2c45e', 'metal', '#fff0ae', '#ffd76a', 2.1);
      builder.morphPart(polygonShape(strokePoints([[x - 19, 180], [x + 18, 230]], 10)), gold, 0.032, 5, [x, 205], 'eye', 0.7);
      builder.morphPart(polygonShape(strokePoints([[x + 19, 180], [x - 18, 230]], 10)), gold, 0.033, 5, [x, 205], 'eye', 0.7);
    }
    builder.mouth({ width: 118, height: 34, y: 337, closed: true });
  } else if (kind === 'cannibal') {
    for (const x of [166, 346]) builder.eye(x, 207, 94, 126, { voidEye: true });
    builder.mouth({ width: 220, height: 72, y: 343, teeth: '#efe0bd', radio: true });
  } else if (kind === 'enforcer') {
    const visor = builder.material('#100d16', 'metal', accent);
    builder.staticPart(polygonShape([[83,155],[429,155],[429,247],[83,247]]), visor, 0.014, 8, 4);
    const line = rig.glow(accent, 2.1);
    builder.staticPart(polygonShape(strokePoints([[105,198],[235,187]], 9)), line, 0.027, 4, 0.5);
    builder.staticPart(polygonShape(strokePoints([[277,187],[407,198]], 9)), line, 0.027, 4, 0.5);
    builder.mouth({ width: 160, height: 42, y: 344, closed: true, smirk: -0.08 });
  } else {
    for (const side of [-1, 1]) {
      const x = side < 0 ? 166 : 346;
      builder.eye(x, 207, 110, kind === 'imp' ? 78 : 90, { sclera: kind === 'imp' ? '#f4c361' : '#f5e5dc', iris: accent, slit: kind === 'imp', tilt: side * (kind === 'imp' ? 0.18 : -0.04), emission: 0.8 });
      builder.brow(x, 126, 90, side * (kind === 'imp' ? 0.25 : -0.06));
    }
    builder.nose();
    builder.mouth({ width: kind === 'imp' ? 190 : 175, height: 70, y: 344, fangs: kind === 'imp', smirk: kind === 'imp' ? -0.08 : 0 });
  }
  builder.flush();
}

import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  ShapeUtils,
  SRGBColorSpace,
  Vector2,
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
interface EyeSurface { center: Point2; rx: number; ry: number; base: number; dome: number; }

function eyeSurfaceOffset(surface: EyeSurface, x: number, y: number, relief: number): number {
  const nx = (x - surface.center[0]) / surface.rx;
  const ny = (y - surface.center[1]) / surface.ry;
  return surface.base + surface.dome * Math.max(0, 1 - nx * nx - ny * ny) + relief;
}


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
  const segments = 28;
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

function strokePoints(points: Point2[], width: number, endTaper = 0.38): Point2[] {
  const left: Point2[] = []; const right: Point2[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const before = points[Math.max(0, i - 1)]; const after = points[Math.min(points.length - 1, i + 1)];
    const dx = after[0] - before[0]; const dy = after[1] - before[1];
    const length = Math.max(0.0001, Math.hypot(dx, dy));
    const taper = endTaper + Math.sin(i / Math.max(1, points.length - 1) * Math.PI) * (1 - endTaper);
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

function dentalShape(rootWidth: number, height: number, sharp: boolean, lower = false): Shape {
  const direction = lower ? -1 : 1;
  const shape = new Shape();
  const point = (px: number, py: number): Point2 => [px * rootWidth, py * height * direction];
  const move = (px: number, py: number) => { const [x, y] = point(px, py); shape.moveTo(x, y); };
  const line = (px: number, py: number) => { const [x, y] = point(px, py); shape.lineTo(x, y); };
  const quad = (cx: number, cy: number, px: number, py: number) => {
    const [x1, y1] = point(cx, cy); const [x2, y2] = point(px, py); shape.quadraticCurveTo(x1, y1, x2, y2);
  };
  move(-0.46, 0); line(0.46, 0);
  if (sharp) {
    quad(0.43, 0.38, 0.20, 0.72); quad(0.08, 0.91, 0, 1);
    quad(-0.08, 0.91, -0.20, 0.72); quad(-0.43, 0.38, -0.46, 0);
  } else {
    quad(0.47, 0.70, 0.34, 0.93); quad(0.16, 1.04, 0, 1.01);
    quad(-0.16, 1.04, -0.34, 0.93); quad(-0.47, 0.70, -0.46, 0);
  }
  shape.closePath();
  return shape;
}

function cubicPoint(a: Point2, b: Point2, c: Point2, d: Point2, t: number): Point2 {
  const u = 1 - t;
  return [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ];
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

function cleanClosedContour(points: Vector2[], deviationLimit = 0.16, maxSegment = 9): Vector2[] {
  const copy: Vector2[] = [];
  for (const point of points) {
    if (!copy.length || copy[copy.length - 1].distanceToSquared(point) > 1e-8) copy.push(point.clone());
  }
  if (copy.length > 2 && copy[0].distanceToSquared(copy[copy.length - 1]) < 1e-8) copy.pop();
  if (copy.length < 4) return copy;
  const simplified: Vector2[] = [];
  for (let i = 0; i < copy.length; i += 1) {
    const previous = copy[(i + copy.length - 1) % copy.length]; const point = copy[i]; const next = copy[(i + 1) % copy.length];
    const dx = next.x - previous.x; const dy = next.y - previous.y; const length = Math.hypot(dx, dy);
    const deviation = length > 1e-6 ? Math.abs(dx * (previous.y - point.y) - (previous.x - point.x) * dy) / length : 0;
    const corner = (point.x - previous.x) * (next.x - point.x) + (point.y - previous.y) * (next.y - point.y) < 0;
    if (corner || deviation > deviationLimit || point.distanceTo(previous) > maxSegment) simplified.push(point);
  }
  return simplified.length >= 3 ? simplified : copy;
}

function spaceClosedContour(points: Vector2[], minimum: number): Vector2[] {
  const spaced: Vector2[] = [];
  for (const point of points) if (!spaced.length || spaced[spaced.length - 1].distanceTo(point) >= minimum) spaced.push(point);
  while (spaced.length > 3 && spaced[0].distanceTo(spaced[spaced.length - 1]) < minimum) spaced.pop();
  return spaced.length >= 3 ? spaced : points;
}

function resampleStroke(points: Point2[], maxStep = 8): Point2[] {
  const result: Point2[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]; const b = points[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxStep));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      const point: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const last = result[result.length - 1];
      if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) > 1e-4) result.push(point);
    }
  }
  const lastPoint = points[points.length - 1]; const last = result[result.length - 1];
  if (!last || Math.hypot(lastPoint[0] - last[0], lastPoint[1] - last[1]) > 1e-4) result.push(lastPoint);
  return result;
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
    private readonly detail: 'hero' | 'crowd' = 'hero',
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

  geometry(shape: Shape, offset: number, depth = 4, bevel = 0.7, eyeSurface?: EyeSurface): BufferGeometry {
    const extracted = shape.extractPoints(this.detail === 'hero' ? 12 : 6);
    const contour = cleanClosedContour(extracted.shape);
    if (ShapeUtils.isClockWise(contour)) contour.reverse();
    const holes = extracted.holes.map((hole) => {
      const points = cleanClosedContour(hole);
      if (!ShapeUtils.isClockWise(points)) points.reverse();
      return points;
    });
    const allPoints = [...contour, ...holes.flat()];
    const faces = ShapeUtils.triangulateShape(contour, holes);
    let longestEdge = 1;
    for (const face of faces) {
      const [a, b, c] = face.map((index) => allPoints[index]);
      longestEdge = Math.max(longestEdge, a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    }
    const subdivisions = this.detail === 'hero'
      ? Math.min(8, Math.max(1, Math.ceil(longestEdge / 16)))
      : Math.min(3, Math.max(1, Math.ceil(longestEdge / 34)));
    const halfDepth = depth * DEPTH_SCALE * 0.5;
    const bevelXY = Math.max(0.05, bevel * 0.62);
    const bevelZ = Math.min(halfDepth * 0.72, bevel * DEPTH_SCALE);
    const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    const push = (x: number, y: number, z: number): number => {
      const lift = eyeSurface ? eyeSurfaceOffset(eyeSurface, x, y, offset + z) : offset + z;
      const mapped = this.mapper(x, y, lift);
      const index = vertices.length / 3;
      vertices.push(mapped.point.x, mapped.point.y, mapped.point.z);
      uvs.push(x / 512, 1 - y / 512);
      return index;
    };
    const n = subdivisions;
    for (const [ia, ib, ic] of faces) {
      const a = allPoints[ia]; let b = allPoints[ib]; let c = allPoints[ic];
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (cross < 0) { const swap = b; b = c; c = swap; }
      for (const side of [1, -1]) {
        const grid: number[][] = [];
        for (let i = 0; i <= n; i += 1) {
          const row: number[] = [];
          for (let j = 0; j <= n - i; j += 1) {
            const u = i / n; const v = j / n;
            row.push(push(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.y + (b.y - a.y) * u + (c.y - a.y) * v, side * halfDepth));
          }
          grid.push(row);
        }
        for (let i = 0; i < n; i += 1) for (let j = 0; j < n - i; j += 1) {
          const t0 = grid[i][j]; const t1 = grid[i + 1][j]; const t2 = grid[i][j + 1];
          if (side > 0) indices.push(t0, t1, t2); else indices.push(t0, t2, t1);
          if (i + j < n - 1) {
            const t3 = grid[i + 1][j + 1];
            if (side > 0) indices.push(t1, t3, t2); else indices.push(t1, t2, t3);
          }
        }
      }
    }
    const contours = [contour, ...holes];
    contours.forEach((loop) => {
      const outward = loop.map((point, index) => {
        const previous = loop[(index + loop.length - 1) % loop.length];
        const next = loop[(index + 1) % loop.length];
        const e0 = point.clone().sub(previous).normalize(); const e1 = next.clone().sub(point).normalize();
        // Outer loops are CCW and holes CW; in both cases the material's exit
        // normal is the right-hand edge normal in UV space.
        return new Vector2(e0.y + e1.y, -(e0.x + e1.x)).normalize();
      });
      const rings: number[][] = [[], [], [], []];
      for (let i = 0; i < loop.length; i += 1) {
        const nextIndex = (i + 1) % loop.length;
        for (let step = 0; step < n; step += 1) {
          const t = step / n;
          const x = loop[i].x + (loop[nextIndex].x - loop[i].x) * t;
          const y = loop[i].y + (loop[nextIndex].y - loop[i].y) * t;
          const normal = outward[i].clone().lerp(outward[nextIndex], t).normalize();
          rings[0].push(push(x, y, halfDepth));
          rings[1].push(push(x + normal.x * bevelXY, y + normal.y * bevelXY, halfDepth - bevelZ));
          rings[2].push(push(x + normal.x * bevelXY, y + normal.y * bevelXY, -halfDepth + bevelZ));
          rings[3].push(push(x, y, -halfDepth));
        }
      }
      const count = rings[0].length;
      for (let ring = 0; ring < 3; ring += 1) for (let i = 0; i < count; i += 1) {
        const next = (i + 1) % count;
        const a = rings[ring][i]; const b = rings[ring][next]; const c = rings[ring + 1][next]; const d = rings[ring + 1][i];
        // Match the UV front cap's winding; headMapper reflects UV into head space,
        // so orientClosedGeometry() subsequently turns the entire watertight shell outward.
        indices.push(a, d, b, b, d, c);
      }
    });
    const raw = new BufferGeometry();
    raw.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    raw.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    raw.setIndex(indices);
    const geometry = mergeVertices(raw, 0.000001);
    raw.dispose();
    orientClosedGeometry(geometry);
    geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    geometry.userData.facialSubdivision = subdivisions;
    return geometry;
  }

  staticPart(shape: Shape, material: Material, offset: number, depth = 4, bevel = 0.7): Mesh {
    const mesh = this.rig.part(this.geometry(shape, offset, depth, bevel), material, this.root, { outline: false });
    mesh.castShadow = false;
    return mesh;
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
      color = new Color('#000000'); profile = { roughness: 1, specular: 0, subsurface: 0, gradient: 0, rim: 0, metallic: 0, clearcoat: 0, sheen: 0 }; rim = 0;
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

  lensPart(points: Point2[], material: Material, offset: number, dome: number, center: Point2, role: ExpressionRole, eyeSurface?: EyeSurface, expressionCenter?: Point2): void {
    const first = points[0]; const last = points[points.length - 1];
    const closed = Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.001;
    const ringPoints = closed ? points.slice(0, -1) : points;
    const rings = [1, 0.82, 0.64, 0.45, 0.24];
    const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (const radius of rings) {
      for (const [x, y] of ringPoints) {
        const px = center[0] + (x - center[0]) * radius; const py = center[1] + (y - center[1]) * radius;
        const lift = eyeSurface ? eyeSurfaceOffset(eyeSurface, px, py, offset) : offset + dome * (1 - radius * radius);
        const mapped = this.mapper(px, py, lift);
        vertices.push(mapped.point.x, mapped.point.y, mapped.point.z); uvs.push(px / 512, 1 - py / 512);
      }
    }
    const centerLift = eyeSurface ? eyeSurfaceOffset(eyeSurface, center[0], center[1], offset) : offset + dome;
    const centerMapped = this.mapper(center[0], center[1], centerLift);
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
    const morphCenter = expressionCenter ? this.mapper(expressionCenter[0], expressionCenter[1], centerLift).point : centerMapped.point;
    bakeExpression(geometry, morphCenter, role);
    this.faceParts.push(geometry);
  }

  private finishSurface(vertices: number[], uvs: number[], indices: number[], material: Material, center: Point2, role: ExpressionRole, lift: number): void {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const position = geometry.getAttribute('position');
    const a = new Vector3().fromBufferAttribute(position, indices[0]);
    const b = new Vector3().fromBufferAttribute(position, indices[1]);
    const c = new Vector3().fromBufferAttribute(position, indices[2]);
    const expected = this.mapper(center[0], center[1], lift).normal;
    if (b.sub(a).cross(c.sub(a)).dot(expected) < 0) {
      for (let i = 0; i < indices.length; i += 3) { const swap = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = swap; }
    }
    geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    this.attachFaceAttributes(geometry, material);
    bakeExpression(geometry, this.mapper(center[0], center[1], lift).point, role);
    this.faceParts.push(geometry);
  }

  /** Curved open relief strip: no sliver-producing polygon triangulation or hidden back shell. */
  strokePart(points: Point2[], width: number, material: Material, offset: number, depth: number, center: Point2, role: ExpressionRole, endTaper = 0.38, eyeSurface?: EyeSurface): void {
    const line = resampleStroke(points); const columns = 4; const stride = columns + 1;
    const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    const relief = depth * DEPTH_SCALE * 0.62;
    for (let i = 0; i < line.length; i += 1) {
      const before = line[Math.max(0, i - 1)]; const after = line[Math.min(line.length - 1, i + 1)];
      const dx = after[0] - before[0]; const dy = after[1] - before[1]; const length = Math.max(1e-5, Math.hypot(dx, dy));
      const taper = endTaper + Math.sin(i / Math.max(1, line.length - 1) * Math.PI) * (1 - endTaper);
      const nx = -dy / length * width * 0.5 * taper; const ny = dx / length * width * 0.5 * taper;
      for (let column = 0; column <= columns; column += 1) {
        const u = column / columns * 2 - 1;
        const x = line[i][0] + nx * u; const y = line[i][1] + ny * u;
        const crown = relief * (1 - u * u);
        const lift = eyeSurface ? eyeSurfaceOffset(eyeSurface, x, y, offset + crown) : offset + crown;
        const mapped = this.mapper(x, y, lift);
        vertices.push(mapped.point.x, mapped.point.y, mapped.point.z); uvs.push(x / 512, 1 - y / 512);
      }
    }
    for (let row = 0; row < line.length - 1; row += 1) for (let column = 0; column < columns; column += 1) {
      const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
      indices.push(a, b, d, b, c, d);
    }
    this.finishSurface(vertices, uvs, indices, material, center, role, offset + relief);
  }

  /** Rounded lip/ring surface with matching inner and outer loops and a domed cross-section. */
  loopPart(points: Point2[], width: number, material: Material, offset: number, depth: number, center: Point2, role: ExpressionRole): void {
    const loop = cleanClosedContour(points.map(([x, y]) => new Vector2(x, y)), 0.05, 100);
    let area = 0;
    for (let i = 0; i < loop.length; i += 1) { const a = loop[i]; const b = loop[(i + 1) % loop.length]; area += a.x * b.y - b.x * a.y; }
    if (area < 0) loop.reverse();
    const columns = 4; const stride = columns + 1; const relief = depth * DEPTH_SCALE * 0.62;
    const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let i = 0; i < loop.length; i += 1) {
      const previous = loop[(i + loop.length - 1) % loop.length]; const point = loop[i]; const next = loop[(i + 1) % loop.length];
      const e0 = point.clone().sub(previous).normalize(); const e1 = next.clone().sub(point).normalize();
      const outward = new Vector2(e0.y + e1.y, -(e0.x + e1.x));
      if (outward.lengthSq() < 1e-8) outward.set(e1.y, -e1.x); else outward.normalize();
      for (let column = 0; column <= columns; column += 1) {
        const u = column / columns * 2 - 1;
        const x = point.x + outward.x * width * 0.5 * u; const y = point.y + outward.y * width * 0.5 * u;
        const mapped = this.mapper(x, y, offset + relief * (1 - u * u));
        vertices.push(mapped.point.x, mapped.point.y, mapped.point.z); uvs.push(x / 512, 1 - y / 512);
      }
    }
    for (let row = 0; row < loop.length; row += 1) for (let column = 0; column < columns; column += 1) {
      const nextRow = (row + 1) % loop.length;
      const a = row * stride + column; const b = a + 1; const d = nextRow * stride + column; const c = d + 1;
      indices.push(a, b, d, b, c, d);
    }
    this.finishSurface(vertices, uvs, indices, material, center, role, offset + relief);
  }

  morphPart(shape: Shape, material: Material, offset: number, depth: number, center: Point2, role: ExpressionRole, bevel = 0.7, eyeSurface?: EyeSurface): void {
    const geometry = this.geometry(shape, offset, depth, bevel, eyeSurface);
    this.attachFaceAttributes(geometry, material);
    const centerLift = eyeSurface ? eyeSurfaceOffset(eyeSurface, center[0], center[1], offset) : offset;
    bakeExpression(geometry, this.mapper(center[0], center[1], centerLift).point, role);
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
    mesh.castShadow = false;
    mesh.userData.expressMorphIndex = 0;
    mesh.userData.blinkMorphIndex = 1;
    mesh.updateMorphTargets();
    this.rig.expressionMeshes.push(mesh);
  }

  eye(x: number, y: number, width: number, height: number, options: {
    sclera?: string; iris?: string; pupil?: string; tilt?: number; lashes?: boolean;
    slit?: boolean; look?: number; emission?: number; socket?: string; voidEye?: boolean; radioEyes?: boolean; gloss?: boolean; irisScale?: number;
  } = {}): void {
    const {
      sclera = '#fff0df', iris = '#db4662', pupil = INK, tilt = 0, lashes = false,
      slit = false, look = 0, emission = 1.0, socket = '#4a2334', voidEye = false, radioEyes = false, gloss = true, irisScale = 1,
    } = options;
    const socketMat = voidEye || radioEyes ? this.cavityMaterial : this.material(socket, 'eye', iris);
    const socketOutline = almondPoints(x, y, width * (radioEyes ? 1.12 : 1.055), height * (radioEyes ? 1.17 : 1.09), tilt);
    this.lensPart(socketOutline, socketMat, 0.0035, 0.002, [x, y], 'eye');
    const eyeCenter: Point2 = [x + look, y];
    const cornea: EyeSurface = { center: [x, y], rx: width * 0.50, ry: height * 0.72, base: 0.010, dome: 0.034 };
    if (voidEye) {
      const dot = this.material('#fff0d2', 'eye', iris, '#ffe8b4', 1.05);
      this.lensPart(ellipsePoints(x + 3, y - 2, height * 0.045, height * 0.080), dot, 0.018, 0.003, [x + 3, y - 2], 'eye');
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
      const limbalMat = this.material(new Color(iris).multiplyScalar(0.34).getStyle(), 'eye', iris, iris, emission * 0.22);
      const irisMat = this.material(iris, 'eye', iris, iris, emission);
      const pupilMat = this.material(pupil, 'eye', iris);
      const shineMat = this.rig.glow('#fffaf0', 1.45);
      this.lensPart(almondPoints(x, y, width, height, tilt), scleraMat, 0, 0, [x, y], 'eye', cornea, [x, y]);
      const irisX = x + look;
      this.lensPart(ellipsePoints(irisX, y + height * 0.025, height * 0.305 * irisScale, height * 0.372 * irisScale, tilt, 36), limbalMat, 0.0014, 0, [irisX, y], 'eye', cornea, [x, y]);
      this.lensPart(ellipsePoints(irisX, y + height * 0.025, height * 0.274 * irisScale, height * 0.338 * irisScale, tilt, 36), irisMat, 0.0027, 0, [irisX, y], 'eye', cornea, [x, y]);
      this.lensPart(ellipsePoints(irisX, y + height * 0.035, height * (slit ? 0.058 : 0.125) * irisScale, height * 0.275 * irisScale, tilt, 28), pupilMat, 0.0042, 0, [irisX, y], 'eye', cornea, [x, y]);
      if (gloss) this.lensPart(ellipsePoints(irisX - height * 0.10, y - height * 0.13, height * 0.040, height * 0.054, tilt, 20), shineMat, 0.0062, 0, [irisX - height * 0.1, y - height * 0.13], 'eye', cornea, [x, y]);
    }
    const almond = almondPoints(0, 0, width, height, 0);
    const half = (almond.length - 1) / 2;
    const lidPoints = rotatePoints(almond.slice(0, half + 1), x, y, tilt);
    const lowerPoints = rotatePoints(almond.slice(half), x, y, tilt);
    const lidMat = this.material(INK, 'hair', '#4b1a35');
    const lowerLidMat = this.material(radioEyes ? '#4b0c19' : '#71384a', 'skin', '#d7838e');
    const curvedLids = !voidEye && !radioEyes;
    this.strokePart(lidPoints, lashes ? 10 : 8.5, lidMat, curvedLids ? 0.007 : 0.048, 5, [x, y], 'lid', 0.38, curvedLids ? cornea : undefined);
    this.strokePart(lowerPoints, 4.2, lowerLidMat, curvedLids ? 0.005 : 0.042, 4, [x, y], 'lid', 0.38, curvedLids ? cornea : undefined);
    if (lashes) {
      const side = x < 256 ? -1 : 1;
      for (let i = 0; i < 3; i += 1) {
        const lx = x + side * (width * 0.35 + i * 7); const ly = y - height * (0.22 - i * 0.08);
        const lash: Point2[] = [[lx, ly], [lx + side * (16 - i * 2), ly - 17 + i * 4]];
        this.strokePart(lash, 6.0, lidMat, curvedLids ? 0.008 : 0.049, 4, [x, y], 'lid', 0.38, curvedLids ? cornea : undefined);
      }
    }
  }

  brow(x: number, y: number, width: number, angle: number, color = INK, thickness = 13): void {
    const curve = quadraticPoints([-width * 0.5, 4], [0, -11], [width * 0.5, 0], 24);
    const points = rotatePoints(curve, x, y, angle);
    const material = this.material(color, 'hair', '#6c2949');
    this.lensPart(strokePoints(points, thickness, 0.08), material, 0.0035, 0.0085, [x, y], 'brow');
  }

  nose(y = 278, color?: string): void {
    // Bridge, tip, alar volume and nostril depressions live in createHeadGeometry().
    // Only two recessed warm occlusion accents are needed on the facial layer.
    const nostrilColor = color ? new Color(color).multiplyScalar(0.34).getStyle() : '#4b2732';
    const material = this.material(nostrilColor, 'teeth', '#6c3545');
    const offsetY = y - 278;
    for (const side of [-1, 1]) {
      const x = 257 + side * 13;
      const curve = quadraticPoints([x - 4, 287 + offsetY], [x, 291 + offsetY], [x + 4, 288 + offsetY], 8);
      this.staticPart(polygonShape(strokePoints(curve, 3.0)), material, 0.0012, 1.2, 0.3);
    }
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
      this.strokePart(curve, 9, lip, 0.014, 5, [256, y], 'mouth');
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
    const outline = rotatePoints([...top, ...bottom.slice(0, -1)], 256, y, smirk);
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
    this.rawMorphPart(cavity, this.material(radio ? '#180308' : '#280a18', 'mouth', '#6c2338'), [256, y], 'mouth');

    const toothMat = toothMaterial ?? this.material(teeth, 'teeth', radio ? '#8cff9a' : '#ffd5c2', radio ? '#ffc447' : '#ffdba0', radio ? 0.18 : emission);
    const goldMat = this.material('#f3c866', 'metal', '#fff0a8', '#ffcf58', 0.20);
    const placeTooth = (
      root: Point2, tangent: Point2, toothW: number, toothH: number, sharp: boolean,
      lower: boolean, material: Material, offset: number,
    ) => {
      const archAngle = Math.atan2(tangent[1], tangent[0]);
      const cos = Math.cos(smirk); const sin = Math.sin(smirk);
      const worldRoot: Point2 = [256 + root[0] * cos - root[1] * sin, y + root[0] * sin + root[1] * cos];
      const points = (dentalShape(toothW, toothH, sharp, lower).getPoints(10) as Vector2[]).map((point) => {
        const lx = point.x * Math.cos(archAngle) - point.y * Math.sin(archAngle);
        const ly = point.x * Math.sin(archAngle) + point.y * Math.cos(archAngle);
        return [worldRoot[0] + lx * cos - ly * sin, worldRoot[1] + lx * sin + ly * cos] as Point2;
      });
      const contour = spaceClosedContour(cleanClosedContour(points.map(([px, py]) => new Vector2(px, py)), 0.12, 100), 1.4);
      const toothCenter = contour.reduce((sum, point) => sum.add(point), new Vector2()).multiplyScalar(1 / contour.length);
      this.lensPart(contour.map((point) => [point.x, point.y] as Point2), material, offset, (sharp ? 2.4 : 1.9) * DEPTH_SCALE * 0.62,
        [toothCenter.x, toothCenter.y], 'mouth', undefined, [256, y]);
    };
    const upperCount = radio ? 12 : 10;
    const upperA: Point2 = [-width * 0.5, -height * 0.20]; const upperB: Point2 = [0, height * 0.08]; const upperC: Point2 = [width * 0.5, -height * 0.28];
    const lowerA: Point2 = [-width * 0.5, -height * 0.20]; const lowerB: Point2 = [-width * 0.32, height * 0.84];
    const lowerC: Point2 = [width * 0.38, height * 0.78]; const lowerD: Point2 = [width * 0.5, -height * 0.28];
    const lowerYAtX = (x: number): number => {
      let previous = cubicPoint(lowerA, lowerB, lowerC, lowerD, 0);
      for (let sample = 1; sample <= 32; sample += 1) {
        const current = cubicPoint(lowerA, lowerB, lowerC, lowerD, sample / 32);
        if (current[0] >= x) {
          const blend = Math.max(0, Math.min(1, (x - previous[0]) / Math.max(0.001, current[0] - previous[0])));
          return previous[1] + (current[1] - previous[1]) * blend;
        }
        previous = current;
      }
      return previous[1];
    };
    const upperYAtX = (x: number): number => {
      const t = Math.max(0, Math.min(1, x / width + 0.5)); const u = 1 - t;
      return u * u * upperA[1] + 2 * u * t * upperB[1] + t * t * upperC[1];
    };
    for (let i = 0; i < upperCount; i += 1) {
      const unit = (i + 0.5) / upperCount;
      const margin = radio ? 0.075 : 0.09; const t = margin + unit * (1 - margin * 2); const u = 1 - t;
      const root: Point2 = [
        u * u * upperA[0] + 2 * u * t * upperB[0] + t * t * upperC[0],
        u * u * upperA[1] + 2 * u * t * upperB[1] + t * t * upperC[1] - 0.9,
      ];
      const tangent: Point2 = [2 * u * (upperB[0] - upperA[0]) + 2 * t * (upperC[0] - upperB[0]), 2 * u * (upperB[1] - upperA[1]) + 2 * t * (upperC[1] - upperB[1])];
      const canine = !radio && fangs && (i === 2 || i === upperCount - 3);
      const central = 1 - Math.abs(unit - 0.5) * 2;
      const toothW = width * 0.84 / upperCount * (radio ? 0.87 : 0.88 + central * 0.14);
      const desiredHeight = height * (radio ? 0.30 + central * 0.025 : canine ? 0.365 : 0.255 + central * 0.030);
      const opening = Math.max(4, lowerYAtX(root[0]) - root[1]);
      const toothH = Math.min(desiredHeight, opening * (radio ? 0.50 : canine ? 0.62 : 0.44));
      const material = goldTooth && i === upperCount - 3 ? goldMat : toothMat;
      placeTooth(root, tangent, toothW, toothH, radio || canine, false, material, 0.014 + central * 0.0018);
    }
    const lowerCount = radio ? 10 : 8;
    for (let i = 0; i < lowerCount; i += 1) {
      const unit = (i + 0.5) / lowerCount;
      const margin = radio ? 0.12 : 0.16; const t = margin + unit * (1 - margin * 2); const u = 1 - t;
      const point = cubicPoint(lowerA, lowerB, lowerC, lowerD, t); point[1] -= 0.8;
      const tangent: Point2 = [
        3 * u * u * (lowerB[0] - lowerA[0]) + 6 * u * t * (lowerC[0] - lowerB[0]) + 3 * t * t * (lowerD[0] - lowerC[0]),
        3 * u * u * (lowerB[1] - lowerA[1]) + 6 * u * t * (lowerC[1] - lowerB[1]) + 3 * t * t * (lowerD[1] - lowerC[1]),
      ];
      const toothW = width * (radio ? 0.72 : 0.64) / lowerCount * 0.86;
      const desiredHeight = height * (radio ? 0.185 + Math.sin(unit * Math.PI) * 0.018 : 0.145 + Math.sin(unit * Math.PI) * 0.020);
      const opening = Math.max(4, point[1] - upperYAtX(point[0]));
      const toothH = Math.min(desiredHeight, opening * (radio ? 0.36 : 0.28));
      placeTooth(point, tangent, toothW, toothH, radio, true, toothMat, 0.0125);
    }
    if (!radio) {
      const tongue = this.material('#8f2947', 'skin', '#d86982');
      const tongueCenter: Point2 = [264, y + height * 0.40];
      const tonguePoints = rotatePoints(ellipsePoints(0, 0, width * 0.18, height * 0.09, -0.08, 24), tongueCenter[0], tongueCenter[1], smirk);
      this.lensPart(tonguePoints, tongue, 0.007, 0.0035, tongueCenter, 'mouth', undefined, [256, y]);
    }
    const lipMat = this.material(radio ? '#2a1119' : '#3a1728', 'skin', '#c55c78');
    this.loopPart(outline, 3.4, lipMat, 0.0135, 3, [256, y], 'mouth');
  }
}

interface EyeLayout {
  x: number; y: number; width: number; height: number; tilt?: number; sclera?: string;
  iris?: string; pupil?: string; lashes?: boolean; slit?: boolean; emission?: number; socket?: string; voidEye?: boolean; radioEyes?: boolean; gloss?: boolean; irisScale?: number;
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
    builder.mouth({ width: 132, height: 42, y: 340, radio: true, smirk: -0.025, toothMaterial: builder.material('#f0c4cd', 'teeth', '#ffdbe0') });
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
      eyes.push({ x, y: 202, width: 116, height: 61, sclera: '#ba1f3c', iris: '#fff2e8', pupil: '#1c101b', slit: true, lashes: true, tilt: side * -0.13, emission: 1.15, socket: '#231b26', gloss: false });
      builder.brow(x, 132, 98, side * -0.16, INK, 11);
    }
    builder.nose(280, '#8d7d8d'); builder.mouth({ width: 132, height: 38, y: 351, closed: true, smirk: -0.08 });
  } else if (id === 'zestial') {
    const mask = builder.material('#242e26', 'skin', '#9cff6a');
    builder.staticPart(polygonShape([[90,156],[220,118],[256,165],[292,118],[422,156],[376,270],[136,270]]), mask, 0.001, 5, 1.2);
    for (const side of [-1, 1]) {
      eyes.push({ x: side < 0 ? 172 : 340, y: 211, width: 102, height: 58, sclera: '#8acb4c', iris: '#d8ff93', pupil: '#24301f', slit: true, tilt: side * -0.08, emission: 1.35, socket: '#101710', gloss: false });
      eyes.push({ x: side < 0 ? 196 : 316, y: 119, width: 58, height: 38, sclera: '#7bbd43', iris: '#ff5360', pupil: '#241015', slit: true, tilt: side * 0.06, emission: 1.25, socket: '#101710', gloss: false });
    }
    builder.nose(282, '#37463b'); builder.mouth({ width: 172, height: 46, y: 351, teeth: '#d7dfc9', smirk: -0.03 });
  } else {
    const lashes = ['charlie', 'angel', 'velvette'].includes(id);
    const alastor = id === 'alastor';
    const sclera = alastor ? '#26050c' : id === 'velvette' ? '#b92142' : id === 'charlie' || id === 'husk' || id === 'pentious' ? '#f5d77d' : '#fff0dc';
    const iris = id === 'charlie' ? '#e53d48' : id === 'velvette' ? '#fff4e8' : id === 'pentious' ? '#efc74e' : alastor ? '#b91c31' : id === 'lucifer' ? '#e9b84f' : definition.colors.glow;
    const pupil = alastor ? '#170208' : id === 'pentious' ? '#b51f3c' : id === 'velvette' ? '#1b0710' : INK;
    const emission = alastor ? 0.14 : id === 'charlie' ? 0.28 : id === 'velvette' ? 0.38 : id === 'pentious' ? 0.55 : id === 'lucifer' ? 1.45 : 1.05;
    for (const side of [-1, 1]) {
      const x = side < 0 ? 166 : 346;
      const tilt = id === 'husk' ? side * 0.16 : alastor ? side * -0.13 : side * -0.035;
      const width = id === 'angel' ? 110 : alastor ? 112 : id === 'pentious' ? 102 : 96;
      const height = alastor ? 58 : id === 'charlie' || id === 'pentious' ? 74 : 71;
      eyes.push({ x, y: 204, width, height, sclera, iris, pupil, lashes, tilt, slit: ['pentious','lucifer','husk','velvette'].includes(id), emission, socket: alastor ? '#100207' : '#4a2334', radioEyes: false, gloss: !alastor, irisScale: id === 'charlie' ? 0.62 : 1 });
      const angle = id === 'husk' ? side * 0.24 : alastor ? side * -0.16 : id === 'velvette' ? side * 0.13 : side * -0.05;
      builder.brow(x, id === 'angel' ? 146 : id === 'husk' ? 132 : 124, 94, angle, id === 'charlie' ? '#4a2930' : id === 'lucifer' ? '#9b7137' : INK, alastor ? 12 : id === 'charlie' ? 10 : 14);
    }
    if (id === 'angel') for (const x of [213, 299]) eyes.push({ x, y: 103, width: 48, height: 39, sclera: '#f7d7e3', iris: '#ff5b98', pupil: INK, emission: 1.2 });
    if (id === 'charlie') {
      builder.staticPart(polygonShape([[251,278],[262,278],[256,287]]), builder.material('#d7b5b2', 'skin', '#ffc2c5'), 0.006, 2.2, 0.35);
    }
    if (alastor) {
      const deerNose = builder.material('#2a0710', 'skin', '#a9364c');
      builder.staticPart(polygonShape([[239,265],[273,265],[266,279],[256,284],[246,279]]), deerNose, 0.044, 5, 0.9);
    }
    if (id === 'husk') {
      const nose = builder.material('#4b2d32', 'skin', '#d7887c');
      builder.staticPart(polygonShape([[235,273],[277,273],[256,295]]), nose, 0.025, 8, 1.2);
    } else if (custom?.face === 'skull') {
      builder.staticPart(polygonShape([[256,263],[232,299],[280,299]]), builder.material(INK, 'eye'), 0.012, 6, 0.8);
    } else if (!alastor && id !== 'charlie' && id !== 'lucifer') builder.nose();

    if (alastor) builder.mouth({ width: 282, height: 96, y: 342, radio: true, toothMaterial: builder.material('#d9a72f', 'teeth', '#8dff9d', '#ffc64a', 0.32) });
    else if (id === 'angel') builder.mouth({ width: 248, height: 92, y: 348, fangs: true, goldTooth: true });
    else if (id === 'charlie') builder.mouth({ width: 168, height: 70, y: 348, fangs: true, smirk: 0.025 });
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
  const screen = rig.material('#07334d', glow, '#062a42', 0.16, 'screen');
  rig.part(screenGeometry, screen, rig.headPivot, { outline: false });

  const builder = new DimensionalFaceBuilder(rig, screenMapper, rig.headPivot);
  const eyeColor = definition.id === 'vox' ? '#ff3f9f' : glow;
  const led = rig.material(eyeColor, glow, eyeColor, definition.id === 'vox' ? 0.38 : 1.1, 'screen');
  const socket = builder.material('#06111c', 'screen', glow);
  for (const side of [-1, 1]) {
    const x = side < 0 ? 164 : 348;
    const tilt = side * -0.16;
    builder.lensPart(almondPoints(x, 202, 142, 88, tilt), socket, 0.006, 0.010, [x, 202], 'eye');
    builder.lensPart(almondPoints(x, 202, 124, 70, tilt), led, 0.014, 0.010, [x, 202], 'eye');
    builder.brow(x, 132, 116, side * 0.22, '#02050b', 21);
    const lower = rotatePoints(quadraticPoints([-48, 9], [0, 28], [48, 5]), x, 210, tilt);
    builder.strokePart(lower, 5, rig.glow(glow, 0.85), 0.022, 3, [x, 202], 'lid');
  }
  const teeth = rig.material('#72e9f4', glow, '#36cbdc', definition.id === 'vox' ? 0.32 : 1.1, 'screen');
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
  const builder = new DimensionalFaceBuilder(rig, headMapper(radius, 'charlie'), rig.headPivot, scale, 'crowd');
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

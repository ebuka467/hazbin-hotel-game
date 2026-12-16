import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Shape,
  ShapeUtils,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CharacterId } from '../types';

interface HeadProfile {
  chin: number;
  jaw: number;
  crown: number;
  cheek: number;
  snout: number;
}

const HEAD_PROFILES: Partial<Record<CharacterId, HeadProfile>> = {
  charlie: { chin: 0.64, jaw: 0.98, crown: 0.97, cheek: 1.02, snout: 0.008 },
  alastor: { chin: 0.48, jaw: 1.045, crown: 0.90, cheek: 1.05, snout: 0.055 },
  lucifer: { chin: 0.62, jaw: 0.99, crown: 0.92, cheek: 1.02, snout: 0.025 },
  carmilla: { chin: 0.43, jaw: 1.10, crown: 0.90, cheek: 0.99, snout: 0.012 },
  zestial: { chin: 0.42, jaw: 1.16, crown: 0.87, cheek: 0.92, snout: 0.05 },
  vaggie: { chin: 0.52, jaw: 1.04, crown: 0.94, cheek: 1, snout: 0.015 },
  angel: { chin: 0.50, jaw: 1.035, crown: 0.97, cheek: 1.07, snout: 0.035 },
  husk: { chin: 0.58, jaw: 1.02, crown: 0.95, cheek: 1.10, snout: 0.10 },
  pentious: { chin: 0.44, jaw: 1.02, crown: 0.98, cheek: 1.02, snout: 0.12 },
  velvette: { chin: 0.52, jaw: 1.035, crown: 0.95, cheek: 1.02, snout: 0.015 },
  valentino: { chin: 0.46, jaw: 1.07, crown: 0.92, cheek: 1.04, snout: 0.025 },
  rosie: { chin: 0.58, jaw: 1.02, crown: 0.96, cheek: 1.04, snout: 0.012 },
};

const DEFAULT_PROFILE: HeadProfile = { chin: 0.50, jaw: 1.045, crown: 0.94, cheek: 1.02, snout: 0.018 };
const PHI_START = Math.PI / 2 - 1.18;
const gaussian = (x: number, y: number): number => Math.exp(-(x * x + y * y));

/** Shared skull deformation used by both the head and every warped facial layer. */
export function sculptHeadPoint<T extends { x: number; y: number; z: number }>(point: T, radius: number, id: CharacterId, cavities = false): T {
  const profile = HEAD_PROFILES[id] ?? DEFAULT_PROFILE;
  let { x, y, z } = point;
  const ny = y / radius;
  const front = Math.max(0, z / radius);
  let width = profile.cheek;
  if (ny < -0.10) {
    const t = Math.min(1, (-ny - 0.10) / 0.90);
    // A soft jaw angle leading into a narrow, rounded chin rather than a cone.
    width *= 1 + (profile.chin / profile.cheek - 1) * Math.pow(t, 1.38);
    width *= 1 + Math.exp(-Math.pow((t - 0.42) / 0.24, 2)) * 0.055;
    y *= 1 + (profile.jaw - 1) * t;
    z += radius * profile.snout * t * front;
  } else if (ny > 0.40) {
    const t = Math.min(1, (ny - 0.40) / 0.60);
    width *= 1 + (profile.crown / profile.cheek - 1) * t;
  }
  x *= width;
  if (Math.abs(ny - 0.01) < 0.22) x *= 1.018;
  z *= id === 'zestial' ? 0.91 : 0.965;

  if (cavities && front > 0.22) {
    const phi = Math.atan2(point.z, -point.x);
    const theta = Math.acos(Math.max(-1, Math.min(1, point.y / radius)));
    const px = (phi - PHI_START) / 2.36 * 512;
    const py = (theta - 0.62) / 1.98 * 512;
    let socketDepth = 0;
    let browRidge = 0;
    for (const eyeX of [166, 346]) {
      socketDepth = Math.max(socketDepth, gaussian((px - eyeX) / 62, (py - 207) / 55));
      browRidge = Math.max(browRidge, gaussian((px - eyeX) / 68, (py - 157) / 23));
    }
    const bridge = gaussian((px - 256) / 15, (py - 250) / 50);
    const noseTip = gaussian((px - 258) / 20, (py - 281) / 17);
    const noseWings = gaussian((px - 240) / 13, (py - 285) / 11) + gaussian((px - 274) / 13, (py - 285) / 11);
    const nostrilCuts = gaussian((px - 244) / 6, (py - 289) / 5) + gaussian((px - 270) / 6, (py - 289) / 5);
    const cheeks = gaussian((px - 190) / 54, (py - 278) / 42) + gaussian((px - 322) / 54, (py - 278) / 42);
    const muzzle = gaussian((px - 256) / 90, (py - 333) / 50);
    const chin = gaussian((px - 256) / 48, (py - 398) / 30);
    const mouthWidth = id === 'alastor' ? 150 : 112;
    const mouthDepth = gaussian((px - 256) / mouthWidth, (py - 342) / 54);
    const deer = id === 'alastor';
    const princess = id === 'charlie' || id === 'lucifer';
    const noseScale = deer ? 0.20 : id === 'charlie' ? 0.05 : id === 'rosie' ? 0 : princess ? 0.42 : 1;
    const sculpt = browRidge * (deer ? 0.010 : princess ? 0.010 : 0.020) + (bridge * 0.095 + noseTip * 0.155 + noseWings * 0.060) * noseScale
      + cheeks * (deer || princess ? 0.010 : 0.022) + muzzle * (deer ? 0.045 : princess ? 0 : 0.018) + chin * (deer ? 0.010 : 0.022)
      - socketDepth * (deer ? 0.042 : princess ? 0.026 : 0.048) - mouthDepth * (princess ? 0 : deer ? 0.025 : 0.072) - nostrilCuts * (deer || princess ? 0 : 0.042);
    z += radius * sculpt * Math.pow(front, 0.65);
  }
  point.x = x; point.y = y; point.z = z;
  return point;
}

function addCavityAttribute(geometry: BufferGeometry, values?: Float32Array): BufferGeometry {
  if (!geometry.getAttribute('aCavity')) {
    geometry.setAttribute('aCavity', new Float32BufferAttribute(values ?? new Float32Array(geometry.getAttribute('position').count), 1));
  }
  return geometry;
}

export function sculptHeadGeometry<T extends BufferGeometry>(geometry: T, radius: number, id: CharacterId, cavities = false, complexion = true): T {
  const position = geometry.getAttribute('position');
  const point = { x: 0, y: 0, z: 0 };
  const cavity = new Float32Array(position.count);
  const colors = new Float32Array(position.count * 3); colors.fill(1);
  for (let i = 0; i < position.count; i += 1) {
    point.x = position.getX(i); point.y = position.getY(i); point.z = position.getZ(i);
    sculptHeadPoint(point, radius, id, cavities);
    position.setXYZ(i, point.x, point.y, point.z);
    if (complexion && id === 'alastor') {
      colors[i * 3] = 0.76; colors[i * 3 + 1] = 0.60; colors[i * 3 + 2] = 0.62;
    }
    if (point.z > radius * 0.35) {
      const phi = Math.atan2(point.z, -point.x);
      const theta = Math.acos(Math.max(-1, Math.min(1, point.y / radius)));
      const px = (phi - PHI_START) / 2.36 * 512;
      const py = (theta - 0.62) / 1.98 * 512;
      let eyeAO = 0;
      for (const eyeX of [166, 346]) eyeAO = Math.max(eyeAO, gaussian((px - eyeX) / 65, (py - 205) / 58));
      const mouthAO = gaussian((px - 256) / 118, (py - 342) / 56);
      const noseAO = gaussian((px - 256) / 24, (py - 291) / 12);
      const princess = id === 'charlie' || id === 'lucifer';
      cavity[i] = Math.min(0.52, eyeAO * (princess ? 0.15 : 0.24) + mouthAO * (princess ? 0 : id === 'alastor' ? 0.12 : 0.28) + noseAO * (princess || id === 'alastor' ? 0.02 : 0.16));
      if (complexion && id === 'alastor') {
        const muzzleMask = Math.min(1, Math.pow(gaussian((px - 256) / 35, (py - 286) / 72), 1.4));
        colors[i * 3] = 0.76 + muzzleMask * 0.24;
        colors[i * 3 + 1] = 0.60 + muzzleMask * 0.38;
        colors[i * 3 + 2] = 0.62 + muzzleMask * 0.33;
      }
      if (complexion && (id === 'charlie' || id === 'lucifer' || id === 'vaggie' || id === 'velvette')) {
        const blush = Math.min(0.82, (gaussian((px - 140) / 30, (py - 282) / 28) + gaussian((px - 372) / 30, (py - 282) / 28)) * 0.86);
        const noseWarmth = gaussian((px - 258) / 24, (py - 280) / 20) * 0.16;
        colors[i * 3] = 1 - blush * 0.07;
        colors[i * 3 + 1] = 1 - blush * 0.72 - noseWarmth * 0.10;
        colors[i * 3 + 2] = 1 - blush * 0.68 - noseWarmth * 0.10;
      }
    }
  }
  position.needsUpdate = true;
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  addCavityAttribute(geometry, cavity);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.userData.sculpt = 'subdivision-anatomical-head';
  return geometry;
}

export function createHeadGeometry(radius: number, id: CharacterId, detail: 'hero' | 'crowd' = 'hero', complexion = true): SphereGeometry {
  const segments = detail === 'hero' ? 72 : 40;
  const rings = detail === 'hero' ? 52 : 28;
  return sculptHeadGeometry(new SphereGeometry(radius, segments, rings), radius, id, true, complexion);
}

type Key = [number, number, number, number?, number?, number?];
interface SampledKey { rx: number; rz: number; cx: number; cz: number; power: number; }

function sampleKeys(keys: Key[], t: number): SampledKey {
  let index = keys.length - 2;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (t <= keys[i + 1][0]) { index = i; break; }
  }
  const at = (i: number): Key => keys[Math.max(0, Math.min(keys.length - 1, i))];
  const k0 = at(index - 1); const k1 = at(index); const k2 = at(index + 1); const k3 = at(index + 2);
  const span = Math.max(0.0001, k2[0] - k1[0]);
  const local = Math.max(0, Math.min(1, (t - k1[0]) / span));
  const t2 = local * local; const t3 = t2 * local;
  const h00 = 2 * t3 - 3 * t2 + 1; const h10 = t3 - 2 * t2 + local;
  const h01 = -2 * t3 + 3 * t2; const h11 = t3 - t2;
  const value = (column: number): number => {
    const p0 = k0[column] ?? 0; const p1 = k1[column] ?? 0; const p2 = k2[column] ?? 0; const p3 = k3[column] ?? 0;
    const m1 = (p2 - p0) / Math.max(0.0001, k2[0] - k0[0]);
    const m2 = (p3 - p1) / Math.max(0.0001, k3[0] - k1[0]);
    return h00 * p1 + h10 * span * m1 + h01 * p2 + h11 * span * m2;
  };
  return { rx: Math.max(0.001, value(1)), rz: Math.max(0.001, value(2)), cx: value(3), cz: value(4), power: Math.max(1.6, value(5) || 2) };
}

function signedPow(value: number, power: number): number {
  return Math.sign(value) * Math.pow(Math.abs(value), power);
}

function orientOutward(geometry: BufferGeometry): void {
  if (!geometry.index) return;
  geometry.computeBoundingBox();
  const center = new Vector3(); geometry.boundingBox!.getCenter(center);
  const position = geometry.getAttribute('position'); const index = geometry.index.array;
  const a = new Vector3(); const b = new Vector3(); const c = new Vector3();
  const ab = new Vector3(); const ac = new Vector3(); let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(position, index[i]).sub(center);
    b.fromBufferAttribute(position, index[i + 1]).sub(center);
    c.fromBufferAttribute(position, index[i + 2]).sub(center);
    volume += a.dot(ab.subVectors(b, a).cross(ac.subVectors(c, a)));
  }
  if (volume < 0) {
    for (let i = 0; i < index.length; i += 3) { const swap = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = swap; }
    geometry.index.needsUpdate = true;
  }
}

interface LoftOptions {
  rows?: number;
  radial?: number;
  ascending?: boolean;
  wave?: (t: number, angle: number) => number;
  cavity?: (t: number, angle: number) => number;
  label: string;
}

/** Closed, high-resolution C1-continuous elliptical/superelliptical subdivision loft. */
export function createLoftGeometry(keys: Key[], length: number, options: LoftOptions): BufferGeometry {
  const rows = options.rows ?? 32; const radial = options.radial ?? 32;
  const stride = radial + 1;
  const vertices: number[] = []; const uvs: number[] = []; const cavity: number[] = []; const indices: number[] = [];
  const direction = options.ascending ? 1 : -1;
  for (let row = 0; row <= rows; row += 1) {
    const t = row / rows; const key = sampleKeys(keys, t);
    for (let column = 0; column <= radial; column += 1) {
      const angle = column / radial * Math.PI * 2;
      const exponent = 2 / key.power;
      const wave = 1 + (options.wave?.(t, angle) ?? 0);
      const x = key.cx + signedPow(Math.cos(angle), exponent) * key.rx * wave;
      const z = key.cz + signedPow(Math.sin(angle), exponent) * key.rz * wave;
      vertices.push(x, direction * t * length, z);
      uvs.push(column / radial, t);
      cavity.push(Math.min(0.8, Math.max(0, options.cavity?.(t, angle) ?? 0)));
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < radial; column += 1) {
      const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const startCenter = vertices.length / 3;
  const first = sampleKeys(keys, 0); const last = sampleKeys(keys, 1);
  vertices.push(first.cx, 0, first.cz, last.cx, direction * length, last.cz);
  uvs.push(0.5, 0, 0.5, 1); cavity.push(options.cavity?.(0, 0) ?? 0, options.cavity?.(1, 0) ?? 0);
  const endCenter = startCenter + 1; const endOffset = rows * stride;
  for (let column = 0; column < radial; column += 1) {
    indices.push(startCenter, column + 1, column);
    indices.push(endCenter, endOffset + column, endOffset + column + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1));
  geometry.setIndex(indices);
  orientOutward(geometry);
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = options.label;
  geometry.userData.subdivision = { rows, radial };
  return geometry;
}

function torsoKeys(id: CharacterId): Key[] {
  if (id === 'charlie') return [
    [0, 0.27, 0.195, 0, 0, 2.2], [0.16, 0.205, 0.155, 0, 0.004, 2.25],
    [0.34, 0.195, 0.150, 0, 0.008, 2.25], [0.62, 0.270, 0.205, 0, 0.015, 2.25],
    [0.80, 0.330, 0.215, 0, 0.008, 2.35], [0.91, 0.365, 0.180, 0, -0.006, 2.4],
    [1, 0.135, 0.115, 0, -0.015, 2],
  ];
  if (id === 'alastor') return [
    [0, 0.245, 0.17, 0, 0, 2.2], [0.18, 0.165, 0.125, 0, 0.004, 2.2],
    [0.42, 0.205, 0.15, 0, 0.012, 2.25], [0.70, 0.285, 0.20, 0, 0.012, 2.3],
    [0.89, 0.385, 0.18, 0, -0.006, 2.4], [0.96, 0.33, 0.155, 0, -0.015, 2.3],
    [1, 0.125, 0.105, 0, -0.02, 2],
  ];
  if (id === 'vox') return [
    [0, 0.27, 0.17, 0, 0, 2.25], [0.18, 0.20, 0.135, 0, 0.004, 2.3],
    [0.46, 0.245, 0.155, 0, 0.012, 2.25], [0.74, 0.33, 0.19, 0, 0.016, 2.35],
    [0.89, 0.41, 0.175, 0, -0.006, 2.45], [0.96, 0.35, 0.15, 0, -0.015, 2.3],
    [1, 0.14, 0.11, 0, -0.02, 2],
  ];
  const slender = ['zestial', 'carmilla'].includes(id);
  const feminine = ['carmilla', 'velvette', 'rosie', 'vaggie'].includes(id);
  return id === 'zestial'
    ? [[0, 0.255, 0.19], [0.16, 0.205, 0.165], [0.48, 0.235, 0.18], [0.78, 0.345, 0.22], [0.92, 0.36, 0.205], [1, 0.17, 0.135]]
    : [
      [0, feminine ? 0.30 : 0.285, (feminine ? 0.225 : 0.22) / 0.77 * 0.77, 0, 0, 2.25],
      [0.18, slender ? 0.215 : 0.235, slender ? 0.17 : 0.185, 0, 0.004, 2.3],
      [0.46, feminine ? 0.275 : 0.27, 0.21, 0, 0.012, 2.25],
      [0.73, feminine ? 0.345 : 0.355, 0.255, 0, 0.018, 2.35],
      [0.88, slender ? 0.40 : 0.425, 0.215, 0, -0.005, 2.5],
      [0.96, slender ? 0.34 : 0.355, 0.18, 0, -0.015, 2.35],
      [1, 0.145, 0.125, 0, -0.02, 2],
    ];
}

/** Tailored torso: ribcage, pinched waist, draped shoulder line, darts and fabric tension folds. */
export function createTorsoGeometry(height: number, id: CharacterId, detail: 'hero' | 'crowd' = 'hero'): BufferGeometry {
  const keys = torsoKeys(id);
  return createLoftGeometry(keys, height, {
    ascending: true, rows: detail === 'hero' ? 38 : 20, radial: detail === 'hero' ? 44 : 24, label: 'tailored-torso-subdivision',
    wave: (t, angle) => {
      const waistTension = Math.exp(-Math.pow((t - 0.20) / 0.12, 2));
      const hem = Math.exp(-Math.pow(t / 0.07, 2));
      const front = Math.max(0, Math.sin(angle));
      return waistTension * (Math.sin(angle * 8 + t * 9) * 0.012 + front * Math.cos(angle * 14) * 0.009) + hem * Math.sin(angle * 6) * 0.014;
    },
    cavity: (t, angle) => Math.exp(-Math.pow((t - 0.20) / 0.09, 2)) * Math.pow(Math.max(0, Math.cos(angle * 4)), 6) * 0.12
      + Math.exp(-Math.pow((t - 0.95) / 0.08, 2)) * 0.18,
  });
}

/** One continuous sleeve or trouser surface. CharacterAnimation drives its soft GPU bend region. */
export function createArticulatedLimbGeometry(
  kind: 'sleeve' | 'trouser' | 'stocking' | 'fur',
  length: number,
  radius: number,
  side: number,
  detail: 'hero' | 'crowd' = 'hero',
): BufferGeometry {
  const arm = kind === 'sleeve' || kind === 'fur';
  const keys: Key[] = arm ? [
    [0, radius * 0.50, radius * 0.56, -side * radius * 0.62, 0],
    [0.075, radius * 1.16, radius * 1.08, -side * radius * 0.20, 0],
    [0.18, radius * 1.07, radius * 1.01, -side * radius * 0.04, 0],
    [0.32, radius * 0.92, radius * 0.91, 0, 0.006],
    [0.50, radius * 0.80, radius * 0.83, 0, 0.012],
    [0.55, radius * 0.82, radius * 0.84, 0, 0.014],
    [0.74, radius * 0.76, radius * 0.78, 0, 0.006],
    [0.94, radius * (kind === 'fur' ? 0.68 : 0.79), radius * (kind === 'fur' ? 0.68 : 0.80), 0, 0],
    [1, radius * 0.76, radius * 0.77, 0, 0],
  ] : [
    [0, radius * 1.40, radius * 1.22, 0, -0.006],
    [0.18, radius * 1.16, radius * 1.08, 0, 0],
    [0.40, radius * 0.96, radius * 0.98, 0, 0.012],
    [0.50, radius * 0.86, radius * 0.90, 0, 0.018],
    [0.56, radius * 0.90, radius * 0.93, 0, 0.018],
    [0.74, radius * (kind === 'stocking' ? 0.72 : 0.91), radius * (kind === 'stocking' ? 0.77 : 0.96), 0, 0],
    [0.94, radius * (kind === 'stocking' ? 0.64 : 0.86), radius * (kind === 'stocking' ? 0.70 : 0.89), 0, 0.004],
    [1, radius * (kind === 'stocking' ? 0.68 : 0.98), radius * (kind === 'stocking' ? 0.72 : 1.0), 0, 0.006],
  ];
  const pivot = arm ? 0.48 : 0.50;
  return createLoftGeometry(keys, length, {
    rows: detail === 'hero' ? (arm ? 32 : 36) : 18, radial: detail === 'hero' ? 28 : 16,
    label: `continuous-${kind}-soft-joint`,
    wave: (t, angle) => {
      const elbow = Math.exp(-Math.pow((t - pivot) / (arm ? 0.075 : 0.065), 2));
      const cuff = Math.exp(-Math.pow((t - 0.94) / 0.055, 2));
      const pressed = kind === 'stocking' || kind === 'fur' ? 0.25 : 1;
      const pressedCrease = arm ? 0 : Math.pow(Math.max(0, Math.sin(angle)), 14) * 0.026 * Math.sin(t * Math.PI);
      return (elbow * Math.sin(angle * 3 + (t - pivot) * 70) * 0.038 + cuff * Math.sin(angle * 5 + t * 25) * 0.026) * pressed + pressedCrease;
    },
    cavity: (t, angle) => Math.exp(-Math.pow((t - pivot) / 0.055, 2)) * (0.10 + Math.max(0, -Math.sin(angle)) * 0.17)
      + Math.exp(-Math.pow((t - 0.975) / 0.03, 2)) * 0.18,
  });
}

export function createNeckGeometry(height = 0.30, radius = 0.125): BufferGeometry {
  return createLoftGeometry([
    [0, radius * 1.52, radius * 1.30], [0.22, radius * 1.15, radius * 1.08],
    [0.64, radius * 0.94, radius * 0.96], [1, radius * 1.02, radius],
  ], height, {
    ascending: true, rows: 18, radial: 32, label: 'continuous-neck-trapezius',
    cavity: (t) => Math.exp(-Math.pow(t / 0.22, 2)) * 0.24 + Math.exp(-Math.pow((t - 1) / 0.18, 2)) * 0.18,
  });
}

/** Hollow, thick tailored cuff or stand collar with rounded rims and an interior shadow. */
export function createCuffGeometry(radius: number, height: number, flare = 1.12): BufferGeometry {
  const radial = 36; const rows = 6; const stride = radial + 1;
  const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = []; const cavity: number[] = [];
  const thickness = Math.min(0.024, radius * 0.22);
  // Four surfaces: outside bottom->top, inside top->bottom, then rounded rim quads.
  for (let surface = 0; surface < 2; surface += 1) {
    for (let row = 0; row <= rows; row += 1) {
      const t = row / rows; const outerRadius = radius * (1 + (flare - 1) * t * t) - (surface ? thickness : 0);
      for (let column = 0; column <= radial; column += 1) {
        const angle = column / radial * Math.PI * 2;
        vertices.push(Math.cos(angle) * outerRadius, -t * height, Math.sin(angle) * outerRadius * 0.90);
        uvs.push(column / radial, t); cavity.push(surface ? 0.42 : Math.exp(-Math.pow((t - 0.92) / 0.16, 2)) * 0.10);
      }
    }
  }
  const layer = (rows + 1) * stride;
  for (let surface = 0; surface < 2; surface += 1) for (let row = 0; row < rows; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = surface * layer + row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    if (!surface) indices.push(a, b, d, b, c, d); else indices.push(a, d, b, b, d, c);
  }
  for (const row of [0, rows]) for (let column = 0; column < radial; column += 1) {
    const outer = row * stride + column; const inner = layer + row * stride + column;
    if (row === 0) indices.push(outer, inner, outer + 1, outer + 1, inner, inner + 1);
    else indices.push(outer, outer + 1, inner, outer + 1, inner + 1, inner);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3)); geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1)); geometry.setIndex(indices);
  orientOutward(geometry); geometry.computeVertexNormals(); geometry.userData.sculpt = 'hollow-tailored-band';
  return geometry;
}

export interface SkirtProfileOptions {
  style?: 'pleated' | 'a-line' | 'bell' | 'mermaid';
  hemWave?: number;
  asymmetry?: number;
}

/** Thick open fabric shell. Origin is the waist (Y=0); the hem hangs at Y=-height. */
export function createSkirtGeometry(height: number, topRadius: number, bottomRadius: number, pleats = 10, options: SkirtProfileOptions = {}): BufferGeometry {
  const style = options.style ?? 'pleated';
  const keys: Key[] = style === 'mermaid' ? [
    [0, topRadius * 0.96, topRadius * 0.73], [0.18, topRadius * 1.10, topRadius * 0.80],
    [0.46, topRadius, topRadius * 0.80], [0.66, bottomRadius * 0.61, bottomRadius * 0.62],
    [0.86, bottomRadius * 0.89, bottomRadius * 0.73], [1, bottomRadius, bottomRadius * 0.78],
  ] : style === 'bell' ? [
    [0, topRadius * 0.96, topRadius * 0.75], [0.14, topRadius * 1.08, topRadius * 0.80],
    [0.40, topRadius + (bottomRadius - topRadius) * 0.30, (topRadius + (bottomRadius - topRadius) * 0.26) * 0.77],
    [0.76, bottomRadius * 0.89, bottomRadius * 0.74], [1, bottomRadius, bottomRadius * 0.78],
  ] : [
    [0, topRadius * 0.97, topRadius * 0.75], [0.20, topRadius * 1.10, topRadius * 0.82],
    [0.58, topRadius + (bottomRadius - topRadius) * 0.52, (topRadius + (bottomRadius - topRadius) * 0.48) * 0.78],
    [1, bottomRadius, bottomRadius * 0.78],
  ];
  const rows = 32; const radial = 64; const stride = radial + 1; const layerSize = (rows + 1) * stride;
  const vertices: number[] = []; const uvs: number[] = []; const cavity: number[] = []; const indices: number[] = [];
  const thickness = 0.016;
  for (let layer = 0; layer < 2; layer += 1) {
    for (let row = 0; row <= rows; row += 1) {
      const t = row / rows; const key = sampleKeys(keys, t);
      for (let column = 0; column <= radial; column += 1) {
        const angle = column / radial * Math.PI * 2;
        const depth = style === 'mermaid' ? 0.010 : style === 'a-line' ? 0.018 : 0.038;
        const fold = Math.cos(angle * pleats + Math.sin(t * 2.2) * 0.24) * depth * (0.22 + t * 0.78);
        const drape = Math.sin(angle * 3 + t * 2.4) * 0.009 * t;
        const inset = layer ? thickness : 0;
        const rx = Math.max(0.02, key.rx * (1 + fold + drape) - inset);
        const rz = Math.max(0.02, key.rz * (1 + fold + drape) - inset);
        const hem = Math.pow(t, 5) * ((options.hemWave ?? 0.012) * Math.cos(angle * pleats) + (options.asymmetry ?? 0) * Math.sin(angle));
        vertices.push(Math.cos(angle) * rx, -t * height + hem, Math.sin(angle) * rz);
        uvs.push(column / radial, t);
        cavity.push(layer ? 0.38 : Math.pow(Math.max(0, -Math.cos(angle * pleats)), 3) * 0.20 * t + Math.exp(-Math.pow((t - 0.98) / 0.05, 2)) * 0.10);
      }
    }
  }
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    indices.push(a, b, d, b, c, d);
    const ia = layerSize + a; const ib = layerSize + b; const id = layerSize + d; const ic = layerSize + c;
    indices.push(ia, id, ib, ib, id, ic);
  }
  for (const row of [0, rows]) for (let column = 0; column < radial; column += 1) {
    const outer = row * stride + column; const inner = layerSize + outer;
    if (row === 0) indices.push(outer, inner, outer + 1, outer + 1, inner, inner + 1);
    else indices.push(outer, outer + 1, inner, outer + 1, inner + 1, inner);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1));
  geometry.setIndex(indices); orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = `${style}-fabric-shell-skirt`;
  return geometry;
}

/** Continuous curved shoe last with an arched instep, rolled sole edge and integrated heel. */
export function createShoeGeometry(width = 0.22, height = 0.15, length = 0.48, blade = false): BufferGeometry {
  const rows = 36; const radial = 32; const stride = radial + 1;
  const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = []; const cavity: number[] = [];
  for (let row = 1; row < rows; row += 1) {
    const t = row / rows;
    const z = (t - 0.40) * length;
    const toe = Math.max(0, (t - 0.60) / 0.40);
    const heel = Math.max(0, (0.18 - t) / 0.18);
    const envelope = Math.pow(Math.max(0.0008, Math.sin(Math.PI * Math.min(0.998, Math.max(0.002, t)))), blade ? 0.58 : 0.38);
    const pointed = 1 - toe * toe * (blade ? 0.88 : 0.56);
    const rx = width * 0.52 * envelope * pointed;
    const instep = Math.exp(-Math.pow((t - 0.34) / 0.23, 2));
    const ry = (height * (0.30 + instep * 0.48) + (blade ? Math.pow(heel, 1.4) * height * 0.22 : 0)) * envelope;
    const sole = -height * 0.52;
    const archLift = blade ? Math.exp(-Math.pow((t - 0.38) / 0.14, 2)) * height * 0.24 : 0;
    const centerY = sole + archLift + ry;
    for (let column = 0; column <= radial; column += 1) {
      const angle = column / radial * Math.PI * 2;
      const c = Math.cos(angle); const s = Math.sin(angle);
      // Flattened lower quadrant forms the sole; the upper remains a smooth leather dome.
      const sy = s < 0 ? -Math.pow(-s, 0.42) : s;
      const x = signedPow(c, 0.88) * rx;
      const y = centerY + sy * ry + Math.max(0, s) * instep * height * 0.06 * Math.cos(angle * 2);
      vertices.push(x, y, z);
      uvs.push(column / radial, t);
      cavity.push((s < -0.25 ? 0.24 : 0) + Math.exp(-Math.pow((t - 0.12) / 0.09, 2)) * Math.max(0, s) * 0.22);
    }
  }
  const ringRows = rows - 1;
  for (let row = 0; row < ringRows - 1; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    indices.push(a, b, d, b, c, d);
  }
  const heelLift = blade ? Math.exp(-Math.pow(0.38 / 0.14, 2)) * height * 0.24 : 0;
  const toeLift = blade ? Math.exp(-Math.pow(0.62 / 0.14, 2)) * height * 0.24 : 0;
  const heelPole = vertices.length / 3;
  vertices.push(0, -height * 0.52 + heelLift, -0.40 * length); uvs.push(0.5, 0); cavity.push(0.18);
  const toePole = vertices.length / 3;
  vertices.push(0, -height * 0.52 + toeLift, 0.60 * length); uvs.push(0.5, 1); cavity.push(0.04);
  const endOffset = (ringRows - 1) * stride;
  for (let column = 0; column < radial; column += 1) {
    indices.push(heelPole, column + 1, column);
    indices.push(toePole, endOffset + column, endOffset + column + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3)); geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1)); geometry.setIndex(indices);
  orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = blade ? 'continuous-blade-boot-last' : 'continuous-dress-shoe-last';
  return geometry;
}

function simplifyContour(points: Vector2[], tolerance: number): Vector2[] {
  const clean: Vector2[] = [];
  for (const point of points) if (!clean.length || clean[clean.length - 1].distanceToSquared(point) > 1e-12) clean.push(point.clone());
  if (clean.length > 2 && clean[0].distanceToSquared(clean[clean.length - 1]) < 1e-12) clean.pop();
  if (clean.length < 4) return clean;
  const result: Vector2[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const previous = clean[(i + clean.length - 1) % clean.length]; const point = clean[i]; const next = clean[(i + 1) % clean.length];
    const dx = next.x - previous.x; const dy = next.y - previous.y; const length = Math.hypot(dx, dy);
    const deviation = length > 1e-8 ? Math.abs(dx * (previous.y - point.y) - (previous.x - point.x) * dy) / length : 0;
    const corner = (point.x - previous.x) * (next.x - point.x) + (point.y - previous.y) * (next.y - point.y) < 0;
    if (corner || deviation > tolerance) result.push(point);
  }
  return result.length >= 3 ? result : clean;
}

function cleanedShape(shape: Shape, tolerance = 0.0001): Shape {
  const extracted = shape.extractPoints(18);
  const result = new Shape();
  simplifyContour(extracted.shape, tolerance).forEach((point, index) => { if (index === 0) result.moveTo(point.x, point.y); else result.lineTo(point.x, point.y); });
  result.closePath();
  for (const sourceHole of extracted.holes) {
    const hole = new Shape();
    simplifyContour(sourceHole, tolerance).forEach((point, index) => { if (index === 0) hole.moveTo(point.x, point.y); else hole.lineTo(point.x, point.y); });
    hole.closePath(); result.holes.push(hole);
  }
  return result;
}

/** Conforming tessellation: every cap shares its edge grid with the bevel, with no independent triangle splits. */
function createSubdividedExtrusion(shape: Shape, depth: number, bevel: number, maxEdge: number): BufferGeometry {
  const extracted = shape.extractPoints(18);
  const contour = simplifyContour(extracted.shape, 0.00005);
  if (ShapeUtils.isClockWise(contour)) contour.reverse();
  const holes = extracted.holes.map((source) => {
    const hole = simplifyContour(source, 0.00005); if (!ShapeUtils.isClockWise(hole)) hole.reverse(); return hole;
  });
  const allPoints = [...contour, ...holes.flat()];
  const faces = ShapeUtils.triangulateShape(contour, holes);
  let longest = 0;
  for (const [ia, ib, ic] of faces) {
    const a = allPoints[ia]; const b = allPoints[ib]; const c = allPoints[ic];
    longest = Math.max(longest, a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
  }
  const n = Math.max(1, Math.min(20, Math.ceil(longest / maxEdge)));
  const halfDepth = depth * 0.5; const bevelXY = bevel * 0.62; const bevelZ = Math.min(bevel, depth * 0.35);
  const positions: number[] = []; const indices: number[] = []; const lookup = new Map<string, number>();
  const push = (x: number, y: number, z: number): number => {
    const key = `${Math.round(x * 1e7)},${Math.round(y * 1e7)},${Math.round(z * 1e7)}`;
    const existing = lookup.get(key); if (existing !== undefined) return existing;
    const index = positions.length / 3; positions.push(x, y, z); lookup.set(key, index); return index;
  };
  for (const [ia, ib, ic] of faces) {
    const a = allPoints[ia]; let b = allPoints[ib]; let c = allPoints[ic];
    let cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (cross < 0) { const swap = b; b = c; c = swap; cross = -cross; }
    if (cross < 1e-10) continue;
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
  const bevelSteps = bevel > 0 ? 3 : 0;
  for (const loop of [contour, ...holes]) {
    const outward = loop.map((point, index) => {
      const previous = loop[(index + loop.length - 1) % loop.length]; const next = loop[(index + 1) % loop.length];
      const e0 = point.clone().sub(previous).normalize(); const e1 = next.clone().sub(point).normalize();
      const normal = new Vector2(e0.y + e1.y, -(e0.x + e1.x));
      if (normal.lengthSq() < 1e-10) normal.set(e1.y, -e1.x); else normal.normalize();
      return normal;
    });
    const profile: { offset: number; z: number }[] = [{ offset: 0, z: halfDepth }];
    for (let step = 1; step <= bevelSteps; step += 1) {
      const angle = step / bevelSteps * Math.PI * 0.5;
      profile.push({ offset: bevelXY * Math.sin(angle), z: halfDepth - bevelZ * (1 - Math.cos(angle)) });
    }
    for (let step = bevelSteps; step >= 0; step -= 1) {
      const angle = bevelSteps ? step / bevelSteps * Math.PI * 0.5 : 0;
      profile.push({ offset: bevelXY * Math.sin(angle), z: -halfDepth + bevelZ * (1 - Math.cos(angle)) });
    }
    const rings = profile.map(() => [] as number[]);
    for (let i = 0; i < loop.length; i += 1) {
      const next = (i + 1) % loop.length;
      for (let step = 0; step < n; step += 1) {
        const t = step / n;
        const x = loop[i].x + (loop[next].x - loop[i].x) * t; const y = loop[i].y + (loop[next].y - loop[i].y) * t;
        const normal = outward[i].clone().lerp(outward[next], t);
        if (normal.lengthSq() > 1e-10) normal.normalize(); else normal.copy(outward[i]);
        profile.forEach((entry, ring) => rings[ring].push(push(x + normal.x * entry.offset, y + normal.y * entry.offset, entry.z)));
      }
    }
    const count = rings[0].length;
    for (let ring = 0; ring < rings.length - 1; ring += 1) for (let i = 0; i < count; i += 1) {
      const next = (i + 1) % count;
      const a = rings[ring][i]; const b = rings[ring][next]; const d = rings[ring + 1][i]; const c = rings[ring + 1][next];
      if (a !== d && b !== c) indices.push(a, d, b, b, d, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3)); geometry.setIndex(indices);
  return geometry;
}

function sculptExtrusion(shape: Shape, depth: number, bevel: number, label: string, warp?: (x: number, y: number, z: number) => [number, number, number], cavityScale = 0, tessellate = 0): BufferGeometry {
  let geometry: BufferGeometry;
  if (tessellate > 0) {
    geometry = createSubdividedExtrusion(shape, depth, bevel, tessellate);
  } else {
    const source = new ExtrudeGeometry(cleanedShape(shape), {
      depth, steps: 3, curveSegments: 18, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5,
    });
    source.deleteAttribute('normal'); source.deleteAttribute('uv');
    geometry = mergeVertices(source, 0.00001); source.dispose();
  }
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const width = Math.max(0.0001, bounds.max.x - bounds.min.x); const height = Math.max(0.0001, bounds.max.y - bounds.min.y);
  const position = geometry.getAttribute('position');
  const uvs = new Float32Array(position.count * 2); const cavities = new Float32Array(position.count);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i); const y = position.getY(i); const z = position.getZ(i) - (tessellate > 0 ? 0 : depth * 0.5);
    const mapped: [number, number, number] = warp ? warp(x, y, z) : [x, y, z];
    position.setXYZ(i, ...mapped);
    const u = (x - bounds.min.x) / width; const v = (y - bounds.min.y) / height;
    uvs[i * 2] = u; uvs[i * 2 + 1] = v;
    cavities[i] = cavityScale * Math.pow(Math.max(0, 1 - Math.min(u, 1 - u, v, 1 - v) * 5), 2);
  }
  position.needsUpdate = true;
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  addCavityAttribute(geometry, cavities);
  orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = label;
  return geometry;
}

/** Thick curved costume panel with rolled edges, torso wrap and subtle bias folds. */
export function createPanelGeometry(points: [number, number][], depth = 0.028, bevel = 0.007, tessellate = 0): BufferGeometry {
  const shape = new Shape();
  points.forEach(([x, y], index) => { if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  return sculptExtrusion(shape, depth, bevel, 'wrapped-tailored-panel', (x, y, z) => [
    x, y, z - x * x * 0.36 + Math.sin(y * 16 + x * 9) * 0.0025,
  ], 0.10, tessellate);
}

export function tailoredFrontZ(height: number, id: CharacterId, x: number, y: number): number {
  const t = Math.max(0, Math.min(1, y / Math.max(0.001, height)));
  const key = sampleKeys(torsoKeys(id), t);
  const normalizedX = Math.min(0.998, Math.abs((x - key.cx) / Math.max(0.001, key.rx)));
  return key.cz + key.rz * Math.pow(Math.max(0.001, 1 - Math.pow(normalizedX, key.power)), 1 / key.power);
}

/** Absolute-Y costume panel wrapped exactly onto createTorsoGeometry, with stackable fabric layers. */
export function createTailoredPanelGeometry(
  points: [number, number][],
  height: number,
  id: CharacterId,
  depth = 0.028,
  bevel = 0.007,
  layer = 0,
): BufferGeometry {
  const shape = new Shape();
  points.forEach(([x, y], index) => { if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  const lift = depth * 0.5 + 0.003 + layer;
  return sculptExtrusion(shape, depth, bevel, 'torso-conforming-tailored-panel', (x, y, z) => [
    x, y, z + tailoredFrontZ(height, id, x, y) + lift + Math.sin(y * 17 + x * 10) * 0.0016,
  ], 0.12, 0.052);
}

/** One watertight cartoon hand/glove: palm, thumb and four rounded fingers share a skin. */
export function createHandGeometry(side: number, clawed = false): BufferGeometry {
  const s = side >= 0 ? 1 : -1;
  const shape = new Shape();
  // Local wrist is y=0; the silhouette flows continuously around thumb, webbing and fingers.
  shape.moveTo(-0.068 * s, 0.035);
  shape.bezierCurveTo(-0.105 * s, -0.025, -0.145 * s, -0.055, -0.158 * s, -0.118);
  shape.bezierCurveTo(-0.172 * s, -0.172, -0.125 * s, -0.185, -0.102 * s, -0.142);
  shape.lineTo(-0.078 * s, -0.105);
  shape.bezierCurveTo(-0.108 * s, -0.178, -0.112 * s, -0.254, -0.078 * s, -0.262);
  shape.bezierCurveTo(-0.044 * s, -0.268, -0.040 * s, -0.190, -0.034 * s, -0.157);
  shape.bezierCurveTo(-0.046 * s, -0.238, -0.036 * s, -0.292, -0.002 * s, -0.292);
  shape.bezierCurveTo(0.032 * s, -0.290, 0.025 * s, -0.205, 0.028 * s, -0.158);
  shape.bezierCurveTo(0.038 * s, -0.224, 0.052 * s, -0.264, 0.078 * s, -0.254);
  shape.bezierCurveTo(0.106 * s, -0.242, 0.080 * s, -0.176, 0.076 * s, -0.142);
  shape.bezierCurveTo(0.105 * s, -0.183, 0.128 * s, -0.194, 0.142 * s, -0.172);
  shape.bezierCurveTo(0.160 * s, -0.142, 0.115 * s, -0.080, 0.092 * s, -0.045);
  shape.bezierCurveTo(0.076 * s, -0.018, 0.070 * s, 0.012, 0.068 * s, 0.035);
  shape.closePath();
  return sculptExtrusion(shape, 0.072, 0.025, clawed ? 'continuous-clawed-hand' : 'continuous-sculpted-hand', (x, y, z) => {
    const palm = Math.exp(-((x * x) / 0.012 + ((y + 0.095) * (y + 0.095)) / 0.012));
    const knuckle = Math.exp(-Math.pow((y + 0.16) / 0.025, 2));
    return [x * (1 + palm * 0.08), y - (clawed ? Math.max(0, -y - 0.19) * 0.18 : 0), z * (1 + palm * 0.62) + Math.sign(z) * knuckle * 0.004];
  }, 0.18);
}

export function createBowWingGeometry(side: number, width = 0.20, height = 0.15): BufferGeometry {
  const s = side;
  const shape = new Shape();
  shape.moveTo(0, -height * 0.20);
  shape.bezierCurveTo(s * width * 0.34, -height * 0.52, s * width * 0.90, -height * 0.58, s * width, -height * 0.42);
  shape.quadraticCurveTo(s * width * 0.88, 0, s * width, height * 0.42);
  shape.bezierCurveTo(s * width * 0.90, height * 0.58, s * width * 0.34, height * 0.52, 0, height * 0.20);
  shape.quadraticCurveTo(-s * width * 0.06, 0, 0, -height * 0.20);
  return sculptExtrusion(shape, 0.028, 0.008, 'folded-silk-bow-wing', (x, y, z) => {
    const u = Math.min(1, Math.abs(x) / width);
    const fold = Math.sin(u * Math.PI * 2.4) * 0.012 * u + Math.exp(-Math.pow((u - 0.18) / 0.15, 2)) * 0.025;
    return [x, y * (0.84 + u * 0.16), z + fold - u * u * 0.018];
  }, 0.16);
}

export function createEarGeometry(side: number, size = 1): BufferGeometry {
  const s = side;
  const shape = new Shape();
  shape.moveTo(0, -0.11 * size);
  shape.bezierCurveTo(-s * 0.12 * size, -0.02 * size, -s * 0.09 * size, 0.19 * size, s * 0.015 * size, 0.31 * size);
  shape.bezierCurveTo(s * 0.12 * size, 0.18 * size, s * 0.14 * size, -0.01 * size, 0, -0.11 * size);
  return sculptExtrusion(shape, 0.052 * size, 0.018 * size, 'sculpted-pinna-ear', (x, y, z) => [
    x + s * Math.pow(Math.max(0, y / size), 1.5) * 0.10,
    y,
    z - Math.pow(Math.max(0, y / size), 1.7) * 0.10 + Math.sin(y / size * 5) * 0.012,
  ], 0.26);
}

/** Broad leaf/lens-section hair lock: flat rooted back, convex ridge, swept taper, no circular noodle. */
export function createHairLockGeometry(points: Vector3[], width: number, detail: 'hero' | 'crowd' = 'hero'): BufferGeometry {
  const curve = new CatmullRomCurve3(points, false, 'centripetal');
  const rows = detail === 'hero' ? 30 : 16; const radial = detail === 'hero' ? 16 : 10; const stride = radial + 1;
  const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = []; const cavity: number[] = [];
  const tangent = new Vector3(); const sideAxis = new Vector3(); const normalAxis = new Vector3(); const center = new Vector3();
  const facing = new Vector3(0, 0, 1); const previousSide = new Vector3(1, 0, 0);
  for (let row = 1; row < rows; row += 1) {
    const t = row / rows;
    curve.getPointAt(t, center); curve.getTangentAt(Math.min(0.9999, t), tangent).normalize();
    normalAxis.copy(facing).addScaledVector(tangent, -facing.dot(tangent));
    if (normalAxis.lengthSq() < 0.02) sideAxis.copy(previousSide); else sideAxis.crossVectors(normalAxis.normalize(), tangent).normalize();
    if (sideAxis.lengthSq() < 0.02) sideAxis.copy(previousSide); else previousSide.copy(sideAxis);
    normalAxis.crossVectors(tangent, sideAxis).normalize();
    if (normalAxis.dot(facing) < 0) normalAxis.negate();
    const rootGrowth = Math.sin(Math.min(1, t / 0.26) * Math.PI * 0.5);
    const rootSwell = 0.16 + rootGrowth * 0.98;
    const taper = Math.pow(Math.max(0.001, 1 - t), 0.72);
    const w = width * rootSwell * taper;
    const thickness = width * (0.26 + 0.16 * Math.sin(t * Math.PI)) * taper * (0.22 + rootGrowth * 0.78);
    for (let column = 0; column <= radial; column += 1) {
      const angle = column / radial * Math.PI * 2;
      const c = Math.cos(angle); const s = Math.sin(angle);
      const ridge = Math.pow(Math.max(0, s), 3) * w * 0.14;
      const groove = 1 - Math.cos(angle * 4 + t * 4) * 0.025 * Math.sin(t * Math.PI);
      const px = center.x + sideAxis.x * c * w * groove + normalAxis.x * (s * thickness + ridge);
      const py = center.y + sideAxis.y * c * w * groove + normalAxis.y * (s * thickness + ridge);
      const pz = center.z + sideAxis.z * c * w * groove + normalAxis.z * (s * thickness + ridge);
      vertices.push(px, py, pz); uvs.push(column / radial, t);
      cavity.push(Math.exp(-Math.pow(t / 0.16, 2)) * 0.48 + Math.max(0, -s) * 0.20 + Math.pow(Math.max(0, -Math.cos(angle * 2)), 4) * 0.08);
    }
  }
  const ringRows = rows - 1;
  for (let row = 0; row < ringRows - 1; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    indices.push(a, b, d, b, c, d);
  }
  const startCenter = vertices.length / 3;
  curve.getPointAt(0, center); vertices.push(center.x, center.y, center.z); uvs.push(0.5, 0); cavity.push(0.48);
  curve.getPointAt(1, center); vertices.push(center.x, center.y, center.z); uvs.push(0.5, 1); cavity.push(0.08);
  const endCenter = startCenter + 1; const endOffset = (ringRows - 1) * stride;
  for (let column = 0; column < radial; column += 1) {
    indices.push(startCenter, column + 1, column);
    indices.push(endCenter, endOffset + column, endOffset + column + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3)); geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1)); geometry.setIndex(indices);
  orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = 'closed-tapered-lens-section-hair-lock';
  return geometry;
}

/** Directionally grooved, asymmetric hair shell that grows from the skull instead of a primitive blob. */
export function createHairCapGeometry(radius: number, id: CharacterId): BufferGeometry {
  const radial = 72; const rows = 30; const stride = radial + 1;
  const layerSize = (rows + 1) * stride;
  const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = []; const cavity: number[] = [];
  const longBack = ['vaggie', 'charlie', 'carmilla', 'rosie'].includes(id);
  const sculpt = { x: 0, y: 0, z: 0 };
  for (let layer = 0; layer < 2; layer += 1) {
    for (let row = 0; row <= rows; row += 1) {
      const v = row / rows;
      for (let column = 0; column <= radial; column += 1) {
        const phi = column / radial * Math.PI * 2;
        const sinPhi = Math.sin(phi); const cosPhi = Math.cos(phi);
        const front = Math.pow(Math.max(0, sinPhi), 1.65);
        const back = Math.pow(Math.max(0, -sinPhi), 1.4);
        const sideMass = Math.pow(Math.abs(cosPhi), 2.2) * (1 - front) * (1 - back);
        const sweep = Math.sin(phi * 2 + 0.45) * 0.030 * front;
        const partDip = Math.exp(-Math.pow((phi - Math.PI * 0.5 - 0.16) / 0.22, 2)) * 0.048;
        const thetaMax = 1.72 - front * 0.86 + sideMass * (longBack ? 0.42 : 0.26) + back * (longBack ? 0.48 : 0.20) + sweep + partDip;
        const theta = 0.018 + v * (thetaMax - 0.018 - (layer ? 0.010 : 0));
        const sinTheta = Math.sin(theta); const cosTheta = Math.cos(theta);
        const nx = -cosPhi * sinTheta; const ny = cosTheta; const nz = sinPhi * sinTheta;
        sculpt.x = nx * radius; sculpt.y = ny * radius; sculpt.z = nz * radius;
        sculptHeadPoint(sculpt, radius, id, true);
        const groove = layer ? 0 : (Math.sin(phi * 14 + v * 5.2) * 0.0034 + Math.sin(phi * 27 - v * 7) * 0.0012) * Math.sin(v * Math.PI);
        const relief = radius * (layer ? -0.012 : 0.032 + groove);
        let x = sculpt.x + nx * relief;
        let y = sculpt.y + ny * relief + radius * 0.008;
        let z = sculpt.z + nz * relief;
        if (longBack && back > 0.05) {
          const extension = back * Math.pow(v, 2.3);
          y -= radius * extension * (id === 'vaggie' ? 1.32 : 0.52);
          z -= radius * extension * 0.16;
          x *= 1 + extension * 0.12;
        }
        x += Math.sin(v * Math.PI) * radius * 0.018 * front;
        vertices.push(x, y, z); uvs.push(column / radial, v);
        cavity.push(layer ? 0.42 : Math.exp(-Math.pow((v - 0.96) / 0.11, 2)) * 0.28 + Math.max(0, -groove) * 24);
      }
    }
  }
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    indices.push(a, b, d, b, c, d);
    const ia = layerSize + a; const ib = layerSize + b; const id = layerSize + d; const ic = layerSize + c;
    indices.push(ia, id, ib, ib, id, ic);
  }
  for (const row of [0, rows]) for (let column = 0; column < radial; column += 1) {
    const outer = row * stride + column; const inner = layerSize + outer;
    if (row === 0) indices.push(outer, inner, outer + 1, outer + 1, inner, inner + 1);
    else indices.push(outer, outer + 1, inner, outer + 1, inner + 1, inner);
  }
  const raw = new BufferGeometry();
  raw.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  raw.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  raw.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1));
  raw.setIndex(indices);
  const geometry = mergeVertices(raw, 0.0001); raw.dispose();
  orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = 'skull-conforming-directional-scalp-shell';
  return geometry;
}

/** Sculpted shoulder/epaulette with rolled tailoring instead of a four-sided cone. */
export function createShoulderPadGeometry(side: number): BufferGeometry {
  const s = side; const shape = new Shape();
  shape.moveTo(-s * 0.12, -0.038);
  shape.bezierCurveTo(-s * 0.09, 0.055, s * 0.08, 0.085, s * 0.25, 0.032);
  shape.quadraticCurveTo(s * 0.17, -0.012, s * 0.05, -0.048);
  shape.quadraticCurveTo(-s * 0.04, -0.058, -s * 0.12, -0.038);
  return sculptExtrusion(shape, 0.085, 0.018, 'structured-curved-shoulder-pad', (x, y, z) => [x, y + Math.sin((x * s + 0.12) / 0.37 * Math.PI) * 0.026, z - 0.042], 0.12);
}

/** Upright cobra body flowing into a grounded coil, with a segmented ventral belly. */
export function createSerpentBodyGeometry(hipsHeight: number): BufferGeometry {
  const coilY = -hipsHeight + 0.19;
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0.10, -0.02), new Vector3(0, -hipsHeight * 0.24, 0),
    new Vector3(0.04, -hipsHeight * 0.56, 0.02), new Vector3(0.12, coilY + 0.25, 0.06),
    new Vector3(0.44, coilY + 0.04, 0.24), new Vector3(0.80, coilY, 0.02),
    new Vector3(0.65, coilY, -0.48), new Vector3(0.10, coilY, -0.65),
    new Vector3(-0.43, coilY + 0.01, -0.31), new Vector3(-0.28, coilY + 0.03, 0.06),
  ], false, 'centripetal');
  const rows = 128; const radial = 48; const stride = radial + 1;
  const radiusKeys: Key[] = [[0, 0.225, 0.20], [0.22, 0.235, 0.205], [0.36, 0.172, 0.155], [0.56, 0.145, 0.132], [0.76, 0.112, 0.103], [0.91, 0.072, 0.068], [1, 0.008, 0.008]];
  const vertices: number[] = []; const uvs: number[] = []; const colors: number[] = []; const cavity: number[] = []; const indices: number[] = [];
  const tangent = new Vector3(); const sideAxis = new Vector3(); const normalAxis = new Vector3(); const center = new Vector3();
  const front = new Vector3(0, 0, 1); const down = new Vector3(0, -1, 0); const reference = new Vector3();
  const backColor = new Color('#363c49'); const bellyColor = new Color('#d5b65f'); const color = new Color();
  const smooth = (a: number, b: number, value: number) => { const x = Math.max(0, Math.min(1, (value - a) / (b - a))); return x * x * (3 - 2 * x); };
  for (let row = 1; row < rows; row += 1) {
    const t = row / rows; const key = sampleKeys(radiusKeys, t);
    curve.getPointAt(t, center); curve.getTangentAt(Math.min(0.9999, t), tangent).normalize();
    const upright = smooth(0.10, 0.82, -tangent.y);
    const groundY = -hipsHeight + key.rz + 0.012;
    center.y += (groundY - center.y) * (1 - upright);
    reference.copy(down).lerp(front, upright).addScaledVector(tangent, -reference.dot(tangent)).normalize();
    sideAxis.crossVectors(reference, tangent).normalize(); normalAxis.crossVectors(tangent, sideAxis).normalize();
    for (let column = 0; column <= radial; column += 1) {
      const angle = column / radial * Math.PI * 2; const c = Math.cos(angle); const s = Math.sin(angle);
      const belly = smooth(0.28, 0.72, s);
      const scute = Math.pow(0.5 + 0.5 * Math.cos(t * Math.PI * 96), 7);
      const plate = 1 - belly * scute * 0.026;
      const x = center.x + sideAxis.x * c * key.rx + normalAxis.x * s * key.rz * plate;
      const y = center.y + sideAxis.y * c * key.rx + normalAxis.y * s * key.rz * plate;
      const z = center.z + sideAxis.z * c * key.rx + normalAxis.z * s * key.rz * plate;
      vertices.push(x, y, z); uvs.push(column / radial, t);
      const dorsalMark = (1 - belly) * Math.pow(Math.max(0, -s), 5) * (0.5 + 0.5 * Math.sin(t * Math.PI * 34)) * 0.22;
      color.copy(backColor).lerp(bellyColor, belly).multiplyScalar((1 - belly * scute * 0.16) * (1 - dorsalMark));
      colors.push(color.r, color.g, color.b); cavity.push(belly * scute * 0.13 + (1 - belly) * 0.025);
    }
  }
  const ringRows = rows - 1;
  for (let row = 0; row < ringRows - 1; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    indices.push(a, b, d, b, c, d);
  }
  const start = vertices.length / 3; curve.getPointAt(0, center); vertices.push(center.x, center.y, center.z); uvs.push(0.5, 0); colors.push(backColor.r, backColor.g, backColor.b); cavity.push(0.1);
  const end = start + 1; curve.getPointAt(1, center); vertices.push(center.x, -hipsHeight + 0.02, center.z); uvs.push(0.5, 1); colors.push(backColor.r, backColor.g, backColor.b); cavity.push(0);
  const endOffset = (ringRows - 1) * stride;
  for (let column = 0; column < radial; column += 1) {
    indices.push(start, column + 1, column); indices.push(end, endOffset + column, endOffset + column + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3)); geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3)); geometry.setAttribute('aCavity', new Float32BufferAttribute(cavity, 1));
  geometry.setIndex(indices); orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = 'continuous-cobra-body-and-grounded-coil';
  return geometry;
}

/** Analytic capsule with single pole vertices; avoids CapsuleGeometry's collapsed pole triangles. */
export function createCleanCapsuleGeometry(radius: number, length: number, capSegments = 4, radialSegments = 12): BufferGeometry {
  const radial = Math.max(6, radialSegments); const caps = Math.max(2, capSegments); const stride = radial + 1;
  const rings: { y: number; radius: number }[] = [];
  for (let step = 1; step <= caps; step += 1) {
    const angle = -Math.PI * 0.5 + step / caps * Math.PI * 0.5;
    rings.push({ y: -length * 0.5 + Math.sin(angle) * radius, radius: Math.cos(angle) * radius });
  }
  for (let step = length > 1e-6 ? 0 : 1; step < caps; step += 1) {
    const angle = step / caps * Math.PI * 0.5;
    rings.push({ y: length * 0.5 + Math.sin(angle) * radius, radius: Math.cos(angle) * radius });
  }
  const vertices: number[] = []; const uvs: number[] = []; const indices: number[] = [];
  const total = length + radius * 2;
  rings.forEach((ring) => {
    for (let column = 0; column <= radial; column += 1) {
      const angle = column / radial * Math.PI * 2;
      vertices.push(Math.cos(angle) * ring.radius, ring.y, Math.sin(angle) * ring.radius);
      uvs.push(column / radial, (ring.y + total * 0.5) / total);
    }
  });
  for (let row = 0; row < rings.length - 1; row += 1) for (let column = 0; column < radial; column += 1) {
    const a = row * stride + column; const b = a + 1; const d = a + stride; const c = d + 1;
    indices.push(a, d, b, b, d, c);
  }
  const bottom = vertices.length / 3; vertices.push(0, -total * 0.5, 0); uvs.push(0.5, 0);
  const top = bottom + 1; vertices.push(0, total * 0.5, 0); uvs.push(0.5, 1);
  const end = (rings.length - 1) * stride;
  for (let column = 0; column < radial; column += 1) {
    indices.push(bottom, column, column + 1);
    indices.push(top, end + column + 1, end + column);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3)); geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); orientOutward(geometry); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.sculpt = 'clean-pole-capsule';
  return geometry;
}

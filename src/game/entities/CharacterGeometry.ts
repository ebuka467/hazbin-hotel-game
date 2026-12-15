import { BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, SphereGeometry } from 'three';
import type { CharacterId } from '../types';

interface HeadProfile {
  chin: number;
  jaw: number;
  crown: number;
  cheek: number;
  snout: number;
}

const HEAD_PROFILES: Partial<Record<CharacterId, HeadProfile>> = {
  charlie: { chin: 0.28, jaw: 1.13, crown: 0.9, cheek: 1.03, snout: 0.04 },
  alastor: { chin: 0.2, jaw: 1.16, crown: 0.91, cheek: 1.08, snout: 0.03 },
  lucifer: { chin: 0.24, jaw: 1.12, crown: 0.88, cheek: 1.02, snout: 0.05 },
  carmilla: { chin: 0.18, jaw: 1.22, crown: 0.86, cheek: 0.98, snout: 0.02 },
  zestial: { chin: 0.24, jaw: 1.25, crown: 0.83, cheek: 0.91, snout: 0.06 },
  vaggie: { chin: 0.25, jaw: 1.13, crown: 0.9, cheek: 1, snout: 0.03 },
  angel: { chin: 0.34, jaw: 1.08, crown: 0.96, cheek: 1.08, snout: 0.06 },
  husk: { chin: 0.48, jaw: 1.02, crown: 0.94, cheek: 1.12, snout: 0.12 },
  pentious: { chin: 0.42, jaw: 1.14, crown: 0.86, cheek: 0.96, snout: 0.18 },
  velvette: { chin: 0.25, jaw: 1.1, crown: 0.94, cheek: 1.02, snout: 0.03 },
  valentino: { chin: 0.22, jaw: 1.15, crown: 0.9, cheek: 1.04, snout: 0.04 },
  rosie: { chin: 0.52, jaw: 1.04, crown: 0.96, cheek: 1.04, snout: 0.02 },
};

const DEFAULT_PROFILE: HeadProfile = { chin: 0.28, jaw: 1.12, crown: 0.9, cheek: 1.02, snout: 0.04 };

/** Shared skull deformation used by both the head and its warped 3D facial pieces. */
export function sculptHeadPoint<T extends { x: number; y: number; z: number }>(point: T, radius: number, id: CharacterId, cavities = false): T {
  const profile = HEAD_PROFILES[id] ?? DEFAULT_PROFILE;
  let { x, y, z } = point;
  const ny = y / radius;
  const front = Math.max(0, z / radius);
  let width = profile.cheek;
  if (ny < -0.12) {
    const t = Math.min(1, (-ny - 0.12) / 0.88);
    width *= 1 + (profile.chin / profile.cheek - 1) * Math.pow(t, 0.82);
    y *= 1 + (profile.jaw - 1) * t;
    z += radius * profile.snout * t * front;
  } else if (ny > 0.42) {
    const t = Math.min(1, (ny - 0.42) / 0.58);
    width *= 1 + (profile.crown / profile.cheek - 1) * t;
  }
  x *= width;
  if (Math.abs(ny - 0.02) < 0.18) x *= 1.025;
  z *= id === 'zestial' ? 0.9 : 0.96;
  if (cavities && front > 0.25) {
    // Invert the same spherical patch used by the facial mesh builder. Smooth
    // Gaussian depressions create true eye sockets and a deep oral cavity.
    const phi = Math.atan2(point.z, -point.x);
    const theta = Math.acos(Math.max(-1, Math.min(1, point.y / radius)));
    const px = (phi - (Math.PI / 2 - 1.18)) / 2.36 * 512;
    const py = (theta - 0.62) / 1.98 * 512;
    let socketDepth = 0;
    for (const eyeX of [166, 346]) {
      const dx = (px - eyeX) / 64;
      const dy = (py - 204) / 52;
      socketDepth = Math.max(socketDepth, Math.exp(-(dx * dx + dy * dy) * 1.25));
    }
    const mouthWidth = id === 'alastor' ? 150 : 112;
    const mdx = (px - 256) / mouthWidth;
    const mdy = (py - 342) / 58;
    const mouthDepth = Math.exp(-(mdx * mdx + mdy * mdy) * 1.35);
    z -= radius * (socketDepth * 0.075 + mouthDepth * 0.145) * front;
  }
  point.x = x; point.y = y; point.z = z;
  return point;
}

export function sculptHeadGeometry<T extends BufferGeometry>(geometry: T, radius: number, id: CharacterId, cavities = false): T {
  const position = geometry.getAttribute('position');
  const point = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < position.count; i += 1) {
    point.x = position.getX(i); point.y = position.getY(i); point.z = position.getZ(i);
    sculptHeadPoint(point, radius, id, cavities);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createHeadGeometry(radius: number, id: CharacterId): SphereGeometry {
  return sculptHeadGeometry(new SphereGeometry(radius, 36, 26), radius, id, true);
}

function profileAt(t: number, points: [number, number][]): number {
  for (let i = 1; i < points.length; i += 1) {
    if (t <= points[i][0]) {
      const [ta, a] = points[i - 1];
      const [tb, b] = points[i];
      const k = (t - ta) / Math.max(0.0001, tb - ta);
      return a + (b - a) * k;
    }
  }
  return points[points.length - 1][1];
}

/** Multi-ring torso with a real pinched waist, ribcage and beveled shoulder line. */
export function createTorsoGeometry(height: number, id: CharacterId): BufferGeometry {
  const geometry = new CylinderGeometry(1, 1, height, 14, 8, false);
  const slender = ['alastor', 'zestial', 'vox', 'carmilla'].includes(id);
  const feminine = ['charlie', 'carmilla', 'velvette', 'rosie', 'vaggie'].includes(id);
  const points: [number, number][] = id === 'zestial'
    ? [[0, 0.25], [0.2, 0.2], [0.58, 0.24], [0.88, 0.36], [1, 0.3]]
    : [[0, feminine ? 0.3 : 0.28], [0.2, slender ? 0.215 : 0.235], [0.5, 0.27], [0.76, feminine ? 0.345 : 0.35], [0.91, slender ? 0.405 : 0.43], [1, 0.355]];
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    const t = Math.max(0, Math.min(1, y / height + 0.5));
    const radius = profileAt(t, points);
    position.setXYZ(i, position.getX(i) * radius, y + height * 0.5, position.getZ(i) * radius * (id === 'vox' ? 0.66 : 0.74));
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/** Faceted pointed dress shoe / pointe boot instead of a rounded rectangular block. */
export function createShoeGeometry(width = 0.22, height = 0.15, length = 0.48, blade = false): BufferGeometry {
  const sections = [
    { z: -length * 0.38, w: width * 0.42, top: height * 0.7 },
    { z: length * 0.08, w: width * 0.52, top: height * 0.5 },
    { z: length * (blade ? 0.72 : 0.58), w: width * (blade ? 0.06 : 0.2), top: -height * (blade ? 0.9 : 0.28) },
  ];
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  sections.forEach((section, index) => {
    const bottom = -height * 0.5;
    vertices.push(-section.w, bottom, section.z, section.w, bottom, section.z, section.w, section.top, section.z, -section.w, section.top, section.z);
    uvs.push(0, index / 2, 1, index / 2, 1, 1, 0, 1);
  });
  for (let ring = 0; ring < 2; ring += 1) {
    for (let side = 0; side < 4; side += 1) {
      const a = ring * 4 + side;
      const b = ring * 4 + (side + 1) % 4;
      const c = (ring + 1) * 4 + (side + 1) % 4;
      const d = (ring + 1) * 4 + side;
      indices.push(a, b, d, b, c, d);
    }
  }
  indices.push(0, 3, 2, 0, 2, 1, 8, 9, 10, 8, 10, 11);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** Beveled, UV-normalized 3D costume panel: sharp silhouette, real edge thickness. */
export function createPanelGeometry(points: [number, number][], depth = 0.028, bevel = 0.007): ExtrudeGeometry {
  const shape = new Shape();
  points.forEach(([x, y], index) => { if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth, steps: 1, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8,
  });
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const width = Math.max(0.0001, bounds.max.x - bounds.min.x); const height = Math.max(0.0001, bounds.max.y - bounds.min.y);
  const position = geometry.getAttribute('position'); const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i += 1) uv.setXY(i, (position.getX(i) - bounds.min.x) / width, (position.getY(i) - bounds.min.y) / height);
  uv.needsUpdate = true;
  geometry.translate(0, 0, -depth * 0.5);
  geometry.computeVertexNormals();
  return geometry;
}

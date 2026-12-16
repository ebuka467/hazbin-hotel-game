import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { CharacterRig } from './CharacterFactory';
import {
  createBowWingGeometry,
  createCuffGeometry,
  createCleanCapsuleGeometry,
  createHairCapGeometry,
  createHairLockGeometry,
  createHandGeometry,
  createLoftGeometry,
  createNeckGeometry,
  createPanelGeometry,
  createTailoredPanelGeometry,
  tailoredFrontZ,
  createShoeGeometry,
  createShoulderPadGeometry,
  createSkirtGeometry,
} from './CharacterGeometry';
import { applyPaintedGradient } from './CharacterFaces';
import type { CharacterDefinition, CustomCharacterConfig } from '../types';

export interface CharacterDimensions {
  torsoHeight: number;
  legLength: number;
  armLength: number;
  hipsY: number;
  headY: number;
}

function polygon(points: [number, number][]): ReturnType<typeof createPanelGeometry> {
  return createPanelGeometry(points);
}

export function taperedTube(curve: CatmullRomCurve3, radius: number, segments = 24, sides = 10): TubeGeometry {
  const geometry = new TubeGeometry(curve, segments, radius, sides, false);
  const positions = geometry.getAttribute('position');
  const center = new Vector3();
  const vertex = new Vector3();
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    curve.getPointAt(t, center);
    const taper = Math.max(0.08, 1 - t * 0.88);
    for (let j = 0; j <= sides; j += 1) {
      const index = i * (sides + 1) + j;
      vertex.fromBufferAttribute(positions, index).sub(center).multiplyScalar(taper).add(center);
      positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function heart(size: number): ShapeGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.42 * size);
  shape.bezierCurveTo(-0.12 * size, -0.26 * size, -0.55 * size, 0.04 * size, -0.42 * size, 0.34 * size);
  shape.bezierCurveTo(-0.30 * size, 0.58 * size, -0.02 * size, 0.50 * size, 0, 0.28 * size);
  shape.bezierCurveTo(0.02 * size, 0.50 * size, 0.30 * size, 0.58 * size, 0.42 * size, 0.34 * size);
  shape.bezierCurveTo(0.55 * size, 0.04 * size, 0.12 * size, -0.26 * size, 0, -0.42 * size);
  return new ShapeGeometry(shape, 10);
}

function lock(rig: CharacterRig, parent: Group, points: Vector3[], radius: number, material: Material, ink = 1.15): Mesh {
  return rig.part(createHairLockGeometry(points, radius * 1.18, 'hero'), material, parent, { ink: Math.min(ink, 1.2) });
}

function bow(rig: CharacterRig, parent: Group, y: number, z: number, material: Material, size = 1): void {
  for (const side of [-1, 1]) {
    rig.part(createBowWingGeometry(side, 0.19 * size, 0.155 * size), material, parent, {
      position: [side * 0.0025 * size, y, z], outline: false,
    });
  }
  rig.part(new SphereGeometry(0.052 * size, 18, 12), material, parent, {
    position: [0, y, z + 0.018 * size], scale: [0.85, 1.08, 0.68], outline: false,
  });
}

function fashionHeel(rig: CharacterRig, parent: Group, y: number, z: number, material: Material): void {
  rig.part(createLoftGeometry([
    [0, 0.026, 0.025], [0.28, 0.019, 0.020], [0.78, 0.011, 0.013], [1, 0.014, 0.016],
  ], 0.115, { rows: 14, radial: 20, label: 'sculpted-stiletto-heel', cavity: (t) => t * 0.16 }), material, parent, {
    position: [0, y, z], outline: false,
  });
}

function lowerLegGarment(legLength: number, radius = 0.108): BufferGeometry {
  const geometry = createLoftGeometry([
    [0, radius * 1.00, radius * 1.02], [0.17, radius * 0.91, radius * 0.95],
    [0.28, radius * 0.94, radius * 0.98], [0.59, radius * 0.95, radius * 1.00],
    [0.93, radius * 0.90, radius * 0.94], [1, radius * 0.93, radius * 0.97],
  ], legLength * 0.58, {
    rows: 28, radial: 28, label: 'soft-joint-tailored-stocking-overlay',
    wave: (t, angle) => Math.exp(-Math.pow((t - 0.86) / 0.12, 2)) * Math.sin(angle * 4 + t * 18) * 0.016,
    cavity: (t) => Math.exp(-Math.pow(t / 0.08, 2)) * 0.16,
  });
  geometry.translate(0, -legLength * 0.40, 0);
  return geometry;
}

function runeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d')!;
  context.translate(256, 256);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 5;
  for (const radius of [205, 188, 112]) {
    context.beginPath(); context.arc(0, 0, radius, 0, Math.PI * 2); context.stroke();
  }
  context.lineWidth = 7;
  context.beginPath();
  for (let i = 0; i <= 5; i += 1) {
    const angle = -Math.PI / 2 + i * Math.PI * 0.8;
    const x = Math.cos(angle) * 184;
    const y = Math.sin(angle) * 184;
    if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
  }
  context.stroke();
  for (let i = 0; i < 24; i += 1) {
    context.save();
    context.rotate(i / 24 * Math.PI * 2);
    context.strokeRect(-5, -228, 10, i % 3 === 0 ? 24 : 13);
    if (i % 2 === 0) { context.beginPath(); context.moveTo(-9, -147); context.lineTo(9, -160); context.moveTo(0, -170); context.lineTo(0, -140); context.stroke(); }
    context.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function addDemonHalo(rig: CharacterRig, definition: CharacterDefinition, dimensions: CharacterDimensions): void {
  const texture = runeTexture();
  rig.ownedTextures.add(texture);
  const material = new MeshBasicMaterial({
    map: texture, color: new Color(definition.colors.glow).multiplyScalar(1.45), transparent: true, opacity: 0.66,
    blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  });
  material.toneMapped = false;
  rig.ownedMaterials.add(material);
  const halo = rig.part(new PlaneGeometry(2.75, 2.75), material, rig.demonGroup, {
    position: [0, dimensions.hipsY + 1.15, -0.48], outline: false,
  });
  halo.userData.spin = definition.id === 'vox' ? -0.32 : 0.18;
}

function addCostumeFoundation(rig: CharacterRig, definition: CharacterDefinition, d: CharacterDimensions): void {
  const { id, colors } = definition;
  const ivory = rig.material('#f4eadb', '#ffd4c7');
  const dark = rig.material('#1b1320', '#b54a72');
  const metal = rig.material('#d6a85c', '#ffe2a0', '#8a4d14', 0.1, 'metal');
  const skin = rig.material(colors.skin, '#ffc2c5', undefined, 0, 'skin');
  applyPaintedGradient(rig, skin, 'skin');
  const longNeck = id === 'carmilla' || id === 'zestial';
  let neckMaterial: Material = id === 'alastor' ? rig.material('#b78f8c', '#ffc2c5', undefined, 0, 'skin') : id === 'vox' ? dark : skin;
  if (id === 'vox') {
    const knit = document.createElement('canvas'); knit.width = 8; knit.height = 128;
    const knitContext = knit.getContext('2d')!;
    for (let band = 0; band < 8; band += 1) { knitContext.fillStyle = band % 2 ? '#151522' : '#b92347'; knitContext.fillRect(0, band * 16, 8, 16); }
    const knitTexture = new CanvasTexture(knit); knitTexture.colorSpace = SRGBColorSpace; rig.ownedTextures.add(knitTexture);
    neckMaterial = rig.material('#ffffff', colors.glow); (neckMaterial as import('../rendering/CelMaterial').CelMaterial).uniforms.uBaseMap.value = knitTexture;
  }
  rig.part(createNeckGeometry(longNeck ? 0.54 : 0.36, longNeck ? 0.096 : 0.115), neckMaterial, rig.torsoPivot, {
    position: [0, d.torsoHeight - (longNeck ? 0.04 : 0.06), 0], ink: 1.1,
  });
  if (!['carmilla', 'zestial', 'angel', 'charlie', 'alastor', 'vox'].includes(id)) {
    rig.part(createCuffGeometry(longNeck ? 0.108 : 0.128, longNeck ? 0.10 : 0.062, 1.12), ivory, rig.torsoPivot, {
      position: [0, d.torsoHeight + (longNeck ? 0.12 : 0.095), 0.005], outline: false,
    });
  }
  // Tailored waistcoat, pointed shirt collar, buttons, welt pocket and square.
  const vestMaterial = rig.material(colors.secondary, colors.glow);
  const dressed = !['angel', 'vaggie', 'carmilla', 'zestial', 'rosie', 'velvette', 'valentino'].includes(id) || Boolean(rig.characterId === 'custom');
  const surfaceZ = (x: number, y: number, layer = 0): number => tailoredFrontZ(d.torsoHeight, id, x, y) + 0.020 + layer;
  if (id === 'charlie') {
    const suspender = rig.material('#1a1420', colors.glow);
    for (const side of [-1, 1]) {
      rig.part(createTailoredPanelGeometry([
        [side * 0.092, d.torsoHeight * 0.18], [side * 0.112, d.torsoHeight * 0.18],
        [side * 0.118, d.torsoHeight * 0.76], [side * 0.098, d.torsoHeight * 0.76],
      ], d.torsoHeight, id, 0.012, 0.002, 0.036), suspender, rig.torsoPivot, { outline: false });
      rig.part(createTailoredPanelGeometry([
        [side * 0.008, d.torsoHeight * 0.905], [side * 0.135, d.torsoHeight * 0.975], [side * 0.082, d.torsoHeight * 0.845],
      ], d.torsoHeight, id, 0.025, 0.005, 0.038), ivory, rig.torsoPivot, { outline: false });
    }
    for (const y of [0.34, 0.48, 0.62]) rig.part(new SphereGeometry(0.013, 10, 8), dark, rig.torsoPivot, {
      position: [0, d.torsoHeight * y, surfaceZ(0, d.torsoHeight * y, 0.045)], scale: [1, 1, 0.45], outline: false,
    });
    bow(rig, rig.torsoPivot, d.torsoHeight * 0.91, surfaceZ(0, d.torsoHeight * 0.91, 0.055), dark, 0.74);
  } else if (id === 'alastor') {
    for (const side of [-1, 1]) rig.part(createTailoredPanelGeometry([
      [side * 0.008, d.torsoHeight * 0.91], [side * 0.125, d.torsoHeight * 0.98], [side * 0.078, d.torsoHeight * 0.85],
    ], d.torsoHeight, id, 0.024, 0.005, 0.038), ivory, rig.torsoPivot, { outline: false });
    for (const y of [0.47, 0.64]) {
      const py = d.torsoHeight * y; const z = surfaceZ(0, py, 0.046);
      rig.segment(rig.torsoPivot, new Vector3(-0.032, py - 0.025, z), new Vector3(0.032, py + 0.025, z), 0.008, dark, false);
      rig.segment(rig.torsoPivot, new Vector3(-0.032, py + 0.025, z), new Vector3(0.032, py - 0.025, z), 0.008, dark, false);
    }
    bow(rig, rig.torsoPivot, d.torsoHeight * 0.915, surfaceZ(0, d.torsoHeight * 0.915, 0.055), dark, 0.92);
  } else if (id === 'vox') {
    const stripe = rig.material('#151522', colors.glow);
    for (let band = 0; band < 5; band += 1) {
      const y = d.torsoHeight * (0.43 + band * 0.095);
      const halfWidth = 0.148 + band * 0.005;
      rig.part(createTailoredPanelGeometry([
        [-halfWidth, y], [halfWidth, y], [halfWidth, y + d.torsoHeight * 0.042], [-halfWidth, y + d.torsoHeight * 0.042],
      ], d.torsoHeight, id, 0.012, 0.002, 0.027), stripe, rig.torsoPivot, { outline: false });
    }
    const redVest = rig.material('#b92347', colors.glow);
    rig.part(createTailoredPanelGeometry([
      [-0.205, d.torsoHeight * 0.39], [0.205, d.torsoHeight * 0.39], [0.215, d.torsoHeight * 0.13],
      [0, d.torsoHeight * 0.075], [-0.215, d.torsoHeight * 0.13],
    ], d.torsoHeight, id, 0.024, 0.005, 0.030), redVest, rig.torsoPivot, { outline: false });
    for (const y of [0.18, 0.25, 0.32]) rig.part(new SphereGeometry(0.013, 10, 8), dark, rig.torsoPivot, {
      position: [0, d.torsoHeight * y, surfaceZ(0, d.torsoHeight * y, 0.050)], scale: [1, 1, 0.45], outline: false,
    });
    bow(rig, rig.torsoPivot, d.torsoHeight * 0.91, surfaceZ(0, d.torsoHeight * 0.91, 0.060), rig.material('#d92d55', colors.glow), 1.18);
  } else if (dressed) {
    for (const side of [-1, 1]) {
      rig.part(createTailoredPanelGeometry([
        [0, d.torsoHeight * 0.60], [side * 0.19, d.torsoHeight * 0.77],
        [side * 0.255, d.torsoHeight * 0.73], [side * 0.185, d.torsoHeight * 0.18],
        [0, d.torsoHeight * 0.10],
      ], d.torsoHeight, id, 0.028, 0.006, 0.030), vestMaterial, rig.torsoPivot, { outline: false });
    }
    for (let i = 0; i < 3; i += 1) {
      const y = d.torsoHeight * (0.28 + i * 0.115);
      rig.part(new SphereGeometry(0.019, 12, 8), id === 'lucifer' || id === 'pentious' ? metal : ivory, rig.torsoPivot, {
        position: [0, y, surfaceZ(0, y, 0.045)], scale: [1, 1, 0.5], outline: false,
      });
    }
    for (const side of [-1, 1]) {
      rig.part(createTailoredPanelGeometry([
        [side * 0.008, d.torsoHeight * 0.905], [side * 0.13, d.torsoHeight * 0.975], [side * 0.078, d.torsoHeight * 0.855],
      ], d.torsoHeight, id, 0.025, 0.005, 0.035), ivory, rig.torsoPivot, { outline: false });
    }
    rig.part(createTailoredPanelGeometry([
      [-0.265, d.torsoHeight * 0.65], [-0.15, d.torsoHeight * 0.65], [-0.165, d.torsoHeight * 0.73],
      [-0.215, d.torsoHeight * 0.69], [-0.25, d.torsoHeight * 0.745],
    ], d.torsoHeight, id, 0.021, 0.004, 0.036), id === 'lucifer' ? metal : rig.material(colors.accent, colors.glow), rig.torsoPivot, { outline: false });
    bow(rig, rig.torsoPivot, d.torsoHeight * 0.905, surfaceZ(0, d.torsoHeight * 0.905, 0.052), id === 'husk' ? dark : rig.material(colors.accent, colors.glow), id === 'husk' ? 0.85 : 0.90);
  }

  const armPairs = [
    [rig.leftElbow, -1], [rig.rightElbow, 1],
    ...rig.extraElbows.map((elbow, index) => [elbow, index % 2 ? 1 : -1] as const),
  ] as const;
  for (const [elbow, side] of armPairs) {
    const lower = d.armLength * 0.52;
    const clawed = ['alastor', 'vox', 'valentino', 'carmilla', 'zestial'].includes(id);
    if (!['carmilla', 'angel', 'husk', 'vaggie', 'velvette'].includes(id)) {
      const cuffHeight = id === 'rosie' ? 0.17 : id === 'vox' ? 0.15 : id === 'charlie' ? 0.14 : 0.12;
      const cuffRadius = id === 'vox' ? 0.090 : id === 'charlie' ? 0.086 : 0.079;
      rig.part(createCuffGeometry(cuffRadius, cuffHeight, id === 'rosie' ? 1.34 : 1.12), id === 'alastor' || id === 'rosie' ? dark : id === 'vox' ? rig.material('#77dce5', colors.glow) : ivory, elbow, {
        position: [0, -lower + cuffHeight * 0.78, 0], outline: false,
      });
    }
    const fingerMaterial = id === 'vox' ? rig.material('#218fa8', colors.glow, '#3de7ff', 0.32, 'skin') : id === 'carmilla' ? ivory : ['alastor', 'zestial', 'valentino'].includes(id) ? dark : skin;
    const handScale = id === 'carmilla' ? 0.72 : 0.62;
    rig.part(createHandGeometry(side, clawed), fingerMaterial, elbow, {
      position: [0, -lower * 0.89, 0.016], scale: [handScale, id === 'carmilla' ? 0.78 : handScale, handScale], ink: 1.0,
    });
  }
}

function addHairAndHeadDetails(rig: CharacterRig, definition: CharacterDefinition): void {
  const { id, colors } = definition;
  const hair = rig.material(colors.hair, colors.glow, undefined, 0, 'hair');
  applyPaintedGradient(rig, hair, 'hair');
  if (id === 'charlie') {
    const back = new Group();
    rig.headPivot.add(back);
    for (let i = -1; i <= 1; i += 1) {
      lock(rig, back, [new Vector3(i * 0.14, 0.13, -0.24), new Vector3(i * 0.18, -0.38, -0.34), new Vector3(i * 0.22 + 0.06, -0.92 + Math.abs(i) * 0.08, -0.27)], 0.165, hair);
    }
    rig.registerSway(back, 'x', 0.045, 0.4);
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.29, 0.17, 0.06), new Vector3(side * 0.35, -0.24, 0.08), new Vector3(side * 0.29, -0.70, -0.02)], 0.068, hair);
    }
    lock(rig, rig.headPivot, [new Vector3(-0.14, 0.30, 0.14), new Vector3(-0.05, 0.33, 0.28), new Vector3(0.11, 0.24, 0.32), new Vector3(0.25, 0.09, 0.28)], 0.074, hair, 1.0);
    lock(rig, rig.headPivot, [new Vector3(-0.20, 0.24, 0.22), new Vector3(-0.02, 0.25, 0.31), new Vector3(0.18, 0.14, 0.31)], 0.054, hair, 0.9);
    lock(rig, rig.headPivot, [new Vector3(-0.12, 0.30, 0.15), new Vector3(-0.27, 0.18, 0.23), new Vector3(-0.30, 0.03, 0.20)], 0.060, hair, 0.9);
  } else if (id === 'vaggie') {
    const tips = rig.material('#e7b5c8', colors.glow, '#ff9bb5', 0.06, 'hair');
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.31, 0.1, -0.12), new Vector3(side * 0.38, -0.48, -0.2), new Vector3(side * 0.29, -1.04, -0.12)], 0.11, hair);
      lock(rig, rig.headPivot, [new Vector3(side * 0.29, -0.75, -0.14), new Vector3(side * 0.28, -1.03, -0.1)], 0.065, tips, 1);
    }
    lock(rig, rig.headPivot, [new Vector3(0.21, 0.4, 0.2), new Vector3(-0.08, 0.42, 0.3), new Vector3(-0.31, 0.18, 0.3)], 0.09, hair);
  } else if (id === 'alastor') {
    const coral = rig.material('#e75b78', colors.glow, undefined, 0, 'hair');
    const rootRed = rig.material('#74182b', colors.glow, undefined, 0, 'hair');
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [
        new Vector3(side * 0.04, 0.36, 0.10), new Vector3(side * 0.20, 0.41, 0.15),
        new Vector3(side * 0.36, 0.32, 0.14), new Vector3(side * 0.43, 0.19, 0.08),
      ], 0.105, hair, 1.0);
      for (let strand = 0; strand < 3; strand += 1) {
        lock(rig, rig.headPivot, [
          new Vector3(side * (0.25 + strand * 0.025), 0.23 - strand * 0.035, -0.035 - strand * 0.025),
          new Vector3(side * (0.39 + strand * 0.018), 0.01 - strand * 0.025, 0.005 - strand * 0.02),
          new Vector3(side * (0.43 + strand * 0.025), -0.16 + strand * 0.025, -0.025 - strand * 0.02),
        ], 0.064 - strand * 0.007, strand === 2 ? coral : rootRed, 0.9);
      }
    }
    const sweeps: [Vector3[], number][] = [
      [[new Vector3(-0.10, 0.34, 0.14), new Vector3(-0.02, 0.41, 0.27), new Vector3(0.18, 0.33, 0.35), new Vector3(0.35, 0.18, 0.29)], 0.104],
      [[new Vector3(-0.16, 0.29, 0.16), new Vector3(-0.06, 0.35, 0.32), new Vector3(0.15, 0.26, 0.37), new Vector3(0.29, 0.12, 0.30)], 0.100],
      [[new Vector3(-0.20, 0.20, 0.15), new Vector3(-0.10, 0.27, 0.32), new Vector3(0.10, 0.19, 0.36), new Vector3(0.24, 0.09, 0.30)], 0.080],
    ];
    for (const [points, width] of sweeps) lock(rig, rig.headPivot, points, width, hair, 1.0);
    lock(rig, rig.headPivot, [new Vector3(-0.08, 0.38, 0.29), new Vector3(0.02, 0.38, 0.39), new Vector3(0.22, 0.28, 0.39)], 0.028, coral, 0.7);
    lock(rig, rig.headPivot, [new Vector3(-0.12, 0.31, 0.30), new Vector3(-0.02, 0.30, 0.40), new Vector3(0.17, 0.21, 0.40)], 0.022, coral, 0.7);
    for (let i = -2; i <= 2; i += 1) {
      lock(rig, rig.headPivot, [new Vector3(i * 0.10, 0.35 - Math.abs(i) * 0.02, -0.18), new Vector3(i * 0.155, 0.04, -0.36), new Vector3(i * 0.22 + Math.sign(i) * 0.035, -0.24 + Math.abs(i) * 0.05, -0.27)], 0.102, i === 0 ? rootRed : hair, 1.05);
    }
  } else if (id === 'velvette') {
    const tieMat = rig.material('#151522', colors.glow);
    const streak = rig.material('#f3e5dc', colors.glow, undefined, 0, 'hair');
    const inner = rig.material('#29243d', colors.glow, undefined, 0, 'hair');
    for (const side of [-1, 1]) {
      const ponytail = new Group(); rig.headPivot.add(ponytail);
      const path = [
        new Vector3(side * 0.27, 0.31, -0.06), new Vector3(side * 0.58, 0.57, -0.11),
        new Vector3(side * 0.79, 0.24, -0.10), new Vector3(side * 0.70, -0.31, -0.02),
        new Vector3(side * 0.48, -0.50, 0.08),
      ];
      lock(rig, ponytail, path, 0.185, hair, 1.1);
      lock(rig, ponytail, path.map((point) => point.clone().add(new Vector3(0, -0.025, -0.075))), 0.135, inner, 0.8);
      lock(rig, ponytail, path.map((point, index) => point.clone().add(new Vector3(side * (index > 1 ? 0.018 : 0), 0.01, 0.135))), 0.052, streak, 0.65);
      const tie = new Group(); tie.position.set(side * 0.31, 0.31, 0.02); rig.headPivot.add(tie);
      bow(rig, tie, 0, 0, tieMat, 0.56);
      rig.registerSway(ponytail, 'z', 0.05, side);
    }
    lock(rig, rig.headPivot, [new Vector3(-0.23, 0.31, 0.16), new Vector3(-0.04, 0.36, 0.30), new Vector3(0.20, 0.20, 0.31)], 0.085, hair, 1.0);
    lock(rig, rig.headPivot, [new Vector3(-0.15, 0.33, 0.24), new Vector3(0.02, 0.32, 0.34), new Vector3(0.14, 0.24, 0.34)], 0.026, streak, 0.5);
  } else if (id === 'rosie') {
    const pinkStreak = rig.material('#c8909c', colors.glow, undefined, 0, 'hair');
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [
        new Vector3(side * 0.06, 0.30, 0.18), new Vector3(side * 0.24, 0.27, 0.29),
        new Vector3(side * 0.32, 0.08, 0.26), new Vector3(side * 0.23, -0.08, 0.28),
      ], 0.075, hair, 1.0);
      lock(rig, rig.headPivot, [
        new Vector3(side * 0.28, 0.13, 0.04), new Vector3(side * 0.36, -0.08, 0.06), new Vector3(side * 0.27, -0.28, 0.10),
      ], 0.080, hair, 1.0);
      lock(rig, rig.headPivot, [
        new Vector3(side * 0.12, 0.31, 0.25), new Vector3(side * 0.25, 0.23, 0.33), new Vector3(side * 0.27, 0.10, 0.31),
      ], 0.022, pinkStreak, 0.5);
    }
  } else if (id === 'custom') {
    lock(rig, rig.headPivot, [new Vector3(-0.22, 0.29, 0.14), new Vector3(-0.02, 0.38, 0.29), new Vector3(0.25, 0.18, 0.30)], 0.092, hair, 1.0);
    lock(rig, rig.headPivot, [new Vector3(-0.26, 0.20, 0.12), new Vector3(-0.33, -0.04, 0.17), new Vector3(-0.28, -0.31, 0.10)], 0.070, hair, 0.9);
    lock(rig, rig.headPivot, [new Vector3(0.17, 0.26, -0.15), new Vector3(0.29, -0.05, -0.26), new Vector3(0.22, -0.44, -0.20)], 0.095, hair, 1.0);
  } else if (id === 'husk') {
    const fur = rig.material('#80666a', '#ffc59f', undefined, 0, 'hair');
    for (const side of [-1, 1]) for (let i = 0; i < 3; i += 1) {
      lock(rig, rig.headPivot, [
        new Vector3(side * 0.25, 0.02 - i * 0.08, 0.14),
        new Vector3(side * (0.38 + i * 0.025), -0.04 - i * 0.09, 0.17),
        new Vector3(side * (0.51 + i * 0.03), -0.02 - i * 0.11, 0.12),
      ], 0.078 - i * 0.008, fur, 1.0);
    }
  } else if (id === 'lucifer') {
    lock(rig, rig.headPivot, [new Vector3(-0.26, 0.32, 0.2), new Vector3(0.02, 0.44, 0.31), new Vector3(0.26, 0.28, 0.26)], 0.09, hair);
  }
}

function addCharacterSpecifics(rig: CharacterRig, definition: CharacterDefinition, d: CharacterDimensions, custom?: CustomCharacterConfig): void {
  const { id, colors } = definition;
  const dark = rig.material('#1b1320', '#b54a72');
  const accent = rig.material(colors.accent, colors.glow);
  const metal = rig.material('#d6a85c', '#ffe2a0', '#8a4d14', 0.1, 'metal');
  if (id === 'vaggie') {
    const ivory = rig.material('#eee6dc', colors.glow);
    // Cropped V-neck, black collar and sleeve bands; the torso UV map leaves the midriff bare.
    for (const side of [-1, 1]) {
      rig.part(createTailoredPanelGeometry([
        [side * 0.24, d.torsoHeight * 0.93], [side * 0.15, d.torsoHeight * 0.91],
        [side * 0.012, d.torsoHeight * 0.70], [side * 0.012, d.torsoHeight * 0.77],
      ], d.torsoHeight, id, 0.018, 0.004, 0.028), dark, rig.torsoPivot, { outline: false });
      for (const arm of [side < 0 ? rig.leftArm : rig.rightArm]) rig.part(new TorusGeometry(0.103, 0.016, 8, 28), dark, arm, {
        position: [0, -d.armLength * 0.235, 0], rotation: [Math.PI / 2, 0, 0], outline: false,
      });
    }
    rig.part(createCuffGeometry(0.122, 0.055, 1.02), dark, rig.torsoPivot, { position: [0, d.torsoHeight + 0.19, 0], outline: false });
    rig.part(createSkirtGeometry(0.48, 0.28, 0.43, 10, { style: 'a-line', hemWave: 0.008 }), dark, rig.hips, { position: [0, 0.14, 0], ink: 1.35 });
    rig.part(createCuffGeometry(0.292, 0.072, 1.01), ivory, rig.hips, { position: [0, 0.18, 0], scale: [1, 1, 0.82], outline: false });
    bow(rig, rig.headPivot, 0.20, -0.30, accent, 1.32);
    for (const [leg, knee] of [[rig.leftLeg, rig.leftKnee], [rig.rightLeg, rig.rightKnee]] as const) {
      const stocking = rig.part(lowerLegGarment(d.legLength), dark, leg, { outline: false });
      rig.registerSoftJoint(stocking, knee, -d.legLength * 0.5, 0.18);
      fashionHeel(rig, knee, -d.legLength * 0.5 - 0.058, 0.012, dark);
    }
  }
  if (id === 'angel') {
    const stripe = rig.material('#dd5c8d', colors.glow);
    const lapel = rig.material('#b92c55', colors.glow);
    for (const side of [-1, 1]) rig.part(createTailoredPanelGeometry([
      [side * 0.04, d.torsoHeight * 0.92], [side * 0.27, d.torsoHeight * 0.87],
      [side * 0.16, d.torsoHeight * 0.72], [side * 0.03, d.torsoHeight * 0.58],
    ], d.torsoHeight, id, 0.024, 0.006, 0.038), lapel, rig.torsoPivot, { outline: false });
    bow(rig, rig.torsoPivot, d.torsoHeight * 0.88, tailoredFrontZ(d.torsoHeight, id, 0, d.torsoHeight * 0.88) + 0.095, dark, 1.02);
    rig.part(createSkirtGeometry(0.36, 0.30, 0.315, 8), dark, rig.hips, { position: [0, 0.13, 0], scale: [1, 1, 0.96], ink: 1.3 });
    for (const arm of [rig.leftArm, rig.rightArm, ...rig.extraArms]) rig.part(new TorusGeometry(0.095, 0.022, 10, 28), stripe, arm, { position: [0, -0.28, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    for (const elbow of [rig.leftElbow, rig.rightElbow, ...rig.extraElbows]) rig.part(new TorusGeometry(0.078, 0.022, 10, 28), stripe, elbow, { position: [0, -0.22, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    for (const [leg, knee] of [[rig.leftLeg, rig.leftKnee], [rig.rightLeg, rig.rightKnee]] as const) {
      const stocking = rig.part(lowerLegGarment(d.legLength), dark, leg, { outline: false });
      rig.registerSoftJoint(stocking, knee, -d.legLength * 0.5, 0.18);
      for (const y of [-0.18, -0.36]) rig.part(new TorusGeometry(0.095, 0.018, 10, 28), stripe, knee, { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
      fashionHeel(rig, knee, -d.legLength * 0.5 - 0.058, 0.012, accent);
    }
  }
  if (id === 'rosie') {
    const bodice = rig.material('#a64960', colors.glow);
    const paleDrape = rig.material('#c7a7aa', colors.glow);
    rig.part(createTailoredPanelGeometry([
      [-0.25, d.torsoHeight * 0.86], [0.25, d.torsoHeight * 0.86], [0.20, d.torsoHeight * 0.61],
      [0, d.torsoHeight * 0.56], [-0.20, d.torsoHeight * 0.61],
    ], d.torsoHeight, id, 0.024, 0.006, 0.025), bodice, rig.torsoPivot, { outline: false });
    rig.part(createTailoredPanelGeometry([
      [-0.26, d.torsoHeight * 0.61], [-0.12, d.torsoHeight * 0.64], [0, d.torsoHeight * 0.58], [0.12, d.torsoHeight * 0.64],
      [0.26, d.torsoHeight * 0.61], [0.20, d.torsoHeight * 0.20], [0, d.torsoHeight * 0.12], [-0.20, d.torsoHeight * 0.20],
    ], d.torsoHeight, id, 0.032, 0.007, 0.034), dark, rig.torsoPivot, { ink: 0.8 });
    for (const y of [0.27, 0.38, 0.49]) rig.part(new SphereGeometry(0.014, 10, 8), metal, rig.torsoPivot, {
      position: [0, d.torsoHeight * y, tailoredFrontZ(d.torsoHeight, id, 0, d.torsoHeight * y) + 0.075], scale: [1, 1, 0.45], outline: false,
    });
    rig.part(createCuffGeometry(0.142, 0.17, 1.06), dark, rig.torsoPivot, { position: [0, d.torsoHeight + 0.14, 0], outline: false });
    for (const y of [d.torsoHeight + 0.04, d.torsoHeight + 0.095]) rig.part(new TorusGeometry(0.148, 0.006, 6, 32), bodice, rig.torsoPivot, {
      position: [0, y, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.90, 1], outline: false,
    });
    for (const side of [-1, 1]) {
      rig.part(createShoulderPadGeometry(side), bodice, rig.torsoPivot, { position: [side * 0.30, d.torsoHeight * 0.87, 0.005], scale: [1.18, 1.25, 1.15], ink: 1.1 });
      const drape = new Group(); drape.position.set(side * 0.28, -0.02, -0.015); drape.rotation.y = side * 0.70; rig.hips.add(drape);
      rig.part(createPanelGeometry([[-0.14, 0.08], [0.15, 0.03], [0.20, -0.48], [0.10, -1.12], [-0.02, -1.24], [-0.12, -0.62]], 0.026, 0.007, 0.055), paleDrape, drape, { outline: false });
      rig.registerSway(drape, 'z', 0.025, side);
    }
    const gownHeight = d.hipsY + 0.02;
    for (const [t, radius] of [[0.86, 0.527], [0.93, 0.561], [0.99, 0.592]] as const) rig.part(new TorusGeometry(radius, 0.008, 6, 64), dark, rig.hips, {
      position: [0, 0.12 - gownHeight * t, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.78, 1], outline: false,
    });
    bow(rig, rig.torsoPivot, d.torsoHeight * 0.86, tailoredFrontZ(d.torsoHeight, id, 0, d.torsoHeight * 0.86) + 0.06, accent, 0.52);
  }
  if (id === 'velvette') {
    const navy = rig.material('#20263a', colors.glow);
    const lining = rig.material('#8f2749', colors.glow);
    const black = rig.material('#11141f', colors.glow);
    const ivory = rig.material('#f0e6dc', colors.glow);
    // Sleeveless open coat, heart crop top and high waist over navy/desire striped trousers.
    for (const side of [-1, 1]) {
      rig.part(createTailoredPanelGeometry([
        [side * 0.17, d.torsoHeight * 0.95], [side * 0.36, d.torsoHeight * 0.88],
        [side * 0.31, d.torsoHeight * 0.20], [side * 0.21, d.torsoHeight * 0.16],
      ], d.torsoHeight, id, 0.036, 0.008, 0.035), navy, rig.torsoPivot, { ink: 1.0 });
      rig.part(createTailoredPanelGeometry([
        [side * 0.16, d.torsoHeight * 0.93], [side * 0.28, d.torsoHeight * 0.86],
        [side * 0.19, d.torsoHeight * 0.68], [side * 0.12, d.torsoHeight * 0.76],
      ], d.torsoHeight, id, 0.024, 0.005, 0.064), lining, rig.torsoPivot, { outline: false });
      const tail = new Group(); tail.position.set(side * 0.24, 0.13, -0.13); tail.rotation.set(-0.05, side * 0.22, side * -0.025); rig.hips.add(tail);
      const tailPoints: [number, number][] = [[-0.15, 0.04], [0.15, 0.04], [0.19, -0.98], [side * 0.04, -1.10], [-0.17, -0.96]];
      rig.part(createPanelGeometry(tailPoints, 0.04, 0.008, 0.06), navy, tail, { ink: 1.25 });
      rig.part(createPanelGeometry(tailPoints.map(([x, y]) => [x * 0.78, y * 0.96 - 0.02] as [number, number]), 0.018, 0.004, 0.065), lining, tail, { position: [0, 0, 0.028], outline: false });
      rig.registerSway(tail, 'x', 0.045, side);
      const knee = side < 0 ? rig.leftKnee : rig.rightKnee;
      rig.part(new SphereGeometry(0.047, 14, 10), ivory, knee, { position: [0, -d.legLength * 0.5 - 0.068, 0.335], scale: [1.25, 0.72, 0.62], outline: false });
      // Porcelain skull earrings.
      rig.part(new SphereGeometry(0.047, 14, 10), ivory, rig.headPivot, { position: [side * 0.37, -0.14, 0.13], scale: [0.92, 1.05, 0.55], outline: false });
      for (const eyeSide of [-1, 1]) rig.part(new SphereGeometry(0.009, 8, 6), black, rig.headPivot, { position: [side * 0.37 + eyeSide * 0.015, -0.135, 0.156], outline: false });
    }
    for (const x of [-0.072, 0.072]) {
      const y = d.torsoHeight * 0.75;
      rig.part(heart(0.095), accent, rig.torsoPivot, { position: [x, y, tailoredFrontZ(d.torsoHeight, id, x, y) + 0.052], outline: false });
    }
    rig.part(createCuffGeometry(0.14, 0.15, 1.02), black, rig.torsoPivot, { position: [0, d.torsoHeight + 0.13, 0], outline: false });
    rig.part(createCuffGeometry(0.295, 0.085, 1.01), navy, rig.hips, { position: [0, 0.20, 0], scale: [1, 1, 0.80], outline: false });
    rig.part(heart(0.14), ivory, rig.hips, { position: [0, 0.155, 0.245], outline: false });
    for (const x of [-0.20, -0.13]) rig.part(heart(0.075), accent, rig.torsoPivot, {
      position: [x, d.torsoHeight * (0.86 + (x + 0.2)), tailoredFrontZ(d.torsoHeight, id, x, d.torsoHeight * 0.88) + 0.095], outline: false,
    });
  }
  if (id === 'vox') {
    const bezel = rig.material('#080e18', colors.glow, undefined, 0, 'metal');
    for (const side of [-1, 1]) {
      rig.part(new BoxGeometry(0.045, 0.61, 0.045), bezel, rig.headPivot, { position: [side * 0.375, 0, 0.315], outline: false });
      rig.part(new CylinderGeometry(0.048, 0.048, 0.04, 12), metal, rig.headPivot, { position: [side * 0.445, -0.15, 0.12], rotation: [0, 0, Math.PI / 2], outline: false });
      for (let i = 0; i < 4; i += 1) rig.part(new BoxGeometry(0.02, 0.025, 0.2), bezel, rig.headPivot, { position: [side * 0.427, 0.17 - i * 0.06, -0.02], outline: false });
    }
    for (const y of [-0.295, 0.295]) rig.part(new BoxGeometry(0.78, 0.04, 0.045), bezel, rig.headPivot, { position: [0, y, 0.315], outline: false });
    const cable = new CatmullRomCurve3([
      new Vector3(0, 0.25, -0.18), new Vector3(0.55, 0.05, -0.32), new Vector3(0.78, -0.35, -0.05),
      new Vector3(0.58, -0.72, 0.12), new Vector3(0.82, -0.95, 0.20),
    ]);
    const cableGroup = new Group();
    rig.hips.add(cableGroup);
    rig.part(new TubeGeometry(cable, 28, 0.032, 10, false), rig.material('#07111b', '#193447'), cableGroup, { outline: false });
    rig.part(new BoxGeometry(0.16, 0.12, 0.22), bezel, cableGroup, { position: [0.82, -0.95, 0.22], rotation: [0.2, 0, -0.35], ink: 1.1 });
    rig.part(new BoxGeometry(0.08, 0.05, 0.012), rig.glow(colors.glow, 0.65), cableGroup, { position: [0.82, -0.95, 0.338], rotation: [0.2, 0, -0.35], outline: false });
    rig.registerSway(cableGroup, 'y', 0.14, 1.2);
  }
  if (id === 'husk') {
    const bottle = new Group();
    bottle.position.set(-0.38, -0.02, 0.05);
    bottle.rotation.z = -0.18;
    rig.hips.add(bottle);
    const glass = rig.material('#6d321f', '#f2ae5f', '#9b3c12', 0.08);
    rig.part(new CylinderGeometry(0.09, 0.11, 0.42, 10), glass, bottle, { ink: 1.3 });
    rig.part(new CylinderGeometry(0.04, 0.055, 0.2, 8), glass, bottle, { position: [0, 0.28, 0], outline: false });
    rig.part(new CylinderGeometry(0.112, 0.112, 0.16, 10), rig.material('#e5cf9f'), bottle, { position: [0, -0.02, 0], outline: false });
    const tailCurve = new CatmullRomCurve3([new Vector3(0, 0.1, -0.2), new Vector3(-0.4, 0, -0.6), new Vector3(-0.65, 0.35, -0.85), new Vector3(-0.4, 0.6, -0.95)]);
    const tail = new Group(); rig.hips.add(tail);
    rig.part(taperedTube(tailCurve, 0.075), dark, tail, { ink: 1.3 });
    rig.registerSway(tail, 'y', 0.18, 2.2);
  }
  if (id === 'pentious') {
    rig.part(new TorusGeometry(0.17, 0.045, 8, 20), metal, rig.torsoPivot, { position: [0.2, d.torsoHeight * 0.67, 0.33], outline: false });
    for (let tooth = 0; tooth < 8; tooth += 1) {
      const angle = tooth / 8 * Math.PI * 2;
      rig.part(new BoxGeometry(0.055, 0.055, 0.04), metal, rig.torsoPivot, { position: [0.2 + Math.cos(angle) * 0.2, d.torsoHeight * 0.67 + Math.sin(angle) * 0.2, 0.33], rotation: [0, 0, angle], outline: false });
    }
    for (const side of [-1, 1]) rig.part(new SphereGeometry(0.16, 12, 8), metal, rig.torsoPivot, { position: [side * 0.44, d.torsoHeight * 0.9, 0], scale: [1.3, 0.4, 0.9], outline: false });
  }
  if (id === 'valentino') {
    const ivory = rig.material('#f0e8e3', colors.glow);
    const fur = rig.material('#f3e9e6', colors.glow, undefined, 0, 'hair');
    const velvet = rig.material('#8d204d', colors.glow);
    const lining = rig.material('#b52b61', colors.glow);
    // Cropped white studio jacket over a diamond-mesh lavender body.
    for (const side of [-1, 1]) {
      rig.part(createTailoredPanelGeometry([
        [side * 0.14, d.torsoHeight * 0.94], [side * 0.38, d.torsoHeight * 0.88],
        [side * 0.33, d.torsoHeight * 0.34], [side * 0.18, d.torsoHeight * 0.29], [side * 0.11, d.torsoHeight * 0.60],
      ], d.torsoHeight, id, 0.032, 0.008, 0.035), ivory, rig.torsoPivot, { ink: 1.0 });
      rig.part(createTailoredPanelGeometry([
        [side * 0.09, d.torsoHeight * 0.94], [side * 0.29, d.torsoHeight * 0.87],
        [side * 0.19, d.torsoHeight * 0.78], [side * 0.23, d.torsoHeight * 0.74], [side * 0.09, d.torsoHeight * 0.58],
      ], d.torsoHeight, id, 0.026, 0.006, 0.076), ivory, rig.torsoPivot, { outline: false });
      for (const y of [0.48, 0.66]) rig.part(heart(0.065), metal, rig.torsoPivot, {
        position: [side * 0.235, d.torsoHeight * y, tailoredFrontZ(d.torsoHeight, id, side * 0.235, d.torsoHeight * y) + 0.080], outline: false,
      });
      const chain = new CatmullRomCurve3([new Vector3(side * 0.3, d.torsoHeight * 0.7, 0.31), new Vector3(side * 0.18, d.torsoHeight * 0.48, 0.35), new Vector3(0, d.torsoHeight * 0.43, 0.34)]);
      rig.part(new TubeGeometry(chain, 16, 0.014, 6, false), metal, rig.torsoPivot, { outline: false });
      const mirror = (points: [number, number][]) => {
        const mapped = points.map(([x, y]) => [x * side, y] as [number, number]); return side < 0 ? mapped.reverse() : mapped;
      };
      const coat = new Group(); coat.position.set(side * 0.19, 0.10, -0.23); coat.rotation.set(-0.045, side * 0.13, side * -0.025); rig.hips.add(coat);
      const coatPoints = mirror([[-0.16, 0.14], [0.18, 0.14], [0.32, -1.38], [0.08, -1.60], [-0.25, -1.45]]);
      rig.part(createPanelGeometry(coatPoints, 0.045, 0.009, 0.055), velvet, coat, { ink: 1.25 });
      rig.part(createPanelGeometry(mirror([[-0.10, 0.10], [0.12, 0.10], [0.23, -1.35], [0.07, -1.49], [-0.16, -1.39]]), 0.018, 0.004, 0.060), lining, coat, { position: [0, 0, 0.035], outline: false });
      rig.part(createPanelGeometry(mirror([[-0.17, 0.12], [-0.105, 0.12], [-0.17, -1.40], [-0.26, -1.46]]), 0.020, 0.004, 0.05), fur, coat, { position: [0, 0, 0.058], outline: false });
      const hem = [new Vector3(-0.25 * side, -1.45, 0.07), new Vector3(0.08 * side, -1.60, 0.07), new Vector3(0.32 * side, -1.38, 0.07)];
      for (let tuft = 0; tuft < 10; tuft += 1) {
        const u = tuft / 9 * 2; const segment = Math.min(1, Math.floor(u)); const point = hem[segment].clone().lerp(hem[segment + 1], u - segment);
        rig.part(createPanelGeometry([[-0.065, 0.045], [0.065, 0.045], [0.018 * side, -0.13]], 0.018, 0.003, 0.03), fur, coat, { position: [point.x, point.y, point.z], outline: false });
      }
      rig.registerSway(coat, 'x', 0.035, side);
      const knee = side < 0 ? rig.leftKnee : rig.rightKnee;
      rig.part(new SphereGeometry(0.10, 16, 10), metal, knee, { position: [0, -d.legLength * 0.5 - 0.082, 0.325], scale: [0.92, 0.42, 1.25], outline: false });
    }
    // Oversized heart-speckled white moth-fur collar.
    rig.part(createCuffGeometry(0.30, 0.28, 1.52), fur, rig.torsoPivot, { position: [0, d.torsoHeight + 0.10, 0.01], scale: [1.34, 1, 1.08], ink: 1.0 });
    for (let tuft = 0; tuft <= 10; tuft += 1) {
      const angle = tuft / 10 * Math.PI; const x = Math.cos(angle) * 0.44; const z = Math.sin(angle) * 0.27 + 0.015;
      rig.part(new SphereGeometry(0.125, 16, 10), fur, rig.torsoPivot, { position: [x, d.torsoHeight - 0.035 + Math.sin(tuft * 1.7) * 0.018, z], scale: [1.25, 0.86, 0.95], outline: false });
      if (tuft > 1 && tuft < 9 && tuft % 2 === 0) rig.part(heart(0.075), accent, rig.torsoPivot, { position: [x, d.torsoHeight - 0.025, z + 0.112], rotation: [0, 0, (tuft - 5) * -0.08], outline: false });
    }
  }
  if (id === 'charlie' || id === 'lucifer') {
    const haloGold = rig.material('#e9bd5f', '#fff0b0', '#ffd86a', id === 'lucifer' ? 1.1 : 0.82, 'metal');
    const halo = rig.part(new TorusGeometry(id === 'lucifer' ? 0.36 : 0.29, 0.012, 8, 48), haloGold, rig.headPivot, {
      position: [0, id === 'lucifer' ? 1.02 : 0.64, -0.02], rotation: [Math.PI / 2 + 0.12, 0, 0], outline: false,
    });
    halo.userData.spin = id === 'lucifer' ? 0.16 : -0.12;
    if (id === 'lucifer') {
      const piping = rig.material('#c99a4b', '#ffe2a0', undefined, 0, 'metal');
      for (const side of [-1, 1]) rig.part(createTailoredPanelGeometry([
        [side * 0.258, d.torsoHeight * 0.85], [side * 0.066, d.torsoHeight * 0.45],
        [side * 0.059, d.torsoHeight * 0.455], [side * 0.249, d.torsoHeight * 0.855],
      ], d.torsoHeight, id, 0.012, 0.0025, 0.054), piping, rig.torsoPivot, { outline: false });
    }
  }
  if (id === 'lucifer') {
    const snake = new CatmullRomCurve3([new Vector3(-0.31, 0.45, 0.08), new Vector3(0, 0.49, 0.35), new Vector3(0.31, 0.53, 0.08), new Vector3(0.22, 0.72, 0.12)]);
    rig.part(new TubeGeometry(snake, 18, 0.035, 7, false), rig.material('#6c9b5b', '#ffd76a'), rig.headPivot, { outline: false });
    rig.part(new SphereGeometry(0.055, 10, 8), rig.material('#78aa62'), rig.headPivot, { position: [0.22, 0.72, 0.12], outline: false });
  }
  if (custom?.suit === 'showman') {
    const coat = rig.material(colors.primary, colors.glow);
    for (const side of [-1, 1]) {
      const tail = new Group();
      tail.position.set(side * 0.18, 0.15, -0.22);
      tail.rotation.x = -0.12;
      rig.hips.add(tail);
      rig.part(polygon([[-0.14, 0], [0.14, 0], [0.12, -0.9], [side * 0.08, -1.05], [-0.12, -0.78]]), coat, tail, { ink: 1.4 });
      rig.registerSway(tail, 'x', 0.07, side);
    }
  }
  if (id === 'charlie' || id === 'alastor') {
    const cuffMaterial = id === 'alastor' ? rig.material('#d8425d', colors.glow) : rig.material(colors.primary, colors.glow);
    for (const knee of [rig.leftKnee, rig.rightKnee]) rig.part(createCuffGeometry(id === 'alastor' ? 0.118 : 0.105, id === 'alastor' ? 0.17 : 0.105, 1.16), cuffMaterial, knee, {
      position: [0, -d.legLength * 0.5 + 0.055, 0], outline: false,
    });
  }
}

function addUniqueDemonDetails(rig: CharacterRig, definition: CharacterDefinition, d: CharacterDimensions): void {
  const { id, colors } = definition;
  const glow = rig.glow(colors.glow, 1.45, 0.78);
  if (id === 'alastor') {
    const radioGreen = rig.glow('#7dff8a', 1.85, 0.88);
    for (let i = 0; i < 6; i += 1) {
      const rune = new Group(); rune.position.set(0, 1.15 + i * 0.34, 0); rune.userData.float = true; rune.userData.baseY = rune.position.y;
      rig.demonGroup.add(rune);
      rig.part(new TorusGeometry(0.085, 0.008, 5, 18, Math.PI * (1.25 + (i % 2) * 0.45)), radioGreen, rune, { rotation: [0, 0, i * 0.7], outline: false });
      rig.segment(rune, new Vector3(-0.045, -0.07, 0), new Vector3(0.05, 0.08, 0), 0.007, radioGreen, false);
      if (i % 2 === 0) rig.segment(rune, new Vector3(-0.065, 0.025, 0), new Vector3(0.065, -0.025, 0), 0.006, radioGreen, false);
    }
  }
  if (id === 'vox') {
    for (let i = 0; i < 3; i += 1) {
      const screen = new Group();
      screen.position.set(0, 1.3 + i * 0.45, 0);
      screen.userData.float = true; screen.userData.baseY = screen.position.y;
      rig.demonGroup.add(screen);
      rig.part(new BoxGeometry(0.46, 0.34, 0.12), rig.material('#101a28'), screen, { ink: 1.2 });
      rig.part(new PlaneGeometry(0.36, 0.24), glow, screen, { position: [0, 0, 0.065], outline: false });
    }
  } else if (id === 'vaggie') {
    for (const side of [-1, 1]) {
      const spear = new Group(); spear.position.set(0, d.hipsY + 0.9, -0.38); spear.rotation.z = side * 0.65; rig.demonGroup.add(spear);
      rig.part(new CylinderGeometry(0.025, 0.025, 2.7, 8), glow, spear, { outline: false });
      rig.part(new ConeGeometry(0.12, 0.42, 4), glow, spear, { position: [0, 1.5, 0], outline: false });
    }
  } else if (id === 'angel') {
    for (const side of [-1, 1]) for (let tier = 0; tier < 2; tier += 1) {
      const arm = new Group(); arm.position.set(side * 0.5, d.hipsY + 1.15 + tier * 0.34, -0.2); arm.rotation.z = side * (-0.8 + tier * 0.3); rig.demonGroup.add(arm);
      rig.part(createCleanCapsuleGeometry(0.065, 0.85, 4, 8), glow, arm, { position: [side * 0.25, 0.25, 0], rotation: [0, 0, side * -0.8], outline: false });
    }
    rig.part(new TorusGeometry(1.1, 0.025, 6, 48), glow, rig.demonGroup, { position: [0, d.hipsY + 1.2, -0.4], outline: false });
  } else if (id === 'husk') {
    for (let i = 0; i < 5; i += 1) {
      const card = new Group(); card.position.set(0, 0.9 + i * 0.32, 0); card.userData.float = true; card.userData.baseY = card.position.y; rig.demonGroup.add(card);
      rig.part(new BoxGeometry(0.28, 0.4, 0.025), rig.material('#f4e5ce'), card, { ink: 1.1 });
      rig.part(new SphereGeometry(0.055, 8, 6), glow, card, { position: [0, 0, 0.02], scale: [1, 1, 0.2], outline: false });
    }
  } else if (id === 'pentious') {
    for (let i = 0; i < 3; i += 1) {
      const egg = new Group(); egg.position.set(0, 0.9 + i * 0.55, 0); egg.userData.float = true; egg.userData.baseY = egg.position.y; rig.demonGroup.add(egg);
      rig.part(new SphereGeometry(0.22, 14, 10), rig.material('#eee5d5'), egg, { scale: [0.85, 1.15, 0.85], ink: 1.3 });
      rig.part(new SphereGeometry(0.05, 8, 6), glow, egg, { position: [0, 0.03, 0.19], scale: [1.4, 0.8, 0.3], outline: false });
      rig.part(new CylinderGeometry(0.16, 0.18, 0.08, 10), rig.material('#4a3b46'), egg, { position: [0, 0.24, 0], outline: false });
    }
  } else if (id === 'charlie' || id === 'custom') {
    for (const side of [-1, 1]) {
      const curve = new CatmullRomCurve3([new Vector3(side * 0.22, rig.height - 0.15, 0), new Vector3(side * 0.48, rig.height + 0.25, -0.05), new Vector3(side * 0.38, rig.height + 0.68, 0.04)]);
      const hornMaterial = rig.material(id === 'charlie' ? '#65172b' : colors.secondary, '#ff496c', '#ff243f', 0.28);
      rig.part(taperedTube(curve, 0.12), hornMaterial, rig.demonGroup, { ink: 1.7 });
    }
  } else if (id === 'velvette') {
    for (let i = 0; i < 4; i += 1) {
      const blade = rig.part(new RingGeometry(0.24, 0.34, 4), glow, rig.demonGroup, { position: [0, 1.1 + i * 0.38, 0], outline: false });
      blade.userData.float = true; blade.userData.baseY = blade.position.y;
    }
  }
}

function addOverlordSpecifics(rig: CharacterRig, definition: CharacterDefinition, d: CharacterDimensions): void {
  const { id, colors } = definition;
  if (id === 'carmilla') {
    const ivory = rig.material('#f2ede7', colors.glow, '#fff2e8', 0.12);
    const black = rig.material('#19171e', '#b63c58');
    const carmine = rig.material('#a82542', '#ff7181');
    const hair = rig.material(colors.hair, colors.glow, undefined, 0, 'hair');
    applyPaintedGradient(rig, hair, 'hair');
    const streak = rig.material('#77717b', colors.glow, undefined, 0, 'hair');
    // Off-the-shoulder bodice, white front seam and spiked swan skirt with red lining.
    rig.part(polygon([[-0.075, d.torsoHeight * 0.86], [-0.055, d.torsoHeight * 0.18], [0.055, d.torsoHeight * 0.18], [0.075, d.torsoHeight * 0.86]]), ivory, rig.torsoPivot, { position: [0, 0, 0.29], outline: false });
    for (const y of [0.7, 0.79]) rig.part(new SphereGeometry(0.026, 8, 6), ivory, rig.torsoPivot, { position: [-0.16, d.torsoHeight * y, 0.3], scale: [1, 1, 0.4], outline: false });
    rig.part(new TorusGeometry(0.36, 0.035, 6, 24, Math.PI), ivory, rig.torsoPivot, { position: [0, d.torsoHeight * 0.88, 0.05], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.74, 1], outline: false });
    rig.part(createSkirtGeometry(0.48, 0.28, 0.51, 14, { style: 'pleated', hemWave: 0.015 }), black, rig.hips, { position: [0, 0.18, 0], ink: 1.4 });
    rig.part(createSkirtGeometry(0.11, 0.49, 0.54, 14, { style: 'a-line', hemWave: 0.012 }), carmine, rig.hips, { position: [0, -0.27, 0], outline: false });
    for (let i = 0; i < 14; i += 1) {
      const angle = i / 14 * Math.PI * 2;
      rig.part(createPanelGeometry([[-0.085, 0.09], [0.085, 0.09], [0, -0.23]], 0.026, 0.008), ivory, rig.hips, {
        position: [Math.sin(angle) * 0.47, -0.32, Math.cos(angle) * 0.37], rotation: [0.16, angle, 0], outline: false,
      });
    }
    // Opera gloves cross the elbow in arm space and share its soft GPU bend region.
    for (const [arm, elbow] of [[rig.leftArm, rig.leftElbow], [rig.rightArm, rig.rightElbow]] as const) {
      const gloveGeometry = createLoftGeometry([
        [0, 0.080, 0.077], [0.17, 0.072, 0.071], [0.29, 0.073, 0.073],
        [0.63, 0.064, 0.066], [1, 0.061, 0.063],
      ], d.armLength * 0.58, { rows: 28, radial: 28, label: 'soft-joint-opera-glove', cavity: (t) => Math.exp(-Math.pow(t / 0.08, 2)) * 0.16 });
      gloveGeometry.translate(0, -d.armLength * 0.38, 0);
      const glove = rig.part(gloveGeometry, ivory, arm, { outline: false });
      rig.registerSoftJoint(glove, elbow, -d.armLength * 0.48, 0.17);
    }
    for (const [leg, knee] of [[rig.leftLeg, rig.leftKnee], [rig.rightLeg, rig.rightKnee]] as const) {
      for (let i = 0; i < 6; i += 1) {
        rig.part(new TorusGeometry(0.096 - i * 0.006, 0.0065, 5, 14), ivory, knee, { position: [0, -0.05 - i * 0.115, 0], rotation: [Math.PI / 2, 0, i * 0.35], outline: false });
      }
      const lace = new CatmullRomCurve3([new Vector3(-0.07, -0.08, 0.07), new Vector3(0.075, -0.28, 0.07), new Vector3(-0.055, -0.53, 0.06)]);
      rig.part(new TubeGeometry(lace, 10, 0.007, 5, false), ivory, knee, { outline: false });
      rig.part(new ConeGeometry(0.026, 0.34, 4), rig.glow('#fff5e9', 1.35), knee, { position: [0, -d.legLength * 0.5 - 0.21, 0.41], rotation: [0, 0, Math.PI], outline: false });
      rig.part(createShoeGeometry(0.075, 0.07, 0.47, true), rig.glow('#fff0e5', 1.15, 0.72), knee, { position: [0, -d.legLength * 0.5 - 0.092, 0.104], outline: false });
      leg.rotation.z = 0;
    }
    // Directional scalp shell and two tall beehive locks, with a silver streak and black ribbons.
    rig.part(createHairCapGeometry(0.375, 'carmilla'), hair, rig.headPivot, { scale: [0.86, 1.10, 0.83], ink: 1.15 });
    rig.part(new TorusGeometry(0.3, 0.025, 10, 36), black, rig.headPivot, { position: [0, 0.22, -0.01], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.8, 1], outline: false });
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.17, 0.24, -0.06), new Vector3(side * 0.35, 0.55, -0.08), new Vector3(side * 0.32, 0.89, -0.04), new Vector3(side * 0.21, 1.08, 0)], 0.175, hair, 1.25);
      lock(rig, rig.headPivot, [new Vector3(side * 0.15, 0.25, 0.1), new Vector3(side * 0.27, 0.55, 0.08), new Vector3(side * 0.25, 0.82, 0.04)], 0.048, streak, 0.8);
      for (const y of [0.31, 0.58]) rig.part(new TorusGeometry(0.145 - y * 0.06, 0.018, 5, 16), black, rig.headPivot, { position: [side * (y > 0.4 ? 0.32 : 0.21), y, -0.06], rotation: [Math.PI / 2, 0, side * 0.2], outline: false });
      rig.part(new TorusGeometry(0.065, 0.012, 6, 18), black, rig.headPivot, { position: [side * 0.29, -0.13, 0.03], outline: false });
      lock(rig, rig.headPivot, [new Vector3(side * 0.25, 0.12, -0.12), new Vector3(side * 0.31, -0.38, -0.14), new Vector3(side * 0.22, -0.75, -0.08)], 0.065, hair);
    }
    // Loose calf-length hair and swan-like energy ribbons in Full Demon form.
    const looseHair = new Group(); rig.demonGroup.add(looseHair);
    for (let i = -3; i <= 3; i += 1) {
      const x = i * 0.1;
      lock(rig, looseHair, [new Vector3(x, rig.height - 0.55, -0.2), new Vector3(x * 1.8, rig.height * 0.58, -0.4), new Vector3(x * 2.2 + 0.15, 0.42 + Math.abs(i) * 0.08, -0.26)], 0.105, hair);
    }
    rig.registerSway(looseHair, 'x', 0.035, 0.5);
    for (let i = 0; i < 2; i += 1) {
      const ribbon = rig.part(new TorusGeometry(1.15 + i * 0.28, 0.022, 6, 48, Math.PI * 1.55), rig.glow(i ? '#ff506c' : '#fff0e8', 1.3, 0.72), rig.demonGroup, { position: [0, d.hipsY + 0.8, -0.35], rotation: [0.2, i * 0.7, i ? -0.5 : 0.5], outline: false });
      ribbon.userData.spin = i ? -0.35 : 0.28;
    }
  } else if (id === 'zestial') {
    const cloakMat = rig.material('#111713', colors.glow);
    cloakMat.side = DoubleSide;
    const lining = rig.material('#294b2e', colors.glow, '#4f8a43', 0.08);
    lining.side = DoubleSide;
    const lime = rig.glow(colors.glow, 1.2);
    const cloak = new Group();
    cloak.position.set(0, d.torsoHeight * 0.86, -0.2);
    cloak.userData.baseScale = 1;
    cloak.userData.demonScale = [1.35, 1.04, 1.1];
    rig.torsoPivot.add(cloak);
    rig.normalWings = cloak;
    const watchingEyes = new Group(); watchingEyes.visible = false; cloak.add(watchingEyes); rig.demonOverlays.push(watchingEyes);
    for (const side of [-1, 1]) {
      const wing = new Group(); cloak.add(wing);
      const points: [number, number][] = [[0, 0.15], [side * 0.52, 0.05], [side * 1.12, -0.62], [side * 0.96, -1.92], [side * 0.42, -2.48], [0, -1.92]];
      rig.part(polygon(points), cloakMat, wing, { ink: 1.8 });
      rig.part(polygon(points), lining, wing, { position: [0, -0.06, 0.018], scale: [0.86, 0.91, 1], outline: false });
      const hub = new Vector3(side * 0.1, -0.25, 0.035);
      for (const [x, y] of [[0.88, -0.62], [0.78, -1.32], [0.4, -2.15], [0.08, -1.72]]) {
        rig.segment(wing, hub, new Vector3(side * x, y, 0.035), 0.012, lime, false).userData.noBatch = true;
      }
      for (let ring = 1; ring <= 3; ring += 1) {
        const k = ring / 3;
        const a = new Vector3(side * 0.88 * k, -0.62 * k - 0.25 * (1 - k), 0.036);
        const b = new Vector3(side * 0.4 * k, -2.15 * k - 0.25 * (1 - k), 0.036);
        rig.segment(wing, a, b, 0.009, lime, false).userData.noBatch = true;
      }
      for (let i = 0; i < 4; i += 1) {
        rig.part(new SphereGeometry(0.055, 8, 6), rig.glow('#ff3d4d', 1.5), watchingEyes, { position: [side * (0.36 + (i % 2) * 0.3), -0.55 - Math.floor(i / 2) * 0.72 - (i % 2) * 0.18, 0.06], scale: [1.35, 0.55, 0.25], outline: false });
      }
      rig.registerSway(wing, 'y', 0.055, side);
    }
    // Lime-striped spider crest on the front of the cloak.
    const spider = new Group(); spider.position.set(0, d.torsoHeight * 0.58, 0.255); rig.torsoPivot.add(spider);
    rig.part(new SphereGeometry(0.105, 10, 8), cloakMat, spider, { scale: [0.85, 1.25, 0.35], outline: false });
    rig.part(new SphereGeometry(0.065, 8, 6), lime, spider, { position: [0, 0.13, 0.01], scale: [1, 0.8, 0.3], outline: false });
    for (const side of [-1, 1]) for (let i = 0; i < 4; i += 1) {
      const y = 0.09 - i * 0.065;
      rig.segment(spider, new Vector3(side * 0.05, y, 0), new Vector3(side * (0.2 + i * 0.018), y + (1.5 - i) * 0.07, 0), 0.014, lime, false);
      rig.segment(spider, new Vector3(side * (0.2 + i * 0.018), y + (1.5 - i) * 0.07, 0), new Vector3(side * (0.29 + i * 0.02), y - 0.06, 0), 0.011, lime, false);
    }
    // A conjurable cup and saucer for idle/defense personality animation.
    const tea = new Group(); tea.position.set(0, -d.armLength * 0.52, 0.18); rig.leftElbow.add(tea); tea.visible = false; rig.idleProp = tea;
    const porcelain = rig.material('#dce6cf', colors.glow);
    rig.part(new CylinderGeometry(0.085, 0.06, 0.12, 12, 1, true), porcelain, tea, { outline: false });
    rig.part(new CylinderGeometry(0.13, 0.13, 0.018, 16), porcelain, tea, { position: [0, -0.07, 0], outline: false });
    rig.part(new TorusGeometry(0.048, 0.012, 5, 12, Math.PI * 1.6), porcelain, tea, { position: [0.08, 0, 0], rotation: [0, 0, -0.8], outline: false });
    rig.part(new CylinderGeometry(0.071, 0.071, 0.008, 12), lime, tea, { position: [0, 0.055, 0], outline: false });
    // Elder spider limbs unfurl behind him in Full Demon form.
    for (const side of [-1, 1]) for (let tier = 0; tier < 2; tier += 1) {
      const curve = new CatmullRomCurve3([
        new Vector3(side * 0.2, 2.1 - tier * 0.4, -0.3),
        new Vector3(side * (1.2 + tier * 0.25), 2.8 - tier * 0.35, -0.5),
        new Vector3(side * (2.05 + tier * 0.25), 2.1 - tier * 0.75, -0.1),
        new Vector3(side * (1.65 + tier * 0.2), 0.65 + tier * 0.3, 0.2),
      ]);
      rig.part(taperedTube(curve, 0.09, 22, 7), cloakMat, rig.demonGroup, { ink: 1.6 });
      rig.part(new SphereGeometry(0.055, 8, 6), lime, rig.demonGroup, { position: [side * (1.2 + tier * 0.25), 2.8 - tier * 0.35, -0.48], outline: false });
    }
  }
}

export function addCharacterDetails(rig: CharacterRig, definition: CharacterDefinition, dimensions: CharacterDimensions, custom?: CustomCharacterConfig): void {
  addCostumeFoundation(rig, definition, dimensions);
  if (definition.id !== 'vox' && custom?.archetype !== 'tv') addHairAndHeadDetails(rig, definition);
  addCharacterSpecifics(rig, definition, dimensions, custom);
  addOverlordSpecifics(rig, definition, dimensions);
  addDemonHalo(rig, definition, dimensions);
  addUniqueDemonDetails(rig, definition, dimensions);
  // Custom showman tailoring may opt into a jewel; canonical cast costumes keep their authored lapels clean.
  if (definition.id === 'custom' && custom?.suit === 'showman') rig.part(new IcosahedronGeometry(0.045, 1), rig.glow(definition.colors.glow, 1.0), rig.torsoPivot, {
    position: [0.22, dimensions.torsoHeight * 0.76, 0.335], outline: false,
  });
}

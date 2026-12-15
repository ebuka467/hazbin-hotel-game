import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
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
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Material,
} from 'three';
import type { CharacterRig } from './CharacterFactory';
import { createPanelGeometry, createShoeGeometry } from './CharacterGeometry';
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

function lock(rig: CharacterRig, parent: Group, points: Vector3[], radius: number, material: Material, ink = 1.4): Mesh {
  return rig.part(taperedTube(new CatmullRomCurve3(points), radius), material, parent, { ink });
}

function bow(rig: CharacterRig, parent: Group, y: number, z: number, material: Material, size = 1): void {
  for (const side of [-1, 1]) {
    rig.part(new ConeGeometry(0.105 * size, 0.2 * size, 4), material, parent, {
      position: [side * 0.09 * size, y, z], rotation: [0, 0, side * Math.PI / 2], scale: [1, 1, 0.5], outline: false,
    });
  }
  rig.part(new SphereGeometry(0.055 * size, 10, 8), material, parent, { position: [0, y, z + 0.015], scale: [1, 1, 0.55], outline: false });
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
  rig.part(new CylinderGeometry(longNeck ? 0.095 : 0.115, longNeck ? 0.12 : 0.15, longNeck ? 0.52 : 0.4, 10), id === 'vox' ? dark : skin, rig.torsoPivot, {
    position: [0, d.torsoHeight + (longNeck ? 0.19 : 0.12), 0], ink: 1.4,
  });
  // Tailored waistcoat, pointed shirt collar, buttons, welt pocket and square.
  const vestMaterial = id === 'charlie' || id === 'vox' ? dark : rig.material(colors.secondary, colors.glow);
  if (!['angel', 'vaggie', 'carmilla', 'zestial'].includes(id)) {
    rig.part(polygon([[-0.255, d.torsoHeight * 0.79], [-0.19, d.torsoHeight * 0.18], [0, d.torsoHeight * 0.08], [0.19, d.torsoHeight * 0.18], [0.255, d.torsoHeight * 0.79], [0, d.torsoHeight * 0.61]]), vestMaterial, rig.torsoPivot, {
      position: [0, 0, 0.292], outline: false,
    });
    for (let i = 0; i < 3; i += 1) {
      rig.part(new SphereGeometry(0.026, 8, 6), id === 'lucifer' || id === 'pentious' ? metal : ivory, rig.torsoPivot, {
        position: [0, d.torsoHeight * (0.27 + i * 0.13), 0.315], scale: [1, 1, 0.4], outline: false,
      });
    }
  }
  if (!['carmilla', 'zestial'].includes(id)) for (const side of [-1, 1]) {
    rig.part(polygon([[0, 0], [side * 0.18, 0.12], [side * 0.11, -0.15]]), ivory, rig.torsoPivot, {
      position: [0, d.torsoHeight * 0.88, 0.322], outline: false,
    });
  }
  if (!['carmilla', 'zestial'].includes(id)) rig.part(polygon([[-0.29, 0], [-0.17, 0], [-0.18, 0.09], [-0.23, 0.055], [-0.27, 0.105]]), id === 'lucifer' ? metal : rig.material(colors.accent, colors.glow), rig.torsoPivot, {
    position: [0, d.torsoHeight * 0.66, 0.315], outline: false,
  });
  if (!['carmilla', 'zestial'].includes(id)) bow(rig, rig.torsoPivot, d.torsoHeight * 0.9, 0.345, id === 'charlie' || id === 'husk' ? dark : rig.material(colors.accent, colors.glow), id === 'husk' ? 0.85 : 1);

  const armPairs = [
    [rig.leftElbow, -1], [rig.rightElbow, 1],
    ...rig.extraElbows.map((elbow, index) => [elbow, index % 2 ? 1 : -1] as const),
  ] as const;
  for (const [elbow, side] of armPairs) {
    if (id !== 'carmilla') rig.part(new CylinderGeometry(0.088, 0.082, 0.13, 8), id === 'alastor' ? dark : ivory, elbow, {
      position: [0, -d.armLength * 0.31, 0], outline: false,
    });
    const fingerMaterial = id === 'vox' ? rig.material('#218fa8', colors.glow, '#3de7ff', 0.32, 'skin') : ['alastor', 'zestial'].includes(id) ? dark : skin;
    for (let finger = -1; finger <= 1; finger += 1) {
      rig.part(new CylinderGeometry(0.014, 0.021, 0.13 + (finger === 0 ? 0.025 : 0), 6), fingerMaterial, elbow, {
        position: [finger * 0.043, -d.armLength * 0.535, 0.035], rotation: [0.08, 0, finger * -0.08], outline: false,
      });
      if (['alastor', 'vox', 'valentino', 'carmilla', 'zestial'].includes(id)) {
        rig.part(new ConeGeometry(0.017, id === 'carmilla' ? 0.11 : 0.075, 5), id === 'vox' || id === 'zestial' ? rig.glow(colors.glow, 1.1) : id === 'carmilla' ? dark : metal, elbow, {
          position: [finger * 0.043, -d.armLength * (id === 'carmilla' ? 0.625 : 0.61), 0.04], rotation: [0, 0, Math.PI], outline: false,
        });
      }
    }
    rig.part(new CylinderGeometry(0.018, 0.025, 0.11, 6), fingerMaterial, elbow, {
      position: [side * -0.082, -d.armLength * 0.46, 0.055], rotation: [0.35, 0, side * 0.65], outline: false,
    });
  }
  for (const knee of [rig.leftKnee, rig.rightKnee]) {
    const lower = d.legLength * 0.5;
    rig.part(new BoxGeometry(0.2, 0.028, 0.43), id === 'carmilla' ? ivory : id === 'charlie' || id === 'alastor' ? rig.material('#a51f38') : dark, knee, {
      position: [0, -lower - 0.125, 0.1], outline: false,
    });
    if (id !== 'carmilla') rig.part(new SphereGeometry(0.1, 10, 7), dark, knee, {
      position: [0, -lower - 0.03, 0.235], scale: [0.72, 0.45, 1.2], outline: false,
    });
  }
}

function addHairAndHeadDetails(rig: CharacterRig, definition: CharacterDefinition): void {
  const { id, colors } = definition;
  const hair = rig.material(colors.hair, colors.glow, undefined, 0, 'hair');
  applyPaintedGradient(rig, hair, 'hair');
  const highlight = rig.material(new Color(colors.hair).lerp(new Color('#fff4dc'), 0.36).getStyle(), colors.glow, undefined, 0, 'hair');
  if (id === 'charlie') {
    const back = new Group();
    rig.headPivot.add(back);
    for (let i = -2; i <= 2; i += 1) {
      lock(rig, back, [new Vector3(i * 0.12, 0.12, -0.24), new Vector3(i * 0.18, -0.38, -0.35), new Vector3(i * 0.22 + 0.08, -0.93 + Math.abs(i) * 0.07, -0.28)], 0.125, hair);
    }
    rig.registerSway(back, 'x', 0.045, 0.4);
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.3, 0.14, 0.04), new Vector3(side * 0.38, -0.28, 0.02), new Vector3(side * 0.32, -0.74, -0.06)], 0.095, hair);
    }
    lock(rig, rig.headPivot, [new Vector3(-0.29, 0.34, 0.18), new Vector3(-0.04, 0.43, 0.28), new Vector3(0.24, 0.25, 0.3), new Vector3(0.3, 0.08, 0.24)], 0.105, hair, 1.5);
    lock(rig, rig.headPivot, [new Vector3(-0.24, 0.39, 0.24), new Vector3(-0.02, 0.43, 0.33), new Vector3(0.2, 0.28, 0.34)], 0.027, highlight, 0.8);
  } else if (id === 'vaggie') {
    const tips = rig.material('#e7b5c8', colors.glow, '#ff9bb5', 0.06, 'hair');
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.31, 0.1, -0.12), new Vector3(side * 0.38, -0.48, -0.2), new Vector3(side * 0.29, -1.04, -0.12)], 0.11, hair);
      lock(rig, rig.headPivot, [new Vector3(side * 0.29, -0.75, -0.14), new Vector3(side * 0.28, -1.03, -0.1)], 0.065, tips, 1);
    }
    lock(rig, rig.headPivot, [new Vector3(0.21, 0.4, 0.2), new Vector3(-0.08, 0.42, 0.3), new Vector3(-0.31, 0.18, 0.3)], 0.09, hair);
  } else if (id === 'alastor') {
    for (const side of [-1, 1]) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.13, 0.37, 0.12), new Vector3(side * 0.35, 0.44, 0.14), new Vector3(side * 0.48, 0.3, 0.05)], 0.11, hair);
    }
    lock(rig, rig.headPivot, [new Vector3(-0.2, 0.35, 0.22), new Vector3(0.02, 0.46, 0.3), new Vector3(0.25, 0.3, 0.24)], 0.085, hair);
    const tipHair = rig.material('#7f1c32', '#7dff9b', '#ff3152', 0.08, 'hair');
    for (const side of [-1, 1]) for (let tier = 0; tier < 2; tier += 1) {
      lock(rig, rig.headPivot, [new Vector3(side * 0.24, 0.22 - tier * 0.13, -0.02), new Vector3(side * (0.42 + tier * 0.04), 0.2 - tier * 0.12, 0.02), new Vector3(side * (0.57 + tier * 0.05), 0.29 - tier * 0.17, -0.02)], 0.075 - tier * 0.012, tier ? tipHair : hair, 1.1);
    }
    for (let i = -2; i <= 2; i += 1) {
      lock(rig, rig.headPivot, [new Vector3(i * 0.105, 0.34 - Math.abs(i) * 0.025, -0.18), new Vector3(i * 0.155, 0.02, -0.36), new Vector3(i * 0.22 + Math.sign(i) * 0.035, -0.29 + Math.abs(i) * 0.055, -0.27)], 0.098, i === 0 ? tipHair : hair, 1.15);
    }
  } else if (id === 'velvette') {
    const ribbon = rig.material(colors.accent, colors.glow);
    for (const side of [-1, 1]) {
      const ponytail = new Group();
      rig.headPivot.add(ponytail);
      lock(rig, ponytail, [new Vector3(side * 0.35, 0.34, -0.08), new Vector3(side * 0.55, -0.05, -0.2), new Vector3(side * 0.48, -0.72, -0.25), new Vector3(side * 0.62, -1.0, -0.1)], 0.13, hair);
      bow(rig, rig.headPivot, 0.29, 0.14, ribbon, 0.8);
      rig.registerSway(ponytail, 'z', 0.065, side);
      rig.part(new TorusGeometry(0.075, 0.016, 6, 18), rig.glow(colors.glow, 1.2), rig.headPivot, { position: [side * 0.37, -0.12, 0.12], outline: false });
    }
  } else if (id === 'husk') {
    const fur = rig.material('#80666a', '#ffc59f', undefined, 0, 'hair');
    for (const side of [-1, 1]) for (let i = 0; i < 3; i += 1) {
      rig.part(new ConeGeometry(0.09, 0.28, 5), fur, rig.headPivot, {
        position: [side * (0.34 + i * 0.035), -0.06 - i * 0.09, 0.12], rotation: [0, 0, side * -1.15], ink: 1.1,
      });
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
    const cloth = rig.material('#d9d4ce', colors.glow);
    rig.part(polygon([[-0.31, d.torsoHeight * 0.88], [-0.25, d.torsoHeight * 0.18], [0.25, d.torsoHeight * 0.18], [0.31, d.torsoHeight * 0.88], [0, d.torsoHeight * 0.76]]), cloth, rig.torsoPivot, {
      position: [0, 0, 0.345], outline: false,
    });
    for (const angle of [-0.62, 0.62]) rig.part(new BoxGeometry(0.055, 0.46, 0.018), accent, rig.torsoPivot, {
      position: [0, d.torsoHeight * 0.58, 0.36], rotation: [0, 0, angle], outline: false,
    });
    rig.part(new CylinderGeometry(0.27, 0.46, d.legLength * 0.58, 18), cloth, rig.hips, { position: [0, 0.08, 0], scale: [1, 1, 0.8], ink: 1.8 });
    rig.part(new TorusGeometry(0.29, 0.035, 6, 24), accent, rig.torsoPivot, { position: [0, d.torsoHeight * 0.2, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.72, 1], outline: false });
    for (const knee of [rig.leftKnee, rig.rightKnee]) {
      rig.part(new CylinderGeometry(0.105, 0.09, d.legLength * 0.46, 8), dark, knee, { position: [0, -d.legLength * 0.23, 0], outline: false });
      rig.part(new BoxGeometry(0.05, 0.2, 0.08), dark, knee, { position: [0, -d.legLength * 0.5 - 0.16, -0.08], outline: false });
    }
  }
  if (id === 'angel') {
    const stripe = rig.material('#dd5c8d', colors.glow);
    rig.part(new CylinderGeometry(0.3, 0.31, 0.36, 12), dark, rig.hips, { position: [0, -0.05, 0], scale: [1, 1, 0.75], ink: 1.5 });
    for (const arm of [rig.leftArm, rig.rightArm, ...rig.extraArms]) rig.part(new TorusGeometry(0.095, 0.022, 5, 12), stripe, arm, { position: [0, -0.28, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    for (const elbow of [rig.leftElbow, rig.rightElbow, ...rig.extraElbows]) rig.part(new TorusGeometry(0.078, 0.022, 5, 12), stripe, elbow, { position: [0, -0.22, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
    for (const knee of [rig.leftKnee, rig.rightKnee]) {
      rig.part(new CylinderGeometry(0.105, 0.088, d.legLength * 0.46, 8), dark, knee, { position: [0, -d.legLength * 0.23, 0], outline: false });
      for (const y of [-0.18, -0.36]) rig.part(new TorusGeometry(0.102, 0.02, 5, 12), stripe, knee, { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
      rig.part(new BoxGeometry(0.05, 0.24, 0.07), accent, knee, { position: [0, -d.legLength * 0.5 - 0.17, -0.09], outline: false });
    }
  }
  if (id === 'rosie' || id === 'velvette') {
    const lace = rig.material(id === 'rosie' ? '#eadbca' : colors.secondary, colors.glow);
    for (const y of [-0.18, -0.42]) rig.part(new TorusGeometry(id === 'rosie' ? 0.53 : 0.42, 0.045, 6, 28), lace, rig.hips, { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.78, 1], outline: false });
    rig.part(new SphereGeometry(0.095, 12, 8), accent, rig.torsoPivot, { position: [0, d.torsoHeight * 0.83, 0.34], scale: [1, 1.2, 0.4], outline: false });
    if (id === 'velvette') rig.part(new TorusGeometry(0.15, 0.025, 6, 20), dark, rig.torsoPivot, { position: [0, d.torsoHeight + 0.03, 0], rotation: [Math.PI / 2, 0, 0], outline: false });
  }
  if (id === 'vox') {
    const bezel = rig.material('#080e18', colors.glow, undefined, 0, 'metal');
    for (const side of [-1, 1]) {
      rig.part(new BoxGeometry(0.045, 0.61, 0.045), bezel, rig.headPivot, { position: [side * 0.375, 0, 0.315], outline: false });
      rig.part(new CylinderGeometry(0.048, 0.048, 0.04, 12), metal, rig.headPivot, { position: [side * 0.445, -0.15, 0.12], rotation: [0, 0, Math.PI / 2], outline: false });
      for (let i = 0; i < 4; i += 1) rig.part(new BoxGeometry(0.02, 0.025, 0.2), bezel, rig.headPivot, { position: [side * 0.427, 0.17 - i * 0.06, -0.02], outline: false });
    }
    for (const y of [-0.295, 0.295]) rig.part(new BoxGeometry(0.78, 0.04, 0.045), bezel, rig.headPivot, { position: [0, y, 0.315], outline: false });
    const cable = new CatmullRomCurve3([new Vector3(0, 0.2, -0.18), new Vector3(0.4, -0.1, -0.55), new Vector3(-0.2, -0.4, -1.0), new Vector3(0.25, -0.25, -1.4)]);
    const cableGroup = new Group();
    rig.hips.add(cableGroup);
    rig.part(new TubeGeometry(cable, 22, 0.032, 7, false), rig.glow(colors.glow, 1.1), cableGroup, { outline: false });
    rig.part(new BoxGeometry(0.16, 0.12, 0.22), bezel, cableGroup, { position: [0.25, -0.25, -1.42], ink: 1.1 });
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
    for (const side of [-1, 1]) {
      const chain = new CatmullRomCurve3([new Vector3(side * 0.3, d.torsoHeight * 0.7, 0.31), new Vector3(side * 0.18, d.torsoHeight * 0.48, 0.35), new Vector3(0, d.torsoHeight * 0.43, 0.34)]);
      rig.part(new TubeGeometry(chain, 12, 0.014, 5, false), metal, rig.torsoPivot, { outline: false });
    }
  }
  if (id === 'charlie' || id === 'lucifer') {
    const haloGold = rig.material('#e9bd5f', '#fff0b0', '#ffd86a', id === 'lucifer' ? 1.1 : 0.82, 'metal');
    const halo = rig.part(new TorusGeometry(id === 'lucifer' ? 0.36 : 0.29, 0.012, 8, 48), haloGold, rig.headPivot, {
      position: [0, id === 'lucifer' ? 1.02 : 0.64, -0.02], rotation: [Math.PI / 2 + 0.12, 0, 0], outline: false,
    });
    halo.userData.spin = id === 'lucifer' ? 0.16 : -0.12;
    for (const side of [-1, 1]) rig.part(createPanelGeometry([[side * 0.25, d.torsoHeight * 0.84], [side * 0.21, d.torsoHeight * 0.25], [side * 0.18, d.torsoHeight * 0.25], [side * 0.22, d.torsoHeight * 0.84]], 0.018, 0.004), haloGold, rig.torsoPivot, { position: [0, 0, 0.318], outline: false });
  }
  if (id === 'lucifer') {
    const snake = new CatmullRomCurve3([new Vector3(-0.31, 0.45, 0.08), new Vector3(0, 0.49, 0.35), new Vector3(0.31, 0.53, 0.08), new Vector3(0.22, 0.72, 0.12)]);
    rig.part(new TubeGeometry(snake, 18, 0.035, 7, false), rig.material('#6c9b5b', '#ffd76a'), rig.headPivot, { outline: false });
    rig.part(new SphereGeometry(0.055, 10, 8), rig.material('#78aa62'), rig.headPivot, { position: [0.22, 0.72, 0.12], outline: false });
  }
  if (['charlie', 'vox'].includes(id) || custom?.suit === 'showman') {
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
      rig.part(new CapsuleGeometry(0.065, 0.85, 4, 8), glow, arm, { position: [side * 0.25, 0.25, 0], rotation: [0, 0, side * -0.8], outline: false });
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
    rig.part(new CylinderGeometry(0.28, 0.51, 0.48, 14, 1, true), black, rig.hips, { position: [0, -0.06, 0], scale: [1, 1, 0.78], ink: 1.7 });
    rig.part(new CylinderGeometry(0.49, 0.53, 0.11, 14), carmine, rig.hips, { position: [0, -0.28, 0], scale: [1, 1, 0.78], outline: false });
    for (let i = 0; i < 14; i += 1) {
      const angle = i / 14 * Math.PI * 2;
      rig.part(new ConeGeometry(0.105, 0.27, 4), ivory, rig.hips, { position: [Math.cos(angle) * 0.47, -0.36, Math.sin(angle) * 0.37], rotation: [0, -angle, Math.PI], outline: false });
    }
    // Opera gloves and luminous angelic-steel pointe ribbons.
    for (const elbow of [rig.leftElbow, rig.rightElbow]) {
      rig.part(new CylinderGeometry(0.078, 0.055, d.armLength * 0.46, 8), ivory, elbow, { position: [0, -d.armLength * 0.23, 0], outline: false });
    }
    for (const [leg, knee] of [[rig.leftLeg, rig.leftKnee], [rig.rightLeg, rig.rightKnee]] as const) {
      for (let i = 0; i < 6; i += 1) {
        rig.part(new TorusGeometry(0.096 - i * 0.006, 0.0065, 5, 14), ivory, knee, { position: [0, -0.05 - i * 0.115, 0], rotation: [Math.PI / 2, 0, i * 0.35], outline: false });
      }
      const lace = new CatmullRomCurve3([new Vector3(-0.07, -0.08, 0.07), new Vector3(0.075, -0.28, 0.07), new Vector3(-0.055, -0.53, 0.06)]);
      rig.part(new TubeGeometry(lace, 10, 0.007, 5, false), ivory, knee, { outline: false });
      rig.part(new ConeGeometry(0.026, 0.34, 4), rig.glow('#fff5e9', 1.35), knee, { position: [0, -d.legLength * 0.5 - 0.21, 0.41], rotation: [0, 0, Math.PI], outline: false });
      rig.part(createShoeGeometry(0.075, 0.07, 0.47, true), rig.glow('#fff0e5', 1.15, 0.72), knee, { position: [0, -d.legLength * 0.5 - 0.055, 0.115], outline: false });
      leg.rotation.z = 0;
    }
    // Hair tied into two tall beehive horns, with a dark streak and black ribbons.
    rig.part(new TorusGeometry(0.3, 0.025, 6, 24), black, rig.headPivot, { position: [0, 0.22, -0.01], rotation: [Math.PI / 2, 0, 0], scale: [1, 0.8, 1], outline: false });
    for (const side of [-1, 1]) {
      const curve = new CatmullRomCurve3([new Vector3(side * 0.17, 0.24, -0.06), new Vector3(side * 0.35, 0.55, -0.08), new Vector3(side * 0.32, 0.89, -0.04), new Vector3(side * 0.21, 1.08, 0)]);
      rig.part(taperedTube(curve, 0.19, 18, 9), hair, rig.headPivot, { ink: 1.7 });
      const frontStreak = new CatmullRomCurve3([new Vector3(side * 0.15, 0.25, 0.1), new Vector3(side * 0.27, 0.55, 0.08), new Vector3(side * 0.25, 0.82, 0.04)]);
      rig.part(taperedTube(frontStreak, 0.045, 12, 6), streak, rig.headPivot, { outline: false });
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
        rig.segment(wing, hub, new Vector3(side * x, y, 0.035), 0.012, lime, false);
      }
      for (let ring = 1; ring <= 3; ring += 1) {
        const k = ring / 3;
        const a = new Vector3(side * 0.88 * k, -0.62 * k - 0.25 * (1 - k), 0.036);
        const b = new Vector3(side * 0.4 * k, -2.15 * k - 0.25 * (1 - k), 0.036);
        rig.segment(wing, a, b, 0.009, lime, false);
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
  // A small lapel jewel catches the key light even outside Full Demon form.
  rig.part(new IcosahedronGeometry(0.045, 1), rig.glow(definition.colors.glow, 1.15), rig.torsoPivot, {
    position: [0.22, dimensions.torsoHeight * 0.76, 0.335], outline: false,
  });
}

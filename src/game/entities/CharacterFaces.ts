import {
  CanvasTexture,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  SphereGeometry,
} from 'three';
import type { CharacterRig } from './CharacterFactory';
import { sculptHeadGeometry } from './CharacterGeometry';
import type { CharacterDefinition, CustomCharacterConfig } from '../types';

type Context = CanvasRenderingContext2D;
const INK = '#1a0d19';

function almond(context: Context, x: number, y: number, width: number, height: number, tilt = 0): void {
  context.save();
  context.translate(x, y);
  context.rotate(tilt);
  context.beginPath();
  context.moveTo(-width * 0.5, 0);
  context.bezierCurveTo(-width * 0.24, -height * 0.72, width * 0.25, -height * 0.72, width * 0.5, 0);
  context.bezierCurveTo(width * 0.24, height * 0.62, -width * 0.24, height * 0.62, -width * 0.5, 0);
  context.restore();
}

interface EyeOptions {
  sclera?: string;
  iris?: string;
  pupil?: string;
  tilt?: number;
  lashes?: boolean;
  sleepy?: boolean;
  slit?: boolean;
  look?: number;
}

function drawEye(context: Context, x: number, y: number, width: number, height: number, options: EyeOptions = {}): void {
  const { sclera = '#fff2df', iris = '#db4662', pupil = INK, tilt = 0, lashes = false, sleepy = false, slit = false, look = 0 } = options;
  context.save();
  almond(context, x, y, width, height, tilt);
  context.fillStyle = sclera;
  context.fill();
  context.clip();
  context.translate(x, y);
  context.rotate(tilt);
  context.fillStyle = iris;
  context.beginPath();
  context.ellipse(look, height * 0.03, height * 0.33, height * 0.43, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = pupil;
  context.beginPath();
  context.ellipse(look, height * 0.04, slit ? height * 0.065 : height * 0.14, height * 0.31, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#fffaf0';
  context.beginPath();
  context.ellipse(look - height * 0.11, -height * 0.14, height * 0.075, height * 0.1, 0, 0, Math.PI * 2);
  context.fill();
  if (sleepy) {
    context.fillStyle = 'rgba(35,15,29,.32)';
    context.fillRect(-width, -height, width * 2, height * 0.8);
  }
  context.restore();

  context.save();
  context.translate(x, y);
  context.rotate(tilt);
  context.strokeStyle = INK;
  context.lineCap = 'round';
  context.lineWidth = lashes ? 13 : 10;
  context.beginPath();
  context.moveTo(-width * 0.5, 0);
  context.bezierCurveTo(-width * 0.24, -height * 0.72, width * 0.25, -height * 0.72, width * 0.5, 0);
  context.stroke();
  context.lineWidth = 4;
  context.globalAlpha = 0.72;
  context.beginPath();
  context.moveTo(-width * 0.43, height * 0.16);
  context.quadraticCurveTo(0, height * 0.62, width * 0.43, height * 0.13);
  context.stroke();
  if (lashes) {
    context.globalAlpha = 1;
    context.lineWidth = 8;
    const side = x < 256 ? -1 : 1;
    for (let i = 0; i < 3; i += 1) {
      const lx = side * (width * 0.34 + i * 10);
      const ly = -height * (0.27 - i * 0.09);
      context.beginPath();
      context.moveTo(lx, ly);
      context.lineTo(lx + side * (18 - i * 2), ly - 18 + i * 5);
      context.stroke();
    }
  }
  context.restore();
}

function brow(context: Context, x: number, y: number, width: number, angle: number, color = INK, thickness = 13): void {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.strokeStyle = color;
  context.lineWidth = thickness;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(-width * 0.5, 4);
  context.quadraticCurveTo(0, -10, width * 0.5, 0);
  context.stroke();
  context.restore();
}

interface MouthOptions {
  width?: number;
  height?: number;
  y?: number;
  teeth?: string;
  fangs?: boolean;
  goldTooth?: boolean;
  radio?: boolean;
  smirk?: number;
  closed?: boolean;
}

function drawMouth(context: Context, options: MouthOptions = {}): void {
  const { width = 205, height = 82, y = 337, teeth = '#fff0d2', fangs = false, goldTooth = false, radio = false, smirk = 0, closed = false } = options;
  context.save();
  context.translate(256, y);
  context.rotate(smirk);
  if (closed) {
    context.strokeStyle = INK;
    context.lineWidth = 10;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(-width * 0.42, 0);
    context.quadraticCurveTo(0, height * 0.34, width * 0.42, -5);
    context.stroke();
    context.restore();
    return;
  }
  context.beginPath();
  context.moveTo(-width * 0.5, -height * 0.2);
  context.quadraticCurveTo(0, height * 0.08, width * 0.5, -height * 0.28);
  context.bezierCurveTo(width * 0.38, height * 0.78, -width * 0.32, height * 0.84, -width * 0.5, -height * 0.2);
  context.closePath();
  context.fillStyle = INK;
  context.fill();
  context.save();
  context.clip();
  context.fillStyle = teeth;
  if (radio) {
    context.fillRect(-width * 0.52, -height * 0.3, width * 1.04, height * 0.95);
    context.strokeStyle = '#8a5829';
    context.lineWidth = 4;
    const count = 10;
    for (let i = 1; i < count; i += 1) {
      const x = -width * 0.5 + (i / count) * width;
      context.beginPath(); context.moveTo(x, -height * 0.25); context.lineTo(x, height * 0.55); context.stroke();
    }
    context.beginPath(); context.moveTo(-width * 0.5, height * 0.15); context.lineTo(width * 0.5, height * 0.08); context.stroke();
  } else {
    context.beginPath();
    context.moveTo(-width * 0.5, -height * 0.2);
    context.quadraticCurveTo(0, height * 0.08, width * 0.5, -height * 0.28);
    context.lineTo(width * 0.44, height * 0.17);
    context.quadraticCurveTo(0, height * 0.34, -width * 0.44, height * 0.14);
    context.closePath();
    context.fill();
    context.fillStyle = '#c83d62';
    context.beginPath();
    context.ellipse(8, height * 0.66, width * 0.27, height * 0.22, -0.08, 0, Math.PI * 2);
    context.fill();
    if (goldTooth) {
      context.fillStyle = '#f3c866';
      context.fillRect(width * 0.12, -height * 0.03, width * 0.1, height * 0.25);
    }
  }
  if (fangs) {
    context.fillStyle = '#fff8e8';
    for (const side of [-1, 1]) {
      const x = side * width * 0.32;
      context.beginPath();
      context.moveTo(x - 12, -height * 0.04);
      context.lineTo(x + 12, -height * 0.02);
      context.lineTo(x, height * 0.42);
      context.closePath();
      context.fill();
    }
  }
  context.restore();
  context.strokeStyle = INK;
  context.lineWidth = 8;
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(-width * 0.5, -height * 0.2);
  context.quadraticCurveTo(0, height * 0.08, width * 0.5, -height * 0.28);
  context.bezierCurveTo(width * 0.38, height * 0.78, -width * 0.32, height * 0.84, -width * 0.5, -height * 0.2);
  context.stroke();
  context.restore();
}

function cheek(context: Context, x: number, y: number, color: string, width = 45, height = 27): void {
  context.fillStyle = color;
  context.beginPath();
  context.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
  context.fill();
}

function nose(context: Context, y = 278, color = 'rgba(74,31,48,.52)'): void {
  context.strokeStyle = color;
  context.lineWidth = 6;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(258, y - 14);
  context.quadraticCurveTo(270, y + 4, 253, y + 9);
  context.stroke();
}

function paintFace(context: Context, definition: CharacterDefinition, custom?: CustomCharacterConfig): void {
  const id = definition.id;
  context.lineJoin = 'round';
  if (id === 'rosie') {
    for (const x of [166, 346]) {
      context.fillStyle = '#160f18';
      context.beginPath(); context.ellipse(x, 207, 49, 72, 0, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#f6ead8';
      context.beginPath(); context.ellipse(x + 4, 203, 10, 16, 0, 0, Math.PI * 2); context.fill();
      brow(context, x, 116, 75, x < 256 ? -0.12 : 0.12, '#6e5860', 8);
    }
    cheek(context, 110, 285, 'rgba(190,91,105,.18)', 42, 22);
    cheek(context, 402, 285, 'rgba(190,91,105,.18)', 42, 22);
    nose(context, 275);
    drawMouth(context, { width: 130, height: 48, y: 337, closed: true, smirk: -0.04 });
    return;
  }
  if (id === 'vaggie') {
    drawEye(context, 347, 204, 108, 76, { iris: '#e85b94', lashes: true, tilt: -0.08 });
    brow(context, 347, 116, 102, -0.2, '#d9d3d0');
    context.save();
    context.translate(164, 207);
    context.rotate(0.08);
    context.fillStyle = '#241424';
    context.beginPath(); context.ellipse(0, 0, 56, 68, 0, 0, Math.PI * 2); context.fill();
    context.strokeStyle = '#ee629e'; context.lineWidth = 13; context.lineCap = 'round';
    context.beginPath(); context.moveTo(-24, -29); context.lineTo(25, 30); context.moveTo(25, -29); context.lineTo(-24, 30); context.stroke();
    context.strokeStyle = '#3b2334'; context.lineWidth = 9;
    context.beginPath(); context.moveTo(-50, -45); context.quadraticCurveTo(-95, -110, -155, -100); context.stroke();
    context.restore();
    nose(context, 278);
    drawMouth(context, { width: 125, height: 43, y: 345, closed: true, smirk: -0.1 });
    return;
  }

  if (id === 'carmilla') {
    // Swan-like dark mask, red sclera, white slit irises and thin black lips.
    context.fillStyle = 'rgba(91,78,91,.72)';
    context.beginPath();
    context.moveTo(66, 180); context.lineTo(150, 130); context.lineTo(256, 172); context.lineTo(362, 130); context.lineTo(446, 180);
    context.lineTo(396, 263); context.lineTo(300, 230); context.lineTo(256, 246); context.lineTo(212, 230); context.lineTo(116, 263); context.closePath(); context.fill();
    for (const side of [-1, 1]) {
      const x = side < 0 ? 166 : 346;
      drawEye(context, x, 202, 116, 61, { sclera: '#ba1f3c', iris: '#fff2e8', pupil: '#1c101b', slit: true, lashes: true, tilt: side * -0.13 });
      brow(context, x, 132, 98, side * -0.16, INK, 10);
    }
    nose(context, 280, 'rgba(55,38,54,.65)');
    drawMouth(context, { width: 132, height: 38, y: 351, closed: true, smirk: -0.08 });
    context.fillStyle = '#f4eadc';
    for (const x of [218, 294]) { context.beginPath(); context.moveTo(x, 348); context.lineTo(x + 9, 348); context.lineTo(x + 4, 363); context.fill(); }
    return;
  }
  if (id === 'zestial') {
    context.fillStyle = 'rgba(25,32,27,.48)';
    context.beginPath(); context.moveTo(90, 156); context.lineTo(220, 118); context.lineTo(256, 165); context.lineTo(292, 118); context.lineTo(422, 156); context.lineTo(376, 270); context.lineTo(136, 270); context.closePath(); context.fill();
    for (const side of [-1, 1]) {
      const x = side < 0 ? 172 : 340;
      drawEye(context, x, 211, 102, 58, { sclera: '#a9ec63', iris: '#d8ff93', pupil: '#24301f', slit: true, tilt: side * -0.08 });
      drawEye(context, side < 0 ? 196 : 316, 119, 58, 38, { sclera: '#9ddd59', iris: '#b93642', pupil: '#241015', slit: true, tilt: side * 0.06 });
    }
    nose(context, 282, 'rgba(23,31,26,.7)');
    drawMouth(context, { width: 172, height: 46, y: 351, teeth: '#d7dfc9', closed: false, smirk: -0.03 });
    context.strokeStyle = 'rgba(164,239,100,.38)'; context.lineWidth = 4;
    for (const side of [-1, 1]) { context.beginPath(); context.moveTo(256 + side * 75, 286); context.lineTo(256 + side * 112, 321); context.stroke(); }
    return;
  }

  const lashes = ['charlie', 'angel', 'velvette'].includes(id);
  const sclera = id === 'alastor' ? '#e7434f' : id === 'husk' || id === 'pentious' ? '#f5d88f' : '#fff0dc';
  const iris = id === 'charlie' ? '#e7a94f' : id === 'alastor' ? '#8d0e25' : id === 'lucifer' ? '#e9464f' : definition.colors.glow;
  for (const side of [-1, 1]) {
    const x = side < 0 ? 166 : 346;
    const tilt = id === 'husk' ? side * 0.16 : id === 'alastor' ? side * -0.04 : side * -0.035;
    const eyeWidth = id === 'angel' ? 110 : id === 'alastor' ? 104 : id === 'charlie' ? 100 : 96;
    const eyeHeight = id === 'alastor' ? 80 : id === 'charlie' ? 76 : 71;
    drawEye(context, x, 204, eyeWidth, eyeHeight, {
      sclera, iris, lashes, tilt, slit: ['alastor', 'pentious', 'lucifer', 'husk'].includes(id), sleepy: id === 'husk', look: side * 2,
    });
    const angle = id === 'husk' ? side * 0.24 : id === 'alastor' ? side * -0.16 : id === 'velvette' ? side * 0.13 : side * -0.05;
    brow(context, x, id === 'husk' ? 132 : 124, 94, angle, id === 'charlie' || id === 'lucifer' ? '#c59c55' : INK, id === 'alastor' ? 10 : 13);
  }

  if (id === 'angel') {
    for (const x of [213, 299]) drawEye(context, x, 103, 48, 39, { sclera: '#f7d7e3', iris: '#e75289', pupil: INK });
    context.fillStyle = '#a95871';
    for (const [x, y] of [[109, 280], [128, 293], [148, 282], [364, 282], [384, 293], [403, 280]]) {
      context.beginPath(); context.arc(x, y, 5, 0, Math.PI * 2); context.fill();
    }
  }
  if (id === 'charlie' || id === 'lucifer') {
    cheek(context, 112, 284, id === 'charlie' ? '#ee8588' : '#e99287', 38, 23);
    cheek(context, 400, 284, id === 'charlie' ? '#ee8588' : '#e99287', 38, 23);
    cheek(context, 100, 275, 'rgba(255,210,190,.35)', 17, 8);
    cheek(context, 394, 275, 'rgba(255,210,190,.35)', 17, 8);
  }
  if (id === 'husk') {
    context.fillStyle = '#4b2d32';
    context.beginPath(); context.moveTo(235, 273); context.lineTo(277, 273); context.lineTo(256, 291); context.closePath(); context.fill();
    context.strokeStyle = '#765047'; context.lineWidth = 7;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i += 1) {
        context.beginPath(); context.moveTo(256 + side * 92, 282 + i * 14); context.lineTo(256 + side * 145, 274 + i * 17); context.stroke();
      }
    }
  } else if (custom?.face === 'skull') {
    context.fillStyle = INK;
    context.beginPath(); context.moveTo(256, 263); context.lineTo(232, 299); context.lineTo(280, 299); context.closePath(); context.fill();
    context.strokeStyle = 'rgba(48,22,39,.7)'; context.lineWidth = 8;
    for (const side of [-1, 1]) {
      context.beginPath(); context.moveTo(256 + side * 70, 297); context.lineTo(256 + side * 125, 326); context.stroke();
    }
  } else {
    nose(context);
  }

  if (!['husk', 'pentious', 'rosie'].includes(id)) {
    context.strokeStyle = 'rgba(85,39,57,.24)'; context.lineWidth = 5; context.lineCap = 'round';
    for (const side of [-1, 1]) {
      context.beginPath(); context.moveTo(256 + side * 118, 280); context.quadraticCurveTo(256 + side * 105, 307, 256 + side * 82, 320); context.stroke();
    }
  }

  if (id === 'alastor') drawMouth(context, { width: 276, height: 93, y: 342, teeth: '#ead48c', radio: true });
  else if (id === 'angel') drawMouth(context, { width: 248, height: 92, y: 348, fangs: true, goldTooth: true });
  else if (id === 'charlie') drawMouth(context, { width: 190, height: 83, y: 344, fangs: true });
  else if (id === 'husk') drawMouth(context, { width: 160, height: 46, y: 341, closed: true, smirk: 0.05 });
  else if (id === 'velvette') drawMouth(context, { width: 164, height: 55, y: 344, smirk: -0.12, goldTooth: true });
  else if (id === 'valentino') drawMouth(context, { width: 206, height: 75, y: 345, goldTooth: true, fangs: true });
  else if (id === 'pentious') drawMouth(context, { width: 172, height: 68, y: 347, fangs: true });
  else if (custom?.face === 'skull') drawMouth(context, { width: 220, height: 65, y: 346, teeth: '#e8dcc8', radio: true });
  else drawMouth(context, { width: 190, height: 75, y: 344, fangs: custom?.face === 'fangs' || id === 'lucifer', smirk: id === 'lucifer' ? -0.06 : 0 });
}

/** A curved, transparent facial decal: expressive close up without floating flat billboards. */
export function addIllustratedFace(
  rig: CharacterRig,
  definition: CharacterDefinition,
  headRadius: number,
  headScale: [number, number, number],
  custom?: CustomCharacterConfig,
): void {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d')!;
  paintFace(context, definition, custom);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  rig.ownedTextures.add(texture);
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.025,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  material.toneMapped = false;
  rig.ownedMaterials.add(material);
  const geometry = sculptHeadGeometry(new SphereGeometry(headRadius * 1.018, 32, 22, Math.PI / 2 - 1.18, 2.36, 0.62, 1.98), headRadius * 1.018, definition.id);
  const face = new Mesh(geometry, material);
  face.scale.set(...headScale);
  face.renderOrder = 3;
  face.userData.ownedByRig = true;
  rig.ownedGeometries.add(geometry);
  rig.headPivot.add(face);

  const demonic = ['charlie', 'custom', 'alastor', 'lucifer', 'angel', 'husk', 'velvette', 'pentious', 'carmilla', 'zestial'].includes(definition.id);
  if (demonic) {
    const demonCanvas = document.createElement('canvas');
    demonCanvas.width = demonCanvas.height = 512;
    const demonContext = demonCanvas.getContext('2d')!;
    demonContext.shadowColor = definition.id === 'alastor' ? '#65ff9a' : '#ff365f';
    demonContext.shadowBlur = 14;
    for (const side of [-1, 1]) {
      const x = side < 0 ? 166 : 346;
      const radio = definition.id === 'alastor';
      drawEye(demonContext, x, 204, definition.id === 'angel' ? 110 : 100, radio ? 80 : 70, {
        sclera: radio ? '#9e1028' : definition.id === 'lucifer' ? '#fff0b5' : '#c92346',
        iris: radio ? '#7dff9d' : definition.id === 'lucifer' ? '#ffb52e' : definition.colors.glow,
        pupil: '#240713', slit: true, lashes: ['charlie', 'angel', 'velvette'].includes(definition.id),
        tilt: side * (definition.id === 'husk' ? 0.16 : -0.035), sleepy: definition.id === 'husk',
      });
    }
    if (definition.id === 'zestial') {
      for (const x of [196, 316]) drawEye(demonContext, x, 119, 62, 40, { sclera: '#b8ff6a', iris: '#ff364d', pupil: '#240713', slit: true });
    }
    const demonTexture = new CanvasTexture(demonCanvas);
    demonTexture.colorSpace = SRGBColorSpace;
    demonTexture.minFilter = demonTexture.magFilter = LinearFilter;
    rig.ownedTextures.add(demonTexture);
    const demonMaterial = new MeshBasicMaterial({
      map: demonTexture, transparent: true, alphaTest: 0.025, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
    });
    demonMaterial.toneMapped = false;
    rig.ownedMaterials.add(demonMaterial);
    const demonFace = new Mesh(geometry, demonMaterial);
    demonFace.scale.set(...headScale);
    demonFace.renderOrder = 4;
    demonFace.visible = false;
    rig.headPivot.add(demonFace);
    rig.demonOverlays.push(demonFace);
  }
}

/** Restrained woven/pinstripe/scale detail multiplied into the existing cel albedo. */
export function applyFabricPattern(rig: CharacterRig, material: import('../rendering/CelMaterial').CelMaterial, id: CharacterDefinition['id']): void {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 256, 256);
  if (id === 'alastor' || id === 'vox') {
    context.strokeStyle = id === 'alastor' ? 'rgba(85,45,55,.38)' : 'rgba(45,110,125,.26)';
    context.lineWidth = id === 'alastor' ? 3 : 5;
    for (let x = 10; x < 256; x += id === 'alastor' ? 32 : 48) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, 256); context.stroke();
      if (id === 'vox') {
        context.fillStyle = 'rgba(60,130,145,.22)';
        context.fillRect(x - 3, 38, 10, 10); context.fillRect(x - 3, 166, 10, 10);
      }
    }
  } else if (id === 'pentious') {
    context.strokeStyle = 'rgba(55,45,60,.2)';
    context.lineWidth = 3;
    for (let y = 0; y < 280; y += 24) {
      for (let x = -12; x < 270; x += 24) {
        const offset = (Math.floor(y / 24) % 2) * 12;
        context.beginPath(); context.arc(x + offset, y, 13, 0, Math.PI); context.stroke();
      }
    }
  } else if (id === 'velvette') {
    context.fillStyle = 'rgba(65,25,50,.2)';
    for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) {
      context.save(); context.translate(x + 16, y + 16); context.rotate(Math.PI / 4); context.fillRect(-6, -6, 12, 12); context.restore();
    }
  } else {
    context.strokeStyle = 'rgba(60,35,55,.055)';
    context.lineWidth = 1;
    for (let i = 0; i < 256; i += 4) {
      context.beginPath(); context.moveTo(i, 0); context.lineTo(i, 256); context.stroke();
      context.beginPath(); context.moveTo(0, i); context.lineTo(256, i); context.stroke();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  rig.ownedTextures.add(texture);
  material.uniforms.uBaseMap.value = texture;
}


type NPCFaceKind = 'sinner' | 'cannibal' | 'imp' | 'enforcer';
const npcFaceCache = new Map<string, CanvasTexture>();

/** Shared illustrated faces give crowds expression while replacing three eye/mouth draws with one patch. */
export function addNPCFace(
  rig: CharacterRig,
  kind: NPCFaceKind,
  accent: string,
  radius: number,
  scale: [number, number, number],
): void {
  const key = `${kind}-${accent}`;
  let texture = npcFaceCache.get(key);
  if (!texture) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
    const context = canvas.getContext('2d')!;
    if (kind === 'cannibal') {
      for (const x of [166, 346]) {
        context.fillStyle = INK; context.beginPath(); context.ellipse(x, 207, 48, 66, 0, 0, Math.PI * 2); context.fill();
        context.fillStyle = '#f4e6d3'; context.beginPath(); context.ellipse(x, 203, 9, 14, 0, 0, Math.PI * 2); context.fill();
      }
      drawMouth(context, { width: 220, height: 72, y: 343, teeth: '#efe0bd', radio: true });
    } else if (kind === 'enforcer') {
      context.fillStyle = '#140f19'; context.fillRect(83, 155, 346, 100);
      context.strokeStyle = accent; context.lineWidth = 10; context.beginPath(); context.moveTo(105, 198); context.lineTo(235, 187); context.moveTo(277, 187); context.lineTo(407, 198); context.stroke();
      drawMouth(context, { width: 160, height: 42, y: 344, closed: true, smirk: -0.08 });
    } else {
      for (const side of [-1, 1]) {
        drawEye(context, side < 0 ? 166 : 346, 207, 110, kind === 'imp' ? 78 : 90, { sclera: kind === 'imp' ? '#f4c361' : '#f5e5dc', iris: accent, slit: kind === 'imp', tilt: side * (kind === 'imp' ? 0.18 : -0.04) });
        brow(context, side < 0 ? 166 : 346, 126, 90, side * (kind === 'imp' ? 0.25 : -0.06));
      }
      nose(context);
      drawMouth(context, { width: kind === 'imp' ? 190 : 175, height: 70, y: 344, fangs: kind === 'imp', smirk: kind === 'imp' ? -0.08 : 0 });
    }
    texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.minFilter = LinearFilter; texture.magFilter = LinearFilter;
    npcFaceCache.set(key, texture);
  }
  // NPC textures are cached by district palette for the app's lifetime and deliberately not rig-owned.
  const material = new MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.025, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  material.toneMapped = false; rig.ownedMaterials.add(material);
  const geometry = new SphereGeometry(radius * 1.018, 20, 14, Math.PI / 2 - 1.18, 2.36, 0.62, 1.98);
  const face = new Mesh(geometry, material); face.scale.set(...scale); face.renderOrder = 3; rig.headPivot.add(face); rig.ownedGeometries.add(geometry);
}

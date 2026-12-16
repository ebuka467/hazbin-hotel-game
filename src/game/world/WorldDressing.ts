import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  type DataTexture,
  DoubleSide,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DistrictDefinition, DistrictId } from '../types';
import { StageMaterial } from '../rendering/StageMaterial';

export interface DressingHandle {
  update(time: number): void;
}

const textureCache = new Map<string, CanvasTexture>();
function cachedTexture(key: string, width: number, height: number, paint: (context: CanvasRenderingContext2D, width: number, height: number) => void): CanvasTexture {
  const existing = textureCache.get(key);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!, width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(key, texture);
  return texture;
}

export function createAsphaltTexture(seed = 1): CanvasTexture {
  const texture = cachedTexture(`asphalt-${seed}`, 512, 512, (context, width, height) => {
    let state = seed * 9973;
    const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
    const image = context.createImageData(width, height);
    for (let i = 0; i < image.data.length; i += 4) {
      const grain = 196 + Math.floor(random() * 48);
      image.data[i] = grain; image.data[i + 1] = grain - 5; image.data[i + 2] = grain + 3; image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    for (let i = 0; i < 34; i += 1) {
      let x = random() * width; let y = random() * height;
      context.strokeStyle = `rgba(36,24,38,${0.12 + random() * 0.2})`;
      context.lineWidth = 1 + random() * 2;
      context.beginPath(); context.moveTo(x, y);
      for (let j = 0; j < 5; j += 1) { x += (random() - 0.5) * 45; y += random() * 28; context.lineTo(x, y); }
      context.stroke();
    }
    for (let i = 0; i < 18; i += 1) {
      const x = random() * width; const y = random() * height;
      const gradient = context.createRadialGradient(x, y, 2, x, y, 25 + random() * 55);
      gradient.addColorStop(0, 'rgba(25,17,31,.24)'); gradient.addColorStop(1, 'rgba(25,17,31,0)');
      context.fillStyle = gradient; context.fillRect(x - 90, y - 90, 180, 180);
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

function reflectionTexture(): CanvasTexture {
  return cachedTexture('wet-reflection', 128, 256, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, 'rgba(255,255,255,0)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,.48)');
    gradient.addColorStop(0.6, 'rgba(255,255,255,.2)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    for (let i = 0; i < 14; i += 1) {
      const x = 8 + (i * 37) % 112;
      context.globalAlpha = 0.35 + (i % 4) * 0.15;
      context.fillRect(x, 18 + (i * 29) % 60, 2 + (i % 3) * 3, 120 + (i % 5) * 20);
    }
    context.globalAlpha = 0.5;
    const radial = context.createRadialGradient(64, 120, 3, 64, 120, 62);
    radial.addColorStop(0, 'rgba(255,255,255,.55)'); radial.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = radial; context.fillRect(0, 20, width, 210);
  });
}

export function addWetReflection(parent: Group, position: Vector3, color: string, width = 5, length = 9, opacity = 0.24, yaw = 0): void {
  const material = new MeshBasicMaterial({
    map: reflectionTexture(), color: new Color(color).multiplyScalar(1.2), transparent: true, opacity,
    blending: AdditiveBlending, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
  });
  material.toneMapped = false;
  const reflection = new Mesh(new PlaneGeometry(width, length), material);
  reflection.rotation.set(-Math.PI / 2, 0, Math.PI - yaw);
  reflection.position.copy(position).setY(0.004);
  parent.add(reflection);
}

function posterTexture(title: string, subtitle: string, color: string): CanvasTexture {
  return cachedTexture(`poster-${title}`, 256, 384, (context) => {
    context.fillStyle = '#160d19'; context.fillRect(0, 0, 256, 384);
    context.strokeStyle = color; context.lineWidth = 8; context.strokeRect(10, 10, 236, 364);
    context.globalAlpha = 0.2; context.fillStyle = color;
    context.beginPath(); context.arc(128, 144, 83, 0, Math.PI * 2); context.fill();
    context.globalAlpha = 1; context.lineWidth = 6;
    context.beginPath(); context.arc(128, 144, 62, 0, Math.PI * 2); context.stroke();
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI / 2 + i * Math.PI * 1.6; const b = -Math.PI / 2 + (i + 1) * Math.PI * 1.6;
      context.beginPath(); context.moveTo(128 + Math.cos(a) * 56, 144 + Math.sin(a) * 56); context.lineTo(128 + Math.cos(b) * 56, 144 + Math.sin(b) * 56); context.stroke();
    }
    context.textAlign = 'center'; context.fillStyle = '#f5e7d2'; context.font = '900 39px Impact, sans-serif';
    context.fillText(title, 128, 274, 218);
    context.fillStyle = color; context.font = '700 17px Arial, sans-serif'; context.fillText(subtitle, 128, 316, 218);
    context.fillStyle = 'rgba(255,255,255,.13)';
    for (let y = 0; y < 384; y += 5) context.fillRect(0, y, 256, 1);
  });
}

function addInstances(parent: Group, geometry: BufferGeometry, material: StageMaterial | MeshStandardMaterial | MeshBasicMaterial, matrices: Matrix4[]): void {
  if (!matrices.length) return;
  const mesh = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  parent.add(mesh);
}

function matrixAt(position: Vector3, scale: Vector3, rotation = new Euler()): Matrix4 {
  return new Matrix4().compose(position, new Quaternion().setFromEuler(rotation), scale);
}

function addCables(parent: Group, district: DistrictId): void {
  const curves: BufferGeometry[] = [];
  const bulbMatrices: Matrix4[] = [];
  for (const axis of [0, 1]) for (const offset of [-56, -31, 31, 56]) {
    const height = district === 'cannibal' ? 7.8 : 11.5;
    const points = axis === 0
      ? [new Vector3(-19, height + 1, offset), new Vector3(0, height - 1.8, offset + 2), new Vector3(19, height + 0.5, offset)]
      : [new Vector3(offset, height + 0.5, -19), new Vector3(offset - 2, height - 1.6, 0), new Vector3(offset, height + 1, 19)];
    const curve = new CatmullRomCurve3(points);
    curves.push(new TubeGeometry(curve, 18, 0.025, 4, false));
    if (district === 'cannibal' || district === 'downtown') {
      for (let i = 1; i < 10; i += 1) {
        const point = curve.getPoint(i / 10);
        bulbMatrices.push(matrixAt(point, new Vector3(1, 1, 1)));
      }
    }
  }
  const merged = mergeGeometries(curves, false);
  curves.forEach((geometry) => geometry.dispose());
  if (merged) parent.add(new Mesh(merged, new MeshBasicMaterial({ color: '#160f19' })));
  if (bulbMatrices.length) {
    const bulbs = new MeshBasicMaterial({ color: new Color(district === 'cannibal' ? '#ffc98a' : '#f27587').multiplyScalar(1.35) });
    bulbs.toneMapped = false;
    addInstances(parent, new SphereGeometry(0.075, 6, 5), bulbs, bulbMatrices);
  }
}

function smokeTexture(): CanvasTexture {
  return cachedTexture('steam-smoke', 128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(255,240,225,.5)'); gradient.addColorStop(0.45, 'rgba(220,185,190,.22)'); gradient.addColorStop(1, 'rgba(180,140,160,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  });
}

export function dressDistrict(group: Group, details: Group, district: DistrictDefinition, gradientMap: DataTexture, random: () => number): DressingHandle {
  const metal = new MeshStandardMaterial({ color: '#29212b', metalness: 0.62, roughness: 0.38 });
  const paint = new StageMaterial({ color: district.id === 'cannibal' ? '#d8bd9f' : '#b8969c', gradientMap: gradientMap });
  const accent = new MeshBasicMaterial({ color: new Color(district.color).multiplyScalar(1.3) });
  accent.toneMapped = false;

  for (const [inner, outer, color] of [[18.2, 18.32, district.secondary], [21.1, 21.32, district.color]] as const) {
    const inlay = new Mesh(new RingGeometry(inner, outer, 72), new MeshBasicMaterial({ color, transparent: true, opacity: 0.65, side: DoubleSide }));
    inlay.rotation.x = -Math.PI / 2; inlay.position.y = 0.003; group.add(inlay);
  }

  const crosswalks: Matrix4[] = [];
  for (let i = -4; i <= 4; i += 1) {
    crosswalks.push(matrixAt(new Vector3(i * 1.75, 0.004, 25), new Vector3(1, 1, 1)));
    crosswalks.push(matrixAt(new Vector3(i * 1.75, 0.004, -25), new Vector3(1, 1, 1)));
    crosswalks.push(matrixAt(new Vector3(25, 0.004, i * 1.75), new Vector3(1, 1, 1), new Euler(0, Math.PI / 2, 0)));
    crosswalks.push(matrixAt(new Vector3(-25, 0.004, i * 1.75), new Vector3(1, 1, 1), new Euler(0, Math.PI / 2, 0)));
  }
  addInstances(details, new BoxGeometry(0.92, 0.006, 3.4), paint, crosswalks);

  const puddleMaterial = new MeshBasicMaterial({ map: reflectionTexture(), color: district.color, transparent: true, opacity: 0.17, blending: AdditiveBlending, depthWrite: false });
  puddleMaterial.toneMapped = false;
  const puddles = new InstancedMesh(new PlaneGeometry(1, 1), puddleMaterial, 14);
  for (let i = 0; i < 14; i += 1) {
    const vertical = i % 2 === 0;
    const along = (random() - 0.5) * 130;
    const across = (random() - 0.5) * 13;
    const position = vertical ? new Vector3(across, 0.004, along) : new Vector3(along, 0.004, across);
    puddles.setMatrixAt(i, matrixAt(position, new Vector3(1.4 + random() * 2.2, 3 + random() * 5, 1), new Euler(-Math.PI / 2, 0, random() * Math.PI)));
    puddles.setColorAt(i, new Color(i % 3 ? district.color : district.secondary));
  }
  details.add(puddles);

  const bollards: Matrix4[] = []; const bollardLights: Matrix4[] = [];
  for (let i = 0; i < 20; i += 1) {
    const angle = i / 20 * Math.PI * 2;
    if (Math.abs(Math.sin(angle)) < 0.22 || Math.abs(Math.cos(angle)) < 0.22) continue;
    const x = Math.sin(angle) * 23.5; const z = Math.cos(angle) * 23.5;
    bollards.push(matrixAt(new Vector3(x, 0.48, z), new Vector3(1, 1, 1)));
    bollardLights.push(matrixAt(new Vector3(x, 0.79, z), new Vector3(1, 1, 1)));
  }
  addInstances(details, new CylinderGeometry(0.1, 0.15, 0.9, 8), metal, bollards);
  addInstances(details, new CylinderGeometry(0.115, 0.115, 0.09, 8), accent, bollardLights);

  const manholeMap = cachedTexture('manhole', 128, 128, (context) => {
    context.fillStyle = '#322933'; context.fillRect(0, 0, 128, 128);
    context.strokeStyle = '#6c535c'; context.lineWidth = 4;
    for (const radius of [58, 48]) { context.beginPath(); context.arc(64, 64, radius, 0, Math.PI * 2); context.stroke(); }
    context.lineWidth = 3;
    for (let x = 28; x <= 100; x += 12) { context.beginPath(); context.moveTo(x, 32); context.lineTo(x, 96); context.stroke(); }
  });
  const manholes: Matrix4[] = [];
  for (const [x, z] of [[6, 34], [-5, -42], [39, -5], [-46, 6], [4, 67]]) manholes.push(matrixAt(new Vector3(x, 0.03, z), new Vector3(1, 1, 1), new Euler(-Math.PI / 2, 0, 0)));
  addInstances(details, new CircleGeometry(0.68, 24), new MeshStandardMaterial({ map: manholeMap, metalness: 0.65, roughness: 0.45 }), manholes);

  const clutter: Matrix4[] = []; const clutterCaps: Matrix4[] = [];
  for (let i = 0; i < 18; i += 1) {
    const vertical = i % 2 === 0; const sign = i % 4 < 2 ? -1 : 1;
    const along = -67 + Math.floor(i / 2) * 15;
    const position = vertical ? new Vector3(sign * (12.5 + random()), 0, along) : new Vector3(along, 0, sign * (12.5 + random()));
    if (Math.abs(along) < 24) continue;
    if (district.id === 'carmine' || district.id === 'border') {
      clutter.push(matrixAt(position.clone().setY(0.5), new Vector3(1, 1, 1), new Euler(0, random() * Math.PI, 0)));
      clutterCaps.push(matrixAt(position.clone().setY(0.83), new Vector3(1, 1, 1), new Euler(Math.PI / 2, 0, 0)));
    } else {
      clutter.push(matrixAt(position.clone().setY(0.32), new Vector3(0.7 + random() * 0.5, 0.75 + random() * 0.5, 0.8), new Euler(0, random() * Math.PI, 0)));
    }
  }
  if (district.id === 'carmine' || district.id === 'border') {
    addInstances(details, new CylinderGeometry(0.36, 0.36, 0.95, 12), new StageMaterial({ color: district.id === 'carmine' ? '#6e3431' : '#4b414b', gradientMap: gradientMap }), clutter);
    addInstances(details, new TorusGeometry(0.36, 0.035, 5, 12), metal, clutterCaps);
  } else {
    addInstances(details, new IcosahedronGeometry(0.42, 1), new StageMaterial({ color: district.id === 'cannibal' ? '#6e4a4d' : '#211923', gradientMap: gradientMap }), clutter);
  }

  const hydrants: Matrix4[] = []; const hydrantCaps: Matrix4[] = [];
  for (const [x, z] of [[13, 18], [-13, -18], [18, -13], [-18, 13]]) {
    hydrants.push(matrixAt(new Vector3(x, 0.42, z), new Vector3(1, 1, 1)));
    hydrantCaps.push(matrixAt(new Vector3(x, 0.86, z), new Vector3(1, 1, 1)));
  }
  addInstances(details, new CylinderGeometry(0.15, 0.2, 0.75, 10), new StageMaterial({ color: '#a83246', gradientMap: gradientMap }), hydrants);
  addInstances(details, new SphereGeometry(0.2, 10, 7), accent, hydrantCaps);
  addCables(details, district.id);

  const updaters: ((time: number) => void)[] = [];
  if (district.id === 'downtown' || district.id === 'vee') {
    const holograms: Mesh[] = [];
    for (const [index, x, z] of [[0, -16, 17], [1, 16, -17]] as const) {
      const kiosk = new Group(); kiosk.position.set(x, 0, z); kiosk.rotation.y = index ? -2.3 : 0.8; details.add(kiosk);
      const frame = new Mesh(new BoxGeometry(2.3, 3.8, 0.3), metal); frame.position.y = 2; kiosk.add(frame);
      const title = district.id === 'vee' ? (index ? 'STAY TUNED' : 'VOX SEES YOU') : (index ? 'HELL’S GOT TALENT' : '666 NEWS');
      const screenMaterial = new MeshBasicMaterial({
        map: posterTexture(title, district.id === 'vee' ? 'YOUR SOUL • OUR CONTENT' : 'TONIGHT AT 07:66', index ? district.secondary : district.color),
        color: new Color('#ffffff').multiplyScalar(1.3), transparent: district.id === 'vee', opacity: 0.9,
        ...(district.id === 'vee' ? { blending: AdditiveBlending } : {}),
      });
      screenMaterial.toneMapped = false;
      const screen = new Mesh(new PlaneGeometry(2.05, 3.35), screenMaterial); screen.position.set(0, 2.05, 0.17); kiosk.add(screen);
      addWetReflection(kiosk, new Vector3(0, 0, 1.8), index ? district.secondary : district.color, 2.8, 5.5, 0.3);
      if (district.id === 'vee') holograms.push(screen);
    }
    updaters.push((time) => holograms.forEach((screen, index) => { screen.position.y = 2.05 + Math.sin(time * 2 + index) * 0.045; (screen.material as MeshBasicMaterial).opacity = 0.82 + Math.sin(time * 13 + index) * 0.08; }));
  }
  if (district.id === 'cannibal') {
    const tables: Matrix4[] = []; const umbrellas: Matrix4[] = [];
    for (const [x, z] of [[-16, 16], [16, 16], [-16, -16], [16, -16]]) {
      tables.push(matrixAt(new Vector3(x, 0.65, z), new Vector3(1, 1, 1)));
      umbrellas.push(matrixAt(new Vector3(x, 2.35, z), new Vector3(1, 1, 1), new Euler(0, random() * Math.PI, 0)));
    }
    addInstances(details, new CylinderGeometry(0.8, 0.14, 1.15, 12), new StageMaterial({ color: '#6c3542', gradientMap: gradientMap }), tables);
    addInstances(details, new ConeGeometry(1.55, 0.6, 12), new StageMaterial({ color: '#d8b999', gradientMap: gradientMap }), umbrellas);
  }
  if (district.id === 'carmine') {
    const steam: Sprite[] = [];
    const smokeMap = smokeTexture();
    for (const [x, z] of [[-14, 22], [15, -29], [32, 13]] as const) {
      const vent = new Mesh(new CylinderGeometry(0.45, 0.6, 0.6, 10), metal); vent.position.set(x, 0.3, z); details.add(vent);
      for (let i = 0; i < 3; i += 1) {
        const sprite = new Sprite(new SpriteMaterial({ map: smokeMap, color: '#d99d91', transparent: true, opacity: 0.2, depthWrite: false }));
        sprite.position.set(x, 1 + i * 1.1, z); sprite.scale.setScalar(2.2 + i * 0.8); sprite.userData.phase = i / 3; sprite.userData.base = new Vector3(x, 0.8, z); details.add(sprite); steam.push(sprite);
      }
    }
    updaters.push((time) => steam.forEach((sprite, index) => {
      const t = (time * 0.18 + sprite.userData.phase) % 1;
      sprite.position.copy(sprite.userData.base).add(new Vector3(Math.sin(time + index) * t * 0.7, t * 5.5, 0));
      sprite.scale.setScalar(1.5 + t * 3.5);
      (sprite.material as SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.2;
    }));
  }
  if (district.id === 'border') {
    const rubble: Matrix4[] = [];
    for (let i = 0; i < 40; i += 1) {
      const angle = random() * Math.PI * 2; const radius = 25 + random() * 55;
      rubble.push(matrixAt(new Vector3(Math.cos(angle) * radius, 0.25, Math.sin(angle) * radius), new Vector3(0.5 + random() * 1.5, 0.4 + random(), 0.6 + random()), new Euler(random(), random() * 4, random())));
    }
    addInstances(details, new IcosahedronGeometry(0.55, 0), new StageMaterial({ color: '#514451', gradientMap: gradientMap }), rubble);
  }

  return { update(time: number) { if (group.visible && details.visible) updaters.forEach((update) => update(time)); } };
}

export function addLampLightPools(parent: Group, positions: Vector3[], color: string): void {
  const map = cachedTexture('lamp-pool', 128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 1, 64, 64, 63);
    gradient.addColorStop(0, 'rgba(255,255,255,.45)'); gradient.addColorStop(0.35, 'rgba(255,255,255,.16)'); gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  });
  const material = new MeshBasicMaterial({ map, color, transparent: true, opacity: 0.34, blending: AdditiveBlending, depthWrite: false });
  material.toneMapped = false;
  addInstances(parent, new PlaneGeometry(5.5, 5.5), material, positions.map((position) => matrixAt(position.clone().setY(0.006), new Vector3(1, 1, 1), new Euler(-Math.PI / 2, 0, 0))));
}

export function hotelWindowMaterial(): MeshBasicMaterial {
  const map = cachedTexture('hotel-arched-window', 128, 192, (context) => {
    context.clearRect(0, 0, 128, 192);
    context.fillStyle = '#291522';
    context.beginPath(); context.moveTo(8, 184); context.lineTo(8, 64); context.arc(64, 64, 56, Math.PI, 0); context.lineTo(120, 184); context.closePath(); context.fill();
    const glow = context.createLinearGradient(0, 15, 0, 180);
    glow.addColorStop(0, '#fff0b2'); glow.addColorStop(0.55, '#f6b56d'); glow.addColorStop(1, '#a84c4f');
    context.fillStyle = glow;
    context.beginPath(); context.moveTo(17, 174); context.lineTo(17, 65); context.arc(64, 65, 47, Math.PI, 0); context.lineTo(111, 174); context.closePath(); context.fill();
    context.fillStyle = 'rgba(77,27,43,.45)';
    context.beginPath(); context.moveTo(18, 65); context.quadraticCurveTo(42, 98, 33, 173); context.lineTo(18, 173); context.fill();
    context.beginPath(); context.moveTo(110, 65); context.quadraticCurveTo(86, 98, 95, 173); context.lineTo(110, 173); context.fill();
    context.strokeStyle = '#6e3b35'; context.lineWidth = 5;
    context.beginPath(); context.moveTo(64, 18); context.lineTo(64, 175); context.moveTo(17, 98); context.lineTo(111, 98); context.stroke();
  });
  return new MeshBasicMaterial({ map, transparent: true, alphaTest: 0.05, color: '#f6ddba' });
}

/** Tall Art-Deco entrance glass: warm interior light with visible leading, not a clipped emissive card. */
export function hotelDoorMaterial(): MeshBasicMaterial {
  const map = cachedTexture('hotel-door-glass', 96, 256, (context) => {
    context.clearRect(0, 0, 96, 256);
    context.fillStyle = '#24131e';
    context.beginPath(); context.moveTo(3, 254); context.lineTo(3, 48); context.arc(48, 48, 45, Math.PI, 0); context.lineTo(93, 254); context.closePath(); context.fill();
    const glow = context.createLinearGradient(0, 10, 0, 248);
    glow.addColorStop(0, '#f6d79a'); glow.addColorStop(0.48, '#d9945d'); glow.addColorStop(1, '#743142');
    context.fillStyle = glow;
    context.beginPath(); context.moveTo(11, 246); context.lineTo(11, 49); context.arc(48, 49, 37, Math.PI, 0); context.lineTo(85, 246); context.closePath(); context.fill();
    context.fillStyle = 'rgba(64, 20, 38, .34)';
    context.beginPath(); context.moveTo(12, 50); context.quadraticCurveTo(31, 106, 25, 245); context.lineTo(12, 245); context.fill();
    context.beginPath(); context.moveTo(84, 50); context.quadraticCurveTo(65, 106, 71, 245); context.lineTo(84, 245); context.fill();
    context.fillStyle = 'rgba(255, 244, 205, .13)';
    context.beginPath(); context.moveTo(24, 45); context.lineTo(42, 20); context.lineTo(70, 225); context.lineTo(54, 238); context.closePath(); context.fill();
    context.strokeStyle = '#4d2b2d'; context.lineWidth = 4;
    context.beginPath(); context.moveTo(48, 12); context.lineTo(48, 246); context.moveTo(11, 98); context.lineTo(85, 98); context.moveTo(11, 169); context.lineTo(85, 169); context.stroke();
    context.lineWidth = 3;
    context.beginPath(); context.moveTo(48, 50); context.lineTo(20, 29); context.moveTo(48, 50); context.lineTo(48, 13); context.moveTo(48, 50); context.lineTo(76, 29); context.stroke();
    context.strokeStyle = 'rgba(255, 222, 157, .72)'; context.lineWidth = 2;
    context.beginPath(); context.moveTo(48, 113); context.lineTo(62, 134); context.lineTo(48, 155); context.lineTo(34, 134); context.closePath(); context.stroke();
  });
  return new MeshBasicMaterial({ map, transparent: true, alphaTest: 0.05, color: '#e8c69a' });
}

export function dressHotel(group: Group, details: Group, gradientMap: DataTexture): void {
  const gold = new MeshStandardMaterial({ color: '#c99552', metalness: 0.65, roughness: 0.3 });
  const dark = new StageMaterial({ color: '#2c1625', gradientMap });
  const plazaInlay = new Mesh(new RingGeometry(29.4, 29.58, 72), gold);
  plazaInlay.rotation.x = -Math.PI / 2;
  plazaInlay.position.y = 0.003;
  group.add(plazaInlay);
  // Entrance steps and theatrical canopy.
  for (let i = 0; i < 3; i += 1) {
    const step = new Mesh(new BoxGeometry(6.4 - i * 0.45, 0.14 + i * 0.08, 1.1), dark);
    step.position.set(0, 0.08 + i * 0.07, -9.7 - i * 0.52); details.add(step);
  }
  const canopy = new Mesh(new BoxGeometry(6.8, 0.25, 2.1), gold); canopy.position.set(0, 5.55, -10.55); details.add(canopy);
  const balcony = new Mesh(new BoxGeometry(12.5, 0.24, 1.45), gold); balcony.position.set(0, 9.65, -10.95); details.add(balcony);
  const rail = new Mesh(new BoxGeometry(12.3, 0.09, 0.09), gold); rail.position.set(0, 10.65, -10.25); details.add(rail);
  const rails: Matrix4[] = [];
  for (let x = -6; x <= 6; x += 0.5) rails.push(matrixAt(new Vector3(x, 10.15, -10.25), new Vector3(1, 1, 1)));
  addInstances(details, new CylinderGeometry(0.028, 0.028, 0.95, 6), gold, rails);

  const roseMap = cachedTexture('hotel-rose-glass', 256, 256, (context) => {
    context.fillStyle = '#291522'; context.fillRect(0, 0, 256, 256);
    context.translate(128, 128);
    for (let i = 0; i < 12; i += 1) {
      context.rotate(Math.PI / 6); context.fillStyle = i % 2 ? '#d83b57' : '#f4b867';
      context.beginPath(); context.moveTo(0, 0); context.arc(0, 0, 108, -0.2, 0.2); context.closePath(); context.fill();
    }
    context.strokeStyle = '#3b1a29'; context.lineWidth = 7;
    for (const r of [35, 108, 121]) { context.beginPath(); context.arc(0, 0, r, 0, Math.PI * 2); context.stroke(); }
    context.strokeStyle = '#ffe0a0'; context.lineWidth = 6; context.beginPath();
    for (let i = 0; i <= 5; i += 1) { const a = -Math.PI / 2 + i * Math.PI * 0.8; const x = Math.cos(a) * 88; const y = Math.sin(a) * 88; if (!i) context.moveTo(x, y); else context.lineTo(x, y); } context.stroke();
  });
  const roseMaterial = new MeshBasicMaterial({ map: roseMap, color: '#f2d5b0' });
  const rose = new Mesh(new CircleGeometry(1.55, 48), roseMaterial); rose.position.set(0, 8.1, -11.39); details.add(rose);
  const roseFrame = new Mesh(new TorusGeometry(1.58, 0.13, 8, 48), gold); roseFrame.position.copy(rose.position).setZ(-11.33); details.add(roseFrame);

  const bannerMap = cachedTexture('hotel-banner', 128, 256, (context) => {
    context.fillStyle = '#761f38'; context.fillRect(0, 0, 128, 256);
    context.strokeStyle = '#e7ba6b'; context.lineWidth = 5; context.strokeRect(8, 8, 112, 240);
    context.beginPath(); context.arc(64, 98, 38, 0, Math.PI * 2); context.stroke();
    context.fillStyle = '#f3d89b'; context.textAlign = 'center'; context.font = '900 62px Georgia'; context.fillText('H', 64, 120);
    context.font = '700 16px Arial'; context.fillText('HAPPY HOTEL', 64, 190);
  });
  const bannerMat = new StageMaterial({ map: bannerMap, gradientMap: gradientMap, side: DoubleSide });
  for (const side of [-1, 1]) {
    const banner = new Mesh(new PlaneGeometry(2.2, 4.4), bannerMat); banner.position.set(side * 10.7, 8, -11.35); details.add(banner);
    addWetReflection(details, new Vector3(side * 7.5, 0, -7), '#ff9b62', 3.2, 8, 0.18);
  }
  addWetReflection(details, new Vector3(0, 0, -6.5), '#ffb56b', 6.5, 10, 0.24);

  // Bare infernal trees frame the plaza with branching silhouettes.
  for (const side of [-1, 1]) {
    const tree = new Group(); tree.position.set(side * 18, 0, -4); details.add(tree);
    const trunk = new Mesh(new CylinderGeometry(0.18, 0.36, 4.4, 7), dark); trunk.position.y = 2.2; trunk.rotation.z = side * 0.08; tree.add(trunk);
    for (let branch = 0; branch < 5; branch += 1) {
      const limb = new Mesh(new CylinderGeometry(0.045, 0.13, 2.2 - branch * 0.15, 6), dark);
      limb.position.set(side * (branch % 2 ? -0.55 : 0.55), 3.4 + branch * 0.38, 0); limb.rotation.z = side * (branch % 2 ? 0.85 : -0.85); tree.add(limb);
    }
    const grate = new Mesh(new TorusGeometry(0.85, 0.08, 6, 24), gold); grate.rotation.x = Math.PI / 2; grate.position.y = 0.1; tree.add(grate);
  }
}

export function createMenuSkyline(): Group {
  const skyline = new Group();
  const facade = cachedTexture('menu-skyline', 128, 256, (context) => {
    context.fillStyle = '#211020'; context.fillRect(0, 0, 128, 256);
    for (let y = 14; y < 245; y += 22) for (let x = 10; x < 122; x += 20) {
      context.fillStyle = (x * y) % 5 < 2 ? '#9d3c55' : '#32172b'; context.fillRect(x, y, 7, 11);
    }
    context.fillStyle = 'rgba(255,100,130,.09)'; context.fillRect(0, 0, 8, 256); context.fillRect(60, 0, 5, 256);
  });
  facade.wrapS = facade.wrapT = RepeatWrapping;
  const material = new MeshBasicMaterial({ map: facade, color: '#9b5975', fog: true });
  const matrices: Matrix4[] = []; const spires: Matrix4[] = [];
  let seed = 17;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let row = 0; row < 3; row += 1) {
    for (let i = -9; i <= 9; i += 1) {
      const x = i * 18 + (random() - 0.5) * 7;
      if (Math.abs(x) < 24) continue;
      const height = 28 + random() * 65 + row * 8;
      const z = -62 - row * 34 - random() * 12;
      matrices.push(matrixAt(new Vector3(x, height / 2, z), new Vector3(11 + random() * 7, height, 12 + random() * 8)));
      if (random() > 0.5) spires.push(matrixAt(new Vector3(x, height + 5, z), new Vector3(1, 1, 1)));
    }
  }
  addInstances(skyline, new BoxGeometry(1, 1, 1), material, matrices);
  addInstances(skyline, new ConeGeometry(2.5, 10, 4), new MeshBasicMaterial({ color: '#2b1227' }), spires);
  return skyline;
}

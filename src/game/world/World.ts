import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  Points,
  RGBAFormat,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { DISTRICT_LIST, DISTRICTS } from '../data/districts';
import { createCharacterRig, type CharacterRig } from '../entities/CharacterFactory';
import { CHARACTERS } from '../data/characters';
import type { CharacterId, DistrictDefinition, DistrictId } from '../types';
import { SignalTower } from './SignalTower';
import {
  addLampLightPools,
  addWetReflection,
  createAsphaltTexture,
  createMenuSkyline,
  dressDistrict,
  dressHotel,
  hotelDoorMaterial,
  hotelWindowMaterial,
  type DressingHandle,
} from './WorldDressing';
import { StageMaterial } from '../rendering/StageMaterial';
import { createVolumetricMaterial, disposeVolumetricMaterial } from '../rendering/VolumetricMaterial';

interface Collider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface DistrictChunk {
  district: DistrictDefinition;
  group: Group;
  detailGroup: Group;
  center: Vector3;
  visible: boolean;
}

interface HotelActor {
  id: CharacterId | 'board';
  rig?: CharacterRig;
  position: Vector3;
  label: string;
}

const WORLD_LIMIT = 390;
const CELL_SIZE = 36;

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createGradientMap(): DataTexture {
  const data = new Uint8Array([
    62, 45, 72, 255,
    156, 135, 162, 255,
    255, 244, 229, 255,
  ]);
  const texture = new DataTexture(data, 3, 1, RGBAFormat);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function scaledBoxUVs(geometry: BoxGeometry, width: number, height: number, depth: number): void {
  const uv = geometry.getAttribute('uv');
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < uv.count; i += 1) {
    const nx = Math.abs(normal.getX(i));
    const uScale = (nx > 0.5 ? depth : width) / 13;
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * (height / 19));
  }
  uv.needsUpdate = true;
}

function scaleUVs(geometry: BufferGeometry, horizontal: number, vertical: number): void {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * horizontal, uv.getY(i) * vertical);
  uv.needsUpdate = true;
}

export class World {
  readonly towers = new Map<DistrictId, SignalTower>();
  readonly hotelActors: HotelActor[] = [];
  readonly objectiveMarker = new Group();
  readonly fogTarget = new Color('#270916');
  private readonly chunks: DistrictChunk[] = [];
  private readonly colliders = new Map<string, Collider[]>();
  private readonly gradientMap = createGradientMap();
  private readonly sky: Mesh;
  private readonly moon: Mesh;
  private readonly ash: Points;
  private readonly roadGroup = new Group();
  private readonly menuSkyline: Group;
  private contractBoard: Group | null = null;
  private previewIsolated = false;
  private readonly dressing: DressingHandle[] = [];
  private readonly volumetricMaterials = new Set<ShaderMaterial>();
  private activeDistrict: DistrictId = 'hotel';
  private menuMode = true;
  private objectiveBaseY = 0;
  private fogDensityTarget = 0.0048;

  constructor(readonly scene: Scene) {
    scene.background = new Color('#16050f');
    scene.fog = new FogExp2('#270916', 0.0048);
    scene.add(new AmbientLight('#8c4161', 0.14));
    const hemisphere = new HemisphereLight('#ef9a9f', '#1b1024', 0.36);
    scene.add(hemisphere);
    const key = new DirectionalLight('#ffd1b1', 0.62);
    key.position.set(-80, 140, 60);
    scene.add(key);
    const rim = new DirectionalLight('#ee335d', 0.68);
    rim.position.set(100, 60, -100);
    scene.add(rim);

    this.sky = this.createSky();
    scene.add(this.sky);
    this.moon = this.createPentagramMoon();
    scene.add(this.moon);
    this.ash = this.createAsh();
    scene.add(this.ash);
    this.createGroundAndRoads();
    this.menuSkyline = createMenuSkyline();
    scene.add(this.menuSkyline);

    for (const district of DISTRICT_LIST) {
      if (district.id === 'hotel') this.createHotelDistrict(district);
      else this.createCityDistrict(district);
      if (!district.safe) {
        const tower = new SignalTower(district);
        this.scene.add(tower.group);
        this.registerCollider(tower.position.x, tower.position.z, 7.6, 7.6);
        this.towers.set(district.id, tower);
      }
    }
    this.createObjectiveMarker();
    this.createHotelActors();
    this.updateStreaming(new Vector3(0, 0, 0), true);
  }

  dispose(): void {
    this.volumetricMaterials.forEach((material) => disposeVolumetricMaterial(material));
    this.volumetricMaterials.clear();
    this.hotelActors.forEach((actor) => actor.rig?.dispose());
    this.gradientMap.dispose();
  }

  private createSky(): Mesh {
    const material = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vDirection;
        void main() {
          vDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vDirection;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
        }
        void main() {
          float h = clamp(vDirection.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 horizon = vec3(0.34, 0.035, 0.085);
          vec3 zenith = vec3(0.045, 0.008, 0.032);
          vec3 color = mix(horizon, zenith, smoothstep(0.42, 0.9, h));
          vec2 uv = vDirection.xz / max(0.14, vDirection.y + 0.35);
          float smog = noise(uv * 2.2 + vec2(uTime * 0.008, 0.0));
          smog += noise(uv * 4.8 - vec2(uTime * 0.013, 0.0)) * 0.5;
          color += vec3(0.15, 0.018, 0.025) * smoothstep(0.55, 1.2, smog) * (1.0 - h);
          color *= 0.82 + 0.18 * smoothstep(-0.2, 0.35, vDirection.y);
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    material.toneMapped = false;
    const sky = new Mesh(new SphereGeometry(680, 32, 18), material);
    sky.renderOrder = -20;
    sky.frustumCulled = false;
    return sky;
  }

  private createPentagramMoon(): Mesh {
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        float segment(vec2 p, vec2 a, vec2 b) {
          vec2 pa = p - a, ba = b - a;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          return length(pa - ba * h);
        }
        vec2 starPoint(int index) {
          float angle = 1.5707963 + float(index) * 1.2566371;
          return vec2(cos(angle), sin(angle)) * 0.295;
        }
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float star = 10.0;
          star = min(star, segment(p, starPoint(0), starPoint(2)));
          star = min(star, segment(p, starPoint(2), starPoint(4)));
          star = min(star, segment(p, starPoint(4), starPoint(1)));
          star = min(star, segment(p, starPoint(1), starPoint(3)));
          star = min(star, segment(p, starPoint(3), starPoint(0)));
          float ring = 1.0 - smoothstep(0.009, 0.017, abs(r - 0.365));
          float innerRing = 1.0 - smoothstep(0.004, 0.01, abs(r - 0.335));
          float lines = 1.0 - smoothstep(0.008, 0.017, star);
          float disc = 1.0 - smoothstep(0.365, 0.38, r);
          float aura = exp(-max(0.0, r - 0.36) * 9.0) * (1.0 - smoothstep(0.72, 1.0, r));
          float pulse = 0.94 + 0.06 * sin(uTime * 1.8);
          vec3 discColor = vec3(0.38, 0.025, 0.065);
          vec3 neon = vec3(2.6, 0.2, 0.32) * pulse;
          vec3 color = mix(discColor, neon, clamp(max(lines, max(ring, innerRing * 0.5)), 0.0, 1.0));
          color += vec3(0.8, 0.035, 0.075) * aura;
          float alpha = max(disc * 0.74, max(lines, ring)) + aura * 0.32;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
          #include <colorspace_fragment>
        }
      `,
    });
    material.toneMapped = false;
    const moon = new Mesh(new PlaneGeometry(155, 155), material);
    moon.position.set(80, 155, -350);
    moon.lookAt(0, 30, 0);
    moon.renderOrder = -19;
    return moon;
  }

  private createAsh(): Points {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const random = seededRandom(666);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (random() - 0.5) * 760;
      positions[i * 3 + 1] = random() * 45;
      positions[i * 3 + 2] = (random() - 0.5) * 760;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying float vFade;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.35 + mod(position.x, 0.7)), 45.0);
          p.x += sin(uTime * 0.35 + position.z) * 1.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(52.0 / -mv.z, 1.0, 4.5);
          vFade = clamp(1.0 - (-mv.z / 240.0), 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(1.5, 0.34, 0.18, (1.0 - d * 2.0) * vFade * 0.7);
          #include <colorspace_fragment>
        }
      `,
    });
    material.toneMapped = false;
    return new Points(geometry, material);
  }

  private createGroundAndRoads(): void {
    const asphalt = createAsphaltTexture(666);
    const groundGeometry = new CircleGeometry(560, 96);
    scaleUVs(groundGeometry, 90, 90);
    const ground = new Mesh(
      groundGeometry,
      new MeshStandardMaterial({ color: '#332330', map: asphalt, roughness: 0.88, metalness: 0.08 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.006;
    this.scene.add(ground);
    this.scene.add(this.roadGroup);

    const roadMaterial = new MeshStandardMaterial({ color: '#604254', map: asphalt, roughness: 0.53, metalness: 0.09 });
    const curbMaterial = new StageMaterial({ color: '#4a2939', gradientMap: this.gradientMap });
    const stripeMaterial = new MeshBasicMaterial({ color: '#a96568' });
    const edgeLineMaterial = new MeshBasicMaterial({ color: '#613444', transparent: true, opacity: 0.72 });
    const connections: [DistrictId, DistrictId][] = [
      ['hotel', 'downtown'], ['hotel', 'cannibal'], ['hotel', 'vee'], ['hotel', 'carmine'], ['carmine', 'border'], ['cannibal', 'border'], ['downtown', 'vee'], ['downtown', 'cannibal'],
    ];
    const stripeMatrices: Matrix4[] = [];
    for (const [fromId, toId] of connections) {
      const a = DISTRICTS[fromId].position;
      const b = DISTRICTS[toId].position;
      const start = new Vector3(a[0], 0, a[1]);
      const end = new Vector3(b[0], 0, b[1]);
      const delta = end.clone().sub(start);
      const length = delta.length();
      const midpoint = start.clone().add(end).multiplyScalar(0.5);
      const forward = delta.clone().normalize();
      const startTrim = fromId === 'hotel' ? 35 : 23.5;
      const endTrim = toId === 'hotel' ? 35 : 23.5;
      const curbLength = Math.max(0, length - startTrim - endTrim);
      const curbMidpoint = start.clone().addScaledVector(forward, startTrim + curbLength * 0.5);
      const yaw = Math.atan2(delta.x, delta.z);
      const roadGeometry = new PlaneGeometry(19, length);
      scaleUVs(roadGeometry, 1.8, length / 18);
      const road = new Mesh(roadGeometry, roadMaterial);
      road.rotation.set(-Math.PI / 2, 0, yaw);
      road.position.copy(midpoint).setY(0);
      this.roadGroup.add(road);
      for (const side of [-1, 1]) {
        const curb = new Mesh(new BoxGeometry(0.45, 0.2, curbLength), curbMaterial);
        curb.position.copy(curbMidpoint);
        curb.position.x += Math.cos(yaw) * side * 9.7;
        curb.position.z -= Math.sin(yaw) * side * 9.7;
        curb.position.y = -0.055;
        curb.rotation.y = yaw;
        this.roadGroup.add(curb);
        const edge = new Mesh(new BoxGeometry(0.075, 0.012, curbLength), edgeLineMaterial);
        edge.position.copy(curbMidpoint);
        edge.position.x += Math.cos(yaw) * side * 8.65;
        edge.position.z -= Math.sin(yaw) * side * 8.65;
        edge.position.y = 0.006;
        edge.rotation.y = yaw;
        this.roadGroup.add(edge);
      }
      for (let distance = startTrim + 6; distance < length - endTrim - 4; distance += 12) {
        const matrix = new Matrix4();
        const position = start.clone().addScaledVector(forward, distance).setY(0.005);
        matrix.compose(position, new Object3D().quaternion.setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(1, 1, 1));
        stripeMatrices.push(matrix);
      }
    }
    const stripes = new InstancedMesh(new BoxGeometry(0.18, 0.012, 4), stripeMaterial, stripeMatrices.length);
    stripeMatrices.forEach((matrix, index) => stripes.setMatrixAt(index, matrix));
    this.roadGroup.add(stripes);
  }

  private facadeTextures(baseColor: string, windowColor: string, seed: number): { map: CanvasTexture; emissive: CanvasTexture } {
    const diffuse = document.createElement('canvas');
    const emissive = document.createElement('canvas');
    diffuse.width = emissive.width = 256;
    diffuse.height = emissive.height = 384;
    const d = diffuse.getContext('2d')!;
    const e = emissive.getContext('2d')!;
    const base = new Color(baseColor);
    const gradient = d.createLinearGradient(0, 0, 0, 384);
    gradient.addColorStop(0, base.clone().lerp(new Color('#b7818e'), 0.13).getStyle());
    gradient.addColorStop(0.7, base.getStyle());
    gradient.addColorStop(1, base.clone().multiplyScalar(0.55).getStyle());
    d.fillStyle = gradient; d.fillRect(0, 0, 256, 384);
    e.fillStyle = '#000000'; e.fillRect(0, 0, 256, 384);
    const random = seededRandom(seed);
    // Masonry courses, deco pilasters and rain/grime streaks remain subtle at distance.
    d.strokeStyle = 'rgba(20,10,20,.15)'; d.lineWidth = 1;
    for (let y = 8; y < 384; y += 16) {
      d.beginPath(); d.moveTo(0, y); d.lineTo(256, y); d.stroke();
      for (let x = (y / 16) % 2 ? 16 : 0; x < 256; x += 32) { d.beginPath(); d.moveTo(x, y); d.lineTo(x, y + 16); d.stroke(); }
    }
    for (const x of [3, 61, 122, 183, 244]) {
      d.fillStyle = 'rgba(255,220,215,.055)'; d.fillRect(x, 0, 7, 384);
      d.fillStyle = 'rgba(15,8,18,.16)'; d.fillRect(x + 7, 0, 4, 384);
    }
    for (let i = 0; i < 16; i += 1) {
      const x = random() * 256; const length = 25 + random() * 100;
      const grime = d.createLinearGradient(0, 0, 0, length);
      grime.addColorStop(0, 'rgba(15,8,16,.18)'); grime.addColorStop(1, 'rgba(15,8,16,0)');
      d.fillStyle = grime; d.fillRect(x, random() * 300, 2 + random() * 5, length);
    }
    for (let row = 0; row < 6; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const x = 17 + column * 61;
        const y = 18 + row * 61;
        const lit = random() > 0.36;
        const paneColor = new Color(windowColor).offsetHSL((random() - 0.5) * 0.035, -random() * 0.12, (random() - 0.5) * 0.15);
        d.fillStyle = '#160f19'; d.fillRect(x - 4, y - 5, 44, 48);
        d.fillStyle = 'rgba(240,200,185,.2)'; d.fillRect(x - 6, y + 40, 48, 5);
        d.fillStyle = 'rgba(15,8,15,.35)'; d.fillRect(x - 5, y + 45, 46, 4);
        d.fillStyle = lit ? paneColor.getStyle() : '#1a1420';
        d.fillRect(x, y, 36, 38);
        if (lit) {
          const paneGlow = d.createLinearGradient(x, y, x + 36, y + 38);
          paneGlow.addColorStop(0, 'rgba(255,255,255,.28)'); paneGlow.addColorStop(0.45, 'rgba(255,255,255,0)'); paneGlow.addColorStop(1, 'rgba(70,15,35,.24)');
          d.fillStyle = paneGlow; d.fillRect(x, y, 36, 38);
          if (random() > 0.55) {
            d.fillStyle = 'rgba(65,20,40,.32)';
            d.beginPath(); d.moveTo(x, y); d.lineTo(x + 13, y); d.lineTo(x + 7, y + 38); d.lineTo(x, y + 38); d.fill();
            d.beginPath(); d.moveTo(x + 36, y); d.lineTo(x + 23, y); d.lineTo(x + 29, y + 38); d.lineTo(x + 36, y + 38); d.fill();
          }
          e.fillStyle = paneColor.getStyle(); e.fillRect(x, y, 36, 38);
          e.fillStyle = '#000000'; e.fillRect(x + 17, y, 3, 38); e.fillRect(x, y + 18, 36, 3);
        } else if (random() > 0.72) {
          d.strokeStyle = 'rgba(180,140,165,.25)'; d.lineWidth = 1.5;
          d.beginPath(); d.moveTo(x + 4, y + 2); d.lineTo(x + 20, y + 19); d.lineTo(x + 12, y + 36); d.moveTo(x + 20, y + 19); d.lineTo(x + 34, y + 8); d.stroke();
        }
        d.fillStyle = '#211520'; d.fillRect(x + 17, y, 3, 38); d.fillRect(x, y + 18, 36, 3);
        d.fillStyle = 'rgba(255,255,255,.15)'; d.fillRect(x + 3, y + 3, 2, 13);
      }
    }
    d.fillStyle = 'rgba(235,195,180,.12)';
    for (let y = 0; y < 384; y += 61) { d.fillRect(0, y, 256, 3); d.fillStyle = 'rgba(15,8,15,.28)'; d.fillRect(0, y + 3, 256, 4); d.fillStyle = 'rgba(235,195,180,.12)'; }
    const map = new CanvasTexture(diffuse);
    const emissiveMap = new CanvasTexture(emissive);
    map.colorSpace = SRGBColorSpace;
    emissiveMap.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = emissiveMap.wrapS = emissiveMap.wrapT = 1000;
    map.anisotropy = emissiveMap.anisotropy = 4;
    return { map, emissive: emissiveMap };
  }

  private neonTexture(text: string, color: string, subtitle?: string): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#130b17';
    context.fillRect(0, 0, 512, 192);
    context.shadowColor = color;
    context.shadowBlur = 22;
    context.strokeStyle = color;
    context.lineWidth = 7;
    context.strokeRect(10, 10, 492, 172);
    context.fillStyle = color;
    context.font = '900 76px Impact, Arial Narrow, sans-serif';
    context.textAlign = 'center';
    context.fillText(text, 256, subtitle ? 101 : 119, 465);
    if (subtitle) {
      context.shadowBlur = 8;
      context.fillStyle = '#f5dfc2';
      context.font = '700 25px Arial, sans-serif';
      context.fillText(subtitle, 256, 148, 440);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    return texture;
  }

  private addNeon(parent: Group, text: string, color: string, position: Vector3, yaw: number, width = 7, subtitle?: string): void {
    const material = new MeshBasicMaterial({ map: this.neonTexture(text, color, subtitle), color: new Color('#ffffff').multiplyScalar(1.45) });
    material.toneMapped = false;
    const sign = new Mesh(new PlaneGeometry(width, width * 0.375), material);
    sign.position.copy(position);
    sign.rotation.y = yaw;
    parent.add(sign);
    const outward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    addWetReflection(parent, position.clone().addScaledVector(outward, 2.2), color, width * 0.8, width * 1.4, 0.2, yaw);
  }

  private registerCollider(x: number, z: number, width: number, depth: number): void {
    const collider = { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
    const minCellX = Math.floor(collider.minX / CELL_SIZE);
    const maxCellX = Math.floor(collider.maxX / CELL_SIZE);
    const minCellZ = Math.floor(collider.minZ / CELL_SIZE);
    const maxCellZ = Math.floor(collider.maxZ / CELL_SIZE);
    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cz = minCellZ; cz <= maxCellZ; cz += 1) {
        const key = `${cx},${cz}`;
        const list = this.colliders.get(key) ?? [];
        list.push(collider);
        this.colliders.set(key, list);
      }
    }
  }

  private createHotelDistrict(district: DistrictDefinition): void {
    const group = new Group();
    const details = new Group();
    group.add(details);
    this.scene.add(group);
    this.chunks.push({ district, group, detailGroup: details, center: new Vector3(), visible: true });

    const plaza = new Mesh(new CylinderGeometry(35, 35, 0.16, 48), new MeshStandardMaterial({ color: '#402332', roughness: 0.72 }));
    plaza.position.y = -0.08; // Walkable top is Y=0, matching player/physics soles.
    group.add(plaza);
    const carpet = new Mesh(new PlaneGeometry(5.4, 26), new MeshStandardMaterial({ color: '#8d2039', roughness: 0.88 }));
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.002, 2);
    group.add(carpet);
    for (const side of [-1, 1]) {
      const trim = new Mesh(new BoxGeometry(0.09, 0.006, 26), new MeshBasicMaterial({ color: '#d6a95e' }));
      trim.position.set(side * 2.66, 0.004, 2);
      group.add(trim);
    }

    const red = new StageMaterial({ color: '#73243a', gradientMap: this.gradientMap });
    const darkRed = new StageMaterial({ color: '#3b1829', gradientMap: this.gradientMap });
    const gold = new MeshStandardMaterial({ color: '#c79552', metalness: 0.6, roughness: 0.32 });
    const doorGlass = hotelDoorMaterial();
    const archedWindow = hotelWindowMaterial();
    const addBlock = (w: number, h: number, d: number, x: number, y: number, z: number, material: StageMaterial | MeshStandardMaterial = red) => {
      const block = new Mesh(new BoxGeometry(w, h, d), material);
      block.position.set(x, y, z);
      group.add(block);
      return block;
    };
    addBlock(27, 13, 11, 0, 6.5, -17);
    addBlock(10, 25, 10, 0, 12.5, -21, darkRed);
    addBlock(6.5, 17, 9, -12, 8.5, -19, darkRed);
    addBlock(6.5, 17, 9, 12, 8.5, -19, darkRed);
    addBlock(29, 0.6, 12, 0, 13.1, -17, gold);
    addBlock(11, 0.5, 11, 0, 25.1, -21, gold);
    const roof = new Mesh(new ConeGeometry(8.2, 7, 4), darkRed);
    roof.position.set(0, 28.7, -21);
    roof.rotation.y = Math.PI / 4;
    group.add(roof);
    this.registerCollider(0, -18, 29, 15);

    for (let floor = 0; floor < 4; floor += 1) {
      for (let column = -5; column <= 5; column += 1) {
        if (floor === 0 && Math.abs(column) < 2) continue;
        const windowMesh = new Mesh(new PlaneGeometry(1.02, 1.55), archedWindow);
        windowMesh.position.set(column * 2.15, 3 + floor * 2.65, -11.48);
        group.add(windowMesh);
        const lintel = new Mesh(new BoxGeometry(1.2, 0.13, 0.2), gold);
        lintel.position.set(column * 2.15, 3.8 + floor * 2.65, -11.38);
        details.add(lintel);
      }
    }
    for (const x of [-8.4, -4.5, 4.5, 8.4]) {
      const column = new Mesh(new CylinderGeometry(0.35, 0.43, 8, 10), gold);
      column.position.set(x, 4, -10.8);
      group.add(column);
    }
    addBlock(4.2, 5.3, 0.2, 0, 2.65, -11.48, darkRed);
    for (const side of [-1, 1]) {
      const door = new Mesh(new BoxGeometry(1.85, 4.8, 0.18), darkRed);
      door.position.set(side * 0.98, 2.45, -11.25);
      group.add(door);
      const paneFrame = new Mesh(new BoxGeometry(1.37, 3.62, 0.05), gold);
      paneFrame.position.set(side * 0.98, 2.65, -11.18);
      group.add(paneFrame);
      const pane = new Mesh(new PlaneGeometry(1.25, 3.5), doorGlass);
      pane.position.set(side * 0.98, 2.65, -11.14);
      group.add(pane);
      const handle = new Mesh(new CylinderGeometry(0.035, 0.035, 0.42, 8), gold);
      handle.position.set(side * 0.22, 2.05, -11.06);
      group.add(handle);
    }
    this.addNeon(details, 'HAZBIN HOTEL', '#ffb95f', new Vector3(0, 15.2, -15.85), 0, 11, 'REDEMPTION IS A WORK IN PROGRESS');

    const sign = new Group();
    sign.position.set(0, 30.3, -18);
    sign.scale.setScalar(0.92);
    details.add(sign);
    const signGlow = new MeshBasicMaterial({ color: new Color('#ff3d58').multiplyScalar(1.8), side: DoubleSide });
    signGlow.toneMapped = false;
    sign.add(new Mesh(new TorusGeometry(3.25, 0.12, 8, 48), signGlow));
    const starPoints: Vector3[] = [];
    for (let i = 0; i < 5; i += 1) {
      const angle = Math.PI / 2 + i * Math.PI * 0.8;
      starPoints.push(new Vector3(Math.cos(angle) * 2.85, Math.sin(angle) * 2.85, 0));
    }
    for (let i = 0; i < 5; i += 1) {
      const a = starPoints[i];
      const b = starPoints[(i + 1) % 5];
      const delta = b.clone().sub(a);
      const bar = new Mesh(new CylinderGeometry(0.085, 0.085, delta.length(), 6), signGlow);
      bar.position.copy(a).add(b).multiplyScalar(0.5);
      bar.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
      sign.add(bar);
    }

    // Side silhouettes frame the safe hub without cluttering the playable plaza.
    const random = seededRandom(91);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i += 1) {
        const w = 11 + random() * 5;
        const h = 16 + random() * 24;
        const x = side * (31 + i * 17);
        const z = -22 - (i % 2) * 15;
        const textures = this.facadeTextures('#35202e', '#ef9a61', i + (side > 0 ? 40 : 10));
        const material = new StageMaterial({ map: textures.map, emissiveMap: textures.emissive, emissive: '#ffffff', emissiveIntensity: 1.1, gradientMap: this.gradientMap });
        const building = new Mesh(new BoxGeometry(w, h, 13), material);
        building.position.set(x, h / 2, z);
        group.add(building);
        this.registerCollider(x, z, w, 13);
      }
    }
    this.addStreetLamps(details, new Vector3(), '#ffbf71', 30);
    dressHotel(group, details, this.gradientMap);
  }

  private createCityDistrict(district: DistrictDefinition): void {
    const group = new Group();
    const details = new Group();
    group.add(details);
    const center = new Vector3(district.position[0], 0, district.position[1]);
    group.position.copy(center);
    this.scene.add(group);
    this.chunks.push({ district, group, detailGroup: details, center, visible: false });
    const random = seededRandom(300 + district.level * 971);
    const plaza = new Mesh(new CylinderGeometry(22, 22, 0.14, 40), new MeshStandardMaterial({ color: '#35202d', roughness: 0.78 }));
    plaza.position.y = -0.07; // Height 0.14: top at gameplay ground Y=0.
    group.add(plaza);

    const basePalette: Record<DistrictId, string> = {
      hotel: '#472033', downtown: '#3d2333', cannibal: '#8d6a69', vee: '#173342', carmine: '#3e363c', border: '#35303d',
    };
    const facade = this.facadeTextures(basePalette[district.id], district.color, district.level * 43);
    const buildingMaterial = new StageMaterial({
      map: facade.map,
      emissiveMap: facade.emissive,
      emissive: '#ffffff',
      emissiveIntensity: district.id === 'cannibal' ? 0.8 : district.id === 'vee' ? 1.12 : 1.22,
      gradientMap: this.gradientMap,
    });
    const roofMaterial = new StageMaterial({ color: district.id === 'cannibal' ? '#4a2934' : '#241925', gradientMap: this.gradientMap });
    const sidewalkMaterial = new StageMaterial({ color: district.id === 'cannibal' ? '#9a7f76' : '#49313e', gradientMap: this.gradientMap });
    const sidewalkMatrices: Matrix4[] = [];
    const corniceMatrices: Matrix4[] = [];
    const pilasterMatrices: Matrix4[] = [];
    const roofUnitMatrices: Matrix4[] = [];
    const tankMatrices: Matrix4[] = [];
    const neonTrimMatrices: Matrix4[] = [];
    const neonTrimColors: Color[] = [];
    const addBatchMatrix = (list: Matrix4[], x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => {
      const transform = new Object3D(); transform.position.set(x, y, z); transform.scale.set(sx, sy, sz); transform.rotation.y = yaw; transform.updateMatrix(); list.push(transform.matrix.clone());
    };
    const signWords: Record<DistrictId, string[]> = {
      hotel: ['HOTEL'], downtown: ['666 NEWS', 'CLUB 666', 'HOTEL?', 'SOUL LOANS', 'LATE NITE'],
      cannibal: ['ROSIE’S', 'TEA ROOM', 'BUTCHER', 'EMPORIUM'], vee: ['VOXTEK', 'VELVET', 'V DESIGN', 'WATCH US'],
      carmine: ['CARMINE', 'STEEL', 'ARMORY', 'NO REFUNDS'], border: ['TURN BACK', 'EXODUS', 'HEAVEN ↑'],
    };
    let buildingIndex = 0;
    for (let ix = -3; ix <= 3; ix += 1) {
      for (let iz = -3; iz <= 3; iz += 1) {
        if (ix === 0 || iz === 0) continue;
        if (district.id === 'border' && random() < 0.28) continue;
        const width = 13 + random() * 5;
        const depth = 13 + random() * 5;
        let height = 16 + random() * 28;
        if (district.id === 'downtown') height += random() * 18;
        if (district.id === 'vee') height += 12 + random() * 18;
        if (district.id === 'cannibal') height = 8 + random() * 8;
        if (district.id === 'carmine') height = 11 + random() * 13;
        if (district.id === 'border') height = 7 + random() * 18;
        height = Math.round(height / 2) * 2;
        const x = ix * 27 + (random() - 0.5) * 2;
        const z = iz * 27 + (random() - 0.5) * 2;
        const geometry = new BoxGeometry(width, height, depth);
        scaledBoxUVs(geometry, width, height, depth);
        const building = new Mesh(geometry, buildingMaterial);
        building.position.set(x, height / 2 + 0.15, z);
        if (district.id === 'border') building.rotation.z = (random() - 0.5) * 0.09;
        group.add(building);
        this.registerCollider(center.x + x, center.z + z, width, depth);
        addBatchMatrix(corniceMatrices, x, height + 0.2, z, width + 0.6, 0.38, depth + 0.6);
        for (let bandY = 6.4; bandY < height - 2; bandY += 7.8) addBatchMatrix(corniceMatrices, x, bandY, z, width + 0.18, 0.16, depth + 0.18);
        for (const cornerX of [-1, 1]) for (const cornerZ of [-1, 1]) {
          addBatchMatrix(pilasterMatrices, x + cornerX * (width / 2 + 0.04), height * 0.5, z + cornerZ * (depth / 2 + 0.04), 0.34, height, 0.34);
        }
        if (random() > 0.5) addBatchMatrix(roofUnitMatrices, x + width * 0.18, height + 2.4, z - depth * 0.12, 2.4, 1.3, 1.8);
        if ((district.id === 'downtown' || district.id === 'cannibal') && random() > 0.68) addBatchMatrix(tankMatrices, x - width * 0.18, height + 4.1, z, 1.35, 2.3, 1.35);
        if ((Math.abs(ix) === 1 || Math.abs(iz) === 1) && district.id !== 'border') {
          const nx = Math.abs(ix) === 1 ? x - Math.sign(ix) * (width / 2 + 0.14) : x + width * 0.3;
          const nz = Math.abs(ix) === 1 ? z + depth * 0.3 : z - Math.sign(iz) * (depth / 2 + 0.14);
          addBatchMatrix(neonTrimMatrices, nx, height * 0.52, nz, 0.14, height * 0.55, 0.14);
          neonTrimColors.push(new Color(buildingIndex % 3 ? district.color : district.secondary));
        }

        const dummy = new Object3D();
        dummy.position.set(x, 0.02, z);
        dummy.scale.set(width + 2.4, 0.24, depth + 2.4);
        dummy.updateMatrix();
        sidewalkMatrices.push(dummy.matrix.clone());

        if (district.id === 'cannibal') {
          const roof = new Mesh(new ConeGeometry(Math.max(width, depth) * 0.74, 4.5, 4), roofMaterial);
          roof.position.set(x, height + 2.3, z);
          roof.rotation.y = Math.PI / 4;
          group.add(roof);
        } else {
          const roof = new Mesh(new BoxGeometry(width * 0.72, 2.5 + random() * 3, depth * 0.72), roofMaterial);
          roof.position.set(x, height + 1.4, z);
          details.add(roof);
          if ((district.id === 'downtown' || district.id === 'vee') && random() > 0.45) {
            const crown = new Mesh(new ConeGeometry(width * 0.26, 5 + random() * 5, 4), roofMaterial);
            crown.position.set(x, height + 5.5, z);
            crown.rotation.y = Math.PI / 4;
            details.add(crown);
          }
        }
        if (district.id === 'carmine' && buildingIndex % 2 === 0) {
          const stack = new Mesh(new CylinderGeometry(0.9, 1.3, 11 + random() * 8, 10), roofMaterial);
          stack.position.set(x + width * 0.25, height + 6, z);
          details.add(stack);
          const rim = new Mesh(new TorusGeometry(0.95, 0.12, 6, 16), new MeshBasicMaterial({ color: '#f08b4b' }));
          rim.position.set(stack.position.x, stack.position.y + 6, z);
          rim.rotation.x = Math.PI / 2;
          details.add(rim);
        }
        if ((Math.abs(ix) === 1 || Math.abs(iz) === 1) && buildingIndex % 2 === 0) {
          const words = signWords[district.id];
          const word = words[buildingIndex % words.length];
          const useXFace = Math.abs(ix) === 1;
          const yaw = useXFace ? (ix > 0 ? -Math.PI / 2 : Math.PI / 2) : (iz > 0 ? Math.PI : 0);
          const position = useXFace
            ? new Vector3(x - Math.sign(ix) * (width / 2 + 0.06), Math.min(height - 3, 7 + random() * 9), z)
            : new Vector3(x, Math.min(height - 3, 7 + random() * 9), z - Math.sign(iz) * (depth / 2 + 0.06));
          this.addNeon(details, word, buildingIndex % 3 === 0 ? district.secondary : district.color, position, yaw, 5.5 + random() * 2.5);
          if (buildingIndex % 4 === 0) this.addGodRay(details, position.clone().add(new Vector3(0, -3, 0)), district.color, yaw);
        }
        buildingIndex += 1;
      }
    }
    const sidewalks = new InstancedMesh(new BoxGeometry(1, 1, 1), sidewalkMaterial, sidewalkMatrices.length);
    sidewalkMatrices.forEach((matrix, index) => sidewalks.setMatrixAt(index, matrix));
    group.add(sidewalks);
    const trimMaterial = new StageMaterial({ color: district.id === 'cannibal' ? '#b39787' : new Color(basePalette[district.id]).lerp(new Color('#a76d7e'), 0.22), gradientMap: this.gradientMap });
    const addBatch = (geometry: BoxGeometry | CylinderGeometry, material: StageMaterial | MeshStandardMaterial | MeshBasicMaterial, matrices: Matrix4[]) => {
      if (!matrices.length) return;
      const batch = new InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => batch.setMatrixAt(index, matrix));
      details.add(batch);
    };
    addBatch(new BoxGeometry(1, 1, 1), trimMaterial, corniceMatrices);
    addBatch(new BoxGeometry(1, 1, 1), trimMaterial, pilasterMatrices);
    addBatch(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#302731', metalness: 0.5, roughness: 0.5 }), roofUnitMatrices);
    addBatch(new CylinderGeometry(1, 1, 1, 12), roofMaterial, tankMatrices);
    if (neonTrimMatrices.length) {
      const neonMaterial = new MeshBasicMaterial({ color: new Color('#ffffff').multiplyScalar(1.45) }); neonMaterial.toneMapped = false;
      const neonBatch = new InstancedMesh(new BoxGeometry(1, 1, 1), neonMaterial, neonTrimMatrices.length);
      neonTrimMatrices.forEach((matrix, index) => { neonBatch.setMatrixAt(index, matrix); neonBatch.setColorAt(index, neonTrimColors[index]); });
      details.add(neonBatch);
    }

    if (district.id === 'vee') this.createVeeLandmark(group, roofMaterial);
    if (district.id === 'border') this.createHeavenRift(details);
    this.addStreetLamps(details, new Vector3(), district.color, 27);
    this.dressing.push(dressDistrict(group, details, district, this.gradientMap, random));
  }

  private createVeeLandmark(parent: Group, material: StageMaterial): void {
    const tower = new Group();
    tower.position.set(-40, 0, -40);
    parent.add(tower);
    const core = new Mesh(new BoxGeometry(15, 78, 15), material);
    core.position.y = 39;
    tower.add(core);
    this.registerCollider(DISTRICTS.vee.position[0] - 40, DISTRICTS.vee.position[1] - 40, 15, 15);
    const vMaterial = new MeshBasicMaterial({ color: new Color('#38e8ff').multiplyScalar(1.8) });
    vMaterial.toneMapped = false;
    for (const side of [-1, 1]) {
      const bar = new Mesh(new BoxGeometry(1.3, 18, 0.3), vMaterial);
      bar.position.set(side * 3.7, 62, 7.65);
      bar.rotation.z = side * -0.38;
      tower.add(bar);
    }
    this.addNeon(tower, 'V', '#45ecff', new Vector3(0, 42, 7.6), 0, 10, 'VOXTEK ENTERPRISES');
  }

  private createHeavenRift(parent: Group): void {
    const material = createVolumetricMaterial('#fff1c9', 0.09);
    this.volumetricMaterials.add(material);
    for (let i = 0; i < 5; i += 1) {
      const beam = new Mesh(new ConeGeometry(8 + i * 2, 110, 20, 1, true), material);
      beam.position.set(-35 + i * 20, 55, -40 - i * 8);
      beam.rotation.z = Math.PI;
      parent.add(beam);
    }
    const ringMaterial = new MeshBasicMaterial({ color: new Color('#fff4d5').multiplyScalar(1.8), side: DoubleSide });
    ringMaterial.toneMapped = false;
    const halo = new Mesh(new TorusGeometry(18, 0.35, 8, 64), ringMaterial);
    halo.position.set(0, 58, -75);
    parent.add(halo);
  }

  private addGodRay(parent: Group, position: Vector3, color: string, yaw: number): void {
    const material = createVolumetricMaterial(color, 0.052);
    this.volumetricMaterials.add(material);
    const cone = new Mesh(new ConeGeometry(3.5, 18, 20, 1, true), material);
    cone.position.copy(position).add(new Vector3(Math.sin(yaw) * 4, -5, Math.cos(yaw) * 4));
    cone.rotation.z = Math.sin(yaw) * 0.3;
    cone.rotation.x = Math.cos(yaw) * 0.3;
    parent.add(cone);
  }

  private addStreetLamps(parent: Group, center: Vector3, color: string, spacing: number): void {
    const poleMaterial = new StageMaterial({ color: '#241923', gradientMap: this.gradientMap });
    const bulbMaterial = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.8) });
    bulbMaterial.toneMapped = false;
    const positions: Vector3[] = [];
    for (let offset = -spacing * 3; offset <= spacing * 3; offset += spacing) {
      if (Math.abs(offset) < 15) continue;
      positions.push(new Vector3(center.x + 11, 0, center.z + offset), new Vector3(center.x - 11, 0, center.z + offset));
      positions.push(new Vector3(center.x + offset, 0, center.z + 11), new Vector3(center.x + offset, 0, center.z - 11));
    }
    const poles = new InstancedMesh(new CylinderGeometry(0.08, 0.12, 4.8, 7), poleMaterial, positions.length);
    const bulbs = new InstancedMesh(new SphereGeometry(0.22, 8, 6), bulbMaterial, positions.length);
    const dummy = new Object3D();
    positions.forEach((position, index) => {
      dummy.position.copy(position).setY(2.4);
      dummy.updateMatrix();
      poles.setMatrixAt(index, dummy.matrix);
      dummy.position.y = 4.85;
      dummy.updateMatrix();
      bulbs.setMatrixAt(index, dummy.matrix);
    });
    const caps = new InstancedMesh(new ConeGeometry(0.34, 0.28, 6), poleMaterial, positions.length);
    const cages = new InstancedMesh(new TorusGeometry(0.25, 0.025, 5, 12), poleMaterial, positions.length * 2);
    positions.forEach((position, index) => {
      dummy.position.copy(position).setY(5.18); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); caps.setMatrixAt(index, dummy.matrix);
      for (let ring = 0; ring < 2; ring += 1) {
        dummy.position.copy(position).setY(4.63 + ring * 0.43); dummy.rotation.set(Math.PI / 2, 0, 0); dummy.updateMatrix(); cages.setMatrixAt(index * 2 + ring, dummy.matrix);
      }
    });
    parent.add(poles, bulbs, caps, cages);
    addLampLightPools(parent, positions, color);
  }

  private createObjectiveMarker(): void {
    const material = new MeshBasicMaterial({ color: new Color('#ffd77e').multiplyScalar(1.8), transparent: true, opacity: 0.95, depthTest: false });
    material.toneMapped = false;
    const diamond = new Mesh(new OctahedronGeometry(0.5, 0), material);
    diamond.scale.y = 1.4;
    this.objectiveMarker.add(diamond);
    const ring = new Mesh(new RingGeometry(0.75, 0.8, 32), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.7;
    this.objectiveMarker.add(ring);
    this.objectiveMarker.renderOrder = 20;
    this.objectiveMarker.visible = false;
    this.scene.add(this.objectiveMarker);
  }

  private createHotelActors(): void {
    const vaggie = createCharacterRig(CHARACTERS.vaggie);
    vaggie.root.position.set(4.8, 0, 3.5);
    vaggie.root.rotation.y = -0.45;
    this.scene.add(vaggie.root);
    this.hotelActors.push({ id: 'vaggie', rig: vaggie, position: vaggie.root.position, label: 'Talk to Vaggie' });

    const husk = createCharacterRig(CHARACTERS.husk);
    husk.root.position.set(-5.4, 0, 3.2);
    husk.root.rotation.y = 0.5;
    this.scene.add(husk.root);
    this.hotelActors.push({ id: 'husk', rig: husk, position: husk.root.position, label: 'Talk to Husk' });

    const board = new Group();
    board.position.set(-4.2, 0, 7.4);
    const wood = new StageMaterial({ color: '#3b1f2d', gradientMap: this.gradientMap });
    const post = new Mesh(new BoxGeometry(0.18, 2.2, 0.18), wood);
    post.position.y = 1.1;
    board.add(post);
    this.addNeon(board, 'CONTRACTS', '#ffd078', new Vector3(0, 2.1, 0), 0, 2.2, 'NO REFUNDS');
    this.scene.add(board);
    this.contractBoard = board;
    this.hotelActors.push({ id: 'board', position: board.position, label: 'Browse soul contracts' });
  }

  setMenuMode(menu: boolean, isolatePreview = false): void {
    this.menuMode = menu;
    this.previewIsolated = menu && isolatePreview;
    this.roadGroup.visible = !this.previewIsolated;
    if (this.contractBoard) this.contractBoard.visible = !this.previewIsolated;
    this.fogDensityTarget = menu ? 0.0058 : this.districtFogDensity(this.activeDistrict);
    this.menuSkyline.visible = menu && !this.previewIsolated;
    this.moon.position.set(80, menu ? 140 : 88, -350);
    this.moon.lookAt(0, 30, 0);
    for (const chunk of this.chunks) {
      const hiddenForPreview = this.previewIsolated && chunk.district.id === 'hotel';
      chunk.group.visible = !hiddenForPreview && chunk.visible;
      chunk.detailGroup.visible = !hiddenForPreview && chunk.detailGroup.visible;
    }
    if (this.previewIsolated) this.towers.forEach((tower) => { tower.group.visible = false; });
    for (const actor of this.hotelActors) {
      if (actor.rig) actor.rig.root.visible = !menu;
    }
  }

  setActiveCharacter(id: CharacterId): void {
    for (const actor of this.hotelActors) {
      if (actor.rig) actor.rig.root.visible = !this.menuMode && actor.id !== id;
    }
  }

  setClaimed(claimed: DistrictId[]): void {
    this.towers.forEach((tower, id) => tower.setClaimed(claimed.includes(id)));
  }

  setObjective(position: Vector3 | null): void {
    this.objectiveMarker.visible = Boolean(position) && !this.menuMode;
    if (position) {
      this.objectiveMarker.position.copy(position);
      this.objectiveBaseY = position.y;
    }
  }

  nearestHotelActor(position: Vector3, activeCharacter: CharacterId): HotelActor | null {
    if (this.activeDistrict !== 'hotel') return null;
    let nearest: HotelActor | null = null;
    let best = 3.2 * 3.2;
    for (const actor of this.hotelActors) {
      if (actor.id === activeCharacter) continue;
      const distance = actor.position.distanceToSquared(position);
      if (distance < best) {
        best = distance;
        nearest = actor;
      }
    }
    return nearest;
  }

  updateStreaming(playerPosition: Vector3, force = false): DistrictDefinition {
    let closest = DISTRICT_LIST[0];
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const district of DISTRICT_LIST) {
      const dx = playerPosition.x - district.position[0];
      const dz = playerPosition.z - district.position[1];
      const distance = dx * dx + dz * dz;
      if (distance < closestDistance) {
        closestDistance = distance;
        closest = district;
      }
    }
    this.activeDistrict = closest.id;
    this.fogTarget.set(closest.id === 'border' ? '#302b3c' : closest.id === 'vee' ? '#131d2d' : closest.id === 'cannibal' ? '#351923' : '#270916');
    if (!this.menuMode) this.fogDensityTarget = this.districtFogDensity(closest.id);
    for (const chunk of this.chunks) {
      const distance = chunk.center.distanceTo(playerPosition);
      const visible = !(this.previewIsolated && chunk.district.id === 'hotel') && (distance < 285 || chunk.district.id === closest.id);
      if (force || visible !== chunk.visible) {
        chunk.group.visible = visible;
        chunk.visible = visible;
      }
      chunk.detailGroup.visible = !(this.previewIsolated && chunk.district.id === 'hotel') && distance < 155;
    }
    this.towers.forEach((tower) => {
      const dx = tower.position.x - playerPosition.x;
      const dz = tower.position.z - playerPosition.z;
      tower.group.visible = !this.previewIsolated && dx * dx + dz * dz < 310 * 310;
    });
    return closest;
  }

  private districtFogDensity(id: DistrictId): number {
    return id === 'vee' ? 0.0058 : id === 'cannibal' ? 0.0053 : id === 'border' ? 0.0042 : 0.0048;
  }

  update(time: number, dt: number, cameraPosition: Vector3): void {
    this.sky.position.copy(cameraPosition);
    (this.sky.material as ShaderMaterial).uniforms.uTime.value = time;
    (this.moon.material as ShaderMaterial).uniforms.uTime.value = time;
    (this.ash.material as ShaderMaterial).uniforms.uTime.value = time;
    this.dressing.forEach((handle) => handle.update(time));
    this.towers.forEach((tower) => { if (tower.group.visible) tower.update(time); });
    this.objectiveMarker.rotation.y = time * 1.7;
    this.objectiveMarker.position.y = this.objectiveBaseY + Math.sin(time * 3) * 0.28;
    for (const actor of this.hotelActors) {
      if (!actor.rig?.root.visible) continue;
      actor.rig.animate(time, dt, { move: 0, grounded: true, action: 'idle', progress: 0, comboStep: 0, demon: false, traversal: false, squash: 0 });
    }
    if (sceneFog(this.scene)) {
      this.scene.fog.color.lerp(this.fogTarget, 1 - Math.exp(-dt * 1.2));
      this.scene.fog.density += (this.fogDensityTarget - this.scene.fog.density) * (1 - Math.exp(-dt * 1.5));
      if (this.scene.background instanceof Color) this.scene.background.lerp(this.fogTarget, 1 - Math.exp(-dt * 0.25));
    }
  }

  resolveCollision(position: Vector3, radius: number): void {
    position.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, position.x));
    position.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, position.z));
    const cx = Math.floor(position.x / CELL_SIZE);
    const cz = Math.floor(position.z / CELL_SIZE);
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      for (let z = cz - 1; z <= cz + 1; z += 1) {
        const list = this.colliders.get(`${x},${z}`);
        if (!list) continue;
        for (const box of list) {
          const nearestX = Math.max(box.minX, Math.min(position.x, box.maxX));
          const nearestZ = Math.max(box.minZ, Math.min(position.z, box.maxZ));
          const dx = position.x - nearestX;
          const dz = position.z - nearestZ;
          const distanceSq = dx * dx + dz * dz;
          if (distanceSq >= radius * radius) continue;
          if (distanceSq > 0.00001) {
            const distance = Math.sqrt(distanceSq);
            const push = radius - distance;
            position.x += (dx / distance) * push;
            position.z += (dz / distance) * push;
          } else {
            const left = Math.abs(position.x - box.minX);
            const right = Math.abs(box.maxX - position.x);
            const top = Math.abs(position.z - box.minZ);
            const bottom = Math.abs(box.maxZ - position.z);
            const minimum = Math.min(left, right, top, bottom);
            if (minimum === left) position.x = box.minX - radius;
            else if (minimum === right) position.x = box.maxX + radius;
            else if (minimum === top) position.z = box.minZ - radius;
            else position.z = box.maxZ + radius;
          }
        }
      }
    }
  }
}

function sceneFog(scene: Scene): scene is Scene & { fog: FogExp2 } {
  return scene.fog instanceof FogExp2;
}

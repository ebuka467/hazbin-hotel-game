import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  RingGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import type { DistrictDefinition } from '../types';
import { StageMaterial } from '../rendering/StageMaterial';

export class SignalTower {
  readonly group = new Group();
  readonly position: Vector3;
  readonly maxHealth: number;
  health: number;
  shielded: boolean;
  destroyed = false;
  lieutenantSpawned = false;
  readyToClaim = false;
  claimed = false;
  private readonly shield: Mesh;
  private readonly core: Mesh;
  private readonly rings: Group;
  private readonly beam: Mesh;
  private readonly glowMaterial: MeshBasicMaterial;

  constructor(readonly district: DistrictDefinition) {
    this.position = new Vector3(district.position[0], 0, district.position[1]);
    this.maxHealth = 130 + district.level * 35;
    this.health = this.maxHealth;
    this.shielded = !district.event && !district.safe;
    this.group.position.copy(this.position);
    this.group.name = `tower-${district.id}`;

    const dark = new StageMaterial({ color: district.event ? '#4e5364' : '#231724' });
    const trim = new StageMaterial({ color: district.event ? '#c7c4b8' : '#594050' });
    this.glowMaterial = new MeshBasicMaterial({ color: new Color(district.color).multiplyScalar(1.65) });
    this.glowMaterial.toneMapped = false;

    const base = new Mesh(new CylinderGeometry(3.4, 3.8, 0.65, 12), dark);
    base.position.y = 0.32;
    this.group.add(base);
    const step = new Mesh(new CylinderGeometry(2.5, 3, 0.45, 12), trim);
    step.position.y = 0.85;
    this.group.add(step);
    const baseRune = new Mesh(new RingGeometry(3.15, 3.42, 48), this.glowMaterial);
    baseRune.rotation.x = -Math.PI / 2; baseRune.position.y = 0.67; this.group.add(baseRune);
    const pylons = new InstancedMesh(new BoxGeometry(0.22, 0.9, 0.22), trim, 6);
    const pylonLights = new InstancedMesh(new SphereGeometry(0.1, 8, 6), this.glowMaterial, 6);
    const transform = new Object3D();
    for (let i = 0; i < 6; i += 1) {
      const angle = i / 6 * Math.PI * 2;
      transform.position.set(Math.cos(angle) * 3.15, 1.05, Math.sin(angle) * 3.15); transform.rotation.set(0, -angle, 0); transform.updateMatrix(); pylons.setMatrixAt(i, transform.matrix);
      transform.position.y = 1.55; transform.updateMatrix(); pylonLights.setMatrixAt(i, transform.matrix);
    }
    this.group.add(pylons, pylonLights);
    const mast = new Mesh(new CylinderGeometry(0.58, 1.15, district.event ? 6.5 : 8.5, 8), dark);
    mast.position.y = district.event ? 3.9 : 4.9;
    this.group.add(mast);
    for (let i = 0; i < 3; i += 1) {
      const strut = new Mesh(new BoxGeometry(0.2, 5.8, 0.2), trim);
      const angle = (i / 3) * Math.PI * 2;
      strut.position.set(Math.cos(angle) * 0.9, 3.7, Math.sin(angle) * 0.9);
      strut.rotation.z = Math.cos(angle) * -0.12;
      this.group.add(strut);
    }
    this.core = new Mesh(new OctahedronGeometry(district.event ? 0.85 : 1.05, 0), this.glowMaterial);
    this.core.position.y = district.event ? 7.5 : 8.3;
    this.group.add(this.core);

    if (!district.event) {
      const texture = this.makeScreenTexture(district);
      const screenMat = new MeshBasicMaterial({ map: texture, color: new Color('#ffffff').multiplyScalar(1.3) });
      screenMat.toneMapped = false;
      for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const frame = new Mesh(new BoxGeometry(3.8, 2.15, 0.18), dark);
        frame.position.set(Math.sin(angle) * 1.1, 5.8, Math.cos(angle) * 1.1);
        frame.rotation.y = angle;
        this.group.add(frame);
        const screen = new Mesh(new PlaneGeometry(3.5, 1.85), screenMat);
        screen.position.set(Math.sin(angle) * 1.21, 5.8, Math.cos(angle) * 1.21);
        screen.rotation.y = angle;
        this.group.add(screen);
      }
    }

    this.rings = new Group();
    this.rings.position.y = district.event ? 7.5 : 8.3;
    this.group.add(this.rings);
    for (let i = 0; i < 3; i += 1) {
      const ring = new Mesh(new TorusGeometry(1.55 + i * 0.38, 0.045, 6, 40), this.glowMaterial);
      ring.rotation.set(i * 0.7, i * 0.9, i * 0.4);
      this.rings.add(ring);
    }

    const shieldMaterial = new ShaderMaterial({
      transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color(district.color).multiplyScalar(1.35) }, uTime: { value: 0 }, uPulse: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec3 vLocal; varying vec3 vWorld; varying vec3 vNormalW;
        void main() {
          vLocal = position;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          vec3 scaleSq = vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz));
          vNormalW = normalize(mat3(modelMatrix) * (normal / scaleSq));
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uTime; uniform float uPulse;
        varying vec3 vLocal; varying vec3 vWorld; varying vec3 vNormalW;
        void main() {
          vec3 N = normalize(vNormalW); vec3 V = normalize(cameraPosition - vWorld);
          float fresnel = pow(1.0 - abs(dot(N, V)), 2.4);
          vec3 sphere = normalize(vLocal);
          vec2 uv = vec2(atan(sphere.z, sphere.x) / 6.2831853 + 0.5, asin(sphere.y) / 3.1415926 + 0.5);
          vec2 cell = abs(fract(uv * vec2(28.0, 14.0)) - 0.5);
          float grid = smoothstep(0.455, 0.495, max(cell.x, cell.y));
          float scan = smoothstep(0.93, 1.0, sin(vWorld.y * 4.5 - uTime * 3.2));
          float alpha = (0.025 + fresnel * 0.3 + grid * 0.065 + scan * 0.045) * uPulse;
          gl_FragColor = vec4(uColor * (0.65 + fresnel * 1.25 + grid * 0.35), alpha);
          #include <colorspace_fragment>
        }
      `,
    });
    shieldMaterial.toneMapped = false;
    this.shield = new Mesh(new SphereGeometry(4.5, 24, 16), shieldMaterial);
    this.shield.position.y = 3.8;
    this.shield.scale.set(1, 1.35, 1);
    this.group.add(this.shield);

    const beamMaterial = new MeshBasicMaterial({
      color: new Color('#f6d88f').multiplyScalar(1.5),
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    beamMaterial.toneMapped = false;
    this.beam = new Mesh(new CylinderGeometry(0.5, 2.2, 70, 16, 1, true), beamMaterial);
    this.beam.position.y = 35;
    this.beam.visible = false;
    this.group.add(this.beam);
    this.syncVisual();
  }

  private makeScreenTexture(district: DistrictDefinition): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext('2d')!;
    context.fillStyle = district.id === 'vee' ? '#073c50' : '#4a1025';
    context.fillRect(0, 0, 512, 256);
    context.strokeStyle = district.color;
    context.lineWidth = 10;
    context.strokeRect(12, 12, 488, 232);
    context.fillStyle = district.color;
    context.font = '900 74px Impact, sans-serif';
    context.textAlign = 'center';
    context.fillText(district.id === 'vee' ? 'VOXTEK' : district.id === 'cannibal' ? 'DINNER!' : district.id === 'carmine' ? 'CARMINE' : '666 NEWS', 256, 115);
    context.fillStyle = '#f5e6d1';
    context.font = '700 27px Arial, sans-serif';
    context.fillText(district.id === 'vee' ? 'TRUST THE SCREEN' : district.id === 'cannibal' ? 'STAY FOR SUPPER' : district.id === 'carmine' ? 'QUALITY HAS AN EDGE' : 'YOUR SOUL. OUR STORY.', 256, 171);
    context.fillStyle = district.secondary;
    context.fillRect(60, 199, 392, 8);
    context.fillStyle = 'rgba(0,0,0,.2)'; for (let y = 0; y < 256; y += 5) context.fillRect(0, y, 512, 2);
    context.fillStyle = '#ff4f68'; context.fillRect(24, 24, 62, 25);
    context.fillStyle = '#fff3df'; context.font = '800 16px Arial'; context.fillText('● LIVE', 55, 43);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }

  takeDamage(amount: number): 'shielded' | 'hit' | 'destroyed' | 'inactive' {
    if (this.district.event || this.claimed || this.destroyed) return 'inactive';
    if (this.shielded) return 'shielded';
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.destroyed = true;
      this.syncVisual();
      return 'destroyed';
    }
    this.syncVisual();
    return 'hit';
  }

  setGuardCount(count: number): void {
    if (this.destroyed || this.claimed || this.district.event) return;
    this.shielded = count > 0;
    this.syncVisual();
  }

  setClaimed(claimed: boolean): void {
    this.claimed = claimed;
    if (claimed) {
      this.destroyed = true;
      this.shielded = false;
      this.readyToClaim = false;
    }
    this.syncVisual();
  }

  private syncVisual(): void {
    this.shield.visible = this.shielded && !this.claimed;
    this.core.visible = !this.destroyed || this.claimed || this.district.event === true;
    this.rings.visible = this.core.visible;
    this.beam.visible = this.readyToClaim || this.claimed;
    const color = this.claimed || this.readyToClaim ? '#f7d48a' : this.district.color;
    this.glowMaterial.color.set(color).multiplyScalar(this.claimed ? 1.9 : 1.65);
    this.group.rotation.z = this.destroyed && !this.claimed ? 0.12 : 0;
  }

  update(time: number): void {
    this.core.rotation.y = time * 1.3;
    this.core.position.y = (this.district.event ? 7.5 : 8.3) + Math.sin(time * 2.4) * 0.18;
    this.rings.rotation.y = time * 0.65;
    this.rings.children.forEach((ring, index) => { ring.rotation.z = time * 0.18 * (index + 1); });
    if (this.shield.visible) {
      const material = this.shield.material as ShaderMaterial;
      material.uniforms.uTime.value = time;
      material.uniforms.uPulse.value = 0.92 + Math.sin(time * 4) * 0.14;
      this.shield.rotation.y = time * 0.25;
    }
    if (this.beam.visible) this.beam.rotation.y = time * 0.3;
  }
}

import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import type { CharacterId, DistrictId } from '../types';
import { setCharacterKeyDirection, setCharacterStageLighting } from './CelMaterial';
import { StageMaterial } from './StageMaterial';
import { createVolumetricMaterial, disposeVolumetricMaterial } from './VolumetricMaterial';

export interface StageProfile {
  key: string;
  fill: string;
  rim: string;
  boost: number;
}

export const STAGE_PROFILES: Record<DistrictId, StageProfile> = {
  hotel: { key: '#ffd8b8', fill: '#64345f', rim: '#ff496f', boost: 1.04 },
  downtown: { key: '#ffc5a8', fill: '#353d78', rim: '#ff315c', boost: 1.08 },
  cannibal: { key: '#ffe2bd', fill: '#62354c', rim: '#e9b96e', boost: 0.98 },
  vee: { key: '#b8efff', fill: '#741c68', rim: '#2ce8ff', boost: 1.10 },
  carmine: { key: '#ffd0a3', fill: '#3d465f', rim: '#ff7847', boost: 1.05 },
  border: { key: '#fff4da', fill: '#53678f', rim: '#f5d78b', boost: 1.10 },
};

export interface StageUpdate {
  dt: number;
  time: number;
  camera: PerspectiveCamera;
  focus: Vector3;
  height: number;
  mode: 'title' | 'preview' | 'play';
  district: DistrictId;
  characterId: CharacterId;
  characterGlow: string;
  demon: boolean;
  cinematic: boolean;
  cinemaQuality: boolean;
}

const SPOT_PLACEMENTS = [
  { front: -3.9, side: -3.0, y: 5.4 },
  { front: 3.2, side: 2.7, y: 3.9 },
  { front: -2.4, side: 3.6, y: 2.4 },
] as const;

interface TrackedSpot {
  light: SpotLight;
  target: Object3D;
  beam: Mesh;
  beamMaterial: ShaderMaterial;
}

export class StageLighting {
  private readonly group = new Group();
  private readonly previewStage = new Group();
  private readonly spots: TrackedSpot[] = [];
  private readonly portraitKey = new DirectionalLight('#ffd8b8', 1.15);
  private readonly portraitRim = new DirectionalLight('#ff496f', 2.25);
  private readonly portraitFill = new DirectionalLight('#64345f', 0.48);
  private readonly portraitTarget = new Object3D();
  private readonly keyVector = new Vector3(-0.56, 0.72, 0.42).normalize();
  private shadowExtent = -1;
  private readonly ownedGeometries = new Set<{ dispose(): void }>();
  private readonly ownedMaterials = new Set<{ dispose(): void }>();
  private readonly keyColor = new Color(STAGE_PROFILES.hotel.key);
  private readonly fillColor = new Color(STAGE_PROFILES.hotel.fill);
  private readonly rimColor = new Color(STAGE_PROFILES.hotel.rim);
  private readonly desiredKey = new Color();
  private readonly desiredFill = new Color();
  private readonly desiredRim = new Color();
  private readonly glowColor = new Color();
  private readonly center = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly lightPosition = new Vector3();
  private readonly beamDirection = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private boost = 1;

  constructor(scene: Scene) {
    this.group.name = 'theatrical-stage-rig';
    scene.add(this.group);
    this.portraitKey.name = 'character-key-45-soft-shadow';
    this.portraitRim.name = 'character-crimson-rear-rim';
    this.portraitFill.name = 'character-cool-fill';
    this.portraitKey.target = this.portraitTarget;
    this.portraitRim.target = this.portraitTarget;
    this.portraitFill.target = this.portraitTarget;
    this.portraitKey.castShadow = true;
    this.portraitKey.shadow.mapSize.set(1024, 1024);
    this.portraitKey.shadow.camera.near = 0.5;
    this.portraitKey.shadow.camera.far = 34;
    this.portraitKey.shadow.bias = -0.00028;
    this.portraitKey.shadow.normalBias = 0.018;
    this.portraitKey.shadow.radius = 3;
    this.portraitRim.position.set(5, 5, -6);
    this.portraitFill.position.set(4, 3, 5);
    this.group.add(this.portraitKey, this.portraitRim, this.portraitFill, this.portraitTarget);
    this.createSpot('#ffd8b8', 92, 0.48, 0.038);
    this.createSpot('#ff496f', 125, 0.54, 0.048);
    this.createSpot('#64345f', 34, 0.68, 0);
    this.createPreviewStage();
  }

  setQuality(cinema: boolean): void {
    this.portraitKey.castShadow = cinema;
    this.portraitKey.shadow.intensity = cinema ? 0.86 : 0;
    this.portraitKey.intensity = cinema ? 1.15 : 0.78;
    this.portraitRim.intensity = cinema ? 2.25 : 1.10;
    this.portraitFill.intensity = cinema ? 0.48 : 0.32;
  }

  private createSpot(color: string, intensity: number, angle: number, haze: number): void {
    const target = new Object3D();
    const light = new SpotLight(color, intensity, 24, angle, 0.82, 2);
    light.target = target;
    this.group.add(light, target);
    const geometry = new ConeGeometry(1, 1, 24, 1, true);
    const beamMaterial = createVolumetricMaterial(color, haze);
    const beam = new Mesh(geometry, beamMaterial);
    beam.frustumCulled = false;
    beam.renderOrder = 3;
    beam.visible = haze > 0;
    this.group.add(beam);
    this.ownedGeometries.add(geometry);
    this.spots.push({ light, target, beam, beamMaterial });
  }

  private createPreviewStage(): void {
    this.previewStage.name = 'roster-portrait-stage';
    const floorGeometry = new CylinderGeometry(2.85, 2.95, 0.065, 64);
    const floorMaterial = new StageMaterial({ color: '#100b16', roughness: 0.42, metalness: 0.24 });
    const floor = new Mesh(floorGeometry, floorMaterial); floor.position.y = -0.0265; floor.receiveShadow = true; // top Y=0.006 above world decals
    this.previewStage.add(floor);
    this.ownedGeometries.add(floorGeometry); this.ownedMaterials.add(floorMaterial);

    const trimGeometry = new TorusGeometry(2.72, 0.018, 8, 72);
    const trimMaterial = new StageMaterial({ color: '#b8854e', emissive: '#6e302d', emissiveIntensity: 0.32, roughness: 0.4, metalness: 0.62 });
    const trim = new Mesh(trimGeometry, trimMaterial); trim.rotation.x = Math.PI / 2; trim.position.y = 0.010;
    this.previewStage.add(trim);
    this.ownedGeometries.add(trimGeometry); this.ownedMaterials.add(trimMaterial);

    const backdropGeometry = new PlaneGeometry(18, 16);
    const backdropMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime;
        void main(){
          vec2 p=(vUv-vec2(0.5,0.43))*vec2(1.15,1.0);
          float pool=exp(-dot(p,p)*5.2);
          float folds=0.5+0.5*sin(vUv.x*94.0+sin(vUv.x*23.0)*1.4);
          vec3 velvet=mix(vec3(0.008,0.004,0.014),vec3(0.026,0.008,0.025),folds*0.34);
          velvet+=vec3(0.115,0.018,0.038)*pool*(0.82+0.18*vUv.y);
          velvet+=vec3(0.045,0.026,0.012)*exp(-dot(p-vec2(0.0,0.32),p-vec2(0.0,0.32))*8.0);
          gl_FragColor=vec4(velvet,1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    backdropMaterial.toneMapped = false;
    const backdrop = new Mesh(backdropGeometry, backdropMaterial);
    backdrop.position.set(0, 7.0, -4.2);
    this.previewStage.add(backdrop);
    this.ownedGeometries.add(backdropGeometry); this.ownedMaterials.add(backdropMaterial);

    const archMaterial = new StageMaterial({ color: '#9e7047', emissive: '#4e2027', emissiveIntensity: 0.24, roughness: 0.46, metalness: 0.55 });
    const archGeometry = new TorusGeometry(2.45, 0.026, 8, 64, Math.PI);
    const arch = new Mesh(archGeometry, archMaterial); arch.position.set(0, 1.95, -4.05);
    this.previewStage.add(arch); this.ownedGeometries.add(archGeometry); this.ownedMaterials.add(archMaterial);
    const pillarGeometry = new CylinderGeometry(0.035, 0.05, 2.0, 10);
    const bulbGeometry = new SphereGeometry(0.065, 12, 8);
    const bulbMaterial = new StageMaterial({ color: '#ffe1a6', emissive: '#ffb768', emissiveIntensity: 2.2, roughness: 0.25 });
    this.ownedGeometries.add(pillarGeometry); this.ownedGeometries.add(bulbGeometry); this.ownedMaterials.add(bulbMaterial);
    for (const side of [-1, 1]) {
      const pillar = new Mesh(pillarGeometry, archMaterial); pillar.position.set(side * 2.45, 0.98, -4.05); this.previewStage.add(pillar);
      const bulb = new Mesh(bulbGeometry, bulbMaterial); bulb.position.set(side * 2.45, 2.02, -3.98); this.previewStage.add(bulb);
    }
    this.group.add(this.previewStage);
  }

  update(options: StageUpdate): void {
    const { dt, camera, focus, height, mode, cinemaQuality } = options;
    const profile = STAGE_PROFILES[options.district];
    this.desiredKey.set(profile.key); this.desiredFill.set(profile.fill); this.glowColor.set(options.characterGlow);
    this.desiredRim.set(profile.rim).lerp(this.glowColor, 0.32);
    let targetBoost = profile.boost + (options.cinematic ? 0.08 : 0);
    if (options.characterId === 'alastor' && options.demon) {
      this.desiredKey.set('#c5d992'); this.desiredFill.set('#422047'); this.desiredRim.set('#7dff8a'); targetBoost = 1.18;
    } else if (options.characterId === 'vox') {
      this.desiredFill.set('#851b70'); this.desiredRim.set('#35eaff'); if (options.demon) targetBoost = 1.17;
    } else if (options.characterId === 'lucifer' || options.characterId === 'charlie') {
      this.desiredKey.set('#fff0d2'); this.desiredRim.set('#ffd56e');
    }
    const blend = 1 - Math.exp(-dt * 3.8);
    this.keyColor.lerp(this.desiredKey, blend); this.fillColor.lerp(this.desiredFill, blend); this.rimColor.lerp(this.desiredRim, blend);
    this.boost += (targetBoost - this.boost) * blend;
    setCharacterStageLighting(this.keyColor, this.fillColor, this.rimColor, this.boost);

    this.center.copy(focus).addScaledVector(this.up, height * (options.cinematic ? 0.74 : 0.56));
    this.forward.copy(focus).sub(camera.position).setY(0);
    if (this.forward.lengthSq() < 0.001) this.forward.set(0, 0, -1); else this.forward.normalize();
    this.right.crossVectors(this.forward, this.up).normalize();
    this.portraitTarget.position.copy(this.center);
    // `forward` points from the camera into the scene: key/fill belong on the
    // camera side (-forward), while the crimson rim belongs behind the subject.
    this.portraitKey.position.copy(this.center).addScaledVector(this.forward, -5.8).addScaledVector(this.right, -5.8).addScaledVector(this.up, 8.2);
    this.portraitRim.position.copy(this.center).addScaledVector(this.forward, 5.2).addScaledVector(this.right, 4.4).addScaledVector(this.up, 4.8);
    this.portraitFill.position.copy(this.center).addScaledVector(this.forward, -4.6).addScaledVector(this.right, 5.4).addScaledVector(this.up, 2.6);
    this.portraitKey.color.copy(this.keyColor); this.portraitRim.color.copy(this.rimColor); this.portraitFill.color.copy(this.fillColor);
    this.keyVector.copy(this.portraitKey.position).sub(this.center).normalize();
    setCharacterKeyDirection(this.keyVector);
    const extent = Math.max(2.4, height * 0.95 + 0.65);
    if (Math.abs(extent - this.shadowExtent) > 0.05) {
      this.shadowExtent = extent;
      const shadowCamera = this.portraitKey.shadow.camera;
      shadowCamera.left = -extent * 0.88; shadowCamera.right = extent * 0.88;
      shadowCamera.top = extent; shadowCamera.bottom = -extent;
      shadowCamera.updateProjectionMatrix();
    }
    this.spots.forEach((spot, index) => {
      const place = SPOT_PLACEMENTS[index];
      this.lightPosition.copy(this.center).addScaledVector(this.forward, place.front).addScaledVector(this.right, place.side).addScaledVector(this.up, place.y);
      spot.light.position.copy(this.lightPosition); spot.target.position.copy(this.center);
      spot.light.color.copy(index === 0 ? this.keyColor : index === 1 ? this.rimColor : this.fillColor);
      spot.light.visible = cinemaQuality ? (index < 2 || options.cinematic || mode === 'preview') : (mode !== 'play' && index < 2);
      if (index === 2) return;
      spot.beam.visible = cinemaQuality && mode === 'play';
      spot.beamMaterial.uniforms.uColor.value.copy(spot.light.color);
      this.beamDirection.copy(this.lightPosition).sub(focus);
      const length = this.beamDirection.length();
      spot.beam.position.copy(focus).add(this.lightPosition).multiplyScalar(0.5);
      spot.beam.quaternion.setFromUnitVectors(this.up, this.beamDirection.normalize());
      const radius = Math.tan(spot.light.angle) * length * 0.72;
      spot.beam.scale.set(radius, length, radius);
    });

    this.previewStage.visible = mode === 'preview';
    this.previewStage.position.copy(focus);
    for (const material of this.ownedMaterials) {
      if (material instanceof ShaderMaterial && material.uniforms.uTime) material.uniforms.uTime.value = options.time;
    }
  }

  dispose(): void {
    this.spots.forEach((spot) => disposeVolumetricMaterial(spot.beamMaterial));
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedMaterials.forEach((material) => material.dispose());
    this.group.removeFromParent();
  }
}

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  NormalBlending,
  MeshBasicMaterial,
  PerspectiveCamera,
  RingGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';

interface TimedMesh {
  mesh: Mesh;
  life: number;
  maxLife: number;
  grow: number;
  rise: number;
  spin: number;
  disposeGeometry: boolean;
}

interface Particle {
  mesh: Mesh;
  velocity: Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  size: number;
}

export type ProjectileShape = 'orb' | 'card' | 'spear' | 'web' | 'drone';

export interface Projectile {
  owner: 'player' | 'enemy';
  mesh: Group;
  velocity: Vector3;
  color: string;
  damage: number;
  radius: number;
  life: number;
  pierce: boolean;
  gravity: number;
  homing: number;
  targetProvider?: (position: Vector3) => Vector3 | null;
  status?: { stun?: number; slow?: number; poison?: number; launch?: number };
  hitIds: Set<string>;
  shape: ProjectileShape;
  onGround?: (position: Vector3) => void;
}

interface DamageLabel {
  element: HTMLDivElement;
  position: Vector3;
  life: number;
  maxLife: number;
}

interface Trail {
  points: Vector3[];
  mesh: Mesh;
  geometry: BufferGeometry;
  material: MeshBasicMaterial;
  fade: number;
}

export class VFXSystem {
  readonly group = new Group();
  projectileHitTest: ((projectile: Projectile, position: Vector3) => boolean) | null = null;
  private readonly effects: TimedMesh[] = [];
  private readonly particles: Particle[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly labels: DamageLabel[] = [];
  private readonly trails = new Map<string, Trail>();
  private readonly particleGeometry = new IcosahedronGeometry(0.09, 0);
  private readonly sparkMaterials = new Map<string, MeshBasicMaterial>();
  private readonly particlePool: Mesh[] = [];
  private readonly labelLayer: HTMLDivElement;
  private readonly projected = new Vector3();
  private readonly projectileDirection = new Vector3();
  private readonly projectileLookTarget = new Vector3();

  constructor(private readonly scene: SceneLike, parent: HTMLElement) {
    this.scene.add(this.group);
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'damage-label-layer';
    parent.appendChild(this.labelLayer);
  }

  private sparkMaterial(color: string): MeshBasicMaterial {
    let material = this.sparkMaterials.get(color);
    if (!material) {
      material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.65) });
      material.toneMapped = false;
      this.sparkMaterials.set(color, material);
    }
    return material;
  }

  private effectMaterial(color: string, opacity = 0.85): MeshBasicMaterial {
    const material = new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(1.55),
      transparent: true,
      opacity,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    });
    material.toneMapped = false;
    return material;
  }

  private addEffect(mesh: Mesh, life: number, grow = 0, rise = 0, spin = 0, disposeGeometry = false): void {
    this.group.add(mesh);
    this.effects.push({ mesh, life, maxLife: life, grow, rise, spin, disposeGeometry });
    if (this.effects.length > 90) this.removeEffect(0);
  }

  private removeEffect(index: number): void {
    const effect = this.effects[index];
    effect.mesh.removeFromParent();
    (effect.mesh.material as MeshBasicMaterial).dispose();
    if (effect.disposeGeometry) effect.mesh.geometry.dispose();
    this.effects.splice(index, 1);
  }

  impact(position: Vector3, color: string, count = 12, force = 5): void {
    for (let i = 0; i < count && this.particles.length < 360; i += 1) {
      const mesh = this.particlePool.pop() ?? new Mesh(this.particleGeometry, this.sparkMaterial(color));
      mesh.material = this.sparkMaterial(color);
      mesh.position.copy(position);
      mesh.visible = true;
      const size = 0.55 + Math.random() * 1.4;
      mesh.scale.setScalar(size);
      this.group.add(mesh);
      const velocity = new Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.15, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(force * (0.45 + Math.random() * 0.75));
      const life = 0.35 + Math.random() * 0.45;
      this.particles.push({ mesh, velocity, life, maxLife: life, gravity: 10, size });
    }
  }

  slash(position: Vector3, yaw: number, color: string, heavy = false, step = 0): void {
    const arc = heavy ? Math.PI * 1.45 : Math.PI * (step === 3 ? 1.25 : 0.85);
    const geometry = new RingGeometry(heavy ? 1.1 : 0.8, heavy ? 1.38 : 1.02, 28, 1, -arc * 0.5, arc);
    const mesh = new Mesh(geometry, this.effectMaterial(color, 0.8));
    mesh.position.copy(position).add(new Vector3(0, 1.35, 0));
    mesh.rotation.set(step % 2 ? 0.25 : -0.15, yaw, step % 2 ? 1.9 : -0.55);
    mesh.scale.setScalar(0.7);
    this.addEffect(mesh, heavy ? 0.3 : 0.2, heavy ? 5 : 4, 0, step % 2 ? -2 : 2, true);
  }

  ring(position: Vector3, color: string, radius = 5, life = 0.5, thickness = 0.09): void {
    const geometry = new RingGeometry(1 - thickness, 1, 48);
    const mesh = new Mesh(geometry, this.effectMaterial(color, 0.82));
    mesh.position.copy(position);
    mesh.position.y = Math.max(0.045, position.y);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(0.15);
    this.addEffect(mesh, life, radius / life * 0.78, 0, 0, true);
  }

  scorch(position: Vector3, color = '#240d1d', radius = 1.6): void {
    const material = new MeshBasicMaterial({ color, transparent: true, opacity: 0.58, depthWrite: false });
    const mesh = new Mesh(new CircleGeometry(radius, 20), material);
    mesh.position.copy(position);
    mesh.position.y = 0.024 + Math.random() * 0.004;
    mesh.rotation.x = -Math.PI / 2;
    this.addEffect(mesh, 9, 0, 0, 0, true);
  }

  tendrils(position: Vector3, color: string, count = 8, radius = 5): void {
    this.ring(position, color, radius * 1.2, 0.65);
    this.scorch(position, '#110c19', radius * 0.55);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const distance = radius * (0.2 + Math.random() * 0.65);
      const root = new Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
      const curve = new CatmullRomCurve3([
        root,
        root.clone().add(new Vector3(Math.sin(angle) * 0.7, 1.3, Math.cos(angle) * 0.7)),
        root.clone().add(new Vector3(-Math.sin(angle) * 0.8, 2.8 + Math.random(), -Math.cos(angle) * 0.8)),
        root.clone().add(new Vector3(Math.sin(angle) * 1.2, 3.6, Math.cos(angle) * 1.2)),
      ]);
      const material = this.effectMaterial(i % 3 === 0 ? color : '#291333', 0.88);
      const mesh = new Mesh(new TubeGeometry(curve, 14, 0.12 + Math.random() * 0.09, 6, false), material);
      mesh.position.copy(position);
      mesh.scale.y = 0.03;
      this.addEffect(mesh, 0.72 + Math.random() * 0.25, 0, 0.15, 0, true);
    }
  }

  beam(start: Vector3, end: Vector3, color: string, width = 0.22, life = 0.35): void {
    const delta = end.clone().sub(start);
    const length = delta.length();
    const midpoint = start.clone().add(end).multiplyScalar(0.5);
    for (const [scale, opacity] of [[2.5, 0.18], [1, 0.92]] as const) {
      const mesh = new Mesh(new CylinderGeometry(width * scale, width * scale, length, 10), this.effectMaterial(color, opacity));
      mesh.position.copy(midpoint);
      mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.clone().normalize());
      this.addEffect(mesh, life, 0, 0, 0, true);
    }
    this.impact(end, color, 18, 7);
  }

  lightning(start: Vector3, end: Vector3, color: string): void {
    const points: Vector3[] = [start.clone()];
    for (let i = 1; i < 7; i += 1) {
      points.push(start.clone().lerp(end, i / 7).add(new Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.7)));
    }
    points.push(end.clone());
    const curve = new CatmullRomCurve3(points);
    const mesh = new Mesh(new TubeGeometry(curve, 24, 0.035, 5, false), this.effectMaterial(color, 0.95));
    this.addEffect(mesh, 0.2, 0, 0, 0, true);
  }

  explosion(position: Vector3, color: string, radius = 4): void {
    this.ring(position, color, radius * 1.4, 0.55);
    this.ring(position.clone().add(new Vector3(0, 0.2, 0)), '#fff0ce', radius, 0.32, 0.04);
    this.impact(position.clone().add(new Vector3(0, 0.5, 0)), color, 30, radius * 2.1);
    const orb = new Mesh(new IcosahedronGeometry(0.8, 1), this.effectMaterial(color, 0.52));
    orb.position.copy(position).add(new Vector3(0, 0.8, 0));
    this.addEffect(orb, 0.32, radius * 3, 1.5, 3, true);
    if (radius > 2.5) this.scorch(position, '#250d19', radius * 0.55);
  }

  spawnProjectile(options: {
    owner?: 'player' | 'enemy';
    position: Vector3;
    velocity: Vector3;
    color: string;
    damage: number;
    radius?: number;
    life?: number;
    pierce?: boolean;
    gravity?: number;
    homing?: number;
    targetProvider?: (position: Vector3) => Vector3 | null;
    status?: { stun?: number; slow?: number; poison?: number; launch?: number };
    shape?: ProjectileShape;
    onGround?: (position: Vector3) => void;
  }): Projectile {
    const group = new Group();
    group.position.copy(options.position);
    const material = this.effectMaterial(options.color, 0.95);
    let geometry: BufferGeometry;
    if (options.shape === 'card') geometry = new BoxGeometry(0.32, 0.46, 0.035);
    else if (options.shape === 'spear') geometry = new CylinderGeometry(0.035, 0.035, 1.8, 7);
    else if (options.shape === 'web') geometry = new TorusGeometry(0.32, 0.06, 6, 12);
    else if (options.shape === 'drone') geometry = new IcosahedronGeometry(0.36, 1);
    else geometry = new IcosahedronGeometry(options.shape === 'orb' ? 0.24 : 0.18, 1);
    const core = new Mesh(geometry, material);
    if (options.shape === 'spear') core.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), options.velocity.clone().normalize());
    if (options.shape === 'drone') {
      // A stylized VoxTek shark drone: solid readable silhouette with an emissive
      // screen-eye. Additive body layers would clip to white where fins overlap.
      core.scale.set(0.78, 0.62, 1.65);
      material.blending = NormalBlending;
      material.transparent = false;
      material.depthWrite = true;
      material.color.set(options.color).multiplyScalar(0.8);
      const finMaterial = new MeshBasicMaterial({ color: '#102b3a', side: DoubleSide, toneMapped: false });
      const eye = new Mesh(new BoxGeometry(0.32, 0.13, 0.06), this.effectMaterial('#e8ffff', 0.95));
      eye.position.set(0, 0.05, 0.54);
      const dorsal = new Mesh(new ConeGeometry(0.16, 0.38, 3), finMaterial);
      dorsal.position.set(0, 0.34, -0.04);
      const tail = new Mesh(new BoxGeometry(0.7, 0.045, 0.28), finMaterial);
      tail.position.set(0, 0, -0.55);
      tail.rotation.z = 0.25;
      group.add(eye, dorsal, tail);
    }
    group.add(core);
    const halo = new Mesh(new IcosahedronGeometry(0.34, 1), this.effectMaterial(options.color, 0.18));
    group.add(halo);
    this.group.add(group);
    const projectile: Projectile = {
      owner: options.owner ?? 'player',
      mesh: group,
      velocity: options.velocity.clone(),
      color: options.color,
      damage: options.damage,
      radius: options.radius ?? 0.55,
      life: options.life ?? 2.2,
      pierce: options.pierce ?? false,
      gravity: options.gravity ?? 0,
      homing: options.homing ?? 0,
      targetProvider: options.targetProvider,
      status: options.status,
      hitIds: new Set(),
      shape: options.shape ?? 'orb',
      onGround: options.onGround,
    };
    if (this.projectiles.length >= 64) this.disposeProjectileMesh(this.projectiles.shift()!);
    this.projectiles.push(projectile);
    return projectile;
  }

  trail(id: string, position: Vector3, color: string, active: boolean, width = 0.38): void {
    let trail = this.trails.get(id);
    if (!trail && active) {
      const max = 22;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(max * 2 * 3), 3));
      const indices: number[] = [];
      for (let i = 0; i < max - 1; i += 1) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      geometry.setIndex(indices);
      geometry.setDrawRange(0, 0);
      const material = this.effectMaterial(color, 0.62);
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      trail = { points: [], mesh, geometry, material, fade: 1 };
      this.trails.set(id, trail);
    }
    if (!trail) return;
    if (active) {
      if (!trail.points.length || trail.points[0].distanceToSquared(position) > 0.018) {
        trail.points.unshift(position.clone());
        if (trail.points.length > 22) trail.points.pop();
      }
      trail.fade = 1;
    } else {
      trail.fade -= 0.08;
    }
    const attribute = trail.geometry.getAttribute('position') as BufferAttribute;
    trail.points.forEach((point, index) => {
      const taper = 1 - index / 22;
      attribute.setXYZ(index * 2, point.x, point.y - width * taper * 0.5, point.z);
      attribute.setXYZ(index * 2 + 1, point.x, point.y + width * taper * 0.5, point.z);
    });
    attribute.needsUpdate = true;
    trail.geometry.setDrawRange(0, Math.max(0, trail.points.length - 1) * 6);
    trail.material.opacity = Math.max(0, trail.fade) * 0.62;
    if (trail.fade <= 0) this.clearTrail(id);
  }

  clearTrail(id: string): void {
    const trail = this.trails.get(id);
    if (!trail) return;
    trail.mesh.removeFromParent();
    trail.geometry.dispose();
    trail.material.dispose();
    this.trails.delete(id);
  }

  damageNumber(position: Vector3, amount: number, kind: 'normal' | 'heavy' | 'critical' | 'heal' = 'normal'): void {
    if (this.labels.length > 36) {
      this.labels[0].element.remove();
      this.labels.shift();
    }
    const element = document.createElement('div');
    element.className = `damage-number damage-${kind}`;
    element.textContent = kind === 'heal' ? `+${Math.round(amount)}` : `${Math.round(amount)}`;
    this.labelLayer.appendChild(element);
    this.labels.push({
      element,
      position: position.clone().add(new Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)),
      life: kind === 'critical' ? 1 : 0.78,
      maxLife: kind === 'critical' ? 1 : 0.78,
    });
  }

  update(dt: number, camera: PerspectiveCamera): void {
    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const effect = this.effects[i];
      effect.life -= dt;
      const progress = 1 - Math.max(0, effect.life) / effect.maxLife;
      const scale = Math.max(0.02, effect.mesh.scale.x + effect.grow * dt);
      if (effect.mesh.scale.y < 1 && effect.maxLife > 0.6 && effect.grow === 0) {
        effect.mesh.scale.y = Math.min(1, progress * 5);
      } else if (effect.grow > 0) {
        effect.mesh.scale.setScalar(scale);
      }
      effect.mesh.position.y += effect.rise * dt;
      effect.mesh.rotation.z += effect.spin * dt;
      const material = effect.mesh.material as MeshBasicMaterial;
      material.opacity = Math.min(material.opacity, Math.max(0, 1 - progress * progress));
      if (effect.life <= 0) this.removeEffect(i);
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i];
      particle.life -= dt;
      particle.velocity.y -= particle.gravity * dt;
      particle.mesh.position.addScaledVector(particle.velocity, dt);
      particle.mesh.rotation.x += dt * 8;
      particle.mesh.rotation.y += dt * 11;
      particle.mesh.scale.setScalar(particle.size * Math.max(0, particle.life / particle.maxLife));
      if (particle.life <= 0 || particle.mesh.position.y < -0.2) {
        particle.mesh.removeFromParent();
        particle.mesh.visible = false;
        this.particlePool.push(particle.mesh);
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const projectile = this.projectiles[i];
      projectile.life -= dt;
      if (projectile.homing > 0 && projectile.targetProvider) {
        const target = projectile.targetProvider(projectile.mesh.position);
        if (target) {
          const speed = projectile.velocity.length();
          const desired = target.clone().sub(projectile.mesh.position).normalize().multiplyScalar(speed);
          projectile.velocity.lerp(desired, Math.min(1, dt * projectile.homing));
        }
      }
      projectile.velocity.y -= projectile.gravity * dt;
      projectile.mesh.position.addScaledVector(projectile.velocity, dt);
      if (projectile.shape === 'drone' && projectile.velocity.lengthSq() > 0.001) {
        this.projectileDirection.copy(projectile.velocity).normalize();
        this.projectileLookTarget.copy(projectile.mesh.position).add(this.projectileDirection);
        // Object3D.lookAt aims +Z while preserving world-up, avoiding the random
        // roll that a near-180° setFromUnitVectors arc gives an upright drone.
        projectile.mesh.lookAt(this.projectileLookTarget);
      } else {
        projectile.mesh.rotation.z += dt * 9;
      }
      if (Math.random() < 0.65) this.impact(projectile.mesh.position, projectile.color, 1, 0.25);
      const hit = this.projectileHitTest?.(projectile, projectile.mesh.position) ?? false;
      const ground = projectile.mesh.position.y <= 0.1;
      if ((hit && !projectile.pierce) || ground || projectile.life <= 0) {
        if (ground) projectile.onGround?.(projectile.mesh.position.clone().setY(0));
        this.explosion(projectile.mesh.position, projectile.color, hit ? 1.2 : 0.65);
        this.disposeProjectileMesh(projectile);
        this.projectiles.splice(i, 1);
      }
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    for (let i = this.labels.length - 1; i >= 0; i -= 1) {
      const label = this.labels[i];
      label.life -= dt;
      label.position.y += dt * 0.85;
      this.projected.copy(label.position).project(camera);
      const x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      const alpha = Math.min(1, label.life * 3);
      label.element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${0.85 + (1 - label.life / label.maxLife) * 0.25})`;
      label.element.style.opacity = `${this.projected.z > 1 ? 0 : alpha}`;
      if (label.life <= 0) {
        label.element.remove();
        this.labels.splice(i, 1);
      }
    }
  }

  private disposeProjectileMesh(projectile: Projectile): void {
    projectile.mesh.removeFromParent();
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<MeshBasicMaterial>();
    projectile.mesh.traverse((child) => {
      if (child instanceof Mesh) {
        geometries.add(child.geometry);
        materials.add(child.material as MeshBasicMaterial);
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
  }

  clearProjectiles(): void {
    for (const projectile of this.projectiles) this.disposeProjectileMesh(projectile);
    this.projectiles.length = 0;
  }

  dispose(): void {
    this.clearProjectiles();
    for (let i = this.effects.length - 1; i >= 0; i -= 1) this.removeEffect(i);
    this.trails.forEach((trail) => {
      trail.geometry.dispose();
      trail.material.dispose();
    });
    this.particleGeometry.dispose();
    this.sparkMaterials.forEach((material) => material.dispose());
    this.labelLayer.remove();
    this.group.removeFromParent();
  }
}

interface SceneLike {
  add(object: Group): void;
}

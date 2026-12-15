import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { World } from '../world/World';

export type CameraMode = 'title' | 'preview' | 'play';

export interface CinematicShot {
  kind: 'dialogue' | 'ultimate';
  /** World-space head/upper-chest focus point. */
  target: Vector3;
  /** Character facing direction; camera moves to the front three-quarter side. */
  forward: Vector3;
}

export class CameraRig {
  yaw = 0;
  pitch = 0.27;
  focusDistance = 8;
  cinematicStrength = 0;
  shakeEnabled = true;
  private distance = 8.4;
  private mode: CameraMode = 'title';
  private shakeAmount = 0;
  private shotWeight = 0;
  private shotKind: CinematicShot['kind'] = 'dialogue';
  private readonly shotTarget = new Vector3();
  private readonly shotForward = new Vector3(0, 0, 1);
  private readonly cinePosition = new Vector3();
  private readonly cineTarget = new Vector3();
  private readonly shotRight = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly lookTarget = new Vector3(-4.5, 6.5, -10);
  private readonly desiredPosition = new Vector3();
  private readonly desiredTarget = new Vector3();
  private readonly shakeOffset = new Vector3();

  constructor(readonly camera: PerspectiveCamera, private readonly world: World) {
    camera.position.set(0, 4.4, 34);
    camera.lookAt(this.lookTarget);
  }

  setMode(mode: CameraMode, snap = false): void {
    this.mode = mode;
    if (mode === 'title') {
      this.desiredPosition.set(0, 4.4, 34);
      this.desiredTarget.set(-4.8, 8.2, -12);
    } else if (mode === 'preview') {
      this.desiredPosition.set(0, 4.0, 17.7);
      this.desiredTarget.set(0, 2.5, 8);
    }
    if (snap && mode !== 'play') {
      this.camera.position.copy(this.desiredPosition);
      this.lookTarget.copy(this.desiredTarget);
      this.camera.lookAt(this.lookTarget);
    }
  }

  addLook(x: number, y: number, zoom: number): void {
    if (this.mode !== 'play') return;
    this.yaw -= x;
    this.pitch = MathUtils.clamp(this.pitch + y, -0.06, 0.72);
    this.distance = MathUtils.clamp(this.distance + zoom * 0.65, 5.8, 12);
  }

  snapBehind(playerPosition: Vector3, yaw = 0): void {
    this.yaw = yaw;
    this.pitch = 0.27;
    this.computePlayDesired(playerPosition, false, false);
    this.camera.position.copy(this.desiredPosition);
    this.lookTarget.copy(this.desiredTarget);
    this.camera.lookAt(this.lookTarget);
  }

  addShake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  private computePlayDesired(playerPosition: Vector3, traversal: boolean, demon: boolean): void {
    const horizontal = Math.cos(this.pitch) * this.distance;
    this.desiredTarget.copy(playerPosition).add(new Vector3(0, 1.75, 0));
    this.desiredPosition.set(
      this.desiredTarget.x + Math.sin(this.yaw) * horizontal,
      this.desiredTarget.y + Math.sin(this.pitch) * this.distance + 0.55,
      this.desiredTarget.z + Math.cos(this.yaw) * horizontal,
    );
    this.world.resolveCollision(this.desiredPosition, 0.32);
    this.camera.fov = MathUtils.lerp(this.camera.fov, traversal ? 59 : demon ? 55 : 52, 0.12);
  }

  private computeCinematicDesired(): void {
    const ultimate = this.shotKind === 'ultimate';
    const distance = ultimate ? 3.45 : 2.28;
    this.shotRight.crossVectors(this.up, this.shotForward).normalize();
    this.cineTarget.copy(this.shotTarget).addScaledVector(this.up, ultimate ? -0.2 : -0.13);
    this.cinePosition.copy(this.shotTarget)
      .addScaledVector(this.shotForward, distance)
      .addScaledVector(this.shotRight, ultimate ? 0.95 : 0.42)
      .addScaledVector(this.up, ultimate ? 0.1 : 0.07);
    this.world.resolveCollision(this.cinePosition, 0.22);
  }

  update(dt: number, time: number, playerPosition: Vector3, traversal: boolean, demon: boolean, shot: CinematicShot | null = null): void {
    this.camera.position.sub(this.shakeOffset);
    if (shot) {
      this.shotKind = shot.kind;
      this.shotTarget.copy(shot.target);
      this.shotForward.copy(shot.forward).setY(0);
      if (this.shotForward.lengthSq() < 0.001) this.shotForward.set(0, 0, 1); else this.shotForward.normalize();
    }
    const wantsShot = Boolean(shot && this.mode === 'play');
    const shotRate = wantsShot ? (this.shotKind === 'ultimate' ? 18 : 6.5) : (this.shotKind === 'ultimate' ? 8 : 4.5);
    this.shotWeight += ((wantsShot ? 1 : 0) - this.shotWeight) * (1 - Math.exp(-dt * shotRate));
    if (this.shotWeight < 0.001 && !wantsShot) this.shotWeight = 0;

    if (this.mode === 'play') {
      this.computePlayDesired(playerPosition, traversal, demon);
      if (this.shotWeight > 0) {
        this.computeCinematicDesired();
        this.desiredPosition.lerp(this.cinePosition, this.shotWeight);
        this.desiredTarget.lerp(this.cineTarget, this.shotWeight);
        this.camera.fov = MathUtils.lerp(this.camera.fov, this.shotKind === 'ultimate' ? 43 : 37, this.shotWeight);
      }
    } else if (this.mode === 'title') {
      this.desiredPosition.set(Math.sin(time * 0.11) * 1.1, 4.5 + Math.sin(time * 0.17) * 0.15, 34);
      this.desiredTarget.set(-4.8, 8.2, -12);
      this.camera.fov = MathUtils.lerp(this.camera.fov, 51, 0.08);
    } else {
      this.desiredPosition.set(Math.sin(time * 0.22) * 0.28, 4.0, 17.7);
      this.desiredTarget.set(0, 2.5, 8);
      this.camera.fov = MathUtils.lerp(this.camera.fov, 45, 0.08);
    }
    this.camera.updateProjectionMatrix();
    const positionBlend = 1 - Math.exp(-dt * (this.mode === 'play' ? 14 : 3.5));
    const targetBlend = 1 - Math.exp(-dt * (this.mode === 'play' ? 18 : 4));
    this.camera.position.lerp(this.desiredPosition, positionBlend);
    this.lookTarget.lerp(this.desiredTarget, targetBlend);
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 3.6);
    if (this.shakeEnabled && this.shakeAmount > 0) {
      const cinematicDamping = 1 - this.shotWeight * 0.78;
      this.shakeOffset.set((Math.random() - 0.5) * this.shakeAmount * 0.22 * cinematicDamping, (Math.random() - 0.5) * this.shakeAmount * 0.18 * cinematicDamping, 0);
    } else this.shakeOffset.set(0, 0, 0);
    this.camera.position.add(this.shakeOffset);
    this.camera.lookAt(this.lookTarget);
    this.focusDistance = this.camera.position.distanceTo(this.lookTarget);
    this.cinematicStrength = this.shotWeight * (this.shotKind === 'ultimate' ? 1 : 0.88);
  }
}

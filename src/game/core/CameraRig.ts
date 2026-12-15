import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { World } from '../world/World';

export type CameraMode = 'title' | 'preview' | 'play';

export class CameraRig {
  yaw = 0;
  pitch = 0.27;
  private distance = 8.4;
  private mode: CameraMode = 'title';
  private shakeAmount = 0;
  private readonly lookTarget = new Vector3(-4.5, 6.5, -10);
  private readonly desiredPosition = new Vector3();
  private readonly desiredTarget = new Vector3();
  private readonly shakeOffset = new Vector3();
  shakeEnabled = true;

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
      this.desiredPosition.set(0, 3.4, 16.4);
      this.desiredTarget.set(0, 1.9, 8);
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
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, time: number, playerPosition: Vector3, traversal: boolean, demon: boolean): void {
    this.camera.position.sub(this.shakeOffset);
    if (this.mode === 'play') {
      this.computePlayDesired(playerPosition, traversal, demon);
    } else if (this.mode === 'title') {
      this.desiredPosition.set(Math.sin(time * 0.11) * 1.1, 4.5 + Math.sin(time * 0.17) * 0.15, 34);
      this.desiredTarget.set(-4.8, 8.2, -12);
      this.camera.fov = MathUtils.lerp(this.camera.fov, 51, 0.08);
      this.camera.updateProjectionMatrix();
    } else {
      this.desiredPosition.set(Math.sin(time * 0.22) * 0.35, 3.45, 16.4);
      this.desiredTarget.set(0, 1.9, 8);
      this.camera.fov = MathUtils.lerp(this.camera.fov, 44, 0.08);
      this.camera.updateProjectionMatrix();
    }
    const positionBlend = 1 - Math.exp(-dt * (this.mode === 'play' ? 14 : 3.5));
    const targetBlend = 1 - Math.exp(-dt * (this.mode === 'play' ? 18 : 4));
    this.camera.position.lerp(this.desiredPosition, positionBlend);
    this.lookTarget.lerp(this.desiredTarget, targetBlend);
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 3.6);
    if (this.shakeEnabled && this.shakeAmount > 0) {
      this.shakeOffset.set((Math.random() - 0.5) * this.shakeAmount * 0.22, (Math.random() - 0.5) * this.shakeAmount * 0.18, 0);
    } else this.shakeOffset.set(0, 0, 0);
    this.camera.position.add(this.shakeOffset);
    this.camera.lookAt(this.lookTarget);
  }
}

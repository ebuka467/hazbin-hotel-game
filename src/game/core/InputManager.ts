import type { ActionName } from '../types';

const KEY_ACTIONS: Record<string, ActionName | undefined> = {
  KeyJ: 'light',
  KeyK: 'heavy',
  KeyE: 'skill',
  KeyQ: 'defense',
  Space: 'jump',
  KeyR: 'ultimate',
  KeyF: 'interact',
};

export interface InputCallbacks {
  onPause: () => void;
  onMap: () => void;
  onMute: () => void;
}

export class InputManager {
  enabled = false;
  sensitivity = 0.75;
  private readonly keys = new Set<string>();
  private readonly pressed = new Set<ActionName>();
  private mouseDX = 0;
  private mouseDY = 0;
  private zoom = 0;
  private dragging = false;
  private virtualX = 0;
  private virtualY = 0;
  private virtualSprint = false;
  private readonly abort = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly callbacks: InputCallbacks) {
    const options = { signal: this.abort.signal };
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape') {
        this.callbacks.onPause();
        return;
      }
      if (event.code === 'Tab') {
        event.preventDefault();
        if (!event.repeat) this.callbacks.onMap();
        return;
      }
      if (event.code === 'KeyM' && !event.repeat) {
        this.callbacks.onMute();
        return;
      }
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
      this.keys.add(event.code);
      const action = KEY_ACTIONS[event.code];
      if (action && !event.repeat) this.pressed.add(action);
    }, options);
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), options);
    window.addEventListener('blur', () => this.reset(), options);
    canvas.addEventListener('mousedown', (event) => {
      if (!this.enabled) return;
      if (event.button === 0) {
        this.pressed.add('light');
        if (document.pointerLockElement !== canvas) void this.capture();
      }
      if (event.button === 2) {
        this.pressed.add('heavy');
        this.dragging = true;
      }
    }, options);
    window.addEventListener('mouseup', (event) => {
      if (event.button === 2) this.dragging = false;
    }, options);
    window.addEventListener('mousemove', (event) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === canvas || this.dragging) {
        this.mouseDX += event.movementX;
        this.mouseDY += event.movementY;
      }
    }, options);
    canvas.addEventListener('wheel', (event) => {
      if (!this.enabled) return;
      event.preventDefault();
      this.zoom += Math.sign(event.deltaY);
    }, { ...options, passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), options);
  }

  async capture(): Promise<void> {
    try {
      await this.canvas.requestPointerLock();
    } catch {
      // Right-drag camera remains available if an embedded preview disallows lock.
    }
  }

  release(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.dragging = false;
  }

  reset(): void {
    this.keys.clear();
    this.pressed.clear();
    this.virtualX = 0;
    this.virtualY = 0;
    this.virtualSprint = false;
  }

  get axes(): { x: number; y: number } {
    const keyboardX = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const keyboardY = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    return { x: keyboardX + this.virtualX, y: keyboardY + this.virtualY };
  }

  get sprinting(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualSprint;
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  setVirtualMove(x: number, y: number, sprint = false): void {
    this.virtualX = x;
    this.virtualY = y;
    this.virtualSprint = sprint;
  }

  trigger(action: ActionName): void {
    this.pressed.add(action);
  }

  consume(action: ActionName): boolean {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  consumeLook(): { x: number; y: number; zoom: number } {
    const scale = this.sensitivity * 0.0024;
    const result = { x: this.mouseDX * scale, y: this.mouseDY * scale, zoom: this.zoom };
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.zoom = 0;
    return result;
  }

  dispose(): void {
    this.release();
    this.abort.abort();
  }
}

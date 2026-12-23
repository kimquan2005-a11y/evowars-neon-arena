import { normAngle } from '../shared/constants';
import type { PlayerSnapshot, Snapshot } from '../shared/types';
import type { Camera } from '../core/Camera';
import type { LocalInputFrame } from '../network/RoomSession';
import type { TouchControls } from './TouchControls';

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
]);

const SPRINT_KEYS = new Set(['ShiftLeft', 'ShiftRight', 'KeyK']);
/** Giữ Shift/K lâu hơn ngưỡng này → Tăng tốc; nhả sớm hơn → Lướt. */
const SPRINT_TAP_MS = 280;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function isEnemy(p: PlayerSnapshot, localId: string): boolean {
  return p.id !== localId && p.alive && !p.eliminated;
}

/**
 * Unified input layer for PC (WASD/arrows + mouse aim/attack + Space/Shift dash)
 * and mobile (TouchControls joystick + attack + dash). Produces the exact
 * `LocalInputFrame` the session sends to the authority.
 */
export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly touch: TouchControls | null;
  private readonly keys = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private hasMouse = false;
  private mouseDown = false;
  private dashQueued = false;
  private dashSeq = 0;
  private shiftCode: string | null = null;
  private shiftSprinting = false;
  private shiftTimer: number | null = null;
  private lastAim = 0;
  private enabled = false;
  private touchMode = false;
  private readonly frame: LocalInputFrame = { moveX: 0, moveY: 0, aim: 0, attack: false, dashSeq: 0 };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (MOVE_KEYS.has(e.code)) {
      this.keys.add(e.code);
      if (this.enabled && e.code.startsWith('Arrow')) e.preventDefault();
      return;
    }
    if (e.code === 'Space') {
      if (this.enabled) {
        if (!e.repeat) this.dashQueued = true;
        e.preventDefault();
      }
      return;
    }
    if (SPRINT_KEYS.has(e.code)) {
      if (e.repeat) return;
      this.shiftCode = e.code;
      this.shiftSprinting = false;
      if (this.shiftTimer !== null) window.clearTimeout(this.shiftTimer);
      this.shiftTimer = window.setTimeout(() => {
        this.shiftTimer = null;
        if (this.shiftCode === e.code) this.shiftSprinting = true;
      }, SPRINT_TAP_MS);
      if (this.enabled) e.preventDefault();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === this.shiftCode) {
      const wasSprinting = this.shiftSprinting;
      if (this.shiftTimer !== null) {
        window.clearTimeout(this.shiftTimer);
        this.shiftTimer = null;
      }
      this.shiftCode = null;
      this.shiftSprinting = false;
      // Nhả sớm (tap) → Lướt; giữ lâu → Tăng tốc (đã tốn EXP khi đang giữ).
      if (this.enabled && !wasSprinting) this.dashQueued = true;
    }
  };

  private readonly onBlur = (): void => {
    this.reset();
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    const r = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - r.left;
    this.mouseY = e.clientY - r.top;
    this.hasMouse = true;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    e.preventDefault();
    this.onPointerMove(e);
    this.mouseDown = true;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    if (e.button === 0) this.mouseDown = false;
  };

  constructor(canvas: HTMLCanvasElement, touch: TouchControls | null) {
    this.canvas = canvas;
    this.touch = touch;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.mouseDown = false;
      this.dashQueued = false;
      this.keys.clear();
      this.shiftCode = null;
      this.shiftSprinting = false;
      if (this.shiftTimer !== null) {
        window.clearTimeout(this.shiftTimer);
        this.shiftTimer = null;
      }
    }
  }

  setTouchMode(on: boolean): void {
    this.touchMode = on;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  get usingTouch(): boolean {
    return this.touchMode;
  }

  reset(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.dashQueued = false;
    this.shiftCode = null;
    this.shiftSprinting = false;
    if (this.shiftTimer !== null) {
      window.clearTimeout(this.shiftTimer);
      this.shiftTimer = null;
    }
    this.touch?.reset();
  }

  private nearestEnemy(snap: Snapshot, localId: string, px: number, py: number, maxDist: number): PlayerSnapshot | null {
    let best: PlayerSnapshot | null = null;
    let bestD = maxDist * maxDist;
    for (let i = 0; i < snap.players.length; i++) {
      const q = snap.players[i]!;
      if (!isEnemy(q, localId)) continue;
      const dx = q.x - px;
      const dy = q.y - py;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best;
  }

  /** Build the current input frame. Returns a reused object (do not retain). */
  build(camera: Camera, snap: Snapshot | null, localId: string): LocalInputFrame {
    const f = this.frame;
    if (!this.enabled || !snap) {
      f.moveX = 0;
      f.moveY = 0;
      f.aim = this.lastAim;
      f.attack = false;
      f.dashSeq = this.dashSeq;
      f.sprint = false;
      return f;
    }

    const local = snap.players.find((p) => p.id === localId) ?? null;
    const px = local?.x ?? 0;
    const py = local?.y ?? 0;

    // ── Movement ──────────────────────────────────────────────────────────────
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    const klen = Math.hypot(mx, my);
    if (klen > 1) {
      mx /= klen;
      my /= klen;
    }
    const touch = this.touch;
    if (touch && touch.stickActive && (touch.moveX !== 0 || touch.moveY !== 0)) {
      mx = touch.moveX;
      my = touch.moveY;
    }
    f.moveX = mx;
    f.moveY = my;
    // Giữ Shift/K (PC) hoặc giữ nút LƯỚT (mobile) → Tăng tốc tốn EXP/giây.
    f.sprint = this.shiftSprinting || (touch?.sprintHeld ?? false);

    // ── Aim ───────────────────────────────────────────────────────────────────
    const stickLen = Math.hypot(touch?.moveX ?? 0, touch?.moveY ?? 0);
    const stickAiming = this.touchMode && touch !== null && touch.stickActive && stickLen > 0.12;
    const mouseUsable = this.hasMouse && !stickAiming;
    let aim = this.lastAim;
    if (mouseUsable) {
      const w = camera.screenToWorld(this.mouseX, this.mouseY);
      const dx = w.x - px;
      const dy = w.y - py;
      if (dx * dx + dy * dy > 9) aim = Math.atan2(dy, dx);
    } else if (stickAiming && touch) {
      aim = Math.atan2(touch.moveY, touch.moveX);
      // Light touch aim assist while attacking: snap to a very close enemy.
      if (touch.attackHeld) {
        const near = this.nearestEnemy(snap, localId, px, py, 150);
        if (near) aim = Math.atan2(near.y - py, near.x - px);
      }
    } else {
      // No mouse / idle joystick on touch: face the nearest enemy.
      const near = this.nearestEnemy(snap, localId, px, py, 620);
      if (near) aim = Math.atan2(near.y - py, near.x - px);
    }
    this.lastAim = normAngle(aim);
    f.aim = this.lastAim;

    // ── Attack & dash ─────────────────────────────────────────────────────────
    let attack = this.mouseDown;
    if (this.touchMode && touch && touch.attackHeld) attack = true;
    f.attack = attack;

    let dash = this.dashQueued;
    this.dashQueued = false;
    if (touch && this.touchMode && touch.consumeDash()) dash = true;
    if (dash) this.dashSeq = (this.dashSeq + 1) % 2_000_000_000;
    f.dashSeq = this.dashSeq;
    return f;
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    if (this.shiftTimer !== null) window.clearTimeout(this.shiftTimer);
  }
}

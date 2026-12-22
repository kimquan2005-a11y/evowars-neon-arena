import { clamp } from '../shared/constants';
import { el } from './dom';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(paths: string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.6');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
  }
  return svg;
}

function vibrate(ms: number): void {
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* haptics unsupported */
  }
}

const DEAD_ZONE = 0.12;

/**
 * Mobile touch layer: dynamic-origin virtual joystick on the left half,
 * hold-to-attack + dash buttons on the right. Pointer Events only; every
 * finger is tracked by its pointerId so multi-touch never interferes.
 */
export class TouchControls {
  readonly root: HTMLDivElement;
  private readonly zone: HTMLDivElement;
  private readonly base: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly attackBtn: HTMLButtonElement;
  private readonly dashBtn: HTMLButtonElement;
  private readonly dashCdText: HTMLSpanElement;

  private visible = false;
  private joyPointer: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private readonly attackPointers = new Set<number>();
  private keyboardAttack = false;
  private dashQueued = false;
  private lastDashRatio = -1;
  private lastDashText = '';
  private dashReady = false;

  moveX = 0;
  moveY = 0;
  stickActive = false;

  constructor(host: HTMLElement) {
    this.root = el('div', 'touch-controls hidden');
    this.root.id = 'touch-controls';

    this.zone = el('div', 'touch-joy-zone');
    this.zone.id = 'touch-joy-zone';
    this.base = el('div', 'joy-base');
    this.knob = el('div', 'joy-knob');
    this.base.appendChild(this.knob);
    this.zone.appendChild(this.base);
    this.root.appendChild(this.zone);

    const actions = el('div', 'touch-actions');

    this.dashBtn = el('button', 'touch-btn touch-dash') as HTMLButtonElement;
    this.dashBtn.type = 'button';
    this.dashBtn.setAttribute('aria-label', 'Lướt (dash)');
    this.dashBtn.appendChild(svgIcon(['M6 8 L13 16 L6 24', 'M13 8 L20 16 L13 24', 'M20 8 L27 16 L20 24']));
    const dashLabel = el('span', 'touch-btn-label', 'LƯỚT');
    this.dashBtn.appendChild(dashLabel);
    this.dashCdText = el('span', 'touch-cd-text');
    this.dashCdText.setAttribute('aria-hidden', 'true');
    this.dashBtn.appendChild(this.dashCdText);

    this.attackBtn = el('button', 'touch-btn touch-attack') as HTMLButtonElement;
    this.attackBtn.type = 'button';
    this.attackBtn.setAttribute('aria-label', 'Chém');
    this.attackBtn.appendChild(svgIcon([
      'M7 25 C 10 13, 18 7, 27 6',
      'M11 26 C 15 17, 21 12, 28 11',
      'M5 21 L 11 27',
    ]));
    const atkLabel = el('span', 'touch-btn-label', 'CHÉM');
    this.attackBtn.appendChild(atkLabel);

    actions.appendChild(this.dashBtn);
    actions.appendChild(this.attackBtn);
    this.root.appendChild(actions);
    host.appendChild(this.root);

    this.bindJoystick();
    this.bindAttack();
    this.bindDash();
  }

  // ── Joystick ────────────────────────────────────────────────────────────────
  private joyRadius(): number {
    return Math.min(64, Math.max(40, window.innerWidth * 0.14));
  }

  private bindJoystick(): void {
    this.zone.addEventListener('pointerdown', (e) => {
      if (!this.visible) return;
      if (this.joyPointer !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      this.joyPointer = e.pointerId;
      try { this.zone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const R = this.joyRadius();
      const pad = R + 26;
      const zr = this.zone.getBoundingClientRect();
      const x = clamp(e.clientX, zr.left + pad, zr.right - pad);
      const y = clamp(e.clientY, zr.top + pad, zr.bottom - pad);
      this.joyOriginX = x;
      this.joyOriginY = y;
      this.base.style.left = `${x}px`;
      this.base.style.top = `${y}px`;
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.root.classList.add('stick-on');
      this.stickActive = true;
      this.moveX = 0;
      this.moveY = 0;
    });

    this.zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointer) return;
      e.preventDefault();
      const R = this.joyRadius();
      let dx = e.clientX - this.joyOriginX;
      let dy = e.clientY - this.joyOriginY;
      const len = Math.hypot(dx, dy);
      if (len > R) {
        dx = (dx / len) * R;
        dy = (dy / len) * R;
      }
      this.knob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
      const nx = dx / R;
      const ny = dy / R;
      const nlen = Math.hypot(nx, ny);
      if (nlen < DEAD_ZONE) {
        this.moveX = 0;
        this.moveY = 0;
        this.stickActive = true;
      } else {
        const scaled = Math.min(1, (nlen - DEAD_ZONE) / (1 - DEAD_ZONE)) / nlen;
        this.moveX = nx * scaled;
        this.moveY = ny * scaled;
        this.stickActive = true;
      }
    });

    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.joyPointer) return;
      this.joyPointer = null;
      this.moveX = 0;
      this.moveY = 0;
      this.stickActive = false;
      this.root.classList.remove('stick-on');
      this.knob.style.transform = 'translate(-50%, -50%)';
    };
    this.zone.addEventListener('pointerup', end);
    this.zone.addEventListener('pointercancel', end);
    this.zone.addEventListener('lostpointercapture', end);
    this.zone.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ── Attack button (hold for repeated attacks) ───────────────────────────────
  private syncAttackVisual(): void {
    this.attackBtn.classList.toggle('is-held', this.attackPointers.size > 0 || this.keyboardAttack);
  }

  private bindAttack(): void {
    this.attackBtn.addEventListener('pointerdown', (e) => {
      if (!this.visible) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      this.attackPointers.add(e.pointerId);
      try { this.attackBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      vibrate(8);
      this.syncAttackVisual();
    });
    const release = (e: PointerEvent): void => {
      if (this.attackPointers.delete(e.pointerId)) this.syncAttackVisual();
    };
    this.attackBtn.addEventListener('pointerup', release);
    this.attackBtn.addEventListener('pointercancel', release);
    this.attackBtn.addEventListener('lostpointercapture', release);
    this.attackBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    // Keyboard accessibility when the button is focused (Enter / Space).
    this.attackBtn.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      this.keyboardAttack = true;
      this.syncAttackVisual();
    });
    this.attackBtn.addEventListener('keyup', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      this.keyboardAttack = false;
      this.syncAttackVisual();
    });
    this.attackBtn.addEventListener('blur', () => {
      this.keyboardAttack = false;
      this.syncAttackVisual();
    });
  }

  // ── Dash button (one dash per tap) ──────────────────────────────────────────
  private queueDash(): void {
    this.dashQueued = true;
    vibrate(10);
    this.dashBtn.classList.add('is-pressed');
    window.setTimeout(() => this.dashBtn.classList.remove('is-pressed'), 140);
  }

  private bindDash(): void {
    this.dashBtn.addEventListener('pointerdown', (e) => {
      if (!this.visible) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (this.dashReady) this.queueDash();
    });
    this.dashBtn.addEventListener('click', (e) => {
      // Keyboard activation (detail === 0 means Enter/Space click, not pointer).
      if (e.detail === 0 && this.dashReady) this.queueDash();
    });
    this.dashBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ── Public API ──────────────────────────────────────────────────────────────
  get attackHeld(): boolean {
    return this.attackPointers.size > 0 || this.keyboardAttack;
  }

  consumeDash(): boolean {
    const q = this.dashQueued;
    this.dashQueued = false;
    return q;
  }

  setVisible(v: boolean): void {
    if (this.visible === v) return;
    this.visible = v;
    this.root.classList.toggle('hidden', !v);
    if (!v) this.reset();
  }

  updateCooldown(dashCd: number, maxCd: number): void {
    const ratio = maxCd > 0 ? clamp(dashCd / maxCd, 0, 1) : 0;
    const ready = dashCd <= 0.05;
    if (ready !== this.dashReady) {
      this.dashReady = ready;
      this.dashBtn.classList.toggle('is-ready', ready);
    }
    const rounded = Math.round(ratio * 50) / 50;
    if (rounded !== this.lastDashRatio) {
      this.lastDashRatio = rounded;
      this.dashBtn.style.setProperty('--cd', rounded.toFixed(2));
    }
    const text = ready ? '' : dashCd.toFixed(1);
    if (text !== this.lastDashText) {
      this.lastDashText = text;
      this.dashCdText.textContent = text;
      this.dashBtn.setAttribute('aria-label', ready ? 'Lướt (sẵn sàng)' : `Lướt (còn ${text} giây)`);
    }
  }

  reset(): void {
    this.joyPointer = null;
    this.moveX = 0;
    this.moveY = 0;
    this.stickActive = false;
    this.attackPointers.clear();
    this.keyboardAttack = false;
    this.dashQueued = false;
    this.root.classList.remove('stick-on');
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.syncAttackVisual();
  }
}

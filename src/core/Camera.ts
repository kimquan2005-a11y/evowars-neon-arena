import { ARENA_RADIUS, clamp, lerp } from '../shared/constants';
import { getTierBalance } from '../shared/balance';

/**
 * Top-down follow camera with smooth lerp, tier-based zoom-out and trauma shake.
 * Pure math: coordinates are world units centered at (0, 0); screen origin is top-left.
 */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  viewportW = 1280;
  viewportH = 720;
  shakeX = 0;
  shakeY = 0;
  private baseZoom = 1;
  private zoomFactor = 1;
  private zoomPunch = 0;
  private shakeTrauma = 0;
  private shakeSeed = 0;
  private lookCurX = 0;
  private lookCurY = 0;

  setViewport(w: number, h: number): void {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
    // Show ~1150x900 world units on desktop; keep characters readable on phones.
    this.baseZoom = clamp(Math.min(this.viewportW / 1150, this.viewportH / 900), 0.56, 1.14);
    this.zoom = this.baseZoom * this.zoomFactor;
  }

  /** Tier-based zoom-out from the evolution profile (smoothly lerped in follow). */
  static zoomFactorFor(tier: number): number {
    return getTierBalance(tier).cameraZoom;
  }

  /** Brief evolve zoom-out punch; decays smoothly back to the tier zoom. */
  punchZoom(amount: number): void {
    this.zoomPunch = Math.max(this.zoomPunch, amount);
  }

  snapTo(x: number, y: number, tier = 0): void {
    this.x = x;
    this.y = y;
    this.lookCurX = 0;
    this.lookCurY = 0;
    this.zoomFactor = Camera.zoomFactorFor(tier);
    this.zoomPunch = 0;
    this.zoom = this.baseZoom * this.zoomFactor;
    this.clampToArena();
  }

  /** Follow a target. `lookX/lookY` nudge the view toward aim/motion (smoothed). */
  follow(tx: number, ty: number, tier: number, dt: number, lookX = 0, lookY = 0): void {
    const targetZoomFactor = Camera.zoomFactorFor(tier);
    this.zoomFactor = lerp(this.zoomFactor, targetZoomFactor, 1 - Math.exp(-2.8 * dt));
    this.zoomPunch = lerp(this.zoomPunch, 0, 1 - Math.exp(-4.2 * dt));
    const targetZoom = this.baseZoom * Math.max(0.55, this.zoomFactor - this.zoomPunch);
    this.zoom = lerp(this.zoom, targetZoom, 1 - Math.exp(-5.5 * dt));

    // Smooth the look-ahead separately so aim swings never jerk the camera.
    const lk = 1 - Math.exp(-4.5 * dt);
    this.lookCurX = lerp(this.lookCurX, lookX, lk);
    this.lookCurY = lerp(this.lookCurY, lookY, lk);
    const desiredX = tx + this.lookCurX;
    const desiredY = ty + this.lookCurY;
    // Frame-rate independent critically-damped feel: quick enough to stay glued
    // to the predicted fighter, soft enough to hide snapshot corrections.
    const t = 1 - Math.exp(-11 * dt);
    this.x = lerp(this.x, desiredX, t);
    this.y = lerp(this.y, desiredY, t);
    this.clampToArena();
    this.updateShake(dt);
  }

  /** Add screen shake; trauma is clamped so effects stay readable. */
  addShake(amount: number): void {
    this.shakeTrauma = clamp(this.shakeTrauma + amount, 0, 1);
  }

  private updateShake(dt: number): void {
    if (this.shakeTrauma <= 0.001) {
      this.shakeTrauma = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      return;
    }
    this.shakeSeed += dt * 61;
    const amp = this.shakeTrauma * this.shakeTrauma * 22;
    this.shakeX = Math.sin(this.shakeSeed * 1.7) * amp + Math.sin(this.shakeSeed * 3.1) * amp * 0.4;
    this.shakeY = Math.cos(this.shakeSeed * 2.3) * amp + Math.sin(this.shakeSeed * 4.7) * amp * 0.35;
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
  }

  private clampToArena(): void {
    const halfW = this.viewportW / (2 * this.zoom);
    const halfH = this.viewportH / (2 * this.zoom);
    // Let the camera peek slightly past the neon rim so the boundary reads well.
    const maxX = Math.max(0, ARENA_RADIUS - halfW + 130);
    const maxY = Math.max(0, ARENA_RADIUS - halfH + 130);
    this.x = clamp(this.x, -maxX, maxX);
    this.y = clamp(this.y, -maxY, maxY);
  }

  applyTransform(ctx: CanvasRenderingContext2D): void {
    ctx.translate(this.viewportW / 2 + this.shakeX, this.viewportH / 2 + this.shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.viewportW / 2 - this.shakeX) / this.zoom + this.x,
      y: (sy - this.viewportH / 2 - this.shakeY) / this.zoom + this.y,
    };
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - this.x) * this.zoom + this.viewportW / 2 + this.shakeX,
      y: (wy - this.y) * this.zoom + this.viewportH / 2 + this.shakeY,
    };
  }

  /** Visible world rect (for culling VFX/players). */
  getViewBounds(pad = 80): { left: number; right: number; top: number; bottom: number } {
    const halfW = this.viewportW / (2 * this.zoom) + pad;
    const halfH = this.viewportH / (2 * this.zoom) + pad;
    return { left: this.x - halfW, right: this.x + halfW, top: this.y - halfH, bottom: this.y + halfH };
  }
}

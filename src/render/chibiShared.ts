import type { EvolutionTier } from '../shared/evolution';
import { TAU } from './RenderUtils';

export type Mood = 'calm' | 'happy' | 'attack' | 'surprised' | 'excited';

/** Per-frame render state shared by the head/body/accent drawers. */
export interface Look {
  tier: number;
  /** Scaled visual radius (already includes pop/evolve animation). */
  R: number;
  time: number;
  evo: EvolutionTier;
  primary: string;
  secondary: string;
  gem: string;
  trail: string;
  mood: Mood;
  moving: boolean;
  /** Normalised run cycle phase (increasing with time, faster while moving). */
  runPhase: number;
  /** Pupil offset in local px (tracks aim / movement). */
  lookX: number;
  lookY: number;
  /** 0..1 attack emphasis (windup → active). */
  attackK: number;
  /** 0..1 eye openness (1 = open, ~0.1 = blink). */
  blink: number;
  /** Head centre local y and head radius (cached for helpers). */
  hy: number;
  hr: number;
}

/** Adds a 4/5/8-point star to the current path (no allocations). */
export function starPath(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  spikes: number, outer: number, inner: number,
  rot = 0,
): void {
  ctx.moveTo(cx + Math.cos(rot - Math.PI / 2) * outer, cy + Math.sin(rot - Math.PI / 2) * outer);
  const step = Math.PI / spikes;
  for (let i = 0; i < spikes; i++) {
    const a0 = rot - Math.PI / 2 + step * (i * 2 + 1);
    const a1 = rot - Math.PI / 2 + step * (i * 2 + 2);
    ctx.lineTo(cx + Math.cos(a0) * inner, cy + Math.sin(a0) * inner);
    ctx.lineTo(cx + Math.cos(a1) * outer, cy + Math.sin(a1) * outer);
  }
  ctx.closePath();
}

/** Adds a chubby heart to the current path. */
export function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.moveTo(cx, cy + s * 0.86);
  ctx.bezierCurveTo(cx - s * 1.2, cy + s * 0.08, cx - s * 0.86, cy - s * 0.86, cx, cy - s * 0.24);
  ctx.bezierCurveTo(cx + s * 0.86, cy - s * 0.86, cx + s * 1.2, cy + s * 0.08, cx, cy + s * 0.86);
  ctx.closePath();
}

/** Adds a circle to the current path. */
export function circlePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.moveTo(cx + r, cy);
  ctx.arc(cx, cy, r, 0, TAU);
}

/** Soft ellipse fill. */
export function fillEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, rx: number, ry: number,
  fill: string | CanvasGradient, rot = 0,
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Inner-ear / gem diamond (4-point kite). */
export function diamondPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number): void {
  ctx.moveTo(cx, cy - h);
  ctx.lineTo(cx + w, cy);
  ctx.lineTo(cx, cy + h);
  ctx.lineTo(cx - w, cy);
  ctx.closePath();
}

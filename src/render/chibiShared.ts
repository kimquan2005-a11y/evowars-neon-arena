import { MAX_TIER } from '../shared/balance';
import type { EvolutionTier } from '../shared/evolution';
import { INK, WHITE, darken, lighten, mixHex, withAlpha } from './palette';
import { TAU } from './RenderUtils';

export type Mood = 'calm' | 'happy' | 'attack' | 'surprised' | 'excited';

/** Per-frame render state shared by the head/body/accent drawers. */
export interface Look {
  tier: number;
  /** Scaled visual radius (already includes pop/evolve animation and visual tier grandeur). */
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

/** Normalized 0..1 evolution progress across all 30 tiers. */
export function tierProgress(tier: number): number {
  return Math.max(0, Math.min(1, tier / Math.max(1, MAX_TIER)));
}

/**
 * Purely visual progressive grandeur boost applied on top of `evolution.scale`
 * so each tier up feels noticeably bigger and more imposing (collision hitboxes stay untouched).
 */
export function tierVisualBoost(tier: number): number {
  return 1 + tierProgress(tier) * 0.24;
}

/** Subtle weapon grandeur multiplier that grows smoothly from tier 1 → tier 30. */
export function tierWeaponBoost(tier: number): number {
  return 0.92 + tierProgress(tier) * 0.36;
}

/** Luminous cel-shaded anime skin palette subtly harmonized to the active character theme. */
export function animeSkinPalette(primary: string, secondary: string): {
  base: string;
  mid: string;
  shadow: string;
  blush: string;
  specular: string;
} {
  return {
    base: mixHex('#fff1ea', lighten(primary, 0.8), 0.1),
    mid: mixHex('#f8dcd2', primary, 0.08),
    shadow: mixHex('#dfafba', secondary, 0.18),
    blush: '#ff8da6',
    specular: '#ffffff',
  };
}

/** Harmonious colored dark lineart instead of harsh thick pure-black cartoon ink. */
export function lineColor(secondary: string, primary: string, alpha = 0.88): string {
  const base = mixHex(INK, darken(secondary, 0.32), 0.55);
  return withAlpha(mixHex(base, primary, 0.08), alpha);
}

/** Crisp scaled line width that stays refined even on huge Tier 12 forms. */
export function refinedLineWidth(R: number, ratio = 0.036, min = 1.15, max = 3.2): number {
  return Math.max(min, Math.min(max, R * ratio));
}

/** Apply refined colored stroke to the current path. */
export function strokeRefined(
  ctx: CanvasRenderingContext2D,
  secondary: string,
  primary: string,
  R: number,
  ratio = 0.036,
  alpha = 0.86,
): void {
  ctx.strokeStyle = lineColor(secondary, primary, alpha);
  ctx.lineWidth = refinedLineWidth(R, ratio);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** Subtle rim highlight stroke (top-left key light / bottom-right bounce). */
export function strokeRim(
  ctx: CanvasRenderingContext2D,
  color: string,
  R: number,
  ratio = 0.022,
  alpha = 0.55,
): void {
  ctx.strokeStyle = withAlpha(lighten(color, 0.45), alpha);
  ctx.lineWidth = Math.max(0.8, Math.min(2.2, R * ratio));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** Subtle specular glint sweep for gems, shields, and polished armor plates. */
export function drawSpecularArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startAngle: number,
  endAngle: number,
  width: number,
  alpha = 0.5,
  color = WHITE,
): void {
  ctx.save();
  ctx.strokeStyle = withAlpha(color, alpha);
  ctx.lineWidth = Math.max(0.9, width);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, startAngle, endAngle);
  ctx.stroke();
  ctx.restore();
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

/** Adds a sharp faceted sparkle cross (delicate anime star glint). */
export function drawTwinkle(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  size: number,
  color: string,
  alpha = 0.85,
  rot = 0,
): void {
  ctx.save();
  ctx.fillStyle = withAlpha(color, alpha);
  ctx.beginPath();
  starPath(ctx, cx, cy, 4, size, size * 0.18, rot);
  ctx.fill();
  ctx.restore();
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

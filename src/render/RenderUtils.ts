import { withAlpha } from './palette';

export const TAU = Math.PI * 2;

const glowCache = new Map<string, HTMLCanvasElement>();
const GLOW_SIZE = 96;

// ── Cache gradient (tránh tạo CanvasGradient mỗi frame cho từng thực thể) ─────
const gradientCache = new Map<string, CanvasGradient>();
const GRADIENT_CACHE_LIMIT = 512;

export type GradientStop = readonly [offset: number, color: string];

function gradientKey(id: string, coords: number[], stops: ReadonlyArray<GradientStop>): string {
  let key = id;
  for (let i = 0; i < coords.length; i++) key += `|${coords[i]!.toFixed(2)}`;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]!;
    key += `|${s[0]}:${s[1]}`;
  }
  return key;
}

function cacheGradient(key: string, make: () => CanvasGradient): CanvasGradient {
  const hit = gradientCache.get(key);
  if (hit) return hit;
  if (gradientCache.size >= GRADIENT_CACHE_LIMIT) gradientCache.clear();
  const g = make();
  gradientCache.set(key, g);
  return g;
}

/** Linear gradient dùng lại theo (id, toạ độ local, màu) — không tạo mới mỗi frame. */
export function cachedLinearGradient(
  ctx: CanvasRenderingContext2D,
  id: string,
  x0: number, y0: number, x1: number, y1: number,
  stops: ReadonlyArray<GradientStop>,
): CanvasGradient {
  const key = gradientKey(`L:${id}`, [x0, y0, x1, y1], stops);
  return cacheGradient(key, () => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i]![0], stops[i]![1]);
    return g;
  });
}

/** Radial gradient dùng lại theo (id, toạ độ local, màu). */
export function cachedRadialGradient(
  ctx: CanvasRenderingContext2D,
  id: string,
  x0: number, y0: number, r0: number,
  x1: number, y1: number, r1: number,
  stops: ReadonlyArray<GradientStop>,
): CanvasGradient {
  const key = gradientKey(`R:${id}`, [x0, y0, r0, x1, y1, r1], stops);
  return cacheGradient(key, () => {
    const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
    for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i]![0], stops[i]![1]);
    return g;
  });
}

/**
 * Pre-rendered radial glow sprite (white core → colored halo → transparent).
 * Drawn with `globalCompositeOperation = 'lighter'` for cheap additive bloom.
 */
export function getGlowSprite(color: string): HTMLCanvasElement {
  const cached = glowCache.get(color);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = GLOW_SIZE;
  c.height = GLOW_SIZE;
  const g = c.getContext('2d');
  if (g) {
    const half = GLOW_SIZE / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.72)');
    grad.addColorStop(0.3, withAlpha(color, 0.82));
    grad.addColorStop(0.58, withAlpha(color, 0.26));
    grad.addColorStop(1, withAlpha(color, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  }
  glowCache.set(color, c);
  return c;
}

/** Additive glow blob. Preserves the caller's composite mode and alpha. */
export function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 1,
): void {
  if (radius <= 0 || alpha <= 0.003) return;
  const sprite = getGlowSprite(color);
  const prevAlpha = ctx.globalAlpha;
  const prevComp = ctx.globalCompositeOperation;
  ctx.globalAlpha = prevAlpha * Math.max(0, Math.min(1, alpha));
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = prevAlpha;
  ctx.globalCompositeOperation = prevComp;
}

const rgbGlowCache = new Map<number, HTMLCanvasElement>();

function getGlowSpriteRGB(r: number, g: number, b: number): HTMLCanvasElement {
  const key = (r << 16) | (g << 8) | b;
  const cached = rgbGlowCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = GLOW_SIZE;
  c.height = GLOW_SIZE;
  const ctx = c.getContext('2d');
  if (ctx) {
    const half = GLOW_SIZE / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.72)');
    grad.addColorStop(0.3, `rgba(${r},${g},${b},0.82)`);
    grad.addColorStop(0.58, `rgba(${r},${g},${b},0.26)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  }
  rgbGlowCache.set(key, c);
  return c;
}

/** Additive soft glow from rgb components (used by pooled particles). */
export function drawGlowRGB(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
): void {
  if (radius <= 0 || alpha <= 0.003) return;
  const sprite = getGlowSpriteRGB(r, g, b);
  const prevAlpha = ctx.globalAlpha;
  const prevComp = ctx.globalCompositeOperation;
  ctx.globalAlpha = prevAlpha * Math.max(0, Math.min(1, alpha));
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = prevAlpha;
  ctx.globalCompositeOperation = prevComp;
}

export function polygonPath(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number]>): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
}

export function fillPolygon(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string | CanvasGradient,
): void {
  polygonPath(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokePolygon(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  stroke: string,
  width: number,
): void {
  polygonPath(ctx, pts);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export const FONT_STACK = "'Be Vietnam Pro', 'Segoe UI', system-ui, -apple-system, 'Noto Sans', Roboto, sans-serif";

export function setGameFont(ctx: CanvasRenderingContext2D, size: number, weight = 700): void {
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
}

import { getTierBalance } from '../shared/balance';
import { EVOLUTIONS, getEvolution } from '../shared/evolution';
import { CYAN, GOLD, INK, MAGENTA, WHITE, withAlpha } from './palette';
import { TAU, drawGlow, setGameFont } from './RenderUtils';
import { drawTwinkle, tierVisualBoost } from './chibiShared';
import { CHARACTER_RENDER_SCALE, drawPlayer, type PlayerVisual } from './drawPlayer';

type Ctx = CanvasRenderingContext2D;

const PREVIEW_VISUAL: PlayerVisual = {
  x: 0, y: 0, angle: 0.3, weaponAngle: 0.55,
  tier: 0, color: '#3ef2ff', aura: '#3ef2ff',
  atk: 'idle', atkProg: 0, atkAngle: 0.55, atkDir: 1,
  dashActive: false, invuln: false, hit: false, buffs: {}, slow: 0, alive: true,
  moving: false, evolveT: 0, evolvePower: 0, cheerT: 0,
};

/** Pick a timestamp where the chibi's eyes are wide open (blink cycle stays well above blink dip). */
function openEyeTime(tier: number): number {
  const cycle = (0.95 - tier * 0.41 + 3.4 * 4) % 3.4;
  return cycle / 0.72;
}

export interface ChibiIconOptions {
  /** Extra accent aura color (profile color). */
  accent?: string;
  /** Optional aura ring color (separate from body color). */
  aura?: string;
  /** Draw bright halo behind the figure + pedestal ring under the feet. */
  portrait?: boolean;
  /** Slight facing angle (radians); defaults to 3/4 right. */
  facing?: number;
  /** Derive character body/secondary colors directly from `accent` (crisp lobby avatars, no muddy wash). */
  tint?: boolean;
  /** Scale lower tiers slightly smaller and higher tiers grander so the evolution strip shows growth. */
  tierScaleProgress?: boolean;
}

/**
 * Renders a single procedural character into a small canvas (menu evolution strip, profile card,
 * lobby avatar). Preserves crisp eyes, armor sheen and aura glow at any DPR up to 2.
 */
export function drawChibiIcon(canvas: HTMLCanvasElement, tier: number, sizeCss: number, opts: ChibiIconOptions = {}): void {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const size = Math.max(1, Math.floor(sizeCss * dpr));
  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  drawChibiInto(ctx, tier, size, size, opts);
}

function drawChibiInto(ctx: Ctx, tier: number, w: number, h: number, opts: ChibiIconOptions): void {
  const maxTier = Math.max(1, EVOLUTIONS.length - 1);
  const clampedTier = Math.max(0, Math.min(maxTier, Math.floor(tier)));
  const evo = getEvolution(clampedTier);
  const bal = getTierBalance(clampedTier);
  const facing = -Math.PI / 2 + (opts.facing ?? 0.24);
  const cx = w * 0.5;
  const cy = h * (opts.portrait ? 0.56 : 0.58);
  const rWorld = bal.radius * CHARACTER_RENDER_SCALE * tierVisualBoost(clampedTier);

  // When `tierScaleProgress` is set, Cấp 1 frames modestly and Cấp 30 bursts heroically.
  let fillRatio = opts.portrait ? 0.225 : 0.23;
  if (opts.tierScaleProgress) {
    const t01 = clampedTier / maxTier;
    fillRatio = 0.175 + t01 * 0.055;
  } else if (clampedTier >= Math.floor(maxTier * 0.72)) {
    // Give colossal late-tier wings/halos/crowns clean breathing room inside square portraits.
    fillRatio *= 0.83;
  } else if (clampedTier >= Math.floor(maxTier * 0.45)) {
    fillRatio *= 0.90;
  }
  const z = (Math.min(w, h) * fillRatio) / rWorld;
  const accent = opts.accent ?? evo.primary;
  const auraColor = opts.aura ?? opts.accent ?? evo.trail;

  // Soft backlit atmospheric pedestal glow.
  if (opts.portrait) {
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    const bg = ctx.createRadialGradient(0, -h * 0.08, w * 0.03, 0, 0, w * 0.52);
    bg.addColorStop(0, withAlpha(accent, 0.42));
    bg.addColorStop(0.55, withAlpha(auraColor, 0.18));
    bg.addColorStop(1, withAlpha(INK, 0));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, w * 0.5, h * 0.52, w * 0.44, auraColor, 0.26);
    if (clampedTier >= Math.floor(maxTier * 0.5)) {
      drawTwinkle(ctx, w * 0.22, h * 0.24, w * 0.075, clampedTier >= maxTier - 2 ? CYAN : GOLD, 0.72, 0.4);
      drawTwinkle(ctx, w * 0.78, h * 0.22, w * 0.06, clampedTier >= maxTier - 2 ? MAGENTA : WHITE, 0.72, 0.9);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(z, z);

  // Subtle floor halo ellipse under feet on portraits.
  if (opts.portrait) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(auraColor, 0.72);
    ctx.lineWidth = Math.max(2, rWorld * 0.065);
    ctx.beginPath();
    ctx.ellipse(0, rWorld * 1.0, rWorld * 1.2, rWorld * 0.34, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  const v = PREVIEW_VISUAL;
  v.x = 0;
  v.y = 0;
  v.tier = clampedTier;
  v.scale = bal.scale;
  v.color = accent;
  v.aura = auraColor;
  v.angle = facing;
  v.weaponAngle = facing + 0.34;
  v.atkAngle = v.weaponAngle;
  v.buffs = {};
  drawPlayer(ctx, v, openEyeTime(clampedTier), {
    local: false,
    customColor: opts.tint === true,
  });

  ctx.restore();
}

/** Static evolution-journey badge showing progressive size growth across all 30 anime forms. */
export function drawEvoTierBadge(canvas: HTMLCanvasElement, tier: number, sizeCss: number): void {
  drawChibiIcon(canvas, tier, sizeCss, { facing: 0.24, tierScaleProgress: true });
}

/** Label helper: tier unlock caption in the corner of badges. */
export function drawTierNumber(ctx: Ctx, x: number, y: number, text: string, fontSize: number): void {
  setGameFont(ctx, fontSize, 900);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineWidth = Math.max(2.5, fontSize * 0.24);
  ctx.strokeStyle = withAlpha(INK, 0.92);
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = WHITE;
  ctx.fillText(text, x, y);
}

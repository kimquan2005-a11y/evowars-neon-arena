import { getTierBalance } from '../shared/balance';
import { BASE_RADIUS, getEvolution, type EvolutionTier } from '../shared/evolution';
import type { AttackPhase, BuffKind } from '../shared/types';
import { BLOOD, CYAN, EMBER, GOLD, ICE, VIOLET, VOID, WHITE, withAlpha } from './palette';
import { TAU, drawGlow, easeOutCubic } from './RenderUtils';
import { drawWeapon } from './drawWeapon';
import type { Look, Mood } from './chibiShared';
import { drawBack, drawFront, drawGroundAura, drawLegs, drawOutfit } from './chibiBody';
import { drawHead } from './chibiHead';

/** Render-side view of a fighter (world units, interpolated). */
export interface PlayerVisual {
  x: number;
  y: number;
  /** Hướng thân (ưu tiên hướng di chuyển khi đang chạy, đứng yên thì theo aim). */
  angle: number;
  /** Hướng vũ khí (aim) — tách khỏi hướng thân để vừa chạy vừa chém mượt. */
  weaponAngle?: number;
  tier: number;
  color: string;
  aura: string;
  atk: AttackPhase;
  atkProg: number;
  atkAngle: number;
  atkDir: 1 | -1;
  dashActive: boolean;
  invuln: boolean;
  hit: boolean;
  buffs: Partial<Record<BuffKind, number>>;
  slow: number;
  alive: boolean;
  eliminated?: boolean;
  /** True khi nhân vật đang di chuyển (dùng cho animation chân + squash/stretch). */
  moving?: boolean;
  /** Evolution scale transmitted by the host (fallback: balance profile scale). */
  scale?: number;
  /** Remaining seconds of the evolve pop animation (0 = none). */
  evolveT?: number;
  /** Total duration of the evolve pop animation. */
  evolveDur?: number;
  /** 0..1 evolve power (bigger for merged multi-level jumps). */
  evolvePower?: number;
  /** Remaining seconds of the happy "cheer" reaction (XP pickup / level up). */
  cheerT?: number;
}

export interface DrawPlayerOptions {
  /** Local player gets unmistakable ring markers (beyond color). */
  local?: boolean;
  alpha?: number;
  /** Only draw a flat neon silhouette (afterimages). */
  silhouette?: boolean;
}

type Ctx = CanvasRenderingContext2D;

/** Reused per-call Look (render is single-threaded; avoids per-frame allocations). */
const LOOK: Look = {
  tier: 0,
  R: 22,
  time: 0,
  evo: getEvolution(0),
  primary: CYAN,
  secondary: CYAN,
  gem: CYAN,
  trail: CYAN,
  mood: 'calm',
  moving: false,
  runPhase: 0,
  lookX: 0,
  lookY: 0,
  attackK: 0,
  blink: 1,
  hy: -7,
  hr: 20,
};

/** Soft chibi body + oversized head silhouette, shared by flash/afterimage. */
function chibiPath(ctx: Ctx, R: number): void {
  const hr = R * 0.9;
  ctx.beginPath();
  ctx.ellipse(0, R * 0.42, R * 0.6, R * 0.46, 0, 0, TAU);
  ctx.moveTo(hr * 1.02, -R * 0.34);
  ctx.ellipse(0, -R * 0.34, hr * 1.02, hr * 0.94, 0, 0, TAU);
}

function computeMood(p: PlayerVisual): Mood {
  if (p.hit) return 'surprised';
  if (p.atk !== 'idle') return 'attack';
  if ((p.evolveT ?? 0) > 0 || p.dashActive || (p.cheerT ?? 0) > 0) return 'excited';
  if (p.moving) return 'happy';
  return 'calm';
}

/** Flat neon silhouette used by dash/afterimage trails. */
export function drawPlayerSilhouette(
  ctx: Ctx, x: number, y: number, angle: number, tier: number, color: string, alpha: number,
): void {
  const bal = getTierBalance(tier);
  const R = bal.radius;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI / 2);
  ctx.fillStyle = color;
  chibiPath(ctx, R);
  ctx.fill();
  ctx.restore();
}

export function drawPlayer(ctx: Ctx, p: PlayerVisual, time: number, opts: DrawPlayerOptions = {}): void {
  const alpha = opts.alpha ?? 1;
  const bal = getTierBalance(p.tier);
  const evo: EvolutionTier = getEvolution(p.tier);
  if (opts.silhouette) {
    drawPlayerSilhouette(ctx, p.x, p.y, p.angle, p.tier, p.color, alpha);
    return;
  }
  const stealth = (p.buffs.stealth ?? 0) > 0;
  const effAlpha = alpha * (stealth ? 0.38 : 1);
  const R = BASE_RADIUS * (p.scale ?? bal.scale);
  const tier = p.tier;

  // ── Evolve pop envelope: charge shrink → overshoot pop → settle. ─────────
  const evolveT = p.evolveT ?? 0;
  const evolveDur = p.evolveDur && p.evolveDur > 0 ? p.evolveDur : Math.max(0.6, evolveT);
  const evolvePower = p.evolvePower ?? 0;
  let env = 1;
  let evolveFlash = 0;
  let evolvePulse = 0;
  if (evolveT > 0) {
    const p01 = Math.min(1, Math.max(0, 1 - evolveT / evolveDur));
    if (p01 < 0.22) {
      const k = p01 / 0.22;
      env = 1 - 0.16 * k;
      evolveFlash = 0.22 * k;
      evolvePulse = k;
    } else if (p01 < 1) {
      const q = (p01 - 0.22) / 0.78;
      env = 0.84 + 0.16 * easeOutCubic(Math.min(1, q * 5))
        + (0.20 + 0.18 * evolvePower) * Math.sin(Math.PI * Math.pow(q, 0.7));
      evolveFlash = Math.max(0, 1 - q * 2.1) * 0.9;
      evolvePulse = Math.max(0, 1 - q * 1.4);
    }
  }
  const Rv = R * env;

  // Ground aura + shadow are drawn unrotated so they sit under the feet.
  drawGroundAura(ctx, p.x, p.y, Rv, tier, time, effAlpha, opts.local === true);

  // Hit shake (tiny deterministic jitter).
  let shakeX = 0;
  let shakeY = 0;
  if (p.hit) {
    shakeX = Math.sin(time * 91) * R * 0.055;
    shakeY = Math.cos(time * 77) * R * 0.04;
  }

  ctx.save();
  ctx.globalAlpha = effAlpha;
  ctx.translate(p.x + shakeX, p.y + shakeY);

  // Ground shadow.
  ctx.fillStyle = withAlpha(VOID, 0.42);
  ctx.beginPath();
  ctx.ellipse(0, Rv * 0.9, Rv * 0.68, Rv * 0.22, 0, 0, TAU);
  ctx.fill();

  ctx.rotate(p.angle + Math.PI / 2);

  // Outer bloom (additive, cheap radial glow sprite).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glowA = (0.26 + tier * 0.018 + evolvePulse * 0.35) * (0.85 + 0.15 * Math.sin(time * 2.2 + tier));
  drawGlow(ctx, 0, -Rv * 0.08, Rv * (1.55 + tier * 0.045 + evolvePulse * 0.6), evolvePulse > 0.2 ? WHITE : evo.primary, glowA);
  ctx.restore();

  // Evolve charge swirl behind the body.
  if (evolvePulse > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(evo.trail, 0.5 * evolvePulse);
    ctx.lineWidth = Math.max(1.5, Rv * 0.06);
    ctx.beginPath();
    ctx.arc(0, Rv * 0.1, Rv * (1.35 - evolvePulse * 0.35), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // ── Pose: lunge, hop, squash & stretch ───────────────────────────────────
  const moving = p.moving === true;
  const runPhase = time * 11 + tier * 0.7;
  const hopAmt = moving && !p.dashActive ? Math.abs(Math.sin(runPhase)) : 0;
  let hop = hopAmt * Rv * 0.075;
  let lungeY = 0; // local forward is -y
  let atkK = 0;
  let swing = 0;
  // Weapon / body angle diff (from aim to body).
  const weaponAim = p.atk !== 'idle' ? p.atkAngle : (p.weaponAngle ?? p.angle);
  let aimDelta = weaponAim - p.angle;
  if (aimDelta > Math.PI) aimDelta -= TAU;
  else if (aimDelta < -Math.PI) aimDelta += TAU;

  if (p.atk === 'windup') {
    const k = easeOutCubic(p.atkProg);
    swing = -0.95 * p.atkDir * (0.4 + 0.6 * k);
    atkK = 0.45 * (0.4 + 0.6 * k);
    lungeY = Rv * 0.07 * k; // lean back slightly
  } else if (p.atk === 'active') {
    const k = easeOutCubic(p.atkProg);
    swing = p.atkDir * (-0.95 + 2.1 * k);
    atkK = 1;
    lungeY = -Rv * 0.13 * Math.sin(Math.PI * Math.min(1, p.atkProg * 1.15));
  } else if (p.atk === 'recovery') {
    const k = easeOutCubic(p.atkProg);
    swing = p.atkDir * 1.15 * (1 - k) * 0.6;
    atkK = 0.35 * (1 - k);
    lungeY = -Rv * 0.04 * (1 - k);
  }

  const breathe = Math.sin(time * 2.6 + tier * 1.3);
  let sx = 1;
  let sy = 1;
  if (p.dashActive) {
    sx = 0.8;
    sy = 1.26;
  } else if (p.hit) {
    sx = 1.14;
    sy = 0.84;
  } else if (p.atk !== 'idle') {
    sx = 1 - atkK * 0.07;
    sy = 1 + atkK * 0.09;
  } else if (moving) {
    // run hop / squash at landing + lean into the run
    const land = 0.5 - hopAmt;
    sy = 1 + land * 0.06;
    sx = 1 - land * 0.045 + atkK * 0.0;
  } else {
    sy = 1 + breathe * 0.022 + evolvePulse * 0.04;
    sx = 1 - breathe * 0.017;
  }

  // Body frame: lunge, hop, squash/stretch, lean.
  ctx.save();
  ctx.translate(0, lungeY - hop);
  const lean = moving && p.atk === 'idle' ? Math.sin(runPhase) * 0.05 : 0;
  ctx.rotate(lean);
  ctx.scale(sx, sy);

  // Populate reusable look.
  const hr = Rv * 0.9;
  const hy = -Rv * 0.34;
  LOOK.tier = tier;
  LOOK.R = Rv;
  LOOK.time = time;
  LOOK.evo = evo;
  LOOK.primary = evo.primary;
  LOOK.secondary = evo.secondary;
  LOOK.gem = evo.gem;
  LOOK.trail = evo.trail;
  LOOK.mood = computeMood(p);
  LOOK.moving = moving;
  LOOK.runPhase = runPhase;
  const blinkCycle = (time * 0.72 + tier * 0.41) % 3.4;
  LOOK.blink = LOOK.mood === 'surprised'
    ? 1
    : blinkCycle < 0.13 ? Math.max(0.08, Math.abs(blinkCycle - 0.065) / 0.065) : 1;
  const lookMag = moving || p.atk === 'active' ? 1.25 : 1;
  LOOK.lookX = Math.sin(aimDelta) * hr * 0.05 * lookMag;
  LOOK.lookY = ((p.atk === 'active' ? -0.05 : -0.022) + (moving ? -0.03 : 0)) * hr * lookMag;
  LOOK.attackK = atkK;
  LOOK.hy = hy;
  LOOK.hr = hr;

  // Legs, back accessories, outfit, oversized head (incl. face), front bits.
  drawLegs(ctx, LOOK);
  drawBack(ctx, LOOK);
  drawOutfit(ctx, LOOK);

  ctx.save();
  ctx.translate(0, hy + (moving ? -hopAmt * Rv * 0.025 + Math.sin(runPhase) * Rv * 0.012 : breathe * Rv * 0.012));
  const headTilt = (moving ? Math.sin(runPhase) * 0.05 : breathe * 0.02) - atkK * 0.07 * p.atkDir;
  ctx.rotate(headTilt);
  drawHead(ctx, LOOK, hr);
  ctx.restore();

  drawFront(ctx, LOOK);

  // ── Buff auras on the body ────────────────────────────────────────────────
  const buffs = p.buffs;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if ((buffs.fury ?? 0) > 0) {
    for (let i = 0; i < 4; i++) {
      const a = time * 9 + i * 1.57;
      drawGlow(ctx, Math.cos(a) * Rv * 0.85, Math.sin(a) * Rv * 0.7 - Rv * 0.2, Rv * 0.5, i % 2 ? EMBER : BLOOD, 0.55);
    }
  }
  if ((buffs.haste ?? 0) > 0) {
    const sway = Math.sin(time * 14) * Rv * 0.14;
    ctx.strokeStyle = withAlpha(CYAN, 0.6);
    ctx.lineWidth = Rv * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-Rv * 0.45, Rv * 0.5);
    ctx.quadraticCurveTo(-Rv * 0.5 + sway, Rv * 1.05, -Rv * 0.36, Rv * 1.45);
    ctx.moveTo(Rv * 0.45, Rv * 0.5);
    ctx.quadraticCurveTo(Rv * 0.5 - sway, Rv * 1.05, Rv * 0.36, Rv * 1.45);
    ctx.stroke();
  }
  if ((buffs.lifesteal ?? 0) > 0) {
    drawGlow(ctx, 0, Rv * 0.4, Rv * 0.95, BLOOD, 0.35 + Math.sin(time * 6) * 0.1);
  }
  if ((buffs.phoenix ?? 0) > 0) {
    ctx.strokeStyle = withAlpha(GOLD, 0.75 + Math.sin(time * 5) * 0.15);
    ctx.lineWidth = Math.max(1.6, Rv * 0.06);
    ctx.beginPath();
    ctx.ellipse(0, Rv * 0.15, Rv * 1.2, Rv * 0.5, time * 1.4, 0, TAU);
    ctx.stroke();
  }
  if (stealth) {
    drawGlow(ctx, 0, Rv * 0.1, Rv * 1.25, VIOLET, 0.3);
  }
  ctx.restore();

  // ── Weapon (aim/swing separate from body facing) ─────────────────────────
  const giant = (buffs.giantBlade ?? 0) > 0;
  const idleSway = p.atk === 'idle' ? Math.sin(time * 2.8 + tier) * 0.035 : 0;
  ctx.save();
  ctx.translate(Rv * 0.66, Rv * 0.16);
  ctx.rotate(aimDelta + swing + idleSway);
  const wScale = giant ? 1.18 : 1;
  ctx.scale(wScale, wScale);
  drawWeapon(ctx, evo.weapon, Rv, evo.primary, evo.gem, 0.45 + (tier / 12) * 0.55, time);
  ctx.restore();

  // ── Shield / invulnerability / frost ──────────────────────────────────────
  if ((buffs.shield ?? 0) > 0 || p.invuln) {
    const bubble = (buffs.shield ?? 0) > 0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.5 + 0.5 * Math.sin(time * (bubble ? 6 : 12));
    ctx.strokeStyle = withAlpha(bubble ? CYAN : WHITE, (bubble ? 0.75 : 0.4) + pulse * 0.2);
    ctx.lineWidth = bubble ? Rv * 0.09 : Rv * 0.05;
    ctx.beginPath();
    ctx.arc(0, Rv * 0.02, Rv * 1.42, 0, TAU);
    ctx.stroke();
    if (bubble) {
      ctx.fillStyle = withAlpha(CYAN, 0.08 + pulse * 0.05);
      ctx.fill();
      drawGlow(ctx, 0, Rv * 0.02, Rv * 1.45, CYAN, 0.28);
    }
    ctx.restore();
  }

  if (p.slow > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(ICE, 0.8);
    ctx.lineWidth = Math.max(1.4, Rv * 0.045);
    for (let i = 0; i < 3; i++) {
      const a = time * 0.9 + (i * TAU) / 3;
      const fx = Math.cos(a) * Rv * 1.1;
      const fy = Math.sin(a) * Rv * 0.6 + Rv * 0.1;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const ka = (k * Math.PI) / 3;
        ctx.moveTo(fx - Math.cos(ka) * Rv * 0.18, fy - Math.sin(ka) * Rv * 0.18);
        ctx.lineTo(fx + Math.cos(ka) * Rv * 0.18, fy + Math.sin(ka) * Rv * 0.18);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── Flashes: hit (white + red rim) and evolve (bright pop) ────────────────
  if (p.hit) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(BLOOD, 0.3);
    chibiPath(ctx, Rv * 1.04);
    ctx.fill();
    ctx.fillStyle = withAlpha(WHITE, 0.8);
    chibiPath(ctx, Rv);
    ctx.fill();
    ctx.restore();
  }
  if (evolveFlash > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(WHITE, evolveFlash * 0.85);
    chibiPath(ctx, Rv);
    ctx.fill();
    // Expanding bloom ring around the popping body.
    if (evolveFlash > 0.3) {
      const k = 1 - evolveFlash / 0.9;
      drawGlow(ctx, 0, -Rv * 0.05, Rv * (1.8 + k * 1.4), tier >= 10 ? evo.gem : evo.primary, evolveFlash * 0.55);
      ctx.strokeStyle = withAlpha(WHITE, evolveFlash * 0.7);
      ctx.lineWidth = Math.max(2, Rv * 0.08);
      ctx.beginPath();
      ctx.arc(0, -Rv * 0.05, Rv * (1.2 + k * 1.6), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore(); // body frame
  ctx.restore(); // outer
}

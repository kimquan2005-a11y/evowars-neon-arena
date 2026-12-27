import { getTierBalance } from '../shared/balance';
import { BASE_RADIUS, EVOLUTIONS, getEvolution, type EvolutionTier } from '../shared/evolution';
import type { AttackPhase, BuffKind } from '../shared/types';
import { BLOOD, CYAN, EMBER, GOLD, ICE, INK, VIOLET, VOID, WHITE, darken, lighten, mixHex, withAlpha } from './palette';
import { TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, easeOutCubic } from './RenderUtils';
import { drawWeapon } from './drawWeapon';
import {
  drawTwinkle, lineColor, refinedLineWidth, starPath, tierProgress, tierVisualBoost, tierWeaponBoost,
  type Look, type Mood,
} from './chibiShared';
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
  /** Local player gets unmistakable subtle locator ring under feet. */
  local?: boolean;
  alpha?: number;
  /** Only draw a flat neon silhouette (afterimages). */
  silhouette?: boolean;
  /** Derive character primary/secondary/trail colors from `p.color` (used for lobby avatars). */
  customColor?: boolean;
}

type Ctx = CanvasRenderingContext2D;

/**
 * Render-side enlargement so fighters read as bold, detailed 2D illustrations on screen
 * (visual only: collision radius, reach and balance numbers stay untouched).
 */
export const CHARACTER_RENDER_SCALE = 2;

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

/** Heroic anime body + sculpted head silhouette, shared by flash/afterimage. */
function chibiPath(ctx: Ctx, R: number): void {
  const hr = R * 0.56;
  const hy = -R * 0.52;
  ctx.beginPath();
  ctx.moveTo(-R * 0.46, R * 0.06);
  ctx.lineTo(R * 0.46, R * 0.06);
  ctx.lineTo(R * 0.28, R * 0.36);
  ctx.lineTo(R * 0.44, R * 0.72);
  ctx.lineTo(-R * 0.44, R * 0.72);
  ctx.lineTo(-R * 0.28, R * 0.36);
  ctx.closePath();
  ctx.moveTo(hr * 0.9, hy);
  ctx.ellipse(0, hy, hr * 0.9, hr * 0.98, 0, 0, TAU);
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
  const R = bal.radius * CHARACTER_RENDER_SCALE * tierVisualBoost(tier);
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
  const tier = p.tier;
  const visualBoost = tierVisualBoost(tier);
  const R = BASE_RADIUS * (p.scale ?? bal.scale) * CHARACTER_RENDER_SCALE * visualBoost;

  // Resolve palette (optionally custom-colored for lobby avatars without muddy overlay wash).
  const primary = opts.customColor ? p.color : evo.primary;
  const secondary = opts.customColor ? darken(p.color, 0.56) : evo.secondary;
  const gem = opts.customColor ? mixHex(WHITE, p.aura || p.color, 0.36) : evo.gem;
  const trail = opts.customColor ? lighten(p.color, 0.36) : evo.trail;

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
      env = 1 - 0.14 * k;
      evolveFlash = 0.28 * k;
      evolvePulse = k;
    } else if (p01 < 1) {
      const q = (p01 - 0.22) / 0.78;
      env = 0.86 + 0.14 * easeOutCubic(Math.min(1, q * 5))
        + (0.22 + 0.18 * evolvePower) * Math.sin(Math.PI * Math.pow(q, 0.7));
      evolveFlash = Math.max(0, 1 - q * 2.0) * 0.92;
      evolvePulse = Math.max(0, 1 - q * 1.35);
    }
  }
  const Rv = R * env;

  // Ground aura + magic circle drawn unrotated so they sit flat beneath the feet.
  drawGroundAura(ctx, p.x, p.y, Rv, tier, time, effAlpha, opts.local === true);

  // Hit shake (subtle deterministic recoil).
  let shakeX = 0;
  let shakeY = 0;
  if (p.hit) {
    shakeX = Math.sin(time * 91) * R * 0.048;
    shakeY = Math.cos(time * 77) * R * 0.036;
  }

  ctx.save();
  ctx.globalAlpha = effAlpha;
  ctx.translate(p.x + shakeX, p.y + shakeY);

  // Soft multi-layered ground contact shadow (key light top-left → shadow offsets bottom-right).
  const shY = Rv * 0.96;
  const shX = Rv * 0.08;
  const penumbraGrad = cachedRadialGradient(ctx, 'char-shadow-pen', shX, shY, Rv * 0.12, shX, shY, Rv * 1.04, [
    [0, withAlpha(VOID, 0.62)],
    [0.52, withAlpha(INK, 0.34)],
    [1, withAlpha(VOID, 0)],
  ]);
  ctx.save();
  ctx.translate(shX, shY);
  ctx.scale(1, 0.34);
  ctx.fillStyle = penumbraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, Rv * 1.04, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Tight ambient occlusion umbra directly under the boots.
  ctx.fillStyle = withAlpha(VOID, 0.56);
  ctx.beginPath();
  ctx.ellipse(Rv * 0.03, Rv * 0.94, Rv * 0.54, Rv * 0.16, 0, 0, TAU);
  ctx.fill();

  // Colored floor bounce reflection from the hero's aura onto the stone beneath.
  const prog = tierProgress(tier);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, Rv * 0.9, Rv * 0.95, primary, 0.14 + prog * 0.18);
  ctx.restore();

  ctx.rotate(p.angle + Math.PI / 2);

  // Soft atmospheric outer bloom (bigger & richer as tier climbs).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glowA = (0.18 + prog * 0.22 + evolvePulse * 0.36) * (0.86 + 0.14 * Math.sin(time * 2.2 + tier));
  drawGlow(ctx, 0, -Rv * 0.1, Rv * (1.48 + prog * 0.55 + evolvePulse * 0.7), evolvePulse > 0.25 ? WHITE : primary, glowA);
  if (tier >= 14) {
    // High-tier secondary atmospheric halo.
    drawGlow(ctx, 0, -Rv * 0.28, Rv * (1.92 + prog * 0.42), trail, 0.1 + prog * 0.14);
  }
  ctx.restore();

  // Evolve ascension beam & converging energy swirl behind the body.
  if (evolvePulse > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beamH = Rv * (3.6 + evolvePower * 2.2);
    const beamW = Rv * (0.7 + evolvePulse * 0.85);
    const beam = cachedLinearGradient(ctx, 'evolve-beam', 0, -beamH * 0.75, 0, Rv * 0.9, [
      [0, withAlpha(WHITE, 0)],
      [0.45, withAlpha(trail, 0.26 * evolvePulse)],
      [0.82, withAlpha(primary, 0.42 * evolvePulse)],
      [1, withAlpha(WHITE, 0)],
    ]);
    ctx.fillStyle = beam;
    ctx.fillRect(-beamW * 0.5, -beamH * 0.75, beamW, beamH * 0.75 + Rv * 0.9);
    ctx.strokeStyle = withAlpha(trail, 0.65 * evolvePulse);
    ctx.lineWidth = Math.max(1.5, Rv * 0.055);
    ctx.beginPath();
    ctx.arc(0, Rv * 0.05, Rv * (1.55 - evolvePulse * 0.45), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // ── Pose: lunge, hop, squash & stretch ───────────────────────────────────
  const moving = p.moving === true;
  const runPhase = time * 11 + tier * 0.7;
  const hopAmt = moving && !p.dashActive ? Math.abs(Math.sin(runPhase)) : 0;
  const hop = hopAmt * Rv * 0.075;
  let lungeY = 0; // local forward is -y
  let atkK = 0;
  let swing = 0;
  const weaponAim = p.atk !== 'idle' ? p.atkAngle : (p.weaponAngle ?? p.angle);
  let aimDelta = weaponAim - p.angle;
  if (aimDelta > Math.PI) aimDelta -= TAU;
  else if (aimDelta < -Math.PI) aimDelta += TAU;

  if (p.atk === 'windup') {
    const k = easeOutCubic(p.atkProg);
    swing = -0.95 * p.atkDir * (0.4 + 0.6 * k);
    atkK = 0.45 * (0.4 + 0.6 * k);
    lungeY = Rv * 0.07 * k;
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

  const breathe = Math.sin(time * 2.5 + tier * 1.3);
  let sx = 1;
  let sy = 1;
  if (p.dashActive) {
    sx = 0.8;
    sy = 1.25;
  } else if (p.hit) {
    sx = 1.11;
    sy = 0.88;
  } else if (p.atk !== 'idle') {
    sx = 1 - atkK * 0.06;
    sy = 1 + atkK * 0.08;
  } else if (moving) {
    const land = 0.5 - hopAmt;
    sy = 1 + land * 0.055;
    sx = 1 - land * 0.04;
  } else {
    sy = 1 + breathe * 0.02 + evolvePulse * 0.035;
    sx = 1 - breathe * 0.015;
  }

  // Body frame: lunge, hop, squash/stretch, lean.
  ctx.save();
  ctx.translate(0, lungeY - hop);
  const lean = moving && p.atk === 'idle' ? Math.sin(runPhase) * 0.045 : 0;
  ctx.rotate(lean);
  ctx.scale(sx, sy);

  // Populate reusable Look with heroic anime proportions.
  const hr = Rv * 0.56;
  const hy = -Rv * 0.52;
  LOOK.tier = tier;
  LOOK.R = Rv;
  LOOK.time = time;
  LOOK.evo = evo;
  LOOK.primary = primary;
  LOOK.secondary = secondary;
  LOOK.gem = gem;
  LOOK.trail = trail;
  LOOK.mood = computeMood(p);
  LOOK.moving = moving;
  LOOK.runPhase = runPhase;
  const blinkCycle = (time * 0.72 + tier * 0.41) % 3.4;
  LOOK.blink = LOOK.mood === 'surprised'
    ? 1
    : blinkCycle < 0.13 ? Math.max(0.08, Math.abs(blinkCycle - 0.065) / 0.065) : 1;
  const lookMag = moving || p.atk === 'active' ? 1.2 : 1;
  LOOK.lookX = Math.sin(aimDelta) * hr * 0.048 * lookMag;
  LOOK.lookY = ((p.atk === 'active' ? -0.042 : -0.016) + (moving ? -0.022 : 0)) * hr * lookMag;
  LOOK.attackK = atkK;
  LOOK.hy = hy;
  LOOK.hr = hr;

  // Back accessories → legs → outfit → ambient occlusion neck shadow → head → front bits.
  drawBack(ctx, LOOK);
  drawLegs(ctx, LOOK);
  drawOutfit(ctx, LOOK);

  // Soft ambient occlusion cast by the anime chin onto the neck/collar.
  ctx.fillStyle = withAlpha(darken(secondary, 0.45), 0.36);
  ctx.beginPath();
  ctx.ellipse(0, Rv * 0.04, Rv * 0.26, Rv * 0.11, 0, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.translate(0, hy + (moving ? -hopAmt * Rv * 0.022 + Math.sin(runPhase) * Rv * 0.01 : breathe * Rv * 0.012));
  const headTilt = (moving ? Math.sin(runPhase) * 0.042 : breathe * 0.018) - atkK * 0.06 * p.atkDir;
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
      drawGlow(ctx, Math.cos(a) * Rv * 0.85, Math.sin(a) * Rv * 0.7 - Rv * 0.2, Rv * 0.48, i % 2 ? EMBER : BLOOD, 0.52);
    }
  }
  if ((buffs.haste ?? 0) > 0) {
    const sway = Math.sin(time * 14) * Rv * 0.14;
    ctx.strokeStyle = withAlpha(CYAN, 0.58);
    ctx.lineWidth = Rv * 0.085;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-Rv * 0.45, Rv * 0.5);
    ctx.quadraticCurveTo(-Rv * 0.5 + sway, Rv * 1.05, -Rv * 0.36, Rv * 1.45);
    ctx.moveTo(Rv * 0.45, Rv * 0.5);
    ctx.quadraticCurveTo(Rv * 0.5 - sway, Rv * 1.05, Rv * 0.36, Rv * 1.45);
    ctx.stroke();
  }
  if ((buffs.lifesteal ?? 0) > 0) {
    drawGlow(ctx, 0, Rv * 0.4, Rv * 0.92, BLOOD, 0.34 + Math.sin(time * 6) * 0.08);
  }
  if ((buffs.phoenix ?? 0) > 0) {
    ctx.strokeStyle = withAlpha(GOLD, 0.78 + Math.sin(time * 5) * 0.15);
    ctx.lineWidth = Math.max(1.4, Rv * 0.052);
    ctx.beginPath();
    ctx.ellipse(0, Rv * 0.15, Rv * 1.22, Rv * 0.48, time * 1.4, 0, TAU);
    ctx.stroke();
  }
  if (stealth) {
    drawGlow(ctx, 0, Rv * 0.1, Rv * 1.25, VIOLET, 0.28);
  }
  ctx.restore();

  // ── Weapon (aim/swing separate from body facing, progressively grander) ───
  const giant = (buffs.giantBlade ?? 0) > 0;
  const idleSway = p.atk === 'idle' ? Math.sin(time * 2.6 + tier) * 0.032 : 0;
  const handX = Rv * 0.6;
  const handY = Rv * 0.14;
  const maxIdx = Math.max(1, EVOLUTIONS.length - 1);
  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(aimDelta + swing + idleSway);
  const wScale = tierWeaponBoost(tier) * (giant ? 1.18 : 1);
  ctx.scale(wScale, wScale);
  drawWeapon(ctx, evo.weapon, Rv, primary, gem, 0.35 + (tier / maxIdx) * 0.65, time, secondary);
  // Gauntlet / hand cuff clasping the hilt so weapon reads firmly anchored.
  const gripCol = evo.shape === 'holyKnight' || evo.shape === 'knight' || evo.shape === 'god' || evo.shape === 'valkyrie'
    ? mixHex(GOLD, WHITE, 0.26)
    : evo.shape === 'reaper' || evo.shape === 'shinobi' || evo.shape === 'overlord'
    ? mixHex(secondary, primary, 0.25)
    : lighten(primary, 0.18);
  ctx.fillStyle = gripCol;
  ctx.beginPath();
  ctx.ellipse(0, -Rv * 0.03, Rv * 0.125, Rv * 0.11, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, primary, 0.88);
  ctx.lineWidth = refinedLineWidth(Rv, 0.028);
  ctx.stroke();
  ctx.fillStyle = withAlpha(WHITE, 0.42);
  ctx.beginPath();
  ctx.ellipse(-Rv * 0.035, -Rv * 0.065, Rv * 0.055, Rv * 0.03, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();

  // ── Shield / invulnerability / frost ──────────────────────────────────────
  if ((buffs.shield ?? 0) > 0 || p.invuln) {
    const bubble = (buffs.shield ?? 0) > 0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.5 + 0.5 * Math.sin(time * (bubble ? 6 : 12));
    const sR = Rv * 1.44;
    if (bubble) {
      const bGrad = cachedRadialGradient(ctx, 'shield-bubble', -sR * 0.25, -sR * 0.25, sR * 0.1, 0, 0, sR, [
        [0, withAlpha(WHITE, 0.18)],
        [0.65, withAlpha(CYAN, 0.06)],
        [1, withAlpha(CYAN, 0.26 + pulse * 0.08)],
      ]);
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(0, Rv * 0.02, sR, 0, TAU);
      ctx.fill();
      drawGlow(ctx, 0, Rv * 0.02, sR * 1.04, CYAN, 0.24);
    }
    ctx.strokeStyle = withAlpha(bubble ? CYAN : WHITE, (bubble ? 0.68 : 0.36) + pulse * 0.18);
    ctx.lineWidth = bubble ? Math.max(1.8, Rv * 0.048) : Math.max(1.2, Rv * 0.032);
    ctx.beginPath();
    ctx.arc(0, Rv * 0.02, sR, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  if (p.slow > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(ICE, 0.8);
    ctx.lineWidth = Math.max(1.3, Rv * 0.038);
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

  // ── Hit flash: crisp translucent rim + brief white highlight (keeps silhouette readable) ─
  if (p.hit) {
    ctx.save();
    chibiPath(ctx, Rv * 1.01);
    ctx.strokeStyle = withAlpha(BLOOD, 0.92);
    ctx.lineWidth = Math.max(2.4, Rv * 0.09);
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(WHITE, 0.48);
    chibiPath(ctx, Rv * 0.96);
    ctx.fill();
    ctx.restore();
  }

  // ── Evolve pop flash & shockwave flare ────────────────────────────────────
  if (evolveFlash > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(WHITE, evolveFlash * 0.62);
    chibiPath(ctx, Rv);
    ctx.fill();
    if (evolveFlash > 0.22) {
      const k = 1 - evolveFlash / 0.92;
      drawGlow(ctx, 0, -Rv * 0.05, Rv * (1.9 + k * 1.7), tier >= Math.floor(EVOLUTIONS.length * 0.7) ? gem : primary, evolveFlash * 0.58);
      ctx.strokeStyle = withAlpha(WHITE, evolveFlash * 0.78);
      ctx.lineWidth = Math.max(1.8, Rv * 0.055);
      ctx.beginPath();
      ctx.arc(0, -Rv * 0.05, Rv * (1.25 + k * 1.8), 0, TAU);
      ctx.stroke();
      // Rotating radiant star flare during peak evolve moment.
      ctx.strokeStyle = withAlpha(trail, evolveFlash * 0.55);
      ctx.lineWidth = Math.max(1.2, Rv * 0.032);
      ctx.beginPath();
      starPath(ctx, 0, -Rv * 0.08, 4, Rv * (2.2 + k * 1.2), Rv * 0.25, time * 2.4);
      ctx.stroke();
      drawTwinkle(ctx, 0, -Rv * 0.08, Rv * 1.1 * evolveFlash, WHITE, evolveFlash * 0.85, time * 1.8);
    }
    ctx.restore();
  }

  ctx.restore(); // body frame
  ctx.restore(); // outer
}

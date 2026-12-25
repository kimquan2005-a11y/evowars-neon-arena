import { getEvolution, type EvolutionTier } from '../shared/evolution';
import {
  BLOOD, CYAN, EMBER, GOLD, ICE, MAGENTA, NIGHT, TOXIC, VIOLET, VOID, WHITE,
  darken, lighten, mixHex, withAlpha,
} from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, roundRect,
} from './RenderUtils';
import {
  circlePath, diamondPath, drawSpecularArc, drawTwinkle, fillEllipse, heartPath,
  starPath, strokeRefined, type Look,
} from './chibiShared';

type Ctx = CanvasRenderingContext2D;

const PINK = mixHex(MAGENTA, EMBER, 0.35);

type Quad = readonly [number, number, number, number];
// Six crystalline prismatic wing shards for Tier 12 Neon God (grandeur & silhouette).
const ENERGY_SHARDS: readonly Quad[] = [
  [-0.56, 2.28, 0.27, 0],
  [-0.24, 1.98, 0.23, 1],
  [0.08, 1.66, 0.19, 2],
  [0.36, 1.28, 0.15, 3],
  [0.6, 0.94, 0.12, 4],
];
const DRAGON_TAIL_PTS: readonly (readonly [number, number, number])[] = [
  [0.24, 0, 0.34],
  [0.82, 0.22, 0.26],
  [1.18, -0.08, 0.19],
  [1.24, -0.62, 0.12],
];
const PHOENIX_COLS: readonly (readonly [string, string])[] = [
  [BLOOD, EMBER],
  [EMBER, GOLD],
  [GOLD, WHITE],
];

// ── Ground aura / progressive magic circle ───────────────────────────────────
export function drawGroundAura(
  ctx: Ctx, x: number, y: number, R: number, tier: number, time: number, alpha: number, local: boolean,
): void {
  const evo = getEvolution(tier);
  const aura = evo.traits.aura;
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.5 + tier);
  const rad = R * (1.88 + tier * 0.088);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const squash = aura === 'cloud' ? 0.48 : aura === 'galaxy' ? 0.42 : 0.4;
  ctx.save();
  ctx.translate(x, y + R * 0.56);
  ctx.scale(1, squash);

  // Soft floor light illumination radiating under the fighter.
  drawGlow(ctx, 0, 0, rad * 1.08, evo.primary, (0.3 + tier * 0.025 + pulse * 0.07) * alpha);

  if (tier >= 1) {
    // Refined outer circle line.
    ctx.strokeStyle = withAlpha(evo.trail, (0.28 + tier * 0.02 + pulse * 0.1) * alpha);
    ctx.lineWidth = Math.max(1.0, R * 0.028);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.84, 0, TAU);
    ctx.stroke();
  }

  if (tier >= 2) {
    // Rotating carved rune arc.
    ctx.save();
    ctx.rotate(time * (0.35 + tier * 0.032));
    ctx.strokeStyle = withAlpha(evo.trail, (0.44 + pulse * 0.18) * alpha);
    ctx.lineWidth = Math.max(1.1, R * 0.036);
    ctx.setLineDash(tier >= 9 ? [R * 0.54, R * 0.2] : tier >= 5 ? [R * 0.42, R * 0.24] : [R * 0.3, R * 0.28]);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.9, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (tier >= 4) {
    // Counter-rotating sacred geometry polygon.
    ctx.save();
    ctx.rotate(-time * (0.65 + tier * 0.04));
    ctx.strokeStyle = withAlpha(evo.gem, (0.44 + pulse * 0.15) * alpha);
    ctx.lineWidth = Math.max(1.0, R * 0.028);
    const pts = tier >= 10 ? 12 : tier >= 7 ? 8 : 6;
    ctx.beginPath();
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * TAU;
      const rr = rad * (i % 2 === 0 ? 0.72 : 0.54);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  if (tier >= 8) {
    // High-tier cardinal tick dial & inner glowing circle.
    ctx.save();
    ctx.rotate(time * 0.28);
    const ticks = tier >= 10 ? 16 : 12;
    ctx.strokeStyle = withAlpha(WHITE, (0.42 + pulse * 0.16) * alpha);
    ctx.lineWidth = Math.max(1.0, R * 0.024);
    ctx.beginPath();
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * TAU;
      const r0 = rad * (i % 2 === 0 ? 0.88 : 0.93);
      const r1 = rad * 1.0;
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    ctx.stroke();
    ctx.restore();
  }

  if (local) {
    // Sleek crisp locator ring (subtle, readable, non-cluttered).
    ctx.strokeStyle = withAlpha(CYAN, (0.62 + pulse * 0.22) * alpha);
    ctx.lineWidth = Math.max(1.2, R * 0.032);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.02, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(WHITE, 0.72 * alpha);
    ctx.lineWidth = Math.max(1.0, R * 0.026);
    for (let i = 0; i < 4; i++) {
      const a = time * 0.45 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.08, a - 0.18, a + 0.18);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Evolution-identity ambient wisps & rising energy motes.
  if (aura === 'petal') {
    for (let i = 0; i < 5; i++) {
      const a = time * 0.65 + (i * TAU) / 5;
      const rr = R * (1.28 + 0.24 * Math.sin(time * 1.6 + i));
      const px = x + Math.cos(a) * rr;
      const py = y + R * 0.36 + Math.sin(a) * rr * 0.38 - ((time * 14 + i * 20) % (R * 1.25));
      ctx.fillStyle = withAlpha(i % 2 ? evo.trail : PINK, (0.48 + pulse * 0.2) * alpha);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a + time);
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.1, R * 0.048, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  } else if (aura === 'cloud') {
    for (let i = 0; i < 4; i++) {
      const a = time * 0.32 + (i * TAU) / 4;
      const rx = Math.cos(a) * R * 1.32;
      const ry = R * 0.38 + Math.sin(a) * R * 0.46;
      drawGlow(ctx, x + rx, y + ry, R * 0.48, mixHex(ICE, evo.primary, 0.35), (0.28 + pulse * 0.1) * alpha);
    }
  } else if (aura === 'orbitMotes') {
    for (let i = 0; i < 4; i++) {
      const a = time * (1.15 + i * 0.1) + (i * TAU) / 4;
      const rr = R * (1.58 + 0.18 * Math.sin(time * 1.9 + i));
      const mx = x + Math.cos(a) * rr;
      const my = y + R * 0.14 + Math.sin(a) * rr * 0.38;
      drawGlow(ctx, mx, my, R * 0.32, i % 2 ? evo.gem : evo.primary, 0.68 * alpha);
      drawTwinkle(ctx, mx, my, R * 0.13, WHITE, 0.85 * alpha, time + i);
    }
  } else if (aura === 'mist') {
    for (let i = 0; i < 3; i++) {
      const a = time * 0.72 + i * 2.1;
      ctx.strokeStyle = withAlpha(i % 2 ? evo.primary : VIOLET, (0.3 + pulse * 0.12) * alpha);
      ctx.lineWidth = Math.max(1.8, R * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * R * 0.28, y + R * (0.4 + i * 0.14), R * (1.2 + i * 0.22), R * (0.28 + i * 0.07), a * 0.25, a, a + Math.PI * 1.15);
      ctx.stroke();
    }
  } else if (aura === 'fangs') {
    for (let i = 0; i < 3; i++) {
      const a = time * 1.45 + (i * TAU) / 3;
      const px = x + Math.cos(a) * R * 1.46;
      const py = y + R * 0.3 + Math.sin(a) * R * 0.56;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a + Math.PI * 0.5 + 0.38);
      ctx.fillStyle = withAlpha(i % 2 ? evo.gem : evo.primary, 0.72 * alpha);
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.26);
      ctx.quadraticCurveTo(R * 0.09, -R * 0.02, 0, R * 0.2);
      ctx.quadraticCurveTo(-R * 0.09, -R * 0.02, 0, -R * 0.26);
      ctx.fill();
      ctx.restore();
    }
  } else if (aura === 'flame') {
    for (let i = 0; i < 6; i++) {
      const a = time * 1.05 + (i * TAU) / 6;
      const rr = R * (1.22 + 0.22 * Math.sin(time * 2.2 + i * 1.6));
      const px = x + Math.cos(a) * rr;
      const py = y + R * 0.36 + Math.sin(a) * rr * 0.38;
      const rise = (time * R * 0.92 + i * 17) % (R * 1.5);
      drawGlow(ctx, px, py - rise, R * 0.3, i % 2 ? EMBER : GOLD, (0.58 * (1 - rise / (R * 1.5))) * alpha);
    }
  } else if (aura === 'galaxy') {
    ctx.save();
    ctx.translate(x, y + R * 0.52);
    ctx.scale(1, 0.4);
    ctx.rotate(time * 0.52);
    ctx.strokeStyle = withAlpha(CYAN, 0.42 * alpha);
    ctx.lineWidth = Math.max(1.8, R * 0.06);
    ctx.setLineDash([R * 0.56, R * 0.3]);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.15, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = withAlpha(MAGENTA, 0.5 * alpha);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.66, 0, TAU);
    ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 8; i++) {
      const a = time * 0.8 + (i * TAU) / 8;
      const rr = rad * (0.76 + 0.28 * Math.sin(time * 1.4 + i));
      const sx = x + Math.cos(a) * rr;
      const sy = y + R * 0.46 + Math.sin(a) * rr * 0.38 - ((time * 18 + i * 21) % (R * 1.75));
      drawTwinkle(ctx, sx, sy, R * (0.1 + (i % 3) * 0.028), i % 2 ? CYAN : WHITE, (0.7 + pulse * 0.25) * alpha, time + i);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const a = time * 0.85 + (i * TAU) / 3;
      const px = x + Math.cos(a) * R * 1.28;
      const py = y + R * 0.22 + Math.sin(a) * R * 0.48 - ((time * 14 + i * 20) % (R * 1.1));
      drawTwinkle(ctx, px, py, R * 0.11, i % 2 ? evo.trail : WHITE, 0.72 * alpha, time * 1.2 + i);
    }
  }
  ctx.restore();
}

// ── Legs / sculpted boots ────────────────────────────────────────────────────
export function drawLegs(ctx: Ctx, look: Look): void {
  const { R, runPhase: ph, moving, primary, secondary, trail } = look;
  const stride = moving ? 1 : 0.18;
  for (const s of [-1, 1] as const) {
    const phase = ph + (s < 0 ? 0 : Math.PI);
    const lift = Math.max(0, Math.sin(phase)) * R * 0.16 * stride;
    const fx = s * R * 0.27;
    const fy = R * 0.87 - lift;
    const bootGrad = cachedLinearGradient(ctx, `boot-${look.evo.shape}`, fx - R * 0.18, fy - R * 0.12, fx + R * 0.18, fy + R * 0.12, [
      [0, mixHex(primary, secondary, 0.22)],
      [0.55, darken(mixHex(primary, secondary, 0.52), 0.16)],
      [1, darken(secondary, 0.42)],
    ]);
    ctx.fillStyle = bootGrad;
    ctx.beginPath();
    ctx.ellipse(fx, fy, R * 0.2, R * 0.12, s * 0.08, 0, TAU);
    ctx.fill();
    strokeRefined(ctx, secondary, primary, R, 0.032, 0.9);
    // Subtle metallic/leather toe highlight.
    ctx.fillStyle = withAlpha(lighten(trail, 0.35), 0.44);
    ctx.beginPath();
    ctx.ellipse(fx + s * R * 0.02 - R * 0.03, fy - R * 0.035, R * 0.1, R * 0.036, -0.15, 0, TAU);
    ctx.fill();
  }
}

// ── Back layer: cape, wings, tail, scarf ribbons ────────────────────────────
export function drawBack(ctx: Ctx, look: Look): void {
  const { time, tier, evo } = look;
  const hy = look.hy;
  const sway = Math.sin(time * 4.8 + tier * 1.3);
  drawCloak(ctx, look, hy, sway);
  drawWings(ctx, look, hy, sway);
  drawTail(ctx, look, sway);
  if (evo.traits.cloak === 'scarfTrail' || evo.shape === 'cat') drawScarfTrail(ctx, look);
}

function drawCloak(ctx: Ctx, look: Look, hy: number, sway: number): void {
  const { R, primary, secondary, trail, gem, evo } = look;
  void hy;
  const kind = evo.traits.cloak;
  if (kind === 'none' || kind === 'scarfTrail') return;
  const wind = look.moving ? 0.22 : 0.08;
  const hemSway = sway * R * 0.12 + wind * R * 0.48;
  const wide = kind === 'royalMantle' ? 1.12 : kind === 'heroCape' ? 0.92 : kind === 'hoodedCloak' ? 0.94 : kind === 'wizardCloak' ? 0.78 : 0.66;
  const len = kind === 'royalMantle' ? 1.54 : kind === 'hoodedCloak' ? 1.4 : kind === 'heroCape' ? 1.24 : kind === 'wizardCloak' ? 1.1 : 0.92;
  const c1 = kind === 'hoodedCloak' ? darken(secondary, 0.1)
    : kind === 'royalMantle' ? mixHex(NIGHT, secondary, 0.52)
    : kind === 'wizardCloak' ? mixHex(secondary, primary, 0.26)
    : mixHex(primary, secondary, 0.3);
  const c2 = kind === 'heroCape' ? lighten(primary, 0.18)
    : kind === 'royalMantle' ? darken(secondary, 0.32)
    : kind === 'hoodedCloak' ? darken(secondary, 0.46)
    : mixHex(primary, secondary, 0.62);

  // Inner dark shadow lining.
  const g = cachedLinearGradient(ctx, `cloak-${kind}`, 0, R * 0.02, 0, R * len, [
    [0, c1],
    [0.52, c2],
    [1, darken(c2, 0.34)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-R * wide * 0.55, R * 0.02);
  ctx.quadraticCurveTo(-R * wide * 1.06, R * (len * 0.46), -R * wide + hemSway, R * len);
  if (kind === 'hoodedCloak') {
    for (let i = 0; i < 5; i++) {
      const t0 = (i + 0.5) / 5;
      const x = -R * wide + hemSway + R * wide * 2 * t0;
      ctx.lineTo(x, R * (len - 0.16 + (i % 2) * 0.14));
      ctx.lineTo(x + R * wide * 0.2, R * (len + 0.05 - (i % 2) * 0.08));
    }
  } else {
    ctx.quadraticCurveTo(sway * R * 0.08, R * (len + 0.16), R * wide + hemSway, R * len);
  }
  ctx.quadraticCurveTo(R * wide * 1.06, R * (len * 0.46), R * wide * 0.55, R * 0.02);
  ctx.quadraticCurveTo(0, -R * 0.16, -R * wide * 0.55, R * 0.02);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  // Subtle vertical cloth fold shadows.
  ctx.save();
  ctx.clip();
  for (const s of [-0.42, 0.18, 0.52] as const) {
    ctx.strokeStyle = withAlpha(s < 0 ? VOID : WHITE, s < 0 ? 0.24 : 0.1);
    ctx.lineWidth = Math.max(2, R * 0.12);
    ctx.beginPath();
    ctx.moveTo(s * R * wide * 0.5, R * 0.06);
    ctx.quadraticCurveTo(s * R * wide * 0.78 + hemSway * 0.35, R * (len * 0.55), s * R * wide * 0.9 + hemSway, R * len);
    ctx.stroke();
  }
  ctx.restore();

  // Embroidered luminous rim border.
  ctx.strokeStyle = withAlpha(kind === 'royalMantle' ? CYAN : kind === 'heroCape' ? GOLD : trail, 0.8);
  ctx.lineWidth = Math.max(1.2, R * 0.036);
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (kind === 'royalMantle') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const sx = -R * 0.72 + i * R * 0.29 + Math.sin(look.time * 1.4 + i) * R * 0.05;
      const sy = R * (0.36 + (i % 3) * 0.28);
      drawTwinkle(ctx, sx, sy, R * (0.09 + (i % 2) * 0.03), i % 2 ? CYAN : MAGENTA, 0.85, look.time + i);
    }
    ctx.restore();
  }
  if (kind === 'wizardCloak' || kind === 'heroCape') {
    ctx.strokeStyle = withAlpha(kind === 'heroCape' ? GOLD : mixHex(ICE, gem, 0.35), 0.78);
    ctx.lineWidth = Math.max(1.2, R * 0.04);
    ctx.beginPath();
    ctx.moveTo(-R * wide * 0.86 + hemSway * 0.8, R * (len - 0.07));
    ctx.quadraticCurveTo(hemSway * 0.55, R * (len + 0.06), R * wide * 0.86 + hemSway * 0.8, R * (len - 0.07));
    ctx.stroke();
  }
}

function drawWings(ctx: Ctx, look: Look, hy: number, sway: number): void {
  const { R, time, primary, secondary, gem, evo } = look;
  const kind = evo.traits.wings;
  if (kind === 'none') return;
  void sway;
  const flapBase = kind === 'tinyBat'
    ? Math.sin(time * 5.8) * 0.14
    : Math.sin(time * (look.moving ? 5.2 : 2.6) + 0.8) * (kind === 'energyWings' ? 0.065 : 0.11);
  const wingY = hy + R * 0.34;

  if (kind === 'tinyBat') {
    // Sleek layered tattered shadow-reaper wings.
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * R * 0.4, wingY);
      ctx.rotate(s * (-0.28 + flapBase));
      const span = R * 1.28;
      const g = cachedLinearGradient(ctx, 'reaper-wing', 0, 0, s * span, -R * 0.5, [
        [0, mixHex(primary, secondary, 0.38)],
        [0.6, secondary],
        [1, darken(secondary, 0.45)],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * span * 0.48, -R * 0.72, s * span, -R * 0.56);
      ctx.quadraticCurveTo(s * span * 0.76, -R * 0.28, s * span * 0.86, -R * 0.02);
      ctx.quadraticCurveTo(s * span * 0.58, -R * 0.14, s * span * 0.56, R * 0.22);
      ctx.quadraticCurveTo(s * span * 0.34, 0, 0, R * 0.24);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      strokeRefined(ctx, secondary, primary, R, 0.032, 0.9);
      ctx.strokeStyle = withAlpha(primary, 0.46);
      ctx.lineWidth = Math.max(0.9, R * 0.022);
      ctx.beginPath();
      ctx.moveTo(0, R * 0.02);
      ctx.lineTo(s * span * 0.92, -R * 0.5);
      ctx.moveTo(s * R * 0.1, R * 0.06);
      ctx.lineTo(s * span * 0.74, -R * 0.04);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  if (kind === 'lightFeather' || kind === 'flameFeather') {
    const flame = kind === 'flameFeather';
    const span = flame ? 2.28 : 1.82;
    const rows = flame ? 4 : 3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * R * 0.28, wingY);
      ctx.rotate(s * (-0.18 + flapBase));
      drawGlow(ctx, s * R * span * 0.42, -R * 0.28, R * span * 0.68, flame ? EMBER : GOLD, 0.3);
      for (let r = 0; r < rows; r++) {
        const len = R * span * (1 - r * 0.18);
        const featherCount = flame ? 5 : 4;
        for (let f = 0; f < featherCount; f++) {
          const k = f / Math.max(1, featherCount - 1);
          const ang = -0.14 - k * 0.84 - r * 0.08 + (flame ? Math.sin(time * 6.5 + r + f + s) * 0.048 : 0);
          const fl = len * (0.64 + k * 0.4) * (1 - r * 0.08);
          const bx = s * R * 0.08 * r;
          const by = R * 0.06 * r;
          const tx = bx + s * Math.cos(ang) * fl;
          const ty = by + Math.sin(ang) * fl;
          const nx = -Math.sin(ang) * R * 0.15;
          const ny = Math.cos(ang) * R * 0.15;
          const fg = cachedLinearGradient(ctx, `feather-${flame ? 'f' : 'h'}-${r}`, bx, by, tx, ty, flame
            ? [[0, BLOOD], [0.28, EMBER], [0.7, GOLD], [1, WHITE]]
            : [[0, mixHex(primary, GOLD, 0.35)], [0.48, GOLD], [1, WHITE]]);
          ctx.beginPath();
          ctx.moveTo(bx, by - R * 0.05);
          ctx.quadraticCurveTo((bx + tx) * 0.5 + nx, (by + ty) * 0.5 + ny, tx, ty);
          ctx.quadraticCurveTo((bx + tx) * 0.5 - nx, (by + ty) * 0.5 - ny, bx, by + R * 0.07);
          ctx.closePath();
          ctx.fillStyle = fg;
          ctx.globalAlpha = 0.86 - r * 0.11;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = withAlpha(flame ? (f % 2 ? GOLD : WHITE) : WHITE, 0.65);
          ctx.lineWidth = Math.max(0.85, R * 0.022);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (kind === 'dragonWing') {
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * R * 0.34, wingY - R * 0.08);
      ctx.rotate(s * (-0.2 + flapBase));
      const span = R * 1.92;
      const g = cachedLinearGradient(ctx, 'dragon-wing', 0, 0, s * span, -R * 0.55, [
        [0, lighten(primary, 0.15)],
        [0.45, mixHex(primary, secondary, 0.4)],
        [1, darken(secondary, 0.28)],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, R * 0.1);
      ctx.quadraticCurveTo(s * span * 0.44, -R * 1.04, s * span, -R * 0.68);
      ctx.quadraticCurveTo(s * span * 0.82, -R * 0.32, s * span * 0.82, -R * 0.02);
      ctx.quadraticCurveTo(s * span * 0.62, -R * 0.22, s * span * 0.56, R * 0.22);
      ctx.quadraticCurveTo(s * span * 0.4, -R * 0.04, s * span * 0.34, R * 0.34);
      ctx.quadraticCurveTo(s * span * 0.2, R * 0.06, 0, R * 0.38);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.94;
      ctx.fill();
      ctx.globalAlpha = 1;
      strokeRefined(ctx, secondary, primary, R, 0.036, 0.9);
      // Translucent subsurface glow inside membrane.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, s * span * 0.42, -R * 0.16, R * 0.72, TOXIC, 0.22);
      ctx.restore();
      // Wing finger bones & top thumb claw.
      ctx.strokeStyle = withAlpha(mixHex(GOLD, gem, 0.4), 0.88);
      ctx.lineWidth = Math.max(1.2, R * 0.04);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, R * 0.12);
      ctx.lineTo(s * span * 0.98, -R * 0.64);
      ctx.moveTo(s * R * 0.16, R * 0.14);
      ctx.lineTo(s * span * 0.78, -R * 0.04);
      ctx.moveTo(s * R * 0.14, R * 0.2);
      ctx.lineTo(s * span * 0.54, R * 0.2);
      ctx.stroke();
      ctx.fillStyle = mixHex(GOLD, WHITE, 0.3);
      ctx.beginPath();
      ctx.moveTo(s * span * 0.48, -R * 0.66);
      ctx.lineTo(s * span * 0.56, -R * 0.88);
      ctx.lineTo(s * span * 0.6, -R * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  if (kind === 'energyWings') {
    // Colossal 5-shard crystalline prismatic wings (Tier 12 signature silhouette).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1] as const) {
      const flap = -0.12 + flapBase * 0.65;
      ctx.save();
      ctx.translate(s * R * 0.34, wingY - R * 0.1);
      ctx.rotate(s * flap);
      drawGlow(ctx, s * R * 0.92, -R * 0.35, R * 1.48, MAGENTA, 0.28 + Math.sin(time * 3.1) * 0.05);
      drawGlow(ctx, s * R * 0.5, -R * 0.12, R * 0.88, CYAN, 0.26);
      for (let i = 0; i < ENERGY_SHARDS.length; i++) {
        const [sy, sl, sw] = ENERGY_SHARDS[i]!;
        const pulse = 0.76 + 0.24 * Math.sin(time * 3.8 + i * 1.1 + s);
        const ex = s * R * sl;
        const ey = R * sy;
        const g = cachedLinearGradient(ctx, `energy-wing-${i}`, 0, 0, ex, ey, [
          [0, withAlpha(CYAN, 0.92)],
          [0.45, withAlpha(VIOLET, 0.82)],
          [0.85, withAlpha(MAGENTA, 0.86)],
          [1, withAlpha(WHITE, 0.9)],
        ]);
        ctx.globalAlpha = pulse * 0.88;
        ctx.beginPath();
        ctx.moveTo(s * R * 0.06, R * 0.02 + i * R * 0.03);
        ctx.lineTo(ex * 0.52, ey - R * sw);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex * 0.48, ey + R * sw * 0.82);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.88);
        ctx.lineWidth = Math.max(0.95, R * 0.026);
        ctx.stroke();
        // Inner crystalline spine facet.
        ctx.strokeStyle = withAlpha(CYAN, 0.65);
        ctx.lineWidth = Math.max(0.8, R * 0.018);
        ctx.beginPath();
        ctx.moveTo(s * R * 0.12, R * 0.02 + i * R * 0.03);
        ctx.lineTo(ex * 0.94, ey);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  void gem;
}

function drawTail(ctx: Ctx, look: Look, sway: number): void {
  const { R, time, primary, secondary, trail, gem, evo } = look;
  const kind = evo.traits.tail;
  if (kind === 'none') return;
  ctx.save();
  const baseY = R * 0.56;
  if (kind === 'impTail') {
    const w = sway * R * 0.16;
    ctx.strokeStyle = mixHex(primary, secondary, 0.28);
    ctx.lineWidth = Math.max(2.6, R * 0.115);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(R * 0.3, baseY);
    ctx.bezierCurveTo(R * 0.86, baseY + R * 0.24, R * 1.18 + w, baseY - R * 0.18, R * 0.98 + w, baseY - R * 0.58);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(trail, 0.6);
    ctx.lineWidth = Math.max(1.0, R * 0.032);
    ctx.stroke();
    // Glowing heart/spade tip.
    const tx = R * 0.98 + w;
    const ty = baseY - R * 0.58;
    ctx.fillStyle = mixHex(primary, VIOLET, 0.3);
    ctx.beginPath();
    ctx.moveTo(tx, ty - R * 0.26);
    ctx.quadraticCurveTo(tx + R * 0.26, ty - R * 0.06, tx, ty + R * 0.16);
    ctx.quadraticCurveTo(tx - R * 0.26, ty - R * 0.06, tx, ty - R * 0.26);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.85);
    ctx.lineWidth = Math.max(0.95, R * 0.028);
    ctx.stroke();
  } else if (kind === 'catTail' || kind === 'foxTail') {
    const w = sway * R * 0.22;
    const fluffy = kind === 'foxTail' ? 1.25 : 1;
    const g = cachedLinearGradient(ctx, 'cat-tail', R * 0.2, baseY, R * 1.0 + w, baseY - R * 0.8, [
      [0, primary],
      [0.62, mixHex(primary, EMBER, 0.25)],
      [1, lighten(mixHex(primary, WHITE, 0.42), 0.22)],
    ]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = g;
    ctx.lineWidth = R * 0.28 * fluffy;
    ctx.beginPath();
    ctx.moveTo(R * 0.24, baseY);
    ctx.bezierCurveTo(R * 0.94, baseY + R * 0.3, R * 1.28 + w * 0.4, baseY - R * 0.1, R * 1.04 + w, baseY - R * 0.68);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(WHITE, 0.72);
    ctx.lineWidth = R * 0.18 * fluffy;
    ctx.beginPath();
    ctx.moveTo(R * 1.08 + w * 0.6, baseY - R * 0.48);
    ctx.lineTo(R * 1.04 + w, baseY - R * 0.68);
    ctx.stroke();
  } else if (kind === 'bunnyPuff') {
    const puff = 1 + Math.sin(time * 4 + 1) * 0.04;
    const cx = R * 0.5;
    const cy = baseY + R * 0.14;
    ctx.fillStyle = mixHex(WHITE, primary, 0.16);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.24 * puff, 0, TAU);
    ctx.arc(cx + R * 0.18, cy - R * 0.07, R * 0.17 * puff, 0, TAU);
    ctx.arc(cx - R * 0.1, cy + R * 0.13, R * 0.16 * puff, 0, TAU);
    ctx.fill();
    strokeRefined(ctx, secondary, primary, R, 0.028, 0.72);
  } else if (kind === 'dragonTail') {
    const w = sway * R * 0.2;
    const g = cachedLinearGradient(ctx, 'dragon-tail', R * 0.2, baseY, R * 1.35, baseY - R * 0.55, [
      [0, mixHex(primary, secondary, 0.35)],
      [0.55, primary],
      [1, mixHex(primary, TOXIC, 0.45)],
    ]);
    ctx.strokeStyle = g;
    ctx.lineCap = 'round';
    for (let i = 0; i < DRAGON_TAIL_PTS.length - 1; i++) {
      const a = DRAGON_TAIL_PTS[i]!;
      const b = DRAGON_TAIL_PTS[i + 1]!;
      ctx.lineWidth = (a[2] + b[2]) * R * 0.48;
      ctx.beginPath();
      ctx.moveTo(R * a[0], baseY + R * a[1]);
      ctx.quadraticCurveTo(R * (a[0] + b[0]) * 0.5, baseY + R * (a[1] + b[1]) * 0.5 - R * 0.12, R * b[0], baseY + R * b[1]);
      ctx.stroke();
    }
    ctx.fillStyle = withAlpha(GOLD, 0.92);
    for (let i = 0; i < 3; i++) {
      const k = 0.28 + i * 0.25;
      const sx = R * (0.3 + k * 0.84);
      const sy = baseY + R * 0.2 * Math.sin(k * Math.PI) - R * 0.06;
      ctx.beginPath();
      ctx.moveTo(sx - R * 0.075, sy - R * 0.12);
      ctx.lineTo(sx + R * 0.02, sy - R * 0.38);
      ctx.lineTo(sx + R * 0.095, sy - R * 0.12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, R * 1.24 + w * 0.5, baseY - R * 0.62, R * 0.34, TOXIC, 0.58);
    ctx.restore();
  } else if (kind === 'phoenixTail') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const k = (i - 2) * 0.55;
      const w = Math.sin(time * 4.5 + i * 1.1) * R * 0.16;
      const tx = R * (0.58 + k * 0.34) + w;
      const ty = baseY + R * (0.98 - Math.abs(k) * 0.2);
      const g = cachedLinearGradient(ctx, `phoenix-tail-${i}`, R * 0.1, baseY - R * 0.1, tx, ty, [
        [0, WHITE],
        [0.32, GOLD],
        [0.68, EMBER],
        [1, withAlpha(BLOOD, 0.45)],
      ]);
      drawGlow(ctx, (R * 0.1 + tx) * 0.5, (baseY + ty) * 0.5, R * 0.4, i % 2 === 0 ? GOLD : EMBER, 0.32);
      ctx.beginPath();
      ctx.moveTo(R * 0.1 + k * R * 0.08, baseY - R * 0.08);
      ctx.quadraticCurveTo(R * (0.62 + k * 0.28) + w, baseY + R * 0.28, tx, ty);
      ctx.quadraticCurveTo(R * (0.36 + k * 0.22) + w * 0.6, baseY + R * 0.44, R * 0.06 + k * R * 0.07, baseY + R * 0.08);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = withAlpha(WHITE, 0.72);
      ctx.lineWidth = Math.max(0.85, R * 0.022);
      ctx.stroke();
    }
    ctx.restore();
  } else if (kind === 'starTail') {
    const w = Math.sin(time * 3.2) * R * 0.18;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = cachedLinearGradient(ctx, 'star-tail', R * 0.1, baseY, R * 1.38, baseY + R * 0.25, [
      [0, withAlpha(CYAN, 0.92)],
      [0.5, withAlpha(VIOLET, 0.75)],
      [1, withAlpha(MAGENTA, 0.92)],
    ]);
    ctx.strokeStyle = g;
    ctx.lineWidth = Math.max(2.6, R * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.bezierCurveTo(R * 0.62, baseY + R * 0.34, R * 1.28 + w, baseY + R * 0.24, R * 1.36 + w, baseY - R * 0.3);
    ctx.stroke();
    drawGlow(ctx, R * 1.36 + w, baseY - R * 0.32, R * 0.42, MAGENTA, 0.68);
    drawTwinkle(ctx, R * 1.36 + w, baseY - R * 0.32, R * 0.34, WHITE, 0.95, time * 1.2);
    ctx.restore();
  }
  ctx.restore();
  void gem;
}

function drawScarfTrail(ctx: Ctx, look: Look): void {
  const { R, time, primary, secondary, trail, evo } = look;
  const cat = evo.shape === 'cat';
  const count = cat ? 1 : 2;
  for (let i = 0; i < count; i++) {
    const s = count === 1 ? 1 : i === 0 ? -1 : 1;
    const w1 = Math.sin(time * 5.0 + i * 1.7) * R * 0.18;
    const w2 = Math.sin(time * 3.9 + i * 2.1 + 1) * R * 0.26;
    const len = cat ? 0.96 : 1.24;
    const g = cachedLinearGradient(ctx, `scarf-trail-${i}`, 0, R * 0.1, s * R * 0.8, R * len, [
      [0, mixHex(primary, secondary, 0.2)],
      [0.58, mixHex(primary, secondary, 0.56)],
      [1, darken(secondary, 0.18)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.3, R * 0.08);
    ctx.bezierCurveTo(s * R * 0.62 + w1, R * 0.34, s * R * 1.14 + w2, R * 0.52, s * R * 0.88 + w2, R * len);
    ctx.quadraticCurveTo(s * R * 0.56 + w2 * 0.6, R * (len - 0.1), s * R * 0.42 + w1 * 0.4, R * 0.72);
    ctx.bezierCurveTo(s * R * 0.5 + w1 * 0.4, R * 0.46, s * R * 0.34, R * 0.28, s * R * 0.16, R * 0.2);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(cat ? GOLD : look.gem, 0.78);
    ctx.lineWidth = Math.max(1.0, R * 0.032);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(trail, 0.52);
    ctx.lineWidth = Math.max(0.9, R * 0.025);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.3, R * 0.18);
    ctx.bezierCurveTo(s * R * 0.56 + w1 * 0.8, R * 0.4, s * R * 0.92 + w2 * 0.8, R * 0.56, s * R * 0.78 + w2, R * (len - 0.08));
    ctx.stroke();
  }
}

// ── Torso + detailed material outfits ────────────────────────────────────────
export function drawOutfit(ctx: Ctx, look: Look): void {
  const { R, primary, secondary, gem, trail, evo, time } = look;
  const shape = evo.shape;
  const cy = R * 0.43;

  // Stubby articulated arms with subtle metallic/cloth shading.
  for (const s of [-1, 1] as const) {
    const swing = look.moving ? Math.sin(look.runPhase + (s < 0 ? 0 : Math.PI)) * R * 0.09 : 0;
    const ax = s * R * 0.58;
    const ay = R * 0.27 + swing;
    const armCol = shape === 'knight' || shape === 'holyKnight' || shape === 'god' ? mixHex(primary, secondary, 0.38)
      : shape === 'samurai' ? mixHex(primary, secondary, 0.44)
      : shape === 'reaper' || shape === 'assassin' ? darken(secondary, 0.08)
      : primary;
    ctx.fillStyle = armCol;
    ctx.beginPath();
    ctx.ellipse(ax, ay, R * 0.18, R * 0.14, s * 0.45, 0, TAU);
    ctx.fill();
    strokeRefined(ctx, secondary, primary, R, 0.032, 0.86);
    ctx.fillStyle = shape === 'knight' || shape === 'holyKnight' ? withAlpha(mixHex(GOLD, WHITE, 0.35), 0.82) : withAlpha(lighten(primary, 0.4), 0.55);
    ctx.beginPath();
    ctx.ellipse(ax + s * R * 0.03, ay + R * 0.03, R * 0.085, R * 0.072, 0, 0, TAU);
    ctx.fill();
  }

  // Sculpted torso base (top-left key light → deep bottom-right shade).
  const bodyGrad = cachedRadialGradient(ctx, `body-${shape}`, -R * 0.22, R * 0.12, R * 0.06, 0, cy, R * 0.86, [
    [0, lighten(primary, 0.38)],
    [0.48, primary],
    [0.86, mixHex(primary, secondary, 0.52)],
    [1, darken(secondary, 0.25)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, cy, R * 0.56, R * 0.45, 0, 0, TAU);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  strokeRefined(ctx, secondary, primary, R, 0.038, 0.88);
  // Subtle lower-right rim reflection from the floor aura.
  drawSpecularArc(ctx, 0, cy, R * 0.52, R * 0.41, 0.22 * Math.PI, 0.62 * Math.PI, R * 0.028, 0.34, trail);

  switch (shape) {
    case 'imp': {
      fillEllipse(ctx, 0, cy + R * 0.05, R * 0.34, R * 0.28, withAlpha(lighten(gem, 0.28), 0.46));
      fillEllipse(ctx, -R * 0.12, cy - R * 0.16, R * 0.18, R * 0.07, withAlpha(WHITE, 0.28), -0.32);
      // Little glowing heart/diamond brooch at collar.
      ctx.fillStyle = gem;
      ctx.beginPath();
      diamondPath(ctx, 0, R * 0.18, R * 0.065, R * 0.085);
      ctx.fill();
      break;
    }
    case 'cat': {
      fillEllipse(ctx, 0, cy + R * 0.05, R * 0.34, R * 0.28, withAlpha(mixHex(WHITE, primary, 0.18), 0.84));
      ctx.strokeStyle = mixHex(primary, BLOOD, 0.38);
      ctx.lineWidth = Math.max(2.0, R * 0.08);
      ctx.beginPath();
      ctx.arc(0, R * 0.04, R * 0.42, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      const bellGrad = cachedRadialGradient(ctx, 'cat-bell', -R * 0.04, R * 0.36, R * 0.02, 0, R * 0.4, R * 0.13, [
        [0, WHITE], [0.45, GOLD], [1, darken(EMBER, 0.28)],
      ]);
      ctx.fillStyle = bellGrad;
      ctx.beginPath();
      circlePath(ctx, 0, R * 0.4, R * 0.115);
      ctx.fill();
      strokeRefined(ctx, secondary, GOLD, R, 0.024, 0.78);
      ctx.beginPath();
      ctx.moveTo(-R * 0.05, R * 0.42);
      ctx.lineTo(R * 0.05, R * 0.42);
      ctx.stroke();
      break;
    }
    case 'bunny': {
      const plate = cachedLinearGradient(ctx, 'bunny-plate', -R * 0.36, R * 0.02, R * 0.36, R * 0.62, [
        [0, WHITE],
        [0.45, mixHex(WHITE, primary, 0.3)],
        [1, mixHex(primary, secondary, 0.28)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.38, R * 0.31, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.9);
      ctx.lineWidth = Math.max(1.2, R * 0.04);
      ctx.stroke();
      ctx.fillStyle = withAlpha(PINK, 0.95);
      ctx.beginPath();
      heartPath(ctx, 0, cy - R * 0.04, R * 0.125);
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.85);
      ctx.lineWidth = Math.max(0.9, R * 0.024);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(mixHex(GOLD, WHITE, 0.25), 0.9);
      ctx.lineWidth = Math.max(1.6, R * 0.056);
      ctx.beginPath();
      ctx.moveTo(-R * 0.44, cy + R * 0.26);
      ctx.quadraticCurveTo(0, cy + R * 0.4, R * 0.44, cy + R * 0.26);
      ctx.stroke();
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = mixHex(WHITE, primary, 0.32);
        ctx.beginPath();
        ctx.arc(s * R * 0.48, R * 0.07, R * 0.16, 0, TAU);
        ctx.fill();
        strokeRefined(ctx, secondary, primary, R, 0.028, 0.72);
      }
      break;
    }
    case 'knight': {
      const plate = cachedLinearGradient(ctx, 'knight-plate', -R * 0.4, R * 0.0, R * 0.4, R * 0.76, [
        [0, lighten(primary, 0.56)],
        [0.34, primary],
        [0.74, mixHex(primary, secondary, 0.58)],
        [1, darken(secondary, 0.2)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.42, R * 0.35, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(ICE, 0.84);
      ctx.lineWidth = Math.max(1.1, R * 0.036);
      ctx.stroke();
      // Heraldic tabard strip.
      ctx.fillStyle = mixHex(WHITE, trail, 0.38);
      ctx.beginPath();
      ctx.moveTo(-R * 0.14, R * 0.2);
      ctx.lineTo(R * 0.14, R * 0.2);
      ctx.lineTo(R * 0.18, R * 0.85);
      ctx.lineTo(0, R * 0.74);
      ctx.lineTo(-R * 0.18, R * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.9);
      ctx.lineWidth = Math.max(1.1, R * 0.034);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(GOLD, 0.95);
      ctx.lineWidth = Math.max(1.6, R * 0.056);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, cy - R * 0.18);
      ctx.lineTo(0, cy + R * 0.1);
      ctx.moveTo(-R * 0.11, cy - R * 0.05);
      ctx.lineTo(R * 0.11, cy - R * 0.05);
      ctx.stroke();
      // Sculpted belt + steel pauldrons.
      ctx.strokeStyle = darken(secondary, 0.24);
      ctx.lineWidth = Math.max(2.0, R * 0.072);
      ctx.beginPath();
      ctx.moveTo(-R * 0.44, R * 0.3);
      ctx.quadraticCurveTo(0, R * 0.42, R * 0.44, R * 0.3);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      roundRect(ctx, -R * 0.085, R * 0.32, R * 0.17, R * 0.12, R * 0.035);
      ctx.fill();
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(s * R * 0.54, R * 0.03, R * 0.23, R * 0.17, s * 0.32, 0, TAU);
        ctx.fillStyle = cachedLinearGradient(ctx, `k-paul-${s}`, s * R * 0.35, -R * 0.1, s * R * 0.72, R * 0.18, [
          [0, lighten(primary, 0.45)], [0.55, primary], [1, secondary],
        ]);
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.9);
        ctx.lineWidth = Math.max(1.1, R * 0.034);
        ctx.stroke();
        ctx.fillStyle = withAlpha(WHITE, 0.7);
        ctx.beginPath();
        circlePath(ctx, s * R * 0.58, R * 0.01, R * 0.045);
        ctx.fill();
      }
      break;
    }
    case 'assassin': {
      const suit = cachedLinearGradient(ctx, 'assassin-suit', -R * 0.4, R * 0.0, R * 0.4, R * 0.8, [
        [0, mixHex(primary, secondary, 0.25)],
        [0.58, mixHex(secondary, NIGHT, 0.25)],
        [1, darken(VOID, 0.05)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy + R * 0.02, R * 0.44, R * 0.37, 0, 0, TAU);
      ctx.fillStyle = suit;
      ctx.fill();
      strokeRefined(ctx, secondary, primary, R, 0.032, 0.88);
      ctx.lineCap = 'round';
      ctx.strokeStyle = withAlpha(gem, 0.86);
      ctx.lineWidth = Math.max(1.6, R * 0.052);
      ctx.beginPath();
      ctx.moveTo(-R * 0.34, R * 0.1);
      ctx.lineTo(R * 0.32, R * 0.52);
      ctx.moveTo(R * 0.34, R * 0.1);
      ctx.lineTo(-R * 0.32, R * 0.52);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(WHITE, 0.48);
      ctx.lineWidth = Math.max(0.9, R * 0.022);
      ctx.stroke();
      ctx.strokeStyle = mixHex(primary, MAGENTA, 0.3);
      ctx.lineWidth = Math.max(2.2, R * 0.088);
      ctx.beginPath();
      ctx.moveTo(-R * 0.44, R * 0.5);
      ctx.quadraticCurveTo(0, R * 0.64, R * 0.44, R * 0.5);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      diamondPath(ctx, 0, R * 0.58, R * 0.09, R * 0.12);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(R * 0.5, R * 0.05, R * 0.2, R * 0.15, 0.38, 0, TAU);
      ctx.fillStyle = mixHex(secondary, primary, 0.42);
      ctx.fill();
      strokeRefined(ctx, secondary, primary, R, 0.03, 0.88);
      break;
    }
    case 'samurai': {
      for (let i = 0; i < 3; i++) {
        const y = R * (0.12 + i * 0.17);
        const w = R * (0.42 + i * 0.044);
        const col = i % 2 === 0 ? mixHex(primary, secondary, 0.28) : mixHex(primary, secondary, 0.52);
        ctx.beginPath();
        ctx.ellipse(0, y + R * 0.14, w, R * 0.18, 0, 0, Math.PI);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.85);
        ctx.lineWidth = Math.max(1.1, R * 0.034);
        ctx.stroke();
        ctx.fillStyle = withAlpha(GOLD, 0.9);
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath();
          circlePath(ctx, k * R * 0.14, y + R * 0.23, R * 0.028);
          ctx.fill();
        }
      }
      ctx.strokeStyle = mixHex(GOLD, EMBER, 0.25);
      ctx.lineWidth = Math.max(2.2, R * 0.088);
      ctx.beginPath();
      ctx.moveTo(-R * 0.42, R * 0.26);
      ctx.quadraticCurveTo(0, R * 0.36, R * 0.42, R * 0.26);
      ctx.stroke();
      ctx.fillStyle = mixHex(GOLD, WHITE, 0.32);
      ctx.beginPath();
      ctx.arc(0, R * 0.32, R * 0.08, 0, TAU);
      ctx.fill();
      for (const s of [-1, 1] as const) {
        ctx.save();
        ctx.translate(s * R * 0.56, R * 0.06);
        ctx.rotate(s * 0.22);
        ctx.fillStyle = mixHex(primary, secondary, 0.32);
        ctx.beginPath();
        ctx.moveTo(-R * 0.12, -R * 0.09);
        ctx.lineTo(R * 0.16, -R * 0.05);
        ctx.lineTo(R * 0.21, R * 0.42);
        ctx.lineTo(-R * 0.1, R * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.92);
        ctx.lineWidth = Math.max(1.1, R * 0.034);
        ctx.stroke();
        ctx.strokeStyle = withAlpha(darken(secondary, 0.3), 0.78);
        ctx.lineWidth = Math.max(0.95, R * 0.028);
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.moveTo(-R * 0.1, R * (0.06 + k * 0.15));
          ctx.lineTo(R * 0.18, R * (0.1 + k * 0.15));
          ctx.stroke();
        }
        ctx.restore();
      }
      break;
    }
    case 'sage': {
      const robe = cachedLinearGradient(ctx, 'sage-robe', -R * 0.5, R * 0.0, R * 0.5, R * 1.04, [
        [0, lighten(primary, 0.28)],
        [0.44, mixHex(primary, secondary, 0.34)],
        [1, darken(secondary, 0.2)],
      ]);
      ctx.beginPath();
      ctx.moveTo(-R * 0.4, R * 0.04);
      ctx.quadraticCurveTo(-R * 0.7, R * 0.72, -R * 0.62 + Math.sin(time * 3) * R * 0.04, R * 1.06);
      ctx.quadraticCurveTo(0, R * 1.2, R * 0.62 + Math.sin(time * 3 + 1) * R * 0.04, R * 1.06);
      ctx.quadraticCurveTo(R * 0.7, R * 0.72, R * 0.4, R * 0.04);
      ctx.quadraticCurveTo(0, -R * 0.12, -R * 0.4, R * 0.04);
      ctx.closePath();
      ctx.fillStyle = robe;
      ctx.fill();
      strokeRefined(ctx, secondary, primary, R, 0.036, 0.88);
      ctx.fillStyle = withAlpha(mixHex(ICE, primary, 0.28), 0.82);
      ctx.beginPath();
      ctx.moveTo(-R * 0.13, R * 0.1);
      ctx.quadraticCurveTo(-R * 0.18, R * 0.66, -R * 0.24, R * 1.03);
      ctx.lineTo(R * 0.24, R * 1.03);
      ctx.quadraticCurveTo(R * 0.18, R * 0.66, R * 0.13, R * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.88);
      ctx.lineWidth = Math.max(1.1, R * 0.034);
      ctx.beginPath();
      ctx.moveTo(-R * 0.6, R * 0.99);
      ctx.quadraticCurveTo(0, R * 1.12, R * 0.6, R * 0.99);
      ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const sx = (i % 2 === 0 ? -1 : 1) * R * (0.24 + (i > 1 ? 0.16 : 0));
        const sy = R * (0.34 + (i % 2) * 0.36);
        drawTwinkle(ctx, sx, sy, R * 0.085, GOLD, 0.88, time * 0.6 + i);
      }
      ctx.restore();
      for (let i = 0; i < 2; i++) {
        ctx.fillStyle = gem;
        ctx.beginPath();
        diamondPath(ctx, 0, R * (0.36 + i * 0.26), R * 0.055, R * 0.075);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.82);
        ctx.lineWidth = Math.max(0.85, R * 0.022);
        ctx.stroke();
      }
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = mixHex(primary, secondary, 0.38);
        ctx.beginPath();
        ctx.moveTo(s * R * 0.4, R * 0.06);
        ctx.quadraticCurveTo(s * R * 0.86, R * 0.26, s * R * 0.78, R * 0.66);
        ctx.quadraticCurveTo(s * R * 0.54, R * 0.56, s * R * 0.42, R * 0.36);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.82);
        ctx.lineWidth = Math.max(1.0, R * 0.032);
        ctx.stroke();
      }
      break;
    }
    case 'holyKnight': {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, cy, R * 0.85, GOLD, 0.26 + Math.sin(time * 3) * 0.04);
      ctx.restore();
      const plate = cachedLinearGradient(ctx, 'holy-plate', -R * 0.42, R * 0.0, R * 0.42, R * 0.8, [
        [0, WHITE],
        [0.34, mixHex(GOLD, WHITE, 0.52)],
        [0.72, GOLD],
        [1, mixHex(GOLD, secondary, 0.42)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.43, R * 0.36, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.94);
      ctx.lineWidth = Math.max(1.2, R * 0.038);
      ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, cy - R * 0.04, R * 0.32, CYAN, 0.55);
      ctx.restore();
      ctx.fillStyle = WHITE;
      roundRect(ctx, -R * 0.05, cy - R * 0.22, R * 0.1, R * 0.38, R * 0.04);
      ctx.fill();
      roundRect(ctx, -R * 0.14, cy - R * 0.1, R * 0.28, R * 0.1, R * 0.04);
      ctx.fill();
      ctx.strokeStyle = withAlpha(CYAN, 0.9);
      ctx.lineWidth = Math.max(1.0, R * 0.028);
      roundRect(ctx, -R * 0.05, cy - R * 0.22, R * 0.1, R * 0.38, R * 0.04);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(CYAN, 0.82);
      ctx.lineWidth = Math.max(1.6, R * 0.052);
      ctx.beginPath();
      ctx.moveTo(-R * 0.38, R * 0.32);
      ctx.lineTo(R * 0.38, R * 0.48);
      ctx.stroke();
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(s * R * 0.54, R * 0.02, R * 0.24, R * 0.17, s * 0.28, 0, TAU);
        ctx.fillStyle = mixHex(GOLD, WHITE, 0.35);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.95);
        ctx.lineWidth = Math.max(1.1, R * 0.032);
        ctx.stroke();
        ctx.fillStyle = withAlpha(WHITE, 0.88);
        ctx.beginPath();
        ctx.moveTo(s * R * 0.7, R * 0.0);
        ctx.quadraticCurveTo(s * R * 1.0, -R * 0.22, s * R * 1.06, R * 0.02);
        ctx.quadraticCurveTo(s * R * 0.88, R * 0.02, s * R * 0.72, R * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'reaper': {
      const robe = cachedLinearGradient(ctx, 'reaper-robe', 0, R * 0.0, 0, R * 0.96, [
        [0, mixHex(secondary, primary, 0.32)],
        [0.52, secondary],
        [1, darken(secondary, 0.48)],
      ]);
      ctx.beginPath();
      ctx.moveTo(-R * 0.4, R * 0.02);
      ctx.quadraticCurveTo(-R * 0.62, R * 0.5, -R * 0.5, R * 0.96);
      ctx.quadraticCurveTo(0, R * 1.06, R * 0.5, R * 0.96);
      ctx.quadraticCurveTo(R * 0.62, R * 0.5, R * 0.4, R * 0.02);
      ctx.quadraticCurveTo(0, -R * 0.14, -R * 0.4, R * 0.02);
      ctx.closePath();
      ctx.fillStyle = robe;
      ctx.fill();
      ctx.strokeStyle = withAlpha(primary, 0.6);
      ctx.lineWidth = Math.max(1.1, R * 0.032);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(ICE, 0.52);
      ctx.lineWidth = Math.max(1.0, R * 0.03);
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-R * 0.22, R * (0.44 + i * 0.17));
        ctx.quadraticCurveTo(0, R * (0.52 + i * 0.17), R * 0.22, R * (0.44 + i * 0.17));
        ctx.stroke();
      }
      ctx.fillStyle = mixHex(ICE, WHITE, 0.36);
      ctx.beginPath();
      ctx.ellipse(0, R * 0.2, R * 0.145, R * 0.125, 0, 0, TAU);
      ctx.fill();
      strokeRefined(ctx, secondary, primary, R, 0.026, 0.85);
      ctx.fillStyle = primary;
      ctx.beginPath();
      circlePath(ctx, -R * 0.052, R * 0.19, R * 0.036);
      circlePath(ctx, R * 0.052, R * 0.19, R * 0.036);
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.72);
      ctx.lineWidth = Math.max(1.0, R * 0.028);
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(s * R * 0.16, R * 0.16);
        ctx.quadraticCurveTo(s * R * 0.32, R * 0.08, s * R * 0.44, R * 0.14);
        ctx.stroke();
      }
      break;
    }
    case 'dragon': {
      const plateCol = mixHex(gem, WHITE, 0.32);
      for (let i = 0; i < 3; i++) {
        const w = R * (0.33 - i * 0.042);
        const y = R * (0.26 + i * 0.2);
        ctx.fillStyle = withAlpha(plateCol, 0.88 - i * 0.08);
        roundRect(ctx, -w, y, w * 2, R * 0.16, R * 0.08);
        ctx.fill();
        strokeRefined(ctx, secondary, primary, R, 0.024, 0.7);
      }
      for (const s of [-1, 1] as const) {
        for (let i = 0; i < 2; i++) {
          ctx.fillStyle = mixHex(primary, secondary, 0.22 + i * 0.22);
          ctx.beginPath();
          ctx.ellipse(s * R * (0.42 + i * 0.11), R * (0.14 + i * 0.22), R * 0.12, R * 0.16, s * 0.4, 0, TAU);
          ctx.fill();
          strokeRefined(ctx, secondary, primary, R, 0.026, 0.85);
        }
      }
      ctx.fillStyle = gem;
      ctx.beginPath();
      diamondPath(ctx, 0, cy - R * 0.05, R * 0.1, R * 0.14);
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.88);
      ctx.lineWidth = Math.max(0.95, R * 0.026);
      ctx.stroke();
      break;
    }
    case 'phoenix': {
      for (let layer = 2; layer >= 0; layer--) {
        const len = R * (0.58 + layer * 0.2);
        const cnt = 5 + layer;
        const c = PHOENIX_COLS[layer]!;
        const g = cachedLinearGradient(ctx, `phoenix-skirt-${layer}`, 0, R * 0.16, 0, len + R * 0.2, [
          [0, c[0]!],
          [0.58, c[1]!],
          [1, withAlpha(WHITE, 0.86)],
        ]);
        for (let i = 0; i < cnt; i++) {
          const k = (i / (cnt - 1)) * 2 - 1;
          const a = k * 0.74 + Math.sin(time * 3.4 + i * 1.1 + layer) * 0.045;
          const fl = len * (0.82 + 0.2 * Math.cos(k * 1.2)) - layer * R * 0.09;
          const bx = k * R * 0.14;
          const by = R * 0.28;
          const tx = bx + Math.sin(a) * fl;
          const ty = by + Math.cos(a) * fl;
          const nx = Math.cos(a) * R * (0.14 - layer * 0.015);
          const ny = -Math.sin(a) * R * (0.14 - layer * 0.015);
          ctx.beginPath();
          ctx.moveTo(bx - nx * 0.4, by - ny * 0.4);
          ctx.quadraticCurveTo((bx + tx) * 0.5 - nx, (by + ty) * 0.5 - ny, tx, ty);
          ctx.quadraticCurveTo((bx + tx) * 0.5 + nx, (by + ty) * 0.5 + ny, bx + nx * 0.4, by + ny * 0.4);
          ctx.closePath();
          ctx.fillStyle = g;
          ctx.globalAlpha = 0.92 - layer * 0.06;
          ctx.fill();
          ctx.strokeStyle = withAlpha(WHITE, 0.65);
          ctx.lineWidth = Math.max(0.85, R * 0.022);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      const bod = cachedLinearGradient(ctx, 'phoenix-bodice', 0, R * 0.02, 0, R * 0.44, [
        [0, mixHex(primary, EMBER, 0.3)],
        [0.58, primary],
        [1, EMBER],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, R * 0.24, R * 0.38, R * 0.26, 0, 0, TAU);
      ctx.fillStyle = bod;
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.95);
      ctx.lineWidth = Math.max(1.2, R * 0.038);
      ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, R * 0.24, R * 0.32, GOLD, 0.56 + Math.sin(time * 5) * 0.1);
      drawTwinkle(ctx, 0, R * 0.24, R * 0.18, WHITE, 0.95, time * 0.6);
      ctx.restore();
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = mixHex(GOLD, WHITE, 0.38);
        ctx.beginPath();
        ctx.ellipse(s * R * 0.5, R * 0.1, R * 0.22, R * 0.125, s * 0.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.85);
        ctx.lineWidth = Math.max(0.95, R * 0.026);
        ctx.stroke();
      }
      break;
    }
    case 'god': {
      const plate = cachedLinearGradient(ctx, 'god-plate', -R * 0.44, R * 0.0, R * 0.44, R * 0.82, [
        [0, mixHex(VIOLET, primary, 0.48)],
        [0.4, mixHex(secondary, VIOLET, 0.38)],
        [0.8, darken(secondary, 0.28)],
        [1, darken(VOID, 0.1)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.45, R * 0.37, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(CYAN, 0.92);
      ctx.lineWidth = Math.max(1.3, R * 0.04);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(MAGENTA, 0.9);
      ctx.lineWidth = Math.max(1.1, R * 0.036);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-R * 0.34, R * 0.12);
      ctx.lineTo(0, R * 0.04);
      ctx.lineTo(R * 0.34, R * 0.12);
      ctx.moveTo(-R * 0.3, R * 0.42);
      ctx.quadraticCurveTo(0, R * 0.58, R * 0.3, R * 0.42);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(CYAN, 0.92);
      ctx.lineWidth = Math.max(1.0, R * 0.03);
      ctx.beginPath();
      ctx.moveTo(0, R * 0.04);
      ctx.lineTo(0, R * 0.54);
      ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.72 + Math.sin(time * 4) * 0.18;
      drawGlow(ctx, 0, cy - R * 0.04, R * 0.46, MAGENTA, 0.56 * pulse);
      drawGlow(ctx, 0, cy - R * 0.04, R * 0.22, CYAN, 0.78);
      drawTwinkle(ctx, 0, cy - R * 0.04, R * 0.2, WHITE, 0.98, time * 0.8);
      ctx.restore();
      for (const s of [-1, 1] as const) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, s * R * 0.58, R * 0.04, R * 0.32, s < 0 ? CYAN : MAGENTA, 0.65);
        ctx.restore();
        ctx.beginPath();
        ctx.ellipse(s * R * 0.56, R * 0.04, R * 0.22, R * 0.165, s * 0.3, 0, TAU);
        ctx.fillStyle = mixHex(secondary, primary, 0.42);
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.95);
        ctx.lineWidth = Math.max(1.1, R * 0.034);
        ctx.stroke();
        ctx.fillStyle = s < 0 ? CYAN : MAGENTA;
        ctx.beginPath();
        circlePath(ctx, s * R * 0.56, R * 0.04, R * 0.072);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.92);
        ctx.lineWidth = Math.max(0.9, R * 0.024);
        ctx.stroke();
      }
      break;
    }
  }
}

// ── Front accessories: translucent shield, crystals, celestial rings ─────────
export function drawFront(ctx: Ctx, look: Look): void {
  const { R, time, evo, primary, gem } = look;
  if (evo.traits.shield) {
    const sx = -R * 0.76;
    const sy = R * 0.28 + Math.sin(time * 3 + 1) * R * 0.03;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, sx, sy, R * 0.72, CYAN, 0.28 + Math.sin(time * 4) * 0.05);
    ctx.restore();
    const sg = cachedRadialGradient(ctx, 'bunny-shield', sx - R * 0.12, sy - R * 0.12, R * 0.02, sx, sy, R * 0.42, [
      [0, withAlpha(WHITE, 0.58)],
      [0.48, withAlpha(CYAN, 0.34)],
      [1, withAlpha(VIOLET, 0.42)],
    ]);
    ctx.beginPath();
    ctx.arc(sx, sy, R * 0.4, 0, TAU);
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = withAlpha(ICE, 0.92);
    ctx.lineWidth = Math.max(1.5, R * 0.048);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(WHITE, 0.72);
    ctx.lineWidth = Math.max(1.0, R * 0.028);
    ctx.beginPath();
    ctx.arc(sx, sy, R * 0.28, time * 0.8, time * 0.8 + Math.PI * 1.35);
    ctx.stroke();
    ctx.fillStyle = withAlpha(WHITE, 0.96);
    ctx.beginPath();
    starPath(ctx, sx, sy, 5, R * 0.15, R * 0.062, time * 0.4);
    ctx.fill();
  }
  if (evo.traits.orbitingMotes) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = time * (1.2 + i * 0.18) + (i * TAU) / 3;
      const mx = Math.cos(a) * R * 1.18;
      const my = -R * 0.15 + Math.sin(a) * R * 0.48;
      const bob = Math.sin(time * 3 + i * 2) * R * 0.06;
      drawGlow(ctx, mx, my + bob, R * 0.36, i % 2 ? gem : CYAN, 0.72);
      ctx.save();
      ctx.translate(mx, my + bob);
      ctx.rotate(a * 0.55);
      ctx.beginPath();
      diamondPath(ctx, 0, 0, R * 0.095, R * 0.18);
      ctx.fillStyle = i === 1 ? GOLD : ICE;
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.95);
      ctx.lineWidth = Math.max(0.9, R * 0.024);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  if (evo.shape === 'god') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const a = time * (0.85 + i * 0.36) + i * 1.6;
      ctx.strokeStyle = withAlpha(i === 0 ? CYAN : MAGENTA, 0.38);
      ctx.lineWidth = Math.max(1.1, R * 0.026);
      ctx.setLineDash([R * 0.36, R * 0.22]);
      ctx.beginPath();
      ctx.ellipse(0, R * 0.54, R * (1.16 - i * 0.16), R * (0.32 - i * 0.05), a * 0.22, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
  if (evo.shape === 'reaper') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = time * 1.3 + i * 2.1;
      const px = Math.cos(a) * R * 0.8;
      const py = R * 0.72 + Math.sin(a * 1.3) * R * 0.18;
      drawGlow(ctx, px, py, R * 0.32, i % 2 ? primary : VIOLET, 0.32);
    }
    ctx.restore();
  }
  if (evo.shape === 'assassin') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const a = time * 2.0 + i * Math.PI;
      const fx = Math.cos(a) * R * 1.08;
      const fy = R * 0.16 + Math.sin(a) * R * 0.32;
      drawGlow(ctx, fx, fy, R * 0.24, gem, 0.58);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(a + Math.PI * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.2);
      ctx.quadraticCurveTo(R * 0.08, 0, 0, R * 0.16);
      ctx.quadraticCurveTo(-R * 0.08, 0, 0, -R * 0.2);
      ctx.fillStyle = withAlpha(i % 2 ? primary : ICE, 0.85);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

export type { EvolutionTier };

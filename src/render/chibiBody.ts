import { BASE_RADIUS, getEvolution, type EvolutionTier } from '../shared/evolution';
import {
  BLOOD, CYAN, EMBER, GOLD, ICE, MAGENTA, NIGHT, TOXIC, VIOLET, VOID, WHITE,
  darken, lighten, mixHex, withAlpha,
} from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, easeOutCubic, roundRect,
} from './RenderUtils';
import { circlePath, diamondPath, fillEllipse, heartPath, starPath, type Look } from './chibiShared';

type Ctx = CanvasRenderingContext2D;

const PINK = mixHex(MAGENTA, EMBER, 0.35);

type Quad = readonly [number, number, number, number];
const ENERGY_SHARDS: readonly Quad[] = [
  [0.28, -0.42, 1.92, 0.24],
  [0.3, -0.14, 1.62, 0.2],
  [0.26, 0.12, 1.3, 0.17],
  [0.18, 0.34, 0.92, 0.14],
];
const DRAGON_TAIL_PTS: readonly (readonly [number, number, number])[] = [
  [0.24, 0, 0.34],
  [0.78, 0.2, 0.27],
  [1.12, -0.08, 0.2],
  [1.16, -0.58, 0.13],
];
const PHOENIX_COLS: readonly (readonly [string, string])[] = [
  [mixHex(EMBER, EMBER, 0), EMBER],
  [EMBER, GOLD],
  [GOLD, WHITE],
];

// ── Ground aura / magic circle ───────────────────────────────────────────────
export function drawGroundAura(
  ctx: Ctx, x: number, y: number, R: number, tier: number, time: number, alpha: number, local: boolean,
): void {
  const evo = getEvolution(tier);
  const aura = evo.traits.aura;
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.6 + tier);
  const rad = R * (2.0 + tier * 0.075);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Flat glow under the feet.
  const squash = aura === 'cloud' ? 0.52 : aura === 'galaxy' ? 0.46 : 0.44;
  ctx.save();
  ctx.translate(x, y + R * 0.5);
  ctx.scale(1, squash);
  drawGlow(ctx, 0, 0, rad, evo.primary, (0.4 + tier * 0.028 + pulse * 0.08) * alpha);
  if (tier >= 2) {
    ctx.rotate(time * (0.45 + tier * 0.045));
    ctx.strokeStyle = withAlpha(evo.trail, (0.5 + pulse * 0.2) * alpha);
    ctx.lineWidth = Math.max(1.4, R * 0.05);
    ctx.setLineDash(tier >= 10 ? [R * 0.62, R * 0.22] : tier >= 6 ? [R * 0.48, R * 0.26] : [R * 0.32, R * 0.28]);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.86, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    if (tier >= 4) {
      // Inner rune hexagon / star rotating the other way.
      ctx.rotate(-time * (1.0 + tier * 0.07));
      ctx.strokeStyle = withAlpha(evo.gem, 0.55 * alpha);
      ctx.lineWidth = Math.max(1.1, R * 0.038);
      const pts = tier >= 8 ? 8 : 6;
      ctx.beginPath();
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * TAU;
        const rr = rad * (i % 2 === 0 ? 0.7 : 0.52);
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Aura flavour by evolution identity.
  if (aura === 'petal') {
    for (let i = 0; i < 5; i++) {
      const a = time * 0.7 + (i * TAU) / 5;
      const rr = R * (1.25 + 0.25 * Math.sin(time * 1.8 + i));
      const px = x + Math.cos(a) * rr;
      const py = y + R * 0.35 + Math.sin(a) * rr * 0.42 - (time * 14 + i * 20) % (R * 1.2);
      ctx.fillStyle = withAlpha(i % 2 ? evo.trail : PINK, (0.5 + pulse * 0.2) * alpha);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a + time);
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.11, R * 0.055, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  } else if (aura === 'cloud') {
    for (let i = 0; i < 4; i++) {
      const a = time * 0.35 + (i * TAU) / 4;
      const rx = Math.cos(a) * R * 1.3;
      const ry = R * 0.34 + Math.sin(a) * R * 0.5;
      ctx.fillStyle = withAlpha(mixHex(ICE, evo.primary, 0.3), (0.3 + pulse * 0.12) * alpha);
      ctx.beginPath();
      ctx.ellipse(x + rx, y + ry, R * 0.34, R * 0.17, 0, 0, TAU);
      ctx.ellipse(x + rx + R * 0.22, y + ry + R * 0.04, R * 0.24, R * 0.13, 0, 0, TAU);
      ctx.ellipse(x + rx - R * 0.22, y + ry + R * 0.05, R * 0.22, R * 0.12, 0, 0, TAU);
      ctx.fill();
    }
  } else if (aura === 'orbitMotes') {
    for (let i = 0; i < 4; i++) {
      const a = time * (1.2 + i * 0.12) + (i * TAU) / 4;
      const rr = R * (1.55 + 0.18 * Math.sin(time * 2 + i));
      drawGlow(ctx, x + Math.cos(a) * rr, y + R * 0.1 + Math.sin(a) * rr * 0.42, R * 0.32, i % 2 ? evo.gem : evo.primary, 0.75 * alpha);
    }
  } else if (aura === 'mist') {
    for (let i = 0; i < 3; i++) {
      const a = time * 0.8 + i * 2.1;
      ctx.strokeStyle = withAlpha(i % 2 ? evo.primary : VIOLET, (0.32 + pulse * 0.12) * alpha);
      ctx.lineWidth = Math.max(2, R * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * R * 0.3, y + R * (0.35 + i * 0.16), R * (1.15 + i * 0.22), R * (0.3 + i * 0.08), a * 0.3, a, a + Math.PI * 1.15);
      ctx.stroke();
    }
  } else if (aura === 'fangs') {
    for (let i = 0; i < 3; i++) {
      const a = time * 1.6 + (i * TAU) / 3;
      const px = x + Math.cos(a) * R * 1.45;
      const py = y + R * 0.3 + Math.sin(a) * R * 0.62;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a + Math.PI * 0.5 + 0.4);
      ctx.fillStyle = withAlpha(i % 2 ? evo.gem : evo.primary, 0.75 * alpha);
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.26);
      ctx.quadraticCurveTo(R * 0.1, -R * 0.02, 0, R * 0.22);
      ctx.quadraticCurveTo(-R * 0.1, -R * 0.02, 0, -R * 0.26);
      ctx.fill();
      ctx.restore();
    }
  } else if (aura === 'flame') {
    for (let i = 0; i < 5; i++) {
      const a = time * 1.1 + (i * TAU) / 5;
      const rr = R * (1.2 + 0.2 * Math.sin(time * 2.4 + i * 1.7));
      const px = x + Math.cos(a) * rr;
      const py = y + R * 0.3 + Math.sin(a) * rr * 0.42;
      const rise = ((time * R * 0.9 + i * 17) % (R * 1.4));
      drawGlow(ctx, px, py - rise, R * 0.32, i % 2 ? EMBER : GOLD, (0.6 * (1 - rise / (R * 1.4))) * alpha);
    }
  } else if (aura === 'galaxy') {
    // Orbiting stardust ring + twinkles.
    ctx.save();
    ctx.translate(x, y + R * 0.45);
    ctx.scale(1, 0.42);
    ctx.rotate(time * 0.6);
    ctx.strokeStyle = withAlpha(CYAN, 0.35 * alpha);
    ctx.lineWidth = Math.max(2, R * 0.08);
    ctx.setLineDash([R * 0.5, R * 0.36]);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.12, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = withAlpha(MAGENTA, 0.45 * alpha);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.65, 0, TAU);
    ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 6; i++) {
      const a = time * 0.9 + (i * TAU) / 6;
      const rr = rad * (0.8 + 0.25 * Math.sin(time * 1.5 + i));
      const sx = x + Math.cos(a) * rr;
      const sy = y + R * 0.4 + Math.sin(a) * rr * 0.42 - ((time * 18 + i * 23) % (R * 1.6));
      ctx.fillStyle = withAlpha(i % 2 ? CYAN : WHITE, (0.7 + pulse * 0.25) * alpha);
      ctx.beginPath();
      starPath(ctx, sx, sy, 4, R * 0.12, R * 0.045, time + i);
      ctx.fill();
    }
  } else {
    // Default sparkle.
    for (let i = 0; i < 3; i++) {
      const a = time * 0.9 + (i * TAU) / 3;
      const px = x + Math.cos(a) * R * 1.3;
      const py = y + R * 0.15 + Math.sin(a) * R * 0.55 - ((time * 16 + i * 20) % (R * 1.1));
      ctx.fillStyle = withAlpha(i % 2 ? evo.trail : WHITE, 0.75);
      ctx.beginPath();
      starPath(ctx, px, py, 4, R * 0.12, R * 0.04, time * 1.4 + i);
      ctx.fill();
    }
  }

  if (local) {
    ctx.strokeStyle = withAlpha(WHITE, 0.5 * alpha);
    ctx.lineWidth = Math.max(1.3, R * 0.045);
    ctx.setLineDash([R * 0.3, R * 0.3]);
    ctx.lineDashOffset = -time * 18;
    ctx.beginPath();
    ctx.arc(x, y + R * 0.45, rad * 1.02, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
  void BASE_RADIUS;
}

// ── Legs / feet (under the body) ────────────────────────────────────────────
export function drawLegs(ctx: Ctx, look: Look): void {
  const { R, runPhase: ph, moving } = look;
  const stride = moving ? 1 : 0.22;
  for (const s of [-1, 1] as const) {
    const phase = ph + (s < 0 ? 0 : Math.PI);
    const lift = Math.max(0, Math.sin(phase)) * R * 0.17 * stride;
    const fx = s * R * 0.28;
    const fy = R * 0.88 - lift;
    ctx.fillStyle = darken(look.primary, 0.36);
    ctx.beginPath();
    ctx.ellipse(fx, fy, R * 0.21, R * 0.125, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(look.trail, 0.6);
    ctx.lineWidth = Math.max(1.2, R * 0.035);
    ctx.stroke();
    // Little toe highlight / boot cap.
    ctx.fillStyle = withAlpha(mixHex(look.trail, WHITE, 0.4), 0.55);
    ctx.beginPath();
    ctx.ellipse(fx + s * R * 0.02, fy - R * 0.03, R * 0.11, R * 0.045, 0, 0, TAU);
    ctx.fill();
  }
}

// ── Back layer: cape, wings, tail, scarf ribbons ────────────────────────────
export function drawBack(ctx: Ctx, look: Look): void {
  const { time, tier, evo } = look;
  const hy = look.hy;
  const sway = Math.sin(time * 5.2 + tier * 1.3);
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
  const hemSway = sway * R * 0.12 + wind * R * 0.5;
  if (kind === 'shortCape' || kind === 'heroCape' || kind === 'wizardCloak' || kind === 'hoodedCloak' || kind === 'royalMantle') {
    const wide = kind === 'royalMantle' ? 1.02 : kind === 'heroCape' ? 0.88 : kind === 'hoodedCloak' ? 0.86 : kind === 'wizardCloak' ? 0.72 : 0.6;
    const len = kind === 'royalMantle' ? 1.46 : kind === 'hoodedCloak' ? 1.34 : kind === 'heroCape' ? 1.2 : kind === 'wizardCloak' ? 1.05 : 0.86;
    const c1 = kind === 'hoodedCloak' ? darken(secondary, 0.15)
      : kind === 'royalMantle' ? mixHex(NIGHT, secondary, 0.5)
      : kind === 'wizardCloak' ? mixHex(secondary, primary, 0.25)
      : mixHex(primary, secondary, 0.35);
    const c2 = kind === 'heroCape' ? lighten(primary, 0.25)
      : kind === 'royalMantle' ? darken(secondary, 0.3)
      : kind === 'hoodedCloak' ? darken(secondary, 0.45)
      : mixHex(primary, secondary, 0.65);
    const g = cachedLinearGradient(ctx, `cloak-${kind}`, 0, R * 0.05, 0, R * len, [
      [0, c1],
      [0.55, c2],
      [1, darken(c2, 0.25)],
    ]);
    ctx.beginPath();
    ctx.moveTo(-R * wide * 0.55, R * 0.02);
    ctx.quadraticCurveTo(-R * wide * 1.02, R * (len * 0.45), -R * wide + hemSway, R * len);
    if (kind === 'hoodedCloak') {
      // Tattered hem.
      for (let i = 0; i < 4; i++) {
        const t0 = (i + 0.5) / 4;
        const x = -R * wide + hemSway + R * wide * 2 * t0;
        ctx.lineTo(x, R * (len - 0.14 + (i % 2) * 0.12));
        ctx.lineTo(x + R * wide * 0.25, R * (len + 0.02 - (i % 2) * 0.08));
      }
    } else {
      ctx.quadraticCurveTo(sway * R * 0.08, R * (len + 0.14), R * wide + hemSway, R * len);
    }
    ctx.quadraticCurveTo(R * wide * 1.02, R * (len * 0.45), R * wide * 0.55, R * 0.02);
    ctx.quadraticCurveTo(0, -R * 0.16, -R * wide * 0.55, R * 0.02);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(kind === 'royalMantle' ? MAGENTA : trail, 0.85);
    ctx.lineWidth = Math.max(1.5, R * 0.05);
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Inner lining fold highlight.
    ctx.strokeStyle = withAlpha(WHITE, 0.28);
    ctx.lineWidth = Math.max(1, R * 0.04);
    ctx.beginPath();
    ctx.moveTo(0, R * 0.08);
    ctx.quadraticCurveTo(sway * R * 0.06, R * (len * 0.5), hemSway * 0.5, R * (len - 0.08));
    ctx.stroke();
    if (kind === 'royalMantle') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const sx = -R * 0.62 + i * R * 0.42 + Math.sin(look.time * 1.4 + i) * R * 0.05;
        const sy = R * (0.38 + (i % 2) * 0.36);
        ctx.fillStyle = withAlpha(i % 2 ? CYAN : MAGENTA, 0.8);
        ctx.beginPath();
        starPath(ctx, sx, sy, 4, R * 0.085, R * 0.03, look.time + i);
        ctx.fill();
      }
      ctx.restore();
    }
    if (kind === 'wizardCloak' || kind === 'heroCape') {
      // Pale hem band.
      ctx.strokeStyle = withAlpha(kind === 'heroCape' ? GOLD : mixHex(ICE, gem, 0.3), 0.75);
      ctx.lineWidth = Math.max(1.4, R * 0.05);
      ctx.beginPath();
      ctx.moveTo(-R * wide * 0.86, R * (len - 0.07));
      ctx.quadraticCurveTo(hemSway * 0.6, R * (len + 0.02), R * wide * 0.86, R * (len - 0.07));
      ctx.stroke();
    }
  }
}

function drawWings(ctx: Ctx, look: Look, hy: number, sway: number): void {
  const { R, time, primary, secondary, trail, gem, evo } = look;
  const kind = evo.traits.wings;
  if (kind === 'none') return;
  const flapBase = kind === 'tinyBat' ? Math.sin(time * 6.5) * 0.16 : Math.sin(time * (look.moving ? 5.5 : 2.8) + 0.8) * (kind === 'energyWings' ? 0.07 : 0.12);
  const wingY = hy + R * 0.36;
  if (kind === 'tinyBat') {
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * R * 0.42, wingY);
      ctx.rotate(s * (-0.25 + flapBase));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * R * 0.45, -R * 0.62, s * R * 0.98, -R * 0.5);
      ctx.quadraticCurveTo(s * R * 0.74, -R * 0.28, s * R * 0.84, -R * 0.02);
      ctx.quadraticCurveTo(s * R * 0.58, -R * 0.14, s * R * 0.56, R * 0.2);
      ctx.quadraticCurveTo(s * R * 0.34, -R * 0.02, 0, R * 0.22);
      ctx.closePath();
      ctx.fillStyle = mixHex(secondary, primary, 0.35);
      ctx.fill();
      ctx.strokeStyle = withAlpha(trail, 0.8);
      ctx.lineWidth = Math.max(1.3, R * 0.045);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  if (kind === 'lightFeather' || kind === 'flameFeather') {
    const flame = kind === 'flameFeather';
    const span = flame ? 2.05 : 1.62;
    const rows = flame ? 4 : 3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * R * 0.3, wingY);
      ctx.rotate(s * (-0.16 + flapBase));
      drawGlow(ctx, s * R * span * 0.4, -R * 0.25, R * span * 0.62, flame ? EMBER : GOLD, 0.32);
      for (let r = 0; r < rows; r++) {
        const len = R * span * (1 - r * 0.19);
        const featherCount = flame ? 4 : 3;
        for (let f = 0; f < featherCount; f++) {
          const k = f / Math.max(1, featherCount - 1);
          const ang = -0.18 - k * 0.78 - r * 0.1 + (flame ? Math.sin(time * 7 + r + f + s) * 0.05 : 0);
          const fl = len * (0.62 + k * 0.42) * (1 - r * 0.08);
          const bx = s * R * 0.08 * r;
          const by = R * 0.06 * r;
          const tx = bx + s * Math.cos(ang) * fl;
          const ty = by + Math.sin(ang) * fl;
          const nx = -Math.sin(ang) * R * 0.16;
          const ny = Math.cos(ang) * R * 0.16;
          const fg = cachedLinearGradient(ctx, `feather-${flame ? 'f' : 'h'}-${r}`, bx, by, tx, ty, flame
            ? [[0, primary], [0.4, EMBER], [0.8, GOLD], [1, WHITE]]
            : [[0, mixHex(primary, GOLD, 0.4)], [0.5, GOLD], [1, WHITE]]);
          ctx.beginPath();
          ctx.moveTo(bx, by - R * 0.06);
          ctx.quadraticCurveTo((bx + tx) * 0.5 + nx, (by + ty) * 0.5 + ny, tx, ty);
          ctx.quadraticCurveTo((bx + tx) * 0.5 - nx, (by + ty) * 0.5 - ny, bx, by + R * 0.08);
          ctx.closePath();
          ctx.fillStyle = fg;
          ctx.globalAlpha = 0.82 - r * 0.12;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = withAlpha(flame ? (f % 2 ? GOLD : WHITE) : mixHex(GOLD, WHITE, 0.4), 0.75);
          ctx.lineWidth = Math.max(1, R * 0.032);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
    void gem;
    return;
  }

  if (kind === 'dragonWing') {
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * R * 0.36, wingY - R * 0.06);
      ctx.rotate(s * (-0.18 + flapBase));
      const span = R * 1.62;
      const g = cachedLinearGradient(ctx, 'dragon-wing', 0, 0, s * span, -R * 0.5, [
        [0, primary],
        [0.55, mixHex(primary, secondary, 0.45)],
        [1, mixHex(secondary, NIGHT, 0.25)],
      ]);
      ctx.beginPath();
      ctx.moveTo(0, R * 0.1);
      ctx.quadraticCurveTo(s * span * 0.42, -R * 0.92, s * span, -R * 0.62);
      ctx.quadraticCurveTo(s * span * 0.84, -R * 0.3, s * span * 0.8, -R * 0.04);
      ctx.quadraticCurveTo(s * span * 0.62, -R * 0.22, s * span * 0.56, R * 0.2);
      ctx.quadraticCurveTo(s * span * 0.4, -R * 0.06, s * span * 0.34, R * 0.32);
      ctx.quadraticCurveTo(s * span * 0.2, R * 0.05, 0, R * 0.36);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.92;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = withAlpha(trail, 0.9);
      ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.lineJoin = 'round';
      ctx.stroke();
      // Wing finger bones.
      ctx.strokeStyle = withAlpha(GOLD, 0.7);
      ctx.lineWidth = Math.max(1.2, R * 0.04);
      ctx.beginPath();
      ctx.moveTo(0, R * 0.14);
      ctx.lineTo(s * span * 0.96, -R * 0.58);
      ctx.moveTo(s * R * 0.12, R * 0.2);
      ctx.lineTo(s * span * 0.74, -R * 0.06);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  if (kind === 'energyWings') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1] as const) {
      const flap = -0.1 + flapBase * 0.6;
      ctx.save();
      ctx.translate(s * R * 0.34, wingY - R * 0.08);
      ctx.rotate(s * flap);
      drawGlow(ctx, s * R * 0.8, -R * 0.3, R * 1.25, MAGENTA, 0.28 + Math.sin(time * 3.2) * 0.05);
      drawGlow(ctx, s * R * 0.45, -R * 0.1, R * 0.75, CYAN, 0.25);
      const shards = ENERGY_SHARDS;
      for (let i = 0; i < shards.length; i++) {
        const [sy, sl, sw] = shards[i]!;
        const pulse = 0.75 + 0.25 * Math.sin(time * 4 + i * 1.3 + s);
        const ex = s * R * sl;
        const ey = R * sy;
        const g = cachedLinearGradient(ctx, `energy-wing-${i}`, 0, 0, ex, ey, [
          [0, withAlpha(CYAN, 0.9)],
          [0.5, withAlpha(VIOLET, 0.75)],
          [1, withAlpha(MAGENTA, 0.8)],
        ]);
        ctx.globalAlpha = pulse * 0.85;
        ctx.beginPath();
        ctx.moveTo(s * R * 0.06, R * 0.02 + i * R * 0.03);
        ctx.lineTo(ex * 0.55, ey - R * sw);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex * 0.5, ey + R * sw * 0.85);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.85);
        ctx.lineWidth = Math.max(1.1, R * 0.035);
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
    ctx.strokeStyle = mixHex(primary, secondary, 0.3);
    ctx.lineWidth = Math.max(3, R * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(R * 0.3, baseY);
    ctx.bezierCurveTo(R * 0.86, baseY + R * 0.24, R * 1.16 + w, baseY - R * 0.18, R * 0.96 + w, baseY - R * 0.58);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(trail, 0.55);
    ctx.lineWidth = Math.max(1.2, R * 0.04);
    ctx.stroke();
    // Spade tip.
    ctx.fillStyle = mixHex(primary, VIOLET, 0.3);
    ctx.beginPath();
    const tx = R * 0.96 + w;
    const ty = baseY - R * 0.58;
    ctx.moveTo(tx, ty - R * 0.26);
    ctx.quadraticCurveTo(tx + R * 0.28, ty - R * 0.06, tx, ty + R * 0.16);
    ctx.quadraticCurveTo(tx - R * 0.28, ty - R * 0.06, tx, ty - R * 0.26);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.8);
    ctx.lineWidth = Math.max(1.1, R * 0.035);
    ctx.stroke();
  } else if (kind === 'catTail' || kind === 'foxTail') {
    const w = sway * R * 0.22;
    const fluffy = kind === 'foxTail' ? 1.25 : 1;
    const g = cachedLinearGradient(ctx, 'cat-tail', R * 0.2, baseY, R * 1.0 + w, baseY - R * 0.8, [
      [0, primary],
      [0.65, mixHex(primary, EMBER, 0.25)],
      [1, lighten(mixHex(primary, WHITE, 0.4), 0.2)],
    ]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = g;
    ctx.lineWidth = R * 0.3 * fluffy;
    ctx.beginPath();
    ctx.moveTo(R * 0.24, baseY);
    ctx.bezierCurveTo(R * 0.92, baseY + R * 0.3, R * 1.26 + w * 0.4, baseY - R * 0.1, R * 1.02 + w, baseY - R * 0.66);
    ctx.stroke();
    // Pale tip.
    ctx.strokeStyle = withAlpha(lighten(primary, 0.55), 0.95);
    ctx.lineWidth = R * 0.24 * fluffy;
    ctx.beginPath();
    ctx.moveTo(R * 1.08 + w * 0.6, baseY - R * 0.48);
    ctx.lineTo(R * 1.02 + w, baseY - R * 0.66);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(trail, 0.55);
    ctx.lineWidth = Math.max(1.2, R * 0.04);
    ctx.beginPath();
    ctx.moveTo(R * 0.24, baseY - R * 0.12);
    ctx.bezierCurveTo(R * 0.92, baseY + R * 0.12, R * 1.18 + w * 0.4, baseY - R * 0.2, R * 1.04 + w, baseY - R * 0.76);
    ctx.stroke();
  } else if (kind === 'bunnyPuff') {
    const puff = 1 + Math.sin(time * 4 + 1) * 0.04;
    const cx = R * 0.5;
    const cy = baseY + R * 0.14;
    ctx.fillStyle = mixHex(WHITE, look.primary, 0.16);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.26 * puff, 0, TAU);
    ctx.arc(cx + R * 0.2, cy - R * 0.08, R * 0.18 * puff, 0, TAU);
    ctx.arc(cx - R * 0.12, cy + R * 0.14, R * 0.18 * puff, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(trail, 0.75);
    ctx.lineWidth = Math.max(1.2, R * 0.04);
    ctx.stroke();
  } else if (kind === 'dragonTail') {
    const w = sway * R * 0.2;
    const g = cachedLinearGradient(ctx, 'dragon-tail', R * 0.2, baseY, R * 1.3, baseY - R * 0.5, [
      [0, mixHex(primary, secondary, 0.35)],
      [0.55, primary],
      [1, mixHex(primary, TOXIC, 0.4)],
    ]);
    ctx.strokeStyle = g;
    ctx.lineCap = 'round';
    const pts = DRAGON_TAIL_PTS;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      ctx.lineWidth = (a[2] + b[2]) * R * 0.5;
      ctx.beginPath();
      ctx.moveTo(R * a[0], baseY + R * a[1]);
      ctx.quadraticCurveTo(R * (a[0] + b[0]) * 0.5, baseY + R * (a[1] + b[1]) * 0.5 - R * 0.12, R * b[0], baseY + R * b[1]);
      ctx.stroke();
    }
    // Tail spikes.
    ctx.fillStyle = withAlpha(GOLD, 0.9);
    for (let i = 0; i < 3; i++) {
      const k = 0.3 + i * 0.24;
      const sx = R * (0.3 + k * 0.78);
      const sy = baseY + R * 0.2 * Math.sin(k * Math.PI) - R * 0.06;
      ctx.beginPath();
      ctx.moveTo(sx - R * 0.08, sy - R * 0.14);
      ctx.lineTo(sx + R * 0.02, sy - R * 0.38);
      ctx.lineTo(sx + R * 0.1, sy - R * 0.14);
      ctx.closePath();
      ctx.fill();
    }
    // Glowing spade tip.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, R * 1.16 + w, baseY - R * 0.6, R * 0.3, TOXIC, 0.5);
    ctx.restore();
  } else if (kind === 'phoenixTail') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const k = i - 1;
      const w = Math.sin(time * 4.6 + i * 1.3) * R * 0.14;
      const tx = R * (0.62 + k * 0.36) + w;
      const ty = baseY + R * (0.86 - Math.abs(k) * 0.16);
      const g = cachedLinearGradient(ctx, `phoenix-tail-${i}`, R * 0.1, baseY - R * 0.1, tx, ty, [
        [0, WHITE],
        [0.35, GOLD],
        [0.72, EMBER],
        [1, withAlpha(primary, 0.5)],
      ]);
      drawGlow(ctx, (R * 0.1 + tx) * 0.5, (baseY + ty) * 0.5, R * 0.42, i === 1 ? GOLD : EMBER, 0.35);
      ctx.beginPath();
      ctx.moveTo(R * 0.12 + k * R * 0.1, baseY - R * 0.08);
      ctx.quadraticCurveTo(R * (0.64 + k * 0.3) + w, baseY + R * 0.28, tx, ty);
      ctx.quadraticCurveTo(R * (0.38 + k * 0.24) + w * 0.6, baseY + R * 0.42, R * 0.08 + k * R * 0.08, baseY + R * 0.08);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = withAlpha(WHITE, 0.75);
      ctx.lineWidth = Math.max(1, R * 0.032);
      ctx.stroke();
    }
    ctx.restore();
  } else if (kind === 'starTail') {
    const w = Math.sin(time * 3.4) * R * 0.18;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = cachedLinearGradient(ctx, 'star-tail', R * 0.1, baseY, R * 1.3, baseY + R * 0.3, [
      [0, withAlpha(CYAN, 0.9)],
      [0.5, withAlpha(VIOLET, 0.7)],
      [1, withAlpha(MAGENTA, 0.9)],
    ]);
    ctx.strokeStyle = g;
    ctx.lineWidth = Math.max(3, R * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.bezierCurveTo(R * 0.6, baseY + R * 0.34, R * 1.2 + w, baseY + R * 0.26, R * 1.28 + w, baseY - R * 0.26);
    ctx.stroke();
    drawGlow(ctx, R * 1.28 + w, baseY - R * 0.28, R * 0.36, MAGENTA, 0.65);
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    starPath(ctx, R * 1.28 + w, baseY - R * 0.28, 5, R * 0.26, R * 0.1, time * 1.4);
    ctx.fill();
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
    const w1 = Math.sin(time * 5.2 + i * 1.7) * R * 0.2;
    const w2 = Math.sin(time * 4.1 + i * 2.1 + 1) * R * 0.28;
    const len = cat ? 0.95 : 1.18;
    const g = cachedLinearGradient(ctx, `scarf-trail-${i}`, 0, R * 0.1, s * R * 0.8, R * len, [
      [0, mixHex(primary, secondary, 0.2)],
      [0.6, mixHex(primary, secondary, 0.55)],
      [1, darken(secondary, 0.15)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.3, R * 0.08);
    ctx.bezierCurveTo(s * R * 0.62 + w1, R * 0.34, s * R * 1.12 + w2, R * 0.5, s * R * 0.86 + w2, R * len);
    ctx.quadraticCurveTo(s * R * 0.56 + w2 * 0.6, R * (len - 0.1), s * R * 0.42 + w1 * 0.4, R * 0.72);
    ctx.bezierCurveTo(s * R * 0.5 + w1 * 0.4, R * 0.46, s * R * 0.34, R * 0.28, s * R * 0.16, R * 0.2);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(cat ? GOLD : look.gem, 0.8);
    ctx.lineWidth = Math.max(1.3, R * 0.042);
    ctx.stroke();
    // Trimming stripe.
    ctx.strokeStyle = withAlpha(trail, 0.55);
    ctx.lineWidth = Math.max(1, R * 0.035);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.3, R * 0.18);
    ctx.bezierCurveTo(s * R * 0.56 + w1 * 0.8, R * 0.4, s * R * 0.92 + w2 * 0.8, R * 0.56, s * R * 0.78 + w2, R * (len - 0.08));
    ctx.stroke();
  }
}

// ── Torso + outfit ──────────────────────────────────────────────────────────
export function drawOutfit(ctx: Ctx, look: Look): void {
  const { R, primary, secondary, gem, trail, evo, time } = look;
  const shape = evo.shape;
  const cy = R * 0.42;
  // Arms behind torso edge (stubby).
  for (const s of [-1, 1] as const) {
    const swing = look.moving ? Math.sin(look.runPhase + (s < 0 ? 0 : Math.PI)) * R * 0.1 : 0;
    const ax = s * R * 0.6;
    const ay = R * 0.26 + swing;
    const armCol = shape === 'knight' || shape === 'holyKnight' || shape === 'god' ? mixHex(primary, secondary, 0.4)
      : shape === 'samurai' ? mixHex(primary, secondary, 0.45)
      : shape === 'reaper' || shape === 'assassin' ? darken(secondary, 0.1)
      : primary;
    ctx.fillStyle = armCol;
    ctx.beginPath();
    ctx.ellipse(ax, ay, R * 0.19, R * 0.15, s * 0.45, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(trail, 0.75);
    ctx.lineWidth = Math.max(1.3, R * 0.04);
    ctx.stroke();
    // Glove / hand highlight.
    ctx.fillStyle = shape === 'knight' || shape === 'holyKnight' ? withAlpha(mixHex(GOLD, WHITE, 0.3), 0.8) : withAlpha(lighten(primary, 0.35), 0.6);
    ctx.beginPath();
    ctx.ellipse(ax + s * R * 0.03, ay + R * 0.03, R * 0.09, R * 0.08, 0, 0, TAU);
    ctx.fill();
  }

  // Body.
  const bodyGrad = cachedRadialGradient(ctx, `body-${shape}`, -R * 0.2, R * 0.14, R * 0.08, 0, cy, R * 0.9, [
    [0, lighten(primary, 0.32)],
    [0.55, primary],
    [1, darken(primary, 0.42)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, cy, R * 0.6, R * 0.46, 0, 0, TAU);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = withAlpha(trail, 0.9);
  ctx.lineWidth = Math.max(1.6, R * 0.055);
  ctx.stroke();

  switch (shape) {
    case 'imp': {
      // Soft belly patch + tiny navel.
      fillEllipse(ctx, 0, cy + R * 0.06, R * 0.36, R * 0.3, withAlpha(lighten(gem, 0.25), 0.5));
      fillEllipse(ctx, -R * 0.1, cy - R * 0.16, R * 0.2, R * 0.08, withAlpha(WHITE, 0.2), -0.3);
      break;
    }
    case 'cat': {
      fillEllipse(ctx, 0, cy + R * 0.06, R * 0.36, R * 0.3, withAlpha(mixHex(WHITE, primary, 0.2), 0.82));
      // Collar + bell.
      ctx.strokeStyle = mixHex(primary, BLOOD, 0.35);
      ctx.lineWidth = Math.max(2.4, R * 0.09);
      ctx.beginPath();
      ctx.arc(0, R * 0.04, R * 0.44, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      circlePath(ctx, 0, R * 0.4, R * 0.12);
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.85);
      ctx.lineWidth = Math.max(1.1, R * 0.035);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-R * 0.06, R * 0.42);
      ctx.lineTo(R * 0.06, R * 0.42);
      ctx.stroke();
      break;
    }
    case 'bunny': {
      // Pink-white chestplate + heart emblem + skirt trim.
      const plate = cachedLinearGradient(ctx, 'bunny-plate', -R * 0.36, R * 0.02, R * 0.36, R * 0.6, [
        [0, WHITE],
        [0.45, mixHex(WHITE, primary, 0.35)],
        [1, mixHex(primary, secondary, 0.3)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.4, R * 0.32, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.9);
      ctx.lineWidth = Math.max(1.6, R * 0.055);
      ctx.stroke();
      ctx.fillStyle = withAlpha(PINK, 0.95);
      ctx.beginPath();
      heartPath(ctx, 0, cy - R * 0.04, R * 0.13);
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.85);
      ctx.lineWidth = Math.max(1, R * 0.03);
      ctx.stroke();
      // Belt + skirt hem.
      ctx.strokeStyle = withAlpha(mixHex(GOLD, WHITE, 0.25), 0.9);
      ctx.lineWidth = Math.max(2, R * 0.07);
      ctx.beginPath();
      ctx.moveTo(-R * 0.46, cy + R * 0.26);
      ctx.quadraticCurveTo(0, cy + R * 0.4, R * 0.46, cy + R * 0.26);
      ctx.stroke();
      // Shoulder puffs.
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = mixHex(WHITE, primary, 0.35);
        ctx.beginPath();
        ctx.arc(s * R * 0.5, R * 0.06, R * 0.17, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = withAlpha(trail, 0.8);
        ctx.lineWidth = Math.max(1.2, R * 0.035);
        ctx.stroke();
      }
      break;
    }
    case 'knight': {
      // Steel breastplate, gold V trim, tabard, pauldrons.
      const plate = cachedLinearGradient(ctx, 'knight-plate', -R * 0.4, R * 0.0, R * 0.4, R * 0.76, [
        [0, lighten(primary, 0.5)],
        [0.4, primary],
        [0.8, mixHex(primary, secondary, 0.6)],
        [1, darken(secondary, 0.15)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.44, R * 0.36, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(ICE, 0.85);
      ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.stroke();
      // Tabard strip.
      ctx.fillStyle = mixHex(WHITE, trail, 0.35);
      ctx.beginPath();
      ctx.moveTo(-R * 0.16, R * 0.2);
      ctx.lineTo(R * 0.16, R * 0.2);
      ctx.lineTo(R * 0.2, R * 0.86);
      ctx.lineTo(0, R * 0.74);
      ctx.lineTo(-R * 0.2, R * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.9);
      ctx.lineWidth = Math.max(1.4, R * 0.045);
      ctx.stroke();
      // Gold cross / star emblem on chest.
      ctx.strokeStyle = withAlpha(GOLD, 0.95);
      ctx.lineWidth = Math.max(2, R * 0.07);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, cy - R * 0.2);
      ctx.lineTo(0, cy + R * 0.1);
      ctx.moveTo(-R * 0.13, cy - R * 0.06);
      ctx.lineTo(R * 0.13, cy - R * 0.06);
      ctx.stroke();
      // Belt.
      ctx.strokeStyle = darken(secondary, 0.2);
      ctx.lineWidth = Math.max(2.4, R * 0.085);
      ctx.beginPath();
      ctx.moveTo(-R * 0.46, R * 0.3);
      ctx.quadraticCurveTo(0, R * 0.42, R * 0.46, R * 0.3);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      roundRect(ctx, -R * 0.09, R * 0.33, R * 0.18, R * 0.13, R * 0.04);
      ctx.fill();
      // Pauldrons.
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(s * R * 0.56, R * 0.02, R * 0.24, R * 0.18, s * 0.35, 0, TAU);
        ctx.fillStyle = mixHex(primary, secondary, 0.45);
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.9);
        ctx.lineWidth = Math.max(1.4, R * 0.045);
        ctx.stroke();
        ctx.fillStyle = withAlpha(ICE, 0.8);
        ctx.beginPath();
        circlePath(ctx, s * R * 0.6, R * 0.02, R * 0.055);
        ctx.fill();
      }
      break;
    }
    case 'assassin': {
      // Dark bodysuit, crossed straps, magenta sash, belt pouches.
      const suit = cachedLinearGradient(ctx, 'assassin-suit', -R * 0.4, R * 0.0, R * 0.4, R * 0.8, [
        [0, mixHex(primary, secondary, 0.25)],
        [0.6, mixHex(secondary, NIGHT, 0.25)],
        [1, darken(VOID, 0.05)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy + R * 0.02, R * 0.46, R * 0.38, 0, 0, TAU);
      ctx.fillStyle = suit;
      ctx.fill();
      ctx.strokeStyle = withAlpha(trail, 0.8);
      ctx.lineWidth = Math.max(1.4, R * 0.045);
      ctx.stroke();
      // Crossed straps with neon edge.
      ctx.lineCap = 'round';
      ctx.strokeStyle = withAlpha(look.gem, 0.85);
      ctx.lineWidth = Math.max(2, R * 0.065);
      ctx.beginPath();
      ctx.moveTo(-R * 0.36, R * 0.1);
      ctx.lineTo(R * 0.34, R * 0.52);
      ctx.moveTo(R * 0.36, R * 0.1);
      ctx.lineTo(-R * 0.34, R * 0.52);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(WHITE, 0.5);
      ctx.lineWidth = Math.max(1, R * 0.025);
      ctx.stroke();
      // Waist sash.
      ctx.strokeStyle = mixHex(primary, MAGENTA, 0.3);
      ctx.lineWidth = Math.max(2.6, R * 0.1);
      ctx.beginPath();
      ctx.moveTo(-R * 0.46, R * 0.5);
      ctx.quadraticCurveTo(0, R * 0.64, R * 0.46, R * 0.5);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      diamondPath(ctx, 0, R * 0.58, R * 0.1, R * 0.13);
      ctx.fill();
      // Single shoulder guard (weapon side).
      ctx.beginPath();
      ctx.ellipse(R * 0.52, R * 0.04, R * 0.22, R * 0.16, 0.4, 0, TAU);
      ctx.fillStyle = mixHex(secondary, primary, 0.4);
      ctx.fill();
      ctx.strokeStyle = withAlpha(trail, 0.85);
      ctx.lineWidth = Math.max(1.3, R * 0.04);
      ctx.stroke();
      break;
    }
    case 'samurai': {
      // Layered red-lacquered do + gold lacing + obi sash + sode.
      for (let i = 0; i < 3; i++) {
        const y = R * (0.12 + i * 0.17);
        const w = R * (0.44 + i * 0.045);
        const col = i % 2 === 0 ? mixHex(primary, secondary, 0.3) : mixHex(primary, secondary, 0.55);
        ctx.beginPath();
        ctx.ellipse(0, y + R * 0.14, w, R * 0.19, 0, 0, Math.PI);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.85);
        ctx.lineWidth = Math.max(1.4, R * 0.045);
        ctx.stroke();
        // Lacing dots.
        ctx.fillStyle = withAlpha(GOLD, 0.9);
        for (let k = -2; k <= 2; k++) {
          ctx.beginPath();
          circlePath(ctx, k * R * 0.15, y + R * 0.24, R * 0.032);
          ctx.fill();
        }
      }
      // Obi sash.
      ctx.strokeStyle = mixHex(GOLD, EMBER, 0.25);
      ctx.lineWidth = Math.max(2.6, R * 0.1);
      ctx.beginPath();
      ctx.moveTo(-R * 0.44, R * 0.26);
      ctx.quadraticCurveTo(0, R * 0.36, R * 0.44, R * 0.26);
      ctx.stroke();
      ctx.fillStyle = mixHex(GOLD, WHITE, 0.3);
      ctx.beginPath();
      ctx.arc(0, R * 0.32, R * 0.09, 0, TAU);
      ctx.fill();
      // Sode shoulder plates.
      for (const s of [-1, 1] as const) {
        ctx.save();
        ctx.translate(s * R * 0.58, R * 0.06);
        ctx.rotate(s * 0.22);
        ctx.fillStyle = mixHex(primary, secondary, 0.35);
        ctx.beginPath();
        ctx.moveTo(-R * 0.13, -R * 0.1);
        ctx.lineTo(R * 0.17, -R * 0.06);
        ctx.lineTo(R * 0.22, R * 0.44);
        ctx.lineTo(-R * 0.1, R * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.9);
        ctx.lineWidth = Math.max(1.4, R * 0.045);
        ctx.stroke();
        ctx.strokeStyle = withAlpha(darken(secondary, 0.3), 0.85);
        ctx.lineWidth = Math.max(1.1, R * 0.035);
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.moveTo(-R * 0.11, R * (0.06 + k * 0.16));
          ctx.lineTo(R * 0.2, R * (0.1 + k * 0.16));
          ctx.stroke();
        }
        ctx.restore();
      }
      break;
    }
    case 'sage': {
      // Flowing star-spangled robe.
      const robe = cachedLinearGradient(ctx, 'sage-robe', -R * 0.5, R * 0.0, R * 0.5, R * 1.0, [
        [0, lighten(primary, 0.25)],
        [0.45, mixHex(primary, secondary, 0.35)],
        [1, darken(secondary, 0.15)],
      ]);
      ctx.beginPath();
      ctx.moveTo(-R * 0.42, R * 0.04);
      ctx.quadraticCurveTo(-R * 0.7, R * 0.7, -R * 0.62 + Math.sin(time * 3) * R * 0.05, R * 1.04);
      ctx.quadraticCurveTo(0, R * 1.18, R * 0.62 + Math.sin(time * 3 + 1) * R * 0.05, R * 1.04);
      ctx.quadraticCurveTo(R * 0.7, R * 0.7, R * 0.42, R * 0.04);
      ctx.quadraticCurveTo(0, -R * 0.12, -R * 0.42, R * 0.04);
      ctx.closePath();
      ctx.fillStyle = robe;
      ctx.fill();
      ctx.strokeStyle = withAlpha(trail, 0.85);
      ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.stroke();
      // Pale robe front + trim.
      ctx.fillStyle = withAlpha(mixHex(ICE, primary, 0.3), 0.8);
      ctx.beginPath();
      ctx.moveTo(-R * 0.14, R * 0.1);
      ctx.quadraticCurveTo(-R * 0.2, R * 0.66, -R * 0.26, R * 1.02);
      ctx.lineTo(R * 0.26, R * 1.02);
      ctx.quadraticCurveTo(R * 0.2, R * 0.66, R * 0.14, R * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.85);
      ctx.lineWidth = Math.max(1.3, R * 0.04);
      ctx.beginPath();
      ctx.moveTo(-R * 0.62, R * 0.98);
      ctx.quadraticCurveTo(0, R * 1.1, R * 0.62, R * 0.98);
      ctx.stroke();
      // Stars + rune buttons.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const sx = (i % 2 === 0 ? -1 : 1) * R * (0.24 + (i > 1 ? 0.16 : 0));
        const sy = R * (0.34 + (i % 2) * 0.36);
        ctx.fillStyle = withAlpha(GOLD, 0.85);
        ctx.beginPath();
        starPath(ctx, sx, sy, 4, R * 0.085, R * 0.03, time * 0.6 + i + 0.4);
        ctx.fill();
      }
      ctx.restore();
      for (let i = 0; i < 2; i++) {
        ctx.fillStyle = gem;
        ctx.beginPath();
        diamondPath(ctx, 0, R * (0.36 + i * 0.26), R * 0.06, R * 0.08);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.8);
        ctx.lineWidth = Math.max(1, R * 0.03);
        ctx.stroke();
      }
      // Wide sleeves.
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = mixHex(primary, secondary, 0.4);
        ctx.beginPath();
        ctx.moveTo(s * R * 0.42, R * 0.06);
        ctx.quadraticCurveTo(s * R * 0.86, R * 0.26, s * R * 0.78, R * 0.66);
        ctx.quadraticCurveTo(s * R * 0.56, R * 0.56, s * R * 0.44, R * 0.36);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.8);
        ctx.lineWidth = Math.max(1.3, R * 0.042);
        ctx.stroke();
      }
      break;
    }
    case 'holyKnight': {
      // Radiance off the armor.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, cy, R * 0.8, GOLD, 0.25 + Math.sin(time * 3) * 0.04);
      ctx.restore();
      const plate = cachedLinearGradient(ctx, 'holy-plate', -R * 0.44, R * 0.0, R * 0.44, R * 0.8, [
        [0, WHITE],
        [0.35, mixHex(GOLD, WHITE, 0.5)],
        [0.75, GOLD],
        [1, mixHex(GOLD, secondary, 0.4)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.45, R * 0.37, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.95);
      ctx.lineWidth = Math.max(1.6, R * 0.05);
      ctx.stroke();
      // Cross emblem (cyan-white glow center).
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, cy - R * 0.04, R * 0.3, CYAN, 0.5);
      ctx.restore();
      ctx.fillStyle = WHITE;
      roundRect(ctx, -R * 0.055, cy - R * 0.24, R * 0.11, R * 0.4, R * 0.04);
      ctx.fill();
      roundRect(ctx, -R * 0.15, cy - R * 0.11, R * 0.3, R * 0.11, R * 0.04);
      ctx.fill();
      ctx.strokeStyle = withAlpha(CYAN, 0.9);
      ctx.lineWidth = Math.max(1.2, R * 0.035);
      roundRect(ctx, -R * 0.055, cy - R * 0.24, R * 0.11, R * 0.4, R * 0.04);
      ctx.stroke();
      // Sash.
      ctx.strokeStyle = withAlpha(CYAN, 0.8);
      ctx.lineWidth = Math.max(2, R * 0.065);
      ctx.beginPath();
      ctx.moveTo(-R * 0.4, R * 0.32);
      ctx.lineTo(R * 0.4, R * 0.48);
      ctx.stroke();
      // Golden pauldrons with wing tips.
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.ellipse(s * R * 0.56, R * 0.02, R * 0.25, R * 0.18, s * 0.3, 0, TAU);
        ctx.fillStyle = mixHex(GOLD, WHITE, 0.3);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.95);
        ctx.lineWidth = Math.max(1.5, R * 0.045);
        ctx.stroke();
        ctx.fillStyle = withAlpha(WHITE, 0.85);
        ctx.beginPath();
        ctx.moveTo(s * R * 0.72, R * 0.0);
        ctx.quadraticCurveTo(s * R * 0.98, -R * 0.2, s * R * 1.04, R * 0.02);
        ctx.quadraticCurveTo(s * R * 0.88, R * 0.02, s * R * 0.74, R * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'reaper': {
      // Dark robe torso with ribcage stitching + skull clasp.
      const robe = cachedLinearGradient(ctx, 'reaper-robe', 0, R * 0.0, 0, R * 0.94, [
        [0, mixHex(secondary, primary, 0.3)],
        [0.55, secondary],
        [1, darken(secondary, 0.45)],
      ]);
      ctx.beginPath();
      ctx.moveTo(-R * 0.42, R * 0.02);
      ctx.quadraticCurveTo(-R * 0.62, R * 0.5, -R * 0.5, R * 0.94);
      ctx.quadraticCurveTo(0, R * 1.04, R * 0.5, R * 0.94);
      ctx.quadraticCurveTo(R * 0.62, R * 0.5, R * 0.42, R * 0.02);
      ctx.quadraticCurveTo(0, -R * 0.14, -R * 0.42, R * 0.02);
      ctx.closePath();
      ctx.fillStyle = robe;
      ctx.fill();
      ctx.strokeStyle = withAlpha(trail, 0.8);
      ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.stroke();
      // Rib lines.
      ctx.strokeStyle = withAlpha(ICE, 0.55);
      ctx.lineWidth = Math.max(1.2, R * 0.04);
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-R * 0.22, R * (0.44 + i * 0.17));
        ctx.quadraticCurveTo(0, R * (0.52 + i * 0.17), R * 0.22, R * (0.44 + i * 0.17));
        ctx.stroke();
      }
      // Skull clasp at the collar.
      ctx.fillStyle = mixHex(ICE, WHITE, 0.3);
      ctx.beginPath();
      ctx.ellipse(0, R * 0.2, R * 0.15, R * 0.13, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = withAlpha(NIGHT, 0.9);
      ctx.lineWidth = Math.max(1.4, R * 0.045);
      ctx.stroke();
      ctx.fillStyle = withAlpha(NIGHT, 0.9);
      ctx.beginPath();
      circlePath(ctx, -R * 0.055, R * 0.19, R * 0.038);
      circlePath(ctx, R * 0.055, R * 0.19, R * 0.038);
      ctx.fill();
      ctx.fillRect(-R * 0.03, R * 0.25, R * 0.06, R * 0.045);
      // Chain links to the shoulders.
      ctx.strokeStyle = withAlpha(GOLD, 0.7);
      ctx.lineWidth = Math.max(1.2, R * 0.035);
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(s * R * 0.16, R * 0.16);
        ctx.quadraticCurveTo(s * R * 0.32, R * 0.08, s * R * 0.44, R * 0.14);
        ctx.stroke();
      }
      break;
    }
    case 'dragon': {
      // Pale segmented belly plates + shoulder scales.
      const plateCol = mixHex(look.gem, WHITE, 0.3);
      for (let i = 0; i < 3; i++) {
        const w = R * (0.34 - i * 0.045);
        const y = R * (0.26 + i * 0.2);
        ctx.fillStyle = withAlpha(plateCol, 0.86 - i * 0.08);
        roundRect(ctx, -w, y, w * 2, R * 0.17, R * 0.085);
        ctx.fill();
        ctx.strokeStyle = withAlpha(darken(primary, 0.35), 0.8);
        ctx.lineWidth = Math.max(1.2, R * 0.038);
        ctx.stroke();
      }
      // Shoulder scales.
      for (const s of [-1, 1] as const) {
        for (let i = 0; i < 2; i++) {
          ctx.fillStyle = mixHex(primary, secondary, 0.25 + i * 0.25);
          ctx.beginPath();
          ctx.ellipse(s * R * (0.42 + i * 0.12), R * (0.14 + i * 0.24), R * 0.12, R * 0.17, s * 0.4, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = withAlpha(trail, 0.75);
          ctx.lineWidth = Math.max(1, R * 0.032);
          ctx.stroke();
        }
      }
      // Chest gem scale.
      ctx.fillStyle = gem;
      ctx.beginPath();
      diamondPath(ctx, 0, cy - R * 0.05, R * 0.1, R * 0.14);
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.85);
      ctx.lineWidth = Math.max(1.1, R * 0.035);
      ctx.stroke();
      break;
    }
    case 'phoenix': {
      // Feather-petal dress layers + flame brooch.
      for (let layer = 2; layer >= 0; layer--) {
        const len = R * (0.56 + layer * 0.18);
        const cnt = 5 + layer;
        const c = PHOENIX_COLS[layer]!;
        const g = cachedLinearGradient(ctx, `phoenix-skirt-${layer}`, 0, R * 0.16, 0, len + R * 0.2, [
          [0, c[0]!],
          [0.6, c[1]!],
          [1, withAlpha(WHITE, 0.85)],
        ]);
        for (let i = 0; i < cnt; i++) {
          const k = (i / (cnt - 1)) * 2 - 1;
          const a = k * 0.72 + Math.sin(time * 3.4 + i * 1.1 + layer) * 0.05;
          const fl = len * (0.82 + 0.2 * Math.cos(k * 1.2)) - layer * R * 0.1;
          const bx = k * R * 0.14;
          const by = R * 0.28;
          const tx = bx + Math.sin(a) * fl;
          const ty = by + Math.cos(a) * fl;
          const nx = Math.cos(a) * R * (0.15 - layer * 0.015);
          const ny = -Math.sin(a) * R * (0.15 - layer * 0.015);
          ctx.beginPath();
          ctx.moveTo(bx - nx * 0.4, by - ny * 0.4);
          ctx.quadraticCurveTo((bx + tx) * 0.5 - nx, (by + ty) * 0.5 - ny, tx, ty);
          ctx.quadraticCurveTo((bx + tx) * 0.5 + nx, (by + ty) * 0.5 + ny, bx + nx * 0.4, by + ny * 0.4);
          ctx.closePath();
          ctx.fillStyle = g;
          ctx.globalAlpha = 0.92 - layer * 0.06;
          ctx.fill();
          ctx.strokeStyle = withAlpha(WHITE, 0.7);
          ctx.lineWidth = Math.max(1, R * 0.03);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      // Chest bodice.
      const bod = cachedLinearGradient(ctx, 'phoenix-bodice', 0, R * 0.02, 0, R * 0.44, [
        [0, mixHex(primary, EMBER, 0.3)],
        [0.6, primary],
        [1, EMBER],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, R * 0.24, R * 0.38, R * 0.26, 0, 0, TAU);
      ctx.fillStyle = bod;
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.95);
      ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.stroke();
      // Flame brooch.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, R * 0.24, R * 0.3, GOLD, 0.55 + Math.sin(time * 5) * 0.1);
      ctx.restore();
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      starPath(ctx, 0, R * 0.24, 5, R * 0.14, R * 0.055, time * 0.6);
      ctx.fill();
      // Shoulder feather tufts.
      for (const s of [-1, 1] as const) {
        ctx.fillStyle = mixHex(GOLD, WHITE, 0.35);
        ctx.beginPath();
        ctx.ellipse(s * R * 0.5, R * 0.1, R * 0.22, R * 0.13, s * 0.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.85);
        ctx.lineWidth = Math.max(1.2, R * 0.038);
        ctx.stroke();
      }
      break;
    }
    case 'god': {
      // Cosmic armor with neon trim, chest core, shoulder orbs.
      const plate = cachedLinearGradient(ctx, 'god-plate', -R * 0.44, R * 0.0, R * 0.44, R * 0.82, [
        [0, mixHex(VIOLET, primary, 0.45)],
        [0.4, mixHex(secondary, VIOLET, 0.35)],
        [0.8, darken(secondary, 0.25)],
        [1, darken(VOID, 0.1)],
      ]);
      ctx.beginPath();
      ctx.ellipse(0, cy - R * 0.02, R * 0.46, R * 0.38, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      ctx.strokeStyle = withAlpha(CYAN, 0.9);
      ctx.lineWidth = Math.max(1.7, R * 0.055);
      ctx.stroke();
      // Neon trim lines following armor seams.
      ctx.strokeStyle = withAlpha(MAGENTA, 0.9);
      ctx.lineWidth = Math.max(1.5, R * 0.05);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-R * 0.34, R * 0.12);
      ctx.lineTo(0, R * 0.04);
      ctx.lineTo(R * 0.34, R * 0.12);
      ctx.moveTo(-R * 0.3, R * 0.42);
      ctx.quadraticCurveTo(0, R * 0.58, R * 0.3, R * 0.42);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(CYAN, 0.9);
      ctx.lineWidth = Math.max(1.2, R * 0.04);
      ctx.beginPath();
      ctx.moveTo(0, R * 0.04);
      ctx.lineTo(0, R * 0.52);
      ctx.stroke();
      // Chest core star + rings.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.7 + Math.sin(time * 4) * 0.2;
      drawGlow(ctx, 0, cy - R * 0.04, R * 0.42, MAGENTA, 0.55 * pulse);
      drawGlow(ctx, 0, cy - R * 0.04, R * 0.22, CYAN, 0.75);
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      starPath(ctx, 0, cy - R * 0.04, 4, R * 0.15, R * 0.055, time * 0.8);
      ctx.fill();
      ctx.restore();
      // Shoulder orbs.
      for (const s of [-1, 1] as const) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, s * R * 0.58, R * 0.04, R * 0.3, s < 0 ? CYAN : MAGENTA, 0.65);
        ctx.restore();
        ctx.beginPath();
        ctx.ellipse(s * R * 0.56, R * 0.04, R * 0.22, R * 0.17, s * 0.3, 0, TAU);
        ctx.fillStyle = mixHex(secondary, primary, 0.4);
        ctx.fill();
        ctx.strokeStyle = withAlpha(GOLD, 0.95);
        ctx.lineWidth = Math.max(1.5, R * 0.045);
        ctx.stroke();
        ctx.fillStyle = s < 0 ? CYAN : MAGENTA;
        ctx.beginPath();
        circlePath(ctx, s * R * 0.56, R * 0.04, R * 0.075);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.9);
        ctx.lineWidth = Math.max(1, R * 0.03);
        ctx.stroke();
      }
      break;
    }
  }
  void easeOutCubic;
}

// ── Front accessories: bunny shield, sage motes, small orbiting bits ────────
export function drawFront(ctx: Ctx, look: Look): void {
  const { R, time, tier, evo, primary, secondary, gem, trail } = look;
  // Bunny energy shield on the left arm.
  if (evo.traits.shield) {
    const sx = -R * 0.74;
    const sy = R * 0.28 + Math.sin(time * 3 + 1) * R * 0.03;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, sx, sy, R * 0.7, CYAN, 0.26 + Math.sin(time * 4) * 0.05);
    ctx.restore();
    const sg = cachedRadialGradient(ctx, 'bunny-shield', sx - R * 0.1, sy - R * 0.1, R * 0.02, sx, sy, R * 0.42, [
      [0, withAlpha(WHITE, 0.55)],
      [0.5, withAlpha(CYAN, 0.32)],
      [1, withAlpha(VIOLET, 0.42)],
    ]);
    ctx.beginPath();
    ctx.arc(sx, sy, R * 0.4, 0, TAU);
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = withAlpha(ICE, 0.9);
    ctx.lineWidth = Math.max(2, R * 0.065);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(WHITE, 0.7);
    ctx.lineWidth = Math.max(1.2, R * 0.035);
    ctx.beginPath();
    ctx.arc(sx, sy, R * 0.29, time * 0.8, time * 0.8 + Math.PI * 1.35);
    ctx.stroke();
    // Star emblem.
    ctx.fillStyle = withAlpha(WHITE, 0.95);
    ctx.beginPath();
    starPath(ctx, sx, sy, 5, R * 0.15, R * 0.065, time * 0.4);
    ctx.fill();
  }
  // Sage orbiting crystal motes.
  if (evo.traits.orbitingMotes) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = time * (1.3 + i * 0.18) + (i * TAU) / 3;
      const mx = Math.cos(a) * R * 1.15;
      const my = -R * 0.15 + Math.sin(a) * R * 0.5;
      const bob = Math.sin(time * 3 + i * 2) * R * 0.06;
      drawGlow(ctx, mx, my + bob, R * 0.34, i % 2 ? gem : CYAN, 0.75);
      ctx.save();
      ctx.translate(mx, my + bob);
      ctx.rotate(a * 0.6);
      ctx.beginPath();
      diamondPath(ctx, 0, 0, R * 0.09, R * 0.17);
      ctx.fillStyle = i === 1 ? GOLD : ICE;
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.95);
      ctx.lineWidth = Math.max(1, R * 0.03);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  // Neon God: tiny halo rings + orbit stars right on the body.
  if (evo.shape === 'god') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(0);
    for (let i = 0; i < 2; i++) {
      const a = time * (0.9 + i * 0.4) + i * 1.6;
      ctx.strokeStyle = withAlpha(i === 0 ? CYAN : MAGENTA, 0.55);
      ctx.lineWidth = Math.max(1.4, R * 0.04);
      ctx.setLineDash([R * 0.34, R * 0.2]);
      ctx.beginPath();
      ctx.ellipse(0, R * 0.3, R * (1.05 - i * 0.18), R * (0.34 - i * 0.06), a * 0.25, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // Reaper trailing mist wisps around the lower robe.
  if (evo.shape === 'reaper') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = time * 1.4 + i * 2.1;
      const px = Math.cos(a) * R * 0.78;
      const py = R * 0.7 + Math.sin(a * 1.3) * R * 0.18;
      drawGlow(ctx, px, py, R * 0.32, i % 2 ? primary : VIOLET, 0.32);
    }
    ctx.restore();
  }
  // Assassin floating energy fangs orbiting.
  if (evo.shape === 'assassin') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const a = time * 2.1 + i * Math.PI;
      const fx = Math.cos(a) * R * 1.05;
      const fy = R * 0.16 + Math.sin(a) * R * 0.34;
      drawGlow(ctx, fx, fy, R * 0.24, gem, 0.6);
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
  void tier; void secondary; void trail; void primary;
}

/** Preview helper used by UI thumbnails: pick an evolution tier summary. */
export type { EvolutionTier };

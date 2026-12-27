import { getEvolution, type EvolutionTier } from '../shared/evolution';
import {
  BLOOD, CYAN, EMBER, GOLD, ICE, MAGENTA, VIOLET, WHITE,
  darken, lighten, mixHex, withAlpha,
} from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow,
} from './RenderUtils';
import {
  animeSkinPalette, circlePath, diamondPath, drawSpecularArc, drawTwinkle, fillEllipse,
  lineColor, refinedLineWidth, starPath, strokeRefined, strokeRim, tierProgress, type Look,
} from './chibiShared';

type Ctx = CanvasRenderingContext2D;

function outline(ctx: Ctx, look: Look, ratio = 0.036, alpha = 0.86): void {
  strokeRefined(ctx, look.secondary, look.primary, look.R, ratio, alpha);
}

interface PetalSpec { angle: number; dist: number; phase: number; rot: number }
const PETALS: ReadonlyArray<PetalSpec> = [
  { angle: 0.4, dist: 1.05, phase: 0.0, rot: 0.4 },
  { angle: 1.8, dist: 1.15, phase: 1.3, rot: 1.7 },
  { angle: 3.1, dist: 1.02, phase: 2.6, rot: 2.9 },
  { angle: 4.5, dist: 1.18, phase: 3.9, rot: 0.8 },
  { angle: 5.7, dist: 1.08, phase: 5.1, rot: 2.1 },
];

const FLAME_MOTES: ReadonlyArray<{ angle: number; dist: number; size: number; speed: number }> = [
  { angle: 0.2, dist: 1.08, size: 0.14, speed: 3.6 },
  { angle: 1.4, dist: 1.16, size: 0.16, speed: 4.1 },
  { angle: 2.7, dist: 1.04, size: 0.12, speed: 3.9 },
  { angle: 4.0, dist: 1.18, size: 0.15, speed: 4.5 },
  { angle: 5.1, dist: 1.10, size: 0.13, speed: 3.4 },
];

// ── Ground aura + rotating magic circle ──────────────────────────────────────
export function drawGroundAura(
  ctx: Ctx,
  x: number, y: number,
  R: number,
  tier: number,
  time: number,
  alpha: number,
  local: boolean,
): void {
  const evo = getEvolution(tier);
  const col = evo.primary;
  const prog = tierProgress(tier);
  const ringR = R * (1.06 + prog * 0.28);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y + R * 0.62);
  ctx.scale(1, 0.48);

  if (local) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, 0, 0, ringR * 1.1, col, 0.24);
    ctx.strokeStyle = withAlpha(WHITE, 0.84);
    ctx.lineWidth = Math.max(1.6, R * 0.048);
    ctx.beginPath();
    ctx.arc(0, 0, ringR * 0.94, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  if (tier >= 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rot = time * (0.38 + prog * 0.45);
    ctx.rotate(rot);
    const sigilA = Math.min(0.68, 0.24 + prog * 0.44);
    ctx.strokeStyle = withAlpha(col, sigilA);
    ctx.lineWidth = Math.max(1.2, R * 0.036);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, TAU);
    if (tier >= 10) {
      ctx.moveTo(ringR * 0.78, 0);
      ctx.arc(0, 0, ringR * 0.78, 0, TAU);
    }
    ctx.stroke();

    const notches = tier >= 20 ? 12 : tier >= 10 ? 8 : 6;
    for (let i = 0; i < notches; i++) {
      const a = (i * TAU) / notches;
      const nx = Math.cos(a) * ringR;
      const ny = Math.sin(a) * ringR;
      ctx.fillStyle = withAlpha(i % 2 === 0 ? evo.gem : WHITE, sigilA * 1.15);
      ctx.beginPath();
      circlePath(ctx, nx, ny, R * 0.045);
      ctx.fill();
    }

    // Sacred polygon rune at higher tiers.
    if (tier >= 12) {
      const sides = tier >= 24 ? 6 : 4;
      ctx.strokeStyle = withAlpha(evo.trail, sigilA * 0.7);
      ctx.lineWidth = Math.max(1, R * 0.025);
      ctx.beginPath();
      for (let i = 0; i <= sides; i++) {
        const a = (i * TAU) / sides;
        const px = Math.cos(a) * ringR * 0.88;
        const py = Math.sin(a) * ringR * 0.88;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

// ── Legs & anime armored greaves/boots ───────────────────────────────────────
export function drawLegs(ctx: Ctx, look: Look): void {
  const { R, primary, secondary, gem, moving, runPhase, evo } = look;
  const shape = evo.shape;
  const prog = tierProgress(look.tier);
  const s = moving ? Math.sin(runPhase) : 0;
  const c = moving ? Math.cos(runPhase) : 0;

  const skin = animeSkinPalette(primary, secondary);
  const heavyArmor = shape === 'knight' || shape === 'fencer' || shape === 'holyKnight'
    || shape === 'samurai' || shape === 'kensei' || shape === 'shogun'
    || shape === 'valkyrie' || shape === 'dragon' || shape === 'god' || shape === 'overlord';
  const highBoots = shape === 'miko' || shape === 'idol' || shape === 'kitsune'
    || shape === 'kitsuneEmpress' || shape === 'cyber' || shape === 'celestial';

  const bootCol = heavyArmor
    ? mixHex(GOLD, primary, shape === 'holyKnight' || shape === 'valkyrie' ? 0.25 : 0.7)
    : darken(mixHex(primary, secondary, 0.55), 0.16);
  const trimCol = shape === 'holyKnight' || shape === 'valkyrie' || shape === 'god' || shape === 'phoenix' ? GOLD : gem;

  for (const side of [-1, 1] as const) {
    const step = side === -1 ? s : -s;
    const lift = moving ? Math.max(0, side === -1 ? c : -c) * R * 0.11 : 0;
    const hipX = side * R * 0.18;
    const footX = side * R * (0.21 + prog * 0.02);
    const footY = R * 0.84 + step * R * 0.15 - lift;
    const legW = R * (0.145 + prog * 0.02);

    // Thigh (skin peek on skirts/miko/idol or dark fitted greave trousers).
    const thighGrad = cachedLinearGradient(ctx, `thigh-${look.tier}`, -R * 0.3, R * 0.4, R * 0.3, R * 0.75, [
      [0, highBoots ? skin.base : darken(secondary, 0.3)],
      [1, highBoots ? skin.shadow : secondary],
    ]);
    ctx.beginPath();
    ctx.moveTo(hipX - legW * 0.45, R * 0.42);
    ctx.lineTo(hipX + legW * 0.45, R * 0.42);
    ctx.lineTo(footX + legW * 0.42, footY - R * 0.24);
    ctx.lineTo(footX - legW * 0.42, footY - R * 0.24);
    ctx.closePath();
    ctx.fillStyle = thighGrad;
    ctx.fill();
    outline(ctx, look, 0.024, 0.8);

    // Anime knee-high boot / armored sabaton.
    const bGrad = cachedLinearGradient(ctx, `boot-${look.tier}`, 0, R * 0.56, 0, R * 1.05, [
      [0, lighten(bootCol, 0.24)],
      [0.55, bootCol],
      [1, darken(secondary, 0.46)],
    ]);
    ctx.beginPath();
    ctx.moveTo(footX - legW * 0.5, footY - R * 0.28);
    ctx.lineTo(footX + legW * 0.5, footY - R * 0.28);
    ctx.lineTo(footX + legW * 0.58, footY + R * 0.16);
    ctx.quadraticCurveTo(footX, footY + R * 0.22, footX - legW * 0.58, footY + R * 0.16);
    ctx.closePath();
    ctx.fillStyle = bGrad;
    ctx.fill();
    outline(ctx, look, 0.028, 0.88);

    // Boot cuff trim / knee-plate metallic accent.
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.roundRect(footX - legW * 0.52, footY - R * 0.31, legW * 1.04, R * 0.085, R * 0.04);
    ctx.fill();
  }
}

// ── Back layer: cascading back hair, tails, wings, capes ─────────────────────
export function drawBack(ctx: Ctx, look: Look): void {
  const { evo, R, hy, time } = look;
  const prog = tierProgress(look.tier);
  const sway = Math.sin(time * 3.8 + look.tier) * R * 0.11 + (look.moving ? Math.sin(look.runPhase) * R * 0.06 : 0);

  if (evo.traits.cloak !== 'none') drawCloak(ctx, look, hy, sway);
  if (evo.traits.tail !== 'none') drawTail(ctx, look, sway);
  if (evo.traits.wings !== 'none') drawWings(ctx, look, hy, sway, prog);
  drawBodyBackHair(ctx, look, hy, sway, prog);
}

function drawBodyBackHair(ctx: Ctx, look: Look, hy: number, sway: number, prog: number): void {
  const { evo, hr, primary, secondary, R } = look;
  const style = evo.traits.hairStyle;
  if (evo.shape === 'reaper' || evo.traits.headgear === 'helmet') return;
  if (style === 'spiky' || style === 'swept' || style === 'bob') return;

  const hairCol = mixHex(evo.traits.hairColor, lighten(primary, 0.35), 0.14);
  const g = cachedLinearGradient(ctx, `bhair-${look.tier}`, 0, hy, 0, R * 0.96, [
    [0, hairCol],
    [0.65, darken(mixHex(hairCol, secondary, 0.42), 0.2)],
    [1, mixHex(primary, hairCol, 0.45)],
  ]);

  if (style === 'twintails') {
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * hr * 0.72, hy - hr * 0.18);
      ctx.bezierCurveTo(
        s * hr * 1.48, hy + hr * 0.18,
        s * (hr * 1.56) + sway * 1.1, hy + R * 0.84,
        s * (hr * 1.04) + sway * 1.5, R * 0.88,
      );
      ctx.bezierCurveTo(
        s * (hr * 1.12) + sway * 0.7, hy + R * 0.56,
        s * hr * 0.95, hy + hr * 0.24,
        s * hr * 0.62, hy + hr * 0.02,
      );
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      outline(ctx, look, 0.028, 0.85);
    }
    return;
  }

  if (style === 'ponytail' || style === 'samuraiTop') {
    ctx.beginPath();
    ctx.moveTo(-hr * 0.22, hy - hr * 0.64);
    ctx.quadraticCurveTo(hr * 0.75 + sway, hy - hr * 0.4, hr * 0.64 + sway * 1.6, hy + R * 0.78);
    ctx.quadraticCurveTo(hr * 0.22 + sway * 0.9, hy + R * 0.48, hr * 0.08, hy - hr * 0.36);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.028, 0.84);
    return;
  }

  // Long flowing / celestial cascade hair trailing behind torso.
  const len = style === 'divineCascade' || style === 'celestialCrown' ? R * (0.98 + prog * 0.12) : R * 0.82;
  const width = style === 'divineCascade' ? hr * 1.45 : hr * 1.18;
  ctx.beginPath();
  ctx.moveTo(-hr * 0.82, hy + hr * 0.12);
  ctx.bezierCurveTo(-width, hy + R * 0.55, -width * 1.05 + sway, len, -hr * 0.38 + sway * 1.2, len + R * 0.12);
  ctx.quadraticCurveTo(sway * 0.8, len - R * 0.06, hr * 0.38 + sway * 1.2, len + R * 0.12);
  ctx.bezierCurveTo(width * 1.05 + sway, len, width, hy + R * 0.55, hr * 0.82, hy + hr * 0.12);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.028, 0.85);
}

function drawCloak(ctx: Ctx, look: Look, hy: number, sway: number): void {
  const { evo, R, primary, secondary, gem } = look;
  const kind = evo.traits.cloak;
  if (kind === 'scarfTrail') {
    drawScarfTrail(ctx, look, sway);
    return;
  }
  const len = kind === 'royalMantle' ? R * 1.22 : kind === 'heroCape' || kind === 'hoodedCloak' ? R * 1.06 : kind === 'wizardCloak' ? R * 0.98 : R * 0.84;
  const spread = kind === 'royalMantle' ? R * 1.08 : R * 0.86;
  const cGrad = cachedLinearGradient(ctx, `cloak-${kind}-${look.tier}`, 0, hy, 0, len, [
    [0, mixHex(secondary, primary, 0.36)],
    [0.52, secondary],
    [1, darken(secondary, 0.5)],
  ]);

  ctx.beginPath();
  ctx.moveTo(-R * 0.44, R * 0.08);
  ctx.bezierCurveTo(-spread * 0.95, R * 0.44, -spread + sway * 0.8, len * 0.86, -spread * 0.68 + sway, len);
  ctx.quadraticCurveTo(sway * 0.6, len - R * 0.08, spread * 0.68 + sway, len);
  ctx.bezierCurveTo(spread + sway * 0.8, len * 0.86, spread * 0.95, R * 0.44, R * 0.44, R * 0.08);
  ctx.closePath();
  ctx.fillStyle = cGrad;
  ctx.fill();
  outline(ctx, look, 0.032, 0.86);

  if (kind === 'royalMantle' || kind === 'heroCape') {
    // Rich metallic gold / aura hem embroidery.
    ctx.strokeStyle = withAlpha(kind === 'royalMantle' ? GOLD : gem, 0.78);
    ctx.lineWidth = refinedLineWidth(R, 0.03);
    ctx.beginPath();
    ctx.moveTo(-spread * 0.64 + sway, len - R * 0.06);
    ctx.quadraticCurveTo(sway * 0.6, len - R * 0.14, spread * 0.64 + sway, len - R * 0.06);
    ctx.stroke();
  }
}

function drawScarfTrail(ctx: Ctx, look: Look, sway: number): void {
  const { R, primary, secondary } = look;
  const g = cachedLinearGradient(ctx, `scarf-${look.tier}`, 0, 0, R, R, [
    [0, primary],
    [1, darken(secondary, 0.25)],
  ]);
  ctx.beginPath();
  ctx.moveTo(R * 0.22, R * 0.08);
  ctx.quadraticCurveTo(R * 0.96, R * 0.22 + sway, R * 1.18 + sway * 1.2, R * 0.82);
  ctx.quadraticCurveTo(R * 0.78 + sway * 0.6, R * 0.56, R * 0.12, R * 0.22);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.026, 0.85);
}

function drawWings(ctx: Ctx, look: Look, hy: number, sway: number, prog: number): void {
  const { evo, R, primary, secondary, gem, time } = look;
  const kind = evo.traits.wings;
  const flap = Math.sin(time * (kind === 'moth' ? 14 : 4.2) + look.tier) * R * 0.09;

  if (kind === 'energyWings') {
    const layers = look.tier >= 27 ? 3 : 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1] as const) {
      for (let l = 0; l < layers; l++) {
        const span = R * (1.28 + l * 0.26 + prog * 0.28);
        const drop = R * (-0.36 + l * 0.44) + flap * (l === 0 ? 1 : -0.7);
        const col = l === 0 ? CYAN : l === 1 ? primary : MAGENTA;
        ctx.beginPath();
        ctx.moveTo(s * R * 0.28, hy + R * 0.54);
        ctx.quadraticCurveTo(s * span * 0.8, drop - R * 0.35, s * span, drop);
        ctx.quadraticCurveTo(s * span * 0.72, drop + R * 0.28, s * R * 0.32, hy + R * 0.74);
        ctx.closePath();
        ctx.fillStyle = withAlpha(col, 0.34 - l * 0.06);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.85 - l * 0.15);
        ctx.lineWidth = refinedLineWidth(R, 0.024);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  for (const s of [-1, 1] as const) {
    if (kind === 'lightFeather' || kind === 'flameFeather') {
      const span = R * (1.26 + prog * 0.24);
      const colTop = kind === 'flameFeather' ? GOLD : WHITE;
      const colBot = kind === 'flameFeather' ? BLOOD : primary;
      const g = cachedLinearGradient(ctx, `fwing-${kind}-${look.tier}`, 0, -R, 0, R * 0.8, [
        [0, colTop],
        [0.6, gem],
        [1, colBot],
      ]);
      ctx.beginPath();
      ctx.moveTo(s * R * 0.28, R * 0.06);
      ctx.quadraticCurveTo(s * span * 0.75, -R * 0.78 + flap, s * span * 1.04, -R * 0.34 + flap);
      ctx.lineTo(s * span * 0.86, R * 0.02 + flap * 0.6);
      ctx.lineTo(s * span * 0.94, R * 0.26 + sway * 0.4);
      ctx.lineTo(s * span * 0.68, R * 0.42);
      ctx.quadraticCurveTo(s * R * 0.46, R * 0.46, s * R * 0.28, R * 0.28);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      outline(ctx, look, 0.026, 0.84);
    } else if (kind === 'dragonWing' || kind === 'tinyBat') {
      const span = kind === 'tinyBat' ? R * 1.02 : R * (1.28 + prog * 0.22);
      const g = cachedLinearGradient(ctx, `dwing-${look.tier}`, 0, -R, 0, R * 0.7, [
        [0, lighten(primary, 0.22)],
        [0.6, secondary],
        [1, darken(secondary, 0.45)],
      ]);
      ctx.beginPath();
      ctx.moveTo(s * R * 0.26, R * 0.08);
      ctx.lineTo(s * span * 0.72, -R * 0.66 + flap);
      ctx.lineTo(s * span * 1.04, -R * 0.24 + flap);
      ctx.quadraticCurveTo(s * span * 0.78, R * 0.14, s * span * 0.82, R * 0.42);
      ctx.quadraticCurveTo(s * span * 0.56, R * 0.24, s * R * 0.48, R * 0.48);
      ctx.quadraticCurveTo(s * R * 0.34, R * 0.3, s * R * 0.26, R * 0.28);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      outline(ctx, look, 0.028, 0.88);
    } else if (kind === 'moth') {
      // Iridescent idol/fairy wings.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.ellipse(s * R * 0.84, -R * 0.06 + flap * 0.4, R * 0.56, R * 0.28, s * -0.45, 0, TAU);
      ctx.fillStyle = withAlpha(primary, 0.34);
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.78);
      ctx.lineWidth = refinedLineWidth(R, 0.022);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * R * 0.68, R * 0.24 + flap * 0.2, R * 0.4, R * 0.22, s * 0.4, 0, TAU);
      ctx.fillStyle = withAlpha(gem, 0.32);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawTail(ctx: Ctx, look: Look, sway: number): void {
  const { evo, R, primary, secondary, gem, time } = look;
  const kind = evo.traits.tail;
  const wag = Math.sin(time * 5.8 + look.tier) * R * 0.16;

  if (kind === 'nineTail') {
    // 9 radiant golden-ember anime fox tails fanned symmetrically.
    for (let i = -4; i <= 4; i++) {
      const a = i * 0.22 + wag * 0.008;
      const tipX = Math.sin(a) * R * 1.25 + sway * 0.5;
      const tipY = R * 0.92 + Math.cos(a) * R * 0.38;
      ctx.beginPath();
      ctx.moveTo(0, R * 0.48);
      ctx.quadraticCurveTo(tipX * 0.68, R * 0.62, tipX, tipY);
      ctx.quadraticCurveTo(tipX * 0.45 + R * 0.12, R * 0.8, 0, R * 0.54);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? lighten(primary, 0.28) : GOLD;
      ctx.fill();
      outline(ctx, look, 0.02, 0.75);
    }
    return;
  }

  if (kind === 'foxTail' || kind === 'catTail') {
    const thick = kind === 'foxTail' ? 0.32 : 0.16;
    ctx.beginPath();
    ctx.moveTo(0, R * 0.52);
    ctx.bezierCurveTo(R * 0.56 + wag, R * 0.84, R * 1.05 + wag, R * 0.42, R * 0.92 + wag, R * 0.12);
    ctx.bezierCurveTo(R * (0.98 - thick) + wag, R * 0.4, R * 0.42 + wag * 0.4, R * 0.72, 0, R * 0.58);
    ctx.closePath();
    ctx.fillStyle = mixHex(primary, evo.traits.hairColor, 0.38);
    ctx.fill();
    outline(ctx, look, 0.026, 0.85);
    if (kind === 'foxTail') {
      fillEllipse(ctx, R * 0.9 + wag, R * 0.16, R * 0.13, R * 0.15, WHITE, 0.4);
    }
    return;
  }

  if (kind === 'dragonTail' || kind === 'phoenixTail' || kind === 'starTail') {
    ctx.beginPath();
    ctx.moveTo(-R * 0.12, R * 0.52);
    ctx.quadraticCurveTo(R * 0.62 + wag, R * 0.92, R * 1.08 + wag, R * 0.48);
    ctx.quadraticCurveTo(R * 0.64 + wag * 0.6, R * 0.68, R * 0.12, R * 0.52);
    ctx.closePath();
    ctx.fillStyle = kind === 'starTail' ? gem : kind === 'phoenixTail' ? GOLD : primary;
    ctx.fill();
    outline(ctx, look, 0.024, 0.82);
    return;
  }

  // Imp devil tail.
  ctx.strokeStyle = secondary;
  ctx.lineWidth = refinedLineWidth(R, 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, R * 0.54);
  ctx.bezierCurveTo(R * 0.48, R * 0.88, R * 0.88 + wag, R * 0.56, R * 0.76 + wag, R * 0.28);
  ctx.stroke();
  ctx.fillStyle = gem;
  ctx.beginPath();
  diamondPath(ctx, R * 0.76 + wag, R * 0.26, R * 0.1, R * 0.12);
  ctx.fill();
}

// ── Neck, articulated arms, shoulders & tailored anime outfits ───────────────
export function drawOutfit(ctx: Ctx, look: Look): void {
  const { evo, R, primary, secondary, gem, moving, runPhase, time } = look;
  const shape = evo.shape;
  const prog = tierProgress(look.tier);
  const skin = animeSkinPalette(primary, secondary);

  // Delicate anime neck connecting head/chin cleanly to the collarbone.
  const neckGrad = cachedLinearGradient(ctx, `neck-${look.tier}`, 0, -R * 0.08, 0, R * 0.18, [
    [0, skin.shadow],
    [1, skin.base],
  ]);
  ctx.beginPath();
  ctx.roundRect(-R * 0.13, -R * 0.09, R * 0.26, R * 0.24, R * 0.06);
  ctx.fillStyle = neckGrad;
  ctx.fill();
  outline(ctx, look, 0.024, 0.78);

  // Articulated left off-hand arm (swings subtly while running) + right weapon shoulder cap.
  const armSwing = moving ? Math.sin(runPhase) * R * 0.07 : Math.sin(time * 2.5) * R * 0.02;
  const sleeveCol = mixHex(primary, secondary, 0.42);
  for (const side of [-1, 1] as const) {
    const ax = side * R * 0.54;
    const ay = R * 0.16 + (side < 0 ? armSwing : -armSwing * 0.4);
    // Sleeve / upper arm.
    ctx.beginPath();
    ctx.ellipse(ax * 0.92, ay + R * 0.12, R * 0.13, R * 0.2, side * 0.28, 0, TAU);
    ctx.fillStyle = sleeveCol;
    ctx.fill();
    outline(ctx, look, 0.024, 0.85);
    // Left bare/gloved hand (right hand holds weapon and is drawn over hilt in drawPlayer).
    if (side < 0) {
      fillEllipse(ctx, ax * 1.02, ay + R * 0.28, R * 0.095, R * 0.095, look.tier >= 10 ? gem : skin.mid);
      outline(ctx, look, 0.022, 0.84);
    }
  }

  // Heroic anime torso (defined shoulders, V-taper waist, flared skirt/tassets/coat).
  const shW = R * (0.48 + prog * 0.04);
  const waistW = R * 0.27;
  const hemW = R * (0.46 + (shape === 'miko' || shape === 'kitsuneEmpress' || shape === 'idol' || shape === 'mage' ? 0.12 : 0.04));
  const hemY = shape === 'god' || shape === 'celestial' || shape === 'overlord' ? R * 0.72 : R * 0.66;

  const torsoGrad = cachedLinearGradient(ctx, `torso-${shape}-${look.tier}`, -shW, R * 0.02, shW, hemY, [
    [0, lighten(primary, 0.26)],
    [0.48, primary],
    [1, darken(mixHex(primary, secondary, 0.6), 0.24)],
  ]);

  // Sculpted upper torso + armor cuirass / anime tunic.
  ctx.beginPath();
  ctx.moveTo(-shW, R * 0.05);
  ctx.quadraticCurveTo(0, -R * 0.02, shW, R * 0.05);
  ctx.lineTo(waistW, R * 0.36);
  ctx.lineTo(hemW, hemY);
  ctx.quadraticCurveTo(0, hemY + R * 0.1, -hemW, hemY);
  ctx.lineTo(-waistW, R * 0.36);
  ctx.closePath();
  ctx.fillStyle = torsoGrad;
  ctx.fill();
  outline(ctx, look, 0.032, 0.88);
  strokeRim(ctx, primary, R, 0.018, 0.48);

  // Archetype detailing: chest V-trim, armor pauldrons, sashes, belts, shrine bows.
  drawArchetypeDetail(ctx, look, shW, waistW, hemW, hemY);
}

function drawArchetypeDetail(
  ctx: Ctx,
  look: Look,
  shW: number,
  waistW: number,
  hemW: number,
  hemY: number,
): void {
  const { evo, R, primary, secondary, gem } = look;
  const shape = evo.shape;
  const isArmored = shape === 'knight' || shape === 'fencer' || shape === 'holyKnight'
    || shape === 'samurai' || shape === 'kensei' || shape === 'shogun'
    || shape === 'valkyrie' || shape === 'dragon' || shape === 'overlord' || shape === 'god';
  const isRobe = shape === 'miko' || shape === 'kitsune' || shape === 'kitsuneEmpress'
    || shape === 'mage' || shape === 'sage' || shape === 'celestial' || shape === 'phoenix';

  // High collar / kimono V-lapel.
  ctx.beginPath();
  ctx.moveTo(-R * 0.22, R * 0.04);
  ctx.lineTo(0, R * 0.26);
  ctx.lineTo(R * 0.22, R * 0.04);
  ctx.strokeStyle = isArmored ? GOLD : WHITE;
  ctx.lineWidth = refinedLineWidth(R, 0.032);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (isRobe) {
    // Obi sash / sacred waist ribbon with central ornament.
    ctx.beginPath();
    ctx.roundRect(-waistW * 1.1, R * 0.31, waistW * 2.2, R * 0.13, R * 0.05);
    ctx.fillStyle = mixHex(secondary, GOLD, 0.25);
    ctx.fill();
    outline(ctx, look, 0.024, 0.85);
    // Vertical hakama/robe center fold accent.
    ctx.strokeStyle = withAlpha(gem, 0.65);
    ctx.lineWidth = refinedLineWidth(R, 0.022);
    ctx.beginPath();
    ctx.moveTo(0, R * 0.44);
    ctx.lineTo(0, hemY - R * 0.02);
    ctx.stroke();
  } else {
    // Tactical belt / armored waist plate.
    ctx.beginPath();
    ctx.roundRect(-waistW * 1.06, R * 0.32, waistW * 2.12, R * 0.1, R * 0.04);
    ctx.fillStyle = secondary;
    ctx.fill();
    outline(ctx, look, 0.022, 0.86);
  }

  // Shoulder pauldrons on knights, samurai, dragons, demon lords & cosmic gods.
  if (isArmored || look.tier >= 10) {
    const pCol = shape === 'holyKnight' || shape === 'valkyrie' || shape === 'god' ? GOLD : lighten(primary, 0.25);
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(s * (shW * 0.96), R * 0.08, R * 0.2, R * 0.13, s * -0.35, 0, TAU);
      ctx.fillStyle = pCol;
      ctx.fill();
      outline(ctx, look, 0.026, 0.88);
      drawSpecularArc(ctx, s * (shW * 0.96), R * 0.08, R * 0.14, R * 0.08, Math.PI * 1.1, Math.PI * 1.85, R * 0.018, 0.55, WHITE);
    }
  }

  // Chest spirit gem / core emblem.
  const gemR = R * (0.095 + tierProgress(look.tier) * 0.04);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, R * 0.2, gemR * 2.4, gem, 0.5);
  ctx.restore();
  ctx.fillStyle = gem;
  ctx.beginPath();
  diamondPath(ctx, 0, R * 0.2, gemR * 0.85, gemR * 1.15);
  ctx.fill();
  outline(ctx, look, 0.02, 0.84);

  // Subtle hem highlight band on idol/mage/valkyrie/god coats.
  if (shape === 'idol' || shape === 'valkyrie' || shape === 'celestial' || shape === 'god') {
    ctx.strokeStyle = withAlpha(WHITE, 0.65);
    ctx.lineWidth = refinedLineWidth(R, 0.022);
    ctx.beginPath();
    ctx.moveTo(-hemW * 0.92, hemY - R * 0.04);
    ctx.quadraticCurveTo(0, hemY + R * 0.05, hemW * 0.92, hemY - R * 0.04);
    ctx.stroke();
  }
}

// ── Front layer: shields, orbiting crystals & subtle atmospheric motes ────────
export function drawFront(ctx: Ctx, look: Look): void {
  const { evo, R, primary, gem, time } = look;
  const prog = tierProgress(look.tier);

  // Off-hand translucent energy shield for Miko / Blader / Paladin / Valkyrie.
  if (evo.traits.shield) {
    const sx = -R * 0.68;
    const sy = R * 0.22;
    const sr = R * 0.29;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, sx, sy, sr * 1.45, gem, 0.42);
    ctx.restore();
    const sGrad = cachedRadialGradient(ctx, `shield-${look.tier}`, sx - sr * 0.2, sy - sr * 0.2, sr * 0.05, sx, sy, sr, [
      [0, WHITE],
      [0.45, withAlpha(gem, 0.85)],
      [1, withAlpha(primary, 0.52)],
    ]);
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fillStyle = sGrad;
    ctx.fill();
    ctx.strokeStyle = lineColor(look.secondary, gem, 0.85);
    ctx.lineWidth = refinedLineWidth(R, 0.032);
    ctx.stroke();
  }

  // Orbiting arcane crystals / stardust motes.
  if (evo.traits.orbitingMotes) {
    const count = look.tier >= 25 ? 5 : 4;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const a = time * 2.1 + (i * TAU) / count;
      const mx = Math.cos(a) * R * (1.02 + prog * 0.14);
      const my = Math.sin(a) * R * 0.45 - R * 0.08;
      drawGlow(ctx, mx, my, R * 0.22, gem, 0.52);
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      diamondPath(ctx, mx, my, R * 0.075, R * 0.12);
      ctx.fill();
    }
    ctx.restore();
  }

  // Light foreground particles according to aura kind.
  const aura = evo.traits.aura;
  if (aura === 'petal') {
    for (let i = 0; i < PETALS.length; i++) {
      const p = PETALS[i]!;
      const a = p.angle + time * 0.65;
      const px = Math.cos(a) * R * p.dist;
      const py = Math.sin(a + p.phase) * R * 0.62 - R * 0.1;
      fillEllipse(ctx, px, py, R * 0.085, R * 0.045, withAlpha(lighten(primary, 0.4), 0.72), p.rot + time);
    }
  } else if (aura === 'flame') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < FLAME_MOTES.length; i++) {
      const m = FLAME_MOTES[i]!;
      const a = m.angle + time * 0.85;
      const px = Math.cos(a) * R * m.dist;
      const py = Math.sin(a) * R * 0.58 - Math.abs(Math.sin(time * m.speed + i)) * R * 0.35;
      drawGlow(ctx, px, py, R * m.size * 2.1, i % 2 === 0 ? EMBER : primary, 0.46);
    }
    ctx.restore();
  } else if (aura === 'galaxy') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const a = time * 0.9 + (i * TAU) / 4;
      const gx = Math.cos(a) * R * 1.18;
      const gy = Math.sin(a) * R * 0.68 - R * 0.15;
      drawTwinkle(ctx, gx, gy, R * 0.13, i % 2 === 0 ? CYAN : MAGENTA, 0.78, time + i);
    }
    ctx.restore();
  } else if (aura === 'cloud' || aura === 'mist') {
    const col = aura === 'cloud' ? ICE : VIOLET;
    for (let i = 0; i < 4; i++) {
      const a = time * 0.7 + (i * TAU) / 4;
      fillEllipse(ctx, Math.cos(a) * R * 0.92, R * 0.64 + Math.sin(a * 2) * R * 0.08, R * 0.18, R * 0.09, withAlpha(col, 0.24));
    }
  } else if (aura === 'fangs') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1] as const) {
      drawGlow(ctx, s * R * 0.92, R * 0.12 + Math.sin(time * 5 + s) * R * 0.14, R * 0.2, BLOOD, 0.36);
    }
    ctx.restore();
  } else if (look.tier >= 4) {
    // Subtle sparkle accent ring.
    const sx = Math.cos(time * 1.6) * R * 1.05;
    const sy = Math.sin(time * 1.6) * R * 0.6 - R * 0.2;
    drawTwinkle(ctx, sx, sy, R * 0.11, gem, 0.68, time);
  }
}

// Re-export starPath cleanly in case external helpers use it.
export { starPath };
export type { EvolutionTier };

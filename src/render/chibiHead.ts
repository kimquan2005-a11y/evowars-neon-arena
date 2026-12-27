import type { AnimeHairStyle } from '../shared/evolution';
import {
  BLOOD, CYAN, EMBER, GOLD, ICE, INK, MAGENTA, VIOLET, VOID, WHITE,
  darken, lighten, mixHex, withAlpha,
} from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow,
} from './RenderUtils';
import {
  animeSkinPalette, diamondPath, drawSpecularArc, drawTwinkle, fillEllipse,
  lineColor, refinedLineWidth, strokeRefined, tierProgress, type Look,
} from './chibiShared';

type Ctx = CanvasRenderingContext2D;

const PHOENIX_CREST: ReadonlyArray<{ x: number; len: number; bend: number; w: number; phase: number }> = [
  { x: 0, len: 1.24, bend: 0.28, w: 0.24, phase: 0 },
  { x: -0.36, len: 0.86, bend: -0.22, w: 0.19, phase: 1.4 },
  { x: 0.36, len: 0.88, bend: 0.24, w: 0.19, phase: 2.6 },
];
const CROWN_TIPS: ReadonlyArray<readonly [number, number]> = [
  [-0.88, -1.46], [-0.28, -1.68], [0.28, -1.68], [0.88, -1.46],
];

function outline(ctx: Ctx, look: Look, width = 0.036, alpha = 0.86): void {
  strokeRefined(ctx, look.secondary, look.primary, look.R, width, alpha);
}

/** Anime jawline silhouette centered at (0, 0) with cranium radius `hr`. */
function animeFacePath(ctx: Ctx, hr: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -hr * 0.98);
  ctx.bezierCurveTo(hr * 0.62, -hr * 0.98, hr * 0.94, -hr * 0.44, hr * 0.86, hr * 0.16);
  ctx.bezierCurveTo(hr * 0.80, hr * 0.62, hr * 0.38, hr * 0.96, 0, hr * 1.06);
  ctx.bezierCurveTo(-hr * 0.38, hr * 0.96, -hr * 0.80, hr * 0.62, -hr * 0.86, hr * 0.16);
  ctx.bezierCurveTo(-hr * 0.94, -hr * 0.44, -hr * 0.62, -hr * 0.98, 0, -hr * 0.98);
  ctx.closePath();
}

function effectiveHairColor(look: Look): string {
  // Preserve distinct character hair hues while tying tips lightly into aura when high tier or tinted.
  return mixHex(look.evo.traits.hairColor, lighten(look.primary, 0.35), 0.14);
}

/** Draws the full sculpted anime head, expression, hair, ears/horns, and headgear. */
export function drawHead(ctx: Ctx, look: Look, hr: number): void {
  const { evo, time, R } = look;
  const shape = evo.shape;
  const hood = shape === 'reaper';
  const prog = tierProgress(look.tier);
  const hairCol = effectiveHairColor(look);

  // Halos, celestial astrolabes & hood backs rendered cleanly behind head/hair.
  if (shape === 'holyKnight' || evo.traits.headgear === 'halo') {
    const haloCol = shape === 'phoenix' ? EMBER : shape === 'celestial' ? CYAN : GOLD;
    drawHalo(ctx, look, hr, haloCol, 1.15 + prog * 0.18, 0.94);
  }
  if (shape === 'god') drawGodAstrolabe(ctx, look, hr);
  if (hood) drawReaperHoodBack(ctx, look, hr);
  if (shape === 'samurai' || shape === 'shogun') drawSamuraiBackCrest(ctx, look, hr);

  // Anime mid/side back hair halo layer directly behind face contour.
  if (!hood) drawHeadBackHair(ctx, look, hr, hairCol, time);

  // Delicate anime ears peeking at cheekbones (hidden only under helmets/hoods or beast/elf overrides).
  const hasHumanEars = evo.traits.ears === 'none'
    && !hood
    && evo.traits.headgear !== 'helmet'
    && evo.traits.headgear !== 'holyHelm';
  const skin = animeSkinPalette(look.primary, look.secondary);
  if (hasHumanEars) {
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(s * hr * 0.86, hr * 0.24, hr * 0.14, hr * 0.24, s * 0.14, 0, TAU);
      ctx.fillStyle = skin.mid;
      ctx.fill();
      ctx.strokeStyle = lineColor(skin.shadow, look.secondary, 0.72);
      ctx.lineWidth = refinedLineWidth(R, 0.024);
      ctx.stroke();
    }
  }

  // Sculpted anime face with soft jaw shadow + porcelain lighting.
  const skinGrad = cachedRadialGradient(
    ctx, `anime-skin-${look.tier}`,
    -hr * 0.26, -hr * 0.34, hr * 0.08,
    0, hr * 0.08, hr * 1.15,
    [
      [0, skin.base],
      [0.62, skin.mid],
      [1, skin.shadow],
    ],
  );
  animeFacePath(ctx, hr);
  ctx.fillStyle = skinGrad;
  ctx.fill();

  // Subtle forehead hair-cast shadow for dimensional anime lighting.
  ctx.save();
  animeFacePath(ctx, hr);
  ctx.clip();
  ctx.fillStyle = withAlpha(skin.shadow, 0.44);
  ctx.beginPath();
  ctx.ellipse(0, -hr * 0.72, hr * 0.95, hr * 0.46, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  animeFacePath(ctx, hr);
  outline(ctx, look, 0.032, 0.84);

  // Detailed anime face (brows, multi-stop jewel eyes, nose speck, expression).
  drawAnimeFace(ctx, look, hr, skin, hairCol);

  // Multi-piece anime front hair bangs, parted locks, cheekbones sidelocks & glossy hair band.
  if (!hood && evo.traits.headgear !== 'helmet') {
    drawAnimeFrontHair(ctx, look, hr, evo.traits.hairStyle, hairCol);
  }

  // Ears / Horns / Crests.
  switch (evo.traits.ears) {
    case 'impHorns': drawImpHorns(ctx, look, hr); break;
    case 'catEars': drawCatEars(ctx, look, hr, hairCol); break;
    case 'elfEars': drawElfEars(ctx, look, hr, skin); break;
    case 'wolfEars': drawWolfEars(ctx, look, hr, hairCol); break;
    case 'demonHorns': drawDemonHorns(ctx, look, hr); break;
    case 'dragonHorns': drawDragonHorns(ctx, look, hr); break;
    case 'phoenixCrest': drawPhoenixCrest(ctx, look, hr); break;
    case 'godCrown': drawCrown(ctx, look, hr); break;
    case 'none': break;
  }

  // Headgear over brow/crown.
  switch (evo.traits.headgear) {
    case 'ribbon': drawHairRibbon(ctx, look, hr); break;
    case 'circlet': drawCirclet(ctx, look, hr); break;
    case 'tiara': drawTiara(ctx, look, hr); break;
    case 'visor': drawCyberVisor(ctx, look, hr); break;
    case 'oniMask': drawOniSideMask(ctx, look, hr); break;
    case 'helmet': drawKnightHelm(ctx, look, hr); break;
    case 'scarf': drawShinobiBand(ctx, look, hr); break;
    case 'samuraiHelm': drawSamuraiHelm(ctx, look, hr); break;
    case 'wizardHat': drawWizardHat(ctx, look, hr); break;
    case 'holyHelm': drawHolyHelm(ctx, look, hr); break;
    case 'reaperHood': drawHoodRim(ctx, look, hr); break;
    case 'crown': if (evo.traits.ears !== 'godCrown') drawCrown(ctx, look, hr); break;
    case 'halo':
    case 'none':
      break;
  }

  if (look.tier >= 18) {
    const k = 0.55 + 0.45 * Math.sin(time * 4.5 + look.tier);
    drawTwinkle(ctx, hr * 0.78, -hr * 0.86, hr * (0.14 + prog * 0.08) * k, look.gem, 0.85, time * 0.8);
  }
}

function drawAnimeFace(
  ctx: Ctx,
  look: Look,
  hr: number,
  skin: ReturnType<typeof animeSkinPalette>,
  hairCol: string,
): void {
  const { mood, lookX, lookY, attackK, blink, gem, primary, secondary, time, evo } = look;

  // Delicate blush ovals under anime eyes.
  const blushA = mood === 'happy' || mood === 'excited' ? 0.42 : 0.22;
  for (const s of [-1, 1] as const) {
    fillEllipse(ctx, s * hr * 0.46, hr * 0.34, hr * 0.16, hr * 0.085, withAlpha(skin.blush, blushA), s * 0.16);
  }

  // Ninja mask or reaper face shadow over lower face.
  const ninjaMask = evo.traits.headgear === 'scarf';
  const hoodShadow = evo.shape === 'reaper';
  if (hoodShadow) {
    fillEllipse(ctx, 0, hr * 0.08, hr * 0.68, hr * 0.56, withAlpha(VOID, 0.74));
  } else if (ninjaMask) {
    const mGrad = cachedLinearGradient(ctx, 'shinobi-mask', 0, hr * 0.16, 0, hr * 1.06, [
      [0, mixHex(secondary, primary, 0.22)],
      [1, darken(secondary, 0.4)],
    ]);
    ctx.beginPath();
    ctx.moveTo(-hr * 0.76, hr * 0.18);
    ctx.quadraticCurveTo(0, hr * 0.26, hr * 0.76, hr * 0.18);
    ctx.bezierCurveTo(hr * 0.66, hr * 0.72, hr * 0.28, hr * 1.02, 0, hr * 1.06);
    ctx.bezierCurveTo(-hr * 0.28, hr * 1.02, -hr * 0.66, hr * 0.72, -hr * 0.76, hr * 0.18);
    ctx.closePath();
    ctx.fillStyle = mGrad;
    ctx.fill();
    outline(ctx, look, 0.028, 0.85);
  }

  // Neural / demon markings on cheeks when applicable.
  if (evo.shape === 'cyber' || evo.shape === 'demon' || evo.shape === 'overlord') {
    ctx.save();
    ctx.strokeStyle = withAlpha(evo.shape === 'cyber' ? CYAN : primary, 0.72);
    ctx.lineWidth = Math.max(1, hr * 0.032);
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * hr * 0.58, hr * 0.36);
      ctx.lineTo(s * hr * 0.44, hr * 0.48);
      ctx.lineTo(s * hr * 0.52, hr * 0.56);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Large sparkling anime eyes.
  const eyeX = hr * 0.36;
  const eyeY = hr * 0.09;
  const eyeW = hr * 0.22;
  const eyeH = hr * 0.24 * blink;
  const lashCol = mixHex(INK, darken(hairCol, 0.68), 0.35);

  if (hoodShadow) {
    // Glowing phantom slits inside reaper cowl.
    for (const s of [-1, 1] as const) {
      const gx = s * eyeX + lookX * 0.55;
      const gy = eyeY + lookY * 0.45;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, gx, gy, hr * 0.24, gem, 0.68);
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.moveTo(gx - hr * 0.16, gy - hr * 0.03);
      ctx.quadraticCurveTo(gx, gy - hr * 0.09, gx + hr * 0.16, gy + s * 0.04);
      ctx.quadraticCurveTo(gx, gy + hr * 0.07, gx - hr * 0.16, gy - hr * 0.03);
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  for (const s of [-1, 1] as const) {
    const ex = s * eyeX + lookX * 0.42;
    const ey = eyeY + lookY * 0.32;

    if (blink < 0.24) {
      // Closed expressive blink curve.
      ctx.strokeStyle = lashCol;
      ctx.lineWidth = Math.max(1.5, hr * 0.068);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - eyeW * 0.9, ey);
      ctx.quadraticCurveTo(ex, ey + hr * 0.08, ex + eyeW * 0.9, ey);
      ctx.stroke();
      continue;
    }

    // Sclera almond cavity with gentle top shadow from upper eyelid.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey, eyeW, Math.max(hr * 0.05, eyeH), s * -0.06, 0, TAU);
    ctx.fillStyle = '#fbfdff';
    ctx.fill();
    ctx.clip();

    // Cool soft upper sclera shadow.
    ctx.fillStyle = withAlpha(mixHex(VIOLET, '#b7c7e8', 0.55), 0.28);
    ctx.fillRect(ex - eyeW, ey - eyeH, eyeW * 2, eyeH * 0.46);

    // Multi-stop jewel anime iris.
    const irx = eyeW * 0.72;
    const iry = eyeH * 0.88;
    const ix = ex + lookX * 0.45 - s * hr * 0.015;
    const iy = ey + lookY * 0.45 + hr * 0.01;
    const irisGrad = cachedLinearGradient(ctx, `iris-${look.tier}`, 0, -hr * 0.22, 0, hr * 0.22, [
      [0, darken(mixHex(secondary, primary, 0.35), 0.42)],
      [0.45, primary],
      [0.82, lighten(gem, 0.15)],
      [1, WHITE],
    ]);
    ctx.beginPath();
    ctx.ellipse(ix, iy, irx, iry, 0, 0, TAU);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Dark iris outer ring + deep pupil core.
    ctx.strokeStyle = withAlpha(lashCol, 0.78);
    ctx.lineWidth = Math.max(0.9, hr * 0.028);
    ctx.stroke();

    ctx.fillStyle = withAlpha(lashCol, 0.94);
    ctx.beginPath();
    ctx.ellipse(ix, iy - iry * 0.04, irx * 0.44, iry * 0.46, 0, 0, TAU);
    ctx.fill();

    // Lower iris crescent glow (classic luminous anime eyes).
    ctx.fillStyle = withAlpha(WHITE, 0.56);
    ctx.beginPath();
    ctx.ellipse(ix, iy + iry * 0.46, irx * 0.54, iry * 0.2, 0, 0, TAU);
    ctx.fill();

    // High-tier inner star glint inside the iris.
    if (look.tier >= 14) {
      drawTwinkle(ctx, ix, iy, hr * 0.075, gem, 0.78, time * 0.5);
    }

    // Dual crisp anime specular catchlights.
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.ellipse(ix - irx * 0.38, iy - iry * 0.44, hr * 0.056, hr * 0.068, -0.35, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + irx * 0.36, iy + iry * 0.22, hr * 0.032, 0, TAU);
    ctx.fill();

    ctx.restore();

    // Sweeping dark upper anime eyelash + winged outer corner + thin lower lash accent.
    ctx.strokeStyle = lashCol;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.8, hr * 0.085);
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 1.05, ey + eyeH * 0.05);
    ctx.quadraticCurveTo(ex, ey - eyeH * 1.18, ex + eyeW * 1.12, ey - eyeH * 0.08);
    ctx.stroke();

    // Upper eyelid fold crease + delicate lower lash line.
    ctx.strokeStyle = withAlpha(lashCol, 0.42);
    ctx.lineWidth = Math.max(0.8, hr * 0.025);
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.78, ey - eyeH * 1.12);
    ctx.quadraticCurveTo(ex, ey - eyeH * 1.48, ex + eyeW * 0.78, ey - eyeH * 1.12);
    ctx.stroke();

    ctx.strokeStyle = withAlpha(lashCol, 0.65);
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.55, ey + eyeH * 0.94);
    ctx.quadraticCurveTo(ex, ey + eyeH * 1.08, ex + eyeW * 0.62, ey + eyeH * 0.92);
    ctx.stroke();

    // Anime eyebrow (emotive tilt).
    const bY = ey - eyeH * 1.38 - (mood === 'surprised' ? hr * 0.1 : 0);
    const atkDrop = s * (attackK * hr * 0.085);
    ctx.strokeStyle = mixHex(lashCol, darken(hairCol, 0.4), 0.5);
    ctx.lineWidth = Math.max(1.1, hr * 0.044);
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.9, bY + (s === 1 ? -atkDrop : atkDrop * 0.5));
    ctx.quadraticCurveTo(ex, bY - hr * 0.06, ex + eyeW * 0.9, bY + (s === -1 ? -atkDrop : atkDrop * 0.5));
    ctx.stroke();
  }

  // Subtle anime nose speck/shadow.
  ctx.fillStyle = withAlpha(skin.shadow, 0.85);
  ctx.beginPath();
  ctx.ellipse(lookX * 0.25, hr * 0.36, hr * 0.028, hr * 0.045, 0.2, 0, TAU);
  ctx.fill();

  // Anime mouth (hidden if shinobi lower mask covers it).
  if (!ninjaMask) {
    const my = hr * 0.62;
    ctx.strokeStyle = withAlpha(INK, 0.78);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, hr * 0.042);
    if (mood === 'attack') {
      // Determined anime battle shout / grin.
      ctx.fillStyle = mixHex(BLOOD, '#6e1934', 0.45);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.17, my);
      ctx.quadraticCurveTo(0, my - hr * 0.05, hr * 0.17, my);
      ctx.quadraticCurveTo(0, my + hr * 0.19, -hr * 0.17, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (mood === 'surprised') {
      ctx.fillStyle = mixHex(BLOOD, '#7a2540', 0.4);
      ctx.beginPath();
      ctx.ellipse(0, my + hr * 0.04, hr * 0.085, hr * 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    } else if (mood === 'happy' || mood === 'excited') {
      ctx.beginPath();
      ctx.moveTo(-hr * 0.15, my - hr * 0.02);
      ctx.quadraticCurveTo(0, my + hr * 0.14, hr * 0.15, my - hr * 0.02);
      ctx.stroke();
    } else {
      // Confident sleek anime smirk / serene smile.
      ctx.beginPath();
      ctx.moveTo(-hr * 0.13, my + hr * 0.02);
      ctx.quadraticCurveTo(hr * 0.02, my + hr * 0.09, hr * 0.14, my - hr * 0.02);
      ctx.stroke();
    }
  }
}

/** Back hair mass behind the ears/temples framing the anime face. */
function drawHeadBackHair(ctx: Ctx, look: Look, hr: number, hairCol: string, time: number): void {
  const sway = Math.sin(time * 3.1 + look.tier) * hr * 0.08;
  const darkCol = darken(mixHex(hairCol, look.secondary, 0.42), 0.35);
  const g = cachedLinearGradient(ctx, `hback-${look.tier}`, 0, -hr * 1.1, 0, hr * 1.1, [
    [0, lighten(hairCol, 0.22)],
    [0.55, hairCol],
    [1, darkCol],
  ]);
  const style = look.evo.traits.hairStyle;

  ctx.save();
  ctx.beginPath();
  if (style === 'spiky' || style === 'wildMane') {
    const spikes = style === 'wildMane' ? 9 : 7;
    ctx.arc(0, -hr * 0.16, hr * 0.98, Math.PI * 0.88, Math.PI * 2.12);
    for (let i = spikes; i >= 0; i--) {
      const a = Math.PI * 0.86 + (i / spikes) * (Math.PI * 1.28);
      const rOuter = i % 2 === 0 ? hr * 1.32 : hr * 1.12;
      ctx.lineTo(Math.cos(a) * rOuter + sway * 0.4, Math.sin(a) * rOuter - hr * 0.18);
    }
    ctx.closePath();
  } else if (style === 'bob') {
    ctx.moveTo(-hr * 1.04, hr * 0.52);
    ctx.bezierCurveTo(-hr * 1.14, -hr * 0.72, -hr * 0.65, -hr * 1.18, 0, -hr * 1.16);
    ctx.bezierCurveTo(hr * 0.65, -hr * 1.18, hr * 1.14, -hr * 0.72, hr * 1.04, hr * 0.52);
    ctx.quadraticCurveTo(hr * 0.86, hr * 0.86, hr * 0.56, hr * 0.84);
    ctx.lineTo(-hr * 0.56, hr * 0.84);
    ctx.quadraticCurveTo(-hr * 0.86, hr * 0.86, -hr * 1.04, hr * 0.52);
    ctx.closePath();
  } else {
    // Sleek voluminous crown wrapping around the temples.
    ctx.moveTo(-hr * 1.02, hr * 0.34);
    ctx.bezierCurveTo(-hr * 1.1, -hr * 0.72, -hr * 0.58, -hr * 1.18, 0, -hr * 1.18);
    ctx.bezierCurveTo(hr * 0.58, -hr * 1.18, hr * 1.1, -hr * 0.72, hr * 1.02, hr * 0.34);
    ctx.quadraticCurveTo(0, hr * 0.6, -hr * 1.02, hr * 0.34);
    ctx.closePath();
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = lineColor(look.secondary, hairCol, 0.82);
  ctx.lineWidth = refinedLineWidth(look.R, 0.032);
  ctx.stroke();
  ctx.restore();
}

/** Layered anime bangs, framing sidelocks & signature curved anime hair sheen highlight. */
function drawAnimeFrontHair(
  ctx: Ctx,
  look: Look,
  hr: number,
  style: AnimeHairStyle,
  hairCol: string,
): void {
  const { time, secondary, primary, R } = look;
  const sway = Math.sin(time * 3.4 + look.tier) * hr * 0.07 + (look.moving ? -look.lookX * 0.25 : 0);
  const split = style === 'splitDual';
  const leftBase = split ? mixHex(VOID, secondary, 0.55) : hairCol;
  const rightBase = hairCol;

  const paintSide = (col: string, suffix: string): CanvasGradient => cachedLinearGradient(
    ctx, `hair-${look.tier}-${suffix}`,
    0, -hr * 1.24, 0, hr * 0.92,
    [
      [0, lighten(col, 0.34)],
      [0.45, col],
      [1, darken(mixHex(col, secondary, 0.45), 0.36)],
    ],
  );

  // Side framing locks sweeping down along the cheeks/jawline.
  for (const s of [-1, 1] as const) {
    const grad = paintSide(s < 0 ? leftBase : rightBase, s < 0 ? 'l' : 'r');
    const lockLen = style === 'longFlow' || style === 'celestialCrown' || style === 'divineCascade'
      ? hr * 1.38
      : style === 'twinDrill'
      ? hr * 1.28
      : hr * 0.98;
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.62, -hr * 0.86);
    ctx.bezierCurveTo(
      s * hr * 1.08, -hr * 0.48,
      s * (hr * 1.12) + sway * 0.6, hr * 0.32,
      s * (hr * 0.72) + sway * 0.9, lockLen,
    );
    ctx.bezierCurveTo(
      s * (hr * 0.84) + sway * 0.4, hr * 0.36,
      s * hr * 0.74, -hr * 0.14,
      s * hr * 0.54, -hr * 0.58,
    );
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = lineColor(secondary, primary, 0.82);
    ctx.lineWidth = refinedLineWidth(R, 0.028);
    ctx.stroke();

    // Extra spiraled drill lock on `twinDrill` sages/alchemists.
    if (style === 'twinDrill') {
      ctx.beginPath();
      ctx.moveTo(s * hr * 0.94, hr * 0.12);
      ctx.quadraticCurveTo(s * hr * 1.32, hr * 0.56, s * hr * 0.92 + sway, hr * 1.18);
      ctx.quadraticCurveTo(s * hr * 0.68, hr * 0.68, s * hr * 0.76, hr * 0.18);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.stroke();
    }
  }

  // Sweeping layered front bangs parted crisply over the eyes.
  const mainGrad = paintSide(hairCol, 'f');
  ctx.beginPath();
  ctx.moveTo(-hr * 0.84, -hr * 0.56);
  ctx.bezierCurveTo(-hr * 0.66, -hr * 1.24, hr * 0.66, -hr * 1.24, hr * 0.84, -hr * 0.56);
  if (style === 'swept') {
    // Dramatic diagonal side-swept anime fringe.
    ctx.quadraticCurveTo(hr * 0.52, -hr * 0.08, hr * 0.24, -hr * 0.22);
    ctx.quadraticCurveTo(hr * 0.02, -hr * 0.04, -hr * 0.16, -hr * 0.30);
    ctx.quadraticCurveTo(-hr * 0.48, hr * 0.06, -hr * 0.84, -hr * 0.56);
  } else if (style === 'spiky' || style === 'wildMane') {
    // Jagged shonen bangs pointing over brow & bridge of nose.
    ctx.quadraticCurveTo(hr * 0.62, -hr * 0.22, hr * 0.46, -hr * 0.08);
    ctx.quadraticCurveTo(hr * 0.34, -hr * 0.34, hr * 0.16, -hr * 0.02);
    ctx.quadraticCurveTo(0, -hr * 0.32, -hr * 0.18, -hr * 0.04);
    ctx.quadraticCurveTo(-hr * 0.38, -hr * 0.34, -hr * 0.54, -hr * 0.1);
    ctx.quadraticCurveTo(-hr * 0.72, -hr * 0.28, -hr * 0.84, -hr * 0.56);
  } else {
    // Feathered hero/heroine parted locks.
    ctx.quadraticCurveTo(hr * 0.64, -hr * 0.24, hr * 0.46, -hr * 0.12);
    ctx.quadraticCurveTo(hr * 0.28, -hr * 0.38, hr * 0.1, -hr * 0.04);
    ctx.quadraticCurveTo(0, -hr * 0.36, -hr * 0.1, -hr * 0.04);
    ctx.quadraticCurveTo(-hr * 0.28, -hr * 0.38, -hr * 0.46, -hr * 0.12);
    ctx.quadraticCurveTo(-hr * 0.64, -hr * 0.24, -hr * 0.84, -hr * 0.56);
  }
  ctx.closePath();
  ctx.fillStyle = mainGrad;
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, primary, 0.84);
  ctx.lineWidth = refinedLineWidth(R, 0.03);
  ctx.stroke();

  // Left-side dark split half overlay for dual-tone anime hair.
  if (split) {
    ctx.beginPath();
    ctx.moveTo(0, -hr * 1.15);
    ctx.bezierCurveTo(-hr * 0.6, -hr * 1.18, -hr * 0.82, -hr * 0.74, -hr * 0.84, -hr * 0.56);
    ctx.quadraticCurveTo(-hr * 0.54, -hr * 0.18, -hr * 0.24, -hr * 0.14);
    ctx.quadraticCurveTo(-hr * 0.08, -hr * 0.36, 0, -hr * 0.12);
    ctx.closePath();
    ctx.fillStyle = paintSide(leftBase, 'ls');
    ctx.fill();
  }

  // Cute signature anime ahoge / top hair sprout on energetic forms.
  if (style === 'spiky' || style === 'bob' || style === 'twintails' || style === 'ponytail') {
    ctx.beginPath();
    ctx.moveTo(0, -hr * 1.08);
    ctx.quadraticCurveTo(hr * 0.18 + sway * 0.6, -hr * 1.48, hr * 0.34 + sway, -hr * 1.32);
    ctx.quadraticCurveTo(hr * 0.14 + sway * 0.3, -hr * 1.24, -hr * 0.04, -hr * 1.06);
    ctx.fillStyle = lighten(hairCol, 0.3);
    ctx.fill();
    ctx.strokeStyle = lineColor(secondary, primary, 0.78);
    ctx.lineWidth = refinedLineWidth(R, 0.024);
    ctx.stroke();
  }

  // Signature anime glossy arc reflection band across bangs.
  drawSpecularArc(ctx, 0, -hr * 0.44, hr * 0.66, hr * 0.34, Math.PI * 1.18, Math.PI * 1.48, R * 0.024, 0.68, WHITE);
  drawSpecularArc(ctx, 0, -hr * 0.44, hr * 0.66, hr * 0.34, Math.PI * 1.56, Math.PI * 1.82, R * 0.024, 0.62, WHITE);
}

// ── Behind-head headgear / halos ────────────────────────────────────────────
function drawHalo(ctx: Ctx, look: Look, hr: number, col: string, scale = 1.14, alpha = 0.9): void {
  const { time, R } = look;
  const rad = hr * scale;
  ctx.save();
  ctx.translate(0, -hr * 0.45);
  ctx.rotate(time * 0.4);
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, 0, rad * 1.45, col, 0.3 * alpha);
  ctx.strokeStyle = withAlpha(WHITE, 0.9 * alpha);
  ctx.lineWidth = Math.max(1.8, R * 0.046);
  ctx.beginPath();
  ctx.arc(0, 0, rad, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(col, 0.72 * alpha);
  ctx.lineWidth = Math.max(1.1, R * 0.026);
  ctx.beginPath();
  ctx.arc(0, 0, rad * 0.8, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    ctx.fillStyle = withAlpha(col, 0.9);
    ctx.beginPath();
    diamondPath(ctx, Math.cos(a) * rad, Math.sin(a) * rad, R * 0.06, R * 0.11);
    ctx.fill();
  }
  ctx.restore();
}

function drawGodAstrolabe(ctx: Ctx, look: Look, hr: number): void {
  const { time, R } = look;
  const rad = hr * 1.44;
  ctx.save();
  ctx.translate(0, -hr * 0.25);
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, 0, rad * 1.65, MAGENTA, 0.38);
  ctx.rotate(time * 0.52);
  ctx.strokeStyle = withAlpha(CYAN, 0.86);
  ctx.lineWidth = Math.max(1.8, R * 0.048);
  ctx.beginPath();
  ctx.arc(0, 0, rad, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(MAGENTA, 0.8);
  ctx.lineWidth = Math.max(1.3, R * 0.032);
  ctx.beginPath();
  ctx.arc(0, 0, rad * 0.78, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    const tx = Math.cos(a) * rad;
    const ty = Math.sin(a) * rad;
    drawTwinkle(ctx, tx, ty, hr * (i % 2 === 0 ? 0.18 : 0.11), i % 2 === 0 ? CYAN : WHITE, 0.92, a);
  }
  ctx.restore();
}

function drawReaperHoodBack(ctx: Ctx, look: Look, hr: number): void {
  ctx.save();
  const back = cachedLinearGradient(ctx, `hood-back-${look.tier}`, 0, -hr * 1.5, 0, hr * 0.8, [
    [0, mixHex(look.secondary, look.primary, 0.38)],
    [0.55, look.secondary],
    [1, darken(look.secondary, 0.5)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 1.18, hr * 0.58);
  ctx.quadraticCurveTo(-hr * 1.28, -hr * 0.58, -hr * 0.56, -hr * 1.1);
  ctx.quadraticCurveTo(0, -hr * 1.62, hr * 0.2, -hr * 1.44);
  ctx.quadraticCurveTo(hr * 0.52, -hr * 1.16, hr * 0.82, -hr * 1.0);
  ctx.quadraticCurveTo(hr * 1.28, -hr * 0.54, hr * 1.18, hr * 0.58);
  ctx.closePath();
  ctx.fillStyle = back;
  ctx.fill();
  ctx.strokeStyle = withAlpha(look.primary, 0.65);
  ctx.lineWidth = refinedLineWidth(look.R, 0.032);
  ctx.stroke();
  ctx.restore();
}

function drawSamuraiBackCrest(ctx: Ctx, look: Look, hr: number): void {
  ctx.fillStyle = darken(look.secondary, 0.28);
  ctx.beginPath();
  ctx.moveTo(-hr * 1.08, hr * 0.24);
  ctx.lineTo(-hr * 1.32, hr * 0.66);
  ctx.lineTo(hr * 1.32, hr * 0.66);
  ctx.lineTo(hr * 1.08, hr * 0.24);
  ctx.closePath();
  ctx.fill();
  outline(ctx, look, 0.028, 0.84);
}

// ── Ears / Horns / Crests ────────────────────────────────────────────────────
function drawImpHorns(ctx: Ctx, look: Look, hr: number): void {
  const grad = cachedLinearGradient(ctx, 'imp-horn', 0, -hr * 1.5, 0, -hr * 0.65, [
    [0, WHITE],
    [0.38, look.gem],
    [1, mixHex(look.secondary, MAGENTA, 0.55)],
  ]);
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.42, -hr * 0.82);
    ctx.quadraticCurveTo(s * hr * 0.88, -hr * 1.32, s * hr * 0.64, -hr * 1.52);
    ctx.quadraticCurveTo(s * hr * 0.56, -hr * 1.14, s * hr * 0.22, -hr * 0.94);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    outline(ctx, look, 0.026, 0.86);
  }
}

function drawCatEars(ctx: Ctx, look: Look, hr: number, hairCol: string): void {
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.36, -hr * 0.88);
    ctx.quadraticCurveTo(s * hr * 0.78, -hr * 1.58, s * hr * 0.96, -hr * 1.48);
    ctx.quadraticCurveTo(s * hr * 0.96, -hr * 1.04, s * hr * 0.78, -hr * 0.58);
    ctx.closePath();
    ctx.fillStyle = hairCol;
    ctx.fill();
    outline(ctx, look, 0.028, 0.86);

    ctx.beginPath();
    ctx.moveTo(s * hr * 0.48, -hr * 0.88);
    ctx.lineTo(s * hr * 0.86, -hr * 1.34);
    ctx.lineTo(s * hr * 0.76, -hr * 0.74);
    ctx.closePath();
    ctx.fillStyle = mixHex('#ff94b8', look.primary, 0.25);
    ctx.fill();
  }
}

function drawWolfEars(ctx: Ctx, look: Look, hr: number, hairCol: string): void {
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.32, -hr * 0.92);
    ctx.lineTo(s * hr * 0.88, -hr * 1.66);
    ctx.lineTo(s * hr * 0.86, -hr * 0.56);
    ctx.closePath();
    ctx.fillStyle = hairCol;
    ctx.fill();
    outline(ctx, look, 0.028, 0.86);

    ctx.beginPath();
    ctx.moveTo(s * hr * 0.44, -hr * 0.9);
    ctx.lineTo(s * hr * 0.82, -hr * 1.44);
    ctx.lineTo(s * hr * 0.78, -hr * 0.72);
    ctx.closePath();
    ctx.fillStyle = mixHex(look.gem, '#ffb2c8', 0.4);
    ctx.fill();
  }
}

function drawElfEars(ctx: Ctx, look: Look, hr: number, skin: ReturnType<typeof animeSkinPalette>): void {
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.78, hr * 0.06);
    ctx.quadraticCurveTo(s * hr * 1.42, -hr * 0.14, s * hr * 1.48, -hr * 0.26);
    ctx.quadraticCurveTo(s * hr * 1.18, hr * 0.28, s * hr * 0.78, hr * 0.32);
    ctx.closePath();
    ctx.fillStyle = skin.mid;
    ctx.fill();
    outline(ctx, look, 0.024, 0.82);

    // Tiny emerald/gold ear cuff.
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(s * hr * 1.16, hr * 0.06, hr * 0.06, 0, TAU);
    ctx.fill();
  }
}

function drawDemonHorns(ctx: Ctx, look: Look, hr: number): void {
  const g = cachedLinearGradient(ctx, 'demon-horn', 0, -hr * 1.85, 0, -hr * 0.65, [
    [0, look.gem],
    [0.42, look.primary],
    [1, darken(look.secondary, 0.5)],
  ]);
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.46, -hr * 0.78);
    ctx.bezierCurveTo(s * hr * 1.24, -hr * 1.14, s * hr * 1.38, -hr * 1.72, s * hr * 0.96, -hr * 1.86);
    ctx.bezierCurveTo(s * hr * 1.06, -hr * 1.5, s * hr * 0.84, -hr * 1.12, s * hr * 0.26, -hr * 0.94);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.03, 0.88);
  }
}

function drawDragonHorns(ctx: Ctx, look: Look, hr: number): void {
  const hGrad = cachedLinearGradient(ctx, 'drag-horn', 0, -hr * 1.85, 0, -hr * 0.75, [
    [0, look.gem],
    [0.48, GOLD],
    [1, darken(look.secondary, 0.4)],
  ]);
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.42, -hr * 0.86);
    ctx.quadraticCurveTo(s * hr * 1.04, -hr * 1.38, s * hr * 1.12, -hr * 1.82);
    ctx.lineTo(s * hr * 0.78, -hr * 1.54);
    ctx.lineTo(s * hr * 0.82, -hr * 1.76);
    ctx.quadraticCurveTo(s * hr * 0.62, -hr * 1.3, s * hr * 0.24, -hr * 0.96);
    ctx.closePath();
    ctx.fillStyle = hGrad;
    ctx.fill();
    outline(ctx, look, 0.028, 0.86);
  }
}

function drawPhoenixCrest(ctx: Ctx, look: Look, hr: number): void {
  const sway = Math.sin(look.time * 5.2 + look.tier) * hr * 0.08;
  for (let i = 0; i < PHOENIX_CREST.length; i++) {
    const f = PHOENIX_CREST[i]!;
    const fl = sway + Math.sin(look.time * 6 + f.phase) * hr * 0.05;
    const g = cachedLinearGradient(ctx, `ph-crest-${i}`, 0, -hr * 1.9, 0, -hr * 0.8, [
      [0, WHITE],
      [0.35, GOLD],
      [1, BLOOD],
    ]);
    ctx.beginPath();
    ctx.moveTo(f.x * hr - hr * f.w * 0.4, -hr * 0.88);
    ctx.quadraticCurveTo(f.x * hr + f.bend * hr + fl, -hr * (0.95 + f.len * 0.55), f.x * hr + f.bend * 1.3 * hr + fl * 1.4, -hr * (0.9 + f.len));
    ctx.quadraticCurveTo(f.x * hr + hr * f.w * 0.45, -hr * (0.9 + f.len * 0.35), f.x * hr + hr * f.w * 0.35, -hr * 0.88);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.022, 0.78);
  }
}

function drawCrown(ctx: Ctx, look: Look, hr: number): void {
  const g = cachedLinearGradient(ctx, 'god-crown', 0, -hr * 1.75, 0, -hr * 0.78, [
    [0, WHITE],
    [0.35, GOLD],
    [0.72, look.primary],
    [1, darken(look.secondary, 0.35)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.64, -hr * 0.82);
  ctx.lineTo(-hr * 0.88, -hr * 1.42);
  ctx.lineTo(-hr * 0.38, -hr * 1.08);
  ctx.lineTo(0, -hr * 1.66);
  ctx.lineTo(hr * 0.38, -hr * 1.08);
  ctx.lineTo(hr * 0.88, -hr * 1.42);
  ctx.lineTo(hr * 0.64, -hr * 0.82);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.03, 0.88);

  for (let i = 0; i < CROWN_TIPS.length; i++) {
    const t = CROWN_TIPS[i]!;
    fillEllipse(ctx, t[0] * hr, t[1] * hr + hr * 0.14, hr * 0.068, hr * 0.068, i % 2 === 0 ? CYAN : MAGENTA);
  }
}

// ── Headgear ──────────────────────────────────────────────────────────────────
function drawHairRibbon(ctx: Ctx, look: Look, hr: number): void {
  const sway = Math.sin(look.time * 4.4) * hr * 0.06;
  const col = mixHex(look.primary, MAGENTA, 0.32);
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(0, -hr * 1.02);
    ctx.quadraticCurveTo(s * hr * 0.56, -hr * 1.38 + sway, s * hr * 0.62, -hr * 0.96);
    ctx.quadraticCurveTo(s * hr * 0.3, -hr * 0.88, 0, -hr * 1.02);
    ctx.fillStyle = col;
    ctx.fill();
    outline(ctx, look, 0.024, 0.85);
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(0, -hr * 1.02, hr * 0.11, 0, TAU);
  ctx.fill();
}

function drawCirclet(ctx: Ctx, look: Look, hr: number): void {
  ctx.strokeStyle = lighten(GOLD, 0.25);
  ctx.lineWidth = Math.max(2, hr * 0.09);
  ctx.beginPath();
  ctx.arc(0, -hr * 0.2, hr * 0.9, -Math.PI * 0.8, -Math.PI * 0.2);
  ctx.stroke();
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.94, hr * 0.11, hr * 0.16);
  ctx.fill();
  outline(ctx, look, 0.022, 0.85);
}

function drawTiara(ctx: Ctx, look: Look, hr: number): void {
  ctx.beginPath();
  ctx.moveTo(-hr * 0.52, -hr * 0.88);
  ctx.lineTo(-hr * 0.32, -hr * 1.24);
  ctx.lineTo(-hr * 0.12, -hr * 1.02);
  ctx.lineTo(0, -hr * 1.38);
  ctx.lineTo(hr * 0.12, -hr * 1.02);
  ctx.lineTo(hr * 0.32, -hr * 1.24);
  ctx.lineTo(hr * 0.52, -hr * 0.88);
  ctx.closePath();
  ctx.fillStyle = lighten(look.gem, 0.2);
  ctx.fill();
  outline(ctx, look, 0.024, 0.85);
}

function drawCyberVisor(ctx: Ctx, look: Look, hr: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hr * 0.74, -hr * 0.12, hr * 1.48, hr * 0.38, hr * 0.14);
  ctx.fillStyle = withAlpha(look.primary, 0.36);
  ctx.fill();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = Math.max(1.4, hr * 0.045);
  ctx.stroke();
  // Diagonal specular glint across visor glass.
  ctx.strokeStyle = withAlpha(WHITE, 0.72);
  ctx.lineWidth = Math.max(1.2, hr * 0.04);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.52, -hr * 0.04);
  ctx.lineTo(-hr * 0.22, hr * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawOniSideMask(ctx: Ctx, look: Look, hr: number): void {
  ctx.save();
  ctx.translate(hr * 0.56, -hr * 0.82);
  ctx.rotate(0.42);
  ctx.beginPath();
  ctx.ellipse(0, 0, hr * 0.36, hr * 0.28, 0, 0, TAU);
  ctx.fillStyle = WHITE;
  ctx.fill();
  outline(ctx, look, 0.024, 0.85);
  // Scarlet anime markings & slits.
  ctx.fillStyle = BLOOD;
  ctx.beginPath();
  ctx.moveTo(-hr * 0.2, -hr * 0.04);
  ctx.lineTo(-hr * 0.06, -hr * 0.09);
  ctx.lineTo(-hr * 0.08, hr * 0.03);
  ctx.closePath();
  ctx.moveTo(hr * 0.2, -hr * 0.04);
  ctx.lineTo(hr * 0.06, -hr * 0.09);
  ctx.lineTo(hr * 0.08, hr * 0.03);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawShinobiBand(ctx: Ctx, look: Look, hr: number): void {
  ctx.beginPath();
  ctx.roundRect(-hr * 0.86, -hr * 0.56, hr * 1.72, hr * 0.26, hr * 0.08);
  ctx.fillStyle = look.secondary;
  ctx.fill();
  outline(ctx, look, 0.024, 0.86);
  // Forehead metal plate.
  ctx.beginPath();
  ctx.roundRect(-hr * 0.42, -hr * 0.53, hr * 0.84, hr * 0.2, hr * 0.04);
  ctx.fillStyle = ICE;
  ctx.fill();
  outline(ctx, look, 0.02, 0.82);
}

function drawKnightHelm(ctx: Ctx, look: Look, hr: number): void {
  const g = cachedLinearGradient(ctx, 'helm-grad', -hr, -hr, hr, hr * 0.3, [
    [0, WHITE],
    [0.35, lighten(look.primary, 0.3)],
    [1, darken(look.secondary, 0.3)],
  ]);
  ctx.beginPath();
  ctx.arc(0, -hr * 0.14, hr * 0.96, Math.PI * 1.04, Math.PI * 1.96);
  ctx.lineTo(hr * 0.72, -hr * 0.42);
  ctx.lineTo(0, -hr * 0.28);
  ctx.lineTo(-hr * 0.72, -hr * 0.42);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.03, 0.86);
}

function drawSamuraiHelm(ctx: Ctx, look: Look, hr: number): void {
  // Crescent maedate ornament over samurai topknot.
  const goldGrad = cachedLinearGradient(ctx, 'kabuto-crest', 0, -hr * 1.66, 0, -hr * 0.65, [
    [0, WHITE],
    [0.45, GOLD],
    [1, EMBER],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, -hr * 0.78);
  ctx.quadraticCurveTo(-hr * 0.82, -hr * 1.02, -hr * 1.02, -hr * 1.56);
  ctx.quadraticCurveTo(-hr * 0.54, -hr * 1.08, 0, -hr * 0.98);
  ctx.quadraticCurveTo(hr * 0.54, -hr * 1.08, hr * 1.02, -hr * 1.56);
  ctx.quadraticCurveTo(hr * 0.82, -hr * 1.02, 0, -hr * 0.78);
  ctx.closePath();
  ctx.fillStyle = goldGrad;
  ctx.fill();
  outline(ctx, look, 0.026, 0.86);
}

function drawWizardHat(ctx: Ctx, look: Look, hr: number): void {
  const sway = Math.sin(look.time * 2.8) * hr * 0.07;
  const g = cachedLinearGradient(ctx, `wiz-hat-${look.tier}`, -hr, -hr * 1.85, hr, -hr * 0.4, [
    [0, lighten(look.primary, 0.28)],
    [0.55, look.secondary],
    [1, darken(look.secondary, 0.45)],
  ]);
  // Brim.
  ctx.beginPath();
  ctx.ellipse(0, -hr * 0.66, hr * 1.38, hr * 0.34, -0.06, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.03, 0.88);
  // Pointed cone.
  ctx.beginPath();
  ctx.moveTo(-hr * 0.72, -hr * 0.72);
  ctx.quadraticCurveTo(-hr * 0.14, -hr * 1.68, hr * 0.48 + sway, -hr * 1.88);
  ctx.quadraticCurveTo(hr * 0.64, -hr * 1.24, hr * 0.72, -hr * 0.72);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.03, 0.88);
  // Band + gem.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(2, hr * 0.11);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.68, -hr * 0.76);
  ctx.quadraticCurveTo(0, -hr * 0.66, hr * 0.68, -hr * 0.76);
  ctx.stroke();
}

function drawHolyHelm(ctx: Ctx, look: Look, hr: number): void {
  const g = cachedLinearGradient(ctx, 'holy-helm', 0, -hr * 1.4, 0, -hr * 0.3, [
    [0, WHITE],
    [0.4, GOLD],
    [1, EMBER],
  ]);
  for (const s of [-1, 1] as const) {
    // Winged temple guards.
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.82, -hr * 0.18);
    ctx.quadraticCurveTo(s * hr * 1.36, -hr * 0.66, s * hr * 1.28, -hr * 1.16);
    ctx.quadraticCurveTo(s * hr * 0.98, -hr * 0.72, s * hr * 0.74, -hr * 0.56);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.024, 0.86);
  }
  drawTiara(ctx, look, hr);
}

function drawHoodRim(ctx: Ctx, look: Look, hr: number): void {
  ctx.strokeStyle = withAlpha(look.primary, 0.85);
  ctx.lineWidth = Math.max(2, hr * 0.075);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.94, hr * 0.36);
  ctx.quadraticCurveTo(-hr * 0.98, -hr * 0.76, 0, -hr * 1.08);
  ctx.quadraticCurveTo(hr * 0.98, -hr * 0.76, hr * 0.94, hr * 0.36);
  ctx.stroke();
}

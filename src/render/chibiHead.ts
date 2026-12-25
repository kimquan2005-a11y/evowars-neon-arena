import { BLOOD, CYAN, EMBER, GOLD, ICE, INK, MAGENTA, VIOLET, VOID, WHITE, darken, lighten, mixHex, withAlpha } from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, roundRect,
} from './RenderUtils';
import {
  circlePath, diamondPath, drawSpecularArc, drawTwinkle, fillEllipse,
  lineColor, refinedLineWidth, strokeRefined, type Look,
} from './chibiShared';

type Ctx = CanvasRenderingContext2D;

const PINK = mixHex(MAGENTA, EMBER, 0.35);
const CYANISH = mixHex(CYAN, WHITE, 0.18);

interface CrestFeather { x: number; len: number; bend: number; w: number; phase: number }
const PHOENIX_CREST: readonly CrestFeather[] = [
  { x: 0, len: 1.18, bend: 0.3, w: 0.24, phase: 0 },
  { x: -0.36, len: 0.82, bend: -0.22, w: 0.2, phase: 1.4 },
  { x: 0.36, len: 0.84, bend: 0.24, w: 0.2, phase: 2.6 },
];
const CROWN_TIPS: readonly (readonly [number, number])[] = [
  [-0.92, -1.36], [-0.28, -1.58], [0.28, -1.58], [0.92, -1.36],
];

function outline(ctx: Ctx, look: Look, width = 0.038, alpha = 0.88): void {
  strokeRefined(ctx, look.secondary, look.primary, look.R, width, alpha);
}

/** Head centre -> local drawing space. Head radius = look.hr. */
export function drawHead(ctx: Ctx, look: Look, hr: number): void {
  const { evo, time, R } = look;
  const shape = evo.shape;
  const hood = shape === 'reaper';

  // Behind-head celestial rings / halos / hood back / helmet plume.
  if (shape === 'holyKnight') drawHalo(ctx, look, hr, GOLD, 1.12, 0.92);
  if (shape === 'phoenix') drawHalo(ctx, look, hr, EMBER, 1.16, 0.95);
  if (shape === 'god') drawGodAstrolabe(ctx, look, hr);
  if (hood) {
    ctx.save();
    const back = cachedLinearGradient(ctx, 'hood-back', 0, -hr * 1.48, 0, hr * 0.72, [
      [0, mixHex(look.secondary, look.primary, 0.36)],
      [0.58, look.secondary],
      [1, darken(look.secondary, 0.48)],
    ]);
    ctx.beginPath();
    ctx.moveTo(-hr * 1.16, hr * 0.54);
    ctx.quadraticCurveTo(-hr * 1.26, -hr * 0.56, -hr * 0.56, -hr * 1.06);
    ctx.quadraticCurveTo(-hr * 0.16, -hr * 1.48, hr * 0.16, -hr * 1.36);
    ctx.quadraticCurveTo(hr * 0.44, -hr * 1.12, hr * 0.78, -hr * 1.0);
    ctx.quadraticCurveTo(hr * 1.26, -hr * 0.52, hr * 1.16, hr * 0.54);
    ctx.closePath();
    ctx.fillStyle = back;
    ctx.fill();
    ctx.strokeStyle = withAlpha(look.primary, 0.55);
    ctx.lineWidth = refinedLineWidth(R, 0.032);
    ctx.stroke();
    ctx.restore();
  }
  if (shape === 'knight') drawPlume(ctx, look, hr);
  if (shape === 'samurai') drawSamuraiBack(ctx, look, hr);

  // Sculpted volumetric head base (slightly soft wide chibi cheeks).
  const rx = hr * 1.0;
  const ry = hr * 0.92;
  const headGrad = cachedRadialGradient(ctx, `head-${shape}`, -hr * 0.32, -hr * 0.4, hr * 0.06, 0, 0, hr * 1.18, [
    [0, lighten(look.primary, 0.48)],
    [0.45, lighten(look.primary, 0.08)],
    [0.78, look.primary],
    [1, darken(mixHex(look.primary, look.secondary, 0.48), 0.24)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.fillStyle = headGrad;
  ctx.fill();
  outline(ctx, look, 0.036, 0.88);

  // Soft painterly top-left specular sheen & bottom-right bounce rim.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  fillEllipse(ctx, -hr * 0.26, -hr * 0.52, hr * 0.42, hr * 0.14, withAlpha(WHITE, 0.24), -0.34);
  ctx.restore();
  drawSpecularArc(ctx, 0, 0, rx * 0.94, ry * 0.86, 0.16 * Math.PI, 0.56 * Math.PI, R * 0.025, 0.32, look.trail);

  // Expressive anime/fantasy face.
  drawFace(ctx, look, hr);

  // Ears / horns / crest.
  switch (evo.traits.ears) {
    case 'impHorns': drawImpHorns(ctx, look, hr); break;
    case 'catEars': drawCatEars(ctx, look, hr); break;
    case 'bunnyEars': drawBunnyEars(ctx, look, hr); break;
    case 'dragonHorns': drawDragonHorns(ctx, look, hr); break;
    case 'phoenixCrest': drawPhoenixCrest(ctx, look, hr); break;
    case 'godCrown': drawCrown(ctx, look, hr); break;
    case 'none': break;
  }

  // Headgear resting over ears/brow.
  switch (evo.traits.headgear) {
    case 'helmet': drawKnightHelm(ctx, look, hr); break;
    case 'scarf': drawAssassinScarf(ctx, look, hr); break;
    case 'samuraiHelm': drawSamuraiHelm(ctx, look, hr); break;
    case 'wizardHat': drawWizardHat(ctx, look, hr); break;
    case 'holyHelm': drawHolyHelm(ctx, look, hr); break;
    case 'reaperHood': drawHoodRim(ctx, look, hr); break;
    case 'crown': break;
    case 'halo': break;
    case 'none': break;
  }

  // Orbiting galaxy starlight around Tier 12 Neon God's head.
  if (shape === 'god') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const a = time * (0.95 + i * 0.2) + (i * TAU) / 4;
      const sx = Math.cos(a) * hr * 1.34;
      const sy = -hr * 0.42 + Math.sin(a) * hr * 0.96;
      drawTwinkle(ctx, sx, sy, R * (0.12 + (i % 2) * 0.03), i % 2 ? CYANISH : GOLD, 0.9, a);
    }
    ctx.restore();
  }
}

/** Radiant celestial astrolabe ring floating behind Neon God's head. */
function drawGodAstrolabe(ctx: Ctx, look: Look, hr: number): void {
  const { time, R } = look;
  ctx.save();
  ctx.translate(0, -hr * 0.22);
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.72 + Math.sin(time * 2.8) * 0.16;
  drawGlow(ctx, 0, 0, hr * 1.85, MAGENTA, 0.24 * pulse);
  drawGlow(ctx, 0, 0, hr * 1.35, CYAN, 0.26 * pulse);
  ctx.rotate(time * 0.3);
  ctx.strokeStyle = withAlpha(CYANISH, 0.65);
  ctx.lineWidth = Math.max(1.2, R * 0.028);
  ctx.setLineDash([hr * 0.32, hr * 0.18]);
  ctx.beginPath();
  ctx.arc(0, 0, hr * 1.48, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // Cardinal sun rays.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const inner = hr * 1.24;
    const outer = hr * (i % 2 === 0 ? 1.82 : 1.56);
    ctx.strokeStyle = withAlpha(i % 2 === 0 ? GOLD : MAGENTA, 0.68);
    ctx.lineWidth = Math.max(1.1, R * 0.026);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHalo(ctx: Ctx, look: Look, hr: number, color: string, scale: number, alpha: number): void {
  const { time, R } = look;
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cy = -hr * 1.18;
  const rx = hr * 0.86 * scale;
  const ry = hr * 0.22 * scale;
  const tilt = Math.sin(time * 1.4) * 0.05;
  ctx.translate(0, cy);
  ctx.rotate(tilt);
  drawGlow(ctx, 0, 0, rx * 1.45, color, (0.28 + pulse * 0.12) * alpha);
  ctx.strokeStyle = withAlpha(color, (0.68 + pulse * 0.2) * alpha);
  ctx.lineWidth = Math.max(2.0, R * 0.056);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.08, ry * 1.08, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(WHITE, 0.92 * alpha);
  ctx.lineWidth = Math.max(1.1, R * 0.028);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.stroke();
  drawTwinkle(ctx, -rx * 0.72, -ry * 0.2, R * 0.14, WHITE, 0.85 * alpha, time);
  drawTwinkle(ctx, rx * 0.78, ry * 0.25, R * 0.12, GOLD, 0.85 * alpha, -time);
  ctx.restore();
}

function drawImpHorns(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  for (const s of [-1, 1] as const) {
    const g = cachedLinearGradient(ctx, `imp-horn-${s}`, s * hr * 0.42, -hr * 0.7, s * hr * 0.88, -hr * 1.36, [
      [0, mixHex(look.secondary, VIOLET, 0.36)],
      [0.58, mixHex(look.primary, VIOLET, 0.32)],
      [1, lighten(look.gem, 0.28)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.36, -hr * 0.76);
    ctx.quadraticCurveTo(s * hr * 0.56, -hr * 1.1, s * hr * 0.9, -hr * 1.04);
    ctx.quadraticCurveTo(s * hr * 0.86, -hr * 1.38, s * hr * 0.66, -hr * 1.4);
    ctx.quadraticCurveTo(s * hr * 0.7, -hr * 1.02, s * hr * 0.7, -hr * 0.62);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.032, 0.88);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, s * hr * 0.66, -hr * 1.4, R * 0.2, look.gem, 0.62);
    ctx.restore();
  }
}

function drawCatEars(ctx: Ctx, look: Look, hr: number): void {
  const { time } = look;
  for (const s of [-1, 1] as const) {
    const twitch = Math.sin(time * 2.6 + s * 1.3) * 0.05;
    ctx.save();
    ctx.translate(s * hr * 0.56, -hr * 0.72);
    ctx.rotate(s * twitch);
    ctx.translate(-s * hr * 0.56, hr * 0.72);
    const g = cachedLinearGradient(ctx, `cat-ear-${s}`, s * hr * 0.38, -hr * 0.7, s * hr * 0.82, -hr * 1.44, [
      [0, look.primary],
      [0.58, mixHex(look.primary, EMBER, 0.25)],
      [1, lighten(look.primary, 0.32)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.24, -hr * 0.76);
    ctx.quadraticCurveTo(s * hr * 0.42, -hr * 1.26, s * hr * 0.74, -hr * 1.46);
    ctx.quadraticCurveTo(s * hr * 1.02, -hr * 1.04, s * hr * 0.92, -hr * 0.5);
    ctx.quadraticCurveTo(s * hr * 0.6, -hr * 0.7, s * hr * 0.24, -hr * 0.76);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.032, 0.86);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.42, -hr * 0.8);
    ctx.quadraticCurveTo(s * hr * 0.56, -hr * 1.1, s * hr * 0.71, -hr * 1.24);
    ctx.quadraticCurveTo(s * hr * 0.85, -hr * 0.98, s * hr * 0.82, -hr * 0.68);
    ctx.closePath();
    ctx.fillStyle = cachedLinearGradient(ctx, `cat-inner-${s}`, 0, -hr * 1.2, 0, -hr * 0.68, [
      [0, lighten(PINK, 0.25)], [1, mixHex(PINK, look.secondary, 0.25)],
    ]);
    ctx.fill();
    ctx.restore();
  }
}

function drawBunnyEars(ctx: Ctx, look: Look, hr: number): void {
  const { time } = look;
  for (const s of [-1, 1] as const) {
    const bend = Math.sin(time * 2.4 + (s > 0 ? 0 : 1.2)) * hr * 0.14;
    const sway = Math.sin(time * 2.0 + s) * 0.07;
    ctx.save();
    ctx.translate(s * hr * 0.36, -hr * 0.74);
    ctx.rotate(s * (0.14 + sway));
    const g = cachedLinearGradient(ctx, 'bunny-ear', 0, 0, 0, -hr * 1.54, [
      [0, look.primary],
      [0.62, mixHex(look.primary, WHITE, 0.28)],
      [1, lighten(look.primary, 0.44)],
    ]);
    ctx.beginPath();
    ctx.moveTo(-hr * 0.2, 0);
    ctx.bezierCurveTo(-hr * 0.3, -hr * 0.62, -hr * 0.12 + bend * 0.5, -hr * 1.28, s * hr * 0.08 + bend, -hr * 1.52);
    ctx.bezierCurveTo(hr * 0.22 + bend, -hr * 1.26, hr * 0.3, -hr * 0.58, hr * 0.2, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.032, 0.84);
    ctx.beginPath();
    ctx.moveTo(-hr * 0.09, -hr * 0.12);
    ctx.bezierCurveTo(-hr * 0.15, -hr * 0.58, -hr * 0.04 + bend * 0.5, -hr * 1.06, s * hr * 0.06 + bend * 0.8, -hr * 1.3);
    ctx.bezierCurveTo(hr * 0.14 + bend * 0.8, -hr * 1.04, hr * 0.17, -hr * 0.54, hr * 0.09, -hr * 0.12);
    ctx.closePath();
    ctx.fillStyle = withAlpha(lighten(PINK, 0.16), 0.86);
    ctx.fill();
    ctx.restore();
  }
}

function drawDragonHorns(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  for (const s of [-1, 1] as const) {
    const g = cachedLinearGradient(ctx, `dragon-horn-${s}`, s * hr * 0.36, -hr * 0.7, s * hr * 1.1, -hr * 1.44, [
      [0, look.primary],
      [0.45, mixHex(look.primary, GOLD, 0.45)],
      [1, lighten(look.gem, 0.22)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.34, -hr * 0.76);
    ctx.quadraticCurveTo(s * hr * 0.88, -hr * 1.0, s * hr * 1.18, -hr * 1.48);
    ctx.quadraticCurveTo(s * hr * 0.94, -hr * 1.2, s * hr * 0.86, -hr * 0.98);
    ctx.quadraticCurveTo(s * hr * 0.74, -hr * 0.78, s * hr * 0.6, -hr * 0.6);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    strokeRefined(ctx, look.secondary, GOLD, R, 0.028, 0.8);
    ctx.strokeStyle = withAlpha(WHITE, 0.78);
    ctx.lineWidth = Math.max(0.9, R * 0.022);
    ctx.stroke();
  }
  for (const s of [-1, 1] as const) {
    const flap = Math.sin(look.time * 5 + s) * 0.06;
    ctx.save();
    ctx.translate(s * hr * 0.92, hr * 0.16);
    ctx.rotate(s * (0.36 + flap));
    ctx.beginPath();
    ctx.moveTo(0, -hr * 0.22);
    ctx.quadraticCurveTo(s * hr * 0.36, -hr * 0.34, s * hr * 0.46, -hr * 0.06);
    ctx.quadraticCurveTo(s * hr * 0.24, 0, s * hr * 0.38, hr * 0.24);
    ctx.quadraticCurveTo(s * hr * 0.12, hr * 0.22, 0, hr * 0.34);
    ctx.closePath();
    ctx.fillStyle = withAlpha(mixHex(look.primary, EMBER, 0.28), 0.92);
    ctx.fill();
    outline(ctx, look, 0.028, 0.84);
    ctx.restore();
  }
  ctx.fillStyle = withAlpha(look.gem, 0.92);
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.56, hr * 0.11, hr * 0.15);
  ctx.fill();
}

function drawPhoenixCrest(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  for (let i = 0; i < PHOENIX_CREST.length; i++) {
    const L = PHOENIX_CREST[i]!;
    const sway = Math.sin(time * 4.2 + L.phase) * 0.12;
    const g = cachedLinearGradient(ctx, `crest-${i}`, 0, -hr * 2.1, 0, -hr * 0.6, [
      [0, WHITE],
      [0.3, GOLD],
      [0.68, EMBER],
      [1, BLOOD],
    ]);
    ctx.beginPath();
    ctx.moveTo(hr * (L.x - L.w * 0.5), -hr * 0.72);
    ctx.bezierCurveTo(
      hr * (L.x - L.w * 0.72 + L.bend * 0.4), -hr * (0.72 + L.len * 0.55),
      hr * (L.x + L.bend + sway), -hr * (0.72 + L.len * 0.86),
      hr * (L.x + L.bend * 1.5 + sway), -hr * (0.72 + L.len),
    );
    ctx.bezierCurveTo(
      hr * (L.x + L.bend * 0.6 + L.w * 0.6 + sway), -hr * (0.72 + L.len * 0.7),
      hr * (L.x + L.w * 0.66), -hr * (0.72 + L.len * 0.3),
      hr * (L.x + L.w * 0.5), -hr * 0.72,
    );
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.85);
    ctx.lineWidth = Math.max(0.95, R * 0.028);
    ctx.stroke();
  }
  for (const s of [-1, 1] as const) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, s * hr * 0.86, hr * 0.12, R * 0.28, GOLD, 0.44);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.88, hr * 0.1);
    ctx.quadraticCurveTo(s * hr * 1.32, hr * 0.04, s * hr * 1.38, hr * 0.34);
    ctx.quadraticCurveTo(s * hr * 1.1, hr * 0.3, s * hr * 0.92, hr * 0.4);
    ctx.closePath();
    ctx.fillStyle = withAlpha(GOLD, 0.94);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.78);
    ctx.lineWidth = Math.max(0.9, R * 0.024);
    ctx.stroke();
  }
}

function drawCrown(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const g = cachedLinearGradient(ctx, 'god-crown', 0, -hr * 1.62, 0, -hr * 0.62, [
    [0, lighten(look.gem, 0.35)],
    [0.36, look.primary],
    [0.74, mixHex(VIOLET, look.secondary, 0.5)],
    [1, darken(look.secondary, 0.22)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.68, -hr * 0.68);
  ctx.lineTo(-hr * 0.92, -hr * 1.36);
  ctx.lineTo(-hr * 0.42, -hr * 1.0);
  ctx.lineTo(-hr * 0.28, -hr * 1.58);
  ctx.lineTo(0, -hr * 1.12);
  ctx.lineTo(hr * 0.28, -hr * 1.58);
  ctx.lineTo(hr * 0.42, -hr * 1.0);
  ctx.lineTo(hr * 0.92, -hr * 1.36);
  ctx.lineTo(hr * 0.68, -hr * 0.68);
  ctx.quadraticCurveTo(0, -hr * 0.52, -hr * 0.68, -hr * 0.68);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.94);
  ctx.lineWidth = Math.max(1.2, R * 0.032);
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < CROWN_TIPS.length; i++) {
    const [tx, ty] = CROWN_TIPS[i]!;
    drawGlow(ctx, tx * hr, ty * hr, R * 0.2, i % 2 ? CYANISH : look.gem, 0.8 + Math.sin(time * 5 + i) * 0.12);
    ctx.fillStyle = i % 2 ? CYANISH : WHITE;
    ctx.beginPath();
    circlePath(ctx, tx * hr, ty * hr, hr * 0.07);
    ctx.fill();
  }
  const bob = Math.sin(time * 2.5) * hr * 0.08;
  drawGlow(ctx, 0, -hr * 1.82 + bob, R * 0.42, look.gem, 0.82);
  drawTwinkle(ctx, 0, -hr * 1.82 + bob, hr * 0.34, WHITE, 0.96, time * 0.8);
  ctx.restore();

  ctx.fillStyle = cachedLinearGradient(ctx, 'crown-band', -hr * 0.6, -hr * 0.74, hr * 0.6, -hr * 0.6, [
    [0, darken(GOLD, 0.2)], [0.5, lighten(GOLD, 0.32)], [1, darken(GOLD, 0.2)],
  ]);
  roundRect(ctx, -hr * 0.64, -hr * 0.74, hr * 1.28, hr * 0.14, hr * 0.07);
  ctx.fill();
  ctx.fillStyle = CYANISH;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.67, hr * 0.095, hr * 0.11);
  ctx.fill();
}

function drawKnightHelm(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  const metal = cachedLinearGradient(ctx, 'knight-helm', -hr, -hr * 1.12, hr, hr * 0.2, [
    [0, lighten(look.primary, 0.62)],
    [0.34, look.primary],
    [0.72, mixHex(look.primary, look.secondary, 0.56)],
    [1, darken(look.secondary, 0.18)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.96, -hr * 0.16);
  ctx.quadraticCurveTo(-hr * 1.08, -hr * 1.06, 0, -hr * 1.1);
  ctx.quadraticCurveTo(hr * 1.08, -hr * 1.06, hr * 0.96, -hr * 0.16);
  ctx.quadraticCurveTo(hr * 0.6, -hr * 0.34, hr * 0.22, -hr * 0.3);
  ctx.lineTo(0, -hr * 0.04);
  ctx.lineTo(-hr * 0.22, -hr * 0.3);
  ctx.quadraticCurveTo(-hr * 0.6, -hr * 0.34, -hr * 0.96, -hr * 0.16);
  ctx.closePath();
  ctx.fillStyle = metal;
  ctx.fill();
  outline(ctx, look, 0.036, 0.86);
  ctx.strokeStyle = withAlpha(WHITE, 0.78);
  ctx.lineWidth = Math.max(1.1, R * 0.032);
  ctx.beginPath();
  ctx.moveTo(0, -hr * 1.06);
  ctx.lineTo(0, -hr * 0.2);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(GOLD, 0.95);
  ctx.lineWidth = Math.max(1.6, R * 0.048);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.92, -hr * 0.22);
  ctx.quadraticCurveTo(-hr * 0.54, -hr * 0.4, -hr * 0.2, -hr * 0.34);
  ctx.moveTo(hr * 0.92, -hr * 0.22);
  ctx.quadraticCurveTo(hr * 0.54, -hr * 0.4, hr * 0.2, -hr * 0.34);
  ctx.stroke();
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.94, -hr * 0.22);
    ctx.quadraticCurveTo(s * hr * 1.02, hr * 0.3, s * hr * 0.76, hr * 0.46);
    ctx.quadraticCurveTo(s * hr * 0.64, hr * 0.2, s * hr * 0.72, -hr * 0.14);
    ctx.closePath();
    ctx.fillStyle = mixHex(look.primary, look.secondary, 0.44);
    ctx.fill();
    outline(ctx, look, 0.03, 0.84);
    ctx.fillStyle = look.gem;
    ctx.beginPath();
    circlePath(ctx, s * hr * 0.82, hr * 0.02, hr * 0.07);
    ctx.fill();
  }
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.6, hr * 0.11, hr * 0.15);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.86);
  ctx.lineWidth = Math.max(0.95, R * 0.026);
  ctx.stroke();
}

function drawPlume(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const sway = Math.sin(time * 3.4) * 0.16 + Math.sin(time * 7.1) * 0.04;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, hr * 0.12, -hr * 1.52, R * 0.38, look.trail, 0.44);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-hr * 0.06, -hr * 0.98);
  ctx.bezierCurveTo(-hr * 0.1, -hr * 1.52, hr * (0.34 + sway), -hr * 1.84, hr * (0.72 + sway), -hr * 1.68);
  ctx.bezierCurveTo(hr * (0.52 + sway), -hr * 1.48, hr * (0.58 + sway), -hr * 1.3, hr * 0.22, -hr * 1.16);
  ctx.bezierCurveTo(hr * 0.16, -hr * 1.04, hr * 0.08, -hr * 0.94, -hr * 0.06, -hr * 0.98);
  ctx.closePath();
  ctx.fillStyle = cachedLinearGradient(ctx, 'plume', 0, -hr * 1.84, hr * 0.6, -hr * 1.0, [
    [0, lighten(look.trail, 0.38)],
    [0.5, look.primary],
    [1, look.secondary],
  ]);
  ctx.fill();
  outline(ctx, look, 0.03, 0.8);
}

function drawSamuraiBack(ctx: Ctx, look: Look, hr: number): void {
  if (look.evo.traits.headgear !== 'samuraiHelm') return;
  for (const s of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      const y = -hr * 0.18 + i * hr * 0.22;
      const w = hr * (0.38 + i * 0.075);
      ctx.beginPath();
      ctx.moveTo(s * hr * 0.8, y);
      ctx.lineTo(s * (hr * 0.8 + w), y + hr * 0.08);
      ctx.lineTo(s * (hr * 0.8 + w * 0.92), y + hr * 0.2);
      ctx.lineTo(s * hr * 0.76, y + hr * 0.16);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? mixHex(look.primary, look.secondary, 0.32)
        : i === 1 ? mixHex(look.secondary, look.primary, 0.25) : look.secondary;
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.84);
      ctx.lineWidth = Math.max(0.95, look.R * 0.026);
      ctx.stroke();
    }
  }
}

function drawSamuraiHelm(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const bowl = cachedLinearGradient(ctx, 'kabuto', -hr * 0.8, -hr * 1.15, hr * 0.8, -hr * 0.1, [
    [0, lighten(look.primary, 0.42)],
    [0.38, look.primary],
    [0.74, mixHex(look.primary, look.secondary, 0.6)],
    [1, darken(look.secondary, 0.22)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.96, -hr * 0.24);
  ctx.quadraticCurveTo(-hr * 1.06, -hr * 1.04, 0, -hr * 1.06);
  ctx.quadraticCurveTo(hr * 1.06, -hr * 1.04, hr * 0.96, -hr * 0.24);
  ctx.quadraticCurveTo(0, -hr * 0.44, -hr * 0.96, -hr * 0.24);
  ctx.closePath();
  ctx.fillStyle = bowl;
  ctx.fill();
  outline(ctx, look, 0.036, 0.88);
  ctx.strokeStyle = withAlpha(WHITE, 0.32);
  ctx.lineWidth = Math.max(0.85, R * 0.022);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * hr * 0.08, -hr * 1.04);
    ctx.quadraticCurveTo(i * hr * 0.24, -hr * 0.72, i * hr * 0.4, -hr * 0.42);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-hr * 1.02, -hr * 0.3);
  ctx.quadraticCurveTo(0, -hr * 0.62, hr * 1.02, -hr * 0.3);
  ctx.quadraticCurveTo(0, -hr * 0.4, -hr * 1.02, -hr * 0.3);
  ctx.closePath();
  ctx.fillStyle = mixHex(look.secondary, GOLD, 0.35);
  ctx.fill();
  ctx.strokeStyle = withAlpha(GOLD, 0.95);
  ctx.lineWidth = Math.max(1.2, R * 0.038);
  ctx.stroke();

  const sway = Math.sin(time * 2.2) * 0.028;
  for (const s of [-1, 1] as const) {
    ctx.save();
    ctx.translate(0, -hr * 0.92);
    ctx.rotate(sway);
    const g = cachedLinearGradient(ctx, `kuwagata-${s}`, 0, -hr * 0.86, s * hr * 1.28, -hr * 0.28, [
      [0, WHITE],
      [0.28, GOLD],
      [0.7, EMBER],
      [1, mixHex(EMBER, look.primary, 0.4)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.12, hr * 0.02);
    ctx.quadraticCurveTo(s * hr * 0.44, -hr * 0.54, s * hr * 1.32, -hr * 0.92);
    ctx.quadraticCurveTo(s * hr * 0.94, -hr * 0.36, s * hr * 0.88, hr * 0.12);
    ctx.quadraticCurveTo(s * hr * 0.6, -hr * 0.1, s * hr * 0.2, hr * 0.14);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.9);
    ctx.lineWidth = Math.max(1.0, R * 0.03);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = mixHex(GOLD, WHITE, 0.24);
  ctx.beginPath();
  circlePath(ctx, 0, -hr * 0.84, hr * 0.155);
  ctx.fill();
  ctx.strokeStyle = withAlpha(look.secondary, 0.9);
  ctx.lineWidth = Math.max(1.0, R * 0.028);
  ctx.stroke();
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  circlePath(ctx, 0, -hr * 0.84, hr * 0.07);
  ctx.fill();
}

function drawWizardHat(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const tilt = -0.14 + Math.sin(time * 1.3) * 0.022;
  ctx.save();
  ctx.translate(0, -hr * 0.34);
  ctx.rotate(tilt);
  ctx.translate(0, hr * 0.34);
  const brim = cachedLinearGradient(ctx, 'wiz-brim', -hr * 1.56, -hr * 0.8, hr * 1.56, -hr * 0.1, [
    [0, lighten(look.primary, 0.32)],
    [0.48, look.primary],
    [1, darken(look.secondary, 0.18)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, -hr * 0.5, hr * 1.58, hr * 0.4, 0, 0, TAU);
  ctx.fillStyle = brim;
  ctx.fill();
  outline(ctx, look, 0.034, 0.86);
  const tipSway = Math.sin(time * 2.1) * hr * 0.12;
  ctx.beginPath();
  ctx.moveTo(-hr * 0.62, -hr * 0.56);
  ctx.quadraticCurveTo(-hr * 0.42, -hr * 1.52, hr * 0.14 + tipSway, -hr * 2.06);
  ctx.quadraticCurveTo(hr * 0.58 + tipSway, -hr * 2.2, hr * 0.74 + tipSway, -hr * 1.88);
  ctx.quadraticCurveTo(hr * 0.44 + tipSway, -hr * 1.78, hr * 0.42, -hr * 1.3);
  ctx.quadraticCurveTo(hr * 0.5, -hr * 0.8, hr * 0.62, -hr * 0.56);
  ctx.closePath();
  ctx.fillStyle = cachedLinearGradient(ctx, 'wiz-cone', -hr * 0.5, -hr * 1.9, hr * 0.6, -hr * 0.5, [
    [0, lighten(look.primary, 0.36)],
    [0.45, look.primary],
    [1, look.secondary],
  ]);
  ctx.fill();
  outline(ctx, look, 0.034, 0.86);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.62, -hr * 0.58);
  ctx.quadraticCurveTo(0, -hr * 0.36, hr * 0.62, -hr * 0.58);
  ctx.lineTo(hr * 0.56, -hr * 0.8);
  ctx.quadraticCurveTo(0, -hr * 0.58, -hr * 0.56, -hr * 0.8);
  ctx.closePath();
  ctx.fillStyle = withAlpha(mixHex(GOLD, EMBER, 0.25), 0.95);
  ctx.fill();
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.66, hr * 0.115, hr * 0.145);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(0.95, R * 0.024);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawTwinkle(ctx, -hr * 0.12, -hr * 1.24, hr * 0.14, look.gem, 0.9, 0.3);
  drawTwinkle(ctx, hr * 0.16, -hr * 1.56, hr * 0.1, look.gem, 0.85, 0.9);
  drawGlow(ctx, hr * 0.44 + tipSway, -hr * 2.02, R * 0.4, look.gem, 0.7 + Math.sin(time * 4) * 0.1);
  drawTwinkle(ctx, hr * 0.5 + tipSway, -hr * 2.04, hr * 0.2, WHITE, 0.95, time * 1.1);
  ctx.restore();
  ctx.restore();
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.84, -hr * 0.2);
    ctx.quadraticCurveTo(s * hr * 1.18, hr * 0.12, s * hr * 1.0, hr * 0.56);
    ctx.quadraticCurveTo(s * hr * 0.92, hr * 0.28, s * hr * 0.76, hr * 0.16);
    ctx.closePath();
    ctx.fillStyle = withAlpha(mixHex(ICE, look.primary, 0.24), 0.95);
    ctx.fill();
    outline(ctx, look, 0.028, 0.78);
  }
}

function drawHolyHelm(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  for (const s of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      const flap = Math.sin(time * 3 + i * 0.7 + s) * 0.05;
      ctx.save();
      ctx.translate(s * hr * 0.72, -hr * (0.3 + i * 0.2));
      ctx.rotate(s * (-0.5 + i * 0.26 + flap));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * hr * 0.56, -hr * 0.28, s * hr * 1.02, -hr * 0.1);
      ctx.quadraticCurveTo(s * hr * 0.54, hr * 0.02, 0, hr * 0.16);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? WHITE : withAlpha(mixHex(GOLD, WHITE, 0.38), 0.95);
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.9);
      ctx.lineWidth = Math.max(0.9, R * 0.026);
      ctx.stroke();
      ctx.restore();
    }
  }
  const dome = cachedLinearGradient(ctx, 'holy-helm', -hr * 0.8, -hr * 1.16, hr * 0.8, -hr * 0.1, [
    [0, WHITE],
    [0.28, lighten(GOLD, 0.28)],
    [0.64, GOLD],
    [1, mixHex(GOLD, look.secondary, 0.42)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.96, -hr * 0.2);
  ctx.quadraticCurveTo(-hr * 1.08, -hr * 1.06, 0, -hr * 1.1);
  ctx.quadraticCurveTo(hr * 1.08, -hr * 1.06, hr * 0.96, -hr * 0.2);
  ctx.quadraticCurveTo(hr * 0.5, -hr * 0.46, 0, -hr * 0.34);
  ctx.quadraticCurveTo(-hr * 0.5, -hr * 0.46, -hr * 0.96, -hr * 0.2);
  ctx.closePath();
  ctx.fillStyle = dome;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.94);
  ctx.lineWidth = Math.max(1.2, R * 0.036);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(WHITE, 0.84);
  ctx.lineWidth = Math.max(1.1, R * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, -hr * 1.08);
  ctx.lineTo(0, -hr * 0.36);
  ctx.stroke();
  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = i === 0 ? CYANISH : look.gem;
    ctx.beginPath();
    diamondPath(ctx, i * hr * 0.34, -hr * 0.46 - (i === 0 ? hr * 0.14 : 0), hr * 0.09, hr * 0.12);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.85);
    ctx.lineWidth = Math.max(0.9, R * 0.022);
    ctx.stroke();
  }
}

function drawHoodRim(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  ctx.save();
  ctx.strokeStyle = mixHex(look.secondary, look.primary, 0.34);
  ctx.lineWidth = hr * 0.18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, hr * 0.04, hr * 1.06, hr * 1.0, 0, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(look.trail, 0.8);
  ctx.lineWidth = Math.max(1.1, R * 0.032);
  ctx.beginPath();
  ctx.ellipse(0, hr * 0.04, hr * 1.15, hr * 1.09, 0, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  // Deep mysterious hood shadow over brow & eyes.
  ctx.fillStyle = cachedLinearGradient(ctx, 'hood-shade', 0, -hr * 0.96, 0, -hr * 0.12, [
    [0, withAlpha(VOID, 0.72)],
    [1, withAlpha(VOID, 0)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, -hr * 0.2, hr * 0.92, hr * 0.56, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = -1; i <= 1; i++) {
    drawTwinkle(ctx, i * hr * 0.44, -hr * 1.12 + Math.abs(i) * hr * 0.14, hr * 0.11, look.gem, 0.85, look.time * 0.6 + i);
  }
  ctx.restore();
}

function drawAssassinScarf(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  for (let i = -1; i <= 1; i++) {
    const sway = Math.sin(time * 4 + i) * hr * 0.04;
    ctx.beginPath();
    ctx.moveTo(i * hr * 0.34 - hr * 0.15, -hr * 0.72);
    ctx.quadraticCurveTo(i * hr * 0.5 + sway, -hr * 1.16, i * hr * 0.52 + sway * 1.5, -hr * 1.38 + Math.abs(i) * hr * 0.14);
    ctx.quadraticCurveTo(i * hr * 0.52, -hr * 1.0, i * hr * 0.34 + hr * 0.17, -hr * 0.72);
    ctx.closePath();
    ctx.fillStyle = mixHex(look.primary, look.secondary, 0.26);
    ctx.fill();
    outline(ctx, look, 0.03, 0.82);
  }
  ctx.fillStyle = mixHex(look.secondary, GOLD, 0.28);
  roundRect(ctx, -hr * 0.86, -hr * 0.44, hr * 1.72, hr * 0.16, hr * 0.08);
  ctx.fill();
  outline(ctx, look, 0.028, 0.85);
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.36, hr * 0.09, hr * 0.12);
  ctx.fill();
  const cloth = cachedLinearGradient(ctx, 'assassin-mask', 0, hr * 0.1, 0, hr * 0.88, [
    [0, mixHex(look.secondary, look.primary, 0.42)],
    [0.5, look.secondary],
    [1, darken(look.secondary, 0.36)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 1.0, hr * 0.1);
  ctx.quadraticCurveTo(0, hr * 0.28, hr * 1.0, hr * 0.1);
  ctx.quadraticCurveTo(hr * 1.02, hr * 0.72, hr * 0.48, hr * 0.92);
  ctx.quadraticCurveTo(0, hr * 1.04, -hr * 0.48, hr * 0.92);
  ctx.quadraticCurveTo(-hr * 1.02, hr * 0.72, -hr * 1.0, hr * 0.1);
  ctx.closePath();
  ctx.fillStyle = cloth;
  ctx.fill();
  outline(ctx, look, 0.032, 0.88);
  ctx.strokeStyle = withAlpha(look.gem, 0.85);
  ctx.lineWidth = Math.max(1.1, R * 0.032);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.8, hr * 0.36);
  ctx.quadraticCurveTo(0, hr * 0.52, hr * 0.8, hr * 0.36);
  ctx.stroke();
  ctx.fillStyle = mixHex(look.primary, look.secondary, 0.32);
  ctx.beginPath();
  circlePath(ctx, hr * 0.92, hr * 0.48, hr * 0.14);
  ctx.fill();
  outline(ctx, look, 0.028, 0.84);
}

// ── Face: refined jewel-like anime eyes, soft blush, expressive mouths ───────
function drawFace(ctx: Ctx, look: Look, hr: number): void {
  const { mood, blink, lookX, lookY, R } = look;
  const shape = look.evo.shape;
  // Tighter, lower anime placement so every tier reads cute, noble & expressive (never bug-eyed).
  const eyeX = hr * 0.34;
  const eyeY = hr * 0.13 + (shape === 'reaper' ? hr * 0.03 : 0);
  const eyeR = hr * 0.245;
  const surprised = mood === 'surprised';
  const angry = mood === 'attack';
  const excited = mood === 'excited' || mood === 'happy';
  let openY = 1;
  if (surprised) openY = 1.14;
  else if (angry) openY = 0.8;
  else if (excited) openY = 1.03;
  const eyeOpen = Math.max(0.06, blink * openY);
  const lashInk = lineColor(look.secondary, look.primary, 0.94);

  if (shape === 'reaper') {
    // Haunting glowing soul eyes deep inside the hood.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, -eyeX, eyeY, R * 0.34, look.gem, 0.5);
    drawGlow(ctx, eyeX, eyeY, R * 0.34, look.gem, 0.5);
    for (const s of [-1, 1] as const) {
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.ellipse(s * eyeX + lookX, eyeY + lookY, hr * 0.14, hr * 0.095 * eyeOpen, s * -0.18, 0, TAU);
      ctx.fill();
      drawTwinkle(ctx, s * eyeX + lookX, eyeY + lookY, hr * 0.16, look.gem, 0.72, 0);
    }
    ctx.restore();
    return;
  }

  for (const s of [-1, 1] as const) {
    const ex = s * eyeX;
    const eRes = eyeR * 0.94;
    const eVer = eyeR * 1.02 * eyeOpen;

    ctx.save();
    ctx.translate(ex, eyeY);
    // Soft sclera gradient (warm ivory top → cool tint bottom).
    ctx.beginPath();
    ctx.ellipse(0, 0, eRes, Math.max(0.5, eVer), 0, 0, TAU);
    ctx.fillStyle = cachedLinearGradient(ctx, 'eye-white', 0, -eyeR, 0, eyeR, [
      [0, mixHex(ICE, look.secondary, 0.18)],
      [0.24, WHITE],
      [0.84, WHITE],
      [1, mixHex(ICE, look.gem, 0.25)],
    ]);
    ctx.fill();

    ctx.save();
    ctx.clip();

    // Large jewel-like layered iris (fills ~80% of eye for appealing anime hero look).
    const irisRx = eyeR * (surprised ? 0.68 : 0.78);
    const irisRy = eyeR * (surprised ? 0.78 : 0.9);
    const ix = lookX;
    const iy = lookY + eyeR * 0.03 + (surprised ? -eyeR * 0.05 : 0);
    const irisTop = darken(mixHex(look.primary, look.secondary, 0.55), 0.35);
    const irisMid = shape === 'god' ? MAGENTA : shape === 'phoenix' ? EMBER : look.primary;
    const irisBot = lighten(look.gem, 0.35);
    const iris = cachedLinearGradient(ctx, `iris-${shape}`, ix, iy - irisRy, ix, iy + irisRy, [
      [0, irisTop],
      [0.42, irisMid],
      [0.82, look.gem],
      [1, irisBot],
    ]);
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.ellipse(ix, iy, irisRx, irisRy, 0, 0, TAU);
    ctx.fill();

    // Pupil (vertical slit for dragon, crisp deep orb for others).
    ctx.fillStyle = withAlpha(INK, 0.94);
    ctx.beginPath();
    if (shape === 'dragon') {
      ctx.ellipse(ix, iy, irisRx * 0.26, irisRy * 0.68, 0, 0, TAU);
    } else {
      ctx.ellipse(ix, iy, irisRx * 0.46, irisRy * (angry ? 0.42 : 0.5), 0, 0, TAU);
    }
    ctx.fill();

    // Luminous lower bounce crescent inside iris.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(lighten(look.gem, 0.55), 0.76);
    ctx.lineWidth = Math.max(1.0, R * 0.026);
    ctx.beginPath();
    ctx.ellipse(ix, iy + irisRy * 0.06, irisRx * 0.72, irisRy * 0.72, 0, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();
    ctx.restore();

    // Upper eyelid ambient occlusion shadow across top of eye.
    ctx.fillStyle = withAlpha(darken(look.secondary, 0.5), 0.3);
    ctx.fillRect(-eRes * 1.1, -eVer * 1.1, eRes * 2.2, eVer * 0.62);

    // Dual sharp glass catchlights + cosmic twinkle.
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.ellipse(ix - irisRx * 0.36, iy - irisRy * 0.36, irisRx * 0.3, irisRy * 0.26, -0.35, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + irisRx * 0.36, iy + irisRy * 0.34, irisRx * 0.14, 0, TAU);
    ctx.fill();
    if (excited || look.tier >= 7) {
      drawTwinkle(ctx, ix + irisRx * 0.24, iy - irisRy * 0.18, irisRx * 0.34, WHITE, 0.94, 0.35);
    }
    ctx.restore();

    // Refined sculpted upper eyelash arch & subtle lower rim.
    ctx.strokeStyle = lashInk;
    ctx.lineWidth = Math.max(1.4, Math.min(3.8, R * 0.044));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, -eVer * 0.02, eRes * 1.02, Math.max(0.6, eVer * 1.02), 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    // Delicate outer lash flick.
    ctx.lineWidth = Math.max(1.1, Math.min(3.0, R * 0.032));
    ctx.beginPath();
    ctx.moveTo(s * eRes * 0.92, -eVer * 0.44);
    ctx.lineTo(s * eRes * 1.24, -eVer * 0.68);
    ctx.stroke();
    // Soft bottom lid line.
    ctx.strokeStyle = withAlpha(darken(look.secondary, 0.45), 0.36);
    ctx.lineWidth = Math.max(0.9, R * 0.02);
    ctx.beginPath();
    ctx.ellipse(0, 0, eRes * 0.88, Math.max(0.5, eVer * 0.98), 0, Math.PI * 0.26, Math.PI * 0.74);
    ctx.stroke();
    ctx.restore();

    // Expressive eyebrows.
    const browY = eyeY - eyeR * 1.38;
    ctx.strokeStyle = shape === 'sage' ? withAlpha(mixHex(ICE, look.primary, 0.25), 0.95) : lashInk;
    ctx.lineWidth = shape === 'sage' ? Math.max(2.0, R * 0.068) : Math.max(1.3, Math.min(2.8, R * 0.034));
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (angry) {
      ctx.moveTo(ex - s * eyeR * 0.92, browY - eyeR * 0.16);
      ctx.lineTo(ex + s * eyeR * 0.82, browY + eyeR * 0.42);
    } else if (surprised) {
      ctx.moveTo(ex - s * eyeR * 0.78, browY - eyeR * 0.4);
      ctx.quadraticCurveTo(ex, browY - eyeR * 0.84, ex + s * eyeR * 0.78, browY - eyeR * 0.4);
    } else if (shape === 'sage') {
      ctx.moveTo(ex - s * eyeR * 0.68, browY + eyeR * 0.2);
      ctx.quadraticCurveTo(ex, browY - eyeR * 0.3, ex + s * eyeR * 0.84, browY + eyeR * 0.12);
    } else {
      ctx.moveTo(ex - s * eyeR * 0.64, browY + eyeR * 0.12);
      ctx.quadraticCurveTo(ex, browY - eyeR * 0.24, ex + s * eyeR * 0.68, browY + eyeR * 0.08);
    }
    ctx.stroke();
  }

  // Soft airbrushed radial blush (no harsh cartoon white hash scratches).
  const blushA = excited ? 0.46 : angry ? 0.18 : 0.3;
  for (const s of [-1, 1] as const) {
    const bx = s * hr * 0.62;
    const by = hr * 0.38;
    const bg = cachedRadialGradient(ctx, `blush-${s}`, bx, by, 0, bx, by, hr * 0.2, [
      [0, withAlpha(PINK, blushA)],
      [1, withAlpha(PINK, 0)],
    ]);
    ctx.save();
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(bx, by, hr * 0.2, hr * 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (shape === 'assassin') return;

  // Mouths tailored to each archetype & expression.
  const my = hr * 0.5;
  const mouthInk = lineColor(look.secondary, look.primary, 0.9);
  const mouthFill = mixHex(BLOOD, VOID, 0.52);
  if (mood === 'surprised') {
    ctx.fillStyle = mouthFill;
    ctx.beginPath();
    ctx.ellipse(0, my + hr * 0.02, hr * 0.075, hr * 0.095, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.028);
    ctx.stroke();
  } else if (mood === 'attack') {
    ctx.beginPath();
    ctx.moveTo(-hr * 0.18, my - hr * 0.08);
    ctx.quadraticCurveTo(0, my - hr * 0.13, hr * 0.18, my - hr * 0.08);
    ctx.quadraticCurveTo(hr * 0.22, my + hr * 0.16, 0, my + hr * 0.2);
    ctx.quadraticCurveTo(-hr * 0.22, my + hr * 0.16, -hr * 0.18, my - hr * 0.08);
    ctx.closePath();
    ctx.fillStyle = mouthFill;
    ctx.fill();
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.03);
    ctx.stroke();
    ctx.save();
    ctx.clip();
    fillEllipse(ctx, 0, my + hr * 0.14, hr * 0.13, hr * 0.08, withAlpha(PINK, 0.9));
    ctx.restore();
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.moveTo(hr * 0.09, my - hr * 0.07);
    ctx.lineTo(hr * 0.15, my + hr * 0.04);
    ctx.lineTo(hr * 0.03, my - hr * 0.06);
    ctx.closePath();
    ctx.fill();
  } else if (mood === 'excited' || mood === 'happy') {
    const big = mood === 'excited' ? 1.14 : 1;
    ctx.beginPath();
    ctx.moveTo(-hr * 0.16 * big, my - hr * 0.05);
    ctx.quadraticCurveTo(0, my - hr * 0.01, hr * 0.16 * big, my - hr * 0.05);
    ctx.quadraticCurveTo(hr * 0.2 * big, my + hr * 0.18 * big, 0, my + hr * 0.22 * big);
    ctx.quadraticCurveTo(-hr * 0.2 * big, my + hr * 0.18 * big, -hr * 0.16 * big, my - hr * 0.05);
    ctx.closePath();
    ctx.fillStyle = mouthFill;
    ctx.fill();
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.028);
    ctx.stroke();
    ctx.save();
    ctx.clip();
    fillEllipse(ctx, 0, my + hr * 0.15 * big, hr * 0.12 * big, hr * 0.075 * big, withAlpha(PINK, 0.94));
    ctx.restore();
  } else if (shape === 'cat') {
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.03);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-hr * 0.08, my, hr * 0.08, 0.06 * Math.PI, 0.94 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hr * 0.08, my, hr * 0.08, 0.06 * Math.PI, 0.94 * Math.PI);
    ctx.stroke();
  } else if (shape === 'bunny') {
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.03);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, my - hr * 0.02, hr * 0.11, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = WHITE;
    roundRect(ctx, -hr * 0.06, my + hr * 0.06, hr * 0.055, hr * 0.09, hr * 0.02);
    ctx.fill();
    roundRect(ctx, hr * 0.005, my + hr * 0.06, hr * 0.055, hr * 0.09, hr * 0.02);
    ctx.fill();
  } else if (shape === 'samurai' || shape === 'holyKnight' || shape === 'god') {
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.03);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hr * 0.11, my + hr * 0.03);
    ctx.quadraticCurveTo(0, my + hr * 0.08, hr * 0.11, my + hr * 0.02);
    ctx.stroke();
  } else {
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = refinedLineWidth(R, 0.03);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, my - hr * 0.04, hr * 0.11, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
    if (shape === 'imp' || shape === 'dragon') {
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.moveTo(hr * 0.055, my + hr * 0.045);
      ctx.lineTo(hr * 0.11, my + hr * 0.14);
      ctx.lineTo(0, my + hr * 0.05);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (shape === 'cat') {
    ctx.strokeStyle = withAlpha(WHITE, 0.65);
    ctx.lineWidth = Math.max(0.95, R * 0.024);
    ctx.lineCap = 'round';
    for (const s of [-1, 1] as const) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.68, hr * (0.36 + i * 0.11));
        ctx.lineTo(s * hr * (1.1 + i * 0.04), hr * (0.28 + i * 0.16));
        ctx.stroke();
      }
    }
  }
  if (shape === 'sage') {
    ctx.strokeStyle = withAlpha(mixHex(ICE, WHITE, 0.44), 0.96);
    ctx.lineWidth = Math.max(1.8, R * 0.06);
    ctx.lineCap = 'round';
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(0, my + hr * 0.06);
      ctx.quadraticCurveTo(s * hr * 0.16, my + hr * 0.02, s * hr * 0.3, my + hr * 0.16);
      ctx.stroke();
    }
  }
}

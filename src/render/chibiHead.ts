import { BLOOD, CYAN, EMBER, GOLD, ICE, MAGENTA, NIGHT, VIOLET, VOID, WHITE, darken, lighten, mixHex, withAlpha } from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, roundRect,
} from './RenderUtils';
import { circlePath, diamondPath, fillEllipse, starPath, type Look } from './chibiShared';

type Ctx = CanvasRenderingContext2D;

const PINK = mixHex(MAGENTA, EMBER, 0.35);
const INK = mixHex(NIGHT, VOID, 0.35);
const CYANISH = mixHex(CYAN, WHITE, 0.15);

interface CrestFeather { x: number; len: number; bend: number; w: number; phase: number }
const PHOENIX_CREST: readonly CrestFeather[] = [
  { x: 0, len: 1.08, bend: 0.28, w: 0.24, phase: 0 },
  { x: -0.34, len: 0.76, bend: -0.18, w: 0.2, phase: 1.4 },
  { x: 0.34, len: 0.78, bend: 0.2, w: 0.2, phase: 2.6 },
];
const CROWN_TIPS: readonly (readonly [number, number])[] = [
  [-0.86, -1.3], [-0.26, -1.5], [0.26, -1.5], [0.86, -1.3],
];

function outline(ctx: Ctx, look: Look, width = 0.055, alpha = 0.92): void {
  ctx.strokeStyle = withAlpha(look.trail, alpha);
  ctx.lineWidth = Math.max(1.6, look.R * width);
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Head centre -> local drawing space. Head radius = look.hr. */
export function drawHead(ctx: Ctx, look: Look, hr: number): void {
  const { evo, time, tier, R } = look;
  const shape = evo.shape;
  const hood = shape === 'reaper';

  // Behind-head pieces (halo, hood back, plume).
  if (shape === 'holyKnight') drawHalo(ctx, look, hr, GOLD, 1.05, 0.24);
  if (shape === 'phoenix') drawHalo(ctx, look, hr, EMBER, 1.02, 0.22);
  if (hood) {
    ctx.save();
    const back = cachedLinearGradient(ctx, 'hood-back', 0, -hr * 1.4, 0, hr * 0.7, [
      [0, mixHex(look.secondary, look.primary, 0.35)],
      [0.6, look.secondary],
      [1, darken(look.secondary, 0.45)],
    ]);
    ctx.beginPath();
    ctx.moveTo(-hr * 1.12, hr * 0.5);
    ctx.quadraticCurveTo(-hr * 1.22, -hr * 0.55, -hr * 0.55, -hr * 1.02);
    ctx.quadraticCurveTo(-hr * 0.18, -hr * 1.42, hr * 0.14, -hr * 1.3);
    ctx.quadraticCurveTo(hr * 0.42, -hr * 1.08, hr * 0.74, -hr * 0.96);
    ctx.quadraticCurveTo(hr * 1.24, -hr * 0.5, hr * 1.12, hr * 0.5);
    ctx.closePath();
    ctx.fillStyle = back;
    ctx.fill();
    outline(ctx, look, 0.06);
    ctx.restore();
  }
  if (shape === 'knight') drawPlume(ctx, look, hr, true);
  if (shape === 'samurai') drawSamuraiBack(ctx, look, hr);

  // Head base (slightly wide chibi cheeks).
  const rx = hr * 1.02;
  const ry = hr * 0.94;
  const headGrad = cachedRadialGradient(ctx, `head-${shape}`, -hr * 0.34, -hr * 0.42, hr * 0.08, 0, 0, hr * 1.18, [
    [0, lighten(look.primary, 0.46)],
    [0.52, look.primary],
    [1, darken(look.primary, 0.38)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.fillStyle = headGrad;
  ctx.fill();
  outline(ctx, look, 0.06, 0.95);

  // Soft top sheen on the head.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  fillEllipse(ctx, -hr * 0.28, -hr * 0.56, hr * 0.42, hr * 0.16, withAlpha(WHITE, 0.16), -0.35);
  ctx.restore();

  // Face.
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

  // Headgear on top of ears/hair.
  switch (evo.traits.headgear) {
    case 'helmet': drawKnightHelm(ctx, look, hr); break;
    case 'scarf': drawAssassinScarf(ctx, look, hr); break;
    case 'samuraiHelm': drawSamuraiHelm(ctx, look, hr); break;
    case 'wizardHat': drawWizardHat(ctx, look, hr); break;
    case 'holyHelm': drawHolyHelm(ctx, look, hr); break;
    case 'reaperHood': drawHoodRim(ctx, look, hr); break;
    case 'crown': break; // crown itself is the headgear
    case 'halo': break; // halo drawn behind
    case 'none': break;
  }
  // Tier-12 galaxy sparkles orbiting the head.
  if (shape === 'god') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = time * (1.1 + i * 0.25) + (i * TAU) / 3;
      const sx = Math.cos(a) * hr * 1.25;
      const sy = -hr * 0.35 + Math.sin(a) * hr * 0.95;
      ctx.fillStyle = withAlpha(i % 2 ? CYANISH : GOLD, 0.85);
      starPath(ctx, sx, sy, 4, R * 0.11, R * 0.04, a);
      ctx.fill();
    }
    ctx.restore();
    void tier;
  }
}

function drawHalo(ctx: Ctx, look: Look, hr: number, color: string, scale: number, alpha: number): void {
  const { time, R } = look;
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cy = -hr * 1.16;
  const rx = hr * 0.8 * scale;
  const ry = hr * 0.2 * scale;
  const tilt = Math.sin(time * 1.4) * 0.06;
  ctx.save();
  ctx.translate(0, cy);
  ctx.rotate(tilt);
  drawGlow(ctx, 0, 0, rx * 1.55, color, (0.3 + pulse * 0.12) * alpha);
  ctx.strokeStyle = withAlpha(color, (0.55 + pulse * 0.2) * alpha);
  ctx.lineWidth = Math.max(2.4, R * 0.075);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.06, ry * 1.06, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(WHITE, 0.9 * alpha);
  ctx.lineWidth = Math.max(1.4, R * 0.04);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  void tierUnused;
}
const tierUnused = 0;

function drawImpHorns(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  for (const s of [-1, 1]) {
    const g = cachedLinearGradient(ctx, `imp-horn-${s}`, s * hr * 0.45, -hr * 0.7, s * hr * 0.9, -hr * 1.3, [
      [0, mixHex(look.secondary, VIOLET, 0.35)],
      [0.6, mixHex(look.primary, VIOLET, 0.35)],
      [1, lighten(look.gem, 0.2)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.38, -hr * 0.76);
    ctx.quadraticCurveTo(s * hr * 0.56, -hr * 1.08, s * hr * 0.9, -hr * 1.02);
    ctx.quadraticCurveTo(s * hr * 0.84, -hr * 1.34, s * hr * 0.66, -hr * 1.36);
    ctx.quadraticCurveTo(s * hr * 0.7, -hr * 1.02, s * hr * 0.7, -hr * 0.62);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(look.trail, 0.85);
    ctx.lineWidth = Math.max(1.3, R * 0.045);
    ctx.stroke();
    // Tiny glow bead at the tip.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, s * hr * 0.66, -hr * 1.36, R * 0.2, look.gem, 0.65);
    ctx.restore();
  }
}

function drawCatEars(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  for (const s of [-1, 1]) {
    const twitch = Math.sin(time * 2.6 + s * 1.3) * 0.05;
    ctx.save();
    ctx.translate(s * hr * 0.56, -hr * 0.72);
    ctx.rotate(s * twitch);
    ctx.translate(-s * hr * 0.56, hr * 0.72);
    const g = cachedLinearGradient(ctx, 'cat-ear', s * hr * 0.4, -hr * 0.7, s * hr * 0.8, -hr * 1.4, [
      [0, look.primary],
      [0.6, mixHex(look.primary, EMBER, 0.25)],
      [1, lighten(look.primary, 0.25)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.26, -hr * 0.78);
    ctx.quadraticCurveTo(s * hr * 0.42, -hr * 1.24, s * hr * 0.72, -hr * 1.44);
    ctx.quadraticCurveTo(s * hr * 1.0, -hr * 1.05, s * hr * 0.93, -hr * 0.52);
    ctx.quadraticCurveTo(s * hr * 0.62, -hr * 0.72, s * hr * 0.26, -hr * 0.78);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.055);
    // Inner ear.
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.44, -hr * 0.82);
    ctx.quadraticCurveTo(s * hr * 0.56, -hr * 1.08, s * hr * 0.7, -hr * 1.22);
    ctx.quadraticCurveTo(s * hr * 0.84, -hr * 1.0, s * hr * 0.82, -hr * 0.7);
    ctx.closePath();
    ctx.fillStyle = withAlpha(PINK, 0.85);
    ctx.fill();
    ctx.restore();
  }
  void R;
}

function drawBunnyEars(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  for (const s of [-1, 1]) {
    const bend = Math.sin(time * 2.4 + (s > 0 ? 0 : 1.2)) * hr * 0.16;
    const sway = Math.sin(time * 2.0 + s) * 0.08;
    ctx.save();
    ctx.translate(s * hr * 0.36, -hr * 0.76);
    ctx.rotate(s * (0.12 + sway));
    const g = cachedLinearGradient(ctx, 'bunny-ear', 0, 0, 0, -hr * 1.5, [
      [0, look.primary],
      [0.65, mixHex(look.primary, WHITE, 0.22)],
      [1, lighten(look.primary, 0.4)],
    ]);
    ctx.beginPath();
    ctx.moveTo(-hr * 0.2, 0);
    ctx.bezierCurveTo(-hr * 0.3, -hr * 0.6, -hr * 0.12 + bend * 0.5, -hr * 1.24, s * hr * 0.08 + bend, -hr * 1.48);
    ctx.bezierCurveTo(hr * 0.22 + bend, -hr * 1.22, hr * 0.3, -hr * 0.56, hr * 0.2, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    outline(ctx, look, 0.055);
    // Inner ear.
    ctx.beginPath();
    ctx.moveTo(-hr * 0.09, -hr * 0.12);
    ctx.bezierCurveTo(-hr * 0.15, -hr * 0.56, -hr * 0.04 + bend * 0.5, -hr * 1.02, s * hr * 0.06 + bend * 0.8, -hr * 1.26);
    ctx.bezierCurveTo(hr * 0.14 + bend * 0.8, -hr * 1.0, hr * 0.17, -hr * 0.52, hr * 0.09, -hr * 0.12);
    ctx.closePath();
    ctx.fillStyle = withAlpha(PINK, 0.8);
    ctx.fill();
    ctx.restore();
  }
  void R;
}

function drawDragonHorns(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  // Swept-back horns.
  for (const s of [-1, 1]) {
    const g = cachedLinearGradient(ctx, 'dragon-horn', s * hr * 0.36, -hr * 0.7, s * hr * 1.05, -hr * 1.35, [
      [0, look.primary],
      [0.5, mixHex(look.primary, GOLD, 0.4)],
      [1, lighten(look.gem, 0.15)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.34, -hr * 0.76);
    ctx.quadraticCurveTo(s * hr * 0.86, -hr * 0.98, s * hr * 1.12, -hr * 1.4);
    ctx.quadraticCurveTo(s * hr * 0.92, -hr * 1.16, s * hr * 0.84, -hr * 0.96);
    ctx.quadraticCurveTo(s * hr * 0.72, -hr * 0.78, s * hr * 0.6, -hr * 0.6);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.85);
    ctx.lineWidth = Math.max(1.3, R * 0.045);
    ctx.stroke();
  }
  // Cheek fins / frills.
  for (const s of [-1, 1]) {
    const flap = Math.sin(look.time * 5 + s) * 0.06;
    ctx.save();
    ctx.translate(s * hr * 0.94, hr * 0.16);
    ctx.rotate(s * (0.35 + flap));
    ctx.beginPath();
    ctx.moveTo(0, -hr * 0.22);
    ctx.quadraticCurveTo(s * hr * 0.34, -hr * 0.34, s * hr * 0.44, -hr * 0.06);
    ctx.quadraticCurveTo(s * hr * 0.24, hr * 0.0, s * hr * 0.36, hr * 0.24);
    ctx.quadraticCurveTo(s * hr * 0.12, hr * 0.22, 0, hr * 0.34);
    ctx.closePath();
    ctx.fillStyle = withAlpha(mixHex(look.primary, EMBER, 0.3), 0.92);
    ctx.fill();
    ctx.strokeStyle = withAlpha(look.trail, 0.8);
    ctx.lineWidth = Math.max(1.2, R * 0.04);
    ctx.stroke();
    ctx.restore();
  }
  // Tiny snout ridge scale on forehead.
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.56, hr * 0.12, hr * 0.16);
  ctx.fillStyle = withAlpha(look.gem, 0.9);
  ctx.fill();
}

function drawPhoenixCrest(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const layers = PHOENIX_CREST;
  for (let i = 0; i < layers.length; i++) {
    const L = layers[i]!;
    const sway = Math.sin(time * 4.2 + L.phase) * 0.14;
    const g = cachedLinearGradient(ctx, `crest-${i}`, 0, -hr * 2.0, 0, -hr * 0.6, [
      [0, WHITE],
      [0.32, GOLD],
      [0.7, EMBER],
      [1, look.primary],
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
    ctx.strokeStyle = withAlpha(WHITE, 0.9);
    ctx.lineWidth = Math.max(1.3, R * 0.045);
    ctx.stroke();
  }
  // Golden cheek feather tufts.
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, s * hr * 0.86, hr * 0.12, R * 0.28, GOLD, 0.45);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.9, hr * 0.1);
    ctx.quadraticCurveTo(s * hr * 1.28, hr * 0.06, s * hr * 1.36, hr * 0.34);
    ctx.quadraticCurveTo(s * hr * 1.1, hr * 0.3, s * hr * 0.94, hr * 0.4);
    ctx.closePath();
    ctx.fillStyle = withAlpha(GOLD, 0.92);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.8);
    ctx.lineWidth = Math.max(1.1, R * 0.035);
    ctx.stroke();
  }
}

function drawCrown(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const g = cachedLinearGradient(ctx, 'god-crown', 0, -hr * 1.5, 0, -hr * 0.62, [
    [0, lighten(look.gem, 0.3)],
    [0.4, look.primary],
    [0.8, look.secondary],
    [1, darken(look.secondary, 0.2)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.66, -hr * 0.68);
  ctx.lineTo(-hr * 0.86, -hr * 1.3);
  ctx.lineTo(-hr * 0.4, -hr * 0.98);
  ctx.lineTo(-hr * 0.26, -hr * 1.5);
  ctx.lineTo(0, -hr * 1.08);
  ctx.lineTo(hr * 0.26, -hr * 1.5);
  ctx.lineTo(hr * 0.4, -hr * 0.98);
  ctx.lineTo(hr * 0.86, -hr * 1.3);
  ctx.lineTo(hr * 0.66, -hr * 0.68);
  ctx.quadraticCurveTo(0, -hr * 0.52, -hr * 0.66, -hr * 0.68);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.6, R * 0.05);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Jewels at tips + band gems.
  const tips = CROWN_TIPS;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < tips.length; i++) {
    const [tx, ty] = tips[i]!;
    drawGlow(ctx, tx * hr, ty * hr, R * 0.17, i % 2 ? CYANISH : look.gem, 0.8 + Math.sin(time * 5 + i) * 0.12);
    ctx.fillStyle = i % 2 ? CYANISH : look.gem;
    ctx.beginPath();
    circlePath(ctx, tx * hr, ty * hr, hr * 0.075);
    ctx.fill();
  }
  // Floating third-eye star above the crown.
  const bob = Math.sin(time * 2.6) * hr * 0.08;
  drawGlow(ctx, 0, -hr * 1.72 + bob, R * 0.38, look.gem, 0.8);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  starPath(ctx, 0, -hr * 1.72 + bob, 4, hr * 0.22, hr * 0.075, time * 0.9);
  ctx.fill();
  ctx.restore();
  // Band.
  ctx.fillStyle = withAlpha(GOLD, 0.92);
  roundRect(ctx, -hr * 0.62, -hr * 0.74, hr * 1.24, hr * 0.14, hr * 0.07);
  ctx.fill();
  ctx.fillStyle = CYANISH;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.67, hr * 0.1, hr * 0.11);
  ctx.fill();
}

function drawKnightHelm(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  const metal = cachedLinearGradient(ctx, 'knight-helm', -hr, -hr * 1.1, hr, hr * 0.2, [
    [0, lighten(look.primary, 0.55)],
    [0.35, look.primary],
    [0.72, mixHex(look.primary, look.secondary, 0.55)],
    [1, darken(look.secondary, 0.15)],
  ]);
  // Dome (open face below the brow, cheek guards on the sides).
  ctx.beginPath();
  ctx.moveTo(-hr * 0.98, -hr * 0.16);
  ctx.quadraticCurveTo(-hr * 1.1, -hr * 1.06, 0, -hr * 1.1);
  ctx.quadraticCurveTo(hr * 1.1, -hr * 1.06, hr * 0.98, -hr * 0.16);
  ctx.quadraticCurveTo(hr * 0.62, -hr * 0.34, hr * 0.22, -hr * 0.3);
  ctx.lineTo(0, -hr * 0.04);
  ctx.lineTo(-hr * 0.22, -hr * 0.3);
  ctx.quadraticCurveTo(-hr * 0.62, -hr * 0.34, -hr * 0.98, -hr * 0.16);
  ctx.closePath();
  ctx.fillStyle = metal;
  ctx.fill();
  outline(ctx, look, 0.06);
  // Center ridge.
  ctx.strokeStyle = withAlpha(WHITE, 0.75);
  ctx.lineWidth = Math.max(1.4, R * 0.045);
  ctx.beginPath();
  ctx.moveTo(0, -hr * 1.08);
  ctx.lineTo(0, -hr * 0.2);
  ctx.stroke();
  // Gold brow band.
  ctx.strokeStyle = withAlpha(GOLD, 0.95);
  ctx.lineWidth = Math.max(2, R * 0.06);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.94, -hr * 0.22);
  ctx.quadraticCurveTo(-hr * 0.56, -hr * 0.4, -hr * 0.2, -hr * 0.34);
  ctx.moveTo(hr * 0.94, -hr * 0.22);
  ctx.quadraticCurveTo(hr * 0.56, -hr * 0.4, hr * 0.2, -hr * 0.34);
  ctx.stroke();
  // Cheek guards.
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.96, -hr * 0.22);
    ctx.quadraticCurveTo(s * hr * 1.04, hr * 0.3, s * hr * 0.78, hr * 0.46);
    ctx.quadraticCurveTo(s * hr * 0.64, hr * 0.2, s * hr * 0.72, -hr * 0.14);
    ctx.closePath();
    ctx.fillStyle = mixHex(look.primary, look.secondary, 0.45);
    ctx.fill();
    outline(ctx, look, 0.045, 0.85);
    ctx.fillStyle = look.gem;
    ctx.beginPath();
    circlePath(ctx, s * hr * 0.83, hr * 0.02, hr * 0.075);
    ctx.fill();
  }
  // Forehead gem.
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.6, hr * 0.11, hr * 0.15);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.85);
  ctx.lineWidth = Math.max(1.1, R * 0.032);
  ctx.stroke();
}

function drawPlume(ctx: Ctx, look: Look, hr: number, behind: boolean): void {
  if (!behind) return;
  const { R, time } = look;
  const sway = Math.sin(time * 3.4) * 0.16 + Math.sin(time * 7.1) * 0.05;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, hr * 0.1, -hr * 1.5, R * 0.36, look.trail, 0.45);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-hr * 0.06, -hr * 0.98);
  ctx.bezierCurveTo(-hr * 0.1, -hr * 1.5, hr * (0.3 + sway), -hr * 1.78, hr * (0.66 + sway), -hr * 1.64);
  ctx.bezierCurveTo(hr * (0.5 + sway), -hr * 1.48, hr * (0.56 + sway), -hr * 1.3, hr * 0.22, -hr * 1.16);
  ctx.bezierCurveTo(hr * 0.16, -hr * 1.04, hr * 0.08, -hr * 0.94, -hr * 0.06, -hr * 0.98);
  ctx.closePath();
  const g = cachedLinearGradient(ctx, 'plume', 0, -hr * 1.8, hr * 0.6, -hr * 1.0, [
    [0, lighten(look.trail, 0.35)],
    [0.5, look.primary],
    [1, look.secondary],
  ]);
  ctx.fillStyle = g;
  ctx.fill();
  outline(ctx, look, 0.045, 0.85);
}

function drawSamuraiBack(ctx: Ctx, look: Look, hr: number): void {
  if (look.evo.traits.headgear !== 'samuraiHelm') return;
  // Shikoro neck-guard plates fanning out at the sides.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = -hr * 0.18 + i * hr * 0.22;
      const w = hr * (0.36 + i * 0.075);
      ctx.beginPath();
      ctx.moveTo(s * hr * 0.82, y);
      ctx.lineTo(s * (hr * 0.82 + w), y + hr * 0.08);
      ctx.lineTo(s * (hr * 0.82 + w * 0.92), y + hr * 0.2);
      ctx.lineTo(s * hr * 0.78, y + hr * 0.16);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? mixHex(look.primary, look.secondary, 0.35)
        : i === 1 ? mixHex(look.secondary, look.primary, 0.25) : look.secondary;
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.8);
      ctx.lineWidth = Math.max(1.1, look.R * 0.035);
      ctx.stroke();
    }
  }
}

function drawSamuraiHelm(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  // Bowl.
  const bowl = cachedLinearGradient(ctx, 'kabuto', -hr * 0.8, -hr * 1.15, hr * 0.8, -hr * 0.1, [
    [0, lighten(look.primary, 0.45)],
    [0.4, look.primary],
    [0.8, mixHex(look.primary, look.secondary, 0.6)],
    [1, darken(look.secondary, 0.2)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.96, -hr * 0.24);
  ctx.quadraticCurveTo(-hr * 1.06, -hr * 1.04, 0, -hr * 1.06);
  ctx.quadraticCurveTo(hr * 1.06, -hr * 1.04, hr * 0.96, -hr * 0.24);
  ctx.quadraticCurveTo(0, -hr * 0.44, -hr * 0.96, -hr * 0.24);
  ctx.closePath();
  ctx.fillStyle = bowl;
  ctx.fill();
  outline(ctx, look, 0.06);
  // Bowl ribs.
  ctx.strokeStyle = withAlpha(WHITE, 0.35);
  ctx.lineWidth = Math.max(1, R * 0.03);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * hr * 0.08, -hr * 1.04);
    ctx.quadraticCurveTo(i * hr * 0.24, -hr * 0.72, i * hr * 0.4, -hr * 0.42);
    ctx.stroke();
  }
  // Brim (mabizashi) + gold trim.
  ctx.beginPath();
  ctx.moveTo(-hr * 1.02, -hr * 0.3);
  ctx.quadraticCurveTo(0, -hr * 0.62, hr * 1.02, -hr * 0.3);
  ctx.quadraticCurveTo(0, -hr * 0.4, -hr * 1.02, -hr * 0.3);
  ctx.closePath();
  ctx.fillStyle = mixHex(look.secondary, GOLD, 0.35);
  ctx.fill();
  ctx.strokeStyle = withAlpha(GOLD, 0.95);
  ctx.lineWidth = Math.max(1.6, R * 0.05);
  ctx.stroke();
  // Kuwagata: big golden crescent horns.
  const sway = Math.sin(time * 2.2) * 0.03;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(0, -hr * 0.92);
    ctx.rotate(sway);
    const g = cachedLinearGradient(ctx, 'kuwagata', 0, -hr * 0.8, s * hr * 1.2, -hr * 0.3, [
      [0, WHITE],
      [0.3, GOLD],
      [0.7, EMBER],
      [1, mixHex(EMBER, look.primary, 0.4)],
    ]);
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.12, hr * 0.02);
    ctx.quadraticCurveTo(s * hr * 0.42, -hr * 0.5, s * hr * 1.24, -hr * 0.86);
    ctx.quadraticCurveTo(s * hr * 0.92, -hr * 0.34, s * hr * 0.86, hr * 0.12);
    ctx.quadraticCurveTo(s * hr * 0.6, -hr * 0.1, s * hr * 0.2, hr * 0.14);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.9);
    ctx.lineWidth = Math.max(1.3, R * 0.045);
    ctx.stroke();
    ctx.restore();
  }
  // Center crest disc.
  ctx.fillStyle = mixHex(GOLD, WHITE, 0.2);
  ctx.beginPath();
  circlePath(ctx, 0, -hr * 0.84, hr * 0.16);
  ctx.fill();
  ctx.strokeStyle = withAlpha(look.secondary, 0.9);
  ctx.lineWidth = Math.max(1.2, R * 0.04);
  ctx.stroke();
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  circlePath(ctx, 0, -hr * 0.84, hr * 0.07);
  ctx.fill();
}

function drawWizardHat(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  const tilt = -0.14 + Math.sin(time * 1.3) * 0.025;
  ctx.save();
  ctx.translate(0, -hr * 0.34);
  ctx.rotate(tilt);
  ctx.translate(0, hr * 0.34);
  // Brim.
  const brim = cachedLinearGradient(ctx, 'wiz-brim', -hr * 1.5, -hr * 0.8, hr * 1.5, -hr * 0.1, [
    [0, lighten(look.primary, 0.3)],
    [0.5, look.primary],
    [1, darken(look.secondary, 0.15)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, -hr * 0.5, hr * 1.56, hr * 0.4, 0, 0, TAU);
  ctx.fillStyle = brim;
  ctx.fill();
  outline(ctx, look, 0.06);
  // Cone with bent tip.
  const tipSway = Math.sin(time * 2.1) * hr * 0.12;
  ctx.beginPath();
  ctx.moveTo(-hr * 0.62, -hr * 0.56);
  ctx.quadraticCurveTo(-hr * 0.42, -hr * 1.5, hr * 0.12 + tipSway, -hr * 2.02);
  ctx.quadraticCurveTo(hr * 0.56 + tipSway, -hr * 2.16, hr * 0.72 + tipSway, -hr * 1.84);
  ctx.quadraticCurveTo(hr * 0.44 + tipSway, -hr * 1.78, hr * 0.42, -hr * 1.3);
  ctx.quadraticCurveTo(hr * 0.5, -hr * 0.8, hr * 0.62, -hr * 0.56);
  ctx.closePath();
  const cone = cachedLinearGradient(ctx, 'wiz-cone', -hr * 0.5, -hr * 1.9, hr * 0.6, -hr * 0.5, [
    [0, lighten(look.primary, 0.35)],
    [0.45, look.primary],
    [1, look.secondary],
  ]);
  ctx.fillStyle = cone;
  ctx.fill();
  outline(ctx, look, 0.06);
  // Hat band + buckle.
  ctx.beginPath();
  ctx.moveTo(-hr * 0.62, -hr * 0.58);
  ctx.quadraticCurveTo(0, -hr * 0.36, hr * 0.62, -hr * 0.58);
  ctx.lineTo(hr * 0.56, -hr * 0.8);
  ctx.quadraticCurveTo(0, -hr * 0.58, -hr * 0.56, -hr * 0.8);
  ctx.closePath();
  ctx.fillStyle = withAlpha(mixHex(GOLD, EMBER, 0.25), 0.95);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.6);
  ctx.lineWidth = Math.max(1.1, R * 0.032);
  ctx.stroke();
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.66, hr * 0.12, hr * 0.15);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1.1, R * 0.03);
  ctx.stroke();
  // Moon & star embroidery.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = withAlpha(look.gem, 0.9);
  ctx.beginPath();
  starPath(ctx, -hr * 0.12, -hr * 1.24, 4, hr * 0.12, hr * 0.04, 0.3);
  ctx.fill();
  ctx.beginPath();
  starPath(ctx, hr * 0.16, -hr * 1.56, 4, hr * 0.09, hr * 0.03, 0.9);
  ctx.fill();
  drawGlow(ctx, hr * 0.4 + tipSway, -hr * 1.98, R * 0.36, look.gem, 0.7 + Math.sin(time * 4) * 0.1);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  starPath(ctx, hr * 0.5 + tipSway, -hr * 2.0, 5, hr * 0.14, hr * 0.055, time * 1.2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  // Pale hair tufts peeking out by the ears.
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * hr * 0.86, -hr * 0.2);
    ctx.quadraticCurveTo(s * hr * 1.2, hr * 0.12, s * hr * 1.02, hr * 0.58);
    ctx.quadraticCurveTo(s * hr * 0.94, hr * 0.3, s * hr * 0.78, hr * 0.16);
    ctx.closePath();
    ctx.fillStyle = withAlpha(mixHex(ICE, look.primary, 0.25), 0.95);
    ctx.fill();
    ctx.strokeStyle = withAlpha(look.trail, 0.7);
    ctx.lineWidth = Math.max(1.1, R * 0.035);
    ctx.stroke();
  }
}

function drawHolyHelm(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  // Wing ornaments at the temples.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const flap = Math.sin(time * 3 + i * 0.7 + s) * 0.05;
      ctx.save();
      ctx.translate(s * hr * 0.72, -hr * (0.3 + i * 0.2));
      ctx.rotate(s * (-0.5 + i * 0.28 + flap));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * hr * 0.5, -hr * 0.26, s * hr * 0.94, -hr * 0.1);
      ctx.quadraticCurveTo(s * hr * 0.5, hr * 0.02, 0, hr * 0.16);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? WHITE : withAlpha(mixHex(GOLD, WHITE, 0.35), 0.95);
      ctx.fill();
      ctx.strokeStyle = withAlpha(GOLD, 0.9);
      ctx.lineWidth = Math.max(1.1, R * 0.035);
      ctx.stroke();
      ctx.restore();
    }
  }
  // Golden open-face dome.
  const dome = cachedLinearGradient(ctx, 'holy-helm', -hr * 0.8, -hr * 1.16, hr * 0.8, -hr * 0.1, [
    [0, WHITE],
    [0.3, lighten(GOLD, 0.25)],
    [0.64, GOLD],
    [1, mixHex(GOLD, look.secondary, 0.45)],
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
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.6, R * 0.05);
  ctx.stroke();
  // Crest ridge + diamond gems along the band.
  ctx.strokeStyle = withAlpha(WHITE, 0.8);
  ctx.lineWidth = Math.max(1.4, R * 0.045);
  ctx.beginPath();
  ctx.moveTo(0, -hr * 1.08);
  ctx.lineTo(0, -hr * 0.36);
  ctx.stroke();
  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = i === 0 ? CYANISH : look.gem;
    ctx.beginPath();
    diamondPath(ctx, i * hr * 0.34, -hr * 0.46 - (i === 0 ? hr * 0.14 : 0), hr * 0.09, hr * 0.12);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.8);
    ctx.lineWidth = Math.max(1, R * 0.03);
    ctx.stroke();
  }
}

function drawHoodRim(ctx: Ctx, look: Look, hr: number): void {
  const { R } = look;
  // Cloth rim framing the face opening.
  ctx.save();
  ctx.strokeStyle = mixHex(look.secondary, look.primary, 0.3);
  ctx.lineWidth = hr * 0.18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, hr * 0.04, hr * 1.06, hr * 1.0, 0, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(look.trail, 0.75);
  ctx.lineWidth = Math.max(1.4, R * 0.045);
  ctx.beginPath();
  ctx.ellipse(0, hr * 0.04, hr * 1.15, hr * 1.09, 0, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  // Forehead shadow cast by the hood.
  const shade = cachedLinearGradient(ctx, 'hood-shade', 0, -hr * 0.95, 0, -hr * 0.2, [
    [0, withAlpha(VOID, 0.55)],
    [1, withAlpha(VOID, 0)],
  ]);
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.ellipse(0, -hr * 0.2, hr * 0.9, hr * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Small glowing runes on the hood.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = withAlpha(look.gem, 0.8);
    ctx.beginPath();
    starPath(ctx, i * hr * 0.44, -hr * 1.12 + Math.abs(i) * hr * 0.14, 4, hr * 0.09, hr * 0.03, look.time * 0.6 + i);
    ctx.fill();
  }
  ctx.restore();
}

function drawAssassinScarf(ctx: Ctx, look: Look, hr: number): void {
  const { R, time } = look;
  // Spiky hair tufts on top.
  for (let i = -1; i <= 1; i++) {
    const sway = Math.sin(time * 4 + i) * hr * 0.05;
    ctx.beginPath();
    ctx.moveTo(i * hr * 0.34 - hr * 0.16, -hr * 0.72);
    ctx.quadraticCurveTo(i * hr * 0.5 + sway, -hr * 1.14, i * hr * 0.52 + sway * 1.6, -hr * 1.34 + Math.abs(i) * hr * 0.14);
    ctx.quadraticCurveTo(i * hr * 0.52, -hr * 1.0, i * hr * 0.34 + hr * 0.18, -hr * 0.72);
    ctx.closePath();
    ctx.fillStyle = mixHex(look.primary, look.secondary, 0.25);
    ctx.fill();
    outline(ctx, look, 0.045, 0.8);
  }
  // Headband plate.
  ctx.fillStyle = mixHex(look.secondary, GOLD, 0.25);
  roundRect(ctx, -hr * 0.86, -hr * 0.44, hr * 1.72, hr * 0.17, hr * 0.08);
  ctx.fill();
  ctx.strokeStyle = withAlpha(look.trail, 0.8);
  ctx.lineWidth = Math.max(1.2, R * 0.04);
  ctx.stroke();
  ctx.fillStyle = look.gem;
  ctx.beginPath();
  diamondPath(ctx, 0, -hr * 0.36, hr * 0.09, hr * 0.12);
  ctx.fill();
  // Face scarf (mask) wrapping the lower face.
  const cloth = cachedLinearGradient(ctx, 'assassin-mask', 0, hr * 0.1, 0, hr * 0.86, [
    [0, mixHex(look.secondary, look.primary, 0.45)],
    [0.5, look.secondary],
    [1, darken(look.secondary, 0.35)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-hr * 1.02, hr * 0.1);
  ctx.quadraticCurveTo(0, hr * 0.28, hr * 1.02, hr * 0.1);
  ctx.quadraticCurveTo(hr * 1.04, hr * 0.72, hr * 0.5, hr * 0.92);
  ctx.quadraticCurveTo(0, hr * 1.06, -hr * 0.5, hr * 0.92);
  ctx.quadraticCurveTo(-hr * 1.04, hr * 0.72, -hr * 1.02, hr * 0.1);
  ctx.closePath();
  ctx.fillStyle = cloth;
  ctx.fill();
  outline(ctx, look, 0.055, 0.9);
  // Neon accent line + fold.
  ctx.strokeStyle = withAlpha(look.gem, 0.85);
  ctx.lineWidth = Math.max(1.4, R * 0.045);
  ctx.beginPath();
  ctx.moveTo(-hr * 0.82, hr * 0.36);
  ctx.quadraticCurveTo(0, hr * 0.52, hr * 0.82, hr * 0.36);
  ctx.stroke();
  // Tied knot at the side.
  ctx.fillStyle = mixHex(look.primary, look.secondary, 0.35);
  ctx.beginPath();
  circlePath(ctx, hr * 0.94, hr * 0.48, hr * 0.15);
  ctx.fill();
  ctx.strokeStyle = withAlpha(look.trail, 0.85);
  ctx.lineWidth = Math.max(1.2, R * 0.04);
  ctx.stroke();
}

// ── Face: big sparkling eyes, blink, pupil tracking, blush, expressive mouth ──
function drawFace(ctx: Ctx, look: Look, hr: number): void {
  const { mood, blink, lookX, lookY, R } = look;
  const shape = look.evo.shape;
  const eyeX = hr * 0.4;
  const eyeY = hr * 0.1 + (shape === 'reaper' ? hr * 0.04 : 0);
  const eyeR = hr * 0.225;
  const surprised = mood === 'surprised';
  const angry = mood === 'attack';
  const excited = mood === 'excited' || mood === 'happy';
  let openY = 1;
  if (surprised) openY = 1.16;
  else if (angry) openY = 0.78;
  else if (excited) openY = 1.04;
  const eyeOpen = Math.max(0.06, blink * openY);
  const ink = darken(look.secondary, 0.3);
  const pusX = lookX;

  // Reaper: soft glowing eyes inside the hood.
  if (shape === 'reaper') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, -eyeX, eyeY, R * 0.3, look.gem, 0.25);
    drawGlow(ctx, eyeX, eyeY, R * 0.3, look.gem, 0.25);
    ctx.restore();
  }

  for (const s of [-1, 1] as const) {
    const ex = s * eyeX;
    const eRes = eyeR * 0.92;
    const eVer = eyeR * 1.08 * eyeOpen;
    // Eye white + clip.
    ctx.save();
    ctx.translate(ex, eyeY);
    ctx.beginPath();
    ctx.ellipse(0, 0, eRes, Math.max(0.5, eVer), 0, 0, TAU);
    const white = cachedLinearGradient(ctx, 'eye-white', 0, -eyeR, 0, eyeR, [
      [0, WHITE],
      [0.62, mixHex(WHITE, look.gem, 0.12)],
      [1, mixHex(ICE, look.gem, 0.35)],
    ]);
    ctx.fillStyle = white;
    ctx.fill();
    ctx.strokeStyle = withAlpha(ink, 0.85);
    ctx.lineWidth = Math.max(1.3, R * 0.04);
    ctx.stroke();
    ctx.save();
    ctx.clip();
    // Iris.
    const irisR = eyeR * (surprised ? 0.64 : 0.7);
    const ix = pusX;
    const iy = lookY + (surprised ? -eyeR * 0.06 : 0);
    const iris = cachedRadialGradient(ctx, 'iris', ix - irisR * 0.25, iy - irisR * 0.3, irisR * 0.1, ix, iy, irisR, [
      [0, lighten(look.gem, 0.25)],
      [0.55, look.gem],
      [0.85, mixHex(look.gem, look.primary, 0.55)],
      [1, darken(look.primary, 0.35)],
    ]);
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(ix, iy, irisR, 0, TAU);
    ctx.fill();
    // Pupil.
    ctx.fillStyle = withAlpha(INK, 0.96);
    ctx.beginPath();
    ctx.ellipse(ix, iy + irisR * 0.04, irisR * 0.5, irisR * (angry ? 0.42 : 0.56), 0, 0, TAU);
    ctx.fill();
    // Lower iris glow crescent.
    ctx.strokeStyle = withAlpha(lighten(look.gem, 0.5), 0.7);
    ctx.lineWidth = Math.max(1, R * 0.03);
    ctx.beginPath();
    ctx.arc(ix, iy, irisR * 0.72, Math.PI * 0.16, Math.PI * 0.84);
    ctx.stroke();
    // Catchlights.
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(ix - irisR * 0.34, iy - irisR * 0.38, irisR * 0.34, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + irisR * 0.34, iy + irisR * 0.32, irisR * 0.17, 0, TAU);
    ctx.fill();
    if (excited) {
      // Twinkle star in the eye.
      ctx.fillStyle = withAlpha(WHITE, 0.92);
      ctx.beginPath();
      starPath(ctx, ix + irisR * 0.2, iy - irisR * 0.16, 4, irisR * 0.3, irisR * 0.1, 0.4);
      ctx.fill();
    }
    ctx.restore();
    // Upper lash line for a cuter anime eye.
    ctx.strokeStyle = withAlpha(ink, 0.9);
    ctx.lineWidth = Math.max(1.6, R * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 0, eRes * 1.02, Math.max(0.6, eVer * 1.02), 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    // Little lash flick at the outer corner.
    ctx.beginPath();
    ctx.moveTo(s * eRes * 0.96, -eVer * 0.5);
    ctx.lineTo(s * eRes * 1.26, -eVer * 0.74);
    ctx.stroke();
    ctx.restore();

    // Eyebrows.
    const browY = eyeY - eyeR * 1.48;
    ctx.strokeStyle = withAlpha(ink, 0.92);
    ctx.lineWidth = Math.max(1.6, R * 0.055);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (angry) {
      ctx.moveTo(ex - s * eyeR * 0.95, browY - eyeR * 0.22);
      ctx.lineTo(ex + s * eyeR * 0.82, browY + eyeR * 0.5);
    } else if (surprised) {
      ctx.moveTo(ex - s * eyeR * 0.8, browY - eyeR * 0.5);
      ctx.quadraticCurveTo(ex, browY - eyeR * 0.95, ex + s * eyeR * 0.8, browY - eyeR * 0.5);
    } else if (shape === 'sage') {
      // Bushy pale sage brows.
      ctx.strokeStyle = withAlpha(mixHex(ICE, look.primary, 0.25), 0.95);
      ctx.lineWidth = Math.max(2.4, R * 0.085);
      ctx.moveTo(ex - s * eyeR * 0.7, browY + eyeR * 0.2);
      ctx.quadraticCurveTo(ex, browY - eyeR * 0.35, ex + s * eyeR * 0.85, browY + eyeR * 0.1);
    } else {
      ctx.moveTo(ex - s * eyeR * 0.66, browY + eyeR * 0.12);
      ctx.quadraticCurveTo(ex, browY - eyeR * 0.3, ex + s * eyeR * 0.72, browY + eyeR * 0.08);
    }
    ctx.stroke();
  }

  // Blush (stronger when happy/excited).
  const blushA = excited ? 0.55 : angry ? 0.22 : 0.36;
  for (const s of [-1, 1] as const) {
    const bx = s * hr * 0.68;
    const by = hr * 0.36;
    ctx.save();
    ctx.globalCompositeOperation = mood === 'calm' ? 'source-over' : 'lighter';
    ctx.fillStyle = withAlpha(PINK, blushA);
    ctx.beginPath();
    ctx.ellipse(bx, by, hr * 0.17, hr * 0.095, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.55);
    ctx.lineWidth = Math.max(1, R * 0.028);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(bx + i * hr * 0.07 + hr * 0.02, by - hr * 0.035);
      ctx.lineTo(bx + i * hr * 0.07 - hr * 0.02, by + hr * 0.035);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Mask covers the mouth for the assassin and (partially) reaper.
  if (shape === 'assassin') return;

  // Mouth.
  const my = hr * 0.5;
  const mouthInk = withAlpha(darken(look.secondary, 0.42), 0.95);
  const mouthFill = mixHex(BLOOD, VOID, 0.55);
  if (mood === 'surprised') {
    ctx.fillStyle = mouthFill;
    ctx.beginPath();
    ctx.ellipse(0, my + hr * 0.02, hr * 0.085, hr * 0.105, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.4, R * 0.045);
    ctx.stroke();
    // Sweat drop.
    ctx.fillStyle = withAlpha(ICE, 0.9);
    ctx.beginPath();
    ctx.moveTo(hr * 0.86, -hr * 0.18);
    ctx.quadraticCurveTo(hr * 1.0, hr * 0.04, hr * 0.86, hr * 0.1);
    ctx.quadraticCurveTo(hr * 0.72, hr * 0.04, hr * 0.86, -hr * 0.18);
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.8);
    ctx.lineWidth = Math.max(1, R * 0.03);
    ctx.stroke();
  } else if (mood === 'attack') {
    // Open battle shout with fang.
    ctx.beginPath();
    ctx.moveTo(-hr * 0.2, my - hr * 0.1);
    ctx.quadraticCurveTo(0, my - hr * 0.16, hr * 0.2, my - hr * 0.1);
    ctx.quadraticCurveTo(hr * 0.24, my + hr * 0.18, 0, my + hr * 0.22);
    ctx.quadraticCurveTo(-hr * 0.24, my + hr * 0.18, -hr * 0.2, my - hr * 0.1);
    ctx.closePath();
    ctx.fillStyle = mouthFill;
    ctx.fill();
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.5, R * 0.05);
    ctx.stroke();
    // Tongue + top teeth + fang.
    ctx.save();
    ctx.clip();
    fillEllipse(ctx, 0, my + hr * 0.16, hr * 0.14, hr * 0.09, withAlpha(PINK, 0.9));
    ctx.fillStyle = WHITE;
    ctx.fillRect(-hr * 0.18, my - hr * 0.14, hr * 0.12, hr * 0.09);
    ctx.fillRect(hr * 0.06, my - hr * 0.14, hr * 0.12, hr * 0.09);
    ctx.restore();
    // Fang.
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.moveTo(hr * 0.1, my - hr * 0.09);
    ctx.lineTo(hr * 0.17, my + hr * 0.03);
    ctx.lineTo(hr * 0.04, my - hr * 0.07);
    ctx.closePath();
    ctx.fill();
  } else if (mood === 'excited' || mood === 'happy') {
    // Wide open happy smile.
    const big = mood === 'excited' ? 1.18 : 1;
    ctx.beginPath();
    ctx.moveTo(-hr * 0.19 * big, my - hr * 0.06);
    ctx.quadraticCurveTo(0, my - hr * 0.02, hr * 0.19 * big, my - hr * 0.06);
    ctx.quadraticCurveTo(hr * 0.22 * big, my + hr * 0.2 * big, 0, my + hr * 0.24 * big);
    ctx.quadraticCurveTo(-hr * 0.22 * big, my + hr * 0.2 * big, -hr * 0.19 * big, my - hr * 0.06);
    ctx.closePath();
    ctx.fillStyle = mouthFill;
    ctx.fill();
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.4, R * 0.045);
    ctx.stroke();
    ctx.save();
    ctx.clip();
    fillEllipse(ctx, 0, my + hr * 0.17 * big, hr * 0.13 * big, hr * 0.08 * big, withAlpha(PINK, 0.95));
    ctx.restore();
    // Fang for cheeky shapes.
    if (shape === 'imp' || shape === 'dragon' || shape === 'cat') {
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.moveTo(hr * 0.08, my - hr * 0.04);
      ctx.lineTo(hr * 0.15, my + hr * 0.08);
      ctx.lineTo(hr * 0.02, my - hr * 0.02);
      ctx.closePath();
      ctx.fill();
    }
  } else if (shape === 'cat') {
    // ":3" cat mouth.
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.5, R * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-hr * 0.085, my, hr * 0.085, 0.05 * Math.PI, 0.95 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hr * 0.085, my, hr * 0.085, 0.05 * Math.PI, 0.95 * Math.PI);
    ctx.stroke();
  } else if (shape === 'bunny') {
    // Smile + two front teeth.
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.5, R * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, my - hr * 0.02, hr * 0.12, 0.14 * Math.PI, 0.86 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = WHITE;
    roundRect(ctx, -hr * 0.07, my + hr * 0.065, hr * 0.06, hr * 0.1, hr * 0.02);
    ctx.fill();
    roundRect(ctx, hr * 0.01, my + hr * 0.065, hr * 0.06, hr * 0.1, hr * 0.02);
    ctx.fill();
    ctx.strokeStyle = withAlpha(mouthInk, 0.6);
    ctx.lineWidth = Math.max(1, R * 0.025);
    roundRect(ctx, -hr * 0.07, my + hr * 0.065, hr * 0.14, hr * 0.1, hr * 0.02);
    ctx.stroke();
  } else if (shape === 'reaper') {
    // Stitched little grin.
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.5, R * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hr * 0.14, my + hr * 0.02);
    ctx.quadraticCurveTo(0, my + hr * 0.1, hr * 0.14, my + hr * 0.02);
    ctx.stroke();
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * hr * 0.08, my + hr * 0.035);
      ctx.lineTo(i * hr * 0.08, my + hr * 0.075);
      ctx.stroke();
    }
  } else if (shape === 'samurai') {
    // Determined little mouth.
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.6, R * 0.052);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hr * 0.13, my + hr * 0.04);
    ctx.quadraticCurveTo(0, my - hr * 0.02, hr * 0.13, my + hr * 0.04);
    ctx.stroke();
  } else {
    // Gentle smile / tiny fang.
    ctx.strokeStyle = mouthInk;
    ctx.lineWidth = Math.max(1.5, R * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, my - hr * 0.04, hr * 0.12, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
    if (shape === 'imp' || shape === 'dragon') {
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.moveTo(hr * 0.06, my + hr * 0.05);
      ctx.lineTo(hr * 0.12, my + hr * 0.15);
      ctx.lineTo(hr * 0.0, my + hr * 0.055);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Cat whiskers.
  if (shape === 'cat') {
    ctx.strokeStyle = withAlpha(WHITE, 0.7);
    ctx.lineWidth = Math.max(1.1, R * 0.032);
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.66, hr * (0.36 + i * 0.11));
        ctx.lineTo(s * hr * (1.12 + i * 0.04), hr * (0.28 + i * 0.17));
        ctx.stroke();
      }
    }
  }
  // Sage's tiny white moustache.
  if (shape === 'sage') {
    ctx.strokeStyle = withAlpha(mixHex(ICE, WHITE, 0.4), 0.95);
    ctx.lineWidth = Math.max(2.2, R * 0.075);
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, my + hr * 0.06);
      ctx.quadraticCurveTo(s * hr * 0.16, my + hr * 0.02, s * hr * 0.3, my + hr * 0.16);
      ctx.stroke();
    }
  }
  void tierUnused;
}

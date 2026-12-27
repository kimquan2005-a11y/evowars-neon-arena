import type { WeaponKind } from '../shared/evolution';
import { CYAN, EMBER, GOLD, ICE, MAGENTA, NIGHT, TOXIC, VIOLET, WHITE, darken, lighten, mixHex, withAlpha } from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, fillPolygon, roundRect,
} from './RenderUtils';
import { drawTwinkle, lineColor, refinedLineWidth, starPath } from './chibiShared';

/**
 * High-craft procedural fantasy weapons. Canvas is translated to the hand pivot and
 * rotated so "forward" points along -y. `R` is the tier body radius, `glow` 0..1
 * scales bloom & ornate brilliance with evolution tier.
 */
export function drawWeapon(
  ctx: CanvasRenderingContext2D,
  kind: WeaponKind,
  R: number,
  color: string,
  accent: string,
  glow: number,
  time: number,
  secondary: string = NIGHT,
): void {
  // Subtle volumetric aura trailing from the blade tip.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.35, R * (1.12 + glow * 0.58), color, 0.14 + glow * 0.2);
  drawGlow(ctx, 0, -R * 2.25, R * (0.64 + glow * 0.22), accent, 0.18 + glow * 0.24);
  ctx.restore();

  switch (kind) {
    case 'wand': drawWand(ctx, R, color, accent, secondary, glow, time); break;
    case 'foxFlame': drawFoxFlame(ctx, R, color, accent, secondary, time); break;
    case 'bunnySword': drawBunnySword(ctx, R, color, accent, secondary); break;
    case 'knightSword': drawKnightSword(ctx, R, color, accent, secondary, glow); break;
    case 'dualBlades': drawDualBlades(ctx, R, color, accent, secondary, time); break;
    case 'shurikenFan': drawShurikenFan(ctx, R, color, accent, secondary, time); break;
    case 'katana': drawKatana(ctx, R, color, accent, secondary); break;
    case 'odachi': drawOdachi(ctx, R, color, accent, secondary, glow); break;
    case 'crystalStaff': drawCrystalStaff(ctx, R, color, accent, secondary, time); break;
    case 'spellGrimoire': drawSpellGrimoire(ctx, R, color, accent, secondary, time); break;
    case 'twinRevolverBlades': drawTwinRevolverBlades(ctx, R, color, accent, secondary, time); break;
    case 'valkyrieLance': drawValkyrieLance(ctx, R, color, accent, secondary, glow); break;
    case 'holySword': drawHolySword(ctx, R, color, accent, secondary, glow, time); break;
    case 'scythe': drawScythe(ctx, R, color, accent, secondary, glow, time); break;
    case 'eclipseGreatsword': drawEclipseGreatsword(ctx, R, color, accent, secondary, glow, time); break;
    case 'astralChakram': drawAstralChakram(ctx, R, color, accent, secondary, time); break;
    case 'dragonFang': drawDragonFang(ctx, R, color, accent, secondary, time); break;
    case 'phoenixHalberd': drawPhoenixHalberd(ctx, R, color, accent, secondary, time); break;
    case 'starBreaker': drawStarBreaker(ctx, R, color, accent, secondary, glow, time); break;
    case 'cosmic': drawCosmic(ctx, R, color, accent, secondary, glow, time); break;
  }
}

type Ctx = CanvasRenderingContext2D;

/** Wrapped leather/silk grip with metallic end-rings + faceted pommel jewel. */
function grip(ctx: Ctx, R: number, len: number, width: number, color: string, secondary: string, accent: string): void {
  const gripDark = darken(secondary, 0.34);
  const g = cachedLinearGradient(ctx, 'grip', -width, 0, width, 0, [
    [0, darken(gripDark, 0.25)],
    [0.35, mixHex(gripDark, color, 0.24)],
    [0.72, gripDark],
    [1, darken(gripDark, 0.32)],
  ]);
  ctx.fillStyle = g;
  roundRect(ctx, -width / 2, -len, width, len, width * 0.42);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, color, 0.88);
  ctx.lineWidth = refinedLineWidth(R, 0.028);
  ctx.stroke();

  // Diagonal metallic/gold cord wrap.
  ctx.strokeStyle = withAlpha(mixHex(color, GOLD, 0.32), 0.62);
  ctx.lineWidth = Math.max(0.9, width * 0.14);
  const bands = Math.max(2, Math.floor(len / (width * 0.85)));
  for (let i = 1; i <= bands; i++) {
    const y = -len + (len * i) / (bands + 1);
    ctx.beginPath();
    ctx.moveTo(-width * 0.44, y + width * 0.16);
    ctx.lineTo(width * 0.44, y - width * 0.16);
    ctx.stroke();
  }

  // Faceted pommel cap + glowing jewel.
  const pomR = width * 0.68;
  ctx.fillStyle = mixHex(GOLD, color, 0.32);
  ctx.beginPath();
  ctx.arc(0, R * 0.1, pomR, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, GOLD, 0.86);
  ctx.lineWidth = refinedLineWidth(R, 0.025);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, R * 0.1, pomR * 0.56, 0, TAU);
  ctx.fill();
  ctx.fillStyle = withAlpha(WHITE, 0.85);
  ctx.beginPath();
  ctx.arc(-pomR * 0.18, R * 0.07, pomR * 0.22, 0, TAU);
  ctx.fill();
}

/** Tapered double-bevel metallic/crystal blade with left shadow plane & right specular plane. */
function blade(
  ctx: Ctx,
  R: number,
  baseY: number, tipY: number,
  halfW: number, tipW: number,
  color: string, accent: string, edgeColor: string,
  secondary: string,
): void {
  const len = baseY - tipY;
  const gLeft = cachedLinearGradient(ctx, 'blade-l', -halfW, baseY, 0, tipY, [
    [0, darken(mixHex(color, secondary, 0.48), 0.22)],
    [0.45, mixHex(color, secondary, 0.22)],
    [1, mixHex(accent, color, 0.45)],
  ]);
  const gRight = cachedLinearGradient(ctx, 'blade-r', 0, baseY, halfW, tipY, [
    [0, mixHex(color, ICE, 0.2)],
    [0.4, lighten(color, 0.28)],
    [0.82, mixHex(accent, WHITE, 0.52)],
    [1, WHITE],
  ]);

  // Left bevel half (shadow plane).
  ctx.beginPath();
  ctx.moveTo(-halfW, baseY);
  ctx.quadraticCurveTo(-halfW * 1.06, baseY - len * 0.5, -tipW, tipY + R * 0.12);
  ctx.lineTo(0, tipY);
  ctx.lineTo(0, baseY + R * 0.05);
  ctx.closePath();
  ctx.fillStyle = gLeft;
  ctx.fill();

  // Right bevel half (lit specular plane).
  ctx.beginPath();
  ctx.moveTo(0, baseY + R * 0.05);
  ctx.lineTo(0, tipY);
  ctx.lineTo(tipW, tipY + R * 0.12);
  ctx.quadraticCurveTo(halfW * 1.06, baseY - len * 0.5, halfW, baseY);
  ctx.closePath();
  ctx.fillStyle = gRight;
  ctx.fill();

  // Refined outer edge line.
  ctx.beginPath();
  ctx.moveTo(-halfW, baseY);
  ctx.quadraticCurveTo(-halfW * 1.06, baseY - len * 0.5, -tipW, tipY + R * 0.12);
  ctx.lineTo(0, tipY);
  ctx.lineTo(tipW, tipY + R * 0.12);
  ctx.quadraticCurveTo(halfW * 1.06, baseY - len * 0.5, halfW, baseY);
  ctx.quadraticCurveTo(0, baseY + R * 0.08, -halfW, baseY);
  ctx.closePath();
  ctx.strokeStyle = lineColor(secondary, color, 0.82);
  ctx.lineWidth = refinedLineWidth(R, 0.032);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Sharp luminous edge + center ridge highlight.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(edgeColor, 0.82);
  ctx.lineWidth = Math.max(1.0, R * 0.026);
  ctx.beginPath();
  ctx.moveTo(halfW * 0.92, baseY - R * 0.06);
  ctx.quadraticCurveTo(halfW * 0.98, baseY - len * 0.5, 0, tipY);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(WHITE, 0.65);
  ctx.lineWidth = Math.max(0.9, R * 0.022);
  ctx.beginPath();
  ctx.moveTo(0, baseY - R * 0.05);
  ctx.lineTo(0, tipY + R * 0.06);
  ctx.stroke();
  ctx.restore();
}

/** Sculpted gilded crossguard with swept quillions & beveled jewel mount. */
function guard(
  ctx: Ctx,
  R: number,
  y: number,
  halfW: number,
  thickness: number,
  color: string,
  accent: string,
  secondary: string,
  wings = false,
): void {
  const g = cachedLinearGradient(ctx, 'guard-metal', 0, y - thickness, 0, y + thickness, [
    [0, lighten(mixHex(GOLD, color, 0.35), 0.35)],
    [0.45, mixHex(GOLD, color, 0.25)],
    [1, darken(mixHex(GOLD, secondary, 0.5), 0.25)],
  ]);
  if (wings) {
    for (const s of [-1, 1] as const) {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, y + thickness * 0.52);
      ctx.lineTo(s * halfW * 0.65, y + thickness * 0.45);
      ctx.quadraticCurveTo(s * halfW * 1.48, y - thickness * 1.8, s * halfW * 1.32, y - thickness * 2.15);
      ctx.quadraticCurveTo(s * halfW * 1.05, y - thickness * 0.5, s * halfW * 0.55, y - thickness * 0.46);
      ctx.lineTo(0, y - thickness * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = lineColor(secondary, GOLD, 0.85);
      ctx.lineWidth = refinedLineWidth(R, 0.028);
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
  ctx.fillStyle = g;
  roundRect(ctx, -halfW, y - thickness * 0.48, halfW * 2, thickness * 0.96, thickness * 0.46);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, GOLD, 0.88);
  ctx.lineWidth = refinedLineWidth(R, 0.028);
  ctx.stroke();
  ctx.fillStyle = withAlpha(WHITE, 0.42);
  roundRect(ctx, -halfW * 0.78, y - thickness * 0.36, halfW * 1.56, thickness * 0.24, thickness * 0.12);
  ctx.fill();
  void accent;
}

// ── 1. Imp: glowing crystal-star wand ────────────────────────────────────────
function drawWand(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  const w = R * 0.115;
  grip(ctx, R, R * 0.82, w, color, secondary, accent);
  // Sculpted pale twisted shaft with gold collar.
  ctx.strokeStyle = mixHex(WHITE, color, 0.32);
  ctx.lineWidth = w * 0.76;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.78);
  ctx.bezierCurveTo(R * 0.14, -R * 0.96, -R * 0.12, -R * 1.18, 0, -R * 1.38);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  roundRect(ctx, -w * 0.82, -R * 0.86, w * 1.64, R * 0.12, R * 0.05);
  ctx.fill();

  const cy = -R * 1.64;
  // Twin delicate orbiting stardust arc.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(color, 0.75);
  ctx.lineWidth = Math.max(1.0, R * 0.032);
  ctx.beginPath();
  ctx.ellipse(0, cy, R * 0.62, R * 0.24, time * 1.8, 0, Math.PI * 1.35);
  ctx.stroke();
  ctx.restore();

  // Faceted glowing star tip.
  const outer = R * 0.44;
  const inner = R * 0.18;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? outer : inner;
    pts.push([Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  const g = cachedRadialGradient(ctx, 'wand-star', -R * 0.08, cy - R * 0.1, R * 0.03, 0, cy, outer, [
    [0, WHITE], [0.38, accent], [0.82, color], [1, mixHex(color, secondary, 0.35)],
  ]);
  ctx.lineJoin = 'round';
  fillPolygon(ctx, pts, g);
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1.0, R * 0.03);
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, cy, R * (0.78 + glow * 0.3), accent, 0.56 + Math.sin(time * 5) * 0.08);
  drawTwinkle(ctx, 0, cy, R * 0.34, WHITE, 0.92, time * 0.7);
  ctx.restore();
}

// ── 2. Cat Spirit: fox-fire spirit flameblade ────────────────────────────────
function drawFoxFlame(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.88, R * 0.11, color, secondary, accent);
  const tipY = -R * 2.38;
  const sway = Math.sin(time * 6) * R * 0.075;
  const gOuter = cachedLinearGradient(ctx, 'foxflame-out', 0, -R * 0.76, 0, tipY, [
    [0, mixHex(secondary, EMBER, 0.45)],
    [0.32, color],
    [0.75, accent],
    [1, WHITE],
  ]);
  // Fox-head flame guard.
  for (const s of [-1, 1] as const) {
    ctx.fillStyle = mixHex(GOLD, EMBER, 0.35);
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.72);
    ctx.quadraticCurveTo(s * R * 0.58, -R * 1.02, s * R * 0.56, -R * 0.56);
    ctx.quadraticCurveTo(s * R * 0.28, -R * 0.66, 0, -R * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = lineColor(secondary, EMBER, 0.72);
    ctx.lineWidth = refinedLineWidth(R, 0.025);
    ctx.stroke();
  }
  // Swirling layered fox-fire blade.
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.78);
  ctx.bezierCurveTo(R * 0.56, -R * 1.06, R * 0.48 + sway, -R * 1.72, sway, tipY);
  ctx.bezierCurveTo(-R * 0.44 + sway, -R * 1.7, -R * 0.52, -R * 1.06, 0, -R * 0.78);
  ctx.closePath();
  ctx.fillStyle = gOuter;
  ctx.fill();
  ctx.strokeStyle = withAlpha(lighten(accent, 0.35), 0.85);
  ctx.lineWidth = Math.max(1.0, R * 0.032);
  ctx.stroke();

  // Inner spirit core flame.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = withAlpha(WHITE, 0.85);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.02);
  ctx.quadraticCurveTo(R * 0.2, -R * 1.54, sway * 0.65, -R * 2.05);
  ctx.quadraticCurveTo(-R * 0.18, -R * 1.54, 0, -R * 1.02);
  ctx.fill();
  drawGlow(ctx, sway * 0.45, -R * 1.62, R * 0.78, EMBER, 0.46 + Math.sin(time * 7) * 0.1);
  // Tiny floating spirit wisp ember.
  drawGlow(ctx, -R * 0.38 + Math.sin(time * 4) * R * 0.06, -R * 1.85 - ((time * R * 0.4) % (R * 0.4)), R * 0.18, GOLD, 0.65);
  ctx.restore();
}

// ── 3. Bunny Warrior: faceted rose-crystal blade ─────────────────────────────
function drawBunnySword(ctx: Ctx, R: number, color: string, accent: string, secondary: string): void {
  grip(ctx, R, R * 0.72, R * 0.12, color, secondary, accent);
  blade(ctx, R, -R * 0.7, -R * 2.0, R * 0.28, R * 0.1, color, accent, mixHex(WHITE, accent, 0.5), secondary);
  // Subtle crystal diamond inlay.
  ctx.fillStyle = withAlpha(WHITE, 0.72);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.15);
  ctx.lineTo(R * 0.09, -R * 1.32);
  ctx.lineTo(0, -R * 1.49);
  ctx.lineTo(-R * 0.09, -R * 1.32);
  ctx.closePath();
  ctx.fill();
  // Gilded heart guard + jewel.
  const gy = -R * 0.68;
  ctx.fillStyle = cachedLinearGradient(ctx, 'bunny-guard', 0, gy - R * 0.35, 0, gy + R * 0.18, [
    [0, WHITE], [0.45, mixHex(color, GOLD, 0.35)], [1, darken(color, 0.25)],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, gy + R * 0.18);
  ctx.bezierCurveTo(-R * 0.56, gy - R * 0.1, -R * 0.38, gy - R * 0.44, 0, gy - R * 0.16);
  ctx.bezierCurveTo(R * 0.38, gy - R * 0.44, R * 0.56, gy - R * 0.1, 0, gy + R * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha(GOLD, 0.9);
  ctx.lineWidth = Math.max(1.0, R * 0.032);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, gy - R * 0.12, R * 0.09, 0, TAU);
  ctx.fill();
  // Flowing ribbon at pommel.
  ctx.strokeStyle = withAlpha(lighten(color, 0.2), 0.9);
  ctx.lineWidth = Math.max(1.2, R * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(R * 0.04, R * 0.12);
  ctx.quadraticCurveTo(R * 0.38, R * 0.28, R * 0.32, R * 0.54);
  ctx.stroke();
}

// ── 4. Chibi Knight: heraldic rune-etched longsword ──────────────────────────
function drawKnightSword(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number): void {
  grip(ctx, R, R * 0.88, R * 0.13, color, secondary, accent);
  blade(ctx, R, -R * 0.86, -R * 2.55, R * 0.32, R * 0.06, mixHex(color, ICE, 0.28), accent, WHITE, secondary);
  // Dark recessed fuller + glowing runes.
  ctx.strokeStyle = withAlpha(secondary, 0.72);
  ctx.lineWidth = Math.max(1.2, R * 0.055);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.0);
  ctx.lineTo(0, -R * 2.15);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(accent, 0.85);
  ctx.lineWidth = Math.max(0.9, R * 0.025);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.04);
  ctx.lineTo(0, -R * 2.08);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = withAlpha(WHITE, 0.86);
  for (let i = 0; i < 3; i++) {
    const y = -R * (1.26 + i * 0.28);
    ctx.beginPath();
    ctx.moveTo(-R * 0.1, y);
    ctx.lineTo(0, y - R * 0.06);
    ctx.lineTo(R * 0.1, y);
    ctx.lineTo(0, y + R * 0.06);
    ctx.closePath();
    ctx.fill();
  }
  guard(ctx, R, -R * 0.84, R * 0.5, R * 0.16, color, accent, secondary, true);
  // Hilt jewel.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, -R * 0.84, R * 0.1, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.85);
  ctx.lineWidth = Math.max(0.9, R * 0.025);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.85, R * (0.68 + glow * 0.4), accent, 0.3 + glow * 0.2);
  ctx.restore();
}

// ── 5. Shadow Assassin: twin crescent shadow daggers ─────────────────────────
function drawDualBlades(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(side * R * 0.2, 0);
    ctx.rotate(side * (0.28 + Math.sin(time * 8 + i * 2) * 0.035));
    grip(ctx, R, R * 0.58, R * 0.1, color, secondary, accent);
    const tipX = side * R * 0.42;
    const tipY = -R * 2.1;
    const g = cachedLinearGradient(ctx, 'assassin-blade', 0, -R * 0.56, tipX, tipY, [
      [0, darken(secondary, 0.2)],
      [0.32, color],
      [0.72, accent],
      [1, WHITE],
    ]);
    ctx.beginPath();
    ctx.moveTo(-side * R * 0.12, -R * 0.56);
    ctx.quadraticCurveTo(side * R * 0.36, -R * 1.15, tipX, tipY);
    ctx.quadraticCurveTo(side * R * 0.02, -R * 1.4, side * R * 0.18, -R * 1.46);
    ctx.quadraticCurveTo(-side * R * 0.04, -R * 1.0, -side * R * 0.12, -R * 0.56);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = lineColor(secondary, color, 0.85);
    ctx.lineWidth = refinedLineWidth(R, 0.026);
    ctx.stroke();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(accent, 0.92);
    ctx.lineWidth = Math.max(1.0, R * 0.042);
    ctx.beginPath();
    ctx.moveTo(side * R * 0.08, -R * 1.05);
    ctx.quadraticCurveTo(side * R * 0.28, -R * 1.56, tipX, tipY);
    ctx.stroke();
    ctx.restore();

    // Sleek angled gold collar guard.
    ctx.fillStyle = mixHex(GOLD, color, 0.35);
    roundRect(ctx, -R * 0.19, -R * 0.64, R * 0.38, R * 0.085, R * 0.03);
    ctx.fill();
    ctx.restore();
  }
}

// ── 6. Chibi Samurai: curved crimson katana with hamon wave line ─────────────
function drawKatana(ctx: Ctx, R: number, color: string, accent: string, secondary: string): void {
  ctx.save();
  ctx.rotate(-0.1);
  grip(ctx, R, R * 0.98, R * 0.11, color, secondary, accent);
  const tipY = -R * 2.75;
  const bend = R * 0.44;
  const g = cachedLinearGradient(ctx, 'katana-steel', -R * 0.12, -R * 0.9, bend, tipY, [
    [0, darken(mixHex(secondary, color, 0.35), 0.15)],
    [0.32, mixHex(color, ICE, 0.35)],
    [0.72, mixHex(accent, WHITE, 0.48)],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(-R * 0.13, -R * 0.94);
  ctx.quadraticCurveTo(R * 0.08, -R * 1.98, bend + R * 0.16, tipY);
  ctx.quadraticCurveTo(R * 0.36, -R * 1.88, R * 0.13, -R * 0.94);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, color, 0.85);
  ctx.lineWidth = refinedLineWidth(R, 0.028);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Razor edge + glowing crimson hamon temper wave.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(0.9, R * 0.026);
  ctx.beginPath();
  ctx.moveTo(R * 0.13, -R * 0.96);
  ctx.quadraticCurveTo(R * 0.36, -R * 1.88, bend + R * 0.16, tipY);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(accent, 0.8);
  ctx.lineWidth = Math.max(0.85, R * 0.02);
  ctx.beginPath();
  ctx.moveTo(R * 0.04, -R * 1.1);
  ctx.bezierCurveTo(R * 0.12, -R * 1.4, R * 0.04, -R * 1.7, R * 0.24, -R * 2.05);
  ctx.quadraticCurveTo(R * 0.34, -R * 2.35, bend + R * 0.12, tipY + R * 0.12);
  ctx.stroke();
  ctx.restore();

  // Ornate gilded tsuba guard.
  ctx.fillStyle = cachedLinearGradient(ctx, 'tsuba', -R * 0.36, -R * 0.92, R * 0.36, -R * 0.92, [
    [0, darken(GOLD, 0.25)], [0.5, lighten(GOLD, 0.28)], [1, darken(color, 0.2)],
  ]);
  ctx.beginPath();
  ctx.ellipse(0, -R * 0.92, R * 0.34, R * 0.11, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, GOLD, 0.82);
  ctx.lineWidth = refinedLineWidth(R, 0.024);
  ctx.stroke();
  // Silk crimson pommel tassel.
  ctx.strokeStyle = withAlpha(color, 0.92);
  ctx.lineWidth = Math.max(1.2, R * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-R * 0.05, R * 0.12);
  ctx.quadraticCurveTo(-R * 0.32, R * 0.38, -R * 0.2, R * 0.64);
  ctx.stroke();
  ctx.restore();
}

// ── 7. Cloud Sage: astrolabe crystal staff ───────────────────────────────────
function drawCrystalStaff(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 1.02, R * 0.1, color, secondary, accent);
  const shaft = cachedLinearGradient(ctx, 'sage-shaft', -R * 0.07, 0, R * 0.07, 0, [
    [0, darken(secondary, 0.12)],
    [0.45, mixHex(color, WHITE, 0.52)],
    [1, darken(secondary, 0.25)],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.07, -R * 1.98, R * 0.14, R * 1.98, R * 0.065);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, color, 0.78);
  ctx.lineWidth = refinedLineWidth(R, 0.024);
  ctx.stroke();

  // Golden spiral rune collars.
  ctx.strokeStyle = withAlpha(GOLD, 0.78);
  ctx.lineWidth = Math.max(1.0, R * 0.03);
  for (let i = 0; i < 4; i++) {
    const y = -R * (0.34 + i * 0.38);
    ctx.beginPath();
    ctx.moveTo(-R * 0.08, y);
    ctx.lineTo(R * 0.08, y - R * 0.08);
    ctx.stroke();
  }

  // Ornate gilded crescent cradle.
  const cy = -R * 2.22;
  ctx.strokeStyle = mixHex(GOLD, WHITE, 0.22);
  ctx.lineWidth = Math.max(1.6, R * 0.072);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.45, Math.PI * 0.12, Math.PI * 0.88, false);
  ctx.stroke();

  // Tilted rotating astrolabe ring around the crystal.
  const bob = Math.sin(time * 3.0) * R * 0.05;
  ctx.save();
  ctx.translate(0, cy + bob);
  ctx.globalCompositeOperation = 'lighter';
  ctx.rotate(time * 1.15);
  ctx.strokeStyle = withAlpha(color, 0.72);
  ctx.lineWidth = Math.max(1.0, R * 0.034);
  ctx.setLineDash([R * 0.22, R * 0.14]);
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.68, R * 0.24, 0.35, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(R * 0.64, 0, R * 0.065, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Multi-faceted hovering levitating crystal.
  const cgL = cachedLinearGradient(ctx, 'sage-cry-l', -R * 0.26, cy - R * 0.52 + bob, 0, cy + R * 0.32 + bob, [
    [0, accent], [0.55, color], [1, secondary],
  ]);
  const cgR = cachedLinearGradient(ctx, 'sage-cry-r', 0, cy - R * 0.52 + bob, R * 0.26, cy + R * 0.32 + bob, [
    [0, WHITE], [0.45, lighten(accent, 0.22)], [1, color],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, cy - R * 0.54 + bob);
  ctx.lineTo(-R * 0.26, cy - R * 0.08 + bob);
  ctx.lineTo(-R * 0.14, cy + R * 0.3 + bob);
  ctx.lineTo(0, cy + R * 0.38 + bob);
  ctx.closePath();
  ctx.fillStyle = cgL;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, cy - R * 0.54 + bob);
  ctx.lineTo(R * 0.26, cy - R * 0.08 + bob);
  ctx.lineTo(R * 0.14, cy + R * 0.3 + bob);
  ctx.lineTo(0, cy + R * 0.38 + bob);
  ctx.closePath();
  ctx.fillStyle = cgR;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.0, R * 0.028);
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, cy + bob, R * 1.05, accent, 0.52 + Math.sin(time * 4) * 0.1);
  drawTwinkle(ctx, 0, cy - R * 0.1 + bob, R * 0.32, WHITE, 0.85, time * 0.6);
  ctx.restore();
}

// ── 8. Holy Knight: radiant seraphic greatsword ──────────────────────────────
function drawHolySword(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  grip(ctx, R, R * 0.9, R * 0.135, color, secondary, accent);
  blade(ctx, R, -R * 0.9, -R * 2.8, R * 0.4, R * 0.065, mixHex(color, WHITE, 0.35), accent, WHITE, secondary);
  // Radiant golden cross fuller + runes.
  const pulse = 0.68 + Math.sin(time * 5) * 0.18;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, pulse);
  ctx.lineWidth = Math.max(1.3, R * 0.055);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.02);
  ctx.lineTo(0, -R * 2.48);
  for (let i = 0; i < 4; i++) {
    const y = -R * (1.24 + i * 0.29);
    const half = R * (0.2 - i * 0.028);
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
  }
  ctx.stroke();
  ctx.restore();

  // Seraph-wing crossguard.
  guard(ctx, R, -R * 0.88, R * 0.56, R * 0.16, GOLD, accent, secondary, true);
  for (const s of [-1, 1] as const) {
    ctx.fillStyle = withAlpha(WHITE, 0.82);
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(s * R * (0.34 + k * 0.13), -R * (0.88 + k * 0.02));
      ctx.quadraticCurveTo(s * R * (0.85 + k * 0.14), -R * (1.06 + k * 0.12), s * R * (0.64 + k * 0.12), -R * (0.7 + k * 0.04));
      ctx.closePath();
      ctx.fill();
    }
  }
  // Glowing sapphire core jewel above the hilt.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, -R * 0.88, R * 0.12, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.0, R * 0.03);
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 2.0, R * (0.9 + glow * 0.45), color, 0.42 + pulse * 0.14);
  drawGlow(ctx, 0, -R * 0.88, R * 0.56, accent, 0.48);
  drawTwinkle(ctx, 0, -R * 2.55, R * 0.34, WHITE, 0.82, time * 0.5);
  ctx.restore();
}

// ── 9. Chibi Reaper: towering crescent astral scythe ─────────────────────────
function drawScythe(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  const shaft = cachedLinearGradient(ctx, 'scythe-shaft', -R * 0.08, 0, R * 0.08, 0, [
    [0, darken(secondary, 0.25)],
    [0.48, mixHex(secondary, color, 0.38)],
    [1, darken(secondary, 0.35)],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.075, -R * 2.48, R * 0.15, R * 2.9, R * 0.075);
  ctx.fill();
  ctx.strokeStyle = withAlpha(color, 0.72);
  ctx.lineWidth = Math.max(0.9, R * 0.025);
  ctx.stroke();
  // Silver bone bands.
  ctx.fillStyle = mixHex(ICE, color, 0.3);
  for (let i = 0; i < 3; i++) {
    roundRect(ctx, -R * 0.11, -R * (0.25 + i * 0.56), R * 0.22, R * 0.095, R * 0.045);
    ctx.fill();
  }

  // Sweeping double-layer crescent blade.
  const topY = -R * 2.42;
  const bg = cachedLinearGradient(ctx, 'scythe-blade', 0, topY, R * 2.1, topY + R * 1.1, [
    [0, darken(mixHex(secondary, color, 0.45), 0.15)],
    [0.32, color],
    [0.72, accent],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, topY);
  ctx.bezierCurveTo(R * 0.68, topY - R * 0.48, R * 1.66, topY - R * 0.14, R * 2.12, topY + R * 0.8);
  ctx.bezierCurveTo(R * 1.44, topY + R * 0.44, R * 0.64, topY + R * 0.32, R * 0.08, topY + R * 0.46);
  ctx.closePath();
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1.0, R * 0.036);
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(accent, 0.88);
  ctx.lineWidth = Math.max(1.1, R * 0.045);
  ctx.beginPath();
  ctx.moveTo(R * 0.16, topY + R * 0.38);
  ctx.bezierCurveTo(R * 0.68, topY + R * 0.24, R * 1.48, topY + R * 0.38, R * 2.06, topY + R * 0.72);
  ctx.stroke();
  drawGlow(ctx, R * 1.25, topY + R * 0.08, R * (0.78 + glow * 0.35), color, 0.42 + Math.sin(time * 4) * 0.08);
  // Floating soul wisp trailing behind the skull hinge.
  ctx.strokeStyle = withAlpha(color, 0.56);
  ctx.lineWidth = Math.max(1.2, R * 0.055);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const ph = time * 2.2 + i * 2.1;
    ctx.beginPath();
    ctx.moveTo(-R * (0.38 + i * 0.24), topY + R * (0.66 + i * 0.32));
    ctx.quadraticCurveTo(-R * (0.76 + i * 0.3), topY + R * (0.42 + i * 0.3) + Math.sin(ph) * R * 0.12, -R * (1.1 + i * 0.28), topY + R * (0.8 + i * 0.3));
    ctx.stroke();
  }
  ctx.restore();

  // Sculpted silver skull joint clasp.
  ctx.fillStyle = mixHex(ICE, WHITE, 0.45);
  ctx.beginPath();
  ctx.arc(0, topY, R * 0.2, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, color, 0.78);
  ctx.lineWidth = refinedLineWidth(R, 0.025);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(-R * 0.07, topY + R * 0.02, R * 0.048, 0, TAU);
  ctx.arc(R * 0.07, topY + R * 0.02, R * 0.048, 0, TAU);
  ctx.fill();
}

// ── 10. Baby Dragon: serrated jade dragon-fang greatsword ────────────────────
function drawDragonFang(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.85, R * 0.14, color, secondary, accent);
  const baseY = -R * 0.85;
  const tipY = -R * 2.7;
  const g = cachedLinearGradient(ctx, 'fang-blade', 0, baseY, 0, tipY, [
    [0, darken(secondary, 0.18)],
    [0.28, color],
    [0.7, mixHex(color, TOXIC, 0.45)],
    [0.9, accent],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(-R * 0.34, baseY);
  ctx.lineTo(-R * 0.46, -R * 1.18);
  ctx.lineTo(-R * 0.24, -R * 1.24);
  ctx.lineTo(-R * 0.4, -R * 1.56);
  ctx.lineTo(-R * 0.18, -R * 1.62);
  ctx.lineTo(-R * 0.32, -R * 1.98);
  ctx.quadraticCurveTo(-R * 0.14, tipY + R * 0.22, 0, tipY);
  ctx.quadraticCurveTo(R * 0.36, -R * 2.15, R * 0.44, -R * 1.56);
  ctx.quadraticCurveTo(R * 0.46, -R * 1.1, R * 0.3, baseY);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, color, 0.82);
  ctx.lineWidth = refinedLineWidth(R, 0.03);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Molten edge glow + scale ridges.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(lighten(accent, 0.25), 0.88);
  ctx.lineWidth = Math.max(1.0, R * 0.03);
  ctx.beginPath();
  ctx.moveTo(R * 0.28, baseY - R * 0.04);
  ctx.quadraticCurveTo(R * 0.42, -R * 1.5, 0, tipY);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = withAlpha(darken(secondary, 0.12), 0.9);
  for (let i = 0; i < 3; i++) {
    const y = -R * (1.16 + i * 0.4);
    ctx.beginPath();
    ctx.ellipse(-R * 0.1, y, R * 0.09, R * 0.14, 0.25, 0, TAU);
    ctx.fill();
  }

  // Sculpted dragon-skull crossguard.
  const gy = -R * 0.84;
  ctx.fillStyle = mixHex(color, secondary, 0.42);
  ctx.beginPath();
  ctx.moveTo(-R * 0.46, gy + R * 0.08);
  ctx.quadraticCurveTo(-R * 0.3, gy - R * 0.36, R * 0.06, gy - R * 0.28);
  ctx.quadraticCurveTo(R * 0.54, gy - R * 0.2, R * 0.64, gy + R * 0.12);
  ctx.quadraticCurveTo(R * 0.28, gy + R * 0.04, R * 0.14, gy + R * 0.22);
  ctx.lineTo(-R * 0.2, gy + R * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha(GOLD, 0.85);
  ctx.lineWidth = Math.max(1.0, R * 0.03);
  ctx.stroke();
  for (const s of [-1, 1] as const) {
    ctx.fillStyle = mixHex(GOLD, accent, 0.35);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.18, gy - R * 0.26);
    ctx.lineTo(s * R * 0.38, gy - R * 0.62);
    ctx.lineTo(s * R * 0.34, gy - R * 0.18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, R * 0.14, gy - R * 0.06, R * (0.44 + Math.sin(time * 5) * 0.06), accent, 0.72);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(R * 0.14, gy - R * 0.06, R * 0.072, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ── 11. Phoenix Angel: blazing solar halberd ─────────────────────────────────
function drawPhoenixHalberd(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  const shaft = cachedLinearGradient(ctx, 'phoenix-pole', -R * 0.07, 0, R * 0.07, 0, [
    [0, darken(secondary, 0.12)],
    [0.45, mixHex(GOLD, WHITE, 0.42)],
    [1, darken(secondary, 0.18)],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.068, -R * 2.28, R * 0.136, R * 2.75, R * 0.068);
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, GOLD, 0.72);
  ctx.lineWidth = refinedLineWidth(R, 0.022);
  ctx.stroke();

  // Sweeping phoenix-wing axe blade.
  const gy = -R * 2.34;
  const fg = cachedLinearGradient(ctx, 'phoenix-blade', -R * 1.68, gy, R * 0.3, gy + R * 0.85, [
    [0, WHITE],
    [0.25, GOLD],
    [0.58, EMBER],
    [1, color],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, gy - R * 0.28);
  ctx.bezierCurveTo(-R * 0.8, gy - R * 0.56, -R * 1.56, gy + R * 0.08, -R * 1.68, gy + R * 0.86);
  ctx.bezierCurveTo(-R * 1.05, gy + R * 0.52, -R * 0.62, gy + R * 0.66, -R * 0.2, gy + R * 0.32);
  ctx.bezierCurveTo(-R * 0.48, gy + R * 0.22, -R * 0.36, gy - R * 0.02, 0, gy - R * 0.28);
  ctx.closePath();
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1.0, R * 0.035);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Layered feather vane lines.
  ctx.strokeStyle = withAlpha(lighten(GOLD, 0.35), 0.72);
  ctx.lineWidth = Math.max(0.9, R * 0.028);
  for (let i = 0; i < 3; i++) {
    const f = i / 3;
    ctx.beginPath();
    ctx.moveTo(-R * (0.28 + f * 0.42), gy + R * (0.02 + f * 0.14));
    ctx.quadraticCurveTo(-R * (0.64 + f * 0.5), gy + R * (0.48 + f * 0.14), -R * (1.02 + f * 0.34), gy + R * (0.6 + f * 0.12));
    ctx.stroke();
  }

  // Tall solar spearhead tip.
  const tipY = -R * 3.16;
  ctx.beginPath();
  ctx.moveTo(0, tipY);
  ctx.quadraticCurveTo(R * 0.36, -R * 2.66, R * 0.16, gy - R * 0.22);
  ctx.lineTo(-R * 0.16, gy - R * 0.22);
  ctx.quadraticCurveTo(-R * 0.36, -R * 2.66, 0, tipY);
  ctx.closePath();
  ctx.fillStyle = cachedLinearGradient(ctx, 'phoenix-tip', 0, tipY, 0, gy, [
    [0, WHITE], [0.42, accent], [1, EMBER],
  ]);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.0, R * 0.032);
  ctx.stroke();

  // Flowing flame-ribbon tails.
  const sway = Math.sin(time * 5.2) * R * 0.14;
  ctx.strokeStyle = withAlpha(GOLD, 0.88);
  ctx.lineWidth = Math.max(1.4, R * 0.056);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(R * 0.06, gy - R * (0.1 + i * 0.22));
    ctx.bezierCurveTo(R * 0.56, gy - R * 0.2 + sway, R * 0.92, gy + R * 0.14 + sway, R * 0.66, gy + R * (0.58 + i * 0.2) + sway);
    ctx.stroke();
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, -R * 0.35, gy - R * 0.06, R * 1.15, EMBER, 0.48 + Math.sin(time * 6) * 0.1);
  drawGlow(ctx, 0, tipY + R * 0.3, R * 0.58, accent, 0.7);
  drawTwinkle(ctx, 0, gy - R * 0.12, R * 0.38, WHITE, 0.85, time * 0.7);
  ctx.restore();
}

// ── 12. Neon God: colossal tri-layer prismatic cosmic greatsword ─────────────
function drawCosmic(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  const shaft = cachedLinearGradient(ctx, 'cosmic-shaft', -R * 0.12, 0, R * 0.12, 0, [
    [0, darken(secondary, 0.35)],
    [0.5, mixHex(secondary, color, 0.55)],
    [1, darken(secondary, 0.35)],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.1, -R * 1.12, R * 0.2, R * 1.56, R * 0.09);
  ctx.fill();
  ctx.strokeStyle = withAlpha(CYAN, 0.85);
  ctx.lineWidth = Math.max(1.0, R * 0.028);
  ctx.stroke();

  // Three stacked prismatic energy blade shells.
  const layers: ReadonlyArray<{ half: number; tip: number; col: string; edge: string; alpha: number }> = [
    { half: R * 0.68, tip: -R * 3.32, col: color, edge: MAGENTA, alpha: 0.78 },
    { half: R * 0.46, tip: -R * 3.16, col: VIOLET, edge: CYAN, alpha: 0.9 },
    { half: R * 0.24, tip: -R * 2.98, col: accent, edge: WHITE, alpha: 1 },
  ];
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li]!;
    const g = cachedLinearGradient(ctx, `cosmic-layer-${li}`, 0, -R * 1.0, 0, L.tip, [
      [0, withAlpha(secondary, 0.72)],
      [0.3, L.col],
      [0.75, mixHex(L.col, L.edge, 0.65)],
      [1, WHITE],
    ]);
    ctx.beginPath();
    ctx.moveTo(-L.half, -R * 1.02);
    ctx.lineTo(-L.half * 0.72, -R * 1.56);
    ctx.lineTo(-L.half * 1.12, -R * 1.82);
    ctx.lineTo(-L.half * 0.5, -R * 2.28);
    ctx.quadraticCurveTo(-L.half * 0.28, L.tip + R * 0.32, 0, L.tip);
    ctx.quadraticCurveTo(L.half * 0.28, L.tip + R * 0.32, L.half * 0.5, -R * 2.28);
    ctx.lineTo(L.half * 1.12, -R * 1.82);
    ctx.lineTo(L.half * 0.72, -R * 1.56);
    ctx.lineTo(L.half, -R * 1.02);
    ctx.quadraticCurveTo(0, -R * 0.86, -L.half, -R * 1.02);
    ctx.closePath();
    ctx.globalAlpha = L.alpha;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(L.edge, 0.92);
    ctx.lineWidth = Math.max(1.0, R * (0.048 - li * 0.012));
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Glowing star core & energy veins along the blade.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.88);
  ctx.lineWidth = Math.max(1.0, R * 0.036);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.2);
  ctx.lineTo(0, -R * 2.86);
  ctx.moveTo(-R * 0.28, -R * 1.68);
  ctx.lineTo(R * 0.28, -R * 1.68);
  ctx.moveTo(-R * 0.18, -R * 2.12);
  ctx.lineTo(R * 0.18, -R * 2.12);
  ctx.stroke();
  ctx.restore();

  // Spinning starlight astrolabe crossguard.
  const gy = -R * 0.98;
  ctx.fillStyle = cachedRadialGradient(ctx, 'cosmic-guard', 0, gy, R * 0.05, 0, gy, R * 0.46, [
    [0, WHITE], [0.45, GOLD], [1, mixHex(MAGENTA, color, 0.5)],
  ]);
  ctx.beginPath();
  starPath(ctx, 0, gy, 8, R * 0.46, R * 0.2, time * 0.45);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(0.9, R * 0.028);
  ctx.stroke();

  // Dual orbiting galaxy rings + star motes around the blade.
  ctx.save();
  ctx.translate(0, -R * 1.98);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.rotate(time * (1.1 + i * 0.55) + i * 1.15);
    ctx.strokeStyle = withAlpha(i === 0 ? CYAN : MAGENTA, 0.78);
    ctx.lineWidth = Math.max(1.0, R * 0.036);
    ctx.setLineDash([R * 0.44, R * 0.22]);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * (1.28 - i * 0.22), R * (0.32 - i * 0.05), 0.55 + i * 0.5, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.setLineDash([]);
  for (let i = 0; i < 4; i++) {
    const a = time * (1.35 + i * 0.28) + i * 1.65;
    drawGlow(ctx, Math.cos(a) * R * 0.94, Math.sin(a * 1.3) * R * 0.52, R * 0.24, i % 2 ? CYAN : MAGENTA, 0.85);
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 2.15, R * (1.22 + glow * 0.45), color, 0.46 + Math.sin(time * 5) * 0.08);
  drawGlow(ctx, 0, -R * 3.12, R * 0.56, CYAN, 0.78);
  drawTwinkle(ctx, 0, -R * 3.15, R * 0.48, WHITE, 0.92, time * 0.8);
  ctx.restore();
}

// ── 13. Shadow Shinobi: giant spinning 4-blade fuuma shuriken ────────────────
function drawShurikenFan(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.88, R * 0.12, color, secondary, accent);
  ctx.save();
  ctx.translate(0, -R * 1.48);
  ctx.rotate(time * 3.6);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    blade(ctx, R, -R * 0.16, -R * 1.06, R * 0.17, R * 0.05, color, accent, WHITE, secondary);
    ctx.restore();
  }
  ctx.fillStyle = secondary;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.24, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = refinedLineWidth(R, 0.032);
  ctx.stroke();
  ctx.restore();
}

// ── 14. Blood Kensei / Azure Shogun: extra-long curved anime odachi ──────────
function drawOdachi(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number): void {
  grip(ctx, R, R * 1.02, R * 0.13, color, secondary, accent);
  guard(ctx, R, -R * 1.0, R * 0.34, R * 0.14, color, accent, secondary, false);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-R * 0.09, -R * 1.04);
  ctx.quadraticCurveTo(-R * 0.34, -R * 2.25, -R * 0.08, -R * 3.22);
  ctx.lineTo(R * 0.14, -R * 2.95);
  ctx.quadraticCurveTo(-R * 0.12, -R * 2.15, R * 0.08, -R * 1.04);
  ctx.closePath();
  const g = cachedLinearGradient(ctx, 'odachi', -R * 0.3, -R * 1.04, R * 0.2, -R * 3.22, [
    [0, darken(secondary, 0.25)],
    [0.5, color],
    [1, WHITE],
  ]);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = lineColor(secondary, color, 0.86);
  ctx.lineWidth = refinedLineWidth(R, 0.028);
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 3.16, R * (0.42 + glow * 0.25), accent, 0.72);
  ctx.restore();
}

// ── 15. Arcane Magus: open floating grimoire + rune energy spire ─────────────
function drawSpellGrimoire(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.75, R * 0.12, color, secondary, accent);
  ctx.save();
  ctx.translate(0, -R * 1.25);
  const pulse = Math.sin(time * 4) * R * 0.05;
  // Open parchment wings of the tome.
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(0, R * 0.16);
    ctx.quadraticCurveTo(s * R * 0.48, R * 0.04, s * R * 0.72, -R * 0.18 + pulse);
    ctx.lineTo(s * R * 0.62, -R * 0.52 + pulse);
    ctx.quadraticCurveTo(s * R * 0.32, -R * 0.32, 0, -R * 0.22);
    ctx.closePath();
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.strokeStyle = lineColor(secondary, color, 0.86);
    ctx.lineWidth = refinedLineWidth(R, 0.026);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 0.55, R * 0.55, accent, 0.65);
  ctx.rotate(time * 1.2);
  ctx.strokeStyle = withAlpha(color, 0.86);
  ctx.lineWidth = refinedLineWidth(R, 0.03);
  ctx.beginPath();
  ctx.arc(0, -R * 0.55, R * 0.52, 0, TAU);
  ctx.stroke();
  ctx.restore();
  blade(ctx, R, -R * 1.68, -R * 2.75, R * 0.13, R * 0.03, color, accent, WHITE, secondary);
}

// ── 16. Cyber Gunblade: futuristic plasma gunblade saber ─────────────────────
function drawTwinRevolverBlades(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.78, R * 0.13, color, secondary, accent);
  // Revolver chamber housing.
  ctx.fillStyle = secondary;
  roundRect(ctx, -R * 0.2, -R * 1.18, R * 0.4, R * 0.46, R * 0.08);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = refinedLineWidth(R, 0.028);
  ctx.stroke();
  // Plasma barrel + laser blade spine.
  blade(ctx, R, -R * 1.14, -R * 2.68, R * 0.16, R * 0.04, color, accent, CYAN, secondary);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.65 + 0.35 * Math.sin(time * 8);
  ctx.fillStyle = withAlpha(MAGENTA, pulse);
  ctx.beginPath();
  ctx.arc(0, -R * 0.96, R * 0.11, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ── 17. Valkyrie Lance: spiral jousting spear with wing crossguard ───────────
function drawValkyrieLance(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number): void {
  grip(ctx, R, R * 1.1, R * 0.12, color, secondary, accent);
  guard(ctx, R, -R * 1.06, R * 0.42, R * 0.18, color, accent, secondary, true);
  blade(ctx, R, -R * 1.08, -R * 3.16, R * 0.24, R * 0.02, color, WHITE, WHITE, secondary);
  // Spiral gold ribbon around lance shaft.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = refinedLineWidth(R, 0.026);
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const x = Math.sin(t * Math.PI * 3) * R * 0.14;
    const y = -R * (1.16 + t * 1.45);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  void glow;
}

// ── 18. Abyssal / Overlord: colossal buster claymore with dark-matter slit ───
function drawEclipseGreatsword(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  grip(ctx, R, R * 0.98, R * 0.16, color, secondary, accent);
  guard(ctx, R, -R * 0.96, R * 0.56, R * 0.2, color, accent, secondary, true);
  blade(ctx, R, -R * 1.0, -R * 3.05, R * 0.34, R * 0.12, color, accent, WHITE, secondary);
  ctx.save();
  ctx.fillStyle = mixHex('#070412', secondary, 0.35);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.18);
  ctx.lineTo(-R * 0.09, -R * 2.55);
  ctx.lineTo(0, -R * 2.82);
  ctx.lineTo(R * 0.09, -R * 2.55);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.95, R * (0.48 + glow * 0.25), accent, 0.55 + Math.sin(time * 5) * 0.15);
  ctx.restore();
}

// ── 19. Chrono / Nebula: giant spinning solar-astral chakram ─────────────────
function drawAstralChakram(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.72, R * 0.12, color, secondary, accent);
  ctx.save();
  ctx.translate(0, -R * 1.65);
  ctx.rotate(time * 2.4);
  // Outer bevel ring.
  ctx.strokeStyle = lighten(color, 0.25);
  ctx.lineWidth = Math.max(3, R * 0.2);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.78, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = lineColor(secondary, color, 0.85);
  ctx.lineWidth = refinedLineWidth(R, 0.03);
  ctx.stroke();
  // 4 outward crescent blades.
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    blade(ctx, R, -R * 0.72, -R * 1.24, R * 0.14, R * 0.02, color, accent, WHITE, secondary);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'lighter';
  drawTwinkle(ctx, 0, 0, R * 0.36, accent, 0.9, -time * 1.4);
  ctx.restore();
}

// ── 20. Astral Messiah: twin-winged celestial star-breaker claymore ───────────
function drawStarBreaker(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  grip(ctx, R, R * 1.0, R * 0.15, color, secondary, accent);
  guard(ctx, R, -R * 1.0, R * 0.62, R * 0.22, GOLD, accent, secondary, true);
  blade(ctx, R, -R * 1.05, -R * 3.18, R * 0.28, R * 0.08, color, CYAN, WHITE, secondary);
  ctx.save();
  ctx.translate(0, -R * 2.05);
  ctx.globalCompositeOperation = 'lighter';
  ctx.rotate(time * 1.6);
  ctx.strokeStyle = withAlpha(accent, 0.84);
  ctx.lineWidth = refinedLineWidth(R, 0.032);
  ctx.beginPath();
  starPath(ctx, 0, 0, 4, R * 0.72, R * 0.26, 0);
  ctx.stroke();
  drawGlow(ctx, 0, 0, R * (0.72 + glow * 0.3), CYAN, 0.62);
  ctx.restore();
}

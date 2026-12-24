import type { WeaponKind } from '../shared/evolution';
import { EMBER, GOLD, ICE, NIGHT, VIOLET, WHITE, darken, mixHex, withAlpha } from './palette';
import {
  TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, fillPolygon, roundRect,
} from './RenderUtils';

/**
 * Procedural chibi weapons. Canvas is already translated to the hand pivot and
 * rotated so "forward" points along -y. `R` is the tier body radius, `glow` 0..1
 * scales bloom with evolution tier. Every weapon is cached-gradient based and
 * uses palette tokens only.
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
  // Soft bloom following the weapon from the hand.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.2, R * (1.1 + glow * 0.5), color, 0.15 + glow * 0.18);
  drawGlow(ctx, 0, -R * 2.0, R * 0.62, accent, 0.2 + glow * 0.22);
  ctx.restore();

  switch (kind) {
    case 'wand': drawWand(ctx, R, color, accent, secondary, glow, time); break;
    case 'foxFlame': drawFoxFlame(ctx, R, color, accent, secondary, time); break;
    case 'bunnySword': drawBunnySword(ctx, R, color, accent, secondary); break;
    case 'knightSword': drawKnightSword(ctx, R, color, accent, secondary, glow); break;
    case 'dualBlades': drawDualBlades(ctx, R, color, accent, secondary, time); break;
    case 'katana': drawKatana(ctx, R, color, accent, secondary); break;
    case 'crystalStaff': drawCrystalStaff(ctx, R, color, accent, secondary, time); break;
    case 'holySword': drawHolySword(ctx, R, color, accent, secondary, glow, time); break;
    case 'scythe': drawScythe(ctx, R, color, accent, secondary, glow, time); break;
    case 'dragonFang': drawDragonFang(ctx, R, color, accent, secondary, time); break;
    case 'phoenixHalberd': drawPhoenixHalberd(ctx, R, color, accent, secondary, time); break;
    case 'cosmic': drawCosmic(ctx, R, color, accent, secondary, glow, time); break;
  }
}

type Ctx = CanvasRenderingContext2D;

/** Wrapped grip + pommel. */
function grip(ctx: Ctx, R: number, len: number, width: number, color: string, secondary: string, accent: string): void {
  const gripDark = darken(secondary, 0.35);
  const g = cachedLinearGradient(ctx, 'grip', -width, -len, width, 0, [
    [0, mixHex(gripDark, NIGHT, 0.35)],
    [0.5, gripDark],
    [1, mixHex(gripDark, color, 0.22)],
  ]);
  ctx.fillStyle = g;
  roundRect(ctx, -width / 2, -len, width, len, width * 0.45);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.65);
  ctx.lineWidth = Math.max(1, R * 0.035);
  ctx.stroke();
  // Wrap bands.
  ctx.strokeStyle = withAlpha(color, 0.55);
  ctx.lineWidth = Math.max(1, width * 0.16);
  const bands = Math.max(2, Math.floor(len / (width * 0.9)));
  for (let i = 1; i <= bands; i++) {
    const y = -len + (len * i) / (bands + 1);
    ctx.beginPath();
    ctx.moveTo(-width * 0.42, y + width * 0.16);
    ctx.lineTo(width * 0.42, y - width * 0.16);
    ctx.stroke();
  }
  // Pommel gem.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, R * 0.12, width * 0.62, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.8);
  ctx.lineWidth = Math.max(1, R * 0.03);
  ctx.stroke();
}

/** Simple rounded blade shape along -y with a bright edge highlight on the right. */
function blade(
  ctx: Ctx,
  R: number,
  baseY: number, tipY: number,
  halfW: number, tipW: number,
  color: string, accent: string, edgeColor: string,
): void {
  const g = cachedLinearGradient(ctx, 'blade', 0, baseY, 0, tipY, [
    [0, mixHex(darken(color, 0.45), NIGHT, 0.35)],
    [0.28, color],
    [0.72, mixHex(color, accent, 0.55)],
    [1, mixHex(accent, WHITE, 0.55)],
  ]);
  ctx.beginPath();
  ctx.moveTo(-halfW, baseY);
  ctx.quadraticCurveTo(-halfW * 1.06, (baseY + tipY) * 0.5, -tipW, tipY + R * 0.1);
  ctx.quadraticCurveTo(0, tipY - R * 0.08, tipW, tipY + R * 0.1);
  ctx.quadraticCurveTo(halfW * 1.06, (baseY + tipY) * 0.5, halfW, baseY);
  ctx.quadraticCurveTo(0, baseY + R * 0.1, -halfW, baseY);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha(edgeColor, 0.92);
  ctx.lineWidth = Math.max(1.2, R * 0.055);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Inner cutting highlight (additive).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.7);
  ctx.lineWidth = Math.max(1, R * 0.04);
  ctx.beginPath();
  ctx.moveTo(halfW * 0.45, baseY - R * 0.08);
  ctx.quadraticCurveTo(halfW * 0.5, (baseY + tipY) * 0.55, tipW * 0.3, tipY + R * 0.22);
  ctx.stroke();
  ctx.restore();
}

/** Crossguard bar with optional wing hooks. */
function guard(ctx: Ctx, R: number, y: number, halfW: number, thickness: number, color: string, accent: string, wings = false): void {
  const g = cachedLinearGradient(ctx, 'guard', 0, y - thickness, 0, y + thickness, [
    [0, mixHex(color, WHITE, 0.35)],
    [0.5, color],
    [1, darken(color, 0.4)],
  ]);
  ctx.fillStyle = g;
  roundRect(ctx, -halfW, y - thickness * 0.5, halfW * 2, thickness, thickness * 0.5);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.85);
  ctx.lineWidth = Math.max(1, R * 0.035);
  ctx.stroke();
  if (wings) {
    for (const s of [-1, 1]) {
      ctx.fillStyle = withAlpha(accent, 0.9);
      ctx.beginPath();
      ctx.moveTo(s * halfW * 0.75, y);
      ctx.quadraticCurveTo(s * halfW * 1.45, y - thickness * 2.2, s * halfW * 1.25, y + thickness * 0.4);
      ctx.quadraticCurveTo(s * halfW * 1.0, y + thickness * 0.5, s * halfW * 0.75, y + thickness * 0.4);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// ── 1. Imp: glowing magic wand ───────────────────────────────────────────────
function drawWand(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  const w = R * 0.13;
  grip(ctx, R, R * 0.85, w, color, secondary, accent);
  // Twisted pale shaft.
  ctx.strokeStyle = mixHex(WHITE, accent, 0.35);
  ctx.lineWidth = w * 0.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.8);
  ctx.quadraticCurveTo(R * 0.16, -R * 1.05, 0, -R * 1.28);
  ctx.stroke();
  // Star tip with orbiting glint.
  const cy = -R * 1.6;
  const outer = R * 0.44;
  const inner = R * 0.2;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? outer : inner;
    pts.push([Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  const g = cachedRadialGradient(ctx, 'wand-star', 0, cy, R * 0.03, 0, cy, outer, [
    [0, WHITE], [0.42, accent], [1, color],
  ]);
  ctx.lineJoin = 'round';
  fillPolygon(ctx, pts, g);
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(1.3, R * 0.055);
  ctx.stroke();
  // Ribbon + sparkle ring.
  ctx.strokeStyle = withAlpha(color, 0.85);
  ctx.lineWidth = Math.max(1.2, R * 0.05);
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.62, time * 2.2, time * 2.2 + Math.PI * 1.1);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, cy, R * (0.75 + glow * 0.3), accent, 0.62 + Math.sin(time * 5) * 0.08);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.09, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ── 2. Cat Spirit: fox-fire flame blade ──────────────────────────────────────
function drawFoxFlame(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.9, R * 0.12, color, secondary, accent);
  // Flaming teardrop blade.
  const tipY = -R * 2.35;
  const sway = Math.sin(time * 6) * R * 0.07;
  const g = cachedLinearGradient(ctx, 'foxflame', 0, -R * 0.8, 0, tipY, [
    [0, mixHex(color, EMBER, 0.35)],
    [0.45, color],
    [0.8, accent],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.78);
  ctx.bezierCurveTo(R * 0.62, -R * 1.05, R * 0.56 + sway, -R * 1.72, sway, tipY);
  ctx.bezierCurveTo(-R * 0.5 + sway, -R * 1.7, -R * 0.6, -R * 1.05, 0, -R * 0.78);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1.2, R * 0.055);
  ctx.stroke();
  // Inner white-hot flame tongue.
  ctx.fillStyle = withAlpha(WHITE, 0.85);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.0);
  ctx.quadraticCurveTo(R * 0.22, -R * 1.5, sway * 0.6, -R * 2.0);
  ctx.quadraticCurveTo(-R * 0.2, -R * 1.5, 0, -R * 1.0);
  ctx.fill();
  // Fox-ear guard: two little flame tufts.
  for (const s of [-1, 1]) {
    ctx.fillStyle = withAlpha(EMBER, 0.95);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.1, -R * 0.8);
    ctx.quadraticCurveTo(s * R * 0.58, -R * 0.96, s * R * 0.52, -R * 0.58);
    ctx.quadraticCurveTo(s * R * 0.3, -R * 0.68, s * R * 0.1, -R * 0.68);
    ctx.fill();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, sway * 0.5, -R * 1.6, R * 0.72, EMBER, 0.5 + Math.sin(time * 7) * 0.1);
  ctx.restore();
}

// ── 3. Bunny Warrior: short chubby crystal sword ─────────────────────────────
function drawBunnySword(ctx: Ctx, R: number, color: string, accent: string, secondary: string): void {
  grip(ctx, R, R * 0.72, R * 0.13, color, secondary, accent);
  blade(ctx, R, -R * 0.7, -R * 1.85, R * 0.3, R * 0.2, color, accent, mixHex(WHITE, accent, 0.35));
  // Rounded candy heart guard + star rivet.
  const gy = -R * 0.68;
  ctx.fillStyle = mixHex(color, WHITE, 0.3);
  ctx.beginPath();
  ctx.moveTo(0, gy + R * 0.16);
  ctx.bezierCurveTo(-R * 0.55, gy - R * 0.12, -R * 0.36, gy - R * 0.42, 0, gy - R * 0.16);
  ctx.bezierCurveTo(R * 0.36, gy - R * 0.42, R * 0.55, gy - R * 0.12, 0, gy + R * 0.16);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.9);
  ctx.lineWidth = Math.max(1.2, R * 0.05);
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(0, gy - R * 0.12, R * 0.07, 0, TAU);
  ctx.fill();
  // Tiny ribbon fluttering at pommel.
  ctx.strokeStyle = withAlpha(color, 0.85);
  ctx.lineWidth = Math.max(1.4, R * 0.06);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(R * 0.06, R * 0.12);
  ctx.quadraticCurveTo(R * 0.38, R * 0.28, R * 0.3, R * 0.5);
  ctx.stroke();
}

// ── 4. Chibi Knight: larger classic longsword ────────────────────────────────
function drawKnightSword(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number): void {
  grip(ctx, R, R * 0.88, R * 0.14, color, secondary, accent);
  blade(ctx, R, -R * 0.86, -R * 2.45, R * 0.34, R * 0.07, color, accent, ICE);
  // Fuller line + rune notches.
  ctx.strokeStyle = withAlpha(accent, 0.7);
  ctx.lineWidth = Math.max(1, R * 0.04);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.0);
  ctx.lineTo(0, -R * 2.12);
  ctx.stroke();
  ctx.fillStyle = withAlpha(WHITE, 0.8);
  for (let i = 0; i < 3; i++) {
    const y = -R * (1.28 + i * 0.26);
    ctx.beginPath();
    ctx.moveTo(-R * 0.12, y);
    ctx.lineTo(0, y - R * 0.07);
    ctx.lineTo(R * 0.12, y);
    ctx.lineTo(0, y + R * 0.06);
    ctx.closePath();
    ctx.fill();
  }
  guard(ctx, R, -R * 0.82, R * 0.48, R * 0.16, color, accent, true);
  // Hilt gem.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, -R * 0.82, R * 0.11, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1, R * 0.03);
  ctx.stroke();
  // Hero pennant.
  ctx.fillStyle = withAlpha(accent, 0.9);
  ctx.beginPath();
  ctx.moveTo(R * 0.14, -R * 0.98);
  ctx.lineTo(R * 0.55, -R * 0.86);
  ctx.lineTo(R * 0.16, -R * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.8, R * (0.7 + glow * 0.4), accent, 0.35 + glow * 0.2);
  ctx.restore();
}

// ── 5. Shadow Assassin: dual curved blades ───────────────────────────────────
function drawDualBlades(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(side * R * 0.22, 0);
    ctx.rotate(side * (0.26 + Math.sin(time * 8 + i * 2) * 0.04));
    // Wrapped handle.
    grip(ctx, R, R * 0.62, R * 0.11, color, secondary, accent);
    // Curved dagger.
    const tipX = side * R * 0.38;
    const tipY = -R * 1.95;
    const g = cachedLinearGradient(ctx, 'assassin-blade', 0, -R * 0.6, 0, tipY, [
      [0, mixHex(secondary, NIGHT, 0.2)],
      [0.35, color],
      [0.8, accent],
      [1, WHITE],
    ]);
    ctx.beginPath();
    ctx.moveTo(-side * R * 0.14, -R * 0.6);
    ctx.quadraticCurveTo(side * R * 0.34, -R * 1.1, tipX, tipY);
    ctx.quadraticCurveTo(side * R * 0.05, -R * 1.36, side * R * 0.2, -R * 1.42);
    ctx.quadraticCurveTo(-side * R * 0.02, -R * 1.0, -side * R * 0.14, -R * 0.6);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.9);
    ctx.lineWidth = Math.max(1.1, R * 0.05);
    ctx.stroke();
    // Inner glow edge.
    ctx.strokeStyle = withAlpha(accent, 0.9);
    ctx.lineWidth = Math.max(1, R * 0.07);
    ctx.beginPath();
    ctx.moveTo(side * R * 0.08, -R * 1.1);
    ctx.quadraticCurveTo(side * R * 0.26, -R * 1.55, tipX, tipY);
    ctx.stroke();
    // Cross guard stub.
    ctx.fillStyle = withAlpha(GOLD, 0.9);
    ctx.fillRect(-R * 0.2, -R * 0.66, R * 0.4, R * 0.09);
    ctx.restore();
  }
}

// ── 6. Chibi Samurai: long curved katana ─────────────────────────────────────
function drawKatana(ctx: Ctx, R: number, color: string, accent: string, secondary: string): void {
  ctx.save();
  ctx.rotate(-0.12);
  grip(ctx, R, R * 0.95, R * 0.12, color, secondary, accent);
  const tipY = -R * 2.6;
  const bend = R * 0.42;
  const g = cachedLinearGradient(ctx, 'katana', R * 0.2, -R * 0.9, bend, tipY, [
    [0, mixHex(color, NIGHT, 0.45)],
    [0.3, color],
    [0.7, mixHex(color, accent, 0.5)],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(-R * 0.15, -R * 0.92);
  ctx.quadraticCurveTo(R * 0.12, -R * 1.9, bend + R * 0.18, tipY);
  ctx.quadraticCurveTo(R * 0.38, -R * 1.8, R * 0.14, -R * 0.92);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(1.2, R * 0.055);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Bright cutting edge curve.
  ctx.strokeStyle = withAlpha(accent, 0.95);
  ctx.lineWidth = Math.max(1, R * 0.045);
  ctx.beginPath();
  ctx.moveTo(R * 0.14, -R * 0.95);
  ctx.quadraticCurveTo(R * 0.4, -R * 1.82, bend + R * 0.18, tipY);
  ctx.stroke();
  // Tsuba (round guard) with sakura cutout + hilt wrap ribbon.
  ctx.fillStyle = mixHex(color, GOLD, 0.45);
  ctx.beginPath();
  ctx.ellipse(0, -R * 0.9, R * 0.34, R * 0.12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.9);
  ctx.lineWidth = Math.max(1, R * 0.045);
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(0, -R * 0.9, R * 0.06, 0, TAU);
  ctx.fill();
  // Tassel.
  ctx.strokeStyle = withAlpha(color, 0.9);
  ctx.lineWidth = Math.max(1.4, R * 0.06);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-R * 0.05, R * 0.14);
  ctx.quadraticCurveTo(-R * 0.32, R * 0.38, -R * 0.22, R * 0.62);
  ctx.stroke();
  ctx.restore();
}

// ── 7. Cloud Sage: crystal staff with orbiting ring ──────────────────────────
function drawCrystalStaff(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 1.05, R * 0.11, color, secondary, accent);
  // Long pale shaft with spiral rune bands.
  const shaft = cachedLinearGradient(ctx, 'sage-shaft', -R * 0.08, 0, R * 0.08, 0, [
    [0, mixHex(secondary, WHITE, 0.25)],
    [0.5, mixHex(color, WHITE, 0.55)],
    [1, darken(secondary, 0.2)],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.075, -R * 1.9, R * 0.15, R * 1.9, R * 0.07);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.75);
  ctx.lineWidth = Math.max(1, R * 0.035);
  for (let i = 0; i < 4; i++) {
    const y = -R * (0.35 + i * 0.36);
    ctx.beginPath();
    ctx.moveTo(-R * 0.075, y);
    ctx.lineTo(R * 0.075, y - R * 0.1);
    ctx.stroke();
  }
  // Crescent cradle + floating crystal.
  const cy = -R * 2.12;
  ctx.strokeStyle = mixHex(GOLD, color, 0.35);
  ctx.lineWidth = Math.max(1.8, R * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.42, Math.PI * 0.18, Math.PI * 0.82, false);
  ctx.stroke();
  const bob = Math.sin(time * 3.2) * R * 0.06;
  const cg = cachedLinearGradient(ctx, 'sage-crystal', -R * 0.24, cy - R * 0.45 + bob, R * 0.24, cy + R * 0.3 + bob, [
    [0, WHITE], [0.4, accent], [1, color],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, cy - R * 0.5 + bob);
  ctx.lineTo(R * 0.26, cy - R * 0.08 + bob);
  ctx.lineTo(R * 0.15, cy + R * 0.3 + bob);
  ctx.lineTo(-R * 0.15, cy + R * 0.3 + bob);
  ctx.lineTo(-R * 0.26, cy - R * 0.08 + bob);
  ctx.closePath();
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(1.2, R * 0.05);
  ctx.stroke();
  // Inner facets.
  ctx.strokeStyle = withAlpha(WHITE, 0.6);
  ctx.lineWidth = Math.max(1, R * 0.035);
  ctx.beginPath();
  ctx.moveTo(0, cy - R * 0.5 + bob);
  ctx.lineTo(0, cy + R * 0.3 + bob);
  ctx.moveTo(-R * 0.26, cy - R * 0.08 + bob);
  ctx.lineTo(R * 0.26, cy - R * 0.08 + bob);
  ctx.stroke();
  // Orbiting cloud-mote ring.
  ctx.save();
  ctx.translate(0, cy + bob);
  ctx.rotate(time * 1.6);
  ctx.strokeStyle = withAlpha(color, 0.65);
  ctx.lineWidth = Math.max(1.2, R * 0.045);
  ctx.setLineDash([R * 0.22, R * 0.14]);
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.62, R * 0.24, 0.35, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(R * 0.6, 0, R * 0.075, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Little cloud puffs at the side.
  ctx.fillStyle = withAlpha(WHITE, 0.75);
  ctx.beginPath();
  ctx.arc(-R * 0.34, cy + R * 0.34, R * 0.14, 0, TAU);
  ctx.arc(-R * 0.52, cy + R * 0.4, R * 0.1, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, cy + bob, R * 1.0, accent, 0.5 + Math.sin(time * 4) * 0.1);
  ctx.restore();
}

// ── 8. Holy Knight: golden-neon holy sword with wing guard ───────────────────
function drawHolySword(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  grip(ctx, R, R * 0.86, R * 0.14, color, secondary, accent);
  blade(ctx, R, -R * 0.9, -R * 2.62, R * 0.4, R * 0.06, color, accent, WHITE);
  // Central radiant fuller.
  const pulse = 0.65 + Math.sin(time * 5) * 0.2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, pulse);
  ctx.lineWidth = Math.max(1.6, R * 0.07);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.02);
  ctx.lineTo(0, -R * 2.3);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const y = -R * (1.2 + i * 0.28);
    const half = R * (0.2 - i * 0.03);
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
  }
  ctx.stroke();
  ctx.restore();
  // Wing-shaped crossguard.
  guard(ctx, R, -R * 0.86, R * 0.58, R * 0.15, color, accent, true);
  for (const s of [-1, 1]) {
    ctx.fillStyle = withAlpha(WHITE, 0.7);
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(s * R * (0.36 + k * 0.12), -R * (0.86 + k * 0.02));
      ctx.quadraticCurveTo(s * R * (0.8 + k * 0.14), -R * (0.98 + k * 0.12), s * R * (0.62 + k * 0.12), -R * (0.68 + k * 0.04));
      ctx.closePath();
      ctx.fill();
    }
  }
  // Halo jewel above the hilt.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, -R * 0.86, R * 0.12, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(1, R * 0.035);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.9, R * (0.85 + glow * 0.45), color, 0.42 + pulse * 0.16);
  drawGlow(ctx, 0, -R * 0.9, R * 0.55, accent, 0.5);
  ctx.restore();
}

// ── 9. Chibi Reaper: huge curved scythe ──────────────────────────────────────
function drawScythe(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  // Long dark shaft.
  const shaft = cachedLinearGradient(ctx, 'scythe-shaft', -R * 0.08, 0, R * 0.08, 0, [
    [0, mixHex(secondary, NIGHT, 0.3)],
    [0.5, mixHex(secondary, color, 0.35)],
    [1, NIGHT],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.08, -R * 2.35, R * 0.16, R * 2.75, R * 0.08);
  ctx.fill();
  ctx.strokeStyle = withAlpha(color, 0.7);
  ctx.lineWidth = Math.max(1, R * 0.035);
  ctx.stroke();
  // Bone bands.
  ctx.fillStyle = mixHex(ICE, color, 0.35);
  for (let i = 0; i < 3; i++) {
    roundRect(ctx, -R * 0.12, -R * (0.25 + i * 0.52), R * 0.24, R * 0.1, R * 0.05);
    ctx.fill();
  }
  // Huge crescent blade sweeping to the right.
  const topY = -R * 2.3;
  const bg = cachedLinearGradient(ctx, 'scythe-blade', 0, topY, R * 1.9, topY + R * 1.1, [
    [0, mixHex(color, NIGHT, 0.2)],
    [0.35, color],
    [0.72, accent],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, topY);
  ctx.bezierCurveTo(R * 0.65, topY - R * 0.42, R * 1.55, topY - R * 0.1, R * 1.95, topY + R * 0.72);
  ctx.bezierCurveTo(R * 1.35, topY + R * 0.42, R * 0.62, topY + R * 0.3, R * 0.1, topY + R * 0.42);
  ctx.closePath();
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.3, R * 0.055);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Inner cutting edge glow.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(accent, 0.85);
  ctx.lineWidth = Math.max(1.2, R * 0.06);
  ctx.beginPath();
  ctx.moveTo(R * 0.16, topY + R * 0.36);
  ctx.bezierCurveTo(R * 0.66, topY + R * 0.22, R * 1.38, topY + R * 0.36, R * 1.9, topY + R * 0.66);
  ctx.stroke();
  drawGlow(ctx, R * 1.2, topY + R * 0.1, R * (0.7 + glow * 0.35), color, 0.45 + Math.sin(time * 4) * 0.08);
  ctx.restore();
  // Curled skull ornament at the joint + mist wisps.
  ctx.fillStyle = mixHex(ICE, WHITE, 0.4);
  ctx.beginPath();
  ctx.arc(0, topY, R * 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = NIGHT;
  ctx.beginPath();
  ctx.arc(-R * 0.07, topY + R * 0.02, R * 0.055, 0, TAU);
  ctx.arc(R * 0.07, topY + R * 0.02, R * 0.055, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(color, 0.55);
  ctx.lineWidth = Math.max(1.4, R * 0.07);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const ph = time * 2 + i * 2.1;
    ctx.beginPath();
    ctx.moveTo(-R * (0.5 + i * 0.28), topY + R * (0.7 + i * 0.34));
    ctx.quadraticCurveTo(-R * (0.85 + i * 0.3), topY + R * (0.5 + i * 0.34) + Math.sin(ph) * R * 0.12, -R * (1.15 + i * 0.28), topY + R * (0.86 + i * 0.3));
    ctx.stroke();
  }
}

// ── 10. Baby Dragon: dragon-fang sword ───────────────────────────────────────
function drawDragonFang(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  grip(ctx, R, R * 0.82, R * 0.15, color, secondary, accent);
  // Thick fang blade with serrated back edge (left side).
  const baseY = -R * 0.85;
  const tipY = -R * 2.5;
  const g = cachedLinearGradient(ctx, 'fang-blade', 0, baseY, 0, tipY, [
    [0, mixHex(secondary, NIGHT, 0.15)],
    [0.3, color],
    [0.72, accent],
    [1, WHITE],
  ]);
  ctx.beginPath();
  ctx.moveTo(-R * 0.34, baseY);
  // serrations on the left/back edge
  ctx.lineTo(-R * 0.44, -R * 1.14);
  ctx.lineTo(-R * 0.24, -R * 1.2);
  ctx.lineTo(-R * 0.38, -R * 1.5);
  ctx.lineTo(-R * 0.18, -R * 1.56);
  ctx.lineTo(-R * 0.3, -R * 1.86);
  ctx.quadraticCurveTo(-R * 0.14, tipY + R * 0.2, 0, tipY);
  // smooth cutting edge on the right
  ctx.quadraticCurveTo(R * 0.32, -R * 2.05, R * 0.4, -R * 1.5);
  ctx.quadraticCurveTo(R * 0.44, -R * 1.1, R * 0.3, baseY);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha(mixHex(WHITE, accent, 0.3), 0.95);
  ctx.lineWidth = Math.max(1.2, R * 0.055);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Scale plates along the spine.
  ctx.fillStyle = withAlpha(secondary, 0.9);
  for (let i = 0; i < 3; i++) {
    const y = -R * (1.15 + i * 0.38);
    ctx.beginPath();
    ctx.ellipse(-R * 0.12, y, R * 0.1, R * 0.14, 0.25, 0, TAU);
    ctx.fill();
  }
  // Dragon-head guard with glowing eye + horns.
  const gy = -R * 0.84;
  ctx.fillStyle = mixHex(color, NIGHT, 0.25);
  ctx.beginPath();
  ctx.moveTo(-R * 0.44, gy + R * 0.08);
  ctx.quadraticCurveTo(-R * 0.3, gy - R * 0.34, R * 0.05, gy - R * 0.26);
  ctx.quadraticCurveTo(R * 0.5, gy - R * 0.2, R * 0.62, gy + R * 0.1);
  ctx.quadraticCurveTo(R * 0.28, gy + R * 0.02, R * 0.14, gy + R * 0.24);
  ctx.lineTo(-R * 0.2, gy + R * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.9);
  ctx.lineWidth = Math.max(1, R * 0.045);
  ctx.stroke();
  // Horns.
  for (const s of [-1, 1]) {
    ctx.fillStyle = withAlpha(accent, 0.95);
    ctx.beginPath();
    ctx.moveTo(s * R * 0.16, gy - R * 0.26);
    ctx.lineTo(s * R * 0.36, gy - R * 0.58);
    ctx.lineTo(s * R * 0.32, gy - R * 0.16);
    ctx.closePath();
    ctx.fill();
  }
  // Glowing eye.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, R * 0.12, gy - R * 0.06, R * (0.42 + Math.sin(time * 5) * 0.05), accent, 0.75);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(R * 0.12, gy - R * 0.06, R * 0.075, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ── 11. Phoenix Angel: fire halberd ──────────────────────────────────────────
function drawPhoenixHalberd(ctx: Ctx, R: number, color: string, accent: string, secondary: string, time: number): void {
  // Long golden pole.
  const shaft = cachedLinearGradient(ctx, 'phoenix-pole', -R * 0.07, 0, R * 0.07, 0, [
    [0, darken(secondary, 0.1)],
    [0.5, mixHex(GOLD, WHITE, 0.35)],
    [1, secondary],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.065, -R * 2.1, R * 0.13, R * 2.55, R * 0.065);
  ctx.fill();
  // Flame-feather axe blade sweeping left.
  const gy = -R * 2.2;
  const fg = cachedLinearGradient(ctx, 'phoenix-blade', -R * 1.5, gy, R * 0.3, gy + R * 0.8, [
    [0, WHITE],
    [0.28, accent],
    [0.62, EMBER],
    [1, color],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, gy - R * 0.24);
  ctx.bezierCurveTo(-R * 0.72, gy - R * 0.5, -R * 1.4, gy + R * 0.08, -R * 1.52, gy + R * 0.78);
  ctx.bezierCurveTo(-R * 0.95, gy + R * 0.5, -R * 0.58, gy + R * 0.62, -R * 0.2, gy + R * 0.3);
  ctx.bezierCurveTo(-R * 0.46, gy + R * 0.22, -R * 0.36, gy - R * 0.02, 0, gy - R * 0.24);
  ctx.closePath();
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.92);
  ctx.lineWidth = Math.max(1.2, R * 0.05);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Feather notches.
  ctx.strokeStyle = withAlpha(color, 0.8);
  ctx.lineWidth = Math.max(1.2, R * 0.045);
  for (let i = 0; i < 3; i++) {
    const f = i / 3;
    ctx.beginPath();
    ctx.moveTo(-R * (0.3 + f * 0.4), gy + R * (0.02 + f * 0.14));
    ctx.quadraticCurveTo(-R * (0.6 + f * 0.5), gy + R * (0.46 + f * 0.14), -R * (0.95 + f * 0.3), gy + R * (0.56 + f * 0.12));
    ctx.stroke();
  }
  // Phoenix-head spear tip with crest.
  const tipY = -R * 2.95;
  ctx.beginPath();
  ctx.moveTo(0, tipY);
  ctx.quadraticCurveTo(R * 0.34, -R * 2.5, R * 0.16, gy - R * 0.2);
  ctx.lineTo(-R * 0.16, gy - R * 0.2);
  ctx.quadraticCurveTo(-R * 0.34, -R * 2.5, 0, tipY);
  ctx.closePath();
  const tg = cachedLinearGradient(ctx, 'phoenix-tip', 0, tipY, 0, gy, [
    [0, WHITE], [0.45, accent], [1, EMBER],
  ]);
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(1.2, R * 0.05);
  ctx.stroke();
  // Flowing ribbon feathers at the neck.
  const sway = Math.sin(time * 5) * R * 0.12;
  ctx.strokeStyle = withAlpha(color, 0.9);
  ctx.lineWidth = Math.max(1.8, R * 0.075);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(R * 0.06, gy - R * (0.1 + i * 0.2));
    ctx.bezierCurveTo(R * 0.55, gy - R * 0.2 + sway, R * 0.86, gy + R * 0.12 + sway, R * 0.62, gy + R * (0.52 + i * 0.2) + sway);
    ctx.stroke();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, -R * 0.3, gy - R * 0.1, R * 1.05, EMBER, 0.5 + Math.sin(time * 6) * 0.1);
  drawGlow(ctx, 0, tipY + R * 0.25, R * 0.55, accent, 0.7);
  ctx.restore();
}

// ── 12. Neon God: multi-layer cosmic giant weapon ────────────────────────────
function drawCosmic(ctx: Ctx, R: number, color: string, accent: string, secondary: string, glow: number, time: number): void {
  // Star-forged shaft.
  const shaft = cachedLinearGradient(ctx, 'cosmic-shaft', -R * 0.12, 0, R * 0.12, 0, [
    [0, NIGHT],
    [0.5, mixHex(secondary, color, 0.55)],
    [1, NIGHT],
  ]);
  ctx.fillStyle = shaft;
  roundRect(ctx, -R * 0.11, -R * 1.1, R * 0.22, R * 1.55, R * 0.1);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.8);
  ctx.lineWidth = Math.max(1.2, R * 0.04);
  ctx.stroke();
  // Three stacked energy blade layers (outer magenta → mid violet → core white-cyan).
  const layers: Array<{ half: number; tip: number; col: string; edge: string; alpha: number }> = [
    { half: R * 0.62, tip: -R * 3.05, col: color, edge: color, alpha: 0.85 },
    { half: R * 0.44, tip: -R * 2.95, col: VIOLET, edge: accent, alpha: 0.9 },
    { half: R * 0.24, tip: -R * 2.82, col: accent, edge: WHITE, alpha: 1 },
  ];
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li]!;
    const g = cachedLinearGradient(ctx, `cosmic-layer-${li}`, 0, -R * 1.0, 0, L.tip, [
      [0, withAlpha(secondary, 0.7)],
      [0.3, L.col],
      [0.75, mixHex(L.col, L.edge, 0.65)],
      [1, WHITE],
    ]);
    ctx.beginPath();
    ctx.moveTo(-L.half, -R * 1.02);
    ctx.lineTo(-L.half * 0.72, -R * 1.5);
    ctx.lineTo(-L.half * 1.1, -R * 1.72);
    ctx.lineTo(-L.half * 0.5, -R * 2.12);
    ctx.quadraticCurveTo(-L.half * 0.28, L.tip + R * 0.3, 0, L.tip);
    ctx.quadraticCurveTo(L.half * 0.28, L.tip + R * 0.3, L.half * 0.5, -R * 2.12);
    ctx.lineTo(L.half * 1.1, -R * 1.72);
    ctx.lineTo(L.half * 0.72, -R * 1.5);
    ctx.lineTo(L.half, -R * 1.02);
    ctx.quadraticCurveTo(0, -R * 0.86, -L.half, -R * 1.02);
    ctx.closePath();
    ctx.globalAlpha = L.alpha;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(L.edge, 0.95);
    ctx.lineWidth = Math.max(1.2, R * (0.07 - li * 0.015));
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Central star core + energy crack lines.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.85);
  ctx.lineWidth = Math.max(1.2, R * 0.045);
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.25);
  ctx.lineTo(0, -R * 2.62);
  ctx.moveTo(-R * 0.26, -R * 1.62);
  ctx.lineTo(R * 0.26, -R * 1.62);
  ctx.moveTo(-R * 0.18, -R * 2.0);
  ctx.lineTo(R * 0.18, -R * 2.0);
  ctx.stroke();
  ctx.restore();
  // Star-shaped cosmic guard.
  const gy = -R * 0.98;
  ctx.fillStyle = mixHex(GOLD, accent, 0.4);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + time * 0.4;
    const rr = i % 2 === 0 ? R * 0.44 : R * 0.18;
    const px = Math.cos(a) * rr;
    const py = gy + Math.sin(a) * rr * 0.6;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = Math.max(1, R * 0.04);
  ctx.stroke();
  // Halo rings orbiting the blade.
  ctx.save();
  ctx.translate(0, -R * 1.85);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.rotate(time * (1.2 + i * 0.6) + i * 1.1);
    ctx.strokeStyle = withAlpha(i === 0 ? accent : color, 0.75);
    ctx.lineWidth = Math.max(1.2, R * 0.045);
    ctx.setLineDash([R * 0.42, R * 0.24]);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * (1.18 - i * 0.22), R * (0.3 - i * 0.05), 0.55 + i * 0.5, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.setLineDash([]);
  // Galaxy motes.
  for (let i = 0; i < 4; i++) {
    const a = time * (1.4 + i * 0.3) + i * 1.7;
    drawGlow(ctx, Math.cos(a) * R * 0.86, Math.sin(a * 1.3) * R * 0.5, R * 0.26, i % 2 ? accent : color, 0.85);
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 2.0, R * (1.15 + glow * 0.45), color, 0.5 + Math.sin(time * 5) * 0.1);
  drawGlow(ctx, 0, -R * 2.8, R * 0.5, accent, 0.8);
  ctx.restore();
}

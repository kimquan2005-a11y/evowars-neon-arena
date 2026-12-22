import type { WeaponKind } from '../shared/evolution';
import { ICE, WHITE, darken, withAlpha } from './palette';
import { TAU, drawGlow, fillPolygon, polygonPath, roundRect } from './RenderUtils';

/**
 * Procedural weapons. Called with the canvas already translated to the hand
 * pivot and rotated so that "forward" points along -y. `R` is the tier radius.
 */
export function drawWeapon(
  ctx: CanvasRenderingContext2D,
  kind: WeaponKind,
  R: number,
  color: string,
  accent: string,
  glow: number,
  time: number,
): void {
  // Soft bloom following the weapon from the hand.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.15, R * (1.25 + glow * 0.45), color, 0.16 + glow * 0.2);
  drawGlow(ctx, 0, -R * 1.9, R * 0.7, accent, 0.22 + glow * 0.25);
  ctx.restore();

  switch (kind) {
    case 'paw': drawClaw(ctx, R, color, accent); break;
    case 'trident': drawSpear(ctx, R, color, accent); break;
    case 'flameAxe': drawAxe(ctx, R, color, accent); break;
    case 'longsword': drawLongsword(ctx, R, color, accent); break;
    case 'starWand': drawStarWand(ctx, R, color, accent, time); break;
    case 'katana': drawKatana(ctx, R, color, accent); break;
    case 'holyStaff': drawHolyStaff(ctx, R, color, accent, time); break;
    case 'scythe': drawScythe(ctx, R, color, accent, time); break;
    case 'greatsword': drawGreatsword(ctx, R, color, accent); break;
    case 'plasma': drawPlasma(ctx, R, color, accent, time); break;
    case 'halberd': drawHalberd(ctx, R, color, accent); break;
    case 'cosmic': drawCosmic(ctx, R, color, accent, time); break;
  }
}

type Ctx = CanvasRenderingContext2D;

/** Cute pastel star wand for the Star Mage. */
function drawStarWand(ctx: Ctx, R: number, color: string, accent: string, time: number): void {
  hilt(ctx, R, 1.15, 0.4, '#f4e9ff');
  // Ribbon bow under the star.
  ctx.fillStyle = withAlpha(color, 0.95);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, -R * 1.08);
    ctx.quadraticCurveTo(s * R * 0.38, -R * 1.34, s * R * 0.42, -R * 0.98);
    ctx.quadraticCurveTo(s * R * 0.2, -R * 0.9, 0, -R * 1.08);
    ctx.fill();
  }
  // Rounded 5-point star.
  const cy = -R * 1.72;
  const outer = R * 0.62;
  const inner = R * 0.3;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? outer : inner;
    pts.push([Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  const g = ctx.createRadialGradient(0, cy, R * 0.05, 0, cy, outer);
  g.addColorStop(0, WHITE);
  g.addColorStop(0.45, accent);
  g.addColorStop(1, color);
  ctx.save();
  ctx.lineJoin = 'round';
  fillPolygon(ctx, pts, g);
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = Math.max(1.6, R * 0.07);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, cy, R * 1.05, accent, 0.6 + Math.sin(time * 5) * 0.08);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.12, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Cute cherub staff: golden ring, little wings and a heart gem. */
function drawHolyStaff(ctx: Ctx, R: number, color: string, accent: string, time: number): void {
  hilt(ctx, R, 1.55, 0.5, '#fff3d0');
  const cy = -R * 1.95;
  // Little wings on both sides of the ring.
  for (const s of [-1, 1]) {
    const wing: Array<[number, number]> = [
      [s * R * 0.34, cy + R * 0.1],
      [s * R * 0.86, cy - R * 0.28],
      [s * R * 0.74, cy + R * 0.02],
      [s * R * 0.92, cy + R * 0.2],
      [s * R * 0.6, cy + R * 0.3],
      [s * R * 0.36, cy + R * 0.34],
    ];
    fillPolygon(ctx, wing, withAlpha(WHITE, 0.95));
    edge(ctx, wing, withAlpha(accent, 0.95), 1.5);
  }
  // Halo ring.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, cy, R * 1.15, accent, 0.6 + Math.sin(time * 4) * 0.08);
  ctx.strokeStyle = accent;
  ctx.lineWidth = R * 0.16;
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.44, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(WHITE, 0.95);
  ctx.lineWidth = R * 0.06;
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.44, 0, TAU);
  ctx.stroke();
  ctx.restore();
  // Heart gem.
  const hs = R * 0.26;
  ctx.fillStyle = withAlpha(color, 1);
  ctx.beginPath();
  ctx.moveTo(0, cy + hs * 0.9);
  ctx.bezierCurveTo(-hs * 1.5, cy - hs * 0.1, -hs * 0.6, cy - hs * 1.1, 0, cy - hs * 0.35);
  ctx.bezierCurveTo(hs * 0.6, cy - hs * 1.1, hs * 1.5, cy - hs * 0.1, 0, cy + hs * 0.9);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.9);
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function hilt(ctx: Ctx, R: number, from = 0.35, to = 0.2, color = '#1a1533'): void {
  const w = Math.max(4, R * 0.09);
  ctx.fillStyle = color;
  roundRect(ctx, -w / 2, -R * from, w, R * (from + to), w / 2);
  ctx.fill();
  ctx.strokeStyle = withAlpha(WHITE, 0.22);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-w * 0.18, -R * from);
  ctx.lineTo(-w * 0.18, R * to);
  ctx.stroke();
}

function bladeGradient(ctx: Ctx, R: number, color: string, accent: string): CanvasGradient {
  const g = ctx.createLinearGradient(0, -R * 2.8, 0, R * 0.3);
  g.addColorStop(0, WHITE);
  g.addColorStop(0.22, accent);
  g.addColorStop(0.6, color);
  g.addColorStop(1, darken(color, 0.45));
  return g;
}

/** Bright cutting edge + crisp outline. */
function edge(ctx: Ctx, pts: Array<[number, number]>, stroke = withAlpha(WHITE, 0.92), width = 1.6): void {
  polygonPath(ctx, pts);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawClaw(ctx: Ctx, R: number, color: string, accent: string): void {
  for (let i = -1; i <= 1; i++) {
    const off = i * R * 0.2;
    const len = R * (i === 0 ? 1.22 : 0.98);
    const tipX = off + i * R * 0.16;
    ctx.beginPath();
    ctx.moveTo(off - R * 0.07, R * 0.08);
    ctx.quadraticCurveTo(off + i * R * 0.05, -len * 0.6, tipX, -len);
    ctx.quadraticCurveTo(off + R * 0.16, -len * 0.45, off + R * 0.08, R * 0.06);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, darken(color, 0.35));
    g.addColorStop(0.55, accent);
    g.addColorStop(1, WHITE);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(WHITE, 0.75);
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
  drawGlow(ctx, 0, -R * 1.1, R * 0.55, accent, 0.55);
}

function drawSpear(ctx: Ctx, R: number, color: string, accent: string): void {
  hilt(ctx, R, 1.15, 0.45, '#231a3d');
  // Tassel.
  ctx.strokeStyle = withAlpha(accent, 0.85);
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -R * 1.02);
  ctx.quadraticCurveTo(R * 0.28, -R * 0.86, R * 0.2, -R * 0.6);
  ctx.moveTo(0, -R * 1.02);
  ctx.quadraticCurveTo(-R * 0.24, -R * 0.8, -R * 0.16, -R * 0.55);
  ctx.stroke();
  // Leaf blade.
  const pts: Array<[number, number]> = [
    [0, -R * 2.42],
    [R * 0.19, -R * 1.78],
    [R * 0.07, -R * 1.55],
    [-R * 0.07, -R * 1.55],
    [-R * 0.19, -R * 1.78],
  ];
  fillPolygon(ctx, pts, bladeGradient(ctx, R, color, accent));
  edge(ctx, pts);
  ctx.beginPath();
  ctx.moveTo(0, -R * 2.32);
  ctx.lineTo(0, -R * 1.62);
  ctx.strokeStyle = withAlpha(WHITE, 0.8);
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

function drawAxe(ctx: Ctx, R: number, color: string, accent: string): void {
  hilt(ctx, R, 1.6, 0.55, '#261630');
  for (const side of [-1, 1]) {
    const pts: Array<[number, number]> = side === 1
      ? [[R * 0.08, -R * 1.72], [R * 0.62, -R * 1.95], [R * 0.86, -R * 1.42], [R * 0.5, -R * 1.12], [R * 0.08, -R * 1.28]]
      : [[-R * 0.08, -R * 1.72], [-R * 0.62, -R * 1.95], [-R * 0.86, -R * 1.42], [-R * 0.5, -R * 1.12], [-R * 0.08, -R * 1.28]];
    const g = ctx.createLinearGradient(side * R * 0.05, 0, side * R * 0.86, 0);
    g.addColorStop(0, darken(color, 0.4));
    g.addColorStop(0.55, color);
    g.addColorStop(1, accent);
    fillPolygon(ctx, pts, g);
    edge(ctx, pts, withAlpha(WHITE, 0.88), 1.8);
  }
  // Top spike.
  fillPolygon(ctx, [[0, -R * 2.16], [R * 0.12, -R * 1.7], [-R * 0.12, -R * 1.7]], accent);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.75);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(R * 0.14, -R * 1.46, R * 0.56, -1.25, 1.15);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-R * 0.14, -R * 1.46, R * 0.56, Math.PI - 1.15, Math.PI + 1.25);
  ctx.stroke();
  ctx.restore();
}

function drawLongsword(ctx: Ctx, R: number, color: string, accent: string): void {
  hilt(ctx, R, 0.52, 0.3, '#1d2340');
  // Pommel gem.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, R * 0.34, R * 0.09, 0, TAU);
  ctx.fill();
  // Crossguard.
  ctx.fillStyle = darken(color, 0.3);
  roundRect(ctx, -R * 0.44, -R * 0.14, R * 0.88, R * 0.12, R * 0.05);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.9);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const pts: Array<[number, number]> = [
    [0, -R * 2.3],
    [R * 0.17, -R * 2.02],
    [R * 0.15, -R * 0.12],
    [-R * 0.15, -R * 0.12],
    [-R * 0.17, -R * 2.02],
  ];
  fillPolygon(ctx, pts, bladeGradient(ctx, R, color, accent));
  edge(ctx, pts, withAlpha(WHITE, 0.95), 1.8);
  ctx.beginPath();
  ctx.moveTo(0, -R * 2.14);
  ctx.lineTo(0, -R * 0.32);
  ctx.strokeStyle = withAlpha(WHITE, 0.75);
  ctx.lineWidth = R * 0.045;
  ctx.stroke();
  // Side fuller glow.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.35, R * 0.5, accent, 0.4);
  ctx.restore();
}

function drawKatana(ctx: Ctx, R: number, color: string, accent: string): void {
  // Wrapped handle.
  hilt(ctx, R, 0.5, 0.36, '#2a1622');
  ctx.strokeStyle = withAlpha(accent, 0.7);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    const y = -R * 0.42 + i * R * 0.1;
    ctx.beginPath();
    ctx.moveTo(-R * 0.055, y);
    ctx.lineTo(R * 0.055, y + R * 0.05);
    ctx.stroke();
  }
  // Guard disc.
  ctx.fillStyle = darken(color, 0.35);
  ctx.beginPath();
  ctx.ellipse(0, -R * 0.06, R * 0.23, R * 0.075, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(accent, 0.9);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Curved blade.
  const outer: Array<[number, number]> = [
    [R * 0.08, -R * 2.5],
    [R * 0.24, -R * 1.95],
    [R * 0.16, -R * 1.19],
    [R * 0.07, -R * 0.08],
    [-R * 0.06, -R * 0.08],
    [-R * 0.01, -R * 1.15],
    [R * 0.03, -R * 1.92],
  ];
  const g = ctx.createLinearGradient(0, -R * 2.5, 0, 0);
  g.addColorStop(0, WHITE);
  g.addColorStop(0.3, accent);
  g.addColorStop(0.75, color);
  g.addColorStop(1, darken(color, 0.4));
  fillPolygon(ctx, outer, g);
  edge(ctx, outer, withAlpha(WHITE, 0.95), 1.7);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.83);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(R * 0.08, -R * 2.4);
  ctx.quadraticCurveTo(R * 0.22, -R * 1.8, R * 0.15, -R * 1.15);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(color, 0.5);
  ctx.lineWidth = R * 0.2;
  ctx.beginPath();
  ctx.moveTo(R * 0.13, -R * 2.3);
  ctx.quadraticCurveTo(R * 0.26, -R * 1.8, R * 0.17, -R * 1.0);
  ctx.stroke();
  ctx.restore();
}

function drawScythe(ctx: Ctx, R: number, color: string, accent: string, time: number): void {
  hilt(ctx, R, 2.18, 0.62, '#1c2440');
  // Frost wraps around the shaft.
  ctx.strokeStyle = withAlpha(ICE, 0.5);
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const y = -R * (0.45 + i * 0.42);
    ctx.beginPath();
    ctx.ellipse(0, y, R * 0.085, R * 0.045, 0.3, 0, TAU);
    ctx.stroke();
  }
  // Large crescent blade sweeping right.
  const blade: Array<[number, number]> = [
    [-R * 0.06, -R * 2.3],
    [R * 0.62, -R * 2.38],
    [R * 1.26, -R * 1.98],
    [R * 1.5, -R * 1.36],
    [R * 0.86, -R * 1.72],
    [R * 0.28, -R * 1.82],
    [-R * 0.06, -R * 1.94],
  ];
  const g = ctx.createLinearGradient(0, -R * 2.3, R * 1.4, -R * 1.4);
  g.addColorStop(0, WHITE);
  g.addColorStop(0.35, accent);
  g.addColorStop(0.75, color);
  g.addColorStop(1, withAlpha(darken(color, 0.5), 0.9));
  fillPolygon(ctx, blade, g);
  edge(ctx, blade, withAlpha(ICE, 0.95), 2);
  // Inner cutting edge.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(WHITE, 0.88 + Math.sin(time * 4) * 0.08);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(R * 0.04, -R * 2.24);
  ctx.quadraticCurveTo(R * 0.98, -R * 2.22, R * 1.4, -R * 1.46);
  ctx.stroke();
  drawGlow(ctx, R * 0.82, -R * 1.94, R * 0.72, ICE, 0.55);
  ctx.restore();
  // Ice shard on the shaft top.
  fillPolygon(ctx, [[-R * 0.1, -R * 2.14], [-R * 0.28, -R * 2.5], [-R * 0.02, -R * 2.32]], withAlpha(ICE, 0.9));
}

function drawGreatsword(ctx: Ctx, R: number, color: string, accent: string): void {
  hilt(ctx, R, 0.55, 0.36, '#2d0d1c');
  // Horned guard.
  const guard: Array<[number, number]> = [
    [-R * 0.56, -R * 0.3], [-R * 0.28, -R * 0.14], [R * 0.28, -R * 0.14], [R * 0.56, -R * 0.3],
    [R * 0.34, R * 0.02], [-R * 0.34, R * 0.02],
  ];
  fillPolygon(ctx, guard, darken(color, 0.35));
  edge(ctx, guard, withAlpha(accent, 0.9), 1.5);
  // Jagged wide blade.
  const pts: Array<[number, number]> = [
    [0, -R * 2.86],
    [R * 0.28, -R * 2.46],
    [R * 0.2, -R * 2.22],
    [R * 0.33, -R * 1.94],
    [R * 0.25, -R * 1.64],
    [R * 0.3, -R * 1.3],
    [R * 0.2, -R * 0.12],
    [-R * 0.2, -R * 0.12],
    [-R * 0.3, -R * 1.3],
    [-R * 0.25, -R * 1.64],
    [-R * 0.33, -R * 1.94],
    [-R * 0.2, -R * 2.22],
    [-R * 0.28, -R * 2.46],
  ];
  const g = ctx.createLinearGradient(-R * 0.3, -R * 2.8, R * 0.3, 0);
  g.addColorStop(0, '#2a0816');
  g.addColorStop(0.35, darken(color, 0.3));
  g.addColorStop(0.7, color);
  g.addColorStop(1, '#3d0b1e');
  fillPolygon(ctx, pts, g);
  edge(ctx, pts, withAlpha(WHITE, 0.9), 2.1);
  // Molten cracks.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = withAlpha(accent, 0.95);
  ctx.lineWidth = R * 0.055;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(0, -R * 2.6);
  ctx.lineTo(-R * 0.08, -R * 2.1);
  ctx.lineTo(R * 0.1, -R * 1.74);
  ctx.lineTo(-R * 0.06, -R * 1.28);
  ctx.lineTo(R * 0.06, -R * 0.8);
  ctx.lineTo(0, -R * 0.32);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(WHITE, 0.72);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  drawGlow(ctx, 0, -R * 1.5, R * 0.95, accent, 0.4);
  ctx.restore();
}

function drawPlasma(ctx: Ctx, R: number, color: string, accent: string, time: number): void {
  // Mechanical hilt block.
  ctx.fillStyle = '#1b2740';
  roundRect(ctx, -R * 0.2, -R * 0.62, R * 0.4, R * 0.7, R * 0.07);
  ctx.fill();
  ctx.strokeStyle = withAlpha(color, 0.9);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fillRect(-R * 0.1, -R * 0.46, R * 0.2, R * 0.08);
  // Emitter prongs.
  fillPolygon(ctx, [[-R * 0.22, -R * 0.62], [-R * 0.34, -R * 0.84], [-R * 0.08, -R * 0.66]], '#2a3a5c');
  fillPolygon(ctx, [[R * 0.22, -R * 0.62], [R * 0.34, -R * 0.84], [R * 0.08, -R * 0.66]], '#2a3a5c');
  // Energy blade.
  const flicker = 0.88 + Math.sin(time * 31) * 0.06 + Math.sin(time * 17) * 0.05;
  const top = -R * 2.95;
  const w = R * 0.19;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 1.8, R * 1.15, color, 0.42 * flicker);
  for (const [width, alpha] of [[w * 1.7, 0.28], [w * 1.05, 0.62], [w * 0.46, 0.96]] as const) {
    polygonPath(ctx, [[-width, -R * 0.62], [0, top], [width, -R * 0.62]]);
    ctx.fillStyle = width < w * 0.6 ? withAlpha(WHITE, alpha) : withAlpha(color, alpha * flicker);
    ctx.fill();
  }
  ctx.strokeStyle = withAlpha(ICE, 0.9);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.7);
  ctx.lineTo(0, top + R * 0.12);
  ctx.stroke();
  // Energy sparks along the edge.
  for (let i = 0; i < 3; i++) {
    const yy = -R * (0.9 + i * 0.62);
    const sx = Math.sin(time * 9 + i * 2.4) * w * 1.9;
    ctx.fillStyle = withAlpha(WHITE, 0.85);
    ctx.fillRect(sx - 1.2, yy, 2.4, 2.4);
  }
  ctx.restore();
}

function drawHalberd(ctx: Ctx, R: number, color: string, accent: string): void {
  hilt(ctx, R, 2.35, 0.6, '#13324a');
  // Spear tip.
  const tip: Array<[number, number]> = [
    [0, -R * 2.96], [R * 0.15, -R * 2.52], [R * 0.05, -R * 2.3], [-R * 0.05, -R * 2.3], [-R * 0.15, -R * 2.52],
  ];
  fillPolygon(ctx, tip, bladeGradient(ctx, R, color, accent));
  edge(ctx, tip, withAlpha(WHITE, 0.9), 1.7);
  // Moon crescent blade on the right.
  const cres: Array<[number, number]> = [
    [R * 0.06, -R * 2.26], [R * 0.62, -R * 2.36], [R * 1.04, -R * 1.95], [R * 0.92, -R * 1.56],
    [R * 0.56, -R * 1.84], [R * 0.06, -R * 1.86],
  ];
  const g = ctx.createLinearGradient(0, -R * 2.3, R, -R * 1.6);
  g.addColorStop(0, darken(color, 0.25));
  g.addColorStop(0.6, color);
  g.addColorStop(1, WHITE);
  fillPolygon(ctx, cres, g);
  edge(ctx, cres, withAlpha(WHITE, 0.9), 1.7);
  // Dragon-scale notches along the shaft.
  ctx.strokeStyle = withAlpha(accent, 0.75);
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const y = -R * (0.35 + i * 0.34);
    ctx.beginPath();
    ctx.moveTo(-R * 0.1, y);
    ctx.lineTo(0, y - R * 0.1);
    ctx.lineTo(R * 0.1, y);
    ctx.stroke();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, R * 0.5, -R * 2.0, R * 0.62, accent, 0.5);
  ctx.restore();
}

function drawCosmic(ctx: Ctx, R: number, color: string, accent: string, time: number): void {
  hilt(ctx, R, 0.6, 0.42, '#1d1552');
  // Star guard.
  ctx.fillStyle = accent;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const x = Math.cos(a) * R * 0.3;
    const y = -R * 0.1 + Math.sin(a) * R * 0.2;
    polygonPath(ctx, [[x, y - R * 0.09], [x + R * 0.09, y], [x, y + R * 0.09], [x - R * 0.09, y]]);
    ctx.fill();
  }
  // Cosmic blade.
  const pts: Array<[number, number]> = [
    [0, -R * 3.0],
    [R * 0.22, -R * 2.52],
    [R * 0.15, -R * 1.7],
    [R * 0.18, -R * 0.96],
    [R * 0.1, -R * 0.14],
    [-R * 0.1, -R * 0.14],
    [-R * 0.18, -R * 0.96],
    [-R * 0.15, -R * 1.7],
    [-R * 0.22, -R * 2.52],
  ];
  const g = ctx.createLinearGradient(0, -R * 3, 0, 0);
  g.addColorStop(0, WHITE);
  g.addColorStop(0.25, accent);
  g.addColorStop(0.6, color);
  g.addColorStop(1, '#2a1a78');
  fillPolygon(ctx, pts, g);
  edge(ctx, pts, withAlpha(WHITE, 0.95), 1.9);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Inner nebula vein + galaxy motes along the blade.
  ctx.strokeStyle = withAlpha(WHITE, 0.88);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -R * 2.9);
  ctx.quadraticCurveTo(R * 0.08, -R * 1.8, 0, -R * 0.3);
  ctx.stroke();
  drawGlow(ctx, 0, -R * 1.55, R * 0.95, color, 0.42);
  for (let i = 0; i < 4; i++) {
    const yy = -R * (0.8 + i * 0.5);
    const xx = Math.sin(time * 1.6 + i * 1.9) * R * 0.07;
    ctx.fillStyle = withAlpha(ICE, 0.95);
    ctx.beginPath();
    ctx.arc(xx, yy, 1.5 + (i % 2), 0, TAU);
    ctx.fill();
  }
  // Orbiting ring fragments around the blade.
  ctx.strokeStyle = withAlpha(accent, 0.8);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -R * 1.72, R * 0.5, R * 0.17, time * 0.9, 0.2, 2.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -R * 1.72, R * 0.5, R * 0.17, -time * 0.7 + 1, Math.PI + 0.3, Math.PI + 2.7);
  ctx.stroke();
  ctx.restore();
}

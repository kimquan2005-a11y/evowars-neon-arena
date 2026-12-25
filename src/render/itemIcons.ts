import { ITEMS, RARITY_RING } from '../shared/items';
import type { PickupKind } from '../shared/types';
import { CYAN, GOLD, INK, WHITE, lighten, withAlpha } from './palette';
import { TAU, cachedRadialGradient, drawGlow } from './RenderUtils';

type Ctx = CanvasRenderingContext2D;

function poly(ctx: Ctx, pts: Array<[number, number]>, fill: string): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * Procedural icon for any of the 20 pickup kinds, drawn centered at (x, y)
 * with radius `s`. Pure additive-friendly vector shapes, no bitmaps.
 */
export function drawItemIcon(ctx: Ctx, kind: PickupKind, x: number, y: number, s: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  const col = ITEMS[kind].color;
  const col2 = ITEMS[kind].color2;
  switch (kind) {
    case 'xp':
    case 'xpBig':
      // XP gems are drawn directly in drawPickupSprite (inked orb + bright core).
      break;
    case 'heal': {
      ctx.fillStyle = withAlpha(col, 0.95);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.72);
      ctx.bezierCurveTo(-s * 1.25, -s * 0.1, -s * 0.5, -s * 0.95, 0, -s * 0.3);
      ctx.bezierCurveTo(s * 0.5, -s * 0.95, s * 1.25, -s * 0.1, 0, s * 0.72);
      ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.fillRect(-s * 0.14, -s * 0.36, s * 0.28, s * 0.72);
      ctx.fillRect(-s * 0.36, -s * 0.14, s * 0.72, s * 0.28);
      break;
    }
    case 'shield': {
      poly(ctx, [[0, -s * 0.86], [s * 0.72, -s * 0.52], [s * 0.62, s * 0.22], [0, s * 0.86], [-s * 0.62, s * 0.22], [-s * 0.72, -s * 0.52]], col);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.12;
      ctx.stroke();
      poly(ctx, [[0, -s * 0.48], [s * 0.36, -s * 0.3], [0, s * 0.42], [-s * 0.36, -s * 0.3]], withAlpha(WHITE, 0.85));
      break;
    }
    case 'fury': {
      const f = 1 + Math.sin(time * 12) * 0.08;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.95 * f);
      ctx.bezierCurveTo(s * 0.72, -s * 0.2, s * 0.86, s * 0.4, s * 0.36, s * 0.76);
      ctx.quadraticCurveTo(0, s * 1.0, -s * 0.36, s * 0.76);
      ctx.bezierCurveTo(-s * 0.86, s * 0.4, -s * 0.6, -s * 0.1, -s * 0.26, -s * 0.4);
      ctx.quadraticCurveTo(-s * 0.2, -s * 0.05, 0, -s * 0.95 * f);
      ctx.fill();
      ctx.fillStyle = withAlpha('#fff3a0', 0.95);
      ctx.beginPath();
      ctx.ellipse(0, s * 0.38, s * 0.26, s * 0.34, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case 'haste': {
      poly(ctx, [[s * 0.24, -s * 0.95], [-s * 0.52, s * 0.08], [-s * 0.06, s * 0.08], [-s * 0.26, s * 0.95], [s * 0.54, -s * 0.16], [s * 0.06, -s * 0.16]], col);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.1;
      ctx.stroke();
      break;
    }
    case 'giantBlade': {
      poly(ctx, [[0, -s * 1.0], [s * 0.26, -s * 0.62], [s * 0.2, s * 0.22], [-s * 0.2, s * 0.22], [-s * 0.26, -s * 0.62]], col);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.1;
      ctx.stroke();
      ctx.fillStyle = col2;
      ctx.fillRect(-s * 0.5, s * 0.2, s, s * 0.16);
      ctx.fillRect(-s * 0.1, s * 0.3, s * 0.2, s * 0.5);
      break;
    }
    case 'lifesteal': {
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(s * 0.1, -s * 0.05, s * 0.58, Math.PI * 0.15, Math.PI * 1.25);
      ctx.stroke();
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.08;
      ctx.stroke();
      ctx.fillStyle = col2;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.06);
      ctx.bezierCurveTo(s * 0.36, s * 0.42, s * 0.26, s * 0.86, 0, s * 0.86);
      ctx.bezierCurveTo(-s * 0.26, s * 0.86, -s * 0.36, s * 0.42, 0, s * 0.06);
      ctx.fill();
      break;
    }
    case 'frost': {
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.14;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3 + time * 0.4;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * s * 0.8, -Math.sin(a) * s * 0.8);
        ctx.lineTo(Math.cos(a) * s * 0.8, Math.sin(a) * s * 0.8);
        ctx.stroke();
      }
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.06;
      ctx.stroke();
      break;
    }
    case 'fireAura': {
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.2;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.58, time * 3, time * 3 + Math.PI * 1.5);
      ctx.stroke();
      ctx.strokeStyle = col2;
      ctx.lineWidth = s * 0.1;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.58, time * 3 + Math.PI, time * 3 + Math.PI * 2.1);
      ctx.stroke();
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.2, 0, TAU);
      ctx.fill();
      break;
    }
    case 'chainLightning': {
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.16;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(-s * 0.7, -s * 0.6);
      ctx.lineTo(-s * 0.1, -s * 0.1);
      ctx.lineTo(-s * 0.36, s * 0.24);
      ctx.lineTo(s * 0.24, s * 0.06);
      ctx.lineTo(s * 0.06, s * 0.62);
      ctx.lineTo(s * 0.76, s * 0.2);
      ctx.stroke();
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.06;
      ctx.stroke();
      break;
    }
    case 'blackHole': {
      ctx.fillStyle = '#05040d';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.16;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.82, s * 0.32, time * 1.5, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.82, s * 0.32, time * 1.5, 0, Math.PI);
      ctx.stroke();
      break;
    }
    case 'shadowClone': {
      ctx.fillStyle = withAlpha(col, 0.75);
      ctx.beginPath();
      ctx.arc(-s * 0.26, -s * 0.22, s * 0.34, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-s * 0.26, s * 0.42, s * 0.4, s * 0.34, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = col2;
      ctx.beginPath();
      ctx.arc(s * 0.28, -s * 0.12, s * 0.34, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(s * 0.28, s * 0.5, s * 0.4, s * 0.34, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(s * 0.16, -s * 0.14, s * 0.08, 0, TAU);
      ctx.arc(s * 0.4, -s * 0.14, s * 0.08, 0, TAU);
      ctx.fill();
      break;
    }
    case 'magnet': {
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.32;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(0, -s * 0.06, s * 0.5, Math.PI, 0);
      ctx.lineTo(s * 0.5, s * 0.62);
      ctx.moveTo(-s * 0.5, 0);
      ctx.lineTo(-s * 0.5, s * 0.62);
      ctx.stroke();
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = s * 0.32;
      ctx.beginPath();
      ctx.moveTo(-s * 0.5, s * 0.36);
      ctx.lineTo(-s * 0.5, s * 0.64);
      ctx.moveTo(s * 0.5, s * 0.36);
      ctx.lineTo(s * 0.5, s * 0.64);
      ctx.stroke();
      break;
    }
    case 'chrono': {
      ctx.fillStyle = col;
      poly(ctx, [[-s * 0.6, -s * 0.86], [s * 0.6, -s * 0.86], [s * 0.1, 0], [s * 0.6, s * 0.86], [-s * 0.6, s * 0.86], [-s * 0.1, 0]], col);
      ctx.fillStyle = col2;
      poly(ctx, [[-s * 0.34, s * 0.7], [s * 0.34, s * 0.7], [0, s * 0.22]], col2);
      poly(ctx, [[-s * 0.34, -s * 0.7], [s * 0.34, -s * 0.7], [0, -s * 0.3]], col2);
      ctx.fillStyle = WHITE;
      ctx.fillRect(-s * 0.72, -s * 0.96, s * 1.44, s * 0.14);
      ctx.fillRect(-s * 0.72, s * 0.82, s * 1.44, s * 0.14);
      break;
    }
    case 'novaBomb': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + time * 0.6;
        poly(ctx, [[0, 0], [Math.cos(a - 0.18) * s * 0.95, Math.sin(a - 0.18) * s * 0.95], [Math.cos(a + 0.18) * s * 0.95, Math.sin(a + 0.18) * s * 0.95]], i % 2 ? col : col2);
      }
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.28, 0, TAU);
      ctx.fill();
      break;
    }
    case 'phoenix': {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.86);
      ctx.quadraticCurveTo(-s * 0.86, s * 0.2, -s * 0.5, -s * 0.72);
      ctx.quadraticCurveTo(-s * 0.1, -s * 0.2, 0, -s * 0.94);
      ctx.quadraticCurveTo(s * 0.1, -s * 0.2, s * 0.5, -s * 0.72);
      ctx.quadraticCurveTo(s * 0.86, s * 0.2, 0, s * 0.86);
      ctx.fill();
      ctx.strokeStyle = col2;
      ctx.lineWidth = s * 0.1;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.72);
      ctx.lineTo(0, -s * 0.7);
      ctx.stroke();
      break;
    }
    case 'stealth': {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, s * 0.7);
      ctx.quadraticCurveTo(-s * 0.8, -s * 0.5, 0, -s * 0.9);
      ctx.quadraticCurveTo(s * 0.8, -s * 0.5, s * 0.72, s * 0.7);
      ctx.quadraticCurveTo(0, s * 0.4, -s * 0.72, s * 0.7);
      ctx.fill();
      ctx.fillStyle = '#070612';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.06, s * 0.46, s * 0.3, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = col2;
      ctx.beginPath();
      ctx.arc(-s * 0.18, s * 0.04, s * 0.1, 0, TAU);
      ctx.arc(s * 0.18, s * 0.04, s * 0.1, 0, TAU);
      ctx.fill();
      break;
    }
    case 'blink': {
      ctx.strokeStyle = col;
      ctx.lineWidth = s * 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.64, time * 2, time * 2 + Math.PI * 1.3);
      ctx.stroke();
      ctx.strokeStyle = col2;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.64, time * 2 + Math.PI, time * 2 + Math.PI * 2.3);
      ctx.stroke();
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.22, 0, TAU);
      ctx.fill();
      break;
    }
    case 'orbitingBlades': {
      ctx.strokeStyle = withAlpha(col, 0.7);
      ctx.lineWidth = s * 0.1;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.62, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = time * 2 + (i * TAU) / 3;
        const bx = Math.cos(a) * s * 0.62;
        const by = Math.sin(a) * s * 0.62;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI / 2);
        poly(ctx, [[0, -s * 0.34], [s * 0.1, 0], [0, s * 0.34], [-s * 0.1, 0]], i % 2 ? col : WHITE);
        ctx.restore();
      }
      ctx.fillStyle = col2;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.16, 0, TAU);
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/** Full pickup sprite: ink-framed icon, rotating rarity halo, bob + glow (XP gems drawn directly). */
export function drawPickupSprite(ctx: Ctx, kind: PickupKind, x: number, y: number, time: number, id: number, v: number): void {
  const def = ITEMS[kind];
  const bob = Math.sin(time * 3.2 + id * 1.7) * 3.2;
  const isBig = kind === 'xpBig';
  const ring = RARITY_RING[def.rarity];
  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + id);

  if (kind === 'xp' || isBig) {
    // ?? XP orb: emerald / cyan (gold when big) with bold ink outline + bright core ??
    const xpCol = isBig ? GOLD : v >= 12 ? CYAN : def.color;
    const R = isBig ? 19 : 11 + (v >= 12 ? 2.5 : 0) + pulse * 0.8;
    ctx.save();
    ctx.fillStyle = withAlpha(INK, 0.55);
    ctx.beginPath();
    ctx.ellipse(x, y + bob + R * 0.95, R * 1.05, R * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, x, y + bob, R * (isBig ? 3.4 : 2.9) + pulse * 5, xpCol, isBig ? 0.85 : 0.68);
    ctx.restore();
    ctx.translate(x, y + bob);
    // Ink rim.
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, R + 3.2, 0, TAU);
    ctx.fill();
    // Faceted gem body.
    const g = cachedRadialGradient(ctx, 'xp-gem', -R * 0.32, -R * 0.38, R * 0.08, 0, 0, R, [
      [0, WHITE],
      [0.34, lighten(xpCol, 0.42)],
      [0.8, xpCol],
      [1, '#0f5b3a'],
    ]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    // Inner bright core.
    ctx.fillStyle = withAlpha(WHITE, 0.85);
    ctx.beginPath();
    ctx.ellipse(-R * 0.26, -R * 0.32, R * 0.34, R * 0.2, -0.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(R * 0.1, R * 0.12, R * 0.2, 0, TAU);
    ctx.fill();
    // Rotating 4-point sparkle.
    const sp = R * (isBig ? 1.65 : 1.45);
    ctx.save();
    ctx.rotate(time * 1.4 + id);
    ctx.fillStyle = withAlpha(WHITE, 0.9);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const rr = i % 2 === 0 ? sp : sp * 0.28;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    return;
  }

  // ?? Special item: inked dark disc frame + rotating rarity halo + icon ??
  const s = isBig ? 17 : 12.5;
  ctx.save();
  ctx.fillStyle = withAlpha(INK, 0.5);
  ctx.beginPath();
  ctx.ellipse(x, y + 10, s * 1.2, s * 0.46, 0, 0, TAU);
  ctx.fill();
  ctx.translate(x, y + bob);
  // Ink frame.
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.52, 0, TAU);
  ctx.fill();
  ctx.fillStyle = withAlpha(def.color, 0.24);
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.52 - 3, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(def.color, 0.95);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.52 - 3, 0, TAU);
  ctx.stroke();
  // Rotating rarity halo.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, 0, s * 3, def.color, 0.42 + pulse * 0.16);
  ctx.strokeStyle = withAlpha(ring.color, 0.9);
  ctx.lineWidth = 2.6;
  ctx.setLineDash([s * 0.55, s * 0.36]);
  ctx.lineDashOffset = -time * 26;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.86 + pulse * 1.2, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  ctx.rotate(Math.sin(time * 2 + id) * 0.08);
  drawItemIcon(ctx, kind, 0, 0, s, time);
  ctx.restore();
}

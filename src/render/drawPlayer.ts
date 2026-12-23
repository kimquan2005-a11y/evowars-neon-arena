import { getTierBalance } from '../shared/balance';
import { getEvolution, type CharacterShape } from '../shared/evolution';
import type { AttackPhase, BuffKind } from '../shared/types';
import {
  BLOOD, CYAN, EMBER, GOLD, ICE, VIOLET, WHITE, darken, lighten, mixHex, withAlpha,
} from './palette';
import { TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, easeOutCubic, roundRect } from './RenderUtils';
import { drawWeapon } from './drawWeapon';

/** Render-side view of a fighter (world units, interpolated). */
export interface PlayerVisual {
  x: number;
  y: number;
  /** Hướng thân (ưu tiên hướng di chuyển khi đang chạy, đứng yên thì theo aim). */
  angle: number;
  /** Hướng vũ khí (aim) — tách khỏi hướng thân để vừa chạy vừa chém mượt. */
  weaponAngle?: number;
  tier: number;
  color: string;
  aura: string;
  atk: AttackPhase;
  atkProg: number;
  atkAngle: number;
  atkDir: 1 | -1;
  dashActive: boolean;
  invuln: boolean;
  hit: boolean;
  buffs: Partial<Record<BuffKind, number>>;
  slow: number;
  alive: boolean;
  eliminated?: boolean;
  /** True khi nhân vật đang di chuyển (dùng cho animation chân + squash/stretch). */
  moving?: boolean;
}

export interface DrawPlayerOptions {
  /** Local player gets unmistakable ring markers (beyond color). */
  local?: boolean;
  alpha?: number;
  /** Only draw a flat neon silhouette (afterimages). */
  silhouette?: boolean;
}

type Ctx = CanvasRenderingContext2D;

/** Soft chibi body + oversized head silhouette, shared by flash/afterimage. */
function chibiPath(ctx: Ctx, R: number): void {
  ctx.beginPath();
  ctx.ellipse(0, R * 0.36, R * 0.64, R * 0.5, 0, 0, TAU);
  ctx.moveTo(R * 0.9, -R * 0.34);
  ctx.arc(0, -R * 0.34, R * 0.9, 0, TAU);
}

/** Ground aura + tier aurora (drawn before the rotated body). */
function drawGroundAura(ctx: Ctx, p: PlayerVisual, R: number, time: number, alpha: number, local: boolean): void {
  const evo = getEvolution(p.tier);
  const t = p.tier;
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.6 + t);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Flat elliptical glow under the feet.
  const rad = R * (1.75 + t * 0.075);
  ctx.save();
  ctx.translate(p.x, p.y + R * 0.42);
  ctx.scale(1, 0.48);
  drawGlow(ctx, 0, 0, rad, evo.primary, (0.42 + t * 0.03 + pulse * 0.08) * alpha);
  if (t >= 3) {
    // Rotating rune ring.
    ctx.rotate(time * (0.5 + t * 0.05));
    ctx.strokeStyle = withAlpha(evo.trail, (0.55 + pulse * 0.2) * alpha);
    ctx.lineWidth = Math.max(1.4, R * 0.055);
    ctx.setLineDash(t >= 7 ? [R * 0.5, R * 0.28] : [R * 0.36, R * 0.3]);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.86, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    if (t >= 6) {
      ctx.rotate(-time * (1.2 + t * 0.08));
      ctx.strokeStyle = withAlpha(evo.gem, 0.5 * alpha);
      ctx.lineWidth = Math.max(1, R * 0.04);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const rr = rad * 0.62;
        ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        ctx.lineTo(Math.cos(a + 0.4) * rr, Math.sin(a + 0.4) * rr);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
  // High-tier aurora ribbons orbiting the body.
  if (t >= 6) {
    const ribbons = t >= 10 ? 3 : t >= 8 ? 2 : 1;
    for (let i = 0; i < ribbons; i++) {
      const a = time * (0.9 + i * 0.25) + (i * TAU) / ribbons;
      const rx = R * (1.45 + i * 0.22);
      const ry = R * (0.5 + i * 0.1);
      ctx.save();
      ctx.translate(p.x, p.y - R * 0.1);
      ctx.rotate(a * 0.35);
      ctx.strokeStyle = withAlpha(i % 2 === 0 ? evo.trail : evo.primary, 0.36 * alpha);
      ctx.lineWidth = Math.max(2, R * 0.1);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, a * 0.2, 0, Math.PI * 1.15);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (local) {
    ctx.strokeStyle = withAlpha(WHITE, 0.5 * alpha);
    ctx.lineWidth = Math.max(1.2, R * 0.05);
    ctx.setLineDash([R * 0.32, R * 0.32]);
    ctx.lineDashOffset = -time * 18;
    ctx.beginPath();
    ctx.arc(p.x, p.y + R * 0.42, rad * 1.04, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Back accessories: wings, tails, capes, halos behind the body. */
function drawBack(ctx: Ctx, shape: CharacterShape, R: number, th: { primary: string; secondary: string; gem: string; trail: string }, time: number, t: number): void {
  const flutter = Math.sin(time * 6 + t) * 0.12;
  switch (shape) {
    case 'slime': {
      // Tiny sparkle droplets.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const a = time * 1.4 + (i * TAU) / 3;
        drawGlow(ctx, Math.cos(a) * R * 1.1, R * 0.1 + Math.sin(a) * R * 0.5, R * 0.26, th.gem, 0.7);
      }
      ctx.restore();
      break;
    }
    case 'cat': {
      // Curled tail.
      ctx.strokeStyle = th.primary;
      ctx.lineWidth = R * 0.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(R * 0.1, R * 0.7);
      ctx.quadraticCurveTo(R * (1.1 + flutter), R * 0.85, R * (1.25 + flutter), R * 0.2);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(WHITE, 0.5);
      ctx.lineWidth = R * 0.06;
      ctx.stroke();
      break;
    }
    case 'fox': {
      // Flame tails fanning behind.
      for (let i = -1; i <= 1; i++) {
        const sway = Math.sin(time * 4.5 + i * 1.3) * R * 0.22 + flutter * R * 2;
        const bx = i * R * 0.34;
        const g = cachedLinearGradient(ctx, 'fox-tail', bx, R * 0.5, bx, R * 1.9, [
          [0, th.primary],
          [0.65, EMBER],
          [1, withAlpha(th.gem, 0.1)],
        ]);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(bx - R * 0.24, R * 0.55);
        ctx.quadraticCurveTo(bx - R * 0.3 + sway * 0.5, R * 1.25, bx + sway, R * 1.95);
        ctx.quadraticCurveTo(bx + R * 0.3 + sway * 0.5, R * 1.25, bx + R * 0.24, R * 0.55);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'knight': {
      // Flowing cape.
      ctx.fillStyle = darken(th.secondary, 0.1);
      ctx.beginPath();
      ctx.moveTo(-R * 0.56, R * 0.05);
      ctx.quadraticCurveTo(-R * 0.9 + flutter * R, R * 0.8, -R * 0.5 + flutter * R * 2, R * 1.3);
      ctx.lineTo(R * 0.5 + flutter * R * 2, R * 1.3);
      ctx.quadraticCurveTo(R * 0.9 + flutter * R, R * 0.8, R * 0.56, R * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(th.gem, 0.5);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      break;
    }
    case 'mage': {
      // Starry cape.
      const g = cachedLinearGradient(ctx, 'mage-cape', 0, 0, 0, R * 1.5, [
        [0, th.secondary],
        [1, withAlpha(VIOLET, 0.85)],
      ]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-R * 0.6, R * 0.1);
      ctx.quadraticCurveTo(-R * 1.05 + flutter * R, R * 0.95, -R * 0.45 + flutter * R * 2, R * 1.42);
      ctx.lineTo(R * 0.45 + flutter * R * 2, R * 1.42);
      ctx.quadraticCurveTo(R * 1.05 + flutter * R, R * 0.95, R * 0.6, R * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const sx = (i - 1.5) * R * 0.28 + flutter * R;
        const sy = R * (0.75 + (i % 2) * 0.3);
        ctx.fillStyle = withAlpha(th.gem, 0.85);
        ctx.beginPath();
        ctx.arc(sx, sy, R * 0.045, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'samurai': {
      // Fluttering scarf.
      ctx.strokeStyle = th.primary;
      ctx.lineWidth = R * 0.16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(R * 0.3, R * 0.1);
      ctx.bezierCurveTo(R * (0.9 + flutter * 2), R * 0.2, R * (1.2 + flutter * 3), R * 0.7, R * (1.5 + flutter * 4), R * 0.45);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(WHITE, 0.35);
      ctx.lineWidth = R * 0.05;
      ctx.stroke();
      break;
    }
    case 'angel': {
      // Feathered wings flapping softly.
      const flap = Math.sin(time * 4.2) * 0.16;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.scale(s, 1);
        ctx.rotate(flap);
        const g = cachedLinearGradient(ctx, 'angel-wing', R * 0.3, 0, R * 1.5, -R * 0.5, [
          [0, WHITE],
          [1, withAlpha(th.trail, 0.85)],
        ]);
        ctx.fillStyle = g;
        for (let f = 0; f < 3; f++) {
          ctx.beginPath();
          ctx.ellipse(R * (0.82 + f * 0.24), -R * (0.32 - f * 0.2), R * (0.42 - f * 0.04), R * 0.2, -0.5 - f * 0.18, 0, TAU);
          ctx.fill();
        }
        ctx.strokeStyle = withAlpha(GOLD, 0.7);
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'reaper': {
      // Crystal shoulder shards + icy mist.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of [-1, 1]) {
        drawGlow(ctx, s * R * 0.85, R * 0.15, R * 0.55, ICE, 0.42);
        ctx.fillStyle = withAlpha(ICE, 0.9);
        ctx.beginPath();
        ctx.moveTo(s * R * 0.72, R * 0.3);
        ctx.lineTo(s * R * 1.06, -R * 0.25);
        ctx.lineTo(s * R * 1.16, R * 0.38);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'demon': {
      // Bat wings.
      const flap = Math.sin(time * 5) * 0.2;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.scale(s, 1);
        ctx.rotate(flap);
        ctx.fillStyle = darken(th.secondary, 0.05);
        ctx.beginPath();
        ctx.moveTo(R * 0.45, R * 0.05);
        ctx.lineTo(R * 1.55, -R * 0.55);
        ctx.lineTo(R * 1.3, -R * 0.05);
        ctx.lineTo(R * 1.5, R * 0.25);
        ctx.lineTo(R * 1.05, R * 0.3);
        ctx.lineTo(R * 0.95, R * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(th.primary, 0.9);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      // Pointed tail.
      ctx.strokeStyle = th.primary;
      ctx.lineWidth = R * 0.13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, R * 0.72);
      ctx.quadraticCurveTo(R * (0.6 + flutter), R * 1.05, R * (0.5 + flutter), R * 1.45);
      ctx.stroke();
      ctx.fillStyle = th.gem;
      ctx.beginPath();
      ctx.moveTo(R * (0.5 + flutter), R * 1.72);
      ctx.lineTo(R * 0.36, R * 1.4);
      ctx.lineTo(R * 0.68, R * 1.38);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'mecha': {
      // Jet-pack thrusters.
      for (const s of [-1, 1]) {
        ctx.fillStyle = darken(th.secondary, 0.15);
        roundRect(ctx, s * R * 0.42 - R * 0.14, R * 0.05, R * 0.28, R * 0.5, R * 0.1);
        ctx.fill();
        ctx.strokeStyle = withAlpha(th.primary, 0.8);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fl = 0.6 + Math.sin(time * 22 + s) * 0.25;
        drawGlow(ctx, s * R * 0.42, R * 0.62, R * 0.3 * fl, th.gem, 0.75);
        ctx.restore();
      }
      break;
    }
    case 'dragon': {
      // Dragon wings + spiked tail.
      const flap = Math.sin(time * 4.6) * 0.18;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.scale(s, 1);
        ctx.rotate(flap);
        const g = cachedLinearGradient(ctx, 'dragon-wing', R * 0.4, 0, R * 1.6, -R * 0.6, [
          [0, darken(th.secondary, 0.05)],
          [1, withAlpha(th.primary, 0.9)],
        ]);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(R * 0.42, R * 0.08);
        ctx.quadraticCurveTo(R * 1.2, -R * 0.95, R * 1.72, -R * 0.62);
        ctx.quadraticCurveTo(R * 1.42, -R * 0.2, R * 1.55, R * 0.16);
        ctx.quadraticCurveTo(R * 1.15, R * 0.12, R * 1.08, R * 0.5);
        ctx.quadraticCurveTo(R * 0.8, R * 0.34, R * 0.42, R * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(th.gem, 0.8);
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = th.primary;
      ctx.lineWidth = R * 0.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, R * 0.66);
      ctx.quadraticCurveTo(R * (0.8 + flutter), R * 0.95, R * (0.95 + flutter), R * 1.42);
      ctx.stroke();
      ctx.fillStyle = th.gem;
      ctx.beginPath();
      ctx.moveTo(R * (0.95 + flutter), R * 1.62);
      ctx.lineTo(R * 0.76, R * 1.34);
      ctx.lineTo(R * 1.1, R * 1.3);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'neon': {
      // Galaxy halo rings + orbiting stars.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2; i++) {
        ctx.strokeStyle = withAlpha(i === 0 ? th.primary : th.gem, 0.55);
        ctx.lineWidth = R * 0.07;
        ctx.beginPath();
        ctx.ellipse(0, R * 0.05, R * (1.45 + i * 0.28), R * (0.42 + i * 0.1), time * (0.6 + i * 0.3) + i, 0, TAU);
        ctx.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const a = time * 1.6 + (i * TAU) / 5;
        drawGlow(ctx, Math.cos(a) * R * 1.35, Math.sin(a) * R * 0.55 + R * 0.05, R * 0.22, i % 2 ? th.gem : WHITE, 0.9);
      }
      ctx.restore();
      break;
    }
  }
}

/** Front head accessories: ears, horns, hats, crowns, visors. */
function drawHeadGear(ctx: Ctx, shape: CharacterShape, R: number, th: { primary: string; secondary: string; gem: string; trail: string }, time: number): void {
  const hy = -R * 0.34;
  const hr = R * 0.9;
  const outline = withAlpha(WHITE, 0.85);
  switch (shape) {
    case 'slime': {
      // Bobbing antenna with a glowing drop.
      const sway = Math.sin(time * 4) * R * 0.1;
      ctx.strokeStyle = th.primary;
      ctx.lineWidth = R * 0.09;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, hy - hr * 0.94);
      ctx.quadraticCurveTo(sway, hy - hr * 1.35, sway * 1.6, hy - hr * 1.5);
      ctx.stroke();
      drawGlow(ctx, sway * 1.6, hy - hr * 1.56, R * 0.32, th.gem, 0.9);
      break;
    }
    case 'cat': {
      for (const s of [-1, 1]) {
        ctx.fillStyle = th.primary;
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.78, hy - hr * 0.42);
        ctx.lineTo(s * hr * 0.72, hy - hr * 1.24);
        ctx.lineTo(s * hr * 0.16, hy - hr * 0.82);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = withAlpha('#ff8fb8', 0.85);
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.66, hy - hr * 0.58);
        ctx.lineTo(s * hr * 0.64, hy - hr * 1.02);
        ctx.lineTo(s * hr * 0.34, hy - hr * 0.8);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'fox': {
      for (const s of [-1, 1]) {
        // Tall flame-tipped ears.
        ctx.fillStyle = th.primary;
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.8, hy - hr * 0.36);
        ctx.quadraticCurveTo(s * hr * 0.86, hy - hr * 1.3, s * hr * 0.52, hy - hr * 1.46);
        ctx.quadraticCurveTo(s * hr * 0.36, hy - hr * 0.9, s * hr * 0.16, hy - hr * 0.76);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = withAlpha(EMBER, 0.9);
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.7, hy - hr * 0.9);
        ctx.lineTo(s * hr * 0.55, hy - hr * 1.36);
        ctx.lineTo(s * hr * 0.36, hy - hr * 0.92);
        ctx.closePath();
        ctx.fill();
      }
      // Cheek fluff.
      for (const s of [-1, 1]) {
        ctx.fillStyle = withAlpha(WHITE, 0.9);
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.72, hy + hr * 0.24);
        ctx.lineTo(s * hr * 1.16, hy + hr * 0.38);
        ctx.lineTo(s * hr * 0.74, hy + hr * 0.56);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'knight': {
      // Rounded helmet dome + visor band + plume.
      ctx.fillStyle = mixHex(th.primary, WHITE, 0.25);
      ctx.beginPath();
      ctx.arc(0, hy, hr * 1.02, Math.PI * 1.02, Math.PI * 1.98);
      ctx.quadraticCurveTo(hr * 0.5, hy - hr * 0.55, 0, hy - hr * 0.62);
      ctx.quadraticCurveTo(-hr * 0.5, hy - hr * 0.55, -hr * 1.02, hy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = th.gem;
      ctx.beginPath();
      ctx.moveTo(0, hy - hr * 1.0);
      ctx.lineTo(-hr * 0.12, hy - hr * 1.06);
      ctx.lineTo(hr * 0.2, hy - hr * 1.42);
      ctx.lineTo(hr * 0.14, hy - hr * 1.02);
      ctx.closePath();
      ctx.fill();
      // Forehead gem.
      drawGlow(ctx, 0, hy - hr * 0.56, R * 0.28, th.gem, 0.85);
      break;
    }
    case 'mage': {
      // Wide-brim star hat.
      ctx.fillStyle = th.secondary;
      ctx.beginPath();
      ctx.ellipse(0, hy - hr * 0.62, hr * 1.42, hr * 0.3, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2;
      ctx.stroke();
      const tipX = Math.sin(time * 2.2) * hr * 0.18;
      ctx.fillStyle = th.primary;
      ctx.beginPath();
      ctx.moveTo(-hr * 0.72, hy - hr * 0.66);
      ctx.quadraticCurveTo(-hr * 0.3, hy - hr * 1.4, tipX + hr * 0.36, hy - hr * 1.72);
      ctx.quadraticCurveTo(hr * 0.44, hy - hr * 1.2, hr * 0.72, hy - hr * 0.66);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = th.gem;
      ctx.beginPath();
      ctx.ellipse(0, hy - hr * 0.76, hr * 0.74, hr * 0.13, 0, 0, TAU);
      ctx.fill();
      // Star charm on the tip.
      drawGlow(ctx, tipX + hr * 0.38, hy - hr * 1.76, R * 0.36, th.gem, 0.95);
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(tipX + hr * 0.38, hy - hr * 1.76, R * 0.09, 0, TAU);
      ctx.fill();
      break;
    }
    case 'samurai': {
      // Kabuto dome + crescent crest + side guards.
      ctx.fillStyle = darken(th.secondary, 0.05);
      ctx.beginPath();
      ctx.arc(0, hy - hr * 0.1, hr * 1.02, Math.PI * 1.04, Math.PI * 1.96);
      ctx.quadraticCurveTo(0, hy - hr * 0.5, -hr * 1.0, hy - hr * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(th.primary, 0.95);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // Crescent crest.
      ctx.strokeStyle = th.gem;
      ctx.lineWidth = R * 0.11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, hy - hr * 0.86, hr * 0.62, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(WHITE, 0.85);
      ctx.lineWidth = R * 0.035;
      ctx.stroke();
      // Side armor flaps.
      for (const s of [-1, 1]) {
        ctx.fillStyle = th.primary;
        roundRect(ctx, s * hr * 0.86 - R * 0.12, hy - hr * 0.3, R * 0.24, hr * 0.6, R * 0.1);
        ctx.fill();
      }
      break;
    }
    case 'angel': {
      // Floating golden halo + fluffy hair curl.
      const bob = Math.sin(time * 3) * R * 0.06;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, hy - hr * 1.28 + bob, R * 0.95, GOLD, 0.75);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = R * 0.13;
      ctx.beginPath();
      ctx.ellipse(0, hy - hr * 1.28 + bob, hr * 0.62, hr * 0.2, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(WHITE, 0.95);
      ctx.lineWidth = R * 0.045;
      ctx.beginPath();
      ctx.ellipse(0, hy - hr * 1.28 + bob, hr * 0.62, hr * 0.2, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
      // Hair tuft.
      ctx.fillStyle = lighten(th.primary, 0.35);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.5, hy - hr * 0.74);
      ctx.quadraticCurveTo(0, hy - hr * 1.18, hr * 0.5, hy - hr * 0.74);
      ctx.quadraticCurveTo(0, hy - hr * 0.86, -hr * 0.5, hy - hr * 0.74);
      ctx.fill();
      break;
    }
    case 'reaper': {
      // Pointed hood.
      ctx.fillStyle = th.secondary;
      ctx.beginPath();
      ctx.moveTo(-hr * 1.08, hy + hr * 0.1);
      ctx.quadraticCurveTo(-hr * 1.0, hy - hr * 1.1, 0, hy - hr * 1.36);
      ctx.quadraticCurveTo(hr * 1.0, hy - hr * 1.1, hr * 1.08, hy + hr * 0.1);
      ctx.quadraticCurveTo(hr * 0.7, hy - hr * 0.36, 0, hy - hr * 0.36);
      ctx.quadraticCurveTo(-hr * 0.7, hy - hr * 0.36, -hr * 1.08, hy + hr * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(ICE, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();
      // Tiny ice crown gem.
      drawGlow(ctx, 0, hy - hr * 1.12, R * 0.3, ICE, 0.9);
      break;
    }
    case 'demon': {
      // Curved red horns.
      for (const s of [-1, 1]) {
        ctx.fillStyle = th.gem;
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.5, hy - hr * 0.74);
        ctx.quadraticCurveTo(s * hr * 0.86, hy - hr * 1.3, s * hr * 0.56, hy - hr * 1.58);
        ctx.quadraticCurveTo(s * hr * 0.9, hy - hr * 1.14, s * hr * 0.82, hy - hr * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.75);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      break;
    }
    case 'mecha': {
      // Rounded robot helmet plate + antenna + ear bolts.
      ctx.fillStyle = mixHex(th.secondary, th.primary, 0.3);
      ctx.beginPath();
      ctx.arc(0, hy, hr * 1.03, Math.PI * 1.08, Math.PI * 1.92);
      ctx.quadraticCurveTo(0, hy - hr * 0.42, -hr * 0.98, hy - hr * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(th.primary, 0.95);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // Antenna.
      ctx.strokeStyle = th.primary;
      ctx.lineWidth = R * 0.08;
      ctx.beginPath();
      ctx.moveTo(hr * 0.3, hy - hr * 0.86);
      ctx.lineTo(hr * 0.5, hy - hr * 1.5);
      ctx.stroke();
      drawGlow(ctx, hr * 0.5, hy - hr * 1.56, R * 0.34, th.gem, 0.9 + Math.sin(time * 9) * 0.1);
      for (const s of [-1, 1]) {
        ctx.fillStyle = th.gem;
        ctx.beginPath();
        ctx.arc(s * hr * 0.98, hy - hr * 0.05, R * 0.14, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.8);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      break;
    }
    case 'dragon': {
      // Twin antler-like horns + fin ears.
      for (const s of [-1, 1]) {
        ctx.fillStyle = th.gem;
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.42, hy - hr * 0.78);
        ctx.quadraticCurveTo(s * hr * 0.64, hy - hr * 1.3, s * hr * 0.96, hy - hr * 1.52);
        ctx.quadraticCurveTo(s * hr * 0.8, hy - hr * 1.08, s * hr * 0.76, hy - hr * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = withAlpha(WHITE, 0.8);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = th.primary;
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.86, hy - hr * 0.1);
        ctx.lineTo(s * hr * 1.26, hy - hr * 0.42);
        ctx.lineTo(s * hr * 0.94, hy + hr * 0.18);
        ctx.closePath();
        ctx.fill();
      }
      // Little snout bump.
      ctx.fillStyle = lighten(th.primary, 0.25);
      ctx.beginPath();
      ctx.ellipse(0, hy + hr * 0.62, hr * 0.34, hr * 0.2, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case 'neon': {
      // Crystal crown + tiny orbiting sparkles.
      ctx.fillStyle = th.gem;
      ctx.beginPath();
      ctx.moveTo(-hr * 0.7, hy - hr * 0.74);
      ctx.lineTo(-hr * 0.62, hy - hr * 1.28);
      ctx.lineTo(-hr * 0.26, hy - hr * 0.94);
      ctx.lineTo(0, hy - hr * 1.46);
      ctx.lineTo(hr * 0.26, hy - hr * 0.94);
      ctx.lineTo(hr * 0.62, hy - hr * 1.28);
      ctx.lineTo(hr * 0.7, hy - hr * 0.74);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(WHITE, 0.95);
      ctx.lineWidth = 2;
      ctx.stroke();
      drawGlow(ctx, 0, hy - hr * 1.05, R * 0.62, th.primary, 0.7 + Math.sin(time * 3.2) * 0.12);
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(0, hy - hr * 1.04, R * 0.1, 0, TAU);
      ctx.fill();
      break;
    }
  }
}

function drawFace(ctx: Ctx, R: number, shape: CharacterShape, th: { primary: string; secondary: string; gem: string; trail: string }, time: number, tier: number, lookY: number): void {
  const hy = -R * 0.34;
  const eyeX = R * 0.34;
  const eyeY = hy + R * 0.06;
  const eyeR = R * 0.215;
  // Blink: deterministic per-tier cycle so bots don't blink in unison.
  const cycle = (time * 0.72 + tier * 0.41) % 3.4;
  const blink = cycle < 0.13 ? Math.max(0.08, Math.abs(cycle - 0.065) / 0.065) : 1;
  const visor = shape === 'mecha';
  if (visor) {
    // Robot visor band with glowing LED eyes.
    ctx.fillStyle = withAlpha('#0b1a2e', 0.92);
    roundRect(ctx, -R * 0.66, eyeY - eyeR * 0.9, R * 1.32, eyeR * 1.8, eyeR * 0.9);
    ctx.fill();
    ctx.strokeStyle = withAlpha(th.primary, 0.9);
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  for (const s of [-1, 1]) {
    const ex = s * eyeX;
    ctx.save();
    ctx.translate(ex, eyeY);
    ctx.scale(1, blink);
    if (!visor) {
      ctx.fillStyle = '#fff9ff';
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeR * 0.92, eyeR * 1.08, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = withAlpha(darken(th.secondary, 0.2), 0.85);
      ctx.lineWidth = Math.max(1.2, R * 0.04);
      ctx.stroke();
    }
    // Glowing iris.
    const irisR = visor ? eyeR * 0.62 : eyeR * 0.72;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, 0, lookY * 0.4, irisR * 2.4, th.gem, 0.75);
    ctx.restore();
    ctx.fillStyle = visor ? th.gem : mixHex(th.gem, th.trail, 0.4);
    ctx.beginPath();
    ctx.arc(0, lookY * 0.35, irisR, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1a1030';
    ctx.beginPath();
    ctx.arc(0, lookY * 0.35, irisR * 0.52, 0, TAU);
    ctx.fill();
    // Sparkling catchlights.
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(-irisR * 0.32, lookY * 0.35 - irisR * 0.36, irisR * 0.34, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(irisR * 0.34, lookY * 0.35 + irisR * 0.32, irisR * 0.17, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Blush.
    ctx.fillStyle = 'rgba(255, 122, 172, 0.42)';
    ctx.beginPath();
    ctx.ellipse(s * R * 0.6, hy + R * 0.36, R * 0.15, R * 0.085, 0, 0, TAU);
    ctx.fill();
  }
  // Tiny mouth.
  ctx.strokeStyle = withAlpha(darken(th.secondary, 0.1), 0.9);
  ctx.lineWidth = Math.max(1.3, R * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (shape === 'demon' || shape === 'dragon') {
    // Cheeky little fang smile.
    ctx.arc(0, hy + R * 0.34, R * 0.13, 0.15 * Math.PI, 0.85 * Math.PI);
  } else {
    ctx.arc(0, hy + R * 0.3, R * 0.11, 0.15 * Math.PI, 0.85 * Math.PI);
  }
  ctx.stroke();
  if (shape === 'cat' || shape === 'fox') {
    // Whiskers.
    ctx.strokeStyle = withAlpha(WHITE, 0.65);
    ctx.lineWidth = Math.max(1, R * 0.03);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(s * R * 0.56, hy + R * (0.28 + i * 0.1));
        ctx.lineTo(s * R * 0.92, hy + R * (0.2 + i * 0.16));
        ctx.stroke();
      }
    }
  }
}

function drawChibi(ctx: Ctx, p: PlayerVisual, R: number, time: number): void {
  const evo = getEvolution(p.tier);
  const bal = getTierBalance(p.tier);
  const th = {
    primary: evo.primary,
    secondary: evo.secondary,
    gem: evo.gem,
    trail: evo.trail,
  };
  const t = p.tier;
  // Running bob + squash & stretch.
  const bob = Math.sin(time * 8 + t * 1.3) * R * 0.05;
  let sx = 1;
  let sy = 1;
  if (p.dashActive) { sx = 0.82; sy = 1.24; }
  else if (p.hit) { sx = 1.14; sy = 0.84; }
  else if (p.atk !== 'idle') {
    const k = p.atk === 'active' ? 1 : p.atk === 'windup' ? 0.5 : 0.25;
    sx = 1 - k * 0.06;
    sy = 1 + k * 0.08;
  } else {
    sy = 1 + bob * 0.025;
    sx = 1 - bob * 0.02;
  }

  ctx.save();
  ctx.translate(0, bob * 0.4);
  ctx.scale(sx, sy);
  ctx.translate(0, -bob * 0.4);

  // Shadow under feet (unrotated offset handled in rotated space: fine).
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, R * 0.86, R * 0.7, R * 0.24, 0, 0, TAU);
  ctx.fill();

  // 2 chân nhỏ so le khi di chuyển (sin wave) — vẽ trước thân để thân che phần trên.
  const stride = p.moving ? 1 : 0.32;
  for (const s of [-1, 1]) {
    const phase = time * 11 + (s === -1 ? 0 : Math.PI);
    const lift = Math.max(0, Math.sin(phase)) * R * 0.17 * stride;
    const fx = s * R * 0.29;
    const fy = R * 0.93 - lift;
    ctx.fillStyle = darken(th.primary, 0.34);
    ctx.beginPath();
    ctx.ellipse(fx, fy, R * 0.21, R * 0.13, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(th.trail, 0.55);
    ctx.lineWidth = Math.max(1.2, R * 0.035);
    ctx.stroke();
  }

  // Back accessories.
  drawBack(ctx, evo.shape, R, th, time, t);

  // Soft body.
  const bodyGrad = cachedRadialGradient(ctx, 'body', -R * 0.2, R * 0.1, R * 0.08, 0, R * 0.36, R * 0.8, [
    [0, lighten(th.primary, 0.35)],
    [0.55, th.primary],
    [1, darken(th.primary, 0.45)],
  ]);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, R * 0.36, R * 0.64, R * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(th.trail, 0.9);
  ctx.lineWidth = Math.max(1.6, R * 0.055);
  ctx.stroke();
  // Belly patch.
  ctx.fillStyle = withAlpha(lighten(th.gem, 0.2), 0.75);
  ctx.beginPath();
  ctx.ellipse(0, R * 0.46, R * 0.34, R * 0.28, 0, 0, TAU);
  ctx.fill();
  // Tiny arms.
  ctx.fillStyle = th.primary;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * R * 0.62, R * 0.26, R * 0.18, R * 0.14, s * 0.4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(th.trail, 0.75);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Oversized head.
  const hy = -R * 0.34;
  const hr = R * 0.9;
  const headGrad = cachedRadialGradient(ctx, 'head', -R * 0.28, hy - R * 0.34, R * 0.1, 0, hy, hr * 1.05, [
    [0, lighten(th.primary, 0.42)],
    [0.6, th.primary],
    [1, darken(th.primary, 0.36)],
  ]);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, hy, hr, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = withAlpha(th.trail, 0.95);
  ctx.lineWidth = Math.max(1.8, R * 0.06);
  ctx.stroke();

  drawHeadGear(ctx, evo.shape, R, th, time);

  // Eyes look toward facing/aim; pupils shift further forward when moving/attacking.
  const lookScale = p.moving ? 1.25 : 0.9;
  const lookY = (p.atk === 'active' ? -R * 0.085 : -R * 0.045) * lookScale;
  drawFace(ctx, R, evo.shape, th, time, t, lookY);

  // Buff auras rendered right on the body.
  const buffs = p.buffs;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if ((buffs.fury ?? 0) > 0) {
    for (let i = 0; i < 4; i++) {
      const a = time * 9 + i * 1.57;
      drawGlow(ctx, Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.7 - R * 0.2, R * 0.5, i % 2 ? '#ff5a36' : EMBER, 0.55);
    }
  }
  if ((buffs.haste ?? 0) > 0) {
    const sway = Math.sin(time * 14) * R * 0.14;
    ctx.strokeStyle = withAlpha(CYAN, 0.6);
    ctx.lineWidth = R * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-R * 0.45, R * 0.5);
    ctx.quadraticCurveTo(-R * 0.5 + sway, R * 1.05, -R * 0.36, R * 1.45);
    ctx.moveTo(R * 0.45, R * 0.5);
    ctx.quadraticCurveTo(R * 0.5 - sway, R * 1.05, R * 0.36, R * 1.45);
    ctx.stroke();
  }
  if ((buffs.lifesteal ?? 0) > 0) {
    drawGlow(ctx, 0, R * 0.4, R * 0.95, BLOOD, 0.35 + Math.sin(time * 6) * 0.1);
  }
  if ((buffs.phoenix ?? 0) > 0) {
    ctx.strokeStyle = withAlpha(GOLD, 0.75 + Math.sin(time * 5) * 0.15);
    ctx.lineWidth = Math.max(1.6, R * 0.06);
    ctx.beginPath();
    ctx.ellipse(0, R * 0.15, R * 1.2, R * 0.5, time * 1.4, 0, TAU);
    ctx.stroke();
  }
  if ((buffs.stealth ?? 0) > 0) {
    drawGlow(ctx, 0, R * 0.1, R * 1.25, VIOLET, 0.3);
  }
  ctx.restore();

  // Weapon in the right hand, swinging with the attack phase.
  let swing = 0;
  if (p.atk === 'windup') swing = -0.95 * p.atkDir * (0.4 + 0.6 * easeOutCubic(p.atkProg));
  else if (p.atk === 'active') swing = p.atkDir * (-0.95 + 2.1 * easeOutCubic(p.atkProg));
  else if (p.atk === 'recovery') swing = p.atkDir * (1.15 * (1 - easeOutCubic(p.atkProg)) * 0.6);
  const giant = (buffs.giantBlade ?? 0) > 0;
  // Vũ khí xoay theo hướng ngắm (weaponAngle), độc lập hướng thân (đang chạy có thể nhìn khác hướng ngắm).
  // Khi đang chém, cú vung xoay quanh hướng đòn đánh atkAngle.
  const facing = p.atk !== 'idle' ? p.atkAngle : (p.weaponAngle ?? p.angle);
  const aimDelta = facing - p.angle;
  ctx.save();
  ctx.translate(R * 0.66, R * 0.16);
  ctx.rotate(aimDelta + swing);
  ctx.scale(giant ? 1.18 : 1, giant ? 1.18 : 1);
  drawWeapon(ctx, evo.weapon, R, th.primary, th.gem, 0.45 + t / 12 * 0.55, time);
  ctx.restore();

  // Shield bubble / invulnerability shimmer.
  if ((buffs.shield ?? 0) > 0 || p.invuln) {
    const bubble = (buffs.shield ?? 0) > 0;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.5 + 0.5 * Math.sin(time * (bubble ? 6 : 12));
    ctx.strokeStyle = withAlpha(bubble ? CYAN : WHITE, (bubble ? 0.75 : 0.4) + pulse * 0.2);
    ctx.lineWidth = bubble ? R * 0.09 : R * 0.05;
    ctx.beginPath();
    ctx.arc(0, R * 0.02, R * 1.42, 0, TAU);
    ctx.stroke();
    if (bubble) {
      ctx.fillStyle = withAlpha(CYAN, 0.08 + pulse * 0.05);
      ctx.fill();
      drawGlow(ctx, 0, R * 0.02, R * 1.45, CYAN, 0.28);
    }
    ctx.restore();
  }

  // Frost slow tint.
  if (p.slow > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = withAlpha(ICE, 0.8);
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = time * 0.9 + (i * TAU) / 3;
      const fx = Math.cos(a) * R * 1.1;
      const fy = Math.sin(a) * R * 0.6 + R * 0.1;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const ka = (k * Math.PI) / 3;
        ctx.moveTo(fx - Math.cos(ka) * R * 0.18, fy - Math.sin(ka) * R * 0.18);
        ctx.lineTo(fx + Math.cos(ka) * R * 0.18, fy + Math.sin(ka) * R * 0.18);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Hit flash.
  if (p.hit) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(WHITE, 0.82);
    chibiPath(ctx, R);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  void bal;
}

/** Flat neon silhouette used by dash/afterimage trails. */
export function drawPlayerSilhouette(ctx: Ctx, x: number, y: number, angle: number, tier: number, color: string, alpha: number): void {
  const bal = getTierBalance(tier);
  const R = bal.radius;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI / 2);
  ctx.fillStyle = color;
  chibiPath(ctx, R);
  ctx.fill();
  ctx.restore();
}

export function drawPlayer(ctx: Ctx, p: PlayerVisual, time: number, opts: DrawPlayerOptions = {}): void {
  const alpha = opts.alpha ?? 1;
  const R = getTierBalance(p.tier).radius;
  if (opts.silhouette) {
    drawPlayerSilhouette(ctx, p.x, p.y, p.angle, p.tier, p.color, alpha);
    return;
  }
  const stealth = (p.buffs.stealth ?? 0) > 0;
  const effAlpha = alpha * (stealth ? 0.38 : 1);
  drawGroundAura(ctx, p, R, time, effAlpha, opts.local === true);
  ctx.save();
  ctx.globalAlpha = effAlpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle + Math.PI / 2);
  // Outer glow in player color + tier aura.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, 0, -R * 0.1, R * (1.5 + p.tier * 0.04), p.tier >= 10 ? getEvolution(p.tier).primary : p.color, 0.3 + p.tier * 0.02);
  ctx.restore();
  drawChibi(ctx, p, R, time);
  ctx.restore();
}

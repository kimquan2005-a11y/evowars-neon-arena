import { ARENA_RADIUS, PYLONS } from '../shared/constants';
import { mulberry32 } from '../shared/rng';
import {
  BLOOD, CYAN, EMBER, ICE, MAGENTA, NIGHT, TOXIC, VIOLET, VOID, WHITE, withAlpha,
} from './palette';
import { arenaTone } from './palette';
import { TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, fillPolygon, polygonPath } from './RenderUtils';

// Hình tĩnh dùng lại mỗi frame (tránh cấp phát mảng trong vòng vẽ).
const SIGIL_TRI: ReadonlyArray<readonly [number, number]> = [0, 1, 2].map((i) => {
  const a = (i / 3) * TAU - Math.PI / 2;
  return [Math.cos(a) * 170, Math.sin(a) * 170] as const;
});
const SIGIL_DIAMOND: ReadonlyArray<readonly [number, number]> = [0, 1, 2, 3].map((i) => {
  const a = (i / 4) * TAU + Math.PI / 4;
  return [Math.cos(a) * 250, Math.sin(a) * 250] as const;
});
const FLOOR_RINGS: readonly number[] = [300, 690, 1080, 1400];
const EMBER_COLORS: readonly string[] = [EMBER, CYAN, VIOLET, MAGENTA];
const SHARD_PTS: ReadonlyArray<readonly [number, number]> = [[0, -8], [5, 0], [0, 8], [-5, 0]];
const crystalPoly = new Map<number, Array<[number, number]>>();
function crystalPoints(r: number): Array<[number, number]> {
  let pts = crystalPoly.get(r);
  if (pts) return pts;
  pts = [
    [-r * 0.46, 10],
    [-r * 0.28, -r * 0.5],
    [-10, -r * 1.25],
    [r * 0.36, -r * 0.42],
    [r * 0.48, 12],
    [0, r * 0.42],
  ];
  crystalPoly.set(r, pts);
  return pts;
}

interface Rune {
  x: number;
  y: number;
  size: number;
  rot: number;
  kind: number;
  /** Chỉ số màu trong bảng rune — tra lại mỗi lần vẽ để đổi theo visual style. */
  colorIdx: number;
  phase: number;
}

interface Crystal {
  x: number;
  y: number;
  size: number;
  rot: number;
  colorIdx: number;
}

interface Mote {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  colorIdx: number;
}

// Tra màu tại thời điểm vẽ (live palette bindings) thay vì cache lúc nạp module.
function pylonColor(i: number): string {
  return [CYAN, VIOLET, EMBER, MAGENTA][i % 4]!;
}
function runeColor(i: number): string {
  return [CYAN, VIOLET, MAGENTA, CYAN, VIOLET][i % 5]!;
}
function crystalColor(i: number): string {
  return [VIOLET, CYAN, MAGENTA, ICE, EMBER][i % 5]!;
}
function moteColor(i: number): string {
  return [WHITE, CYAN, VIOLET, ICE][i % 4]!;
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/** Procedural Dark Neon Fantasy arena floor, boundary ring, shrinking zone and pylons. */
export class ArenaRenderer {
  private readonly runes: Rune[] = [];
  private readonly crystals: Crystal[] = [];
  private readonly motes: Mote[] = [];

  constructor(seed = 0x5eed42) {
    const rng = mulberry32(seed);
    const nearPylon = (x: number, y: number, margin: number): boolean => {
      for (const p of PYLONS) {
        const dx = x - p.x;
        const dy = y - p.y;
        if (dx * dx + dy * dy < (p.r + margin) * (p.r + margin)) return true;
      }
      return false;
    };

    let guard = 0;
    while (this.runes.length < 34 && guard++ < 400) {
      const a = rng() * TAU;
      const r = 190 + Math.sqrt(rng()) * 1320;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (nearPylon(x, y, 100)) continue;
      this.runes.push({
        x, y,
        size: 15 + rng() * 20,
        rot: rng() * TAU,
        kind: Math.floor(rng() * 5),
        colorIdx: Math.floor(rng() * 5),
        phase: rng() * TAU,
      });
    }

    guard = 0;
    while (this.crystals.length < 26 && guard++ < 300) {
      const a = rng() * TAU;
      const r = 180 + Math.sqrt(rng()) * 1310;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (nearPylon(x, y, 80)) continue;
      this.crystals.push({
        x, y,
        size: 9 + rng() * 12,
        rot: rng() * TAU,
        colorIdx: Math.floor(rng() * 5),
      });
    }

    for (let i = 0; i < 150; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 1540;
      this.motes.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        size: 1.1 + rng() * 2.1,
        phase: rng() * TAU,
        speed: 0.5 + rng() * 1.6,
        colorIdx: Math.floor(rng() * 4),
      });
    }
  }

  /** Screen-space deep-void backdrop drawn before the camera transform. */
  drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, time: number): void {
    const g = cachedLinearGradient(ctx, 'backdrop', 0, 0, 0, h, [
      [0, VOID],
      [0.55, NIGHT],
      [1, arenaTone().backdropEnd],
    ]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Slow drifting nebula pools for depth behind the arena.
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, cx + Math.sin(time * 0.07) * w * 0.22, cy + Math.cos(time * 0.05) * h * 0.18, Math.max(w, h) * 0.42, VIOLET, 0.09);
    drawGlow(ctx, cx + Math.cos(time * 0.06 + 1.3) * w * 0.28, cy + Math.sin(time * 0.045 + 0.6) * h * 0.2, Math.max(w, h) * 0.34, CYAN, 0.055);
    ctx.restore();
  }

  /** World-space arena: floor, runes, crystals, rim and sudden-death ring. */
  drawFloor(
    ctx: CanvasRenderingContext2D,
    time: number,
    camera: { getViewBounds(pad?: number): { left: number; right: number; top: number; bottom: number } },
    safeRadius: number,
    isSudden: boolean,
  ): void {
    const bounds = camera.getViewBounds(140);
    const tone = arenaTone();

    // Arena disc with a deep radial gradient (center luminous violet → abyss rim).
    const disc = cachedRadialGradient(ctx, 'floor-disc', 0, 0, 0, 0, 0, ARENA_RADIUS, [
      [0, tone.discCenter],
      [0.32, tone.discMid],
      [0.72, tone.discDeep],
      [0.94, tone.discEdge],
      [1, tone.discRim],
    ]);
    circle(ctx, 0, 0, ARENA_RADIUS);
    ctx.fillStyle = disc;
    ctx.fill();

    ctx.save();
    circle(ctx, 0, 0, ARENA_RADIUS);
    ctx.clip();

    // Central ambience.
    drawGlow(ctx, 0, 0, 760, VIOLET, 0.16 + Math.sin(time * 0.7) * 0.03);
    drawGlow(ctx, 0, 0, 270, CYAN, 0.1);

    // Concentric floor rings.
    ctx.lineWidth = 2;
    for (let i = 0; i < FLOOR_RINGS.length; i++) {
      circle(ctx, 0, 0, FLOOR_RINGS[i]!);
      ctx.strokeStyle = withAlpha(i % 2 === 0 ? VIOLET : CYAN, i === 3 ? 0.13 : 0.1);
      ctx.stroke();
    }

    // Rotating dashed rune rings.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.setLineDash([26, 22]);
    ctx.lineDashOffset = time * 12;
    ctx.lineWidth = 3;
    circle(ctx, 0, 0, 1260);
    ctx.strokeStyle = withAlpha(VIOLET, 0.22);
    ctx.stroke();
    ctx.setLineDash([8, 30]);
    ctx.lineDashOffset = -time * 22;
    ctx.lineWidth = 4;
    circle(ctx, 0, 0, 470);
    ctx.strokeStyle = withAlpha(CYAN, 0.2);
    ctx.stroke();
    ctx.restore();

    // Radial spokes.
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = withAlpha(VIOLET, 0.075);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + Math.PI / 16;
      ctx.moveTo(Math.cos(a) * 330, Math.sin(a) * 330);
      ctx.lineTo(Math.cos(a) * 1500, Math.sin(a) * 1500);
    }
    ctx.stroke();

    // Center sigil (rings + diamond star).
    this.drawCenterSigil(ctx, time);

    // Motes (culled).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      if (m.x < bounds.left || m.x > bounds.right || m.y < bounds.top || m.y > bounds.bottom) continue;
      const mColor = moteColor(m.colorIdx);
      ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(time * m.speed + m.phase));
      ctx.fillStyle = mColor;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Floor runes.
    for (const r of this.runes) {
      if (r.x < bounds.left || r.x > bounds.right || r.y < bounds.top || r.y > bounds.bottom) continue;
      const rColor = runeColor(r.colorIdx);
      const pulse = 0.35 + 0.3 * Math.sin(time * 1.25 + r.phase);
      drawGlow(ctx, r.x, r.y, r.size * 2.3, rColor, 0.16 + pulse * 0.12);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = withAlpha(rColor, 0.25 + pulse * 0.45);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      this.drawGlyph(ctx, r.kind, r.size);
      ctx.restore();
    }

    // Crystal clusters.
    for (const c of this.crystals) {
      if (c.x < bounds.left || c.x > bounds.right || c.y < bounds.top || c.y > bounds.bottom) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      const s = c.size;
      const cColor = crystalColor(c.colorIdx);
      // Faux shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.55, s * 1.25, s * 0.5, 0, 0, TAU);
      ctx.fill();
      const pts: Array<[number, number]> = [[-s * 0.48, 0], [0, -s * 1.15], [s * 0.42, 0], [0, s * 0.7]];
      fillPolygon(ctx, pts, withAlpha(cColor, 0.16));
      polygonPath(ctx, pts);
      ctx.strokeStyle = withAlpha(cColor, 0.55);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.48, 0);
      ctx.lineTo(s * 0.42, 0);
      ctx.strokeStyle = withAlpha(WHITE, 0.3);
      ctx.lineWidth = 1;
      ctx.stroke();
      drawGlow(ctx, 0, -s * 0.2, s * 1.8, cColor, 0.2);
      ctx.restore();
    }

    // Sudden death: the arena beyond the safe ring burns crimson.
    if (isSudden) {
      // Lượng tử hoá safeRadius để cache gradient theo bước 24px (không tạo mới mỗi frame).
      const qSafe = Math.max(0, Math.min(ARENA_RADIUS, Math.round(safeRadius / 24) * 24));
      const inner = Math.max(0, qSafe - 70);
      const g = cachedRadialGradient(ctx, 'sudden-burn', 0, 0, inner, 0, 0, ARENA_RADIUS, [
        [0, 'rgba(255,59,92,0)'],
        [clampGrad((qSafe + 20) / ARENA_RADIUS), withAlpha(BLOOD, 0.14)],
        [1, withAlpha(BLOOD, 0.36)],
      ]);
      ctx.fillStyle = g;
      ctx.fillRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
      // Pulsing edge.
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(BLOOD, 0.2 + pulse * 0.1);
      ctx.lineWidth = 22;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // clip

    // Outer neon rim (always visible).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    circle(ctx, 0, 0, ARENA_RADIUS);
    ctx.strokeStyle = withAlpha(VIOLET, 0.2);
    ctx.lineWidth = 30;
    ctx.stroke();
    ctx.strokeStyle = withAlpha(CYAN, 0.42);
    ctx.lineWidth = 9;
    ctx.stroke();
    circle(ctx, 0, 0, ARENA_RADIUS);
    ctx.strokeStyle = withAlpha(ICE, 0.92);
    ctx.lineWidth = 3;
    ctx.stroke();
    // Rotating outer ticks.
    ctx.setLineDash([4, 26]);
    ctx.lineDashOffset = -time * 18;
    circle(ctx, 0, 0, ARENA_RADIUS + 22);
    ctx.strokeStyle = withAlpha(MAGENTA, 0.55);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Safe-zone ring during sudden death.
    if (isSudden) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(BLOOD, 0.26 + pulse * 0.14);
      ctx.lineWidth = 20;
      ctx.stroke();
      ctx.strokeStyle = withAlpha(MAGENTA, 0.85);
      ctx.lineWidth = 5;
      ctx.stroke();
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(WHITE, 0.9);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([14, 20]);
      ctx.lineDashOffset = time * 40;
      circle(ctx, 0, 0, safeRadius - 16);
      ctx.strokeStyle = withAlpha(EMBER, 0.6);
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  private drawCenterSigil(ctx: CanvasRenderingContext2D, time: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rot = time * 0.12;
    // Rotating inner triangle + outer diamond star.
    ctx.save();
    ctx.rotate(rot);
    ctx.strokeStyle = withAlpha(CYAN, 0.28);
    ctx.lineWidth = 3;
    polygonPath(ctx, SIGIL_TRI);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.rotate(-rot * 1.4);
    ctx.strokeStyle = withAlpha(VIOLET, 0.3);
    ctx.lineWidth = 2.5;
    polygonPath(ctx, SIGIL_DIAMOND);
    ctx.stroke();
    ctx.restore();
    circle(ctx, 0, 0, 96);
    ctx.strokeStyle = withAlpha(MAGENTA, 0.3);
    ctx.lineWidth = 3;
    ctx.stroke();
    circle(ctx, 0, 0, 58 + Math.sin(time * 1.8) * 4);
    ctx.strokeStyle = withAlpha(ICE, 0.38);
    ctx.lineWidth = 2;
    ctx.stroke();
    drawGlow(ctx, 0, 0, 190, VIOLET, 0.35);
    ctx.restore();
  }

  private drawGlyph(ctx: CanvasRenderingContext2D, kind: number, s: number): void {
    ctx.beginPath();
    switch (kind) {
      case 0:
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.85, s * 0.65);
        ctx.lineTo(-s * 0.85, s * 0.65);
        ctx.closePath();
        ctx.moveTo(0, -s * 0.35);
        ctx.lineTo(0, s * 0.4);
        break;
      case 1:
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.72, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.72, 0);
        ctx.closePath();
        ctx.moveTo(-s * 0.3, 0);
        ctx.lineTo(s * 0.3, 0);
        break;
      case 2:
        ctx.arc(0, 0, s * 0.8, -Math.PI * 0.8, Math.PI * 0.25);
        ctx.moveTo(-s * 0.55, -s * 0.7);
        ctx.lineTo(s * 0.55, s * 0.75);
        break;
      case 3:
        ctx.moveTo(-s * 0.6, -s);
        ctx.lineTo(s * 0.45, -s * 0.25);
        ctx.lineTo(-s * 0.45, s * 0.25);
        ctx.lineTo(s * 0.6, s);
        break;
      default:
        ctx.arc(0, 0, s * 0.78, 0, TAU);
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.moveTo(0, -s * 0.45);
        ctx.lineTo(0, s * 0.45);
        break;
    }
    ctx.stroke();
  }

  /** World-space crystal pylons (obstacles). */
  drawPylons(ctx: CanvasRenderingContext2D, time: number): void {
    const tone = arenaTone();
    for (let i = 0; i < PYLONS.length; i++) {
      const py = PYLONS[i]!;
      const color = pylonColor(i);
      const pulse = 0.6 + 0.4 * Math.sin(time * 2.1 + i * 1.7);
      ctx.save();
      ctx.translate(py.x, py.y);

      // Ground shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.ellipse(10, 14, py.r * 1.12, py.r * 0.92, 0, 0, TAU);
      ctx.fill();

      // Base disc.
      const base = cachedRadialGradient(ctx, 'pylon-base', -12, -16, 4, 0, 0, py.r, [
        [0, tone.pylonTop],
        [0.6, tone.pylonMid],
        [1, tone.pylonBase],
      ]);
      circle(ctx, 0, 0, py.r);
      ctx.fillStyle = base;
      ctx.fill();

      // Base rune ring.
      circle(ctx, 0, 0, py.r);
      ctx.strokeStyle = withAlpha(color, 0.7);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      ctx.rotate(-time * 0.5 + i);
      ctx.setLineDash([9, 11]);
      circle(ctx, 0, 0, py.r - 12);
      ctx.strokeStyle = withAlpha(ICE, 0.45);
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();

      // Crystal spire (skewed to fake height).
      drawGlow(ctx, -8, -20, py.r * 2.1, color, 0.28 + pulse * 0.18);
      const tipX = -10;
      const tipY = -py.r * 1.25;
      const crystal = crystalPoints(py.r);
      const cg = cachedLinearGradient(ctx, 'pylon-crystal', -py.r, tipY, py.r, py.r, [
        [0, withAlpha(color, 0.92)],
        [0.45, withAlpha(color, 0.42)],
        [1, tone.crystalBase],
      ]);
      fillPolygon(ctx, crystal, cg);
      ctx.strokeStyle = withAlpha(ICE, 0.82);
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      polygonPath(ctx, crystal);
      ctx.stroke();
      // Facet lines.
      ctx.beginPath();
      ctx.moveTo(0, -py.r * 0.52);
      ctx.lineTo(tipX, tipY);
      ctx.moveTo(0, -py.r * 0.52);
      ctx.lineTo(-py.r * 0.46, 10);
      ctx.moveTo(0, -py.r * 0.52);
      ctx.lineTo(py.r * 0.48, 12);
      ctx.moveTo(0, -py.r * 0.52);
      ctx.lineTo(0, py.r * 0.42);
      ctx.strokeStyle = withAlpha(WHITE, 0.32);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Glowing core.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      circle(ctx, tipX * 0.35, -py.r * 0.35, 7 + pulse * 2.5);
      ctx.fillStyle = withAlpha(WHITE, 0.85);
      ctx.fill();
      drawGlow(ctx, tipX * 0.35, -py.r * 0.35, 34, color, 0.85);
      ctx.restore();

      // Orbiting crystal shards.
      for (let s = 0; s < 3; s++) {
        const a = time * (0.9 + s * 0.2) + s * 2.1 + i;
        const orbit = py.r + 22 + s * 9;
        const sx = Math.cos(a) * orbit;
        const sy = Math.sin(a) * orbit * 0.72;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a * 2);
        fillPolygon(ctx, SHARD_PTS, withAlpha(WHITE, 0.85));
        drawGlow(ctx, 0, 0, 22, color, 0.7);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /** Screen-space drifting embers for constant depth (budget: 40 desktop / 16 mobile). */
  drawScreenEmbers(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, budget: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < budget; i++) {
      const seed = i * 12.9898;
      const baseX = ((Math.sin(seed) * 43758.5453) % 1 + 1) % 1;
      const baseY = ((Math.sin(seed * 1.7 + 0.3) * 24634.6345) % 1 + 1) % 1;
      const speed = 0.012 + (i % 5) * 0.005;
      const x = ((baseX + Math.sin(time * 0.25 + i) * 0.02 + time * 0.006) % 1 + 1) % 1;
      const y = ((baseY - time * speed) % 1 + 1) % 1;
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * (0.8 + (i % 7) * 0.14) + i * 2.2));
      const size = 2 + (i % 4) * 1.2;
      const px = x * w + Math.sin(time * 0.9 + i) * 14;
      const py = y * h;
      ctx.globalAlpha = 0.28 + twinkle * 0.42;
      const color = EMBER_COLORS[i % EMBER_COLORS.length]!;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, size * 0.55, 0, TAU);
      ctx.fill();
      if (i % 4 === 0) drawGlow(ctx, px, py, size * 6, color, 0.35 * twinkle);
    }
    ctx.restore();
  }
}

function clampGrad(v: number): number {
  return v < 0 ? 0 : v > 0.98 ? 0.98 : v;
}

/** Exposed for tests/render diagnostics. */
export const ARENA_VISUAL_RADIUS = ARENA_RADIUS;
export const ARENA_TOXIC = TOXIC;

import { ARENA_RADIUS, PYLONS } from '../shared/constants';
import { mulberry32 } from '../shared/rng';
import type { ArenaMap } from '../shared/types';
import {
  ABYSS, BLOOD, CYAN, DEEP, EMBER, GOLD, ICE, INK, MAGENTA, NIGHT, STONE, STONE_DARK, STONE_LIGHT,
  TOXIC, VIOLET, VISUAL_STYLE, VOID, WHITE, darken, lighten, mixHex, withAlpha,
} from './palette';
import { arenaTone } from './palette';
import { TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, fillPolygon, polygonPath } from './RenderUtils';

// ── Static floor texture constants ──────────────────────────────────────────
/** Offscreen floor texture size (square, one-time paint, cached per visual style). */
const FLOOR_TEX = 2048;
const WALL_OUTER = 66;
const WORLD_EXTENT = ARENA_RADIUS + 80;
const WORLD_MIN = -WORLD_EXTENT;
const WORLD_SIZE = WORLD_EXTENT * 2;
const TEX_SCALE = FLOOR_TEX / WORLD_SIZE;
const TILE_W = 176;
const TILE_H = 86;
const DAIS_RADIUS = 505;
const TORCH_COUNT = 8;

// Hình tĩnh dùng lại mỗi frame (tránh cấp phát mảng trong vòng vẽ).
const SIGIL_TRI: ReadonlyArray<readonly [number, number]> = [0, 1, 2].map((i) => {
  const a = (i / 3) * TAU - Math.PI / 2;
  return [Math.cos(a) * 1, Math.sin(a) * 1] as const;
});
const SIGIL_SQUARE: ReadonlyArray<readonly [number, number]> = [0, 1, 2, 3].map((i) => {
  const a = (i / 4) * TAU + Math.PI / 4;
  return [Math.cos(a) * 1, Math.sin(a) * 1] as const;
});
const EMBER_COLORS: readonly string[] = [EMBER, CYAN, VIOLET, MAGENTA];
const SHARD_PTS: ReadonlyArray<readonly [number, number]> = [[0, -8], [5, 0], [0, 8], [-5, 0]];
const TORCHES: ReadonlyArray<readonly [number, number]> = Array.from({ length: TORCH_COUNT }, (_, i) => {
  const a = (i / TORCH_COUNT) * TAU + TAU / 16;
  return [Math.cos(a) * (ARENA_RADIUS - 26), Math.sin(a) * (ARENA_RADIUS - 26)] as const;
});
const crystalPoly = new Map<number, Array<[number, number]>>();
function crystalPoints(r: number): Array<[number, number]> {
  let pts = crystalPoly.get(r);
  if (pts) return pts;
  pts = [
    [-r * 0.5, 12],
    [-r * 0.34, -r * 0.5],
    [-10, -r * 1.5],
    [r * 0.38, -r * 0.46],
    [r * 0.52, 14],
    [0, r * 0.46],
  ];
  crystalPoly.set(r, pts);
  return pts;
}
const crystalSideL = new Map<number, Array<[number, number]>>();
const crystalSideR = new Map<number, Array<[number, number]>>();
function crystalSides(r: number): { l: Array<[number, number]>; r: Array<[number, number]> } {
  let l = crystalSideL.get(r);
  let rr = crystalSideR.get(r);
  if (!l || !rr) {
    l = [[-r * 0.82, 16], [-r * 0.7, -r * 0.22], [-r * 0.98, -r * 0.5], [-r * 0.42, 2]];
    rr = [[r * 0.5, 18], [r * 0.78, -r * 0.24], [r * 0.92, -r * 0.62], [r * 0.28, 6]];
    crystalSideL.set(r, l);
    crystalSideR.set(r, rr);
  }
  return { l, r: rr };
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
function tileRuneColor(i: number): string {
  return [CYAN, VIOLET, MAGENTA, GOLD][i % 4]!;
}
// Bảng màu riêng cho Đấu Trường Vô Tận (phân biệt với đấu trường thường).
function endlessRuneColor(i: number): string {
  return [CYAN, MAGENTA, GOLD, VIOLET, ICE][i % 5]!;
}
function endlessCrystalColor(i: number): string {
  return [MAGENTA, CYAN, GOLD, VIOLET, ICE][i % 5]!;
}
function endlessMoteColor(i: number): string {
  return [WHITE, MAGENTA, CYAN, GOLD][i % 4]!;
}

/** Bán kính vòng phép trung tâm của Đấu Trường Vô Tận (lớn hơn đấu trường thường). */
const ENDLESS_RING = 760;
/** Cạnh chéo viên gạch kim cương của Đấu Trường Vô Tận. */
const ENDLESS_TILE = 190;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/** Procedural Dark Neon Fantasy arena: stone-slab floor, rune dais, thick neon wall, crystal pylons. */
export class ArenaRenderer {
  private readonly runes: Rune[] = [];
  private readonly crystals: Crystal[] = [];
  private readonly motes: Mote[] = [];
  /** Cache nền tĩnh theo `${VISUAL_STYLE}:${map}` — mỗi map một texture 2048px. */
  private readonly floorCache = new Map<string, HTMLCanvasElement>();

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
    while (this.runes.length < 30 && guard++ < 500) {
      const a = rng() * TAU;
      const r = 580 + Math.sqrt(rng()) * 880;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (nearPylon(x, y, 110)) continue;
      this.runes.push({
        x, y,
        size: 16 + rng() * 18,
        rot: rng() * TAU,
        kind: Math.floor(rng() * 5),
        colorIdx: Math.floor(rng() * 5),
        phase: rng() * TAU,
      });
    }

    guard = 0;
    while (this.crystals.length < 26 && guard++ < 400) {
      const a = rng() * TAU;
      const r = 610 + Math.sqrt(rng()) * 860;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (nearPylon(x, y, 90)) continue;
      this.crystals.push({
        x, y,
        size: 10 + rng() * 12,
        rot: rng() * TAU,
        colorIdx: Math.floor(rng() * 5),
      });
    }

    for (let i = 0; i < 130; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 1540;
      this.motes.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        size: 1.4 + rng() * 2.4,
        phase: rng() * TAU,
        speed: 0.5 + rng() * 1.6,
        colorIdx: Math.floor(rng() * 4),
      });
    }
  }

  /** Drop cached floor textures (call after switching the visual palette). */
  invalidateCache(): void {
    this.floorCache.clear();
  }

  private ensureFloor(map: ArenaMap): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const key = `${VISUAL_STYLE}:${map}`;
    const hit = this.floorCache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = FLOOR_TEX;
    c.height = FLOOR_TEX;
    const g = c.getContext('2d');
    if (!g) return null;
    this.paintFloor(g, map);
    this.floorCache.set(key, c);
    return c;
  }

  /** Paints the whole static arena floor into the offscreen texture (world units via transform). */
  private paintFloor(g: CanvasRenderingContext2D, map: ArenaMap): void {
    if (map === 'endless') {
      this.paintEndlessFloor(g);
      return;
    }
    const rng = mulberry32(0xc0ffee);
    const R = ARENA_RADIUS;
    g.save();
    g.scale(TEX_SCALE, TEX_SCALE);
    g.translate(-WORLD_MIN, -WORLD_MIN);

    // Deep abyss outside the wall.
    g.fillStyle = INK;
    g.fillRect(WORLD_MIN, WORLD_MIN, WORLD_SIZE, WORLD_SIZE);

    // ── 1. Stone slab floor (inside the wall) ─────────────────────────────────
    g.save();
    circle(g, 0, 0, R);
    g.clip();
    g.fillStyle = mixHex(INK, STONE_DARK, 0.35);
    g.fillRect(-R - 20, -R - 20, R * 2 + 40, R * 2 + 40);

    let row = 0;
    for (let y = -R - TILE_H; y < R + TILE_H; y += TILE_H, row++) {
      const offset = (row & 1) * (TILE_W * 0.5);
      for (let x = -R - TILE_W; x < R + TILE_W; x += TILE_W) {
        const bx = x + offset;
        const cx = bx + TILE_W * 0.5;
        const cy = y + TILE_H * 0.5;
        const dist = Math.hypot(cx, cy);
        if (dist > R + 100 || dist < DAIS_RADIUS - 40) continue;

        const v = rng();
        const warm = rng();
        let base = mixHex(STONE_DARK, STONE, 0.28 + v * 0.72);
        if (warm > 0.72) base = mixHex(base, VIOLET, 0.2);
        else if (warm < 0.14) base = mixHex(base, CYAN, 0.1);
        // Darken toward the rim for depth.
        const rimK = Math.max(0, (dist - 1050) / 650);
        base = mixHex(base, INK, rimK * 0.35);

        const pad = 4;
        const w = TILE_W - pad * 2;
        const h = TILE_H - pad * 2;
        g.fillStyle = base;
        g.fillRect(bx + pad, y + pad, w, h);
        // Chipped corner bevel (flat cartoon stone).
        g.fillStyle = withAlpha(lighten(base, 0.22), 0.45);
        g.fillRect(bx + pad + 5, y + pad + 4, w - 10, 5);
        g.fillRect(bx + pad + 4, y + pad + 9, 5, h - 18);
        g.fillStyle = withAlpha(darken(base, 0.55), 0.55);
        g.fillRect(bx + pad + 5, y + pad + h - 10, w - 10, 6);
        g.fillRect(bx + pad + w - 10, y + pad + 8, 6, h - 16);
        // Hairline crack on some slabs.
        if (rng() < 0.16) {
          g.strokeStyle = withAlpha(INK, 0.55);
          g.lineWidth = 2.6;
          g.beginPath();
          const sx = bx + pad + 20 + rng() * (w - 60);
          const sy = y + pad + 12;
          g.moveTo(sx, sy);
          g.lineTo(sx + (rng() - 0.5) * 34, sy + h * 0.34);
          g.lineTo(sx + (rng() - 0.5) * 48, sy + h * 0.7);
          g.stroke();
        }
        // Carved glowing rune plate (static, baked into the texture).
        if (rng() < 0.07 && dist > 600) {
          const color = tileRuneColor(Math.floor(rng() * 4));
          g.save();
          g.translate(cx, cy);
          g.rotate((Math.floor(rng() * 4) * Math.PI) / 2);
          g.fillStyle = withAlpha(INK, 0.55);
          g.beginPath();
          g.moveTo(0, -20);
          g.lineTo(22, 0);
          g.lineTo(0, 20);
          g.lineTo(-22, 0);
          g.closePath();
          g.fill();
          g.strokeStyle = withAlpha(lighten(base, 0.3), 0.5);
          g.lineWidth = 2.4;
          g.stroke();
          g.strokeStyle = withAlpha(color, 0.82);
          g.lineWidth = 3.4;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.shadowColor = color;
          g.shadowBlur = 16;
          this.drawGlyph(g, Math.floor(rng() * 5), 13);
          g.shadowBlur = 0;
          g.restore();
        }
      }
    }

    // Radial inlaid seams from the dais to the wall (lanes).
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.strokeStyle = withAlpha(INK, 0.62);
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(c * (DAIS_RADIUS - 10), s * (DAIS_RADIUS - 10));
      g.lineTo(c * (R - 40), s * (R - 40));
      g.stroke();
      g.strokeStyle = withAlpha(i % 2 === 0 ? CYAN : VIOLET, 0.32);
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(c * (DAIS_RADIUS + 12), s * (DAIS_RADIUS + 12));
      g.lineTo(c * (R - 70), s * (R - 70));
      g.stroke();
      for (let k = 0; k < 4; k++) {
        const rr = 760 + k * 220;
        const nx = c * rr;
        const ny = s * rr;
        g.save();
        g.translate(nx, ny);
        g.rotate(a + Math.PI / 4);
        g.fillStyle = withAlpha(INK, 0.8);
        g.fillRect(-15, -15, 30, 30);
        g.fillStyle = withAlpha(i % 2 === 0 ? CYAN : VIOLET, 0.55);
        g.fillRect(-8, -8, 16, 16);
        g.restore();
      }
    }

    // Soft radial depth shading + warm center bounce inside the floor.
    const shade = g.createRadialGradient(0, 0, 380, 0, 0, R);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.62, 'rgba(5,3,18,0.16)');
    shade.addColorStop(1, 'rgba(3,2,12,0.62)');
    g.fillStyle = shade;
    g.fillRect(-R, -R, R * 2, R * 2);

    // Shadow cast by the outer wall lip.
    circle(g, 0, 0, R);
    g.strokeStyle = withAlpha(INK, 0.65);
    g.lineWidth = 34;
    g.stroke();
    g.restore(); // arena clip

    // ── 2. Central rune dais (big magic circle) ───────────────────────────────
    circle(g, 0, 0, DAIS_RADIUS + 14);
    g.fillStyle = INK;
    g.fill();
    circle(g, 0, 0, DAIS_RADIUS);
    const dais = g.createRadialGradient(-90, -120, 40, 0, 0, DAIS_RADIUS);
    dais.addColorStop(0, lighten(DEEP, 0.12));
    dais.addColorStop(0.55, mixHex(ABYSS, DEEP, 0.55));
    dais.addColorStop(1, mixHex(NIGHT, INK, 0.35));
    g.fillStyle = dais;
    g.fill();

    // Raised stone lip.
    circle(g, 0, 0, DAIS_RADIUS - 8);
    g.strokeStyle = withAlpha(lighten(STONE_LIGHT, 0.18), 0.65);
    g.lineWidth = 8;
    g.stroke();
    circle(g, 0, 0, DAIS_RADIUS - 28);
    g.strokeStyle = withAlpha(INK, 0.8);
    g.lineWidth = 10;
    g.stroke();

    g.save();
    g.globalCompositeOperation = 'lighter';
    // Outer neon ring.
    g.shadowColor = CYAN;
    g.shadowBlur = 26;
    circle(g, 0, 0, 448);
    g.strokeStyle = withAlpha(CYAN, 0.85);
    g.lineWidth = 10;
    g.stroke();
    g.shadowBlur = 0;
    circle(g, 0, 0, 448);
    g.strokeStyle = withAlpha(WHITE, 0.85);
    g.lineWidth = 3;
    g.stroke();

    // Dashed outer rune band.
    g.save();
    g.setLineDash([22, 18]);
    circle(g, 0, 0, 416);
    g.strokeStyle = withAlpha(VIOLET, 0.8);
    g.lineWidth = 7;
    g.stroke();
    g.setLineDash([6, 20]);
    g.lineDashOffset = 11;
    circle(g, 0, 0, 474);
    g.strokeStyle = withAlpha(MAGENTA, 0.75);
    g.lineWidth = 8;
    g.stroke();
    g.restore();

    // Rune spokes between r=380 and r=404.
    g.strokeStyle = withAlpha(ICE, 0.72);
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.beginPath();
      g.moveTo(c * 382, s * 382);
      g.lineTo(c * (i % 2 ? 396 : 404), s * (i % 2 ? 396 : 404));
      g.stroke();
    }

    // Octagram (two squares) + triangle sigil.
    g.strokeStyle = withAlpha(GOLD, 0.7);
    g.lineWidth = 5;
    g.shadowColor = GOLD;
    g.shadowBlur = 12;
    polygonPath(g, SIGIL_SQUARE.map(([x, y]) => [x * 352, y * 352] as [number, number]));
    g.stroke();
    g.save();
    g.rotate(Math.PI / 4);
    polygonPath(g, SIGIL_SQUARE.map(([x, y]) => [x * 352, y * 352] as [number, number]));
    g.stroke();
    g.restore();
    g.shadowBlur = 0;

    g.strokeStyle = withAlpha(MAGENTA, 0.72);
    g.lineWidth = 5;
    g.shadowColor = MAGENTA;
    g.shadowBlur = 14;
    polygonPath(g, SIGIL_TRI.map(([x, y]) => [x * 300, y * 300] as [number, number]));
    g.stroke();
    g.shadowBlur = 0;

    // Inner rings + central core.
    circle(g, 0, 0, 244);
    g.strokeStyle = withAlpha(CYAN, 0.55);
    g.lineWidth = 7;
    g.stroke();
    circle(g, 0, 0, 196);
    g.strokeStyle = withAlpha(VIOLET, 0.65);
    g.lineWidth = 5;
    g.setLineDash([14, 12]);
    g.stroke();
    g.setLineDash([]);

    const core = g.createRadialGradient(0, 0, 10, 0, 0, 176);
    core.addColorStop(0, withAlpha(WHITE, 0.9));
    core.addColorStop(0.25, withAlpha(CYAN, 0.6));
    core.addColorStop(0.62, withAlpha(VIOLET, 0.42));
    core.addColorStop(1, withAlpha(VIOLET, 0));
    g.fillStyle = core;
    circle(g, 0, 0, 176);
    g.fill();

    // 12-point star in the core.
    g.fillStyle = withAlpha(WHITE, 0.75);
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU - Math.PI / 2;
      const rr = i % 2 === 0 ? 72 : 30;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.restore();

    // ── 3. Outer walkway ring + wall body ─────────────────────────────────────
    g.strokeStyle = INK;
    g.lineWidth = 74;
    circle(g, 0, 0, R - 8);
    g.stroke();
    g.strokeStyle = mixHex(STONE_DARK, INK, 0.25);
    g.lineWidth = 56;
    circle(g, 0, 0, R - 8);
    g.stroke();
    g.strokeStyle = withAlpha(lighten(STONE_LIGHT, 0.2), 0.45);
    g.lineWidth = 6;
    circle(g, 0, 0, R - 36);
    g.stroke();
    // Cobble notches around the walkway.
    g.strokeStyle = withAlpha(INK, 0.6);
    g.lineWidth = 5;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.beginPath();
      g.moveTo(c * (R - 58), s * (R - 58));
      g.lineTo(c * (R - 34), s * (R - 34));
      g.stroke();
    }

    // Wall (thick stone ring with notches).
    g.strokeStyle = INK;
    g.lineWidth = WALL_OUTER + 16;
    circle(g, 0, 0, R + WALL_OUTER * 0.5);
    g.stroke();
    g.strokeStyle = STONE_DARK;
    g.lineWidth = WALL_OUTER;
    circle(g, 0, 0, R + WALL_OUTER * 0.5);
    g.stroke();
    g.strokeStyle = withAlpha(STONE_LIGHT, 0.75);
    g.lineWidth = 12;
    circle(g, 0, 0, R + WALL_OUTER - 8);
    g.stroke();
    // Crenellation blocks.
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      g.save();
      g.rotate(a);
      g.fillStyle = mixHex(STONE, STONE_LIGHT, i % 2 === 0 ? 0.5 : 0.1);
      g.fillRect(R + 4, -22, WALL_OUTER - 20, 44);
      g.strokeStyle = withAlpha(INK, 0.85);
      g.lineWidth = 5;
      g.strokeRect(R + 4, -22, WALL_OUTER - 20, 44);
      g.restore();
    }
    // Neon base strip tucked into the wall.
    g.save();
    g.globalCompositeOperation = 'lighter';
    circle(g, 0, 0, R + 3);
    g.strokeStyle = withAlpha(CYAN, 0.5);
    g.lineWidth = 8;
    g.stroke();
    g.restore();

    // Torch pedestals (flames are animated live).
    for (const [ox, oy] of TORCHES) {
      g.fillStyle = INK;
      circle(g, ox, oy, 24);
      g.fill();
      g.fillStyle = mixHex(STONE, STONE_LIGHT, 0.3);
      circle(g, ox, oy, 17);
      g.fill();
      g.fillStyle = EMBER;
      circle(g, ox, oy, 9);
      g.fill();
    }

    // Small embossed diamonds around the walkway.
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + Math.PI / 16;
      const px = Math.cos(a) * (R - 95);
      const py = Math.sin(a) * (R - 95);
      g.save();
      g.translate(px, py);
      g.rotate(a + Math.PI / 4);
      g.fillStyle = withAlpha(i % 2 === 0 ? MAGENTA : CYAN, 0.6);
      g.fillRect(-7, -7, 14, 14);
      g.restore();
    }
    g.restore();

    g.restore(); // texture transform
  }

  /** Nền riêng Đấu Trường Vô Tận: gạch kim cương tím-vàng, vòng phép lớn, trụ pha lê khắc sàn. */
  private paintEndlessFloor(g: CanvasRenderingContext2D): void {
    const rng = mulberry32(0x3e3d1e55);
    const R = ARENA_RADIUS;
    const ring = ENDLESS_RING;
    g.save();
    g.scale(TEX_SCALE, TEX_SCALE);
    g.translate(-WORLD_MIN, -WORLD_MIN);

    // Vực tím sâu ngoài tường.
    const outer = g.createLinearGradient(-WORLD_EXTENT, -WORLD_EXTENT, WORLD_EXTENT, WORLD_EXTENT);
    outer.addColorStop(0, mixHex(INK, MAGENTA, 0.16));
    outer.addColorStop(0.5, INK);
    outer.addColorStop(1, mixHex(INK, VIOLET, 0.2));
    g.fillStyle = outer;
    g.fillRect(WORLD_MIN, WORLD_MIN, WORLD_SIZE, WORLD_SIZE);

    // ── 1. Sàn gạch kim cương (xoay 45°) ─────────────────────────────────────
    g.save();
    circle(g, 0, 0, R);
    g.clip();
    g.fillStyle = mixHex(INK, VIOLET, 0.2);
    g.fillRect(-R - 20, -R - 20, R * 2 + 40, R * 2 + 40);

    g.save();
    g.rotate(Math.PI / 4);
    const span = R * 1.5;
    let row = 0;
    for (let y = -span; y < span; y += ENDLESS_TILE, row++) {
      const off = (row & 1) * ENDLESS_TILE * 0.5;
      for (let x = -span; x < span; x += ENDLESS_TILE) {
        const bx = x + off;
        const cx = bx + ENDLESS_TILE * 0.5;
        const cy = y + ENDLESS_TILE * 0.5;
        // Phép xoay quanh tâm bảo toàn khoảng cách nên đo trực tiếp trong hệ đã xoay.
        const dist = Math.hypot(cx, cy);
        if (dist > R + 80 || dist < ring - 20) continue;

        const v = rng();
        const kind = rng();
        let base = mixHex(mixHex(ABYSS, VIOLET, 0.5), STONE_DARK, 0.28 + v * 0.46);
        if (kind > 0.8) base = mixHex(base, MAGENTA, 0.26);
        else if (kind > 0.64) base = mixHex(base, GOLD, 0.22);
        else if (kind < 0.12) base = mixHex(base, CYAN, 0.2);
        const rimK = Math.max(0, (dist - 1300) / 700);
        base = mixHex(base, INK, rimK * 0.45);

        const pad = 5;
        const s = ENDLESS_TILE - pad * 2;
        g.fillStyle = base;
        g.fillRect(bx + pad, y + pad, s, s);
        // Vát sáng/tối kiểu cel phẳng.
        g.fillStyle = withAlpha(lighten(base, 0.28), 0.42);
        g.fillRect(bx + pad + 6, y + pad + 6, s - 12, 6);
        g.fillRect(bx + pad + 6, y + pad + 6, 6, s - 12);
        g.fillStyle = withAlpha(darken(base, 0.55), 0.52);
        g.fillRect(bx + pad + 6, y + pad + s - 12, s - 12, 6);
        g.fillRect(bx + pad + s - 12, y + pad + 6, 6, s - 12);

        if (rng() < 0.11 && dist > ring + 80) {
          // Rune khắc chìm trên gạch.
          const color = endlessRuneColor(Math.floor(rng() * 5));
          g.save();
          g.translate(cx, cy);
          g.rotate((Math.floor(rng() * 4) * Math.PI) / 2);
          g.fillStyle = withAlpha(INK, 0.62);
          g.beginPath();
          g.moveTo(0, -22);
          g.lineTo(24, 0);
          g.lineTo(0, 22);
          g.lineTo(-24, 0);
          g.closePath();
          g.fill();
          g.strokeStyle = withAlpha(lighten(base, 0.32), 0.5);
          g.lineWidth = 2.6;
          g.stroke();
          g.strokeStyle = withAlpha(color, 0.88);
          g.lineWidth = 3.6;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.shadowColor = color;
          g.shadowBlur = 16;
          this.drawGlyph(g, Math.floor(rng() * 5), 14);
          g.shadowBlur = 0;
          g.restore();
        } else if (rng() < 0.05 && dist > ring + 40) {
          // Chấm tinh tú lấp lánh.
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = withAlpha(GOLD, 0.5 + rng() * 0.34);
          circle(g, cx, cy, 4 + rng() * 4);
          g.fill();
          g.restore();
        }
      }
    }
    g.restore(); // rotate

    // Đường ghép hình học từ vòng phép ra tường (8 làn, vàng ↔ hồng sen).
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const laneColor = i % 2 === 0 ? GOLD : MAGENTA;
      g.strokeStyle = withAlpha(INK, 0.66);
      g.lineWidth = 14;
      g.beginPath();
      g.moveTo(c * (ring - 6), s * (ring - 6));
      g.lineTo(c * (R - 44), s * (R - 44));
      g.stroke();
      g.strokeStyle = withAlpha(laneColor, 0.4);
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(c * (ring + 18), s * (ring + 18));
      g.lineTo(c * (R - 70), s * (R - 70));
      g.stroke();
      for (let k = 0; k < 4; k++) {
        const rr = ring + 290 + k * 390;
        if (rr > R - 120) break;
        g.save();
        g.translate(c * rr, s * rr);
        g.rotate(a + Math.PI / 4);
        g.fillStyle = withAlpha(INK, 0.84);
        g.fillRect(-17, -17, 34, 34);
        g.fillStyle = withAlpha(laneColor, 0.72);
        g.fillRect(-9, -9, 18, 18);
        g.fillStyle = withAlpha(WHITE, 0.55);
        g.fillRect(-4, -4, 8, 8);
        g.restore();
      }
    }

    // Bóng chìm dần về rìa + viền tường đổ bóng.
    const shade = g.createRadialGradient(0, 0, ring * 0.7, 0, 0, R);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.6, 'rgba(9,3,26,0.18)');
    shade.addColorStop(1, 'rgba(4,2,14,0.66)');
    g.fillStyle = shade;
    g.fillRect(-R, -R, R * 2, R * 2);

    circle(g, 0, 0, R);
    g.strokeStyle = withAlpha(INK, 0.68);
    g.lineWidth = 34;
    g.stroke();
    g.restore(); // arena clip

    // ── 2. Vòng phép trung tâm lớn (lớn hơn đấu trường thường) ────────────────
    circle(g, 0, 0, ring + 18);
    g.fillStyle = INK;
    g.fill();
    circle(g, 0, 0, ring);
    const dais = g.createRadialGradient(-140, -170, 60, 0, 0, ring);
    dais.addColorStop(0, lighten(mixHex(DEEP, MAGENTA, 0.24), 0.08));
    dais.addColorStop(0.5, mixHex(ABYSS, VIOLET, 0.55));
    dais.addColorStop(1, mixHex(NIGHT, INK, 0.3));
    g.fillStyle = dais;
    g.fill();

    // Gờ đá nổi.
    circle(g, 0, 0, ring - 10);
    g.strokeStyle = withAlpha(mixHex(lighten(STONE_LIGHT, 0.18), GOLD, 0.42), 0.75);
    g.lineWidth = 10;
    g.stroke();
    circle(g, 0, 0, ring - 36);
    g.strokeStyle = withAlpha(INK, 0.82);
    g.lineWidth = 12;
    g.stroke();

    g.save();
    g.globalCompositeOperation = 'lighter';

    // Vành neon vàng ngoài + lõi trắng.
    g.shadowColor = GOLD;
    g.shadowBlur = 30;
    circle(g, 0, 0, ring - 82);
    g.strokeStyle = withAlpha(GOLD, 0.88);
    g.lineWidth = 13;
    g.stroke();
    g.shadowBlur = 0;
    circle(g, 0, 0, ring - 82);
    g.strokeStyle = withAlpha(WHITE, 0.88);
    g.lineWidth = 3.6;
    g.stroke();

    // Vành rune đứt nét hồng sen + tím.
    g.save();
    g.setLineDash([26, 20]);
    circle(g, 0, 0, ring - 148);
    g.strokeStyle = withAlpha(MAGENTA, 0.82);
    g.lineWidth = 8;
    g.stroke();
    g.setLineDash([8, 24]);
    g.lineDashOffset = 14;
    circle(g, 0, 0, ring - 24);
    g.strokeStyle = withAlpha(VIOLET, 0.85);
    g.lineWidth = 9;
    g.stroke();
    g.restore();

    // Vạch rune hướng tâm (24 vạch).
    g.strokeStyle = withAlpha(ICE, 0.74);
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.beginPath();
      g.moveTo(c * (ring - 214), s * (ring - 214));
      g.lineTo(c * (i % 2 ? ring - 194 : ring - 182), s * (i % 2 ? ring - 194 : ring - 182));
      g.stroke();
    }

    // Bát giác sao (2 hình vuông lệch 45°) + tam giác — vàng, hồng, cyan.
    const sqR = ring - 230;
    g.strokeStyle = withAlpha(GOLD, 0.78);
    g.lineWidth = 6;
    g.shadowColor = GOLD;
    g.shadowBlur = 14;
    polygonPath(g, SIGIL_SQUARE.map(([x, y]) => [x * sqR, y * sqR] as [number, number]));
    g.stroke();
    g.save();
    g.rotate(Math.PI / 4);
    polygonPath(g, SIGIL_SQUARE.map(([x, y]) => [x * sqR, y * sqR] as [number, number]));
    g.stroke();
    g.restore();
    g.shadowBlur = 0;

    const triR = ring - 360;
    g.strokeStyle = withAlpha(MAGENTA, 0.78);
    g.lineWidth = 6;
    g.shadowColor = MAGENTA;
    g.shadowBlur = 16;
    polygonPath(g, SIGIL_TRI.map(([x, y]) => [x * triR, y * triR] as [number, number]));
    g.stroke();
    g.save();
    g.rotate(Math.PI);
    polygonPath(g, SIGIL_TRI.map(([x, y]) => [x * triR, y * triR] as [number, number]));
    g.stroke();
    g.restore();
    g.shadowBlur = 0;

    // Vòng trong + tâm.
    circle(g, 0, 0, 390);
    g.strokeStyle = withAlpha(CYAN, 0.62);
    g.lineWidth = 9;
    g.stroke();
    circle(g, 0, 0, 320);
    g.strokeStyle = withAlpha(GOLD, 0.68);
    g.lineWidth = 6;
    g.setLineDash([16, 13]);
    g.stroke();
    g.setLineDash([]);

    // Hành tinh vệ tinh quanh vòng phép.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const px = Math.cos(a) * sqR;
      const py = Math.sin(a) * sqR;
      g.fillStyle = withAlpha(endlessCrystalColor(i), 0.9);
      circle(g, px, py, 13);
      g.fill();
      g.fillStyle = withAlpha(WHITE, 0.8);
      circle(g, px - 3, py - 3, 5);
      g.fill();
    }

    const core = g.createRadialGradient(0, 0, 12, 0, 0, 252);
    core.addColorStop(0, withAlpha(WHITE, 0.95));
    core.addColorStop(0.22, withAlpha(GOLD, 0.68));
    core.addColorStop(0.55, withAlpha(MAGENTA, 0.42));
    core.addColorStop(1, withAlpha(MAGENTA, 0));
    g.fillStyle = core;
    circle(g, 0, 0, 252);
    g.fill();

    // Ngôi sao 16 cánh ở tâm.
    g.fillStyle = withAlpha(WHITE, 0.8);
    g.beginPath();
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU - Math.PI / 2;
      const rr = i % 2 === 0 ? 104 : 42;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.restore();

    // ── 3. Trụ pha lê khắc sàn + thạch bia (bố cục riêng) ────────────────────
    const plinthRadius = 1260;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + Math.PI / 12;
      const px = Math.cos(a) * plinthRadius;
      const py = Math.sin(a) * plinthRadius;
      const color = endlessCrystalColor(i);
      g.fillStyle = withAlpha(INK, 0.55);
      g.beginPath();
      g.ellipse(px + 8, py + 12, 50, 38, 0, 0, TAU);
      g.fill();
      g.fillStyle = INK;
      circle(g, px, py, 46);
      g.fill();
      const stone = g.createRadialGradient(px - 12, py - 14, 4, px, py, 40);
      stone.addColorStop(0, lighten(mixHex(STONE, VIOLET, 0.35), 0.2));
      stone.addColorStop(1, mixHex(STONE_DARK, INK, 0.25));
      g.fillStyle = stone;
      circle(g, px, py, 38);
      g.fill();
      circle(g, px, py, 38);
      g.strokeStyle = withAlpha(color, 0.95);
      g.lineWidth = 6;
      g.stroke();
      // Viên pha lê trên đỉnh trụ.
      const gem: Array<[number, number]> = [[px, py - 24], [px + 19, py], [px, py + 24], [px - 19, py]];
      fillPolygon(g, gem, color);
      fillPolygon(g, [[px, py - 24], [px - 19, py], [px, py]], withAlpha(lighten(color, 0.5), 0.85));
      polygonPath(g, gem);
      g.strokeStyle = INK;
      g.lineWidth = 6;
      g.lineJoin = 'round';
      g.stroke();
    }

    // 6 thạch bia cổ ở vành ngoài.
    const monolithRadius = 1780;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      g.save();
      g.translate(Math.cos(a) * monolithRadius, Math.sin(a) * monolithRadius);
      g.rotate(a + Math.PI / 2);
      g.fillStyle = withAlpha(INK, 0.6);
      g.beginPath();
      g.ellipse(10, 16, 52, 36, 0, 0, TAU);
      g.fill();
      g.fillStyle = mixHex(STONE_DARK, VIOLET, 0.38);
      g.fillRect(-34, -50, 68, 100);
      g.fillStyle = withAlpha(lighten(STONE_LIGHT, 0.2), 0.4);
      g.fillRect(-28, -44, 8, 88);
      g.strokeStyle = INK;
      g.lineWidth = 9;
      g.strokeRect(-34, -50, 68, 100);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = withAlpha(i % 2 === 0 ? GOLD : CYAN, 0.85);
      g.lineWidth = 4.4;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.shadowColor = i % 2 === 0 ? GOLD : CYAN;
      g.shadowBlur = 14;
      g.translate(0, -8);
      this.drawGlyph(g, i % 5, 20);
      g.restore();
      g.restore();
    }

    // ── 4. Lối đi + tường ngoài (obsidian tím, viền vàng-ngọc) ───────────────
    g.strokeStyle = INK;
    g.lineWidth = 74;
    circle(g, 0, 0, R - 8);
    g.stroke();
    g.strokeStyle = mixHex(mixHex(STONE_DARK, VIOLET, 0.32), INK, 0.18);
    g.lineWidth = 56;
    circle(g, 0, 0, R - 8);
    g.stroke();
    g.strokeStyle = withAlpha(mixHex(lighten(STONE_LIGHT, 0.2), GOLD, 0.36), 0.55);
    g.lineWidth = 6;
    circle(g, 0, 0, R - 36);
    g.stroke();
    g.strokeStyle = withAlpha(INK, 0.62);
    g.lineWidth = 5;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.beginPath();
      g.moveTo(c * (R - 58), s * (R - 58));
      g.lineTo(c * (R - 34), s * (R - 34));
      g.stroke();
    }

    g.strokeStyle = INK;
    g.lineWidth = WALL_OUTER + 16;
    circle(g, 0, 0, R + WALL_OUTER * 0.5);
    g.stroke();
    g.strokeStyle = mixHex(STONE_DARK, VIOLET, 0.34);
    g.lineWidth = WALL_OUTER;
    circle(g, 0, 0, R + WALL_OUTER * 0.5);
    g.stroke();
    g.strokeStyle = withAlpha(mixHex(STONE_LIGHT, GOLD, 0.42), 0.8);
    g.lineWidth = 12;
    circle(g, 0, 0, R + WALL_OUTER - 8);
    g.stroke();

    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      g.save();
      g.rotate(a);
      g.fillStyle = mixHex(mixHex(STONE, VIOLET, 0.34), STONE_LIGHT, i % 2 === 0 ? 0.55 : 0.12);
      g.fillRect(R + 4, -22, WALL_OUTER - 20, 44);
      g.strokeStyle = withAlpha(INK, 0.86);
      g.lineWidth = 5;
      g.strokeRect(R + 4, -22, WALL_OUTER - 20, 44);
      if (i % 2 === 0) {
        g.fillStyle = withAlpha(i % 4 === 0 ? GOLD : MAGENTA, 0.9);
        circle(g, R + 29, 0, 8);
        g.fill();
      }
      g.restore();
    }
    // Dải neon chân tường kép cyan → hồng.
    g.save();
    g.globalCompositeOperation = 'lighter';
    circle(g, 0, 0, R + 3);
    g.strokeStyle = withAlpha(CYAN, 0.52);
    g.lineWidth = 8;
    g.stroke();
    g.restore();

    // Bệ đuốc pha lê (lửa động vẽ ở drawFloor).
    for (let i = 0; i < TORCHES.length; i++) {
      const [ox, oy] = TORCHES[i]!;
      g.fillStyle = INK;
      circle(g, ox, oy, 26);
      g.fill();
      g.fillStyle = mixHex(STONE, GOLD, 0.25);
      circle(g, ox, oy, 18);
      g.fill();
      g.fillStyle = endlessCrystalColor(i);
      circle(g, ox, oy, 10);
      g.fill();
    }

    // Hoa văn kim cương dọc lối đi.
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + Math.PI / 16;
      const px = Math.cos(a) * (R - 95);
      const py = Math.sin(a) * (R - 95);
      g.save();
      g.translate(px, py);
      g.rotate(a + Math.PI / 4);
      g.fillStyle = withAlpha(i % 2 === 0 ? GOLD : MAGENTA, 0.68);
      g.fillRect(-8, -8, 16, 16);
      g.restore();
    }
    g.restore();

    g.restore(); // texture transform
  }

  /** Screen-space deep-void backdrop drawn before the camera transform. */
  drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, map: ArenaMap = 'neon'): void {
    const endless = map === 'endless';
    const g = endless
      ? cachedLinearGradient(ctx, `backdrop-${map}`, 0, 0, 0, h, [
          [0, mixHex(INK, MAGENTA, 0.1)],
          [0.55, mixHex(ABYSS, VOID, 0.4)],
          [1, mixHex(NIGHT, MAGENTA, 0.2)],
        ])
      : cachedLinearGradient(ctx, 'backdrop', 0, 0, 0, h, [
          [0, VOID],
          [0.55, mixHex(NIGHT, VOID, 0.25)],
          [1, arenaTone().backdropEnd],
        ]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Slow drifting aurora pools behind the arena wall.
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (endless) {
      drawGlow(ctx, cx + Math.sin(time * 0.07) * w * 0.22, cy + Math.cos(time * 0.05) * h * 0.18, Math.max(w, h) * 0.46, MAGENTA, 0.12);
      drawGlow(ctx, cx + Math.cos(time * 0.06 + 1.3) * w * 0.28, cy + Math.sin(time * 0.045 + 0.6) * h * 0.2, Math.max(w, h) * 0.38, GOLD, 0.07);
    } else {
      drawGlow(ctx, cx + Math.sin(time * 0.07) * w * 0.22, cy + Math.cos(time * 0.05) * h * 0.18, Math.max(w, h) * 0.44, VIOLET, 0.1);
      drawGlow(ctx, cx + Math.cos(time * 0.06 + 1.3) * w * 0.28, cy + Math.sin(time * 0.045 + 0.6) * h * 0.2, Math.max(w, h) * 0.36, CYAN, 0.06);
    }
    ctx.restore();
  }

  /** World-space arena: cached stone floor, animated rune dais, wall glow, sudden-death burn. */
  drawFloor(
    ctx: CanvasRenderingContext2D,
    time: number,
    camera: { getViewBounds(pad?: number): { left: number; right: number; top: number; bottom: number } },
    safeRadius: number,
    isSudden: boolean,
    map: ArenaMap = 'neon',
  ): void {
    const bounds = camera.getViewBounds(140);
    const R = ARENA_RADIUS;
    const endless = map === 'endless';

    // Static painted floor texture (single drawImage per frame).
    const floor = this.ensureFloor(map);
    if (floor) ctx.drawImage(floor, WORLD_MIN, WORLD_MIN, WORLD_SIZE, WORLD_SIZE);

    // Animated magic-circle overlay at the centre.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (endless) {
      drawGlow(ctx, 0, 0, 980, MAGENTA, 0.12 + Math.sin(time * 0.8) * 0.03);
      drawGlow(ctx, 0, 0, 430, GOLD, 0.1 + Math.sin(time * 1.6) * 0.025);

      ctx.save();
      ctx.rotate(time * 0.14);
      ctx.setLineDash([30, 48]);
      ctx.lineDashOffset = time * 14;
      circle(ctx, 0, 0, ENDLESS_RING - 92);
      ctx.strokeStyle = withAlpha(ICE, 0.52);
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(-time * 0.22);
      ctx.setLineDash([12, 62]);
      ctx.lineCap = 'round';
      circle(ctx, 0, 0, ENDLESS_RING - 154);
      ctx.strokeStyle = withAlpha(MAGENTA, 0.68);
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.restore();

      // Đốm sigil bay vòng quanh vòng phép lớn.
      const orbitR = ENDLESS_RING - 226;
      for (let i = 0; i < 8; i++) {
        const a = time * 0.36 + (i / 8) * TAU;
        const px = Math.cos(a) * orbitR;
        const py = Math.sin(a) * orbitR;
        ctx.fillStyle = withAlpha(i % 2 ? GOLD : CYAN, 0.88);
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, TAU);
        ctx.fill();
      }
    } else {
      drawGlow(ctx, 0, 0, 640, VIOLET, 0.13 + Math.sin(time * 0.8) * 0.03);
      drawGlow(ctx, 0, 0, 260, CYAN, 0.1 + Math.sin(time * 1.6) * 0.025);

      ctx.save();
      ctx.rotate(time * 0.16);
      ctx.setLineDash([26, 44]);
      ctx.lineDashOffset = time * 14;
      circle(ctx, 0, 0, 468);
      ctx.strokeStyle = withAlpha(ICE, 0.5);
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(-time * 0.24);
      ctx.setLineDash([10, 58]);
      ctx.lineCap = 'round';
      circle(ctx, 0, 0, 416);
      ctx.strokeStyle = withAlpha(CYAN, 0.65);
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.restore();

      // Counter-rotating orbiting sigil sparks.
      for (let i = 0; i < 6; i++) {
        const a = time * 0.4 + (i / 6) * TAU;
        const px = Math.cos(a) * 352;
        const py = Math.sin(a) * 352;
        ctx.fillStyle = withAlpha(i % 2 ? MAGENTA : GOLD, 0.85);
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    // Torch flames on the wall (flickering glow + flame tongue).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < TORCHES.length; i++) {
      const o = TORCHES[i]!;
      if (o[0] < bounds.left - 90 || o[0] > bounds.right + 90 || o[1] < bounds.top - 90 || o[1] > bounds.bottom + 90) continue;
      const flick = 0.68 + 0.32 * Math.sin(time * 9 + i * 2.1) * Math.sin(time * 5.3 + i);
      const flameColor = endless ? endlessCrystalColor(i) : EMBER;
      drawGlow(ctx, o[0], o[1] - 6, 95 + flick * 28, flameColor, 0.45 + flick * 0.22);
      drawGlow(ctx, o[0], o[1] - 10, 34, GOLD, 0.7);
      ctx.fillStyle = withAlpha(WHITE, 0.9);
      ctx.beginPath();
      const tipY = o[1] - 30 - flick * 18;
      ctx.moveTo(o[0] - 9, o[1] - 2);
      ctx.quadraticCurveTo(o[0] - 5, o[1] - 18, o[0] + Math.sin(time * 7 + i) * 5, tipY);
      ctx.quadraticCurveTo(o[0] + 7, o[1] - 16, o[0] + 9, o[1] - 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Motes (culled).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      if (m.x < bounds.left || m.x > bounds.right || m.y < bounds.top || m.y > bounds.bottom) continue;
      const mColor = endless ? endlessMoteColor(m.colorIdx) : moteColor(m.colorIdx);
      ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(time * m.speed + m.phase));
      ctx.fillStyle = mColor;
      ctx.beginPath();
      ctx.arc(m.x + Math.sin(time * 0.5 + m.phase) * 6, m.y + Math.cos(time * 0.4 + m.phase) * 6, m.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Animated glowing runes carved into the stone (culled).
    for (const r of this.runes) {
      if (r.x < bounds.left || r.x > bounds.right || r.y < bounds.top || r.y > bounds.bottom) continue;
      if (endless && Math.hypot(r.x, r.y) < ENDLESS_RING - 120) continue;
      const rColor = endless ? endlessRuneColor(r.colorIdx) : runeColor(r.colorIdx);
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.5 + r.phase);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, 0, r.size * 2.6, rColor, 0.18 + pulse * 0.14);
      // Dark carved groove under the glowing line.
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = withAlpha(INK, 0.75);
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      this.drawGlyph(ctx, r.kind, r.size);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = withAlpha(rColor, 0.6 + pulse * 0.4);
      ctx.lineWidth = 3.6;
      this.drawGlyph(ctx, r.kind, r.size);
      ctx.strokeStyle = withAlpha(WHITE, 0.5 + pulse * 0.3);
      ctx.lineWidth = 1.4;
      this.drawGlyph(ctx, r.kind, r.size);
      ctx.restore();
    }

    // Crystal clusters scattered on the stone (bold ink outline + neon core).
    for (const c of this.crystals) {
      if (c.x < bounds.left || c.x > bounds.right || c.y < bounds.top || c.y > bounds.bottom) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      const s = c.size;
      const cColor = endless ? endlessCrystalColor(c.colorIdx) : crystalColor(c.colorIdx);
      ctx.fillStyle = withAlpha(INK, 0.65);
      ctx.beginPath();
      ctx.ellipse(0, s * 0.62, s * 1.35, s * 0.52, 0, 0, TAU);
      ctx.fill();
      const pts: Array<[number, number]> = [[-s * 0.5, 0], [0, -s * 1.3], [s * 0.46, 0], [0, s * 0.8]];
      fillPolygon(ctx, pts, darken(cColor, 0.15));
      // Facet highlight.
      fillPolygon(ctx, [[-s * 0.5, 0], [0, -s * 1.3], [0, s * 0.1]], withAlpha(lighten(cColor, 0.45), 0.8));
      polygonPath(ctx, pts);
      ctx.strokeStyle = withAlpha(INK, 0.98);
      ctx.lineWidth = Math.max(3, s * 0.24);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, 0, -s * 0.25, s * 2, cColor, 0.3);
      ctx.restore();
      ctx.restore();
    }

    // Sudden death: beyond the safe ring burns crimson.
    if (isSudden) {
      const qSafe = Math.max(0, Math.min(R, Math.round(safeRadius / 24) * 24));
      const inner = Math.max(0, qSafe - 70);
      const g = cachedRadialGradient(ctx, 'sudden-burn', 0, 0, inner, 0, 0, R, [
        [0, 'rgba(255,59,92,0)'],
        [clampGrad((qSafe + 20) / R), withAlpha(BLOOD, 0.16)],
        [1, withAlpha(BLOOD, 0.42)],
      ]);
      ctx.fillStyle = g;
      ctx.fillRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(BLOOD, 0.22 + pulse * 0.1);
      ctx.lineWidth = 24;
      ctx.stroke();
      ctx.restore();
    }

    // ── Thick neon wall border (always visible) ───────────────────────────────
    ctx.save();
    // Dark stone lip edges.
    circle(ctx, 0, 0, R + WALL_OUTER + 6);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    circle(ctx, 0, 0, R + 2);
    ctx.strokeStyle = withAlpha(endless ? MAGENTA : VIOLET, 0.24);
    ctx.lineWidth = 38;
    ctx.stroke();
    circle(ctx, 0, 0, R + 2);
    ctx.strokeStyle = withAlpha(endless ? GOLD : CYAN, 0.88);
    ctx.lineWidth = 13;
    ctx.stroke();
    circle(ctx, 0, 0, R + 2);
    ctx.strokeStyle = withAlpha(WHITE, 0.92);
    ctx.lineWidth = 3.6;
    ctx.stroke();
    // Rotating magenta wall beacons.
    ctx.setLineDash([7, 31]);
    ctx.lineDashOffset = -time * 22;
    circle(ctx, 0, 0, R + 26);
    ctx.strokeStyle = withAlpha(MAGENTA, 0.9);
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.setLineDash([3, 46]);
    ctx.lineDashOffset = time * 16;
    circle(ctx, 0, 0, R - 10);
    ctx.strokeStyle = withAlpha(CYAN, 0.6);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Safe-zone ring during sudden death.
    if (isSudden) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.save();
      // Ink underlay so the shrinking ring reads over the stone floor.
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(INK, 0.9);
      ctx.lineWidth = 26;
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(BLOOD, 0.3 + pulse * 0.14);
      ctx.lineWidth = 24;
      ctx.stroke();
      ctx.strokeStyle = withAlpha(MAGENTA, 0.9);
      ctx.lineWidth = 6;
      ctx.stroke();
      circle(ctx, 0, 0, safeRadius);
      ctx.strokeStyle = withAlpha(WHITE, 0.95);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([14, 20]);
      ctx.lineDashOffset = time * 40;
      circle(ctx, 0, 0, safeRadius - 18);
      ctx.strokeStyle = withAlpha(EMBER, 0.75);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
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

  /** World-space crystal pylons (round obstacles with bold ink outlines). */
  drawPylons(ctx: CanvasRenderingContext2D, time: number): void {
    const tone = arenaTone();
    for (let i = 0; i < PYLONS.length; i++) {
      const py = PYLONS[i]!;
      const color = pylonColor(i);
      const pulse = 0.6 + 0.4 * Math.sin(time * 2.1 + i * 1.7);
      ctx.save();
      ctx.translate(py.x, py.y);

      // Ground shadow.
      ctx.fillStyle = withAlpha(INK, 0.6);
      ctx.beginPath();
      ctx.ellipse(12, 16, py.r * 1.32, py.r * 1.06, 0, 0, TAU);
      ctx.fill();

      // Base disc with ink ring.
      ctx.fillStyle = INK;
      circle(ctx, 0, 0, py.r + 8);
      ctx.fill();
      const base = cachedRadialGradient(ctx, 'pylon-base', -14, -18, 6, 0, 0, py.r, [
        [0, lighten(tone.pylonTop, 0.22)],
        [0.62, tone.pylonTop],
        [1, tone.pylonMid],
      ]);
      circle(ctx, 0, 0, py.r);
      ctx.fillStyle = base;
      ctx.fill();
      // Stone bevel ring + colored rune ring.
      circle(ctx, 0, 0, py.r);
      ctx.strokeStyle = withAlpha(color, 0.95);
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.save();
      ctx.rotate(-time * 0.6 + i);
      ctx.setLineDash([11, 13]);
      circle(ctx, 0, 0, py.r - 14);
      ctx.strokeStyle = withAlpha(ICE, 0.75);
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      // Back glow.
      drawGlow(ctx, -10, -py.r * 0.7, py.r * (2.4 + pulse * 0.2), color, 0.32 + pulse * 0.2);

      // Side crystal shards.
      const sides = crystalSides(py.r);
      for (const [pts, tint] of [[sides.l, 0.22], [sides.r, 0.42]] as const) {
        fillPolygon(ctx, pts, mixHex(tone.pylonMid, color, tint));
        polygonPath(ctx, pts);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 9;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.strokeStyle = withAlpha(lighten(color, 0.3), 0.85);
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

      // Main crystal spire.
      const tipX = -12;
      const tipY = -py.r * 1.55;
      const crystal = crystalPoints(py.r);
      const cg = cachedLinearGradient(ctx, 'pylon-crystal', -py.r, tipY, py.r, py.r, [
        [0, lighten(color, 0.45)],
        [0.32, color],
        [0.72, mixHex(color, tone.crystalBase, 0.55)],
        [1, tone.crystalBase],
      ]);
      fillPolygon(ctx, crystal, cg);
      // Bright left facet (flat cel shading).
      fillPolygon(ctx, [[-py.r * 0.34, -py.r * 0.5], [tipX, tipY], [-py.r * 0.14, -py.r * 0.2], [-py.r * 0.22, 10]], withAlpha(lighten(color, 0.55), 0.72));
      // Ink silhouette.
      polygonPath(ctx, crystal);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.stroke();
      // Inner neon facet line.
      ctx.strokeStyle = withAlpha(WHITE, 0.7);
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY + 6);
      ctx.lineTo(-py.r * 0.12, -py.r * 0.25);
      ctx.stroke();

      // Glowing core near the crystal tip.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      circle(ctx, tipX * 0.3, -py.r * 0.55, 10 + pulse * 3);
      ctx.fillStyle = withAlpha(WHITE, 0.92);
      ctx.fill();
      drawGlow(ctx, tipX * 0.3, -py.r * 0.55, 46, color, 0.9);
      ctx.restore();

      // Orbiting crystal shards (inked diamonds with neon core).
      for (let s = 0; s < 3; s++) {
        const a = time * (0.9 + s * 0.2) + s * 2.1 + i;
        const orbit = py.r + 30 + s * 9;
        const sx = Math.cos(a) * orbit;
        const sy = Math.sin(a) * orbit * 0.72;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a * 2);
        ctx.scale(1.35, 1.35);
        fillPolygon(ctx, SHARD_PTS, color);
        fillPolygon(ctx, [[0, -8], [5, 0], [0, 0]], withAlpha(WHITE, 0.8));
        polygonPath(ctx, SHARD_PTS);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.stroke();
        drawGlow(ctx, 0, 0, 26, color, 0.7);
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

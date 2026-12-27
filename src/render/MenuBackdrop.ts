import { mulberry32 } from '../shared/rng';
import { BASE_RADIUS, EVOLUTIONS, getEvolution } from '../shared/evolution';
import type { AttackPhase, PickupKind } from '../shared/types';
import {
  ABYSS, CYAN, DEEP, EMBER, GOLD, ICE, INK, MAGENTA, NIGHT, STONE, STONE_DARK, STONE_LIGHT,
  VIOLET, VISUAL_STYLE, VOID, WHITE, darken, lighten, mixHex, withAlpha,
} from './palette';
import { TAU, cachedLinearGradient, cachedRadialGradient, drawGlow, polygonPath } from './RenderUtils';
import { drawTwinkle, tierVisualBoost } from './chibiShared';
import { CHARACTER_RENDER_SCALE, drawPlayer, type PlayerVisual } from './drawPlayer';

type Ctx = CanvasRenderingContext2D;

export type BackdropMode = 'menu' | 'lobby';

interface ShowcaseFighter {
  visual: PlayerVisual;
  period: number;
  offset: number;
  baseX: number;
  baseY: number;
  aim: number;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  colorIdx: number;
  depth: number;
}

interface PillarPos {
  x: number;
  y: number;
  colorIdx: number;
}

const TEX_W = 1600;
const TEX_H = 1000;
const DRAW_ORDER: readonly number[] = [0, 1, 2]; // Left Imp, right Holy Knight, center featured hero on top.
const PILLARS: ReadonlyArray<PillarPos> = [
  { x: -455, y: -195, colorIdx: 0 },
  { x: 455, y: -195, colorIdx: 1 },
  { x: -535, y: 175, colorIdx: 2 },
  { x: 535, y: 175, colorIdx: 3 },
];
const SIGIL_OCT: ReadonlyArray<readonly [number, number]> = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * TAU + Math.PI / 8;
  return [Math.cos(a), Math.sin(a)] as const;
});
const SHOWCASE_ORBS: ReadonlyArray<{ x: number; y: number; r: number; kind: PickupKind; cIdx: number }> = [
  { x: -248, y: -115, r: 8, kind: 'xp', cIdx: 0 },
  { x: 256, y: -102, r: 8, kind: 'xp', cIdx: 2 },
  { x: -372, y: 84, r: 9, kind: 'xpBig', cIdx: 1 },
  { x: 378, y: 92, r: 9, kind: 'xpBig', cIdx: 3 },
  { x: -165, y: 222, r: 7, kind: 'xp', cIdx: 0 },
  { x: 170, y: 224, r: 7, kind: 'xp', cIdx: 2 },
];

function accentColor(idx: number): string {
  return [CYAN, VIOLET, EMBER, MAGENTA][idx % 4]!;
}

function swing(t: number, period: number, offset: number): { atk: AttackPhase; prog: number; dir: 1 | -1 } {
  const c = ((t + offset) % period + period) % period;
  const wind = 0.16;
  const active = 0.16;
  const rec = 0.2;
  const dir: 1 | -1 = Math.floor((t + offset) / period) % 2 === 0 ? 1 : -1;
  if (c < wind) return { atk: 'windup', prog: c / wind, dir };
  if (c < wind + active) return { atk: 'active', prog: (c - wind) / active, dir };
  if (c < wind + active + rec) return { atk: 'recovery', prog: (c - wind - active) / rec, dir };
  return { atk: 'idle', prog: 0, dir };
}

function makeFighter(tier: number, x: number, y: number, aim: number, color: string, aura: string, period: number, offset: number): ShowcaseFighter {
  return {
    baseX: x,
    baseY: y,
    aim,
    period,
    offset,
    visual: {
      x, y, angle: aim, weaponAngle: aim,
      tier, color, aura,
      atk: 'idle', atkProg: 0, atkAngle: aim, atkDir: 1,
      dashActive: false, invuln: false, hit: false, buffs: {}, slow: 0, alive: true,
      moving: false, evolveT: 0, evolvePower: 0, cheerT: 0,
    },
  };
}

/**
 * High-craft procedural Dark-Fantasy Obsidian Sanctuary backdrop used by both the
 * Entry Menu (with a towering featured evolution hero & flanking companions) and
 * the Lobby (ambient atmospheric sanctuary behind the player list).
 * Pre-bakes weathered basalt flagstones + grain + cracks + carved runes once per palette.
 */
export class MenuBackdrop {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: Ctx | null;
  private readonly mode: BackdropMode;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private raf = 0;
  private running = false;
  private startAt = 0;
  private lastT = 0;
  private reduced = false;
  private accent = CYAN;
  private aura = CYAN;
  private featuredTier = EVOLUTIONS.length - 1; // Default showcase: colossal Tier 30 Neon Sovereign!
  private readonly fighters: ShowcaseFighter[];
  private readonly embers: Ember[] = [];
  private floorCanvas: HTMLCanvasElement | null = null;
  private floorStyle: string | null = null;
  private readonly onResize = (): void => this.resize();
  private scrimWide: CanvasGradient | null = null;

  constructor(mode: BackdropMode = 'menu') {
    this.mode = mode;
    this.canvas = document.createElement('canvas');
    this.canvas.className = mode === 'lobby' ? 'lobby-backdrop' : 'menu-backdrop';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d', { alpha: false });

    const rng = mulberry32(mode === 'lobby' ? 0x77b0a : 0x51a7e);
    const emberCount = mode === 'lobby' ? 32 : 48;
    for (let i = 0; i < emberCount; i++) {
      const depth = 0.4 + rng() * 0.9;
      this.embers.push({
        x: rng(),
        y: rng(),
        vx: (rng() - 0.5) * 0.012 * depth,
        vy: -(0.018 + rng() * 0.036) * depth,
        size: (1.2 + rng() * 2.8) * depth,
        phase: rng() * TAU,
        colorIdx: Math.floor(rng() * 4),
        depth,
      });
    }

    this.fighters = [
      // Left: Cấp 1 Neon Sprite (beginnings)
      makeFighter(0, -242, 128, -Math.PI / 2 + 0.34, CYAN, CYAN, 3.3, 1.0),
      // Right: Cấp 15 Holy Paladin (ascension)
      makeFighter(Math.min(14, EVOLUTIONS.length - 1), 232, 122, -Math.PI / 2 - 0.3, GOLD, GOLD, 2.9, 2.1),
      // Center: Featured champion (defaults to Cấp 30 Neon Sovereign; click any tier in strip!)
      makeFighter(this.featuredTier, -8, 38, -Math.PI / 2 + 0.04, this.accent, this.aura, 3.6, 0.5),
    ];
  }

  setAccent(color: string, aura: string): void {
    this.accent = color;
    this.aura = aura;
    const hero = this.fighters[2]!;
    hero.visual.color = color;
    hero.visual.aura = aura;
  }

  /** Switch the centerpiece showcase hero (triggers a dramatic brief evolve flash). */
  setFeaturedTier(tier: number): void {
    const maxTier = Math.max(1, EVOLUTIONS.length - 1);
    const next = Math.max(0, Math.min(maxTier, Math.floor(tier)));
    if (next === this.featuredTier) return;
    this.featuredTier = next;
    const hero = this.fighters[2]!;
    hero.visual.tier = next;
    hero.visual.evolveDur = 0.72;
    hero.visual.evolveT = 0.72;
    hero.visual.evolvePower = Math.min(1, next / maxTier);
  }

  refreshTheme(): void {
    this.floorCanvas = null;
    this.floorStyle = null;
    this.scrimWide = null;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.startAt = performance.now();
    this.lastT = 0;
    window.addEventListener('resize', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
    this.resize();
    const tick = (now: number): void => {
      if (!this.running) return;
      this.draw((now - this.startAt) / 1000);
      this.raf = window.requestAnimationFrame(tick);
    };
    this.raf = window.requestAnimationFrame(tick);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    window.cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
  }

  private resize(): void {
    const c = this.canvas;
    const host = c.parentElement;
    const cw = host?.clientWidth || window.innerWidth;
    const ch = host?.clientHeight || window.innerHeight;
    this.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.w = Math.max(1, Math.floor(cw));
    this.h = Math.max(1, Math.floor(ch));
    c.width = Math.floor(this.w * this.dpr);
    c.height = Math.floor(this.h * this.dpr);
    this.scrimWide = null;
  }

  private ensureFloor(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    if (this.floorCanvas && this.floorStyle === VISUAL_STYLE) return this.floorCanvas;
    const c = document.createElement('canvas');
    c.width = TEX_W;
    c.height = TEX_H;
    const g = c.getContext('2d');
    if (!g) return null;
    this.paintSanctuary(g);
    this.floorCanvas = c;
    this.floorStyle = VISUAL_STYLE;
    return c;
  }

  /** Pre-bakes weathered obsidian flagstones, grain, cracks, carved runes, and wet reflections. */
  private paintSanctuary(g: Ctx): void {
    const rng = mulberry32(0x9a41c);
    g.save();
    g.fillStyle = VOID;
    g.fillRect(0, 0, TEX_W, TEX_H);

    // Subtle deep atmospheric horizon glow.
    const horizon = g.createRadialGradient(TEX_W * 0.5, TEX_H * 0.48, 80, TEX_W * 0.5, TEX_H * 0.52, TEX_W * 0.62);
    horizon.addColorStop(0, mixHex(DEEP, ABYSS, 0.35));
    horizon.addColorStop(0.55, NIGHT);
    horizon.addColorStop(1, VOID);
    g.fillStyle = horizon;
    g.fillRect(0, 0, TEX_W, TEX_H);

    g.translate(TEX_W * 0.5, TEX_H * 0.54);
    // Perspective-foreshortened circular obsidian courtyard.
    g.save();
    g.scale(1, 0.66);

    // Outer deep stone terrace.
    const baseGrad = g.createRadialGradient(-120, -140, 40, 0, 0, 760);
    baseGrad.addColorStop(0, lighten(STONE_DARK, 0.08));
    baseGrad.addColorStop(0.52, mixHex(STONE_DARK, NIGHT, 0.45));
    baseGrad.addColorStop(1, darken(VOID, 0.1));
    g.fillStyle = baseGrad;
    g.beginPath();
    g.arc(0, 0, 760, 0, TAU);
    g.fill();

    // Clip inner courtyard for concentric irregular basalt flagstones.
    g.save();
    g.beginPath();
    g.arc(0, 0, 740, 0, TAU);
    g.clip();

    const rings = [
      { r0: 215, r1: 340, count: 16 },
      { r0: 346, r1: 492, count: 22 },
      { r0: 498, r1: 650, count: 28 },
      { r0: 656, r1: 744, count: 32 },
    ];
    for (const ring of rings) {
      for (let i = 0; i < ring.count; i++) {
        const gap = 0.014;
        const a0 = (i / ring.count) * TAU + (rng() - 0.5) * 0.018 + gap;
        const a1 = ((i + 1) / ring.count) * TAU + (rng() - 0.5) * 0.018 - gap;
        const jitter0 = ring.r0 + (rng() - 0.5) * 6;
        const jitter1 = ring.r1 + (rng() - 0.5) * 6;
        const v = rng();
        let col = mixHex(STONE_DARK, STONE, 0.14 + v * 0.48);
        const tint = rng();
        if (tint > 0.72) col = mixHex(col, VIOLET, 0.16);
        else if (tint < 0.18) col = mixHex(col, CYAN, 0.08);
        col = mixHex(col, VOID, Math.max(0, (ring.r0 - 300) / 560) * 0.42);

        g.beginPath();
        g.arc(0, 0, jitter1, a0, a1);
        g.arc(0, 0, jitter0, a1, a0, true);
        g.closePath();
        g.fillStyle = col;
        g.fill();

        // Top-left bevel highlight + bottom-right recessed mortar AO.
        g.strokeStyle = withAlpha(lighten(col, 0.25), 0.22);
        g.lineWidth = 2.4;
        g.stroke();
        g.strokeStyle = withAlpha(INK, 0.72);
        g.lineWidth = 3.2;
        g.stroke();

        // Occasional organic branching fissure crack.
        if (rng() < 0.2) {
          const midA = (a0 + a1) * 0.5;
          const midR = (jitter0 + jitter1) * 0.5;
          const x0 = Math.cos(midA) * (midR - 30);
          const y0 = Math.sin(midA) * (midR - 30);
          g.strokeStyle = withAlpha(INK, 0.62);
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x0 + (rng() - 0.5) * 34, y0 + (rng() - 0.5) * 34);
          g.lineTo(x0 + (rng() - 0.5) * 56, y0 + (rng() - 0.5) * 56);
          g.stroke();
        }
      }
    }

    // Subtle procedural stone grain / wet mineral speckles (no flat plastic feel).
    for (let i = 0; i < 1600; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 730;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      const bright = rng() > 0.52;
      g.fillStyle = withAlpha(bright ? ICE : INK, 0.04 + rng() * 0.08);
      g.fillRect(px, py, 1.5 + rng() * 3.5, 1.5 + rng() * 2.5);
    }

    // Wet obsidian sheen pools reflecting center sanctuary light.
    const sheen = g.createRadialGradient(-80, -60, 20, 0, 0, 560);
    sheen.addColorStop(0, withAlpha(CYAN, 0.14));
    sheen.addColorStop(0.45, withAlpha(VIOLET, 0.08));
    sheen.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sheen;
    g.fillRect(-740, -740, 1480, 1480);

    // 8 recessed glowing radial ley-lines feeding the center dais.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.strokeStyle = withAlpha(INK, 0.78);
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(c * 214, s * 214);
      g.lineTo(c * 725, s * 725);
      g.stroke();
      g.strokeStyle = withAlpha(i % 2 === 0 ? CYAN : VIOLET, 0.36);
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(c * 218, s * 218);
      g.lineTo(c * 710, s * 710);
      g.stroke();
    }

    // Inner elevated sanctuary dais.
    const dais = g.createRadialGradient(-45, -55, 14, 0, 0, 224);
    dais.addColorStop(0, lighten(STONE_LIGHT, 0.06));
    dais.addColorStop(0.55, mixHex(STONE, ABYSS, 0.4));
    dais.addColorStop(1, darken(STONE_DARK, 0.25));
    g.fillStyle = dais;
    g.beginPath();
    g.arc(0, 0, 214, 0, TAU);
    g.fill();
    g.strokeStyle = withAlpha(GOLD, 0.55);
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = withAlpha(INK, 0.85);
    g.lineWidth = 12;
    g.beginPath();
    g.arc(0, 0, 222, 0, TAU);
    g.stroke();
    // Carved octagon inlay.
    polygonPath(g, SIGIL_OCT.map(([x, y]) => [x * 184, y * 184] as [number, number]));
    g.strokeStyle = withAlpha(CYAN, 0.45);
    g.lineWidth = 3;
    g.stroke();

    // Outer depth rim fade.
    const rim = g.createRadialGradient(0, 0, 420, 0, 0, 745);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, withAlpha(VOID, 0.78));
    g.fillStyle = rim;
    g.fillRect(-750, -750, 1500, 1500);
    g.restore();

    // Outer rim bevel ring.
    g.strokeStyle = withAlpha(STONE_LIGHT, 0.32);
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 742, 0, TAU);
    g.stroke();

    g.restore(); // perspective squash
    g.restore();
  }

  private drawVolumetricRays(ctx: Ctx, w: number, h: number, time: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sway = Math.sin(time * 0.25) * 0.035;
    const cx = this.mode === 'lobby' ? w * 0.5 : w * 0.48;
    const rays = [
      { ox: -w * 0.14, width: w * 0.18, col: CYAN, a: 0.045 },
      { ox: 0, width: w * 0.24, col: VIOLET, a: 0.055 },
      { ox: w * 0.12, width: w * 0.16, col: MAGENTA, a: 0.032 },
    ];
    for (let i = 0; i < rays.length; i++) {
      const r = rays[i]!;
      ctx.save();
      ctx.translate(cx + r.ox, -h * 0.08);
      ctx.rotate(-0.18 + sway + i * 0.07);
      const grad = cachedLinearGradient(ctx, `godray-${i}`, 0, 0, 0, h * 0.95, [
        [0, withAlpha(r.col, r.a * 1.4)],
        [0.5, withAlpha(r.col, r.a)],
        [1, withAlpha(r.col, 0)],
      ]);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-r.width * 0.28, 0);
      ctx.lineTo(r.width * 0.28, 0);
      ctx.lineTo(r.width * 0.85, h * 0.95);
      ctx.lineTo(-r.width * 0.85, h * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPedestal(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, time: number, grand = false): void {
    ctx.save();
    ctx.translate(x, y);
    // Soft stone base shadow.
    ctx.fillStyle = withAlpha(VOID, 0.72);
    ctx.beginPath();
    ctx.ellipse(0, 12, rx * 1.12, ry * 1.18, 0, 0, TAU);
    ctx.fill();
    // Carved basalt step ring.
    const stepGrad = cachedLinearGradient(ctx, `ped-${grand ? 'g' : 's'}`, -rx, -ry, rx, ry + 14, [
      [0, lighten(STONE_LIGHT, 0.08)],
      [0.5, STONE],
      [1, darken(STONE_DARK, 0.3)],
    ]);
    ctx.fillStyle = stepGrad;
    ctx.beginPath();
    ctx.ellipse(0, 6, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = withAlpha(color, grand ? 0.82 : 0.54);
    ctx.lineWidth = grand ? 2.6 : 1.8;
    ctx.stroke();

    // Wet inner glowing surface.
    ctx.fillStyle = mixHex(NIGHT, color, grand ? 0.22 : 0.14);
    ctx.beginPath();
    ctx.ellipse(0, 2, rx * 0.84, ry * 0.8, 0, 0, TAU);
    ctx.fill();

    // Additive pulsing light ring.
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + (grand ? 0 : 1.2));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, 0, 0, rx * (grand ? 1.45 : 1.18), color, (grand ? 0.28 : 0.18) + pulse * 0.06);
    ctx.strokeStyle = withAlpha(color, (grand ? 0.65 : 0.42) + pulse * 0.18);
    ctx.lineWidth = grand ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 2, rx * 0.72, ry * 0.68, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  private drawLanternPillar(ctx: Ctx, p: PillarPos, time: number, idx: number): void {
    const col = accentColor(p.colorIdx);
    const flick = 0.78 + 0.22 * Math.sin(time * 4.2 + idx * 1.9);
    ctx.save();
    ctx.translate(p.x, p.y);
    // Floor light pool cast onto stone.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, 0, 26, 175 * flick, col, 0.22);
    ctx.restore();
    // Soft stone shadow.
    ctx.fillStyle = withAlpha(VOID, 0.68);
    ctx.beginPath();
    ctx.ellipse(8, 30, 44, 16, 0, 0, TAU);
    ctx.fill();
    // Sculpted basalt plinth.
    const plinth = cachedLinearGradient(ctx, 'pillar-body', -28, -46, 28, 28, [
      [0, lighten(STONE_LIGHT, 0.1)], [0.45, STONE_DARK], [1, darken(INK, 0.1)],
    ]);
    ctx.fillStyle = plinth;
    ctx.beginPath();
    ctx.moveTo(-26, 24);
    ctx.lineTo(-18, -32);
    ctx.lineTo(18, -32);
    ctx.lineTo(26, 24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = withAlpha(col, 0.4);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Hovering faceted glowing crystal beacon.
    const bob = Math.sin(time * 2.1 + idx) * 6;
    ctx.save();
    ctx.translate(0, -64 + bob);
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, 0, 0, 62 * flick, col, 0.56);
    const cg = cachedLinearGradient(ctx, `pillar-cry-${p.colorIdx}`, -14, -26, 14, 22, [
      [0, WHITE], [0.45, lighten(col, 0.25)], [1, col],
    ]);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(14, -4);
    ctx.lineTo(0, 24);
    ctx.lineTo(-14, -4);
    ctx.closePath();
    ctx.fill();
    drawTwinkle(ctx, 0, -4, 18 * flick, WHITE, 0.85, time * 0.6 + idx);
    ctx.restore();
    ctx.restore();
  }

  private drawEmbers(ctx: Ctx, w: number, h: number, time: number, dt: number): void {
    const step = this.reduced ? 0.15 : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i]!;
      e.x += (e.vx + Math.sin(time * 0.6 + e.phase) * 0.004) * dt * step;
      e.y += e.vy * dt * step;
      if (e.y < -0.04) {
        e.y = 1.04;
        e.x = (e.x + 0.37) % 1;
      }
      if (e.x < -0.04) e.x = 1.04;
      else if (e.x > 1.04) e.x = -0.04;
      const sx = e.x * w;
      const sy = e.y * h;
      const alpha = (0.34 + 0.38 * Math.abs(Math.sin(time * 1.8 + e.phase))) * (this.mode === 'lobby' ? 0.62 : 0.85);
      drawGlow(ctx, sx, sy, e.size * 5.2, accentColor(e.colorIdx), alpha);
    }
    ctx.restore();
  }

  private draw(time: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.w;
    const h = this.h;
    if (this.canvas.width !== Math.floor(w * this.dpr) || this.canvas.height !== Math.floor(h * this.dpr)) this.resize();
    const dt = Math.min(0.05, Math.max(0, time - this.lastT));
    this.lastT = time;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Pre-baked obsidian sanctuary courtyard (single drawImage, aspect-cover).
    ctx.fillStyle = VOID;
    ctx.fillRect(0, 0, w, h);
    const floor = this.ensureFloor();
    if (floor) {
      const scale = Math.max(w / TEX_W, h / TEX_H);
      const dw = TEX_W * scale;
      const dh = TEX_H * scale;
      ctx.drawImage(floor, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
    }

    // 2. Parallax ambient drifting aurora/mist clouds.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, w * 0.5 + Math.sin(time * 0.14) * w * 0.18, h * 0.48 + Math.cos(time * 0.1) * h * 0.08, Math.max(w, h) * 0.46, VIOLET, 0.12);
    drawGlow(ctx, w * 0.5 + Math.cos(time * 0.11 + 1.2) * w * 0.22, h * 0.52, Math.max(w, h) * 0.36, CYAN, 0.08);
    ctx.restore();

    // 3. Volumetric diagonal light shafts.
    this.drawVolumetricRays(ctx, w, h, time);

    // 4. World-space sanctuary stage.
    const wide = w >= 900;
    const zoom = wide
      ? Math.max(0.48, Math.min(0.72, Math.min(w / 1720, h / 910)))
      : Math.max(0.38, Math.min(0.56, w / 800));
    const anchorX = wide ? (this.mode === 'lobby' ? w * 0.5 : w * 0.46) : w * 0.5;
    const anchorY = wide ? h * 0.535 : h * 0.28;

    ctx.save();
    ctx.translate(anchorX, anchorY);
    ctx.scale(zoom, zoom);

    // Animated rotating sacred magic circle on the courtyard floor.
    ctx.save();
    ctx.translate(0, 72);
    ctx.scale(1, 0.42);
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, 0, 0, 560, VIOLET, 0.2 + Math.sin(time * 0.9) * 0.04);
    drawGlow(ctx, 0, 0, 280, this.mode === 'lobby' ? CYAN : getEvolution(this.featuredTier).primary, 0.22);

    ctx.save();
    ctx.rotate(time * 0.11);
    ctx.strokeStyle = withAlpha(CYAN, 0.55);
    ctx.lineWidth = 4;
    ctx.setLineDash([40, 28]);
    ctx.beginPath();
    ctx.arc(0, 0, 440, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(-time * 0.16);
    ctx.strokeStyle = withAlpha(MAGENTA, 0.46);
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 34]);
    ctx.beginPath();
    ctx.arc(0, 0, 365, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(time * 0.06);
    ctx.strokeStyle = withAlpha(GOLD, 0.36);
    ctx.lineWidth = 3;
    polygonPath(ctx, SIGIL_OCT.map(([x, y]) => [x * 300, y * 300] as [number, number]));
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([]);
    ctx.restore();

    // Glowing lantern pillars framing the stage.
    for (let i = 0; i < PILLARS.length; i++) {
      this.drawLanternPillar(ctx, PILLARS[i]!, time, i);
    }

    if (this.mode === 'menu') {
      // Sculpted pedestals beneath the trio of champions.
      const featEvo = getEvolution(this.featuredTier);
      this.drawPedestal(ctx, -242, 206, 86, 32, CYAN, time, false);
      this.drawPedestal(ctx, 232, 206, 106, 38, GOLD, time, false);
      this.drawPedestal(ctx, -8, 174, 156, 52, featEvo.primary, time, true);

      // Floating glowing XP gems around the sanctuary.
      for (let i = 0; i < SHOWCASE_ORBS.length; i++) {
        const o = SHOWCASE_ORBS[i]!;
        const oy = o.y + Math.sin(time * 2.1 + i * 1.3) * 8;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const col = accentColor(o.cIdx);
        drawGlow(ctx, o.x, oy, o.r * 3.8, col, 0.45);
        ctx.fillStyle = lighten(col, 0.35);
        ctx.beginPath();
        ctx.moveTo(o.x, oy - o.r);
        ctx.lineTo(o.x + o.r * 0.72, oy);
        ctx.lineTo(o.x, oy + o.r);
        ctx.lineTo(o.x - o.r * 0.72, oy);
        ctx.closePath();
        ctx.fill();
        drawTwinkle(ctx, o.x, oy, o.r * 1.6, WHITE, 0.75, time * 0.8 + i);
        ctx.restore();
      }

      // Draw trio of heroes (side companions framed lower, featured champion towering center).
      for (const idx of DRAW_ORDER) {
        const f = this.fighters[idx]!;
        const v = f.visual;
        if (idx === 2 && (v.evolveT ?? 0) > 0) {
          v.evolveT = Math.max(0, (v.evolveT ?? 0) - dt);
        }
        const evoForY = getEvolution(v.tier);
        const rWorld = BASE_RADIUS * evoForY.scale * CHARACTER_RENDER_SCALE * tierVisualBoost(v.tier);
        const ph = swing(time, f.period, f.offset);
        const s = idx === 0 ? 0.92 : idx === 1 ? 0.62 : Math.max(0.72, 1.15 - (rWorld - 44) * 0.0041);
        const pedY = idx === 0 ? 206 : idx === 1 ? 206 : 174;
        v.x = f.baseX;
        // Anchor boots cleanly onto each sculpted stone pedestal regardless of evolution tier (1..30).
        v.y = pedY - rWorld * 0.96 * s;
        v.atk = this.reduced ? 'idle' : ph.atk;
        v.atkProg = this.reduced ? 0 : ph.prog;
        v.atkDir = ph.dir;
        v.atkAngle = f.aim + (idx === 2 ? 0.24 : -0.14);
        v.angle = f.aim + Math.sin(time * 0.7 + idx * 1.9) * 0.05;
        v.weaponAngle = f.aim + 0.32 + Math.sin(time * 0.9 + idx) * 0.1;
        v.cheerT = 0;

        ctx.save();
        ctx.translate(v.x, v.y);
        ctx.scale(s, s);
        ctx.translate(-v.x, -v.y);
        drawPlayer(ctx, v, time + idx * 0.7, { local: false });
        ctx.restore();
      }
    }
    ctx.restore();

    // 5. Soft depth scrims so glassmorphic panels read razor-sharp.
    if (wide && this.mode === 'menu') {
      if (!this.scrimWide) {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, withAlpha(VOID, 0.72));
        g.addColorStop(0.28, withAlpha(VOID, 0.28));
        g.addColorStop(0.5, withAlpha(VOID, 0));
        g.addColorStop(0.72, withAlpha(VOID, 0.26));
        g.addColorStop(1, withAlpha(VOID, 0.72));
        this.scrimWide = g;
      }
      ctx.fillStyle = this.scrimWide;
      ctx.fillRect(0, 0, w, h);
    } else if (this.mode === 'lobby') {
      ctx.fillStyle = withAlpha(VOID, 0.42);
      ctx.fillRect(0, 0, w, h);
    }

    // 6. Floating depth-layered embers & dust motes.
    this.drawEmbers(ctx, w, h, time, dt);

    // 7. Gentle vignette frame.
    const vig = cachedRadialGradient(ctx, 'menu-vig', w * 0.5, h * 0.48, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.58, [
      [0, 'rgba(0,0,0,0)'],
      [1, withAlpha(VOID, 0.68)],
    ]);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}

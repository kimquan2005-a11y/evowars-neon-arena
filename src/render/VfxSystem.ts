import { FX_CAPS, PARTICLE_BUDGET } from '../shared/constants';
import { MAX_TIER, getTierBalance } from '../shared/balance';
import { getEvolution } from '../shared/evolution';
import { BLOOD, CYAN, EMBER, GOLD, ICE, INK, MAGENTA, TOXIC, VIOLET, WHITE, hexToRgb, withAlpha } from './palette';
import { ITEMS } from '../shared/items';
import type { GameEvent, PickupKind } from '../shared/types';
import { TAU, drawGlowRGB, drawGlow, easeOutCubic, clamp01 } from './RenderUtils';
import { drawPlayerSilhouette } from './drawPlayer';

interface BoltFx {
  active: boolean;
  x: number; y: number;
  pts: number[];
  color: string; aura: string;
  life: number; maxLife: number;
}

// Particle types
const P_SPARK = 0;
const P_EMBER = 1;
const P_BLOOD = 2;
const P_STAR = 3;

interface Particle {
  active: boolean;
  x: number; y: number;
  vx: number; vy: number;
  life: number; maxLife: number;
  size: number;
  r: number; g: number; b: number;
  type: number;
  drag: number;
  gravity: number;
  streak: boolean;
}

interface SlashFx {
  active: boolean;
  x: number; y: number;
  angle: number; dir: 1 | -1;
  range: number; sweep: number; half: number;
  tier: number;
  /** 0 = thường, 2/3 = combo chém (3 = vệt lớn hơn 45%). */
  combo: number;
  color: string; trail: string; aura: string;
  life: number; maxLife: number;
}

interface Afterimage {
  active: boolean;
  x: number; y: number; angle: number;
  tier: number; color: string;
  life: number; maxLife: number;
}

interface Shockwave {
  active: boolean;
  x: number; y: number;
  r0: number; r1: number;
  life: number; maxLife: number;
  color: string; width: number;
}

interface FloatText {
  active: boolean;
  x: number; y: number; vy: number;
  life: number; maxLife: number;
  size: number;
  color: string;
  text: string;
}

interface RGB { r: number; g: number; b: number }

const rgbCache = new Map<string, RGB>();
function rgbOf(hex: string): RGB {
  let c = rgbCache.get(hex);
  if (!c) {
    const [r, g, b] = hexToRgb(hex);
    c = { r, g, b };
    rgbCache.set(hex, c);
  }
  return c;
}

const FONT = "'Be Vietnam Pro', 'Segoe UI', system-ui, sans-serif";

/**
 * Pooled VFX layer: particles, slash arcs, dash afterimages, shockwaves and
 * floating numbers. Zero allocations during update/draw (fixed pools).
 */
export class VfxSystem {
  private readonly particles: Particle[] = [];
  private readonly particleCap: number;
  private pCursor = 0;
  private readonly slashes: SlashFx[] = [];
  private sCursor = 0;
  private readonly images: Afterimage[] = [];
  private iCursor = 0;
  private readonly shocks: Shockwave[] = [];
  private wCursor = 0;
  private readonly texts: FloatText[] = [];
  private tCursor = 0;
  private readonly bolts: BoltFx[] = [];
  private bCursor = 0;
  reducedMotion = false;

  constructor(mobile: boolean) {
    this.particleCap = mobile ? PARTICLE_BUDGET.mobile : PARTICLE_BUDGET.desktop;
    for (let i = 0; i < this.particleCap; i++) {
      this.particles.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1,
        r: 255, g: 255, b: 255, type: P_SPARK, drag: 0.94, gravity: 0, streak: false,
      });
    }
    for (let i = 0; i < FX_CAPS.slashArc; i++) {
      this.slashes.push({ active: false, x: 0, y: 0, angle: 0, dir: 1, range: 80, sweep: 2, half: 1, tier: 0, combo: 0, color: CYAN, trail: CYAN, aura: CYAN, life: 0, maxLife: 0.22 });
    }
    for (let i = 0; i < FX_CAPS.afterimage; i++) {
      this.images.push({ active: false, x: 0, y: 0, angle: 0, tier: 0, color: CYAN, life: 0, maxLife: 0.3 });
    }
    for (let i = 0; i < FX_CAPS.shockwave; i++) {
      this.shocks.push({ active: false, x: 0, y: 0, r0: 10, r1: 100, life: 0, maxLife: 0.5, color: CYAN, width: 6 });
    }
    for (let i = 0; i < FX_CAPS.floatingText; i++) {
      this.texts.push({ active: false, x: 0, y: 0, vy: -40, life: 0, maxLife: 0.8, size: 20, color: WHITE, text: '' });
    }
    for (let i = 0; i < 12; i++) {
      this.bolts.push({ active: false, x: 0, y: 0, pts: [], color: CYAN, aura: VIOLET, life: 0, maxLife: 0.3 });
    }
  }

  reset(): void {
    for (const p of this.particles) p.active = false;
    for (const s of this.slashes) s.active = false;
    for (const a of this.images) a.active = false;
    for (const w of this.shocks) w.active = false;
    for (const t of this.texts) t.active = false;
    for (const b of this.bolts) b.active = false;
  }

  /** Number of currently active particles (diagnostics / tests). */
  get activeParticles(): number {
    let n = 0;
    for (const p of this.particles) if (p.active) n++;
    return n;
  }

  // ── Pool allocators ─────────────────────────────────────────────────────────
  private nextParticle(): Particle {
    const n = this.particles.length;
    for (let i = 0; i < n; i++) {
      this.pCursor = (this.pCursor + 1) % n;
      if (!this.particles[this.pCursor]!.active) return this.particles[this.pCursor]!;
    }
    this.pCursor = (this.pCursor + 1) % n;
    return this.particles[this.pCursor]!;
  }

  private spawnParticle(
    x: number, y: number, vx: number, vy: number, life: number, size: number,
    color: string, type: number, drag = 0.93, gravity = 0, streak = false,
  ): void {
    const p = this.nextParticle();
    const c = rgbOf(color);
    p.active = true;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size;
    p.r = c.r; p.g = c.g; p.b = c.b;
    p.type = type; p.drag = drag; p.gravity = gravity; p.streak = streak;
  }

  private nextSlash(): SlashFx {
    for (let i = 0; i < this.slashes.length; i++) {
      this.sCursor = (this.sCursor + 1) % this.slashes.length;
      const s = this.slashes[this.sCursor]!;
      if (!s.active) return s;
    }
    this.sCursor = (this.sCursor + 1) % this.slashes.length;
    return this.slashes[this.sCursor]!;
  }

  private nextImage(): Afterimage {
    for (let i = 0; i < this.images.length; i++) {
      this.iCursor = (this.iCursor + 1) % this.images.length;
      const a = this.images[this.iCursor]!;
      if (!a.active) return a;
    }
    this.iCursor = (this.iCursor + 1) % this.images.length;
    return this.images[this.iCursor]!;
  }

  private nextShock(): Shockwave {
    for (let i = 0; i < this.shocks.length; i++) {
      this.wCursor = (this.wCursor + 1) % this.shocks.length;
      const s = this.shocks[this.wCursor]!;
      if (!s.active) return s;
    }
    this.wCursor = (this.wCursor + 1) % this.shocks.length;
    return this.shocks[this.wCursor]!;
  }

  private nextText(): FloatText {
    for (let i = 0; i < this.texts.length; i++) {
      this.tCursor = (this.tCursor + 1) % this.texts.length;
      const t = this.texts[this.tCursor]!;
      if (!t.active) return t;
    }
    this.tCursor = (this.tCursor + 1) % this.texts.length;
    return this.texts[this.tCursor]!;
  }

  private budget(count: number): number {
    const scaled = this.reducedMotion ? Math.ceil(count * 0.45) : count;
    return Math.max(1, Math.min(scaled, this.particleCap));
  }

  // ── High-level emitters ─────────────────────────────────────────────────────
  addSlash(x: number, y: number, angle: number, dir: 1 | -1, tier: number, trail: string, color: string, aura: string, range?: number, arc?: number, combo = 0): void {
    const bal = getTierBalance(tier);
    const s = this.nextSlash();
    s.active = true;
    s.x = x; s.y = y; s.angle = angle; s.dir = dir;
    s.range = range ?? bal.range + bal.radius * 0.25;
    s.sweep = arc ?? bal.arc;
    s.half = s.sweep * 0.5;
    s.tier = tier;
    s.combo = combo;
    s.color = color; s.trail = trail; s.aura = aura;
    const t12 = (Math.max(0, Math.min(MAX_TIER, tier)) / Math.max(1, MAX_TIER)) * 11;
    s.maxLife = 0.22 + Math.min(0.11, t12 * 0.01) + (range !== undefined && range > bal.range * 1.2 ? 0.05 : 0) + (combo >= 3 ? 0.05 : 0);
    s.life = s.maxLife;
    // A few sparks flung from the leading edge.
    const n = this.budget(4 + Math.min(7, Math.floor(t12 / 1.7)));
    for (let i = 0; i < n; i++) {
      const a = angle + dir * s.half * (0.4 + Math.random() * 0.75);
      const sp = 120 + Math.random() * 240;
      const rad = s.range * (0.55 + Math.random() * 0.45);
      this.spawnParticle(
        x + Math.cos(a) * rad, y + Math.sin(a) * rad,
        Math.cos(a) * sp, Math.sin(a) * sp,
        0.16 + Math.random() * 0.22, 2 + Math.random() * 2.4,
        Math.random() < 0.35 ? WHITE : trail, P_SPARK, 0.9, 0, true,
      );
    }
  }

  addHit(x: number, y: number, angle: number, dmg: number, heavy: boolean, color: string, tier: number, targetColor?: string): void {
    const n = this.budget(heavy ? 12 : 8);
    const base = targetColor ?? color;
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * 2.4 + (Math.random() < 0.3 ? Math.PI : 0);
      const sp = 140 + Math.random() * (heavy ? 420 : 280);
      this.spawnParticle(
        x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 14,
        Math.cos(a) * sp, Math.sin(a) * sp,
        0.2 + Math.random() * 0.28, 2.2 + Math.random() * 3,
        i % 3 === 0 ? WHITE : i % 3 === 1 ? base : EMBER, i % 4 === 0 ? P_BLOOD : P_SPARK,
        0.9, 160, i % 3 !== 0,
      );
    }
    // Flash ring at impact.
    const w = this.nextShock();
    w.active = true;
    w.x = x; w.y = y; w.r0 = 8; w.r1 = heavy ? 86 : 56;
    w.maxLife = heavy ? 0.34 : 0.24; w.life = w.maxLife;
    w.color = heavy ? GOLD : WHITE;
    w.width = heavy ? 5 : 3;
    // Higher-tier heavier impact feel.
    if (tier >= Math.floor(MAX_TIER * 0.4)) {
      w.r1 *= 1.15;
    }
    this.addText(x, y - 24, heavy ? `-${dmg}!` : `-${dmg}`, heavy ? GOLD : MAGENTA, heavy ? 26 : 21, 0.72);
  }

  addDash(x: number, y: number, angle: number, tier: number, color: string, aura: string): void {
    const bal = getTierBalance(tier);
    const bx = -Math.cos(angle);
    const by = -Math.sin(angle);
    // Trailing afterimages along the dash path (back toward the origin).
    for (let i = 0; i < 4; i++) {
      const dist = 34 + i * 38;
      const img = this.nextImage();
      img.active = true;
      img.x = x + bx * dist;
      img.y = y + by * dist;
      img.angle = angle;
      img.tier = tier;
      img.color = i % 2 === 0 ? aura : color;
      img.maxLife = 0.34;
      img.life = img.maxLife;
    }
    const n = this.budget(16);
    for (let i = 0; i < n; i++) {
      const dist = Math.random() * bal.dashSpeed * 0.16;
      const side = (Math.random() - 0.5) * bal.radius * 1.7;
      const px = x + bx * dist - Math.sin(angle) * side;
      const py = y + by * dist + Math.cos(angle) * side;
      const sp = 60 + Math.random() * 200;
      const a = angle + Math.PI + (Math.random() - 0.5) * 1.4;
      this.spawnParticle(px, py, Math.cos(a) * sp, Math.sin(a) * sp, 0.2 + Math.random() * 0.3, 2 + Math.random() * 2.6, i % 2 ? color : EMBER, P_EMBER, 0.92, 0, i % 3 === 0);
    }
    this.addShock(x, y, 16, 70, color, 0.28, 3);
  }

  addEvolve(x: number, y: number, tier: number, color: string, aura: string, merged = 1): void {
    const evo = Math.max(0, Math.min(MAX_TIER, tier));
    const norm = evo / Math.max(1, MAX_TIER);
    const t12 = norm * 11;
    const c = norm >= 0.72 ? MAGENTA : norm >= 0.38 ? VIOLET : CYAN;
    const bonus = clamp01((merged - 1) / 3);
    // Expanding rings: merged multi-level jumps chain a few bigger shockwaves
    // (ring count and radius are capped so a huge XP jump never floods the screen).
    const rings = Math.min(FX_CAPS.shockwave, 3, 2 + Math.max(0, merged));
    for (let i = 0; i < rings; i++) {
      const base = 30 + i * 14;
      const reach = (230 + i * 82) * (1 + bonus * 0.35);
      this.addShock(x, y, base, reach, i === 1 ? color : i === 2 ? WHITE : aura, 0.75 + i * 0.12 + bonus * 0.22, 7 - Math.min(4, i) * 1.5 + bonus * 1.5);
    }
    const n = this.budget(Math.min(FX_CAPS.evolveSpark, Math.round(FX_CAPS.evolveSpark * (0.7 + 0.3 * merged))));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.3;
      const sp = (90 + Math.random() * 240) * (1 + bonus * 0.4);
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.8 - 60, 0.55 + Math.random() * 0.5, 2.4 + Math.random() * 3.2, i % 3 === 0 ? c : i % 3 === 1 ? aura : WHITE, P_STAR, 0.92, -40, false);
    }
    // Bright flash bloom at the body.
    if (bonus > 0.01) {
      this.addShock(x, y, 20, (180 + t12 * 18) * (1 + bonus * 0.5), c, 0.5, 9);
    }
  }

  addDeath(x: number, y: number, tier: number, color: string, aura: string): void {
    const bal = getTierBalance(tier);
    const t12 = (Math.max(0, Math.min(MAX_TIER, tier)) / Math.max(1, MAX_TIER)) * 11;
    const n = this.budget(Math.min(FX_CAPS.deathBurst, 26 + Math.floor(t12 * 1.4)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = 100 + Math.random() * (260 + t12 * 18);
      const col = i % 4 === 0 ? WHITE : i % 3 === 0 ? aura : color;
      this.spawnParticle(
        x + Math.cos(a) * bal.radius * 0.4, y + Math.sin(a) * bal.radius * 0.4,
        Math.cos(a) * sp, Math.sin(a) * sp, 0.38 + Math.random() * 0.55,
        2.6 + Math.random() * 4, col, i % 3 === 0 ? P_EMBER : P_STAR, 0.9, 60, i % 2 === 0,
      );
    }
    // Neon blood burst.
    const m = this.budget(12);
    for (let i = 0; i < m; i++) {
      const a = Math.random() * TAU;
      const sp = 120 + Math.random() * 340;
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.35 + Math.random() * 0.35, 3 + Math.random() * 2.5, BLOOD, P_BLOOD, 0.88, 240, false);
    }
    this.addShock(x, y, bal.radius * 0.5, bal.radius * 4.4, aura, 0.55, 7);
    this.addShock(x, y, 8, bal.radius * 2.8, color, 0.42, 4);
  }

  addRespawn(x: number, y: number, tier: number, color: string, aura: string): void {
    const bal = getTierBalance(tier);
    this.addShock(x, y, bal.radius * 0.4, bal.radius * 3.4, aura, 0.5, 5);
    this.addShock(x, y, 10, bal.radius * 2, WHITE, 0.4, 3);
    const n = this.budget(14);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const rad = bal.radius * (0.6 + Math.random() * 1.4);
      this.spawnParticle(x + Math.cos(a) * rad, y + Math.sin(a) * rad, -Math.cos(a) * 40, -60 - Math.random() * 80, 0.45 + Math.random() * 0.35, 2 + Math.random() * 2.4, i % 2 ? color : aura, P_EMBER, 0.94, -30, false);
    }
    this.addText(x, y - bal.radius - 26, 'Hồi sinh!', aura, 20, 0.9);
  }

  addPickup(x: number, y: number, kind: PickupKind | string, color: string): void {
    const def = ITEMS[kind as PickupKind];
    const col = kind === 'xp' ? (color || CYAN) : def ? def.color : (color || CYAN);
    const isXp = kind === 'xp';
    const big = kind === 'xpBig';
    const n = this.budget(isXp ? 5 : big ? 26 : def && (def.rarity === 'legendary' || def.rarity === 'epic') ? 18 : 12);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = 40 + Math.random() * (big ? 280 : 150);
      const rainbow = big && i % 3 === 0;
      const pc = rainbow ? MAGENTA : i % 3 === 0 ? WHITE : def && i % 3 === 1 ? def.color2 : col;
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 30, 0.28 + Math.random() * 0.35, 1.8 + Math.random() * 2.6, pc, P_STAR, 0.9, 0, false);
    }
    if (!isXp) {
      this.addShock(x, y, 8, big ? 120 : def && def.rarity === 'legendary' ? 96 : 64, col, 0.4, 3.5);
      if (def) {
        const label = kind === 'heal' ? '+HP' : def.short;
        const size = kind === 'heal' || big ? 16.5 : 14;
        this.addText(x, y - 18, label, col, size, 0.82);
      }
    }
  }

  addBolt(x: number, y: number, pts: number[], color: string, aura: string): void {
    for (let i = 0; i < this.bolts.length; i++) {
      this.bCursor = (this.bCursor + 1) % this.bolts.length;
      const b = this.bolts[this.bCursor]!;
      if (!b.active) {
        b.active = true;
        b.x = x; b.y = y;
        b.pts = pts.slice();
        b.color = color; b.aura = aura;
        b.maxLife = 0.34; b.life = b.maxLife;
        return;
      }
    }
  }

  addShock(x: number, y: number, r0: number, r1: number, color: string, duration: number, width: number): void {
    const s = this.nextShock();
    s.active = true;
    s.x = x; s.y = y; s.r0 = r0; s.r1 = r1;
    s.life = s.maxLife = duration;
    s.color = color;
    s.width = width;
  }

  addText(x: number, y: number, text: string, color: string, size: number, duration: number): void {
    const t = this.nextText();
    t.active = true;
    t.x = x; t.y = y; t.vy = -46;
    t.life = t.maxLife = duration;
    t.size = size;
    t.color = color;
    t.text = text;
  }

  addBurst(x: number, y: number, color: string, count: number, speed: number, kind: 'star' | 'ember' = 'star'): void {
    const n = this.budget(count);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = speed * (0.35 + Math.random() * 0.75);
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3 + Math.random() * 0.4, 2 + Math.random() * 2.6, i % 4 === 0 ? WHITE : color, kind === 'star' ? P_STAR : P_EMBER, 0.92, kind === 'ember' ? -30 : 0, i % 3 === 0);
    }
  }

  // ── Snapshot event bridge ───────────────────────────────────────────────────
  handleEvent(e: GameEvent, shake: (amount: number) => void): void {
    switch (e.e) {
      case 'slash': {
        const trail = e.clone ? ITEMS.shadowClone.color : getEvolution(e.tier).trail;
        const color = e.clone ? ITEMS.shadowClone.color2 : e.color;
        this.addSlash(e.x, e.y, e.angle, e.dir, e.tier, trail, color, e.aura, e.range, e.arc, e.combo ?? 0);
        break;
      }
      case 'hit': {
        this.addHit(e.x, e.y, e.angle, e.dmg, e.heavy, e.color, e.tier);
        if (e.heal && e.heal > 0) this.addText(e.x, e.y - 46, `+${e.heal}`, TOXIC, 18, 0.7);
        shake(e.heavy ? 0.22 : 0.1);
        break;
      }
      case 'dash':
        this.addDash(e.x, e.y, e.angle, e.tier, e.color, e.aura);
        break;
      case 'evolve': {
        const merged = e.merged ?? 1;
        // Rings + particles only: the form name/title is announced by the HUD
        // banner, so a world-space label here would overlap the banner text.
        this.addEvolve(e.x, e.y, e.tier, e.color, e.aura, merged);
        shake(0.18 + Math.min(0.22, merged * 0.05));
        break;
      }
      case 'death':
        this.addDeath(e.x, e.y, e.tier, e.color, e.aura);
        shake(0.34);
        break;
      case 'respawn':
        this.addRespawn(e.x, e.y, e.tier, e.color, e.aura);
        break;
      case 'pickup':
        this.addPickup(e.x, e.y, e.kind, e.color);
        break;
      case 'exp': {
        if (e.kind === 'spend') {
          this.addText(e.x, e.y - 42, `-${e.amount} EXP`, GOLD, 18, 0.8);
        } else if (e.kind === 'deny') {
          this.addText(e.x, e.y - 42, 'THIẾU EXP', BLOOD, 18, 0.75);
        } else {
          // levelup: vòng sóng vàng + nhãn (text tiến hóa đã có ở event 'evolve').
          this.addShock(e.x, e.y, 18, 132, GOLD, 0.5, 5);
          this.addText(e.x, e.y - 58, 'EXP LÊN CẤP!', GOLD, 19, 0.9);
        }
        break;
      }
      case 'shock': {
        const col = e.kind === 'death' ? BLOOD : e.kind === 'evolve' ? VIOLET : CYAN;
        const width = e.kind === 'nova' || e.kind === 'frost' || e.kind === 'evolve' ? 8 : 5;
        this.addShock(e.x, e.y, 12, e.radius, e.color || col, 0.62, width);
        if (e.kind === 'nova') {
          this.addShock(e.x, e.y, 8, e.radius * 0.6, WHITE, 0.42, 4);
          shake(0.36);
        }
        break;
      }
      case 'lightning': {
        this.addBolt(e.x, e.y, e.pts, e.color, e.aura);
        let px = e.x;
        let py = e.y;
        for (let i = 0; i + 1 < e.pts.length; i += 2) {
          const tx = e.pts[i]!;
          const ty = e.pts[i + 1]!;
          const mx = (px + tx) / 2 + (Math.random() - 0.5) * 40;
          const my = (py + ty) / 2 + (Math.random() - 0.5) * 40;
          this.addBurst(mx, my, e.color, 6, 160, 'star');
          this.addShock(tx, ty, 6, 54, e.color, 0.3, 3);
          px = tx;
          py = ty;
        }
        shake(0.18);
        break;
      }
      case 'blink': {
        const dx = e.x - e.x0;
        const dy = e.y - e.y0;
        const len = Math.hypot(dx, dy);
        const n = Math.min(6, Math.max(2, Math.floor(len / 70)));
        for (let i = 0; i < n; i++) {
          const k = i / n;
          const img = this.nextImage();
          img.active = true;
          img.x = e.x0 + dx * k;
          img.y = e.y0 + dy * k;
          img.angle = Math.atan2(dy, dx);
          img.tier = e.tier;
          img.color = i % 2 === 0 ? CYAN : MAGENTA;
          img.maxLife = 0.36;
          img.life = img.maxLife;
        }
        this.addBurst(e.x0, e.y0, CYAN, 12, 220, 'star');
        this.addBurst(e.x, e.y, MAGENTA, 14, 240, 'star');
        this.addShock(e.x0, e.y0, 8, 84, CYAN, 0.36, 4);
        this.addText(e.x, e.y - 40, 'DỊCH CHUYỂN!', CYAN, 18, 0.8);
        break;
      }
      case 'phoenix': {
        this.addShock(e.x, e.y, 20, 260, GOLD, 0.8, 9);
        this.addShock(e.x, e.y, 10, 170, EMBER, 0.6, 6);
        this.addShock(e.x, e.y, 6, 110, WHITE, 0.45, 4);
        this.addBurst(e.x, e.y, GOLD, 34, 380, 'ember');
        this.addBurst(e.x, e.y, BLOOD, 20, 280, 'star');
        this.addText(e.x, e.y - 60, 'PHƯỢNG HOÀNG HỒI SINH!', GOLD, 22, 1.3);
        shake(0.32);
        break;
      }
    }
  }

  // ── Update ──────────────────────────────────────────────────────────────────
  update(dt: number): void {
    const particles = this.particles;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i]!;
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const s of this.slashes) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) s.active = false;
    }
    for (const a of this.images) {
      if (!a.active) continue;
      a.life -= dt;
      if (a.life <= 0) a.active = false;
    }
    for (const w of this.shocks) {
      if (!w.active) continue;
      w.life -= dt;
      if (w.life <= 0) w.active = false;
    }
    for (const t of this.texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) { t.active = false; continue; }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.92, dt * 60);
    }
    for (const b of this.bolts) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) b.active = false;
    }
  }

  // ── Draw (world space, inside camera transform) ─────────────────────────────
  /** Ground-level additive layer: shockwaves + dash afterimages. */
  drawUnder(ctx: CanvasRenderingContext2D, bounds: { left: number; right: number; top: number; bottom: number }): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const w of this.shocks) {
      if (!w.active) continue;
      if (w.x < bounds.left - w.r1 || w.x > bounds.right + w.r1 || w.y < bounds.top - w.r1 || w.y > bounds.bottom + w.r1) continue;
      const p = 1 - w.life / w.maxLife;
      const e = easeOutCubic(p);
      const r = w.r0 + (w.r1 - w.r0) * e;
      const a = Math.pow(1 - p, 1.4);
      ctx.globalAlpha = a * 0.28;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = w.width * (1.9 - p);
      ctx.beginPath();
      ctx.arc(w.x, w.y, r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = Math.max(1, w.width * (1 - p * 0.6));
      ctx.strokeStyle = p < 0.35 ? ICE : w.color;
      ctx.beginPath();
      ctx.arc(w.x, w.y, r, 0, TAU);
      ctx.stroke();
      drawGlow(ctx, w.x, w.y, r * 0.8, w.color, a * 0.14);
    }
    ctx.restore();

    for (const img of this.images) {
      if (!img.active) continue;
      if (img.x < bounds.left - 120 || img.x > bounds.right + 120 || img.y < bounds.top - 120 || img.y > bounds.bottom + 120) continue;
      const p = 1 - img.life / img.maxLife;
      const alpha = 0.36 * Math.pow(1 - p, 1.3);
      const scale = 1 + p * 0.14;
      ctx.save();
      ctx.translate(img.x, img.y);
      ctx.scale(scale, scale);
      ctx.translate(-img.x, -img.y);
      drawPlayerSilhouette(ctx, img.x, img.y, img.angle, img.tier, img.color, alpha);
      ctx.restore();
    }
  }

  /** Upper additive layer: slash arcs, particles, floating numbers. */
  drawOver(ctx: CanvasRenderingContext2D, time: number, bounds: { left: number; right: number; top: number; bottom: number }): void {
    // Ink rim under every slash: the arc reads as an inked cel-FX stroke before neon layers stack on top.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of this.slashes) {
      if (!s.active) continue;
      const pad = s.range + 90;
      if (s.x < bounds.left - pad || s.x > bounds.right + pad || s.y < bounds.top - pad || s.y > bounds.bottom + pad) continue;
      const t12 = (Math.max(0, Math.min(MAX_TIER, s.tier)) / Math.max(1, MAX_TIER)) * 12;
      const p = clamp01(1 - s.life / s.maxLife);
      const reveal = easeOutCubic(clamp01(p * 1.9));
      const fade = Math.pow(1 - p, 1.45);
      const start = s.angle - s.dir * s.half;
      const end = start + s.dir * s.sweep * reveal;
      const radius = s.range * (0.86 + 0.14 * reveal);
      const big = (s.combo >= 3 ? 1.45 : s.combo >= 2 ? 1.12 : 1) * (0.8 + t12 * 0.048);
      const a0 = s.dir === 1 ? start : end;
      const a1 = s.dir === 1 ? end : start;
      const ccw = s.dir !== 1;
      ctx.globalAlpha = fade * 0.92;
      ctx.strokeStyle = INK;
      ctx.lineWidth = (26 + t12 * 1.4) * big;
      ctx.beginPath();
      ctx.arc(s.x, s.y, radius - 10, a0, a1, ccw);
      ctx.stroke();
    }
    ctx.restore();

    // Slash arcs: 3 layers (outer bloom, mid neon, white core).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Chain-lightning bolts.
    for (const b of this.bolts) {
      if (!b.active) continue;
      const k = clamp01(b.life / b.maxLife);
      let px = b.x;
      let py = b.y;
      ctx.globalAlpha = k;
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? b.aura : (k > 0.5 ? WHITE : b.color);
        ctx.lineWidth = pass === 0 ? 11 : 3;
        ctx.globalAlpha = k * (pass === 0 ? 0.4 : 0.95);
        ctx.beginPath();
        ctx.moveTo(px, py);
        let fx = px;
        let fy = py;
        for (let i = 0; i + 1 < b.pts.length; i += 2) {
          const tx = b.pts[i]!;
          const ty = b.pts[i + 1]!;
          const dx = tx - fx;
          const dy = ty - fy;
          const len = Math.max(1, Math.hypot(dx, dy));
          const nx = -dy / len;
          const ny = dx / len;
          const segs = Math.max(2, Math.min(6, Math.floor(len / 44)));
          for (let s = 1; s <= segs; s++) {
            const u = s / segs;
            const jitter = s === segs ? 0 : Math.sin(i * 3.1 + s * 7.3 + pass * 2) * 16;
            ctx.lineTo(fx + dx * u + nx * jitter, fy + dy * u + ny * jitter);
          }
          fx = tx;
          fy = ty;
        }
        ctx.stroke();
      }
      ctx.globalAlpha = k * 0.8;
      drawGlow(ctx, b.x, b.y, 40, b.color, 0.7);
      for (let i = 0; i + 1 < b.pts.length; i += 2) {
        drawGlow(ctx, b.pts[i]!, b.pts[i + 1]!, 34, b.color, k * 0.8);
      }
    }
    ctx.globalAlpha = 1;
    for (const s of this.slashes) {
      if (!s.active) continue;
      const pad = s.range + 90;
      if (s.x < bounds.left - pad || s.x > bounds.right + pad || s.y < bounds.top - pad || s.y > bounds.bottom + pad) continue;
      const t12 = (Math.max(0, Math.min(MAX_TIER, s.tier)) / Math.max(1, MAX_TIER)) * 12;
      const p = clamp01(1 - s.life / s.maxLife);
      const reveal = easeOutCubic(clamp01(p * 1.9));
      const fade = Math.pow(1 - p, 1.45);
      const start = s.angle - s.dir * s.half;
      const end = start + s.dir * s.sweep * reveal;
      const radius = s.range * (0.86 + 0.14 * reveal);
      const big = (s.combo >= 3 ? 1.45 : s.combo >= 2 ? 1.12 : 1) * (0.8 + t12 * 0.048);
      const a0 = s.dir === 1 ? start : end;
      const a1 = s.dir === 1 ? end : start;
      const ccw = s.dir !== 1;
      // Outer bloom sweep.
      ctx.globalAlpha = fade * 0.26;
      ctx.strokeStyle = s.trail;
      ctx.lineWidth = (30 + t12 * 1.6) * big;
      ctx.beginPath();
      ctx.arc(s.x, s.y, radius - 8, a0, a1, ccw);
      ctx.stroke();
      // Mid neon band.
      ctx.globalAlpha = fade * 0.84;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = (13 + t12 * 0.9) * big;
      ctx.beginPath();
      ctx.arc(s.x, s.y, radius - 2, a0, a1, ccw);
      ctx.stroke();
      // White-hot cutting core.
      ctx.globalAlpha = fade * 0.96;
      ctx.strokeStyle = s.tier >= Math.floor(MAX_TIER * 0.8) ? WHITE : ICE;
      ctx.lineWidth = (3.4 + t12 * 0.22) * big;
      ctx.beginPath();
      ctx.arc(s.x, s.y, radius + 2, a0, a1, ccw);
      ctx.stroke();
      // Aura tint far layer.
      ctx.globalAlpha = fade * 0.34;
      ctx.strokeStyle = s.aura;
      ctx.lineWidth = (6 + t12 * 0.4) * big;
      ctx.beginPath();
      ctx.arc(s.x, s.y, radius - 16, a0, a1, ccw);
      ctx.stroke();
      // Bright head spark at the leading tip.
      const hx = s.x + Math.cos(end) * radius;
      const hy = s.y + Math.sin(end) * radius;
      drawGlow(ctx, hx, hy, (26 + t12 * 2.2) * big, s.trail, fade * 0.9);
    }
    ctx.restore();

    // Particles (additive glow sprites + streaks).
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      if (p.x < bounds.left - 40 || p.x > bounds.right + 40 || p.y < bounds.top - 40 || p.y > bounds.bottom + 40) continue;
      const k = p.life / p.maxLife;
      const alpha = p.type === P_BLOOD ? Math.min(1, k * 1.3) : Math.pow(k, 0.85);
      if (p.streak) {
        const len = 0.035;
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = `rgb(${p.r},${p.g},${p.b})`;
        ctx.lineWidth = p.size * 0.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * len, p.y - p.vy * len);
        ctx.stroke();
        drawGlowRGB(ctx, p.x, p.y, p.size * 3.4, p.r, p.g, p.b, alpha * 0.55);
      } else if (p.type === P_BLOOD) {
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = `rgb(${p.r},${p.g},${p.b})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.55 + k * 0.45), 0, TAU);
        ctx.fill();
        drawGlowRGB(ctx, p.x, p.y, p.size * 2.4, p.r, p.g, p.b, alpha * 0.35);
      } else {
        const twinkle = p.type === P_STAR ? 0.75 + 0.25 * Math.sin(time * 14 + i) : 1;
        drawGlowRGB(ctx, p.x, p.y, p.size * (p.type === P_STAR ? 5.2 : 3.6) * (0.6 + k * 0.4), p.r, p.g, p.b, alpha * 0.62 * twinkle);
        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = k > 0.55 ? '#ffffff' : `rgb(${p.r},${p.g},${p.b})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * (0.4 + k * 0.45)), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    // Floating texts (world space, crisp).
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      if (!t.active) continue;
      const k = t.life / t.maxLife;
      const p = 1 - k;
      const pop = p < 0.16 ? 1 + (0.16 - p) * 3.2 : 1;
      const alpha = p > 0.65 ? (1 - p) / 0.35 : 1;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      ctx.font = `900 ${t.size}px ${FONT}`;
      const inkW = Math.max(3.6, Math.min(7.5, t.size * 0.36));
      ctx.lineJoin = 'round';
      ctx.lineWidth = inkW;
      ctx.strokeStyle = withAlpha(INK, 0.96 * alpha);
      ctx.strokeText(t.text, 0, 0);
      ctx.lineWidth = Math.max(1.2, inkW * 0.26);
      ctx.strokeStyle = withAlpha(WHITE, 0.85 * alpha);
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = withAlpha(t.color, alpha);
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
}

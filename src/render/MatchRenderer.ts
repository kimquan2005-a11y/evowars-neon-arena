import { ARENA_RADIUS, INTERP_DELAY_MS, TICK_RATE, clamp, lerp, lerpAngle } from '../shared/constants';
import {
  FIRE_AURA_RADIUS, ORBITING_BLADE_RADIUS, ORBITING_BLADE_SPEED, getTierBalance,
} from '../shared/balance';
import { ITEMS, PICKUP_KINDS } from '../shared/items';
import type { ArenaMap, ClientInput, GameEvent, HoleSnapshot, PickupKind, PickupSnapshot, PlayerSnapshot, Snapshot } from '../shared/types';
import { Camera } from '../core/Camera';
import {
  canPredictDash, createLocalPrediction, reconcileLocalPrediction, stepLocalPrediction,
  type LocalPrediction,
} from '../core/prediction';
import { ArenaRenderer } from './Arena';
import { VfxSystem } from './VfxSystem';
import { tierVisualBoost } from './chibiShared';
import { CHARACTER_RENDER_SCALE, drawPlayer, drawPlayerSilhouette, type PlayerVisual } from './drawPlayer';
import { drawPickupSprite } from './itemIcons';
import {
  BLOOD, CYAN, EMBER, GOLD, ICE, INK, MAGENTA, TOXIC, VIOLET, VOID, WHITE, withAlpha,
} from './palette';
import { TAU, cachedRadialGradient, drawGlow, setGameFont } from './RenderUtils';

interface BufferedSnapshot {
  snap: Snapshot;
  recv: number;
}

interface PlayerMeta {
  id: string;
  name: string;
  color: string;
  aura: string;
  bot: boolean;
  local: boolean;
}

const MAX_VISUALS = 8;
/** Interpolation delay expressed in simulation ticks on the host timeline. */
const INTERP_TICKS = (INTERP_DELAY_MS / 1000) * TICK_RATE;
/** Maximum forward extrapolation (in ticks) when a snapshot arrives late (~140 ms). */
const MAX_EXTRAP_TICKS = 0.14 * TICK_RATE;
const MAX_BUFFER = 6;
/** Exponential decay rate (1/s) for the local reconciliation offset. */
const CORRECTION_RATE = 14;
/** Cap on how fast the offset may be absorbed (px/s) so it never reverses motion. */
const CORRECTION_MAX_SPEED = 240;
/** Reconciliation errors beyond this snap instantly (respawn, blink, knockback). */
const CORRECTION_SNAP_DIST = 150;
/** Local rendered jump that should cut the camera instead of flying across the arena. */
const CAMERA_CUT_DIST = 320;

function findPlayer(list: PlayerSnapshot[], id: string): PlayerSnapshot | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i]!.id === id) return list[i]!;
  }
  return null;
}

/** Events caused by the local fighter play immediately (their motion is predicted). */
function eventInvolvesLocal(e: GameEvent, localId: string): boolean {
  switch (e.e) {
    case 'slash':
    case 'dash':
    case 'evolve':
    case 'death':
    case 'respawn':
    case 'blink':
    case 'phoenix':
    case 'exp':
      return e.id === localId;
    case 'hit':
      return e.by === localId || e.target === localId;
    case 'pickup':
      return e.by === localId;
    default:
      return false;
  }
}

function makeVisual(): PlayerVisual {
  return {
    x: 0, y: 0, angle: 0, weaponAngle: 0, tier: 0, color: CYAN, aura: CYAN,
    atk: 'idle', atkProg: 0, atkAngle: 0, atkDir: 1,
    dashActive: false, invuln: false, hit: false, buffs: {}, slow: 0, alive: false, moving: false,
    scale: 1, evolveT: 0, evolveDur: 0, evolvePower: 0, cheerT: 0,
  };
}

const PICKUP_SET: ReadonlySet<string> = new Set(PICKUP_KINDS);

function makeMeta(): PlayerMeta {
  return { id: '', name: '', color: CYAN, aura: CYAN, bot: false, local: false };
}

/**
 * Snapshot-driven match renderer. Reads (never mutates) snapshots, interpolates
 * remote fighters at 60 FPS with a 110 ms delay, and applies light prediction to
 * the local fighter. Owns camera, arena, VFX and canvas sizing.
 */
export class MatchRenderer {
  readonly camera = new Camera();
  readonly vfx: VfxSystem;
  private readonly arena = new ArenaRenderer();
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly mobile: boolean;
  private reducedMotion: boolean;
  private dpr = 1;
  private cssW = 1280;
  private cssH = 720;
  private buffer: BufferedSnapshot[] = [];
  private lastNow = -1;
  private cameraReady = false;
  private localId: string | null = null;
  private localInput: ClientInput | null = null;
  private inputHistory: readonly ClientInput[] = [];
  private replayPending = true;
  private readonly pred: LocalPrediction = createLocalPrediction();
  private predReady = false;
  private predTick = -1;
  private predStage: string | null = null;
  private latestLocal: PlayerSnapshot | null = null;
  private corrX = 0;
  private corrY = 0;
  private localRenderX = 0;
  private localRenderY = 0;
  private hasLocalRender = false;
  private camVelX = 0;
  private camVelY = 0;
  private renderTick = 0;
  private latestTick = 0;
  private tickClockReady = false;
  private readonly queuedEvents: Array<{ tick: number; event: GameEvent }> = [];
  private readonly shakeSink = (amount: number): void => {
    this.camera.addShake(amount * (this.reducedMotion ? 0.3 : 1));
  };
  private time = 0;
  private readonly visPool: PlayerVisual[] = [];
  private readonly metaPool: PlayerMeta[] = [];
  private visCount = 0;
  private readonly order: number[] = new Array<number>(MAX_VISUALS).fill(0);
  private vignette: HTMLCanvasElement | null = null;
  private dangerVignette: HTMLCanvasElement | null = null;
  private paused = false;
  private lastStage: string | null = null;
  /** Bản đồ của trận hiện tại (lấy từ snapshot host) — chọn texture nền tĩnh. */
  private currentMap: ArenaMap = 'neon';

  constructor(canvas: HTMLCanvasElement, opts: { mobile?: boolean; reducedMotion?: boolean } = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D không khả dụng trên trình duyệt này.');
    this.ctx = ctx;
    this.mobile = opts.mobile === true;
    this.reducedMotion = opts.reducedMotion === true;
    this.vfx = new VfxSystem(this.mobile);
    this.vfx.reducedMotion = this.reducedMotion;
    for (let i = 0; i < MAX_VISUALS; i++) {
      this.visPool.push(makeVisual());
      this.metaPool.push(makeMeta());
    }
    this.resize(window.innerWidth, window.innerHeight);
  }

  setReducedMotion(v: boolean): void {
    this.reducedMotion = v;
    this.vfx.reducedMotion = v;
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  /** Gọi khi đổi visual style (Cyber Neon ↔ Anime Pastel) để dựng lại vignette theo palette mới. */
  refreshTheme(): void {
    this.arena.invalidateCache();
    if (this.cssW < 2 || this.cssH < 2) return;
    this.buildVignette();
  }

  resize(cssW: number, cssH: number): void {
    this.cssW = Math.max(1, Math.floor(cssW));
    this.cssH = Math.max(1, Math.floor(cssH));
    this.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.canvas.width = Math.max(1, Math.floor(this.cssW * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.cssH * this.dpr));
    this.camera.setViewport(this.cssW, this.cssH);
    this.buildVignette();
  }

  private buildVignette(): void {
    const c = document.createElement('canvas');
    const s = 1;
    c.width = Math.max(2, Math.floor(this.cssW * s));
    c.height = Math.max(2, Math.floor(this.cssH * s));
    const g = c.getContext('2d');
    if (!g) {
      this.vignette = null;
      return;
    }
    const grad = g.createRadialGradient(
      c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.32,
      c.width / 2, c.height / 2, Math.hypot(c.width, c.height) * 0.56,
    );
    grad.addColorStop(0, withAlpha(VOID, 0));
    grad.addColorStop(0.62, withAlpha(VOID, 0.16));
    grad.addColorStop(1, withAlpha(VOID, 0.72));
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    this.vignette = c;
    // Cached crimson vignette for sudden-death danger (avoids per-frame gradient).
    const d = document.createElement('canvas');
    d.width = c.width;
    d.height = c.height;
    const dg = d.getContext('2d');
    if (dg) {
      const dgrad = dg.createRadialGradient(
        d.width / 2, d.height / 2, Math.min(d.width, d.height) * 0.32,
        d.width / 2, d.height / 2, Math.hypot(d.width, d.height) * 0.56,
      );
      dgrad.addColorStop(0, withAlpha(BLOOD, 0));
      dgrad.addColorStop(1, withAlpha(BLOOD, 0.62));
      dg.fillStyle = dgrad;
      dg.fillRect(0, 0, d.width, d.height);
      this.dangerVignette = d;
    } else {
      this.dangerVignette = null;
    }
  }

  /** Clear buffers for a new match. */
  reset(): void {
    this.buffer = [];
    this.queuedEvents.length = 0;
    this.vfx.reset();
    this.cameraReady = false;
    this.lastStage = null;
    this.currentMap = 'neon';
    this.lastNow = -1;
    this.localId = null;
    this.localInput = null;
    this.inputHistory = [];
    this.predReady = false;
    this.predTick = -1;
    this.predStage = null;
    this.latestLocal = null;
    this.pred.x = 0;
    this.pred.y = 0;
    this.pred.dashLeft = 0;
    this.pred.lastDashSeq = 0;
    this.corrX = 0;
    this.corrY = 0;
    this.localRenderX = 0;
    this.localRenderY = 0;
    this.hasLocalRender = false;
    this.camVelX = 0;
    this.camVelY = 0;
    this.renderTick = 0;
    this.latestTick = 0;
    this.tickClockReady = false;
  }

  setLocalInput(
    localId: string | null,
    input: ClientInput | null,
    history: readonly ClientInput[] = [],
    replayPending = true,
  ): void {
    this.localId = localId;
    this.localInput = input;
    this.inputHistory = history;
    this.replayPending = replayPending;
  }

  /**
   * Feed a freshly received snapshot. Events caused by the local fighter spawn
   * VFX immediately (their motion is predicted); events from remote fighters are
   * queued and fired when the interpolation clock reaches their tick so visuals
   * line up with the interpolated bodies.
   */
  pushSnapshot(snap: Snapshot, recvTimeSec: number): void {
    this.currentMap = snap.map === 'endless' ? 'endless' : 'neon';
    const prev = this.buffer.length > 0 ? this.buffer[this.buffer.length - 1]!.snap : null;
    if (prev && (snap.elapsed + 1 < prev.elapsed || (snap.tick < prev.tick && snap.elapsed <= prev.elapsed + 0.2))) {
      // New match started (elapsed/tick went backwards) — drop stale frames.
      this.buffer = [];
      this.queuedEvents.length = 0;
      this.vfx.reset();
      this.lastStage = null;
      this.tickClockReady = false;
      this.predReady = false;
      this.predTick = -1;
      this.predStage = null;
      this.latestLocal = null;
      this.corrX = 0;
      this.corrY = 0;
      this.hasLocalRender = false;
      this.camVelX = 0;
      this.camVelY = 0;
      this.cameraReady = false;
    }
    if (this.lastStage !== snap.stage) {
      if (snap.stage === 'countdown') {
        this.cameraReady = false;
      }
      this.lastStage = snap.stage;
    }
    this.buffer.push({ snap, recv: recvTimeSec });
    if (this.buffer.length > MAX_BUFFER) this.buffer.shift();
    if (!this.tickClockReady) {
      this.tickClockReady = true;
      this.renderTick = snap.tick - INTERP_TICKS;
      this.latestTick = snap.tick;
    } else if (snap.tick > this.latestTick) {
      this.latestTick = snap.tick;
    }

    const localId = this.localId;
    for (let i = 0; i < snap.events.length; i++) {
      const e: GameEvent = snap.events[i]!;
      if (localId && eventInvolvesLocal(e, localId)) this.dispatchEvent(e);
      else this.queuedEvents.push({ tick: snap.tick, event: e });
    }

    if (localId) {
      const me = findPlayer(snap.players, localId);
      if (me && snap.tick >= this.predTick) {
        this.reconcileLocal(me, snap.stage, snap.tick);
      }
    }
  }

  /** Current latest snapshot (for HUD/input helpers). */
  get latestSnapshot(): Snapshot | null {
    return this.buffer.length > 0 ? this.buffer[this.buffer.length - 1]!.snap : null;
  }

  /** Diagnostics: rendered position of the local fighter (prediction included). */
  get localVisualPosition(): { x: number; y: number } | null {
    for (let i = 0; i < this.visCount; i++) {
      if (this.metaPool[i]!.local) {
        const v = this.visPool[i]!;
        return { x: v.x, y: v.y };
      }
    }
    return null;
  }

  // ── Events, prediction & reconciliation ─────────────────────────────────────
  private dispatchEvent(e: GameEvent): void {
    this.vfx.handleEvent(e, this.shakeSink);
    if (e.e === 'evolve') {
      const merged = e.merged ?? 1;
      this.camera.punchZoom(0.085 + Math.min(3, merged) * 0.022);
      this.cheerVisual(e.id, 0.85);
    } else if (e.e === 'pickup') {
      this.cheerVisual(e.by, 0.45);
    } else if (e.e === 'exp' && e.kind === 'levelup') {
      this.cheerVisual(e.id, 0.85);
    }
  }

  /** Trigger the happy "cheer" reaction on a rendered fighter (local cosmetic only). */
  private cheerVisual(id: string, t: number): void {
    for (let i = 0; i < this.visCount; i++) {
      if (this.metaPool[i]!.id !== id) continue;
      const v = this.visPool[i]!;
      if (t > v.cheerT!) v.cheerT = t;
      return;
    }
  }

  private flushQueuedEvents(): void {
    const q = this.queuedEvents;
    while (q.length > 0 && q[0]!.tick <= this.renderTick) {
      const item = q.shift()!;
      this.dispatchEvent(item.event);
    }
  }

  /**
   * Anchor the local prediction to an authoritative snapshot, replaying pending
   * inputs. The visible position stays continuous by carrying the residual error
   * in `corrX/corrY`, which decays smoothly over the next frames.
   */
  private reconcileLocal(me: PlayerSnapshot, stage: Snapshot['stage'], tick: number): void {
    const active = me.alive && !me.eliminated && (stage === 'playing' || stage === 'sudden-death');
    const hadPred = this.predReady;
    const oldRenderedX = this.pred.x + this.corrX;
    const oldRenderedY = this.pred.y + this.corrY;

    if (!active) {
      this.pred.x = me.x;
      this.pred.y = me.y;
      this.pred.dashLeft = 0;
      this.pred.lastDashSeq = 0;
      this.corrX = 0;
      this.corrY = 0;
    } else {
      reconcileLocalPrediction(this.pred, me, this.inputHistory, this.replayPending);
      if (hadPred) {
        const dx = oldRenderedX - this.pred.x;
        const dy = oldRenderedY - this.pred.y;
        if (Math.hypot(dx, dy) > CORRECTION_SNAP_DIST) {
          this.corrX = 0;
          this.corrY = 0;
        } else {
          this.corrX = dx;
          this.corrY = dy;
        }
      } else {
        this.corrX = 0;
        this.corrY = 0;
      }
    }
    this.predReady = true;
    this.predTick = tick;
    this.predStage = stage;
    this.latestLocal = me;
  }

  /** Per-frame local prediction advance + reconciliation offset decay. */
  private syncLocal(dt: number): void {
    const n = this.buffer.length;
    if (n === 0) return;
    const latest = this.buffer[n - 1]!.snap;
    const localId = this.localId;
    if (!localId) return;
    const me = findPlayer(latest.players, localId);
    if (!me) return;
    if (!this.predReady || this.predStage !== latest.stage) {
      this.reconcileLocal(me, latest.stage, latest.tick);
    }
    this.latestLocal = me;

    const active = me.alive && !me.eliminated && (latest.stage === 'playing' || latest.stage === 'sudden-death');
    const inp = this.localInput;
    if (active && inp && dt > 0) {
      // Sub-step long frames so dash duration and movement stay accurate at low FPS.
      let left = dt;
      let guard = 0;
      while (left > 1e-5 && guard++ < 5) {
        const step = Math.min(left, 1 / 30);
        stepLocalPrediction(this.pred, inp, me, step, canPredictDash(me));
        left -= step;
      }
    } else if (!active && inp) {
      // Keep the dash counter in sync while dead/countdown so a stale dashSeq
      // never fires a phantom dash when play resumes.
      this.pred.lastDashSeq = Math.max(this.pred.lastDashSeq, inp.dashSeq);
      this.pred.dashLeft = 0;
    }
    if (dt > 0 && (this.corrX !== 0 || this.corrY !== 0)) {
      const decay = Math.exp(-CORRECTION_RATE * dt);
      let nx = this.corrX * decay;
      let ny = this.corrY * decay;
      const stepX = nx - this.corrX;
      const stepY = ny - this.corrY;
      const stepLen = Math.hypot(stepX, stepY);
      const maxStep = CORRECTION_MAX_SPEED * dt;
      if (stepLen > maxStep && stepLen > 0) {
        const k = maxStep / stepLen;
        nx = this.corrX + stepX * k;
        ny = this.corrY + stepY * k;
      }
      this.corrX = nx;
      this.corrY = ny;
      if (Math.abs(this.corrX) < 0.02) this.corrX = 0;
      if (Math.abs(this.corrY) < 0.02) this.corrY = 0;
    }
  }

  // ── Interpolation (host tick timeline, immune to packet-arrival jitter) ─────
  private samplePair(): { a: BufferedSnapshot; b: BufferedSnapshot; alpha: number } | null {
    const n = this.buffer.length;
    if (n === 0) return null;
    if (n === 1) return { a: this.buffer[0]!, b: this.buffer[0]!, alpha: 0 };
    const rt = this.renderTick;
    const first = this.buffer[0]!;
    if (rt <= first.snap.tick) return { a: first, b: first, alpha: 0 };
    for (let i = 0; i < n - 1; i++) {
      const a = this.buffer[i]!;
      const b = this.buffer[i + 1]!;
      const ta = a.snap.tick;
      const tb = b.snap.tick;
      if (tb <= ta) continue;
      if (rt <= tb) {
        return { a, b, alpha: clamp((rt - ta) / (tb - ta), 0, 1) };
      }
    }
    // Late snapshot: extrapolate briefly from the newest pair instead of freezing.
    const a = this.buffer[n - 2]!;
    const b = this.buffer[n - 1]!;
    const span = Math.max(1, b.snap.tick - a.snap.tick);
    const extra = clamp(rt - b.snap.tick, 0, MAX_EXTRAP_TICKS);
    return { a, b, alpha: 1 + extra / span };
  }

  private buildVisuals(pair: { a: BufferedSnapshot; b: BufferedSnapshot; alpha: number }): void {
    const prev = pair.a.snap;
    const next = pair.b.snap;
    const alpha = pair.alpha;
    const list = next.players;
    const count = Math.min(MAX_VISUALS, list.length);
    const localId = this.localId;
    const latestLocal = this.latestLocal;
    for (let i = 0; i < count; i++) {
      const b = list[i]!;
      let a: PlayerSnapshot | undefined = prev.players[i];
      if (!a || a.id !== b.id) {
        a = prev.players.find((q) => q.id === b.id);
      }
      const v = this.visPool[i]!;
      const m = this.metaPool[i]!;
      const isLocal = localId !== null && b.id === localId;
      // Local state (attack/dash/buffs) comes from the newest snapshot; remote
      // state comes from the interpolation pair.
      const src = isLocal && latestLocal && latestLocal.id === b.id ? latestLocal : b;
      m.id = src.id;
      m.name = src.name;
      m.color = src.color;
      m.aura = src.aura;
      m.bot = src.bot;
      m.local = isLocal;
      v.tier = src.tier;
      v.color = src.color;
      v.aura = src.aura;
      v.alive = src.alive;
      v.eliminated = src.eliminated;
      v.buffs = src.buffs ?? {};
      v.slow = src.slow ?? 0;
      v.atk = src.atk;
      v.atkProg = src.atkProg;
      v.atkAngle = src.atkAngle;
      v.atkDir = src.atkDir;
      v.invuln = src.invuln;
      v.hit = src.hit;
      v.dashActive = src.dashActive;
      v.scale = src.scale ?? getTierBalance(src.tier).scale;
      v.evolveT = src.evolveT ?? 0;
      v.evolvePower = src.evolvePower ?? 0;

      if (isLocal) {
        // Local fighter: rendered from the client-side prediction (instant input,
        // smoothly blended toward host truth).
        if (this.predReady) {
          v.x = this.pred.x + this.corrX;
          v.y = this.pred.y + this.corrY;
        } else {
          v.x = src.x;
          v.y = src.y;
        }
        // Thân xoay theo hướng di chuyển khi đang chạy, đứng yên thì theo aim.
        // Vũ khí xoay theo aim (weaponAngle) tách khỏi thân → vừa chạy vừa chém vẫn mượt.
        const inp = this.localInput;
        if (this.pred.dashLeft > 0) {
          v.dashActive = true;
          v.angle = Math.atan2(this.pred.dashDirY, this.pred.dashDirX);
          v.weaponAngle = inp ? inp.aim : (src.weaponAngle ?? v.angle);
        } else if (inp && src.alive) {
          const mx = inp.moveX;
          const my = inp.moveY;
          v.angle = mx * mx + my * my > 0.0004 ? Math.atan2(my, mx) : inp.aim;
          v.weaponAngle = inp.aim;
        } else {
          v.angle = src.angle;
          v.weaponAngle = src.weaponAngle ?? src.angle;
        }
      } else if (!a || !a.alive || !b.alive || Math.hypot(b.x - a.x, b.y - a.y) > 420) {
        v.x = b.x;
        v.y = b.y;
        v.angle = b.angle;
        v.weaponAngle = b.weaponAngle ?? b.angle;
      } else {
        v.x = lerp(a.x, b.x, alpha);
        v.y = lerp(a.y, b.y, alpha);
        v.angle = lerpAngle(a.angle, b.angle, alpha);
        v.weaponAngle = lerpAngle(a.weaponAngle ?? a.angle, b.weaponAngle ?? b.angle, alpha);
        v.atkProg = a.atk === b.atk ? clamp(lerp(a.atkProg, b.atkProg, alpha), 0, 1) : b.atkProg;
      }
      // Was this fighter actually moving? Drives leg swing + pupil look.
      const stepX = b.x - (a ? a.x : b.x);
      const stepY = b.y - (a ? a.y : b.y);
      const localMoving = isLocal && this.localInput !== null
        && (this.localInput.moveX * this.localInput.moveX + this.localInput.moveY * this.localInput.moveY > 0.0004);
      v.moving = v.dashActive || localMoving || stepX * stepX + stepY * stepY > 9;
    }
    this.visCount = count;
  }

  /** Main render call (once per animation frame). */
  render(nowSec: number): void {
    const ctx = this.ctx;
    const w = this.cssW;
    const h = this.cssH;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Kẹp dt ≤ 33ms; nếu tab vừa hiện lại (gap lớn) thì chạy bù 1 bước nhỏ thay vì nhảy vọt.
    let dt = this.lastNow >= 0 ? nowSec - this.lastNow : 1 / 60;
    this.lastNow = nowSec;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 1 / 60;
    else if (dt > 0.033) dt = 0.033;
    if (this.paused) dt = 0;
    this.time += dt;
    const time = this.time;

    // Advance the host-timeline interpolation clock; gently speed up/slow down
    // to absorb snapshot arrival jitter without visible speed changes.
    if (this.tickClockReady && dt > 0) {
      const target = this.latestTick - INTERP_TICKS;
      const drift = target - this.renderTick;
      if (drift > 8 || drift < -8) {
        this.renderTick = target;
      } else {
        const speed = TICK_RATE * clamp(1 + drift * 0.045, 0.86, 1.14);
        this.renderTick += dt * speed;
      }
    }

    // Local prediction advances every animation frame (even before a pair exists).
    this.syncLocal(dt);
    this.flushQueuedEvents();

    // Backdrop (screen space).
    this.arena.drawBackdrop(ctx, w, h, time, this.currentMap);

    const pair = this.samplePair();
    if (pair) {
      this.buildVisuals(pair);
      if (dt > 0) {
        for (let i = 0; i < this.visCount; i++) {
          const v = this.visPool[i]!;
          if ((v.cheerT ?? 0) > 0) v.cheerT = Math.max(0, (v.cheerT ?? 0) - dt);
        }
      }
      const next = pair.b.snap;
      // Camera target: predicted local fighter (even while dead).
      let tx = this.camera.x;
      let ty = this.camera.y;
      let tier = 0;
      let found = false;
      for (let i = 0; i < this.visCount; i++) {
        const m = this.metaPool[i]!;
        if (m.local) {
          const v = this.visPool[i]!;
          tx = v.x;
          ty = v.y;
          tier = v.tier;
          found = true;
          break;
        }
      }
      if (!found) {
        tx = this.camera.x;
        ty = this.camera.y;
      }
      let snapped = false;
      if (found) {
        if (this.hasLocalRender && dt > 0) {
          const jump = Math.hypot(tx - this.localRenderX, ty - this.localRenderY);
          if (jump > CAMERA_CUT_DIST) {
            // Respawn / blink: cut the camera instead of flying across the arena.
            this.camVelX = 0;
            this.camVelY = 0;
            this.camera.snapTo(tx, ty, tier);
            this.cameraReady = true;
            snapped = true;
          } else {
            const k = 1 - Math.exp(-9 * dt);
            this.camVelX += ((tx - this.localRenderX) / dt - this.camVelX) * k;
            this.camVelY += ((ty - this.localRenderY) / dt - this.camVelY) * k;
          }
        }
        this.localRenderX = tx;
        this.localRenderY = ty;
        this.hasLocalRender = true;
      }
      if (!this.cameraReady) {
        this.cameraReady = true;
        this.camVelX = 0;
        this.camVelY = 0;
        this.camera.snapTo(found ? tx : 0, found ? ty : 0, tier);
      } else if (!snapped) {
        // Velocity look-ahead + a subtle aim nudge (both smoothed inside Camera).
        let lookX = clamp(this.camVelX * 0.075, -56, 56);
        let lookY = clamp(this.camVelY * 0.075, -56, 56);
        const inp = this.localInput;
        if (inp) {
          lookX += Math.cos(inp.aim) * 10;
          lookY += Math.sin(inp.aim) * 10;
        }
        this.camera.follow(tx, ty, tier, dt, lookX, lookY);
      }

      if (dt > 0) this.vfx.update(dt);

      ctx.save();
      this.camera.applyTransform(ctx);
      const bounds = this.camera.getViewBounds(120);
      const isSudden = next.stage === 'sudden-death';
      this.arena.drawFloor(ctx, time, this.camera, next.safeRadius, isSudden, next.map ?? this.currentMap);
      this.drawHoles(ctx, next.holes ?? [], time, bounds);
      this.drawPickups(ctx, next.pickups, bounds, time);
      this.vfx.drawUnder(ctx, bounds);
      this.arena.drawPylons(ctx, time);
      this.drawPlayers(ctx, bounds, time, next.elapsed);
      this.vfx.drawOver(ctx, time, bounds);
      ctx.restore();

      // Screen-space overlays.
      if (this.vignette) ctx.drawImage(this.vignette, 0, 0, w, h);
      this.arena.drawScreenEmbers(ctx, w, h, time, this.reducedMotion ? 6 : this.mobile ? 16 : 40);

      if (isSudden) {
        for (let i = 0; i < this.visCount; i++) {
          const m = this.metaPool[i]!;
          if (!m.local) continue;
          const v = this.visPool[i]!;
          if (!v.alive) break;
          if (Math.hypot(v.x, v.y) > next.safeRadius) {
            const pulse = 0.5 + 0.5 * Math.sin(time * 8);
            ctx.save();
            if (this.dangerVignette) ctx.drawImage(this.dangerVignette, 0, 0, w, h);
            ctx.fillStyle = `rgba(255,59,92,${0.08 + pulse * 0.14})`;
            ctx.fillRect(0, 0, w, h);
            setGameFont(ctx, Math.min(26, Math.max(15, w * 0.022)), 800);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = withAlpha(WHITE, 0.9);
            ctx.strokeStyle = 'rgba(60,5,20,0.9)';
            ctx.lineWidth = 5;
            const msg = 'NGOÀI VÙNG AN TOÀN — ĐANG MẤT MÁU!';
            ctx.strokeText(msg, w / 2, 112);
            ctx.fillText(msg, w / 2, 112);
            ctx.restore();
            break;
          }
        }
      }
      return;
    }

    // No snapshot yet: calm arena view.
    ctx.save();
    this.camera.applyTransform(ctx);
    this.arena.drawFloor(ctx, time, this.camera, ARENA_RADIUS, false, this.currentMap);
    this.arena.drawPylons(ctx, time);
    ctx.restore();
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, w, h);
  }

  // ── World-space sub-renderers ───────────────────────────────────────────────
  private drawPlayers(ctx: CanvasRenderingContext2D, bounds: { left: number; right: number; top: number; bottom: number }, time: number, elapsed: number): void {
    const count = this.visCount;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const v = this.visPool[i]!;
      if (!v.alive) continue;
      if (v.x < bounds.left - 160 || v.x > bounds.right + 160 || v.y < bounds.top - 160 || v.y > bounds.bottom + 160) continue;
      this.order[n++] = i;
    }
    // Insertion sort by world y so lower fighters overlap higher ones.
    for (let i = 1; i < n; i++) {
      const key = this.order[i]!;
      const ky = this.visPool[key]!.y;
      let j = i - 1;
      while (j >= 0 && this.visPool[this.order[j]!]!.y > ky) {
        this.order[j + 1] = this.order[j]!;
        j--;
      }
      this.order[j + 1] = key;
    }
    for (let i = 0; i < n; i++) {
      const idx = this.order[i]!;
      const v = this.visPool[idx]!;
      const m = this.metaPool[idx]!;
      // Shadow clone phantom behind the owner.
      if ((v.buffs.shadowClone ?? 0) > 0) {
        const ca = elapsed * 2.4 + v.tier * 0.7;
        const orbit = getTierBalance(v.tier).radius * 0.9 + 26;
        const cx = v.x + Math.cos(ca) * orbit;
        const cy = v.y + Math.sin(ca) * orbit;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, cx, cy, 40, ITEMS.shadowClone.color, 0.55);
        drawPlayerSilhouette(ctx, cx, cy, v.angle, v.tier, ITEMS.shadowClone.color, 0.62);
        ctx.restore();
      }
      drawPlayer(ctx, v, time, { local: m.local });
      this.drawBuffAuras(ctx, v, time);
    }
    // Nameplates + HP bars above everyone.
    const invZoom = 1 / this.camera.zoom;
    for (let i = 0; i < n; i++) {
      const idx = this.order[i]!;
      const v = this.visPool[idx]!;
      const m = this.metaPool[idx]!;
      this.drawNameplate(ctx, v, m, invZoom);
    }
  }

  /** World-space buff visuals: hellfire ring, orbiting blades, giant blade aura. */
  private drawBuffAuras(ctx: CanvasRenderingContext2D, v: PlayerVisual, time: number): void {
    const b = v.buffs;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if ((b.fireAura ?? 0) > 0) {
      const r = FIRE_AURA_RADIUS + v.tier * 3;
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);
      ctx.strokeStyle = withAlpha(EMBER, 0.5 + pulse * 0.25);
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(v.x, v.y, r * 0.96 + pulse * 5, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = withAlpha(GOLD, 0.75);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(v.x, v.y, r * 0.9, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const a = time * 1.8 + (i * TAU) / 7;
        const fx = v.x + Math.cos(a) * r * 0.94;
        const fy = v.y + Math.sin(a) * r * 0.94;
        drawGlow(ctx, fx, fy - 6 - pulse * 6, 20 + pulse * 8, i % 2 ? EMBER : GOLD, 0.7);
      }
    }
    if ((b.orbitingBlades ?? 0) > 0) {
      const count = 2 + (v.tier >= 4 ? 1 : 0);
      const orbitR = getTierBalance(v.tier).radius + ORBITING_BLADE_RADIUS;
      const base = time * ORBITING_BLADE_SPEED;
      for (let i = 0; i < count; i++) {
        const a = base + (i * TAU) / count;
        const bx = v.x + Math.cos(a) * orbitR;
        const by = v.y + Math.sin(a) * orbitR;
        drawGlow(ctx, bx, by, 26, CYAN, 0.7);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI / 2 + Math.sin(time * 10 + i) * 0.25);
        ctx.fillStyle = i % 2 ? ICE : VIOLET;
        ctx.beginPath();
        ctx.moveTo(0, -22);
        ctx.lineTo(6, -4);
        ctx.lineTo(3, 10);
        ctx.lineTo(-3, 10);
        ctx.lineTo(-6, -4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = WHITE;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }
    if ((b.stealth ?? 0) > 0) {
      drawGlow(ctx, v.x, v.y, 70, VIOLET, 0.22);
    }
    ctx.restore();
  }

  private drawHoles(ctx: CanvasRenderingContext2D, holes: HoleSnapshot[], time: number, bounds: { left: number; right: number; top: number; bottom: number }): void {
    if (holes.length === 0) return;
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i]!;
      if (h.x < bounds.left - h.r || h.x > bounds.right + h.r || h.y < bounds.top - h.r || h.y > bounds.bottom + h.r) continue;
      const fade = clamp(h.left / 0.6, 0, 1);
      const r = h.r;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Accretion swirl rings.
      for (let k = 0; k < 3; k++) {
        const rr = r * (0.35 + k * 0.28);
        ctx.strokeStyle = withAlpha(k === 0 ? VIOLET : k === 1 ? MAGENTA : CYAN, (0.55 - k * 0.12) * fade);
        ctx.lineWidth = 4 - k;
        ctx.beginPath();
        ctx.arc(h.x, h.y, rr, time * (2.4 - k * 0.5) + k, time * (2.4 - k * 0.5) + k + Math.PI * 1.25);
        ctx.stroke();
      }
      drawGlow(ctx, h.x, h.y, r * 0.8, VIOLET, 0.3 * fade);
      ctx.restore();
      // Dark core (dịch gốc toạ độ về tâm hố để cache gradient theo bán kính).
      ctx.save();
      ctx.translate(h.x, h.y);
      const g = cachedRadialGradient(ctx, 'hole-core', 0, 0, 4, 0, 0, r * 0.42, [
        [0, 'rgba(5,4,13,0.98)'],
        [0.7, 'rgba(20,10,50,0.85)'],
        [1, 'rgba(40,20,90,0)'],
      ]);
      ctx.fillStyle = g;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawNameplate(ctx: CanvasRenderingContext2D, v: PlayerVisual, m: PlayerMeta, invZoom: number): void {
    const bal = getTierBalance(v.tier);
    // HP fraction from the latest snapshot's matching player.
    const latest = this.buffer[this.buffer.length - 1]!.snap;
    let hp = 1;
    let maxHp = bal.maxHp;
    for (let i = 0; i < latest.players.length; i++) {
      const q = latest.players[i]!;
      if (q.id === m.id) {
        hp = q.hp;
        maxHp = Math.max(1, q.maxHp);
        break;
      }
    }
    const frac = clamp(hp / maxHp, 0, 1);
    // Rendered anime height grows with both scale and tierVisualBoost; keep nameplate cleanly above headgear/halos.
    const y = v.y - (bal.radius * CHARACTER_RENDER_SCALE * tierVisualBoost(v.tier) * 1.66 + 18 * invZoom);
    const barW = 62 * invZoom;
    const barH = 9 * invZoom;
    const ink = Math.max(2, 2.6 * invZoom);
    ctx.save();
    // Ink-framed arcade HP bar: black backing, vivid fill, inner gloss line.
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(v.x - barW / 2 - ink * 1.4, y - ink * 1.4, barW + ink * 2.8, barH + ink * 2.8, 3.5 * invZoom);
    ctx.fill();
    ctx.fillStyle = withAlpha(VOID, 0.86);
    ctx.fillRect(v.x - barW / 2, y, barW, barH);
    const hpColor = frac > 0.55 ? TOXIC : frac > 0.28 ? EMBER : BLOOD;
    if (frac > 0) {
      ctx.fillStyle = m.local ? m.color : hpColor;
      ctx.beginPath();
      ctx.roundRect(v.x - barW / 2, y, Math.max(barH, barW * frac), barH, 2 * invZoom);
      ctx.fill();
      ctx.fillStyle = withAlpha(WHITE, 0.62);
      ctx.fillRect(v.x - barW / 2 + 2 * invZoom, y + 1.4 * invZoom, Math.max(0, barW * frac - 4 * invZoom), Math.max(1.4, barH * 0.3));
    }
    ctx.strokeStyle = withAlpha(m.aura, 0.55);
    ctx.lineWidth = 1.2 * invZoom;
    ctx.beginPath();
    ctx.roundRect(v.x - barW / 2 - ink * 1.4, y - ink * 1.4, barW + ink * 2.8, barH + ink * 2.8, 3.5 * invZoom);
    ctx.stroke();
    // Name with thick ink outline.
    const fontSize = (m.local ? 15 : 13.5) * invZoom;
    setGameFont(ctx, fontSize, 900);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6 * invZoom;
    ctx.strokeStyle = withAlpha(INK, 0.96);
    ctx.strokeText(m.name, v.x, y - 7 * invZoom);
    ctx.fillStyle = m.local ? WHITE : withAlpha(WHITE, 0.92);
    ctx.fillText(m.name, v.x, y - 7 * invZoom);
    // Local marker chevron (inked arrow pointing at the player).
    if (m.local) {
      const cy = y - 26 * invZoom;
      ctx.beginPath();
      ctx.moveTo(v.x, cy + 8 * invZoom);
      ctx.lineTo(v.x - 8 * invZoom, cy - 6 * invZoom);
      ctx.lineTo(v.x + 8 * invZoom, cy - 6 * invZoom);
      ctx.closePath();
      ctx.fillStyle = m.aura;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3 * invZoom;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPickups(ctx: CanvasRenderingContext2D, pickups: PickupSnapshot[], bounds: { left: number; right: number; top: number; bottom: number }, time: number): void {
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i]!;
      if (p.x < bounds.left - 60 || p.x > bounds.right + 60 || p.y < bounds.top - 60 || p.y > bounds.bottom + 60) continue;
      if (!PICKUP_SET.has(p.k)) continue;
      drawPickupSprite(ctx, p.k as PickupKind, p.x, p.y, time, p.id, p.v);
    }
  }
}

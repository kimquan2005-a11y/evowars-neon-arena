import {
  ARENA_RADIUS,
  PYLONS,
  clamp,
  dist2,
  lerp,
  lerpAngle,
  normAngle,
  round1,
  round2,
  round3,
} from '../shared/constants';
import {
  BLACK_HOLE_DURATION,
  BLACK_HOLE_PULL,
  BLACK_HOLE_RADIUS,
  BLINK_DISTANCE,
  BLINK_INVULN,
  BODY_RADIUS_FACTOR,
  BOT_TUNING,
  CHAIN_LIGHTNING_DMG_MULT,
  CHAIN_LIGHTNING_RANGE,
  CHAIN_LIGHTNING_TARGETS,
  CHRONO_RADIUS,
  CHRONO_SLOW_TIME,
  COMBO_WINDOW,
  COUNTDOWN_SEC,
  DEATH_XP_RETENTION,
  ENDLESS,
  EXP_CONFIG,
  FIRE_AURA_DMG_MULT,
  FIRE_AURA_RADIUS,
  FIRE_AURA_TICK,
  FROST_RADIUS,
  FROST_SLOW_TIME,
  FURY_ATTACK_SPEED_MULT,
  FURY_MULT,
  GIANT_BLADE_ARC_MULT,
  GIANT_BLADE_RANGE_MULT,
  HASTE_MULT,
  HEAL_ORB_FRACTION,
  ITEM_AMBIENT_TARGET,
  ITEM_INITIAL_SPAWN,
  ITEM_SPAWN_INTERVAL,
  KILL_ORB_MAX,
  KILL_ORB_RATIO,
  KILL_TARGET,
  KNOCKBACK_DECAY,
  KNOCKBACK_DISTANCE,
  LIFESTEAL_FRACTION,
  MAGNET_PULL_SPEED,
  MAGNET_RADIUS,
  MAX_PICKUPS,
  NOVA_DMG_MULT,
  NOVA_KNOCKBACK,
  NOVA_RADIUS,
  ORBITING_BLADE_CD,
  ORBITING_BLADE_DMG_MULT,
  ORBITING_BLADE_RADIUS,
  ORBITING_BLADE_SPEED,
  ORB_AMBIENT_SPAWN_INTERVAL,
  ORB_AMBIENT_TARGET,
  ORB_MAGNET_RADIUS,
  ORB_PICKUP_RADIUS,
  ORB_SUDDEN_SPAWN_INTERVAL,
  ORB_SUDDEN_TARGET,
  ORB_XP_MAX,
  ORB_XP_MIN,
  PHOENIX_INVULN,
  PHOENIX_REVIVE_FRACTION,
  RESPAWN_DELAY,
  RESPAWN_EARLY,
  RESULTS_DURATION,
  SHADOW_CLONE_CD,
  SHADOW_CLONE_DMG_MULT,
  SHADOW_CLONE_RANGE_MULT,
  SLASH_COMBO3_RANGE_MULT,
  SLASH_COMBO_WINDOW,
  SLOW_MULT,
  SPAWN_INVULN,
  SPRINT_SPEED_MULT,
  SUDDEN_DEATH_DPS,
  SUDDEN_DEATH_DURATION,
  SUDDEN_DEATH_FINAL_RADIUS,
  SUDDEN_DEATH_SHRINK,
  SUDDEN_DEATH_XP_MULT,
  XP_BIG_VALUE,
  computeScore,
  getTierBalance,
  maxExpForTier,
  tierFromXp,
  xpForKill,
  type BotTuning,
  type TierBalance,
} from '../shared/balance';
import { getEvolution } from '../shared/evolution';
import { BUFF_KINDS, ITEM_DEFS, ITEM_INDEX, ITEMS, PICKUP_KINDS, type ItemDef } from '../shared/items';
import { mulberry32, randInt, type Rng } from '../shared/rng';
import type {
  ArenaMap,
  AttackPhase,
  BuffKind,
  ClientInput,
  GameEvent,
  GameMode,
  MatchResult,
  MatchStage,
  PickupKind,
  PickupSnapshot,
  PlayerSnapshot,
  RoomSettings,
  Snapshot,
} from '../shared/types';
import { clampInsideArena, inAttackArc, pylonClearance, resolvePylonCollision } from './collision';
import { createBotBrain, resetBotBrain, updateBotInput } from './Bot';
import {
  applyExpGain, applyXpToPlayer, cancelAttack, clearCombatEffects, createSimPlayer, resetForRespawn, spendExp,
} from './Player';
import { buildResults } from './Match';
import { sanitizeInput } from './InputState';
import type { BotWorld, PlayerSeed, SimHole, SimPickup, SimPlayer } from './simTypes';

export interface SimConfig {
  settings: RoomSettings;
  participants: PlayerSeed[];
  seed?: number;
}

const TAU = Math.PI * 2;
/** Seconds of "dead" state before the optional early-respawn button unlocks. */
export const AUTO_RESPAWN_AT = RESPAWN_DELAY;
export { RESPAWN_EARLY, RESULTS_DURATION };

/**
 * Pure deterministic match simulation (no DOM). Runs on the host and on the
 * optional Node server inside the same 30 Hz fixed step; clients and bots feed
 * the exact same InputFrame pipeline.
 */
export class GameSim implements BotWorld {
  readonly settings: RoomSettings;
  readonly mode: GameMode;
  /** Endless is always 1800s; kept mutable only for host-local debug time skip. */
  duration: number;
  readonly seed: number;
  readonly rng: Rng;
  readonly tuning: BotTuning;
  readonly players = new Map<string, SimPlayer>();
  readonly pickups = new Map<number, SimPickup>();
  readonly holes = new Map<number, SimHole>();

  tick = 0;
  stage: MatchStage = 'countdown';
  elapsed = 0;
  timeLeft: number;
  countdown = COUNTDOWN_SEC;
  safeRadius = ARENA_RADIUS;
  suddenElapsed = 0;
  suddenLeft = 0;
  results: MatchResult[] | null = null;
  /** Total time in RESULTS stage (used by RoomAuthority to auto-return to lobby). */
  endedFor = 0;

  private events: GameEvent[] = [];
  private pendingInputs = new Map<string, ClientInput>();
  private pickupSeq = 0;
  private holeSeq = 0;
  private xpSpawnTimer = 0;
  private itemSpawnTimer = 0;
  /** Test-only switch: stop ambient orb/item spawning after `debugClearPickups`. */
  private debugPickupsOff = false;
  /** Per pickup-kind respawn cooldown (seconds). */
  private readonly itemTimers: number[] = new Array<number>(PICKUP_KINDS.length).fill(0);
  /** Per pickup-kind alive count (kept in sync by spawnPickup/removePickup). */
  private readonly itemAlive: number[] = new Array<number>(PICKUP_KINDS.length).fill(0);
  private readonly aliveScratch: SimPlayer[] = [];
  private readonly removedScratch: SimPickup[] = [];
  private readonly chainScratch: SimPlayer[] = [];
  private readonly candidateScratch: PickupKind[] = [];
  /** Reused position scratch for pylon/arena clamping (no per-tick allocations). */
  private readonly posScratch = { x: 0, y: 0 };
  /** Impulse tách thân khi va chạm (0.25–0.4 theo yêu cầu mượt). */
  private static readonly BODY_SEPARATION_IMPULSE = 0.35;

  /** Endless rules are mode-derived so every layer (host/client/server) agrees. */
  get isEndless(): boolean {
    return this.mode === 'endless';
  }

  get arenaMap(): ArenaMap {
    return this.mode === 'endless' ? 'endless' : 'neon';
  }

  /** Authoritative respawn delay for the active mode. */
  get respawnDelay(): number {
    return this.mode === 'endless' ? ENDLESS.respawnDelay : RESPAWN_DELAY;
  }

  /** Seconds dead before the optional "Hồi sinh ngay" button is allowed. */
  get respawnEarly(): number {
    return this.mode === 'endless' ? ENDLESS.respawnEarly : RESPAWN_EARLY;
  }

  /** Post-respawn invulnerability window. */
  get spawnInvuln(): number {
    return this.mode === 'endless' ? ENDLESS.spawnInvuln : SPAWN_INVULN;
  }

  constructor(config: SimConfig) {
    this.settings = config.settings;
    this.mode = config.settings.mode;
    this.duration = this.mode === 'endless' ? ENDLESS.durationSec : config.settings.durationSec;
    this.seed = config.seed ?? 1;
    this.rng = mulberry32(this.seed);
    this.tuning = BOT_TUNING[config.settings.botDifficulty];
    this.timeLeft = this.duration;

    for (const seed of config.participants) {
      const p = createSimPlayer(
        seed.id, seed.name, seed.color, seed.aura, seed.bot,
        this.mode === 'survival', 0, 0,
      );
      if (p.bot) {
        p.botBrain = createBotBrain(this.rng);
        p.angle = this.rng() * TAU - Math.PI;
        p.input.aim = p.angle;
        p.weaponAngle = p.angle;
      }
      this.players.set(p.id, p);
    }
    // Place everybody at a valid, non-overlapping spawn before COUNTDOWN begins.
    for (const p of this.players.values()) {
      const pos = this.findSpawn(getTierBalance(0).radius * BODY_RADIUS_FACTOR, p.id);
      p.x = pos.x;
      p.y = pos.y;
      p.input.aim = Math.atan2(-p.y, -p.x);
      p.angle = p.input.aim;
      p.weaponAngle = p.input.aim;
    }
    this.seedInitialPickups();
  }

  // ── Inputs ──────────────────────────────────────────────────────────────────
  /** Store a sanitized human input frame (latest wins). Stale seqs are rejected. */
  setInput(id: string, raw: unknown): boolean {
    const p = this.players.get(id);
    if (!p || p.bot) return false;
    const clean = sanitizeInput(raw, p.input);
    if (clean.seq <= p.lastSeq) return false;
    p.lastSeq = clean.seq;
    this.pendingInputs.set(id, clean);
    return true;
  }

  /** Optional early respawn once the short lockout has elapsed. */
  requestRespawn(id: string): boolean {
    if (this.stage !== 'playing' && this.stage !== 'sudden-death') return false;
    const p = this.players.get(id);
    if (!p || p.alive || p.eliminated) return false;
    if (p.deadFor < this.respawnEarly) return false;
    this.respawnPlayer(p);
    return true;
  }

  removePlayer(id: string): void {
    this.players.delete(id);
    this.pendingInputs.delete(id);
  }

  // ── Events & XP ─────────────────────────────────────────────────────────────
  emit(event: GameEvent): void {
    this.events.push(event);
  }

  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Emit one merged evolve event + shockwave and start the pop animation. */
  private triggerEvolve(p: SimPlayer, oldTier: number, newTier: number): void {
    const merged = Math.max(1, newTier - oldTier);
    const evo = getEvolution(newTier);
    p.evolveT = 0.55 + merged * 0.12;
    p.evolvePower = clamp(merged / 3, 0.35, 1);
    this.emit({
      e: 'evolve', id: p.id, x: round1(p.x), y: round1(p.y), tier: newTier, name: evo.name,
      color: p.color, aura: p.aura, fromTier: oldTier, ...(merged > 1 ? { merged } : {}),
    });
    this.emit({
      e: 'shock', x: round1(p.x), y: round1(p.y), radius: 130 + newTier * 16,
      color: evo.primary, kind: 'evolve',
    });
  }

  addXp(p: SimPlayer, amount: number, allowEvolve = true): void {
    if (!allowEvolve || amount <= 0) {
      p.xp = Math.max(0, Math.round(p.xp + amount));
      return;
    }
    if (!p.alive) return;
    const res = applyXpToPlayer(p, amount);
    if (res.evolved) this.triggerEvolve(p, res.oldTier, res.newTier);
  }

  /**
   * Cộng EXP tiêu hao cho người chơi (chỉ khi còn sống). Đầy EXP → lên cấp:
   * phát hiệu ứng tiến hóa + event `exp.levelup` để HUD/audio/VFX phản hồi.
   */
  private grantExp(p: SimPlayer, amount: number): void {
    if (!p.alive || p.eliminated || amount <= 0) return;
    const res = applyExpGain(p, amount);
    if (res.levelUps <= 0) return;
    this.triggerEvolve(p, res.oldTier, res.newTier);
    const evo = getEvolution(p.tier);
    this.emit({
      e: 'exp', kind: 'levelup', id: p.id, x: round1(p.x), y: round1(p.y),
      amount: res.gained, level: p.tier + 1, color: evo.primary, aura: p.aura,
    });
  }

  /** Dev/test helper: grant spendable EXP directly (host-side only). */
  debugGrantExp(id: string, amount: number): boolean {
    const p = this.players.get(id);
    if (!p || !p.alive || p.eliminated) return false;
    this.grantExp(p, Math.max(0, Math.round(amount)));
    return true;
  }

  /** Dev/test helper: remove every bot from the live match (host-side only). */
  debugClearBots(): number {
    const ids: string[] = [];
    for (const p of this.players.values()) if (p.bot) ids.push(p.id);
    for (const id of ids) this.players.delete(id);
    return ids.length;
  }

  /**
   * Dev/test helper (host-side only): clear every pickup on the field and stop
   * ambient orb/item spawning so scripted XP checks are not perturbed by random orbs.
   * Explicit `debugSpawnPickup` pickups (and XP dropped by kills) still work.
   */
  debugClearPickups(): number {
    const n = this.pickups.size;
    this.pickups.clear();
    for (let i = 0; i < this.itemAlive.length; i++) this.itemAlive[i] = 0;
    this.debugPickupsOff = true;
    return n;
  }

  /** Dev/test helper (host-side only): force-kill a fighter without kill credit. */
  debugKill(id: string): boolean {
    if (this.stage !== 'playing' && this.stage !== 'sudden-death') return false;
    const p = this.players.get(id);
    if (!p || !p.alive || p.eliminated) return false;
    this.killPlayer(p, null);
    return true;
  }

  /**
   * Dev/test helper (host-side only): move the clock so `timeLeft` becomes `sec`.
   * Used for short endless smoke tests without waiting 30 real minutes.
   */
  debugSetTimeLeft(sec: number): boolean {
    const target = Number(sec);
    if (!Number.isFinite(target)) return false;
    if (this.stage === 'playing') {
      this.elapsed = Math.max(0, this.duration - clamp(target, 0, this.duration));
      this.timeLeft = Math.max(0, Math.min(target, this.duration));
      return true;
    }
    if (this.stage === 'sudden-death') {
      const left = clamp(target, 0, SUDDEN_DEATH_DURATION);
      this.suddenElapsed = Math.max(0, SUDDEN_DEATH_DURATION - left);
      this.suddenLeft = Math.max(0, left);
      return true;
    }
    return false;
  }

  // ── Fixed step ──────────────────────────────────────────────────────────────
  step(dt: number): void {
    this.tick++;
    if (this.stage === 'ended') {
      this.endedFor += dt;
      return;
    }
    if (this.stage === 'countdown') {
      this.countdown = Math.max(0, this.countdown - dt);
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.stage = 'playing';
        this.elapsed = 0;
        this.timeLeft = this.duration;
      }
      return;
    }

    this.elapsed += dt;
    if (this.stage === 'playing') {
      this.timeLeft = Math.max(0, this.duration - this.elapsed);
      if (this.timeLeft <= 0) {
        if (this.mode === 'endless') {
          // Hết 30 phút: khoá toàn bộ trận ngay tại đây (không sudden death, không spawn thêm).
          this.finish();
          return;
        }
        this.stage = 'sudden-death';
        this.suddenElapsed = 0;
        this.suddenLeft = SUDDEN_DEATH_DURATION;
        this.safeRadius = ARENA_RADIUS;
      }
    } else if (this.stage === 'sudden-death') {
      this.suddenElapsed += dt;
      this.suddenLeft = Math.max(0, SUDDEN_DEATH_DURATION - this.suddenElapsed);
      const k = clamp(this.suddenElapsed / SUDDEN_DEATH_SHRINK, 0, 1);
      this.safeRadius = lerp(ARENA_RADIUS, SUDDEN_DEATH_FINAL_RADIUS, k);
    }

    for (const p of this.players.values()) {
      this.tickTimers(p, dt);
      if (p.eliminated) continue;
      if (!p.alive) {
        p.deadFor += dt;
        if (p.deadFor >= this.respawnDelay) this.respawnPlayer(p);
        continue;
      }
      if (p.bot) {
        this.applyInputFrame(p, updateBotInput(p, this, dt));
      } else {
        const pending = this.pendingInputs.get(p.id);
        if (pending) {
          this.pendingInputs.delete(p.id);
          this.applyInputFrame(p, pending);
        }
      }
      this.tickDash(p);
      this.tickMovement(p, dt);
      this.tickAttack(p, dt);
    }

    // Sudden-death ring damage: anyone outside the shrinking safe zone burns.
    if (this.stage === 'sudden-death') {
      for (const p of this.players.values()) {
        if (!p.alive || p.eliminated) continue;
        if (this.isImmune(p)) continue;
        if (Math.hypot(p.x, p.y) > this.safeRadius) {
          p.lastDamagedAt = this.elapsed;
          p.hp -= SUDDEN_DEATH_DPS * dt;
          if (p.hp <= 0) this.killPlayer(p, null);
        }
      }
    }

    // Mini black holes pull enemies before collision resolution.
    this.tickHoles(dt);

    // Body collisions, pylons and the outer neon rim.
    const alive = this.aliveScratch;
    alive.length = 0;
    for (const p of this.players.values()) {
      if (p.alive && !p.eliminated) alive.push(p);
    }
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i]!;
      const ra = getTierBalance(a.tier).radius * BODY_RADIUS_FACTOR;
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j]!;
        const rb = getTierBalance(b.tier).radius * BODY_RADIUS_FACTOR;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = ra + rb;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minDist * minDist) continue;
        let d = Math.sqrt(d2);
        let nx: number;
        let ny: number;
        if (d < 1e-4) {
          nx = 1;
          ny = 0;
          d = 0.0001;
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        // Impulse tách nhẹ 0.35 mỗi bên (0.25–0.4) để va chạm mượt, không giật.
        const push = (minDist - d) * GameSim.BODY_SEPARATION_IMPULSE;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
    const pos = this.posScratch;
    for (const p of alive) {
      const r = getTierBalance(p.tier).radius * BODY_RADIUS_FACTOR;
      pos.x = p.x;
      pos.y = p.y;
      resolvePylonCollision(pos, r);
      clampInsideArena(pos, r, ARENA_RADIUS);
      resolvePylonCollision(pos, r);
      p.x = pos.x;
      p.y = pos.y;
    }

    this.tickEffects(dt);
    this.tickPickups(dt);

    if (this.stage === 'playing' || this.stage === 'sudden-death') this.checkEnd();
  }

  // ── Per-player systems ──────────────────────────────────────────────────────
  private applyInputFrame(p: SimPlayer, frame: ClientInput): void {
    p.input.seq = frame.seq;
    p.input.moveX = frame.moveX;
    p.input.moveY = frame.moveY;
    p.input.aim = frame.aim;
    p.input.attack = frame.attack;
    p.input.dashSeq = frame.dashSeq;
    p.input.sprint = frame.sprint === true;
  }

  private isImmune(p: SimPlayer): boolean {
    return p.invulnTimer > 0 || (p.buffs.shield ?? 0) > 0;
  }

  /** Effective attack numbers including Giant Blade / Rage buffs. */
  private attackStats(p: SimPlayer, bal: TierBalance): { range: number; arc: number; dmgMult: number; speedMult: number } {
    const giant = (p.buffs.giantBlade ?? 0) > 0;
    const fury = (p.buffs.fury ?? 0) > 0;
    const combo3 = p.attackCombo === 3;
    let range = giant ? bal.range * GIANT_BLADE_RANGE_MULT : bal.range;
    if (combo3) range *= SLASH_COMBO3_RANGE_MULT;
    return {
      range,
      arc: giant ? bal.arc * GIANT_BLADE_ARC_MULT : bal.arc,
      dmgMult: fury ? FURY_MULT : 1,
      speedMult: fury ? FURY_ATTACK_SPEED_MULT : 1,
    };
  }

  private tickTimers(p: SimPlayer, dt: number): void {
    if (p.comboTimer > 0) {
      p.comboTimer -= dt;
      if (p.comboTimer <= 0) {
        p.comboTimer = 0;
        p.combo = 0;
      }
    }
    if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.evolveT > 0) p.evolveT = Math.max(0, p.evolveT - dt);
    if (p.slow > 0) p.slow = Math.max(0, p.slow - dt);
    // Hết cửa sổ combo chém → xoá chuỗi + ẩn chỉ báo HUD.
    if ((p.slashStreak > 0 || p.slashCombo > 0) && this.elapsed - p.lastSlashAt > SLASH_COMBO_WINDOW) {
      p.slashStreak = 0;
      p.slashCombo = 0;
    }
    const buffs = p.buffs;
    for (const k of BUFF_KINDS) {
      const v = buffs[k];
      if (v === undefined) continue;
      const left = v - dt;
      if (left <= 0) {
        delete buffs[k];
        if (k === 'orbitingBlades') {
          p.bladeCount = 0;
          p.bladeHits.clear();
        }
      } else {
        buffs[k] = left;
      }
    }
  }

  private tickDash(p: SimPlayer): void {
    if (p.input.dashSeq > p.lastDashSeq) {
      p.lastDashSeq = p.input.dashSeq;
      this.tryDash(p);
    }
  }

  private tryDash(p: SimPlayer): void {
    if (!p.alive || p.eliminated || p.dashTimer > 0 || p.dashTime > 0) return;
    // Lướt tiêu EXP: cần tối thiểu minExpToBoost, nếu thiếu thì từ chối + báo HUD.
    if (p.exp < EXP_CONFIG.minExpToBoost) {
      this.emit({
        e: 'exp', kind: 'deny', id: p.id, x: round1(p.x), y: round1(p.y), amount: 0,
        level: p.tier + 1, color: p.color, aura: p.aura,
      });
      return;
    }
    spendExp(p, EXP_CONFIG.dashExpCost);
    this.emit({
      e: 'exp', kind: 'spend', id: p.id, x: round1(p.x), y: round1(p.y), amount: EXP_CONFIG.dashExpCost,
      level: p.tier + 1, color: p.color, aura: p.aura,
    });
    let dx = p.input.moveX;
    let dy = p.input.moveY;
    let len = Math.hypot(dx, dy);
    if (len < 0.2) {
      const a = p.input.aim;
      dx = Math.cos(a);
      dy = Math.sin(a);
      len = 1;
    }
    dx /= len;
    dy /= len;
    const bal = getTierBalance(p.tier);
    p.dashDirX = dx;
    p.dashDirY = dy;
    p.dashTime = bal.dashDuration;
    p.dashTimer = bal.dashCooldown;
    p.invulnTimer = Math.max(p.invulnTimer, bal.dashIFrames);
    cancelAttack(p);
    this.emit({
      e: 'dash', id: p.id, x: round1(p.x), y: round1(p.y),
      angle: round3(Math.atan2(dy, dx)), tier: p.tier, color: p.color, aura: p.aura,
    });
  }

  private tickMovement(p: SimPlayer, dt: number): void {
    const bal = getTierBalance(p.tier);
    if (p.dashTime > 0) {
      p.sprinting = false;
      p.moving = true;
      const move = Math.min(p.dashTime, dt);
      const dist = bal.dashSpeed * move;
      p.x += p.dashDirX * dist;
      p.y += p.dashDirY * dist;
      p.vx = p.dashDirX * bal.dashSpeed;
      p.vy = p.dashDirY * bal.dashSpeed;
      p.dashTime = Math.max(0, p.dashTime - dt);
      const dashAngle = Math.atan2(p.dashDirY, p.dashDirX);
      p.angle = lerpAngle(p.angle, dashAngle, 1 - Math.exp(-30 * dt));
    } else {
      // Di chuyển luôn chạy bất kể đang chém hay không (không còn slow theo pha đòn).
      let speed = bal.moveSpeed;
      if ((p.buffs.haste ?? 0) > 0) speed *= HASTE_MULT;
      if (p.slow > 0) speed *= SLOW_MULT;
      if (p.bot) speed *= this.tuning.speedMult;
      let mx = p.input.moveX;
      let my = p.input.moveY;
      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
      const moving = len > 0.05;
      p.moving = moving;
      // Tăng tốc (sprint): giữ nút, tốn EXP mỗi giây; hết EXP dừng ngay.
      let sprinting = false;
      if (p.input.sprint === true && moving && p.exp > 0) {
        p.exp = Math.max(0, p.exp - EXP_CONFIG.sprintExpPerSec * dt);
        if (p.exp > 0) {
          sprinting = true;
          speed *= SPRINT_SPEED_MULT;
        }
      }
      p.sprinting = sprinting;
      const targetVx = mx * speed;
      const targetVy = my * speed;
      // Phản hồi vận tốc mượt (không giật/không triệt tiêu quán tính khi chém).
      const k = Math.min(1, dt * 18);
      p.vx += (targetVx - p.vx) * k;
      p.vy += (targetVy - p.vy) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // Thân hướng theo hướng di chuyển khi đang chạy; chỉ hướng theo ngắm khi đứng yên.
      if (moving) {
        const moveAngle = Math.atan2(my, mx);
        p.angle = lerpAngle(p.angle, moveAngle, 1 - Math.exp(-18 * dt));
      } else {
        p.angle = lerpAngle(p.angle, p.input.aim, 1 - Math.exp(-18 * dt));
      }
    }
    // Vũ khí tách khỏi thân: khi không chém thì xoay mượt theo hướng ngắm.
    if (p.attackPhase === 'idle') {
      p.weaponAngle = lerpAngle(p.weaponAngle, p.input.aim, 1 - Math.exp(-24 * dt));
    }

    // Knockback: exponential decay delivers ~KNOCKBACK_DISTANCE px per hit.
    if (p.kx !== 0 || p.ky !== 0) {
      p.x += p.kx * dt;
      p.y += p.ky * dt;
      const kd = Math.exp(-KNOCKBACK_DECAY * dt);
      p.kx *= kd;
      p.ky *= kd;
      if (Math.abs(p.kx) < 0.5) p.kx = 0;
      if (Math.abs(p.ky) < 0.5) p.ky = 0;
    }
  }

  private startAttack(p: SimPlayer, bal: TierBalance): void {
    const stats = this.attackStats(p, bal);
    p.attackPhase = 'windup';
    p.attackDur = bal.windup / stats.speedMult;
    p.attackTimer = p.attackDur;
    p.attackAngle = normAngle(p.input.aim);
    p.attackDir = p.attackDir === 1 ? -1 : 1;
    p.attackId++;
    p.hitIds.clear();
    // Chỉ xoay vũ khí; thân vẫn giữ hướng di chuyển để vừa chạy vừa chém mượt.
    p.weaponAngle = p.attackAngle;
    // Combo chém 3 nhát: 2 nhát liên tiếp trong 0.9s → nhát kế tiếp là đòn xoáy +30% tầm.
    const now = this.elapsed;
    if (p.slashStreak > 0 && now - p.lastSlashAt <= SLASH_COMBO_WINDOW) p.slashStreak += 1;
    else p.slashStreak = 1;
    p.lastSlashAt = now;
    if (p.slashStreak >= 3) {
      p.attackCombo = 3;
      p.slashCombo = 3;
      p.slashStreak = 0;
    } else {
      p.attackCombo = p.slashStreak;
      p.slashCombo = p.slashStreak >= 2 ? p.slashStreak : 0;
    }
  }

  private tickAttack(p: SimPlayer, dt: number): void {
    const bal = getTierBalance(p.tier);
    const stats = this.attackStats(p, bal);
    if (p.attackPhase !== 'idle') {
      p.attackTimer -= dt;
      let guard = 0;
      while (p.attackTimer <= 0 && guard < 3) {
        guard++;
        if (p.attackPhase === 'windup') {
          p.attackPhase = 'active';
          p.attackDur = bal.active / stats.speedMult;
          p.attackTimer += p.attackDur;
          p.hitIds.clear();
          this.emit({
            e: 'slash', id: p.id, x: round1(p.x), y: round1(p.y), angle: round3(p.attackAngle),
            dir: p.attackDir, tier: p.tier, color: p.color, aura: p.aura,
            range: Math.round(stats.range), arc: round3(stats.arc),
            ...(p.attackCombo >= 2 ? { combo: p.attackCombo } : {}),
          });
        } else if (p.attackPhase === 'active') {
          p.attackPhase = 'recovery';
          p.attackDur = bal.recovery / stats.speedMult;
          p.attackTimer += p.attackDur;
        } else {
          p.attackPhase = 'idle';
          p.attackTimer = 0;
          p.attackDur = 0;
          break;
        }
      }
    }
    if (p.attackPhase === 'active') this.resolveAttackHits(p, bal);
    if (p.attackPhase === 'idle' && p.input.attack) this.startAttack(p, bal);
  }

  private resolveAttackHits(p: SimPlayer, bal: TierBalance): void {
    const stats = this.attackStats(p, bal);
    const halfArc = stats.arc * 0.5;
    const dmgBase = bal.damage * stats.dmgMult;
    for (const t of this.players.values()) {
      if (t.id === p.id || !t.alive || t.eliminated) continue;
      if (p.hitIds.has(t.id) || this.isImmune(t)) continue;
      const tb = getTierBalance(t.tier);
      if (!inAttackArc(p.x, p.y, p.attackAngle, halfArc, stats.range, t.x, t.y, tb.radius)) continue;
      p.hitIds.add(t.id);
      const ang = Math.atan2(t.y - p.y, t.x - p.x);
      if (this.applyDamage(p, t, dmgBase, ang, 1)) {
        this.grantExp(p, EXP_CONFIG.expPerHit);
      }
    }
  }

  /**
   * Central damage pipeline: immunity, hit flash, knockback, lifesteal, hit
   * events and death/phoenix resolution all live here.
   */
  private applyDamage(
    attacker: SimPlayer,
    target: SimPlayer,
    dmg: number,
    angle: number,
    knockbackMult = 1,
    emitHit = true,
  ): boolean {
    if (!target.alive || target.eliminated) return false;
    if (this.isImmune(target)) return false;
    const amount = Math.max(1, Math.round(dmg));
    target.hp -= amount;
    target.lastDamagedAt = this.elapsed;
    target.hitFlash = 0.09;
    if (knockbackMult > 0) {
      const impulse = KNOCKBACK_DISTANCE * KNOCKBACK_DECAY * knockbackMult;
      target.kx += Math.cos(angle) * impulse;
      target.ky += Math.sin(angle) * impulse;
    }
    let heal = 0;
    if ((attacker.buffs.lifesteal ?? 0) > 0 && attacker.alive && attacker.hp < attacker.maxHp && attacker.id !== target.id) {
      heal = Math.min(attacker.maxHp - attacker.hp, Math.round(amount * LIFESTEAL_FRACTION));
      attacker.hp += heal;
    }
    if (emitHit) {
      this.emit({
        e: 'hit', x: round1(target.x), y: round1(target.y), angle: round3(angle),
        dmg: amount, heavy: amount >= target.maxHp * 0.25, by: attacker.id, target: target.id,
        color: attacker.color, tier: attacker.tier, ...(heal > 0 ? { heal } : {}),
      });
    }
    if (target.hp <= 0) this.killPlayer(target, attacker);
    return true;
  }

  private killPlayer(victim: SimPlayer, killer: SimPlayer | null): void {
    if (!victim.alive) return;

    // Phoenix Feather: consume the buff and revive at 50% HP instead of dying.
    if ((victim.buffs.phoenix ?? 0) > 0) {
      delete victim.buffs.phoenix;
      victim.hp = Math.max(1, Math.round(victim.maxHp * PHOENIX_REVIVE_FRACTION));
      victim.invulnTimer = Math.max(victim.invulnTimer, PHOENIX_INVULN);
      victim.hitFlash = 0.09;
      victim.slow = 0;
      this.emit({
        e: 'phoenix', id: victim.id, x: round1(victim.x), y: round1(victim.y), tier: victim.tier,
        color: victim.color, aura: victim.aura,
      });
      this.emit({
        e: 'shock', x: round1(victim.x), y: round1(victim.y), radius: 220,
        color: ITEMS.phoenix.color, kind: 'phoenix',
      });
      return;
    }

    const sudden = this.stage === 'sudden-death';
    const victimTierBefore = victim.tier;

    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.deadFor = 0;
    victim.combo = 0;
    victim.comboTimer = 0;
    victim.kx = 0;
    victim.ky = 0;
    victim.vx = 0;
    victim.vy = 0;
    victim.dashTime = 0;
    victim.moving = false;
    // Chết → EXP tiêu hao reset về 0 (không ảnh hưởng cấp tiến hóa do EXP).
    victim.exp = 0;
    victim.sprinting = false;
    clearCombatEffects(victim);
    cancelAttack(victim);

    // 25% XP penalty on death; tier and max HP are reconciled with the new XP.
    // Endless giữ nguyên cấp tiến hóa + XP tích lũy khi ngã xuống.
    if (this.mode !== 'endless') {
      victim.xp = Math.floor(victim.xp * DEATH_XP_RETENTION);
      victim.tier = tierFromXp(victim.xp).tier;
      victim.maxHp = getTierBalance(victim.tier).maxHp;
      victim.maxExp = maxExpForTier(victim.tier);
      victim.score = computeScore(victim.kills, victim.xp);
    }

    if (this.mode === 'survival') {
      victim.lives = Math.max(0, victim.lives - 1);
      if (victim.lives <= 0) victim.eliminated = true;
    }

    this.emit({
      e: 'death', id: victim.id, x: round1(victim.x), y: round1(victim.y), tier: victimTierBefore,
      color: victim.color, aura: victim.aura,
      killerId: killer && killer.id !== victim.id ? killer.id : '',
      killerName: killer && killer.id !== victim.id ? killer.name : '',
    });
    this.emit({
      e: 'shock', x: round1(victim.x), y: round1(victim.y), radius: 150 + 14 * victimTierBefore,
      color: victim.color, kind: 'death',
    });

    // Defeated enemies also drop a bonus pickup now and then.
    if (!victim.eliminated && this.rng() < 0.4) this.dropBonusItem(victim.x, victim.y);

    if (killer && killer.id !== victim.id && killer.alive) {
      killer.kills++;
      killer.combo = killer.comboTimer > 0 ? killer.combo + 1 : 1;
      killer.comboTimer = COMBO_WINDOW;
      killer.bestCombo = Math.max(killer.bestCombo, killer.combo);
      killer.lastKillAt = this.elapsed;
      killer.score = computeScore(killer.kills, killer.xp);
      const gain = xpForKill(victimTierBefore, killer.combo, sudden);
      this.addXp(killer, gain);
      this.grantExp(killer, EXP_CONFIG.expPerKill);
      this.dropOrbs(victim.x, victim.y, gain * KILL_ORB_RATIO);
    }
  }

  private respawnPlayer(p: SimPlayer): void {
    const bal = getTierBalance(p.tier);
    const radius = bal.radius * BODY_RADIUS_FACTOR;
    const pos = this.mode === 'endless'
      ? this.findEndlessSpawn(radius, p.id)
      : this.findSpawn(radius, p.id);
    resetForRespawn(p, pos.x, pos.y, this.spawnInvuln);
    p.hp = p.maxHp;
    p.deadFor = 0;
    p.hitFlash = 0;
    p.respawns++;
    if (p.botBrain) resetBotBrain(p.botBrain);
    this.emit({
      e: 'respawn', id: p.id, x: round1(p.x), y: round1(p.y), tier: p.tier,
      color: p.color, aura: p.aura,
    });
    this.emit({
      e: 'shock', x: round1(p.x), y: round1(p.y), radius: this.mode === 'endless' ? 132 : 86,
      color: p.aura, kind: 'spawn',
    });
  }

  private checkEnd(): void {
    if (this.stage === 'ended') return;
    // Endless chỉ kết thúc khi đồng hồ 30 phút về 0 (xử lý trong step()).
    if (this.mode === 'endless') return;
    if (this.mode === 'survival' && this.players.size > 1) {
      let remaining = 0;
      for (const p of this.players.values()) if (!p.eliminated) remaining++;
      if (remaining <= 1) {
        this.finish();
        return;
      }
    } else if (this.mode === 'deathmatch') {
      for (const p of this.players.values()) {
        if (p.kills >= KILL_TARGET) {
          this.finish();
          return;
        }
      }
      let aliveCount = 0;
      for (const p of this.players.values()) if (p.alive) aliveCount++;
      if (aliveCount === 0 && this.players.size > 0) {
        // Safety valve: nobody can respawn only in broken states; avoid stalling.
        this.finish();
        return;
      }
    }
    if (this.stage === 'sudden-death' && this.suddenElapsed >= SUDDEN_DEATH_DURATION) this.finish();
  }

  private finish(): void {
    if (this.stage === 'ended') return;
    this.stage = 'ended';
    this.timeLeft = 0;
    this.suddenLeft = 0;
    this.pendingInputs.clear();
    this.results = buildResults(this.players.values());
    for (const p of this.players.values()) {
      cancelAttack(p);
      p.dashTime = 0;
      p.kx = 0;
      p.ky = 0;
      p.moving = false;
      p.sprinting = false;
    }
  }

  // ── Item / buff effects ─────────────────────────────────────────────────────
  /** Hellfire aura, shadow clone auto-slash and orbiting blades. */
  private tickEffects(dt: number): void {
    for (const p of this.players.values()) {
      if (!p.alive || p.eliminated) continue;
      const bal = getTierBalance(p.tier);

      // Hellfire aura: periodic burn around the owner.
      if ((p.buffs.fireAura ?? 0) > 0) {
        p.fireTickTimer += dt;
        if (p.fireTickTimer >= FIRE_AURA_TICK) {
          p.fireTickTimer -= FIRE_AURA_TICK;
          const radius = FIRE_AURA_RADIUS + p.tier * 3;
          const dmg = Math.max(6, bal.damage * FIRE_AURA_DMG_MULT);
          for (const t of this.players.values()) {
            if (t.id === p.id || !t.alive || t.eliminated) continue;
            const tb = getTierBalance(t.tier);
            const dx = t.x - p.x;
            const dy = t.y - p.y;
            const reach = radius + tb.radius;
            if (dx * dx + dy * dy > reach * reach) continue;
            this.applyDamage(p, t, dmg, Math.atan2(dy, dx), 0.12, true);
          }
        }
      }

      // Shadow clone: a phantom orbiting the owner auto-slashes nearby enemies.
      if ((p.buffs.shadowClone ?? 0) > 0) {
        p.cloneAttackTimer -= dt;
        if (p.cloneAttackTimer <= 0) {
          const stats = this.attackStats(p, bal);
          const range = stats.range * SHADOW_CLONE_RANGE_MULT;
          const ca = this.elapsed * 2.4 + p.tier * 0.7;
          const orbit = bal.radius * 0.9 + 26;
          const cx = p.x + Math.cos(ca) * orbit;
          const cy = p.y + Math.sin(ca) * orbit;
          let target: SimPlayer | null = null;
          let bestD = range + 70;
          for (const t of this.players.values()) {
            if (t.id === p.id || !t.alive || t.eliminated || this.isImmune(t)) continue;
            const d = Math.hypot(t.x - cx, t.y - cy);
            if (d < bestD) {
              bestD = d;
              target = t;
            }
          }
          if (target) {
            p.cloneAttackTimer = SHADOW_CLONE_CD;
            const ang = Math.atan2(target.y - cy, target.x - cx);
            const halfArc = Math.min(1.25, stats.arc * 0.5 + 0.22);
            this.emit({
              e: 'slash', id: p.id, x: round1(cx), y: round1(cy), angle: round3(ang),
              dir: p.attackDir, tier: p.tier, color: ITEMS.shadowClone.color, aura: p.aura,
              range: Math.round(range), arc: round3(halfArc * 2), clone: true,
            });
            const dmg = bal.damage * SHADOW_CLONE_DMG_MULT * stats.dmgMult;
            for (const t of this.players.values()) {
              if (t.id === p.id || !t.alive || t.eliminated) continue;
              const tb = getTierBalance(t.tier);
              if (!inAttackArc(cx, cy, ang, halfArc, range, t.x, t.y, tb.radius)) continue;
              this.applyDamage(p, t, dmg, Math.atan2(t.y - cy, t.x - cx), 0.6, true);
            }
          } else {
            p.cloneAttackTimer = 0.12;
          }
        }
      }

      // Orbiting blades: 2–3 glowing blades circle the owner and slice on contact.
      if ((p.buffs.orbitingBlades ?? 0) > 0 && p.bladeCount > 0) {
        p.bladeAngle = (p.bladeAngle + ORBITING_BLADE_SPEED * dt) % TAU;
        const orbitR = bal.radius + ORBITING_BLADE_RADIUS;
        const dmg = Math.max(5, bal.damage * ORBITING_BLADE_DMG_MULT);
        for (const t of this.players.values()) {
          if (t.id === p.id || !t.alive || t.eliminated) continue;
          const last = p.bladeHits.get(t.id);
          if (last !== undefined && this.elapsed - last < ORBITING_BLADE_CD) continue;
          const tb = getTierBalance(t.tier);
          let touching = false;
          for (let b = 0; b < p.bladeCount; b++) {
            const a = p.bladeAngle + (b * TAU) / p.bladeCount;
            const bx = p.x + Math.cos(a) * orbitR;
            const by = p.y + Math.sin(a) * orbitR;
            const rr = 18 + tb.radius;
            if (dist2(bx, by, t.x, t.y) <= rr * rr) {
              touching = true;
              break;
            }
          }
          if (!touching) continue;
          p.bladeHits.set(t.id, this.elapsed);
          this.applyDamage(p, t, dmg, Math.atan2(t.y - p.y, t.x - p.x), 0.35, true);
        }
      }
    }
  }

  private tickHoles(dt: number): void {
    if (this.holes.size === 0) return;
    for (const h of this.holes.values()) {
      h.left -= dt;
      if (h.left <= 0) {
        this.holes.delete(h.id);
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive || p.eliminated || p.id === h.ownerId) continue;
        const dx = h.x - p.x;
        const dy = h.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > h.r || d < 2) continue;
        const pull = lerp(70, BLACK_HOLE_PULL, 1 - d / h.r);
        p.x += (dx / d) * pull * dt;
        p.y += (dy / d) * pull * dt;
      }
    }
  }

  private slowEnemies(owner: SimPlayer, radius: number, time: number): void {
    for (const t of this.players.values()) {
      if (t.id === owner.id || !t.alive || t.eliminated) continue;
      const tb = getTierBalance(t.tier);
      if (dist2(owner.x, owner.y, t.x, t.y) > (radius + tb.radius) ** 2) continue;
      t.slow = Math.max(t.slow, time);
    }
  }

  private castChainLightning(p: SimPlayer): void {
    const hit = this.chainScratch;
    hit.length = 0;
    const pts: number[] = [];
    const bal = getTierBalance(p.tier);
    const dmg = bal.damage * CHAIN_LIGHTNING_DMG_MULT + 8;
    let fromX = p.x;
    let fromY = p.y;
    for (let n = 0; n < CHAIN_LIGHTNING_TARGETS; n++) {
      let best: SimPlayer | null = null;
      let bestD = n === 0 ? CHAIN_LIGHTNING_RANGE : 380;
      for (const t of this.players.values()) {
        if (t.id === p.id || !t.alive || t.eliminated || this.isImmune(t)) continue;
        if (hit.includes(t)) continue;
        const d = Math.hypot(t.x - fromX, t.y - fromY);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      if (!best) break;
      hit.push(best);
      pts.push(round1(best.x), round1(best.y));
      const ang = Math.atan2(best.y - fromY, best.x - fromX);
      this.applyDamage(p, best, dmg, ang, 0.35, true);
      fromX = best.x;
      fromY = best.y;
    }
    if (pts.length > 0) {
      const def = ITEMS.chainLightning;
      this.emit({
        e: 'lightning', x: round1(p.x), y: round1(p.y), pts, color: def.color, aura: def.color2,
      });
    }
  }

  /** Dev/test helper: spawn a pickup next to a participant (host-side only). */
  debugSpawnPickup(kind: PickupKind, x: number, y: number): void {
    const v = kind === 'xpBig' ? XP_BIG_VALUE : kind === 'xp' ? 12 : 0;
    this.spawnPickup(kind, x, y, v);
  }

  // ── Pickups ─────────────────────────────────────────────────────────────────
  private dropOrbs(x: number, y: number, totalXp: number): void {
    if (totalXp <= 0) return;
    const count = clamp(Math.round(totalXp / ORB_XP_MAX), 1, KILL_ORB_MAX);
    const each = Math.max(1, Math.round(totalXp / count));
    const lim = Math.max(140, (this.stage === 'sudden-death' ? this.safeRadius : ARENA_RADIUS) - 50);
    for (let i = 0; i < count; i++) {
      if (this.pickups.size >= MAX_PICKUPS) break;
      const ang = this.rng() * TAU;
      const dist = 26 + this.rng() * 72;
      let px = x + Math.cos(ang) * dist;
      let py = y + Math.sin(ang) * dist;
      const r = Math.hypot(px, py);
      if (r > lim) {
        px *= lim / r;
        py *= lim / r;
      }
      if (pylonClearance(px, py, 16) < 0) {
        px = x;
        py = y;
      }
      this.spawnPickup('xp', px, py, each);
    }
  }

  private dropBonusItem(x: number, y: number): void {
    if (this.pickups.size >= MAX_PICKUPS) return;
    const lim = Math.max(140, (this.stage === 'sudden-death' ? this.safeRadius : ARENA_RADIUS) - 50);
    let px = x + (this.rng() * 2 - 1) * 46;
    let py = y + (this.rng() * 2 - 1) * 46;
    const r = Math.hypot(px, py);
    if (r > lim) {
      px *= lim / r;
      py *= lim / r;
    }
    if (pylonClearance(px, py, 18) < 0) return;
    // Prefer a heart potion when hurt players could use one, otherwise a random item.
    const healIdx = ITEM_INDEX.heal;
    if ((this.itemAlive[healIdx] ?? 0) < ITEMS.heal.maxAlive && this.rng() < 0.5) {
      this.spawnPickup('heal', px, py, 0);
      return;
    }
    this.spawnRandomItemAt(px, py);
  }

  private spawnPickup(kind: PickupKind, x: number, y: number, v: number, life?: number): SimPickup | null {
    if (this.pickups.size >= MAX_PICKUPS) return null;
    const def = ITEMS[kind];
    const id = ++this.pickupSeq;
    const pk: SimPickup = {
      id, k: kind, x, y, vx: 0, vy: 0, v, age: 0, life: life ?? def.lifetime,
    };
    this.pickups.set(id, pk);
    const idx = ITEM_INDEX[kind];
    this.itemAlive[idx] = (this.itemAlive[idx] ?? 0) + 1;
    return pk;
  }

  private removePickup(pk: SimPickup): void {
    if (!this.pickups.delete(pk.id)) return;
    const idx = ITEM_INDEX[pk.k];
    this.itemAlive[idx] = Math.max(0, (this.itemAlive[idx] ?? 0) - 1);
    const def = ITEMS[pk.k];
    if (def.respawn > 0) this.itemTimers[idx] = Math.max(this.itemTimers[idx] ?? 0, def.respawn);
  }

  private nonXpAlive(): number {
    let n = 0;
    for (let i = 0; i < PICKUP_KINDS.length; i++) {
      const kind = PICKUP_KINDS[i]!;
      if (kind === 'xp') continue;
      n += this.itemAlive[i] ?? 0;
    }
    return n;
  }

  private pickWeightedItem(): ItemDef | null {
    const kinds = this.candidateScratch;
    kinds.length = 0;
    let total = 0;
    for (const def of ITEM_DEFS) {
      if (def.weight <= 0) continue;
      const idx = ITEM_INDEX[def.kind];
      if ((this.itemAlive[idx] ?? 0) >= def.maxAlive) continue;
      if ((this.itemTimers[idx] ?? 0) > 0) continue;
      kinds.push(def.kind);
      total += def.weight;
    }
    if (total <= 0) return null;
    let roll = this.rng() * total;
    let chosen = kinds[kinds.length - 1]!;
    for (const k of kinds) {
      roll -= ITEMS[k].weight;
      if (roll <= 0) {
        chosen = k;
        break;
      }
    }
    return ITEMS[chosen];
  }

  private itemValue(kind: PickupKind): number {
    if (kind === 'xpBig') return XP_BIG_VALUE;
    return 0;
  }

  private spawnRandomItem(factor = 0.86): boolean {
    if (this.pickups.size >= MAX_PICKUPS) return false;
    const def = this.pickWeightedItem();
    if (!def) return false;
    const pos = this.randomPickupPos(factor);
    if (!pos) return false;
    return this.spawnPickup(def.kind, pos.x, pos.y, this.itemValue(def.kind)) !== null;
  }

  private spawnRandomItemAt(x: number, y: number): boolean {
    if (this.pickups.size >= MAX_PICKUPS) return false;
    const def = this.pickWeightedItem();
    if (!def) return false;
    return this.spawnPickup(def.kind, x, y, this.itemValue(def.kind)) !== null;
  }

  private seedInitialPickups(): void {
    const endless = this.mode === 'endless';
    const xpSeed = Math.min(endless ? 60 : 30, ORB_AMBIENT_TARGET);
    for (let i = 0; i < xpSeed; i++) {
      const pos = this.randomPickupPos(0.92);
      if (pos) this.spawnPickup('xp', pos.x, pos.y, randInt(this.rng, ORB_XP_MIN, ORB_XP_MAX));
    }
    const itemSeed = endless ? ENDLESS.itemInitial : ITEM_INITIAL_SPAWN;
    for (let i = 0; i < itemSeed; i++) this.spawnRandomItem(0.86);
  }

  private randomPickupPos(factor: number): { x: number; y: number } | null {
    const zone = this.stage === 'sudden-death' ? this.safeRadius : ARENA_RADIUS;
    const maxR = Math.max(220, zone * factor - 50);
    const minR = Math.min(160, maxR * 0.4);
    for (let i = 0; i < 14; i++) {
      const ang = this.rng() * TAU;
      const r = minR + Math.sqrt(this.rng()) * (maxR - minR);
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (pylonClearance(x, y, 18) < 0) continue;
      let clash = false;
      for (const pk of this.pickups.values()) {
        if (dist2(x, y, pk.x, pk.y) < 46 * 46) {
          clash = true;
          break;
        }
      }
      if (!clash) return { x, y };
    }
    return null;
  }

  private tickPickups(dt: number): void {
    // Respawn cooldowns per item kind.
    for (let i = 0; i < this.itemTimers.length; i++) {
      const t = this.itemTimers[i] ?? 0;
      if (t > 0) this.itemTimers[i] = Math.max(0, t - dt);
    }

    const sudden = this.stage === 'sudden-death';
    const endless = this.mode === 'endless';

    // Ambient XP orbs: plentiful, glowing and scattered across the whole arena.
    // Endless có mật độ orb/buff dày hơn map thường.
    const xpCount = this.itemAlive[ITEM_INDEX.xp] ?? 0;
    const xpTarget = sudden ? ORB_SUDDEN_TARGET : endless ? ENDLESS.orbTarget : ORB_AMBIENT_TARGET;
    const xpInterval = sudden
      ? ORB_SUDDEN_SPAWN_INTERVAL
      : endless ? ENDLESS.orbInterval : ORB_AMBIENT_SPAWN_INTERVAL;
    this.xpSpawnTimer += dt;
    if (this.debugPickupsOff) {
      // Test mode: skip ambient spawns; aging, magnet pull and collection below still run.
    } else if (xpCount < xpTarget) {
      while (this.xpSpawnTimer >= xpInterval && (this.itemAlive[ITEM_INDEX.xp] ?? 0) < xpTarget) {
        this.xpSpawnTimer -= xpInterval;
        const pos = this.randomPickupPos(0.92);
        if (pos) this.spawnPickup('xp', pos.x, pos.y, randInt(this.rng, ORB_XP_MIN, ORB_XP_MAX));
      }
    } else {
      this.xpSpawnTimer = Math.min(this.xpSpawnTimer, xpInterval);
    }

    // Random special items (weighted by rarity, respecting maxAlive + respawn cooldowns).
    const itemInterval = endless ? ENDLESS.itemInterval : ITEM_SPAWN_INTERVAL;
    const itemTarget = endless ? ENDLESS.itemTarget : ITEM_AMBIENT_TARGET;
    this.itemSpawnTimer += dt;
    if (!this.debugPickupsOff && this.itemSpawnTimer >= itemInterval) {
      this.itemSpawnTimer = 0;
      if (this.nonXpAlive() < itemTarget) this.spawnRandomItem(0.86);
    }

    const removed = this.removedScratch;
    removed.length = 0;
    for (const pk of this.pickups.values()) {
      pk.age += dt;
      pk.life -= dt;
      if (pk.life <= 0) {
        removed.push(pk);
        continue;
      }
      const isXp = pk.k === 'xp' || pk.k === 'xpBig';

      // Mini black holes vacuum up XP orbs inside their pull radius.
      if (isXp && this.holes.size > 0) {
        for (const h of this.holes.values()) {
          const dx = h.x - pk.x;
          const dy = h.y - pk.y;
          const d = Math.hypot(dx, dy);
          if (d < 8) continue;
          if (d > h.r) continue;
          const move = Math.min(d, lerp(120, 560, 1 - d / h.r) * dt);
          pk.x += (dx / d) * move;
          pk.y += (dy / d) * move;
        }
      }

      // Launched orbs (cosmic magnet / pickups) keep flying and slow down.
      const speedSq = pk.vx * pk.vx + pk.vy * pk.vy;
      if (speedSq > 1) {
        pk.x += pk.vx * dt;
        pk.y += pk.vy * dt;
        const decay = Math.exp(-3.2 * dt);
        pk.vx *= decay;
        pk.vy *= decay;
        const lim = Math.max(40, ARENA_RADIUS - 30);
        const rr = Math.hypot(pk.x, pk.y);
        if (rr > lim) {
          pk.x *= lim / rr;
          pk.y *= lim / rr;
          pk.vx = 0;
          pk.vy = 0;
        }
      }

      // Gentle magnet pull for XP orbs near any living fighter.
      if (isXp && speedSq <= 40000) {
        const magnetR = pk.k === 'xpBig' ? ORB_MAGNET_RADIUS * 1.5 : ORB_MAGNET_RADIUS;
        let target: SimPlayer | null = null;
        let best = magnetR;
        for (const p of this.players.values()) {
          if (!p.alive || p.eliminated) continue;
          const d = Math.hypot(p.x - pk.x, p.y - pk.y);
          if (d < best) {
            best = d;
            target = p;
          }
        }
        if (target && best > 0.001) {
          const pull = lerp(320, 1020, 1 - best / magnetR);
          const move = Math.min(best, pull * dt);
          pk.x += ((target.x - pk.x) / best) * move;
          pk.y += ((target.y - pk.y) / best) * move;
        }
      }

      const grabR = pk.k === 'xp' ? ORB_PICKUP_RADIUS : pk.k === 'xpBig' ? 78 : 48;
      let collector: SimPlayer | null = null;
      let collectorDist = Infinity;
      for (const p of this.players.values()) {
        if (!p.alive || p.eliminated) continue;
        const d = Math.hypot(p.x - pk.x, p.y - pk.y);
        if (d <= grabR && d < collectorDist) {
          collectorDist = d;
          collector = p;
        }
      }
      if (collector) {
        this.collectPickup(collector, pk);
        removed.push(pk);
      }
    }
    for (const pk of removed) this.removePickup(pk);
  }

  private collectPickup(p: SimPlayer, pk: SimPickup): void {
    const def = ITEMS[pk.k];
    const sudden = this.stage === 'sudden-death';
    let xpGain = 0;
    let grantedBuffExp = false;

    switch (pk.k) {
      case 'xp':
      case 'xpBig': {
        xpGain = sudden ? pk.v * SUDDEN_DEATH_XP_MULT : pk.v;
        this.addXp(p, xpGain);
        break;
      }
      case 'heal': {
        p.hp = Math.min(p.maxHp, p.hp + Math.max(22, p.maxHp * HEAL_ORB_FRACTION));
        break;
      }
      case 'shield':
      case 'fury':
      case 'haste':
      case 'giantBlade':
      case 'lifesteal':
      case 'fireAura':
      case 'shadowClone':
      case 'phoenix':
      case 'stealth':
      case 'orbitingBlades': {
        const buff = def.buff;
        if (buff) {
          p.buffs[buff] = def.duration;
          if (buff === 'shadowClone') p.cloneAttackTimer = 0.15;
          else if (buff === 'orbitingBlades') {
            p.bladeCount = 2 + (p.tier >= 4 ? 1 : 0);
            p.bladeAngle = 0;
            p.bladeHits.clear();
          } else if (buff === 'fireAura') p.fireTickTimer = 0;
          // Ăn buff → hồi EXP tiêu hao (dùng cho Lướt / Tăng tốc).
          this.grantExp(p, EXP_CONFIG.expPerBuff);
          grantedBuffExp = true;
        }
        break;
      }
      case 'frost': {
        this.slowEnemies(p, FROST_RADIUS, FROST_SLOW_TIME);
        this.emit({
          e: 'shock', x: round1(p.x), y: round1(p.y), radius: FROST_RADIUS,
          color: def.color, kind: 'frost',
        });
        break;
      }
      case 'chrono': {
        this.slowEnemies(p, CHRONO_RADIUS, CHRONO_SLOW_TIME);
        this.emit({
          e: 'shock', x: round1(p.x), y: round1(p.y), radius: CHRONO_RADIUS,
          color: def.color, kind: 'frost',
        });
        break;
      }
      case 'chainLightning': {
        this.castChainLightning(p);
        break;
      }
      case 'blackHole': {
        const bx = clamp(p.x + Math.cos(p.angle) * 36, -ARENA_RADIUS + 80, ARENA_RADIUS - 80);
        const by = clamp(p.y + Math.sin(p.angle) * 36, -ARENA_RADIUS + 80, ARENA_RADIUS - 80);
        const id = ++this.holeSeq;
        this.holes.set(id, {
          id, x: bx, y: by, r: BLACK_HOLE_RADIUS, left: BLACK_HOLE_DURATION, ownerId: p.id,
        });
        this.emit({
          e: 'shock', x: round1(bx), y: round1(by), radius: 120, color: def.color, kind: 'pickup',
        });
        break;
      }
      case 'magnet': {
        for (const orb of this.pickups.values()) {
          if (orb.id === pk.id) continue;
          if (orb.k !== 'xp' && orb.k !== 'xpBig') continue;
          const dx = p.x - orb.x;
          const dy = p.y - orb.y;
          const d = Math.hypot(dx, dy);
          if (d > MAGNET_RADIUS || d < 1) continue;
          orb.vx = (dx / d) * MAGNET_PULL_SPEED;
          orb.vy = (dy / d) * MAGNET_PULL_SPEED;
        }
        this.emit({
          e: 'shock', x: round1(p.x), y: round1(p.y), radius: 260, color: def.color, kind: 'pickup',
        });
        break;
      }
      case 'novaBomb': {
        const bal = getTierBalance(p.tier);
        const dmg = bal.damage * NOVA_DMG_MULT + 18;
        for (const t of this.players.values()) {
          if (t.id === p.id || !t.alive || t.eliminated) continue;
          const tb = getTierBalance(t.tier);
          const dx = t.x - p.x;
          const dy = t.y - p.y;
          const reach = NOVA_RADIUS + tb.radius;
          if (dx * dx + dy * dy > reach * reach) continue;
          this.applyDamage(p, t, dmg, Math.atan2(dy, dx), NOVA_KNOCKBACK, true);
        }
        this.emit({
          e: 'shock', x: round1(p.x), y: round1(p.y), radius: NOVA_RADIUS, color: def.color, kind: 'nova',
        });
        break;
      }
      case 'blink': {
        let dx = p.input.moveX;
        let dy = p.input.moveY;
        let len = Math.hypot(dx, dy);
        if (len < 0.2) {
          dx = Math.cos(p.input.aim);
          dy = Math.sin(p.input.aim);
          len = 1;
        }
        dx /= len;
        dy /= len;
        const x0 = p.x;
        const y0 = p.y;
        const bodyR = getTierBalance(p.tier).radius * BODY_RADIUS_FACTOR;
        const pos = { x: p.x + dx * BLINK_DISTANCE, y: p.y + dy * BLINK_DISTANCE };
        clampInsideArena(pos, bodyR + 6, ARENA_RADIUS);
        resolvePylonCollision(pos, bodyR);
        clampInsideArena(pos, bodyR + 6, ARENA_RADIUS);
        p.x = pos.x;
        p.y = pos.y;
        p.vx = 0;
        p.vy = 0;
        p.invulnTimer = Math.max(p.invulnTimer, BLINK_INVULN);
        this.emit({
          e: 'blink', id: p.id, x0: round1(x0), y0: round1(y0), x: round1(p.x), y: round1(p.y),
          tier: p.tier, color: p.color, aura: p.aura,
        });
        this.emit({
          e: 'shock', x: round1(p.x), y: round1(p.y), radius: 96, color: def.color, kind: 'blink',
        });
        break;
      }
    }

    // Các item/buff đặc biệt khác (hồi máu, phép, buff tức thời) cũng hồi EXP.
    if (!grantedBuffExp && pk.k !== 'xp' && pk.k !== 'xpBig') this.grantExp(p, EXP_CONFIG.expPerBuff);
    this.emit({
      e: 'pickup', x: round1(pk.x), y: round1(pk.y), kind: pk.k, by: p.id, color: p.color,
      v: xpGain,
    });
  }

  // ── Spawns ──────────────────────────────────────────────────────────────────
  private findSpawn(radius: number, ignoreId?: string): { x: number; y: number } {
    const zone = this.stage === 'sudden-death' || this.stage === 'ended' ? this.safeRadius : ARENA_RADIUS;
    const maxR = Math.max(radius + 90, zone - 165);
    const minR = Math.min(140, maxR * 0.35);
    for (let i = 0; i < 50; i++) {
      const ang = this.rng() * TAU;
      const r = minR + Math.sqrt(this.rng()) * (maxR - minR);
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (pylonClearance(x, y, radius) < 22) continue;
      let ok = true;
      for (const o of this.players.values()) {
        if (o.id === ignoreId || !o.alive || o.eliminated) continue;
        if (dist2(x, y, o.x, o.y) < 140 * 140) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, y };
    }
    // Fallback: deterministic ring slot so we never return inside a pylon/outside the zone.
    const slot = this.players.size + 1;
    const ang = slot * 2.399963 + this.rng() * 0.5;
    const r = Math.min(maxR, Math.max(minR, 460));
    return { x: Math.cos(ang) * r, y: Math.sin(ang) * r };
  }

  /**
   * Endless respawn: chọn điểm an toàn trong vòng trung tâm, ưu tiên xa mọi địch
   * đang sống (xa nhất trong 28 ứng viên; đủ xa thì nhận ngay). Không cấp phát
   * mảng, chỉ 1 object kết quả mỗi lần hồi sinh.
   */
  private findEndlessSpawn(radius: number, ignoreId?: string): { x: number; y: number } {
    const maxR = Math.max(radius + 90, Math.min(ENDLESS.safeRadius, ARENA_RADIUS - 165));
    const minR = Math.min(radius + 70, maxR * 0.4);
    let bestX = 0;
    let bestY = 0;
    let bestDist = -1;
    for (let i = 0; i < 28; i++) {
      const ang = this.rng() * TAU;
      const r = minR + Math.sqrt(this.rng()) * (maxR - minR);
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (pylonClearance(x, y, radius) < 22) continue;
      let nearest = Infinity;
      for (const o of this.players.values()) {
        if (o.id === ignoreId || !o.alive || o.eliminated) continue;
        const d = Math.sqrt(dist2(x, y, o.x, o.y));
        if (d < nearest) nearest = d;
      }
      if (nearest > bestDist) {
        bestDist = nearest;
        bestX = x;
        bestY = y;
      }
      if (nearest >= ENDLESS.safeEnemyDistance) return { x, y };
    }
    if (bestDist >= 0) return { x: bestX, y: bestY };
    const ang = (this.players.size + 1) * 2.399963 + this.rng() * 0.5;
    const r = Math.min(maxR, Math.max(minR, 260));
    return { x: Math.cos(ang) * r, y: Math.sin(ang) * r };
  }

  // ── Snapshot ────────────────────────────────────────────────────────────────
  buildSnapshot(events: GameEvent[] = []): Snapshot {
    const players: PlayerSnapshot[] = [];
    for (const p of this.players.values()) {
      let atkProg = 0;
      if (p.attackPhase !== 'idle' && p.attackDur > 0) {
        atkProg = 1 - clamp(p.attackTimer / p.attackDur, 0, 1);
      }
      const respawnIn = !p.alive && !p.eliminated ? Math.max(0, this.respawnDelay - p.deadFor) : 0;
      const buffs: Partial<Record<BuffKind, number>> = {};
      for (const k of BUFF_KINDS) {
        const v = p.buffs[k];
        if (v !== undefined && v > 0.01) buffs[k] = round2(v);
      }
      players.push({
        id: p.id,
        name: p.name,
        color: p.color,
        aura: p.aura,
        bot: p.bot,
        tier: p.tier,
        xp: Math.round(p.xp),
        hp: Math.ceil(Math.max(0, p.hp)),
        maxHp: p.maxHp,
        lives: p.lives,
        kills: p.kills,
        deaths: p.deaths,
        combo: p.combo,
        slashCombo: p.slashCombo,
        exp: Math.floor(p.exp),
        maxExp: p.maxExp,
        totalExp: Math.round(p.totalExp),
        sprinting: p.sprinting,
        weaponAngle: round3(p.weaponAngle),
        alive: p.alive,
        score: p.score,
        x: round1(p.x),
        y: round1(p.y),
        angle: round3(p.angle),
        atk: p.attackPhase as AttackPhase,
        atkProg: round2(atkProg),
        atkAngle: round3(p.attackAngle),
        atkDir: p.attackDir,
        dashActive: p.dashTime > 0,
        ack: p.bot ? 0 : p.input.seq,
        invuln: p.alive && this.isImmune(p),
        hit: p.hitFlash > 0,
        buffs,
        slow: round2(p.slow),
        dashCd: round2(p.dashTimer),
        deadFor: round2(p.deadFor),
        respawnIn: round2(respawnIn),
        eliminated: p.eliminated,
        topTier: p.topTier,
        bestCombo: p.bestCombo,
        scale: round3(getTierBalance(p.tier).scale),
        moving: p.moving,
        ...(p.evolveT > 0 ? { evolveT: round2(p.evolveT), evolvePower: round2(p.evolvePower) } : {}),
      });
    }
    const pickups: PickupSnapshot[] = [];
    for (const pk of this.pickups.values()) {
      pickups.push({ id: pk.id, k: pk.k, x: round1(pk.x), y: round1(pk.y), v: pk.v });
    }
    const holes = [];
    for (const h of this.holes.values()) {
      holes.push({ id: h.id, x: round1(h.x), y: round1(h.y), r: h.r, left: round2(h.left) });
    }
    return {
      tick: this.tick,
      stage: this.stage,
      mode: this.mode,
      map: this.arenaMap,
      timeLeft: round2(this.timeLeft),
      duration: this.duration,
      elapsed: round2(this.elapsed),
      countdown: round2(this.countdown),
      safeRadius: round1(this.safeRadius),
      suddenLeft: round2(this.suddenLeft),
      players,
      pickups,
      holes,
      events,
      results: this.results,
    };
  }
}

/** Keep the PYLONS import meaningful for tree-shaking/debug display in UI. */
export const ARENA_PYLONS = PYLONS;

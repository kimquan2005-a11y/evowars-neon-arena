import type { AttackPhase, BotDifficulty } from './types';

/**
 * Single source of truth for gameplay numbers.
 * Table mirrors .opencode/skills/game-balance/SKILL.md (tier index 0..11 = cấp 1..12).
 */
export interface TierBalance {
  /** 0-based tier index (0 = cấp 1). */
  index: number;
  /** Total XP needed to reach this tier. */
  xpToReach: number;
  /** XP needed to go from this tier to the next (last tier: 0). */
  xpToNext: number;
  maxHp: number;
  damage: number;
  /** Movement speed in world px/s. */
  moveSpeed: number;
  /** Reach from the player's center to the blade tip. */
  range: number;
  dashCooldown: number;
  /** Hit radius used for hit detection / visuals. */
  radius: number;
  /** Visual body scale multiplier. */
  scale: number;
  /** Total swing arc in radians. */
  arc: number;
  /** Swing phases; windup + active + recovery = attackCooldown. */
  windup: number;
  active: number;
  recovery: number;
  attackCooldown: number;
  dashSpeed: number;
  dashDuration: number;
  dashIFrames: number;
}

const SWEEP_DEG = [110, 114, 118, 124, 130, 136, 142, 148, 155, 162, 170, 180];
const XP_TO_REACH = [0, 60, 150, 280, 460, 700, 1020, 1440, 1990, 2690, 3590, 4740];
const MAX_HP = [100, 125, 155, 190, 230, 280, 340, 410, 495, 595, 715, 860];
const DAMAGE = [12, 16, 21, 27, 34, 43, 54, 67, 82, 100, 122, 148];
const SPEED = [240, 242, 244, 246, 248, 250, 252, 254, 256, 258, 260, 262];
const RANGE = [78, 86, 95, 104, 114, 125, 137, 150, 165, 182, 200, 222];
const DASH_CD = [1.60, 1.55, 1.50, 1.45, 1.40, 1.35, 1.30, 1.25, 1.20, 1.15, 1.10, 1.05];
const RADIUS = [22, 25, 28, 32, 36, 41, 46, 52, 58, 65, 72, 80];

const TIER_TABLE: TierBalance[] = Array.from({ length: 12 }, (_, t) => {
  const cooldown = t >= 6 ? 0.36 : 0.42;
  const windup = Math.round(cooldown * 0.33 * 1000) / 1000;
  const active = Math.round(cooldown * 0.24 * 1000) / 1000;
  const recovery = Math.round((cooldown - windup - active) * 1000) / 1000;
  const next = t < 11 ? XP_TO_REACH[t + 1]! : XP_TO_REACH[t]!;
  return {
    index: t,
    xpToReach: XP_TO_REACH[t]!,
    xpToNext: t < 11 ? next - XP_TO_REACH[t]! : 0,
    maxHp: MAX_HP[t]!,
    damage: DAMAGE[t]!,
    moveSpeed: SPEED[t]!,
    range: RANGE[t]!,
    dashCooldown: DASH_CD[t]!,
    radius: RADIUS[t]!,
    scale: 0.9 + t * 0.075,
    arc: (SWEEP_DEG[t]! * Math.PI) / 180,
    windup,
    active,
    recovery,
    attackCooldown: cooldown,
    dashSpeed: 180 / 0.16, // 180px over 0.16s
    dashDuration: 0.16,
    dashIFrames: 0.08,
  };
});

export const TIERS: ReadonlyArray<TierBalance> = TIER_TABLE;
export const MAX_TIER = TIER_TABLE.length - 1; // 11 (cấp 12)
export const MAX_XP = XP_TO_REACH[MAX_TIER]!;

export function getTierBalance(tier: number): TierBalance {
  return TIER_TABLE[Math.max(0, Math.min(MAX_TIER, Math.floor(tier)))]!;
}

export const MOVE_MULT = { windup: 0.62, active: 0.42, recovery: 0.78, idle: 1 } as const;

export function moveMultForPhase(phase: AttackPhase): number {
  switch (phase) {
    case 'windup': return MOVE_MULT.windup;
    case 'active': return MOVE_MULT.active;
    case 'recovery': return MOVE_MULT.recovery;
    default: return MOVE_MULT.idle;
  }
}

export function cumulativeXpForTier(tier: number): number {
  return TIER_TABLE[Math.max(0, Math.min(MAX_TIER, Math.floor(tier)))]!.xpToReach;
}

/** Resolve the tier index (0..11) and progress toward the next tier from total XP. */
export function tierFromXp(xp: number): { tier: number; into: number; need: number; progress: number } {
  let remaining = Math.max(0, xp);
  for (let t = 0; t <= MAX_TIER; t++) {
    const need = TIER_TABLE[t]!.xpToNext;
    if (t === MAX_TIER) return { tier: MAX_TIER, into: 0, need: 0, progress: 1 };
    if (remaining < need) return { tier: t, into: remaining, need, progress: need > 0 ? remaining / need : 0 };
    remaining -= need;
  }
  return { tier: MAX_TIER, into: 0, need: 0, progress: 1 };
}

export function tierUpXp(tier: number): number {
  return TIER_TABLE[Math.max(0, Math.min(MAX_TIER, Math.floor(tier)))]!.xpToNext;
}

// ── Combat formulas ──────────────────────────────────────────────────────────
export const ATTACK_COOLDOWN = 0.42;
export const ATTACK_COOLDOWN_HIGH_TIER = 0.36;
export const DASH_DISTANCE = 180;
export const DASH_DURATION = 0.16;
export const DASH_INVULN = 0.08;
/** Knockback travel distance per hit and exponential decay rate. */
export const KNOCKBACK_DISTANCE = 60;
export const KNOCKBACK_DECAY = 9;
export const COMBO_WINDOW = 4.0;
export const COMBO_BONUS_PER_STEP = 0.1;
export const COMBO_BONUS_CAP = 0.5;
/** Combo chém: 3 nhát liên tiếp trong cửa sổ 0.9s → nhát thứ 3 tầm +30%. */
export const SLASH_COMBO_WINDOW = 0.9;
export const SLASH_COMBO3_RANGE_MULT = 1.3;
export const KILL_BASE_XP = 25;
export const KILL_XP_PER_TIER = 15;
export const KILL_ORB_RATIO = 0.5;
export const KILL_ORB_MAX = 8;
export const KILL_TARGET = 15;
export const RESPAWN_DELAY = 3.0;
/** After this many seconds dead, the player may request an early respawn. */
export const RESPAWN_EARLY = 0.85;
export const RESPAWN_XP_PENALTY = 0.25;
export const DEATH_XP_RETENTION = 1 - RESPAWN_XP_PENALTY; // 0.75
export const SPAWN_INVULN = 1.0;
export const BOT_RESPAWN_DELAY = RESPAWN_DELAY;

/** Combo multiplier: +10% per combo step, capped at +50% (combo 5). */
export function comboMultiplier(combo: number): number {
  return 1 + Math.min(COMBO_BONUS_CAP, Math.max(0, combo) * COMBO_BONUS_PER_STEP);
}

/** XP for defeating a victim (0-based tier index), including combo and sudden death ×2. */
export function xpForKill(victimTier: number, killerComboAfterKill: number, suddenDeath: boolean): number {
  const base = KILL_BASE_XP + KILL_XP_PER_TIER * (victimTier + 1);
  return Math.round(base * comboMultiplier(killerComboAfterKill) * (suddenDeath ? 2 : 1));
}

// ── Pickups & arena economy ──────────────────────────────────────────────────
export const ORB_XP_MIN = 8;
export const ORB_XP_MAX = 15;
export const ORB_MAGNET_RADIUS = 155;
export const ORB_PICKUP_RADIUS = 62;
export const ORB_LIFETIME = 20;
/** Plentiful glowing XP orbs scattered across the arena. */
export const ORB_AMBIENT_TARGET = 40;
export const ORB_AMBIENT_SPAWN_INTERVAL = 0.12;
export const ORB_SUDDEN_TARGET = 52;
export const ORB_SUDDEN_SPAWN_INTERVAL = 0.07;

export const MAX_PICKUPS = 120;
export const HEAL_ORB_FRACTION = 0.35;
export const HEAL_ORB_MAX = 3;
export const ITEM_SPAWN_INTERVAL = 1.25;
export const ITEM_INITIAL_SPAWN = 10;
export const ITEM_AMBIENT_TARGET = 16;
export const EVOLVE_HEAL_FRACTION = 0.15;

// ── 20 special items / buffs ─────────────────────────────────────────────────
export const XP_BIG_VALUE = 120;
export const SHIELD_DURATION = 5;
export const FURY_DURATION = 8;
export const HASTE_DURATION = 8;
export const GIANT_BLADE_DURATION = 10;
export const LIFESTEAL_DURATION = 10;
export const FIRE_AURA_DURATION = 6;
export const SHADOW_CLONE_DURATION = 6;
export const PHOENIX_DURATION = 25;
export const STEALTH_DURATION = 4;
export const ORBITING_BLADES_DURATION = 8;

export const HASTE_MULT = 1.35;
export const FURY_MULT = 1.42;
export const FURY_ATTACK_SPEED_MULT = 1.3;
export const GIANT_BLADE_RANGE_MULT = 1.45;
export const GIANT_BLADE_ARC_MULT = 1.35;
export const LIFESTEAL_FRACTION = 0.25;

export const FIRE_AURA_RADIUS = 170;
export const FIRE_AURA_TICK = 0.5;
export const FIRE_AURA_DMG_MULT = 0.35;

export const FROST_RADIUS = 520;
export const FROST_SLOW_TIME = 4;
export const CHRONO_RADIUS = 650;
export const CHRONO_SLOW_TIME = 4;
export const SLOW_MULT = 0.5;

export const CHAIN_LIGHTNING_RANGE = 720;
export const CHAIN_LIGHTNING_TARGETS = 3;
export const CHAIN_LIGHTNING_DMG_MULT = 1.6;

export const BLACK_HOLE_RADIUS = 360;
export const BLACK_HOLE_DURATION = 4;
export const BLACK_HOLE_PULL = 460;

export const SHADOW_CLONE_DMG_MULT = 0.55;
export const SHADOW_CLONE_CD = 0.5;
export const SHADOW_CLONE_RANGE_MULT = 1.05;

export const MAGNET_RADIUS = 1150;
export const MAGNET_PULL_SPEED = 1500;

export const NOVA_RADIUS = 300;
export const NOVA_DMG_MULT = 2.2;
export const NOVA_KNOCKBACK = 1.7;

export const BLINK_DISTANCE = 420;
export const BLINK_INVULN = 0.8;

export const PHOENIX_REVIVE_FRACTION = 0.5;
export const PHOENIX_INVULN = 1.6;

export const ORBITING_BLADE_RADIUS = 52;
export const ORBITING_BLADE_SPEED = 2.8;
export const ORBITING_BLADE_DMG_MULT = 0.6;
export const ORBITING_BLADE_CD = 0.45;

export const STEALTH_DETECT_RADIUS = 120;

// ── Match lifecycle ──────────────────────────────────────────────────────────
export const COUNTDOWN_SEC = 3.0;
export const DEFAULT_MATCH_DURATION = 180;
export const SUDDEN_DEATH_DURATION = 60;
export const SUDDEN_DEATH_SHRINK = 45;
export const SUDDEN_DEATH_FINAL_RADIUS = 600;
export const SUDDEN_DEATH_DPS = 35;
export const SUDDEN_DEATH_XP_MULT = 2;
export const RESULTS_DURATION = 10;
export const SURVIVAL_LIVES = 3;

/** Collision body radius factor (player-vs-player / boundary). */
export const BODY_RADIUS_FACTOR = 0.82;

// ── EXP tiêu hao (Lướt / Tăng tốc) ──────────────────────────────────────────
/**
 * EXP là tài nguyên thứ hai (thanh vàng cam dưới HP), tách khỏi XP tiến hóa 12 cấp.
 * - Hạ gục địch +40 EXP, mỗi đòn chém trúng +10 EXP, ăn buff +15 EXP.
 * - Lướt (dash) tốn 25 EXP (cần tối thiểu 10 EXP mới bấm được).
 * - Giữ Tăng tốc (sprint) tốn 18 EXP/giây, hết EXP thì dừng ngay.
 * - Đầy EXP → lên cấp (nâng 1 bậc tiến hóa, trừ EXP, tăng maxExp +30).
 */
export const EXP_CONFIG = {
  expPerKill: 40,
  expPerHit: 10,
  expPerBuff: 15,
  maxExpBase: 100,
  maxExpPerLevel: 30,
  dashExpCost: 25,
  sprintExpPerSec: 18,
  minExpToBoost: 10,
  initialExp: 40,
} as const;

/** Hệ số tốc chạy khi giữ Tăng tốc (tiêu EXP). */
export const SPRINT_SPEED_MULT = 1.38;
/** EXP khởi đầu để người chơi mở màn có thể lướt ngay. */
export const INITIAL_EXP = EXP_CONFIG.initialExp;

/** maxExp theo bậc tiến hóa (0-based): 100 + tier * 30 → cấp 1..12: 100..430. */
export function maxExpForTier(tier: number): number {
  const t = Math.max(0, Math.min(MAX_TIER, Math.floor(tier)));
  return EXP_CONFIG.maxExpBase + t * EXP_CONFIG.maxExpPerLevel;
}

export function computeScore(kills: number, xp: number): number {
  return Math.round(kills * 1000 + xp);
}

// ── Bots ─────────────────────────────────────────────────────────────────────
export interface BotTuning {
  /** AI decision cadence in seconds. */
  thinkInterval: number;
  perceptionRadius: number;
  reactionDelay: number;
  aimErrorDeg: number;
  dodgeChance: number;
  attackRangeFactor: number;
  fleeHpRatio: number;
  orbitSpeed: number;
  targetSwitchCooldown: number;
  mistakeChance: number;
  speedMult: number;
  /** Slow "battle instinct" XP so bots keep evolving even while roaming. */
  trainingXpPerSec: number;
}

export const BOT_TUNING: Record<BotDifficulty, BotTuning> = {
  easy: { thinkInterval: 0.20, perceptionRadius: 280, reactionDelay: 0.40, aimErrorDeg: 16, dodgeChance: 0.30, attackRangeFactor: 0.92, fleeHpRatio: 0.30, orbitSpeed: 0.85, targetSwitchCooldown: 1.2, mistakeChance: 0.25, speedMult: 0.96, trainingXpPerSec: 1.2 },
  normal: { thinkInterval: 0.20, perceptionRadius: 340, reactionDelay: 0.28, aimErrorDeg: 10, dodgeChance: 0.55, attackRangeFactor: 0.95, fleeHpRatio: 0.30, orbitSpeed: 1.0, targetSwitchCooldown: 1.2, mistakeChance: 0.15, speedMult: 1.0, trainingXpPerSec: 1.8 },
  hard: { thinkInterval: 0.15, perceptionRadius: 420, reactionDelay: 0.18, aimErrorDeg: 5, dodgeChance: 0.75, attackRangeFactor: 0.97, fleeHpRatio: 0.30, orbitSpeed: 1.1, targetSwitchCooldown: 1.2, mistakeChance: 0.05, speedMult: 1.03, trainingXpPerSec: 2.6 },
};

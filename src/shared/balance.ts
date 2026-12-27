import { BASE_RADIUS, EVOLUTIONS } from './evolution';
import type { AttackPhase, BotDifficulty } from './types';

/**
 * Single source of truth for gameplay numbers.
 * Table mirrors .opencode/skills/game-balance/SKILL.md (tier index 0..11 = cấp 1..12).
 * All per-tier numbers are derived from the evolution profiles in evolution.ts.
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
  /** Hit radius used for hit detection / visuals (BASE_RADIUS × scale). */
  radius: number;
  /** Visual body scale multiplier (1.0 → 2.2). */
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
  /** Camera zoom factor relative to baseZoom (smaller = wider view). */
  cameraZoom: number;
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

const TIER_TABLE: TierBalance[] = EVOLUTIONS.map((evo, t) => {
  const cooldown = evo.attackCooldown;
  const windup = round3(cooldown * 0.33);
  const active = round3(cooldown * 0.24);
  const recovery = round3(cooldown - windup - active);
  const next = t < EVOLUTIONS.length - 1 ? EVOLUTIONS[t + 1]!.xpToReach : evo.xpToReach;
  return {
    index: t,
    xpToReach: evo.xpToReach,
    xpToNext: t < EVOLUTIONS.length - 1 ? next - evo.xpToReach : 0,
    maxHp: evo.maxHp,
    damage: evo.damage,
    moveSpeed: evo.moveSpeed,
    range: evo.attackReach,
    dashCooldown: evo.dashCooldown,
    radius: Math.round(BASE_RADIUS * evo.scale * 10) / 10,
    scale: evo.scale,
    arc: (evo.arcDeg * Math.PI) / 180,
    windup,
    active,
    recovery,
    attackCooldown: cooldown,
    dashSpeed: 180 / 0.16, // 180px over 0.16s
    dashDuration: 0.16,
    dashIFrames: 0.08,
    cameraZoom: evo.cameraZoom,
  };
});

export const TIERS: ReadonlyArray<TierBalance> = TIER_TABLE;
export const MAX_TIER = TIER_TABLE.length - 1; // 29 (cấp 30)
export const MAX_XP = TIER_TABLE[MAX_TIER]!.xpToReach;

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

/** Resolve the tier index (0..29) and progress toward the next tier from total XP. */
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
export const ATTACK_COOLDOWN = EVOLUTIONS[0]!.attackCooldown;
export const ATTACK_COOLDOWN_HIGH_TIER = EVOLUTIONS[EVOLUTIONS.length - 1]!.attackCooldown;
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
/** Plentiful glowing XP orbs scattered across the wide arena. */
export const ORB_AMBIENT_TARGET = 82;
export const ORB_AMBIENT_SPAWN_INTERVAL = 0.08;
export const ORB_SUDDEN_TARGET = 100;
export const ORB_SUDDEN_SPAWN_INTERVAL = 0.05;

export const MAX_PICKUPS = 220;
export const HEAL_ORB_FRACTION = 0.35;
export const HEAL_ORB_MAX = 3;
export const ITEM_SPAWN_INTERVAL = 0.85;
export const ITEM_INITIAL_SPAWN = 18;
export const ITEM_AMBIENT_TARGET = 28;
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
export const SUDDEN_DEATH_FINAL_RADIUS = 680;
export const SUDDEN_DEATH_DPS = 35;
export const SUDDEN_DEATH_XP_MULT = 2;
export const RESULTS_DURATION = 10;
export const SURVIVAL_LIVES = 3;

// ── Đấu Trường Vô Tận 30 Phút ───────────────────────────────────────────────
/**
 * Chế độ endless: host mô phỏng đúng 30 phút, hồi sinh vô hạn sau 2s, không mất XP/cấp,
 * bất tử 1.5s sau hồi sinh; hết giờ tổng kết rồi tự đóng phòng.
 */
export const ENDLESS = {
  durationSec: 1800,
  respawnDelay: 2.0,
  /** Có thể bấm "Hồi sinh ngay" gần như tức thì (0.25s chống bấm nhầm). */
  respawnEarly: 0.25,
  spawnInvuln: 1.5,
  warn5Min: 300,
  warn1Min: 60,
  dangerSec: 60,
  /** Thời gian hiển thị bảng tổng kết trước khi phòng tự đóng. */
  resultsCloseDelay: 6.0,
  /** Mật độ orb/buff dày hơn map thường. */
  orbTarget: 112,
  orbInterval: 0.045,
  itemTarget: 38,
  itemInterval: 0.5,
  itemInitial: 26,
  /** Bán kính vùng hồi sinh an toàn quanh tâm. */
  safeRadius: 420,
  /** Khoảng cách tối thiểu tới địch khi chọn điểm hồi sinh. */
  safeEnemyDistance: 520,
} as const;

/** Collision body radius factor (player-vs-player / boundary). */
export const BODY_RADIUS_FACTOR = 0.82;

// ── EXP tiêu hao (Lướt / Tăng tốc) ──────────────────────────────────────────
/**
 * EXP là tài nguyên thứ hai (thanh vàng cam dưới HP), tách khỏi XP tiến hóa 30 cấp.
 * - Hạ gục địch +40 EXP, mỗi đòn chém trúng +10 EXP, ăn buff +15 EXP.
 * - Lướt (dash) tốn 25 EXP (cần tối thiểu 10 EXP mới bấm được).
 * - Giữ Tăng tốc (sprint) tốn 18 EXP/giây, hết EXP thì dừng ngay.
 * - Đầy EXP → lên cấp (nâng 1 bậc tiến hóa, trừ EXP, tăng maxExp +25).
 */
export const EXP_CONFIG = {
  expPerKill: 40,
  expPerHit: 10,
  expPerBuff: 15,
  maxExpBase: 100,
  maxExpPerLevel: 25,
  dashExpCost: 25,
  sprintExpPerSec: 18,
  minExpToBoost: 10,
  initialExp: 40,
} as const;

/** Hệ số tốc chạy khi giữ Tăng tốc (tiêu EXP). */
export const SPRINT_SPEED_MULT = 1.38;
/** EXP khởi đầu để người chơi mở màn có thể lướt ngay. */
export const INITIAL_EXP = EXP_CONFIG.initialExp;

/** maxExp theo bậc tiến hóa (0-based): 100 + tier * 25 → cấp 1..30: 100..825. */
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

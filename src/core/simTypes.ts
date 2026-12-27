import type { BotTuning } from '../shared/balance';
import type { Rng } from '../shared/rng';
import type {
  AttackPhase,
  BotDifficulty,
  BuffKind,
  ClientInput,
  GameEvent,
  GameMode,
  MatchStage,
  PickupKind,
  PlayerProfile,
  RoomSettings,
} from '../shared/types';

export type BotState = 'idle' | 'farm' | 'hunt' | 'attack' | 'flee' | 'dodge';

export interface BotBrain {
  thinkTimer: number;
  targetId: string | null;
  targetSince: number;
  targetSwitchAt: number;
  reactionDelay: number;
  strafeDir: number;
  strafeTimer: number;
  orbitScale: number;
  aimErr: number;
  attackAllowed: boolean;
  mistake: boolean;
  state: BotState;
  wanderSeed: number;
  stuckTimer: number;
  unstuckTimer: number;
  unstuckAngle: number;
  lastX: number;
  lastY: number;
  dashSeq: number;
  dashPending: boolean;
  dashX: number;
  dashY: number;
  pickupId: number | null;
  xpPool: number;
  dodgeKey: string;
}

/** Internal authoritative player entity (never sent over the wire as-is). */
export interface SimPlayer {
  id: string;
  name: string;
  color: string;
  aura: string;
  bot: boolean;
  x: number;
  y: number;
  /** Measured velocity from the previous tick (used by bots to lead shots). */
  vx: number;
  vy: number;
  /** Knockback velocity, decays exponentially. */
  kx: number;
  ky: number;
  angle: number;
  /** Góc vũ khí (hướng ngắm), tách khỏi `angle` của thân. */
  weaponAngle: number;

  tier: number;
  xp: number;
  topTier: number;
  /** EXP tiêu hao cho Lướt / Tăng tốc. */
  exp: number;
  maxExp: number;
  totalExp: number;
  sprinting: boolean;
  hp: number;
  maxHp: number;
  lives: number;
  kills: number;
  deaths: number;
  /** Số lần hồi sinh thành công (mọi chế độ; endless: ngã xuống là có). */
  respawns: number;
  combo: number;
  comboTimer: number;
  bestCombo: number;
  alive: boolean;
  eliminated: boolean;
  score: number;
  deadFor: number;
  lastKillAt: number;
  lastDamagedAt: number;

  attackPhase: AttackPhase;
  attackTimer: number;
  /** Duration of the current attack phase (used for progress interpolation). */
  attackDur: number;
  attackId: number;
  attackAngle: number;
  attackDir: 1 | -1;
  /** 3 = nhát chém thứ 3 trong chuỗi combo (tầm +30%, vệt chém lớn). */
  attackCombo: number;
  /** Số nhát đã chém liên tiếp trong cửa sổ combo (0..2; reset sau nhát 3). */
  slashStreak: number;
  lastSlashAt: number;
  /** Giá trị hiển thị HUD: 0 = ẩn, 2 = Combo x2, 3 = Combo x3. */
  slashCombo: number;
  hitIds: Set<string>;

  dashTime: number;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  hitFlash: number;
  /** Evolve pop animation timer (seconds remaining) + 0..1 power. */
  evolveT: number;
  evolvePower: number;
  /** True while moving/dashing this tick (drives run animation in snapshots). */
  moving: boolean;

  /** Active timed buffs → remaining seconds. */
  buffs: Partial<Record<BuffKind, number>>;
  /** Remaining slow debuff time in seconds. */
  slow: number;
  /** Orbiting blades angle / count / per-target hit cooldowns. */
  bladeAngle: number;
  bladeCount: number;
  bladeHits: Map<string, number>;
  /** Shadow clone swing timer. */
  cloneAttackTimer: number;
  /** Hellfire aura damage accumulator. */
  fireTickTimer: number;

  input: ClientInput;
  lastDashSeq: number;
  lastSeq: number;
  botBrain: BotBrain | null;
}

export interface SimPickup {
  id: number;
  k: PickupKind;
  x: number;
  y: number;
  /** Launch velocity (cosmic magnet / black hole pull), decays over time. */
  vx: number;
  vy: number;
  v: number;
  age: number;
  life: number;
}

/** Mini black-hole field spawned by the blackHole item. */
export interface SimHole {
  id: number;
  x: number;
  y: number;
  r: number;
  left: number;
  ownerId: string;
}

/** World surface consumed by the bot AI (implemented by GameSim). */
export interface BotWorld {
  readonly players: Map<string, SimPlayer>;
  readonly pickups: Map<number, SimPickup>;
  readonly mode: GameMode;
  readonly stage: MatchStage;
  readonly elapsed: number;
  readonly safeRadius: number;
  readonly rng: Rng;
  readonly tuning: BotTuning;
  addXp(player: SimPlayer, amount: number, allowEvolve?: boolean): void;
  emit(event: GameEvent): void;
}

export interface ParticipantInfo {
  id: string;
  profile: PlayerProfile;
  bot: boolean;
}

export interface PlayerSeed {
  id: string;
  name: string;
  color: string;
  aura: string;
  bot: boolean;
}

export type { BotDifficulty, RoomSettings };

/** Shared, environment-neutral types used by the browser client and the Node server. */

export type GameMode = 'deathmatch' | 'survival' | 'endless';
/** Visual/logical arena layout; synced from host so every client renders the same map. */
export type ArenaMap = 'neon' | 'endless';
export type BotDifficulty = 'easy' | 'normal' | 'hard';
/** Bảng màu/không khí hiển thị: Cyber Neon (mặc định) hoặc Anime Pastel. */
export type VisualStyle = 'cyber' | 'pastel';
export type RoomPhase = 'lobby' | 'playing' | 'ended';
/** LOBBY → COUNTDOWN → PLAYING → SUDDEN_DEATH → RESULTS → LOBBY. */
export type MatchStage = 'countdown' | 'playing' | 'sudden-death' | 'ended';
export type AttackPhase = 'idle' | 'windup' | 'active' | 'recovery';

/** 20 special map items / buffs (see shared/items.ts for metadata). */
export type PickupKind =
  | 'xp'
  | 'xpBig'
  | 'heal'
  | 'shield'
  | 'fury'
  | 'haste'
  | 'giantBlade'
  | 'lifesteal'
  | 'frost'
  | 'fireAura'
  | 'chainLightning'
  | 'blackHole'
  | 'shadowClone'
  | 'magnet'
  | 'chrono'
  | 'novaBomb'
  | 'phoenix'
  | 'stealth'
  | 'blink'
  | 'orbitingBlades';

/** Timed player buffs synced in every snapshot and rendered in the HUD. */
export type BuffKind =
  | 'shield'
  | 'fury'
  | 'haste'
  | 'giantBlade'
  | 'lifesteal'
  | 'fireAura'
  | 'shadowClone'
  | 'phoenix'
  | 'stealth'
  | 'orbitingBlades';

export interface PlayerProfile {
  name: string;
  /** Primary body/cloak color (validated against the palette). */
  color: string;
  /** Halo / ground-circle color (validated against the palette). */
  aura: string;
  /** Google account subject (`sub`) — only kept when `verified` is true. */
  sub?: string;
  /** Verified Google email (display/diagnostics only). */
  email?: string;
  /** Verified Google avatar URL (https only, Google user content hosts). */
  avatar?: string;
  /** True only for a Google Sign-In identity confirmed by the auth module. */
  verified?: boolean;
  /** Skin preset id (reserved for synced warrior profiles). */
  skin?: string;
}

export interface RoomSettings {
  mode: GameMode;
  botCount: number;
  botDifficulty: BotDifficulty;
  durationSec: number;
}

export interface LobbyPlayer extends PlayerProfile {
  id: string;
  ready: boolean;
  isHost: boolean;
  /** Present (true) for host-controlled bots listed in the lobby. */
  isBot?: boolean;
}

export interface LobbyState {
  roomCode: string;
  hostId: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: LobbyPlayer[];
  /** Host toggle: room is listed in the public room browser (additive, default false). */
  isPublic?: boolean;
}

/** The ONLY thing a client is allowed to send to influence the simulation. */
export interface ClientInput {
  seq: number;
  moveX: number;
  moveY: number;
  /** Aim angle in radians (world space). */
  aim: number;
  attack: boolean;
  /** Monotonic counter; the host triggers one dash per new value. */
  dashSeq: number;
  /** Giữ nút Tăng tốc (tốn EXP/giây); tùy chọn để tương thích ngược. */
  sprint?: boolean;
}

/** Alias kept for the shared contract naming. */
export type InputFrame = ClientInput;

export interface PickupSnapshot {
  id: number;
  k: PickupKind;
  x: number;
  y: number;
  /** XP value for `xp` / `xpBig` pickups; unused for other kinds. */
  v: number;
}

/** Mini black-hole field spawned by the blackHole item. */
export interface HoleSnapshot {
  id: number;
  x: number;
  y: number;
  /** Pull radius in world px. */
  r: number;
  /** Remaining lifetime in seconds. */
  left: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  color: string;
  aura: string;
  bot: boolean;
  tier: number;
  xp: number;
  hp: number;
  maxHp: number;
  lives: number;
  kills: number;
  deaths: number;
  combo: number;
  /** 0 = không có combo chém, 2/3 = số nhát liên tiếp (HUD "Combo x2/x3"). */
  slashCombo?: number;
  /** EXP tiêu hao (thanh vàng cam) cho Lướt / Tăng tốc. */
  exp?: number;
  maxExp?: number;
  totalExp?: number;
  /** Đang giữ tăng tốc (tốn EXP mỗi giây). */
  sprinting?: boolean;
  /** Góc vũ khí riêng, tách khỏi hướng thân (body angle) để vừa chạy vừa chém. */
  weaponAngle?: number;
  alive: boolean;
  score: number;
  x: number;
  y: number;
  angle: number;
  atk: AttackPhase;
  /** 0..1 progress inside the current attack phase. */
  atkProg: number;
  atkAngle: number;
  atkDir: 1 | -1;
  dashActive: boolean;
  /** Last input sequence applied by the host (0 for bots / before any input). */
  ack: number;
  invuln: boolean;
  hit: boolean;
  /** Active timed buffs → remaining seconds (omitted when 0). */
  buffs: Partial<Record<BuffKind, number>>;
  /** Remaining slow debuff time in seconds (frost / chrono). */
  slow: number;
  /** Remaining dash cooldown in seconds. */
  dashCd: number;
  /** Seconds elapsed since death (0 when alive). */
  deadFor: number;
  /** Seconds until automatic respawn (0 when alive or eliminated). */
  respawnIn: number;
  /** True when the fighter has no lives left (survival mode). */
  eliminated: boolean;
  /** Highest tier index reached during this match. */
  topTier: number;
  /** Highest kill streak reached during this match. */
  bestCombo: number;
  /** Visual body scale of the current evolution tier (1.0 → 2.2). */
  scale?: number;
  /** True while the player is actively moving / dashing (drives run animation). */
  moving?: boolean;
  /** Remaining seconds of the evolve pop animation (omitted when 0). */
  evolveT?: number;
  /** 0..1 power of the evolve pop (higher for merged multi-level jumps). */
  evolvePower?: number;
}

export type ShockKind =
  | 'evolve'
  | 'death'
  | 'spawn'
  | 'nova'
  | 'frost'
  | 'fire'
  | 'phoenix'
  | 'blink'
  | 'pickup'
  | 'blade'
  | 'lightning';

export type GameEvent =
  | {
    e: 'slash'; id: string; x: number; y: number; angle: number; dir: 1 | -1; tier: number;
    color: string; aura: string; range?: number; arc?: number; clone?: boolean;
    /** 2 = đòn thứ 2, 3 = đòn thứ 3 trong chuỗi combo chém (vệt chém lớn hơn). */
    combo?: number;
  }
  | {
    e: 'hit'; x: number; y: number; angle: number; dmg: number; heavy: boolean; by: string;
    target: string; color: string; tier: number; heal?: number;
  }
  | { e: 'dash'; id: string; x: number; y: number; angle: number; tier: number; color: string; aura: string }
  | {
    e: 'evolve'; id: string; x: number; y: number; tier: number; name: string; color: string; aura: string;
    /** Tier before this evolution (multi-level XP jumps are merged into one event). */
    fromTier?: number;
    /** Number of tiers gained at once (omitted when 1). */
    merged?: number;
  }
  | { e: 'death'; id: string; x: number; y: number; tier: number; color: string; aura: string; killerId: string; killerName: string }
  | { e: 'respawn'; id: string; x: number; y: number; tier: number; color: string; aura: string }
  | { e: 'pickup'; x: number; y: number; kind: PickupKind; by: string; color: string; v?: number }
  | { e: 'shock'; x: number; y: number; radius: number; color: string; kind: ShockKind }
  | { e: 'lightning'; x: number; y: number; pts: number[]; color: string; aura: string }
  | { e: 'blink'; id: string; x0: number; y0: number; x: number; y: number; tier: number; color: string; aura: string }
  | { e: 'phoenix'; id: string; x: number; y: number; tier: number; color: string; aura: string }
  /** Tiêu EXP (lướt/tăng tốc) hoặc bị từ chối vì thiếu EXP; `amount` dương = đã tiêu. */
  | { e: 'exp'; kind: 'spend' | 'deny' | 'levelup'; id: string; x: number; y: number; amount: number; level?: number; color?: string; aura?: string };

export interface MatchResult {
  rank: number;
  id: string;
  name: string;
  color: string;
  aura: string;
  isBot: boolean;
  tier: number;
  topTier: number;
  kills: number;
  deaths: number;
  /** Số lần hồi sinh (endless: đếm mọi lần ngã xuống rồi trở lại sàn đấu). */
  respawns: number;
  bestCombo: number;
  xp: number;
  score: number;
  lives: number;
  eliminated: boolean;
}

export interface Snapshot {
  tick: number;
  stage: MatchStage;
  mode: GameMode;
  /** Arena layout selected by the host from the mode (additive, clients default to 'neon'). */
  map: ArenaMap;
  timeLeft: number;
  duration: number;
  elapsed: number;
  /** Countdown seconds remaining during the COUNTDOWN stage, else 0. */
  countdown: number;
  /** Current safe-zone radius (shrinks during SUDDEN_DEATH). */
  safeRadius: number;
  /** Seconds remaining in SUDDEN_DEATH (0 outside that stage). */
  suddenLeft: number;
  players: PlayerSnapshot[];
  pickups: PickupSnapshot[];
  holes: HoleSnapshot[];
  events: GameEvent[];
  results: MatchResult[] | null;
}

/** Compact per-tick input + one-shot actions recorded by RoomAuthority. */
export interface StoredInput {
  moveX: number;
  moveY: number;
  aim: number;
  attack: boolean;
  dashSeq: number;
  sprint?: boolean;
}

export interface ResultSummary {
  score: number;
  kills: number;
  tier: number;
  elapsed: number;
  rank: number;
}

/** Local UI-facing error codes. */
export type NetErrorCode =
  | 'ROOM_FULL'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_CLOSED'
  | 'CONNECTION_FAILED'
  | 'SIGNALING_FAILED'
  | 'INVALID_ROOM'
  | 'TIMEOUT'
  | 'SERVER_ERROR';

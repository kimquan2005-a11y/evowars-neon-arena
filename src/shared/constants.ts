import type { BotDifficulty, GameMode, PlayerProfile, RoomSettings } from './types';

export const GAME_TITLE = 'EVOWARS';
export const GAME_SUBTITLE = 'NEON ARENA';

// ── Simulation / networking ──────────────────────────────────────────────────
export const FIXED_DT = 1 / 30;
export const TICK_RATE = 30;
export const INPUT_SEND_HZ = 30;
/** Snapshots are broadcast every 2 sim ticks → 15 Hz, interpolated at 60 FPS. */
export const SNAPSHOT_EVERY_TICKS = 2;
export const SNAPSHOT_HZ = TICK_RATE / SNAPSHOT_EVERY_TICKS;
export const INTERP_DELAY_MS = 110;
export const PING_INTERVAL_MS = 1500;
export const DISCONNECT_TIMEOUT_MS = 4500;
export const PEER_RECONNECT_GRACE_MS = 10000;

export const ARENA_RADIUS = 2500;
export const MAX_HUMANS = 8;
export const MAX_BOTS = 7;
export const MAX_PARTICIPANTS = 8;

export const ROOM_CODE_LENGTH = 5;
/** 32 chars: A-Z without I/O + 2-9 without 0/1 → 32^5 ≈ 33.5M codes. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;
export const PEER_ID_PREFIX = 'evo';

// ── Performance budgets ──────────────────────────────────────────────────────
export const PARTICLE_BUDGET = { desktop: 600, mobile: 250 } as const;
export const AMBIENT_EMBER_BUDGET = { desktop: 40, mobile: 16 } as const;
export const FX_CAPS = {
  slashArc: 24,
  afterimage: 28,
  floatingText: 48,
  shockwave: 24,
  hitSpark: 10,
  deathBurst: 40,
  dashSpark: 24,
  evolveSpark: 30,
} as const;

/** Energy pylons inside the wide arena (inner sanctuary + outer bastion circle obstacles). */
export const PYLONS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 820, y: 820, r: 72 },
  { x: -820, y: 820, r: 72 },
  { x: -820, y: -820, r: 72 },
  { x: 820, y: -820, r: 72 },
  { x: 1640, y: 0, r: 76 },
  { x: -1640, y: 0, r: 76 },
  { x: 0, y: 1640, r: 76 },
  { x: 0, y: -1640, r: 76 },
];

// ── Palette / profiles (mirrors src/render/palette.ts) ───────────────────────
export interface ColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const COLOR_PRESETS: ReadonlyArray<ColorPreset> = [
  { id: 'cyan', label: 'Băng Lam', hex: '#3ef2ff' },
  { id: 'magenta', label: 'Hồng Neon', hex: '#ff3ea5' },
  { id: 'violet', label: 'Tím Hư Không', hex: '#9b5cff' },
  { id: 'ember', label: 'Hỏa Quang', hex: '#ffb347' },
  { id: 'toxic', label: 'Độc Lục', hex: '#7cff6b' },
  { id: 'blood', label: 'Huyết Nguyệt', hex: '#ff3b5c' },
  { id: 'ice', label: 'Bạch Tinh', hex: '#cfe9ff' },
  { id: 'gold', label: 'Kim Diệu', hex: '#ffd166' },
];

export const AURA_PRESETS: ReadonlyArray<ColorPreset> = [
  { id: 'a-cyan', label: 'Lam Quang', hex: '#3ef2ff' },
  { id: 'a-magenta', label: 'Hồng Quang', hex: '#ff3ea5' },
  { id: 'a-violet', label: 'Tử Quang', hex: '#9b5cff' },
  { id: 'a-ember', label: 'Hỏa Quang', hex: '#ffb347' },
  { id: 'a-toxic', label: 'Lục Quang', hex: '#7cff6b' },
  { id: 'a-blood', label: 'Huyết Quang', hex: '#ff3b5c' },
];

export const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Hiệp Sĩ',
  color: COLOR_PRESETS[0]!.hex,
  aura: AURA_PRESETS[0]!.hex,
};

export const DEFAULT_SETTINGS: RoomSettings = {
  mode: 'deathmatch',
  botCount: 5,
  botDifficulty: 'normal',
  durationSec: 180,
};

export const DURATION_OPTIONS = [120, 180, 300, 480, 600] as const;
export const MIN_DURATION = 120;
export const MAX_DURATION = 600;
/** Thời lượng cố định của Đấu Trường Vô Tận (30 phút, host-authoritative). */
export const ENDLESS_DURATION = 1800;
export const GAME_MODES: ReadonlyArray<GameMode> = ['deathmatch', 'survival', 'endless'];

export const MODE_LABELS: Record<GameMode, { label: string; hint: string; tag?: string }> = {
  deathmatch: {
    label: 'Tử Chiến',
    hint: 'Hồi sinh sau 3s. Hết giờ vào Sudden Death (XP ×2, vòng bo co). Chạm 15 kill hoặc dẫn đầu khi kết thúc để thắng.',
  },
  survival: {
    label: 'Sinh Tồn',
    hint: 'Mỗi chiến binh có 3 mạng. Hết mạng là bị loại. Người trụ lại cuối cùng thắng.',
  },
  endless: {
    label: 'Vô Tận 30 Phút',
    tag: 'MAP MỚI',
    hint: 'Đấu trường riêng rộng lớn, hồi sinh vô hạn sau 2 giây, giữ nguyên cấp tiến hóa và XP. Đánh liên tục 30 phút — hết giờ tổng kết và phòng tự đóng.',
  },
};

export const DIFFICULTY_LABELS: Record<BotDifficulty, string> = {
  easy: 'Dễ',
  normal: 'Thường',
  hard: 'Khó',
};

export const BOT_NAMES: ReadonlyArray<string> = [
  'Imp Bot', 'Cat Bot', 'Bunny Bot', 'Knight Bot', 'Assassin Bot', 'Samurai Bot', 'Sage Bot', 'Holy Bot',
  'Reaper Bot', 'Dragon Bot', 'Phoenix Bot', 'God Bot', 'Hắc Lang', 'Xích Diệm', 'Băng Vũ', 'Lôi Đình',
  'Ám Nguyệt', 'Huyết Ảnh', 'Thiết Sơn', 'Cuồng Phong', 'U Linh', 'Hỏa Kỳ Lân', 'Tinh Vân', 'Dạ Xoa',
  'Bạch Hổ', 'Huyền Vũ', 'Chu Tước', 'Thanh Long', 'Ma Đồng', 'Tử Điện', 'Hư Không', 'Ngọc Diện',
  'Cô Hồn', 'Sát Thần', 'Thần Cơ', 'Lãng Tử', 'Hồ Yêu', 'Kim Cang', 'La Sát', 'Nghịch Thiên',
];

// ── Helpers ──────────────────────────────────────────────────────────────────
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/** Normalize to (-PI, PI]. */
export function normAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  else if (r <= -Math.PI) r += Math.PI * 2;
  return r;
}

/** Shortest signed delta from angle a to angle b. */
export function angleDiff(a: number, b: number): number {
  return normAngle(b - a);
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDiff(a, b) * t;
}

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export const round1 = (v: number): number => Math.round(v * 10) / 10;
export const round2 = (v: number): number => Math.round(v * 100) / 100;
export const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Cryptographically strong room code from the 32-char alphabet (5 random bytes & 31). */
export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i]! & 31];
  }
  return code;
}

/** Random 6-char base36 suffix for PeerJS ids / player ids (crypto when available). */
export function randomBase36(length = 6): string {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) out += chars[bytes[i]! % 36];
  return out;
}

export function generateClientId(): string {
  return `p_${randomBase36(6)}`;
}

export function sanitizeRoomCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_RE.test(code);
}

const COLOR_SET = new Set(COLOR_PRESETS.map((c) => c.hex.toLowerCase()));
const AURA_SET = new Set(AURA_PRESETS.map((c) => c.hex.toLowerCase()));

// ── Google identity fields (validated before they ever reach UI/network) ─────
export const DEFAULT_SKIN = 'chibi';
const SKIN_RE = /^[a-z0-9_-]{1,24}$/;
const SUB_RE = /^[A-Za-z0-9_-]{1,64}$/;
const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,120}$/;
/** Google account avatars are served from lh3–lh6.googleusercontent.com over HTTPS. */
const AVATAR_HOST_RE = /^lh[3-6]\.googleusercontent\.com$/i;

export function sanitizeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s || s.length > 360) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return '';
    if (!AVATAR_HOST_RE.test(u.hostname)) return '';
    if (u.username || u.password) return '';
    return u.toString();
  } catch {
    return '';
  }
}

export function sanitizeDisplayName(raw: unknown, maxLen = 16): string {
  return String(raw ?? '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeProfile(raw: unknown, fallbackIndex = 0): PlayerProfile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PlayerProfile>;
  let name = sanitizeDisplayName(r.name, 16);
  if (!name) name = `Hiệp Sĩ ${1 + (fallbackIndex % 99)}`;
  const c = String(r.color ?? '').toLowerCase();
  const a = String(r.aura ?? '').toLowerCase();
  const skinRaw = typeof r.skin === 'string' ? r.skin.trim() : '';
  const profile: PlayerProfile = {
    name,
    color: COLOR_SET.has(c) ? c : COLOR_PRESETS[fallbackIndex % COLOR_PRESETS.length]!.hex,
    aura: AURA_SET.has(a) ? a : AURA_PRESETS[fallbackIndex % AURA_PRESETS.length]!.hex,
    skin: SKIN_RE.test(skinRaw) ? skinRaw : DEFAULT_SKIN,
  };
  // Google identity fields are only kept for explicitly verified profiles.
  if (r.verified === true) {
    const sub = typeof r.sub === 'string' ? r.sub.trim() : '';
    if (SUB_RE.test(sub)) {
      profile.sub = sub;
      profile.verified = true;
      const email = typeof r.email === 'string' ? r.email.trim() : '';
      if (EMAIL_RE.test(email) && email.length <= 120) profile.email = email;
      const avatar = sanitizeAvatarUrl(r.avatar);
      if (avatar) profile.avatar = avatar;
    }
  }
  return profile;
}

export function sanitizeSettings(raw: unknown, fallback: RoomSettings = DEFAULT_SETTINGS): RoomSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<RoomSettings>;
  const mode: GameMode =
    r.mode === 'survival' || r.mode === 'deathmatch' || r.mode === 'endless' ? r.mode : fallback.mode;
  const botDifficulty: BotDifficulty =
    r.botDifficulty === 'easy' || r.botDifficulty === 'hard' || r.botDifficulty === 'normal'
      ? r.botDifficulty
      : fallback.botDifficulty;
  const bc = Number(r.botCount);
  const botCount = Number.isFinite(bc) ? clamp(Math.round(bc), 0, MAX_BOTS) : fallback.botCount;
  const ds = Number(r.durationSec);
  let durationSec = fallback.durationSec;
  if (Number.isFinite(ds)) {
    // Snap to the nearest offered duration so UI/host/server always agree.
    durationSec = DURATION_OPTIONS.reduce(
      (best, opt) => (Math.abs(opt - ds) < Math.abs(best - ds) ? opt : best),
      DURATION_OPTIONS[0],
    );
  }
  // Endless luôn khoá 30:00 bất kể client gửi gì (host vẫn là nơi quyết định cuối cùng).
  if (mode === 'endless') durationSec = ENDLESS_DURATION;
  return { mode, botCount, botDifficulty, durationSec };
}

/** MM:SS (phút luôn 2 chữ số) — đồng hồ trận đấu hiển thị giống nhau trên mọi thiết bị. */
export function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m.toString().padStart(2, '0')}:${r.toString().padStart(2, '0')}`;
}

export function formatDurationLabel(sec: number): string {
  if (sec < 60) return `${sec} giây`;
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return r === 0 ? `${m} phút` : `${m} phút ${r}s`;
}

/** Pick a random preset color not currently used, if possible. */
export function pickUnusedColor(used: Iterable<string>, salt = 0): string {
  const taken = new Set(Array.from(used, (c) => c.toLowerCase()));
  const prefs = COLOR_PRESETS;
  for (let i = 0; i < prefs.length; i++) {
    const hex = prefs[(i + salt) % prefs.length]!.hex;
    if (!taken.has(hex.toLowerCase())) return hex;
  }
  return prefs[salt % prefs.length]!.hex;
}

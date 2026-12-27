import {
  DEFAULT_PROFILE, isValidRoomCode, sanitizeProfile, sanitizeRoomCode,
} from '../shared/constants';
import type { PlayerProfile, VisualStyle } from '../shared/types';

export interface BestScore {
  score: number;
  kills: number;
  tier: number;
  rank: number;
  mode: string;
  at: number;
}

export interface PersistedSettings {
  profile: PlayerProfile;
  muted: boolean;
  /** Optional Socket.io server URL; empty = pure P2P mode. */
  serverUrl: string;
  touchControls: 'auto' | 'on' | 'off';
  /** Bảng màu/không khí hiển thị đã chọn (Cyber Neon mặc định / Anime Pastel). */
  visualStyle: VisualStyle;
  best: BestScore | null;
}

const KEY = 'evowars.settings.v1';

const DEFAULTS: PersistedSettings = {
  profile: { ...DEFAULT_PROFILE },
  muted: false,
  serverUrl: '',
  touchControls: 'auto',
  visualStyle: 'cyber',
  best: null,
};

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function loadSettings(): PersistedSettings {
  let raw: unknown = null;
  try {
    const text = window.localStorage.getItem(KEY);
    if (text) raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return { ...DEFAULTS, profile: { ...DEFAULTS.profile } };
  const r = raw as Record<string, unknown>;
  const profile = sanitizeProfile(r.profile ?? DEFAULTS.profile, 0);
  const touch = r.touchControls === 'on' || r.touchControls === 'off' ? r.touchControls : 'auto';
  const visualStyle: VisualStyle = r.visualStyle === 'pastel' ? 'pastel' : 'cyber';
  let best: BestScore | null = null;
  if (r.best && typeof r.best === 'object') {
    const b = r.best as Record<string, unknown>;
    const score = num(b.score, -1);
    if (score >= 0) {
      best = {
        score: Math.floor(score),
        kills: Math.max(0, Math.floor(num(b.kills))),
        tier: Math.max(0, Math.floor(num(b.tier))),
        rank: Math.max(1, Math.floor(num(b.rank, 1))),
        mode: str(b.mode, 'deathmatch'),
        at: num(b.at),
      };
    }
  }
  return {
    profile,
    muted: r.muted === true,
    serverUrl: str(r.serverUrl).trim().slice(0, 300),
    touchControls: touch,
    visualStyle,
    best,
  };
}

export function saveSettings(s: PersistedSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage may be blocked (private mode / quota) — settings stay in memory */
  }
}

/** Read `#room=CODE` (preferred invite link) or legacy `?room=CODE`, if valid. */
export function getInviteCodeFromUrl(): string {
  try {
    const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
    if (hash) {
      const fromHash = sanitizeRoomCode(new URLSearchParams(hash).get('room'));
      if (isValidRoomCode(fromHash)) return fromHash;
    }
    const fromQuery = sanitizeRoomCode(new URLSearchParams(window.location.search).get('room'));
    return isValidRoomCode(fromQuery) ? fromQuery : '';
  } catch {
    return '';
  }
}

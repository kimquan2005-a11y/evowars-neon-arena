import { DEFAULT_PROFILE, DEFAULT_SKIN, sanitizeDisplayName, sanitizeProfile } from '../shared/constants';
import type { PlayerProfile } from '../shared/types';

/**
 * Synced warrior profile per identity. `LocalProfileAdapter` persists to
 * localStorage today; a future Supabase/Firebase adapter only needs to
 * implement this same async interface (keyed by Google `sub`).
 */
export interface WarriorStats {
  /** Highest evolution tier index reached (0-based: 0 = Neon Sprite … 29 = Neon Sovereign). */
  highestTier: number;
  totalKills: number;
  matchesPlayed: number;
}

export interface WarriorRecord {
  version: 1;
  displayName: string;
  color: string;
  aura: string;
  skin: string;
  stats: WarriorStats;
  updatedAt: number;
}

export interface ProfileAdapter {
  readonly id: string;
  load(ownerKey: string): Promise<WarriorRecord | null>;
  save(ownerKey: string, record: WarriorRecord): Promise<void>;
  remove(ownerKey: string): Promise<void>;
}

export const GUEST_OWNER_KEY = 'guest';
export const PROFILE_STORAGE_KEY = 'evowars.warriorProfiles.v1';
export const MAX_TIER_INDEX = 29;

/** Owner key used by every profile adapter: verified Google `sub` or the local guest bucket. */
export function ownerKeyForSub(sub: string | undefined | null): string {
  return sub ? `google:${sub}` : GUEST_OWNER_KEY;
}

export function createDefaultStats(): WarriorStats {
  return { highestTier: 0, totalKills: 0, matchesPlayed: 0 };
}

export function createWarriorRecord(profile?: Partial<PlayerProfile>): WarriorRecord {
  const clean = sanitizeProfile({ ...DEFAULT_PROFILE, ...profile }, 0);
  return {
    version: 1,
    displayName: clean.name,
    color: clean.color,
    aura: clean.aura,
    skin: clean.skin ?? DEFAULT_SKIN,
    stats: createDefaultStats(),
    updatedAt: Date.now(),
  };
}

function nonNegInt(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fallback;
  return n < 0 ? 0 : n;
}

/** Validate an untrusted record coming from storage or a future cloud adapter. */
export function sanitizeWarriorRecord(raw: unknown): WarriorRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const displayName = sanitizeDisplayName(r.displayName, 16) || DEFAULT_PROFILE.name;
  const clean = sanitizeProfile({ color: r.color, aura: r.aura, skin: r.skin }, 0);
  const statsRaw = r.stats && typeof r.stats === 'object' ? (r.stats as Record<string, unknown>) : {};
  const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0;
  return {
    version: 1,
    displayName,
    color: clean.color,
    aura: clean.aura,
    skin: clean.skin ?? DEFAULT_SKIN,
    stats: {
      highestTier: Math.min(MAX_TIER_INDEX, nonNegInt(statsRaw.highestTier)),
      totalKills: nonNegInt(statsRaw.totalKills),
      matchesPlayed: nonNegInt(statsRaw.matchesPlayed),
    },
    updatedAt,
  };
}

/** Apply a warrior record onto a profile, keeping verified Google identity fields. */
export function applyRecordToProfile(base: PlayerProfile, record: WarriorRecord | null): PlayerProfile {
  const merged: PlayerProfile = {
    ...base,
    name: record ? record.displayName : base.name,
    color: record ? record.color : base.color,
    aura: record ? record.aura : base.aura,
    skin: record ? record.skin : base.skin ?? DEFAULT_SKIN,
  };
  return sanitizeProfile(merged, 0);
}

/** localStorage profile adapter (per-owner-key JSON map). Never throws on blocked storage. */
export class LocalProfileAdapter implements ProfileAdapter {
  readonly id = 'local';
  private readonly storageKey: string;

  constructor(storageKey = PROFILE_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  private readAll(): Record<string, unknown> {
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      /* corrupted or blocked storage → treat as empty */
    }
    return {};
  }

  private writeAll(map: Record<string, unknown>): void {
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(map));
    } catch {
      /* quota / private mode — record stays in memory only */
    }
  }

  load(ownerKey: string): Promise<WarriorRecord | null> {
    const all = this.readAll();
    const record = sanitizeWarriorRecord(all[ownerKey]);
    return Promise.resolve(record);
  }

  save(ownerKey: string, record: WarriorRecord): Promise<void> {
    const clean = sanitizeWarriorRecord({ ...record, updatedAt: Date.now() });
    if (!clean) return Promise.resolve();
    const all = this.readAll();
    all[ownerKey] = clean;
    this.writeAll(all);
    return Promise.resolve();
  }

  remove(ownerKey: string): Promise<void> {
    const all = this.readAll();
    if (ownerKey in all) {
      delete all[ownerKey];
      this.writeAll(all);
    }
    return Promise.resolve();
  }
}

/** Default adapter factory — swap here when cloud sync (Supabase/Firebase) is added. */
export function createProfileAdapter(): ProfileAdapter {
  return new LocalProfileAdapter();
}

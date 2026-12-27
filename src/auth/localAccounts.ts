import { sanitizeDisplayName } from '../shared/constants';

/**
 * Device-local game accounts (no server): username + password hash stored in
 * localStorage so players can log in and keep a per-account warrior profile on
 * this browser. Google Sign-In remains the optional cross-device identity; this
 * is the zero-setup fallback so "account login" works on a static deploy.
 *
 * Passwords are salted + hashed (PBKDF2-SHA256 when WebCrypto is available).
 * This is convenience separation for a local game profile, not server-grade auth.
 */

export const LOCAL_ACCOUNTS_KEY = 'evowars.accounts.v1';
export const LOCAL_SESSION_KEY = 'evowars.local.session.v1';
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 16;
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 64;
export const USERNAME_PATTERN = /^[a-z0-9._]+$/;

const PBKDF2_ITERATIONS = 60_000;
const SALT_BYTES = 16;
const HASH_SCHEME_PBKDF2 = 'pbkdf2-sha256';
const HASH_SCHEME_FALLBACK = 'fallback-v1';

export interface LocalAccountPublic {
  username: string;
  displayName: string;
  createdAt: number;
}

interface StoredAccount extends LocalAccountPublic {
  salt: string;
  hash: string;
  scheme: string;
  iterations: number;
}

export type LocalAuthResult =
  | { ok: true; account: LocalAccountPublic }
  | { ok: false; error: string };

/** Profile adapter owner key for a device-local account. */
export function localOwnerKey(username: string): string {
  return `local:${username.toLowerCase()}`;
}

export function normalizeUsername(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

/** Returns a Vietnamese validation error, or null when the username is valid. */
export function validateUsername(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (u.length < USERNAME_MIN || u.length > USERNAME_MAX) {
    return `Tên đăng nhập cần ${USERNAME_MIN}–${USERNAME_MAX} ký tự.`;
  }
  if (!USERNAME_PATTERN.test(u)) {
    return 'Tên đăng nhập chỉ gồm chữ thường không dấu, số, dấu chấm hoặc gạch dưới (a–z, 0–9, . _).';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  const p = String(password ?? '');
  if (p.length < PASSWORD_MIN || p.length > PASSWORD_MAX) {
    return `Mật khẩu cần từ ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự.`;
  }
  if (p.trim().length === 0) return 'Mật khẩu không được chỉ toàn khoảng trắng.';
  return null;
}

// ── Storage ──────────────────────────────────────────────────────────────────
function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function sanitizeStoredAccount(raw: unknown): StoredAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const username = typeof r.username === 'string' ? normalizeUsername(r.username) : '';
  if (validateUsername(username) !== null) return null;
  const salt = typeof r.salt === 'string' ? r.salt : '';
  const hash = typeof r.hash === 'string' ? r.hash : '';
  const scheme = typeof r.scheme === 'string' ? r.scheme : '';
  if (!salt || !hash || !scheme) return null;
  if (b64ToBytes(salt) === null) return null;
  const iterations = typeof r.iterations === 'number' && Number.isFinite(r.iterations)
    ? Math.min(500_000, Math.max(1_000, Math.floor(r.iterations)))
    : PBKDF2_ITERATIONS;
  const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? Math.floor(r.createdAt) : 0;
  const displayName = sanitizeDisplayName(r.displayName, 16) || sanitizeDisplayName(username, 16) || 'Chiến binh';
  return { username, displayName, salt, hash, scheme, iterations, createdAt };
}

function readAccounts(): Record<string, StoredAccount> {
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, StoredAccount> = {};
    for (const value of Object.values(parsed as Record<string, unknown>)) {
      const acc = sanitizeStoredAccount(value);
      if (acc) out[acc.username] = acc;
    }
    return out;
  } catch {
    return {};
  }
}

function writeAccounts(map: Record<string, StoredAccount>): boolean {
  try {
    window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

function toPublic(acc: StoredAccount): LocalAccountPublic {
  return { username: acc.username, displayName: acc.displayName, createdAt: acc.createdAt };
}

// ── Password hashing ─────────────────────────────────────────────────────────
function subtleAvailable(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.subtle.importKey === 'function';
}

function fallbackHash(password: string, salt: string, iterations: number): string {
  // Deterministic non-crypto fallback for insecure contexts (e.g. LAN HTTP) where SubtleCrypto is absent.
  const input = `${salt}:${password}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  const rounds = Math.min(iterations, 4_000);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < input.length; i++) {
      const c = input.charCodeAt(i) + r;
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i + 1), 0x85ebca6b);
      h3 = Math.imul(h3 ^ (c << 1), 0xc2b2ae35);
      h4 = Math.imul(h4 ^ (c + r + 7), 0x27d4eb2f);
    }
  }
  return [h1, h2, h3, h4].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

async function deriveHash(
  password: string,
  saltB64: string,
  iterations: number,
  scheme: string,
): Promise<string | null> {
  if (scheme === HASH_SCHEME_PBKDF2) {
    if (!subtleAvailable()) return null;
    const salt = b64ToBytes(saltB64);
    if (!salt) return null;
    try {
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
        key,
        256,
      );
      return bytesToB64(new Uint8Array(bits));
    } catch {
      return null;
    }
  }
  if (scheme === HASH_SCHEME_FALLBACK) return fallbackHash(password, saltB64, iterations);
  return null;
}

function randomSalt(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytesToB64(bytes);
}

function hashesEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ── Session ──────────────────────────────────────────────────────────────────
export function loadLocalSession(): LocalAccountPublic | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const r = parsed as Record<string, unknown>;
    const username = typeof r.username === 'string' ? normalizeUsername(r.username) : '';
    const acc = readAccounts()[username];
    return acc ? toPublic(acc) : null;
  } catch {
    return null;
  }
}

export function saveLocalSession(account: LocalAccountPublic): void {
  try {
    window.localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify({ username: account.username, signedInAt: Date.now() }));
  } catch {
    /* storage blocked — session stays in memory for this tab */
  }
}

export function clearLocalSession(): void {
  try {
    window.localStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

// ── Public API ───────────────────────────────────────────────────────────────
export async function registerLocalAccount(usernameRaw: string, password: string): Promise<LocalAuthResult> {
  const username = normalizeUsername(usernameRaw);
  const nameErr = validateUsername(username);
  if (nameErr) return { ok: false, error: nameErr };
  const passErr = validatePassword(password);
  if (passErr) return { ok: false, error: passErr };

  const accounts = readAccounts();
  if (accounts[username]) {
    return { ok: false, error: 'Tên đăng nhập này đã có trên thiết bị. Hãy chọn tên khác hoặc bấm Đăng nhập.' };
  }

  const salt = randomSalt();
  const scheme = subtleAvailable() ? HASH_SCHEME_PBKDF2 : HASH_SCHEME_FALLBACK;
  const iterations = scheme === HASH_SCHEME_PBKDF2 ? PBKDF2_ITERATIONS : 2_000;
  let hash = await deriveHash(password, salt, iterations, scheme);
  // If SubtleCrypto threw at runtime, fall back to the JS hash so registration still works.
  if (hash === null) {
    hash = fallbackHash(password, salt, 2_000);
    const account: StoredAccount = {
      username,
      displayName: sanitizeDisplayName(username, 16) || 'Chiến binh',
      createdAt: Date.now(),
      salt,
      hash,
      scheme: HASH_SCHEME_FALLBACK,
      iterations: 2_000,
    };
    accounts[username] = account;
    if (!writeAccounts(accounts)) {
      return { ok: false, error: 'Trình duyệt đang chặn lưu trữ — không thể tạo tài khoản trên thiết bị này.' };
    }
    const pub = toPublic(account);
    saveLocalSession(pub);
    return { ok: true, account: pub };
  }

  const account: StoredAccount = {
    username,
    displayName: sanitizeDisplayName(username, 16) || 'Chiến binh',
    createdAt: Date.now(),
    salt,
    hash,
    scheme,
    iterations,
  };
  accounts[username] = account;
  if (!writeAccounts(accounts)) {
    return { ok: false, error: 'Trình duyệt đang chặn lưu trữ — không thể tạo tài khoản trên thiết bị này.' };
  }
  const pub = toPublic(account);
  saveLocalSession(pub);
  return { ok: true, account: pub };
}

export async function loginLocalAccount(usernameRaw: string, password: string): Promise<LocalAuthResult> {
  const username = normalizeUsername(usernameRaw);
  if (!username) return { ok: false, error: 'Nhập tên đăng nhập của bạn.' };
  if (!password) return { ok: false, error: 'Nhập mật khẩu của bạn.' };

  const account = readAccounts()[username];
  if (!account) return { ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' };

  const hash = await deriveHash(password, account.salt, account.iterations, account.scheme);
  if (hash === null || !hashesEqual(hash, account.hash)) {
    return { ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' };
  }
  const pub = toPublic(account);
  saveLocalSession(pub);
  return { ok: true, account: pub };
}

export function logoutLocalAccount(): void {
  clearLocalSession();
}

/**
 * Google Sign-In (Google Identity Services) for EvoWars: Neon Arena.
 *
 * Only the public OAuth *Client ID* (`VITE_GOOGLE_CLIENT_ID`) is ever used.
 * The GIS script returns a signed JWT credential; we decode + check its public
 * claims (issuer, audience, expiry, subject) and keep the session locally under
 * a dedicated key. No client secret exists in the bundle.
 */

export interface GoogleIdentity {
  sub: string;
  name: string;
  email: string;
  picture: string;
  emailVerified: boolean;
}

export interface GoogleAuthSession {
  user: GoogleIdentity;
  signedInAt: number;
}

/** Dedicated localStorage key for the persisted Google session. */
export const GOOGLE_SESSION_KEY = 'evowars.google.session.v1';
export const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client';

const ALLOWED_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const SUB_RE = /^[A-Za-z0-9_-]{1,64}$/;

// Minimal typings for the GIS global (loaded on demand, never bundled).
export interface GoogleCredentialResponse {
  credential?: string;
  clientId?: string;
  select_by?: string;
}
export interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
  ux_mode?: 'popup' | 'redirect';
  locale?: string;
  context?: 'signin' | 'signup' | 'use';
}
export interface GoogleButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
  locale?: string;
}
interface GoogleAccountsId {
  initialize(config: GoogleIdConfiguration): void;
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
  disableAutoSelect(): void;
  prompt(momentListener?: (notification: unknown) => void): void;
  cancel(): void;
}
interface GoogleAccounts {
  id: GoogleAccountsId;
}
declare global {
  interface Window {
    google?: { accounts?: GoogleAccounts };
  }
}

/** Public OAuth Client ID from env (trimmed). Empty string → Google Sign-In unavailable. */
export function getGoogleClientId(): string {
  return String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
}

export function isGoogleConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

function decodeBase64Url(segment: string): string {
  const pad = (4 - (segment.length % 4)) % 4;
  const b64 = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

interface JwtClaims {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  exp?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  given_name?: unknown;
  picture?: unknown;
}

/**
 * Decode and validate a Google ID-token credential (JWT). Signature validation
 * is performed by Google's own client library flow; here we enforce the claims
 * that tie the token to our app and to an unexpired Google account.
 */
export function decodeGoogleCredential(credential: string, expectedClientId?: string): GoogleIdentity {
  if (typeof credential !== 'string' || credential.length === 0) {
    throw new Error('Không nhận được thông tin đăng nhập từ Google.');
  }
  const parts = credential.split('.');
  if (parts.length !== 3) throw new Error('Thông tin đăng nhập Google không hợp lệ.');
  let claims: JwtClaims;
  try {
    const parsed: unknown = JSON.parse(decodeBase64Url(parts[1]!));
    if (!parsed || typeof parsed !== 'object') throw new Error('bad payload');
    claims = parsed as JwtClaims;
  } catch {
    throw new Error('Không giải mã được thông tin đăng nhập Google.');
  }
  const iss = typeof claims.iss === 'string' ? claims.iss : '';
  if (!ALLOWED_ISSUERS.has(iss)) throw new Error('Nguồn cấp thông tin đăng nhập không phải Google.');
  if (expectedClientId) {
    const aud = claims.aud;
    const audiences = Array.isArray(aud) ? aud.filter((a): a is string => typeof a === 'string') : typeof aud === 'string' ? [aud] : [];
    if (!audiences.includes(expectedClientId)) {
      throw new Error('Google Client ID không khớp cấu hình của ứng dụng.');
    }
  }
  const exp = typeof claims.exp === 'number' ? claims.exp : 0;
  if (exp > 0 && exp * 1000 < Date.now() - 60_000) {
    throw new Error('Phiên đăng nhập Google đã hết hạn. Hãy đăng nhập lại.');
  }
  const sub = typeof claims.sub === 'string' ? claims.sub.trim() : '';
  if (!SUB_RE.test(sub)) throw new Error('Tài khoản Google thiếu mã định danh hợp lệ.');
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  if (claims.email_verified === false || claims.email_verified === 'false') {
    throw new Error('Email Google chưa được xác thực.');
  }
  const email = typeof claims.email === 'string' ? claims.email.trim().slice(0, 120) : '';
  const rawName = typeof claims.name === 'string' && claims.name.trim()
    ? claims.name
    : typeof claims.given_name === 'string' && claims.given_name.trim()
      ? claims.given_name
      : email.split('@')[0] ?? '';
  const name = rawName.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Người chơi Google';
  const picture = typeof claims.picture === 'string' ? claims.picture.trim() : '';
  return { sub, name, email, picture, emailVerified };
}

// ── Persisted session (dedicated key) ────────────────────────────────────────
function sanitizeIdentity(raw: unknown): GoogleIdentity | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const sub = typeof r.sub === 'string' ? r.sub.trim() : '';
  if (!SUB_RE.test(sub)) return null;
  return {
    sub,
    name: typeof r.name === 'string' ? r.name.slice(0, 64) : 'Người chơi Google',
    email: typeof r.email === 'string' ? r.email.slice(0, 120) : '',
    picture: typeof r.picture === 'string' ? r.picture.slice(0, 400) : '',
    emailVerified: r.emailVerified === true,
  };
}

export function loadGoogleSession(): GoogleAuthSession | null {
  try {
    const raw = window.localStorage.getItem(GOOGLE_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const r = parsed as Record<string, unknown>;
    const user = sanitizeIdentity(r.user);
    if (!user) return null;
    const signedInAt = typeof r.signedInAt === 'number' && Number.isFinite(r.signedInAt) ? r.signedInAt : 0;
    return { user, signedInAt };
  } catch {
    return null;
  }
}

export function saveGoogleSession(session: GoogleAuthSession): void {
  try {
    window.localStorage.setItem(GOOGLE_SESSION_KEY, JSON.stringify(session));
  } catch {
    /* storage blocked — session stays in memory for this tab */
  }
}

export function clearGoogleSession(): void {
  try {
    window.localStorage.removeItem(GOOGLE_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

// ── GIS script loading & controller ──────────────────────────────────────────
let scriptPromise: Promise<void> | null = null;

/** Inject the Google Identity Services script once; rejects on network/block errors. */
export function loadGoogleGisScript(timeoutMs = 9000): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-gsi="1"]`);
    let settled = false;
    const finish = (ok: boolean, err?: Error): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (ok) resolve();
      else {
        scriptPromise = null;
        reject(err ?? new Error('Không tải được Google Identity Services.'));
      }
    };
    const timer = window.setTimeout(() => finish(false, new Error('Hết thời gian tải Google Sign-In. Kiểm tra mạng và thử lại.')), timeoutMs);
    const checkReady = (): void => {
      if (window.google?.accounts?.id) finish(true);
      else finish(false, new Error('Google Sign-In không khả dụng trong trình duyệt này.'));
    };
    if (existing) {
      if (window.google?.accounts?.id) { finish(true); return; }
      existing.addEventListener('load', checkReady, { once: true });
      existing.addEventListener('error', () => finish(false, new Error('Không tải được Google Sign-In (bị chặn hoặc mất mạng).')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GOOGLE_GSI_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.gsi = '1';
    script.addEventListener('load', checkReady, { once: true });
    script.addEventListener('error', () => finish(false, new Error('Không tải được Google Sign-In (bị chặn hoặc mất mạng).')), { once: true });
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface GoogleAuthControllerOptions {
  /** Called with the raw JWT credential from Google (successful popup/One Tap). */
  onCredential(credential: string): void;
  onError?(message: string): void;
}

/**
 * Thin wrapper around `google.accounts.id`: lazy script load, initialize with
 * the public client id, render the standard button and (fallback) One Tap prompt.
 */
export class GoogleAuthController {
  readonly clientId: string;
  private readonly opts: GoogleAuthControllerOptions;
  private initialized = false;

  constructor(opts: GoogleAuthControllerOptions) {
    this.opts = opts;
    this.clientId = getGoogleClientId();
  }

  get configured(): boolean {
    return this.clientId.length > 0;
  }

  get isReady(): boolean {
    return this.initialized && !!window.google?.accounts?.id;
  }

  async ensureReady(): Promise<boolean> {
    if (!this.configured) return false;
    if (this.isReady) return true;
    try {
      await loadGoogleGisScript();
      const gid = window.google?.accounts?.id;
      if (!gid) throw new Error('Google Sign-In không khả dụng.');
      gid.initialize({
        client_id: this.clientId,
        callback: (res) => {
          if (res && typeof res.credential === 'string' && res.credential) this.opts.onCredential(res.credential);
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: 'popup',
        locale: 'vi',
        context: 'signin',
      });
      this.initialized = true;
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không tải được Google Sign-In.';
      this.opts.onError?.(msg);
      return false;
    }
  }

  /** Render Google's standard button into `parent`. Resolves false when GIS is unavailable. */
  async renderStandardButton(parent: HTMLElement): Promise<boolean> {
    const ok = await this.ensureReady();
    if (!ok) return false;
    try {
      const gid = window.google?.accounts?.id;
      if (!gid) return false;
      parent.replaceChildren();
      gid.renderButton(parent, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
        logo_alignment: 'left',
        locale: 'vi',
      });
      return true;
    } catch {
      return false;
    }
  }

  /** One Tap / popup prompt used by the custom fallback button. */
  prompt(): boolean {
    const gid = window.google?.accounts?.id;
    if (!this.initialized || !gid) return false;
    try {
      gid.prompt();
      return true;
    } catch {
      return false;
    }
  }

  /** Custom button flow: lazily load GIS, then open Google's prompt. Resolves false if unavailable. */
  async signIn(): Promise<boolean> {
    const ready = await this.ensureReady();
    if (!ready) return false;
    return this.prompt();
  }

  /** Validate + persist the credential into the dedicated session key. */
  acceptCredential(credential: string): GoogleIdentity {
    const user = decodeGoogleCredential(credential, this.clientId || undefined);
    saveGoogleSession({ user, signedInAt: Date.now() });
    return user;
  }

  signOut(): void {
    clearGoogleSession();
    try {
      window.google?.accounts?.id?.disableAutoSelect();
    } catch {
      /* GIS not loaded */
    }
  }
}

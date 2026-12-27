import './style.css';
import { RoomSession, type LocalInputFrame, type SessionMode } from './network/RoomSession';
import {
  errorMessageVi, isNetworkError, type ConnectionStatus,
} from './network/NetworkAdapter';
import { MatchRenderer } from './render/MatchRenderer';
import { applyVisualStyle } from './render/palette';
import { AudioEngine } from './audio/AudioEngine';
import { TouchControls } from './ui/TouchControls';
import { InputController } from './ui/InputController';
import { MenuScreen, type AuthProvider, type MenuAuthView, type MenuCallbacks, type MenuRoomView } from './ui/MenuScreen';
import { LobbyScreen, type LobbyCallbacks, type LobbyView } from './ui/LobbyScreen';
import { Hud } from './ui/Hud';
import {
  HostLeftOverlay, PauseOverlay, ReconnectBanner, ResultsOverlay, ToastStack,
  type ResultsView,
} from './ui/Overlays';
import { getInviteCodeFromUrl, loadSettings, saveSettings, type PersistedSettings } from './ui/settings';
import {
  DEFAULT_PROFILE, DEFAULT_SKIN, MAX_HUMANS, sanitizeAvatarUrl, sanitizeProfile,
} from './shared/constants';
import { getEvolution } from './shared/evolution';
import { ENDLESS, getTierBalance } from './shared/balance';
import { ITEMS } from './shared/items';
import type { GameEvent, LobbyState, PickupKind, PlayerProfile, Snapshot, VisualStyle } from './shared/types';
import {
  createDefaultStats, createProfileAdapter, ownerKeyForSub, GUEST_OWNER_KEY, MAX_TIER_INDEX,
  applyRecordToProfile, type ProfileAdapter, type WarriorRecord, type WarriorStats,
} from './auth/ProfileAdapter';
import { GoogleAuthController, loadGoogleSession, type GoogleIdentity } from './auth/googleAuth';
import {
  loadLocalSession, loginLocalAccount, logoutLocalAccount, localOwnerKey, registerLocalAccount,
  type LocalAccountPublic,
} from './auth/localAccounts';
import {
  RoomDirectory, RoomPresencePublisher, type DirectoryState, type PresenceDetails, type RoomDirectoryEntry,
} from './network/roomDirectory';

/**
 * Composition root: wires RoomSession (network/authority), MatchRenderer,
 * UI screens, input controller and audio. No gameplay rules live here.
 */

type Screen = 'menu' | 'lobby' | 'game';

function errorText(e: unknown): string {
  if (isNetworkError(e)) return errorMessageVi(e.code, e.message);
  if (e instanceof Error && e.message) return e.message;
  return 'Đã xảy ra lỗi không xác định. Thử lại nhé.';
}

/** Invite link dùng hash (`#room=CODE`) để không bị server/CDN cắt query và không rò rỉ qua referrer. */
function buildInviteUrl(code: string): string {
  return `${window.location.origin}${window.location.pathname}#room=${encodeURIComponent(code)}`;
}

// ── Root DOM layers ───────────────────────────────────────────────────────────
const rootQuery = document.querySelector<HTMLDivElement>('#game-root');
if (!rootQuery) throw new Error('Không tìm thấy phần tử #game-root');
const app: HTMLDivElement = rootQuery;
app.replaceChildren();

const canvas = document.createElement('canvas');
canvas.id = 'game-canvas';
canvas.className = 'arena-canvas';
canvas.setAttribute('aria-label', 'Đấu trường EvoWars Neon Arena');
app.appendChild(canvas);

function layer(id: string): HTMLDivElement {
  const d = document.createElement('div');
  // CSS layer rules (#hud-layer, #overlay-layer, ...) depend on this exact id.
  d.id = `${id}-layer`;
  d.className = `${id}-layer`;
  app.appendChild(d);
  return d;
}
const hudHost = layer('hud');
const touchHost = layer('touch');
const menuHost = layer('menu');
const lobbyHost = layer('lobby');
const overlayHost = layer('overlay');

// ── Persisted settings & environment ─────────────────────────────────────────
const settings: PersistedSettings = loadSettings();
// Áp bảng màu đã lưu trước khi renderer dựng frame đầu tiên.
applyVisualStyle(settings.visualStyle);
document.documentElement.dataset.style = settings.visualStyle;
const envServerUrl = ((import.meta.env.VITE_SERVER_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
let serverUrl = settings.serverUrl || envServerUrl;
let inviteCode = getInviteCodeFromUrl();

const coarseQuery = window.matchMedia('(pointer: coarse)');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let hadTouch = false;

// ── Engine instances ──────────────────────────────────────────────────────────
const renderer = new MatchRenderer(canvas, {
  mobile: coarseQuery.matches || window.innerWidth < 900,
  reducedMotion: reducedMotionQuery.matches,
});
const audio = new AudioEngine(settings.muted);
const toasts = new ToastStack(overlayHost);
const reconnect = new ReconnectBanner(overlayHost);
const touch = new TouchControls(touchHost);
const input = new InputController(canvas, touch);
const hud = new Hud(hudHost, {
  onPause: () => {
    audio.playClick();
    openPause();
  },
  onToggleMute: () => toggleMute(),
  onRespawn: () => {
    audio.playClick();
    session?.respawn();
  },
  onFullscreen: () => toggleFullscreenWithLock(),
  onRotate: () => {
    audio.playClick();
    requestNativeLandscape();
  },
});
const pauseOverlay = new PauseOverlay(overlayHost, {
  onResume: () => {
    audio.playClick();
    closePause();
  },
  onToggleMute: () => toggleMute(),
  onLeave: () => {
    audio.playClick();
    void leaveToMenu();
  },
});
const resultsOverlay = new ResultsOverlay(overlayHost, {
  onPlayAgain: () => {
    audio.playClick();
    lockLandscape();
    session?.playAgain();
  },
  onToLobby: () => {
    audio.playClick();
    session?.toLobby();
  },
  onLeave: () => {
    audio.playClick();
    void leaveToMenu();
  },
});
const hostLeft = new HostLeftOverlay(overlayHost, {
  onCreateNew: () => {
    void createNewRoomAfterHostLeft();
  },
  onMenu: () => {
    audio.playClick();
    hostLeft.hide();
    void leaveToMenu();
  },
});

// ── App state ─────────────────────────────────────────────────────────────────
let session: RoomSession | null = null;
let screen: Screen = 'menu';
let prevStage: Snapshot['stage'] | null = null;
let prevCountdownNum = -1;
let resultsShown = false;
let hostLeftMode: SessionMode = 'p2p-client';

// ── Google / device-local identity + synced warrior profile ──────────────────
const profileAdapter: ProfileAdapter = createProfileAdapter();
let googleUser: GoogleIdentity | null = loadGoogleSession()?.user ?? null;
let localUser: LocalAccountPublic | null = googleUser ? null : loadLocalSession();
let activeOwnerKey = googleUser
  ? ownerKeyForSub(googleUser.sub)
  : localUser
    ? localOwnerKey(localUser.username)
    : GUEST_OWNER_KEY;
let warriorStats: WarriorStats = createDefaultStats();
/** Guest profile (name/color/aura) kept in memory while signed in with an account. */
let guestBaseProfile: PlayerProfile = googleUser || localUser
  ? sanitizeProfile(DEFAULT_PROFILE, 0)
  : sanitizeProfile(settings.profile, 0);

function activeProvider(): AuthProvider {
  if (googleUser) return 'google';
  if (localUser) return 'local';
  return 'guest';
}

const auth = new GoogleAuthController({
  onCredential: (credential) => {
    try {
      const user = auth.acceptCredential(credential);
      void handleGoogleSignedIn(user);
    } catch (e) {
      menu.setStatus(errorText(e), 'error');
    }
  },
  onError: (message) => {
    menu.setStatus(`${message} Bạn vẫn có thể chơi với tư cách Khách (Guest).`, 'error');
  },
});

function currentRecord(): WarriorRecord {
  const clean = sanitizeProfile(settings.profile, 0);
  return {
    version: 1,
    displayName: clean.name,
    color: clean.color,
    aura: clean.aura,
    skin: clean.skin ?? DEFAULT_SKIN,
    stats: { ...warriorStats },
    updatedAt: Date.now(),
  };
}

/** Lưu hồ sơ chiến binh hiện tại vào bucket theo `sub` Google (hoặc bucket Khách). */
async function persistWarriorRecord(): Promise<void> {
  try {
    await profileAdapter.save(activeOwnerKey, currentRecord());
  } catch {
    /* storage bị chặn — hồ sơ vẫn ở bộ nhớ phiên hiện tại */
  }
}

function pushAuthUi(): void {
  const clean = sanitizeProfile(settings.profile, 0);
  const provider = activeProvider();
  const signedIn = provider !== 'guest';
  const view: MenuAuthView = {
    configured: auth.configured,
    signedIn,
    provider,
    username: localUser?.username ?? '',
    userName: signedIn ? clean.name : 'Chơi với tư cách Khách (Guest)',
    email: googleUser?.email ?? '',
    avatar: googleUser ? sanitizeAvatarUrl(googleUser.picture) : '',
    verified: googleUser !== null && clean.verified === true,
    stats: { ...warriorStats },
  };
  menu.setAuth(view);
}

/** Đổi chủ thể hồ sơ (Google `sub` / tài khoản thiết bị / Khách): lưu bucket cũ, nạp bucket mới. */
async function switchIdentity(nextGoogle: GoogleIdentity | null, nextLocal: LocalAccountPublic | null): Promise<void> {
  await persistWarriorRecord();
  if (activeOwnerKey === GUEST_OWNER_KEY) guestBaseProfile = sanitizeProfile(settings.profile, 0);
  googleUser = nextGoogle;
  localUser = nextGoogle ? null : nextLocal;
  activeOwnerKey = nextGoogle
    ? ownerKeyForSub(nextGoogle.sub)
    : nextLocal
      ? localOwnerKey(nextLocal.username)
      : GUEST_OWNER_KEY;
  const record = await profileAdapter.load(activeOwnerKey).catch(() => null);
  let next: PlayerProfile;
  if (nextGoogle) {
    const identityBase = sanitizeProfile({
      name: nextGoogle.name,
      color: DEFAULT_PROFILE.color,
      aura: DEFAULT_PROFILE.aura,
      skin: DEFAULT_SKIN,
      sub: nextGoogle.sub,
      email: nextGoogle.email,
      avatar: sanitizeAvatarUrl(nextGoogle.picture),
      verified: nextGoogle.emailVerified === true,
    }, 0);
    next = applyRecordToProfile(identityBase, record);
  } else if (nextLocal) {
    const identityBase = sanitizeProfile({
      name: nextLocal.displayName || nextLocal.username,
      color: DEFAULT_PROFILE.color,
      aura: DEFAULT_PROFILE.aura,
      skin: DEFAULT_SKIN,
    }, 0);
    next = applyRecordToProfile(identityBase, record);
  } else {
    next = applyRecordToProfile(sanitizeProfile(guestBaseProfile, 0), record);
  }
  settings.profile = next;
  saveSettings(settings);
  warriorStats = record ? { ...record.stats } : createDefaultStats();
  menu.setProfile(next);
  pushAuthUi();
  await persistWarriorRecord();
}

async function handleGoogleSignedIn(user: GoogleIdentity): Promise<void> {
  audio.unlock();
  audio.playNotice();
  menu.setStatus('Đang đồng bộ hồ sơ Google...', 'info');
  try {
    logoutLocalAccount();
    await switchIdentity(user, null);
    menu.setStatus(`Đã đăng nhập Google · Xin chào ${settings.profile.name}!`, 'success');
    toasts.push('Đăng nhập Google thành công — hồ sơ chiến binh được lưu theo tài khoản.', 'success');
  } catch (e) {
    menu.setStatus(errorText(e), 'error');
  }
}

/** Đăng nhập / tạo tài khoản thiết bị; trả về thông báo lỗi hoặc null nếu thành công. */
async function handleLocalAuth(
  mode: 'login' | 'register',
  username: string,
  password: string,
): Promise<string | null> {
  const res = mode === 'register'
    ? await registerLocalAccount(username, password)
    : await loginLocalAccount(username, password);
  if (!res.ok) return res.error;
  audio.unlock();
  audio.playNotice();
  if (googleUser) auth.signOut();
  await switchIdentity(null, res.account);
  menu.setStatus(
    mode === 'register'
      ? `Đã tạo tài khoản "${res.account.username}" và đăng nhập. Hồ sơ chiến binh lưu trên thiết bị này.`
      : `Đã đăng nhập "${res.account.username}" · Xin chào ${settings.profile.name}!`,
    'success',
  );
  return null;
}

async function signOutToGuest(): Promise<void> {
  if (!googleUser && !localUser) return;
  if (googleUser) auth.signOut();
  logoutLocalAccount();
  await switchIdentity(null, null);
  menu.setStatus('Đã đăng xuất. Bạn đang chơi với tư cách Khách (Guest).', 'info');
}

/** Nạp lại hồ sơ đã lưu của danh tính hiện tại (Google / tài khoản thiết bị khôi phục sau reload). */
async function restoreIdentityAtBoot(): Promise<void> {
  if (!googleUser && !localUser) {
    // Khách: dùng hồ sơ đã lưu trong settings + bucket Khách (nếu có).
    const record = await profileAdapter.load(activeOwnerKey).catch(() => null);
    settings.profile = applyRecordToProfile(sanitizeProfile(settings.profile, 0), record);
    warriorStats = record ? { ...record.stats } : createDefaultStats();
    saveSettings(settings);
    menu.setProfile(settings.profile);
    pushAuthUi();
    return;
  }
  await switchIdentity(googleUser, googleUser ? null : localUser);
}

// ── Public room directory (MQTT WSS, chỉ kết nối khi người dùng bấm quét / bật công khai) ──
const directory = new RoomDirectory();
const presence = new RoomPresencePublisher();
let roomsRenderKey = '';

function toMenuRoom(e: RoomDirectoryEntry): MenuRoomView {
  return {
    code: e.code,
    hostName: e.hostName,
    hostAvatar: e.hostAvatar,
    hostVerified: e.hostVerified,
    mode: e.mode,
    players: e.players,
    humans: e.humans,
    maxPlayers: e.maxPlayers,
    difficulty: e.difficulty,
    durationSec: e.durationSec,
    pingMs: e.pingMs,
    full: e.full,
  };
}

function pushDirectoryUi(): void {
  const status: DirectoryState = directory.status;
  const rooms = directory.rooms.map(toMenuRoom);
  const key = `${status}|${directory.ping ?? ''}|${rooms.map((r) => `${r.code}:${r.humans}:${r.players}:${r.pingMs ?? ''}:${r.full ? 1 : 0}`).join(',')}`;
  if (key === roomsRenderKey) return;
  roomsRenderKey = key;
  menu.setRooms(status, rooms, directory.ping);
}

directory.onChange(() => pushDirectoryUi());

function resetDirectory(): void {
  directory.stop();
  roomsRenderKey = '';
  menu.setRooms('idle', [], null);
}

function scanPublicRooms(): void {
  roomsRenderKey = '';
  void directory.scan().then(() => pushDirectoryUi());
  pushDirectoryUi();
}

function presenceDetailsFor(s: RoomSession, lobby: LobbyState): PresenceDetails | null {
  if (s.mode !== 'p2p-host' || lobby.phase !== 'lobby' || lobby.isPublic !== true) return null;
  const host = lobby.players.find((p) => p.id === lobby.hostId) ?? lobby.players.find((p) => !p.isBot);
  if (!host) return null;
  return {
    code: lobby.roomCode,
    hostName: host.name,
    hostAvatar: host.avatar ?? '',
    hostVerified: host.verified === true,
    mode: lobby.settings.mode,
    players: lobby.players.length,
    humans: lobby.players.filter((p) => !p.isBot).length,
    maxPlayers: MAX_HUMANS,
    difficulty: lobby.settings.botDifficulty,
    durationSec: lobby.settings.durationSec,
  };
}

/** Đăng/khuếch tán hiện diện phòng công khai khi host mở phòng ở lobby; gỡ ngay khi tắt/khóa/rời. */
function syncPresence(lobby: LobbyState | null): void {
  const s = session;
  const details = s && lobby ? presenceDetailsFor(s, lobby) : null;
  if (!details) {
    if (presence.wanted) presence.stop();
    return;
  }
  if (presence.wanted) presence.update(details);
  else presence.start(details);
}

function stopPresence(): void {
  if (presence.wanted) presence.stop();
}

// ── Profile / mute callbacks ──────────────────────────────────────────────────
function persistProfile(profile: PlayerProfile): PlayerProfile {
  const clean = sanitizeProfile(profile, 0);
  settings.profile = clean;
  saveSettings(settings);
  return clean;
}

function toggleMute(): void {
  settings.muted = !settings.muted;
  audio.unlock();
  audio.setMuted(settings.muted);
  if (!settings.muted) audio.playClick();
  saveSettings(settings);
  menu.setMuted(settings.muted);
  hud.setMuted(settings.muted);
  pauseOverlay.setMuted(settings.muted);
}

const menuCb: MenuCallbacks = {
  onSolo(profile) {
    audio.unlock();
    audio.playClick();
    lockLandscape();
    const clean = persistProfile(profile);
    try {
      const s = RoomSession.createLocal(clean);
      attachSession(s);
    } catch (e) {
      const msg = errorText(e);
      menu.setStatus(msg, 'error');
      toasts.push(msg, 'error', 4500);
    }
  },
  async onCreate(profile, url) {
    audio.unlock();
    audio.playClick();
    lockLandscape();
    const clean = persistProfile(profile);
    serverUrl = url;
    settings.serverUrl = url;
    saveSettings(settings);
    try {
      const s = url ? await RoomSession.createServerHost(url, clean) : await RoomSession.createP2PHost(clean);
      attachSession(s);
    } catch (e) {
      const msg = errorText(e);
      toasts.push(msg, 'error', 4500);
      throw new Error(msg);
    }
  },
  async onJoin(profile, code, url) {
    audio.unlock();
    audio.playClick();
    lockLandscape();
    const clean = persistProfile(profile);
    serverUrl = url;
    settings.serverUrl = url;
    saveSettings(settings);
    try {
      const s = url ? await RoomSession.joinServer(url, code, clean) : await RoomSession.joinP2P(code, clean);
      attachSession(s);
    } catch (e) {
      const msg = errorText(e);
      toasts.push(msg, 'error', 4500);
      throw new Error(msg);
    }
  },
  onProfileChange(profile) {
    settings.profile = sanitizeProfile(profile, 0);
    saveSettings(settings);
    void persistWarriorRecord();
    pushAuthUi();
  },
  onMuteToggle() {
    toggleMute();
  },
  onVisualStyleChange(style: VisualStyle) {
    audio.unlock();
    audio.playClick();
    settings.visualStyle = style;
    saveSettings(settings);
    applyVisualStyle(style);
    document.documentElement.dataset.style = style;
    renderer.refreshTheme();
  },
  onServerUrlChange(url) {
    serverUrl = url;
    settings.serverUrl = url;
    saveSettings(settings);
  },
  onScanRooms() {
    audio.unlock();
    audio.playClick();
    scanPublicRooms();
  },
  async onGoogleMount(host) {
    if (!auth.configured) return false;
    return auth.renderStandardButton(host);
  },
  onGoogleSignIn() {
    audio.unlock();
    audio.playClick();
    if (!auth.configured) {
      menu.setStatus('Google Sign-In chưa được cấu hình trên bản này. Bạn vẫn chơi đầy đủ với tư cách Khách (Guest).', 'info');
      return;
    }
    void auth.signIn().then((ok) => {
      if (!ok) menu.setStatus('Không mở được đăng nhập Google. Thử lại hoặc chơi với tư cách Khách (Guest).', 'error');
    });
  },
  async onLocalAuth(mode, username, password) {
    audio.unlock();
    try {
      return await handleLocalAuth(mode, username, password);
    } catch (e) {
      return errorText(e);
    }
  },
  onSignOut() {
    audio.playClick();
    void signOutToGuest();
  },
};

const lobbyCb: LobbyCallbacks = {
  onLeave() {
    audio.playClick();
    void leaveToMenu();
  },
  onStart() {
    audio.unlock();
    audio.playClick();
    lockLandscape();
    stopPresence();
    session?.startMatch();
  },
  onSettings(next) {
    audio.playClick();
    session?.updateSettings(next);
  },
  onReady(ready) {
    audio.unlock();
    audio.playClick();
    session?.setReady(ready);
  },
  onToast(message, kind) {
    toasts.push(message, kind);
  },
  onPublicToggle(isPublic) {
    audio.unlock();
    audio.playClick();
    session?.setPublic(isPublic);
  },
  onKick(targetId) {
    audio.unlock();
    audio.playClick();
    session?.kick(targetId);
  },
};

const menu = new MenuScreen(menuHost, menuCb, {
  profile: settings.profile,
  serverUrl,
  muted: settings.muted,
  best: settings.best,
  inviteCode,
  visualStyle: settings.visualStyle,
});
const lobbyScreen = new LobbyScreen(lobbyHost, lobbyCb);
pushAuthUi();

// ── Touch mode ────────────────────────────────────────────────────────────────
function wantsTouch(): boolean {
  if (settings.touchControls === 'on') return true;
  if (settings.touchControls === 'off') return false;
  return coarseQuery.matches || hadTouch || window.innerWidth < 900;
}

function applyTouchMode(): void {
  const on = wantsTouch();
  document.body.dataset.touch = on ? 'on' : 'off';
  input.setTouchMode(on);
  const showTouch = on
    && screen === 'game'
    && !pauseOverlay.isOpen
    && !resultsOverlay.isOpen
    && !hostLeft.isOpen;
  touch.setVisible(showTouch);
}

// ── Mobile landscape: khóa hướng native + fallback xoay CSS 90° ──────────────
/** Thiết bị cảm ứng thật (hoặc đã từng chạm) — dùng để quyết định xoay cưỡng bức. */
function isTouchDevice(): boolean {
  return coarseQuery.matches || hadTouch;
}

interface OrientationLockLike {
  lock(orientation: 'landscape'): Promise<void>;
}

/** Kiểm tra runtime vì lib.dom của TypeScript hiện chưa khai báo ScreenOrientation.lock. */
function hasOrientationLock(api: unknown): api is OrientationLockLike {
  return typeof api === 'object' && api !== null && typeof (api as { lock?: unknown }).lock === 'function';
}

/** Khóa hướng ngang; trình duyệt từ chối (không fullscreen / iOS) thì bỏ qua im lặng. */
function lockLandscape(): void {
  try {
    const so: unknown = window.screen.orientation;
    if (hasOrientationLock(so)) {
      void so.lock('landscape').catch(() => { /* fallback CSS .force-landscape đảm nhiệm */ });
    }
  } catch { /* Screen Orientation API không hỗ trợ */ }
}

/** Yêu cầu fullscreen + khóa ngang trong user gesture (nút ↻ / Toàn màn hình / Bắt đầu). */
function requestNativeLandscape(): void {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => lockLandscape())
        .catch(() => lockLandscape());
    } else {
      lockLandscape();
    }
  } catch {
    lockLandscape();
  }
}

/** Bật/tắt fullscreen kèm khóa ngang khi vào fullscreen trên thiết bị cảm ứng. */
function toggleFullscreenWithLock(): void {
  try {
    if (!document.fullscreenElement) {
      const el = document.documentElement;
      if (typeof el.requestFullscreen === 'function') {
        void el.requestFullscreen({ navigationUI: 'hide' })
          .then(() => { if (wantsTouch()) lockLandscape(); })
          .catch(() => { /* trình duyệt chặn fullscreen */ });
      }
    } else if (typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => { /* ignore */ });
    }
  } catch { /* Fullscreen API không hỗ trợ */ }
}

/** Đặt lại kích thước canvas/logic theo viewport; điện thoại cầm dọc → xoay cưỡng bức 90°. */
function applyLayout(): void {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const force = isTouchDevice() && vh > vw;
  app.classList.toggle('force-landscape', force);
  if (force) {
    // root rộng = chiều cao viewport, cao = chiều rộng viewport; quay 90° quanh góc trên-trái.
    app.style.width = `${vh}px`;
    app.style.height = `${vw}px`;
    app.style.transform = `translate(${vw}px, 0) rotate(90deg)`;
    renderer.resize(vh, vw);
  } else {
    app.style.width = '';
    app.style.height = '';
    app.style.transform = '';
    renderer.resize(vw, vh);
  }
  applyTouchMode();
}

// ── Screen transitions ────────────────────────────────────────────────────────
function enterLobbyScreen(): void {
  screen = 'lobby';
  document.body.dataset.screen = 'lobby';
  pauseOverlay.hide();
  resultsOverlay.hide();
  resultsShown = false;
  prevStage = null;
  hud.hide();
  hud.reset();
  input.setEnabled(false);
  input.reset();
  renderer.reset();
  renderer.setPaused(true);
  menu.hide();
  reconnect.set(false);
  lobbyScreen.show();
  applyTouchMode();
}

function enterGameScreen(): void {
  screen = 'game';
  document.body.dataset.screen = 'game';
  pauseOverlay.hide();
  resultsOverlay.hide();
  resultsShown = false;
  prevStage = null;
  prevCountdownNum = -1;
  lobbyScreen.hide();
  menu.hide();
  reconnect.set(false);
  renderer.reset();
  renderer.setPaused(false);
  hud.reset();
  hud.setMuted(settings.muted);
  hud.setFps(0);
  hud.setLatency(session && session.mode !== 'local' && session.rttMs > 0 ? session.rttMs : null);
  hud.show();
  input.reset();
  input.setEnabled(true);
  lastFrame = performance.now();
  fpsAccum = 0;
  fpsFrames = 0;
  applyTouchMode();
}

function lobbyViewFor(s: RoomSession, lobby: LobbyState): LobbyView {
  return {
    isHost: s.isHost,
    localId: s.localPeerId,
    mode: s.mode,
    status: s.connectionStatus,
    inviteUrl: s.mode === 'local' ? '' : buildInviteUrl(lobby.roomCode),
    isPublic: lobby.isPublic === true,
  };
}

function handleLobby(lobby: LobbyState): void {
  const s = session;
  if (!s) return;
  if (lobby.phase === 'lobby') {
    if (screen !== 'lobby') enterLobbyScreen();
    lobbyScreen.update(lobby, lobbyViewFor(s, lobby));
    syncPresence(lobby);
    return;
  }
  stopPresence();
  if (screen !== 'game') enterGameScreen();
}

// ── Snapshot pipeline ─────────────────────────────────────────────────────────
function handleEventAudio(e: GameEvent, localId: string): void {
  switch (e.e) {
    case 'slash':
      audio.playSlash(e.tier);
      break;
    case 'hit':
      audio.playHit(e.heavy);
      break;
    case 'dash':
      audio.playDash();
      break;
    case 'evolve': {
      audio.playEvolve();
      if (e.id === localId) {
        const evo = getEvolution(e.tier);
        const merged = e.merged ?? 1;
        const label = merged > 1 ? `Tiến hóa ×${merged}` : 'Tiến hóa';
        toasts.push(`${label}: ${evo.name} — ${evo.title} (Cấp ${e.tier + 1})!`, 'success', 2800);
        hud.showEvolution(e.tier, merged);
      }
      break;
    }
    case 'death':
      audio.playDeath();
      if (e.id === localId) hud.notifyDeath(e.killerName);
      break;
    case 'respawn':
      audio.playRespawn();
      break;
    case 'pickup':
      audio.playPickup(e.kind);
      if (e.by === localId && e.kind !== 'xp') {
        const def = ITEMS[e.kind];
        if (def) toasts.push(`${def.name} — ${def.desc}`, 'info', 2200);
      }
      break;
    case 'lightning':
      audio.playPickup('chainLightning');
      break;
    case 'blink':
      audio.playPickup('blink');
      break;
    case 'phoenix':
      audio.playPickup('phoenix');
      break;
    case 'exp':
      if (e.kind === 'spend') {
        audio.playExpSpend();
        if (e.id === localId) hud.flashExp('spend');
      } else if (e.kind === 'deny') {
        audio.playExpDeny();
        if (e.id === localId) {
          hud.flashExp('deny');
          touch.flashDenied();
        }
      } else {
        audio.playExpLevelUp();
        if (e.id === localId) hud.flashExp('levelup');
      }
      break;
    case 'shock':
      break;
  }
}

function handleResults(snap: Snapshot, localId: string): void {
  const s = session;
  if (!s || resultsShown) return;
  resultsShown = true;
  input.setEnabled(false);
  input.reset();
  touch.setVisible(false);
  if (pauseOverlay.isOpen) {
    pauseOverlay.hide();
    if (s.mode === 'local') {
      s.setLocalPaused(false);
      renderer.setPaused(false);
    }
  }
  const results = snap.results ?? [];
  const local = results.find((r) => r.id === localId) ?? null;
  let newBest = false;
  if (local) {
    if (!settings.best || local.score > settings.best.score) {
      newBest = true;
      settings.best = {
        score: Math.round(local.score),
        kills: local.kills,
        tier: local.topTier,
        rank: local.rank,
        mode: snap.mode,
        at: Date.now(),
      };
      saveSettings(settings);
      menu.setBest(settings.best);
    }
    if (local.rank === 1) audio.playWin();
    else audio.playLose();
    // Cập nhật hồ sơ chiến binh theo danh tính hiện tại (Google sub hoặc Khách).
    warriorStats = {
      highestTier: Math.max(warriorStats.highestTier, Math.max(0, Math.min(MAX_TIER_INDEX, local.topTier))),
      totalKills: warriorStats.totalKills + Math.max(0, local.kills),
      matchesPlayed: warriorStats.matchesPlayed + 1,
    };
    void persistWarriorRecord();
    pushAuthUi();
  }
  const view: ResultsView = {
    results,
    localId,
    isHost: s.isHost,
    solo: s.mode === 'local',
    mode: snap.mode,
    newBest,
    ...(snap.mode === 'endless'
      ? { elapsedSec: Math.max(0, Math.round(snap.duration - snap.timeLeft)), closeInSec: ENDLESS.resultsCloseDelay }
      : {}),
  };
  resultsOverlay.show(view);
  applyTouchMode();
}

function handleSnapshot(snap: Snapshot, recvSec: number): void {
  const s = session;
  if (!s) return;
  if (screen !== 'game') {
    if (s.phase === 'lobby') return;
    enterGameScreen();
  }
  const localId = s.localPeerId;
  const now = performance.now();
  renderer.pushSnapshot(snap, recvSec);
  hud.update(snap, localId, now);
  const localSnap = snap.players.find((p) => p.id === localId);
  if (localSnap) {
    touch.updateCooldown(localSnap.alive ? localSnap.dashCd : 0, getTierBalance(localSnap.tier).dashCooldown);
    touch.updateBoost(localSnap.exp ?? 0);
  }

  for (let i = 0; i < snap.events.length; i++) {
    handleEventAudio(snap.events[i]!, localId);
  }

  if (snap.stage !== prevStage) {
    const prev = prevStage;
    prevStage = snap.stage;
    if (snap.stage === 'countdown') {
      prevCountdownNum = -1;
    } else if (snap.stage === 'playing') {
      if (prev === 'countdown') audio.playCountdown(true);
    } else if (snap.stage === 'sudden-death') {
      audio.playSuddenDeath();
    } else if (snap.stage === 'ended') {
      handleResults(snap, localId);
    }
  }
  if (snap.stage === 'countdown') {
    const n = Math.max(1, Math.ceil(snap.countdown));
    if (n !== prevCountdownNum) {
      prevCountdownNum = n;
      if (n <= 3) audio.playCountdown(false);
    }
  }
}

// ── Session lifecycle ─────────────────────────────────────────────────────────
function attachSession(s: RoomSession): void {
  const previous = session;
  if (previous && previous !== s) {
    previous.handlers = {};
    void previous.leave();
  }
  stopPresence();
  resetDirectory();
  session = s;
  hostLeft.hide();
  reconnect.set(false);

  s.handlers = {
    onLobby: (lobby) => {
      if (session !== s) return;
      handleLobby(lobby);
    },
    onSnapshot: (snap, recvSec) => {
      if (session !== s) return;
      recordDebugEvents(snap);
      handleSnapshot(snap, recvSec);
    },
    onNotice: (message, kind) => {
      if (session !== s) return;
      audio.playNotice();
      toasts.push(message, kind === 'warn' ? 'warn' : kind === 'success' ? 'success' : 'info');
    },
    onError: (_code, message) => {
      if (session !== s) return;
      toasts.push(message, 'error', 4500);
      if (screen === 'lobby') lobbyScreen.setStatus(message, 'error');
    },
    onHostLeft: (reason) => {
      if (session !== s) return;
      handleHostLeft(s, reason);
    },
    onRoomClosed: (reason) => {
      if (session !== s) return;
      handleRoomClosed(s, reason);
    },
    onKicked: (reason) => {
      if (session !== s) return;
      handleKicked(s, reason);
    },
    onStatus: (status) => {
      if (session !== s) return;
      handleStatus(s, status);
    },
    onLatency: (rtt) => {
      if (session !== s) return;
      hud.setLatency(rtt);
    },
  };

  // Invite code (#room=CODE mới hoặc ?room=CODE cũ) chỉ cần trên menu — xoá khi đã vào phòng.
  if (inviteCode) {
    inviteCode = '';
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      if (/^#room=/i.test(url.hash)) url.hash = '';
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch { /* history API unavailable */ }
  }

  const initial = s.lobby;
  if (initial) handleLobby(initial);
}

function handleStatus(s: RoomSession, status: ConnectionStatus): void {
  if (status === 'reconnecting') {
    reconnect.set(
      true,
      s.role === 'host' ? 'Mất kết nối tới máy chủ — đang thử lại...' : 'Mất kết nối — đang thử kết nối lại...',
    );
  } else {
    reconnect.set(false);
  }
  if (screen === 'lobby' && s.lobby) {
    lobbyScreen.update(s.lobby, lobbyViewFor(s, s.lobby));
  }
}

function handleHostLeft(s: RoomSession, reason: string): void {
  if (session !== s) return;
  hostLeftMode = s.mode;
  session = null;
  stopPresence();
  resetDirectory();
  s.handlers = {};
  void s.leave();
  input.setEnabled(false);
  input.reset();
  touch.setVisible(false);
  pauseOverlay.hide();
  resultsOverlay.hide();
  reconnect.set(false);
  renderer.setPaused(true);
  audio.playNotice();
  hostLeft.show(reason);
}

/** Host đã mời người chơi này ra khỏi phòng (kick): dọn phiên và về menu ngay. */
function handleKicked(s: RoomSession, reason: string): void {
  if (session !== s) return;
  session = null;
  stopPresence();
  resetDirectory();
  screen = 'menu';
  document.body.dataset.screen = 'menu';
  pauseOverlay.hide();
  resultsOverlay.hide();
  hostLeft.hide();
  reconnect.set(false);
  lobbyScreen.reset();
  lobbyScreen.hide();
  hud.hide();
  hud.reset();
  touch.setVisible(false);
  input.setEnabled(false);
  input.reset();
  renderer.reset();
  renderer.setPaused(true);
  resultsShown = false;
  prevStage = null;
  s.handlers = {};
  void s.leave();
  menu.setBusy(null);
  menu.setBest(settings.best);
  menu.setMuted(settings.muted);
  pushAuthUi();
  menu.show();
  applyTouchMode();
  audio.playNotice();
  const msg = reason || 'Bạn đã bị chủ phòng mời ra khỏi phòng.';
  menu.setStatus(msg, 'error');
  toasts.push(msg, 'warn', 4800);
}

async function createNewRoomAfterHostLeft(): Promise<void> {
  audio.unlock();
  audio.playClick();
  hostLeft.setBusy(true, 'ĐANG TẠO PHÒNG...');
  hostLeft.setError('');
  const clean = sanitizeProfile(settings.profile, 0);
  try {
    const s = hostLeftMode === 'server-client' || hostLeftMode === 'server-host'
      ? await RoomSession.createServerHost(serverUrl, clean)
      : await RoomSession.createP2PHost(clean);
    hostLeft.hide();
    attachSession(s);
  } catch (e) {
    hostLeft.setBusy(false);
    hostLeft.setError(errorText(e));
  }
}

/**
 * Host đã đóng phòng chủ động (Đấu Trường Vô Tận hết 30 phút): session đã tự dọn
 * adapter/timer, chỉ cần đưa UI về màn hình chính và báo lý do cho người chơi.
 */
function handleRoomClosed(s: RoomSession, reason: string): void {
  if (session !== s) return;
  session = null;
  stopPresence();
  resetDirectory();
  screen = 'menu';
  document.body.dataset.screen = 'menu';
  pauseOverlay.hide();
  resultsOverlay.hide();
  hostLeft.hide();
  reconnect.set(false);
  lobbyScreen.reset();
  lobbyScreen.hide();
  hud.hide();
  hud.reset();
  touch.setVisible(false);
  input.setEnabled(false);
  input.reset();
  renderer.reset();
  renderer.setPaused(true);
  resultsShown = false;
  prevStage = null;
  s.handlers = {};
  menu.setBusy(null);
  menu.setStatus('', 'info');
  menu.setBest(settings.best);
  menu.setMuted(settings.muted);
  pushAuthUi();
  menu.show();
  applyTouchMode();
  audio.playNotice();
  const endlessUp = reason === 'endless-time-up';
  toasts.push(
    endlessUp ? 'Phòng đã đóng do hết 30 phút' : `Phòng đã đóng${reason ? `: ${reason}` : '.'}`,
    endlessUp ? 'success' : 'info',
    5200,
  );
}

function leaveToMenu(): void {
  const s = session;
  session = null;
  stopPresence();
  resetDirectory();
  screen = 'menu';
  document.body.dataset.screen = 'menu';
  pauseOverlay.hide();
  resultsOverlay.hide();
  hostLeft.hide();
  reconnect.set(false);
  lobbyScreen.reset();
  lobbyScreen.hide();
  hud.hide();
  hud.reset();
  touch.setVisible(false);
  input.setEnabled(false);
  input.reset();
  renderer.reset();
  renderer.setPaused(true);
  resultsShown = false;
  prevStage = null;
  menu.setBusy(null);
  menu.setStatus('', 'info');
  menu.setBest(settings.best);
  menu.setMuted(settings.muted);
  pushAuthUi();
  menu.show();
  applyTouchMode();
  if (s) {
    s.handlers = {};
    void s.leave();
  }
}

// ── Pause ─────────────────────────────────────────────────────────────────────
function openPause(): void {
  const s = session;
  if (!s || screen !== 'game' || pauseOverlay.isOpen || resultsOverlay.isOpen || hostLeft.isOpen) return;
  const solo = s.mode === 'local';
  pauseOverlay.show({ solo, muted: settings.muted });
  input.setEnabled(false);
  input.reset();
  touch.setVisible(false);
  if (solo) {
    s.setLocalPaused(true);
    renderer.setPaused(true);
  }
}

function closePause(): void {
  if (!pauseOverlay.isOpen) return;
  pauseOverlay.hide();
  const s = session;
  if (s && screen === 'game') {
    if (s.mode === 'local') {
      s.setLocalPaused(false);
      renderer.setPaused(false);
    }
    if (!resultsOverlay.isOpen && !hostLeft.isOpen) input.setEnabled(true);
    lastFrame = performance.now();
  }
  applyTouchMode();
}

// ── Frame loop ────────────────────────────────────────────────────────────────
let lastFrame = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
const localInput: LocalInputFrame = { moveX: 0, moveY: 0, aim: 0, attack: false, dashSeq: 0 };

function frame(nowMs: number): void {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.25, (nowMs - lastFrame) / 1000));
  lastFrame = nowMs;
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    hud.setFps(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;
  }

  const s = session;
  if (!s || screen !== 'game') return;

  const localId = s.localPeerId;
  const snap = s.latestSnapshot;
  const built = input.build(renderer.camera, snap, localId);
  localInput.moveX = built.moveX;
  localInput.moveY = built.moveY;
  localInput.aim = built.aim;
  localInput.attack = built.attack;
  localInput.dashSeq = built.dashSeq;
  localInput.sprint = built.sprint === true;
  // Always publish the frame (neutral while paused/menu) so remote matches stay live.
  s.setInput(localInput);
  renderer.setLocalInput(localId, {
    seq: 0, moveX: localInput.moveX, moveY: localInput.moveY, aim: localInput.aim,
    attack: localInput.attack, dashSeq: localInput.dashSeq,
  }, s.recentInputs, !s.hasLocalAuthority);
  renderer.render(nowMs / 1000);
  hud.tick(nowMs);
  if (resultsOverlay.isOpen) resultsOverlay.tick(nowMs);
}

// ── Global events ─────────────────────────────────────────────────────────────
let resizeRaf = 0;
function scheduleResize(): void {
  if (resizeRaf !== 0) return;
  resizeRaf = window.requestAnimationFrame(() => {
    resizeRaf = 0;
    applyLayout();
  });
}

window.addEventListener('resize', () => applyLayout());
window.addEventListener('orientationchange', () => {
  applyLayout();
  window.setTimeout(applyLayout, 120);
  window.setTimeout(applyLayout, 360);
});
if (typeof ResizeObserver !== 'undefined') {
  // Theo dõi viewport thật (thanh địa chỉ / bàn phím ảo / xoay màn hình) và canvas.
  const ro = new ResizeObserver(() => scheduleResize());
  ro.observe(document.documentElement);
}
window.visualViewport?.addEventListener('resize', scheduleResize);

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (screen !== 'game') return;
  if (hostLeft.isOpen || resultsOverlay.isOpen) return;
  if (pauseOverlay.isOpen) {
    e.preventDefault();
    closePause();
    return;
  }
  e.preventDefault();
  openPause();
});

const unlockAudio = (): void => {
  audio.unlock();
};
window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

window.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' && !hadTouch) {
    hadTouch = true;
    applyLayout();
  }
}, { capture: true, passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    const s = session;
    if (s && s.mode === 'local' && screen === 'game' && !pauseOverlay.isOpen && !resultsOverlay.isOpen) {
      openPause();
    }
  } else {
    lastFrame = performance.now();
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('contextmenu', (e) => {
  if (screen === 'game' && !(e.target instanceof HTMLInputElement)) e.preventDefault();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('selectstart', (e) => {
  if (screen === 'game') e.preventDefault();
});

reducedMotionQuery.addEventListener('change', () => {
  renderer.setReducedMotion(reducedMotionQuery.matches);
});

window.addEventListener('beforeunload', () => {
  try { presence.sayGoodbye(); } catch { /* page is unloading */ }
  const s = session;
  if (s && s.mode !== 'local') {
    try { void s.leave(); } catch { /* page is unloading */ }
  }
});

// ── Boot ──────────────────────────────────────────────────────────────────────
document.body.dataset.screen = 'menu';
applyLayout();
renderer.setPaused(true);
menu.show();
menu.setMuted(settings.muted);
menu.setBest(settings.best);
if (inviteCode) {
  menu.setStatus(`Bạn được mời vào phòng ${inviteCode}. Nhập tên và bấm "Vào phòng" để tham gia!`, 'info');
}
void restoreIdentityAtBoot();
requestAnimationFrame(frame);

// Debug handle for automated smoke tests / gallery captures (local host-only helpers; never sent over the wire).
interface DebugEventRecord {
  readonly cursor: number;
  readonly tick: number;
  readonly e: GameEvent;
}
const debugEvents: DebugEventRecord[] = [];
const debugLoggedSnaps = new WeakSet<Snapshot>();
let debugEventCursor = 0;
/** Ghi lại mọi event của từng snapshot (kể cả tick bị bỏ qua giữa các lần poll) cho test tự động. */
function recordDebugEvents(snap: Snapshot): void {
  if (debugLoggedSnaps.has(snap)) return;
  debugLoggedSnaps.add(snap);
  for (let i = 0; i < snap.events.length; i++) {
    debugEventCursor++;
    debugEvents.push({ cursor: debugEventCursor, tick: snap.tick, e: snap.events[i]! });
  }
  // Ring buffer: chỉ giữ các event gần nhất để không phình bộ nhớ trong trận dài.
  if (debugEvents.length > 600) debugEvents.splice(0, debugEvents.length - 600);
}
declare global {
  interface Window {
    __evowars?: {
      readonly screen: () => Screen;
      readonly mode: () => SessionMode | null;
      readonly phase: () => string | null;
      readonly localId: () => string | null;
      readonly roomCode: () => string;
      readonly latestSnapshot: () => Snapshot | null;
      readonly fps: () => number;
      readonly cameraZoom: () => number;
      readonly grantXp: (amount: number) => boolean;
      readonly grantExp: (amount: number) => boolean;
      readonly clearBots: () => number;
      readonly clearPickups: () => number;
      readonly spawnPickup: (kind: PickupKind, offset?: number) => boolean;
      readonly kill: (id?: string) => boolean;
      readonly setTimeLeft: (sec: number) => boolean;
      readonly renderPos: () => { x: number; y: number } | null;
      readonly eventCursor: () => number;
      readonly eventsSince: (cursor: number) => readonly DebugEventRecord[];
      readonly authState: () => {
        configured: boolean; signedIn: boolean; provider: AuthProvider; username: string;
        sub: string | null; name: string; verified: boolean; avatar: string;
        stats: WarriorStats;
      };
      readonly signInWithGoogleCredential: (credential: string) => boolean;
      readonly signOutGoogle: () => void;
      readonly localAuth: (mode: 'login' | 'register', username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
      readonly directoryStatus: () => DirectoryState;
      readonly directoryPing: () => number | null;
      readonly publicRooms: () => readonly MenuRoomView[];
      readonly presenceStatus: () => DirectoryState;
      readonly presenceWanted: () => boolean;
    };
  }
}
let fpsProbe = 0;
window.__evowars = {
  screen: () => screen,
  mode: () => session?.mode ?? null,
  phase: () => (session ? session.phase : null),
  localId: () => session?.localPeerId ?? null,
  roomCode: () => session?.roomCode ?? '',
  latestSnapshot: () => session?.latestSnapshot ?? null,
  fps: () => fpsProbe,
  cameraZoom: () => renderer.camera.zoom,
  grantXp: (amount: number) => session?.debugGrantXp(amount) ?? false,
  grantExp: (amount: number) => session?.debugGrantExp(amount) ?? false,
  clearBots: () => session?.debugClearBots() ?? 0,
  clearPickups: () => session?.debugClearPickups() ?? 0,
  spawnPickup: (kind: PickupKind, offset = 84) => session?.debugSpawnPickup(kind, offset) ?? false,
  kill: (id?: string) => session?.debugKill(id) ?? false,
  setTimeLeft: (sec: number) => session?.debugSetTimeLeft(sec) ?? false,
  renderPos: () => renderer.localVisualPosition,
  eventCursor: () => debugEventCursor,
  eventsSince: (cursor: number) => debugEvents.filter((r) => r.cursor > cursor),
  authState: () => {
    const clean = sanitizeProfile(settings.profile, 0);
    return {
      configured: auth.configured,
      signedIn: googleUser !== null || localUser !== null,
      provider: activeProvider(),
      username: localUser?.username ?? '',
      sub: googleUser?.sub ?? null,
      name: clean.name,
      verified: googleUser !== null && clean.verified === true,
      avatar: googleUser ? sanitizeAvatarUrl(googleUser.picture) : '',
      stats: { ...warriorStats },
    };
  },
  signInWithGoogleCredential: (credential: string) => {
    try {
      const user = auth.acceptCredential(credential);
      void handleGoogleSignedIn(user);
      return true;
    } catch {
      return false;
    }
  },
  signOutGoogle: () => { void signOutToGuest(); },
  localAuth: async (mode, username, password) => {
    try {
      const error = await handleLocalAuth(mode, username, password);
      return error ? { ok: false, error } : { ok: true };
    } catch (e) {
      return { ok: false, error: errorText(e) };
    }
  },
  directoryStatus: () => directory.status,
  directoryPing: () => directory.ping,
  publicRooms: () => directory.rooms.map(toMenuRoom),
  presenceStatus: () => presence.status,
  presenceWanted: () => presence.wanted,
};
// Expose the smoothed FPS for the diagnostics hook without touching the HUD path.
const origSetFps = hud.setFps.bind(hud);
hud.setFps = (v: number) => {
  fpsProbe = v;
  origSetFps(v);
};

// ── PWA: service worker chỉ đăng ký ở bản production (không ảnh hưởng dev/HMR) ──
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* SW không bắt buộc — game vẫn chạy bình thường nếu đăng ký thất bại */
    });
  });
}

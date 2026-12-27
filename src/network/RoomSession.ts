import {
  FIXED_DT, INPUT_SEND_HZ, MAX_HUMANS, PING_INTERVAL_MS,
  isValidRoomCode, sanitizeProfile, sanitizeRoomCode,
} from '../shared/constants';
import {
  PROTOCOL_VERSION, isC2H, isH2C, type AdapterMessage, type C2HMessage, type H2CMessage,
} from '../shared/protocol';
import type {
  ClientInput, LobbyState, PickupKind, PlayerProfile, RoomPhase, RoomSettings, Snapshot,
} from '../shared/types';
import { RoomAuthority } from '../core/RoomAuthority';
import {
  NetworkError, errorMessageVi, type ConnectionStatus, type NetworkAdapter, type PeerId,
} from './NetworkAdapter';
import { PeerJsAdapter } from './peerjs/PeerJsAdapter';
import { SocketIoAdapter } from './socketio/SocketIoAdapter';
import { hostPeerId } from './roomCode';

export type SessionMode = 'local' | 'p2p-host' | 'p2p-client' | 'server-host' | 'server-client';

export interface SessionHandlers {
  onLobby?: (lobby: LobbyState) => void;
  onSnapshot?: (snap: Snapshot, recvSec: number) => void;
  onNotice?: (message: string, kind: 'info' | 'warn' | 'success') => void;
  onError?: (code: string, message: string) => void;
  onHostLeft?: (reason: string) => void;
  /** Host chủ động đóng phòng (VD hết giờ Đấu Trường Vô Tận); phiên đã được dọn sạch. */
  onRoomClosed?: (reason: string) => void;
  /** Host đã mời người chơi này ra khỏi phòng (kick). */
  onKicked?: (reason: string) => void;
  onStatus?: (status: ConnectionStatus) => void;
  onLatency?: (rttMs: number) => void;
}

export interface LocalInputFrame {
  moveX: number;
  moveY: number;
  aim: number;
  attack: boolean;
  dashSeq: number;
  /** Giữ Tăng tốc (tốn EXP/giây). */
  sprint?: boolean;
}

interface WelcomeWaiter {
  resolve: () => void;
  reject: (err: Error) => void;
}

const nowMs = (): number => performance.now();
const nowSec = (): number => performance.now() / 1000;
const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

function unwrap(raw: AdapterMessage): C2HMessage | H2CMessage {
  if (raw.t === 'relay') return raw.payload;
  return raw;
}

/**
 * High-level room orchestration shared by the UI: wraps a transport adapter and
 * (when hosting locally or via P2P) the authoritative RoomAuthority. It owns the
 * 30 Hz simulation pump, the 30 Hz input pump, server pings and graceful
 * host-leave / reconnect handling. Pure browser-side glue around `src/core`.
 */
export class RoomSession {
  readonly mode: SessionMode;
  readonly role: 'host' | 'client';
  localId: string;
  roomCode = '';
  lobby: LobbyState | null = null;
  latestSnapshot: Snapshot | null = null;
  rttMs = 0;
  handlers: SessionHandlers = {};

  get isHost(): boolean {
    // On the authoritative server the host role can be transferred to another human.
    if (this.lobby) return this.lobby.hostId === this.localPeerId;
    return this.role === 'host';
  }

  /** True when this session runs the authoritative simulation locally (zero network latency). */
  get hasLocalAuthority(): boolean {
    return this.authority !== null;
  }

  get phase(): RoomPhase {
    return this.lobby?.phase ?? 'lobby';
  }

  private adapter: NetworkAdapter | null;
  private authority: RoomAuthority | null = null;
  private readonly profile: PlayerProfile;
  private readonly hostSource: string;
  private readonly unsubs: Array<() => void> = [];
  private handlersBound = false;
  private left = false;
  private lostHost = false;
  private closedByHost = false;
  private closeTeardownTimer: number | null = null;
  private everWelcomed = false;
  private pendingWelcome: WelcomeWaiter | null = null;

  private tickTimer: number | null = null;
  private inputTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastTickAt = 0;
  private tickAccum = 0;
  private localPaused = false;

  private msgSeq = 0;
  private inputSeq = 0;
  private hasInput = false;
  private readonly inputBuf: LocalInputFrame = { moveX: 0, moveY: 0, aim: 0, attack: false, dashSeq: 0, sprint: false };
  /** Recent input frames sent to the host (oldest → newest), used for local prediction replay. */
  private readonly sentInputs: ClientInput[] = [];

  /** Live view of the sent input history; do not mutate. */
  get recentInputs(): readonly ClientInput[] {
    return this.sentInputs;
  }

  private constructor(
    mode: SessionMode,
    role: 'host' | 'client',
    localId: string,
    adapter: NetworkAdapter | null,
    profile: PlayerProfile,
    hostSource = '',
  ) {
    this.mode = mode;
    this.role = role;
    this.localId = localId;
    this.adapter = adapter;
    this.profile = profile;
    this.hostSource = hostSource;
  }

  // ── Factories ───────────────────────────────────────────────────────────────
  /** Offline solo match (host runs the simulation locally, no network). */
  static createLocal(profile: PlayerProfile): RoomSession {
    const clean = sanitizeProfile(profile, 0);
    const s = new RoomSession('local', 'host', 'local', null, clean);
    s.roomCode = 'SOLO';
    s.authority = new RoomAuthority({ roomCode: 'SOLO', hostId: 'local', hostProfile: clean, maxHumans: 2 });
    s.lobby = s.authority.getLobby();
    s.startLoops();
    return s;
  }

  /** Create a P2P room (PeerJS/WebRTC) as host. Resolves with the 5-char room code. */
  static async createP2PHost(profile: PlayerProfile): Promise<RoomSession> {
    const clean = sanitizeProfile(profile, 0);
    const adapter = new PeerJsAdapter();
    let code: string;
    try {
      code = await adapter.createRoom({ displayName: clean.name, profile: clean });
    } catch (e) {
      adapter.destroy();
      throw e;
    }
    const s = new RoomSession('p2p-host', 'host', adapter.localId, adapter, clean);
    s.roomCode = code;
    s.authority = new RoomAuthority({
      roomCode: code, hostId: adapter.localId, hostProfile: clean, maxHumans: MAX_HUMANS,
    });
    s.lobby = s.authority.getLobby();
    s.bindAdapter();
    s.startLoops();
    return s;
  }

  /** Create a room on the optional authoritative Socket.io server. */
  static async createServerHost(url: string, profile: PlayerProfile): Promise<RoomSession> {
    const clean = sanitizeProfile(profile, 0);
    const adapter = new SocketIoAdapter(url);
    const s = new RoomSession('server-host', 'host', adapter.localId, adapter, clean);
    s.bindAdapter();
    const welcome = s.armWelcome(14000);
    welcome.catch(() => { /* surfaced through the awaited path below */ });
    try {
      const code = await adapter.createRoom({ displayName: clean.name, profile: clean });
      s.roomCode = code;
      await welcome;
    } catch (e) {
      await s.abort();
      throw e;
    }
    s.startLoops();
    return s;
  }

  /** Join an existing P2P room by 5-char code. Resolves once the host welcomes us. */
  static async joinP2P(code: string, profile: PlayerProfile): Promise<RoomSession> {
    const cleanCode = sanitizeRoomCode(code);
    if (!isValidRoomCode(cleanCode)) {
      throw new NetworkError('INVALID_ROOM', errorMessageVi('INVALID_ROOM'));
    }
    const clean = sanitizeProfile(profile, 0);
    const adapter = new PeerJsAdapter();
    const s = new RoomSession('p2p-client', 'client', '', adapter, clean, hostPeerId(cleanCode));
    s.roomCode = cleanCode;
    s.bindAdapter();
    const welcome = s.armWelcome(22000);
    welcome.catch(() => { /* surfaced through the awaited path below */ });
    try {
      await adapter.joinRoom(cleanCode, { displayName: clean.name, profile: clean });
      s.localId = adapter.localId;
      await welcome;
    } catch (e) {
      await s.abort();
      throw e;
    }
    s.startLoops();
    return s;
  }

  /** Join a room on the optional authoritative Socket.io server. */
  static async joinServer(url: string, code: string, profile: PlayerProfile): Promise<RoomSession> {
    const cleanCode = sanitizeRoomCode(code);
    if (!isValidRoomCode(cleanCode)) {
      throw new NetworkError('INVALID_ROOM', errorMessageVi('INVALID_ROOM'));
    }
    const clean = sanitizeProfile(profile, 0);
    const adapter = new SocketIoAdapter(url);
    const s = new RoomSession('server-client', 'client', adapter.localId, adapter, clean, 'host');
    s.roomCode = cleanCode;
    s.bindAdapter();
    const welcome = s.armWelcome(14000);
    welcome.catch(() => { /* surfaced through the awaited path below */ });
    try {
      await adapter.joinRoom(cleanCode, { displayName: clean.name, profile: clean });
      await welcome;
    } catch (e) {
      await s.abort();
      throw e;
    }
    s.startLoops();
    return s;
  }

  // ── Adapter wiring ──────────────────────────────────────────────────────────
  private bindAdapter(): void {
    const adapter = this.adapter;
    if (!adapter || this.handlersBound) return;
    this.handlersBound = true;
    this.unsubs.push(adapter.onMessage((from, raw) => this.onAdapterMessage(from, raw)));
    this.unsubs.push(adapter.onPeerJoin((peer) => this.onPeerJoin(peer)));
    this.unsubs.push(adapter.onPeerLeave((peer) => this.onPeerLeave(peer)));
    this.unsubs.push(adapter.onStatus((status) => this.onAdapterStatus(status)));
  }

  private unbindAdapter(): void {
    for (const u of this.unsubs) {
      try { u(); } catch { /* ignore */ }
    }
    this.unsubs.length = 0;
    this.handlersBound = false;
  }

  private armWelcome(timeoutMs: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let waiter: WelcomeWaiter;
      const timer = window.setTimeout(() => {
        if (this.pendingWelcome === waiter) this.pendingWelcome = null;
        reject(new NetworkError('TIMEOUT', 'Hết thời gian chờ chủ phòng phản hồi.'));
      }, timeoutMs);
      waiter = {
        resolve: () => {
          window.clearTimeout(timer);
          if (this.pendingWelcome === waiter) this.pendingWelcome = null;
          resolve();
        },
        reject: (err: Error) => {
          window.clearTimeout(timer);
          if (this.pendingWelcome === waiter) this.pendingWelcome = null;
          reject(err);
        },
      };
      this.pendingWelcome = waiter;
    });
  }

  /** Cleanup after a failed create/join attempt (never throws). */
  private async abort(): Promise<void> {
    this.stopTimers();
    this.left = true;
    this.unbindAdapter();
    const adapter = this.adapter;
    this.adapter = null;
    if (this.pendingWelcome) {
      const waiter = this.pendingWelcome;
      this.pendingWelcome = null;
      try { waiter.reject(new NetworkError('CONNECTION_FAILED', 'Đã huỷ kết nối.')); } catch { /* ignore */ }
    }
    if (adapter) {
      try { await adapter.leaveRoom(); } catch { /* ignore */ }
      try { adapter.destroy(); } catch { /* ignore */ }
    }
  }

  // ── Loops ───────────────────────────────────────────────────────────────────
  private startLoops(): void {
    if (this.left) return;
    if (this.authority) {
      this.lastTickAt = nowMs();
      this.tickAccum = 0;
      this.tickTimer = window.setInterval(() => this.pumpAuthority(), 15);
    }
    this.inputTimer = window.setInterval(
      () => this.pumpInput(),
      Math.max(16, Math.round(1000 / INPUT_SEND_HZ)),
    );
    if (this.mode !== 'local') {
      this.sendPing();
      this.pingTimer = window.setInterval(() => this.sendPing(), PING_INTERVAL_MS);
    }
  }

  private stopTimers(): void {
    if (this.tickTimer !== null) { window.clearInterval(this.tickTimer); this.tickTimer = null; }
    if (this.inputTimer !== null) { window.clearInterval(this.inputTimer); this.inputTimer = null; }
    if (this.pingTimer !== null) { window.clearInterval(this.pingTimer); this.pingTimer = null; }
  }

  private pumpAuthority(): void {
    const auth = this.authority;
    if (!auth) return;
    const now = nowMs();
    if (this.localPaused) {
      this.lastTickAt = now;
      this.tickAccum = 0;
      return;
    }
    let dt = (now - this.lastTickAt) / 1000;
    this.lastTickAt = now;
    if (dt <= 0) return;
    if (dt > 0.25) dt = 0.25;
    this.tickAccum += dt;
    let steps = 0;
    while (this.tickAccum >= FIXED_DT && steps < 8) {
      auth.tick(FIXED_DT);
      this.tickAccum -= FIXED_DT;
      steps++;
    }
    if (steps > 0) this.pumpOutbox();
  }

  private pumpInput(): void {
    if (this.left || !this.hasInput) return;
    if (!this.lobby || this.lobby.phase === 'lobby') return;
    this.inputSeq++;
    const input: ClientInput = {
      seq: this.inputSeq,
      moveX: this.inputBuf.moveX,
      moveY: this.inputBuf.moveY,
      aim: this.inputBuf.aim,
      attack: this.inputBuf.attack,
      dashSeq: this.inputBuf.dashSeq,
      sprint: this.inputBuf.sprint === true,
    };
    this.sentInputs.push(input);
    if (this.sentInputs.length > 48) this.sentInputs.shift();
    this.emitC2H({ t: 'input', v: PROTOCOL_VERSION, seq: this.nextSeq(), input });
  }

  private nextSeq(): number {
    this.msgSeq = (this.msgSeq + 1) % 2_000_000_000;
    return this.msgSeq;
  }

  private sendPing(): void {
    if (this.left || this.mode === 'local') return;
    this.emitC2H({ t: 'ping', v: PROTOCOL_VERSION, seq: this.nextSeq(), ts: nowMs() });
  }

  // ── Outbound plumbing ───────────────────────────────────────────────────────
  private emitC2H(msg: C2HMessage): void {
    if (this.left) return;
    const auth = this.authority;
    if (auth) {
      auth.handle(this.localId, msg);
      this.pumpOutbox();
      return;
    }
    this.adapter?.send(msg);
  }

  private pumpOutbox(): void {
    const auth = this.authority;
    if (!auth) return;
    const out = auth.flush();
    for (let i = 0; i < out.length; i++) {
      const item = out[i]!;
      if (item.to === null) {
        if (this.adapter) this.adapter.send(item.msg);
        this.deliverH2C(item.msg);
      } else if (item.to === this.localId) {
        this.deliverH2C(item.msg);
      } else if (this.adapter) {
        this.adapter.send(item.msg, item.to);
      }
    }
  }

  private deliverH2C(msg: H2CMessage): void {
    switch (msg.t) {
      case 'welcome':
        this.everWelcomed = true;
        this.lobby = msg.lobby;
        this.roomCode = msg.lobby.roomCode;
        if (this.pendingWelcome) this.pendingWelcome.resolve();
        this.handlers.onLobby?.(msg.lobby);
        break;
      case 'lobby':
        this.lobby = msg.lobby;
        this.handlers.onLobby?.(msg.lobby);
        break;
      case 'snapshot':
        this.latestSnapshot = msg.snap;
        this.handlers.onSnapshot?.(msg.snap, nowSec());
        break;
      case 'notice':
        this.handlers.onNotice?.(msg.message, msg.kind ?? 'info');
        break;
      case 'error':
        if (this.pendingWelcome) {
          this.pendingWelcome.reject(new NetworkError(msg.code, msg.message));
        } else {
          this.handlers.onError?.(msg.code, msg.message);
        }
        break;
      case 'pong': {
        const rtt = Math.max(0, Math.round(nowMs() - msg.ts));
        this.rttMs = rtt;
        this.handlers.onLatency?.(rtt);
        break;
      }
      case 'hostLeft':
        this.handleHostLeft(msg.reason ?? 'Chủ phòng đã rời phòng.');
        break;
      case 'kicked':
        this.handleKicked(msg.reason || 'Bạn đã bị chủ phòng mời ra khỏi phòng.');
        break;
      case 'roomClosed':
        this.handleRoomClosed(msg.reason ?? 'Phòng đã đóng.');
        break;
    }
  }

  // ── Adapter events ──────────────────────────────────────────────────────────
  private onAdapterMessage(from: PeerId, raw: AdapterMessage): void {
    const msg = unwrap(raw);
    if (!msg || typeof msg !== 'object') return;
    const auth = this.authority;
    if (auth) {
      // Host: only client→host messages are accepted; everything is validated in RoomAuthority.
      if (!isC2H(msg)) return;
      if (msg.v !== PROTOCOL_VERSION && msg.t !== 'hello' && msg.t !== 'ping') return;
      auth.handle(from, msg);
      this.pumpOutbox();
      return;
    }
    // Client (including browser host on the Socket.io server): only host→client messages.
    if (this.hostSource && from !== this.hostSource) return;
    if (!isH2C(msg) || msg.v !== PROTOCOL_VERSION) return;
    this.deliverH2C(msg);
  }

  private sendHello(): void {
    const adapter = this.adapter;
    if (!adapter) return;
    const id = adapter.localId || this.localId;
    if (!id) return;
    adapter.send({
      t: 'hello', v: PROTOCOL_VERSION, seq: this.nextSeq(), clientId: id, profile: this.profile,
    });
  }

  private onPeerJoin(peer: PeerId): void {
    if (this.left) return;
    if (this.mode === 'p2p-host') return; // authority handles clients via hello
    if (this.mode === 'p2p-client' && peer === this.hostSource) this.sendHello();
    else if (this.mode === 'server-host' || this.mode === 'server-client') this.sendHello();
  }

  private onPeerLeave(peer: PeerId): void {
    if (this.left) return;
    if (this.mode === 'p2p-client' && peer === this.hostSource) {
      // Transport will retry on its own; the overlay reacts to status changes.
      return;
    }
  }

  private onAdapterStatus(status: ConnectionStatus): void {
    if (this.left) return;
    this.handlers.onStatus?.(status);
    if (status === 'error' && this.everWelcomed && this.role === 'client' && !this.lostHost) {
      this.handleHostLeft('Mất kết nối với chủ phòng. Phòng có thể đã đóng hoặc mạng gặp sự cố.');
    }
    if (status === 'error' && this.everWelcomed && this.mode === 'server-host' && !this.lostHost) {
      this.handlers.onError?.('CONNECTION_FAILED', 'Mất kết nối tới máy chủ. Trận đấu có thể vẫn tiếp tục — hãy thử tải lại hoặc vào lại phòng.');
    }
  }

  private handleKicked(reason: string): void {
    if (this.lostHost || this.left) return;
    this.lostHost = true;
    if (this.pingTimer !== null) { window.clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.inputTimer !== null) { window.clearInterval(this.inputTimer); this.inputTimer = null; }
    this.handlers.onKicked?.(reason);
  }

  private handleHostLeft(reason: string): void {
    if (this.lostHost || this.left) return;
    this.lostHost = true;
    if (this.pingTimer !== null) { window.clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.inputTimer !== null) { window.clearInterval(this.inputTimer); this.inputTimer = null; }
    this.handlers.onHostLeft?.(reason);
  }

  /**
   * Phòng đóng chủ động từ host (hết giờ Đấu Trường Vô Tận): dừng mọi timer,
   * gửi/giải phóng adapter rồi báo UI về menu chính. Host P2P chờ ~220ms để gói
   * `roomClosed` kịp bay tới các peer trước khi đóng DataConnection.
   */
  private handleRoomClosed(reason: string): void {
    if (this.closedByHost || this.left) return;
    this.closedByHost = true;
    this.left = true;
    this.lostHost = true;
    this.stopTimers();
    this.authority = null;
    const adapter = this.adapter;
    const finish = (): void => {
      this.closeTeardownTimer = null;
      this.unbindAdapter();
      if (this.adapter === adapter) this.adapter = null;
      if (adapter) {
        try { void adapter.leaveRoom().catch(() => { /* ignore */ }); } catch { /* ignore */ }
        try { adapter.destroy(); } catch { /* ignore */ }
      }
      const h = this.handlers;
      this.handlers = {};
      h.onRoomClosed?.(reason);
    };
    if (this.mode === 'p2p-host' && adapter) {
      this.closeTeardownTimer = window.setTimeout(finish, 220);
    } else {
      finish();
    }
  }

  // ── Public host actions ─────────────────────────────────────────────────────
  setReady(ready: boolean): void {
    this.emitC2H({ t: 'ready', v: PROTOCOL_VERSION, seq: this.nextSeq(), ready });
  }

  updateSettings(settings: RoomSettings): void {
    this.emitC2H({ t: 'settings', v: PROTOCOL_VERSION, seq: this.nextSeq(), settings });
  }

  startMatch(): void {
    this.emitC2H({ t: 'start', v: PROTOCOL_VERSION, seq: this.nextSeq() });
  }

  toLobby(): void {
    this.emitC2H({ t: 'toLobby', v: PROTOCOL_VERSION, seq: this.nextSeq() });
  }

  /** Results screen: back to lobby and immediately start another match (host only). */
  playAgain(): void {
    if (!this.isHost) return;
    if (this.lobby?.phase === 'ended') {
      this.toLobby();
      this.startMatch();
    } else if (this.lobby?.phase === 'lobby') {
      this.startMatch();
    }
  }

  respawn(): void {
    this.emitC2H({ t: 'respawn', v: PROTOCOL_VERSION, seq: this.nextSeq() });
  }

  /** Host only: show/hide the room in the public room browser (authoritative lobby updates). */
  setPublic(isPublic: boolean): void {
    this.emitC2H({ t: 'lobbyMeta', v: PROTOCOL_VERSION, seq: this.nextSeq(), isPublic: isPublic === true });
  }

  /** Host only: remove a guest from the room. */
  kick(targetId: string): void {
    if (typeof targetId !== 'string' || !targetId) return;
    this.emitC2H({ t: 'kick', v: PROTOCOL_VERSION, seq: this.nextSeq(), targetId });
  }

  /** Dev/test helper (host only): grant XP to the local participant. */
  debugGrantXp(amount: number): boolean {
    return this.hostAuthority?.debugGrantXp(this.localPeerId, amount) ?? false;
  }

  /** Dev/test helper (host only): grant EXP tiêu hao (Lướt/Tăng tốc). */
  debugGrantExp(amount: number): boolean {
    return this.hostAuthority?.debugGrantExp(this.localPeerId, amount) ?? false;
  }

  /** Dev/test helper (host only): remove all bots so only humans remain in the sim. */
  debugClearBots(): number {
    return this.hostAuthority?.debugClearBots() ?? 0;
  }

  /** Dev/test helper (host only): clear pickups + stop ambient orb/item spawning. */
  debugClearPickups(): number {
    return this.hostAuthority?.debugClearPickups() ?? 0;
  }

  /** Dev/test helper (host only): spawn an item near the local participant. */
  debugSpawnPickup(kind: PickupKind, offset = 84): boolean {
    return this.hostAuthority?.debugSpawnPickup(this.localPeerId, kind, offset) ?? false;
  }

  /** Dev/test helper (host only): force-kill a fighter (local or remote id). */
  debugKill(clientId?: string): boolean {
    return this.hostAuthority?.debugKill(clientId ?? this.localPeerId) ?? false;
  }

  /** Dev/test helper (host only): jump the match clock so `timeLeft` = sec. */
  debugSetTimeLeft(sec: number): boolean {
    return this.hostAuthority?.debugSetTimeLeft(sec) ?? false;
  }

  /** Store the newest input frame; it is sent at INPUT_SEND_HZ while a match is live. */
  setInput(frame: LocalInputFrame): void {
    this.inputBuf.moveX = frame.moveX;
    this.inputBuf.moveY = frame.moveY;
    this.inputBuf.aim = frame.aim;
    this.inputBuf.attack = frame.attack;
    this.inputBuf.dashSeq = frame.dashSeq;
    this.inputBuf.sprint = frame.sprint === true;
    this.hasInput = true;
  }

  /** Pause only applies to solo/local matches (network matches must stay live for peers). */
  setLocalPaused(paused: boolean): void {
    if (this.mode !== 'local') return;
    this.localPaused = paused;
    this.lastTickAt = nowMs();
    this.tickAccum = 0;
  }

  get isLocalPaused(): boolean {
    return this.localPaused;
  }

  // ── Teardown ────────────────────────────────────────────────────────────────
  async leave(): Promise<void> {
    if (this.left) {
      if (this.closeTeardownTimer !== null) {
        window.clearTimeout(this.closeTeardownTimer);
        this.closeTeardownTimer = null;
      }
      return;
    }
    this.left = true;
    this.stopTimers();
    const adapter = this.adapter;
    const auth = this.authority;

    if (this.mode === 'local') {
      this.authority = null;
      this.handlers = {};
      return;
    }

    if (adapter) {
      try {
        if (this.mode === 'p2p-host' && auth) {
          // Tell clients explicitly so they can show a clear message instead of waiting for timeouts.
          adapter.send({
            t: 'hostLeft', v: PROTOCOL_VERSION, seq: this.nextSeq(), candidates: [],
            reason: 'Chủ phòng đã rời phòng.',
          });
          await sleep(160);
        } else if (adapter.status === 'connected' && !this.lostHost) {
          adapter.send({ t: 'leave', v: PROTOCOL_VERSION, seq: this.nextSeq() });
          await sleep(80);
        }
      } catch { /* ignore */ }
    }

    this.unbindAdapter();
    this.authority = null;
    this.adapter = null;
    this.pendingWelcome = null;
    if (adapter) {
      try { await adapter.leaveRoom(); } catch { /* ignore */ }
      try { adapter.destroy(); } catch { /* ignore */ }
    }
    this.handlers = {};
  }

  /** Notify all peers that the host is leaving, then tear down (alias used by UI). */
  async close(): Promise<void> {
    await this.leave();
  }

  // ── Accessors / diagnostics ─────────────────────────────────────────────────
  get localPeerId(): string {
    return this.adapter?.localId ?? this.localId;
  }

  get connectionStatus(): ConnectionStatus {
    return this.adapter?.status ?? (this.mode === 'local' ? 'connected' : 'idle');
  }

  get hostAuthority(): RoomAuthority | null {
    return this.authority;
  }

  get partnerCount(): number {
    if (!this.lobby) return 0;
    let n = 0;
    for (const p of this.lobby.players) if (!p.isBot) n++;
    return n;
  }
}

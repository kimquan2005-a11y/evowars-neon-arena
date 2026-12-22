import Peer, { type DataConnection } from 'peerjs';
import {
  generateRoomCode, isValidRoomCode, sanitizeRoomCode,
} from '../../shared/constants';
import { isAdapterMessage, type AdapterMessage } from '../../shared/protocol';
import { getIceConfig } from '../ice';
import {
  NetworkError, type ConnectionStatus, type NetworkAdapter, type PeerId, type PeerMeta, type RoomOptions,
} from '../NetworkAdapter';
import { appEnv, clientPeerId, hostPeerId, loadClientId } from '../roomCode';

type Handler<T extends unknown[]> = (...args: T) => void;

function peerErrorType(err: unknown): string {
  if (err && typeof err === 'object' && 'type' in err) {
    const t = (err as { type?: unknown }).type;
    if (typeof t === 'string') return t;
  }
  return '';
}

function mapSignalingError(err: unknown): NetworkError {
  const type = peerErrorType(err);
  switch (type) {
    case 'unavailable-id':
      return new NetworkError('UNAVAILABLE_ID', 'Mã phòng vừa được dùng, đang thử mã khác.');
    case 'browser-incompatible':
      return new NetworkError('BROWSER_INCOMPATIBLE', 'Trình duyệt không hỗ trợ WebRTC.');
    case 'invalid-id':
    case 'invalid-key':
      return new NetworkError('SIGNALING_FAILED', 'Máy chủ môi giới từ chối kết nối.');
    default:
      return new NetworkError('SIGNALING_FAILED', 'Không kết nối được máy chủ môi giới P2P.');
  }
}

/**
 * WebRTC P2P adapter (PeerJS public broker + STUN, optional TURN).
 * Host = star centre; clients dial the deterministic host peer id derived from
 * the 5-char room code. Clients auto-retry the same host up to 3 times.
 */
export class PeerJsAdapter implements NetworkAdapter {
  private _role: 'host' | 'client' | null = null;
  private _localId = '';
  private _status: ConnectionStatus = 'idle';
  private readonly env: string;
  private readonly clientId: string;

  private peer: Peer | null = null;
  private conns = new Map<string, DataConnection>();
  private hostConn: DataConnection | null = null;
  private hostId = '';
  private intentional = false;
  private destroyed = false;
  private joined = false;

  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private signalingTimer: number | null = null;

  private opening: { resolve: (p: Peer) => void; reject: (e: Error) => void } | null = null;
  private pendingDial: { reject: (e: Error) => void } | null = null;

  private readonly messageHandlers = new Set<Handler<[PeerId, AdapterMessage]>>();
  private readonly joinHandlers = new Set<Handler<[PeerId, PeerMeta]>>();
  private readonly leaveHandlers = new Set<Handler<[PeerId]>>();
  private readonly statusHandlers = new Set<Handler<[ConnectionStatus]>>();

  constructor(opts: { clientId?: string; env?: string } = {}) {
    this.clientId = opts.clientId ?? loadClientId();
    this.env = opts.env ?? appEnv();
  }

  get role(): 'host' | 'client' | null { return this._role; }
  get localId(): PeerId { return this._localId; }
  get status(): ConnectionStatus { return this._status; }

  // ── Subscriptions ───────────────────────────────────────────────────────────
  onMessage(handler: Handler<[PeerId, AdapterMessage]>): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }
  onPeerJoin(handler: Handler<[PeerId, PeerMeta]>): () => void {
    this.joinHandlers.add(handler);
    return () => this.joinHandlers.delete(handler);
  }
  onPeerLeave(handler: Handler<[PeerId]>): () => void {
    this.leaveHandlers.add(handler);
    return () => this.leaveHandlers.delete(handler);
  }
  onStatus(handler: Handler<[ConnectionStatus]>): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  private setStatus(s: ConnectionStatus): void {
    if (this._status === s) return;
    this._status = s;
    for (const h of this.statusHandlers) h(s);
  }

  private emitMessage(from: PeerId, msg: AdapterMessage): void {
    for (const h of this.messageHandlers) h(from, msg);
  }

  private emitPeerJoin(peer: PeerId, meta: PeerMeta): void {
    for (const h of this.joinHandlers) h(peer, meta);
  }

  private emitPeerLeave(peer: PeerId): void {
    for (const h of this.leaveHandlers) h(peer);
  }

  // ── Peer lifecycle ──────────────────────────────────────────────────────────
  private openPeer(id: string, mode: 'host' | 'client'): Promise<Peer> {
    return new Promise<Peer>((resolve, reject) => {
      let peer: Peer;
      try {
        peer = new Peer(id, { debug: 0, config: getIceConfig() });
      } catch (e) {
        reject(mapSignalingError(e));
        return;
      }
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.opening = null;
        try { peer.destroy(); } catch { /* ignore */ }
        reject(new NetworkError('TIMEOUT', 'Hết thời gian kết nối máy chủ môi giới.'));
      }, 9000);

      const finish = (ok: boolean, arg: Peer | Error): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.opening = null;
        if (ok) resolve(arg as Peer);
        else reject(arg as Error);
      };

      this.opening = {
        resolve: (p) => finish(true, p),
        reject: (e) => finish(false, e),
      };

      this.wirePeer(peer, mode);
    });
  }

  private wirePeer(peer: Peer, mode: 'host' | 'client'): void {
    peer.on('open', () => {
      if (this.opening) {
        this.opening.resolve(peer);
      } else if (this._role === 'host' && !this.intentional && !this.destroyed) {
        this.setStatus('connected');
      }
    });

    peer.on('connection', (conn) => {
      if (mode !== 'host' || this.intentional || this.destroyed) return;
      this.attachHostConn(conn);
    });

    peer.on('error', (err) => {
      const type = peerErrorType(err);
      if (this.opening) {
        this.opening.reject(mapSignalingError(err));
        return;
      }
      if (type === 'peer-unavailable' && this.pendingDial) {
        const reject = this.pendingDial.reject;
        this.pendingDial = null;
        reject(new NetworkError('ROOM_NOT_FOUND', 'Không tìm thấy phòng.'));
        return;
      }
      if (type === 'browser-incompatible') {
        this.setStatus('error');
      }
      // Other runtime errors are reflected through connection/signaling events.
    });

    peer.on('disconnected', () => {
      if (this.intentional || this.destroyed) return;
      // Signaling link dropped; PeerJS can re-register the same id automatically.
      this.setStatus('reconnecting');
      if (this.signalingTimer !== null) window.clearTimeout(this.signalingTimer);
      this.signalingTimer = window.setTimeout(() => {
        this.signalingTimer = null;
        if (this.intentional || this.destroyed || !this.peer) return;
        try {
          if (!this.peer.destroyed) this.peer.reconnect();
        } catch { /* ignore */ }
      }, 400);
    });

    peer.on('close', () => {
      if (this.intentional || this.destroyed) return;
      if (this._role === 'host' && this._status !== 'creating' && this._status !== 'joining') {
        this.setStatus('closed');
      }
    });
  }

  private async ensureClientPeer(forceNew = false): Promise<Peer> {
    if (!forceNew && this.peer && !this.peer.destroyed && !this.peer.disconnected) return this.peer;
    if (this.peer) {
      this.intentional = true; // avoid close handler noise while swapping peers
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
      this.intentional = false;
      await new Promise<void>((r) => window.setTimeout(r, 120));
    }
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const p = await this.openPeer(clientPeerId(this.clientId, this.env), 'client');
        // A fresh client peer has no meaning if we were destroyed meanwhile.
        if (this.destroyed) {
          try { p.destroy(); } catch { /* ignore */ }
          throw new NetworkError('CONNECTION_FAILED', 'Đã huỷ kết nối.');
        }
        this.peer = p;
        return p;
      } catch (e) {
        lastErr = e;
        const code = e instanceof NetworkError ? e.code : '';
        // Retry id collisions immediately; retry a slow/failed broker handshake once.
        if (code === 'UNAVAILABLE_ID' || (code === 'TIMEOUT' && attempt === 0)) {
          await new Promise<void>((r) => window.setTimeout(r, 320 * (attempt + 1)));
          continue;
        }
        throw e;
      }
    }
    throw lastErr instanceof Error ? lastErr : new NetworkError('CONNECTION_FAILED', 'Không thể tạo peer.');
  }

  /**
   * Dial the host with short per-attempt timeouts and retries: the public
   * PeerJS broker occasionally drops a single offer/answer round-trip, and a
   * fresh `connect()` usually succeeds within a couple of seconds.
   */
  private dialHost(timeoutMs: number, attempts = 3): Promise<DataConnection> {
    return new Promise<DataConnection>((resolve, reject) => {
      const peer = this.peer;
      if (!peer || peer.destroyed) {
        reject(new NetworkError('CONNECTION_FAILED', 'Peer chưa sẵn sàng.'));
        return;
      }
      const perAttempt = Math.max(2500, Math.floor(timeoutMs / attempts));
      let attempt = 0;
      let settled = false;
      let current: DataConnection | null = null;
      let attemptTimer: number | null = null;
      const overallTimer = window.setTimeout(() => {
        finish(new NetworkError('TIMEOUT', 'Hết thời gian kết nối tới chủ phòng.'));
      }, timeoutMs);

      const clearAttemptTimer = (): void => {
        if (attemptTimer !== null) {
          window.clearTimeout(attemptTimer);
          attemptTimer = null;
        }
      };
      const finish = (arg: DataConnection | Error): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(overallTimer);
        clearAttemptTimer();
        this.pendingDial = null;
        if (arg instanceof Error) {
          const conn = current;
          current = null;
          if (conn) {
            try { conn.close(); } catch { /* ignore */ }
          }
          reject(arg);
        } else {
          current = null;
          resolve(arg);
        }
      };
      this.pendingDial = { reject: (e) => finish(e) };

      const startAttempt = (): void => {
        if (settled) return;
        if (this.destroyed || this.intentional) {
          finish(new NetworkError('CONNECTION_FAILED', 'Đã huỷ kết nối.'));
          return;
        }
        attempt++;
        let conn: DataConnection;
        try {
          conn = peer.connect(this.hostId, { reliable: true });
        } catch {
          finish(new NetworkError('CONNECTION_FAILED', 'Không thể mở kết nối tới chủ phòng.'));
          return;
        }
        current = conn;
        const thisConn = conn;
        let opened = false;
        const retryOrFail = (err: NetworkError): void => {
          if (settled || opened || current !== thisConn) return;
          clearAttemptTimer();
          current = null;
          try { thisConn.close(); } catch { /* ignore */ }
          if (attempt < attempts) startAttempt();
          else finish(err);
        };
        thisConn.on('open', () => {
          if (settled || current !== thisConn) {
            try { thisConn.close(); } catch { /* ignore */ }
            return;
          }
          opened = true;
          finish(thisConn);
        });
        thisConn.on('error', () => retryOrFail(new NetworkError('CONNECTION_FAILED', 'Kết nối WebRTC thất bại.')));
        attemptTimer = window.setTimeout(() => {
          retryOrFail(new NetworkError('TIMEOUT', 'Hết thời gian kết nối tới chủ phòng.'));
        }, perAttempt);
      };
      startAttempt();
    });
  }

  private attachHostConn(conn: DataConnection): void {
    let opened = false;
    const onOpen = (): void => {
      if (opened || this.destroyed) return;
      opened = true;
      // Replace any stale connection from the same client peer.
      const prev = this.conns.get(conn.peer);
      if (prev && prev !== conn) {
        try { prev.close(); } catch { /* ignore */ }
      }
      this.conns.set(conn.peer, conn);
      this.emitPeerJoin(conn.peer, { isHost: false });
    };
    const onClose = (): void => {
      if (this.conns.get(conn.peer) === conn) {
        this.conns.delete(conn.peer);
        this.emitPeerLeave(conn.peer);
      }
    };
    conn.on('open', onOpen);
    conn.on('data', (data) => {
      if (this.intentional || this.destroyed) return;
      if (!isAdapterMessage(data)) return;
      this.emitMessage(conn.peer, data);
    });
    conn.on('close', onClose);
    conn.on('error', onClose);
    if (conn.open) onOpen();
  }

  private attachHostAsClient(conn: DataConnection): void {
    this.hostConn = conn;
    conn.on('data', (data) => {
      if (this.intentional || this.destroyed) return;
      if (!isAdapterMessage(data)) return;
      this.emitMessage(this.hostId, data);
    });
    const onClosed = (): void => {
      if (this.hostConn !== conn) return;
      this.hostConn = null;
      this.onHostConnectionLost();
    };
    conn.on('close', onClosed);
    conn.on('error', onClosed);
  }

  private onHostConnectionLost(): void {
    if (this.intentional || this.destroyed || this._role !== 'client') return;
    this.emitPeerLeave(this.hostId);
    if (this._status !== 'reconnecting') this.setStatus('reconnecting');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.intentional || this.destroyed) return;
    if (this.reconnectTimer !== null) return;
    if (this.reconnectAttempt >= 3) {
      this.setStatus('error');
      return;
    }
    const delay = [700, 1500, 3000][this.reconnectAttempt] ?? 3000;
    this.reconnectAttempt++;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.attemptReconnect();
    }, delay);
  }

  private async attemptReconnect(): Promise<void> {
    if (this.intentional || this.destroyed || this._role !== 'client') return;
    try {
      const p = this.peer;
      if (!p || p.destroyed || p.disconnected) await this.ensureClientPeer(true);
      const conn = await this.dialHost(8000);
      if (this.intentional || this.destroyed) {
        try { conn.close(); } catch { /* ignore */ }
        return;
      }
      this.reconnectAttempt = 0;
      this.attachHostAsClient(conn);
      this.setStatus('connected');
      this.emitPeerJoin(this.hostId, { isHost: true });
    } catch {
      this.scheduleReconnect();
    }
  }

  // ── NetworkAdapter API ──────────────────────────────────────────────────────
  async createRoom(opts: RoomOptions): Promise<string> {
    await this.leaveInternal();
    this.intentional = false;
    this.destroyed = false;
    this._role = 'host';
    this.setStatus('creating');

    const explicitRaw = opts.code ? sanitizeRoomCode(opts.code) : '';
    if (opts.code && !isValidRoomCode(explicitRaw)) {
      this.setStatus('idle');
      throw new NetworkError('INVALID_ROOM', 'Mã phòng không hợp lệ.');
    }

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = attempt === 0 && explicitRaw ? explicitRaw : generateRoomCode();
      const id = hostPeerId(code, this.env);
      try {
        const peer = await this.openPeer(id, 'host');
        if (this.destroyed) {
          try { peer.destroy(); } catch { /* ignore */ }
          throw new NetworkError('CONNECTION_FAILED', 'Đã huỷ.');
        }
        this.peer = peer;
        this._localId = id;
        this.hostId = id;
        this.setStatus('connected');
        return code;
      } catch (e) {
        lastErr = e;
        if (e instanceof NetworkError && e.code === 'UNAVAILABLE_ID') continue;
        this.setStatus('error');
        throw e;
      }
    }
    this.setStatus('error');
    throw lastErr instanceof Error ? lastErr : new NetworkError('SIGNALING_FAILED', 'Không thể tạo phòng.');
  }

  async joinRoom(code: string, _opts: RoomOptions): Promise<void> {
    await this.leaveInternal();
    const clean = sanitizeRoomCode(code);
    if (!isValidRoomCode(clean)) {
      this.setStatus('idle');
      throw new NetworkError('INVALID_ROOM', 'Mã phòng phải gồm 5 ký tự hợp lệ.');
    }
    this.intentional = false;
    this.destroyed = false;
    this._role = 'client';
    this.hostId = hostPeerId(clean, this.env);
    this.joined = false;
    this.reconnectAttempt = 0;
    this.setStatus('joining');
    try {
      const peer = await this.ensureClientPeer(false);
      this._localId = peer.id;
      const conn = await this.dialHost(12000);
      if (this.destroyed) {
        try { conn.close(); } catch { /* ignore */ }
        throw new NetworkError('CONNECTION_FAILED', 'Đã huỷ.');
      }
      this.attachHostAsClient(conn);
      this.joined = true;
      this.setStatus('connected');
      this.emitPeerJoin(this.hostId, { isHost: true });
    } catch (e) {
      const err = e instanceof NetworkError ? e : new NetworkError('CONNECTION_FAILED', 'Không thể vào phòng.');
      await this.leaveInternal();
      this.setStatus('error');
      throw err;
    }
  }

  send(msg: AdapterMessage, to?: PeerId): void {
    if (this._role === 'host') {
      if (to) {
        const c = this.conns.get(to);
        if (c && c.open) {
          try { c.send(msg); } catch { /* channel closing */ }
        }
        return;
      }
      for (const c of this.conns.values()) {
        if (!c.open) continue;
        try { c.send(msg); } catch { /* channel closing */ }
      }
      return;
    }
    if (this._role === 'client') {
      const c = this.hostConn;
      if (c && c.open) {
        try { c.send(msg); } catch { /* channel closing */ }
      }
    }
  }

  private async leaveInternal(): Promise<void> {
    this.intentional = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.signalingTimer !== null) {
      window.clearTimeout(this.signalingTimer);
      this.signalingTimer = null;
    }
    if (this.pendingDial) {
      const reject = this.pendingDial.reject;
      this.pendingDial = null;
      reject(new NetworkError('CONNECTION_FAILED', 'Đã huỷ kết nối.'));
    }
    if (this.opening) {
      const opening = this.opening;
      this.opening = null;
      opening.reject(new NetworkError('CONNECTION_FAILED', 'Đã huỷ kết nối.'));
    }
    const hostConn = this.hostConn;
    this.hostConn = null;
    if (hostConn) {
      try { hostConn.close(); } catch { /* ignore */ }
    }
    const conns = Array.from(this.conns.values());
    this.conns.clear();
    for (const c of conns) {
      try { c.close(); } catch { /* ignore */ }
    }
    const peer = this.peer;
    this.peer = null;
    if (peer) {
      try { peer.destroy(); } catch { /* ignore */ }
    }
    this.reconnectAttempt = 0;
    this.joined = false;
    // Allow the broker a moment to release ids before a new create/join reuses them.
    await new Promise<void>((r) => window.setTimeout(r, 80));
  }

  async leaveRoom(): Promise<void> {
    const wasActive = this._role !== null;
    await this.leaveInternal();
    this._role = null;
    if (wasActive) this.setStatus('closed');
  }

  destroy(): void {
    this.destroyed = true;
    void this.leaveInternal();
    this._role = null;
    this.messageHandlers.clear();
    this.joinHandlers.clear();
    this.leaveHandlers.clear();
    this.statusHandlers.clear();
  }

  /** True once the initial room handshake succeeded (used by session diagnostics). */
  get hasJoined(): boolean {
    return this.joined;
  }
}

import { io, type Socket } from 'socket.io-client';
import { isValidRoomCode, sanitizeRoomCode } from '../../shared/constants';
import { isAdapterMessage, PROTOCOL_VERSION, type AdapterMessage, type RoomAck } from '../../shared/protocol';
import {
  NetworkError, type ConnectionStatus, type NetworkAdapter, type PeerId, type PeerMeta, type RoomOptions,
} from '../NetworkAdapter';
import { loadClientId } from '../roomCode';

type Handler<T extends unknown[]> = (...args: T) => void;

/**
 * Socket.io transport for the optional authoritative Node server (`server/`).
 * The server runs RoomAuthority; this adapter only carries protocol messages.
 * Every `msg` emit includes the room code so a reconnected socket can re-bind
 * itself with its hello before the server replays the lobby/snapshot.
 */
export class SocketIoAdapter implements NetworkAdapter {
  private _role: 'host' | 'client' | null = null;
  private _localId = '';
  private _status: ConnectionStatus = 'idle';
  private readonly url: string;
  private readonly clientId: string;
  private socket: Socket | null = null;
  private roomCode = '';
  private intentional = false;
  private destroyed = false;

  private readonly messageHandlers = new Set<Handler<[PeerId, AdapterMessage]>>();
  private readonly joinHandlers = new Set<Handler<[PeerId, PeerMeta]>>();
  private readonly leaveHandlers = new Set<Handler<[PeerId]>>();
  private readonly statusHandlers = new Set<Handler<[ConnectionStatus]>>();

  constructor(url: string, opts: { clientId?: string } = {}) {
    this.url = url.trim().replace(/\/+$/, '');
    this.clientId = opts.clientId ?? loadClientId();
  }

  get role(): 'host' | 'client' | null { return this._role; }
  get localId(): PeerId { return this._localId; }
  get status(): ConnectionStatus { return this._status; }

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

  private connectSocket(): Promise<Socket> {
    return new Promise<Socket>((resolve, reject) => {
      if (!this.url) {
        reject(new NetworkError('SERVER_ERROR', 'Chưa cấu hình địa chỉ máy chủ.'));
        return;
      }
      let socket: Socket;
      try {
        socket = io(this.url, {
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: 4,
          reconnectionDelay: 600,
          reconnectionDelayMax: 2500,
          timeout: 9000,
          autoConnect: true,
          forceNew: true,
        });
      } catch {
        reject(new NetworkError('CONNECTION_FAILED', 'Không thể kết nối máy chủ.'));
        return;
      }
      this.socket = socket;
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanupFirst();
        try { socket.disconnect(); } catch { /* ignore */ }
        reject(new NetworkError('TIMEOUT', 'Máy chủ không phản hồi.'));
      }, 10000);
      const onConnect = (): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cleanupFirst();
        this.wireSocket(socket);
        resolve(socket);
      };
      const onConnectError = (err: Error): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cleanupFirst();
        try { socket.disconnect(); } catch { /* ignore */ }
        if (this.socket === socket) this.socket = null;
        reject(new NetworkError('CONNECTION_FAILED', err?.message || 'Không thể kết nối máy chủ.'));
      };
      const cleanupFirst = (): void => {
        socket.off('connect', onConnect);
        socket.off('connect_error', onConnectError);
      };
      socket.on('connect', onConnect);
      socket.on('connect_error', onConnectError);
    });
  }

  private wireSocket(socket: Socket): void {
    socket.on('relay', (raw: unknown) => {
      if (this.intentional || this.destroyed) return;
      if (!isAdapterMessage(raw)) return;
      this.emitMessage('host', raw);
    });
    socket.on('connect', () => {
      if (this.intentional || this.destroyed) return;
      // Reconnect after a drop: re-announce the host peer so the session re-hellos.
      if (this._status === 'reconnecting') {
        this.setStatus('connected');
        this.emitPeerJoin('host', { isHost: true });
      }
    });
    socket.on('disconnect', () => {
      if (this.intentional || this.destroyed) return;
      this.emitPeerLeave('host');
      this.setStatus('reconnecting');
    });
    socket.io.on('reconnect_failed', () => {
      if (this.intentional || this.destroyed) return;
      this.setStatus('error');
    });
  }

  private emitAck<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new NetworkError('TIMEOUT', 'Máy chủ không phản hồi yêu cầu.'));
      }, 9000);
      socket.emit(event, payload, (res: T | undefined) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (res === undefined || res === null) reject(new NetworkError('SERVER_ERROR', 'Máy chủ không phản hồi yêu cầu.'));
        else resolve(res);
      });
    });
  }

  private teardownSocket(): void {
    const s = this.socket;
    this.socket = null;
    if (!s) return;
    try { s.removeAllListeners(); } catch { /* ignore */ }
    try { s.io.removeAllListeners(); } catch { /* ignore */ }
    try { s.disconnect(); } catch { /* ignore */ }
  }

  async createRoom(opts: RoomOptions): Promise<string> {
    await this.leaveRoom();
    this.intentional = false;
    this.destroyed = false;
    this._role = 'host';
    this.setStatus('creating');
    try {
      const socket = await this.connectSocket();
      const ack = await this.emitAck<RoomAck>(socket, 'room:create', {
        clientId: this.clientId,
        profile: opts.profile,
        v: PROTOCOL_VERSION,
      });
      if (!ack || !ack.ok) {
        const code = (ack && (ack.code ?? 'SERVER_ERROR')) || 'SERVER_ERROR';
        throw new NetworkError(code, (ack && ack.message) || 'Không thể tạo phòng trên máy chủ.');
      }
      const code = sanitizeRoomCode(ack.roomCode ?? '');
      if (!isValidRoomCode(code)) throw new NetworkError('SERVER_ERROR', 'Máy chủ trả về mã phòng không hợp lệ.');
      this.roomCode = code;
      this._localId = this.clientId;
      this.setStatus('connected');
      this.emitPeerJoin('host', { isHost: true });
      return code;
    } catch (e) {
      this.teardownSocket();
      this._role = null;
      this.setStatus('error');
      throw e;
    }
  }

  async joinRoom(code: string, _opts: RoomOptions): Promise<void> {
    await this.leaveRoom();
    const clean = sanitizeRoomCode(code);
    if (!isValidRoomCode(clean)) {
      this.setStatus('idle');
      throw new NetworkError('INVALID_ROOM', 'Mã phòng phải gồm 5 ký tự hợp lệ.');
    }
    this.intentional = false;
    this.destroyed = false;
    this._role = 'client';
    this.roomCode = clean;
    this.setStatus('joining');
    try {
      const socket = await this.connectSocket();
      const ack = await this.emitAck<RoomAck>(socket, 'room:join', {
        clientId: this.clientId,
        roomCode: clean,
        v: PROTOCOL_VERSION,
      });
      if (!ack || !ack.ok) {
        const errCode = (ack && (ack.code ?? 'ROOM_NOT_FOUND')) || 'ROOM_NOT_FOUND';
        throw new NetworkError(errCode, (ack && ack.message) || 'Không thể vào phòng.');
      }
      this._localId = this.clientId;
      this.setStatus('connected');
      this.emitPeerJoin('host', { isHost: true });
    } catch (e) {
      this.teardownSocket();
      this._role = null;
      this.setStatus('error');
      throw e;
    }
  }

  send(msg: AdapterMessage, _to?: PeerId): void {
    const s = this.socket;
    if (!s || !s.connected) return;
    try {
      s.emit('msg', { roomCode: this.roomCode, msg });
    } catch { /* socket closing */ }
  }

  async leaveRoom(): Promise<void> {
    const wasActive = this._role !== null || this.socket !== null;
    this.intentional = true;
    this.teardownSocket();
    this.roomCode = '';
    this._role = null;
    if (wasActive) this.setStatus('closed');
  }

  destroy(): void {
    this.destroyed = true;
    void this.leaveRoom();
    this.messageHandlers.clear();
    this.joinHandlers.clear();
    this.leaveHandlers.clear();
    this.statusHandlers.clear();
  }
}

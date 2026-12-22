import type { AdapterMessage } from '../shared/protocol';
import type { PlayerProfile } from '../shared/types';

export type PeerId = string;

export type ConnectionStatus =
  | 'idle'
  | 'creating'
  | 'joining'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'closed';

export interface PeerMeta {
  name?: string;
  isHost?: boolean;
}

export interface RoomOptions {
  /** Optional explicit room code (5 chars from the room-code alphabet). */
  code?: string;
  displayName: string;
  maxPeers?: number;
  /** Optional host profile so the lobby is valid before the first hello. */
  profile?: PlayerProfile;
  /** Per-tab client id (used by Socket.io adapter). */
  clientId?: string;
}

export interface NetworkAdapter {
  readonly role: 'host' | 'client' | null;
  readonly localId: PeerId;
  readonly status: ConnectionStatus;

  createRoom(opts: RoomOptions): Promise<string>;
  joinRoom(code: string, opts: RoomOptions): Promise<void>;
  leaveRoom(): Promise<void>;

  /** `to` undefined => broadcast (host) / send to host (client). */
  send(msg: AdapterMessage, to?: PeerId): void;
  onMessage(handler: (from: PeerId, msg: AdapterMessage) => void): () => void;
  onPeerJoin(handler: (peer: PeerId, meta: PeerMeta) => void): () => void;
  onPeerLeave(handler: (peer: PeerId) => void): () => void;
  onStatus(handler: (status: ConnectionStatus) => void): () => void;

  destroy(): void;
}

/** Error carrying a stable code from NetErrorCode (or a server/authority code). */
export class NetworkError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'NetworkError';
    this.code = code;
  }
}

export function isNetworkError(e: unknown): e is NetworkError {
  return e instanceof NetworkError;
}

export function errorMessageVi(code: string, fallback?: string): string {
  switch (code) {
    case 'ROOM_FULL': return 'Phòng đã đầy người chơi.';
    case 'ROOM_NOT_FOUND': return 'Không tìm thấy phòng với mã này. Kiểm tra lại mã phòng.';
    case 'ROOM_CLOSED': return 'Chủ phòng đã đóng phòng hoặc mất kết nối.';
    case 'ROOM_STARTED': return 'Trận đấu đã bắt đầu. Hãy đợi trận kết thúc để vào lại.';
    case 'INVALID_ROOM': return 'Mã phòng phải gồm đúng 5 ký tự hợp lệ (A–Z trừ I, O; 2–9).';
    case 'TIMEOUT': return 'Hết thời gian kết nối. Kiểm tra mạng rồi thử lại.';
    case 'SIGNALING_FAILED': return 'Không kết nối được máy chủ môi giới P2P. Thử lại hoặc dùng chế độ Solo.';
    case 'CONNECTION_FAILED': return 'Không thể kết nối. Có thể mạng của bạn chặn kết nối P2P (NAT).';
    case 'BROWSER_INCOMPATIBLE': return 'Trình duyệt không hỗ trợ WebRTC. Hãy dùng Chrome, Edge, Firefox hoặc Safari mới.';
    case 'SERVER_ERROR': return fallback ?? 'Máy chủ gặp lỗi. Thử lại sau.';
    default: return fallback ?? 'Lỗi kết nối không xác định.';
  }
}

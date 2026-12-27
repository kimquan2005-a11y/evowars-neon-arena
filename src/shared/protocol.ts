import type { ClientInput, LobbyState, PlayerProfile, RoomSettings, Snapshot } from './types';

/** Bump when the wire format changes. Host rejects mismatched hello messages. */
export const PROTOCOL_VERSION = 2;

/**
 * Client → Host / Server messages. Every wire message carries:
 * - `t`: discriminant type
 * - `v`: protocol version
 * - `seq`: monotonically increasing per-sender sequence (replay/duplicate guard)
 */
export type C2HMessage =
  | { t: 'hello'; v: number; seq: number; clientId: string; profile: PlayerProfile }
  | { t: 'ready'; v: number; seq: number; ready: boolean }
  | { t: 'settings'; v: number; seq: number; settings: RoomSettings }
  | { t: 'start'; v: number; seq: number }
  | { t: 'toLobby'; v: number; seq: number }
  | { t: 'input'; v: number; seq: number; input: ClientInput }
  | { t: 'respawn'; v: number; seq: number }
  | { t: 'ping'; v: number; seq: number; ts: number }
  | { t: 'leave'; v: number; seq: number }
  /** Host-only: remove a guest from the room (validated by RoomAuthority). */
  | { t: 'kick'; v: number; seq: number; targetId: string }
  /** Host-only: publish/hide the room in the public room browser (lobby only). */
  | { t: 'lobbyMeta'; v: number; seq: number; isPublic: boolean };

/** Host / Server → Client messages. */
export type H2CMessage =
  | { t: 'welcome'; v: number; seq: number; youId: string; lobby: LobbyState }
  | { t: 'lobby'; v: number; seq: number; lobby: LobbyState }
  | { t: 'snapshot'; v: number; seq: number; snap: Snapshot }
  | { t: 'pong'; v: number; seq: number; ts: number; now: number }
  | { t: 'error'; v: number; seq: number; code: string; message: string }
  | { t: 'notice'; v: number; seq: number; message: string; kind?: 'info' | 'warn' | 'success' }
  | { t: 'hostLeft'; v: number; seq: number; candidates: string[]; reason?: string }
  /** Host removed this client from the room (kick). */
  | { t: 'kicked'; v: number; seq: number; reason: string }
  /** Phòng chủ động đóng (VD hết 30 phút Đấu Trường Vô Tận); client dọn phiên và về menu. */
  | { t: 'roomClosed'; v: number; seq: number; reason?: string };

export type C2S_Message = C2HMessage;
export type S2C_Message = H2CMessage;
export type NetMessage = C2HMessage | H2CMessage;

/**
 * Low-level transport payloads used by the NetworkAdapter contract.
 * Session-level messages above are wrapped in order to travel through any adapter.
 */
export interface WireEnvelope {
  t: 'relay';
  v: number;
  seq: number;
  payload: NetMessage;
}

export type AdapterMessage = NetMessage | WireEnvelope;

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function isAdapterMessage(raw: unknown): raw is AdapterMessage {
  return isObject(raw) && typeof raw.t === 'string' && typeof raw.v === 'number';
}

const C2H_TYPES: ReadonlySet<string> = new Set<string>([
  'hello', 'ready', 'settings', 'start', 'toLobby', 'input', 'respawn', 'ping', 'leave', 'kick', 'lobbyMeta',
]);
const H2C_TYPES: ReadonlySet<string> = new Set<string>([
  'welcome', 'lobby', 'snapshot', 'pong', 'error', 'notice', 'hostLeft', 'kicked', 'roomClosed',
]);

export function isC2H(raw: unknown): raw is C2HMessage {
  return isObject(raw) && typeof raw.t === 'string' && C2H_TYPES.has(raw.t) && typeof raw.v === 'number';
}

export function isH2C(raw: unknown): raw is H2CMessage {
  return isObject(raw) && typeof raw.t === 'string' && H2C_TYPES.has(raw.t) && typeof raw.v === 'number';
}

/** Socket.io room-level request/ack payloads. */
export interface CreateRoomRequest {
  clientId: string;
  /** Optional host profile so the lobby is valid before the first hello. */
  profile?: PlayerProfile;
}

export interface JoinRoomRequest {
  clientId: string;
  roomCode: string;
}

export interface RoomAck {
  ok: boolean;
  roomCode?: string;
  code?: string;
  message?: string;
}

/**
 * Public room directory — MQTT 3.1.1 over WebSocket (QoS 0) to public brokers.
 *
 * Hosts with "Công khai phòng" enabled publish a small presence heartbeat
 * (~4 s) on `evowars/v1/rooms/<APP_ENV>` and a goodbye packet when they hide
 * or leave. Players scanning the directory subscribe to the same topic, prune
 * stale entries (~14 s) and see an estimated broker RTT ("ping ước tính").
 *
 * Design constraints:
 * - Pure transport directory (no gameplay state): a room code is still joined
 *   through PeerJS P2P afterwards (or the optional Socket.io server).
 * - No secrets, no accounts, no backend: only public info the host explicitly
 *   opts into (room code, host display name/avatar if Google-verified, mode,
 *   player counts, difficulty, duration).
 * - Every payload is treated as untrusted: strict size/schema validation,
 *   sanitized strings, safe avatar hosts only. Errors never throw into the UI.
 * - Never logs to console (network failures surface through `status`).
 */

import {
  ENDLESS_DURATION, GAME_MODES, MAX_DURATION, MAX_HUMANS, MAX_PARTICIPANTS, MIN_DURATION,
  isValidRoomCode, randomBase36, sanitizeAvatarUrl, sanitizeDisplayName,
} from '../shared/constants';
import type { BotDifficulty, GameMode } from '../shared/types';
import { appEnv } from './roomCode';

export const DIRECTORY_PROTOCOL_VERSION = 1;
export const DIRECTORY_TOPIC_PREFIX = 'evowars/v1/rooms';
/** Public WSS MQTT brokers, tried in order (EMQX primary, HiveMQ fallback). */
export const DIRECTORY_BROKERS: readonly string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
/** Host presence heartbeat cadence. */
export const PRESENCE_HEARTBEAT_MS = 4000;
/** Client-side expiry for a room that stops sending heartbeats. */
export const PRESENCE_STALE_MS = 14000;
/** How long a scan listens after subscribing (covers one full heartbeat window). */
export const DIRECTORY_SCAN_WAIT_MS = 4800;
/** Hard cap on a single directory payload (bytes). */
export const DIRECTORY_PAYLOAD_MAX_BYTES = 1024;

export const DIRECTORY_TOPIC = `${DIRECTORY_TOPIC_PREFIX}/${appEnv()}`;

/** Topic scoped to the current build environment so dev rooms never mix with prod. */
export function directoryTopic(env = appEnv()): string {
  return `${DIRECTORY_TOPIC_PREFIX}/${env}`;
}

export type DirectoryState = 'idle' | 'connecting' | 'online' | 'unavailable' | 'stopped';

export interface PresenceDetails {
  code: string;
  hostName: string;
  hostAvatar?: string;
  hostVerified?: boolean;
  mode: GameMode;
  /** Total participants currently in the lobby (humans + bots). */
  players: number;
  /** Human participants currently in the lobby. */
  humans: number;
  /** Maximum humans allowed in the room. */
  maxPlayers: number;
  difficulty: BotDifficulty;
  durationSec: number;
}

/** Wire format for a public room heartbeat. */
export interface RoomPresencePayload {
  v: 1;
  k: 'presence';
  /** Host session nonce (distinguishes a fresh room reusing a code). */
  id: string;
  code: string;
  host: string;
  avatar: string;
  verified: boolean;
  mode: GameMode;
  players: number;
  humans: number;
  max: number;
  difficulty: BotDifficulty;
  duration: number;
  ts: number;
}

export interface RoomByePayload {
  v: 1;
  k: 'bye';
  id: string;
  code: string;
}

export interface RoomDirectoryEntry {
  code: string;
  sessionId: string;
  hostName: string;
  hostAvatar: string;
  hostVerified: boolean;
  mode: GameMode;
  /** Total participants (humans + bots). */
  players: number;
  humans: number;
  /** Max humans allowed. */
  maxPlayers: number;
  /** Global participant cap (humans + bots). */
  totalMax: number;
  difficulty: BotDifficulty;
  durationSec: number;
  /** Estimated broker round-trip latency in ms (null until first pong). */
  pingMs: number | null;
  /** Local monotonic receive time (performance.now). */
  seenAt: number;
  /** True when no human slot remains. */
  full: boolean;
}

// ── MQTT 3.1.1 minimal codec (QoS 0) ─────────────────────────────────────────
const enc = new TextEncoder();
const dec = new TextDecoder();
const EMPTY = new Uint8Array(0);

const PKT_CONNECT = 1;
const PKT_CONNACK = 2;
const PKT_PUBLISH = 3;
const PKT_PUBACK = 4;
const PKT_SUBSCRIBE = 8;
const PKT_SUBACK = 9;
const PKT_PINGREQ = 12;
const PKT_PINGRESP = 13;
const PKT_DISCONNECT = 14;

const KEEP_ALIVE_SEC = 30;
const PING_TICK_MS = 12000;
const PING_TIMEOUT_MS = 8000;

function encodeString(s: string): Uint8Array {
  const bytes = enc.encode(s);
  const len = Math.min(bytes.length, 0xffff);
  const out = new Uint8Array(2 + len);
  out[0] = (len >> 8) & 0xff;
  out[1] = len & 0xff;
  out.set(bytes.subarray(0, len), 2);
  return out;
}

function encodeVarint(n: number): number[] {
  const out: number[] = [];
  let x = Math.max(0, Math.floor(n));
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return out;
}

function joinBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function frame(type: number, flags: number, body: Uint8Array): Uint8Array {
  const rem = encodeVarint(body.length);
  const out = new Uint8Array(1 + rem.length + body.length);
  out[0] = ((type & 0x0f) << 4) | (flags & 0x0f);
  out.set(rem, 1);
  out.set(body, 1 + rem.length);
  return out;
}

function buildConnectBody(clientId: string): Uint8Array {
  return joinBytes([
    encodeString('MQTT'),
    // Protocol level 4 (MQTT 3.1.1), connect flags 0x02 (clean session), keepalive.
    new Uint8Array([4, 0x02, (KEEP_ALIVE_SEC >> 8) & 0xff, KEEP_ALIVE_SEC & 0xff]),
    encodeString(clientId),
  ]);
}

function buildSubscribeBody(packetId: number, topic: string): Uint8Array {
  return joinBytes([
    new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]),
    encodeString(topic),
    new Uint8Array([0]), // requested QoS 0
  ]);
}

function buildPublishBody(topic: string, payload: string): Uint8Array {
  return joinBytes([encodeString(topic), enc.encode(payload)]);
}

interface DecodedPacket {
  type: number;
  flags: number;
  bodyStart: number;
  bodyEnd: number;
  nextOffset: number;
}

/** Decode one MQTT frame at `offset`; null = need more bytes, 'invalid' = malformed stream. */
function decodePacket(buf: Uint8Array, offset: number): DecodedPacket | null | 'invalid' {
  if (buf.length - offset < 2) return null;
  const b0 = buf[offset]!;
  let mult = 1;
  let rem = 0;
  let pos = offset + 1;
  let digits = 0;
  while (true) {
    if (pos >= buf.length) return null;
    const digit = buf[pos++]!;
    rem += (digit & 0x7f) * mult;
    digits++;
    if ((digit & 0x80) === 0) break;
    mult *= 128;
    if (digits >= 4) return 'invalid';
  }
  if (rem > 256 * 1024) return 'invalid';
  const bodyStart = pos;
  const bodyEnd = pos + rem;
  if (buf.length < bodyEnd) return null;
  return { type: b0 >> 4, flags: b0 & 0x0f, bodyStart, bodyEnd, nextOffset: bodyEnd };
}

interface MqttClientHandlers {
  onPublish(topic: string, payload: Uint8Array): void;
  onPing(rttMs: number): void;
  onLost(reason: string): void;
}

/** Single-shot MQTT over WebSocket client: CONNECT → SUBSCRIBE/PUBLISH → heartbeat. */
class MqttClient {
  private ws: WebSocket | null = null;
  private state: 'idle' | 'connecting' | 'connected' | 'closed' = 'idle';
  private rx: Uint8Array = new Uint8Array(0);
  private readonly clientId: string;
  private readonly handlers: MqttClientHandlers;
  private pingTimer: number | null = null;
  private connectTimer: number | null = null;
  private pingSentAt = 0;
  private pingPending = false;
  private subSeq = 0;
  private pendingSub: { id: number; resolve: (ok: boolean) => void } | null = null;
  private settleConnect: ((err?: Error) => void) | null = null;

  constructor(clientId: string, handlers: MqttClientHandlers) {
    this.clientId = clientId;
    this.handlers = handlers;
  }

  get connected(): boolean {
    return this.state === 'connected';
  }

  connect(url: string, timeoutMs = 6500): Promise<void> {
    this.hardClose();
    this.rx = new Uint8Array(0);
    this.state = 'connecting';
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (err?: Error): void => {
        if (settled) return;
        settled = true;
        this.settleConnect = null;
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        if (err) reject(err);
        else resolve();
      };
      this.settleConnect = settle;

      let ws: WebSocket;
      try {
        ws = new WebSocket(url, 'mqtt');
      } catch {
        this.state = 'closed';
        settle(new Error('Không mở được WebSocket tới broker danh sách phòng.'));
        return;
      }
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      this.connectTimer = window.setTimeout(() => {
        if (settled) return;
        settle(new Error('Hết thời gian kết nối broker danh sách phòng.'));
        this.hardClose();
      }, timeoutMs);

      ws.onopen = (): void => {
        if (this.ws !== ws) return;
        try {
          ws.send(frame(PKT_CONNECT, 0, buildConnectBody(this.clientId)));
        } catch {
          settle(new Error('Không gửi được gói CONNECT.'));
          this.hardClose();
        }
      };
      ws.onmessage = (ev: MessageEvent): void => {
        if (this.ws !== ws) return;
        this.onData(ev.data);
      };
      ws.onerror = (): void => {
        if (this.ws !== ws) return;
        if (this.state === 'connecting') {
          settle(new Error('Lỗi kết nối WebSocket tới broker.'));
          this.hardClose();
        }
      };
      ws.onclose = (): void => {
        if (this.ws !== ws) return;
        const wasConnected = this.state === 'connected';
        this.cleanupSocket();
        if (wasConnected) this.handlers.onLost('closed');
      };
    });
  }

  /** Send SUBSCRIBE and resolve true once SUBACK grants QoS 0. */
  subscribe(topic: string): Promise<boolean> {
    if (this.state !== 'connected' || !this.ws) return Promise.resolve(false);
    this.subSeq = (this.subSeq + 1) & 0xffff;
    let id = this.subSeq;
    if (id === 0) {
      this.subSeq = 1;
      id = 1;
    }
    return new Promise<boolean>((resolve) => {
      if (this.pendingSub) this.pendingSub.resolve(false);
      const timer = window.setTimeout(() => {
        if (this.pendingSub?.id === id) this.pendingSub = null;
        resolve(false);
      }, 6000);
      const done = (ok: boolean): void => {
        window.clearTimeout(timer);
        resolve(ok);
      };
      this.pendingSub = { id, resolve: done };
      try {
        this.ws!.send(frame(PKT_SUBSCRIBE, 0x02, buildSubscribeBody(id, topic)));
      } catch {
        if (this.pendingSub?.id === id) this.pendingSub = null;
        done(false);
      }
    });
  }

  publish(topic: string, payload: string): boolean {
    if (this.state !== 'connected' || !this.ws) return false;
    try {
      this.ws.send(frame(PKT_PUBLISH, 0, buildPublishBody(topic, payload)));
      return true;
    } catch {
      return false;
    }
  }

  /** Graceful MQTT DISCONNECT then close the socket. */
  disconnect(): void {
    if (this.ws && this.state === 'connected') {
      try {
        this.ws.send(frame(PKT_DISCONNECT, 0, EMPTY));
      } catch {
        /* socket already gone */
      }
    }
    this.hardClose();
  }

  /** Close immediately without callbacks. */
  hardClose(): void {
    this.cleanupSocket();
    const settle = this.settleConnect;
    this.settleConnect = null;
    if (settle) settle(new Error('Đã đóng kết nối danh sách phòng.'));
  }

  private cleanupSocket(): void {
    this.state = 'closed';
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    this.pingPending = false;
    if (this.pendingSub) {
      this.pendingSub.resolve(false);
      this.pendingSub = null;
    }
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
  }

  private onData(data: unknown): void {
    let bytes: Uint8Array;
    if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
    else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    else return; // unexpected text frame
    if (bytes.length === 0) return;
    const merged = new Uint8Array(this.rx.length + bytes.length);
    merged.set(this.rx, 0);
    merged.set(bytes, this.rx.length);
    this.rx = merged;

    let offset = 0;
    while (offset < this.rx.length) {
      const pkt = decodePacket(this.rx, offset);
      if (pkt === null) break;
      if (pkt === 'invalid') {
        this.handlers.onLost('protocol');
        return;
      }
      offset = pkt.nextOffset;
      this.handlePacket(pkt.type, pkt.flags, this.rx.subarray(pkt.bodyStart, pkt.bodyEnd));
      if (this.state === 'closed') return;
    }
    if (offset > 0) this.rx = this.rx.subarray(offset).slice();
  }

  private handlePacket(type: number, flags: number, body: Uint8Array): void {
    switch (type) {
      case PKT_CONNACK: {
        if (body.length < 2) {
          this.handlers.onLost('protocol');
          return;
        }
        const code = body[1]!;
        if (this.state === 'connecting') {
          if (code === 0) {
            this.state = 'connected';
            this.startHeartbeat();
            const settle = this.settleConnect;
            this.settleConnect = null;
            settle?.();
          } else {
            const settle = this.settleConnect;
            this.settleConnect = null;
            settle?.(new Error(`Broker từ chối kết nối (mã ${code}).`));
            this.hardClose();
          }
        }
        return;
      }
      case PKT_PUBLISH: {
        if (body.length < 2) return;
        const qos = (flags >> 1) & 0x03;
        const topicLen = (body[0]! << 8) | body[1]!;
        let pos = 2 + topicLen;
        if (body.length < pos) return;
        const topic = dec.decode(body.subarray(2, pos));
        if (qos > 0) {
          if (body.length < pos + 2) return;
          const ackId = (body[pos]! << 8) | body[pos + 1]!;
          pos += 2;
          if (qos === 1 && this.ws && this.state === 'connected') {
            try {
              this.ws.send(frame(PKT_PUBACK, 0, new Uint8Array([(ackId >> 8) & 0xff, ackId & 0xff])));
            } catch {
              /* ignore */
            }
          }
        }
        this.handlers.onPublish(topic, body.subarray(pos));
        return;
      }
      case PKT_SUBACK: {
        if (body.length < 3) return;
        const id = (body[0]! << 8) | body[1]!;
        const sub = this.pendingSub;
        if (!sub || sub.id !== id) return;
        this.pendingSub = null;
        let granted = true;
        for (let i = 2; i < body.length; i++) {
          if (body[i] === 0x80) granted = false;
        }
        sub.resolve(granted);
        return;
      }
      case PKT_PINGRESP: {
        if (!this.pingPending) return;
        this.pingPending = false;
        const rtt = Math.max(0, Math.round(performance.now() - this.pingSentAt));
        this.handlers.onPing(rtt);
        return;
      }
      default:
        return; // PUBACK/other: nothing to do for QoS 0 flows
    }
  }

  private startHeartbeat(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => this.heartbeat(), PING_TICK_MS);
    this.heartbeat();
  }

  private heartbeat(): void {
    if (this.state !== 'connected' || !this.ws) return;
    if (this.pingPending) {
      if (performance.now() - this.pingSentAt > PING_TIMEOUT_MS) {
        this.handlers.onLost('ping-timeout');
        return;
      }
    }
    this.pingPending = true;
    this.pingSentAt = performance.now();
    try {
      this.ws.send(frame(PKT_PINGREQ, 0, EMPTY));
    } catch {
      this.handlers.onLost('send-failed');
    }
  }
}

// ── Payload building & validation ────────────────────────────────────────────
function intInRange(v: unknown, lo: number, hi: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = Math.floor(v);
  return n >= lo && n <= hi ? n : null;
}

function isBotDifficulty(v: unknown): v is BotDifficulty {
  return v === 'easy' || v === 'normal' || v === 'hard';
}

function isGameMode(v: unknown): v is GameMode {
  return typeof v === 'string' && (GAME_MODES as readonly string[]).includes(v);
}

const SESSION_ID_RE = /^[a-z0-9]{4,32}$/;

/** Build a validated wire payload from host-side lobby state. */
export function buildPresencePayload(id: string, d: PresenceDetails): RoomPresencePayload | null {
  if (!SESSION_ID_RE.test(id) || !isValidRoomCode(d.code) || !isGameMode(d.mode)) return null;
  const host = sanitizeDisplayName(d.hostName, 16);
  if (!host) return null;
  const players = intInRange(d.players, 1, MAX_PARTICIPANTS) ?? 1;
  const humans = intInRange(d.humans, 1, players) ?? 1;
  const max = intInRange(d.maxPlayers, 1, MAX_HUMANS) ?? MAX_HUMANS;
  const difficulty: BotDifficulty = isBotDifficulty(d.difficulty) ? d.difficulty : 'normal';
  const duration = d.mode === 'endless'
    ? ENDLESS_DURATION
    : intInRange(d.durationSec, MIN_DURATION, MAX_DURATION) ?? 180;
  return {
    v: 1,
    k: 'presence',
    id,
    code: d.code,
    host,
    avatar: sanitizeAvatarUrl(d.hostAvatar),
    verified: d.hostVerified === true,
    mode: d.mode,
    players,
    humans,
    max,
    difficulty,
    duration,
    ts: Date.now(),
  };
}

type ParsedDirectoryMessage =
  | { kind: 'presence'; entry: RoomDirectoryEntry }
  | { kind: 'bye'; code: string; id: string };

function parseDirectoryPayload(payload: Uint8Array): ParsedDirectoryMessage | null {
  if (payload.length === 0 || payload.length > DIRECTORY_PAYLOAD_MAX_BYTES) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(dec.decode(payload));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== DIRECTORY_PROTOCOL_VERSION) return null;
  const id = typeof r.id === 'string' && SESSION_ID_RE.test(r.id) ? r.id : '';
  const code = typeof r.code === 'string' ? r.code : '';
  if (!id || !isValidRoomCode(code)) return null;
  if (r.k === 'bye') return { kind: 'bye', code, id };
  if (r.k !== 'presence') return null;

  const hostName = sanitizeDisplayName(r.host, 16);
  if (!hostName) return null;
  if (!isGameMode(r.mode)) return null;
  const mode = r.mode;
  const players = intInRange(r.players, 1, MAX_PARTICIPANTS);
  const humans = intInRange(r.humans, 1, MAX_HUMANS);
  const maxPlayers = intInRange(r.max, 1, MAX_HUMANS);
  if (players === null || humans === null || maxPlayers === null || humans > players) return null;
  let durationSec = intInRange(r.duration, MIN_DURATION, MAX_DURATION) ?? 180;
  if (mode === 'endless') durationSec = ENDLESS_DURATION;
  return {
    kind: 'presence',
    entry: {
      code,
      sessionId: id,
      hostName,
      hostAvatar: sanitizeAvatarUrl(r.avatar),
      hostVerified: r.verified === true,
      mode,
      players,
      humans,
      maxPlayers,
      totalMax: MAX_PARTICIPANTS,
      difficulty: isBotDifficulty(r.difficulty) ? r.difficulty : 'normal',
      durationSec,
      pingMs: null,
      seenAt: 0,
      full: humans >= maxPlayers,
    },
  };
}

// ── Host presence publisher ──────────────────────────────────────────────────
const RETRY_DELAY_MS = 10000;

/**
 * Publishes the local host room to the directory while it is public + in lobby.
 * Never throws; `status` exposes 'connecting' | 'online' | 'unavailable'.
 */
export class RoomPresencePublisher {
  private readonly topic: string;
  private readonly brokers: readonly string[];
  private readonly sessionId = randomBase36(10);
  private details: PresenceDetails | null = null;
  /** One live MQTT connection per reachable broker (keyed by broker URL). */
  private readonly clients = new Map<string, MqttClient>();
  private readonly connectingUrls = new Set<string>();
  private want = false;
  private attempting = false;
  private state: DirectoryState = 'idle';
  private heartbeatTimer: number | null = null;
  private retryTimer: number | null = null;
  private generation = 0;

  constructor(opts: { topic?: string; brokers?: readonly string[] } = {}) {
    this.topic = opts.topic ?? directoryTopic();
    this.brokers = opts.brokers ?? DIRECTORY_BROKERS;
  }

  get status(): DirectoryState {
    return this.state;
  }

  /** True while the host intends the room to be listed (connected or retrying). */
  get wanted(): boolean {
    return this.want;
  }

  start(details?: PresenceDetails): void {
    if (details) this.details = details;
    this.want = true;
    if (this.clients.size > 0) {
      this.setOnline();
      this.publishNow();
    }
    if (this.clients.size < this.brokers.length && !this.attempting && this.retryTimer === null) {
      void this.connectMissing();
    }
  }

  update(details: PresenceDetails): void {
    this.details = details;
    if (!this.want) return;
    if (this.clients.size > 0) this.publishNow();
    else if (!this.attempting && this.retryTimer === null) void this.connectMissing();
  }

  stop(): void {
    this.want = false;
    this.generation++;
    this.attempting = false;
    this.connectingUrls.clear();
    this.clearTimers();
    for (const client of this.clients.values()) {
      this.publishBye(client);
      client.disconnect();
    }
    this.clients.clear();
    this.state = 'stopped';
  }

  /** Publish a final goodbye after page unload (best-effort). */
  sayGoodbye(): void {
    for (const client of this.clients.values()) {
      if (client.connected) this.publishBye(client);
    }
  }

  private publishBye(client: MqttClient): void {
    const d = this.details;
    if (!d) return;
    const bye: RoomByePayload = { v: DIRECTORY_PROTOCOL_VERSION, k: 'bye', id: this.sessionId, code: d.code };
    const msg = JSON.stringify(bye);
    // Two frames: MQTT over WS is ordered/reliable; duplicates make a lost frame harmless.
    client.publish(this.topic, msg);
    client.publish(this.topic, msg);
  }

  private publishNow(): void {
    const d = this.details;
    if (!d) return;
    const payload = buildPresencePayload(this.sessionId, d);
    if (!payload) return;
    const msg = JSON.stringify(payload);
    for (const client of this.clients.values()) {
      if (client.connected) client.publish(this.topic, msg);
    }
  }

  private clearTimers(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private setOnline(): void {
    this.state = 'online';
    if (this.heartbeatTimer === null) {
      this.heartbeatTimer = window.setInterval(() => this.publishNow(), PRESENCE_HEARTBEAT_MS);
    }
  }

  /** Connect to every broker not yet connected in parallel (publishes to all of them). */
  private async connectMissing(): Promise<void> {
    if (!this.want || this.attempting) return;
    this.attempting = true;
    const gen = ++this.generation;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.clients.size === 0) this.state = 'connecting';
    const urls = this.brokers.filter((u) => !this.clients.has(u) && !this.connectingUrls.has(u));
    await Promise.allSettled(urls.map(async (url) => {
      this.connectingUrls.add(url);
      const client = new MqttClient(`evop-${randomBase36(10)}`, {
        onPublish: () => { /* publishers ignore the shared channel */ },
        onPing: () => { /* publisher doesn't show latency */ },
        onLost: () => this.handleClientLost(url, client),
      });
      try {
        await client.connect(url);
      } catch {
        client.hardClose();
        return;
      } finally {
        if (gen === this.generation) this.connectingUrls.delete(url);
      }
      if (!this.want || gen !== this.generation) {
        client.disconnect();
        return;
      }
      this.clients.set(url, client);
      this.setOnline();
      this.publishNow();
    }));
    this.attempting = false;
    if (!this.want || gen !== this.generation) return;
    if (this.clients.size > 0) {
      this.setOnline();
      this.publishNow();
      // Một broker lỗi/chậm: thử bù ở nhịp retry trong khi vẫn online.
      if (this.clients.size < this.brokers.length) this.scheduleRetry();
    } else {
      this.state = 'unavailable';
      this.scheduleRetry();
    }
  }

  private handleClientLost(url: string, client: MqttClient): void {
    if (this.clients.get(url) !== client) return;
    this.clients.delete(url);
    if (!this.want) return;
    if (this.clients.size === 0) {
      if (this.heartbeatTimer !== null) {
        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      this.state = 'unavailable';
      this.scheduleRetry();
    } else if (!this.attempting && this.retryTimer === null) {
      this.scheduleRetry();
    }
  }

  private scheduleRetry(): void {
    if (!this.want) return;
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      if (this.want) void this.connectMissing();
    }, RETRY_DELAY_MS);
  }
}

// ── Browser: public room list ────────────────────────────────────────────────
/**
 * Subscribes to the directory topic and collects public rooms. Call `scan()`
 * on user action (never auto-connect on boot). Live heartbeats keep entries
 * fresh until `stop()`.
 */
export class RoomDirectory {
  private readonly topic: string;
  private readonly brokers: readonly string[];
  private client: MqttClient | null = null;
  private connectingPromise: Promise<boolean> | null = null;
  private generation = 0;
  private state: DirectoryState = 'idle';
  private readonly map = new Map<string, RoomDirectoryEntry>();
  private pingMs: number | null = null;
  private readonly listeners = new Set<() => void>();
  private pruneTimer: number | null = null;

  constructor(opts: { topic?: string; brokers?: readonly string[] } = {}) {
    this.topic = opts.topic ?? directoryTopic();
    this.brokers = opts.brokers ?? DIRECTORY_BROKERS;
  }

  get status(): DirectoryState {
    return this.state;
  }

  /** Estimated broker RTT in ms (null until the first PINGRESP). */
  get ping(): number | null {
    return this.pingMs;
  }

  get rooms(): RoomDirectoryEntry[] {
    return Array.from(this.map.values()).sort((a, b) => {
      if (a.full !== b.full) return a.full ? 1 : -1;
      if (b.humans !== a.humans) return b.humans - a.humans;
      const pa = a.pingMs ?? 9999;
      const pb = b.pingMs ?? 9999;
      if (pa !== pb) return pa - pb;
      return a.hostName.localeCompare(b.hostName, 'vi');
    });
  }

  onChange(handler: () => void): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  /**
   * Connect (if needed), subscribe, and listen for heartbeats for `waitMs`.
   * Resolves with the resulting status; never rejects.
   */
  async scan(waitMs = DIRECTORY_SCAN_WAIT_MS): Promise<DirectoryState> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.teardownClient();
      this.setState('unavailable');
      return this.state;
    }
    const ok = await this.ensureConnected();
    if (!ok) return this.state;
    if (waitMs > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
    this.prune();
    return this.state;
  }

  stop(): void {
    this.teardownClient();
    this.map.clear();
    this.pingMs = null;
    this.setState('stopped');
    this.emit();
  }

  private emit(): void {
    for (const h of Array.from(this.listeners)) {
      try {
        h();
      } catch {
        /* listeners must not break the directory */
      }
    }
  }

  private setState(state: DirectoryState): void {
    if (this.state === state) return;
    this.state = state;
    this.emit();
  }

  private ensureConnected(): Promise<boolean> {
    if (this.client?.connected) return Promise.resolve(true);
    if (this.connectingPromise) return this.connectingPromise;
    const gen = ++this.generation;
    // Fresh subscription: entries collected under a previous socket may be stale.
    this.map.clear();
    this.pingMs = null;
    this.setState('connecting');
    const run = async (): Promise<boolean> => {
      for (const url of this.brokers) {
        if (gen !== this.generation) return false;
        const client = new MqttClient(`evod-${randomBase36(10)}`, {
          onPublish: (topic, payload) => {
            if (topic === this.topic) this.onPayload(payload);
          },
          onPing: (rtt) => {
            this.pingMs = rtt;
            for (const entry of this.map.values()) entry.pingMs = rtt;
            this.emit();
          },
          onLost: () => {
            if (this.client === client) this.handleLost();
          },
        });
        try {
          await client.connect(url);
        } catch {
          client.hardClose();
          continue;
        }
        if (gen !== this.generation) {
          client.disconnect();
          return false;
        }
        const granted = await client.subscribe(this.topic);
        if (gen !== this.generation) {
          client.disconnect();
          return false;
        }
        if (!granted) {
          client.disconnect();
          continue;
        }
        this.client = client;
        this.startPrune();
        this.setState('online');
        return true;
      }
      if (gen === this.generation) {
        this.client = null;
        this.setState('unavailable');
      }
      return false;
    };
    const promise = run().finally(() => {
      if (gen === this.generation) this.connectingPromise = null;
    });
    this.connectingPromise = promise;
    return promise;
  }

  private handleLost(): void {
    this.teardownClient();
    this.setState('unavailable');
  }

  private teardownClient(): void {
    this.generation++;
    this.connectingPromise = null;
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    const client = this.client;
    this.client = null;
    if (client) {
      try {
        client.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  private startPrune(): void {
    if (this.pruneTimer !== null) window.clearInterval(this.pruneTimer);
    this.pruneTimer = window.setInterval(() => this.prune(), 2000);
  }

  private prune(): void {
    const now = performance.now();
    let changed = false;
    for (const [code, entry] of Array.from(this.map.entries())) {
      if (now - entry.seenAt > PRESENCE_STALE_MS) {
        this.map.delete(code);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private onPayload(payload: Uint8Array): void {
    const msg = parseDirectoryPayload(payload);
    if (!msg) return;
    if (msg.kind === 'bye') {
      const existing = this.map.get(msg.code);
      if (existing && existing.sessionId === msg.id) {
        this.map.delete(msg.code);
        this.emit();
      }
      return;
    }
    const entry = msg.entry;
    const now = performance.now();
    entry.seenAt = now;
    entry.pingMs = this.pingMs;
    entry.full = entry.humans >= entry.maxPlayers;
    this.map.set(entry.code, entry);
    this.emit();
  }
}

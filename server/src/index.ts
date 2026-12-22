import { createServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  FIXED_DT, MAX_HUMANS, MAX_PARTICIPANTS, PROTOCOL_VERSION, generateRoomCode,
  isValidRoomCode, sanitizeProfile, sanitizeRoomCode,
} from '../../src/shared/constants';
import {
  isC2H, type C2HMessage, type H2CMessage, type RoomAck,
} from '../../src/shared/protocol';
import { RoomAuthority } from '../../src/core/RoomAuthority';

/**
 * Optional authoritative Socket.io server for EvoWars: Neon Arena.
 * It reuses the exact same pure `RoomAuthority` as the browser host, so gameplay,
 * protocol and validation are identical between P2P and server modes.
 *
 * Run:  npm run server:install && npm run server:dev   (inside server/)
 * Env:  PORT (default 8080), CORS_ORIGIN (default '*', comma-separated list allowed)
 */

const PORT = Number(process.env.PORT ?? 8080);
const CORS_ORIGIN = (process.env.CORS_ORIGIN ?? '*').trim();
const EMPTY_ROOM_TTL_MS = 15_000;
const MAX_MSG_PER_SEC = 150;
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{3,32}$/;
const nowMs = (): number => performance.now();

interface RoomCreatePayload {
  clientId?: unknown;
  profile?: unknown;
  v?: unknown;
}
interface RoomJoinPayload {
  clientId?: unknown;
  roomCode?: unknown;
  v?: unknown;
}
interface MsgPayload {
  roomCode?: unknown;
  msg?: unknown;
}
type RoomAckFn = (res: RoomAck) => void;

interface ClientToServerEvents {
  'room:create': (payload: RoomCreatePayload, ack?: RoomAckFn) => void;
  'room:join': (payload: RoomJoinPayload, ack?: RoomAckFn) => void;
  msg: (payload: MsgPayload) => void;
}
interface ServerToClientEvents {
  relay: (msg: H2CMessage) => void;
}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface InterServerEvents {
  // no inter-server events
}
interface SocketData {
  clientId: string;
  roomCode: string;
  tokens: number;
  lastRefill: number;
}
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type GameServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

interface RoomEntry {
  code: string;
  authority: RoomAuthority;
  sockets: Map<string, GameSocket>;
  timer: NodeJS.Timeout;
  emptySince: number;
  lastTick: number;
  accum: number;
}

const rooms = new Map<string, RoomEntry>();

function reply(ack: RoomAckFn | undefined, res: RoomAck): void {
  if (typeof ack !== 'function') return;
  try {
    ack(res);
  } catch {
    /* client vanished before ack arrived */
  }
}

function flushOutbox(room: RoomEntry): void {
  const items = room.authority.flush();
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (item.to === null) {
      for (const sock of room.sockets.values()) {
        try { sock.emit('relay', item.msg); } catch { /* socket closing */ }
      }
    } else {
      const sock = room.sockets.get(item.to);
      if (sock) {
        try { sock.emit('relay', item.msg); } catch { /* socket closing */ }
      }
    }
  }
}

function pumpRoom(room: RoomEntry): void {
  const now = nowMs();
  let dt = (now - room.lastTick) / 1000;
  room.lastTick = now;
  if (dt <= 0) return;
  if (dt > 0.25) dt = 0.25;
  room.accum += dt;
  let steps = 0;
  while (room.accum >= FIXED_DT && steps < 8) {
    room.authority.tick(FIXED_DT);
    room.accum -= FIXED_DT;
    steps++;
  }
  if (steps > 0) flushOutbox(room);
}

function pickRoomCode(): string {
  for (let i = 0; i < 24; i++) {
    const code = generateRoomCode();
    if (!rooms.has(code)) return code;
  }
  throw new Error('Could not allocate a unique room code');
}

function createRoom(code: string, authority: RoomAuthority): RoomEntry {
  const room: RoomEntry = {
    code,
    authority,
    sockets: new Map(),
    timer: setInterval(() => undefined, 60_000),
    emptySince: nowMs(),
    lastTick: nowMs(),
    accum: 0,
  };
  clearInterval(room.timer);
  room.timer = setInterval(() => pumpRoom(room), 15);
  rooms.set(code, room);
  return room;
}

function cleanupRoom(code: string): void {
  const room = rooms.get(code);
  if (!room) return;
  clearInterval(room.timer);
  room.sockets.clear();
  rooms.delete(code);
}

function bindSocket(room: RoomEntry, socket: GameSocket, clientId: string): void {
  room.sockets.set(clientId, socket);
  socket.data.clientId = clientId;
  socket.data.roomCode = room.code;
  room.emptySince = 0;
  socket.join(room.code);
}

/** Detach a socket from its current room (e.g. it creates/joins another one). */
function detachSocket(socket: GameSocket): void {
  const roomCode = socket.data.roomCode;
  const clientId = socket.data.clientId;
  if (!roomCode || !clientId) return;
  socket.data.roomCode = '';
  socket.data.clientId = '';
  const room = rooms.get(roomCode);
  if (!room) return;
  if (room.sockets.get(clientId) === socket) {
    room.sockets.delete(clientId);
    room.authority.handleDisconnect(clientId);
    flushOutbox(room);
    if (room.sockets.size === 0) room.emptySince = nowMs();
  }
}

function allowedOrigin(): true | string[] | string {
  if (CORS_ORIGIN === '*') return true;
  const list = CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length > 0 ? list : true;
}

const httpServer = createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'no-store',
    });
    res.end(JSON.stringify({ ok: true, service: 'evowars-neon-arena-server', rooms: rooms.size, uptimeSec: Math.round(process.uptime()) }));
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

const io: GameServer = new Server(httpServer, {
  cors: { origin: allowedOrigin(), methods: ['GET', 'POST'] },
  maxHttpBufferSize: 96 * 1024,
  pingInterval: 10_000,
  pingTimeout: 8_000,
  transports: ['websocket', 'polling'],
});

io.on('connection', (socket) => {
  socket.data.clientId = '';
  socket.data.roomCode = '';
  socket.data.tokens = MAX_MSG_PER_SEC;
  socket.data.lastRefill = nowMs();

  socket.on('room:create', (payload, ack) => {
    const clientId = typeof payload?.clientId === 'string' ? payload.clientId : '';
    if (!CLIENT_ID_RE.test(clientId)) {
      reply(ack, { ok: false, code: 'INVALID_CLIENT', message: 'Mã định danh không hợp lệ.' });
      return;
    }
    if (typeof payload?.v === 'number' && payload.v !== PROTOCOL_VERSION) {
      reply(ack, { ok: false, code: 'VERSION', message: 'Phiên bản game không khớp. Hãy tải lại trang.' });
      return;
    }
    detachSocket(socket);
    const profile = sanitizeProfile(payload?.profile, 0);
    let code: string;
    let authority: RoomAuthority;
    try {
      code = pickRoomCode();
      authority = new RoomAuthority({ roomCode: code, hostId: clientId, hostProfile: profile, maxHumans: MAX_HUMANS });
    } catch {
      reply(ack, { ok: false, code: 'SERVER_ERROR', message: 'Không thể tạo phòng lúc này.' });
      return;
    }
    const room = createRoom(code, authority);
    bindSocket(room, socket, clientId);
    reply(ack, { ok: true, roomCode: code });
    console.log(`[room ${code}] created by ${clientId} (${profile.name})`);
  });

  socket.on('room:join', (payload, ack) => {
    const clientId = typeof payload?.clientId === 'string' ? payload.clientId : '';
    const code = sanitizeRoomCode(payload?.roomCode);
    if (!CLIENT_ID_RE.test(clientId)) {
      reply(ack, { ok: false, code: 'INVALID_CLIENT', message: 'Mã định danh không hợp lệ.' });
      return;
    }
    if (!isValidRoomCode(code)) {
      reply(ack, { ok: false, code: 'INVALID_ROOM', message: 'Mã phòng phải gồm đúng 5 ký tự hợp lệ.' });
      return;
    }
    if (typeof payload?.v === 'number' && payload.v !== PROTOCOL_VERSION) {
      reply(ack, { ok: false, code: 'VERSION', message: 'Phiên bản game không khớp. Hãy tải lại trang.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      reply(ack, { ok: false, code: 'ROOM_NOT_FOUND', message: 'Không tìm thấy phòng với mã này.' });
      return;
    }
    if (room.authority.phase !== 'lobby') {
      reply(ack, { ok: false, code: 'ROOM_STARTED', message: 'Trận đấu đã bắt đầu. Hãy đợi trận kết thúc để vào lại.' });
      return;
    }
    const lobby = room.authority.getLobby();
    const humans = lobby.players.filter((p) => !p.isBot);
    const alreadyIn = humans.some((p) => p.id === clientId);
    if (!alreadyIn && (humans.length >= room.authority.maxHumans || lobby.players.length >= MAX_PARTICIPANTS)) {
      reply(ack, { ok: false, code: 'ROOM_FULL', message: 'Phòng đã đầy người chơi.' });
      return;
    }
    if (socket.data.roomCode && socket.data.roomCode !== code) detachSocket(socket);
    bindSocket(room, socket, clientId);
    reply(ack, { ok: true, roomCode: code });
  });

  socket.on('msg', (payload) => {
    const roomCode = socket.data.roomCode;
    const clientId = socket.data.clientId;
    if (!roomCode || !clientId) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    // Ignore messages from a socket that has been superseded by a reconnect.
    if (room.sockets.get(clientId) !== socket) return;

    // Per-socket flood guard (inputs are separately limited inside RoomAuthority).
    const now = nowMs();
    const elapsed = Math.max(0, (now - socket.data.lastRefill) / 1000);
    socket.data.lastRefill = now;
    socket.data.tokens = Math.min(MAX_MSG_PER_SEC, socket.data.tokens + elapsed * MAX_MSG_PER_SEC);
    if (socket.data.tokens < 1) return;
    socket.data.tokens -= 1;

    if (!payload || typeof payload !== 'object') return;
    if (payload.roomCode !== undefined && payload.roomCode !== roomCode) return;
    const raw = payload.msg;
    if (!raw || typeof raw !== 'object' || !isC2H(raw)) return;
    const msg = raw as C2HMessage;

    if (msg.t === 'hello' && msg.clientId !== clientId) {
      const err: H2CMessage = {
        t: 'error', v: PROTOCOL_VERSION, seq: 0, code: 'BAD_HELLO', message: 'Danh tính không khớp với kết nối.',
      };
      try { socket.emit('relay', err); } catch { /* ignore */ }
      return;
    }

    room.authority.handle(clientId, msg);
    flushOutbox(room);

    if (msg.t === 'leave') {
      if (room.sockets.get(clientId) === socket) room.sockets.delete(clientId);
      socket.data.roomCode = '';
      socket.data.clientId = '';
      if (room.sockets.size === 0) room.emptySince = nowMs();
    }
  });

  socket.on('disconnect', () => {
    const roomCode = socket.data.roomCode;
    const clientId = socket.data.clientId;
    if (!roomCode || !clientId) return;
    socket.data.roomCode = '';
    socket.data.clientId = '';
    const room = rooms.get(roomCode);
    if (!room) return;
    if (room.sockets.get(clientId) === socket) {
      room.sockets.delete(clientId);
      room.authority.handleDisconnect(clientId);
      flushOutbox(room);
      if (room.sockets.size === 0) room.emptySince = nowMs();
    }
  });
});

// Reap rooms with no connected sockets after a short grace period.
setInterval(() => {
  const now = nowMs();
  for (const [code, room] of Array.from(rooms.entries())) {
    if (room.sockets.size === 0) {
      if (room.emptySince === 0) room.emptySince = now;
      else if (now - room.emptySince > EMPTY_ROOM_TTL_MS) cleanupRoom(code);
    } else {
      room.emptySince = 0;
    }
  }
}, 5_000);

httpServer.listen(PORT, () => {
  console.log(`EvoWars authoritative server listening on :${PORT} (CORS: ${CORS_ORIGIN})`);
});

function shutdown(): void {
  console.log('Shutting down EvoWars server...');
  for (const code of Array.from(rooms.keys())) cleanupRoom(code);
  io.close(() => {
    httpServer.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

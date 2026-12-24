import {
  AURA_PRESETS, BOT_NAMES, DEFAULT_SETTINGS, MAX_BOTS, MAX_HUMANS, MAX_PARTICIPANTS,
  PEER_RECONNECT_GRACE_MS, SNAPSHOT_EVERY_TICKS, clamp, pickUnusedColor, sanitizeProfile,
  sanitizeSettings,
} from '../shared/constants';
import { RESULTS_DURATION } from '../shared/balance';
import { hashString } from '../shared/rng';
import { PROTOCOL_VERSION, type C2HMessage, type H2CMessage } from '../shared/protocol';
import type {
  LobbyPlayer, LobbyState, PickupKind, PlayerProfile, RoomPhase, RoomSettings, Snapshot,
} from '../shared/types';
import { GameSim } from './simulation';
import type { PlayerSeed } from './simTypes';

export interface Outbound {
  /** Recipient client id, or null to broadcast to every connected participant. */
  to: string | null;
  msg: H2CMessage;
}

export interface RoomAuthorityOptions {
  roomCode: string;
  hostId: string;
  hostProfile: PlayerProfile;
  settings?: Partial<RoomSettings>;
  maxHumans?: number;
}

interface HumanSlot {
  id: string;
  profile: PlayerProfile;
  ready: boolean;
  connected: boolean;
  /** Authority clock time (seconds) when the peer dropped; 0 while connected. */
  disconnectedAt: number;
}

const CLIENT_ID_RE = /^[A-Za-z0-9_-]{3,32}$/;
const GRACE_SEC = PEER_RECONNECT_GRACE_MS / 1000;

/**
 * Host-authoritative room controller: lobby roster, settings, input validation
 * and the 30 Hz simulation/snapshot schedule. Pure TypeScript — driven by the
 * browser host runtime (P2P) or by the optional Node/Socket.io server.
 */
export class RoomAuthority {
  readonly roomCode: string;
  readonly maxHumans: number;
  hostId: string;
  phase: RoomPhase = 'lobby';
  settings: RoomSettings;

  private readonly humans = new Map<string, HumanSlot>();
  private sim: GameSim | null = null;
  private outbox: Outbound[] = [];
  private seq = 0;
  private now = 0;
  private ticksSinceSnap = 0;
  private resultsTimer = 0;
  private lastInputSeq = new Map<string, number>();
  private buckets = new Map<string, { tokens: number; last: number }>();

  constructor(opts: RoomAuthorityOptions) {
    this.roomCode = opts.roomCode;
    this.hostId = opts.hostId;
    this.maxHumans = clamp(Math.floor(opts.maxHumans ?? MAX_HUMANS), 2, MAX_HUMANS);
    this.settings = sanitizeSettings({ ...DEFAULT_SETTINGS, ...opts.settings });
    this.humans.set(opts.hostId, {
      id: opts.hostId,
      profile: sanitizeProfile(opts.hostProfile, 0),
      ready: true,
      connected: true,
      disconnectedAt: 0,
    });
    this.clampBotSetting();
  }

  // ── Outbox helpers ──────────────────────────────────────────────────────────
  flush(): Outbound[] {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  private queue(to: string | null, msg: H2CMessage): void {
    this.outbox.push({ to, msg });
  }

  private notice(to: string | null, message: string, kind: 'info' | 'warn' | 'success' = 'info'): void {
    this.queue(to, { t: 'notice', v: PROTOCOL_VERSION, seq: ++this.seq, message, kind });
  }

  private error(to: string, code: string, message: string): void {
    this.queue(to, { t: 'error', v: PROTOCOL_VERSION, seq: ++this.seq, code, message });
  }

  private broadcastLobby(): void {
    this.queue(null, { t: 'lobby', v: PROTOCOL_VERSION, seq: ++this.seq, lobby: this.getLobby() });
  }

  private broadcastSnapshot(): void {
    if (!this.sim) return;
    const events = this.sim.drainEvents();
    const snap = this.sim.buildSnapshot(events);
    this.queue(null, { t: 'snapshot', v: PROTOCOL_VERSION, seq: ++this.seq, snap });
    this.ticksSinceSnap = 0;
  }

  // ── Lobby state ─────────────────────────────────────────────────────────────
  private effectiveBotCount(): number {
    return Math.min(this.settings.botCount, MAX_BOTS, Math.max(0, MAX_PARTICIPANTS - this.humans.size));
  }

  private clampBotSetting(): void {
    const maxBots = Math.min(MAX_BOTS, Math.max(0, MAX_PARTICIPANTS - this.humans.size));
    if (this.settings.botCount > maxBots) this.settings = { ...this.settings, botCount: maxBots };
  }

  private botRoster(count = this.effectiveBotCount(), offset = 0): LobbyPlayer[] {
    const usedNames = new Set<string>();
    const usedColors: string[] = [];
    for (const h of this.humans.values()) {
      usedNames.add(h.profile.name.toLowerCase());
      usedColors.push(h.profile.color);
    }
    const base = hashString(this.roomCode);
    const out: LobbyPlayer[] = [];
    for (let i = 0; i < count; i++) {
      const idx = offset + i;
      let name = BOT_NAMES[(base + idx * 7) % BOT_NAMES.length]!;
      let probe = 1;
      while (usedNames.has(name.toLowerCase()) && probe <= BOT_NAMES.length) {
        name = BOT_NAMES[(base + idx * 7 + probe * 11) % BOT_NAMES.length]!;
        probe++;
      }
      if (usedNames.has(name.toLowerCase())) name = `Bot ${idx + 1}`;
      usedNames.add(name.toLowerCase());
      const color = pickUnusedColor(usedColors, (base + idx * 3) % 8);
      usedColors.push(color);
      const aura = AURA_PRESETS[(base + idx * 5) % AURA_PRESETS.length]!.hex;
      out.push({ id: `bot${idx + 1}`, name, color, aura, ready: true, isHost: false, isBot: true });
    }
    return out;
  }

  getLobby(): LobbyState {
    const players: LobbyPlayer[] = [];
    const host = this.humans.get(this.hostId);
    if (host) {
      players.push({
        id: host.id, name: host.profile.name, color: host.profile.color, aura: host.profile.aura,
        ready: true, isHost: true,
      });
    }
    for (const h of this.humans.values()) {
      if (h.id === this.hostId) continue;
      players.push({
        id: h.id, name: h.profile.name, color: h.profile.color, aura: h.profile.aura,
        ready: h.ready, isHost: false,
      });
    }
    players.push(...this.botRoster());
    return { roomCode: this.roomCode, hostId: this.hostId, phase: this.phase, settings: { ...this.settings }, players };
  }

  /** Non-draining snapshot for late reconnects. */
  getSnapshot(): Snapshot | null {
    return this.sim ? this.sim.buildSnapshot([]) : null;
  }

  // ── Dev/test helpers (never exposed over the wire) ──────────────────────────
  debugGrantXp(clientId: string, amount: number): boolean {
    const p = this.sim?.players.get(clientId);
    if (!this.sim || !p || !p.alive) return false;
    this.sim.addXp(p, amount);
    return true;
  }

  debugGrantExp(clientId: string, amount: number): boolean {
    return this.sim?.debugGrantExp(clientId, amount) ?? false;
  }

  debugClearBots(): number {
    return this.sim?.debugClearBots() ?? 0;
  }

  debugClearPickups(): number {
    return this.sim?.debugClearPickups() ?? 0;
  }

  debugSpawnPickup(clientId: string, kind: PickupKind, offset = 84): boolean {
    const p = this.sim?.players.get(clientId);
    if (!this.sim || !p) return false;
    const x = Math.max(-1500, Math.min(1500, p.x + offset));
    const y = Math.max(-1500, Math.min(1500, p.y));
    this.sim.debugSpawnPickup(kind, x, y);
    return true;
  }

  // ── Client messages ─────────────────────────────────────────────────────────
  handle(from: string, msg: C2HMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.v !== PROTOCOL_VERSION) {
      this.error(from, 'VERSION', 'Phiên bản game không khớp. Hãy tải lại trang để cập nhật.');
      return;
    }
    switch (msg.t) {
      case 'hello':
        this.onHello(from, msg.clientId, msg.profile);
        return;
      case 'ready': {
        const h = this.humans.get(from);
        if (!h || from === this.hostId) return;
        h.ready = msg.ready === true;
        this.broadcastLobby();
        return;
      }
      case 'settings': {
        if (from !== this.hostId || this.phase !== 'lobby') return;
        const next = sanitizeSettings(msg.settings, this.settings);
        next.botCount = clamp(next.botCount, 0, Math.min(MAX_BOTS, Math.max(0, MAX_PARTICIPANTS - this.humans.size)));
        this.settings = next;
        this.broadcastLobby();
        return;
      }
      case 'start': {
        if (from !== this.hostId) {
          this.notice(from, 'Chỉ chủ phòng mới có thể bắt đầu trận.', 'warn');
          return;
        }
        if (this.phase !== 'lobby') return;
        this.startMatch();
        return;
      }
      case 'toLobby': {
        if (from !== this.hostId) return;
        if (this.phase === 'ended') this.returnToLobby();
        else if (this.phase === 'lobby') this.broadcastLobby();
        return;
      }
      case 'input': {
        if (!this.sim || (this.phase !== 'playing' && this.phase !== 'ended')) return;
        if (!this.humans.has(from)) return;
        if (!this.allowInput(from)) return;
        const seq = msg.input?.seq ?? -1;
        const prev = this.lastInputSeq.get(from) ?? -1;
        if (seq <= prev) return;
        this.lastInputSeq.set(from, seq);
        this.sim.setInput(from, msg.input);
        return;
      }
      case 'respawn': {
        if (!this.sim || this.phase === 'lobby') return;
        this.sim.requestRespawn(from);
        return;
      }
      case 'ping': {
        this.queue(from, {
          t: 'pong', v: PROTOCOL_VERSION, seq: ++this.seq, ts: typeof msg.ts === 'number' ? msg.ts : 0, now: this.now,
        });
        return;
      }
      case 'leave': {
        this.removeHuman(from, true);
        return;
      }
      default:
        return;
    }
  }

  private sendWelcome(id: string): void {
    const h = this.humans.get(id);
    if (!h) return;
    this.queue(id, { t: 'welcome', v: PROTOCOL_VERSION, seq: ++this.seq, youId: id, lobby: this.getLobby() });
    if (this.sim) {
      const snap = this.sim.buildSnapshot([]);
      this.queue(id, { t: 'snapshot', v: PROTOCOL_VERSION, seq: ++this.seq, snap });
    }
  }

  private onHello(from: string, clientId: string, profile: PlayerProfile): void {
    if (typeof clientId !== 'string' || !CLIENT_ID_RE.test(clientId)) {
      this.error(from, 'BAD_HELLO', 'Yêu cầu tham gia không hợp lệ.');
      return;
    }
    if (clientId !== from) {
      // Transport identity mismatch: never let a peer impersonate another client.
      this.error(from, 'BAD_HELLO', 'Danh tính không khớp với kết nối.');
      return;
    }
    const existing = this.humans.get(clientId);
    if (existing) {
      const wasDisconnected = !existing.connected;
      existing.connected = true;
      existing.disconnectedAt = 0;
      if (this.phase === 'lobby') {
        existing.profile = sanitizeProfile(profile, this.humans.size);
        this.broadcastLobby();
      } else if (wasDisconnected) {
        this.notice(null, `${existing.profile.name} đã kết nối lại.`, 'success');
      }
      this.sendWelcome(clientId);
      return;
    }

    if (this.phase !== 'lobby') {
      this.error(clientId, 'ROOM_STARTED', 'Trận đấu đã bắt đầu. Hãy đợi trận kết thúc để vào lại.');
      return;
    }
    if (this.humans.size >= this.maxHumans || this.humans.size >= MAX_PARTICIPANTS) {
      this.error(clientId, 'ROOM_FULL', 'Phòng đã đầy người chơi.');
      return;
    }

    const clean = sanitizeProfile(profile, this.humans.size);
    const taken = new Set<string>();
    for (const h of this.humans.values()) taken.add(h.profile.name.toLowerCase());
    if (taken.has(clean.name.toLowerCase())) {
      let suffix = 2;
      let candidate = `${clean.name.slice(0, 14)} ${suffix}`;
      while (taken.has(candidate.toLowerCase())) {
        suffix++;
        candidate = `${clean.name.slice(0, 14)} ${suffix}`;
      }
      clean.name = candidate;
    }
    this.humans.set(clientId, { id: clientId, profile: clean, ready: false, connected: true, disconnectedAt: 0 });
    this.clampBotSetting();
    this.sendWelcome(clientId);
    this.notice(null, `${clean.name} đã tham gia phòng.`, 'info');
    this.broadcastLobby();
  }

  private allowInput(from: string): boolean {
    let b = this.buckets.get(from);
    if (!b) {
      b = { tokens: 60, last: this.now };
      this.buckets.set(from, b);
    }
    const elapsed = Math.max(0, this.now - b.last);
    b.last = this.now;
    b.tokens = Math.min(90, b.tokens + elapsed * 60);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  // ── Membership changes ──────────────────────────────────────────────────────
  /** Transport-level disconnect (peer dropped, socket closed). */
  handleDisconnect(clientId: string): void {
    const h = this.humans.get(clientId);
    if (!h) return;
    if (this.phase === 'lobby' || !this.sim) {
      this.removeHuman(clientId, false);
      return;
    }
    if (h.connected) {
      h.connected = false;
      h.disconnectedAt = this.now;
      // Freeze the fighter while the slot is held during the reconnect grace window.
      this.sim.setInput(clientId, { seq: (this.lastInputSeq.get(clientId) ?? 0) + 1, moveX: 0, moveY: 0, aim: 0, attack: false, dashSeq: 0, sprint: false });
      this.notice(null, `${h.profile.name} mất kết nối — giữ chỗ ${Math.round(GRACE_SEC)}s.`, 'warn');
    }
    if (clientId === this.hostId) {
      // Server-mode host drop: transfer host duties immediately so the room lives on.
      this.transferHost(clientId);
    }
  }

  private removeHuman(clientId: string, voluntary: boolean): void {
    const h = this.humans.get(clientId);
    if (!h) return;
    if (!voluntary && this.phase !== 'lobby' && this.phase !== 'ended' && h.connected) {
      // Unexpected drop while a match runs: keep the slot for the grace window.
      this.handleDisconnect(clientId);
      return;
    }
    this.humans.delete(clientId);
    this.lastInputSeq.delete(clientId);
    this.buckets.delete(clientId);
    if (this.sim) this.sim.removePlayer(clientId);
    if (this.hostId === clientId) {
      this.transferHost(clientId);
    } else if (this.humans.size > 0) {
      this.notice(null, `${h.profile.name} đã rời phòng.`, 'info');
    }
    this.clampBotSetting();
    if (this.phase === 'lobby') this.broadcastLobby();
  }

  private transferHost(previousHostId: string): void {
    if (this.humans.size === 0) return;
    let nextId: string | null = null;
    for (const h of this.humans.values()) {
      if (h.id !== previousHostId && h.connected) {
        nextId = h.id;
        break;
      }
    }
    if (!nextId) return;
    this.hostId = nextId;
    const next = this.humans.get(nextId);
    if (next) next.ready = true;
    this.notice(null, 'Chủ phòng đã rời đi. Chủ phòng mới đã được chọn.', 'warn');
    this.broadcastLobby();
  }

  private checkDisconnects(): void {
    if (this.phase === 'lobby') return;
    for (const h of Array.from(this.humans.values())) {
      if (h.connected || h.disconnectedAt <= 0) continue;
      if (this.now - h.disconnectedAt >= GRACE_SEC) {
        const name = h.profile.name;
        this.humans.delete(h.id);
        this.lastInputSeq.delete(h.id);
        this.buckets.delete(h.id);
        if (this.sim) this.sim.removePlayer(h.id);
        if (this.hostId === h.id) this.transferHost(h.id);
        this.notice(null, `${name} đã rời trận (quá hạn kết nối lại).`, 'warn');
      }
    }
  }

  // ── Match lifecycle ─────────────────────────────────────────────────────────
  private startMatch(): void {
    const participants: PlayerSeed[] = [];
    for (const h of this.humans.values()) {
      participants.push({ id: h.id, name: h.profile.name, color: h.profile.color, aura: h.profile.aura, bot: false });
    }
    let roster = this.botRoster();
    // A match needs at least one opponent even in solo with bots disabled.
    if (participants.length + roster.length < 2) {
      roster = roster.concat(this.botRoster(1, roster.length));
    }
    for (const b of roster) {
      if (participants.length >= MAX_PARTICIPANTS) break;
      participants.push({ id: b.id, name: b.name, color: b.color, aura: b.aura, bot: true });
    }

    const seed = (hashString(this.roomCode) ^ Math.floor(this.now * 1000) ^ (this.sim ? 0x9e3779b9 : 0) ^ participants.length * 7919) >>> 0;
    this.sim = new GameSim({ settings: { ...this.settings, botCount: Math.max(0, participants.length - this.humans.size) }, participants, seed });
    this.phase = 'playing';
    this.resultsTimer = 0;
    this.ticksSinceSnap = 0;
    this.lastInputSeq.clear();
    this.buckets.clear();
    for (const h of this.humans.values()) {
      h.ready = false;
      h.disconnectedAt = 0;
    }
    this.broadcastLobby();
    this.broadcastSnapshot();
  }

  private returnToLobby(): void {
    // Drop humans that never reconnected before the results screen closed.
    for (const h of Array.from(this.humans.values())) {
      if (!h.connected) {
        this.humans.delete(h.id);
        this.lastInputSeq.delete(h.id);
        this.buckets.delete(h.id);
      }
    }
    this.sim = null;
    this.phase = 'lobby';
    this.resultsTimer = 0;
    this.ticksSinceSnap = 0;
    if (!this.humans.has(this.hostId) && this.humans.size > 0) {
      const first = this.humans.values().next().value as HumanSlot | undefined;
      if (first) this.hostId = first.id;
    }
    for (const h of this.humans.values()) {
      h.ready = h.id === this.hostId;
      h.connected = true;
      h.disconnectedAt = 0;
    }
    this.clampBotSetting();
    this.broadcastLobby();
    this.notice(null, 'Đã trở về phòng chờ. Sẵn sàng cho trận tiếp theo!', 'info');
  }

  /** Advance the authority clock and simulation by one fixed step. */
  tick(dt: number): void {
    this.now += dt;
    this.checkDisconnects();
    if (!this.sim) return;
    if (this.phase === 'ended') {
      this.resultsTimer += dt;
      if (this.resultsTimer >= RESULTS_DURATION) this.returnToLobby();
      return;
    }
    const prevStage = this.sim.stage;
    this.sim.step(dt);
    this.ticksSinceSnap++;
    const stageChanged = this.sim.stage !== prevStage;
    if (this.sim.stage === 'ended') {
      this.phase = 'ended';
      this.resultsTimer = 0;
      this.broadcastSnapshot();
      return;
    }
    if (this.ticksSinceSnap >= SNAPSHOT_EVERY_TICKS || stageChanged) {
      this.broadcastSnapshot();
    }
  }

  /** Read-only clock for tests/diagnostics. */
  get clock(): number {
    return this.now;
  }
}

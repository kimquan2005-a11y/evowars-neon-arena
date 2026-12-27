import {
  DEFAULT_SETTINGS, DIFFICULTY_LABELS, DURATION_OPTIONS, ENDLESS_DURATION, GAME_MODES,
  MAX_BOTS, MODE_LABELS, formatDurationLabel,
} from '../shared/constants';
import type {
  BotDifficulty, GameMode, LobbyPlayer, LobbyState, RoomSettings,
} from '../shared/types';
import type { SessionMode } from '../network/RoomSession';
import type { ConnectionStatus } from '../network/NetworkAdapter';
import { drawChibiIcon } from '../render/chibiIcon';
import { MenuBackdrop } from '../render/MenuBackdrop';
import { button, copyText, el, setText, show, svgIcon } from './dom';

export type ToastKind = 'info' | 'success' | 'warn' | 'error';

export interface LobbyCallbacks {
  onLeave(): void;
  onStart(): void;
  onSettings(settings: RoomSettings): void;
  onReady(ready: boolean): void;
  onToast(message: string, kind: ToastKind): void;
  /** Chủ phòng bật/tắt hiển thị phòng trong danh bạ phòng công khai. */
  onPublicToggle(isPublic: boolean): void;
  /** Chủ phòng mời một người chơi (không phải bot) ra khỏi phòng. */
  onKick(targetId: string): void;
}

export interface LobbyView {
  isHost: boolean;
  localId: string;
  mode: SessionMode;
  status: ConnectionStatus;
  inviteUrl: string;
  isPublic?: boolean;
}

const ICON_COPY = ['M11 11 H25 V27 H11 Z', 'M7 21 H5 V5 H19 V7'];
const ICON_LINK = ['M13 19 L19 13', 'M15 11 L18 8 A4 4 0 0 1 24 14 L21 17', 'M17 21 L14 24 A4 4 0 0 1 8 18 L11 15'];
const ICON_CHECK = ['M7 17 L13 23 L25 9'];
const ICON_BACK = ['M18 7 L9 16 L18 25', 'M9 16 H27'];
const ICON_SHIELD = ['M16 4 L27 9 V16 C27 23 22 27 16 29 C10 27 5 23 5 16 V9 Z', 'M11 16 L15 20 L22 12'];
const ICON_KICK = ['M9 9 L23 23', 'M23 9 L9 23'];

/**
 * Room lobby: room code + invite link, real-time player list (humans + bots),
 * host settings (mode, bot count, bot difficulty, duration), ready toggle and
 * Start. Rendering is driven solely by the host-authoritative `LobbyState`.
 */
export class LobbyScreen {
  readonly root: HTMLDivElement;
  private readonly cb: LobbyCallbacks;
  private readonly backdrop: MenuBackdrop;

  private lobby: LobbyState | null = null;
  private view: LobbyView | null = null;
  private settingsDraft: RoomSettings | null = null;

  // Header
  private readonly roomArea: HTMLDivElement;
  private readonly roomChars: HTMLDivElement;
  private readonly copyCodeBtn: HTMLButtonElement;
  private readonly copyLinkBtn: HTMLButtonElement;
  private readonly soloBadge: HTMLDivElement;
  private readonly connPill: HTMLDivElement;
  private readonly connText: HTMLSpanElement;
  private readonly leaveBtn: HTMLButtonElement;
  private lastCode = '';

  // Players
  private readonly playersTitle: HTMLHeadingElement;
  private readonly playersCount: HTMLSpanElement;
  private readonly playerList: HTMLUListElement;
  private readonly noteEl: HTMLDivElement;
  private lastPlayersSig = '';

  // Settings
  private readonly settingsTag: HTMLSpanElement;
  private readonly modeBtns = new Map<GameMode, HTMLButtonElement>();
  private readonly modeHint: HTMLParagraphElement;
  private readonly botsMinus: HTMLButtonElement;
  private readonly botsPlus: HTMLButtonElement;
  private readonly botsValue: HTMLSpanElement;
  private readonly diffBtns = new Map<BotDifficulty, HTMLButtonElement>();
  private readonly durationBtns = new Map<number, HTMLButtonElement>();
  private readonly durWrap: HTMLDivElement;
  private readonly durLock: HTMLDivElement;
  private readonly durHint: HTMLParagraphElement;
  private readonly publicBlock: HTMLDivElement;
  private readonly publicToggle: HTMLButtonElement;
  private readonly publicState: HTMLSpanElement;
  private readonly publicHint: HTMLParagraphElement;

  // Actions
  private readonly hostActions: HTMLDivElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly hostHint: HTMLDivElement;
  private readonly guestActions: HTMLDivElement;
  private readonly readyBtn: HTMLButtonElement;
  private readonly guestHint: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;

  constructor(host: HTMLElement, cb: LobbyCallbacks) {
    this.cb = cb;
    this.root = el('div', 'lobby-screen screen hidden');
    this.root.id = 'lobby-screen';

    this.backdrop = new MenuBackdrop('lobby');
    this.root.appendChild(this.backdrop.canvas);
    const scrim = el('div', 'lobby-scrim');
    scrim.setAttribute('aria-hidden', 'true');
    this.root.appendChild(scrim);

    const wrap = el('div', 'lobby-wrap');

    // ── Top bar ───────────────────────────────────────────────────────────────
    const top = el('header', 'lobby-top');
    const brand = el('div', 'lobby-brand');
    const brandLogo = el('div', 'lobby-logo');
    brandLogo.appendChild(el('span', 'lobby-logo-main', 'EVOWARS'));
    brandLogo.appendChild(el('span', 'lobby-logo-sub', 'NEON ARENA'));
    brand.appendChild(brandLogo);
    brand.appendChild(el('span', 'lobby-kicker', 'PHÒNG CHỜ'));
    top.appendChild(brand);

    this.roomArea = el('div', 'lobby-room');
    this.roomArea.appendChild(el('span', 'room-label', 'MÃ PHÒNG'));
    this.roomChars = el('div', 'room-code');
    this.roomChars.setAttribute('aria-live', 'polite');
    this.roomArea.appendChild(this.roomChars);
    this.copyCodeBtn = button('btn btn-small btn-room-tool', 'Chép mã', () => {
      void this.copyRoomCode();
    });
    this.copyCodeBtn.prepend(svgIcon(ICON_COPY, '0 0 32 32', 2.4));
    this.copyLinkBtn = button('btn btn-small btn-room-tool btn-invite', 'Link mời', () => {
      void this.copyInviteLink();
    });
    this.copyLinkBtn.prepend(svgIcon(ICON_LINK, '0 0 32 32', 2.4));
    this.roomArea.appendChild(this.copyCodeBtn);
    this.roomArea.appendChild(this.copyLinkBtn);
    top.appendChild(this.roomArea);

    this.soloBadge = el('div', 'lobby-solo hidden');
    this.soloBadge.appendChild(el('span', 'solo-dot'));
    this.soloBadge.appendChild(el('span', 'solo-title', 'SOLO + BOT'));
    this.soloBadge.appendChild(el('span', 'solo-sub', 'Ngoại tuyến · không cần mạng'));
    top.appendChild(this.soloBadge);

    const topRight = el('div', 'lobby-top-right');
    this.connPill = el('div', 'conn-pill');
    this.connPill.appendChild(el('i', 'conn-dot'));
    this.connText = el('span', 'conn-text', '');
    this.connPill.appendChild(this.connText);
    topRight.appendChild(this.connPill);
    this.leaveBtn = button('btn btn-ghost btn-leave', '', () => {
      this.cb.onLeave();
    }, { ariaLabel: 'Rời phòng và về menu' });
    this.leaveBtn.appendChild(svgIcon(ICON_BACK, '0 0 32 32', 2.6));
    this.leaveBtn.appendChild(el('span', '', 'Rời phòng'));
    topRight.appendChild(this.leaveBtn);
    top.appendChild(topRight);

    wrap.appendChild(top);

    // ── Main grid ─────────────────────────────────────────────────────────────
    const grid = el('main', 'lobby-grid');

    // Players panel
    const playersPanel = el('section', 'panel lobby-players');
    playersPanel.setAttribute('aria-label', 'Danh sách người chơi');
    const pHead = el('div', 'panel-head');
    this.playersTitle = el('h2', 'panel-title', 'CHIẾN BINH');
    pHead.appendChild(this.playersTitle);
    this.playersCount = el('span', 'panel-count', '0/8');
    pHead.appendChild(this.playersCount);
    playersPanel.appendChild(pHead);
    this.playerList = el('ul', 'player-list');
    playersPanel.appendChild(this.playerList);
    this.noteEl = el('div', 'lobby-note');
    playersPanel.appendChild(this.noteEl);
    grid.appendChild(playersPanel);

    // Settings panel
    const settingsPanel = el('section', 'panel lobby-settings');
    settingsPanel.setAttribute('aria-label', 'Thiết lập trận đấu');
    const sHead = el('div', 'panel-head');
    sHead.appendChild(el('h2', 'panel-title', 'LUẬT CHƠI'));
    this.settingsTag = el('span', 'panel-tag', '');
    sHead.appendChild(this.settingsTag);
    settingsPanel.appendChild(sHead);

    // Mode
    const modeBlock = el('div', 'setting-block');
    modeBlock.appendChild(el('div', 'setting-label', 'Chế độ'));
    const modeSeg = el('div', 'seg seg-modes');
    for (const mode of GAME_MODES) {
      const meta = MODE_LABELS[mode];
      const b = button('seg-btn', meta.tag ? '' : meta.label, () => {
        this.patchSettings({ mode });
      });
      b.dataset.mode = mode;
      if (meta.tag) {
        b.classList.add('has-tag');
        if (mode === 'endless') b.classList.add('seg-endless');
        b.appendChild(el('span', 'seg-label', meta.label));
        b.appendChild(el('span', 'seg-tag', meta.tag));
      }
      b.setAttribute('aria-pressed', 'false');
      this.modeBtns.set(mode, b);
      modeSeg.appendChild(b);
    }
    modeBlock.appendChild(modeSeg);
    this.modeHint = el('p', 'setting-hint', '');
    modeBlock.appendChild(this.modeHint);
    settingsPanel.appendChild(modeBlock);

    // Bot count
    const botsBlock = el('div', 'setting-block');
    const botsRow = el('div', 'setting-row');
    botsRow.appendChild(el('div', 'setting-label', 'Số bot'));
    const stepper = el('div', 'stepper');
    this.botsMinus = button('step-btn', '−', () => {
      this.patchSettings({ botCount: this.currentSettings().botCount - 1 });
    }, { ariaLabel: 'Giảm số bot' });
    this.botsValue = el('span', 'step-value', '5');
    this.botsValue.setAttribute('aria-live', 'polite');
    this.botsPlus = button('step-btn', '+', () => {
      this.patchSettings({ botCount: this.currentSettings().botCount + 1 });
    }, { ariaLabel: 'Tăng số bot' });
    stepper.appendChild(this.botsMinus);
    stepper.appendChild(this.botsValue);
    stepper.appendChild(this.botsPlus);
    botsRow.appendChild(stepper);
    botsBlock.appendChild(botsRow);
    botsBlock.appendChild(el('p', 'setting-hint', `Bot dùng chung luật chơi & tự farm, săn đối thủ, né đòn và tiến hóa (tối đa ${MAX_BOTS}).`));
    settingsPanel.appendChild(botsBlock);

    // Difficulty
    const diffBlock = el('div', 'setting-block');
    diffBlock.appendChild(el('div', 'setting-label', 'Độ khó bot'));
    const diffSeg = el('div', 'seg seg-3');
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const b = button('seg-btn', DIFFICULTY_LABELS[diff], () => {
        this.patchSettings({ botDifficulty: diff });
      });
      b.setAttribute('aria-pressed', 'false');
      this.diffBtns.set(diff, b);
      diffSeg.appendChild(b);
    }
    diffBlock.appendChild(diffSeg);
    settingsPanel.appendChild(diffBlock);

    // Duration
    const durBlock = el('div', 'setting-block');
    durBlock.appendChild(el('div', 'setting-label', 'Thời lượng trận'));
    this.durWrap = el('div', 'chip-grid');
    for (const sec of DURATION_OPTIONS) {
      const b = button('chip-btn', formatDurationLabel(sec), () => {
        this.patchSettings({ durationSec: sec });
      });
      b.dataset.duration = String(sec);
      b.setAttribute('aria-pressed', 'false');
      this.durationBtns.set(sec, b);
      this.durWrap.appendChild(b);
    }
    durBlock.appendChild(this.durWrap);
    this.durLock = el('div', 'duration-lock hidden');
    this.durLock.appendChild(el('span', 'duration-lock-value', '30:00'));
    this.durLock.appendChild(el('span', 'duration-lock-text', 'Cố định · Đấu Trường Vô Tận luôn kéo dài đúng 30 phút'));
    durBlock.appendChild(this.durLock);
    this.durHint = el('p', 'setting-hint', 'Hết giờ sẽ vào Sudden Death: vòng an toàn co dần, XP nhận được ×2.');
    durBlock.appendChild(this.durHint);
    settingsPanel.appendChild(durBlock);

    // Public room directory toggle (P2P/server online rooms; hidden for solo)
    this.publicBlock = el('div', 'setting-block setting-public');
    const pubRow = el('div', 'setting-row');
    const pubLabelWrap = el('div', 'public-label-wrap');
    pubLabelWrap.appendChild(el('div', 'setting-label', 'Phòng công khai'));
    this.publicState = el('span', 'public-state', 'Riêng tư');
    pubLabelWrap.appendChild(this.publicState);
    pubRow.appendChild(pubLabelWrap);
    this.publicToggle = button('btn-public-toggle', '', () => {
      if (!this.view?.isHost || !this.lobby) return;
      this.cb.onPublicToggle(!(this.lobby.isPublic === true));
    }, { ariaLabel: 'Bật/tắt công khai phòng trong danh bạ' });
    this.publicToggle.setAttribute('role', 'switch');
    this.publicToggle.setAttribute('aria-checked', 'false');
    this.publicToggle.appendChild(el('span', 'public-toggle-track'));
    this.publicToggle.appendChild(el('span', 'public-toggle-thumb'));
    pubRow.appendChild(this.publicToggle);
    this.publicBlock.appendChild(pubRow);
    this.publicHint = el(
      'p', 'setting-hint',
      'Bật để phòng xuất hiện trong danh bạ phòng công khai: người khác thấy tên, avatar Google, chế độ, số người và ping ước tính để vào nhanh.',
    );
    this.publicBlock.appendChild(this.publicHint);
    settingsPanel.appendChild(this.publicBlock);

    // Host actions
    this.hostActions = el('div', 'lobby-actions host-actions hidden');
    this.startBtn = button('btn btn-primary btn-start', '', () => {
      this.cb.onStart();
    });
    const startIcon = el('span', 'btn-play-icon');
    startIcon.appendChild(svgIcon(['M11 7 L25 16 L11 25 Z'], '0 0 32 32', 2.4));
    this.startBtn.appendChild(startIcon);
    this.startBtn.appendChild(el('span', 'btn-start-text', 'BẮT ĐẦU TRẬN'));
    this.hostActions.appendChild(this.startBtn);
    this.hostHint = el('div', 'lobby-action-hint');
    this.hostActions.appendChild(this.hostHint);
    settingsPanel.appendChild(this.hostActions);

    // Guest actions
    this.guestActions = el('div', 'lobby-actions guest-actions hidden');
    this.readyBtn = button('btn btn-ready', '', () => {
      const local = this.localPlayer();
      this.cb.onReady(!(local?.ready ?? false));
    });
    this.readyBtn.appendChild(svgIcon(ICON_CHECK, '0 0 32 32', 3));
    this.readyBtn.appendChild(el('span', 'btn-ready-text', 'SẴN SÀNG'));
    this.guestActions.appendChild(this.readyBtn);
    this.guestHint = el('div', 'lobby-action-hint', 'Đang chờ chủ phòng bắt đầu trận...');
    this.guestActions.appendChild(this.guestHint);
    settingsPanel.appendChild(this.guestActions);

    this.statusEl = el('div', 'lobby-status');
    this.statusEl.setAttribute('role', 'status');
    this.statusEl.setAttribute('aria-live', 'polite');
    settingsPanel.appendChild(this.statusEl);

    grid.appendChild(settingsPanel);
    wrap.appendChild(grid);

    const foot = el('footer', 'lobby-foot');
    foot.textContent = 'PC: WASD + chuột + Space/Shift · Mobile: joystick trái + nút CHÉM / LƯỚT';
    wrap.appendChild(foot);

    this.root.appendChild(wrap);
    host.appendChild(this.root);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────
  private currentSettings(): RoomSettings {
    return this.settingsDraft ?? this.lobby?.settings ?? {
      mode: 'deathmatch', botCount: 5, botDifficulty: 'normal', durationSec: 180,
    };
  }

  private localPlayer(): LobbyPlayer | null {
    if (!this.lobby || !this.view) return null;
    return this.lobby.players.find((p) => p.id === this.view!.localId) ?? null;
  }

  private patchSettings(partial: Partial<RoomSettings>): void {
    if (!this.view?.isHost || !this.lobby) return;
    const cur = this.currentSettings();
    const mode = partial.mode ?? cur.mode;
    let durationSec = partial.durationSec ?? cur.durationSec;
    if (mode === 'endless') {
      // Vô Tận luôn khoá 30:00 — bỏ qua mọi thay đổi thời lượng.
      durationSec = ENDLESS_DURATION;
    } else if (!(DURATION_OPTIONS as readonly number[]).includes(durationSec)) {
      durationSec = DEFAULT_SETTINGS.durationSec;
    }
    const next: RoomSettings = {
      mode,
      botCount: Math.max(0, Math.min(MAX_BOTS, Math.round(partial.botCount ?? cur.botCount))),
      botDifficulty: partial.botDifficulty ?? cur.botDifficulty,
      durationSec,
    };
    // Không gửi lại nếu chọn đúng chế độ đang khóa (tránh spam settings).
    if (
      next.mode === cur.mode && next.botCount === cur.botCount
      && next.botDifficulty === cur.botDifficulty && next.durationSec === cur.durationSec
      && this.settingsDraft === null
    ) {
      this.syncSettingsUi(next);
      return;
    }
    this.settingsDraft = next;
    this.syncSettingsUi(next);
    this.cb.onSettings(next);
  }

  private syncSettingsUi(s: RoomSettings): void {
    const host = this.view?.isHost === true;
    const endless = s.mode === 'endless';
    for (const [mode, b] of this.modeBtns) {
      const on = mode === s.mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    setText(this.modeHint, MODE_LABELS[s.mode].hint);
    setText(this.botsValue, String(s.botCount));
    this.botsMinus.disabled = !host || s.botCount <= 0;
    this.botsPlus.disabled = !host || s.botCount >= MAX_BOTS;
    for (const [diff, b] of this.diffBtns) {
      const on = diff === s.botDifficulty;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !host || s.botCount === 0;
    }
    show(this.durWrap, !endless);
    show(this.durLock, endless);
    for (const [sec, b] of this.durationBtns) {
      const on = !endless && sec === s.durationSec;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !host || endless;
    }
    setText(
      this.durHint,
      endless
        ? 'Hồi sinh vô hạn sau 2 giây · Giữ nguyên cấp tiến hóa & XP khi ngã xuống · Bất tử 1,5 giây sau hồi sinh · Hết 30 phút tổng kết và phòng tự đóng.'
        : 'Hết giờ sẽ vào Sudden Death: vòng an toàn co dần, XP nhận được ×2.',
    );
    for (const b of this.modeBtns.values()) b.disabled = !host;
    this.root.classList.toggle('is-guest', !host);
  }

  private async copyRoomCode(): Promise<void> {
    const code = this.lobby?.roomCode ?? '';
    if (!code) return;
    const ok = await copyText(code);
    this.cb.onToast(ok ? `Đã sao chép mã phòng ${code}.` : `Không thể sao chép tự động — mã phòng: ${code}`, ok ? 'success' : 'warn');
  }

  private async copyInviteLink(): Promise<void> {
    const url = this.view?.inviteUrl ?? '';
    if (!url) return;
    const ok = await copyText(url);
    this.cb.onToast(ok ? 'Đã sao chép link mời. Gửi cho bạn bè để cùng vào phòng!' : `Link mời: ${url}`, ok ? 'success' : 'warn');
  }

  // ── Update from host-authoritative lobby state ──────────────────────────────
  update(lobby: LobbyState, view: LobbyView): void {
    const prevLocalId = this.view?.localId ?? '';
    this.lobby = lobby;
    this.view = view;
    if (prevLocalId !== view.localId) this.lastPlayersSig = '';
    // Drop optimistic draft once the authoritative lobby agrees (or arrives fresh).
    if (this.settingsDraft) {
      const d = this.settingsDraft;
      const l = lobby.settings;
      if (d.mode === l.mode && d.botCount === l.botCount && d.botDifficulty === l.botDifficulty && d.durationSec === l.durationSec) {
        this.settingsDraft = null;
      }
    }
    const s = lobby.settings;

    const solo = view.mode === 'local';
    const code = lobby.roomCode;

    // Room code / solo badge
    show(this.roomArea, !solo);
    show(this.soloBadge, solo);
    if (!solo) {
      if (code !== this.lastCode) {
        this.lastCode = code;
        this.roomChars.replaceChildren();
        for (const ch of code) {
          this.roomChars.appendChild(el('span', 'room-char', ch));
        }
      }
      this.copyLinkBtn.classList.toggle('hidden', !view.inviteUrl);
    }

    // Connection pill
    let connLabel = '';
    let connTone = 'cyan';
    if (view.status === 'reconnecting') {
      connLabel = 'Đang kết nối lại...';
      connTone = 'warn';
    } else if (view.mode === 'local') {
      connLabel = 'Ngoại tuyến · Solo';
      connTone = 'ember';
    } else if (view.mode === 'p2p-host') {
      connLabel = 'P2P trực tiếp · Chủ phòng';
      connTone = 'cyan';
    } else if (view.mode === 'p2p-client') {
      connLabel = 'P2P trực tiếp · Đã kết nối';
      connTone = 'cyan';
    } else if (view.mode === 'server-host') {
      connLabel = 'Máy chủ Socket.io · Chủ phòng';
      connTone = 'violet';
    } else {
      connLabel = 'Máy chủ Socket.io · Đã kết nối';
      connTone = 'violet';
    }
    this.connPill.className = `conn-pill tone-${connTone}`;
    setText(this.connText, connLabel);

    // Players list
    const humans = lobby.players.filter((p) => !p.isBot);
    const bots = lobby.players.filter((p) => p.isBot);
    const ordered = [...humans, ...bots];
    setText(this.playersTitle, solo ? 'CHIẾN BINH TRONG TRẬN' : 'CHIẾN BINH TRONG PHÒNG');
    setText(this.playersCount, `${lobby.players.length} chiến binh · ${humans.length} người`);
    this.playersCount.title = `${humans.length} người chơi, ${bots.length} bot`;

    const isPublic = lobby.isPublic === true;
    let sig = `${view.localId}|${lobby.hostId}|${view.isHost}|${isPublic ? 1 : 0}|`;
    for (const p of ordered) {
      sig += `${p.id}:${p.name}:${p.color}:${p.aura}:${p.ready ? 1 : 0}:${p.isHost ? 1 : 0}:${p.isBot ? 1 : 0}:${p.avatar ?? ''}:${p.verified ? 1 : 0}:${p.sub ?? ''}|`;
    }
    if (sig !== this.lastPlayersSig) {
      this.lastPlayersSig = sig;
      const frag = document.createDocumentFragment();
      // Local player first, then host, then other humans, then bots.
      ordered.sort((a, b) => {
        const la = a.id === view.localId ? 0 : 1;
        const lb = b.id === view.localId ? 0 : 1;
        if (la !== lb) return la - lb;
        const ha = a.isHost ? 0 : 1;
        const hb = b.isHost ? 0 : 1;
        if (ha !== hb) return ha - hb;
        const ba = a.isBot ? 1 : 0;
        const bb = b.isBot ? 1 : 0;
        return ba - bb;
      });
      for (const p of ordered) {
        frag.appendChild(this.buildPlayerRow(p, lobby, view));
      }
      this.playerList.replaceChildren(frag);
    }

    // Contextual note
    let note = '';
    if (solo) {
      note = 'Chơi ngoại tuyến cùng bot. Nhấn Esc để tạm dừng bất cứ lúc nào.';
    } else if (view.isHost) {
      note = view.mode === 'p2p-host'
        ? 'Chia sẻ mã phòng hoặc link mời để bạn bè vào cùng. Bạn có thể bắt đầu ngay khi sẵn sàng.'
        : 'Mọi người vào phòng bằng mã 5 ký tự hoặc link mời. Bạn có thể bắt đầu ngay khi sẵn sàng.';
      if (isPublic) {
        note = 'Phòng đang CÔNG KHAI trong danh bạ: mọi người thấy tên, avatar Google, chế độ và vào nhanh. Tắt "Công khai phòng" bất cứ lúc nào.';
      }
    } else {
      note = isPublic
        ? 'Phòng công khai · Chủ phòng có thể bắt đầu bất cứ lúc nào. Nhấn Sẵn sàng để báo hiệu bạn đã chuẩn bị xong.'
        : 'Chủ phòng có thể bắt đầu bất cứ lúc nào. Nhấn Sẵn sàng để báo hiệu bạn đã chuẩn bị xong.';
    }
    setText(this.noteEl, note);

    // Settings + actions
    setText(this.settingsTag, view.isHost ? (solo ? 'Bạn thiết lập' : 'Chủ phòng thiết lập') : 'Chủ phòng quyết định');
    const effSettings = this.settingsDraft ?? s;
    this.syncSettingsUi(effSettings);

    // Public directory toggle (online rooms only)
    show(this.publicBlock, !solo);
    if (!solo) {
      this.publicToggle.classList.toggle('is-on', isPublic);
      this.publicToggle.setAttribute('aria-checked', String(isPublic));
      this.publicToggle.disabled = !view.isHost || lobby.phase !== 'lobby';
      this.publicBlock.classList.toggle('is-public', isPublic);
      setText(this.publicState, isPublic ? 'Đang mở · mọi người thấy phòng' : 'Riêng tư · chỉ vào bằng mã/link');
    }

    show(this.hostActions, view.isHost);
    show(this.guestActions, !view.isHost);
    if (view.isHost) {
      this.startBtn.disabled = false;
      const guests = humans.filter((p) => p.id !== view.localId);
      const readyGuests = guests.filter((p) => p.ready).length;
      const total = lobby.players.length;
      setText(
        this.hostHint,
        guests.length > 0
          ? `${readyGuests}/${guests.length} khách đã sẵn sàng · ${total} chiến binh sẽ tham chiến`
          : `${total} chiến binh sẽ tham chiến (bạn${total > 1 ? ' + bot' : ''}) · bắt đầu bất cứ lúc nào`,
      );
    } else {
      const me = this.localPlayer();
      const ready = me?.ready === true;
      this.readyBtn.classList.toggle('is-ready', ready);
      this.readyBtn.setAttribute('aria-pressed', String(ready));
      const label = this.readyBtn.querySelector('.btn-ready-text');
      if (label) setText(label as HTMLElement, ready ? 'ĐÃ SẴN SÀNG' : 'SẴN SÀNG');
      this.readyBtn.disabled = lobby.phase !== 'lobby';
    }
  }

  private buildPlayerRow(p: LobbyPlayer, lobby: LobbyState, view: LobbyView): HTMLLIElement {
    const li = el('li', 'player-row');
    const isLocal = p.id === view.localId;
    if (isLocal) li.classList.add('is-local');
    if (p.isHost) li.classList.add('is-host');
    if (p.isBot) li.classList.add('is-bot');
    if (!p.isBot && !p.isHost && !p.ready) li.classList.add('not-ready');
    li.style.setProperty('--c', p.color);
    li.style.setProperty('--a', p.aura);

    const avatar = el('div', 'player-avatar');
    const avatarCanvas = el('canvas', 'player-avatar-canvas');
    avatarCanvas.setAttribute('aria-hidden', 'true');
    avatar.appendChild(avatarCanvas);
    drawChibiIcon(avatarCanvas, 0, 44, { accent: p.color, aura: p.aura, facing: 0.24, portrait: true, tint: true });
    const avatarUrl = !p.isBot ? (p.avatar ?? '') : '';
    if (avatarUrl) {
      const img = el('img', 'player-avatar-img') as HTMLImageElement;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = avatarUrl;
      avatarCanvas.classList.add('hidden');
      img.addEventListener('error', () => {
        img.classList.add('hidden');
        avatarCanvas.classList.remove('hidden');
      });
      avatar.appendChild(img);
      if (p.verified === true) avatar.classList.add('is-google');
    }
    li.appendChild(avatar);

    const info = el('div', 'player-info');
    const nameRow = el('div', 'player-name-row');
    nameRow.appendChild(el('span', 'player-color-dot'));
    nameRow.appendChild(el('span', 'player-name', p.name));
    if (isLocal) nameRow.appendChild(el('span', 'tag tag-you', 'BẠN'));
    if (p.id === lobby.hostId) nameRow.appendChild(el('span', 'tag tag-host', 'CHỦ PHÒNG'));
    if (p.isBot) nameRow.appendChild(el('span', 'tag tag-bot', 'BOT'));
    if (!p.isBot && p.verified === true) {
      const vb = el('span', 'tag tag-google');
      vb.title = 'Đã xác thực Google';
      vb.appendChild(svgIcon(ICON_SHIELD, '0 0 32 32', 3));
      vb.appendChild(el('span', '', 'Google'));
      nameRow.appendChild(vb);
    }
    info.appendChild(nameRow);
    const sub = el('div', 'player-sub');
    if (p.isBot) {
      sub.textContent = `Bot ${DIFFICULTY_LABELS[lobby.settings.botDifficulty].toLowerCase()} · điều khiển bởi ${lobby.settings.mode === 'survival' ? 'chủ phòng' : 'hệ thống máy chủ'}`;
    } else if (isLocal) {
      sub.textContent = 'Bạn · sẵn sàng tiến hóa';
    } else if (p.isHost) {
      sub.textContent = 'Chủ phòng · điều khiển trận đấu';
    } else {
      sub.textContent = p.ready ? 'Đã sẵn sàng' : 'Đang chờ trong phòng';
    }
    info.appendChild(sub);
    li.appendChild(info);

    const badge = el('span', 'player-badge');
    if (p.isBot) {
      badge.textContent = 'BOT';
      badge.classList.add('badge-bot');
    } else if (p.isHost) {
      badge.textContent = 'HOST';
      badge.classList.add('badge-host');
    } else if (p.ready) {
      badge.textContent = 'SẴN SÀNG';
      badge.classList.add('badge-ready');
    } else {
      badge.textContent = 'CHỜ';
      badge.classList.add('badge-wait');
    }
    li.appendChild(badge);

    // Host can kick other humans (never itself, never bots).
    if (view.isHost && !p.isBot && !p.isHost && p.id !== view.localId) {
      const kickBtn = button('btn btn-small btn-kick', '', () => {
        this.cb.onKick(p.id);
      }, { ariaLabel: `Mời ${p.name} ra khỏi phòng` });
      kickBtn.title = `Mời ${p.name} ra khỏi phòng`;
      kickBtn.appendChild(svgIcon(ICON_KICK, '0 0 32 32', 3.2));
      li.appendChild(kickBtn);
    }
    return li;
  }

  setStatus(text: string, kind: 'info' | 'warn' | 'error' | 'success' = 'info'): void {
    this.statusEl.className = `lobby-status kind-${kind}`;
    this.statusEl.textContent = text;
    this.statusEl.classList.toggle('has-text', text.length > 0);
  }

  show(): void {
    show(this.root, true);
    this.lastPlayersSig = '';
    this.backdrop.refreshTheme();
    this.backdrop.start();
  }

  hide(): void {
    show(this.root, false);
    this.backdrop.stop();
  }

  reset(): void {
    this.lobby = null;
    this.view = null;
    this.settingsDraft = null;
    this.lastCode = '';
    this.lastPlayersSig = '';
    this.playerList.replaceChildren();
    this.setStatus('');
    this.startBtn.disabled = false;
  }
}

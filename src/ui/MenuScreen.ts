import {
  AURA_PRESETS, COLOR_PRESETS, DEFAULT_PROFILE, GAME_SUBTITLE, GAME_TITLE,
  isValidRoomCode, sanitizeRoomCode,
} from '../shared/constants';
import { EVOLUTIONS } from '../shared/evolution';
import type { PlayerProfile, VisualStyle } from '../shared/types';
import { MenuBackdrop } from '../render/MenuBackdrop';
import { drawChibiIcon } from '../render/chibiIcon';
import type { BestScore } from './settings';
import { button, el, setText, show, svgIcon, toggleFullscreen } from './dom';

export interface MenuCallbacks {
  onSolo(profile: PlayerProfile): void;
  onCreate(profile: PlayerProfile, serverUrl: string): Promise<void>;
  onJoin(profile: PlayerProfile, code: string, serverUrl: string): Promise<void>;
  onProfileChange(profile: PlayerProfile): void;
  onMuteToggle(): void;
  onServerUrlChange(serverUrl: string): void;
  /** Người chơi chọn bảng màu hiển thị Cyber Neon / Anime Pastel. */
  onVisualStyleChange(style: VisualStyle): void;
}

export interface MenuInit {
  profile: PlayerProfile;
  serverUrl: string;
  muted: boolean;
  best: BestScore | null;
  inviteCode: string;
  visualStyle: VisualStyle;
}

type StatusKind = 'info' | 'error' | 'success';

const CODE_STRIP_RE = /[^A-HJ-NP-Z2-9]/g;
const PREVIEW_CSS = 128;
const EVO_ICON_CSS = 64;

const ICON_PLAY = ['M11 7 L25 16 L11 25 Z'];
const ICON_USERS = ['M11 14 A4 4 0 1 0 11 6 A4 4 0 1 0 11 14', 'M4 26 C4 20 7 17 11 17 C15 17 18 20 18 26', 'M22 15 A3 3 0 1 0 22 9 A3 3 0 1 0 22 15', 'M19 26 C19 21 21 19 24 19 C27 19 29 21 29 26'];
const ICON_LOGIN = ['M16 6 V18', 'M10 12 L16 18 L22 12', 'M6 22 V26 H26 V22'];
const ICON_SPEAKER = ['M5 12 H10 L16 7 V25 L10 20 H5 Z'];
const ICON_WAVE = ['M20 11 C 22.5 13.5, 22.5 18.5, 20 21', 'M23.5 8 C 28 13, 28 19, 23.5 24'];
const ICON_MUTE = ['M19 12 L27 20', 'M27 12 L19 20'];
const ICON_TROPHY = ['M9 6 H23 V13 A7 7 0 0 1 9 13 Z', 'M9 8 H5 V11 C5 14 7 15 9 15', 'M23 8 H27 V11 C27 14 25 15 23 15', 'M16 20 V26', 'M11 26 H21'];
const ICON_FULLSCREEN = ['M5 12 V5 H12', 'M20 5 H27 V12', 'M27 20 V27 H20', 'M12 27 H5 V20'];

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgPath(d: string, fill: string, stroke: string, width: number): SVGPathElement {
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('fill', fill);
  p.setAttribute('stroke', stroke);
  p.setAttribute('stroke-width', String(width));
  p.setAttribute('stroke-linejoin', 'round');
  p.setAttribute('stroke-linecap', 'round');
  return p;
}

function svgCircle(cx: number, cy: number, r: number, fill: string, stroke: string, width: number): SVGCircleElement {
  const c = document.createElementNS(SVG_NS, 'circle');
  c.setAttribute('cx', String(cx));
  c.setAttribute('cy', String(cy));
  c.setAttribute('r', String(r));
  c.setAttribute('fill', fill);
  c.setAttribute('stroke', stroke);
  c.setAttribute('stroke-width', String(width));
  return c;
}

/** Drawn game emblem: inked shield + neon sword + spark. */
function buildEmblem(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 96 96');
  svg.setAttribute('class', 'emblem-svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const ink = '#08060f';
  svg.appendChild(svgPath('M48 6 L84 19 V45 C84 66 68 81 48 90 C28 81 12 66 12 45 V19 Z', '#221a4c', ink, 6));
  svg.appendChild(svgPath('M48 15 L75 25 V45 C75 61 63 73 48 80 C33 73 21 61 21 45 V25 Z', 'none', '#3ef2ff', 3.4));
  svg.appendChild(svgPath('M48 25 L53 38 L66 43 L53 48 L48 61 L43 48 L30 43 L43 38 Z', '#211548', ink, 3.4));
  svg.appendChild(svgPath('M68 19 L74 25 L42 60 L33 66 L37 55 Z', '#f4f8ff', ink, 5));
  svg.appendChild(svgPath('M67.5 23.5 L70 26 L38.5 60.5', 'none', '#3ef2ff', 2.6));
  svg.appendChild(svgPath('M31 55 L46 70', 'none', ink, 10));
  svg.appendChild(svgPath('M32 56 L45 69', 'none', '#ffd166', 4.6));
  svg.appendChild(svgPath('M23 76 L34 65', 'none', ink, 11));
  svg.appendChild(svgPath('M24.5 74.5 L33 66', 'none', '#ff8f3f', 5.4));
  svg.appendChild(svgCircle(22.5, 77, 5.4, '#ffd166', ink, 4));
  svg.appendChild(svgPath('M29 20 L32 27 L39 30 L32 33 L29 40 L26 33 L19 30 L26 27 Z', '#ff3ea5', ink, 4));
  return svg;
}

/**
 * Main menu: live arena backdrop + drawn chibi preview, profile customization
 * (name / color / aura), Solo + Bot, online room create/join, invite link handling,
 * optional Socket.io server URL, mute and persisted best score.
 */
export class MenuScreen {
  readonly root: HTMLDivElement;
  private readonly cb: MenuCallbacks;

  private readonly profile: PlayerProfile;
  private serverUrl: string;
  private muted: boolean;
  private inviteCode: string;
  private busy = false;

  // Backdrop + drawn art
  private readonly backdrop: MenuBackdrop;
  private readonly previewCanvas: HTMLCanvasElement;
  private readonly previewSubEl: HTMLDivElement;
  private readonly previewDimEl: HTMLDivElement;
  private readonly evoCanvases: HTMLCanvasElement[] = [];
  private readonly evoItems: HTMLLIElement[] = [];
  private previewTier = 0;

  // Profile UI
  private readonly styleBtns = new Map<VisualStyle, HTMLButtonElement>();
  private readonly nameInput: HTMLInputElement;
  private readonly orb: HTMLDivElement;
  private readonly orbName: HTMLDivElement;
  private readonly colorBtns = new Map<string, HTMLButtonElement>();
  private readonly auraBtns = new Map<string, HTMLButtonElement>();
  private readonly colorLabel: HTMLSpanElement;
  private readonly auraLabel: HTMLSpanElement;

  // Play UI
  private readonly soloBtn: HTMLButtonElement;
  private readonly createBtn: HTMLButtonElement;
  private readonly joinBtn: HTMLButtonElement;
  private readonly createSub: HTMLSpanElement;
  private readonly codeInput: HTMLInputElement;
  private readonly inviteBanner: HTMLDivElement;
  private readonly inviteText: HTMLSpanElement;
  private readonly inviteGoBtn: HTMLButtonElement;
  private readonly serverDetails: HTMLDetailsElement;
  private readonly serverInput: HTMLInputElement;
  private readonly serverHint: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;
  private readonly bestEl: HTMLDivElement;
  private readonly bestText: HTMLSpanElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly muteLabel: HTMLSpanElement;

  private statusHideTimer: number | null = null;

  constructor(host: HTMLElement, cb: MenuCallbacks, init: MenuInit) {
    this.cb = cb;
    this.profile = { ...init.profile };
    this.serverUrl = init.serverUrl;
    this.muted = init.muted;
    this.inviteCode = init.inviteCode;

    this.root = el('div', 'menu-screen screen');
    this.root.id = 'menu-screen';

    // ── Live game-arena backdrop (Canvas 2D) ─────────────────────────────────
    this.backdrop = new MenuBackdrop();
    this.root.appendChild(this.backdrop.canvas);
    const scrim = el('div', 'menu-scrim');
    scrim.setAttribute('aria-hidden', 'true');
    this.root.appendChild(scrim);

    const wrap = el('div', 'menu-wrap');

    // ── Hero: emblem, chunky logo, tagline, feature chips ────────────────────
    const hero = el('header', 'menu-hero');
    const kicker = el('div', 'hero-kicker');
    kicker.appendChild(el('span', 'kicker-dot'));
    kicker.appendChild(el('span', '', 'ĐẤU TRƯỜNG 2D ONLINE · DARK NEON FANTASY'));
    hero.appendChild(kicker);

    const logoRow = el('div', 'logo-row');
    const emblem = el('div', 'logo-emblem');
    emblem.appendChild(buildEmblem());
    logoRow.appendChild(emblem);
    const logo = el('h1', 'logo');
    logo.setAttribute('aria-label', `${GAME_TITLE} ${GAME_SUBTITLE}`);
    logo.appendChild(el('span', 'logo-main', GAME_TITLE));
    logo.appendChild(el('span', 'logo-sub', GAME_SUBTITLE));
    logoRow.appendChild(logo);
    hero.appendChild(logoRow);

    hero.appendChild(el(
      'p', 'tagline',
      'Hóa thân thành chiến binh anime neon, săn XP, tiến hóa qua 30 cấp hình thái tối thượng và làm chủ đấu trường rộng lớn.',
    ));

    const chips = el('div', 'hero-chips');
    for (const [tone, text] of [
      ['cyan', '30 cấp tiến hóa Anime'],
      ['magenta', 'Đấu trường siêu rộng'],
      ['violet', 'Online P2P không cần server'],
      ['ember', 'Chơi mượt trên điện thoại'],
    ] as const) {
      const chip = el('span', `hero-chip tone-${tone}`);
      chip.appendChild(el('i', 'chip-dot'));
      chip.appendChild(el('span', '', text));
      chips.appendChild(chip);
    }
    hero.appendChild(chips);
    wrap.appendChild(hero);

    // ── Profile card with live drawn chibi preview ───────────────────────────
    const profilePanel = el('section', 'panel profile-panel');
    profilePanel.setAttribute('aria-label', 'Hồ sơ chiến binh');
    const pHead = el('div', 'panel-head');
    pHead.appendChild(el('h2', 'panel-title', 'HỒ SƠ CHIẾN BINH'));
    pHead.appendChild(el('span', 'panel-tag', 'Lưu tự động'));
    profilePanel.appendChild(pHead);

    const preview = el('div', 'profile-preview');
    this.orb = el('div', 'preview-orb preview-stage');
    this.previewCanvas = el('canvas', 'preview-canvas');
    this.previewCanvas.setAttribute('aria-hidden', 'true');
    this.orb.appendChild(this.previewCanvas);
    preview.appendChild(this.orb);
    const previewText = el('div', 'preview-text');
    this.orbName = el('div', 'preview-name', '');
    previewText.appendChild(this.orbName);
    this.previewSubEl = el('div', 'preview-sub', `Cấp 1 · ${EVOLUTIONS[0]!.name} · ×1.00`);
    previewText.appendChild(this.previewSubEl);
    this.previewDimEl = el('div', 'preview-sub preview-sub-dim', EVOLUTIONS[0]!.title);
    previewText.appendChild(this.previewDimEl);
    preview.appendChild(previewText);
    profilePanel.appendChild(preview);

    const nameField = el('label', 'field');
    nameField.appendChild(el('span', 'field-label', 'Tên hiển thị'));
    this.nameInput = el('input', 'input') as HTMLInputElement;
    this.nameInput.type = 'text';
    this.nameInput.maxLength = 16;
    this.nameInput.autocomplete = 'off';
    this.nameInput.spellcheck = false;
    this.nameInput.placeholder = DEFAULT_PROFILE.name;
    this.nameInput.setAttribute('aria-label', 'Tên hiển thị');
    this.nameInput.value = this.profile.name;
    nameField.appendChild(this.nameInput);
    profilePanel.appendChild(nameField);

    const colorBlock = el('div', 'field field-inline');
    const colorHead = el('div', 'field-row');
    colorHead.appendChild(el('span', 'field-label', 'Màu cơ thể'));
    this.colorLabel = el('span', 'field-value', '');
    colorHead.appendChild(this.colorLabel);
    colorBlock.appendChild(colorHead);
    const colorRow = el('div', 'swatch-row');
    for (const preset of COLOR_PRESETS) {
      const b = el('button', 'swatch') as HTMLButtonElement;
      b.type = 'button';
      b.style.setProperty('--c', preset.hex);
      b.setAttribute('aria-label', `Màu ${preset.label}`);
      b.title = preset.label;
      b.addEventListener('click', () => {
        this.setColor(preset.hex);
        this.cb.onProfileChange({ ...this.profile });
      });
      this.colorBtns.set(preset.hex, b);
      colorRow.appendChild(b);
    }
    colorBlock.appendChild(colorRow);
    profilePanel.appendChild(colorBlock);

    const auraBlock = el('div', 'field field-inline');
    const auraHead = el('div', 'field-row');
    auraHead.appendChild(el('span', 'field-label', 'Hào quang'));
    this.auraLabel = el('span', 'field-value', '');
    auraHead.appendChild(this.auraLabel);
    auraBlock.appendChild(auraHead);
    const auraRow = el('div', 'swatch-row swatch-row-aura');
    for (const preset of AURA_PRESETS) {
      const b = el('button', 'swatch swatch-aura') as HTMLButtonElement;
      b.type = 'button';
      b.style.setProperty('--c', preset.hex);
      b.setAttribute('aria-label', `Hào quang ${preset.label}`);
      b.title = preset.label;
      b.addEventListener('click', () => {
        this.profile.aura = preset.hex;
        this.syncProfileUi();
        this.cb.onProfileChange({ ...this.profile });
      });
      this.auraBtns.set(preset.hex, b);
      auraRow.appendChild(b);
    }
    auraBlock.appendChild(auraRow);
    profilePanel.appendChild(auraBlock);
    wrap.appendChild(profilePanel);

    // ── Play card: solo + online ─────────────────────────────────────────────
    const playPanel = el('section', 'panel play-panel');
    playPanel.setAttribute('aria-label', 'Bắt đầu trò chơi');
    const gHead = el('div', 'panel-head');
    gHead.appendChild(el('h2', 'panel-title', 'BẮT ĐẦU HÀNH TRÌNH'));
    gHead.appendChild(el('span', 'panel-tag', 'Chọn chế độ'));
    playPanel.appendChild(gHead);

    // Invite banner
    this.inviteBanner = el('div', 'invite-banner hidden');
    this.inviteBanner.setAttribute('role', 'status');
    const inviteIcon = el('span', 'invite-icon');
    inviteIcon.appendChild(svgIcon(ICON_USERS, '0 0 32 32', 2.4));
    this.inviteBanner.appendChild(inviteIcon);
    this.inviteText = el('span', 'invite-text', '');
    this.inviteBanner.appendChild(this.inviteText);
    this.inviteGoBtn = button('btn btn-small btn-invite', 'Vào phòng ngay', () => {
      void this.doJoin();
    });
    this.inviteBanner.appendChild(this.inviteGoBtn);
    playPanel.appendChild(this.inviteBanner);

    // Solo button → primary arcade CTA
    this.soloBtn = button('btn btn-primary btn-play-solo', '', () => {
      if (this.busy) return;
      try {
        this.cb.onSolo({ ...this.profile });
      } catch (e) {
        this.setStatus(e instanceof Error ? e.message : 'Không thể bắt đầu chế độ solo.', 'error');
      }
    });
    const soloIcon = el('span', 'btn-play-icon');
    soloIcon.appendChild(svgIcon(ICON_PLAY, '0 0 32 32', 3));
    this.soloBtn.appendChild(soloIcon);
    const soloText = el('span', 'btn-play-text');
    soloText.appendChild(el('span', 'btn-play-title', 'CHƠI NGAY'));
    soloText.appendChild(el('span', 'btn-play-sub', 'Solo + Bot · vào trận tức thì'));
    this.soloBtn.appendChild(soloText);
    const soloBadge = el('span', 'btn-play-badge', '▶');
    this.soloBtn.appendChild(soloBadge);
    playPanel.appendChild(this.soloBtn);

    // Online create + join
    const onlineGrid = el('div', 'online-grid');
    this.createBtn = button('btn btn-secondary btn-create', '', () => {
      void this.doCreate();
    });
    const createIcon = el('span', 'btn-line-icon');
    createIcon.appendChild(svgIcon(ICON_USERS, '0 0 32 32', 2.6));
    const createText = el('span', 'btn-line-text');
    createText.appendChild(el('span', 'btn-line-title', 'TẠO PHÒNG'));
    this.createSub = el('span', 'btn-line-sub', 'P2P · nhận mã 5 ký tự & link mời');
    createText.appendChild(this.createSub);
    this.createBtn.appendChild(createIcon);
    this.createBtn.appendChild(createText);
    onlineGrid.appendChild(this.createBtn);

    const joinRow = el('div', 'join-row');
    this.codeInput = el('input', 'input code-input') as HTMLInputElement;
    this.codeInput.type = 'text';
    this.codeInput.inputMode = 'text';
    this.codeInput.maxLength = 5;
    this.codeInput.autocomplete = 'off';
    this.codeInput.autocapitalize = 'characters';
    this.codeInput.spellcheck = false;
    this.codeInput.placeholder = 'MÃ PHÒNG';
    this.codeInput.setAttribute('aria-label', 'Mã phòng 5 ký tự');
    joinRow.appendChild(this.codeInput);
    this.joinBtn = button('btn btn-secondary btn-join', '', () => {
      void this.doJoin();
    });
    this.joinBtn.appendChild(svgIcon(ICON_LOGIN, '0 0 32 32', 2.8));
    this.joinBtn.appendChild(el('span', '', 'VÀO PHÒNG'));
    joinRow.appendChild(this.joinBtn);
    onlineGrid.appendChild(joinRow);
    playPanel.appendChild(onlineGrid);

    // Join code input behavior
    this.codeInput.addEventListener('input', () => {
      const clean = sanitizeRoomCode(this.codeInput.value);
      const stripped = clean.replace(CODE_STRIP_RE, '').slice(0, 5);
      if (this.codeInput.value !== stripped) this.codeInput.value = stripped;
      this.refreshJoinEnabled();
    });
    this.codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.doJoin();
      }
    });

    // Optional Socket.io server
    this.serverDetails = el('details', 'server-details') as HTMLDetailsElement;
    if (this.serverUrl) this.serverDetails.open = true;
    const sum = el('summary', 'server-summary', 'Máy chủ riêng (Socket.io) — tùy chọn');
    this.serverDetails.appendChild(sum);
    const serverBody = el('div', 'server-body');
    this.serverInput = el('input', 'input') as HTMLInputElement;
    this.serverInput.type = 'url';
    this.serverInput.inputMode = 'url';
    this.serverInput.autocomplete = 'off';
    this.serverInput.spellcheck = false;
    this.serverInput.placeholder = 'https://your-server.onrender.com';
    this.serverInput.setAttribute('aria-label', 'Địa chỉ máy chủ Socket.io tùy chọn');
    this.serverInput.value = this.serverUrl;
    serverBody.appendChild(this.serverInput);
    this.serverHint = el(
      'div', 'server-hint',
      'Để trống: tạo/vào phòng qua WebRTC P2P (mặc định, không cần backend). Nhập URL máy chủ Socket.io để dùng chế độ máy chủ riêng.',
    );
    serverBody.appendChild(this.serverHint);
    this.serverDetails.appendChild(serverBody);
    playPanel.appendChild(this.serverDetails);

    this.serverInput.addEventListener('change', () => {
      const url = this.serverInput.value.trim().replace(/\/+$/, '');
      this.serverUrl = url;
      this.serverInput.value = url;
      this.cb.onServerUrlChange(url);
      this.refreshServerUi();
    });
    this.serverInput.addEventListener('input', () => {
      const url = this.serverInput.value.trim().replace(/\/+$/, '');
      if (url === this.serverUrl) return;
      this.serverUrl = url;
      this.cb.onServerUrlChange(url);
      this.refreshServerUi();
    });

    // Status line
    this.statusEl = el('div', 'menu-status');
    this.statusEl.setAttribute('role', 'status');
    this.statusEl.setAttribute('aria-live', 'polite');
    playPanel.appendChild(this.statusEl);

    // Best score
    this.bestEl = el('div', 'best-chip hidden');
    const bestIcon = el('span', 'best-icon');
    bestIcon.appendChild(svgIcon(ICON_TROPHY, '0 0 32 32', 2.2));
    this.bestEl.appendChild(bestIcon);
    this.bestText = el('span', 'best-text', '');
    this.bestEl.appendChild(this.bestText);
    this.bestEl.appendChild(el('span', 'best-tag', 'KỶ LỤC'));
    playPanel.appendChild(this.bestEl);

    // Footer utilities: mute + visual style + fullscreen + controls help
    const utilRow = el('div', 'menu-util-row');
    const utilActions = el('div', 'menu-util-actions');
    this.muteBtn = button('btn btn-ghost btn-mute', '', () => {
      this.cb.onMuteToggle();
    }, { ariaLabel: 'Bật/tắt âm thanh' });
    const muteIconOn = el('span', 'mute-icon mute-on');
    muteIconOn.appendChild(svgIcon([...ICON_SPEAKER, ...ICON_WAVE], '0 0 32 32', 2.4));
    const muteIconOff = el('span', 'mute-icon mute-off');
    muteIconOff.appendChild(svgIcon([...ICON_SPEAKER, ...ICON_MUTE], '0 0 32 32', 2.4));
    this.muteBtn.appendChild(muteIconOn);
    this.muteBtn.appendChild(muteIconOff);
    this.muteLabel = el('span', 'mute-label', '');
    this.muteBtn.appendChild(this.muteLabel);
    utilActions.appendChild(this.muteBtn);

    // Chọn bảng màu: Cyber Neon (mặc định) hoặc Anime Pastel.
    const styleGroup = el('div', 'menu-style-group');
    styleGroup.setAttribute('role', 'group');
    styleGroup.setAttribute('aria-label', 'Bảng màu giao diện');
    for (const [value, label] of [['cyber', 'Cyber Neon'], ['pastel', 'Anime Pastel']] as const) {
      const b = button('btn btn-ghost btn-style', label, () => {
        this.cb.onVisualStyleChange(value);
        this.setVisualStyle(value);
      }, { ariaLabel: `Giao diện ${label}` });
      b.dataset.styleValue = value;
      this.styleBtns.set(value, b);
      styleGroup.appendChild(b);
    }
    utilActions.appendChild(styleGroup);

    // Bật/tắt toàn màn hình (Fullscreen API).
    const fsBtn = button('btn btn-ghost btn-fullscreen', '', () => {
      toggleFullscreen();
    }, { ariaLabel: 'Bật/tắt toàn màn hình' });
    fsBtn.appendChild(svgIcon(ICON_FULLSCREEN, '0 0 32 32', 2.4));
    fsBtn.appendChild(el('span', 'fs-label', 'Toàn màn hình'));
    utilActions.appendChild(fsBtn);
    utilRow.appendChild(utilActions);

    const help = el('details', 'controls-help');
    help.appendChild(el('summary', 'controls-summary', 'Điều khiển & luật chơi'));
    const helpBody = el('div', 'controls-body');
    const pcList = el('ul', 'controls-list');
    for (const line of [
      'PC: WASD / phím mũi tên để di chuyển',
      'Chuột: ngắm hướng · giữ chuột trái để chém liên tục',
      'Space / Shift: lướt (dash) bất tử tức thời',
      'Esc: mở menu (tạm dừng ở chế độ Solo)',
    ]) pcList.appendChild(el('li', '', line));
    const mobList = el('ul', 'controls-list');
    for (const line of [
      'Mobile: joystick nửa trái để di chuyển (ngón cái trái)',
      'Giữ nút CHÉM bên phải để vung vũ khí liên tục',
      'Nhấn LƯỚT để lướt theo hướng joystick',
    ]) mobList.appendChild(el('li', '', line));
    helpBody.appendChild(el('div', 'controls-sub', 'Máy tính'));
    helpBody.appendChild(pcList);
    helpBody.appendChild(el('div', 'controls-sub', 'Điện thoại / máy tính bảng'));
    helpBody.appendChild(mobList);
    const rules = el('p', 'controls-note', 'Hạ đối thủ nhận XP + combo, ăn tinh tú XP để tiến hóa. Hết giờ bước vào Sudden Death: vòng an toàn co lại, XP ×2. Chạm 15 kill hoặc dẫn đầu khi kết thúc để chiến thắng.');
    helpBody.appendChild(rules);
    help.appendChild(helpBody);
    utilRow.appendChild(help);
    playPanel.appendChild(utilRow);
    wrap.appendChild(playPanel);

    // ── Evolution strip: all 30 anime forms drawn procedurally ──────────────
    const firstEvo = EVOLUTIONS[0]!;
    const lastEvo = EVOLUTIONS[EVOLUTIONS.length - 1]!;
    const evoStrip = el('section', 'evo-strip');
    evoStrip.setAttribute('aria-label', 'Hành trình tiến hóa');
    const evoHead = el('div', 'evo-strip-head');
    evoHead.appendChild(el('span', 'evo-strip-title', 'HÀNH TRÌNH TIẾN HÓA ANIME · 30 CẤP'));
    evoHead.appendChild(el('span', 'evo-strip-sub', `${firstEvo.name} → ${lastEvo.name}`));
    evoStrip.appendChild(evoHead);
    const evoList = el('ol', 'evo-list');
    EVOLUTIONS.forEach((evo, i) => {
      const li = el('li', 'evo-item');
      const rarity = i >= 26 ? 'mythic' : i >= 20 ? 'legend' : i >= 12 ? 'epic' : i >= 5 ? 'rare' : 'common';
      li.classList.add(`rarity-${rarity}`);
      li.style.setProperty('--tier', evo.primary);
      li.style.setProperty('--tier-trail', evo.trail);
      li.style.setProperty('--step-i', String(i));
      li.title = `${evolutionLabel(evo.index)} · ${evo.name} — ${evo.title} (×${evo.scale.toFixed(2)})`;
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      li.setAttribute('aria-label', `Xem trước ${evolutionLabel(evo.index)} ${evo.name}`);
      if (i === 0) {
        li.classList.add('is-current');
        li.classList.add('is-selected');
      }
      const frame = el('span', 'evo-frame');
      const cv = el('canvas', 'evo-canvas');
      cv.setAttribute('aria-hidden', 'true');
      frame.appendChild(cv);
      this.evoCanvases.push(cv);
      li.appendChild(frame);
      li.appendChild(el('span', 'evo-num', String(i + 1)));
      if (i === 0) li.appendChild(el('span', 'evo-badge', 'BẠN'));
      const selectTier = (): void => this.selectPreviewTier(i);
      li.addEventListener('click', selectTier);
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectTier();
        }
      });
      this.evoItems.push(li);
      evoList.appendChild(li);
    });
    evoStrip.appendChild(evoList);
    const evoFoot = el('div', 'evo-strip-foot');
    evoFoot.appendChild(el('span', 'evo-foot-name', firstEvo.name));
    evoFoot.appendChild(el('span', 'evo-foot-arrow', 'bấm vào từng cấp để xem ngoại hình lớn dần & tiến hóa trên sân'));
    evoFoot.appendChild(el('span', 'evo-foot-name end', lastEvo.name));
    evoStrip.appendChild(evoFoot);
    wrap.appendChild(evoStrip);

    this.root.appendChild(wrap);
    host.appendChild(this.root);

    // Bind profile inputs
    this.nameInput.addEventListener('input', () => {
      this.profile.name = this.nameInput.value.slice(0, 16);
      this.syncProfileUi();
      // Emit only the sanitized copy; raw input stays in the field until blur.
      this.cb.onProfileChange({ ...this.profile, name: this.effectiveName() });
    });
    this.nameInput.addEventListener('blur', () => {
      const clean = this.effectiveName();
      this.nameInput.value = clean;
      this.profile.name = clean;
      this.syncProfileUi();
      this.cb.onProfileChange({ ...this.profile });
    });

    if (this.inviteCode) {
      this.codeInput.value = this.inviteCode;
      this.inviteText.textContent = `Bạn được mời vào phòng ${this.inviteCode}`;
      show(this.inviteBanner, true);
    }

    this.drawArt();
    this.setMuted(init.muted);
    this.setVisualStyle(init.visualStyle);
    this.setBest(init.best);
    this.syncProfileUi();
    this.refreshServerUi();
    this.refreshJoinEnabled();
  }

  /** Vẽ lại toàn bộ tranh anime (preview hồ sơ + 30 cấp tiến hóa) theo bảng màu hiện tại. */
  private drawArt(): void {
    for (let i = 0; i < this.evoCanvases.length; i++) {
      drawChibiIcon(this.evoCanvases[i]!, i, EVO_ICON_CSS, { facing: 0.24, tierScaleProgress: true });
    }
    this.drawPreview();
  }

  private selectPreviewTier(tier: number): void {
    this.previewTier = Math.max(0, Math.min(EVOLUTIONS.length - 1, tier));
    for (let i = 0; i < this.evoItems.length; i++) {
      this.evoItems[i]!.classList.toggle('is-selected', i === this.previewTier);
    }
    const evo = EVOLUTIONS[this.previewTier]!;
    setText(this.previewSubEl, `Cấp ${this.previewTier + 1} · ${evo.name} · ×${evo.scale.toFixed(2)}`);
    setText(this.previewDimEl, evo.title);
    this.backdrop.setFeaturedTier(this.previewTier);
    this.drawPreview();
  }

  private drawPreview(): void {
    const evo = EVOLUTIONS[this.previewTier]!;
    drawChibiIcon(this.previewCanvas, this.previewTier, PREVIEW_CSS, {
      accent: this.previewTier === 0 ? this.profile.color : evo.primary,
      aura: this.previewTier === 0 ? this.profile.aura : evo.trail,
      portrait: true,
      facing: 0.26,
      tint: this.previewTier === 0,
    });
  }

  /** Đồng bộ trạng thái nút chọn bảng màu. */
  setVisualStyle(style: VisualStyle): void {
    for (const [value, b] of this.styleBtns) {
      const on = value === style;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    this.backdrop.refreshTheme();
    this.drawArt();
  }

  private effectiveName(): string {
    const trimmed = this.profile.name.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 16) : DEFAULT_PROFILE.name;
  }

  private setColor(hex: string): void {
    this.profile.color = hex;
    this.syncProfileUi();
  }

  private syncProfileUi(): void {
    this.orb.style.setProperty('--c', this.profile.color);
    this.orb.style.setProperty('--a', this.profile.aura);
    this.orbName.textContent = this.effectiveName();
    for (const [hex, b] of this.colorBtns) {
      const on = hex === this.profile.color;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    }
    for (const [hex, b] of this.auraBtns) {
      const on = hex === this.profile.aura;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const cName = COLOR_PRESETS.find((p) => p.hex === this.profile.color)?.label ?? 'Tùy chỉnh';
    const aName = AURA_PRESETS.find((p) => p.hex === this.profile.aura)?.label ?? 'Tùy chỉnh';
    setText(this.colorLabel, cName);
    setText(this.auraLabel, aName);
    this.backdrop.setAccent(this.profile.color, this.profile.aura);
    this.drawPreview();
  }

  private refreshServerUi(): void {
    const isServer = this.serverUrl.length > 0;
    setText(this.createSub, isServer ? 'Máy chủ Socket.io · nhận mã & link mời' : 'P2P · nhận mã 5 ký tự & link mời');
    this.serverDetails.classList.toggle('active', isServer);
  }

  private refreshJoinEnabled(): void {
    const code = sanitizeRoomCode(this.codeInput.value);
    const ok = isValidRoomCode(code);
    this.joinBtn.disabled = this.busy || !ok;
    this.inviteGoBtn.disabled = this.busy;
  }

  // ── Public API ──────────────────────────────────────────────────────────────
  setMuted(muted: boolean): void {
    this.muted = muted;
    this.muteBtn.classList.toggle('is-muted', muted);
    this.muteBtn.setAttribute('aria-pressed', String(muted));
    this.muteBtn.setAttribute('aria-label', muted ? 'Bật âm thanh' : 'Tắt âm thanh');
    setText(this.muteLabel, muted ? 'Âm thanh: Tắt' : 'Âm thanh: Bật');
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setBest(best: BestScore | null): void {
    if (!best) {
      show(this.bestEl, false);
      return;
    }
    const score = Math.round(best.score).toLocaleString('vi-VN');
    setText(
      this.bestText,
      `${score} điểm · ${best.kills} kill · Cấp ${best.tier + 1} · Hạng #${best.rank}${best.mode === 'survival' ? ' · Sinh tồn' : ' · Tử chiến'}`,
    );
    show(this.bestEl, true);
  }

  setProfile(profile: PlayerProfile): void {
    this.profile.name = profile.name;
    this.profile.color = profile.color;
    this.profile.aura = profile.aura;
    this.nameInput.value = profile.name;
    this.syncProfileUi();
  }

  setStatus(text: string, kind: StatusKind = 'info'): void {
    if (this.statusHideTimer !== null) {
      window.clearTimeout(this.statusHideTimer);
      this.statusHideTimer = null;
    }
    this.statusEl.className = `menu-status kind-${kind}`;
    this.statusEl.textContent = text;
    this.statusEl.classList.toggle('has-text', text.length > 0);
    if (kind !== 'error' && text.length > 0) {
      this.statusHideTimer = window.setTimeout(() => {
        this.statusHideTimer = null;
        if (!this.busy) {
          this.statusEl.textContent = '';
          this.statusEl.classList.remove('has-text');
        }
      }, 4200);
    }
  }

  /** Disable all game-start controls while a network request is running. */
  setBusy(text: string | null): void {
    this.busy = text !== null;
    this.root.classList.toggle('is-busy', this.busy);
    this.soloBtn.disabled = this.busy;
    this.createBtn.disabled = this.busy;
    this.nameInput.disabled = this.busy;
    this.codeInput.disabled = this.busy;
    this.refreshJoinEnabled();
    if (this.busy && text) {
      if (this.statusHideTimer !== null) {
        window.clearTimeout(this.statusHideTimer);
        this.statusHideTimer = null;
      }
      this.statusEl.className = 'menu-status kind-info is-loading';
      this.statusEl.textContent = text;
      this.statusEl.classList.add('has-text');
    } else if (!this.busy) {
      if (this.statusEl.classList.contains('is-loading')) {
        this.statusEl.className = 'menu-status';
        this.statusEl.textContent = '';
        this.statusEl.classList.remove('has-text');
      }
    }
  }

  private async doCreate(): Promise<void> {
    if (this.busy) return;
    this.setStatus('', 'info');
    this.setBusy(this.serverUrl ? 'Đang tạo phòng trên máy chủ...' : 'Đang tạo phòng P2P...');
    try {
      await this.cb.onCreate({ ...this.profile }, this.serverUrl);
    } catch (e) {
      this.setBusy(null);
      this.setStatus(e instanceof Error ? e.message : 'Không thể tạo phòng.', 'error');
    }
  }

  private async doJoin(): Promise<void> {
    if (this.busy) return;
    const code = sanitizeRoomCode(this.codeInput.value);
    this.codeInput.value = code;
    if (!isValidRoomCode(code)) {
      this.setStatus('Mã phòng phải gồm đúng 5 ký tự hợp lệ (A–Z trừ I, O; 2–9).', 'error');
      this.codeInput.focus();
      return;
    }
    this.setStatus('', 'info');
    this.setBusy(this.serverUrl ? `Đang vào phòng ${code}...` : `Đang kết nối tới phòng ${code}...`);
    try {
      await this.cb.onJoin({ ...this.profile }, code, this.serverUrl);
    } catch (e) {
      this.setBusy(null);
      this.setStatus(e instanceof Error ? e.message : 'Không thể vào phòng.', 'error');
    }
  }

  show(): void {
    show(this.root, true);
    this.root.classList.remove('leaving');
    this.drawArt();
    this.backdrop.start();
  }

  hide(): void {
    show(this.root, false);
    this.backdrop.stop();
    if (document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  get isShown(): boolean {
    return !this.root.classList.contains('hidden');
  }
}

function evolutionLabel(index: number): string {
  return `Cấp ${index + 1}`;
}

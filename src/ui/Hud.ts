import {
  ENDLESS, EXP_CONFIG, KILL_TARGET, COMBO_WINDOW, RESPAWN_EARLY, RESPAWN_XP_PENALTY, MAX_TIER,
  tierFromXp, getTierBalance,
} from '../shared/balance';
import { formatTime, MODE_LABELS } from '../shared/constants';
import { getEvolution } from '../shared/evolution';
import { BUFF_ITEM, BUFF_KINDS, ITEMS } from '../shared/items';
import type { BuffKind, LobbyState, MatchStage, PlayerSnapshot, Snapshot } from '../shared/types';
import { drawChibiIcon } from '../render/chibiIcon';
import { button, el, setText, setWidth, show, svgIcon, toggleFullscreen } from './dom';

export interface HudCallbacks {
  onPause: () => void;
  onToggleMute: () => void;
  onRespawn: () => void;
  /** Yêu cầu toàn màn hình + khoá xoay ngang (tuỳ chọn, fallback toggleFullscreen). */
  onFullscreen?: () => void;
  /** Xoay ngang thủ công trên mobile (toàn màn hình + orientation lock). */
  onRotate?: () => void;
}

const ICON_SPEAKER = ['M5 12 H10 L16 7 V25 L10 20 H5 Z'];
const ICON_WAVE = ['M20 11 C 22.5 13.5, 22.5 18.5, 20 21', 'M23.5 8 C 28 13, 28 19, 23.5 24'];
const ICON_MUTE = ['M19 12 L27 20', 'M27 12 L19 20'];
const ICON_MENU = ['M7 9 H25', 'M7 16 H25', 'M7 23 H25'];
const ICON_FULLSCREEN = ['M5 12 V5 H12', 'M20 5 H27 V12', 'M27 20 V27 H20', 'M12 27 H5 V20'];
const ICON_ROTATE = ['M25 13 A10 10 0 1 0 26 19', 'M25 6 V13 H18'];

interface LbRow {
  id: string;
  name: string;
  color: string;
  aura: string;
  tier: number;
  kills: number;
  xp: number;
  local: boolean;
  isBot: boolean;
}

/**
 * In-game HUD (DOM overlay): HP/XP bars, tier label, buffs, timer, kills, combo,
 * leaderboard, boss banner, respawn overlay, mute/pause buttons, FPS/latency.
 * Only writes to the DOM when a displayed value actually changes.
 */
export class Hud {
  readonly root: HTMLDivElement;
  private readonly cb: HudCallbacks;

  // Left panel
  private readonly leftPanel: HTMLElement;
  private readonly portrait: HTMLDivElement;
  private readonly portraitCanvas: HTMLCanvasElement;
  private portraitTierDrawn = -1;
  private readonly portraitTier: HTMLSpanElement;
  private readonly nameEl: HTMLDivElement;
  private readonly tierEl: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly hpValue: HTMLSpanElement;
  private readonly expBar: HTMLDivElement;
  private readonly expFill: HTMLDivElement;
  private readonly expValue: HTMLSpanElement;
  private readonly xpFill: HTMLDivElement;
  private readonly xpValue: HTMLSpanElement;
  private readonly buffsEl: HTMLDivElement;
  private readonly buffChips = new Map<BuffKind, { root: HTMLSpanElement; time: HTMLSpanElement }>();

  // Center
  private readonly centerEl: HTMLElement;
  private readonly stagePill: HTMLDivElement;
  private readonly timerEl: HTMLDivElement;
  private readonly killsEl: HTMLSpanElement;
  private readonly killWrap: HTMLDivElement;
  private readonly goalEl: HTMLDivElement;
  private readonly comboWrap: HTMLDivElement;
  private readonly comboX: HTMLSpanElement;
  private readonly comboBar: HTMLElement;
  private readonly slashComboEl: HTMLDivElement;

  // Top-right util + leaderboard
  private readonly utilEl: HTMLDivElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly rotateBtn: HTMLButtonElement;
  private readonly lbEl: HTMLElement;
  private readonly lbHead: HTMLButtonElement;
  private readonly lbList: HTMLOListElement;
  private readonly lbCount: HTMLSpanElement;

  // Banner, latency, death
  private readonly bannerEl: HTMLDivElement;
  private readonly bannerMain: HTMLDivElement;
  private readonly bannerSub: HTMLDivElement;
  private readonly latencyEl: HTMLDivElement;
  private readonly deathEl: HTMLDivElement;
  private readonly deathKicker: HTMLDivElement;
  private readonly deathTitle: HTMLDivElement;
  private readonly deathKiller: HTMLDivElement;
  private readonly deathCount: HTMLDivElement;
  private readonly deathNote: HTMLDivElement;
  private readonly respawnBtn: HTMLButtonElement;

  // State
  private visible = false;
  private localId = '';
  private expanded = false;
  private lbSig = '';
  private lbLastAt = 0;
  private lastSnap: Snapshot | null = null;
  private lastCombo = 0;
  private comboChangedAt = 0;
  private prevStage: MatchStage | null = null;
  private bannerHideAt = 0;
  private lastKiller: string | null = null;
  private deathShown = false;
  private respawnReady = false;
  private lastCountNumber = -1;

  private fps = 0;
  private rtt: number | null = null;
  private lastLatencyPaint = 0;
  private lastInfoPaint = '';

  // Cached text
  private tName = '';
  private tTier = '';
  private tHp = '';
  private tExp = '';
  private tXp = '';
  private lastComboPaint = 0;
  private lastExpPercent = -1;
  private lastSprinting = false;
  private expFlashTimer: number | null = null;
  private tStage = '';
  private tTimer = '';
  private tKills = '';
  private tGoal = '';
  private tSlashCombo = '';
  private tDeathCount = '';

  constructor(host: HTMLElement, cb: HudCallbacks) {
    this.cb = cb;
    this.root = el('div', 'hud hidden');
    this.root.id = 'hud';

    // ── Left panel ────────────────────────────────────────────────────────────
    this.leftPanel = el('section', 'hud-panel hud-left');
    const idRow = el('div', 'hud-id');
    this.portrait = el('div', 'hud-portrait');
    this.portraitCanvas = el('canvas', 'hud-portrait-canvas');
    this.portraitCanvas.setAttribute('aria-hidden', 'true');
    this.portrait.appendChild(this.portraitCanvas);
    this.portraitTier = el('span', 'hud-portrait-tier', '1');
    this.portrait.appendChild(this.portraitTier);
    const idText = el('div', 'hud-idtext');
    this.nameEl = el('div', 'hud-name', '—');
    this.tierEl = el('div', 'hud-tier', 'Cấp 1 · Imp');
    idText.appendChild(this.nameEl);
    idText.appendChild(this.tierEl);
    idRow.appendChild(this.portrait);
    idRow.appendChild(idText);
    this.leftPanel.appendChild(idRow);

    const hpRow = el('div', 'hud-bar hp-bar');
    hpRow.appendChild(el('span', 'hud-bar-tag', 'HP'));
    const hpTrack = el('div', 'hud-bar-track');
    this.hpFill = el('div', 'hud-bar-fill hp-fill');
    hpTrack.appendChild(this.hpFill);
    hpRow.appendChild(hpTrack);
    this.hpValue = el('span', 'hud-bar-num', '100/100');
    hpRow.appendChild(this.hpValue);
    this.leftPanel.appendChild(hpRow);

    // Thanh EXP tiêu hao (vàng cam) nằm ngay dưới HP: dùng cho Lướt / Tăng tốc.
    this.expBar = el('div', 'hud-bar exp-bar');
    const expTrack = el('div', 'hud-bar-track');
    this.expFill = el('div', 'hud-bar-fill exp-fill');
    expTrack.appendChild(this.expFill);
    this.expBar.appendChild(expTrack);
    this.expValue = el('span', 'hud-bar-num exp-num', 'EXP: 40/100');
    this.expBar.appendChild(this.expValue);
    this.leftPanel.appendChild(this.expBar);

    const xpRow = el('div', 'hud-bar xp-bar');
    xpRow.appendChild(el('span', 'hud-bar-tag', 'XP'));
    const xpTrack = el('div', 'hud-bar-track');
    this.xpFill = el('div', 'hud-bar-fill xp-fill');
    xpTrack.appendChild(this.xpFill);
    xpRow.appendChild(xpTrack);
    this.xpValue = el('span', 'hud-bar-num', '0/60');
    xpRow.appendChild(this.xpValue);
    this.leftPanel.appendChild(xpRow);

    this.buffsEl = el('div', 'hud-buffs');
    for (const kind of BUFF_KINDS) {
      const item = ITEMS[BUFF_ITEM[kind]];
      const chip = el('span', 'buff-chip');
      chip.style.setProperty('--buff-color', item.color);
      chip.style.borderColor = item.color;
      const icon = el('span', 'buff-icon', item.short.slice(0, 1));
      icon.style.background = item.color;
      const label = el('span', 'buff-label', item.short);
      const time = el('span', 'buff-time', '');
      chip.appendChild(icon);
      chip.appendChild(label);
      chip.appendChild(time);
      show(chip, false);
      this.buffsEl.appendChild(chip);
      this.buffChips.set(kind, { root: chip, time });
    }
    this.leftPanel.appendChild(this.buffsEl);

    // ── Center block ──────────────────────────────────────────────────────────
    this.centerEl = el('section', 'hud-center');
    this.stagePill = el('div', 'hud-stage-pill', 'SẴN SÀNG');
    this.timerEl = el('div', 'hud-timer', '00:00');
    const scoreRow = el('div', 'hud-score-row');
    this.killWrap = el('div', 'hud-kill');
    this.killWrap.appendChild(el('span', 'hud-mini-label', 'KILL'));
    this.killsEl = el('span', 'hud-kill-num', '0');
    this.killWrap.appendChild(this.killsEl);
    this.comboWrap = el('div', 'hud-combo hidden');
    this.comboX = el('span', 'hud-combo-x', 'x2');
    this.comboWrap.appendChild(this.comboX);
    this.comboWrap.appendChild(el('span', 'hud-mini-label', 'COMBO'));
    const comboBarWrap = el('span', 'hud-combo-bar');
    this.comboBar = el('i');
    comboBarWrap.appendChild(this.comboBar);
    this.comboWrap.appendChild(comboBarWrap);
    scoreRow.appendChild(this.killWrap);
    scoreRow.appendChild(this.comboWrap);
    this.goalEl = el('div', 'hud-goal', `Mục tiêu: ${KILL_TARGET} kill`);
    this.centerEl.appendChild(this.stagePill);
    this.centerEl.appendChild(this.timerEl);
    this.centerEl.appendChild(scoreRow);
    this.centerEl.appendChild(this.goalEl);
    this.slashComboEl = el('div', 'hud-slash-combo hidden', 'COMBO x2');
    this.centerEl.appendChild(this.slashComboEl);

    // ── Utility buttons + leaderboard ─────────────────────────────────────────
    this.utilEl = el('div', 'hud-util');
    this.muteBtn = button('hud-util-btn', '', () => {
      this.cb.onToggleMute();
    }, { ariaLabel: 'Bật/tắt âm thanh' });
    this.muteBtn.appendChild(svgIcon([...ICON_SPEAKER, ...ICON_WAVE], '0 0 32 32', 2.4));
    const muteCross = svgIcon([...ICON_SPEAKER, ...ICON_MUTE], '0 0 32 32', 2.4);
    muteCross.classList.add('icon-muted');
    this.muteBtn.appendChild(muteCross);
    this.menuBtn = button('hud-util-btn', '', () => {
      this.cb.onPause();
    }, { ariaLabel: 'Tạm dừng / menu trận đấu' });
    this.menuBtn.appendChild(svgIcon(ICON_MENU, '0 0 32 32', 2.8));
    const fullscreenBtn = button('hud-util-btn', '', () => {
      if (this.cb.onFullscreen) this.cb.onFullscreen();
      else toggleFullscreen();
    }, { ariaLabel: 'Bật/tắt toàn màn hình' });
    fullscreenBtn.appendChild(svgIcon(ICON_FULLSCREEN, '0 0 32 32', 2.6));
    // Nút ↻ xoay ngang (chỉ hiện trên thiết bị cảm ứng) — đặt TRƯỚC menuBtn để menu luôn cuối cùng.
    this.rotateBtn = button('hud-util-btn rotate-btn', '', () => {
      if (this.cb.onRotate) this.cb.onRotate();
    }, { ariaLabel: 'Xoay ngang màn hình', title: '↻ Xoay ngang' });
    this.rotateBtn.appendChild(svgIcon(ICON_ROTATE, '0 0 32 32', 2.4));
    this.rotateBtn.appendChild(el('span', 'rotate-label', '↻'));
    this.utilEl.appendChild(this.muteBtn);
    this.utilEl.appendChild(fullscreenBtn);
    this.utilEl.appendChild(this.rotateBtn);
    this.utilEl.appendChild(this.menuBtn);

    this.lbEl = el('section', 'hud-panel leaderboard');
    this.lbHead = el('button', 'lb-head') as HTMLButtonElement;
    this.lbHead.type = 'button';
    this.lbHead.setAttribute('aria-label', 'Bảng xếp hạng — nhấn để mở rộng hoặc thu gọn');
    this.lbHead.setAttribute('aria-expanded', 'false');
    this.lbHead.appendChild(el('span', 'lb-title', 'XẾP HẠNG'));
    this.lbCount = el('span', 'lb-count', '');
    this.lbHead.appendChild(this.lbCount);
    this.lbHead.addEventListener('click', () => {
      this.expanded = !this.expanded;
      this.lbHead.setAttribute('aria-expanded', String(this.expanded));
      this.lbEl.classList.toggle('expanded', this.expanded);
      this.lbSig = '';
      if (this.lastSnap) this.syncLeaderboard(this.lastSnap, performance.now());
    });
    this.lbList = el('ol', 'lb-list');
    this.lbEl.appendChild(this.lbHead);
    this.lbEl.appendChild(this.lbList);

    // ── Banner, latency, death overlay ────────────────────────────────────────
    this.bannerEl = el('div', 'hud-banner hidden');
    this.bannerMain = el('div', 'hud-banner-main');
    this.bannerSub = el('div', 'hud-banner-sub');
    this.bannerEl.appendChild(this.bannerMain);
    this.bannerEl.appendChild(this.bannerSub);

    this.latencyEl = el('div', 'hud-latency');

    this.deathEl = el('div', 'death-overlay hidden');
    const deathCard = el('div', 'death-card');
    this.deathKicker = el('div', 'death-kicker', 'HỒN PHIÊU BẤT DIỆT');
    this.deathTitle = el('div', 'death-title', 'BẠN ĐÃ BỊ HẠ GỤC');
    this.deathKiller = el('div', 'death-killer');
    this.deathCount = el('div', 'death-count', 'Hồi sinh sau 3.0s');
    this.deathNote = el('div', 'death-note', `Mất ${Math.round(RESPAWN_XP_PENALTY * 100)}% XP tích lũy khi hồi sinh`);
    this.respawnBtn = button('btn btn-primary death-respawn', 'Hồi sinh ngay', () => {
      if (this.respawnReady) this.cb.onRespawn();
    }, { ariaLabel: 'Hồi sinh ngay' });
    deathCard.appendChild(this.deathKicker);
    deathCard.appendChild(this.deathTitle);
    deathCard.appendChild(this.deathKiller);
    deathCard.appendChild(this.deathCount);
    deathCard.appendChild(this.deathNote);
    deathCard.appendChild(this.respawnBtn);
    this.deathEl.appendChild(deathCard);

    this.root.appendChild(this.leftPanel);
    this.root.appendChild(this.centerEl);
    this.root.appendChild(this.utilEl);
    this.root.appendChild(this.lbEl);
    this.root.appendChild(this.bannerEl);
    this.root.appendChild(this.latencyEl);
    this.root.appendChild(this.deathEl);
    host.appendChild(this.root);
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────────
  show(): void {
    if (this.visible) return;
    this.visible = true;
    show(this.root, true);
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    show(this.root, false);
  }

  reset(): void {
    this.localId = '';
    this.expanded = false;
    this.lbSig = '';
    this.lbLastAt = 0;
    this.lastSnap = null;
    this.lastCombo = 0;
    this.comboChangedAt = 0;
    this.prevStage = null;
    this.bannerHideAt = 0;
    this.lastKiller = null;
    this.deathShown = false;
    this.respawnReady = false;
    this.lastCountNumber = -1;
    this.tName = '';
    this.tTier = '';
    this.tHp = '';
    this.tExp = '';
    this.tXp = '';
    this.tStage = '';
    this.tTimer = '';
    this.tKills = '';
    this.tGoal = '';
    this.tSlashCombo = '';
    this.tDeathCount = '';
    this.lastComboPaint = 0;
    this.lastExpPercent = -1;
    this.lastSprinting = false;
    if (this.expFlashTimer !== null) {
      window.clearTimeout(this.expFlashTimer);
      this.expFlashTimer = null;
    }
    this.expBar.classList.remove('flash-spend', 'flash-deny', 'flash-levelup', 'sprinting', 'no-exp');
    this.lastInfoPaint = '';
    this.latencyEl.textContent = '';
    show(this.bannerEl, false);
    show(this.deathEl, false);
    show(this.comboWrap, false);
    show(this.slashComboEl, false);
    this.lbList.replaceChildren();
    this.lbEl.classList.remove('expanded');
    this.lbHead.setAttribute('aria-expanded', 'false');
    this.rtt = null;
    this.lastKiller = null;
  }

  notifyDeath(killerName: string | null): void {
    this.lastKiller = killerName;
  }

  setMuted(muted: boolean): void {
    this.muteBtn.classList.toggle('muted', muted);
    this.muteBtn.setAttribute('aria-label', muted ? 'Bật âm thanh' : 'Tắt âm thanh');
    this.muteBtn.setAttribute('aria-pressed', String(muted));
  }

  setLatency(rttMs: number | null): void {
    this.rtt = rttMs;
  }

  setFps(fps: number): void {
    this.fps = fps;
  }

  /** Nhấp nháy thanh EXP 150ms (đỏ khi tiêu/từ chối, vàng khi lên cấp EXP). */
  flashExp(kind: 'spend' | 'deny' | 'levelup'): void {
    const cls = kind === 'spend' ? 'flash-spend' : kind === 'deny' ? 'flash-deny' : 'flash-levelup';
    this.expBar.classList.remove('flash-spend', 'flash-deny', 'flash-levelup');
    void this.expBar.offsetWidth;
    this.expBar.classList.add(cls);
    if (this.expFlashTimer !== null) window.clearTimeout(this.expFlashTimer);
    this.expFlashTimer = window.setTimeout(() => {
      this.expBar.classList.remove(cls);
      this.expFlashTimer = null;
    }, 150);
  }

  /** Per-frame lightweight updates (combo timer, banner expiry, leaderboard throttle, info text). */
  tick(nowMs: number): void {
    if (!this.visible) return;
    // Combo timer bar — DOM paint tối đa ~10 Hz (tránh ghi DOM mỗi frame).
    if (this.lastCombo >= 2 && this.comboChangedAt > 0 && nowMs - this.lastComboPaint >= 100) {
      this.lastComboPaint = nowMs;
      const remain = Math.max(0, 1 - (nowMs - this.comboChangedAt) / (COMBO_WINDOW * 1000));
      this.comboBar.style.transform = `scaleX(${remain.toFixed(3)})`;
    }
    // Banner auto-hide.
    if (this.bannerHideAt > 0 && nowMs >= this.bannerHideAt) {
      this.bannerHideAt = 0;
      show(this.bannerEl, false);
    }
    // Leaderboard refresh at ~4 Hz.
    if (this.lastSnap && nowMs - this.lbLastAt >= 240) {
      this.lbLastAt = nowMs;
      this.syncLeaderboard(this.lastSnap, nowMs);
    }
    // FPS / RTT readout (2 Hz).
    if (nowMs - this.lastLatencyPaint >= 500) {
      this.lastLatencyPaint = nowMs;
      const fpsTxt = this.fps > 0 ? `${Math.round(this.fps)} FPS` : '';
      const rttTxt = this.rtt !== null ? `${Math.round(this.rtt)} ms` : '';
      const info = [fpsTxt, rttTxt].filter(Boolean).join(' · ');
      if (info !== this.lastInfoPaint) {
        this.lastInfoPaint = info;
        this.latencyEl.textContent = info;
      }
    }
  }

  // ── Snapshot-driven updates ─────────────────────────────────────────────────
  update(snap: Snapshot, localId: string, nowMs: number): void {
    this.localId = localId;
    this.lastSnap = snap;

    const local = snap.players.find((p) => p.id === localId) ?? null;

    // Stage transitions → banner.
    if (snap.stage !== this.prevStage) {
      const prev = this.prevStage;
      this.prevStage = snap.stage;
      if (snap.stage === 'countdown') {
        this.bannerHideAt = 0;
      } else if (snap.stage === 'playing') {
        if (prev === 'countdown') {
          this.setBanner('BẮT ĐẦU!', 'Săn XP · Tiến hóa · Thống trị đấu trường', 'go', nowMs + 1100);
        } else {
          show(this.bannerEl, false);
        }
      } else if (snap.stage === 'sudden-death') {
        this.setBanner('SUDDEN DEATH!', 'Vòng an toàn đang thu hẹp · XP ×2', 'danger', nowMs + 2600);
      } else if (snap.stage === 'ended') {
        show(this.bannerEl, false);
      }
    }
    if (snap.stage === 'countdown') {
      const n = Math.max(1, Math.ceil(snap.countdown));
      if (n !== this.lastCountNumber) {
        this.lastCountNumber = n;
        this.setBanner(String(n), 'Chuẩn bị chiến đấu', 'count', 0);
      }
    }

    // Stage pill + timer.
    let stageText = '';
    let stageClass = 'hud-stage-pill';
    let timerText = '';
    if (snap.stage === 'countdown') {
      stageText = 'CHUẨN BỊ';
      timerText = formatTime(snap.duration);
    } else if (snap.stage === 'playing') {
      stageText = MODE_LABELS[snap.mode].label.toUpperCase();
      timerText = formatTime(snap.timeLeft);
    } else if (snap.stage === 'sudden-death') {
      stageText = 'SUDDEN DEATH';
      stageClass += ' danger';
      timerText = formatTime(snap.suddenLeft);
    } else {
      stageText = 'KẾT THÚC';
      stageClass += ' ended';
      timerText = formatTime(0);
    }
    if (stageText !== this.tStage) {
      this.tStage = stageText;
      this.stagePill.textContent = stageText;
    }
    if (this.stagePill.className !== stageClass) this.stagePill.className = stageClass;
    if (timerText !== this.tTimer) {
      this.tTimer = timerText;
      this.timerEl.textContent = timerText;
    }
    const timerDanger = snap.stage === 'sudden-death'
      || (snap.mode === 'endless' && snap.stage === 'playing' && snap.timeLeft <= ENDLESS.dangerSec);
    this.timerEl.classList.toggle('danger', timerDanger);

    // Left panel from local player.
    if (local) {
      const evo = getEvolution(local.tier);
      const bal = getTierBalance(local.tier);
      if (local.name !== this.tName) {
        this.tName = local.name;
        this.nameEl.textContent = local.name;
      }
      const tierText = `Cấp ${local.tier + 1} · ${evo.name} — ${evo.title}`;
      if (tierText !== this.tTier) {
        this.tTier = tierText;
        this.tierEl.textContent = tierText;
        this.portraitTier.textContent = String(local.tier + 1);
        this.leftPanel.style.setProperty('--tier-color', local.color);
        this.leftPanel.style.setProperty('--aura-color', local.aura);
        this.portrait.style.setProperty('--tier-color', local.color);
        this.portraitTier.style.color = local.color;
      }
      if (local.tier !== this.portraitTierDrawn) {
        this.portraitTierDrawn = local.tier;
        drawChibiIcon(this.portraitCanvas, local.tier, 44, { accent: local.color, facing: 0.3, portrait: true });
      }
      this.leftPanel.classList.toggle('max-tier', local.tier >= MAX_TIER);

      const hpPct = bal.maxHp > 0 ? local.hp / Math.max(1, local.maxHp) : 0;
      setWidth(this.hpFill, hpPct);
      this.hpFill.classList.toggle('low', hpPct <= 0.28);
      this.hpFill.classList.toggle('mid', hpPct > 0.28 && hpPct <= 0.55);
      const hpText = `${Math.max(0, Math.ceil(local.hp))}/${Math.ceil(local.maxHp)}`;
      if (hpText !== this.tHp) {
        this.tHp = hpText;
        this.hpValue.textContent = hpText;
      }

      const exp = Math.max(0, Math.floor(local.exp ?? 0));
      const maxExp = Math.max(1, Math.floor(local.maxExp ?? 100));
      const expPct = Math.min(1, exp / maxExp);
      const expPctRounded = Math.round(expPct * 1000) / 10;
      if (expPctRounded !== this.lastExpPercent) {
        this.lastExpPercent = expPctRounded;
        setWidth(this.expFill, expPct);
      }
      const expText = `EXP: ${exp}/${maxExp}`;
      if (expText !== this.tExp) {
        this.tExp = expText;
        this.expValue.textContent = expText;
      }
      const sprinting = local.sprinting === true;
      if (sprinting !== this.lastSprinting) {
        this.lastSprinting = sprinting;
        this.expBar.classList.toggle('sprinting', sprinting);
      }
      this.expBar.classList.toggle('no-exp', exp < EXP_CONFIG.minExpToBoost);

      const xpInfo = tierFromXp(local.xp);
      setWidth(this.xpFill, xpInfo.progress);
      const xpText = xpInfo.need > 0 ? `${Math.floor(xpInfo.into)}/${xpInfo.need}` : 'MAX';
      if (xpText !== this.tXp) {
        this.tXp = xpText;
        this.xpValue.textContent = xpText;
      }

      // Buffs: one chip per active timed buff with live countdown.
      let anyBuff = false;
      const buffs = local.buffs ?? {};
      for (const kind of BUFF_KINDS) {
        const entry = this.buffChips.get(kind);
        if (!entry) continue;
        const left = buffs[kind] ?? 0;
        const active = left > 0.02;
        show(entry.root, active);
        if (active) {
          anyBuff = true;
          setText(entry.time, `${left.toFixed(1)}s`);
        }
      }
      show(this.buffsEl, anyBuff);

      // Kills / goal.
      const killText = String(local.kills);
      if (killText !== this.tKills) {
        this.tKills = killText;
        this.killsEl.textContent = killText;
      }
      const goal = snap.mode === 'endless'
        ? (snap.stage === 'ended' ? 'Hết giờ · Đang tổng kết' : 'Hồi sinh vô hạn · Giữ cấp & XP')
        : snap.mode === 'survival'
          ? `Mạng: ${Math.max(0, local.lives)} · Sinh tồn`
          : `Mục tiêu: ${KILL_TARGET} kill`;
      if (goal !== this.tGoal) {
        this.tGoal = goal;
        this.goalEl.textContent = goal;
      }

      // Combo.
      if (local.combo > this.lastCombo) this.comboChangedAt = nowMs;
      this.lastCombo = local.combo;
      const showCombo = local.combo >= 2 && snap.stage !== 'ended';
      show(this.comboWrap, showCombo);
      if (showCombo) {
        setText(this.comboX, `x${local.combo}`);
        this.comboWrap.classList.toggle('hot', local.combo >= 4);
      }

      // Combo chém 3 nhát (x2 / x3).
      const sc = local.slashCombo ?? 0;
      const showSlash = sc >= 2 && snap.stage !== 'ended';
      show(this.slashComboEl, showSlash);
      if (showSlash) {
        const txt = sc >= 3 ? 'COMBO x3 · +30% TẦM' : 'COMBO x2';
        if (txt !== this.tSlashCombo) {
          this.tSlashCombo = txt;
          this.slashComboEl.textContent = txt;
        }
        this.slashComboEl.classList.toggle('max', sc >= 3);
      }

      // Death / respawn overlay.
      this.updateDeathOverlay(snap, local, nowMs);
    } else {
      show(this.deathEl, false);
    }
    this.updateMuteVisual();
  }

  private updateDeathOverlay(snap: Snapshot, local: PlayerSnapshot, _nowMs: number): void {
    const dead = !local.alive && snap.stage !== 'ended';
    if (!dead) {
      if (this.deathShown) {
        this.deathShown = false;
        this.lastKiller = null;
        this.respawnReady = false;
        show(this.deathEl, false);
      }
      return;
    }
    this.deathShown = true;
    show(this.deathEl, true);
    const endless = snap.mode === 'endless';
    this.deathEl.classList.toggle('eliminated', local.eliminated && !endless);
    if (local.eliminated && !endless) {
      this.deathKicker.textContent = 'HÀNH TRÌNH KẾT THÚC';
      this.deathTitle.textContent = 'BẠN ĐÃ BỊ LOẠI';
      this.deathKiller.textContent = this.lastKiller ? `Bị hạ bởi ${this.lastKiller}` : '';
      this.deathCount.textContent = 'Đang chờ trận đấu kết thúc...';
      this.deathNote.textContent = 'Bạn vẫn có thể theo dõi trận đấu tới khi có kết quả.';
      show(this.respawnBtn, false);
      return;
    }
    show(this.respawnBtn, true);
    this.deathKicker.textContent = endless ? 'TRỞ LẠI ĐẤU TRƯỜNG' : 'HỒN PHIÊU BẤT DIỆT';
    this.deathTitle.textContent = endless ? 'ĐÃ GỤC NGÃ' : 'BẠN ĐÃ BỊ HẠ GỤC';
    this.deathKiller.textContent = this.lastKiller ? `Bị hạ bởi ${this.lastKiller}` : '';
    show(this.deathKiller, this.lastKiller !== null);
    show(this.deathNote, true);
    this.deathNote.textContent = endless
      ? `Không mất XP hay cấp tiến hóa · Hồi sinh an toàn sau ${ENDLESS.respawnDelay.toFixed(1)}s · Bất tử ${ENDLESS.spawnInvuln.toFixed(1)}s`
      : `Mất ${Math.round(RESPAWN_XP_PENALTY * 100)}% XP tích lũy khi hồi sinh`;
    const countText = `Hồi sinh sau ${Math.max(0, local.respawnIn).toFixed(1)}s`;
    if (countText !== this.tDeathCount) {
      this.tDeathCount = countText;
      this.deathCount.textContent = countText;
    }
    const ready = local.deadFor >= (endless ? ENDLESS.respawnEarly : RESPAWN_EARLY) || local.respawnIn <= 0.01;
    if (ready !== this.respawnReady) {
      this.respawnReady = ready;
      this.respawnBtn.disabled = !ready;
      this.respawnBtn.classList.toggle('ready', ready);
      this.respawnBtn.textContent = ready ? 'Hồi sinh ngay' : 'Đang hồi sinh...';
      this.respawnBtn.setAttribute('aria-disabled', String(!ready));
    }
  }

  private updateMuteVisual(): void {
    // Class already set through setMuted; nothing snapshot-dependent.
  }

  // ── Banner ──────────────────────────────────────────────────────────────────
  /** Big centered evolution banner for the local player (name + title + tier). */
  showEvolution(tier: number, merged = 1): void {
    const evo = getEvolution(tier);
    const nowMs = performance.now();
    const jump = merged > 1 ? ` ×${merged}` : '';
    this.setBanner(evo.name, `TIẾN HÓA${jump} · ${evo.title} · CẤP ${tier + 1}`, 'evolve', nowMs + (merged > 1 ? 2400 : 1900));
  }

  private setBanner(main: string, sub: string, kind: 'count' | 'go' | 'danger' | 'evolve', hideAt: number): void {
    this.bannerMain.textContent = main;
    this.bannerSub.textContent = sub;
    this.bannerEl.className = `hud-banner kind-${kind}`;
    if (hideAt > 0) this.bannerHideAt = hideAt; else this.bannerHideAt = 0;
    show(this.bannerEl, true);
    // Retrigger pop animation.
    this.bannerEl.classList.remove('pop');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('pop');
  }

  // ── Leaderboard ─────────────────────────────────────────────────────────────
  private syncLeaderboard(snap: Snapshot, _nowMs: number): void {
    const sorted: LbRow[] = snap.players
      .map((p) => ({
        id: p.id, name: p.name, color: p.color, aura: p.aura, tier: p.tier,
        kills: p.kills, xp: p.xp, local: p.id === this.localId, isBot: p.bot,
      }))
      .sort((a, b) => b.kills - a.kills || b.xp - a.xp || a.name.localeCompare(b.name));
    const narrow = window.innerWidth < 720;
    const collapsedCount = narrow ? 3 : 5;
    const canExpand = sorted.length > collapsedCount;
    const visible = this.expanded ? sorted.length : Math.min(sorted.length, collapsedCount);

    this.lbEl.classList.toggle('collapsible', canExpand);
    this.lbHead.disabled = !canExpand;
    setText(this.lbCount, canExpand ? (this.expanded ? '▾' : '▸') : '');
    this.lbHead.setAttribute('aria-expanded', String(this.expanded));

    let sig = `${visible}|${this.expanded}|`;
    for (let i = 0; i < sorted.length; i++) {
      const r = sorted[i]!;
      sig += `${r.id}:${r.kills}:${r.tier}:${r.xp}:${r.name}|`;
    }
    if (sig === this.lbSig) return;
    this.lbSig = sig;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < visible; i++) {
      const r = sorted[i]!;
      const li = el('li', 'lb-row');
      if (r.local) li.classList.add('is-local');
      li.style.setProperty('--row-aura', r.aura);
      const rank = el('span', 'lb-rank', String(i + 1));
      if (i === 0) rank.classList.add('gold');
      else if (i === 1) rank.classList.add('silver');
      else if (i === 2) rank.classList.add('bronze');
      const dot = el('span', 'lb-dot');
      dot.style.background = r.color;
      dot.style.boxShadow = `0 0 8px ${r.color}`;
      const name = el('span', 'lb-name', r.name);
      if (r.isBot) name.classList.add('is-bot');
      const tier = el('span', 'lb-tier', `T${r.tier + 1}`);
      const kills = el('span', 'lb-kills', String(r.kills));
      li.appendChild(rank);
      li.appendChild(dot);
      li.appendChild(name);
      li.appendChild(tier);
      li.appendChild(kills);
      frag.appendChild(li);
    }
    this.lbList.replaceChildren(frag);
  }
}

export type LobbySummary = Pick<LobbyState, 'phase'>;

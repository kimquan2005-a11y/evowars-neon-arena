import { ENDLESS, RESULTS_DURATION } from '../shared/balance';
import { MODE_LABELS, formatTime } from '../shared/constants';
import { getEvolution } from '../shared/evolution';
import type { GameMode, MatchResult } from '../shared/types';
import { drawChibiIcon } from '../render/chibiIcon';
import type { ToastKind } from './LobbyScreen';
import { button, el, setText, show, svgIcon } from './dom';

const ICON_SPEAKER = ['M5 12 H10 L16 7 V25 L10 20 H5 Z'];
const ICON_WAVE = ['M20 11 C 22.5 13.5, 22.5 18.5, 20 21', 'M23.5 8 C 28 13, 28 19, 23.5 24'];
const ICON_MUTE = ['M19 12 L27 20', 'M27 12 L19 20'];
const ICON_PLAY = ['M11 7 L25 16 L11 25 Z'];
const ICON_BACK = ['M18 7 L9 16 L18 25', 'M9 16 H27'];
const ICON_HOME = ['M6 16 L16 7 L26 16', 'M9 14 V25 H23 V14'];
const ICON_REFRESH = ['M26 16 A10 10 0 1 1 22 8', 'M22 4 V9 H17'];

function restartPop(node: HTMLElement): void {
  node.classList.remove('pop');
  void node.offsetWidth;
  node.classList.add('pop');
}

// ── Toasts ────────────────────────────────────────────────────────────────────
interface ToastItem {
  node: HTMLDivElement;
  timer: number;
}

export class ToastStack {
  readonly root: HTMLDivElement;
  private readonly items: ToastItem[] = [];

  constructor(host: HTMLElement) {
    this.root = el('div', 'toast-stack');
    this.root.setAttribute('aria-live', 'polite');
    this.root.setAttribute('aria-atomic', 'false');
    host.appendChild(this.root);
  }

  push(message: string, kind: ToastKind = 'info', durationMs = 3600): void {
    const text = message.trim();
    if (!text) return;
    const node = el('div', `toast kind-${kind}`);
    node.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    node.appendChild(el('i', 'toast-dot'));
    node.appendChild(el('span', 'toast-text', text));
    this.root.appendChild(node);
    const item: ToastItem = { node, timer: 0 };
    item.timer = window.setTimeout(() => this.dismiss(item), durationMs);
    node.addEventListener('click', () => this.dismiss(item));
    this.items.push(item);
    while (this.items.length > 4) {
      const old = this.items[0];
      if (old) this.remove(old);
    }
  }

  private dismiss(item: ToastItem): void {
    window.clearTimeout(item.timer);
    if (!item.node.isConnected) return;
    item.node.classList.add('out');
    window.setTimeout(() => this.remove(item), 220);
  }

  private remove(item: ToastItem): void {
    window.clearTimeout(item.timer);
    const idx = this.items.indexOf(item);
    if (idx >= 0) this.items.splice(idx, 1);
    if (item.node.isConnected) item.node.remove();
  }
}

// ── Reconnect banner ──────────────────────────────────────────────────────────
export class ReconnectBanner {
  readonly root: HTMLDivElement;
  private readonly textEl: HTMLSpanElement;

  constructor(host: HTMLElement) {
    this.root = el('div', 'reconnect-banner hidden');
    this.root.id = 'reconnect-banner';
    this.root.setAttribute('role', 'status');
    this.root.appendChild(el('i', 'reconnect-spinner'));
    this.textEl = el('span', 'reconnect-text', 'Mất kết nối — đang thử kết nối lại...');
    this.root.appendChild(this.textEl);
    host.appendChild(this.root);
  }

  set(visible: boolean, text?: string): void {
    if (visible && text) setText(this.textEl, text);
    show(this.root, visible);
  }
}

// ── Pause / in-match menu ─────────────────────────────────────────────────────
export interface PauseCallbacks {
  onResume(): void;
  onToggleMute(): void;
  onLeave(): void;
}

export interface PauseOptions {
  solo: boolean;
  muted: boolean;
}

export class PauseOverlay {
  readonly root: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly kickerEl: HTMLDivElement;
  private readonly subEl: HTMLParagraphElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly resumeLabel: HTMLSpanElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly muteLabel: HTMLSpanElement;
  private readonly controlsSolo: HTMLDivElement;
  private readonly controlsNet: HTMLDivElement;
  private open = false;

  constructor(host: HTMLElement, cb: PauseCallbacks) {
    this.root = el('div', 'overlay pause-overlay hidden');
    this.root.id = 'pause-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'pause-title');
    const backdrop = el('div', 'overlay-backdrop');
    backdrop.addEventListener('click', () => cb.onResume());
    this.root.appendChild(backdrop);

    const modal = el('div', 'modal pause-modal');
    this.kickerEl = el('div', 'modal-kicker', 'TẠM DỪNG');
    modal.appendChild(this.kickerEl);
    this.titleEl = el('h2', 'modal-title', 'TRẬN ĐẤU ĐANG TẠM DỪNG');
    this.titleEl.id = 'pause-title';
    modal.appendChild(this.titleEl);
    this.subEl = el('p', 'modal-sub', '');
    modal.appendChild(this.subEl);

    const btns = el('div', 'modal-buttons');
    this.resumeBtn = button('btn btn-primary', '', () => cb.onResume());
    this.resumeBtn.appendChild(svgIcon(ICON_PLAY, '0 0 32 32', 2.4));
    this.resumeLabel = el('span', '', 'TIẾP TỤC');
    this.resumeBtn.appendChild(this.resumeLabel);
    btns.appendChild(this.resumeBtn);

    this.muteBtn = button('btn btn-secondary', '', () => cb.onToggleMute());
    const muteOn = el('span', 'mute-icon mute-on');
    muteOn.appendChild(svgIcon([...ICON_SPEAKER, ...ICON_WAVE], '0 0 32 32', 2.4));
    const muteOff = el('span', 'mute-icon mute-off');
    muteOff.appendChild(svgIcon([...ICON_SPEAKER, ...ICON_MUTE], '0 0 32 32', 2.4));
    this.muteBtn.appendChild(muteOn);
    this.muteBtn.appendChild(muteOff);
    this.muteLabel = el('span', '', 'Âm thanh: Bật');
    this.muteBtn.appendChild(this.muteLabel);
    btns.appendChild(this.muteBtn);

    const leaveBtn = button('btn btn-danger', '', () => cb.onLeave());
    leaveBtn.appendChild(svgIcon(ICON_BACK, '0 0 32 32', 2.4));
    leaveBtn.appendChild(el('span', '', 'THOÁT VỀ MENU'));
    btns.appendChild(leaveBtn);
    modal.appendChild(btns);

    this.controlsSolo = el('div', 'pause-controls');
    this.controlsSolo.appendChild(el('div', 'pause-controls-title', 'ĐIỀU KHIỂN'));
    const list = el('ul', 'controls-list');
    for (const line of [
      'WASD / phím mũi tên: di chuyển · Chuột: ngắm & giữ để chém',
      'Space / Shift: lướt (dash) · Esc: đóng menu và tiếp tục',
    ]) list.appendChild(el('li', '', line));
    this.controlsSolo.appendChild(list);
    modal.appendChild(this.controlsSolo);

    this.controlsNet = el('div', 'pause-controls');
    this.controlsNet.appendChild(el('p', 'pause-net-note', 'Trận đấu vẫn tiếp diễn trong lúc bạn mở menu — đối thủ vẫn đang chiến đấu! Hãy đóng menu để quay lại ngay.'));
    modal.appendChild(this.controlsNet);

    this.root.appendChild(modal);
    host.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(opts: PauseOptions): void {
    this.open = true;
    if (opts.solo) {
      this.kickerEl.textContent = 'TẠM DỪNG';
      this.titleEl.textContent = 'TRẬN ĐẤU ĐANG TẠM DỪNG';
      this.subEl.textContent = 'Chế độ Solo đã tạm dừng mô phỏng. Mọi thứ sẽ tiếp tục đúng như lúc bạn dừng.';
      this.resumeLabel.textContent = 'TIẾP TỤC';
      show(this.controlsSolo, true);
      show(this.controlsNet, false);
    } else {
      this.kickerEl.textContent = 'MENU TRẬN ĐẤU';
      this.titleEl.textContent = 'BẠN ĐANG Ở TRONG TRẬN';
      this.subEl.textContent = 'Phòng online không tạm dừng được — hãy quay lại trận đấu thật nhanh!';
      this.resumeLabel.textContent = 'QUAY LẠI TRẬN ĐẤU';
      show(this.controlsSolo, false);
      show(this.controlsNet, true);
    }
    this.setMuted(opts.muted);
    show(this.root, true);
    this.resumeBtn.focus();
  }

  hide(): void {
    this.open = false;
    show(this.root, false);
  }

  setMuted(muted: boolean): void {
    this.muteBtn.classList.toggle('is-muted', muted);
    this.muteBtn.setAttribute('aria-pressed', String(muted));
    this.muteLabel.textContent = muted ? 'Âm thanh: Tắt' : 'Âm thanh: Bật';
  }
}

// ── Results ───────────────────────────────────────────────────────────────────
export interface ResultsCallbacks {
  onPlayAgain(): void;
  onToLobby(): void;
  onLeave(): void;
}

export interface ResultsView {
  results: MatchResult[];
  localId: string;
  isHost: boolean;
  solo: boolean;
  mode: GameMode;
  newBest: boolean;
  /** Endless: thời gian chơi thực tế của trận (giây). */
  elapsedSec?: number;
  /** Endless: số giây còn lại trước khi phòng tự đóng (từ host). */
  closeInSec?: number;
}

const MEDALS = ['#ffd166', '#c9d6ee', '#e08c4f'] as const;

export class ResultsOverlay {
  readonly root: HTMLDivElement;
  private readonly kickerEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly subEl: HTMLParagraphElement;
  private readonly podiumEl: HTMLDivElement;
  private readonly tableBody: HTMLTableSectionElement;
  private readonly hostActions: HTMLDivElement;
  private readonly guestNote: HTMLDivElement;
  private readonly endlessNote: HTMLDivElement;
  private readonly deathHead: HTMLTableCellElement;
  private readonly comboHead: HTMLTableCellElement;
  private readonly countdownEl: HTMLDivElement;
  private readonly countdownFill: HTMLElement;
  private shownAt = 0;
  private countdownDur = RESULTS_DURATION;
  private lastCountText = '';
  private lastCountSec = -1;
  private open = false;

  constructor(host: HTMLElement, cb: ResultsCallbacks) {
    this.root = el('div', 'overlay results-overlay hidden');
    this.root.id = 'results-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'results-title');
    this.root.appendChild(el('div', 'overlay-backdrop'));

    const modal = el('div', 'modal results-modal');
    this.kickerEl = el('div', 'modal-kicker', 'KẾT QUẢ TRẬN ĐẤU');
    modal.appendChild(this.kickerEl);
    this.titleEl = el('h2', 'modal-title results-title', 'TRẬN ĐẤU KẾT THÚC');
    this.titleEl.id = 'results-title';
    modal.appendChild(this.titleEl);
    this.subEl = el('p', 'modal-sub results-sub', '');
    modal.appendChild(this.subEl);

    this.podiumEl = el('div', 'podium');
    modal.appendChild(this.podiumEl);

    const tableWrap = el('div', 'results-table-wrap');
    const table = el('table', 'results-table');
    const thead = el('thead');
    const headRow = el('tr');
    const headCells = ['#', 'Chiến binh', 'Cấp tiến hóa', 'Kill', 'Chết', 'Combo', 'Điểm']
      .map((h) => el('th', '', h));
    for (const th of headCells) headRow.appendChild(th);
    this.deathHead = headCells[4]!;
    this.comboHead = headCells[5]!;
    thead.appendChild(headRow);
    table.appendChild(thead);
    this.tableBody = el('tbody');
    table.appendChild(this.tableBody);
    tableWrap.appendChild(table);
    modal.appendChild(tableWrap);

    const foot = el('div', 'results-foot');
    this.endlessNote = el(
      'div',
      'results-endless-note hidden',
      'Đấu Trường Vô Tận đã hết giờ — phòng sẽ tự đóng và mọi người trở về màn hình chính.',
    );
    foot.appendChild(this.endlessNote);
    this.countdownEl = el('div', 'results-countdown');
    const countText = el('span', 'results-count-text', '');
    this.countdownEl.appendChild(countText);
    const bar = el('span', 'results-count-bar');
    this.countdownFill = el('i');
    bar.appendChild(this.countdownFill);
    this.countdownEl.appendChild(bar);
    foot.appendChild(this.countdownEl);

    this.hostActions = el('div', 'results-actions hidden');
    const againBtn = button('btn btn-primary', '', () => cb.onPlayAgain());
    againBtn.appendChild(svgIcon(ICON_REFRESH, '0 0 32 32', 2.4));
    againBtn.appendChild(el('span', '', 'CHƠI LẠI NGAY'));
    this.hostActions.appendChild(againBtn);
    const lobbyBtn = button('btn btn-secondary', '', () => cb.onToLobby());
    lobbyBtn.appendChild(svgIcon(ICON_BACK, '0 0 32 32', 2.4));
    lobbyBtn.appendChild(el('span', '', 'VỀ PHÒNG CHỜ NGAY'));
    this.hostActions.appendChild(lobbyBtn);
    const leaveBtn = button('btn btn-ghost', '', () => cb.onLeave());
    leaveBtn.appendChild(svgIcon(ICON_HOME, '0 0 32 32', 2.4));
    leaveBtn.appendChild(el('span', '', 'VỀ MENU'));
    this.hostActions.appendChild(leaveBtn);
    foot.appendChild(this.hostActions);

    this.guestNote = el('div', 'results-guest-note hidden');
    this.guestNote.appendChild(el('span', 'guest-wait-dot'));
    this.guestNote.appendChild(el('span', '', 'Đang chờ chủ phòng bắt đầu ván mới hoặc đưa phòng về phòng chờ...'));
    const leaveGuest = button('btn btn-ghost btn-small', 'Về menu', () => cb.onLeave());
    this.guestNote.appendChild(leaveGuest);
    foot.appendChild(this.guestNote);

    modal.appendChild(foot);
    this.root.appendChild(modal);
    host.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(view: ResultsView): void {
    this.open = true;
    this.shownAt = performance.now();
    this.lastCountSec = -1;
    this.lastCountText = '';
    const sorted = [...view.results].sort((a, b) => a.rank - b.rank);
    const me = sorted.find((r) => r.id === view.localId) ?? null;
    const won = me?.rank === 1;
    const endless = view.mode === 'endless';
    const elapsedSec = Math.max(0, Math.round(view.elapsedSec ?? 0));
    const modeLabel = MODE_LABELS[view.mode].label.toUpperCase();

    this.kickerEl.textContent = endless ? `${modeLabel} · TỔNG KẾT` : `${modeLabel} · KẾT QUẢ TRẬN ĐẤU`;
    this.titleEl.textContent = endless
      ? (won ? 'NHÀ VÔ ĐỊCH VÔ TẬN!' : me ? `HẠNG #${me.rank}` : 'HẾT GIỜ!')
      : (won ? 'CHIẾN THẮNG!' : me ? `HẠNG #${me.rank}` : 'TRẬN ĐẤU KẾT THÚC');
    this.titleEl.classList.toggle('is-win', won);
    this.titleEl.classList.toggle('is-loss', !won);
    this.subEl.textContent = endless
      ? (me
        ? `Bạn đạt ${me.kills} kill · Cấp ${me.topTier + 1} (${getEvolution(me.topTier).name}) · ${me.respawns} lần hồi sinh · Thời gian ${formatTime(elapsedSec)}.`
        : 'Đấu Trường Vô Tận đã khép lại.')
      : (won
        ? 'Bạn đã thống trị đấu trường Neon. Tiếp tục tiến hóa nào!'
        : me
          ? `Bạn đạt ${me.kills} kill · Cấp ${me.topTier + 1} (${getEvolution(me.topTier).name}) · ${Math.round(me.score).toLocaleString('vi-VN')} điểm.`
          : 'Trận đấu đã khép lại.');
    restartPop(this.titleEl);
    this.deathHead.textContent = endless ? 'Hồi sinh' : 'Chết';
    this.comboHead.textContent = endless ? 'Thời gian' : 'Combo';
    this.countdownDur = endless
      ? Math.max(1, view.closeInSec ?? ENDLESS.resultsCloseDelay)
      : RESULTS_DURATION;
    this.root.classList.toggle('results-endless', endless);

    // Podium (top 3)
    this.podiumEl.replaceChildren();
    const top3 = sorted.slice(0, 3);
    const slots: Array<MatchResult | null> = [top3[1] ?? null, top3[0] ?? null, top3[2] ?? null];
    const placeClasses = ['p2', 'p1', 'p3'];
    slots.forEach((r, i) => {
      const col = el('div', `podium-col ${placeClasses[i]}`);
      if (!r) {
        col.classList.add('empty');
        this.podiumEl.appendChild(col);
        return;
      }
      col.style.setProperty('--c', r.color);
      col.style.setProperty('--a', r.aura);
      if (r.id === view.localId) col.classList.add('is-local');
      const crown = el('div', 'podium-rank');
      if (r.rank === 1) crown.appendChild(svgIcon(['M8 24 L5 10 L12 15 L16 7 L20 15 L27 10 L24 24 Z'], '0 0 32 32', 2.2));
      crown.appendChild(el('span', 'podium-rank-num', `#${r.rank}`));
      col.appendChild(crown);
      const orb = el('div', 'podium-orb');
      const orbCanvas = el('canvas', 'podium-orb-canvas');
      orbCanvas.setAttribute('aria-hidden', 'true');
      orb.appendChild(orbCanvas);
      drawChibiIcon(orbCanvas, r.topTier, 52, { accent: r.color, facing: 0.3, portrait: true });
      col.appendChild(orb);
      col.appendChild(el('div', 'podium-name', r.name));
      col.appendChild(el('div', 'podium-meta', endless
        ? `${r.kills} kill · Cấp ${r.topTier + 1} · ${r.respawns} hồi sinh`
        : `${r.kills} kill · Cấp ${r.topTier + 1}`));
      const evo = getEvolution(r.topTier);
      col.appendChild(el('div', 'podium-evo', `${evo.name} — ${evo.title}`));
      col.appendChild(el('div', 'podium-score', `${Math.round(r.score).toLocaleString('vi-VN')} điểm`));
      if (r.id === view.localId) col.appendChild(el('span', 'podium-you', 'BẠN'));
      if (view.newBest && r.id === view.localId) col.appendChild(el('span', 'podium-best', 'KỶ LỤC MỚI'));
      this.podiumEl.appendChild(col);
    });

    // Full table
    const frag = document.createDocumentFragment();
    for (const r of sorted) {
      const tr = el('tr', 'results-row');
      if (r.id === view.localId) tr.classList.add('is-local');
      const tdRank = el('td', 'res-rank');
      tdRank.style.color = r.rank <= 3 ? MEDALS[r.rank - 1]! : '';
      tdRank.textContent = `#${r.rank}`;
      tr.appendChild(tdRank);

      const tdName = el('td', 'res-name');
      const dot = el('i', 'res-dot');
      dot.style.background = r.color;
      dot.style.boxShadow = `0 0 8px ${r.color}`;
      tdName.appendChild(dot);
      tdName.appendChild(el('span', 'res-name-text', r.name));
      if (r.id === view.localId) tdName.appendChild(el('span', 'tag tag-you', 'BẠN'));
      if (r.isBot) tdName.appendChild(el('span', 'tag tag-bot', 'BOT'));
      tr.appendChild(tdName);

      const evo = getEvolution(r.topTier);
      const tdEvo = el('td', 'res-evo');
      tdEvo.appendChild(el('span', 'res-tier', `Cấp ${r.topTier + 1}`));
      tdEvo.appendChild(el('span', 'res-evo-name', ` · ${evo.name}`));
      tr.appendChild(tdEvo);
      tr.appendChild(el('td', 'res-num', String(r.kills)));
      tr.appendChild(el('td', 'res-num res-deaths', String(endless ? r.respawns : r.deaths)));
      tr.appendChild(el('td', 'res-num', endless ? formatTime(elapsedSec) : `x${r.bestCombo}`));
      tr.appendChild(el('td', 'res-score', Math.round(r.score).toLocaleString('vi-VN')));
      frag.appendChild(tr);
    }
    this.tableBody.replaceChildren(frag);

    show(this.hostActions, view.isHost && !endless);
    show(this.guestNote, !view.isHost && !endless);
    show(this.endlessNote, endless);
    show(this.root, true);
    if (view.isHost && !endless) {
      const first = this.hostActions.querySelector('button');
      if (first instanceof HTMLButtonElement) first.focus();
    }
  }

  hide(): void {
    this.open = false;
    show(this.root, false);
  }

  /** Update the local auto-return / auto-close countdown (call from rAF). */
  tick(nowMs: number): void {
    if (!this.open) return;
    const elapsed = Math.max(0, (nowMs - this.shownAt) / 1000);
    const dur = this.countdownDur;
    const remain = Math.max(0, dur - elapsed);
    const sec = Math.ceil(remain);
    if (sec !== this.lastCountSec) {
      this.lastCountSec = sec;
      const closing = this.root.classList.contains('results-endless');
      const text = remain > 0.05
        ? (closing ? `Phòng sẽ tự đóng sau ${sec}s` : `Tự động trở về phòng chờ sau ${sec}s`)
        : (closing ? 'Đang đóng phòng...' : 'Đang trở về phòng chờ...');
      if (text !== this.lastCountText) {
        this.lastCountText = text;
        const span = this.countdownEl.querySelector('.results-count-text');
        if (span) span.textContent = text;
      }
    }
    const frac = Math.max(0, Math.min(1, remain / dur));
    const tf = `scaleX(${frac.toFixed(3)})`;
    if (this.countdownFill.style.transform !== tf) this.countdownFill.style.transform = tf;
  }
}

// ── Host left overlay ─────────────────────────────────────────────────────────
export interface HostLeftCallbacks {
  onCreateNew(): void;
  onMenu(): void;
}

export class HostLeftOverlay {
  readonly root: HTMLDivElement;
  private readonly reasonEl: HTMLParagraphElement;
  private readonly errorEl: HTMLDivElement;
  private readonly createBtn: HTMLButtonElement;
  private readonly createLabel: HTMLSpanElement;
  private readonly menuBtn: HTMLButtonElement;
  private busy = false;

  constructor(host: HTMLElement, cb: HostLeftCallbacks) {
    this.root = el('div', 'overlay hostleft-overlay hidden');
    this.root.id = 'hostleft-overlay';
    this.root.setAttribute('role', 'alertdialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'hostleft-title');
    this.root.appendChild(el('div', 'overlay-backdrop'));

    const modal = el('div', 'modal hostleft-modal');
    modal.appendChild(el('div', 'modal-kicker danger', 'MẤT KẾT NỐI PHÒNG'));
    const title = el('h2', 'modal-title', 'CHỦ PHÒNG ĐÃ RỜI ĐI');
    title.id = 'hostleft-title';
    modal.appendChild(title);
    this.reasonEl = el('p', 'modal-sub', 'Chủ phòng đã rời phòng.');
    modal.appendChild(this.reasonEl);
    modal.appendChild(el(
      'p', 'modal-note',
      'Trong chế độ P2P, phòng do máy chủ (host) điều khiển nên không thể tự chuyển chủ. Bạn có thể tạo phòng mới ngay hoặc quay về menu.',
    ));
    this.errorEl = el('div', 'hostleft-error hidden');
    this.errorEl.setAttribute('role', 'alert');
    modal.appendChild(this.errorEl);

    const btns = el('div', 'modal-buttons');
    this.createBtn = button('btn btn-primary', '', () => {
      if (this.busy) return;
      cb.onCreateNew();
    });
    this.createBtn.appendChild(svgIcon(ICON_REFRESH, '0 0 32 32', 2.4));
    this.createLabel = el('span', '', 'TẠO PHÒNG MỚI');
    this.createBtn.appendChild(this.createLabel);
    btns.appendChild(this.createBtn);

    this.menuBtn = button('btn btn-secondary', '', () => {
      if (this.busy) return;
      cb.onMenu();
    });
    this.menuBtn.appendChild(svgIcon(ICON_HOME, '0 0 32 32', 2.4));
    this.menuBtn.appendChild(el('span', '', 'VỀ MENU'));
    btns.appendChild(this.menuBtn);
    modal.appendChild(btns);

    this.root.appendChild(modal);
    host.appendChild(this.root);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(reason: string): void {
    this.busy = false;
    this.createBtn.disabled = false;
    this.menuBtn.disabled = false;
    setText(this.createLabel, 'TẠO PHÒNG MỚI');
    this.reasonEl.textContent = reason || 'Chủ phòng đã rời phòng.';
    this.setError('');
    show(this.root, true);
    this.createBtn.focus();
  }

  hide(): void {
    show(this.root, false);
  }

  setBusy(busy: boolean, text?: string): void {
    this.busy = busy;
    this.createBtn.disabled = busy;
    this.menuBtn.disabled = busy;
    setText(this.createLabel, busy ? (text ?? 'ĐANG TẠO PHÒNG...') : 'TẠO PHÒNG MỚI');
  }

  setError(text: string): void {
    this.errorEl.textContent = text;
    show(this.errorEl, text.length > 0);
  }
}

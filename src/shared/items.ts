import type { BuffKind, PickupKind } from './types';

/** Metadata for the 20 special map items / buffs (names, rarity, colors, durations, spawn rules). */

export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface ItemDef {
  kind: PickupKind;
  /** Vietnamese display name. */
  name: string;
  /** Short label used on HUD chips / toasts. */
  short: string;
  desc: string;
  rarity: ItemRarity;
  color: string;
  color2: string;
  /** Active buff duration in seconds (0 = instant effect). */
  duration: number;
  /** Max simultaneous instances spawned by the arena spawner (0 = not spawned directly). */
  maxAlive: number;
  /** Cooldown (s) before this kind may respawn after being collected / expiring. */
  respawn: number;
  /** Relative weight for the random item spawner. */
  weight: number;
  /** Map lifetime in seconds before the pickup fades away. */
  lifetime: number;
  /** Associated player buff (for HUD chips). */
  buff?: BuffKind;
}

export const ITEM_DEFS: ReadonlyArray<ItemDef> = [
  {
    kind: 'xp', name: 'Ngọc XP', short: 'XP', desc: '+8–15 XP', rarity: 'common',
    color: '#4fb7ff', color2: '#9fe6ff', duration: 0, maxAlive: 0, respawn: 0, weight: 0, lifetime: 20,
  },
  {
    kind: 'xpBig', name: 'Ngọc Cầu Vồng', short: 'XP LỚN', desc: '+120 XP và bùng nổ hạt cầu vồng', rarity: 'epic',
    color: '#ff7ae6', color2: '#ffe66d', duration: 0, maxAlive: 2, respawn: 8, weight: 4, lifetime: 24,
  },
  {
    kind: 'heal', name: 'Bình Máu', short: 'HỒI HP', desc: 'Hồi ngay 35% HP tối đa', rarity: 'common',
    color: '#ff5c8a', color2: '#ffd1dc', duration: 0, maxAlive: 3, respawn: 6, weight: 6, lifetime: 30,
  },
  {
    kind: 'shield', name: 'Khiên Neon', short: 'BẤT TỬ', desc: 'Chặn mọi sát thương trong 5 giây', rarity: 'rare',
    color: '#4fd8ff', color2: '#ffffff', duration: 5, maxAlive: 1, respawn: 13, weight: 5, lifetime: 30, buff: 'shield',
  },
  {
    kind: 'fury', name: 'Cuồng Nộ', short: 'CUỒNG NỘ', desc: '+42% sát thương và +30% tốc đánh trong 8 giây', rarity: 'rare',
    color: '#ff7a3d', color2: '#ffd166', duration: 8, maxAlive: 2, respawn: 11, weight: 6, lifetime: 30, buff: 'fury',
  },
  {
    kind: 'haste', name: 'Giày Gió', short: 'TỐC ĐỘ', desc: '+35% tốc chạy, để lại tàn ảnh trong 8 giây', rarity: 'rare',
    color: '#3ef2ff', color2: '#cfe9ff', duration: 8, maxAlive: 2, respawn: 11, weight: 6, lifetime: 30, buff: 'haste',
  },
  {
    kind: 'giantBlade', name: 'Lưỡi Kiếm Khổng Lồ', short: 'KIẾM LỚN', desc: '+45% tầm chém, +35% cung quét trong 10 giây', rarity: 'epic',
    color: '#ffd166', color2: '#ff8a3d', duration: 10, maxAlive: 1, respawn: 15, weight: 4, lifetime: 30, buff: 'giantBlade',
  },
  {
    kind: 'lifesteal', name: 'Lưỡi Hái Tử Thần', short: 'HÚT MÁU', desc: 'Hồi 25% sát thương gây ra trong 10 giây', rarity: 'epic',
    color: '#7cff6b', color2: '#d6ffc2', duration: 10, maxAlive: 1, respawn: 15, weight: 4, lifetime: 30, buff: 'lifesteal',
  },
  {
    kind: 'frost', name: 'Băng Phong', short: 'BĂNG', desc: 'Làm chậm kẻ địch gần đó 50% trong 4 giây', rarity: 'rare',
    color: '#9fe8ff', color2: '#ffffff', duration: 0, maxAlive: 2, respawn: 10, weight: 5, lifetime: 28,
  },
  {
    kind: 'fireAura', name: 'Hỏa Ngục', short: 'HỎA NGỤC', desc: 'Vòng lửa thiêu đốt kẻ địch xung quanh trong 6 giây', rarity: 'epic',
    color: '#ff6a2b', color2: '#ffd166', duration: 6, maxAlive: 1, respawn: 14, weight: 4, lifetime: 30, buff: 'fireAura',
  },
  {
    kind: 'chainLightning', name: 'Xích Lôi', short: 'SÉT CHUỖI', desc: 'Giật sét tới 3 kẻ địch gần nhất', rarity: 'epic',
    color: '#7df9ff', color2: '#fff7a8', duration: 0, maxAlive: 1, respawn: 12, weight: 4, lifetime: 28,
  },
  {
    kind: 'blackHole', name: 'Hố Đen Mini', short: 'HỐ ĐEN', desc: 'Hút kẻ địch và ngọc XP trong 4 giây', rarity: 'legendary',
    color: '#9b5cff', color2: '#ff3ea5', duration: 0, maxAlive: 1, respawn: 18, weight: 2, lifetime: 32,
  },
  {
    kind: 'shadowClone', name: 'Phân Thân Bóng Tối', short: 'PHÂN THÂN', desc: 'Triệu hồi phân thân tự chém trong 6 giây', rarity: 'legendary',
    color: '#b596ff', color2: '#5cfff3', duration: 6, maxAlive: 1, respawn: 18, weight: 2, lifetime: 32, buff: 'shadowClone',
  },
  {
    kind: 'magnet', name: 'Nam Châm Vũ Trụ', short: 'HÚT XP', desc: 'Hút mọi ngọc XP trong vùng lớn', rarity: 'rare',
    color: '#ff8ad8', color2: '#3ef2ff', duration: 0, maxAlive: 1, respawn: 13, weight: 4, lifetime: 28,
  },
  {
    kind: 'chrono', name: 'Đồng Hồ Cát', short: 'CHẬM THỜI GIAN', desc: 'Làm chậm thời gian kẻ địch gần đó 4 giây', rarity: 'epic',
    color: '#c9a8ff', color2: '#ffd166', duration: 0, maxAlive: 1, respawn: 15, weight: 3, lifetime: 28,
  },
  {
    kind: 'novaBomb', name: 'Bom Tân Tinh', short: 'NOVA', desc: 'Nổ tung đẩy lùi và gây sát thương diện rộng', rarity: 'epic',
    color: '#ff4f9a', color2: '#ffd166', duration: 0, maxAlive: 1, respawn: 14, weight: 4, lifetime: 28,
  },
  {
    kind: 'phoenix', name: 'Lông Phượng Hoàng', short: 'HỒI SINH', desc: 'Hồi sinh một lần với 50% HP khi gục ngã (25 giây)', rarity: 'legendary',
    color: '#ffb347', color2: '#ff5c3d', duration: 25, maxAlive: 1, respawn: 22, weight: 1, lifetime: 32, buff: 'phoenix',
  },
  {
    kind: 'stealth', name: 'Áo Choàng Bóng Đêm', short: 'TÀNG HÌNH', desc: 'Tàng hình 4 giây, bot khó phát hiện', rarity: 'rare',
    color: '#a58cff', color2: '#e8f6ff', duration: 4, maxAlive: 1, respawn: 13, weight: 4, lifetime: 30, buff: 'stealth',
  },
  {
    kind: 'blink', name: 'Cổng Dịch Chuyển', short: 'DỊCH CHUYỂN', desc: 'Dịch chuyển xa tức thì và miễn nhiễm ngắn', rarity: 'rare',
    color: '#5cfff3', color2: '#ff3ea5', duration: 0, maxAlive: 2, respawn: 11, weight: 5, lifetime: 28,
  },
  {
    kind: 'orbitingBlades', name: 'Kiếm Vệ Tinh', short: 'KIẾM QUAY', desc: '2–3 thanh kiếm năng lượng quay quanh trong 8 giây', rarity: 'epic',
    color: '#ffe66d', color2: '#ff8a3d', duration: 8, maxAlive: 1, respawn: 14, weight: 4, lifetime: 30, buff: 'orbitingBlades',
  },
];

export const ITEM_COUNT = ITEM_DEFS.length;

export const ITEMS: Record<PickupKind, ItemDef> = ITEM_DEFS.reduce((acc, def) => {
  acc[def.kind] = def;
  return acc;
}, {} as Record<PickupKind, ItemDef>);

export const PICKUP_KINDS: ReadonlyArray<PickupKind> = ITEM_DEFS.map((d) => d.kind);

export const ITEM_INDEX: Record<PickupKind, number> = ITEM_DEFS.reduce((acc, def, i) => {
  acc[def.kind] = i;
  return acc;
}, {} as Record<PickupKind, number>);

/** Timed buffs in display order (HUD chips). */
export const BUFF_KINDS: ReadonlyArray<BuffKind> = [
  'shield', 'fury', 'haste', 'giantBlade', 'lifesteal', 'fireAura', 'shadowClone', 'phoenix', 'stealth', 'orbitingBlades',
];

/** BuffKind → the pickup kind that grants it (for icon lookup). */
export const BUFF_ITEM: Record<BuffKind, PickupKind> = {
  shield: 'shield',
  fury: 'fury',
  haste: 'haste',
  giantBlade: 'giantBlade',
  lifesteal: 'lifesteal',
  fireAura: 'fireAura',
  shadowClone: 'shadowClone',
  phoenix: 'phoenix',
  stealth: 'stealth',
  orbitingBlades: 'orbitingBlades',
};

export const RARITY_RING: Record<ItemRarity, { color: string; glow: string; label: string }> = {
  common: { color: '#bfe6ff', glow: '#4fb7ff', label: 'Thường' },
  rare: { color: '#5cf2ff', glow: '#3ef2ff', label: 'Hiếm' },
  epic: { color: '#d08bff', glow: '#b45cff', label: 'Sử thi' },
  legendary: { color: '#ffd166', glow: '#ffb347', label: 'Huyền thoại' },
};

export function isBuffKind(kind: PickupKind): kind is BuffKind {
  return kind === 'shield' || kind === 'fury' || kind === 'haste' || kind === 'giantBlade'
    || kind === 'lifesteal' || kind === 'fireAura' || kind === 'shadowClone' || kind === 'phoenix'
    || kind === 'stealth' || kind === 'orbitingBlades';
}

export function isXpKind(kind: PickupKind): boolean {
  return kind === 'xp' || kind === 'xpBig';
}

/** Dark Neon Fantasy palette — single source of colors for the Canvas renderer. */
import type { VisualStyle } from '../shared/types';

export interface VisualPalette {
  VOID: string; NIGHT: string; ABYSS: string; DEEP: string;
  CYAN: string; MAGENTA: string; VIOLET: string; EMBER: string; TOXIC: string; BLOOD: string;
  TEXT: string; TEXT_DIM: string; WHITE: string; GOLD: string; ICE: string;
  INK: string; STONE: string; STONE_DARK: string; STONE_LIGHT: string;
}

/** Cyber Neon (mặc định) — vực tối xanh tím, neon gắt. */
const CYBER_PALETTE: VisualPalette = {
  VOID: '#05040d', NIGHT: '#0b0820', ABYSS: '#141033', DEEP: '#1d1648',
  CYAN: '#3ef2ff', MAGENTA: '#ff3ea5', VIOLET: '#9b5cff', EMBER: '#ffb347',
  TOXIC: '#7cff6b', BLOOD: '#ff3b5c', TEXT: '#e8f6ff', TEXT_DIM: '#8b93b8',
  WHITE: '#ffffff', GOLD: '#ffd166', ICE: '#cfe9ff',
  INK: '#0a0716', STONE: '#2a2552', STONE_DARK: '#181533', STONE_LIGHT: '#3b3574',
};

/** Anime Pastel — hoàng hôn oải hương, neon pastel dịu mắt. */
const PASTEL_PALETTE: VisualPalette = {
  VOID: '#1c1638', NIGHT: '#2b2253', ABYSS: '#3b2f6b', DEEP: '#4f3f84',
  CYAN: '#8fe8ff', MAGENTA: '#ff9bd2', VIOLET: '#c3a8ff', EMBER: '#ffd9a0',
  TOXIC: '#aef2b8', BLOOD: '#ff8fa9', TEXT: '#fff4fb', TEXT_DIM: '#d6c6ec',
  WHITE: '#ffffff', GOLD: '#ffe39a', ICE: '#fff0fa',
  INK: '#140f2c', STONE: '#5a4b95', STONE_DARK: '#3a2f6a', STONE_LIGHT: '#7d6cbd',
};

export const PALETTE: VisualPalette = { ...CYBER_PALETTE };

// Live bindings: khi applyVisualStyle() đổi màu, mọi module import các tên này
// đọc được giá trị mới ngay ở frame kế tiếp (không cần khởi động lại renderer).
export let VOID = PALETTE.VOID;
export let NIGHT = PALETTE.NIGHT;
export let ABYSS = PALETTE.ABYSS;
export let DEEP = PALETTE.DEEP;
export let CYAN = PALETTE.CYAN;
export let MAGENTA = PALETTE.MAGENTA;
export let VIOLET = PALETTE.VIOLET;
export let EMBER = PALETTE.EMBER;
export let TOXIC = PALETTE.TOXIC;
export let BLOOD = PALETTE.BLOOD;
export let TEXT = PALETTE.TEXT;
export let TEXT_DIM = PALETTE.TEXT_DIM;
export let WHITE = PALETTE.WHITE;
export let GOLD = PALETTE.GOLD;
export let ICE = PALETTE.ICE;
export let INK = PALETTE.INK;
export let STONE = PALETTE.STONE;
export let STONE_DARK = PALETTE.STONE_DARK;
export let STONE_LIGHT = PALETTE.STONE_LIGHT;

export let VISUAL_STYLE: VisualStyle = 'cyber';

/** Đổi bảng màu runtime (Cyber Neon ↔ Anime Pastel). Renderer cần refresh cache (vignette, arena). */
export function applyVisualStyle(style: VisualStyle): void {
  const src = style === 'pastel' ? PASTEL_PALETTE : CYBER_PALETTE;
  Object.assign(PALETTE, src);
  VOID = src.VOID; NIGHT = src.NIGHT; ABYSS = src.ABYSS; DEEP = src.DEEP;
  CYAN = src.CYAN; MAGENTA = src.MAGENTA; VIOLET = src.VIOLET; EMBER = src.EMBER;
  TOXIC = src.TOXIC; BLOOD = src.BLOOD; TEXT = src.TEXT; TEXT_DIM = src.TEXT_DIM;
  WHITE = src.WHITE; GOLD = src.GOLD; ICE = src.ICE;
  INK = src.INK; STONE = src.STONE; STONE_DARK = src.STONE_DARK; STONE_LIGHT = src.STONE_LIGHT;
  VISUAL_STYLE = style;
}

/** Màu nền/vòng đấu trường suy ra từ palette hiện tại (đổi theo style). */
export function arenaTone(): { backdropEnd: string; discCenter: string; discMid: string; discDeep: string; discEdge: string; discRim: string; pylonTop: string; pylonMid: string; pylonBase: string; crystalBase: string } {
  return {
    backdropEnd: mixHex(VOID, NIGHT, 0.4),
    discCenter: lighten(DEEP, 0.05),
    discMid: ABYSS,
    discDeep: mixHex(NIGHT, ABYSS, 0.55),
    discEdge: mixHex(VOID, NIGHT, 0.55),
    discRim: mixHex(VOID, NIGHT, 0.35),
    pylonTop: lighten(DEEP, 0.1),
    pylonMid: mixHex(NIGHT, ABYSS, 0.45),
    pylonBase: mixHex(VOID, NIGHT, 0.2),
    crystalBase: mixHex(VOID, ABYSS, 0.5),
  };
}

const rgbCache = new Map<string, [number, number, number]>();

export function hexToRgb(hex: string): [number, number, number] {
  const cached = rgbCache.get(hex);
  if (cached) return cached;
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  if (h.length !== 6 || /[^0-9a-fA-F]/.test(h)) return [255, 255, 255];
  const rgb: [number, number, number] = [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
  rgbCache.set(hex, rgb);
  return rgb;
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function toHex2(n: number): string {
  const v = Math.max(0, Math.min(255, Math.round(n)));
  return v.toString(16).padStart(2, '0');
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

export function darken(hex: string, amount: number): string {
  return mixHex(hex, '#000000', amount);
}

export function lighten(hex: string, amount: number): string {
  return mixHex(hex, '#ffffff', amount);
}

export function rgba(hex: string, alpha: number): string {
  return withAlpha(hex, alpha);
}

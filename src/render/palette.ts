/** Dark Neon Fantasy palette — single source of colors for the Canvas renderer. */

export const PALETTE = {
  VOID: '#05040d',
  NIGHT: '#0b0820',
  ABYSS: '#141033',
  DEEP: '#1d1648',
  CYAN: '#3ef2ff',
  MAGENTA: '#ff3ea5',
  VIOLET: '#9b5cff',
  EMBER: '#ffb347',
  TOXIC: '#7cff6b',
  BLOOD: '#ff3b5c',
  TEXT: '#e8f6ff',
  TEXT_DIM: '#8b93b8',
  WHITE: '#ffffff',
  GOLD: '#ffd166',
  ICE: '#cfe9ff',
} as const;

export const VOID = PALETTE.VOID;
export const NIGHT = PALETTE.NIGHT;
export const ABYSS = PALETTE.ABYSS;
export const DEEP = PALETTE.DEEP;
export const CYAN = PALETTE.CYAN;
export const MAGENTA = PALETTE.MAGENTA;
export const VIOLET = PALETTE.VIOLET;
export const EMBER = PALETTE.EMBER;
export const TOXIC = PALETTE.TOXIC;
export const BLOOD = PALETTE.BLOOD;
export const TEXT = PALETTE.TEXT;
export const TEXT_DIM = PALETTE.TEXT_DIM;
export const WHITE = PALETTE.WHITE;
export const GOLD = PALETTE.GOLD;
export const ICE = PALETTE.ICE;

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

/**
 * 12-form chibi evolution roster + per-tier combat/camera profile.
 * Single source of truth for form identity, colors, visuals and per-tier scaling.
 * balance.ts derives TierBalance from these profiles (no numbers duplicated elsewhere).
 */

export type CharacterShape =
  | 'imp'
  | 'cat'
  | 'bunny'
  | 'knight'
  | 'assassin'
  | 'samurai'
  | 'sage'
  | 'holyKnight'
  | 'reaper'
  | 'dragon'
  | 'phoenix'
  | 'god';

export type WeaponKind =
  | 'wand'
  | 'foxFlame'
  | 'bunnySword'
  | 'knightSword'
  | 'dualBlades'
  | 'katana'
  | 'crystalStaff'
  | 'holySword'
  | 'scythe'
  | 'dragonFang'
  | 'phoenixHalberd'
  | 'cosmic';

export type EarKind =
  | 'none' | 'impHorns' | 'catEars' | 'bunnyEars' | 'dragonHorns' | 'phoenixCrest' | 'godCrown';

export type WingKind =
  | 'none' | 'tinyBat' | 'moth' | 'lightFeather' | 'dragonWing' | 'flameFeather' | 'energyWings';

export type TailKind =
  | 'none' | 'impTail' | 'catTail' | 'foxTail' | 'bunnyPuff' | 'dragonTail' | 'phoenixTail' | 'starTail';

export type AuraKind =
  | 'sparkle' | 'petal' | 'cloud' | 'orbitMotes' | 'mist' | 'fangs' | 'flame' | 'galaxy';

export type CloakKind =
  | 'none' | 'shortCape' | 'scarfTrail' | 'wizardCloak' | 'heroCape' | 'hoodedCloak' | 'royalMantle';

export type HeadgearKind =
  | 'none' | 'helmet' | 'scarf' | 'samuraiHelm' | 'wizardHat' | 'holyHelm' | 'reaperHood' | 'crown' | 'halo';

export interface EvolutionTraits {
  ears: EarKind;
  wings: WingKind;
  tail: TailKind;
  aura: AuraKind;
  cloak: CloakKind;
  headgear: HeadgearKind;
  /** Bunny warrior carries a round energy shield. */
  shield: boolean;
  /** Cloud sage has orbiting crystal motes. */
  orbitingMotes: boolean;
}

/** Smooth per-tier scaling profile (all numbers consumed by balance.ts / Camera.ts). */
export interface EvolutionProfile {
  /** Body scale 1.0 → 2.2; collision radius = BASE_RADIUS * scale. */
  scale: number;
  /** Attack reach in world px (center → blade tip). */
  attackReach: number;
  /** Slash sweep in degrees. */
  arcDeg: number;
  /** Move speed px/s. */
  moveSpeed: number;
  /** Full attack cycle duration in seconds. */
  attackCooldown: number;
  maxHp: number;
  damage: number;
  /** Dash cooldown seconds. */
  dashCooldown: number;
  /** Camera zoom factor relative to base (smaller = wider view). */
  cameraZoom: number;
  /** Cumulative XP required to reach this tier. */
  xpToReach: number;
}

export interface EvolutionTier extends EvolutionProfile {
  index: number;
  name: string;
  title: string;
  shape: CharacterShape;
  weapon: WeaponKind;
  description: string;
  /** Outfit / body signature color. */
  primary: string;
  /** Deep shade used for under-layers. */
  secondary: string;
  /** Gem / eye highlight. */
  gem: string;
  /** Slash trail tint. */
  trail: string;
  traits: EvolutionTraits;
}

/** Base chibi radius at scale 1.0 (px). */
export const BASE_RADIUS = 22;

const NO_TRAITS: EvolutionTraits = {
  ears: 'none', wings: 'none', tail: 'none', aura: 'sparkle', cloak: 'none',
  headgear: 'none', shield: false, orbitingMotes: false,
};

export const EVOLUTIONS: ReadonlyArray<EvolutionTier> = [
  {
    index: 0, name: 'Imp', title: 'Tiểu Yêu Tinh', shape: 'imp', weapon: 'wand',
    description: 'Tiểu yêu tinh đầu to mắt tròn, sừng nhỏ và cây đũa phép phát sáng tinh nghịch.',
    primary: '#3ef2ff', secondary: '#123a5c', gem: '#fff3c4', trail: '#8ff6ff',
    scale: 1.00, attackReach: 78, arcDeg: 110, moveSpeed: 240, attackCooldown: 0.44, maxHp: 100, damage: 12, dashCooldown: 1.60, cameraZoom: 1.000, xpToReach: 0,
    traits: { ...NO_TRAITS, ears: 'impHorns', tail: 'impTail', aura: 'sparkle' },
  },
  {
    index: 1, name: 'Cat Spirit', title: 'Mèo Hồn Tinh Nghịch', shape: 'cat', weapon: 'foxFlame',
    description: 'Mèo hồn tai nhọn, đuôi uốn éo và lưỡi lửa hồ ly ấm áp phóng vụt theo từng cú vung.',
    primary: '#ffb347', secondary: '#6b3a1f', gem: '#fff7c2', trail: '#ffd166',
    scale: 1.08, attackReach: 86, arcDeg: 114, moveSpeed: 242, attackCooldown: 0.432, maxHp: 125, damage: 16, dashCooldown: 1.55, cameraZoom: 0.986, xpToReach: 60,
    traits: { ...NO_TRAITS, ears: 'catEars', tail: 'catTail', aura: 'petal', cloak: 'scarfTrail' },
  },
  {
    index: 2, name: 'Bunny Warrior', title: 'Chiến Binh Thỏ', shape: 'bunny', weapon: 'bunnySword',
    description: 'Chiến binh thỏ tai dài, khiên năng lượng tròn và đoản kiếm lấp lánh như kẹo pha lê.',
    primary: '#ff6fae', secondary: '#5b1b4a', gem: '#c9f7ff', trail: '#ff9bd0',
    scale: 1.17, attackReach: 95, arcDeg: 118, moveSpeed: 244, attackCooldown: 0.424, maxHp: 155, damage: 21, dashCooldown: 1.50, cameraZoom: 0.972, xpToReach: 150,
    traits: { ...NO_TRAITS, ears: 'bunnyEars', tail: 'bunnyPuff', aura: 'petal', shield: true },
  },
  {
    index: 3, name: 'Chibi Knight', title: 'Hiệp Sĩ Nhí', shape: 'knight', weapon: 'knightSword',
    description: 'Hiệp sĩ nhí mũ giáp bóng loáng, áo choàng bay phần phật cùng thanh kiếm dài ánh bình minh.',
    primary: '#6fb8ff', secondary: '#1e356f', gem: '#d4f0ff', trail: '#9bd8ff',
    scale: 1.28, attackReach: 104, arcDeg: 124, moveSpeed: 246, attackCooldown: 0.416, maxHp: 190, damage: 27, dashCooldown: 1.45, cameraZoom: 0.957, xpToReach: 280,
    traits: { ...NO_TRAITS, headgear: 'helmet', cloak: 'heroCape', aura: 'sparkle' },
  },
  {
    index: 4, name: 'Shadow Assassin', title: 'Sát Thủ Bóng Đêm', shape: 'assassin', weapon: 'dualBlades',
    description: 'Sát thủ bịt khăn che mặt, hai lưỡi dao song song vung thành cơn lốc tím bóng tối.',
    primary: '#9b5cff', secondary: '#241246', gem: '#ff5ce1', trail: '#c08bff',
    scale: 1.40, attackReach: 114, arcDeg: 130, moveSpeed: 248, attackCooldown: 0.408, maxHp: 230, damage: 34, dashCooldown: 1.40, cameraZoom: 0.942, xpToReach: 460,
    traits: { ...NO_TRAITS, headgear: 'scarf', cloak: 'scarfTrail', aura: 'fangs', tail: 'none' },
  },
  {
    index: 5, name: 'Chibi Samurai', title: 'Samurai Nhí', shape: 'samurai', weapon: 'katana',
    description: 'Samurai tí hon với mũ giáp sừng, giáp lá đỏ thắm và lưỡi katana dài vút ánh hồng.',
    primary: '#ff5c6e', secondary: '#45142a', gem: '#ffe3ad', trail: '#ff8fa0',
    scale: 1.52, attackReach: 125, arcDeg: 136, moveSpeed: 250, attackCooldown: 0.400, maxHp: 280, damage: 43, dashCooldown: 1.35, cameraZoom: 0.927, xpToReach: 700,
    traits: { ...NO_TRAITS, headgear: 'samuraiHelm', cloak: 'shortCape', aura: 'petal' },
  },
  {
    index: 6, name: 'Cloud Sage', title: 'Tiên Nhân Mây', shape: 'sage', weapon: 'crystalStaff',
    description: 'Tiên nhân mũ phù thủy nghiêng, trượng pha lê xanh biếc và những đốm mây tinh tú xoay quanh.',
    primary: '#8fb8ff', secondary: '#2a2878', gem: '#9bffef', trail: '#b7d4ff',
    scale: 1.64, attackReach: 137, arcDeg: 142, moveSpeed: 252, attackCooldown: 0.392, maxHp: 340, damage: 54, dashCooldown: 1.30, cameraZoom: 0.911, xpToReach: 1020,
    traits: { ...NO_TRAITS, headgear: 'wizardHat', cloak: 'wizardCloak', aura: 'orbitMotes', orbitingMotes: true },
  },
  {
    index: 7, name: 'Holy Knight', title: 'Thánh Kỵ Sĩ', shape: 'holyKnight', weapon: 'holySword',
    description: 'Thánh kỵ sĩ giáp vàng neon, đôi cánh ánh sáng rộng mở và thánh kiếm chói lòa.',
    primary: '#ffd166', secondary: '#5e4314', gem: '#9ff5ff', trail: '#ffe9a8',
    scale: 1.75, attackReach: 150, arcDeg: 148, moveSpeed: 254, attackCooldown: 0.384, maxHp: 410, damage: 67, dashCooldown: 1.25, cameraZoom: 0.894, xpToReach: 1440,
    traits: { ...NO_TRAITS, headgear: 'holyHelm', wings: 'lightFeather', cloak: 'heroCape', aura: 'sparkle' },
  },
  {
    index: 8, name: 'Chibi Reaper', title: 'Tử Thần Nhí', shape: 'reaper', weapon: 'scythe',
    description: 'Tử thần tí hon trùm mũ tím, lưỡi hái trăng khổng lồ và làn sương tím lạnh lẽo.',
    primary: '#9b5cff', secondary: '#1f1648', gem: '#d9f7ff', trail: '#c2a2ff',
    scale: 1.86, attackReach: 165, arcDeg: 155, moveSpeed: 256, attackCooldown: 0.376, maxHp: 495, damage: 82, dashCooldown: 1.20, cameraZoom: 0.877, xpToReach: 1990,
    traits: { ...NO_TRAITS, headgear: 'reaperHood', cloak: 'hoodedCloak', aura: 'mist', wings: 'tinyBat' },
  },
  {
    index: 9, name: 'Baby Dragon', title: 'Rồng Con', shape: 'dragon', weapon: 'dragonFang',
    description: 'Rồng con vảy ngọc, sừng nhỏ, cánh dơi vỗ liên hồi, đuôi gai và thanh nanh rồng sắc lẹm.',
    primary: '#7cff6b', secondary: '#174a3a', gem: '#ffe98a', trail: '#a8ff9a',
    scale: 1.96, attackReach: 182, arcDeg: 162, moveSpeed: 258, attackCooldown: 0.368, maxHp: 595, damage: 100, dashCooldown: 1.15, cameraZoom: 0.860, xpToReach: 2690,
    traits: { ...NO_TRAITS, ears: 'dragonHorns', tail: 'dragonTail', wings: 'dragonWing', aura: 'flame' },
  },
  {
    index: 10, name: 'Phoenix Angel', title: 'Thiên Thần Lửa', shape: 'phoenix', weapon: 'phoenixHalberd',
    description: 'Thiên thần phượng hoàng với đôi cánh lông lửa rực rỡ, vòng hào quang và kích lửa khổng lồ.',
    primary: '#ffb347', secondary: '#6e1c24', gem: '#fff3d0', trail: '#ffcf6b',
    scale: 2.08, attackReach: 200, arcDeg: 170, moveSpeed: 260, attackCooldown: 0.36, maxHp: 715, damage: 122, dashCooldown: 1.10, cameraZoom: 0.840, xpToReach: 3590,
    traits: { ...NO_TRAITS, headgear: 'halo', ears: 'phoenixCrest', tail: 'phoenixTail', wings: 'flameFeather', aura: 'flame' },
  },
  {
    index: 11, name: 'Neon God', title: 'Thần Neon Vũ Trụ', shape: 'god', weapon: 'cosmic',
    description: 'Thần thể giáp neon tối thượng, vương miện tinh thể, đôi cánh năng lượng và vũ khí vũ trụ nhiều lớp.',
    primary: '#ff62e6', secondary: '#281a70', gem: '#a6fdff', trail: '#ffffff',
    scale: 2.20, attackReach: 222, arcDeg: 180, moveSpeed: 262, attackCooldown: 0.35, maxHp: 860, damage: 148, dashCooldown: 1.05, cameraZoom: 0.820, xpToReach: 4740,
    traits: { ...NO_TRAITS, headgear: 'crown', ears: 'godCrown', wings: 'energyWings', tail: 'starTail', aura: 'galaxy', cloak: 'royalMantle' },
  },
];

export function getEvolution(tier: number): EvolutionTier {
  return EVOLUTIONS[Math.max(0, Math.min(EVOLUTIONS.length - 1, Math.floor(tier)))]!;
}

export function evolutionBanner(tier: number): string {
  const evo = getEvolution(tier);
  return `${evo.name} — ${evo.title}`;
}

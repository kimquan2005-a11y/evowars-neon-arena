/**
 * 30-form Anime Fantasy evolution roster + per-tier combat/camera profile.
 * Single source of truth for form identity, anime styling, colors, and scaling.
 * balance.ts derives TierBalance from these profiles (no numbers duplicated elsewhere).
 */

export type CharacterShape =
  | 'sprite'
  | 'kitsune'
  | 'miko'
  | 'knight'
  | 'ranger'
  | 'shinobi'
  | 'brawler'
  | 'samurai'
  | 'idol'
  | 'mage'
  | 'fencer'
  | 'cyber'
  | 'valkyrie'
  | 'kensei'
  | 'holyKnight'
  | 'reaper'
  | 'kitsuneEmpress'
  | 'demon'
  | 'sage'
  | 'overlord'
  | 'dragon'
  | 'shogun'
  | 'phoenix'
  | 'celestial'
  | 'god';

export type WeaponKind =
  | 'wand'
  | 'foxFlame'
  | 'bunnySword'
  | 'knightSword'
  | 'dualBlades'
  | 'shurikenFan'
  | 'katana'
  | 'crystalStaff'
  | 'spellGrimoire'
  | 'twinRevolverBlades'
  | 'valkyrieLance'
  | 'odachi'
  | 'holySword'
  | 'scythe'
  | 'eclipseGreatsword'
  | 'astralChakram'
  | 'dragonFang'
  | 'phoenixHalberd'
  | 'starBreaker'
  | 'cosmic';

export type AnimeHairStyle =
  | 'spiky'
  | 'bob'
  | 'twintails'
  | 'ponytail'
  | 'longFlow'
  | 'swept'
  | 'samuraiTop'
  | 'twinDrill'
  | 'wildMane'
  | 'celestialCrown'
  | 'splitDual'
  | 'divineCascade';

export type EarKind =
  | 'none'
  | 'impHorns'
  | 'catEars'
  | 'elfEars'
  | 'wolfEars'
  | 'demonHorns'
  | 'dragonHorns'
  | 'phoenixCrest'
  | 'godCrown';

export type WingKind =
  | 'none'
  | 'tinyBat'
  | 'moth'
  | 'lightFeather'
  | 'dragonWing'
  | 'flameFeather'
  | 'energyWings';

export type TailKind =
  | 'none'
  | 'impTail'
  | 'catTail'
  | 'foxTail'
  | 'nineTail'
  | 'dragonTail'
  | 'phoenixTail'
  | 'starTail';

export type AuraKind =
  | 'sparkle'
  | 'petal'
  | 'cloud'
  | 'orbitMotes'
  | 'mist'
  | 'fangs'
  | 'flame'
  | 'galaxy';

export type CloakKind =
  | 'none'
  | 'shortCape'
  | 'scarfTrail'
  | 'wizardCloak'
  | 'heroCape'
  | 'hoodedCloak'
  | 'royalMantle';

export type HeadgearKind =
  | 'none'
  | 'ribbon'
  | 'circlet'
  | 'tiara'
  | 'visor'
  | 'oniMask'
  | 'helmet'
  | 'scarf'
  | 'samuraiHelm'
  | 'wizardHat'
  | 'holyHelm'
  | 'reaperHood'
  | 'crown'
  | 'halo';

export interface EvolutionTraits {
  hairStyle: AnimeHairStyle;
  hairColor: string;
  ears: EarKind;
  wings: WingKind;
  tail: TailKind;
  aura: AuraKind;
  cloak: CloakKind;
  headgear: HeadgearKind;
  /** Energy shield carried on the off-hand. */
  shield: boolean;
  /** Orbiting arcane crystals / stardust motes. */
  orbitingMotes: boolean;
}

/** Smooth per-tier scaling profile (all numbers consumed by balance.ts / Camera.ts). */
export interface EvolutionProfile {
  /** Body scale 1.00 → 2.72; collision radius = BASE_RADIUS * scale. */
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
  /** Outfit / armor signature color. */
  primary: string;
  /** Deep shade used for under-layers and trims. */
  secondary: string;
  /** Gem / eye iris highlight. */
  gem: string;
  /** Slash trail tint. */
  trail: string;
  traits: EvolutionTraits;
}

/** Base body collision radius at scale 1.0 (px). */
export const BASE_RADIUS = 22;

const BASE_TRAITS: EvolutionTraits = {
  hairStyle: 'spiky',
  hairColor: '#dff7ff',
  ears: 'none',
  wings: 'none',
  tail: 'none',
  aura: 'sparkle',
  cloak: 'none',
  headgear: 'none',
  shield: false,
  orbitingMotes: false,
};

export const EVOLUTIONS: ReadonlyArray<EvolutionTier> = [
  // ── Arc I: Nhập Môn Linh Đạo (Cấp 1–5) ──────────────────────────────────────
  {
    index: 0, name: 'Neon Sprite', title: 'Linh Hồn Sơ Khai', shape: 'sprite', weapon: 'wand',
    description: 'Chiến binh anime sơ khai với mái tóc dựng neon xanh, sừng linh thạch nhỏ và quyền trượng tinh linh.',
    primary: '#3ef2ff', secondary: '#123a5c', gem: '#fff3c4', trail: '#8ff6ff',
    scale: 1.00, attackReach: 78, arcDeg: 110, moveSpeed: 240, attackCooldown: 0.440, maxHp: 100, damage: 12, dashCooldown: 1.60, cameraZoom: 1.000, xpToReach: 0,
    traits: { ...BASE_TRAITS, hairStyle: 'spiky', hairColor: '#c8f8ff', ears: 'impHorns', tail: 'impTail', aura: 'sparkle' },
  },
  {
    index: 1, name: 'Kitsune Scout', title: 'Hồ Ly Tập Sự', shape: 'kitsune', weapon: 'foxFlame',
    description: 'Thiếu nữ hồ ly tóc bob ánh cam, tai cáo linh hoạt, khăn choàng gió và ngọn lửa hồ ly uyển chuyển.',
    primary: '#ffb347', secondary: '#6b3a1f', gem: '#fff7c2', trail: '#ffd166',
    scale: 1.05, attackReach: 83, arcDeg: 112, moveSpeed: 241, attackCooldown: 0.436, maxHp: 118, damage: 15, dashCooldown: 1.58, cameraZoom: 0.987, xpToReach: 40,
    traits: { ...BASE_TRAITS, hairStyle: 'bob', hairColor: '#ffe0bd', ears: 'catEars', tail: 'foxTail', cloak: 'scarfTrail', aura: 'petal' },
  },
  {
    index: 2, name: 'Sakura Miko', title: 'Vu Nữ Anh Đào', shape: 'miko', weapon: 'bunnySword',
    description: 'Vu nữ thánh điện tóc dài hồng phấn cài nơ, mang khiên kết giới pha lê và thanh kiếm anh đào.',
    primary: '#ff6fae', secondary: '#5b1b4a', gem: '#d4faff', trail: '#ffa6d7',
    scale: 1.10, attackReach: 88, arcDeg: 114, moveSpeed: 242, attackCooldown: 0.432, maxHp: 138, damage: 18, dashCooldown: 1.56, cameraZoom: 0.974, xpToReach: 95,
    traits: { ...BASE_TRAITS, hairStyle: 'longFlow', hairColor: '#ffc9e2', headgear: 'ribbon', cloak: 'shortCape', aura: 'petal', shield: true },
  },
  {
    index: 3, name: 'Azure Squire', title: 'Kiếm Sĩ Thanh Phong', shape: 'knight', weapon: 'knightSword',
    description: 'Kiếm sĩ học viện khoác giáp vai bạc và áo choàng xanh lam, vung trường kiếm ánh bình minh.',
    primary: '#63b4ff', secondary: '#1d3670', gem: '#e2f4ff', trail: '#9bd8ff',
    scale: 1.16, attackReach: 93, arcDeg: 117, moveSpeed: 243, attackCooldown: 0.428, maxHp: 162, damage: 22, dashCooldown: 1.54, cameraZoom: 0.961, xpToReach: 165,
    traits: { ...BASE_TRAITS, hairStyle: 'swept', hairColor: '#dceeff', headgear: 'circlet', cloak: 'heroCape', aura: 'sparkle' },
  },
  {
    index: 4, name: 'Verdant Ranger', title: 'Xạ Thủ Rừng Xanh', shape: 'ranger', weapon: 'dualBlades',
    description: 'Du hiệp tai tiên tóc đuôi ngựa cao, khăn choàng lục bảo bay phần phật cùng song đao gió lốc.',
    primary: '#57e396', secondary: '#164d36', gem: '#fff0a8', trail: '#96ffc0',
    scale: 1.22, attackReach: 98, arcDeg: 120, moveSpeed: 244, attackCooldown: 0.424, maxHp: 190, damage: 26, dashCooldown: 1.52, cameraZoom: 0.948, xpToReach: 255,
    traits: { ...BASE_TRAITS, hairStyle: 'ponytail', hairColor: '#d9ffd4', ears: 'elfEars', cloak: 'scarfTrail', aura: 'petal' },
  },

  // ── Arc II: Học Viện Chiến Kỹ (Cấp 6–10) ────────────────────────────────────
  {
    index: 5, name: 'Shadow Shinobi', title: 'Nhẫn Giả Bóng Đêm', shape: 'shinobi', weapon: 'shurikenFan',
    description: 'Nhẫn giả trùm khăn kín mặt với băng trán kim loại, vung đại phi tiêu bốn cánh tím huyền bí.',
    primary: '#9b5cff', secondary: '#241246', gem: '#ff66d9', trail: '#c08bff',
    scale: 1.28, attackReach: 104, arcDeg: 123, moveSpeed: 246, attackCooldown: 0.420, maxHp: 222, damage: 31, dashCooldown: 1.49, cameraZoom: 0.935, xpToReach: 365,
    traits: { ...BASE_TRAITS, hairStyle: 'spiky', hairColor: '#372e6d', headgear: 'scarf', cloak: 'scarfTrail', aura: 'fangs' },
  },
  {
    index: 6, name: 'Spark Pugilist', title: 'Quyền Sư Lôi Quang', shape: 'brawler', weapon: 'foxFlame',
    description: 'Võ sĩ lang tộc bờm tóc vàng rực, găng tay tụ điện lôi quang và đuôi sói cuộn tia sét.',
    primary: '#ffd147', secondary: '#593310', gem: '#9cf5ff', trail: '#ffe478',
    scale: 1.34, attackReach: 110, arcDeg: 126, moveSpeed: 248, attackCooldown: 0.415, maxHp: 258, damage: 37, dashCooldown: 1.46, cameraZoom: 0.922, xpToReach: 500,
    traits: { ...BASE_TRAITS, hairStyle: 'wildMane', hairColor: '#ffea94', ears: 'wolfEars', tail: 'catTail', cloak: 'shortCape', aura: 'sparkle' },
  },
  {
    index: 7, name: 'Crimson Ronin', title: 'Lãng Khách Hỏa Đao', shape: 'samurai', weapon: 'katana',
    description: 'Kiếm khách samurai giáp lá đỏ thắm, búi tóc chiến binh và lưỡi katana rực ánh anh đào.',
    primary: '#ff4f68', secondary: '#45142a', gem: '#ffe3ad', trail: '#ff8ea2',
    scale: 1.40, attackReach: 117, arcDeg: 129, moveSpeed: 249, attackCooldown: 0.410, maxHp: 298, damage: 44, dashCooldown: 1.43, cameraZoom: 0.909, xpToReach: 660,
    traits: { ...BASE_TRAITS, hairStyle: 'samuraiTop', hairColor: '#24101f', headgear: 'samuraiHelm', cloak: 'shortCape', aura: 'petal' },
  },
  {
    index: 8, name: 'Starlight Idol', title: 'Tinh Linh Âm Sư', shape: 'idol', weapon: 'crystalStaff',
    description: 'Ngôi sao tinh tú tóc hai chùm bồng bềnh, đôi cánh tinh linh trong suốt và quyền trượng nốt nhạc.',
    primary: '#72d6ff', secondary: '#2b2878', gem: '#ff96e3', trail: '#b7ecff',
    scale: 1.46, attackReach: 124, arcDeg: 132, moveSpeed: 250, attackCooldown: 0.405, maxHp: 342, damage: 51, dashCooldown: 1.40, cameraZoom: 0.896, xpToReach: 850,
    traits: { ...BASE_TRAITS, hairStyle: 'twintails', hairColor: '#b3f2ff', headgear: 'ribbon', wings: 'moth', aura: 'orbitMotes', orbitingMotes: true },
  },
  {
    index: 9, name: 'Arcane Magus', title: 'Đại Pháp Sư Huyền Bí', shape: 'mage', weapon: 'spellGrimoire',
    description: 'Đại pháp sư mũ nhọn cổ điển, ma đạo thư lơ lửng cùng vòng cổ tự pha lê xoay quanh cơ thể.',
    primary: '#8f9cff', secondary: '#27206b', gem: '#8cffec', trail: '#b8c3ff',
    scale: 1.52, attackReach: 131, arcDeg: 135, moveSpeed: 251, attackCooldown: 0.400, maxHp: 390, damage: 59, dashCooldown: 1.37, cameraZoom: 0.883, xpToReach: 1070,
    traits: { ...BASE_TRAITS, hairStyle: 'twinDrill', hairColor: '#d9c4ff', headgear: 'wizardHat', cloak: 'wizardCloak', aura: 'orbitMotes', orbitingMotes: true },
  },

  // ── Arc III: Tinh Anh Thánh Đường (Cấp 11–15) ────────────────────────────────
  {
    index: 10, name: 'Silver Blader', title: 'Bạch Ngân Kiếm Cơ', shape: 'fencer', weapon: 'knightSword',
    description: 'Nữ kỵ sĩ tóc bạc buộc cao, áo choàng thêu kim tuyến và khiên ánh sáng hộ mệnh song hành.',
    primary: '#9fe6ff', secondary: '#1d446e', gem: '#ff96d1', trail: '#d6f5ff',
    scale: 1.58, attackReach: 138, arcDeg: 138, moveSpeed: 252, attackCooldown: 0.395, maxHp: 444, damage: 68, dashCooldown: 1.34, cameraZoom: 0.870, xpToReach: 1320,
    traits: { ...BASE_TRAITS, hairStyle: 'ponytail', hairColor: '#edf5ff', headgear: 'circlet', cloak: 'heroCape', aura: 'sparkle', shield: true },
  },
  {
    index: 11, name: 'Cyber Gunblade', title: 'Đặc Vụ Súng Kiếm', shape: 'cyber', weapon: 'twinRevolverBlades',
    description: 'Chiến binh tương lai đeo kính ngắm công nghệ neon và cặp súng kiếm plasma công phá tầm xa.',
    primary: '#30f2d8', secondary: '#0f364b', gem: '#ff52a8', trail: '#7affea',
    scale: 1.64, attackReach: 145, arcDeg: 141, moveSpeed: 254, attackCooldown: 0.390, maxHp: 504, damage: 78, dashCooldown: 1.31, cameraZoom: 0.857, xpToReach: 1605,
    traits: { ...BASE_TRAITS, hairStyle: 'swept', hairColor: '#253159', headgear: 'visor', cloak: 'scarfTrail', aura: 'sparkle' },
  },
  {
    index: 12, name: 'Frost Valkyrie', title: 'Nữ Thần Băng Giá', shape: 'valkyrie', weapon: 'valkyrieLance',
    description: 'Chiến thần băng tuyết mái tóc dài ánh ngọc, đôi cánh lông vũ sương giá và ngọn thương xoắn.',
    primary: '#86ccff', secondary: '#1a2f6e', gem: '#ffffff', trail: '#bfe8ff',
    scale: 1.70, attackReach: 152, arcDeg: 144, moveSpeed: 255, attackCooldown: 0.386, maxHp: 570, damage: 89, dashCooldown: 1.28, cameraZoom: 0.844, xpToReach: 1930,
    traits: { ...BASE_TRAITS, hairStyle: 'longFlow', hairColor: '#e0f6ff', headgear: 'tiara', wings: 'lightFeather', cloak: 'heroCape', aura: 'cloud' },
  },
  {
    index: 13, name: 'Blood Kensei', title: 'Kiếm Thánh Huyết Nguyệt', shape: 'kensei', weapon: 'odachi',
    description: 'Kiếm thánh đeo mặt nạ quỷ oni cài bên thái dương, vung đại thái đao odachi dài thẫm sắc hoa hồng.',
    primary: '#ff427b', secondary: '#420d27', gem: '#ffdd88', trail: '#ff7aa8',
    scale: 1.76, attackReach: 160, arcDeg: 147, moveSpeed: 256, attackCooldown: 0.382, maxHp: 642, damage: 101, dashCooldown: 1.25, cameraZoom: 0.831, xpToReach: 2295,
    traits: { ...BASE_TRAITS, hairStyle: 'samuraiTop', hairColor: '#ffe0e5', headgear: 'oniMask', cloak: 'heroCape', aura: 'petal' },
  },
  {
    index: 14, name: 'Holy Paladin', title: 'Thánh Kỵ Sĩ Hoàng Kim', shape: 'holyKnight', weapon: 'holySword',
    description: 'Thánh kỵ sĩ giáp trụ vàng ròng, đôi cánh thiên sứ rực sáng và thanh thánh kiếm chói lòa.',
    primary: '#ffd166', secondary: '#5e4314', gem: '#9ff5ff', trail: '#ffe9a8',
    scale: 1.82, attackReach: 168, arcDeg: 150, moveSpeed: 257, attackCooldown: 0.378, maxHp: 720, damage: 114, dashCooldown: 1.22, cameraZoom: 0.818, xpToReach: 2700,
    traits: { ...BASE_TRAITS, hairStyle: 'swept', hairColor: '#fff2b8', headgear: 'holyHelm', wings: 'lightFeather', cloak: 'heroCape', aura: 'sparkle', shield: true },
  },

  // ── Arc IV: Ma Vực & Thâm Uyên (Cấp 16–20) ──────────────────────────────────
  {
    index: 15, name: 'Phantom Reaper', title: 'Tử Thần Lưỡi Hái', shape: 'reaper', weapon: 'scythe',
    description: 'Tử thần áo choàng mũ trùm tím thẫm, đôi cánh dơi ma mị và lưỡi hái trăng khuyết cắt đứt không gian.',
    primary: '#9e62ff', secondary: '#22144a', gem: '#8ef9ff', trail: '#c7a4ff',
    scale: 1.88, attackReach: 176, arcDeg: 153, moveSpeed: 258, attackCooldown: 0.374, maxHp: 805, damage: 128, dashCooldown: 1.19, cameraZoom: 0.805, xpToReach: 3150,
    traits: { ...BASE_TRAITS, hairStyle: 'bob', hairColor: '#d9cfff', headgear: 'reaperHood', cloak: 'hoodedCloak', wings: 'tinyBat', aura: 'mist' },
  },
  {
    index: 16, name: 'Nine-Tail Empress', title: 'Cửu Vĩ Yêu Hồ', shape: 'kitsuneEmpress', weapon: 'foxFlame',
    description: 'Nữ hoàng hồ ly chín đuôi tỏa ánh hào quang hồ hỏa, trang phục cung đình rực rỡ cùng ngọc bội xoay quanh.',
    primary: '#ff8a4d', secondary: '#5e1a2a', gem: '#ff66d9', trail: '#ffb87a',
    scale: 1.94, attackReach: 184, arcDeg: 156, moveSpeed: 259, attackCooldown: 0.370, maxHp: 896, damage: 143, dashCooldown: 1.16, cameraZoom: 0.792, xpToReach: 3650,
    traits: { ...BASE_TRAITS, hairStyle: 'longFlow', hairColor: '#fff0d9', ears: 'catEars', tail: 'nineTail', headgear: 'tiara', cloak: 'royalMantle', aura: 'flame', orbitingMotes: true },
  },
  {
    index: 17, name: 'Abyssal Berserker', title: 'Cuồng Chiến Vực Sâu', shape: 'demon', weapon: 'eclipseGreatsword',
    description: 'Ác ma chiến thần cặp sừng cong uy mãnh, cánh ác long xé gió và đại kiếm khổng lồ mang lõi hắc ám.',
    primary: '#e83e72', secondary: '#2e0b2b', gem: '#ffd166', trail: '#ff6b98',
    scale: 2.00, attackReach: 192, arcDeg: 159, moveSpeed: 260, attackCooldown: 0.366, maxHp: 994, damage: 159, dashCooldown: 1.13, cameraZoom: 0.779, xpToReach: 4200,
    traits: { ...BASE_TRAITS, hairStyle: 'wildMane', hairColor: '#3a1b47', ears: 'demonHorns', wings: 'dragonWing', tail: 'impTail', cloak: 'heroCape', aura: 'fangs' },
  },
  {
    index: 18, name: 'Chrono Alchemist', title: 'Thời Không Thuật Sư', shape: 'sage', weapon: 'astralChakram',
    description: 'Thuật sư thời gian tóc xoắn quý tộc, luân xa tinh không phát sáng và vòng ma pháp cổ đại hộ thể.',
    primary: '#52e3ff', secondary: '#1d2664', gem: '#ffe480', trail: '#9bf2ff',
    scale: 2.06, attackReach: 200, arcDeg: 162, moveSpeed: 261, attackCooldown: 0.362, maxHp: 1100, damage: 176, dashCooldown: 1.10, cameraZoom: 0.766, xpToReach: 4800,
    traits: { ...BASE_TRAITS, hairStyle: 'twinDrill', hairColor: '#b8fff3', headgear: 'halo', cloak: 'wizardCloak', aura: 'orbitMotes', orbitingMotes: true },
  },
  {
    index: 19, name: 'Eclipse Warlord', title: 'Ma Đế Nhật Thực', shape: 'overlord', weapon: 'eclipseGreatsword',
    description: 'Ma đế mái tóc hai sắc bạc tím, vương miện hắc ngọc và đại kiếm nhật thực áp đảo toàn chiến trường.',
    primary: '#c952ff', secondary: '#240f4a', gem: '#ff4f7d', trail: '#e28cff',
    scale: 2.12, attackReach: 208, arcDeg: 165, moveSpeed: 262, attackCooldown: 0.358, maxHp: 1215, damage: 194, dashCooldown: 1.07, cameraZoom: 0.753, xpToReach: 5460,
    traits: { ...BASE_TRAITS, hairStyle: 'splitDual', hairColor: '#f2e8ff', headgear: 'crown', ears: 'demonHorns', wings: 'dragonWing', cloak: 'royalMantle', aura: 'mist' },
  },

  // ── Arc V: Long Hồn & Thánh Dực (Cấp 21–25) ─────────────────────────────────
  {
    index: 20, name: 'Emerald Dragonkin', title: 'Long Tộc Ngọc Bích', shape: 'dragon', weapon: 'dragonFang',
    description: 'Hậu duệ thánh long vảy ngọc bích, sừng rồng phát quang, cánh rộng sải và thanh nanh rồng uy lực.',
    primary: '#6eff7a', secondary: '#144c3a', gem: '#ffe98a', trail: '#a8ffaa',
    scale: 2.18, attackReach: 217, arcDeg: 168, moveSpeed: 263, attackCooldown: 0.355, maxHp: 1340, damage: 213, dashCooldown: 1.04, cameraZoom: 0.740, xpToReach: 6180,
    traits: { ...BASE_TRAITS, hairStyle: 'wildMane', hairColor: '#baffbf', ears: 'dragonHorns', tail: 'dragonTail', wings: 'dragonWing', aura: 'flame' },
  },
  {
    index: 21, name: 'Azure Shogun', title: 'Thương Long Tướng Quân', shape: 'shogun', weapon: 'odachi',
    description: 'Đại tướng quân giáp rồng xanh lam, áo choàng hoàng tộc bay lộng và thanh thái đao trảm phong.',
    primary: '#4da6ff', secondary: '#132863', gem: '#7affeb', trail: '#8ac8ff',
    scale: 2.24, attackReach: 226, arcDeg: 171, moveSpeed: 264, attackCooldown: 0.352, maxHp: 1475, damage: 233, dashCooldown: 1.01, cameraZoom: 0.727, xpToReach: 6960,
    traits: { ...BASE_TRAITS, hairStyle: 'samuraiTop', hairColor: '#d9ecff', headgear: 'samuraiHelm', ears: 'dragonHorns', cloak: 'royalMantle', aura: 'sparkle' },
  },
  {
    index: 22, name: 'Phoenix Seraph', title: 'Thiên Sứ Phượng Hoàng', shape: 'phoenix', weapon: 'phoenixHalberd',
    description: 'Thiên sứ phượng hoàng mang vòng hào quang mặt trời, cánh lông lửa rực cháy và đại kích phượng hoàng.',
    primary: '#ff9d3b', secondary: '#6e1c24', gem: '#fff7d6', trail: '#ffcf6b',
    scale: 2.30, attackReach: 235, arcDeg: 174, moveSpeed: 265, attackCooldown: 0.349, maxHp: 1620, damage: 254, dashCooldown: 0.98, cameraZoom: 0.714, xpToReach: 7810,
    traits: { ...BASE_TRAITS, hairStyle: 'celestialCrown', hairColor: '#fff0c2', headgear: 'halo', ears: 'phoenixCrest', tail: 'phoenixTail', wings: 'flameFeather', aura: 'flame' },
  },
  {
    index: 23, name: 'Valkyrie Prime', title: 'Thánh Nữ Chiến Thần', shape: 'valkyrie', weapon: 'valkyrieLance',
    description: 'Thủ lĩnh chiến thần giáp vàng bạch kim, đôi cánh năng lượng thiên giới, khiên ánh sáng và thánh thương.',
    primary: '#ffd670', secondary: '#523414', gem: '#69f2ff', trail: '#fff2b0',
    scale: 2.36, attackReach: 244, arcDeg: 177, moveSpeed: 266, attackCooldown: 0.346, maxHp: 1775, damage: 276, dashCooldown: 0.95, cameraZoom: 0.701, xpToReach: 8730,
    traits: { ...BASE_TRAITS, hairStyle: 'ponytail', hairColor: '#ffffff', headgear: 'halo', wings: 'energyWings', cloak: 'heroCape', aura: 'sparkle', shield: true },
  },
  {
    index: 24, name: 'Chaos Dragoon', title: 'Hỗn Mang Long Đế', shape: 'dragon', weapon: 'dragonFang',
    description: 'Long đế hỗn mang mái tóc hai màu đỏ hồng, áo choàng đế vương và ngọn lửa rồng cuồng nộ.',
    primary: '#ff4896', secondary: '#381242', gem: '#66f7ff', trail: '#ff8ec0',
    scale: 2.42, attackReach: 253, arcDeg: 180, moveSpeed: 267, attackCooldown: 0.343, maxHp: 1940, damage: 299, dashCooldown: 0.92, cameraZoom: 0.688, xpToReach: 9720,
    traits: { ...BASE_TRAITS, hairStyle: 'splitDual', hairColor: '#ff9ee8', ears: 'dragonHorns', wings: 'dragonWing', tail: 'dragonTail', cloak: 'royalMantle', aura: 'flame' },
  },

  // ── Arc VI: Thần Thoại Vũ Trụ (Cấp 26–30) ──────────────────────────────────
  {
    index: 25, name: 'Nebula Empress', title: 'Tinh Vân Nữ Hoàng', shape: 'celestial', weapon: 'astralChakram',
    description: 'Nữ hoàng tinh vân tóc suối dài lấp lánh ngân hà, luân xa thiên thể và những vì sao xoay quanh.',
    primary: '#b388ff', secondary: '#261868', gem: '#9efaff', trail: '#dbc2ff',
    scale: 2.48, attackReach: 262, arcDeg: 183, moveSpeed: 268, attackCooldown: 0.340, maxHp: 2120, damage: 324, dashCooldown: 0.90, cameraZoom: 0.675, xpToReach: 10790,
    traits: { ...BASE_TRAITS, hairStyle: 'divineCascade', hairColor: '#e8d4ff', headgear: 'tiara', wings: 'energyWings', tail: 'starTail', cloak: 'royalMantle', aura: 'galaxy', orbitingMotes: true },
  },
  {
    index: 26, name: 'Void Monarch', title: 'Hư Không Ma Đế', shape: 'overlord', weapon: 'scythe',
    description: 'Chúa tể hư không tóc bạch kim tương phản áo choàng đêm đen, lưỡi hái phá vỡ thực tại.',
    primary: '#7357ff', secondary: '#171042', gem: '#ff4ad4', trail: '#ab94ff',
    scale: 2.54, attackReach: 271, arcDeg: 186, moveSpeed: 269, attackCooldown: 0.337, maxHp: 2310, damage: 350, dashCooldown: 0.88, cameraZoom: 0.662, xpToReach: 11940,
    traits: { ...BASE_TRAITS, hairStyle: 'splitDual', hairColor: '#ffffff', headgear: 'crown', ears: 'godCrown', wings: 'dragonWing', cloak: 'royalMantle', aura: 'mist' },
  },
  {
    index: 27, name: 'Solar Archon', title: 'Thái Dương Thánh Đế', shape: 'phoenix', weapon: 'phoenixHalberd',
    description: 'Thánh đế thái dương khoác giáp hoàng kim rực cháy, hào quang vĩnh cửu và kích phượng hoàng chói lọi.',
    primary: '#ffbb47', secondary: '#5b2210', gem: '#9ef9ff', trail: '#ffe48f',
    scale: 2.60, attackReach: 280, arcDeg: 189, moveSpeed: 270, attackCooldown: 0.334, maxHp: 2515, damage: 378, dashCooldown: 0.86, cameraZoom: 0.649, xpToReach: 13170,
    traits: { ...BASE_TRAITS, hairStyle: 'celestialCrown', hairColor: '#fff8d4', headgear: 'halo', ears: 'phoenixCrest', wings: 'flameFeather', tail: 'phoenixTail', cloak: 'royalMantle', aura: 'flame' },
  },
  {
    index: 28, name: 'Astral Messiah', title: 'Tinh Tú Đấng Sáng Thế', shape: 'celestial', weapon: 'starBreaker',
    description: 'Đấng sáng thế ánh sao xanh lam, đôi cánh ánh sáng thiên cầu và thanh đại kiếm phá sao khổng lồ.',
    primary: '#4ce8ff', secondary: '#172968', gem: '#ff8ae6', trail: '#b8f7ff',
    scale: 2.66, attackReach: 290, arcDeg: 192, moveSpeed: 271, attackCooldown: 0.331, maxHp: 2735, damage: 408, dashCooldown: 0.84, cameraZoom: 0.635, xpToReach: 14480,
    traits: { ...BASE_TRAITS, hairStyle: 'divineCascade', hairColor: '#d9fbff', headgear: 'halo', ears: 'godCrown', wings: 'energyWings', tail: 'starTail', cloak: 'royalMantle', aura: 'galaxy', orbitingMotes: true },
  },
  {
    index: 29, name: 'Neon Sovereign', title: 'Tối Thượng Thần Anime', shape: 'god', weapon: 'cosmic',
    description: 'Đỉnh cao tối thượng cấp 30: thân thể khổng lồ tỏa sáng ngân hà, vương miện thiên cầu, sáu cánh năng lượng và thần khí vũ trụ.',
    primary: '#ff62e6', secondary: '#281a70', gem: '#a6fdff', trail: '#ffffff',
    scale: 2.72, attackReach: 300, arcDeg: 196, moveSpeed: 272, attackCooldown: 0.328, maxHp: 2980, damage: 440, dashCooldown: 0.82, cameraZoom: 0.620, xpToReach: 15880,
    traits: { ...BASE_TRAITS, hairStyle: 'divineCascade', hairColor: '#ffffff', headgear: 'crown', ears: 'godCrown', wings: 'energyWings', tail: 'starTail', cloak: 'royalMantle', aura: 'galaxy', orbitingMotes: true },
  },
];

export function getEvolution(tier: number): EvolutionTier {
  return EVOLUTIONS[Math.max(0, Math.min(EVOLUTIONS.length - 1, Math.floor(tier)))]!;
}

export function evolutionBanner(tier: number): string {
  const evo = getEvolution(tier);
  return `${evo.name} — ${evo.title}`;
}

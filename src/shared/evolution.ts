/** The 12 evolution tiers. Purely descriptive — balances live in balance.ts. */

export type CharacterShape =
  | 'slime'
  | 'cat'
  | 'fox'
  | 'knight'
  | 'mage'
  | 'samurai'
  | 'angel'
  | 'reaper'
  | 'demon'
  | 'mecha'
  | 'dragon'
  | 'neon';

export type WeaponKind =
  | 'paw'
  | 'trident'
  | 'flameAxe'
  | 'longsword'
  | 'starWand'
  | 'katana'
  | 'holyStaff'
  | 'scythe'
  | 'greatsword'
  | 'plasma'
  | 'halberd'
  | 'cosmic';

export interface EvolutionTier {
  index: number;
  name: string;
  title: string;
  shape: CharacterShape;
  weapon: WeaponKind;
  description: string;
  /** Armor / body signature color. */
  primary: string;
  /** Deep shade used for under-layers. */
  secondary: string;
  /** Gem / eye highlight. */
  gem: string;
  /** Slash trail tint. */
  trail: string;
}

export const EVOLUTIONS: ReadonlyArray<EvolutionTier> = [
  {
    index: 0, name: 'Mochi Slime', title: 'Slime Ú Béo', shape: 'slime', weapon: 'paw',
    description: 'Cục slime béo tròn với đôi mắt long lanh và móng vuốt bé xíu. Khởi đầu của mọi huyền thoại.',
    primary: '#7df06a', secondary: '#1f5c46', gem: '#fff3a0', trail: '#b8ff7a',
  },
  {
    index: 1, name: 'Kitty Imp', title: 'Mèo Quỷ', shape: 'cat', weapon: 'trident',
    description: 'Mèo con tai nhọn, đuôi uốn éo và cây đinh ba ánh vàng tinh nghịch.',
    primary: '#ffb347', secondary: '#6b3a1f', gem: '#fff7c2', trail: '#ffd166',
  },
  {
    index: 2, name: 'Fox Spirit', title: 'Hồ Ly Lửa', shape: 'fox', weapon: 'flameAxe',
    description: 'Hồ ly chín đuôi tinh quái, tai lửa và rìu trăng lưỡi liềm rực cháy.',
    primary: '#ff8a4c', secondary: '#6e1c24', gem: '#ffe08a', trail: '#ffb05c',
  },
  {
    index: 3, name: 'Chibi Knight', title: 'Hiệp Sĩ Nhí', shape: 'knight', weapon: 'longsword',
    description: 'Hiệp sĩ tí hon mũ giáp bóng loáng, khiên tinh thể và thanh kiếm ánh bình minh.',
    primary: '#82bcff', secondary: '#263d78', gem: '#c9ecff', trail: '#8fd0ff',
  },
  {
    index: 4, name: 'Star Mage', title: 'Pháp Sư Sao', shape: 'mage', weapon: 'starWand',
    description: 'Mũ phù thủy sao băng, áo choàng tím lấp lánh và đũa phép ngôi sao vàng.',
    primary: '#b48bff', secondary: '#3a2378', gem: '#ffe66d', trail: '#c9a8ff',
  },
  {
    index: 5, name: 'Chibi Samurai', title: 'Samurai Nhí', shape: 'samurai', weapon: 'katana',
    description: 'Nón lá nhỏ xinh, giáp lá đỏ thắm và lưỡi katana dài vươn ánh hồng.',
    primary: '#ff6b8a', secondary: '#45143c', gem: '#ffe3ad', trail: '#ff8fb0',
  },
  {
    index: 6, name: 'Cherub Angel', title: 'Thiên Thần Nhí', shape: 'angel', weapon: 'holyStaff',
    description: 'Thiên thần bụ bẫm với đôi cánh lông trắng, vầng hào quang và trượng thánh quyền trượng.',
    primary: '#ffe08a', secondary: '#7a5a1c', gem: '#fffbe6', trail: '#fff0b8',
  },
  {
    index: 7, name: 'Cute Reaper', title: 'Tử Thần Nhỏ', shape: 'reaper', weapon: 'scythe',
    description: 'Tử thần tí hon mũ trùm băng giá, vai pha lê và lưỡi hái trăng bạc vĩ đại.',
    primary: '#9ee9ff', secondary: '#1d4470', gem: '#f0fdff', trail: '#b6f5ff',
  },
  {
    index: 8, name: 'Imp Demon', title: 'Tiểu Ma Vương', shape: 'demon', weapon: 'greatsword',
    description: 'Tiểu ma vương sừng đỏ, cánh dơi nhỏ và đại kiếm dung nham khổng lồ.',
    primary: '#ff5c7a', secondary: '#430a25', gem: '#ffb347', trail: '#ff6c9c',
  },
  {
    index: 9, name: 'Mecha Buddy', title: 'Robot Chibi', shape: 'mecha', weapon: 'plasma',
    description: 'Robot tí hon giáp cơ khí bo tròn, ăng-ten phát sáng và lưỡi plasma khổng lồ.',
    primary: '#5ce9ff', secondary: '#23324e', gem: '#ffb84d', trail: '#7ff4ff',
  },
  {
    index: 10, name: 'Baby Dragon', title: 'Rồng Con', shape: 'dragon', weapon: 'halberd',
    description: 'Rồng con vảy ngọc, sừng thiên giới, đuôi gai và kích rồng trăng lưỡi liềm.',
    primary: '#85ffe3', secondary: '#16466b', gem: '#ffe98a', trail: '#b2fff4',
  },
  {
    index: 11, name: 'Neon God', title: 'Thần Neon', shape: 'neon', weapon: 'cosmic',
    description: 'Thần thể ánh sáng tinh vân, vương miện tinh thể và đại kiếm vũ trụ vô tận.',
    primary: '#ff62e6', secondary: '#281a70', gem: '#a6fdff', trail: '#ffffff',
  },
];

export function getEvolution(tier: number): EvolutionTier {
  return EVOLUTIONS[Math.max(0, Math.min(EVOLUTIONS.length - 1, Math.floor(tier)))]!;
}

export function evolutionBanner(tier: number): string {
  const evo = getEvolution(tier);
  return `${evo.name} — ${evo.title}`;
}

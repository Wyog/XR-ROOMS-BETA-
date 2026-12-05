import type {
  CatalogItemDef,
  CustomAccentShape,
  CustomBaseShape,
  CustomDecorationSpec,
  CustomPatternStyle,
  FinishSwatch,
  PlacedObjectData,
} from './types';

export const DEFAULT_ROOM_CODE = 'NOVA';

export const PEER_AVATAR_COLORS = [
  '#4F8CFF',
  '#FF6B6B',
  '#38D9A9',
  '#FFD166',
  '#C77DFF',
  '#FF9F1C',
];

export const FINISH_SWATCHES: FinishSwatch[] = [
  {id: 'cobalt', label: 'Cobalt', hex: '#4F8CFF'},
  {id: 'coral', label: 'Coral', hex: '#FF6B6B'},
  {id: 'mint', label: 'Mint', hex: '#38D9A9'},
  {id: 'amber', label: 'Amber', hex: '#FFB703'},
  {id: 'violet', label: 'Violet', hex: '#9B5DE5'},
  {id: 'cyan', label: 'Neon', hex: '#00F5D4'},
  {id: 'pearl', label: 'Pearl', hex: '#EDEFF5'},
  {id: 'obsidian', label: 'Obsidian', hex: '#2B2F3A'},
];

export const CUSTOM_BASE_SHAPES: Array<{id: CustomBaseShape; label: string}> = [
  {id: 'crystal', label: 'Crystal'},
  {id: 'pedestal', label: 'Pedestal'},
  {id: 'vase', label: 'Sculpt Vase'},
  {id: 'totem', label: 'Totem'},
  {id: 'arch', label: 'Portal Arch'},
  {id: 'orbiter', label: 'Orbiter'},
];

export const CUSTOM_ACCENT_SHAPES: Array<{
  id: CustomAccentShape;
  label: string;
}> = [
  {id: 'halo', label: 'Dual Halo'},
  {id: 'ring', label: 'Ring'},
  {id: 'crown', label: 'Crown'},
  {id: 'spikes', label: 'Fins'},
  {id: 'wings', label: 'Wings'},
  {id: 'none', label: 'Clean'},
];

export const CUSTOM_PATTERNS: Array<{id: CustomPatternStyle; label: string}> = [
  {id: 'nebula', label: 'Nebula'},
  {id: 'grid', label: 'Holo Grid'},
  {id: 'stripes', label: 'Stripes'},
  {id: 'solid', label: 'Smooth'},
];

export const DEFAULT_CUSTOM_SPEC: CustomDecorationSpec = {
  label: 'Prism Relic',
  baseShape: 'crystal',
  accentShape: 'halo',
  pattern: 'nebula',
  glowIntensity: 0.75,
  spinSpeed: 0.8,
};

export const CATALOG_ITEMS: CatalogItemDef[] = [
  {
    id: 'lamp',
    name: 'Holo Lamp',
    category: 'Decor',
    icon: 'lightbulb',
    description: 'Tap to toggle warm/neon ambient glow.',
    defaultColor: '#FFB703',
    defaultScale: 1,
    surfacePreference: 'horizontal',
  },
  {
    id: 'arcade',
    name: 'Mini Arcade',
    category: 'Interactive',
    icon: 'sports_esports',
    description: 'Animated pixel CRT cabinet. Tap to play!',
    defaultColor: '#4F8CFF',
    defaultScale: 1,
    surfacePreference: 'horizontal',
  },
  {
    id: 'speaker',
    name: 'Vinyl Deck',
    category: 'Interactive',
    icon: 'album',
    description: 'Spinning turntable with procedural lo-fi audio.',
    defaultColor: '#FF6B6B',
    defaultScale: 1,
    surfacePreference: 'horizontal',
  },
  {
    id: 'plant',
    name: 'Bonsai Dome',
    category: 'Decor',
    icon: 'park',
    description: 'Glass terrarium with sculpted bonsai tree.',
    defaultColor: '#38D9A9',
    defaultScale: 1,
    surfacePreference: 'horizontal',
  },
  {
    id: 'globe',
    name: 'Holo Globe',
    category: 'Interactive',
    icon: 'public',
    description: 'Gyroscopic planetarium. Tap to boost orbit.',
    defaultColor: '#00F5D4',
    defaultScale: 1,
    surfacePreference: 'horizontal',
  },
  {
    id: 'chair',
    name: 'Lounge Chair',
    category: 'Furniture',
    icon: 'chair',
    description: 'Sculpted digital accent chair for your floor.',
    defaultColor: '#9B5DE5',
    defaultScale: 1,
    surfacePreference: 'horizontal',
  },
  {
    id: 'neonframe',
    name: 'Neon Frame',
    category: 'Decor',
    icon: 'wallpaper',
    description: 'Wall or desk neon art frame. Tap to pulse.',
    defaultColor: '#00F5D4',
    defaultScale: 1,
    surfacePreference: 'wall',
  },
  {
    id: 'toy',
    name: 'Bounce Orb',
    category: 'Play',
    icon: 'toys',
    description: 'Multiplayer gyro toy — tap with friends!',
    defaultColor: '#FF6B6B',
    defaultScale: 1,
    surfacePreference: 'any',
  },
];

export const CUSTOM_ITEM_DEF: CatalogItemDef = {
  id: 'custom',
  name: 'Custom Decor',
  category: 'Custom',
  icon: 'auto_fix_high',
  description: 'User-crafted procedural 3D decoration.',
  defaultColor: '#00F5D4',
  defaultScale: 1,
  surfacePreference: 'horizontal',
};

export function getCatalogItem(
  id: string,
  customLabel?: string
): CatalogItemDef {
  if (id === 'custom') {
    return {
      ...CUSTOM_ITEM_DEF,
      name: customLabel || CUSTOM_ITEM_DEF.name,
    };
  }
  return CATALOG_ITEMS.find((item) => item.id === id) ?? CATALOG_ITEMS[0];
}

export function createStarterRoomObjects(): PlacedObjectData[] {
  const now = Date.now();
  return [
    {
      id: 'starter-lamp-1',
      itemId: 'lamp',
      position: [-0.36, 0.78, -1.02],
      quaternion: [0, 0, 0, 1],
      scale: 1,
      color: '#FFB703',
      active: true,
      variant: 0,
      surfaceLabel: 'table',
      updatedBy: 'Room Host',
      updatedAt: now,
    },
    {
      id: 'starter-globe-1',
      itemId: 'globe',
      position: [0.34, 0.78, -1.04],
      quaternion: [0, 0, 0, 1],
      scale: 1,
      color: '#00F5D4',
      active: true,
      variant: 0,
      surfaceLabel: 'table',
      updatedBy: 'Room Host',
      updatedAt: now,
    },
    {
      id: 'starter-toy-1',
      itemId: 'toy',
      position: [0.0, 0.78, -0.96],
      quaternion: [0, 0, 0, 1],
      scale: 1,
      color: '#FF6B6B',
      active: false,
      variant: 0,
      surfaceLabel: 'table',
      updatedBy: 'Room Host',
      updatedAt: now,
    },
  ];
}

export function createCommunityLoftObjects(): PlacedObjectData[] {
  const now = Date.now();
  return [
    {
      id: 'loft-custom-1',
      itemId: 'custom',
      position: [-0.28, 0.78, -1.05],
      quaternion: [0, 0, 0, 1],
      scale: 1.05,
      color: '#9B5DE5',
      active: true,
      variant: 0,
      surfaceLabel: 'table',
      updatedBy: 'AriaXR',
      updatedAt: now,
      customSpec: {
        label: 'Astral Prism',
        baseShape: 'crystal',
        accentShape: 'halo',
        pattern: 'nebula',
        glowIntensity: 0.9,
        spinSpeed: 0.85,
      },
    },
    {
      id: 'loft-custom-2',
      itemId: 'custom',
      position: [0.32, 0.78, -1.05],
      quaternion: [0, 0, 0, 1],
      scale: 0.95,
      color: '#00F5D4',
      active: true,
      variant: 1,
      surfaceLabel: 'table',
      updatedBy: 'AriaXR',
      updatedAt: now,
      customSpec: {
        label: 'Cyber Portal',
        baseShape: 'arch',
        accentShape: 'ring',
        pattern: 'grid',
        glowIntensity: 0.8,
        spinSpeed: 0.6,
      },
    },
    {
      id: 'loft-speaker-1',
      itemId: 'speaker',
      position: [0.02, 0.78, -0.98],
      quaternion: [0, 0, 0, 1],
      scale: 1,
      color: '#FF6B6B',
      active: false,
      variant: 0,
      surfaceLabel: 'table',
      updatedBy: 'AriaXR',
      updatedAt: now,
    },
  ];
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function generateDefaultPlayerName(): string {
  const adjectives = [
    'Neon',
    'Pixel',
    'Holo',
    'Cosmo',
    'Luna',
    'Echo',
    'Nova',
    'Vibe',
  ];
  const nouns = ['Fox', 'Owl', 'Lynx', 'Koi', 'Jay', 'Puma', 'Wren', 'Panda'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  return `${adj}${noun}`;
}

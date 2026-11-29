// Tidefall Isles — tuned constants: the world box, the eight block kinds, the palette and the tide clock.
// Everything that a designer would want to change without touching the simulation lives here.

export const WORLD = {
  size: 72,        // columns on each side (x and z)
  height: 40,      // blocks from seabed to sky
  chunk: 24,       // meshing chunk footprint
  seaLow: 5.0,     // tide height at low water
  seaHigh: 12.8,   // tide height at high water
  period: 180,     // one full tide cycle, seconds (~3 minutes)
};

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  SOIL: 2,
  SAND: 3,
  ROCK: 4,
  WOOD: 5,
  LEAF: 6,
  CORAL: 7,
  PEARL: 8,
};

export const BLOCKS = {
  [BLOCK.GRASS]: { name: 'Grass', soft: false, color: 0x7fae4e, top: 'grassTop', side: 'grassSide', bottom: 'soil' },
  [BLOCK.SOIL]:  { name: 'Soil',  soft: true,  color: 0x7a5535, top: 'soil', side: 'soil', bottom: 'soil' },
  [BLOCK.SAND]:  { name: 'Sand',  soft: true,  color: 0xe8cd93, top: 'sand', side: 'sand', bottom: 'sand' },
  [BLOCK.ROCK]:  { name: 'Rock',  soft: false, color: 0x8b8f8c, top: 'rock', side: 'rock', bottom: 'rock' },
  [BLOCK.WOOD]:  { name: 'Driftwood', soft: false, color: 0x9a6b41, top: 'woodTop', side: 'woodSide', bottom: 'woodTop' },
  [BLOCK.LEAF]:  { name: 'Palm leaf', soft: false, color: 0x4f9a58, top: 'leaf', side: 'leaf', bottom: 'leaf' },
  [BLOCK.CORAL]: { name: 'Coral', soft: false, color: 0xf07f6a, top: 'coral', side: 'coral', bottom: 'coral' },
  [BLOCK.PEARL]: { name: 'Tide-pearl', soft: false, color: 0xf3edff, top: 'pearl', side: 'pearl', bottom: 'pearl' },
};

// Hotbar order: six placeable kinds. Leaf and pearl are collectibles, not building stock.
export const HOTBAR = [BLOCK.SAND, BLOCK.SOIL, BLOCK.WOOD, BLOCK.GRASS, BLOCK.ROCK, BLOCK.CORAL];

export const START_STOCK = {
  [BLOCK.SAND]: 14,
  [BLOCK.SOIL]: 8,
  [BLOCK.WOOD]: 10,
  [BLOCK.GRASS]: 5,
  [BLOCK.ROCK]: 6,
  [BLOCK.CORAL]: 3,
};

export const PALETTE = {
  skyTop: 0x64bcc8,
  skyHorizon: 0xffe3b4,
  fog: 0xcbe7dc,
  sun: 0xfff1cf,
  seaShallow: 0x58cbbd,
  seaDeep: 0x126d78,
  seaFoam: 0xd8fbf0,
  sand: 0xf2d9a4,
  coral: 0xff7d5c,
  pearl: 0xfbf6e8,
  ink: 0x07272c,
};

export const PLAYER = {
  speed: 5.4,
  swimSpeed: 3.4,
  jump: 8.6,
  gravity: 26,
  width: 0.62,
  height: 1.76,
  eye: 1.58,
  reach: 6.2,
  maxAir: 18,
  maxHealth: 1,
};

export const PEARLS_TO_WIN = 6;

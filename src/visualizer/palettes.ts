// Hardcoded fallback (used before server config loads, or if fetch fails)
const FALLBACK: Record<string, string[]> = {
  neon: ['#ff0080', '#ff4500', '#ffff00', '#00ff80', '#00ffff', '#8000ff'],
  ocean: ['#001f5b', '#003f8a', '#0066cc', '#0099ff', '#66ccff', '#ccf0ff'],
  fire: ['#1a0000', '#800000', '#cc3300', '#ff6600', '#ff9900', '#ffcc00'],
  forest: ['#001a00', '#003300', '#006600', '#009900', '#33cc33', '#99ff66'],
  synthwave: ['#2d0057', '#5500a8', '#cc00ff', '#ff00cc', '#ff6699', '#ffccff'],
  mono: ['#111111', '#333333', '#666666', '#999999', '#cccccc', '#ffffff'],
};

// Runtime store — replaced by server data on app init
let _palettes: Record<string, string[]> = { ...FALLBACK };

export type PaletteName = keyof typeof FALLBACK;

export function initPalettes(data: Record<string, string[]>): void {
  _palettes = { ...FALLBACK, ...data };
}

export function getPalette(name: string): string[] {
  return [...(_palettes[name] ?? _palettes['neon'] ?? [])];
}

export function getPaletteNames(): string[] {
  return Object.keys(_palettes);
}

// For backwards compat (Sidebar uses Object.keys(PALETTES))
export const PALETTES = new Proxy({} as Record<PaletteName, string[]>, {
  get(_t, key: string) { return _palettes[key]; },
  ownKeys() { return Object.keys(_palettes); },
  has(_t, key: string) { return key in _palettes; },
  getOwnPropertyDescriptor(_t, key: string) {
    return { enumerable: true, configurable: true, writable: false, value: _palettes[key] };
  },
});

export const DEFAULT_PALETTE: PaletteName = 'neon';

export const PALETTES = {
  neon: ['#ff0080', '#ff4500', '#ffff00', '#00ff80', '#00ffff', '#8000ff'],
  ocean: ['#001f5b', '#003f8a', '#0066cc', '#0099ff', '#66ccff', '#ccf0ff'],
  fire: ['#1a0000', '#800000', '#cc3300', '#ff6600', '#ff9900', '#ffcc00'],
  forest: ['#001a00', '#003300', '#006600', '#009900', '#33cc33', '#99ff66'],
  synthwave: ['#2d0057', '#5500a8', '#cc00ff', '#ff00cc', '#ff6699', '#ffccff'],
  mono: ['#111111', '#333333', '#666666', '#999999', '#cccccc', '#ffffff'],
} as const;

export type PaletteName = keyof typeof PALETTES;

export function getPalette(name: PaletteName): string[] {
  return [...PALETTES[name]];
}

export const DEFAULT_PALETTE: PaletteName = 'neon';

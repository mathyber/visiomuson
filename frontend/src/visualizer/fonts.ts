import { buildFontTextHint } from '@shared/fontTextHint.js';

export interface FontDef {
  label: string;
  family: string;
  source: 'system' | 'builtin' | 'google';
  builtinFile?: string;   // filename inside /public/fonts/
  googleCssUrl?: string;  // Google Fonts CSS URL
}

export const FONTS: FontDef[] = [
  // ── System ────────────────────────────────────────────────
  { label: 'Arial',           family: 'Arial',           source: 'system' },
  { label: 'Impact',          family: 'Impact',           source: 'system' },
  { label: 'Georgia',         family: 'Georgia',          source: 'system' },
  { label: 'Times New Roman', family: 'Times New Roman',  source: 'system' },
  { label: 'Courier New',     family: 'Courier New',      source: 'system' },
  { label: 'Verdana',         family: 'Verdana',          source: 'system' },
  { label: 'Trebuchet MS',    family: 'Trebuchet MS',     source: 'system' },

  // ── Built-in (place .woff2 files in /public/fonts/ — see FONTS.md) ──
  // { label: 'Bebas Neue',  family: 'Bebas Neue',  source: 'builtin', builtinFile: 'BebasNeue-Regular.woff2' },
  // { label: 'Oswald',      family: 'Oswald',      source: 'builtin', builtinFile: 'Oswald-Regular.woff2' },
  // { label: 'Montserrat',  family: 'Montserrat',  source: 'builtin', builtinFile: 'Montserrat-Regular.woff2' },

  // ── Google Fonts ──────────────────────────────────────────
  { label: 'Roboto',           family: 'Roboto',           source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Roboto&display=swap' },
  { label: 'Open Sans',        family: 'Open Sans',        source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Open+Sans&display=swap' },
  { label: 'Lato',             family: 'Lato',             source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Lato&display=swap' },
  { label: 'Poppins',          family: 'Poppins',          source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Poppins&display=swap' },
  { label: 'Raleway',          family: 'Raleway',          source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Raleway&display=swap' },
  { label: 'Playfair Display', family: 'Playfair Display', source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Playfair+Display&display=swap' },
  { label: 'Quicksand',        family: 'Quicksand',        source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Quicksand&display=swap' },
  { label: 'Abril Fatface',    family: 'Abril Fatface',    source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Abril+Fatface&display=swap' },
  { label: 'Pacifico',         family: 'Pacifico',         source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Pacifico&display=swap' },
  { label: 'Orbitron',         family: 'Orbitron',         source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Orbitron&display=swap' },
  { label: 'Press Start 2P',   family: 'Press Start 2P',   source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap' },
  { label: 'Dancing Script',   family: 'Dancing Script',   source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Dancing+Script&display=swap' },
  { label: 'Noto Sans Symbols', family: 'Noto Sans Symbols', source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Symbols&display=swap' },
  { label: 'Noto Sans Symbols 2', family: 'Noto Sans Symbols 2', source: 'google', googleCssUrl: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Symbols+2&display=swap' },
];

export function getFontDef(family: string): FontDef | undefined {
  return FONTS.find(f => f.family === family);
}

export const RENDER_FALLBACK_FONTS = ['Segoe UI Symbol', 'Roboto', 'Noto Sans Symbols', 'Noto Sans Symbols 2'] as const;

export function collectLayerText(layers: Array<{ layerType?: string; text?: string }>): string {
  let out = '';
  for (const layer of layers) {
    if (layer.layerType !== 'text') continue;
    if (typeof layer.text !== 'string' || layer.text.length === 0) continue;
    out += layer.text;
  }
  return out;
}

export function buildGoogleFontCssRequestUrl(baseUrl: string, textHint = ''): string {
  const mergedText = buildFontTextHint(textHint);
  return `${baseUrl}&text=${encodeURIComponent(mergedText)}`;
}

/** Extract the first woff2 URL for a requested family from Google Fonts CSS. */
export function parseWoff2Url(css: string, family?: string): string | null {
  if (family) {
    const blocks = css.split('@font-face');
    for (const block of blocks) {
      const braceEnd = block.indexOf('}');
      if (braceEnd === -1) continue;
      const content = block.slice(0, braceEnd);
      if (!content.includes(`'${family}'`) && !content.includes(`"${family}"`)) continue;
      const m = content.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/);
      if (m) return m[1];
    }
  }
  const match = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/);
  return match ? match[1] : null;
}

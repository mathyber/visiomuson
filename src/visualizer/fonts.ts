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
];

export function getFontDef(family: string): FontDef | undefined {
  return FONTS.find(f => f.family === family);
}

/** Extract the latin-subset woff2 URL from a Google Fonts CSS response.
 *  Google Fonts returns multiple @font-face blocks (cyrillic-ext, cyrillic,
 *  latin-ext, latin). We want latin; falling back to the first URL found. */
export function parseWoff2Url(css: string): string | null {
  const latinMatch = css.match(/\/\* latin \*\/[\s\S]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/);
  if (latinMatch) return latinMatch[1];
  const match = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/);
  return match ? match[1] : null;
}

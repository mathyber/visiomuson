import { buildFontTextHint } from '@shared/fontTextHint.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';

export interface FontDef {
  label: string;
  family: string;
  source: 'builtin' | 'google';
  builtinFile?: string;   // filename inside /public/fonts/
  googleCssUrl?: string;  // Google Fonts CSS URL
}

export const FONTS: FontDef[] = [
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

export interface CustomFontEntry {
  id: string;
  family: string;
  label: string;
  fileUrl: string;
  licenseType?: string;
}

export interface CustomFontsResponse {
  library: CustomFontEntry[];
  mine: CustomFontEntry[];
}

const CUSTOM_FONT_PREFIXES = ['af_', 'uf_'];

function isCustomFontFamily(family: string): boolean {
  return CUSTOM_FONT_PREFIXES.some(prefix => family.startsWith(prefix));
}

let customFontsPromise: Promise<CustomFontsResponse> | null = null;

/** Lets a component that already fetched /api/fonts share the result with the render paths. */
export function primeCustomFonts(response: CustomFontsResponse): void {
  customFontsPromise = Promise.resolve(response);
}

function loadCustomFonts(): Promise<CustomFontsResponse> {
  if (!customFontsPromise) {
    customFontsPromise = fetch('/api/fonts', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : { library: [], mine: [] }))
      .catch(() => ({ library: [], mine: [] })) as Promise<CustomFontsResponse>;
  }
  return customFontsPromise;
}

/** Resolves an admin/user-uploaded font family (prefixed `af_`/`uf_`) to its file URL. */
export async function resolveCustomFontUrl(family: string): Promise<string | null> {
  if (!isCustomFontFamily(family)) return null;
  const { library, mine } = await loadCustomFonts();
  const found = library.find(f => f.family === family) ?? mine.find(f => f.family === family);
  return found ? found.fileUrl : null;
}

export const RENDER_FALLBACK_FONTS = ['Roboto', 'Noto Sans Symbols', 'Noto Sans Symbols 2'] as const;

export function collectLayerText(layers: Array<{ modules?: { type: string; enabled: boolean }[]; text?: string; cues?: Array<{ text: string }> }>): string {
  let out = '';
  for (const layer of layers) {
    const gt = resolveGeneratorType(layer);
    if (gt === 'text') {
      if (typeof layer.text === 'string' && layer.text.length > 0) out += layer.text;
    } else if (gt === 'subtitles') {
      for (const cue of layer.cues ?? []) out += cue.text;
    }
  }
  return out;
}

export function buildGoogleFontCssRequestUrl(baseUrl: string, textHint = ''): string {
  const mergedText = buildFontTextHint(textHint);
  return `${baseUrl}&text=${encodeURIComponent(mergedText)}`;
}

/** Extract the first font URL for a requested family from Google Fonts CSS. */
export function parseWoff2Url(css: string, family?: string): string | null {
  if (family) {
    const blocks = css.split('@font-face');
    for (const block of blocks) {
      const braceEnd = block.indexOf('}');
      if (braceEnd === -1) continue;
      const content = block.slice(0, braceEnd);
      if (!content.includes(`'${family}'`) && !content.includes(`"${family}"`)) continue;
      const m = content.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/);
      if (m) return m[1];
    }
  }
  const match = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/);
  return match ? match[1] : null;
}

import { GlobalFonts } from '@napi-rs/canvas';
import { buildFontTextHint } from '@shared/fontTextHint.js';
import { existsSync } from 'node:fs';

/** Google Fonts CSS URL by family name (mirrors frontend fonts list). */
const GOOGLE_FONTS: Record<string, string> = {
  'Roboto': 'https://fonts.googleapis.com/css2?family=Roboto&display=swap',
  'Open Sans': 'https://fonts.googleapis.com/css2?family=Open+Sans&display=swap',
  'Lato': 'https://fonts.googleapis.com/css2?family=Lato&display=swap',
  'Poppins': 'https://fonts.googleapis.com/css2?family=Poppins&display=swap',
  'Raleway': 'https://fonts.googleapis.com/css2?family=Raleway&display=swap',
  'Playfair Display': 'https://fonts.googleapis.com/css2?family=Playfair+Display&display=swap',
  'Quicksand': 'https://fonts.googleapis.com/css2?family=Quicksand&display=swap',
  'Abril Fatface': 'https://fonts.googleapis.com/css2?family=Abril+Fatface&display=swap',
  'Pacifico': 'https://fonts.googleapis.com/css2?family=Pacifico&display=swap',
  'Orbitron': 'https://fonts.googleapis.com/css2?family=Orbitron&display=swap',
  'Press Start 2P': 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap',
  'Dancing Script': 'https://fonts.googleapis.com/css2?family=Dancing+Script&display=swap',
  'Noto Sans Symbols': 'https://fonts.googleapis.com/css2?family=Noto+Sans+Symbols&display=swap',
  'Noto Sans Symbols 2': 'https://fonts.googleapis.com/css2?family=Noto+Sans+Symbols+2&display=swap',
};

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

const loaded = new Set<string>();
const RENDER_FALLBACK_FONTS = ['Segoe UI Symbol', 'Roboto', 'Noto Sans Symbols', 'Noto Sans Symbols 2'] as const;

function tryRegisterWindowsSegoeSymbol(): void {
  const windowsFontPath = 'C:\\Windows\\Fonts\\seguisym.ttf';
  if (!existsSync(windowsFontPath)) return;
  if (GlobalFonts.has('Segoe UI Symbol')) return;
  GlobalFonts.registerFromPath(windowsFontPath, 'Segoe UI Symbol');
}

/**
 * Extract the first woff2 URL from the @font-face block that declares the given family.
 * When `text=` is used, Google may inject fallback fonts for unsupported scripts.
 * Those blocks declare a different family name and must be skipped.
 */
function parseWoff2UrlForFamily(css: string, family: string): string | null {
  const blocks = css.split('@font-face');
  for (const block of blocks) {
    const braceEnd = block.indexOf('}');
    if (braceEnd === -1) continue;
    const content = block.slice(0, braceEnd);
    if (!content.includes(`'${family}'`) && !content.includes(`"${family}"`)) continue;
    const m = content.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/);
    if (m) return m[1];
  }
  return null;
}

/** Download and register a Google Font into @napi-rs/canvas's GlobalFonts. */
async function loadGoogleFont(family: string, textHint: string): Promise<void> {
  const cssUrl = GOOGLE_FONTS[family];
  if (!cssUrl) return;

  // Force Google Fonts to return a single file for the requested character set.
  const url = `${cssUrl}&text=${encodeURIComponent(textHint)}`;

  const css = await fetch(url, {
    headers: { 'User-Agent': UA },
  }).then(r => r.text());

  const woff2Url = parseWoff2UrlForFamily(css, family);
  if (!woff2Url) return;

  const buf = await fetch(woff2Url).then(r => r.arrayBuffer());
  GlobalFonts.register(Buffer.from(buf), family);
}

/**
 * Ensure all Google Fonts referenced by text layers are registered
 * in @napi-rs/canvas's GlobalFonts before rendering begins.
 */
export async function preloadFonts(layers: Array<{ layerType?: string; fontFamily?: string; text?: string }>): Promise<void> {
  tryRegisterWindowsSegoeSymbol();
  if (GlobalFonts.has('Segoe UI Symbol')) loaded.add('Segoe UI Symbol');

  const families = new Set<string>();
  let extraText = '';

  for (const layer of layers) {
    if (layer.layerType === 'text' && layer.fontFamily) {
      families.add(layer.fontFamily);
      if (typeof layer.text === 'string' && layer.text.length > 0) {
        extraText += layer.text;
      }
    }
  }

  for (const family of RENDER_FALLBACK_FONTS) {
    families.add(family);
  }

  const textHint = buildFontTextHint(extraText);

  await Promise.all(
    [...families]
      .filter(f => !loaded.has(f) && f in GOOGLE_FONTS)
      .map(f =>
        loadGoogleFont(f, textHint)
          .then(() => { loaded.add(f); })
          .catch(() => { /* use system fallback */ }),
      ),
  );
}

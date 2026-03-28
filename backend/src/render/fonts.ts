import { GlobalFonts } from '@napi-rs/canvas';

/** Google Fonts CSS URL by family name — mirrors the frontend fonts list */
const GOOGLE_FONTS: Record<string, string> = {
  'Roboto':           'https://fonts.googleapis.com/css2?family=Roboto&display=swap',
  'Open Sans':        'https://fonts.googleapis.com/css2?family=Open+Sans&display=swap',
  'Lato':             'https://fonts.googleapis.com/css2?family=Lato&display=swap',
  'Poppins':          'https://fonts.googleapis.com/css2?family=Poppins&display=swap',
  'Raleway':          'https://fonts.googleapis.com/css2?family=Raleway&display=swap',
  'Playfair Display': 'https://fonts.googleapis.com/css2?family=Playfair+Display&display=swap',
  'Quicksand':        'https://fonts.googleapis.com/css2?family=Quicksand&display=swap',
  'Abril Fatface':    'https://fonts.googleapis.com/css2?family=Abril+Fatface&display=swap',
  'Pacifico':         'https://fonts.googleapis.com/css2?family=Pacifico&display=swap',
  'Orbitron':         'https://fonts.googleapis.com/css2?family=Orbitron&display=swap',
  'Press Start 2P':   'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap',
  'Dancing Script':   'https://fonts.googleapis.com/css2?family=Dancing+Script&display=swap',
};

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

const loaded = new Set<string>();

/**
 * Characters we want available in every server-loaded font.
 * The Google Fonts `text=` parameter returns a single woff2 file that covers
 * exactly these characters from all scripts the font supports — so Latin digits
 * and Cyrillic are both included in one file with no subset splitting.
 */
const PRELOAD_TEXT = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  '0123456789',
  ' .,!?-:;()\'"@#$%&+=/<>',
  // Cyrillic А–Я, а–я, Ёё
  'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя',
  '–—…«»№',
].join('');

/**
 * Extract the first woff2 URL from the @font-face block that declares the given family.
 * When `text=` is used, Google may inject fallback fonts for unsupported scripts —
 * those blocks declare a *different* family name and must be skipped.
 */
function parseWoff2UrlForFamily(css: string, family: string): string | null {
  // Split into @font-face blocks, find the one(s) for our family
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
async function loadGoogleFont(family: string): Promise<void> {
  const cssUrl = GOOGLE_FONTS[family];
  if (!cssUrl) return;

  // Use text= to get a single woff2 containing both Latin and Cyrillic glyphs.
  // This avoids the subset-splitting problem where Latin and Cyrillic end up in
  // separate files that can't both be registered under the same family name.
  const url = `${cssUrl}&text=${encodeURIComponent(PRELOAD_TEXT)}`;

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
export async function preloadFonts(layers: Array<{ layerType?: string; fontFamily?: string }>): Promise<void> {
  const families = new Set<string>();
  for (const layer of layers) {
    if (layer.layerType === 'text' && layer.fontFamily) {
      families.add(layer.fontFamily);
    }
  }

  // Always register Roboto as a Cyrillic fallback so that fonts without Cyrillic
  // glyphs (Pacifico, Orbitron, etc.) fall through to it instead of showing squares.
  families.add('Roboto');

  await Promise.all(
    [...families]
      .filter(f => !loaded.has(f) && f in GOOGLE_FONTS)
      .map(f =>
        loadGoogleFont(f)
          .then(() => { loaded.add(f); })
          .catch(() => { /* use system fallback */ }),
      ),
  );
}

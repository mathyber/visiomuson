import { buildFontTextHint } from '@shared/fontTextHint.js';
import { buildGoogleFontCssRequestUrl, getFontDef, parseWoff2Url, resolveCustomFontUrl } from './fonts.js';

const loaded = new Set<string>();
const loading = new Map<string, Promise<void>>();
const loadedCharsByFamily = new Map<string, Set<string>>();

function hasAllChars(family: string, chars: string): boolean {
  const loadedChars = loadedCharsByFamily.get(family);
  if (!loadedChars) return false;
  for (const ch of chars) {
    if (!loadedChars.has(ch)) return false;
  }
  return true;
}

function markCharsLoaded(family: string, chars: string): void {
  let set = loadedCharsByFamily.get(family);
  if (!set) {
    set = new Set<string>();
    loadedCharsByFamily.set(family, set);
  }
  for (const ch of chars) set.add(ch);
}

/** Load a font by family name into document.fonts (main thread only). */
export async function ensureFont(family: string, textHint = ''): Promise<void> {
  const mergedTextHint = buildFontTextHint(textHint);

  if (loaded.has(family) && hasAllChars(family, mergedTextHint)) return;
  if (loading.has(family)) {
    await loading.get(family);
    if (loaded.has(family) && hasAllChars(family, mergedTextHint)) return;
  }

  const font = getFontDef(family);
  const customUrl = font ? null : await resolveCustomFontUrl(family);
  if (!font && !customUrl) {
    loaded.add(family);
    markCharsLoaded(family, mergedTextHint);
    return;
  }

  const work = (async () => {
    try {
      let src: string | null = customUrl;
      if (font?.source === 'builtin' && font.builtinFile) {
        src = `/fonts/${font.builtinFile}`;
      } else if (font?.source === 'google' && font.googleCssUrl) {
        const cssUrl = buildGoogleFontCssRequestUrl(font.googleCssUrl, mergedTextHint);
        const css = await fetch(cssUrl).then(r => r.text());
        src = parseWoff2Url(css, font.family);
      }
      if (src) {
        const face = new FontFace(family, `url(${src})`);
        await face.load();
        document.fonts.add(face);
        await document.fonts.load(`16px "${family}"`);
      }
      loaded.add(family);
      markCharsLoaded(family, mergedTextHint);
    } catch {
      // silently fall back to system font
      loaded.add(family);
      markCharsLoaded(family, mergedTextHint);
    }
  })();

  loading.set(family, work);
  try { await work; } finally { loading.delete(family); }
}

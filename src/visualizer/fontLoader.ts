import { getFontDef, parseWoff2Url } from './fonts.js';

const loaded = new Set<string>();
const loading = new Map<string, Promise<void>>();

/** Load a font by family name into document.fonts (main thread only). */
export async function ensureFont(family: string): Promise<void> {
  if (loaded.has(family)) return;
  if (loading.has(family)) return loading.get(family);

  const font = getFontDef(family);
  if (!font || font.source === 'system') {
    loaded.add(family);
    return;
  }

  const work = (async () => {
    try {
      let src: string | null = null;
      if (font.source === 'builtin' && font.builtinFile) {
        src = `/fonts/${font.builtinFile}`;
      } else if (font.source === 'google' && font.googleCssUrl) {
        const css = await fetch(font.googleCssUrl).then(r => r.text());
        src = parseWoff2Url(css);
      }
      if (src) {
        const face = new FontFace(font.family, `url(${src})`);
        await face.load();
        document.fonts.add(face);
        await document.fonts.load(`16px "${font.family}"`);
      }
      loaded.add(family);
    } catch {
      // silently fall back to system font
      loaded.add(family);
    }
  })();

  loading.set(family, work);
  try { await work; } finally { loading.delete(family); }
}

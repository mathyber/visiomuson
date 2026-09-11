export type DecodedCover = { bitmap: ImageBitmap; width: number; height: number };

/** `fetch` + `createImageBitmap` — same decode path AiSandboxRunner's `loadImageBitmap` uses for
 * AI-effect image params; a built-in effect has no host bridge to do this for it (see CLAUDE.md's
 * Case A image note), so 'trackinfo'-category effects (CoverRevealEffect and friends) share this
 * decode+cache instead of each re-implementing it. */
async function loadImageBitmap(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob);
}

/** Owns the async decode/cache for one `type:'image'` cover-art param. `ensure()` is the
 * synchronous per-frame call from `draw()` — it kicks off a decode when the url changes and
 * returns the cover once ready, or null while loading/absent/failed (callers fall back to their
 * own placeholder in all those cases). `warmUp()` is the same decode, awaited, for local export's
 * preroll so the first exported frames don't bake in that placeholder. */
export class CoverImageLoader {
  private url: string | null = null;
  private state: DecodedCover | 'loading' | 'error' | null = null;

  ensure(url: string | null): DecodedCover | null {
    if (url !== this.url) {
      this.url = url;
      if (this.state && this.state !== 'loading' && this.state !== 'error') this.state.bitmap.close();
      this.state = null;
      if (url) {
        this.state = 'loading';
        loadImageBitmap(url)
          .then((bitmap) => {
            if (this.url === url) this.state = { bitmap, width: bitmap.width, height: bitmap.height };
          })
          .catch(() => {
            if (this.url === url) this.state = 'error';
          });
      }
    }
    return this.state && this.state !== 'loading' && this.state !== 'error' ? this.state : null;
  }

  async warmUp(url: string | null): Promise<void> {
    if (!url) return;
    this.url = url;
    this.state = 'loading';
    try {
      const bitmap = await loadImageBitmap(url);
      if (this.url === url) this.state = { bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      if (this.url === url) this.state = 'error';
    }
  }

  dispose(): void {
    if (this.state && this.state !== 'loading' && this.state !== 'error') this.state.bitmap.close();
    this.state = null;
    this.url = null;
  }
}

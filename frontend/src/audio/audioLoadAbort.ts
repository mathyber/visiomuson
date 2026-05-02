/** Thrown by `AudioSourceManager.loadUrl` / `loadFile` when a newer load or `stopAll` superseded this one. */
export function isSupersededAudioLoad(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

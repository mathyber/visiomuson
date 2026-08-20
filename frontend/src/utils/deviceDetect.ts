const MOBILE_UA_RE = /Android|iPhone|iPod|iPad|IEMobile|Windows Phone|BlackBerry|Opera Mini/i;

/** True on phones/tablets regardless of viewport width, so a wide mobile viewport (landscape,
 * split-screen) still gets mobile styling instead of falling back to the desktop layout.
 * Falls back to pointer/hover media features for iPadOS, which reports a desktop User-Agent
 * by default. */
export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (MOBILE_UA_RE.test(navigator.userAgent)) return true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  }
  return false;
}

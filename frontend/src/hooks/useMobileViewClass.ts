import { useEffect } from 'react';
import { isMobileDevice } from '../utils/deviceDetect.js';

const MOBILE_VIEW_QUERY = '(max-width: 500px)';

/** Keeps `<html>.mobile-view` in sync with viewport width and device type, so mobile CSS reacts
 * to either signal instead of just window width (e.g. a phone in landscape still gets it). */
export function useMobileViewClass(): void {
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_VIEW_QUERY);
    const deviceIsMobile = isMobileDevice();
    const update = () => {
      document.documentElement.classList.toggle('mobile-view', deviceIsMobile || mql.matches);
    };
    update();
    mql.addEventListener('change', update);
    return () => {
      mql.removeEventListener('change', update);
      document.documentElement.classList.remove('mobile-view');
    };
  }, []);
}

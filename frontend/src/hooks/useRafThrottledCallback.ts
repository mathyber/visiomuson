import { useCallback, useEffect, useRef } from 'react';

/**
 * Coalesces rapid-fire calls (e.g. native color-picker drag `input` events) to at most
 * one per animation frame, always using the latest args. Keeps the main thread free between
 * frames so the browser's own picker UI stays smooth instead of fighting expensive React
 * state commits on every pixel of drag.
 */
export function useRafThrottledCallback<Args extends unknown[]>(
  callback: (...args: Args) => void,
): (...args: Args) => void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const rafIdRef = useRef<number | null>(null);
  const latestArgsRef = useRef<Args | null>(null);

  useEffect(() => () => {
    if (rafIdRef.current != null) cancelAnimationFrame(rafIdRef.current);
  }, []);

  return useCallback((...args: Args) => {
    latestArgsRef.current = args;
    if (rafIdRef.current != null) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      if (latestArgsRef.current) callbackRef.current(...latestArgsRef.current);
    });
  }, []);
}

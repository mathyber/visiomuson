import { useCallback, useEffect, useRef } from 'react';
import type { Layer, ProcessorChainFields } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
import type { AspectRatio } from '../components/CanvasArea.js';

export type VisualSnapshot = {
  layers: Layer[];
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  aspectRatio: AspectRatio;
  cropToDefaultRatio: boolean;
  transform: EffectTransform;
  processing: ProcessorChainFields;
};

interface Params {
  snapshot: VisualSnapshot;
  historyMax: number;
}

export function useVisualHistory({ snapshot, historyMax }: Params) {
  const historyRef = useRef<VisualSnapshot[]>([snapshot]);
  const historyIdxRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDirtyRef = useRef(false);
  const isFirstDebounceRef = useRef(true);

  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const h = historyRef.current;
      const idx = historyIdxRef.current;
      const last = h[idx];
      if (!(last &&
        last.layers === snapshot.layers &&
        last.backgroundColor === snapshot.backgroundColor &&
        last.sensitivity === snapshot.sensitivity &&
        last.smoothing === snapshot.smoothing &&
        last.aspectRatio === snapshot.aspectRatio &&
        last.cropToDefaultRatio === snapshot.cropToDefaultRatio &&
        last.transform === snapshot.transform &&
        last.processing === snapshot.processing
      )) {
        h.splice(idx + 1);
        h.push(snapshot);
        if (h.length > historyMax) h.splice(0, h.length - historyMax);
        historyIdxRef.current = h.length - 1;
      }
      if (!isFirstDebounceRef.current) {
        isDirtyRef.current = true;
      } else {
        isFirstDebounceRef.current = false;
      }
    }, 400);
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    snapshot.layers,
    snapshot.backgroundColor,
    snapshot.sensitivity,
    snapshot.smoothing,
    snapshot.aspectRatio,
    snapshot.cropToDefaultRatio,
    snapshot.transform,
    snapshot.processing,
    historyMax,
  ]);

  const markDirty = useCallback(() => {
    isDirtyRef.current = true;
  }, []);

  const markPristine = useCallback(() => {
    isDirtyRef.current = false;
  }, []);

  const resetForExternalState = useCallback(() => {
    historyRef.current = [];
    historyIdxRef.current = 0;
    isDirtyRef.current = false;
    isFirstDebounceRef.current = true;
  }, []);

  const undo = useCallback((applySnapshot: (state: VisualSnapshot) => void) => {
    const h = historyRef.current;
    const idx = historyIdxRef.current;
    if (idx < 1) return;
    historyIdxRef.current = idx - 1;
    applySnapshot(h[idx - 1]);
  }, []);

  const redo = useCallback((applySnapshot: (state: VisualSnapshot) => void) => {
    const h = historyRef.current;
    const idx = historyIdxRef.current;
    if (idx >= h.length - 1) return;
    historyIdxRef.current = idx + 1;
    applySnapshot(h[idx + 1]);
  }, []);

  return {
    debounceTimerRef,
    isDirtyRef,
    markDirty,
    markPristine,
    resetForExternalState,
    undo,
    redo,
  };
}

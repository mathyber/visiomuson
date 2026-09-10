import { useEffect, useRef, type RefObject } from 'react';
import type { Layer } from '../api/client.js';

interface Handlers {
  handlePlayPause: () => void;
  handleFullscreen: () => void;
  handleRecordToggle: () => void;
  handleUndo: () => void;
  handleRedo: () => void;
  handleGlobalSave: () => void | Promise<void>;
  handleAutoSave: () => void | Promise<void>;
  handleLayerCopy: (layer: Layer) => void;
  handleLayerRemove: (id: string) => void;
  /** Nudge the active layer by a delta in reference-frame pixels (see App.tsx's
   * `handleActiveLayerNudge`), not raw `offsetX`/`offsetY` units. */
  handleLayerNudge: (dxPx: number, dyPx: number) => void;
}

interface Params {
  handlers: Handlers;
  layers: Layer[];
  activeLayerId: string | null;
  isDirtyRef: RefObject<boolean>;
  isUnloadBlockedRef?: RefObject<boolean>;
}

export function useEditorHotkeys({
  handlers,
  layers,
  activeLayerId,
  isDirtyRef,
  isUnloadBlockedRef,
}: Params) {
  const handlersRef = useRef(handlers);
  const activeLayerRef = useRef<{ layers: Layer[]; activeLayerId: string | null }>({
    layers,
    activeLayerId,
  });

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    activeLayerRef.current = { layers, activeLayerId };
  }, [layers, activeLayerId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isInputFocused =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement;
      const h = handlersRef.current;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        h.handleGlobalSave();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (e.shiftKey) {
          h.handleRedo();
        } else {
          h.handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
        e.preventDefault();
        h.handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
        e.preventDefault();
        const { layers: ls, activeLayerId: aid } = activeLayerRef.current;
        const layer = ls.find((l) => l.id === aid);
        if (layer) h.handleLayerCopy(layer);
        return;
      }

      if (isInputFocused) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          h.handlePlayPause();
          break;
        case 'KeyF':
          h.handleFullscreen();
          break;
        case 'KeyR':
          h.handleRecordToggle();
          break;
        case 'Delete': {
          const { activeLayerId: aid } = activeLayerRef.current;
          if (aid) h.handleLayerRemove(aid);
          break;
        }
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          const { activeLayerId: aid } = activeLayerRef.current;
          if (!aid) break;
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.code === 'ArrowLeft' ? -step : e.code === 'ArrowRight' ? step : 0;
          const dy = e.code === 'ArrowUp' ? -step : e.code === 'ArrowDown' ? step : 0;
          h.handleLayerNudge(dx, dy);
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      handlersRef.current.handleAutoSave();
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current && !isUnloadBlockedRef?.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirtyRef, isUnloadBlockedRef]);
}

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
}

interface Params {
  handlers: Handlers;
  layers: Layer[];
  activeLayerId: string | null;
  isDirtyRef: RefObject<boolean>;
}

export function useEditorHotkeys({
  handlers,
  layers,
  activeLayerId,
  isDirtyRef,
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
        e.preventDefault();
        h.handleUndo();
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
          const { layers: ls, activeLayerId: aid } = activeLayerRef.current;
          if (aid && ls.length > 1) h.handleLayerRemove(aid);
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
      if (!isDirtyRef.current) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirtyRef]);
}

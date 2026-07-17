import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

export type LocalRenderPhase =
  | 'preparing'
  | 'preroll'
  | 'rendering'
  | 'audio'
  | 'finalizing';

/** Description of how the finished file became available to the user. */
export type LocalRenderResult =
  | { kind: 'saved'; fileName: string }
  | { kind: 'downloaded'; fileName: string };

export type LocalRenderState =
  | { phase: 'idle' }
  | {
      phase: 'rendering';
      framesEncoded: number;
      totalFrames: number;
      stage: LocalRenderPhase;
      etaSec?: number;
    }
  | { phase: 'done'; result: LocalRenderResult }
  | { phase: 'cancelled' }
  | { phase: 'error'; message: string; detail?: string };

interface RenderStatusCtx {
  localRenderState: LocalRenderState;
  setLocalRenderState: (state: LocalRenderState) => void;
  resetLocalRender: () => void;
  registerLocalCancel: (cancel: (() => void) | null) => void;
  cancelLocalRender: () => void;
  registerLocalRetry: (retry: (() => void) | null) => void;
  retryLocalRender: () => void;
  canRetryLocalRender: boolean;
}

const RenderStatusContext = createContext<RenderStatusCtx>({
  localRenderState: { phase: 'idle' },
  setLocalRenderState: () => {},
  resetLocalRender: () => {},
  registerLocalCancel: () => {},
  cancelLocalRender: () => {},
  registerLocalRetry: () => {},
  retryLocalRender: () => {},
  canRetryLocalRender: false,
});

export function RenderStatusProvider({ children }: { children: ReactNode }) {
  const [localRenderState, setLocalRenderState] = useState<LocalRenderState>({ phase: 'idle' });
  const [canRetryLocalRender, setCanRetryLocalRender] = useState(false);
  const localCancelRef = useRef<(() => void) | null>(null);
  const localRetryRef = useRef<(() => void) | null>(null);

  const registerLocalCancel = useCallback((cancel: (() => void) | null) => {
    localCancelRef.current = cancel;
  }, []);

  const cancelLocalRender = useCallback(() => {
    const cancel = localCancelRef.current;
    if (!cancel) return;
    cancel();
  }, []);

  const registerLocalRetry = useCallback((retry: (() => void) | null) => {
    localRetryRef.current = retry;
    setCanRetryLocalRender(retry !== null);
  }, []);

  const retryLocalRender = useCallback(() => {
    const retry = localRetryRef.current;
    if (!retry) return;
    retry();
  }, []);

  const resetLocalRender = useCallback(() => {
    setLocalRenderState({ phase: 'idle' });
  }, []);

  return (
    <RenderStatusContext.Provider value={{
      localRenderState,
      setLocalRenderState,
      resetLocalRender,
      registerLocalCancel,
      cancelLocalRender,
      registerLocalRetry,
      retryLocalRender,
      canRetryLocalRender,
    }}>
      {children}
    </RenderStatusContext.Provider>
  );
}

export const useRenderStatus = () => useContext(RenderStatusContext);

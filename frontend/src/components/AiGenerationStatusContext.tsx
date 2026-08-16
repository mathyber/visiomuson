import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type AiGenerationStatus =
  | { phase: 'busy'; action: 'generate' | 'fix'; attempt: number; maxAttempts: number; step: 'generating' | 'verifying'; label: string }
  | { phase: 'error'; message: string; label: string };

interface AiGenerationStatusCtx {
  /** Keyed by layer id — a generation started for one layer keeps running (and stays visible
   * here) even after the AiEffectPromptSection panel that started it unmounts, e.g. because the
   * user switched to another layer. Without this, the busy indication used to live only in that
   * component's local state and would simply vanish on unmount while the actual async retry loop
   * kept running unseen in the background. */
  statuses: Map<string, AiGenerationStatus>;
  setLayerStatus: (layerId: string, status: AiGenerationStatus | null) => void;
}

const AiGenerationStatusContext = createContext<AiGenerationStatusCtx>({
  statuses: new Map(),
  setLayerStatus: () => {},
});

export function AiGenerationStatusProvider({ children }: { children: ReactNode }) {
  const [statuses, setStatuses] = useState<Map<string, AiGenerationStatus>>(new Map());

  const setLayerStatus = useCallback((layerId: string, status: AiGenerationStatus | null) => {
    setStatuses((prev) => {
      const next = new Map(prev);
      if (status) next.set(layerId, status);
      else next.delete(layerId);
      return next;
    });
  }, []);

  return (
    <AiGenerationStatusContext.Provider value={{ statuses, setLayerStatus }}>
      {children}
    </AiGenerationStatusContext.Provider>
  );
}

export const useAiGenerationStatus = () => useContext(AiGenerationStatusContext);

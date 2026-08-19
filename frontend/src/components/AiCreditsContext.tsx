import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type AiCreditStatus } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.js';

interface AiCreditsCtx {
  /** null until the first fetch resolves, or permanently for admins/users without AI-effects
   * access (both unmetered/ungated — see `tracked` below). */
  status: AiCreditStatus | null;
  /** Re-fetches from GET /ai-effects/credits — use after an attempt whose resulting balance isn't
   * already known (e.g. a failed request, where nothing was returned to read it from). */
  refresh: () => void;
  /** Updates the balance in place from a value the caller already has (a generate/refine
   * response's `creditsRemaining`) — avoids a round-trip for the common successful-call path. */
  applyBalance: (balance: number) => void;
}

const AiCreditsContext = createContext<AiCreditsCtx>({
  status: null,
  refresh: () => {},
  applyBalance: () => {},
});

/**
 * Global, cross-component daily-credit balance for the AI-effects feature (backend
 * aiEffects/credits.ts) — lifted out of AiEffectPromptSection so it can also drive the badge on
 * the topbar user button (TopBar.tsx), not just the prompt panel itself.
 */
export function AiCreditsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const tracked = Boolean(user) && user?.role !== 'admin' && user?.aiEffectsEnabled === true;
  const [status, setStatus] = useState<AiCreditStatus | null>(null);

  const refresh = useCallback(() => {
    api.aiEffects.credits().then(setStatus).catch(() => {});
  }, []);

  const applyBalance = useCallback((balance: number) => {
    setStatus((prev) => (prev ? { ...prev, balance } : prev));
  }, []);

  useEffect(() => {
    if (!tracked) {
      setStatus(null);
      return;
    }
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked]);

  return (
    <AiCreditsContext.Provider value={{ status, refresh, applyBalance }}>
      {children}
    </AiCreditsContext.Provider>
  );
}

export const useAiCredits = () => useContext(AiCreditsContext);

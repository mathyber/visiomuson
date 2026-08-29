import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type PublicAiModel } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.js';

interface AiModelsCtx {
  /** null until the first fetch resolves, or permanently for users without AI-effects access. */
  models: PublicAiModel[] | null;
  refresh: () => void;
}

const AiModelsContext = createContext<AiModelsCtx>({
  models: null,
  refresh: () => {},
});

/**
 * The admin-enabled subset of the AI model catalog (backend aiEffects/modelCatalog.ts) a user can
 * pick from at generation time — lifted into a context (mirrors AiCreditsContext.tsx) so
 * AiEffectPromptSection.tsx and AiProcessorPromptSection.tsx share one fetch instead of each
 * loading it independently.
 */
export function AiModelsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Admins always pass requireAiEffectsAccess server-side regardless of the aiEffectsEnabled flag
  // (auth/middleware.ts) — mirror that here so the picker still loads for them.
  const tracked = Boolean(user) && (user?.role === 'admin' || user?.aiEffectsEnabled === true);
  const [models, setModels] = useState<PublicAiModel[] | null>(null);

  const refresh = useCallback(() => {
    api.aiEffects.models().then(setModels).catch(() => {});
  }, []);

  useEffect(() => {
    if (!tracked) {
      setModels(null);
      return;
    }
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked]);

  return (
    <AiModelsContext.Provider value={{ models, refresh }}>
      {children}
    </AiModelsContext.Provider>
  );
}

export const useAiModels = () => useContext(AiModelsContext);

/** The model to preselect when nothing's been explicitly picked yet — the admin's configured
 * default (PublicAiModel.isDefault) if one is set and still enabled, else the first enabled row. */
export function pickDefaultModelId(models: PublicAiModel[]): string {
  return models.find((m) => m.isDefault)?.id ?? models[0].id;
}

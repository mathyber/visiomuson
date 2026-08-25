import { useState } from 'react';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { Layer } from '../../api/client.js';
import type { EffectCategory, ParamSchema } from '@shared/effects/definitions.js';
import { EFFECT_CATEGORY_ORDER, resolvePaletteColors, type PaletteSpec } from '@shared/effects/registry.js';
import EffectCategoryIconFields from '../EffectCategoryIconFields.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { getPalette } from '../../visualizer/palettes.js';
import { captureAiEffectThumbnail } from './captureAiEffectThumbnail.js';
import { verifyAiEffectCandidate } from './aiEffectVerify.js';
import { bakeParamSchema, valuesFromSchema } from './aiPromptShared.js';
import AiPromptShell, { type AiPromptGenerateResult, type AiPromptFixResult, type AiPromptShellLabels } from './AiPromptShell.js';

const MAX_SAVED_EFFECT_NAME_LENGTH = 80;
const DEFAULT_GLOBAL_EFFECT_ICON = '✨';

interface Props {
  layer: Layer;
  /** Gates the "save as a global effect" option (CLAUDE.md) — admin-only. */
  userRole?: 'user' | 'admin';
  /** Polls the live preview engine for a reason this layer's compiled effect isn't drawing
   * correctly right now. Purely informational — see AiPromptShell's doc comment for why nothing
   * automatic happens in response to this once the user has already seen the effect running. */
  getRuntimeIssue?: () => RuntimeIssue | null;
  onChange: (params: Record<string, unknown>) => void;
  /** Fired once, right after a fresh generation (never a fix — see onGenerated below), with the
   * AI's own suggested default palette for the effect it just produced. The caller decides whether
   * to actually apply it (only if the layer's palette is still on whatever default it already had
   * — see AiEffectLayerPanel.tsx), same gating EffectLayerPanel.tsx uses when switching between
   * hand-written effects. */
  onApplyDefaultPalette?: (spec: PaletteSpec) => void;
}

/**
 * Effect-specific data/persistence wrapper around the shared AiPromptShell (see that file's doc
 * comment for the actual chat-UI/generate-verify-fix-loop behavior) — this file only handles where
 * an effect's prompt/source state lives (`layer.effectParams`, `ai`-prefixed keys) and how "save to
 * library" persists (`api.aiEffects.*`, with a category/icon picker for a global save).
 */
export default function AiEffectPromptSection({ layer, userRole, getRuntimeIssue, onChange, onApplyDefaultPalette }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const currentPrompt = typeof layer.effectParams?.aiPrompt === 'string' ? layer.effectParams.aiPrompt : '';
  const currentSource = typeof layer.effectParams?.aiSource === 'string' ? layer.effectParams.aiSource : '';
  // Earlier fix requests already reflected in currentSource, oldest first — sent along with the
  // next /refine call so the model can avoid quietly undoing an old ask while satisfying a new,
  // unrelated one. previousCode alone shows *what* changed, not *why*.
  const fixHistory = Array.isArray(layer.effectParams?.aiFixHistory)
    ? (layer.effectParams.aiFixHistory as unknown[]).filter((v): v is string => typeof v === 'string')
    : [];
  const promptHadImage = layer.effectParams?.aiPromptHadImage === true;
  // Index-aligned with fixHistory — see Layer.aiProcessorFixHadImage's doc comment (client.ts) for
  // why this is a separate parallel array. Never longer than fixHistory in practice (both only
  // ever get appended to together, see onFixed below), but sliced to match defensively regardless.
  const fixHadImage = (Array.isArray(layer.effectParams?.aiFixHadImage)
    ? (layer.effectParams.aiFixHadImage as unknown[]).filter((v): v is boolean => typeof v === 'boolean')
    : []).slice(0, fixHistory.length);
  const modelLabel = typeof layer.effectParams?.aiModelLabel === 'string' ? layer.effectParams.aiModelLabel : '';
  // Index-aligned with fixHistory, same rationale/pattern as fixHadImage above.
  const fixModelLabels = (Array.isArray(layer.effectParams?.aiFixModelLabels)
    ? (layer.effectParams.aiFixModelLabels as unknown[]).filter((v): v is string => typeof v === 'string')
    : []).slice(0, fixHistory.length);
  // Admin-only: saves into global_ai_effects instead of the personal library — visible to every
  // user, indistinguishable from a hand-written effect (see CLAUDE.md).
  const [saveCategory, setSaveCategory] = useState<EffectCategory>(EFFECT_CATEGORY_ORDER[0]);
  const [saveIcon, setSaveIcon] = useState(DEFAULT_GLOBAL_EFFECT_ICON);

  const onGenerated = ({ prompt, code, paramSchema, hadImage, palette, modelLabel: newModelLabel }: AiPromptGenerateResult) => {
    onChange({
      ...layer.effectParams,
      aiSource: code,
      aiPrompt: prompt,
      aiParamSchema: paramSchema,
      // A fresh generate discards the old effect entirely — any fix history belongs to that old
      // code, not this new one, and would otherwise carry over via the ...layer.effectParams spread.
      aiFixHistory: undefined,
      aiFixHadImage: undefined,
      aiFixModelLabels: undefined,
      aiPromptHadImage: hadImage,
      aiModelLabel: newModelLabel,
      aiSuggestedPalette: palette,
      ...valuesFromSchema(paramSchema),
    });
    // Only on a fresh generate, never a fix — this is the moment the effect is "created", matching
    // how switching to a different hand-written effect also gets to swap the palette
    // (EffectLayerPanel.tsx's onSelectEffect).
    if (palette) onApplyDefaultPalette?.(palette);
  };

  const onFixed = ({ code, paramSchema, appliedInstruction, hadImage, palette, modelLabel: newModelLabel }: AiPromptFixResult) => {
    onChange({
      ...layer.effectParams,
      aiSource: code,
      aiParamSchema: paramSchema,
      aiFixHistory: [...fixHistory, appliedInstruction],
      aiFixHadImage: [...fixHadImage, hadImage],
      aiFixModelLabels: [...fixModelLabels, newModelLabel ?? ''],
      // A fix that didn't repeat a palette suggestion doesn't mean "no opinion anymore" — keep
      // whatever was last suggested so "save to library" still carries it.
      aiSuggestedPalette: palette ?? layer.effectParams?.aiSuggestedPalette,
      ...valuesFromSchema(paramSchema, layer.effectParams),
    });
  };

  const onConfirmSave = async (rawName: string, saveGlobal: boolean) => {
    try {
      const schema = (layer.effectParams?.aiParamSchema ?? {}) as ParamSchema;
      const baked = bakeParamSchema(schema, layer.effectParams);
      const name = rawName.trim() || t('aiEffectSavedDefaultName');
      const suggestedPaletteRaw = layer.effectParams?.aiSuggestedPalette;
      const palette = typeof suggestedPaletteRaw === 'string' || Array.isArray(suggestedPaletteRaw)
        ? suggestedPaletteRaw as PaletteSpec
        : undefined;
      const created = saveGlobal
        ? await api.aiEffects.globalCreate({
          name,
          category: saveCategory,
          icon: saveIcon.trim() || DEFAULT_GLOBAL_EFFECT_ICON,
          code: currentSource,
          paramSchema: baked,
          palette,
        })
        : await api.aiEffects.savedCreate({
          name,
          prompt: currentPrompt,
          code: currentSource,
          paramSchema: baked,
          palette,
        });
      showToast(t('aiEffectSavedSuccess'), 'success');

      // Best-effort: a failed capture/upload never undoes the save above (the toast already
      // fired) — the picker just shows a placeholder icon for this effect until it's re-saved
      // (see CLAUDE.md's picker-scaling notes on why AI-sourced cards use a static thumbnail).
      try {
        const resolvedPalette = resolvePaletteColors(palette) ?? getPalette('neon');
        const blob = await captureAiEffectThumbnail(currentSource, baked, resolvedPalette);
        if (saveGlobal) await api.aiEffects.globalUploadThumbnail(created.id, blob);
        else await api.aiEffects.savedUploadThumbnail(created.id, blob);
      } catch { /* thumbnail is best-effort, see comment above */ }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('aiEffectSaveFailed'), 'error');
      throw err;
    }
  };

  const labels: AiPromptShellLabels = {
    sectionTitle: t('aiEffectSectionTitle'),
    promptPlaceholder: t('aiEffectPromptPlaceholder'),
    fixPlaceholder: t('aiEffectFixPlaceholder'),
    startOverActive: t('aiEffectStartOverActive'),
    startOver: t('aiEffectStartOver'),
    startOverCancel: t('aiEffectStartOverCancel'),
    saveToLibrary: t('aiEffectSaveToLibrary'),
    allAttemptsFailed: t('aiEffectAllAttemptsFailed'),
    generateFailed: t('aiEffectGenerateFailed'),
    fixFailed: t('aiEffectFixFailed'),
    saveModalTitle: t('aiEffectSaveModalTitle'),
    saveNameLabel: t('aiEffectSaveNameLabel'),
    saveGlobalToggleLabel: t('aiEffectSaveGlobalToggle'),
    saveConfirmLabel: t('aiEffectSaveConfirm'),
  };

  return (
    <AiPromptShell
      target="effect"
      statusKey={layer.id}
      userRole={userRole}
      labels={labels}
      maxSavedNameLength={MAX_SAVED_EFFECT_NAME_LENGTH}
      currentPrompt={currentPrompt}
      currentSource={currentSource}
      fixHistory={fixHistory}
      fixHadImage={fixHadImage}
      promptHadImage={promptHadImage}
      modelLabel={modelLabel}
      fixModelLabels={fixModelLabels}
      verifyCandidate={verifyAiEffectCandidate}
      getRuntimeIssue={getRuntimeIssue}
      onGenerated={onGenerated}
      onFixed={onFixed}
      onConfirmSave={onConfirmSave}
      renderSaveExtraFields={(saveGlobal) => (saveGlobal ? (
        <EffectCategoryIconFields
          category={saveCategory}
          onCategoryChange={setSaveCategory}
          icon={saveIcon}
          onIconChange={setSaveIcon}
        />
      ) : null)}
    />
  );
}

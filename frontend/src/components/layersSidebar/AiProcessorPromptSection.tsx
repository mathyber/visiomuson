import { useToast } from '../Toast.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';
import { FontSelect } from './TextStyleControls.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import SidebarSection from '../SidebarSection.js';
import { verifyAiProcessorCandidate } from './aiEffectVerify.js';
import { captureAiProcessorThumbnail } from './captureAiProcessorThumbnail.js';
import { bakeParamSchema, valuesFromSchema } from './aiPromptShared.js';
import AiPromptShell, { type AiPromptGenerateResult, type AiPromptFixResult, type AiPromptShellLabels } from './AiPromptShell.js';

const MAX_SAVED_PROCESSOR_NAME_LENGTH = 80;

interface Props {
  /** The owning `PluginProcessorInstance`'s own id (globally unique — see
   * `visualizer/shared/modules/types.ts`), used as the generation-status key and passed to the
   * backend/verify calls for logging. Not the layer's id: a layer can now hold several 'aiCustom'
   * plugin instances at once, each needs its own independent busy/error state. */
  instanceId: string;
  /**
   * The instance's own flat `params` bag — holds both this file's reserved bookkeeping keys
   * (`source`/`paramSchema`/`font` — pre-existing reserved names the QuickJS sandbox itself reads
   * directly, see `AiSandboxRunner.ts`'s `schemaParamKey`/`fontParamKey`; `__prompt`/
   * `__fixHistory`/`__fixHadImage`/`__promptHadImage` — this file's own reserved UI-bookkeeping,
   * `__`-prefixed the same way `__resScale` is elsewhere so a schema-declared param can never
   * collide with them) AND the generated schema's own tunable values, flat, at the top level —
   * the engines spread this whole object directly into the sandbox's `process()` params argument.
   */
  params: Record<string, unknown>;
  /** Gates the "save as a global processor" option (mirrors AiEffectPromptSection.tsx) — admin-only. */
  userRole?: 'user' | 'admin';
  /** Merges into `params` (never replaces it) — the caller writes the result back onto this
   * instance's `params` at the right index in `processors[]`. */
  onChange: (paramsPatch: Record<string, unknown>) => void;
}

/**
 * Processor-specific data/persistence wrapper around the shared AiPromptShell (see that file's doc
 * comment for the actual chat-UI/generate-verify-fix-loop behavior, shared with
 * AiEffectPromptSection.tsx) — this file only handles where a processor instance's prompt/source
 * state lives (its own flat `params` bag, `__`-prefixed reserved keys) and how "save to library"
 * persists (`api.aiProcessors.*`, carrying the instance's font/custom-palette along, no
 * category/icon picker).
 *
 * Shares `AiGenerationStatusContext`/`AiCreditsContext` with the effect generator (same underlying
 * credit pool and backend generations log — see backend routes.ts's `target` handling), keyed by
 * this instance's own id so two 'aiCustom' instances on the same layer (or one on a layer and one
 * on the project) never clobber each other's busy/error state.
 */
export default function AiProcessorPromptSection({ instanceId, params, userRole, onChange }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const currentPrompt = typeof params.__prompt === 'string' ? params.__prompt : '';
  const currentSource = typeof params.source === 'string' ? params.source : '';
  const fixHistory = Array.isArray(params.__fixHistory)
    ? params.__fixHistory.filter((v): v is string => typeof v === 'string')
    : [];
  const promptHadImage = params.__promptHadImage === true;
  // Index-aligned with fixHistory — see this file's own reserved-key doc comment above.
  const fixHadImage = (Array.isArray(params.__fixHadImage)
    ? params.__fixHadImage.filter((v): v is boolean => typeof v === 'boolean')
    : []).slice(0, fixHistory.length);
  const modelLabel = typeof params.__modelLabel === 'string' ? params.__modelLabel : '';
  // Index-aligned with fixHistory, same pattern as fixHadImage above.
  const fixModelLabels = (Array.isArray(params.__fixModelLabels)
    ? params.__fixModelLabels.filter((v): v is string => typeof v === 'string')
    : []).slice(0, fixHistory.length);

  const onGenerated = ({ prompt, code, paramSchema, hadImage, modelLabel: newModelLabel }: AiPromptGenerateResult) => {
    onChange({
      source: code,
      __prompt: prompt,
      paramSchema,
      __fixHistory: undefined,
      __fixHadImage: undefined,
      __fixModelLabels: undefined,
      __promptHadImage: hadImage,
      __modelLabel: newModelLabel,
      ...valuesFromSchema(paramSchema),
    });
  };

  const onFixed = ({ code, paramSchema, appliedInstruction, hadImage, modelLabel: newModelLabel }: AiPromptFixResult) => {
    onChange({
      source: code,
      paramSchema,
      __fixHistory: [...fixHistory, appliedInstruction],
      __fixHadImage: [...fixHadImage, hadImage],
      __fixModelLabels: [...fixModelLabels, newModelLabel ?? ''],
      ...valuesFromSchema(paramSchema, params),
    });
  };

  const onConfirmSave = async (rawName: string, saveGlobal: boolean) => {
    try {
      const schema = (params.paramSchema ?? {}) as ParamSchema;
      const baked = bakeParamSchema(schema, params);
      const name = rawName.trim() || t('aiProcessorSavedDefaultName');
      const font = typeof params.font === 'string' ? params.font : undefined;
      const useCustomPalette = params.useCustomPalette === true;
      const customPalette = Array.isArray(params.customPalette) ? (params.customPalette as string[]) : undefined;
      const created = saveGlobal
        ? await api.aiProcessors.globalCreate({ name, code: currentSource, paramSchema: baked, font, useCustomPalette, customPalette })
        : await api.aiProcessors.savedCreate({ name, prompt: currentPrompt, code: currentSource, paramSchema: baked, font, useCustomPalette, customPalette });
      showToast(t('aiProcessorSavedSuccess'), 'success');

      // Best-effort: a failed capture/upload never undoes the save above (the toast already
      // fired) — the picker just shows a placeholder icon for this processor until it's re-saved,
      // same as AiEffectPromptSection.tsx's own thumbnail step.
      try {
        const blob = await captureAiProcessorThumbnail(currentSource, baked, font);
        if (saveGlobal) await api.aiProcessors.globalUploadThumbnail(created.id, blob);
        else await api.aiProcessors.savedUploadThumbnail(created.id, blob);
      } catch { /* thumbnail is best-effort, see comment above */ }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('aiProcessorSaveFailed'), 'error');
      throw err;
    }
  };

  const labels: AiPromptShellLabels = {
    sectionTitle: t('aiProcessorSectionTitle'),
    promptPlaceholder: t('aiProcessorPromptPlaceholder'),
    fixPlaceholder: t('aiProcessorFixPlaceholder'),
    startOverActive: t('aiProcessorStartOverActive'),
    startOver: t('aiProcessorStartOver'),
    startOverCancel: t('aiProcessorStartOverCancel'),
    saveToLibrary: t('aiProcessorSaveToLibrary'),
    allAttemptsFailed: t('aiProcessorAllAttemptsFailed'),
    generateFailed: t('aiProcessorGenerateFailed'),
    fixFailed: t('aiProcessorFixFailed'),
    saveModalTitle: t('aiProcessorSaveModalTitle'),
    saveNameLabel: t('aiProcessorSaveNameLabel'),
    saveGlobalToggleLabel: t('aiProcessorSaveGlobalToggle'),
    saveConfirmLabel: t('aiProcessorSaveConfirm'),
  };

  return (
    <AiPromptShell
      target="processor"
      statusKey={instanceId}
      userRole={userRole}
      labels={labels}
      maxSavedNameLength={MAX_SAVED_PROCESSOR_NAME_LENGTH}
      currentPrompt={currentPrompt}
      currentSource={currentSource}
      fixHistory={fixHistory}
      fixHadImage={fixHadImage}
      promptHadImage={promptHadImage}
      modelLabel={modelLabel}
      fixModelLabels={fixModelLabels}
      verifyCandidate={verifyAiProcessorCandidate}
      onGenerated={onGenerated}
      onFixed={onFixed}
      onConfirmSave={onConfirmSave}
    />
  );
}

/**
 * Font picker for the processor instance's own generated text (`params.font`) — same mechanism as
 * `LayerDynamicSections.tsx`'s `EffectFontSection`. Rendered only when
 * `aiSourceUsesFont(params.source)` is true (`ModuleChainList.tsx`'s call site) — the same
 * source-text sniff `EffectFontSection`'s caller uses, since `params.font` is the identical
 * reserved key in both `draw()` and `process()` sandboxes (`AiSandboxRunner`'s shared surface).
 */
export function AiProcessorFontSection({ params, onChange }: Props) {
  const { t } = useT();
  return (
    <SidebarSection title={t('aiEffectFontSectionTitle')}>
      <FontSelect
        value={typeof params.font === 'string' ? params.font : 'Roboto'}
        onChange={(font) => onChange({ font })}
      />
    </SidebarSection>
  );
}

/**
 * Tunable knobs the generated `process()` declared (`params.paramSchema`, e.g. a "color" param for
 * an explicitly-requested color, or an intensity slider) — the processor-step equivalent of
 * `LayerDynamicSections.tsx`'s `EffectParamsSection`. Rendered as a sibling section to
 * `AiProcessorPromptSection` (not nested inside it) so it gets its own `SidebarSection` heading
 * rather than double-nesting one inside the prompt panel's. `current`/`onChange` read/write
 * straight against `params` — `SchemaParamsPanel`'s own schema-key pruning already keeps its
 * `onChange` payload to just the schema's keys, so it can never clobber this file's `source`/
 * `paramSchema`/`font`/`__`-prefixed reserved keys living alongside them in the same flat bag.
 */
interface ParamsSectionProps extends Props {
  /** For `type: "image"` params — see LayerEditorFrame.tsx's LayerCommonProps doc comment. */
  onUploadImage?: (file: File) => Promise<string>;
}

export function AiProcessorParamsSection({ params, onChange, onUploadImage }: ParamsSectionProps) {
  const { t } = useT();
  const schema = params.paramSchema as ParamSchema | undefined;
  if (!schema || Object.keys(schema).length === 0) return null;

  const defaults = Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
  const current = { ...defaults, ...params };
  return (
    <SchemaParamsPanel
      title={t('aiProcessorParametersTitle')}
      schema={schema}
      current={current}
      onChange={(patch) => onChange(patch)}
      resetTitle={t('resetTransform')}
      onUploadImage={onUploadImage}
    />
  );
}

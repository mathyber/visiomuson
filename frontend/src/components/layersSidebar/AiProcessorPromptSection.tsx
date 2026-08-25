import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Send, Star, X } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import Loader from '../Loader.js';
import Modal from '../Modal.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { useToast } from '../Toast.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';
import { FontSelect } from './TextStyleControls.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { useAiGenerationStatus } from '../AiGenerationStatusContext.js';
import { useAiCredits } from '../AiCreditsContext.js';
import { useAiModels } from '../AiModelsContext.js';
import { InlineLabeledSelect } from '../InlineLabeledSelect.js';
import { verifyAiProcessorCandidate } from './aiEffectVerify.js';
import {
  AiEffectGenerationExhaustedError,
  MAX_VERIFY_ATTEMPTS,
  generateVerifiedAiEffect,
  isRetryableApiError,
  reportVerifyOutcome,
} from './aiEffectGenerate.js';
import { MAX_ATTACHED_IMAGE_SOURCE_BYTES, resizeImageForPrompt } from './promptImageAttach.js';
import { captureAiProcessorThumbnail } from './captureAiProcessorThumbnail.js';
import PromptHistoryModal from './PromptHistoryModal.js';

const MAX_SAVED_PROCESSOR_NAME_LENGTH = 80;

/**
 * Resolves each schema param's current value: kept from `existing` if that key was already set
 * (a "fix" that keeps a param preserves the user's tuning), otherwise the schema's default — same
 * logic as `AiEffectPromptSection.tsx`'s own `valuesFromSchema`. `existing` here is the whole
 * flat `params` bag (see `Props.params`'s doc comment) — safe to read schema keys straight off it
 * since a schema key can never collide with this file's own `__`-prefixed reserved keys.
 */
function valuesFromSchema(schema: ParamSchema, existing?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(schema)) {
    out[key] = existing && key in existing ? existing[key] : def.default;
  }
  return out;
}

/** Bakes the currently tuned param values into the schema as the new defaults, so reusing a saved
 * processor elsewhere looks the way it did when the user liked it enough to save — same rationale
 * and `image`-param exception as AiEffectPromptSection.tsx's own `bakeParamSchema` (not exported
 * from there, duplicated here for the same forking reason as `valuesFromSchema` above). */
function bakeParamSchema(schema: ParamSchema, values: Record<string, unknown> | undefined): ParamSchema {
  const out: ParamSchema = {};
  for (const [key, def] of Object.entries(schema)) {
    const raw = values?.[key];
    if (def.type === 'number') {
      out[key] = { ...def, default: typeof raw === 'number' && Number.isFinite(raw) ? raw : def.default };
    } else if (def.type === 'boolean') {
      out[key] = { ...def, default: typeof raw === 'boolean' ? raw : def.default };
    } else if (def.type === 'color' || def.type === 'text') {
      out[key] = { ...def, default: typeof raw === 'string' ? raw : def.default };
    } else if (def.type === 'image') {
      out[key] = { ...def, default: null };
    } else {
      out[key] = def;
    }
  }
  return out;
}

function shortLabel(text: string, max = 60): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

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
 * Prompt/fix UI for one `kind: 'aiCustom'` plugin processor instance — same chat-style generate/fix
 * pattern as AiEffectPromptSection.tsx (single input, defaults to "fix" once a source exists, a
 * toggle switches to "start over", a reference image can be attached, and a saved/global library —
 * see api.aiProcessors), deliberately NOT a generalization of that component: forking avoids
 * threading effect-only concerns (category/icon, palette suggestion) through a shared component for
 * two item shapes that differ in exactly those fields. The image-attach mechanics themselves
 * (resize/reencode, size cap) are shared via promptImageAttach.ts rather than duplicated.
 *
 * Shares `AiGenerationStatusContext`/`AiCreditsContext` with the generator prompt panel (same
 * underlying credit pool and backend generations log — see backend routes.ts's `target` handling),
 * keyed by this instance's own id so two 'aiCustom' instances on the same layer (or one on a layer
 * and one on the project) never clobber each other's busy/error state.
 */
export default function AiProcessorPromptSection({ instanceId, params, userRole, onChange }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const { statuses, setLayerStatus } = useAiGenerationStatus();
  const statusKey = instanceId;
  const currentPrompt = typeof params.__prompt === 'string' ? params.__prompt : '';
  const currentSource = typeof params.source === 'string' ? params.source : '';
  const hasSource = currentSource.length > 0;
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
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  // One-off reference image for the next message only — not persisted onto the instance, cleared
  // once that message is sent. Same pattern as AiEffectPromptSection.tsx's own attach state.
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [forceGenerate, setForceGenerate] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  // Admin-only: saves into global_ai_processors instead of the personal library — visible to
  // every user (see routes.ts). Reset to false whenever the modal reopens so a stray previous
  // choice never lingers unnoticed — same pattern as AiEffectPromptSection.tsx's own saveGlobal.
  const [saveGlobal, setSaveGlobal] = useState(false);
  const { status: creditStatus, refresh: refreshCredits, applyBalance: applyCreditsBalance } = useAiCredits();
  // Same model-picker plumbing as AiEffectPromptSection.tsx — see its doc comment.
  const { models } = useAiModels();
  const [modelId, setModelId] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (models && models.length > 0 && (!modelId || !models.some((m) => m.id === modelId))) {
      setModelId(models[0].id);
    }
  }, [models, modelId]);
  const selectedModel = models?.find((m) => m.id === modelId);
  // Same not-every-model-supports-images gating as AiEffectPromptSection.tsx — see its doc comment.
  const imageSupported = selectedModel ? selectedModel.supportsImage : true;
  useEffect(() => {
    if (!imageSupported) setAttachedImage(null);
  }, [imageSupported]);

  const sharedStatus = statuses.get(statusKey) ?? null;
  const busy = sharedStatus?.phase === 'busy' ? sharedStatus.action : null;
  const error = sharedStatus?.phase === 'error' ? sharedStatus.message : '';
  const anyBusy = busy !== null;
  const mode: 'generate' | 'fix' = !hasSource || forceGenerate ? 'generate' : 'fix';
  const outOfCredits = creditStatus !== null && !creditStatus.unlimited
    && (creditStatus.balance ?? 0) <= 0 && (creditStatus.bonusBalance ?? 0) <= 0;

  const applyGenerated = (prompt: string, code: string, paramSchema: ParamSchema, hadImage: boolean) => {
    onChange({
      source: code,
      __prompt: prompt,
      paramSchema,
      __fixHistory: undefined,
      __fixHadImage: undefined,
      __fixModelLabels: undefined,
      __promptHadImage: hadImage,
      __modelLabel: selectedModel?.label,
      ...valuesFromSchema(paramSchema),
    });
  };

  const applyFixed = (code: string, paramSchema: ParamSchema, appliedInstruction: string, hadImage: boolean) => {
    onChange({
      source: code,
      paramSchema,
      __fixHistory: [...fixHistory, appliedInstruction],
      __fixHadImage: [...fixHadImage, hadImage],
      __fixModelLabels: [...fixModelLabels, selectedModel?.label ?? ''],
      ...valuesFromSchema(paramSchema, params),
    });
  };

  const handleGenerate = async (prompt: string) => {
    const label = shortLabel(prompt);
    const imageDataUrl = attachedImage?.dataUrl;
    setLayerStatus(statusKey, { phase: 'busy', action: 'generate', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    try {
      const { code, paramSchema, creditsRemaining } = await generateVerifiedAiEffect(
        prompt,
        instanceId,
        (p) => setLayerStatus(statusKey, { phase: 'busy', action: 'generate', attempt: p.attempt, maxAttempts: p.maxAttempts, step: p.step, label }),
        imageDataUrl,
        'processor',
        modelId,
      );
      applyGenerated(prompt, code, paramSchema, Boolean(imageDataUrl));
      setDraft('');
      setAttachedImage(null);
      setForceGenerate(false);
      setLayerStatus(statusKey, null);
      if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);
    } catch (err) {
      const message = err instanceof AiEffectGenerationExhaustedError
        ? t('aiProcessorAllAttemptsFailed')
        : err instanceof Error ? err.message : t('aiProcessorGenerateFailed');
      setLayerStatus(statusKey, { phase: 'error', message, label });
      refreshCredits();
    }
  };

  const handleFix = async (userInstruction: string) => {
    const label = shortLabel(userInstruction);
    const imageDataUrl = attachedImage?.dataUrl;
    setLayerStatus(statusKey, { phase: 'busy', action: 'fix', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    const groupId = crypto.randomUUID();
    const prompt = currentPrompt || userInstruction;
    let previousCode = currentSource;
    let instruction = userInstruction;

    try {
      for (let attempt = 1; attempt <= MAX_VERIFY_ATTEMPTS; attempt++) {
        setLayerStatus(statusKey, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

        let response: { id: string; code: string; paramSchema: ParamSchema; creditsRemaining: number | null };
        try {
          response = await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction, priorInstructions: fixHistory, imageDataUrl, modelId }, groupId, attempt, 'processor');
        } catch (err) {
          if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
          throw err;
        }
        const { id: logId, code, paramSchema, creditsRemaining } = response;
        if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);

        setLayerStatus(statusKey, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying', label });
        const verified = await verifyAiProcessorCandidate(code, paramSchema, instanceId);
        reportVerifyOutcome(logId, verified);
        if (verified.ok) {
          applyFixed(code, paramSchema, userInstruction, Boolean(imageDataUrl));
          setDraft('');
          setAttachedImage(null);
          setLayerStatus(statusKey, null);
          return;
        }

        previousCode = code;
        instruction = `Previous attempt still didn't work: ${verified.reason}. Try again — original request: ${userInstruction}`;
      }
      setLayerStatus(statusKey, { phase: 'error', message: t('aiProcessorAllAttemptsFailed'), label });
    } catch (err) {
      const message = err instanceof Error ? err.message : t('aiProcessorFixFailed');
      setLayerStatus(statusKey, { phase: 'error', message, label });
      refreshCredits();
    }
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text || anyBusy || outOfCredits) return;
    if (mode === 'generate') void handleGenerate(text);
    else void handleFix(text);
  };

  const confirmSave = async () => {
    setSaving(true);
    try {
      const schema = (params.paramSchema ?? {}) as ParamSchema;
      const baked = bakeParamSchema(schema, params);
      const name = saveName.trim() || t('aiProcessorSavedDefaultName');
      const font = typeof params.font === 'string' ? params.font : undefined;
      const useCustomPalette = params.useCustomPalette === true;
      const customPalette = Array.isArray(params.customPalette) ? (params.customPalette as string[]) : undefined;
      const created = saveGlobal
        ? await api.aiProcessors.globalCreate({ name, code: currentSource, paramSchema: baked, font, useCustomPalette, customPalette })
        : await api.aiProcessors.savedCreate({ name, prompt: currentPrompt, code: currentSource, paramSchema: baked, font, useCustomPalette, customPalette });
      showToast(t('aiProcessorSavedSuccess'), 'success');
      setSaveModalOpen(false);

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
    } finally {
      setSaving(false);
    }
  };

  const attachImageFile = async (file: File) => {
    if (!file.type.startsWith('image/') || file.size > MAX_ATTACHED_IMAGE_SOURCE_BYTES) {
      setAttachError(t('aiEffectAttachImageFailed'));
      return;
    }
    setAttachError('');
    setAttaching(true);
    try {
      const dataUrl = await resizeImageForPrompt(file);
      setAttachedImage({ dataUrl, name: file.name });
    } catch {
      setAttachError(t('aiEffectAttachImageFailed'));
    } finally {
      setAttaching(false);
    }
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await attachImageFile(file);
  };

  // Lets a picture copied from elsewhere be pasted straight into the prompt textarea — same as
  // AiEffectPromptSection.tsx's own paste handler.
  const handlePasteImage = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (anyBusy || !imageSupported) return;
    const imageItem = Array.from(e.clipboardData.items).find((item) => item.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (!file) return;
    e.preventDefault();
    void attachImageFile(file);
  };

  return (
    <SidebarSection title={t('aiProcessorSectionTitle')}>
      {hasSource && (
        <div className="ai-effect-current-prompt">
          <span
            className="ai-effect-current-prompt-text"
            title={t('aiPromptHistoryOpenTitle')}
            style={{ cursor: 'pointer' }}
            onClick={() => setHistoryOpen(true)}
          >
            {mode === 'fix' ? shortLabel(currentPrompt) : t('aiProcessorStartOverActive')}
          </span>
          {mode === 'fix' && (
            <button
              type="button"
              className="btn-icon btn-icon-sm"
              disabled={anyBusy}
              title={t('aiProcessorSaveToLibrary')}
              onClick={() => { setSaveName(shortLabel(currentPrompt, MAX_SAVED_PROCESSOR_NAME_LENGTH)); setSaveModalOpen(true); }}
            >
              <Star size={10} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon btn-icon-sm"
            disabled={anyBusy}
            title={mode === 'fix' ? t('aiProcessorStartOver') : t('aiProcessorStartOverCancel')}
            onClick={() => {
              if (mode === 'fix') { setForceGenerate(true); setDraft(currentPrompt); }
              else { setForceGenerate(false); setDraft(''); }
            }}
          >
            {mode === 'fix' ? <RotateCcw size={10} /> : <X size={10} />}
          </button>
        </div>
      )}

      {models && models.length > 1 && (
        <InlineLabeledSelect
          label={t('aiEffectModelLabel')}
          value={modelId ?? ''}
          onChange={setModelId}
          disabled={anyBusy}
          options={models.map((m) => ({ value: m.id, label: `${m.label}` }))}
        />
      )}

      <div className="ai-effect-chat-row">
        {imageSupported && (
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => void handleAttachFile(e)}
            disabled={anyBusy || attaching}
          />
        )}
        <textarea
          rows={2}
          placeholder={mode === 'generate' ? t('aiProcessorPromptPlaceholder') : t('aiProcessorFixPlaceholder')}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
          }}
          onPaste={handlePasteImage}
          className="sb-textarea ai-effect-chat-input"
          disabled={anyBusy}
        />
        {imageSupported && (
          <button
            type="button"
            className="btn-icon ai-effect-attach-btn"
            disabled={anyBusy || attaching}
            title={attachedImage ? t('aiEffectAttachedImageRemove') : t('aiEffectAttachImage')}
            onClick={() => (attachedImage ? setAttachedImage(null) : fileInputRef.current?.click())}
          >
            {attaching ? <Loader compact /> : attachedImage ? (
              <img src={attachedImage.dataUrl} alt="" className="ai-effect-attach-thumb" />
            ) : (
              <ImagePlus size={12} />
            )}
          </button>
        )}
        <button
          type="button"
          className="btn-icon ai-effect-send-btn"
          disabled={anyBusy || !draft.trim() || outOfCredits}
          onClick={handleSend}
          title={outOfCredits
            ? t('aiEffectCreditsExhausted')
            : `${mode === 'generate' ? t('aiEffectGenerate') : t('aiEffectFix')} — ${selectedModel?.creditCost ?? 1} ${t('aiEffectCreditsUnit')}`}
        >
          {anyBusy ? <Loader compact /> : <Send size={14} />}
          {!anyBusy && <span className="ai-effect-send-cost">{selectedModel?.creditCost ?? 1}</span>}
        </button>
      </div>
      {outOfCredits && <div className="auth-error">{t('aiEffectCreditsExhausted')}</div>}
      {attachError && <div className="auth-error">{attachError}</div>}
      {error && <div className="auth-error">{error}</div>}

      {saveModalOpen && (
        <Modal title={t('aiProcessorSaveModalTitle')} onClose={() => setSaveModalOpen(false)}>
          <label className="auth-field-label">{t('aiProcessorSaveNameLabel')}</label>
          <input
            className="auth-input"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            maxLength={MAX_SAVED_PROCESSOR_NAME_LENGTH}
            autoFocus
          />
          {userRole === 'admin' && (
            <div className="ai-effect-save-global-row">
              <ToggleSwitch checked={saveGlobal} onChange={setSaveGlobal} />
              <span>{t('aiProcessorSaveGlobalToggle')}</span>
            </div>
          )}
          <button className="btn-full" disabled={saving || !saveName.trim()} onClick={() => void confirmSave()}>
            {saving ? <Loader compact /> : t('aiProcessorSaveConfirm')}
          </button>
        </Modal>
      )}

      {historyOpen && (
        <PromptHistoryModal
          prompt={currentPrompt}
          promptHadImage={promptHadImage}
          modelLabel={modelLabel}
          fixHistory={fixHistory}
          fixHadImage={fixHadImage}
          fixModelLabels={fixModelLabels}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </SidebarSection>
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

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Send, Star, X } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import Loader from '../Loader.js';
import Modal from '../Modal.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { Layer } from '../../api/client.js';
import type { EffectCategory, ParamSchema } from '@shared/effects/definitions.js';
import { EFFECT_CATEGORY_ORDER, resolvePaletteColors, type PaletteSpec } from '@shared/effects/registry.js';
import EffectCategoryIconFields from '../EffectCategoryIconFields.js';
import { InlineLabeledSelect } from '../InlineLabeledSelect.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { getPalette } from '../../visualizer/palettes.js';
import { captureAiEffectThumbnail } from './captureAiEffectThumbnail.js';
import PromptHistoryModal from './PromptHistoryModal.js';
import { useAiGenerationStatus } from '../AiGenerationStatusContext.js';
import { useAiCredits } from '../AiCreditsContext.js';
import { useAiModels } from '../AiModelsContext.js';
import { verifyAiEffectCandidate } from './aiEffectVerify.js';
import {
  AiEffectGenerationExhaustedError,
  MAX_VERIFY_ATTEMPTS,
  generateVerifiedAiEffect,
  isRetryableApiError,
  reportVerifyOutcome,
} from './aiEffectGenerate.js';
import { MAX_ATTACHED_IMAGE_SOURCE_BYTES, resizeImageForPrompt } from './promptImageAttach.js';

const MAX_SAVED_EFFECT_NAME_LENGTH = 80;
const DEFAULT_GLOBAL_EFFECT_ICON = '✨';

/**
 * Bakes the layer's currently tuned param values into the schema as the new defaults, so reusing
 * a saved effect elsewhere looks the way it did when the user liked it enough to save — instead of
 * resetting to whatever the schema's original generation-time defaults were (see CLAUDE.md-style
 * reasoning in the "save to library" brainstorm this implements: SpectrumPresetExportSection
 * already bakes a tuned spectrum layer's values the same way). `image` params are the one
 * exception — a data URL/asset reference is tied to the project it was uploaded into and can't
 * safely travel to a different one, so those always reset to empty instead.
 */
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

const RUNTIME_ISSUE_POLL_MS = 700;

interface Props {
  layer: Layer;
  /** Gates the "save as a global effect" option (CLAUDE.md) — admin-only. */
  userRole?: 'user' | 'admin';
  /** Polls the live preview engine for a reason this layer's compiled effect isn't drawing
   * correctly right now. Purely informational — see the component doc comment for why nothing
   * automatic happens in response to this once the user has already seen the effect running. */
  getRuntimeIssue?: () => RuntimeIssue | null;
  onChange: (params: Record<string, unknown>) => void;
  /** Fired once, right after a fresh generation (never a fix — see the doc comment above
   * applyGenerated), with the AI's own suggested default palette for the effect it just produced.
   * The caller decides whether to actually apply it (only if the layer's palette is still on
   * whatever default it already had — see AiEffectLayerPanel.tsx), same gating EffectLayerPanel.tsx
   * uses when switching between hand-written effects. */
  onApplyDefaultPalette?: (spec: PaletteSpec) => void;
}

/** Resolves each schema param's current value: kept from `existing` if that key was already set
 * (so a "fix" that keeps a param preserves the user's tuning), otherwise the schema's default. */
function valuesFromSchema(schema: ParamSchema, existing?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(schema)) {
    out[key] = existing && key in existing ? existing[key] : def.default;
  }
  return out;
}

function shortLabel(text: string, max = 60): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

/**
 * Prompt/fix UI for the 'aicustom' effect — a single chat-style input rather than two stacked
 * forms: once an effect exists, the one input defaults to "fix" (refine what's there); a small
 * toggle switches it to "start over" (a fresh generate, discarding the old code) for when the
 * user wants a genuinely different effect rather than an adjustment to this one.
 *
 * All verification happens *before* the user ever sees a result: sending runs a loop (up to
 * MAX_VERIFY_ATTEMPTS) that calls the backend, checks the candidate against an isolated sandbox
 * instance (see aiEffectVerify.ts), and only calls `onChange` — i.e. only makes it onto the actual
 * layer, visible on screen — once a candidate has been confirmed to actually run. A failing
 * candidate triggers another attempt (a fresh regenerate if it never even compiled, a targeted fix
 * describing the failure if it compiled but broke) internally, invisibly to the user, who just
 * sees the input stay busy a little longer.
 *
 * Deliberately does NOT auto-retry once something is already showing on screen: if an effect the
 * user has already seen work later breaks (e.g. they dragged a parameter to a value that blows
 * the frame budget), the `getRuntimeIssue` poll below only ever surfaces a passive warning — no
 * background LLM calls fire on their own. Automatic fixing only happens as part of an action the
 * user explicitly took (sending a message), never behind their back while they're looking at
 * something that's already there.
 *
 * Busy/error state for the in-flight loop lives in AiGenerationStatusContext, keyed by layer id,
 * rather than as local component state: this component unmounts whenever the user switches to a
 * different layer (or otherwise deselects this one), but the retry loop itself keeps running in
 * the background regardless — local state would just vanish along with the component, leaving the
 * user with zero indication anything is still happening. The shared context (and its topbar
 * badge, AiGenerationStatusBadge) survives that unmount, and re-mounting this component for the
 * same layer later picks its status back up instead of showing a stale "idle" state that would let
 * the user fire a second, overlapping generation for the same layer.
 */
export default function AiEffectPromptSection({ layer, userRole, getRuntimeIssue, onChange, onApplyDefaultPalette }: Props) {
  const { t } = useT();
  const { showToast } = useToast();
  const { statuses, setLayerStatus } = useAiGenerationStatus();
  const currentPrompt = typeof layer.effectParams?.aiPrompt === 'string' ? layer.effectParams.aiPrompt : '';
  const currentSource = typeof layer.effectParams?.aiSource === 'string' ? layer.effectParams.aiSource : '';
  const hasSource = currentSource.length > 0;
  // Earlier fix requests already reflected in currentSource, oldest first — sent along with the
  // next /refine call so the model can avoid quietly undoing an old ask while satisfying a new,
  // unrelated one. previousCode alone shows *what* changed, not *why*.
  const fixHistory = Array.isArray(layer.effectParams?.aiFixHistory)
    ? (layer.effectParams.aiFixHistory as unknown[]).filter((v): v is string => typeof v === 'string')
    : [];
  const promptHadImage = layer.effectParams?.aiPromptHadImage === true;
  // Index-aligned with fixHistory — see Layer.aiProcessorFixHadImage's doc comment (client.ts) for
  // why this is a separate parallel array. Never longer than fixHistory in practice (both only
  // ever get appended to together, see applyFixed), but sliced to match defensively regardless.
  const fixHadImage = (Array.isArray(layer.effectParams?.aiFixHadImage)
    ? (layer.effectParams.aiFixHadImage as unknown[]).filter((v): v is boolean => typeof v === 'boolean')
    : []).slice(0, fixHistory.length);
  const modelLabel = typeof layer.effectParams?.aiModelLabel === 'string' ? layer.effectParams.aiModelLabel : '';
  // Index-aligned with fixHistory, same rationale/pattern as fixHadImage above.
  const fixModelLabels = (Array.isArray(layer.effectParams?.aiFixModelLabels)
    ? (layer.effectParams.aiFixModelLabels as unknown[]).filter((v): v is string => typeof v === 'string')
    : []).slice(0, fixHistory.length);
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  // One-off reference image for the next message only — not persisted onto the layer like
  // aiPrompt/aiSource/aiFixHistory, and cleared once that message is sent.
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // Once an effect exists, the input defaults to "fix" — this forces it back to a fresh generate.
  // Meaningless (and hidden) until hasSource, so no separate reset-on-apply is needed beyond what
  // handleGenerate/handleFix already do.
  const [forceGenerate, setForceGenerate] = useState(false);
  const [runtimeIssue, setRuntimeIssue] = useState<RuntimeIssue | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  // Admin-only: saves into global_ai_effects instead of the personal library — visible to every
  // user, indistinguishable from a hand-written effect (see CLAUDE.md). Reset to false whenever
  // the modal reopens so a stray previous choice never lingers unnoticed.
  const [saveGlobal, setSaveGlobal] = useState(false);
  const [saveCategory, setSaveCategory] = useState<EffectCategory>(EFFECT_CATEGORY_ORDER[0]);
  const [saveIcon, setSaveIcon] = useState(DEFAULT_GLOBAL_EFFECT_ICON);
  // Daily balance for the credit-limited generate/fix quota (see backend aiEffects/credits.ts) —
  // shared globally (also drives the badge on the topbar user button, TopBar.tsx) rather than
  // fetched locally here.
  const { status: creditStatus, refresh: refreshCredits, applyBalance: applyCreditsBalance } = useAiCredits();
  // Which admin-enabled model (backend aiEffects/modelCatalog.ts) generates this effect — omitted
  // from the request entirely when nothing's been picked yet, in which case the backend falls
  // back to the admin's stored default. Only shown as a picker when there's an actual choice.
  const { models } = useAiModels();
  const [modelId, setModelId] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (models && models.length > 0 && (!modelId || !models.some((m) => m.id === modelId))) {
      setModelId(models[0].id);
    }
  }, [models, modelId]);
  const selectedModel = models?.find((m) => m.id === modelId);
  // Not every model accepts an attached reference image (e.g. DeepSeek's regular non-vision
  // models — see PublicAiModel's doc comment); default true while models/selection hasn't
  // resolved yet so the button doesn't flash hidden then visible on load. The backend enforces
  // this too (aiEffects/routes.ts) — this is just for a clean UI, not the actual gate.
  const imageSupported = selectedModel ? selectedModel.supportsImage : true;
  useEffect(() => {
    if (!imageSupported) setAttachedImage(null);
  }, [imageSupported]);

  const sharedStatus = statuses.get(layer.id) ?? null;
  const busy = sharedStatus?.phase === 'busy' ? sharedStatus.action : null;
  const error = sharedStatus?.phase === 'error' ? sharedStatus.message : '';
  const anyBusy = busy !== null;
  const mode: 'generate' | 'fix' = !hasSource || forceGenerate ? 'generate' : 'fix';
  const outOfCredits = creditStatus !== null && !creditStatus.unlimited
    && (creditStatus.balance ?? 0) <= 0 && (creditStatus.bonusBalance ?? 0) <= 0;

  // Purely passive: reports a problem with whatever's already compiled/showing. Never triggers
  // anything on its own — see the component doc comment above.
  useEffect(() => {
    if (!hasSource || !getRuntimeIssue) {
      setRuntimeIssue(null);
      return;
    }
    const poll = () => {
      const next = getRuntimeIssue();
      setRuntimeIssue((prev) => (prev?.message === next?.message && prev?.kind === next?.kind ? prev : next));
    };
    poll();
    const id = window.setInterval(poll, RUNTIME_ISSUE_POLL_MS);
    return () => window.clearInterval(id);
  }, [hasSource, getRuntimeIssue]);

  const applyGenerated = (prompt: string, code: string, paramSchema: ParamSchema, hadImage: boolean, palette?: PaletteSpec) => {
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
      aiModelLabel: selectedModel?.label,
      aiSuggestedPalette: palette,
      ...valuesFromSchema(paramSchema),
    });
    // Only on a fresh generate, never a fix (see the prop's doc comment) — this is the moment the
    // effect is "created", matching how switching to a different hand-written effect also gets to
    // swap the palette (EffectLayerPanel.tsx's onSelectEffect).
    if (palette) onApplyDefaultPalette?.(palette);
  };

  const applyFixed = (code: string, paramSchema: ParamSchema, appliedInstruction: string, hadImage: boolean, palette?: PaletteSpec) => {
    onChange({
      ...layer.effectParams,
      aiSource: code,
      aiParamSchema: paramSchema,
      aiFixHistory: [...fixHistory, appliedInstruction],
      aiFixHadImage: [...fixHadImage, hadImage],
      aiFixModelLabels: [...fixModelLabels, selectedModel?.label ?? ''],
      // A fix that didn't repeat a palette suggestion doesn't mean "no opinion anymore" — keep
      // whatever was last suggested so "save to library" still carries it.
      aiSuggestedPalette: palette ?? layer.effectParams?.aiSuggestedPalette,
      ...valuesFromSchema(paramSchema, layer.effectParams),
    });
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

  // Lets a picture copied from elsewhere (screenshot tool, browser, file manager) be pasted
  // straight into the prompt textarea, same as most chat UIs — only intercepts the paste when it
  // actually carries image data, so pasting text keeps behaving exactly as the browser default.
  const handlePasteImage = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (anyBusy || !imageSupported) return;
    const imageItem = Array.from(e.clipboardData.items).find((item) => item.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (!file) return;
    e.preventDefault();
    void attachImageFile(file);
  };

  const handleGenerate = async (prompt: string) => {
    const label = shortLabel(prompt);
    const imageDataUrl = attachedImage?.dataUrl;
    setLayerStatus(layer.id, { phase: 'busy', action: 'generate', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    try {
      const { code, paramSchema, palette, creditsRemaining } = await generateVerifiedAiEffect(
        prompt,
        layer.id,
        (p) => setLayerStatus(layer.id, { phase: 'busy', action: 'generate', attempt: p.attempt, maxAttempts: p.maxAttempts, step: p.step, label }),
        imageDataUrl,
        'effect',
        modelId,
      );
      applyGenerated(prompt, code, paramSchema, Boolean(imageDataUrl), palette);
      setDraft('');
      setAttachedImage(null);
      setForceGenerate(false);
      setLayerStatus(layer.id, null);
      if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);
    } catch (err) {
      const message = err instanceof AiEffectGenerationExhaustedError
        ? t('aiEffectAllAttemptsFailed')
        : err instanceof Error ? err.message : t('aiEffectGenerateFailed');
      setLayerStatus(layer.id, { phase: 'error', message, label });
      // A rejected/failed attempt still spends a credit (see backend routes.ts), but the error
      // thrown here doesn't carry the resulting balance — re-fetch rather than guess at it.
      refreshCredits();
    }
  };

  const handleFix = async (userInstruction: string) => {
    const label = shortLabel(userInstruction);
    const imageDataUrl = attachedImage?.dataUrl;
    setLayerStatus(layer.id, { phase: 'busy', action: 'fix', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    const groupId = crypto.randomUUID();
    const prompt = currentPrompt || userInstruction;
    let previousCode = currentSource;
    let instruction = userInstruction;

    try {
      for (let attempt = 1; attempt <= MAX_VERIFY_ATTEMPTS; attempt++) {
        setLayerStatus(layer.id, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

        let response: { id: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec; creditsRemaining: number | null };
        try {
          response = await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction, priorInstructions: fixHistory, imageDataUrl, modelId }, groupId, attempt);
        } catch (err) {
          if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
          throw err;
        }
        const { id: logId, code, paramSchema, palette, creditsRemaining } = response;
        if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);

        setLayerStatus(layer.id, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying', label });
        const verified = await verifyAiEffectCandidate(code, paramSchema, layer.id);
        reportVerifyOutcome(logId, verified);
        if (verified.ok) {
          // Record the user's own original ask, not `instruction` — which may have been rewritten
          // into a retry-recovery message ("Previous attempt still didn't work...") by now if this
          // took more than one attempt. Future fixes should see what was actually requested.
          applyFixed(code, paramSchema, userInstruction, Boolean(imageDataUrl), palette);
          setDraft('');
          setAttachedImage(null);
          setLayerStatus(layer.id, null);
          return;
        }

        previousCode = code;
        instruction = `Previous attempt still didn't work: ${verified.reason}. Try again — original request: ${userInstruction}`;
      }
      // Deliberately does not apply the last (still-broken) candidate: there's already a version
      // on the layer (whatever prompted this Fix in the first place) — better to leave it exactly
      // as it was than replace it with something confirmed to be just as broken.
      setLayerStatus(layer.id, { phase: 'error', message: t('aiEffectAllAttemptsFailed'), label });
    } catch (err) {
      const message = err instanceof Error ? err.message : t('aiEffectFixFailed');
      setLayerStatus(layer.id, { phase: 'error', message, label });
      // Thrown before a response body was ever read (e.g. out of credits) — the loop above already
      // keeps creditStatus current for every attempt that did get a response.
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
      const schema = (layer.effectParams?.aiParamSchema ?? {}) as ParamSchema;
      const baked = bakeParamSchema(schema, layer.effectParams);
      const name = saveName.trim() || t('aiEffectSavedDefaultName');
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
      setSaveModalOpen(false);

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
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidebarSection title={t('aiEffectSectionTitle')}>
      {hasSource && (
        <div className="ai-effect-current-prompt">
          <span
            className="ai-effect-current-prompt-text"
            title={t('aiPromptHistoryOpenTitle')}
            style={{ cursor: 'pointer' }}
            onClick={() => setHistoryOpen(true)}
          >
            {mode === 'fix' ? shortLabel(currentPrompt) : t('aiEffectStartOverActive')}
          </span>
          {mode === 'fix' && (
            <button
              type="button"
              className="btn-icon btn-icon-sm"
              disabled={anyBusy}
              title={t('aiEffectSaveToLibrary')}
              onClick={() => { setSaveName(shortLabel(currentPrompt, MAX_SAVED_EFFECT_NAME_LENGTH)); setSaveModalOpen(true); }}
            >
              <Star size={10} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon btn-icon-sm"
            disabled={anyBusy}
            title={mode === 'fix' ? t('aiEffectStartOver') : t('aiEffectStartOverCancel')}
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
          placeholder={mode === 'generate' ? t('aiEffectPromptPlaceholder') : t('aiEffectFixPlaceholder')}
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
      {!error && runtimeIssue && (
        <div className="auth-error">{t('aiEffectRuntimeIssuePrefix')}: {runtimeIssue.message}</div>
      )}

      {saveModalOpen && (
        <Modal title={t('aiEffectSaveModalTitle')} onClose={() => setSaveModalOpen(false)}>
          <label className="auth-field-label">{t('aiEffectSaveNameLabel')}</label>
          <input
            className="auth-input"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            maxLength={MAX_SAVED_EFFECT_NAME_LENGTH}
            autoFocus
          />
          {userRole === 'admin' && (
            <>
              <div className="ai-effect-save-global-row">
                <ToggleSwitch checked={saveGlobal} onChange={setSaveGlobal} />
                <span>{t('aiEffectSaveGlobalToggle')}</span>
              </div>
              {saveGlobal && (
                <EffectCategoryIconFields
                  category={saveCategory}
                  onCategoryChange={setSaveCategory}
                  icon={saveIcon}
                  onIconChange={setSaveIcon}
                />
              )}
            </>
          )}
          <button className="btn-full" disabled={saving || !saveName.trim()} onClick={() => void confirmSave()}>
            {saving ? <Loader compact /> : t('aiEffectSaveConfirm')}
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

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ImagePlus, RotateCcw, Send, Star, X } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import Loader from '../Loader.js';
import Modal from '../Modal.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import type { PaletteSpec } from '@shared/effects/registry.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { useAiGenerationStatus } from '../AiGenerationStatusContext.js';
import { useAiCredits } from '../AiCreditsContext.js';
import { useAiModels, pickDefaultModelId } from '../AiModelsContext.js';
import { InlineLabeledSelect } from '../InlineLabeledSelect.js';
import type { VerifyResult } from './aiEffectVerify.js';
import {
  AiEffectGenerationExhaustedError,
  MAX_AI_PROMPT_LENGTH,
  MAX_VERIFY_ATTEMPTS,
  generateVerifiedAiEffect,
  isRetryableApiError,
  reportVerifyOutcome,
} from './aiEffectGenerate.js';
import { MAX_ATTACHED_IMAGE_SOURCE_BYTES, resizeImageForPrompt } from './promptImageAttach.js';
import PromptHistoryModal from './PromptHistoryModal.js';
import { LAST_MODEL_STORAGE_KEY, shortLabel } from './aiPromptShared.js';

const RUNTIME_ISSUE_POLL_MS = 700;

export interface AiPromptShellLabels {
  sectionTitle: string;
  promptPlaceholder: string;
  fixPlaceholder: string;
  startOverActive: string;
  startOver: string;
  startOverCancel: string;
  saveToLibrary: string;
  allAttemptsFailed: string;
  generateFailed: string;
  fixFailed: string;
  saveModalTitle: string;
  saveNameLabel: string;
  saveGlobalToggleLabel: string;
  saveConfirmLabel: string;
}

export interface AiPromptGenerateResult {
  prompt: string;
  code: string;
  paramSchema: ParamSchema;
  hadImage: boolean;
  palette?: PaletteSpec;
  modelLabel: string | undefined;
}

export interface AiPromptFixResult {
  code: string;
  paramSchema: ParamSchema;
  appliedInstruction: string;
  hadImage: boolean;
  palette?: PaletteSpec;
  modelLabel: string | undefined;
}

interface Props {
  /** 'effect' generates a scene-drawing effect, 'processor' an 'aiCustom' post-processing chain
   * step — see backend routes.ts's resolveGenerationTarget(). */
  target: 'effect' | 'processor';
  /** Keys the shared busy/error state in AiGenerationStatusContext — the owning layer's id for an
   * effect, the plugin instance's own id for a processor (see each wrapper's own doc comment on
   * why those differ). */
  statusKey: string;
  /** Gates the "save as a global effect/processor" option (CLAUDE.md) — admin-only. */
  userRole?: 'user' | 'admin';
  labels: AiPromptShellLabels;
  maxSavedNameLength: number;

  currentPrompt: string;
  currentSource: string;
  /** Earlier fix requests already reflected in currentSource, oldest first. */
  fixHistory: string[];
  fixHadImage: boolean[];
  promptHadImage: boolean;
  modelLabel: string;
  fixModelLabels: string[];

  verifyCandidate: (code: string, paramSchema: ParamSchema, id: string) => Promise<VerifyResult>;
  /** Polls the live preview engine for a reason this layer's compiled effect isn't drawing
   * correctly right now — effect-only, omit for a processor instance. Purely informational; see
   * the component doc comment for why nothing automatic happens in response to this once the user
   * has already seen it running. */
  getRuntimeIssue?: () => RuntimeIssue | null;

  /** Fired once a fresh generate has been verified — the caller writes the result onto its own
   * storage shape (`layer.effectParams` vs a processor instance's flat `params`). */
  onGenerated: (result: AiPromptGenerateResult) => void;
  /** Fired once a fix has been verified. */
  onFixed: (result: AiPromptFixResult) => void;

  /** Persists "save to library" — resolving means already-toasted success (the shell closes the
   * modal), rejecting means already-toasted failure (the shell just stops the spinner). Left
   * entirely to the caller since the actual API shape (effect vs processor) differs completely. */
  onConfirmSave: (name: string, saveGlobal: boolean) => Promise<void>;
  /** Extra fields rendered under the "save globally" toggle when it's on (effect's category/icon
   * picker) — omit for a processor, which has none. */
  renderSaveExtraFields?: (saveGlobal: boolean) => ReactNode;
}

/**
 * Shared chat-style generate/fix UI for both the 'aicustom' effect generator
 * (AiEffectPromptSection.tsx) and the 'aiCustom' processor chain step (AiProcessorPromptSection.tsx)
 * — a single input that defaults to "fix" (refine what's there) once something exists, with a
 * small toggle to "start over" (a fresh generate, discarding the old code) for when the user wants
 * something genuinely different rather than an adjustment. The two callers differ only in where
 * their prompt/source state actually lives and how "save to library" persists — see each wrapper's
 * own file for that part; everything else (image attach, the generate/verify/fix retry loop,
 * credits, model picker, prompt history) is identical and lives here.
 *
 * All verification happens *before* the user ever sees a result: sending runs a loop (up to
 * MAX_VERIFY_ATTEMPTS) that calls the backend, checks the candidate against an isolated sandbox
 * instance (`verifyCandidate`), and only calls `onGenerated`/`onFixed` — i.e. only makes it onto
 * the real layer/instance, visible on screen — once a candidate has been confirmed to actually run.
 * A failing candidate triggers another attempt (a fresh regenerate if it never even compiled, a
 * targeted fix describing the failure if it compiled but broke) internally, invisibly to the user,
 * who just sees the input stay busy a little longer.
 *
 * Busy/error state for the in-flight loop lives in AiGenerationStatusContext, keyed by `statusKey`,
 * rather than as local component state: this component unmounts whenever the user switches away
 * (a different layer, or deselecting a processor instance), but the retry loop itself keeps running
 * in the background regardless — local state would just vanish along with the component, leaving
 * the user with zero indication anything is still happening. The shared context (and its topbar
 * badge, AiGenerationStatusBadge) survives that unmount, and re-mounting this component for the
 * same key later picks its status back up instead of showing a stale "idle" state that would let
 * the user fire a second, overlapping generation for the same target.
 */
export default function AiPromptShell({
  target,
  statusKey,
  userRole,
  labels,
  maxSavedNameLength,
  currentPrompt,
  currentSource,
  fixHistory,
  fixHadImage,
  promptHadImage,
  modelLabel,
  fixModelLabels,
  verifyCandidate,
  getRuntimeIssue,
  onGenerated,
  onFixed,
  onConfirmSave,
  renderSaveExtraFields,
}: Props) {
  const { t } = useT();
  const { statuses, setLayerStatus } = useAiGenerationStatus();
  const hasSource = currentSource.length > 0;
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  // One-off reference image for the next message only — not persisted, cleared once sent.
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState('');
  const [imageDragOver, setImageDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // Once a source exists, the input defaults to "fix" — this forces it back to a fresh generate.
  // Meaningless (and hidden) until hasSource, so no separate reset-on-apply is needed beyond what
  // handleGenerate/handleFix already do.
  const [forceGenerate, setForceGenerate] = useState(false);
  const [runtimeIssue, setRuntimeIssue] = useState<RuntimeIssue | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveGlobal, setSaveGlobal] = useState(false);
  // Daily balance for the credit-limited generate/fix quota (see backend aiEffects/credits.ts) —
  // shared globally (also drives the badge on the topbar user button, TopBar.tsx).
  const { status: creditStatus, refresh: refreshCredits, applyBalance: applyCreditsBalance } = useAiCredits();
  // Which admin-enabled model (backend aiEffects/modelCatalog.ts) generates this — omitted from the
  // request entirely when nothing's been picked yet, in which case the backend falls back to the
  // admin's stored default. Only shown as a picker when there's an actual choice.
  const { models } = useAiModels();
  const [modelId, setModelIdState] = useState<string | undefined>(
    () => localStorage.getItem(LAST_MODEL_STORAGE_KEY) ?? undefined,
  );
  const setModelId = (id: string) => {
    setModelIdState(id);
    localStorage.setItem(LAST_MODEL_STORAGE_KEY, id);
  };
  useEffect(() => {
    if (models && models.length > 0 && (!modelId || !models.some((m) => m.id === modelId))) {
      // modelId may already hold the remembered last-used id at this point (set from
      // localStorage above) — only fall back to the admin's default once that id turns out
      // invalid (removed/disabled model), so we don't overwrite it with the default via
      // setModelId here.
      setModelIdState(pickDefaultModelId(models));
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

  const sharedStatus = statuses.get(statusKey) ?? null;
  const busy = sharedStatus?.phase === 'busy' ? sharedStatus.action : null;
  const error = sharedStatus?.phase === 'error' ? sharedStatus.message : '';
  const anyBusy = busy !== null;
  const mode: 'generate' | 'fix' = !hasSource || forceGenerate ? 'generate' : 'fix';
  const outOfCredits = creditStatus !== null && !creditStatus.unlimited
    && (creditStatus.balance ?? 0) <= 0 && (creditStatus.bonusBalance ?? 0) <= 0;

  // Purely passive: reports a problem with whatever's already compiled/showing. Never triggers
  // anything on its own — see the component doc comment above. Only polls when getRuntimeIssue was
  // actually given (effect target); for a processor it's simply never called, runtimeIssue stays
  // null, and the error line below never renders.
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
    setLayerStatus(statusKey, { phase: 'busy', action: 'generate', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    try {
      const { code, paramSchema, palette, creditsRemaining } = await generateVerifiedAiEffect(
        prompt,
        statusKey,
        (p) => setLayerStatus(statusKey, { phase: 'busy', action: 'generate', attempt: p.attempt, maxAttempts: p.maxAttempts, step: p.step, label }),
        imageDataUrl,
        target,
        modelId,
      );
      onGenerated({ prompt, code, paramSchema, hadImage: Boolean(imageDataUrl), palette, modelLabel: selectedModel?.label });
      setDraft('');
      setAttachedImage(null);
      setForceGenerate(false);
      setLayerStatus(statusKey, null);
      if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);
    } catch (err) {
      const message = err instanceof AiEffectGenerationExhaustedError
        ? labels.allAttemptsFailed
        : err instanceof Error ? err.message : labels.generateFailed;
      setLayerStatus(statusKey, { phase: 'error', message, label });
      // A rejected/failed attempt still spends a credit (see backend routes.ts), but the error
      // thrown here doesn't carry the resulting balance — re-fetch rather than guess at it.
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

        let response: { id: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec; creditsRemaining: number | null };
        try {
          response = await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction, priorInstructions: fixHistory, imageDataUrl, modelId }, groupId, attempt, target);
        } catch (err) {
          if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
          throw err;
        }
        const { id: logId, code, paramSchema, palette, creditsRemaining } = response;
        if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);

        setLayerStatus(statusKey, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying', label });
        const verified = await verifyCandidate(code, paramSchema, statusKey);
        reportVerifyOutcome(logId, verified);
        if (verified.ok) {
          // Record the user's own original ask, not `instruction` — which may have been rewritten
          // into a retry-recovery message ("Previous attempt still didn't work...") by now if this
          // took more than one attempt. Future fixes should see what was actually requested.
          onFixed({ code, paramSchema, appliedInstruction: userInstruction, hadImage: Boolean(imageDataUrl), palette, modelLabel: selectedModel?.label });
          setDraft('');
          setAttachedImage(null);
          setLayerStatus(statusKey, null);
          return;
        }

        previousCode = code;
        instruction = `Previous attempt still didn't work: ${verified.reason}. Try again — original request: ${userInstruction}`;
      }
      // Deliberately does not apply the last (still-broken) candidate: there's already a version
      // showing (whatever prompted this Fix in the first place) — better to leave it exactly as it
      // was than replace it with something confirmed to be just as broken.
      setLayerStatus(statusKey, { phase: 'error', message: labels.allAttemptsFailed, label });
    } catch (err) {
      const message = err instanceof Error ? err.message : labels.fixFailed;
      setLayerStatus(statusKey, { phase: 'error', message, label });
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

  const handleConfirmSave = async () => {
    setSaving(true);
    try {
      await onConfirmSave(saveName, saveGlobal);
      setSaveModalOpen(false);
    } catch {
      // onConfirmSave already toasted the failure — just stop the spinner.
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidebarSection title={labels.sectionTitle}>
      {hasSource && (
        <div className="ai-effect-current-prompt">
          <span
            className="ai-effect-current-prompt-text"
            title={t('aiPromptHistoryOpenTitle')}
            style={{ cursor: 'pointer' }}
            onClick={() => setHistoryOpen(true)}
          >
            {mode === 'fix' ? shortLabel(currentPrompt) : labels.startOverActive}
          </span>
          {mode === 'fix' && (
            <button
              type="button"
              className="btn-icon btn-icon-sm"
              disabled={anyBusy}
              title={labels.saveToLibrary}
              onClick={() => { setSaveName(shortLabel(currentPrompt, maxSavedNameLength)); setSaveModalOpen(true); }}
            >
              <Star size={10} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon btn-icon-sm"
            disabled={anyBusy}
            title={mode === 'fix' ? labels.startOver : labels.startOverCancel}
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

      <div
        className={`ai-effect-chat-row${imageSupported && imageDragOver ? ' ai-effect-chat-row-drag-over' : ''}`}
        onDragEnter={imageSupported ? (e) => { e.preventDefault(); e.stopPropagation(); if (!anyBusy && !attaching) setImageDragOver(true); } : undefined}
        onDragOver={imageSupported ? (e) => { e.preventDefault(); e.stopPropagation(); } : undefined}
        onDragLeave={imageSupported ? (e) => { e.stopPropagation(); if (!e.currentTarget.contains(e.relatedTarget as Node)) setImageDragOver(false); } : undefined}
        onDrop={imageSupported ? (e) => {
          e.preventDefault();
          e.stopPropagation();
          setImageDragOver(false);
          if (anyBusy || attaching) return;
          const file = e.dataTransfer.files[0];
          if (file) void attachImageFile(file);
        } : undefined}
      >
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
          placeholder={mode === 'generate' ? labels.promptPlaceholder : labels.fixPlaceholder}
          value={draft}
          maxLength={MAX_AI_PROMPT_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
          }}
          onPaste={handlePasteImage}
          className={`sb-textarea ai-effect-chat-input ${imageSupported ? 'ai-effect-chat-input-with-img' : ''}`}
          disabled={anyBusy}
        />
        {imageSupported && (
          <button
            type="button"
            className={`btn-icon ai-effect-attach-btn${imageDragOver ? ' active' : ''}`}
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
        <Modal title={labels.saveModalTitle} onClose={() => setSaveModalOpen(false)}>
          <label className="auth-field-label">{labels.saveNameLabel}</label>
          <input
            className="auth-input"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            maxLength={maxSavedNameLength}
            autoFocus
          />
          {userRole === 'admin' && (
            <>
              <div className="ai-effect-save-global-row">
                <ToggleSwitch checked={saveGlobal} onChange={setSaveGlobal} />
                <span>{labels.saveGlobalToggleLabel}</span>
              </div>
              {renderSaveExtraFields?.(saveGlobal)}
            </>
          )}
          <button className="btn-full" disabled={saving || !saveName.trim()} onClick={() => void handleConfirmSave()}>
            {saving ? <Loader compact /> : labels.saveConfirmLabel}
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

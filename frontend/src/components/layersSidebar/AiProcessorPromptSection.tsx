import { useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Send, X } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import Loader from '../Loader.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';
import { FontSelect } from './TextStyleControls.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { useAiGenerationStatus } from '../AiGenerationStatusContext.js';
import { useAiCredits } from '../AiCreditsContext.js';
import { verifyAiProcessorCandidate } from './aiEffectVerify.js';
import {
  AiEffectGenerationExhaustedError,
  MAX_VERIFY_ATTEMPTS,
  generateVerifiedAiEffect,
  isRetryableApiError,
  reportVerifyOutcome,
} from './aiEffectGenerate.js';
import { MAX_ATTACHED_IMAGE_SOURCE_BYTES, resizeImageForPrompt } from './promptImageAttach.js';
import PromptHistoryModal from './PromptHistoryModal.js';

/** Resolves each schema param's current value: kept from `existing` if that key was already set
 * (a "fix" that keeps a param preserves the user's tuning), otherwise the schema's default —
 * same logic as AiEffectPromptSection.tsx's own `valuesFromSchema`. */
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
 * Structural subset of `Layer` this file actually reads/writes — narrow enough that
 * `ProjectModuleChainList.tsx` can also drive these components with a `ProcessorChainFields`-
 * shaped host plus a reserved pseudo-id (`GLOBAL_AI_PROCESSOR_KEY`), instead of a real `Layer`.
 * A real `Layer` structurally satisfies this too, so the per-layer chain's existing call sites
 * (`ModuleChainList.tsx`) need no changes.
 */
export interface AiProcessorHost {
  id: string;
  aiProcessorSource?: string;
  aiProcessorPrompt?: string;
  aiProcessorParamSchema?: Record<string, unknown>;
  aiProcessorParams?: Record<string, unknown>;
  aiProcessorFont?: string;
  aiProcessorFixHistory?: string[];
  aiProcessorFixHadImage?: boolean[];
  aiProcessorPromptHadImage?: boolean;
}

interface Props {
  layer: AiProcessorHost;
  onChange: (patch: Partial<AiProcessorHost>) => void;
}

/**
 * Prompt/fix UI for the 'aiCustom' processor chain step — same chat-style generate/fix pattern as
 * AiEffectPromptSection.tsx (single input, defaults to "fix" once a step exists, a toggle switches
 * to "start over", a reference image can be attached), deliberately NOT a generalization of that
 * component: this one has no save-to-library (v1 scope — see CLAUDE.md's Case B note on this
 * feature), so forking avoids threading an unused flag through the richer component. The
 * image-attach mechanics themselves (resize/reencode, size cap) are shared via
 * promptImageAttach.ts rather than duplicated.
 *
 * Reads/writes `layer.aiProcessorSource`/`aiProcessorPrompt`/`aiProcessorParamSchema`/
 * `aiProcessorFixHistory`/`aiProcessorParams` — the processor-step equivalent of the generator's
 * `effectParams.aiSource` etc. (see `client.ts`'s `Layer` interface). Shares
 * `AiGenerationStatusContext`/`AiCreditsContext` with the generator prompt panel (same underlying
 * credit pool and backend generations log — see backend routes.ts's `target` handling), but uses
 * a distinct status key (`${layer.id}:aiProcessor`) so a layer that has both an AI effect AND an
 * AI processing step doesn't have one generation's busy/error state clobber the other's.
 */
export default function AiProcessorPromptSection({ layer, onChange }: Props) {
  const { t } = useT();
  const { statuses, setLayerStatus } = useAiGenerationStatus();
  const statusKey = `${layer.id}:aiProcessor`;
  const currentPrompt = layer.aiProcessorPrompt ?? '';
  const currentSource = layer.aiProcessorSource ?? '';
  const hasSource = currentSource.length > 0;
  const fixHistory = layer.aiProcessorFixHistory ?? [];
  const promptHadImage = layer.aiProcessorPromptHadImage === true;
  // Index-aligned with fixHistory — see client.ts's Layer.aiProcessorFixHadImage doc comment.
  const fixHadImage = (layer.aiProcessorFixHadImage ?? []).slice(0, fixHistory.length);
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  // One-off reference image for the next message only — not persisted onto the layer, cleared
  // once that message is sent. Same pattern as AiEffectPromptSection.tsx's own attach state.
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [forceGenerate, setForceGenerate] = useState(false);
  const { status: creditStatus, refresh: refreshCredits, applyBalance: applyCreditsBalance } = useAiCredits();

  const sharedStatus = statuses.get(statusKey) ?? null;
  const busy = sharedStatus?.phase === 'busy' ? sharedStatus.action : null;
  const error = sharedStatus?.phase === 'error' ? sharedStatus.message : '';
  const anyBusy = busy !== null;
  const mode: 'generate' | 'fix' = !hasSource || forceGenerate ? 'generate' : 'fix';
  const outOfCredits = creditStatus !== null && !creditStatus.unlimited
    && (creditStatus.balance ?? 0) <= 0 && (creditStatus.bonusBalance ?? 0) <= 0;

  const applyGenerated = (prompt: string, code: string, paramSchema: ParamSchema, hadImage: boolean) => {
    onChange({
      aiProcessorSource: code,
      aiProcessorPrompt: prompt,
      aiProcessorParamSchema: paramSchema,
      aiProcessorFixHistory: undefined,
      aiProcessorFixHadImage: undefined,
      aiProcessorPromptHadImage: hadImage,
      aiProcessorParams: valuesFromSchema(paramSchema),
    });
  };

  const applyFixed = (code: string, paramSchema: ParamSchema, appliedInstruction: string, hadImage: boolean) => {
    onChange({
      aiProcessorSource: code,
      aiProcessorParamSchema: paramSchema,
      aiProcessorFixHistory: [...fixHistory, appliedInstruction],
      aiProcessorFixHadImage: [...fixHadImage, hadImage],
      aiProcessorParams: valuesFromSchema(paramSchema, layer.aiProcessorParams),
    });
  };

  const handleGenerate = async (prompt: string) => {
    const label = shortLabel(prompt);
    const imageDataUrl = attachedImage?.dataUrl;
    setLayerStatus(statusKey, { phase: 'busy', action: 'generate', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    try {
      const { code, paramSchema, creditsRemaining } = await generateVerifiedAiEffect(
        prompt,
        layer.id,
        (p) => setLayerStatus(statusKey, { phase: 'busy', action: 'generate', attempt: p.attempt, maxAttempts: p.maxAttempts, step: p.step, label }),
        imageDataUrl,
        'processor',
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
          response = await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction, priorInstructions: fixHistory, imageDataUrl }, groupId, attempt, 'processor');
        } catch (err) {
          if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
          throw err;
        }
        const { id: logId, code, paramSchema, creditsRemaining } = response;
        if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);

        setLayerStatus(statusKey, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying', label });
        const verified = await verifyAiProcessorCandidate(code, paramSchema, layer.id);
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
    if (anyBusy) return;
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

      <div className="ai-effect-chat-row">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => void handleAttachFile(e)}
          disabled={anyBusy || attaching}
        />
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
        <button
          type="button"
          className="btn-icon ai-effect-send-btn"
          disabled={anyBusy || !draft.trim() || outOfCredits}
          onClick={handleSend}
          title={outOfCredits
            ? t('aiEffectCreditsExhausted')
            : `${mode === 'generate' ? t('aiEffectGenerate') : t('aiEffectFix')} — ${t('aiEffectSendCost')}`}
        >
          {anyBusy ? <Loader compact /> : <Send size={14} />}
          {!anyBusy && <span className="ai-effect-send-cost">1</span>}
        </button>
      </div>
      {outOfCredits && <div className="auth-error">{t('aiEffectCreditsExhausted')}</div>}
      {attachError && <div className="auth-error">{attachError}</div>}
      {error && <div className="auth-error">{error}</div>}

      {historyOpen && (
        <PromptHistoryModal
          prompt={currentPrompt}
          promptHadImage={promptHadImage}
          fixHistory={fixHistory}
          fixHadImage={fixHadImage}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </SidebarSection>
  );
}

/**
 * Font picker for the processor step's own generated text (`layer.aiProcessorFont`) — same
 * mechanism as `LayerDynamicSections.tsx`'s `EffectFontSection`, just reading/writing
 * `aiProcessorFont` directly (a dedicated top-level field, unlike the effect's `aiFont` which
 * lives inside `effectParams`) rather than a nested spread. Rendered only when
 * `aiSourceUsesFont(layer.aiProcessorSource)` is true (ModuleChainList.tsx's call site) — the
 * same source-text sniff `EffectFontSection`'s caller uses, since `params.font` is the identical
 * reserved key in both `draw()` and `process()` sandboxes (`AiSandboxRunner`'s shared surface).
 */
export function AiProcessorFontSection({ layer, onChange }: Props) {
  const { t } = useT();
  return (
    <SidebarSection title={t('aiEffectFontSectionTitle')}>
      <FontSelect
        value={layer.aiProcessorFont ?? 'Roboto'}
        onChange={(font) => onChange({ aiProcessorFont: font })}
      />
    </SidebarSection>
  );
}

/**
 * Tunable knobs the generated `process()` declared (`layer.aiProcessorParamSchema`, e.g. a
 * "color" param for an explicitly-requested color, or an intensity slider) — the processor-step
 * equivalent of `LayerDynamicSections.tsx`'s `EffectParamsSection`. Rendered as a sibling section
 * to `AiProcessorPromptSection` (not nested inside it) so it gets its own `SidebarSection` heading
 * rather than double-nesting one inside the prompt panel's. `current`/`onChange` work directly
 * against `layer.aiProcessorParams` — unlike `EffectParamsSection`'s special-cased spread (that
 * component's target, `effectParams`, also carries aiSource/aiPrompt/etc., so a naive prune would
 * drop them), `aiProcessorParams` holds ONLY these schema values, nothing else, so
 * `SchemaParamsPanel`'s own schema-key pruning is already exactly the right `onChange` payload.
 */
interface ParamsSectionProps extends Props {
  /** For `type: "image"` params — see LayerEditorFrame.tsx's LayerCommonProps doc comment. */
  onUploadImage?: (file: File) => Promise<string>;
}

export function AiProcessorParamsSection({ layer, onChange, onUploadImage }: ParamsSectionProps) {
  const { t } = useT();
  const schema = layer.aiProcessorParamSchema as ParamSchema | undefined;
  if (!schema || Object.keys(schema).length === 0) return null;

  const defaults = Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
  const current = { ...defaults, ...(layer.aiProcessorParams ?? {}) };
  return (
    <SchemaParamsPanel
      title={t('aiProcessorParametersTitle')}
      schema={schema}
      current={current}
      onChange={(params) => onChange({ aiProcessorParams: params })}
      resetTitle={t('resetTransform')}
      onUploadImage={onUploadImage}
    />
  );
}

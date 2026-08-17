import { useEffect, useState } from 'react';
import { RotateCcw, Send, Star, X } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import Loader from '../Loader.js';
import Modal from '../Modal.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';
import { api, ApiError } from '../../api/client.js';
import type { Layer } from '../../api/client.js';
import type { EffectCategory, ParamSchema } from '@shared/effects/definitions.js';
import { EFFECT_CATEGORY_LABELS, EFFECT_CATEGORY_ORDER } from '@shared/effects/registry.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { verifyAiEffectCandidate } from './aiEffectVerify.js';
import { useAiGenerationStatus } from '../AiGenerationStatusContext.js';

const MAX_SAVED_EFFECT_NAME_LENGTH = 80;
const MAX_GLOBAL_EFFECT_ICON_LENGTH = 8;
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
// Bounds real cost (each attempt is a real OpenAI call, on top of the existing per-user daily
// quota) and guarantees a single Generate/Fix click can't loop forever on something that just
// won't hold together.
const MAX_VERIFY_ATTEMPTS = 3;

interface Props {
  layer: Layer;
  /** Gates the "save as a global effect" option (CLAUDE.md) — admin-only. */
  userRole?: 'user' | 'admin';
  /** Polls the live preview engine for a reason this layer's compiled effect isn't drawing
   * correctly right now. Purely informational — see the component doc comment for why nothing
   * automatic happens in response to this once the user has already seen the effect running. */
  getRuntimeIssue?: () => RuntimeIssue | null;
  onChange: (params: Record<string, unknown>) => void;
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

// The backend can reject a request before it ever produces a candidate to verify — e.g. the
// generated code itself referenced a forbidden identifier (validation_rejected) or the OpenAI
// call itself failed (generation_failed). Both are worth a silent retry, same as a verify
// rejection, just one step earlier in the pipeline: retrying has a real chance of succeeding
// since nothing about the user's own request was the problem. moderation_rejected is NOT in this
// set on purpose — that's a judgment on the prompt/instruction text itself, which retrying
// unchanged will not affect.
const RETRYABLE_REASONS = new Set(['validation_rejected', 'generation_failed']);

function isRetryableApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && !!err.reason && RETRYABLE_REASONS.has(err.reason);
}

/** Fire-and-forget: this only feeds the admin generations log (see generationLog.ts backend-side)
 * — never blocks or affects the retry loop, and a failure to report is not worth surfacing to the
 * user, who has nothing to do about it. */
function reportVerifyOutcome(id: string, result: Awaited<ReturnType<typeof verifyAiEffectCandidate>>): void {
  void api.aiEffects
    .reportVerifyOutcome(
      result.ok
        ? { id, status: 'accepted' }
        : { id, status: 'rejected', reason: result.reason, kind: result.kind },
    )
    .catch(() => {});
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
export default function AiEffectPromptSection({ layer, userRole, getRuntimeIssue, onChange }: Props) {
  const { t, lang } = useT();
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
  const [draft, setDraft] = useState('');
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

  const sharedStatus = statuses.get(layer.id) ?? null;
  const busy = sharedStatus?.phase === 'busy' ? sharedStatus.action : null;
  const error = sharedStatus?.phase === 'error' ? sharedStatus.message : '';
  const anyBusy = busy !== null;
  const mode: 'generate' | 'fix' = !hasSource || forceGenerate ? 'generate' : 'fix';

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

  const applyGenerated = (prompt: string, code: string, paramSchema: ParamSchema) => {
    onChange({
      ...layer.effectParams,
      aiSource: code,
      aiPrompt: prompt,
      aiParamSchema: paramSchema,
      // A fresh generate discards the old effect entirely — any fix history belongs to that old
      // code, not this new one, and would otherwise carry over via the ...layer.effectParams spread.
      aiFixHistory: undefined,
      ...valuesFromSchema(paramSchema),
    });
  };

  const applyFixed = (code: string, paramSchema: ParamSchema, appliedInstruction: string) => {
    onChange({
      ...layer.effectParams,
      aiSource: code,
      aiParamSchema: paramSchema,
      aiFixHistory: [...fixHistory, appliedInstruction],
      ...valuesFromSchema(paramSchema, layer.effectParams),
    });
  };

  const handleGenerate = async (prompt: string) => {
    const label = shortLabel(prompt);
    setLayerStatus(layer.id, { phase: 'busy', action: 'generate', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    const groupId = crypto.randomUUID();
    let action: 'generate' | 'fix' = 'generate';
    let previousCode = '';
    let instruction = '';

    try {
      for (let attempt = 1; attempt <= MAX_VERIFY_ATTEMPTS; attempt++) {
        setLayerStatus(layer.id, { phase: 'busy', action, attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

        let response: { id: string; code: string; paramSchema: ParamSchema };
        try {
          response = action === 'generate'
            ? await api.aiEffects.generate(prompt, groupId, attempt)
            : await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction }, groupId, attempt);
        } catch (err) {
          if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
          throw err;
        }
        const { id: logId, code, paramSchema } = response;

        setLayerStatus(layer.id, { phase: 'busy', action, attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying', label });
        const verified = await verifyAiEffectCandidate(code, paramSchema, layer.id);
        reportVerifyOutcome(logId, verified);
        if (verified.ok) {
          applyGenerated(prompt, code, paramSchema);
          setDraft('');
          setForceGenerate(false);
          setLayerStatus(layer.id, null);
          return;
        }

        previousCode = code;
        // A compile failure means the code is fundamentally broken — worth a fresh attempt rather
        // than iterating on something that never ran. A runtime failure means it basically worked,
        // so a targeted fix has a better shot than starting over.
        action = verified.kind === 'compile' ? 'generate' : 'fix';
        instruction = `The generated effect didn't work: ${verified.reason}. Fix it so it runs reliably, keeping the overall visual idea intact.`;
      }
      setLayerStatus(layer.id, { phase: 'error', message: t('aiEffectAllAttemptsFailed'), label });
    } catch (err) {
      const message = err instanceof Error ? err.message : t('aiEffectGenerateFailed');
      setLayerStatus(layer.id, { phase: 'error', message, label });
    }
  };

  const handleFix = async (userInstruction: string) => {
    const label = shortLabel(userInstruction);
    setLayerStatus(layer.id, { phase: 'busy', action: 'fix', attempt: 1, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

    const groupId = crypto.randomUUID();
    const prompt = currentPrompt || userInstruction;
    let previousCode = currentSource;
    let instruction = userInstruction;

    try {
      for (let attempt = 1; attempt <= MAX_VERIFY_ATTEMPTS; attempt++) {
        setLayerStatus(layer.id, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating', label });

        let response: { id: string; code: string; paramSchema: ParamSchema };
        try {
          response = await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction, priorInstructions: fixHistory }, groupId, attempt);
        } catch (err) {
          if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
          throw err;
        }
        const { id: logId, code, paramSchema } = response;

        setLayerStatus(layer.id, { phase: 'busy', action: 'fix', attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying', label });
        const verified = await verifyAiEffectCandidate(code, paramSchema, layer.id);
        reportVerifyOutcome(logId, verified);
        if (verified.ok) {
          // Record the user's own original ask, not `instruction` — which may have been rewritten
          // into a retry-recovery message ("Previous attempt still didn't work...") by now if this
          // took more than one attempt. Future fixes should see what was actually requested.
          applyFixed(code, paramSchema, userInstruction);
          setDraft('');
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
    }
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text || anyBusy) return;
    if (mode === 'generate') void handleGenerate(text);
    else void handleFix(text);
  };

  const confirmSave = async () => {
    setSaving(true);
    try {
      const schema = (layer.effectParams?.aiParamSchema ?? {}) as ParamSchema;
      const baked = bakeParamSchema(schema, layer.effectParams);
      const name = saveName.trim() || t('aiEffectSavedDefaultName');
      if (saveGlobal) {
        await api.aiEffects.globalCreate({
          name,
          category: saveCategory,
          icon: saveIcon.trim() || DEFAULT_GLOBAL_EFFECT_ICON,
          code: currentSource,
          paramSchema: baked,
        });
      } else {
        await api.aiEffects.savedCreate({
          name,
          prompt: currentPrompt,
          code: currentSource,
          paramSchema: baked,
        });
      }
      showToast(t('aiEffectSavedSuccess'), 'success');
      setSaveModalOpen(false);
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
          <span className="ai-effect-current-prompt-text" title={mode === 'fix' ? currentPrompt : undefined}>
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

      <div className="ai-effect-chat-row">
        <textarea
          rows={2}
          placeholder={mode === 'generate' ? t('aiEffectPromptPlaceholder') : t('aiEffectFixPlaceholder')}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
          }}
          className="sb-textarea ai-effect-chat-input"
          disabled={anyBusy}
        />
        <button
          type="button"
          className="btn-icon ai-effect-send-btn"
          disabled={anyBusy || !draft.trim()}
          onClick={handleSend}
          title={mode === 'generate' ? t('aiEffectGenerate') : t('aiEffectFix')}
        >
          {anyBusy ? <Loader compact /> : <Send size={14} />}
        </button>
      </div>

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
                <>
                  <label className="auth-field-label">{t('aiEffectSaveCategoryLabel')}</label>
                  <select
                    className="auth-input"
                    value={saveCategory}
                    onChange={(e) => setSaveCategory(e.target.value as EffectCategory)}
                  >
                    {EFFECT_CATEGORY_ORDER.map((category) => (
                      <option key={category} value={category}>{EFFECT_CATEGORY_LABELS[category][lang]}</option>
                    ))}
                  </select>
                  <label className="auth-field-label">{t('aiEffectSaveIconLabel')}</label>
                  <input
                    className="auth-input"
                    value={saveIcon}
                    onChange={(e) => setSaveIcon(e.target.value)}
                    maxLength={MAX_GLOBAL_EFFECT_ICON_LENGTH}
                  />
                </>
              )}
            </>
          )}
          <button className="btn-full" disabled={saving || !saveName.trim()} onClick={() => void confirmSave()}>
            {saving ? <Loader compact /> : t('aiEffectSaveConfirm')}
          </button>
        </Modal>
      )}
    </SidebarSection>
  );
}

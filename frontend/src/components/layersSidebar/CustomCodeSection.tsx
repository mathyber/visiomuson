import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, Star } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import Loader from '../Loader.js';
import Modal from '../Modal.js';
import ToggleSwitch from '../ToggleSwitch.js';
import EffectCategoryIconFields from '../EffectCategoryIconFields.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { Layer } from '../../api/client.js';
import type { EffectCategory, ParamSchema } from '@shared/effects/definitions.js';
import { EFFECT_CATEGORY_ORDER, resolvePaletteColors, type PaletteSpec } from '@shared/effects/registry.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { getPalette } from '../../visualizer/palettes.js';
import { captureAiEffectThumbnail } from './captureAiEffectThumbnail.js';
import { verifyAiEffectCandidate } from './aiEffectVerify.js';
import { bakeParamSchema, valuesFromSchema } from './aiPromptShared.js';
import {
  CUSTOM_CODE_MARKER_KEY,
  CUSTOM_CODE_STARTER,
  CUSTOM_CODE_STARTER_SCHEMA,
  MAX_CUSTOM_CODE_LENGTH,
  parseParamSchemaJson,
  stringifyParamSchema,
} from './customCode.js';

const RUNTIME_ISSUE_POLL_MS = 700;
const MAX_SAVED_EFFECT_NAME_LENGTH = 80;
const DEFAULT_GLOBAL_EFFECT_ICON = '✨';

interface Props {
  layer: Layer;
  /** Gates the "save as a global effect" option, exactly as in AiEffectPromptSection.tsx. The
   * section as a whole is already admin-only (see AiEffectLayerPanel.tsx) — this only decides
   * whether the *global* target is offered on top of the personal library. */
  userRole?: 'user' | 'admin';
  /** Polls the live preview engine for a reason the compiled code isn't drawing right now — this
   * is what surfaces a syntax/runtime error after Apply, since applying deliberately doesn't wait
   * for the (slow, 4K worst-case) verification pass. */
  getRuntimeIssue?: () => RuntimeIssue | null;
  onChange: (params: Record<string, unknown>) => void;
}

/**
 * Hand-written counterpart to AiEffectPromptSection: same `'aicustom'` layer, same
 * `effectParams.aiSource`/`aiParamSchema` storage and therefore the same sandbox, params panel,
 * render path and "save to library" targets — only the *authoring* differs (a code editor instead
 * of a prompt chat). See customCode.ts for the marker that tells the two apart.
 *
 * Apply writes the draft straight onto the layer without waiting for verification: the whole point
 * of a code editor is a tight edit → see-it-run loop, and a broken draw() surfaces within a frame
 * via getRuntimeIssue anyway. The full worst-case stress pass (verifyAiEffectCandidate — 4K, every
 * param maxed, audio extremes; the same one gating every AI generation before it's ever shown) is
 * a separate on-demand button instead, for when the author wants that guarantee before saving.
 */
export default function CustomCodeSection({ layer, userRole, getRuntimeIssue, onChange }: Props) {
  const { t } = useT();
  const { showToast } = useToast();

  const appliedCode = typeof layer.effectParams?.aiSource === 'string' ? layer.effectParams.aiSource : '';
  const appliedSchema = useMemo<ParamSchema>(
    () => (layer.effectParams?.aiParamSchema ?? {}) as ParamSchema,
    [layer.effectParams?.aiParamSchema],
  );

  // Drafts are local: typing must not re-render/recompile the live effect on every keystroke, so
  // the layer only ever sees a finished Apply. Re-seeded when the selected layer changes (the
  // panel is remounted per layer via its key, but an id-keyed reset keeps that independent of the
  // parent's keying choice).
  const [codeDraft, setCodeDraft] = useState(appliedCode || CUSTOM_CODE_STARTER);
  const [schemaDraft, setSchemaDraft] = useState(() => stringifyParamSchema(
    Object.keys(appliedSchema).length > 0 ? appliedSchema : CUSTOM_CODE_STARTER_SCHEMA,
  ));
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyOk, setVerifyOk] = useState(false);
  const [runtimeIssue, setRuntimeIssue] = useState<RuntimeIssue | null>(null);

  const seededForLayerRef = useRef(layer.id);
  useEffect(() => {
    if (seededForLayerRef.current === layer.id) return;
    seededForLayerRef.current = layer.id;
    setCodeDraft(appliedCode || CUSTOM_CODE_STARTER);
    setSchemaDraft(stringifyParamSchema(Object.keys(appliedSchema).length > 0 ? appliedSchema : CUSTOM_CODE_STARTER_SCHEMA));
    setError('');
    setVerifyOk(false);
  }, [layer.id, appliedCode, appliedSchema]);

  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveGlobal, setSaveGlobal] = useState(false);
  const [saveCategory, setSaveCategory] = useState<EffectCategory>(EFFECT_CATEGORY_ORDER[0]);
  const [saveIcon, setSaveIcon] = useState(DEFAULT_GLOBAL_EFFECT_ICON);

  // Parsed once per keystroke so both the Apply gate and Apply/Verify themselves agree on what
  // the schema box currently means — an unparseable draft counts as dirty (there's an edit to
  // act on; Apply is what surfaces the actual error message).
  const parsedDraftSchema = useMemo(() => parseParamSchemaJson(schemaDraft), [schemaDraft]);
  const dirty = codeDraft.trim() !== appliedCode
    || !parsedDraftSchema.ok
    || JSON.stringify(parsedDraftSchema.schema) !== JSON.stringify(appliedSchema);

  // Same passive poll AiPromptShell runs — reports on whatever is currently compiled, never acts
  // on it. Only meaningful once something has actually been applied.
  useEffect(() => {
    if (!appliedCode || !getRuntimeIssue) {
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
  }, [appliedCode, getRuntimeIssue]);

  const readDraft = (): { code: string; schema: ParamSchema } | null => {
    const code = codeDraft.trim();
    if (!code) {
      setError(t('customCodeEmptyError'));
      return null;
    }
    // Mirrors the backend's validateGeneratedCode(code, 'draw') entry-point check — caught here so
    // a missing/renamed entry point reads as an editor error rather than a silent no-op layer.
    if (!/function\s+draw\s*\(/.test(code)) {
      setError(t('customCodeNoDrawError'));
      return null;
    }
    if (!parsedDraftSchema.ok) {
      setError(parsedDraftSchema.error);
      return null;
    }
    setError('');
    return { code, schema: parsedDraftSchema.schema };
  };

  const handleApply = () => {
    const draft = readDraft();
    if (!draft) return;
    setVerifyOk(false);
    onChange({
      ...layer.effectParams,
      [CUSTOM_CODE_MARKER_KEY]: true,
      aiSource: draft.code,
      aiParamSchema: draft.schema,
      // Keeps tuning for params that survived an edit, defaults for newly-declared ones — same
      // rule the AI fix path uses.
      ...valuesFromSchema(draft.schema, layer.effectParams),
    });
  };

  const handleVerify = async () => {
    const draft = readDraft();
    if (!draft) return;
    setVerifying(true);
    setVerifyOk(false);
    try {
      const result = await verifyAiEffectCandidate(draft.code, draft.schema, layer.id);
      if (result.ok) setVerifyOk(true);
      else setError(`${t('customCodeVerifyFailed')}: ${result.reason}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('customCodeVerifyFailed'));
    } finally {
      setVerifying(false);
    }
  };

  const handleReset = () => {
    setCodeDraft(CUSTOM_CODE_STARTER);
    setSchemaDraft(stringifyParamSchema(CUSTOM_CODE_STARTER_SCHEMA));
    setError('');
    setVerifyOk(false);
  };

  const handleConfirmSave = async () => {
    // The only place code length actually matters: the layer itself holds any amount, but the
    // library's stored `code` column is capped (routes.ts's MAX_PREVIOUS_CODE_LENGTH). Checked
    // here rather than as an editor-wide cap so writing/running a long effect stays unrestricted.
    if (appliedCode.length > MAX_CUSTOM_CODE_LENGTH) {
      showToast(t('customCodeTooLongError').replace('{max}', String(MAX_CUSTOM_CODE_LENGTH)), 'error');
      return;
    }
    setSaving(true);
    try {
      const baked = bakeParamSchema(appliedSchema, layer.effectParams);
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
          code: appliedCode,
          paramSchema: baked,
          palette,
        })
        // `prompt` is a required column for a personal saved effect (there was never a prompt
        // here) — the name is the only honest thing to put in it.
        : await api.aiEffects.savedCreate({
          name,
          prompt: name,
          code: appliedCode,
          paramSchema: baked,
          palette,
        });
      showToast(t('aiEffectSavedSuccess'), 'success');
      setSaveModalOpen(false);

      // Best-effort, exactly as in AiEffectPromptSection.tsx — a failed capture never undoes the
      // save above, the picker just shows a placeholder until it's re-saved.
      try {
        const resolvedPalette = resolvePaletteColors(palette) ?? getPalette('neon');
        const blob = await captureAiEffectThumbnail(appliedCode, baked, resolvedPalette);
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
    <SidebarSection title={t('customCodeSectionTitle')}>
      <div className="custom-code-toolbar">
        <span className="custom-code-hint">{t('customCodeSignatureHint')}</span>
        <button
          type="button"
          className="btn-icon btn-icon-sm"
          title={t('customCodeReset')}
          onClick={handleReset}
        >
          <RotateCcw size={10} />
        </button>
        {appliedCode && (
          <button
            type="button"
            className="btn-icon btn-icon-sm"
            title={t('aiEffectSaveToLibrary')}
            disabled={dirty}
            onClick={() => { setSaveName(''); setSaveModalOpen(true); }}
          >
            <Star size={10} />
          </button>
        )}
      </div>

      <textarea
        className="sb-textarea custom-code-input"
        rows={14}
        spellCheck={false}
        value={codeDraft}
        onChange={(e) => { setCodeDraft(e.target.value); setVerifyOk(false); }}
      />

      <label className="sb-label custom-code-schema-label">{t('customCodeParamsLabel')}</label>
      <textarea
        className="sb-textarea custom-code-input"
        rows={6}
        spellCheck={false}
        value={schemaDraft}
        onChange={(e) => { setSchemaDraft(e.target.value); setVerifyOk(false); }}
      />

      <div className="custom-code-actions">
        <button type="button" className="btn-full" disabled={!dirty} onClick={handleApply}>
          {t('customCodeApply')}
        </button>
        <button type="button" className="btn-full" disabled={verifying} onClick={() => void handleVerify()}>
          {verifying ? <Loader compact /> : verifyOk ? <><Check size={12} /> {t('customCodeVerifyOk')}</> : t('customCodeVerify')}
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
                <EffectCategoryIconFields
                  category={saveCategory}
                  onCategoryChange={setSaveCategory}
                  icon={saveIcon}
                  onIconChange={setSaveIcon}
                />
              )}
            </>
          )}
          <button className="btn-full" disabled={saving || !saveName.trim()} onClick={() => void handleConfirmSave()}>
            {saving ? <Loader compact /> : t('aiEffectSaveConfirm')}
          </button>
        </Modal>
      )}
    </SidebarSection>
  );
}

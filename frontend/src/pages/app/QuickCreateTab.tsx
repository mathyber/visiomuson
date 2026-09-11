import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, Music, Send, Sparkles } from 'lucide-react';
import { useT } from '../../i18n/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { api, type Layer, type UserAudioListItem } from '../../api/client.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import Loader from '../../components/Loader.js';
import { AccountAudioLibraryButton } from '../../components/AccountAudioLibraryButton.js';
import { useAiModels, pickDefaultModelId } from '../../components/AiModelsContext.js';
import { useAiCredits } from '../../components/AiCreditsContext.js';
import { InlineLabeledSelect, InlineLabeledTextInput } from '../../components/InlineLabeledSelect.js';
import { LAST_MODEL_STORAGE_KEY } from '../../components/layersSidebar/aiPromptShared.js';
import { ImageParamField } from '../../components/SchemaParamsPanel.js';
import AspectRatioField from '../../components/AspectRatioField.js';
import type { AspectRatio } from '../../components/CanvasArea.js';
import { DEFAULT_TRANSFORM } from '../../visualizer/transform.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR, DEFAULT_CROSSING_DETECTORS } from '@shared/audioDefaults.js';
import { resizeImageForPrompt, MAX_ATTACHED_IMAGE_SOURCE_BYTES } from '../../components/layersSidebar/promptImageAttach.js';
import { generateQuickAiEffect, type QuickRequiredParam } from '../../quickCreate/generateQuickAiEffect.js';
import { MAX_AI_PROMPT_LENGTH, type GenerateLoopStep } from '../../components/layersSidebar/aiEffectGenerate.js';
import { createQuickAiEffectLayer } from '../../layers/layerFactories.js';
import { SliderRow } from '../../components/Sidebar.js';

// Matches backend/src/uploads/imageValidation.ts's IMAGE_TYPES_BY_EXT — the upload route rejects a
// filename whose extension doesn't match this table (or has none at all), so `dataUrlToFile` must
// give the resulting File a real, matching extension, not just a bare base name.
const EXT_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

async function dataUrlToFile(dataUrl: string, baseName: string): Promise<File> {
  const blob = await fetch(dataUrl).then((r) => r.blob());
  const ext = EXT_BY_MIME[blob.type] ?? '.png';
  return new File([blob], `${baseName}${ext}`, { type: blob.type });
}

/**
 * Entry point for Quick Create (see CLAUDE.md-adjacent quickCreate/): a one-form shortcut that
 * generates a whole project as a single `'aicustom'` effect layer. Standalone — not mounted inside
 * `App.tsx`, so project creation here is a plain one-shot `api.projects.create` call (mirroring
 * `analysis/highlightProjectPipeline.ts`'s `createProjectFromCandidate`), not `handleProjectSave`.
 */
export default function QuickCreateTab() {
  const { t } = useT();
  const { user } = useAuth();
  const navigate = useNavigate();
  const eligible = Boolean(user) && user?.emailVerified !== false && Boolean(user?.aiEffectsEnabled);
  // Same model-resolution/credits pattern as AiPromptShell.tsx, including the picker (shown only
  // when there's an actual choice) and the remembered-last-pick localStorage key, shared with it —
  // see LAST_MODEL_STORAGE_KEY's doc comment.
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
      setModelIdState(pickDefaultModelId(models));
    }
  }, [models, modelId]);
  const selectedModel = models?.find((m) => m.id === modelId);
  const { status: creditStatus, refresh: refreshCredits, applyBalance: applyCreditsBalance } = useAiCredits();
  const outOfCredits = creditStatus !== null && !creditStatus.unlimited
    && (creditStatus.balance ?? 0) <= 0 && (creditStatus.bonusBalance ?? 0) <= 0;

  const [wish, setWish] = useState('');
  // Resized eagerly on pick (not just before submit) so the thumbnail preview below reuses the
  // same value instead of re-deriving it or creating a separate, never-revoked object URL.
  const [styleImageDataUrl, setStyleImageDataUrl] = useState<string | null>(null);
  // No project exists yet to upload against, so this reuses ImageParamField's own no-onUploadImage
  // fallback (plain FileReader data URL) purely for the picker/preview — it is NOT what actually
  // gets saved. Fastify's default bodyLimit is 1MB (backend/src/index.ts's `Fastify({...})`, no
  // override), so baking a full-resolution data URL straight into `POST /api/projects`' JSON body
  // reliably blows past that and the connection gets reset rather than a clean 413. handleSubmit
  // below converts it back to a File and uploads it for real via the dedicated multipart
  // `/:id/images` route (its own, much higher, @fastify/multipart file-size limit) once the project
  // exists, same as the second (post-creation) screen's real onUploadImage already does.
  const [coverImageDataUrl, setCoverImageDataUrl] = useState<string | null>(null);
  // Optional — attached as the project's audio track after creation (api.projects.uploadAudio),
  // same real upload as the resulting project's own Sidebar "Load File" would do; not required to
  // generate or create the project.
  const [audioFile, setAudioFile] = useState<File | null>(null);
  // Alternative to audioFile — picked from the account's audio library instead of a fresh upload;
  // attached after project creation via api.projects.update's audioAssetId, mirroring Sidebar.tsx's
  // AccountAudioLibraryButton flow (App.tsx's handleSelectAccountAudio).
  const [pickedAudioAsset, setPickedAudioAsset] = useState<UserAudioListItem | null>(null);
  const [audioDragOver, setAudioDragOver] = useState(false);
  const [imageDragOver, setImageDragOver] = useState(false);
  const [accountAudioItems, setAccountAudioItems] = useState<UserAudioListItem[]>([]);
  const [accountAudioListLoading, setAccountAudioListLoading] = useState(false);
  const accountAudioListFetchedRef = useRef(false);
  const requestAccountAudioList = useCallback(() => {
    if (accountAudioListFetchedRef.current) return;
    accountAudioListFetchedRef.current = true;
    setAccountAudioListLoading(true);
    void api.audioAssets.list()
      .then((res) => setAccountAudioItems(res.items))
      .catch(() => {
        setAccountAudioItems([]);
        accountAudioListFetchedRef.current = false;
      })
      .finally(() => setAccountAudioListLoading(false));
  }, []);
  const selectedAudioName = audioFile?.name ?? pickedAudioAsset?.fileName ?? null;
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [trackName, setTrackName] = useState('');
  const [artistName, setArtistName] = useState('');
  const [releaseDate, setReleaseDate] = useState('');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [progressStep, setProgressStep] = useState<GenerateLoopStep>('generating');
  const [error, setError] = useState('');

  const handleStyleImagePick = async (file: File | null) => {
    if (!file) { setStyleImageDataUrl(null); return; }
    if (!file.type.startsWith('image/') || file.size > MAX_ATTACHED_IMAGE_SOURCE_BYTES) {
      setError(t('aiEffectAttachImageFailed'));
      return;
    }
    setError('');
    setStyleImageDataUrl(await resizeImageForPrompt(file));
  };

  // Same behavior as AiPromptShell.tsx's handlePasteImage — lets a picture copied from elsewhere
  // (screenshot tool, browser, file manager) be pasted straight into the wish textarea as the
  // style-reference image, instead of requiring the attach button. Only intercepts the paste when
  // it actually carries image data, so pasting text keeps behaving exactly as the browser default.
  const handlePasteImage = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (busy) return;
    const imageItem = Array.from(e.clipboardData.items).find((item) => item.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (!file) return;
    e.preventDefault();
    void handleStyleImagePick(file);
  };

  const requiredParams = useMemo<QuickRequiredParam[]>(() => {
    const params: QuickRequiredParam[] = [];
    if (coverImageDataUrl) params.push({ key: 'coverImage', type: 'image', purpose: 'the cover artwork image' });
    if (trackName.trim()) params.push({ key: 'trackName', type: 'text', purpose: 'the track name text' });
    if (artistName.trim()) params.push({ key: 'artistName', type: 'text', purpose: 'the artist name text' });
    if (releaseDate.trim()) params.push({ key: 'releaseDate', type: 'text', purpose: 'the release date text' });
    if (extra.trim()) params.push({ key: 'extra', type: 'text', purpose: 'additional text/metadata the user wants included' });
    return params;
  }, [coverImageDataUrl, trackName, artistName, releaseDate, extra]);

  const handleSubmit = async () => {
    const trimmedWish = wish.trim();
    if (!trimmedWish || busy || outOfCredits) return;
    setBusy(true);
    setProgressStep('generating');
    setError('');
    try {
      const layerId = crypto.randomUUID();
      const { code, paramSchema, palette, creditsRemaining } = await generateQuickAiEffect(
        trimmedWish,
        layerId,
        requiredParams,
        (p) => setProgressStep(p.step),
        styleImageDataUrl ?? undefined,
        modelId,
        aspectRatio,
      );
      if (creditsRemaining !== null) applyCreditsBalance(creditsRemaining);

      const paramOverrides: Record<string, unknown> = {};
      if (trackName.trim()) paramOverrides.trackName = trackName.trim();
      if (artistName.trim()) paramOverrides.artistName = artistName.trim();
      if (releaseDate.trim()) paramOverrides.releaseDate = releaseDate.trim();
      if (extra.trim()) paramOverrides.extra = extra.trim();

      const layer = createQuickAiEffectLayer(layerId, code, trimmedWish, paramSchema, paramOverrides, palette, Boolean(styleImageDataUrl));
      const name = [artistName.trim(), trackName.trim()].filter(Boolean).join(' - ') || t('untitledProject');
      const baseSettings = {
        layers: [layer] as Layer[],
        transform: { ...DEFAULT_TRANSFORM },
        backgroundColor: DEFAULT_BACKGROUND_COLOR,
        sensitivity: DEFAULT_AUDIO_SENSITIVITY,
        smoothing: DEFAULT_AUDIO_SMOOTHING,
        crossingDetectors: DEFAULT_CROSSING_DETECTORS.map((d) => ({ ...d })),
        aspectRatio,
      };
      // Created without the cover image first — see coverImageDataUrl's doc comment above for why
      // it can't just ride along in this request body.
      const project = await api.projects.create({ name, settings: baseSettings });

      if (coverImageDataUrl) {
        const coverFile = await dataUrlToFile(coverImageDataUrl, 'cover');
        const { imageUrl } = await api.projects.uploadImage(project.id, coverFile);
        const patchedLayer: Layer = { ...layer, effectParams: { ...layer.effectParams, coverImage: imageUrl } };
        await api.projects.update(project.id, { name, settings: { ...baseSettings, layers: [patchedLayer] } });
      }

      if (audioFile) {
        await api.projects.uploadAudio(project.id, audioFile);
      } else if (pickedAudioAsset) {
        await api.projects.update(project.id, { audioAssetId: pickedAudioAsset.id });
      }

      navigate(`/projects/${project.id}/quick`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('quickCreateFailed'));
      setBusy(false);
      // A rejected/failed attempt can still spend a credit (see backend routes.ts) — the error
      // thrown above doesn't carry the resulting balance, so re-fetch rather than guess at it.
      refreshCredits();
    }
  };

  if (!eligible) {
    return (
      <TabContentBlock label="tabQuickCreate" noData={<p className="auth-error">{t('quickCreateLockedMessage')}</p>}>
        {null}
      </TabContentBlock>
    );
  }

  return (
    <TabContentBlock>
      <>
      <div className="quick-create-tab">
        <div className="quick-create-block">
          <div className='quick-create-label'>
            <label className='tab-content-block-title'>{t('tabQuickCreate')}</label>
            <div className='tab-content-block-description'>{t('quickCreateIntro')}</div>
          </div>

          <div className="quick-create-form">
            <div className="quick-create-prompt-row">
              <input
                type="file"
                accept="audio/*"
                id="quick-create-audio"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={(e) => {
                  setAudioFile(e.target.files?.[0] ?? null);
                  setPickedAudioAsset(null);
                  e.target.value = '';
                }}
              />
              <div className="quick-create-prompt-audio">
                <AccountAudioLibraryButton
                  enabled={!busy}
                  items={accountAudioItems}
                  loading={accountAudioListLoading}
                  onRequestList={requestAccountAudioList}
                  selectedKey={pickedAudioAsset ? `asset:${pickedAudioAsset.id}` : null}
                  onSelect={(item) => { setPickedAudioAsset(item); setAudioFile(null); }}
                  rowsDisabled={busy}
                  popoverClassName="quick-create-audio-popover"
                >
                  <button
                    type="button"
                    className={`btn-icon${selectedAudioName ? ' active' : ''}${audioDragOver ? ' active' : ''}`}
                    disabled={busy}
                    title={selectedAudioName ? `${t('quickCreateAudioRemove')}: ${selectedAudioName}` : t('quickCreateAudioLabel')}
                    onClick={() => {
                      if (selectedAudioName) {
                        setAudioFile(null);
                        setPickedAudioAsset(null);
                      } else {
                        document.getElementById('quick-create-audio')?.click();
                      }
                    }}
                    onDragEnter={(e) => { e.preventDefault(); if (!busy) setAudioDragOver(true); }}
                    onDragOver={(e) => { e.preventDefault(); }}
                    onDragLeave={() => setAudioDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setAudioDragOver(false);
                      if (busy) return;
                      const file = e.dataTransfer.files[0];
                      if (file && file.type.startsWith('audio/')) { setAudioFile(file); setPickedAudioAsset(null); }
                    }}
                  >
                    <Music size={14} />
                  </button>
                </AccountAudioLibraryButton>
              </div>
              <div
                className={`ai-effect-chat-row${imageDragOver ? ' ai-effect-chat-row-drag-over' : ''}`}
                onDragEnter={(e) => { e.preventDefault(); if (!busy) setImageDragOver(true); }}
                onDragOver={(e) => { e.preventDefault(); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setImageDragOver(false); }}
                onDrop={(e) => {
                  e.preventDefault();
                  setImageDragOver(false);
                  if (busy) return;
                  const file = e.dataTransfer.files[0];
                  if (file) void handleStyleImagePick(file);
                }}
              >
                <input
                  type="file"
                  accept="image/*"
                  id="quick-create-style-image"
                  style={{ display: 'none' }}
                  disabled={busy}
                  onChange={(e) => { void handleStyleImagePick(e.target.files?.[0] ?? null); e.target.value = ''; }}
                />
                <textarea
                  rows={3}
                  className="sb-textarea ai-effect-chat-input ai-effect-chat-input-with-img"
                  placeholder={t('quickCreateWishPlaceholder')}
                  value={wish}
                  maxLength={MAX_AI_PROMPT_LENGTH}
                  onChange={(e) => setWish(e.target.value)}
                  onPaste={handlePasteImage}
                  disabled={busy}
                />
                <button
                  type="button"
                  className={`btn-icon ai-effect-attach-btn${imageDragOver ? ' active' : ''}`}
                  disabled={busy}
                  title={styleImageDataUrl ? t('aiEffectAttachedImageRemove') : t('quickCreateStyleImageLabel')}
                  onClick={() => (styleImageDataUrl
                    ? setStyleImageDataUrl(null)
                    : document.getElementById('quick-create-style-image')?.click())}
                >
                  {styleImageDataUrl ? (
                    <img src={styleImageDataUrl} alt="" className="ai-effect-attach-thumb" />
                  ) : (
                    <ImagePlus size={12} />
                  )}
                </button>
                <button
                  type="button"
                  className="btn-icon ai-effect-send-btn"
                  disabled={busy || !wish.trim() || outOfCredits}
                  title={outOfCredits
                    ? t('aiEffectCreditsExhausted')
                    : `${t('quickCreateSubmit')} — ${selectedModel?.creditCost ?? 1} ${t('aiEffectCreditsUnit')}`}
                  onClick={() => void handleSubmit()}
                >
                  {busy ? <Loader compact /> : <Send size={14} />}
                  {!busy && <span className="ai-effect-send-cost">{selectedModel?.creditCost ?? 1}</span>}
                </button>
              </div>
            </div>
            {outOfCredits && <div className="auth-error">{t('aiEffectCreditsExhausted')}</div>}

            {selectedAudioName && <div className="tab-content-block-description quick-create-audio-name">
              <Music size={14}/> <div>{selectedAudioName}</div>
            </div>}
            {models && models.length > 1 && (
              <div className="quick-create-model-row">
                <InlineLabeledSelect
                  label={t('aiEffectModelLabel')}
                  value={modelId ?? ''}
                  onChange={setModelId}
                  disabled={busy}
                  options={models.map((m) => ({ value: m.id, label: `${m.label}` }))}
                />
              </div>
            )}

            <div className="sb-section">
              <SliderRow label={t('aspectRatio')}>
                <AspectRatioField value={aspectRatio} onChange={setAspectRatio} disabled={busy} />
              </SliderRow>
            </div>

            <div className="sb-section">
              <div className="sb-section-header" style={{ cursor: 'default' }}>
                <span className="sb-label">{t('quickCreateTrackInfoTitle')}</span>
                <span style={{ color: 'var(--text-dim)', fontSize: '11px' }}>{t('quickCreateTrackInfoHint')}</span>
              </div>
              <ImageParamField
                label={t('quickCreateCoverImageLabel')}
                value={coverImageDataUrl}
                onChange={setCoverImageDataUrl}
              />
              <InlineLabeledTextInput
                label={t('quickCreateTrackNameLabel')}
                value={trackName}
                onChange={setTrackName}
                disabled={busy}
              />
              <InlineLabeledTextInput
                label={t('quickCreateArtistNameLabel')}
                value={artistName}
                onChange={setArtistName}
                disabled={busy}
              />
              <InlineLabeledTextInput
                label={t('quickCreateReleaseDateLabel')}
                value={releaseDate}
                onChange={setReleaseDate}
                disabled={busy}
              />
              <InlineLabeledTextInput
                label={t('quickCreateExtraLabel')}
                value={extra}
                onChange={setExtra}
                disabled={busy}
              />
            </div>

            {error && <div className="auth-error">{error}</div>}
          </div>
        </div>
      </div>

      {busy && (
        <div className="quick-create-magic-overlay">
          <div className="quick-create-magic-glow" />
          <Sparkles size={28} className="quick-create-magic-icon" />
          <p className="quick-create-magic-text">
            {t(progressStep === 'verifying' ? 'quickCreateVerifying' : 'quickCreateGenerating')}
          </p>
        </div>
      )}
      </>
    </TabContentBlock>
  );
}

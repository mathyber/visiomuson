import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../i18n/index.js';
import { api, type Layer, type Project, type User } from '../api/client.js';
import SidebarSection from '../components/SidebarSection.js';
import Loader from '../components/Loader.js';
import AiEffectPromptSection from '../components/layersSidebar/AiEffectPromptSection.js';
import { EffectParamsSection } from '../components/layersSidebar/LayerDynamicSections.js';
import { resizeImageForPrompt, MAX_ATTACHED_IMAGE_SOURCE_BYTES } from '../components/layersSidebar/promptImageAttach.js';
import { generateQuickAiEffect, type QuickRequiredParam } from './generateQuickAiEffect.js';
import { createQuickAiEffectLayer } from '../layers/layerFactories.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';

interface Props {
  user: User | null;
  currentProject: Project | null;
  layers: Layer[];
  userRole?: 'user' | 'admin';
  getAiEffectRuntimeIssue?: (layerId: string, effectName: string) => RuntimeIssue | null;
  onLayerReplace: (layer: Layer) => void;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onProjectSave: (name: string, options?: { layersOverride?: Layer[] }) => Promise<Project | null>;
  onUploadAiEffectImage: (file: File) => Promise<string>;
}

function isQuickAiEffectLayer(layer: Layer | undefined): layer is Layer {
  return Boolean(layer) && layer!.effect === 'aicustom' && layer!.effectParams?.aiQuickCreate === true;
}

/**
 * Right panel for `/projects/new/quick` and `/projects/:projectId/quick` (see CLAUDE.md-adjacent
 * App.tsx's `quickMode`). Everything else in the editor (audio source, canvas/playback) is the
 * ordinary `App` UI, reused unchanged — this is the only piece that's actually new.
 */
export default function QuickCreatePanel({
  user, currentProject, layers, userRole, getAiEffectRuntimeIssue,
  onLayerReplace, onLayerChange, onProjectSave, onUploadAiEffectImage,
}: Props) {
  const { t } = useT();
  const navigate = useNavigate();
  // Experimental (see ProjectsTab.tsx) — same "Experimental features" flag as the AI Story tab.
  // Checked here too, not just at the ProjectsTab entry point, since `/projects/new/quick` and
  // `/projects/:projectId/quick` are directly visitable URLs.
  const experimentsEnabled = Boolean(user?.batchPipelineEnabled);
  const eligible = experimentsEnabled && Boolean(user) && user?.emailVerified !== false && Boolean(user?.aiEffectsEnabled);

  const [wish, setWish] = useState('');
  const [styleImageFile, setStyleImageFile] = useState<File | null>(null);
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null);
  const [artistName, setArtistName] = useState('');
  const [trackName, setTrackName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleStyleImagePick = (file: File | null) => {
    if (file && (!file.type.startsWith('image/') || file.size > MAX_ATTACHED_IMAGE_SOURCE_BYTES)) {
      setError(t('aiEffectAttachImageFailed'));
      return;
    }
    setError('');
    setStyleImageFile(file);
  };

  const handleSubmit = async () => {
    const trimmedWish = wish.trim();
    if (!trimmedWish || busy) return;
    setBusy(true);
    setError('');
    try {
      const requiredParams: QuickRequiredParam[] = [];
      if (coverImageFile) requiredParams.push({ key: 'coverImage', type: 'image', purpose: 'the cover artwork image' });
      if (artistName.trim()) requiredParams.push({ key: 'artistName', type: 'text', purpose: 'the artist name text' });
      if (trackName.trim()) requiredParams.push({ key: 'trackName', type: 'text', purpose: 'the track name text' });

      const layerId = crypto.randomUUID();
      const styleImageDataUrl = styleImageFile ? await resizeImageForPrompt(styleImageFile) : undefined;
      const { code, paramSchema, palette } = await generateQuickAiEffect(trimmedWish, layerId, requiredParams, undefined, styleImageDataUrl);

      const paramOverrides: Record<string, unknown> = {};
      if (artistName.trim()) paramOverrides.artistName = artistName.trim();
      if (trackName.trim()) paramOverrides.trackName = trackName.trim();

      const layer = createQuickAiEffectLayer(layerId, code, paramSchema, paramOverrides, palette);
      onLayerReplace(layer);
      const name = [artistName.trim(), trackName.trim()].filter(Boolean).join(' - ') || t('untitledProject');
      const saved = await onProjectSave(name, { layersOverride: [layer] });
      if (!saved) throw new Error(t('loginToSave'));

      if (coverImageFile) {
        const { imageUrl } = await api.projects.uploadImage(saved.id, coverImageFile);
        const patchedLayer: Layer = { ...layer, effectParams: { ...layer.effectParams, coverImage: imageUrl } };
        onLayerReplace(patchedLayer);
        await onProjectSave(name, { layersOverride: [patchedLayer] });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('quickCreateFailed'));
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (!experimentsEnabled) {
    body = (
      <SidebarSection title={t('quickCreateTitle')} noCollapse>
        <p className="auth-error">{t('quickCreateExperimentalMessage')}</p>
      </SidebarSection>
    );
  } else if (!eligible) {
    body = (
      <SidebarSection title={t('quickCreateTitle')} noCollapse>
        <p className="auth-error">{t('quickCreateLockedMessage')}</p>
      </SidebarSection>
    );
  } else if (!currentProject) {
    body = (
      <SidebarSection title={t('quickCreateTitle')} noCollapse>
        <p className="auth-notice">{t('quickCreateIntro')}</p>
        <textarea
          rows={3}
          className="sb-textarea"
          placeholder={t('quickCreateWishPlaceholder')}
          value={wish}
          onChange={(e) => setWish(e.target.value)}
          disabled={busy}
        />
        <label className="auth-field-label">{t('quickCreateStyleImageLabel')}</label>
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => handleStyleImagePick(e.target.files?.[0] ?? null)}
        />
        <label className="auth-field-label">{t('quickCreateCoverImageLabel')}</label>
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => setCoverImageFile(e.target.files?.[0] ?? null)}
        />
        <label className="auth-field-label">{t('quickCreateArtistNameLabel')}</label>
        <input
          className="auth-input"
          value={artistName}
          onChange={(e) => setArtistName(e.target.value)}
          disabled={busy}
        />
        <label className="auth-field-label">{t('quickCreateTrackNameLabel')}</label>
        <input
          className="auth-input"
          value={trackName}
          onChange={(e) => setTrackName(e.target.value)}
          disabled={busy}
        />
        <button className="btn-full" disabled={busy || !wish.trim()} onClick={() => void handleSubmit()}>
          {busy ? <Loader compact /> : t('quickCreateSubmit')}
        </button>
        {busy && <p className="auth-notice">{t('quickCreateGenerating')}</p>}
        {error && <div className="auth-error">{error}</div>}
      </SidebarSection>
    );
  } else if (isQuickAiEffectLayer(layers[0]) && layers.length === 1) {
    const layer = layers[0];
    body = (
      <>
        <SidebarSection title={t('quickCreateTitle')} noCollapse>
          <button className="btn-full" onClick={() => navigate(`/projects/${currentProject.id}`)}>
            {t('quickCreateOpenFullEditor')}
          </button>
        </SidebarSection>
        <AiEffectPromptSection
          layer={layer}
          userRole={userRole}
          getRuntimeIssue={getAiEffectRuntimeIssue ? () => getAiEffectRuntimeIssue(layer.id, 'aicustom') : undefined}
          onChange={(params) => onLayerChange(layer.id, { effectParams: params })}
        />
        <EffectParamsSection
          layer={layer}
          onChange={(params) => onLayerChange(layer.id, { effectParams: params })}
          onUploadImage={onUploadAiEffectImage}
        />
      </>
    );
  } else {
    body = (
      <SidebarSection title={t('quickCreateTitle')} noCollapse>
        <p className="auth-notice">{t('quickCreateNotQuickProject')}</p>
        <button className="btn-full" onClick={() => navigate(`/projects/${currentProject.id}`)}>
          {t('quickCreateOpenFullEditor')}
        </button>
      </SidebarSection>
    );
  }

  return (
    <div id="right-sidebar">
      <div className="scroll-pane scroll-pane--bottom">
        {body}
      </div>
    </div>
  );
}

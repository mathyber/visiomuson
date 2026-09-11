import { DEFAULT_SPECTRUM_STYLE } from '@shared/spectrum/registry.js';
import {
  Circle,
  Heart,
  Minus,
  Pentagon,
  Square,
  Star,
} from 'lucide-react';
import type { Layer } from '../../api/client.js';
import type { TranslationKey } from '../../i18n/index.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import type { ThreeDEffectPreviewData } from '../threeDPreviewData.js';
import { DEFAULT_THREE_D_EFFECT } from '../../visualizer/threeDEffects/registry.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import { isCustomCodeLayer } from './customCode.js';

type Translate = (key: TranslationKey) => string;

export function getShapeLayerName(layer: Layer, t: Translate): string {
  switch (layer.shapeKind) {
    case 'ellipse': return t('shapeEllipse');
    case 'line': return t('shapeLine');
    case 'polygon': return t('shapePolygon');
    case 'heart': return t('shapeHeart');
    case 'star': return t('shapeStar');
    case 'rect':
    default:
      return t('shapeRect');
  }
}

function getShapeLayerIcon(layer: Layer): React.ReactNode {
  const color = (layer.shapeParams?.strokeColor as string | undefined) ?? '#fff';
  switch (layer.shapeKind) {
    case 'ellipse':
      return <Circle size={15} color={color} strokeWidth={2} />;
    case 'line':
      return <Minus size={16} color={color} strokeWidth={2} />;
    case 'polygon':
      return <Pentagon size={15} color={color} strokeWidth={2} />;
    case 'heart':
      return <Heart size={15} color={color} strokeWidth={2} />;
    case 'star':
      return <Star size={15} color={color} strokeWidth={2} />;
    case 'rect':
    default:
      return <Square size={15} color={color} strokeWidth={2} />;
  }
}

export function getLayerDisplayName(
  layer: Layer,
  t: Translate,
  lang: 'ru' | 'en',
  effectLayerPreviewData: EffectLayerPreviewData,
  spectrumStylePreviewData: SpectrumStylePreviewData,
  threeDEffectPreviewData: ThreeDEffectPreviewData,
  maxTextLength = 18,
): string {
  const gt = resolveGeneratorType(layer);
  if (gt === 'image') return (layer.imageParams?.imageName as string | undefined) ?? t('imageLayer');
  if (gt === 'text') {
    const firstLine = layer.text ? layer.text.split('\n')[0].slice(0, maxTextLength) : '';
    return firstLine || t('textLayer');
  }
  if (gt === 'subtitles') {
    const firstLine = layer.cues?.[0]?.text.split('\n')[0].slice(0, maxTextLength) ?? '';
    return firstLine || t('subtitleLayer');
  }
  if (gt === 'shape') return getShapeLayerName(layer, t);
  if (gt === 'spectrum') {
    return spectrumStylePreviewData[layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE]?.label[lang] || t('spectrumLayer');
  }
  if (gt === '3d') {
    return threeDEffectPreviewData[layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT]?.label[lang] || t('threeDLayer');
  }
  const effectLabel = (!!layer.effect && effectLayerPreviewData[layer.effect]?.label[lang]) || t('effectLayer');
  if (layer.effect === 'aicustom') {
    // Hand-written admin code (customCode.ts) — there's no prompt or library name to show, and
    // calling it an "AI effect" would be plainly wrong.
    if (isCustomCodeLayer(layer)) return t('customCodeLayer');
    // An admin-curated global effect (CLAUDE.md) shows just its own name — no "AI effect" branding
    // at all, since end users aren't meant to be able to tell it was AI-generated.
    const globalName = typeof layer.effectParams?.aiGlobalEffectName === 'string' ? layer.effectParams.aiGlobalEffectName.trim() : '';
    if (globalName) return globalName.slice(0, maxTextLength);
    // A layer instantiated from the saved-effects library carries its own library name — prefer
    // that over the (unshown, per AiEffectLayerPanel.tsx) generation prompt for these.
    const savedName = typeof layer.effectParams?.aiSavedEffectName === 'string' ? layer.effectParams.aiSavedEffectName.trim() : '';
    if (savedName) return `${savedName.slice(0, maxTextLength)} — ${effectLabel}`;
    const prompt = typeof layer.effectParams?.aiPrompt === 'string' ? layer.effectParams.aiPrompt.trim() : '';
    if (prompt) return `${prompt.slice(0, maxTextLength)} — ${effectLabel}`;
  }
  return effectLabel;
}

export function getLayerTypeLabel(layer: Layer, t: Translate): string {
  const gt = resolveGeneratorType(layer);
  if (gt === 'image') return t('imageLayer');
  if (gt === 'text') return t('textLayer');
  if (gt === 'subtitles') return t('subtitleLayer');
  if (gt === 'shape') return getShapeLayerName(layer, t);
  if (gt === 'spectrum') return t('spectrumLayer');
  if (gt === '3d') return t('threeDLayer');
  return t('effectLayer');
}

export function renderLayerPreview(
  layer: Layer,
  effectLayerPreviewData: EffectLayerPreviewData,
  spectrumStylePreviewData: SpectrumStylePreviewData,
  threeDEffectPreviewData: ThreeDEffectPreviewData,
  resolvePalette: (layer: Layer) => string[],
): React.ReactNode {
  const gt = resolveGeneratorType(layer);
  if (gt === 'image') {
    const imageDataUrl = layer.imageParams?.imageDataUrl as string | undefined;
    return imageDataUrl
      ? <img className="layer-preview" src={imageDataUrl} alt="" draggable={false} />
      : <div className="layer-preview layer-preview--empty">?</div>;
  }
  if (gt === 'text') {
    return (
      <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: (layer.textParams?.textColor as string | undefined) ?? '#fff', fontSize: 15, fontWeight: 700, fontFamily: (layer.textParams?.fontFamily as string | undefined) ?? 'serif', lineHeight: 1 }}>T</span>
      </div>
    );
  }
  if (gt === 'subtitles') {
    return (
      <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: (layer.textParams?.textColor as string | undefined) ?? '#fff', fontSize: 10, fontWeight: 700, fontFamily: (layer.textParams?.fontFamily as string | undefined) ?? 'serif', lineHeight: 1 }}>CC</span>
      </div>
    );
  }
  if (gt === 'shape') {
    return (
      <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {getShapeLayerIcon(layer)}
      </div>
    );
  }
  if (gt === 'spectrum') {
    return (
      <div className="layer-preview" style={{ background: `linear-gradient(90deg, ${resolvePalette(layer).join(', ')})` }}>
        <span className="layer-preview-icon">{spectrumStylePreviewData[layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE]?.icon || '?'}</span>
      </div>
    );
  }
  if (gt === '3d') {
    return (
      <div className="layer-preview" style={{ background: `linear-gradient(90deg, ${resolvePalette(layer).join(', ')})` }}>
        <span className="layer-preview-icon">{threeDEffectPreviewData[layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT]?.icon || '?'}</span>
      </div>
    );
  }
  return (
    <div className="layer-preview" style={{ background: `linear-gradient(90deg, ${resolvePalette(layer).join(', ')})` }}>
      <span className="layer-preview-icon">{(layer.effect && effectLayerPreviewData[layer.effect]?.icon) || '?'}</span>
    </div>
  );
}


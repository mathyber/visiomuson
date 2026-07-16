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
  if (layer.layerType === 'image') return (layer.imageParams?.imageName as string | undefined) ?? t('imageLayer');
  if (layer.layerType === 'text') {
    const firstLine = layer.text ? layer.text.split('\n')[0].slice(0, maxTextLength) : '';
    return firstLine || t('textLayer');
  }
  if (layer.layerType === 'subtitles') {
    const firstLine = layer.cues?.[0]?.text.split('\n')[0].slice(0, maxTextLength) ?? '';
    return firstLine || t('subtitleLayer');
  }
  if (layer.layerType === 'shape') return getShapeLayerName(layer, t);
  if (layer.layerType === 'spectrum') {
    return spectrumStylePreviewData[layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE]?.label[lang] || t('spectrumLayer');
  }
  if (layer.layerType === '3d') {
    return threeDEffectPreviewData[layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT]?.label[lang] || t('threeDLayer');
  }
  return (!!layer.effect && effectLayerPreviewData[layer.effect]?.label[lang]) || t('effectLayer');
}

export function getLayerTypeLabel(layer: Layer, t: Translate): string {
  if (layer.layerType === 'image') return t('imageLayer');
  if (layer.layerType === 'text') return t('textLayer');
  if (layer.layerType === 'subtitles') return t('subtitleLayer');
  if (layer.layerType === 'shape') return getShapeLayerName(layer, t);
  if (layer.layerType === 'spectrum') return t('spectrumLayer');
  if (layer.layerType === '3d') return t('threeDLayer');
  return t('effectLayer');
}

export function renderLayerPreview(
  layer: Layer,
  effectLayerPreviewData: EffectLayerPreviewData,
  spectrumStylePreviewData: SpectrumStylePreviewData,
  threeDEffectPreviewData: ThreeDEffectPreviewData,
  resolvePalette: (layer: Layer) => string[],
): React.ReactNode {
  if (layer.layerType === 'image') {
    const imageDataUrl = layer.imageParams?.imageDataUrl as string | undefined;
    return imageDataUrl
      ? <img className="layer-preview" src={imageDataUrl} alt="" />
      : <div className="layer-preview layer-preview--empty">?</div>;
  }
  if (layer.layerType === 'text') {
    return (
      <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: (layer.textParams?.textColor as string | undefined) ?? '#fff', fontSize: 15, fontWeight: 700, fontFamily: (layer.textParams?.fontFamily as string | undefined) ?? 'serif', lineHeight: 1 }}>T</span>
      </div>
    );
  }
  if (layer.layerType === 'subtitles') {
    return (
      <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: (layer.textParams?.textColor as string | undefined) ?? '#fff', fontSize: 10, fontWeight: 700, fontFamily: (layer.textParams?.fontFamily as string | undefined) ?? 'serif', lineHeight: 1 }}>CC</span>
      </div>
    );
  }
  if (layer.layerType === 'shape') {
    return (
      <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {getShapeLayerIcon(layer)}
      </div>
    );
  }
  if (layer.layerType === 'spectrum') {
    return (
      <div className="layer-preview" style={{ background: `linear-gradient(90deg, ${resolvePalette(layer).join(', ')})` }}>
        <span className="layer-preview-icon">{spectrumStylePreviewData[layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE]?.icon || '?'}</span>
      </div>
    );
  }
  if (layer.layerType === '3d') {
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


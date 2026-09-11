import { Fragment } from 'react';
import type { Layer } from '../../api/client.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import type { TranslationKey } from '../../i18n/index.js';
import { useT } from '../../i18n/index.js';
import type { EffectTransform } from '../../visualizer/transform.js';
import type { EffectLayerPreviewData } from '../LayersSidebar.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import type { ThreeDEffectPreviewData } from '../threeDPreviewData.js';
import LayerCommonSections from './LayerCommonSections.js';
import LayerRealThumbnail from './LayerRealThumbnail.js';
import { getLayerDisplayName, getLayerTypeLabel } from './layerPresentation.js';
import { resolveLayerOpacity, resolveLayerPostFx } from '@shared/renderUtils.js';
import {
  effectUsesSpectrum,
  getEffectDefaults,
  getEffectSchema,
  getEffectSpectrumCommonDefaults,
  getEffectSpectrumCommonSchema,
  type EffectName,
} from '@shared/effects/registry.js';
import type { ParamDef, ParamSchema } from '@shared/effects/definitions.js';
import {
  DEFAULT_SPECTRUM_STYLE,
  getSpectrumCommonSchema,
  getSpectrumDefaults,
  getSpectrumSchema,
  getSpectrumStyleCommonDefaults,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import {
  DEFAULT_THREE_D_EFFECT,
  getThreeDEffectDefaults,
  getThreeDEffectSchema,
  type ThreeDEffectName,
} from '../../visualizer/threeDEffects/registry.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };
type Lang = 'ru' | 'en';
type Translate = (key: TranslationKey) => string;

export interface LayerCommonProps {
  activeLayer: Layer;
  globalSensitivity: number;
  globalSmoothing: number;
  crossingDetectors: import('@shared/audioDefaults.js').CrossingConfig[];
  onLayerChange: (id: string, patch: LayerPatch) => void;
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  threeDEffectPreviewData: ThreeDEffectPreviewData;
  /** For the 'aiCustom' processor step's `type: "image"` params (ModuleChainList.tsx via
   * AiProcessorPromptSection.tsx's AiProcessorParamsSection) — same generic "get a real,
   * persisted URL for this file" callback AiEffectLayerPanel.tsx already uses for AI-effect image
   * params, reused as-is (App.tsx's handleAiEffectImageUpload has no effect-specific logic in it). */
  onUploadImage?: (file: File) => Promise<string>;
}

interface Props {
  specific?: React.ReactNode;
  sections?: React.ReactNode[];
  commonProps: LayerCommonProps;
  onHeaderClick?: () => void;
}

function getLayerTypeIcon(
  layer: Layer,
  effectLayerPreviewData: EffectLayerPreviewData,
  spectrumStylePreviewData: SpectrumStylePreviewData,
  threeDEffectPreviewData: ThreeDEffectPreviewData,
): string | null {
  const type = resolveGeneratorType(layer);
  if (type === 'effect') return effectLayerPreviewData[(layer.effect ?? 'waveform') as EffectName]?.icon ?? null;
  if (type === 'spectrum') return spectrumStylePreviewData[(layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle]?.icon ?? null;
  if (type === '3d') return threeDEffectPreviewData[(layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName]?.icon ?? null;
  return null;
}

function isImageMaskActive(layer: Layer): boolean {
  return !!(layer.imageClipShapeKind && layer.imageClipMaskEnabled !== false);
}

function fmtNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 100) return String(Math.round(value));
  if (Math.abs(value) >= 10) return String(Math.round(value * 10) / 10);
  return String(Math.round(value * 100) / 100);
}

function fmtValue(value: unknown, def?: ParamDef, lang?: Lang): string {
  if (def?.type === 'select' && typeof value === 'string') {
    return def.options.find(o => o.value === value)?.label[lang ?? 'en'] ?? value;
  }
  if (typeof value === 'number') return fmtNumber(value);
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'string') return value;
  return String(value ?? '');
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-6;
  return a === b;
}

function schemaDiffSummary(
  schema: ParamSchema | undefined,
  defaults: Record<string, unknown>,
  current: Record<string, unknown> | undefined,
  lang: Lang,
  maxItems = 3,
): string[] {
  if (!schema) return [];
  const merged = { ...defaults, ...(current ?? {}) };
  const out: string[] = [];
  for (const [key, def] of Object.entries(schema)) {
    // An image param's value is a data: URL or an uploaded-image URL — either way too long (and
    // meaningless) to show inline in the layer header, unlike every other param type here.
    if (def.hidden || def.type === 'image') continue;
    const value = merged[key];
    if (valuesEqual(value, def.default)) continue;
    out.push(`${def.label[lang]} ${fmtValue(value, def, lang)}`);
    if (out.length >= maxItems) break;
  }
  return out;
}

function shapeSummary(layer: Layer): string {
  const p = layer.shapeParams ?? {};
  const width = typeof p.width === 'number' ? p.width : 200;
  const height = typeof p.height === 'number' ? p.height : 200;
  const repeatCount = Math.round(typeof p.repeatCount === 'number' ? p.repeatCount : 1);
  const size = layer.shapeKind === 'line'
    ? `${Math.round(width)}px`
    : `${Math.round(width)}x${Math.round(height)}`;
  const pulseMode = typeof p.pulseMode === 'string' ? p.pulseMode : 'scale';
  return [
    layer.shapeKind ?? 'rect',
    typeof p.renderMode === 'string' ? p.renderMode : 'fill+stroke',
    size,
    repeatCount > 1 ? `${repeatCount}x ${typeof p.layout === 'string' ? p.layout : 'grid'}` : null,
    pulseMode !== 'none' ? `pulse ${pulseMode}` : null,
  ].filter(Boolean).join(' / ');
}

function textSummary(layer: Layer): string {
  const p = layer.textParams ?? {};
  const fontSize = typeof p.fontSize === 'number' ? p.fontSize : 64;
  const textDecoration = typeof p.textDecoration === 'string' ? p.textDecoration : 'none';
  return [
    typeof p.fontFamily === 'string' ? p.fontFamily : 'Roboto',
    `${Math.round(fontSize)}px`,
    typeof p.textAlign === 'string' ? p.textAlign : 'center',
    p.fontWeight === 'bold' ? 'bold' : null,
    p.fontStyle === 'italic' ? 'italic' : null,
    textDecoration !== 'none' ? textDecoration : null,
    p.textStrokeEnabled ? 'stroke' : null,
  ].filter(Boolean).join(' / ');
}

function subtitleSummary(layer: Layer): string {
  const count = layer.cues?.length ?? 0;
  return [`${count} cue${count === 1 ? '' : 's'}`, ...textSummary(layer).split(' / ')].join(' / ');
}

function imageSummary(layer: Layer, t: Translate): string {
  return [
    (layer.imageParams?.imageName as string | undefined) ?? t('imageLayer'),
    `fit ${(layer.imageParams?.fit as string | undefined) ?? 'contain'}`,
    isImageMaskActive(layer) ? `mask ${layer.imageClipShapeKind}` : null,
  ].filter(Boolean).join(' / ');
}

function postFxSummary(layer: Layer): string {
  const postFx = resolveLayerPostFx(layer);
  const blur = postFx?.blurPx ?? 0;
  const brightness = postFx?.brightness ?? 1;
  const parts = [
    blur > 0.001 ? `blur ${fmtNumber(blur)}` : null,
    Math.abs(brightness - 1) > 0.001 ? `bright ${fmtNumber(brightness)}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? `fx ${parts.join(' ')}` : 'fx off';
}

function audioSummary(layer: Layer, globalSensitivity: number, globalSmoothing: number): string {
  const sensitivity = layer.layerSensitivity ?? globalSensitivity;
  const smoothing = layer.layerSmoothing ?? globalSmoothing;
  const inherited = layer.layerSensitivity == null && layer.layerSmoothing == null;
  return `audio ${fmtNumber(sensitivity)}/${fmtNumber(smoothing)}${inherited ? ' global' : ''}`;
}

function commonLayerSummary(layer: Layer, globalSensitivity: number, globalSmoothing: number): string[] {
  return [
    `${Math.round(resolveLayerOpacity(layer) * 100)}%`,
    `blend ${layer.blendMode ?? 'source-over'}`,
    postFxSummary(layer),
    audioSummary(layer, globalSensitivity, globalSmoothing),
  ];
}

function spectrumSummary(
  layer: Layer,
  t: Translate,
  lang: Lang,
  spectrumStylePreviewData: SpectrumStylePreviewData,
): string {
  const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
  const name = spectrumStylePreviewData[style]?.label[lang] ?? t('spectrumLayer');
  const commonChanged = schemaDiffSummary(
    getSpectrumCommonSchema(style),
    getSpectrumStyleCommonDefaults(style),
    layer.spectrumCommon,
    lang,
    2,
  );
  const paramChanged = schemaDiffSummary(
    getSpectrumSchema(style),
    getSpectrumDefaults(style),
    layer.spectrumParams,
    lang,
    3,
  );
  return [name, ...commonChanged, ...paramChanged].slice(0, 4).join(' / ');
}

function effectSummary(
  layer: Layer,
  t: Translate,
  lang: Lang,
  effectLayerPreviewData: EffectLayerPreviewData,
): string {
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const name = effectLayerPreviewData[effectName]?.label[lang] ?? t('effectLayer');
  const paramChanged = schemaDiffSummary(
    getEffectSchema(effectName),
    getEffectDefaults(effectName),
    layer.effectParams,
    lang,
    3,
  );
  const commonChanged = effectUsesSpectrum(effectName)
    ? schemaDiffSummary(
      getEffectSpectrumCommonSchema(effectName),
      getEffectSpectrumCommonDefaults(effectName) ?? {},
      layer.effectSpectrumCommon,
      lang,
      2,
    )
    : [];
  return [name, ...commonChanged, ...paramChanged].slice(0, 4).join(' / ');
}

function threeDSummary(
  layer: Layer,
  t: Translate,
  lang: Lang,
  threeDEffectPreviewData: ThreeDEffectPreviewData,
): string {
  const effectName = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
  const name = threeDEffectPreviewData[effectName]?.label[lang] ?? t('effectLayer');
  const paramChanged = schemaDiffSummary(
    getThreeDEffectSchema(effectName),
    getThreeDEffectDefaults(effectName),
    layer.threeDParams,
    lang,
    3,
  );
  return [name, ...paramChanged].slice(0, 4).join(' / ');
}

function makeLayerSettingsSummary(
  layer: Layer,
  t: Translate,
  lang: Lang,
  effectLayerPreviewData: EffectLayerPreviewData,
  spectrumStylePreviewData: SpectrumStylePreviewData,
  threeDEffectPreviewData: ThreeDEffectPreviewData,
  globalSensitivity: number,
  globalSmoothing: number,
): string {
  const typed = (() => {
    const gt = resolveGeneratorType(layer);
    if (gt === 'image') return imageSummary(layer, t);
    if (gt === 'text') return textSummary(layer);
    if (gt === 'subtitles') return subtitleSummary(layer);
    if (gt === 'shape') return shapeSummary(layer);
    if (gt === 'spectrum') return spectrumSummary(layer, t, lang, spectrumStylePreviewData);
    if (gt === '3d') return threeDSummary(layer, t, lang, threeDEffectPreviewData);
    return effectSummary(layer, t, lang, effectLayerPreviewData);
  })();
  return [typed, ...commonLayerSummary(layer, globalSensitivity, globalSmoothing)].filter(Boolean).join(' / ');
}

export default function LayerEditorFrame({ specific, sections = [], commonProps, onHeaderClick }: Props) {
  const { t, lang } = useT();
  const activeLayer = commonProps.activeLayer;
  const label = (
    <div className="sb-label">
      {getLayerDisplayName(activeLayer, t, lang, commonProps.effectLayerPreviewData, commonProps.spectrumStylePreviewData, commonProps.threeDEffectPreviewData, 24)}
    </div>
  );
  const summary = makeLayerSettingsSummary(
    activeLayer,
    t,
    lang,
    commonProps.effectLayerPreviewData,
    commonProps.spectrumStylePreviewData,
    commonProps.threeDEffectPreviewData,
    commonProps.globalSensitivity,
    commonProps.globalSmoothing,
  );
  const icon = getLayerTypeIcon(activeLayer, commonProps.effectLayerPreviewData, commonProps.spectrumStylePreviewData, commonProps.threeDEffectPreviewData);

  return (
    <div className="layer-body">
      <div className="layers-bottom-header">
        <span className="layers-bottom-type">{getLayerTypeLabel(activeLayer, t)}</span>
        {label}
      </div>
      <div className="layer-specific-section">
        <div
          className={`layer-specific-header${onHeaderClick ? ' layer-specific-header--clickable' : ''}`}
          onClick={onHeaderClick}
          role={onHeaderClick ? 'button' : undefined}
          tabIndex={onHeaderClick ? 0 : undefined}
          onKeyDown={onHeaderClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onHeaderClick(); } } : undefined}
        >
          <LayerRealThumbnail layer={activeLayer} />
          <div className="layer-specific-summary" title={summary}>
            {icon && <span className="layer-header-icon">{icon}</span>}
            {summary}
          </div>
        </div>
        {specific && <div className="layer-specific-content">{specific}</div>}
      </div>
      {sections.map((section, idx) => <Fragment key={`layer-section-${idx}`}>{section}</Fragment>)}
      <LayerCommonSections {...commonProps} />
    </div>
  );
}

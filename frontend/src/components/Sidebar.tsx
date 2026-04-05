import { useRef, useState, useEffect, useCallback } from 'react';
import {
  FolderOpen, Mic, Monitor,
  BarChart2, ImagePlus, Type, Copy, X, RotateCcw,
  FlipHorizontal, FlipVertical, Circle, Square, Eye, EyeOff,
  AlignLeft, AlignCenter, AlignRight,
} from 'lucide-react';
import { IconWithPlus } from './IconWithPlus.js';
import imageCompression from 'browser-image-compression';
import { FONTS } from '../visualizer/fonts.js';
import { getPaletteNames, getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import type { AudioSourceType } from '../audio/types.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import { ASPECT_RATIOS, parseRatio, type AspectRatio } from './CanvasArea.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import type { ExportResolution, RecordFps, ServerExportFps, RecordQuality, RenderJobState, LocalRenderState } from '../App.js';
import ExportPanel from './ExportPanel.js';
import ToggleSwitch from './ToggleSwitch.js';
import VideoSettingsControls from './VideoSettingsControls.js';
import SidebarSection from './SidebarSection.js';
import EffectPickerModal from './EffectPickerModal.js';
import type { RenderSettings, Layer } from '../api/client.js';
import { EFFECT_REGISTRY, effectNames, getEffectDefaults, getEffectSchema, type EffectName } from '@shared/effects/registry.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

const EXPORT_RESOLUTIONS: ExportResolution[] = ['screen', '720p', '1080p', '1440p', '4k'];
const RECORD_FPS_OPTIONS: RecordFps[] = [30, 60];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MAX_SIZES = [4096, 3072, 2560, 2048, 1536, 1024];
const SLIDER_RESET_ICON_SIZE = 10;

export type Bias = { bassBoost: number; trebleBoost: number; speed: number };
export type EffectLayerPreviewData = Record<EffectName, { label: { en: string; ru: string }; icon: string; audioBias: Bias }>;

const effectLayerPreviewData: EffectLayerPreviewData = Object.fromEntries(
  effectNames.map(n => [n, {
    label: EFFECT_REGISTRY[n].label,
    icon: EFFECT_REGISTRY[n].icon,
    audioBias: EFFECT_REGISTRY[n].audioBias,
  }]),
) as EffectLayerPreviewData;


async function compressImageToLimit(file: File): Promise<{ file: File; compressed: boolean }> {
  if (file.size <= MAX_IMAGE_BYTES) return { file, compressed: false };

  const baseOptions = {
    maxSizeMB: 5,
    useWebWorker: true,
    maxIteration: 12,
    initialQuality: 0.92,
  };

  const tryCompress = async (fileType: string) => {
    let current = file;
    for (const maxWidthOrHeight of IMAGE_MAX_SIZES) {
      const options = { ...baseOptions, maxWidthOrHeight, fileType };
      // eslint-disable-next-line no-await-in-loop
      current = await imageCompression(current, options);
      if (current.size <= MAX_IMAGE_BYTES) return current;
    }
    return current;
  };

  try {
    const webp = await tryCompress('image/webp');
    if (webp.size <= MAX_IMAGE_BYTES) return { file: webp, compressed: true };
  } catch {
    // Fall back below
  }

  const png = await tryCompress('image/png');
  if (png.size <= MAX_IMAGE_BYTES) return { file: png, compressed: true };

  throw new Error('image_too_large');
}


function SliderResetButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button className="slider-reset" title={title} onClick={onClick}>
      <RotateCcw size={SLIDER_RESET_ICON_SIZE} />
    </button>
  );
}

function SliderValueWithReset({
  value,
  title,
  onReset,
}: {
  value: React.ReactNode;
  title: string;
  onReset: () => void;
}) {
  return (
    <span className="slider-value">
      <SliderResetButton title={title} onClick={onReset} />
      {value}
    </span>
  );
}

function SliderRow({
  label,
  value,
  children,
}: {
  label: React.ReactNode;
  value?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="sb-slider-row">
      <span className="sb-slider-label">
        <span>{label}</span>
        {value !== undefined && <span>{value}</span>}
      </span>
      {children}
    </div>
  );
}

function SliderRange({
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: React.ReactNode;
  valueDisplay?: React.ReactNode;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <SliderRow label={label} value={valueDisplay}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </SliderRow>
  );
}

function SliderSelect({
  label,
  value,
  onChange,
  disabled,
  children,
}: {
  label: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <SliderRow label={label}>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </SliderRow>
  );
}

function EffectParamsPanel({
  layer,
  lang,
  onChange,
}: {
  layer: Layer;
  lang: 'en' | 'ru';
  onChange: (params: Record<string, unknown>) => void;
}) {
  const effectName = (layer.effect ?? 'spectrum') as EffectName;
  const schema = getEffectSchema(effectName);
  if (!schema || Object.keys(schema).length === 0) return null;

  const current = { ...getEffectDefaults(effectName), ...layer.effectParams };
  const set = (key: string, value: unknown) => onChange({ ...current, [key]: value });

  return (
    <>
      {Object.entries(schema).map(([key, def]) => {
        const value = current[key];
        if (def.type === 'number') {
          return (
            <SliderRange
              key={key}
              label={def.label[lang]}
              valueDisplay={String(value)}
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={value as number}
              onChange={(v) => set(key, v)}
            />
          );
        }
        if (def.type === 'boolean') {
          return (
            <div key={key} className="sb-row">
              <span className="sb-slider-label sb-slider-label--full"><span>{def.label[lang]}</span></span>
              <ToggleSwitch
                checked={value as boolean}
                onChange={(v) => set(key, v)}
              />
            </div>
          );
        }
        if (def.type === 'color') {
          return (
            <div key={key} className="slider-row">
              <span className="slider-row-label">{def.label[lang]}</span>
              <input
                type="color"
                value={value as string}
                onChange={(e) => set(key, e.target.value)}
              />
            </div>
          );
        }
        if (def.type === 'select') {
          return (
            <SliderSelect
              key={key}
              label={def.label[lang]}
              value={value as string}
              onChange={(v) => set(key, v)}
            >
              {def.options.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label[lang]}</option>
              ))}
            </SliderSelect>
          );
        }
        return null;
      })}
    </>
  );
}

interface Props {
  // State
  sourceType: AudioSourceType;
  isMicActive: boolean;
  isRecording: boolean;
  layers: Layer[];
  sensitivity: number;
  smoothing: number;
  backgroundColor: string;
  aspectRatio: AspectRatio;
  transform: EffectTransform;
  // Handlers
  onFileLoad: (file: File) => void;
  onMicToggle: () => void;
  onDisplayToggle: () => void;
  onSensitivityChange: (v: number) => void;
  onSmoothingChange: (v: number) => void;
  onBackgroundColorChange: (value: string) => void;
  onLayerAdd: (type: 'effect' | 'image' | 'text') => void;
  onLayerRemove: (id: string) => void;
  onLayerCopy: (layer: Layer) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  onLayerReorder: (from: number, to: number) => void;
  onImageUpload: (layerId: string, file: File, originalName: string) => Promise<void>;
  activeLayerId?: string | null;
  onLayerSelect?: (id: string) => void;
  onAspectRatioChange: (ar: AspectRatio) => void;
  onTransformChange: (t: Partial<EffectTransform>) => void;
  exportResolution: ExportResolution;
  onExportResolutionChange: (r: ExportResolution) => void;
  recordFps: RecordFps;
  onRecordFpsChange: (fps: RecordFps) => void;
  serverExportFps: ServerExportFps;
  onServerExportFpsChange: (fps: ServerExportFps) => void;
  recordQuality: RecordQuality;
  onRecordQualityChange: (q: RecordQuality) => void;
  onRecordToggle: () => void;
  // Export / render
  renderSettings: RenderSettings;
  renderState: RenderJobState;
  onExport: (settings: RenderSettings) => void;
  onRenderReset: () => void;
  onCancelRender: () => void;
  localRenderState: LocalRenderState;
  onLocalExport: (fps: number, removeWatermark: boolean) => void;
}

const FontLabelTypes = {
  system: 'fontGroupSystem',
  builtin: 'fontGroupBuiltin',
  google: 'fontGroupGoogle',
} as const;

type FontLabelType = typeof FontLabelTypes[keyof typeof FontLabelTypes];

function FontItems({
  label,
  typeName
} : {
  label: FontLabelType,
  typeName: string
}) {
  const { t } = useT();
  const fontsArray = FONTS.filter(f => f.source === typeName);

  return (
    !!fontsArray.length && <optgroup label={t(label)}>
        {fontsArray.map(f => (
            <option key={f.family} value={f.family}>{f.label}</option>
         ))}
    </optgroup>
  );
}

export default function Sidebar({
  sourceType, isMicActive, isRecording,
  layers, sensitivity, smoothing, backgroundColor, aspectRatio, transform,
  exportResolution, onExportResolutionChange,
  recordFps, onRecordFpsChange, serverExportFps, onServerExportFpsChange, recordQuality, onRecordQualityChange,
  onFileLoad, onMicToggle, onDisplayToggle, onSensitivityChange, onSmoothingChange,
  onBackgroundColorChange,
  onLayerAdd, onLayerRemove, onLayerCopy, onLayerChange, onLayerReorder, onAspectRatioChange, onTransformChange,
  onImageUpload,
  activeLayerId, onLayerSelect,
  onRecordToggle,
  renderSettings,
  renderState,
  onExport,
  onRenderReset,
  onCancelRender,
  localRenderState,
  onLocalExport,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t, lang } = useT();
  const { showToast } = useToast();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const dragIdxRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const compressNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [compressNoticeLayerId, setCompressNoticeLayerId] = useState<string | null>(null);
  const [effectPickerLayerId, setEffectPickerLayerId] = useState<string | null>(null);

  useEffect(() => () => {
    if (compressNoticeTimerRef.current !== null) {
      clearTimeout(compressNoticeTimerRef.current);
      compressNoticeTimerRef.current = null;
    }
  }, []);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    onLayerSelect?.(id);
  }, [onLayerSelect]);
  const splitAr = (ar: string): [number, number] => {
    const parsed = parseRatio(ar);
    return parsed ?? [16, 9];
  };

  const [arW, setArW] = useState(() => splitAr(aspectRatio)[0]);
  const [arH, setArH] = useState(() => splitAr(aspectRatio)[1]);

  // Sync fields when parent changes (preset button click)
  useEffect(() => {
    const [w, h] = splitAr(aspectRatio);
    setArW(w);
    setArH(h);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectRatio]);

  const handleArField = (w: number, h: number) => {
    if (w > 0 && h > 0) onAspectRatioChange(`${w}:${h}`);
  };

  const isFileLoaded = sourceType === 'file';
  const isDisplayActive = sourceType === 'display';
  const displayUnsupportedReason: string | null = (() => {
    if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') return t('displayAudioUnsupported');
    if (/Firefox\//i.test(navigator.userAgent)) return t('displayAudioFirefox');
    return null;
  })();
  const projectResolution = (exportResolution === 'screen' ? '1080p' : exportResolution) as
    '720p' | '1080p' | '1440p' | '4k';
  const reversedLayers = [...layers].reverse();

  return (
    <div id="sidebar">
      {/* ── Source ── */}
      <SidebarSection title={t('sectionSource')}>
        <div className="sb-row">
          <button
            className="sb-source-btn"
            title={t('loadFile')}
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen size={14} />{t('loadFile')}
          </button>
          <button
            className={`sb-source-btn${isMicActive ? ' active' : ''}`}
            title={isMicActive ? t('micOn') : t('mic')}
            onClick={onMicToggle}
          >
            <Mic size={14} /> {t('mic')}
          </button>
          <button
            className={`sb-source-btn${isDisplayActive ? ' active' : ''}`}
            disabled={displayUnsupportedReason !== null}
            title={displayUnsupportedReason ?? (isDisplayActive ? t('displayAudioOn') : t('displayAudio'))}
            onClick={onDisplayToggle}
          >
            <Monitor size={14} /> {t('displayAudio')}
          </button>
        </div>
        <input
          id="file-input"
          type="file"
          accept="audio/*"
          ref={fileInputRef}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (!file.type.startsWith('audio/')) {
              showToast(t('errorNotAudio'), 'error');
              e.target.value = '';
              return;
            }
            onFileLoad(file);
            e.target.value = '';
          }}
        />
      </SidebarSection>

      {/* Audio */}
      <SidebarSection title={t('sectionAudio')}>
        <SliderRange
          label={t('sensitivity')}
          valueDisplay={(
            <SliderValueWithReset
              value={sensitivity.toFixed(2)}
              title={t('resetTransform')}
              onReset={() => onSensitivityChange(1)}
            />
          )}
          min={0.2}
          max={3}
          step={0.05}
          value={sensitivity}
          onChange={onSensitivityChange}
        />
        <SliderRange
          label={t('smoothing')}
          valueDisplay={(
            <SliderValueWithReset
              value={smoothing.toFixed(2)}
              title={t('resetTransform')}
              onReset={() => onSmoothingChange(0.8)}
            />
          )}
          min={0}
          max={0.99}
          step={0.01}
          value={smoothing}
          onChange={onSmoothingChange}
        />
      </SidebarSection>

      {/* ── Project settings ── */}
      <SidebarSection title={t('sectionProject')}>
        <div className="sb-ctrl-row">
          <span className="sb-ctrl-label">{t('background')}</span>
          <div className="sb-row" style={{ gap: '8px', flex: 1 }}>
            <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
              {backgroundColor.toUpperCase()}
            </span>
            <input
              type="color"
              value={backgroundColor}
              onChange={(e) => onBackgroundColorChange(e.target.value)}
              title={backgroundColor}
            />
          </div>
        </div>

        <SliderRow label={t('aspectRatio')}>
          <>
            <div className="btn-group">
              <div className="ar-fields">
                <input
                  className="ar-input"
                  type="number"
                  min="1"
                  value={arW}
                  onChange={(e) => {
                    const v = Math.max(1, parseInt(e.target.value) || 1);
                    setArW(v);
                    handleArField(v, arH);
                  }}
                />
                <span className="ar-sep">:</span>
                <input
                  className="ar-input"
                  type="number"
                  min="1"
                  value={arH}
                  onChange={(e) => {
                    const v = Math.max(1, parseInt(e.target.value) || 1);
                    setArH(v);
                    handleArField(arW, v);
                  }}
                />
              </div>
              {ASPECT_RATIOS.map((ar) => (
                <button
                  key={ar}
                  className={aspectRatio === ar ? 'active' : ''}
                  style={{ padding: '0 4px', fontSize: '11px' }}
                  onClick={() => onAspectRatioChange(ar)}
                >
                  {ar}
                </button>
              ))}
            </div>
          </>
        </SliderRow>
      </SidebarSection>

      {/* ── Layers ── */}
      <SidebarSection title={t('layers')} actions={
        <div className="sb-section-actions">
          <button
            className="sb-reset-btn btn-icon"
            title={t('addEffectLayer')}
            onClick={() => onLayerAdd('effect')}
          >
            <IconWithPlus icon={<BarChart2 size={13} />} />
          </button>
          <button
            className="sb-reset-btn btn-icon"
            title={t('addImageLayer')}
            onClick={() => onLayerAdd('image')}
          >
            <ImagePlus size={13} />
          </button>
          <button
            className="sb-reset-btn btn-icon"
            title={t('addTextLayer')}
            onClick={() => onLayerAdd('text')}
          >
            <IconWithPlus icon={<Type size={13} />} />
          </button>
        </div>
      }>

        {reversedLayers?.map((layer, index) => {
          const idx = layers.length - 1 - index;
          const isVisible = layer.visible !== false;
          const isActive = layer.id === activeLayerId;
          return <div
            key={layer.id}
            className={`layer-item${dragOverIdx === idx ? ' layer-drag-over' : ''}${isVisible ? '' : ' layer-hidden'}${isActive ? ' layer-active' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOverIdx(idx); }}
            onDrop={(e) => { e.preventDefault(); if (dragIdxRef.current !== null && dragIdxRef.current !== idx) { onLayerReorder(dragIdxRef.current, idx); } dragIdxRef.current = null; setDragOverIdx(null); }}
            onDragEnd={() => { dragIdxRef.current = null; setDragOverIdx(null); }}
          >
            {/* Compact header row — only this is draggable */}
            <div
              className="layer-row"
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdxRef.current = idx; }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => toggleExpand(layer.id)}
            >
              <div className="layer-drag-handle" onClick={e => e.stopPropagation()}>⠿</div>

              {/* Mini preview */}
              {layer.layerType === 'image' ? (
                layer.imageDataUrl
                  ? <img className="layer-preview" src={layer.imageDataUrl} alt="" />
                  : <div className="layer-preview layer-preview--empty">?</div>
              ) : layer.layerType === 'text' ? (
                <div
                  className="layer-preview"
                  style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <span style={{ color: layer.textColor ?? '#fff', fontSize: 15, fontWeight: 700, fontFamily: layer.fontFamily ?? 'serif', lineHeight: 1 }}>T</span>
                </div>
              ) : (
                <div
                  className="layer-preview"
                  style={{
                    background: `linear-gradient(90deg, ${(
                      layer.palette === 'custom' && layer.customPalette?.length
                        ? layer.customPalette
                        : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE))
                    ).join(', ')})`
                  }}
                >
                  <span className="layer-preview-icon">
                    {layer.effect && effectLayerPreviewData[layer.effect]?.icon || '?'}
                  </span>
                </div>
              )}

              {/* Info */}
              <div className="layer-info">
                <span className="layer-name">
                  {layer.layerType === 'image'
                    ? (layer.imageName ?? t('imageLayer'))
                    : layer.layerType === 'text'
                    ? (layer.text ? layer.text.split('\n')[0].slice(0, 18) || t('textLayer') : t('textLayer'))
                    : (!!layer.effect && effectLayerPreviewData[layer.effect]?.label[lang]) || t('effectLayer')}
                </span>
                <span className="layer-meta">{Math.round(layer.opacity * 100)}%</span>
              </div>
              <button
                className="layer-chevron"
                title={isVisible ? t('hideLayer') : t('showLayer')}
                onClick={(e) => { e.stopPropagation(); onLayerChange(layer.id, { visible: !isVisible }); }}
              >
                {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>

              <button
                className="layer-chevron"
                title={t('copyLayer')}
                onClick={(e) => { e.stopPropagation(); onLayerCopy(layer); }}
              >
                <Copy size={13} />
              </button>

              {layers.length > 1 && (
                <button
                  className="layer-remove"
                  title={t('removeLayer')}
                  onClick={(e) => { e.stopPropagation(); onLayerRemove(layer.id); }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Collapsible settings body */}
            {expandedIds.has(layer.id) && (
              <div className="layer-body">
                {layer.layerType === 'text' ? (
                  <>
                    {/* Text content */}
                    <textarea
                      rows={3}
                      placeholder={t('textContent')}
                      value={layer.text ?? ''}
                      onChange={e => onLayerChange(layer.id, { text: e.target.value })}
                      className="sb-textarea"
                    />

                    {/* Font family */}
                    <div className="sb-slider-row">
                      <span className="sb-slider-label"><span>{t('textFont')}</span></span>
                      <span className="sb-font-preview" style={{ fontFamily: layer.fontFamily ?? 'Arial' }}>Aa</span>
                      <select
                        value={layer.fontFamily ?? 'Arial'}
                        onChange={e => onLayerChange(layer.id, { fontFamily: e.target.value })}
                      >
                        <FontItems
                          label="fontGroupSystem"
                          typeName="system"
                        />
                        <FontItems
                          label="fontGroupBuiltin"
                          typeName="builtin"
                        />
                        <FontItems
                          label="fontGroupGoogle"
                          typeName="google"
                        />
                      </select>
                    </div>

                    {/* Size */}
                    <div className="sb-slider-row">
                      <span className="sb-slider-label">
                        <span>{t('textSize')}</span>
                        <span>{layer.fontSize ?? 64}px</span>
                      </span>
                      <input
                        type="range" min="8" max="300" step="1"
                        value={layer.fontSize ?? 64}
                        onChange={e => onLayerChange(layer.id, { fontSize: parseInt(e.target.value) })}
                      />
                    </div>

                    {/* Style buttons + Color */}
                    <div className="sb-row">
                      <button
                        className={`btn-full btn-format${layer.fontWeight === 'bold' ? ' active' : ''}`}
                        title={t('textBold')}
                        style={{ fontWeight: 'bold' }}
                        onClick={() => onLayerChange(layer.id, { fontWeight: layer.fontWeight === 'bold' ? 'normal' : 'bold' })}
                      >B</button>
                      <button
                        className={`btn-full btn-format${layer.fontStyle === 'italic' ? ' active' : ''}`}
                        title={t('textItalic')}
                        style={{ fontStyle: 'italic' }}
                        onClick={() => onLayerChange(layer.id, { fontStyle: layer.fontStyle === 'italic' ? 'normal' : 'italic' })}
                      >I</button>
                      <button
                        className={`btn-full btn-format${layer.textDecoration === 'underline' ? ' active' : ''}`}
                        title={t('textUnderline')}
                        style={{ textDecoration: 'underline' }}
                        onClick={() => onLayerChange(layer.id, { textDecoration: layer.textDecoration === 'underline' ? 'none' : 'underline' })}
                      >U</button>
                      <button
                        className={`btn-full btn-format${layer.textDecoration === 'line-through' ? ' active' : ''}`}
                        title={t('textStrikethrough')}
                        style={{ textDecoration: 'line-through' }}
                        onClick={() => onLayerChange(layer.id, { textDecoration: layer.textDecoration === 'line-through' ? 'none' : 'line-through' })}
                      >S</button>
                      <input
                        type="color"
                        value={layer.textColor ?? '#ffffff'}
                        onChange={e => onLayerChange(layer.id, { textColor: e.target.value })}
                        title={t('textColor')}
                        className="sb-color-input"
                        style={{ flex: 1 }}
                      />
                    </div>

                    {/* Stroke */}
                    <div className="sb-row">
                      <span className="sb-slider-label sb-slider-label--full"><span>{t('textStroke')}</span></span>
                      <ToggleSwitch
                        checked={!!layer.textStrokeEnabled}
                        onChange={v => onLayerChange(layer.id, { textStrokeEnabled: v })}
                      />
                    </div>
                    {layer.textStrokeEnabled && (
                      <>
                        <div className="sb-row">
                          <span className="sb-slider-label sb-slider-label--full">{t('textStrokeColor')}</span>
                          <input
                            type="color"
                            value={layer.textStrokeColor ?? '#000000'}
                            onChange={e => onLayerChange(layer.id, { textStrokeColor: e.target.value })}
                            title={t('textStrokeColor')}
                            className="sb-color-input"
                            style={{ width: 48 }}
                          />
                        </div>
                        <div className="sb-slider-row">
                          <span className="sb-slider-label">
                            <span>{t('textStrokeOpacity')}</span>
                            <span>{Math.round((layer.textStrokeOpacity ?? 1) * 100)}%</span>
                          </span>
                          <input
                            type="range" min="0" max="1" step="0.05"
                            value={layer.textStrokeOpacity ?? 1}
                            onChange={e => onLayerChange(layer.id, { textStrokeOpacity: parseFloat(e.target.value) })}
                          />
                        </div>
                        <div className="sb-slider-row">
                          <span className="sb-slider-label">
                            <span>{t('textStrokeWidth')}</span>
                            <span>{layer.textStrokeWidth ?? 3}px</span>
                          </span>
                          <input
                            type="range" min="1" max="30" step="1"
                            value={layer.textStrokeWidth ?? 3}
                            onChange={e => onLayerChange(layer.id, { textStrokeWidth: parseInt(e.target.value) })}
                          />
                        </div>
                      </>
                    )}

                    {/* Alignment */}
                    <div className="sb-row">
                      {(['left', 'center', 'right'] as const).map(align => (
                        <button
                          key={align}
                          className={`btn-full${(layer.textAlign ?? 'center') === align ? ' active' : ''}`}
                          title={align}
                          onClick={() => onLayerChange(layer.id, { textAlign: align })}
                        >
                          {align === 'left' ? <AlignLeft size={14} /> : align === 'center' ? <AlignCenter size={14} /> : <AlignRight size={14} />}
                        </button>
                      ))}
                    </div>

                    {/* Pulse */}
                    <div className="sb-row">
                      <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
                      <ToggleSwitch
                        checked={!!layer.pulse}
                        onChange={v => onLayerChange(layer.id, { pulse: v })}
                      />
                    </div>
                    {layer.pulse && (
                      <div className="sb-slider-row">
                        <span className="sb-slider-label">
                          <span>{t('pulseIntensity')}</span>
                          <span>{((layer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%</span>
                        </span>
                        <input
                          type="range" min="0" max="1" step="0.05"
                          value={layer.pulseIntensity ?? 0.3}
                          onChange={e => onLayerChange(layer.id, { pulseIntensity: parseFloat(e.target.value) })}
                        />
                      </div>
                    )}
                  </>
                ) : layer.layerType === 'image' ? (
                  <>
                    <input
                      type="file"
                      accept="image/*"
                      id={`img-upload-${layer.id}`}
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const input = e.target as HTMLInputElement;
                        const file = input.files?.[0];
                        if (!file) return;
                        input.value = '';
                        try {
                          const result = await compressImageToLimit(file);
                          if (result.compressed) {
                            setCompressNoticeLayerId(layer.id);
                            if (compressNoticeTimerRef.current !== null) {
                              clearTimeout(compressNoticeTimerRef.current);
                            }
                            compressNoticeTimerRef.current = setTimeout(() => {
                              setCompressNoticeLayerId(null);
                            }, 2400);
                          }
                          await onImageUpload(layer.id, result.file, file.name);
                        } catch (err) {
                          if (err instanceof Error && err.message === 'image_too_large') {
                            showToast(t('imageTooLarge'));
                          } else if (err instanceof Error && err.message === 'auth_required') {
                            // Auth modal is opened upstream
                          } else {
                            showToast(t('imageCompressFailed'));
                          }
                        }
                      }}
                    />
                    {layer.imageDataUrl && (
                      <div className="sb-image-preview-wrap">
                        <img
                          src={layer.imageDataUrl}
                          alt={layer.imageName ?? ''}
                          className="sb-image-preview"
                        />
                      </div>
                    )}
                    <label htmlFor={`img-upload-${layer.id}`} className="btn-full sb-upload-label">
                      {layer.imageName ?? t('uploadImage')}
                    </label>
                    {compressNoticeLayerId === layer.id && (
                      <div className="image-compress-note">{t('imageCompressed')}</div>
                    )}
                    <SliderSelect
                      label={t('imageFit')}
                      value={layer.fit ?? 'contain'}
                      onChange={(value) => onLayerChange(layer.id, { fit: value as Layer['fit'] })}
                    >
                      <option value="contain">{t('fitContain')}</option>
                      <option value="cover">{t('fitCover')}</option>
                      <option value="fill">{t('fitFill')}</option>
                      <option value="none">{t('fitNone')}</option>
                    </SliderSelect>
                    <div className="sb-row">
                      <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
                      <ToggleSwitch
                        checked={!!layer.pulse}
                        onChange={v => onLayerChange(layer.id, { pulse: v })}
                      />
                    </div>
                    {layer.pulse && (
                      <SliderRange
                        label={t('pulseIntensity')}
                        valueDisplay={`${((layer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%`}
                        min={0}
                        max={1}
                        step={0.05}
                        value={layer.pulseIntensity ?? 0.3}
                        onChange={(value) => onLayerChange(layer.id, { pulseIntensity: value })}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <button
                      className="effect-trigger-btn"
                      onClick={() => setEffectPickerLayerId(layer.id)}
                    >
                      <span className="effect-trigger-btn-icon">{effectLayerPreviewData[layer.effect ?? 'spectrum']?.icon}</span>
                      <span className="effect-trigger-btn-name">{effectLayerPreviewData[layer.effect ?? 'spectrum']?.label[lang]}</span>
                      <span className="effect-trigger-btn-chevron">▾</span>
                    </button>
                    <select
                      value={layer.palette ?? 'neon'}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === 'custom') {
                          const seeded = (layer.customPalette && layer.customPalette.length > 0)
                            ? layer.customPalette
                            : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE));
                          onLayerChange(layer.id, { palette: 'custom', customPalette: seeded });
                        } else {
                          onLayerChange(layer.id, { palette: value });
                        }
                      }}
                    >
                      {getPaletteNames().map(name => (
                        <option key={name} value={name}>
                          {name.charAt(0).toUpperCase() + name.slice(1)}
                        </option>
                      ))}
                      <option value="custom">{t('customPalette')}</option>
                    </select>

                    {layer.palette === 'custom' && (
                      <div className="custom-palette">
                        <div className="custom-palette-row">
                          {(layer.customPalette && layer.customPalette.length > 0
                            ? layer.customPalette
                            : getPalette(DEFAULT_PALETTE)
                          ).map((color, colorIdx) => (
                            <div key={`${layer.id}-color-${colorIdx}`} className="custom-color">
                              <input
                                type="color"
                                value={color}
                                onChange={(e) => {
                                  const base = (layer.customPalette && layer.customPalette.length > 0)
                                    ? layer.customPalette
                                    : getPalette(DEFAULT_PALETTE);
                                  const next = [...base];
                                  next[colorIdx] = e.target.value;
                                  onLayerChange(layer.id, { customPalette: next });
                                }}
                                title={color}
                              />
                              <button
                                className="color-remove"
                                disabled={(layer.customPalette?.length ?? 0) <= 1}
                                onClick={() => {
                                  const base = layer.customPalette ?? getPalette(DEFAULT_PALETTE);
                                  if (base.length <= 1) return;
                                  const next = base.filter((_, i) => i !== colorIdx);
                                  onLayerChange(layer.id, { customPalette: next });
                                }}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                          <button
                            className="color-add"
                            onClick={() => {
                              const base = layer.customPalette ?? getPalette(DEFAULT_PALETTE);
                              const next = [...base, '#ffffff'];
                              onLayerChange(layer.id, { customPalette: next });
                            }}
                          >
                            + {t('addColor')}
                          </button>
                        </div>
                      </div>
                    )}
                    <EffectParamsPanel
                      layer={layer}
                      lang={lang}
                      onChange={(params) => onLayerChange(layer.id, { effectParams: params })}
                    />
                  </>
                )}
                <SliderRange
                  label={t('opacity')}
                  valueDisplay={`${Math.round(layer.opacity * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={layer.opacity}
                  onChange={(value) => onLayerChange(layer.id, { opacity: value })}
                />
                <SliderSelect
                  label={t('blendMode')}
                  value={layer.blendMode}
                  onChange={(value) => onLayerChange(layer.id, { blendMode: value })}
                >
                  <option value="source-over">{t('blendNormal')}</option>
                  <option value="screen">{t('blendScreen')}</option>
                  <option value="lighter">{t('blendLighter')}</option>
                  <option value="multiply">{t('blendMultiply')}</option>
                </SliderSelect>

                <SliderRange
                  label={t('layerSensitivity')}
                  valueDisplay={(
                    <SliderValueWithReset
                      value={layer.layerSensitivity !== undefined ? layer.layerSensitivity.toFixed(2) : t('layerAudioGlobal')}
                      title={t('resetTransform')}
                      onReset={() => onLayerChange(layer.id, { layerSensitivity: undefined })}
                    />
                  )}
                  min={0.2}
                  max={3}
                  step={0.05}
                  value={layer.layerSensitivity ?? 1}
                  onChange={(value) => onLayerChange(layer.id, { layerSensitivity: value })}
                />
                <SliderRange
                  label={t('layerSmoothing')}
                  valueDisplay={(
                    <SliderValueWithReset
                      value={layer.layerSmoothing !== undefined ? layer.layerSmoothing.toFixed(2) : t('layerAudioGlobal')}
                      title={t('resetTransform')}
                      onReset={() => onLayerChange(layer.id, { layerSmoothing: undefined })}
                    />
                  )}
                  min={0}
                  max={0.99}
                  step={0.01}
                  value={layer.layerSmoothing ?? 0.8}
                  onChange={(value) => onLayerChange(layer.id, { layerSmoothing: value })}
                />

                <div className="layer-transform">
                  <div className="layer-transform-header">
                    <span className="layer-transform-title">{t('layerTransform')}</span>
                    <button
                      className="sb-reset-btn btn-icon"
                      title={t('resetTransform')}
                      onClick={() => onLayerChange(layer.id, { transform: { ...DEFAULT_TRANSFORM } })}
                    >
                      <RotateCcw size={12} />
                    </button>
                  </div>

                  <SliderRange
                    label={t('rotation')}
                    valueDisplay={(
                      <SliderValueWithReset
                        value={`${(layer.transform ?? DEFAULT_TRANSFORM).rotation}°`}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(layer.id, { transform: { rotation: DEFAULT_TRANSFORM.rotation } })}
                      />
                    )}
                    min={-180}
                    max={180}
                    step={1}
                    value={(layer.transform ?? DEFAULT_TRANSFORM).rotation}
                    onChange={(value) => onLayerChange(layer.id, { transform: { rotation: value } })}
                  />

                  <SliderRange
                    label={t('scale')}
                    valueDisplay={(
                      <SliderValueWithReset
                        value={`${(layer.transform ?? DEFAULT_TRANSFORM).scale.toFixed(2)}×`}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(layer.id, { transform: { scale: DEFAULT_TRANSFORM.scale } })}
                      />
                    )}
                    min={0.01}
                    max={4}
                    step={0.01}
                    value={(layer.transform ?? DEFAULT_TRANSFORM).scale}
                    onChange={(value) => onLayerChange(layer.id, { transform: { scale: value } })}
                  />

                  <SliderRange
                    label={t('scaleX')}
                    valueDisplay={(
                      <SliderValueWithReset
                        value={`${(layer.transform ?? DEFAULT_TRANSFORM).scaleX.toFixed(2)}x`}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(layer.id, { transform: { scaleX: DEFAULT_TRANSFORM.scaleX } })}
                      />
                    )}
                    min={0.01}
                    max={4}
                    step={0.01}
                    value={(layer.transform ?? DEFAULT_TRANSFORM).scaleX}
                    onChange={(value) => onLayerChange(layer.id, { transform: { scaleX: value } })}
                  />

                  <SliderRange
                    label={t('scaleY')}
                    valueDisplay={(
                      <SliderValueWithReset
                        value={`${(layer.transform ?? DEFAULT_TRANSFORM).scaleY.toFixed(2)}x`}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(layer.id, { transform: { scaleY: DEFAULT_TRANSFORM.scaleY } })}
                      />
                    )}
                    min={0.01}
                    max={4}
                    step={0.01}
                    value={(layer.transform ?? DEFAULT_TRANSFORM).scaleY}
                    onChange={(value) => onLayerChange(layer.id, { transform: { scaleY: value } })}
                  />

                  <SliderRange
                    label={t('offsetX')}
                    valueDisplay={(
                      <SliderValueWithReset
                        value={(layer.transform ?? DEFAULT_TRANSFORM).offsetX.toFixed(2)}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(layer.id, { transform: { offsetX: DEFAULT_TRANSFORM.offsetX } })}
                      />
                    )}
                    min={-100}
                    max={100}
                    step={1}
                    value={(layer.transform ?? DEFAULT_TRANSFORM).offsetX}
                    onChange={(value) => onLayerChange(layer.id, { transform: { offsetX: value } })}
                  />

                  <SliderRange
                    label={t('offsetY')}
                    valueDisplay={(
                      <SliderValueWithReset
                        value={(layer.transform ?? DEFAULT_TRANSFORM).offsetY.toFixed(2)}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(layer.id, { transform: { offsetY: DEFAULT_TRANSFORM.offsetY } })}
                      />
                    )}
                    min={-100}
                    max={100}
                    step={1}
                    value={(layer.transform ?? DEFAULT_TRANSFORM).offsetY}
                    onChange={(value) => onLayerChange(layer.id, { transform: { offsetY: value } })}
                  />

                  {(['cropLeft', 'cropRight', 'cropTop', 'cropBottom'] as const).map((key) => (
                    <SliderRange
                      key={key}
                      label={t(key)}
                      valueDisplay={(
                        <SliderValueWithReset
                          value={Math.round((layer[key] ?? 0) * 100)}
                          title={t('resetCrop')}
                          onReset={() => onLayerChange(layer.id, { [key]: 0 })}
                        />
                      )}
                      min={0}
                      max={99}
                      step={1}
                      value={Math.round((layer[key] ?? 0) * 100)}
                      onChange={(value) => onLayerChange(layer.id, { [key]: value / 100 })}
                    />
                  ))}

                  <div className="sb-row">
                    <button
                      className={`btn-full${(layer.transform ?? DEFAULT_TRANSFORM).mirrorX ? ' active' : ''}`}
                      title={t('mirrorH')}
                      onClick={() => onLayerChange(layer.id, { transform: { mirrorX: !(layer.transform ?? DEFAULT_TRANSFORM).mirrorX } })}
                    >
                      <FlipHorizontal size={15} />
                    </button>
                    <button
                      className={`btn-full${(layer.transform ?? DEFAULT_TRANSFORM).mirrorY ? ' active' : ''}`}
                      title={t('mirrorV')}
                      onClick={() => onLayerChange(layer.id, { transform: { mirrorY: !(layer.transform ?? DEFAULT_TRANSFORM).mirrorY } })}
                    >
                      <FlipVertical size={15} />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        })}
      </SidebarSection>

      {/* ── Transform ── */}
      <SidebarSection title={t('sectionTransform')} actions={
        <button
          className="sb-reset-btn btn-icon"
          title={t('resetTransform')}
          onClick={() => onTransformChange({ ...DEFAULT_TRANSFORM })}
        >
          <RotateCcw size={12} />
        </button>
      }>

        <SliderRange
          label={t('rotation')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${transform.rotation}°`}
              title={t('resetTransform')}
              onReset={() => onTransformChange({ rotation: DEFAULT_TRANSFORM.rotation })}
            />
          )}
          min={-180}
          max={180}
          step={1}
          value={transform.rotation}
          onChange={(value) => onTransformChange({ rotation: value })}
        />

        <SliderRange
          label={t('scale')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${transform.scale.toFixed(2)}×`}
              title={t('resetTransform')}
              onReset={() => onTransformChange({ scale: DEFAULT_TRANSFORM.scale })}
            />
          )}
          min={0.01}
          max={4}
          step={0.01}
          value={transform.scale}
          onChange={(value) => onTransformChange({ scale: value })}
        />

        <SliderRange
          label={t('scaleX')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${transform.scaleX.toFixed(2)}x`}
              title={t('resetTransform')}
              onReset={() => onTransformChange({ scaleX: DEFAULT_TRANSFORM.scaleX })}
            />
          )}
          min={0.01}
          max={4}
          step={0.01}
          value={transform.scaleX}
          onChange={(value) => onTransformChange({ scaleX: value })}
        />

        <SliderRange
          label={t('scaleY')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${transform.scaleY.toFixed(2)}x`}
              title={t('resetTransform')}
              onReset={() => onTransformChange({ scaleY: DEFAULT_TRANSFORM.scaleY })}
            />
          )}
          min={0.01}
          max={4}
          step={0.01}
          value={transform.scaleY}
          onChange={(value) => onTransformChange({ scaleY: value })}
        />

        <SliderRange
          label={t('offsetX')}
          valueDisplay={(
            <SliderValueWithReset
              value={transform.offsetX.toFixed(2)}
              title={t('resetTransform')}
              onReset={() => onTransformChange({ offsetX: DEFAULT_TRANSFORM.offsetX })}
            />
          )}
          min={-100}
          max={100}
          step={1}
          value={transform.offsetX}
          onChange={(value) => onTransformChange({ offsetX: value })}
        />

        <SliderRange
          label={t('offsetY')}
          valueDisplay={(
            <SliderValueWithReset
              value={transform.offsetY.toFixed(2)}
              title={t('resetTransform')}
              onReset={() => onTransformChange({ offsetY: DEFAULT_TRANSFORM.offsetY })}
            />
          )}
          min={-100}
          max={100}
          step={1}
          value={transform.offsetY}
          onChange={(value) => onTransformChange({ offsetY: value })}
        />

        <div className="sb-row">
          <button
            className={`btn-full${transform.mirrorX ? ' active' : ''}`}
            title={t('mirrorH')}
            onClick={() => onTransformChange({ mirrorX: !transform.mirrorX })}
          >
            <FlipHorizontal size={15} />
          </button>
          <button
            className={`btn-full${transform.mirrorY ? ' active' : ''}`}
            title={t('mirrorV')}
            onClick={() => onTransformChange({ mirrorY: !transform.mirrorY })}
          >
            <FlipVertical size={15} />
          </button>
        </div>
      </SidebarSection>

      {/* ── Output ── */}
      <SidebarSection title={t('sectionOutput')} defaultOpen={false}>
        <VideoSettingsControls
          resolution={exportResolution}
          resolutionOptions={EXPORT_RESOLUTIONS}
          onResolutionChange={onExportResolutionChange}
          fps={recordFps}
          fpsOptions={RECORD_FPS_OPTIONS}
          onFpsChange={onRecordFpsChange}
          quality={recordQuality}
          onQualityChange={onRecordQualityChange}
          disabled={isRecording}
          getResolutionLabel={(value) => (value === 'screen' ? 'Screen' : value.toUpperCase())}
        />
        <div className="sb-row">
          <button
            className={`btn-right${isRecording ? ' recording' : ''}`}
            title={isRecording ? t('stopRec') : t('record')}
            onClick={onRecordToggle}
          >
            {isRecording
              ? <><Square size={13} fill="currentColor" /> {t('stopRec')}</>
              : <><Circle size={13} fill="currentColor" /> {t('record')}</>}
          </button>
        </div>
      </SidebarSection>

      {/* ── Export (server-side render) ── */}
      <SidebarSection title={t('exportVideo')}>
        <ExportPanel
          currentSettings={renderSettings}
          resolution={projectResolution}
          fps={serverExportFps}
          quality={recordQuality}
          onResolutionChange={(value) => onExportResolutionChange(value)}
          onFpsChange={onServerExportFpsChange}
          onQualityChange={(value) => onRecordQualityChange(value)}
          renderState={renderState}
          onExport={onExport}
          onReset={onRenderReset}
          onCancel={onCancelRender}
          localRenderState={localRenderState}
          onLocalExport={onLocalExport}
          disabled={!isFileLoaded}
        />
      </SidebarSection>


      {/* ── Effect picker modal ── */}
      {effectPickerLayerId !== null && (() => {
        const pickerLayer = layers.find(l => l.id === effectPickerLayerId);
        if (!pickerLayer) return null;
        return (
          <EffectPickerModal
            current={pickerLayer.effect ?? 'spectrum'}
            paletteName={pickerLayer.palette ?? 'neon'}
            customPalette={pickerLayer.customPalette}
            onSelect={name => onLayerChange(effectPickerLayerId, { effect: name })}
            onClose={() => setEffectPickerLayerId(null)}
            effectLayerPreviewData={effectLayerPreviewData}
          />
        );
      })()}

    </div>
  );
}



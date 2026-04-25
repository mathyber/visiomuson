import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import {
  BarChart2, ImagePlus, Type, Copy, X,
  Eye, EyeOff,
  AlignLeft, AlignCenter, AlignRight,
  Pentagon, Square, Circle, Minus, Heart, Star,
  Sparkle,
} from 'lucide-react';
import { IconWithPlus } from './IconWithPlus.js';
import imageCompression from 'browser-image-compression';
import { FONTS } from '../visualizer/fonts.js';
import { ensureFont } from '../visualizer/fontLoader.js';
import { getPaletteNames, getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import { useT, type TranslationKey } from '../i18n/index.js';
import { useToast } from './Toast.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import SidebarSection from './SidebarSection.js';
import EffectPickerModal from './EffectPickerModal.js';
import SpectrumPickerModal, { type SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import ToggleSwitch from './ToggleSwitch.js';
import type { Layer } from '../api/client.js';
import {
  EFFECT_REGISTRY,
  effectUsesSpectrum,
  effectNames,
  getEffectDefaults,
  getEffectNamesForRole,
  getEffectSchema,
  getEffectSpectrumCommonDefaults,
  getEffectSpectrumCommonSchema,
  type EffectName,
} from '@shared/effects/registry.js';
import {
  SPECTRUM_REGISTRY,
  getSpectrumCommonSchema,
  getSpectrumDefaults,
  getSpectrumStyleCommonDefaults,
  getSpectrumSchema,
  spectrumStyles,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import { SliderRange, SliderSelect, SliderValueWithReset } from './Sidebar.js';
import type { Bias, EffectLayerPreviewData } from './Sidebar.js';
import { CropSidebarSection, TransformSidebarSection } from './Transform.js';
import { AudioSidebarSection } from './AudioSettings.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MAX_SIZES = [4096, 3072, 2560, 2048, 1536, 1024];
const SPLIT_KEY = 'layers-split-percent';
const BLEND_MODES = [
  { value: 'source-over', labelKey: 'blendNormal' },
  { value: 'screen', labelKey: 'blendScreen' },
  { value: 'lighter', labelKey: 'blendLighter' },
  { value: 'multiply', labelKey: 'blendMultiply' },
] as const;
const IMAGE_FIT_OPTIONS = [
  { value: 'contain', labelKey: 'fitContain' },
  { value: 'cover', labelKey: 'fitCover' },
  { value: 'fill', labelKey: 'fitFill' },
  { value: 'none', labelKey: 'fitNone' },
] as const;
const DEFAULT_SHAPE_SIZE = 200;

export type { Bias, EffectLayerPreviewData };

const effectLayerPreviewData: EffectLayerPreviewData = Object.fromEntries(
  effectNames.map(n => [n, {
    label: EFFECT_REGISTRY[n].label,
    icon: EFFECT_REGISTRY[n].icon,
    audioBias: EFFECT_REGISTRY[n].audioBias,
  }]),
) as EffectLayerPreviewData;

const spectrumStylePreviewData: SpectrumStylePreviewData = Object.fromEntries(
  spectrumStyles.map(n => [n, {
    label: SPECTRUM_REGISTRY[n].label,
    icon: SPECTRUM_REGISTRY[n].icon,
    audioBias: SPECTRUM_REGISTRY[n].audioBias,
  }]),
) as SpectrumStylePreviewData;

function getShapeLayerName(layer: Layer, t: (key: TranslationKey) => string): string {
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
  const color = layer.shapeStyle?.strokeColor ?? '#fff';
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

async function compressImageToLimit(file: File): Promise<{ file: File; compressed: boolean }> {
  if (file.size <= MAX_IMAGE_BYTES) return { file, compressed: false };

  const baseOptions = { maxSizeMB: 5, useWebWorker: true, maxIteration: 12, initialQuality: 0.92 };

  const tryCompress = async (fileType: string) => {
    let current = file;
    for (const maxWidthOrHeight of IMAGE_MAX_SIZES) {
      // eslint-disable-next-line no-await-in-loop
      current = await imageCompression(current, { ...baseOptions, maxWidthOrHeight, fileType });
      if (current.size <= MAX_IMAGE_BYTES) return current;
    }
    return current;
  };

  try {
    const webp = await tryCompress('image/webp');
    if (webp.size <= MAX_IMAGE_BYTES) return { file: webp, compressed: true };
  } catch { /* fall through */ }

  const png = await tryCompress('image/png');
  if (png.size <= MAX_IMAGE_BYTES) return { file: png, compressed: true };

  throw new Error('image_too_large');
}

function FontSelect({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    for (const f of FONTS) ensureFont(f.family);
  }, [open]);

  const groups = [
    { labelKey: 'fontGroupSystem' as const, fonts: FONTS.filter(f => f.source === 'system') },
    { labelKey: 'fontGroupBuiltin' as const, fonts: FONTS.filter(f => f.source === 'builtin') },
    { labelKey: 'fontGroupGoogle' as const, fonts: FONTS.filter(f => f.source === 'google') },
  ].filter(g => g.fonts.length > 0);

  const currentFont = FONTS.find(f => f.family === value);

  return (
    <div className="font-select" ref={ref}>
      <button className="font-select-trigger" onClick={() => setOpen(o => !o)} style={{ fontFamily: value }}>
        <span className="sb-font-preview" style={{ fontFamily: value }}>Aa</span>
        <span className="font-select-trigger-label">{currentFont?.label ?? value}</span>
        <span className="font-select-chevron">▾</span>
      </button>
      {open && (
        <div className="font-select-dropdown">
          {groups.map(g => (
            <div key={g.labelKey} className="font-select-group">
              <div className="font-select-group-label">{t(g.labelKey)}</div>
              {g.fonts.map(f => (
                <div
                  key={f.family}
                  className={`font-select-option${f.family === value ? ' active' : ''}`}
                  style={{ fontFamily: f.family }}
                  onMouseDown={() => { onChange(f.family); setOpen(false); }}
                >
                  {f.label}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EffectParamsPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: Record<string, unknown>) => void;
}) {
  const { t, lang } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const schema = getEffectSchema(effectName);
  if (!schema || Object.keys(schema).length === 0) return null;

  const current = { ...getEffectDefaults(effectName), ...layer.effectParams };
  const set = (key: string, value: unknown) => onChange({ ...current, [key]: value });

  return (
    <SidebarSection title={t('effectParameters')}>
      {Object.entries(schema).map(([key, def]) => {
        const value = current[key];
        if (def.type === 'number') {
          const numericValue = typeof value === 'number' && Number.isFinite(value) ? value : def.default;
          if (def.ui === 'input') {
            return (
              <div key={key} className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{def.label[lang]}</span>
                  <SliderValueWithReset
                    value={String(numericValue)}
                    title={t('resetTransform')}
                    onReset={() => set(key, def.default)}
                  />
                </span>
                <input
                  className="sb-param-number-input"
                  type="number"
                  min={def.min}
                  max={def.max}
                  step={def.step ?? 1}
                  value={numericValue}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    if (!Number.isFinite(next)) return;
                    const clamped = Math.max(def.min, Math.min(def.max, next));
                    set(key, clamped);
                  }}
                />
              </div>
            );
          }
          return (
            <SliderRange key={key} label={def.label[lang]} valueDisplay={
              <SliderValueWithReset
                value={String(numericValue)}
                title={t('resetTransform')}
                onReset={() => set(key, def.default)}
              />
            }
              min={def.min} max={def.max} step={def.step ?? 1}
              value={numericValue} onChange={(v) => set(key, v)}
            />
          );
        }
        if (def.type === 'boolean') {
          return (
            <div key={key} className="sb-row">
              <span className="sb-slider-label sb-slider-label--full"><span>{def.label[lang]}</span></span>
              <ToggleSwitch checked={value as boolean} onChange={(v) => set(key, v)} />
            </div>
          );
        }
        if (def.type === 'color') {
          return (
            <div key={key} className="slider-row">
              <span className="slider-row-label">{def.label[lang]}</span>
              <input type="color" value={value as string} onChange={(e) => set(key, e.target.value)} />
            </div>
          );
        }
        if (def.type === 'select') {
          return (
            <SliderSelect key={key} label={def.label[lang]} value={value as string} onChange={(v) => set(key, v)}
              options={def.options.map(opt => ({ value: opt.value, label: opt.label[lang] }))}
            />
          );
        }
        return null;
      })}
    </SidebarSection>
  );
}

function SpectrumParamsPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: Record<string, unknown>) => void;
}) {
  const { t, lang } = useT();
  const style = (layer.spectrumStyle ?? 'bars') as SpectrumStyle;
  const schema = getSpectrumSchema(style);
  if (!schema || Object.keys(schema).length === 0) return null;

  const current = { ...getSpectrumDefaults(style), ...layer.spectrumParams };
  const set = (key: string, value: unknown) => onChange({ ...current, [key]: value });

  return (
    <SidebarSection title={t('spectrumParameters')}>
      {Object.entries(schema).map(([key, def]) => {
        const value = current[key];
        if (def.type === 'number') {
          const numericValue = typeof value === 'number' && Number.isFinite(value) ? value : def.default;
          if (def.ui === 'input') {
            return (
              <div key={key} className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{def.label[lang]}</span>
                  <SliderValueWithReset
                    value={String(numericValue)}
                    title={t('resetTransform')}
                    onReset={() => set(key, def.default)}
                  />
                </span>
                <input
                  className="sb-param-number-input"
                  type="number"
                  min={def.min}
                  max={def.max}
                  step={def.step ?? 1}
                  value={numericValue}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    if (!Number.isFinite(next)) return;
                    const clamped = Math.max(def.min, Math.min(def.max, next));
                    set(key, clamped);
                  }}
                />
              </div>
            );
          }
          return (
            <SliderRange
              key={key}
              label={def.label[lang]}
              valueDisplay={
                <SliderValueWithReset
                  value={String(numericValue)}
                  title={t('resetTransform')}
                  onReset={() => set(key, def.default)}
                />
              }
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={numericValue}
              onChange={(value) => set(key, value)}
            />
          );
        }
        if (def.type === 'boolean') {
          return (
            <div key={key} className="sb-row">
              <span className="sb-slider-label sb-slider-label--full"><span>{def.label[lang]}</span></span>
              <ToggleSwitch checked={!!value} onChange={(v) => set(key, v)} />
            </div>
          );
        }
        if (def.type === 'color') {
          return (
            <div key={key} className="slider-row">
              <span className="slider-row-label">{def.label[lang]}</span>
              <input type="color" value={typeof value === 'string' ? value : def.default} onChange={e => set(key, e.target.value)} />
            </div>
          );
        }
        if (def.type === 'select') {
          return (
            <SliderSelect
              key={key}
              label={def.label[lang]}
              value={typeof value === 'string' ? value : def.default}
              onChange={v => set(key, v)}
              options={def.options.map(opt => ({ value: opt.value, label: opt.label[lang] }))}
            />
          );
        }
        return null;
      })}
    </SidebarSection>
  );
}

function EffectSpectrumCommonPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['effectSpectrumCommon']>) => void;
}) {
  const { lang } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const schema = getEffectSpectrumCommonSchema(effectName);
  if (!schema) return null;

  const current = { ...getEffectSpectrumCommonDefaults(effectName), ...(layer.effectSpectrumCommon ?? {}) };
  const set = (key: 'floorCut' | 'power', value: number) => onChange({ ...current, [key]: value });

  return (
    <SidebarSection title={lang === 'ru' ? 'Общие настройки спектра' : 'Spectrum Processing'}>
      {Object.entries(schema).map(([key, def]) => {
        if (def.type !== 'number') return null;
        const numericValue = typeof current[key as keyof typeof current] === 'number'
          ? current[key as keyof typeof current] as number
          : def.default;
        return (
          <SliderRange
            key={key}
            label={def.label[lang]}
            valueDisplay={
              <SliderValueWithReset
                value={String(numericValue)}
                title={lang === 'ru' ? 'Сбросить' : 'Reset'}
                onReset={() => set(key as 'floorCut' | 'power', def.default)}
              />
            }
            min={def.min}
            max={def.max}
            step={def.step ?? 1}
            value={numericValue}
            onChange={(value) => set(key as 'floorCut' | 'power', value)}
          />
        );
      })}
    </SidebarSection>
  );
}

function SpectrumCommonPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['spectrumCommon']>) => void;
}) {
  const { lang } = useT();
  const style = (layer.spectrumStyle ?? 'bars') as SpectrumStyle;
  const schema = getSpectrumCommonSchema();
  const current = { ...getSpectrumStyleCommonDefaults(style), ...(layer.spectrumCommon ?? {}) };
  const set = (key: 'floorCut' | 'power', value: number) => onChange({ ...current, [key]: value });

  return (
    <SidebarSection title={lang === 'ru' ? 'Общие настройки спектра' : 'Spectrum Processing'}>
      {Object.entries(schema).map(([key, def]) => {
        if (def.type !== 'number') return null;
        const numericValue = typeof current[key as keyof typeof current] === 'number'
          ? current[key as keyof typeof current] as number
          : def.default;
        return (
          <SliderRange
            key={key}
            label={def.label[lang]}
            valueDisplay={
              <SliderValueWithReset
                value={String(numericValue)}
                title={lang === 'ru' ? 'Сбросить' : 'Reset'}
                onReset={() => set(key as 'floorCut' | 'power', def.default)}
              />
            }
            min={def.min}
            max={def.max}
            step={def.step ?? 1}
            value={numericValue}
            onChange={(value) => set(key as 'floorCut' | 'power', value)}
          />
        );
      })}
    </SidebarSection>
  );
}

interface Props {
  layers: Layer[];
  globalSensitivity: number;
  globalSmoothing: number;
  userRole?: 'user' | 'admin';
  activeLayerId?: string | null;
  onLayerSelect?: (id: string) => void;
  onLayerAdd: (type: 'effect' | 'spectrum' | 'image' | 'text' | 'shape') => void;
  onLayerRemove: (id: string) => void;
  onLayerCopy: (layer: Layer) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  onLayerReorder: (from: number, to: number) => void;
  onImageUpload: (layerId: string, file: File, originalName: string) => Promise<void>;
}

export default function LayersSidebar({
  layers, globalSensitivity, globalSmoothing, userRole = 'user', activeLayerId, onLayerSelect,
  onLayerAdd, onLayerRemove, onLayerCopy, onLayerChange, onLayerReorder,
  onImageUpload,
}: Props) {
  const { t, lang } = useT();
  const { showToast } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const dragIdxRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const compressNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [compressNoticeLayerId, setCompressNoticeLayerId] = useState<string | null>(null);
  const [effectPickerLayerId, setEffectPickerLayerId] = useState<string | null>(null);
  const [spectrumPickerLayerId, setSpectrumPickerLayerId] = useState<string | null>(null);
  const [shapeAspectLocks, setShapeAspectLocks] = useState<Record<string, boolean>>({});
  const addPendingRef = useRef(false);
  const [splitPercent, setSplitPercent] = useState<number>(() => {
    const stored = localStorage.getItem(SPLIT_KEY);
    return stored ? Math.max(15, Math.min(85, parseFloat(stored))) : 50;
  });

  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;

    const onMouseMove = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const pct = Math.max(15, Math.min(85, ((ev.clientY - rect.top) / rect.height) * 100));
      setSplitPercent(pct);
    };

    const onMouseUp = () => {
      setSplitPercent(pct => {
        localStorage.setItem(SPLIT_KEY, String(pct));
        return pct;
      });
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

  useEffect(() => {
    if (addPendingRef.current && layers.length > 0) {
      onLayerSelect?.(layers[layers.length - 1].id);
      addPendingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.length]);

  const reversedLayers = [...layers].reverse();
  const activeLayer = layers.find(l => l.id === activeLayerId) ?? null;
  const visibleEffectNames = useMemo(() => getEffectNamesForRole(userRole), [userRole]);
  const shapeAspectLocked = activeLayer ? (shapeAspectLocks[activeLayer.id] ?? true) : true;

  const handleShapeSizeChange = (dimension: 'width' | 'height', rawValue: number) => {
    if (!activeLayer || activeLayer.layerType !== 'shape') return;
    const nextValue = Math.max(1, Math.min(5000, Math.round(rawValue)));
    const currentWidth = activeLayer.shapeGeometry?.width ?? DEFAULT_SHAPE_SIZE;
    const currentHeight = activeLayer.shapeGeometry?.height ?? DEFAULT_SHAPE_SIZE;
    const nextGeometry: NonNullable<Layer['shapeGeometry']> = { ...(activeLayer.shapeGeometry ?? {}) };

    if (dimension === 'width') nextGeometry.width = nextValue;
    else nextGeometry.height = nextValue;

    if (activeLayer.shapeKind !== 'line' && shapeAspectLocked) {
      if (dimension === 'width') {
        const ratio = currentHeight / Math.max(1, currentWidth);
        nextGeometry.height = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      } else {
        const ratio = currentWidth / Math.max(1, currentHeight);
        nextGeometry.width = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      }
    }

    onLayerChange(activeLayer.id, { shapeGeometry: nextGeometry });
  };

  const handleShapeSizeReset = (dimension: 'width' | 'height') => {
    if (!activeLayer || activeLayer.layerType !== 'shape') return;
    if (activeLayer.shapeKind !== 'line' && shapeAspectLocked) {
      onLayerChange(activeLayer.id, {
        shapeGeometry: {
          ...(activeLayer.shapeGeometry ?? {}),
          width: DEFAULT_SHAPE_SIZE,
          height: DEFAULT_SHAPE_SIZE,
        },
      });
      return;
    }
    onLayerChange(activeLayer.id, {
      shapeGeometry: {
        ...(activeLayer.shapeGeometry ?? {}),
        [dimension]: DEFAULT_SHAPE_SIZE,
      },
    });
  };

  return (
    <div id="right-sidebar" ref={containerRef} onMouseDown={e => e.stopPropagation()}>

      {/* ── Top panel: layer list ── */}
      <div className="scroll-pane scroll-pane--top" style={{ height: `${splitPercent}%` }}>
        <SidebarSection title={t('layers')} noCollapse actions={
          <div className="sb-section-actions">
            <button className="sb-reset-btn btn-icon" title={t('addSpectrumLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('spectrum'); }}>
              <IconWithPlus icon={<BarChart2 size={13} />} />
            </button>
            <button className="sb-reset-btn btn-icon" title={t('addEffectLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('effect'); }}>
              <IconWithPlus icon={<Sparkle size={13} />} />
            </button>
            <button className="sb-reset-btn btn-icon" title={t('addImageLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('image'); }}>
              <ImagePlus size={13} />
            </button>
            <button className="sb-reset-btn btn-icon" title={t('addTextLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('text'); }}>
              <IconWithPlus icon={<Type size={13} />} />
            </button>
            <button className="sb-reset-btn btn-icon" title={t('addShapeLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('shape'); }}>
              <IconWithPlus icon={<Pentagon size={13} />} />
            </button>
          </div>
        }>
          {reversedLayers.map((layer, index) => {
            const idx = layers.length - 1 - index;
            const isVisible = layer.visible !== false;
            const isActive = layer.id === activeLayerId;
            return (
              <div
                key={layer.id}
                className={`layer-item${dragOverIdx === idx ? ' layer-drag-over' : ''}${isVisible ? '' : ' layer-hidden'}${isActive ? ' layer-active' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragOverIdx(idx); }}
                onDrop={(e) => { e.preventDefault(); if (dragIdxRef.current !== null && dragIdxRef.current !== idx) { onLayerReorder(dragIdxRef.current, idx); } dragIdxRef.current = null; setDragOverIdx(null); }}
                onDragEnd={() => { dragIdxRef.current = null; setDragOverIdx(null); }}
              >
                <div
                  className="layer-row"
                  draggable
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdxRef.current = idx; }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onLayerSelect?.(layer.id)}
                >
                  <div className="layer-drag-handle" onClick={e => e.stopPropagation()}>⠿</div>

                  {layer.layerType === 'image' ? (
                    layer.imageDataUrl
                      ? <img className="layer-preview" src={layer.imageDataUrl} alt="" />
                      : <div className="layer-preview layer-preview--empty">?</div>
                  ) : layer.layerType === 'text' ? (
                    <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ color: layer.textColor ?? '#fff', fontSize: 15, fontWeight: 700, fontFamily: layer.fontFamily ?? 'serif', lineHeight: 1 }}>T</span>
                    </div>
                  ) : layer.layerType === 'shape' ? (
                    <div className="layer-preview" style={{ background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {getShapeLayerIcon(layer)}
                    </div>
                  ) : layer.layerType === 'spectrum' ? (
                    <div className="layer-preview" style={{ background: `linear-gradient(90deg, ${(layer.palette === 'custom' && layer.customPalette?.length ? layer.customPalette : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE))).join(', ')})` }}>
                      <span className="layer-preview-icon">{spectrumStylePreviewData[layer.spectrumStyle ?? 'bars']?.icon || '?'}</span>
                    </div>
                  ) : (
                    <div className="layer-preview" style={{ background: `linear-gradient(90deg, ${(layer.palette === 'custom' && layer.customPalette?.length ? layer.customPalette : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE))).join(', ')})` }}>
                      <span className="layer-preview-icon">{layer.effect && effectLayerPreviewData[layer.effect]?.icon || '?'}</span>
                    </div>
                  )}

                  <div className="layer-info">
                    <span className="layer-name">
                      {layer.layerType === 'image'
                        ? (layer.imageName ?? t('imageLayer'))
                        : layer.layerType === 'text'
                          ? (layer.text ? layer.text.split('\n')[0].slice(0, 18) || t('textLayer') : t('textLayer'))
                          : layer.layerType === 'shape'
                            ? getShapeLayerName(layer, t)
                            : layer.layerType === 'spectrum'
                              ? spectrumStylePreviewData[layer.spectrumStyle ?? 'bars']?.label[lang] || t('spectrumLayer')
                          : (!!layer.effect && effectLayerPreviewData[layer.effect]?.label[lang]) || t('effectLayer')}
                    </span>
                    <span className="layer-meta">{Math.round(layer.opacity * 100)}%</span>
                  </div>

                  <button className="layer-chevron" title={isVisible ? t('hideLayer') : t('showLayer')}
                    onClick={(e) => { e.stopPropagation(); onLayerChange(layer.id, { visible: !isVisible }); }}>
                    {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button className="layer-chevron" title={t('copyLayer')}
                    onClick={(e) => { e.stopPropagation(); onLayerCopy(layer); }}>
                    <Copy size={13} />
                  </button>
                  {layers.length > 1 && (
                    <button className="layer-remove" title={t('removeLayer')}
                      onClick={(e) => { e.stopPropagation(); onLayerRemove(layer.id); }}>
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </SidebarSection>
      </div>

      {/* ── Divider ── */}
      <div className="layers-divider" onMouseDown={handleDividerMouseDown} />

      {/* ── Bottom panel: layer settings ── */}
      <div className="scroll-pane scroll-pane--bottom">
        <div className="layers-bottom-header">
          {activeLayer && (
            <span className="layers-bottom-type">
              {activeLayer.layerType === 'image'
                ? t('imageLayer')
                : activeLayer.layerType === 'text'
                  ? t('textLayer')
                  : activeLayer.layerType === 'shape'
                    ? getShapeLayerName(activeLayer, t)
                    : activeLayer.layerType === 'spectrum'
                      ? t('spectrumLayer')
                    : t('effectLayer')}
            </span>
          )}
          <span className="sb-label">
            {activeLayer
              ? activeLayer.layerType === 'image'
                ? (activeLayer.imageName ?? t('imageLayer'))
                : activeLayer.layerType === 'text'
                  ? (activeLayer.text?.split('\n')[0].slice(0, 24) || t('textLayer'))
                  : activeLayer.layerType === 'shape'
                    ? getShapeLayerName(activeLayer, t)
                  : activeLayer.layerType === 'spectrum'
                    ? spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.label[lang] || t('spectrumLayer')
                  : (!!activeLayer.effect && effectLayerPreviewData[activeLayer.effect]?.label[lang]) || t('effectLayer')
              : '—'}
          </span>
        </div>
        {activeLayer ? (
          <div className="layer-body">
            {activeLayer.layerType === 'text' ? (
              <>
                <textarea rows={3} placeholder={t('textContent')} value={activeLayer.text ?? ''}
                  onChange={e => onLayerChange(activeLayer.id, { text: e.target.value })}
                  className="sb-textarea"
                />
                <SidebarSection title={t('textStyle')}>
                  <div className="sb-slider-row">
                    <span className="sb-slider-label"><span>{t('textFont')}</span></span>
                    <FontSelect value={activeLayer.fontFamily ?? 'Arial'} onChange={v => onLayerChange(activeLayer.id, { fontFamily: v })} />
                  </div>
                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('textSize')}</span>
                      <span>{activeLayer.fontSize ?? 64}px</span>
                    </span>
                    <input type="range" min="8" max="300" step="1" value={activeLayer.fontSize ?? 64}
                      onChange={e => onLayerChange(activeLayer.id, { fontSize: parseInt(e.target.value) })}
                    />
                  </div>
                  <div className="sb-row">
                    <button className={`btn-full btn-format${activeLayer.fontWeight === 'bold' ? ' active' : ''}`}
                      title={t('textBold')} style={{ fontWeight: 'bold' }}
                      onClick={() => onLayerChange(activeLayer.id, { fontWeight: activeLayer.fontWeight === 'bold' ? 'normal' : 'bold' })}
                    >B</button>
                    <button className={`btn-full btn-format${activeLayer.fontStyle === 'italic' ? ' active' : ''}`}
                      title={t('textItalic')} style={{ fontStyle: 'italic' }}
                      onClick={() => onLayerChange(activeLayer.id, { fontStyle: activeLayer.fontStyle === 'italic' ? 'normal' : 'italic' })}
                    >I</button>
                    <button className={`btn-full btn-format${activeLayer.textDecoration === 'underline' ? ' active' : ''}`}
                      title={t('textUnderline')} style={{ textDecoration: 'underline' }}
                      onClick={() => onLayerChange(activeLayer.id, { textDecoration: activeLayer.textDecoration === 'underline' ? 'none' : 'underline' })}
                    >U</button>
                    <button className={`btn-full btn-format${activeLayer.textDecoration === 'line-through' ? ' active' : ''}`}
                      title={t('textStrikethrough')} style={{ textDecoration: 'line-through' }}
                      onClick={() => onLayerChange(activeLayer.id, { textDecoration: activeLayer.textDecoration === 'line-through' ? 'none' : 'line-through' })}
                    >S</button>
                    <input type="color" value={activeLayer.textColor ?? '#ffffff'}
                      onChange={e => onLayerChange(activeLayer.id, { textColor: e.target.value })}
                      title={t('textColor')} className="sb-color-input" style={{ flex: 1 }}
                    />
                  </div>
                  <div className="sb-row">
                    {(['left', 'center', 'right'] as const).map(align => (
                      <button key={align} className={`btn-full${(activeLayer.textAlign ?? 'center') === align ? ' active' : ''}`}
                        title={align} onClick={() => onLayerChange(activeLayer.id, { textAlign: align })}
                      >
                        {align === 'left' ? <AlignLeft size={14} /> : align === 'center' ? <AlignCenter size={14} /> : <AlignRight size={14} />}
                      </button>
                    ))}
                  </div>
                </SidebarSection>
                <SidebarSection title={t('textStroke')}>
                  <div className="sb-row">
                    <span className="sb-slider-label sb-slider-label--full"><span>{t('textStroke')}</span></span>
                    <ToggleSwitch checked={!!activeLayer.textStrokeEnabled} onChange={v => onLayerChange(activeLayer.id, { textStrokeEnabled: v })} />
                  </div>
                  {activeLayer.textStrokeEnabled && (
                    <>
                      <div className="sb-row">
                        <span className="sb-slider-label sb-slider-label--full">{t('textStrokeColor')}</span>
                        <input type="color" value={activeLayer.textStrokeColor ?? '#000000'}
                          onChange={e => onLayerChange(activeLayer.id, { textStrokeColor: e.target.value })}
                          title={t('textStrokeColor')} className="sb-color-input" style={{ width: 48 }}
                        />
                      </div>
                      <div className="sb-slider-row">
                        <span className="sb-slider-label">
                          <span>{t('textStrokeOpacity')}</span>
                          <span>{Math.round((activeLayer.textStrokeOpacity ?? 1) * 100)}%</span>
                        </span>
                        <input type="range" min="0" max="1" step="0.05" value={activeLayer.textStrokeOpacity ?? 1}
                          onChange={e => onLayerChange(activeLayer.id, { textStrokeOpacity: parseFloat(e.target.value) })}
                        />
                      </div>
                      <div className="sb-slider-row">
                        <span className="sb-slider-label">
                          <span>{t('textStrokeWidth')}</span>
                          <span>{activeLayer.textStrokeWidth ?? 3}px</span>
                        </span>
                        <input type="range" min="1" max="30" step="1" value={activeLayer.textStrokeWidth ?? 3}
                          onChange={e => onLayerChange(activeLayer.id, { textStrokeWidth: parseInt(e.target.value) })}
                        />
                      </div>
                    </>
                  )}
                </SidebarSection>
                <SidebarSection title={t('layerAnimation')}>
                  <div className="sb-row">
                    <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
                    <ToggleSwitch checked={!!activeLayer.pulse} onChange={v => onLayerChange(activeLayer.id, { pulse: v })} />
                  </div>
                  {activeLayer.pulse && (
                    <div className="sb-slider-row">
                      <span className="sb-slider-label">
                        <span>{t('pulseIntensity')}</span>
                        <span>{((activeLayer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%</span>
                      </span>
                      <input type="range" min="0" max="1" step="0.05" value={activeLayer.pulseIntensity ?? 0.3}
                        onChange={e => onLayerChange(activeLayer.id, { pulseIntensity: parseFloat(e.target.value) })}
                      />
                    </div>
                  )}
                </SidebarSection>
              </>
            ) : activeLayer.layerType === 'image' ? (
              <>
                <input type="file" accept="image/*" id={`img-upload-${activeLayer.id}`} style={{ display: 'none' }}
                  onChange={async (e) => {
                    const input = e.target as HTMLInputElement;
                    const file = input.files?.[0];
                    if (!file) return;
                    input.value = '';
                    try {
                      const result = await compressImageToLimit(file);
                      if (result.compressed) {
                        setCompressNoticeLayerId(activeLayer.id);
                        if (compressNoticeTimerRef.current !== null) clearTimeout(compressNoticeTimerRef.current);
                        compressNoticeTimerRef.current = setTimeout(() => setCompressNoticeLayerId(null), 2400);
                      }
                      await onImageUpload(activeLayer.id, result.file, file.name);
                    } catch (err) {
                      if (err instanceof Error && err.message === 'image_too_large') showToast(t('imageTooLarge'));
                      else if (err instanceof Error && err.message === 'auth_required') { /* Auth modal opened upstream */ }
                      else showToast(t('imageCompressFailed'));
                    }
                  }}
                />
                {activeLayer.imageDataUrl && (
                  <div className="sb-image-preview-wrap">
                    <img src={activeLayer.imageDataUrl} alt={activeLayer.imageName ?? ''} className="sb-image-preview" />
                  </div>
                )}
                <label htmlFor={`img-upload-${activeLayer.id}`} className="btn-full sb-upload-label">
                  {activeLayer.imageName ?? t('uploadImage')}
                </label>
                {compressNoticeLayerId === activeLayer.id && (
                  <div className="image-compress-note">{t('imageCompressed')}</div>
                )}
                <SidebarSection title={t('imageDisplay')}>
                  <SliderSelect label={t('imageFit')} value={activeLayer.fit ?? 'contain'}
                    onChange={(value) => onLayerChange(activeLayer.id, { fit: value as Layer['fit'] })}
                    options={IMAGE_FIT_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
                  />
                </SidebarSection>
                <SidebarSection title={t('layerAnimation')}>
                  <div className="sb-row">
                    <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
                    <ToggleSwitch checked={!!activeLayer.pulse} onChange={v => onLayerChange(activeLayer.id, { pulse: v })} />
                  </div>
                  {activeLayer.pulse && (
                    <SliderRange label={t('pulseIntensity')}
                      valueDisplay={`${((activeLayer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%`}
                      min={0} max={1} step={0.05} value={activeLayer.pulseIntensity ?? 0.3}
                      onChange={(value) => onLayerChange(activeLayer.id, { pulseIntensity: value })}
                    />
                  )}
                </SidebarSection>
              </>
            ) : activeLayer.layerType === 'shape' ? (
              <>
                <SidebarSection title={t('shapeKind')}>
                  <SliderSelect
                    label={t('shapeKind')}
                    value={activeLayer.shapeKind ?? 'rect'}
                    onChange={(value) => onLayerChange(activeLayer.id, { shapeKind: value as Layer['shapeKind'] })}
                    options={[
                      { value: 'rect', label: t('shapeRect') },
                      { value: 'ellipse', label: t('shapeEllipse') },
                      { value: 'line', label: t('shapeLine') },
                      { value: 'polygon', label: t('shapePolygon') },
                      { value: 'heart', label: t('shapeHeart') },
                      { value: 'star', label: t('shapeStar') },
                    ]}
                  />
                </SidebarSection>
                <SidebarSection title={t('shapeStyle')}>
                  <SliderSelect
                    label={t('shapeRenderMode')}
                    value={activeLayer.shapeStyle?.renderMode ?? 'fill+stroke'}
                    onChange={(value) => onLayerChange(activeLayer.id, {
                      shapeStyle: { ...(activeLayer.shapeStyle ?? {}), renderMode: value as NonNullable<Layer['shapeStyle']>['renderMode'] },
                    })}
                    options={[
                      { value: 'fill', label: t('shapeFill') },
                      { value: 'stroke', label: t('shapeStroke') },
                      { value: 'fill+stroke', label: t('shapeFillStroke') },
                    ]}
                  />
                  {(activeLayer.shapeKind !== 'line') && (activeLayer.shapeStyle?.renderMode ?? 'fill+stroke') !== 'stroke' && (
                    <>
                      <div className="sb-row">
                        <span className="sb-slider-label sb-slider-label--full">{t('shapeFillColor')}</span>
                        <input
                          type="color"
                          value={activeLayer.shapeStyle?.fillColor ?? '#ffffff'}
                          onChange={(e) => onLayerChange(activeLayer.id, {
                            shapeStyle: { ...(activeLayer.shapeStyle ?? {}), fillColor: e.target.value },
                          })}
                          className="sb-color-input"
                          style={{ width: 48 }}
                        />
                      </div>
                      <SliderRange
                        label={t('shapeFillOpacity')}
                        valueDisplay={
                          <SliderValueWithReset
                            value={`${Math.round((activeLayer.shapeStyle?.fillOpacity ?? 0.18) * 100)}%`}
                            title={t('resetTransform')}
                            onReset={() => onLayerChange(activeLayer.id, {
                              shapeStyle: { ...(activeLayer.shapeStyle ?? {}), fillOpacity: 0.18 },
                            })}
                          />
                        }
                        min={0}
                        max={1}
                        step={0.05}
                        value={activeLayer.shapeStyle?.fillOpacity ?? 0.18}
                        onChange={(value) => onLayerChange(activeLayer.id, {
                          shapeStyle: { ...(activeLayer.shapeStyle ?? {}), fillOpacity: value },
                        })}
                      />
                    </>
                  )}
                  {(activeLayer.shapeStyle?.renderMode ?? 'fill+stroke') !== 'fill' && (
                    <>
                      <div className="sb-row">
                        <span className="sb-slider-label sb-slider-label--full">{t('shapeStrokeColor')}</span>
                        <input
                          type="color"
                          value={activeLayer.shapeStyle?.strokeColor ?? '#ffffff'}
                          onChange={(e) => onLayerChange(activeLayer.id, {
                            shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeColor: e.target.value },
                          })}
                          className="sb-color-input"
                          style={{ width: 48 }}
                        />
                      </div>
                      <SliderRange
                        label={t('shapeStrokeOpacity')}
                        valueDisplay={
                          <SliderValueWithReset
                            value={`${Math.round((activeLayer.shapeStyle?.strokeOpacity ?? 1) * 100)}%`}
                            title={t('resetTransform')}
                            onReset={() => onLayerChange(activeLayer.id, {
                              shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeOpacity: 1 },
                            })}
                          />
                        }
                        min={0}
                        max={1}
                        step={0.05}
                        value={activeLayer.shapeStyle?.strokeOpacity ?? 1}
                        onChange={(value) => onLayerChange(activeLayer.id, {
                          shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeOpacity: value },
                        })}
                      />
                      <SliderRange
                        label={t('shapeStrokeWidth')}
                        valueDisplay={
                          <SliderValueWithReset
                            value={`${Math.round(activeLayer.shapeStyle?.strokeWidth ?? 4)}px`}
                            title={t('resetTransform')}
                            onReset={() => onLayerChange(activeLayer.id, {
                              shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeWidth: 4 },
                            })}
                          />
                        }
                        min={1}
                        max={60}
                        step={1}
                        value={activeLayer.shapeStyle?.strokeWidth ?? 4}
                        onChange={(value) => onLayerChange(activeLayer.id, {
                          shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeWidth: value },
                        })}
                      />
                    </>
                  )}
                </SidebarSection>
                <SidebarSection title={t('shapeGeometry')}>
                  {activeLayer.shapeKind !== 'line' && (
                    <div className="sb-row">
                      <span className="sb-slider-label sb-slider-label--full"><span>{t('shapeLockAspect')}</span></span>
                      <ToggleSwitch
                        checked={shapeAspectLocked}
                        onChange={(checked) => setShapeAspectLocks(prev => ({ ...prev, [activeLayer.id]: checked }))}
                      />
                    </div>
                  )}
                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('shapeWidth')}</span>
                      <SliderValueWithReset
                        value={`${Math.round(activeLayer.shapeGeometry?.width ?? DEFAULT_SHAPE_SIZE)}`}
                        title={t('resetTransform')}
                        onReset={() => handleShapeSizeReset('width')}
                      />
                    </span>
                    <input
                      className="sb-param-number-input"
                      type="number"
                      min={1}
                      max={5000}
                      step={1}
                      value={Math.round(activeLayer.shapeGeometry?.width ?? DEFAULT_SHAPE_SIZE)}
                      onChange={(e) => {
                        const next = Number.parseInt(e.target.value, 10);
                        if (!Number.isFinite(next)) return;
                        handleShapeSizeChange('width', next);
                      }}
                    />
                  </div>
                  {activeLayer.shapeKind !== 'line' && (
                    <div className="sb-slider-row">
                      <span className="sb-slider-label">
                        <span>{t('shapeHeight')}</span>
                        <SliderValueWithReset
                          value={`${Math.round(activeLayer.shapeGeometry?.height ?? DEFAULT_SHAPE_SIZE)}`}
                          title={t('resetTransform')}
                          onReset={() => handleShapeSizeReset('height')}
                        />
                      </span>
                      <input
                        className="sb-param-number-input"
                        type="number"
                        min={1}
                      max={5000}
                        step={1}
                        value={Math.round(activeLayer.shapeGeometry?.height ?? DEFAULT_SHAPE_SIZE)}
                        onChange={(e) => {
                          const next = Number.parseInt(e.target.value, 10);
                          if (!Number.isFinite(next)) return;
                          handleShapeSizeChange('height', next);
                        }}
                      />
                    </div>
                  )}
                  {activeLayer.shapeKind === 'rect' && (
                    <SliderRange
                      label={t('shapeCornerRadius')}
                      valueDisplay={
                        <SliderValueWithReset
                          value={`${Math.round(activeLayer.shapeGeometry?.cornerRadius ?? 0)}`}
                          title={t('resetTransform')}
                          onReset={() => onLayerChange(activeLayer.id, {
                            shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), cornerRadius: 0 },
                          })}
                        />
                      }
                      min={0}
                      max={100}
                      step={1}
                      value={activeLayer.shapeGeometry?.cornerRadius ?? 0}
                      onChange={(value) => onLayerChange(activeLayer.id, {
                        shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), cornerRadius: value },
                      })}
                    />
                  )}
                  {activeLayer.shapeKind === 'polygon' && (
                    <SliderRange
                      label={t('shapeSides')}
                      valueDisplay={
                        <SliderValueWithReset
                          value={`${Math.round(activeLayer.shapeGeometry?.sides ?? 5)}`}
                          title={t('resetTransform')}
                          onReset={() => onLayerChange(activeLayer.id, {
                            shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), sides: 5 },
                          })}
                        />
                      }
                      min={3}
                      max={16}
                      step={1}
                      value={activeLayer.shapeGeometry?.sides ?? 5}
                      onChange={(value) => onLayerChange(activeLayer.id, {
                        shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), sides: value },
                      })}
                    />
                  )}
                  {activeLayer.shapeKind === 'line' && (
                    <SliderSelect
                      label={t('shapeLineCap')}
                      value={activeLayer.shapeGeometry?.lineCap ?? 'round'}
                      onChange={(value) => onLayerChange(activeLayer.id, {
                        shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), lineCap: value as NonNullable<Layer['shapeGeometry']>['lineCap'] },
                      })}
                      options={[
                        { value: 'butt', label: t('shapeLineCapButt') },
                        { value: 'round', label: t('shapeLineCapRound') },
                        { value: 'square', label: t('shapeLineCapSquare') },
                      ]}
                    />
                  )}
                </SidebarSection>
                <SidebarSection title={t('shapeDistribution')}>
                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('shapeRepeatCount')}</span>
                      <SliderValueWithReset
                        value={`${Math.round(activeLayer.shapeRepeat?.repeatCount ?? 1)}`}
                        title={t('resetTransform')}
                        onReset={() => onLayerChange(activeLayer.id, {
                          shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), repeatCount: 1 },
                        })}
                      />
                    </span>
                    <input
                      className="sb-param-number-input"
                      type="number"
                      min={1}
                      max={1000}
                      step={1}
                      value={Math.round(activeLayer.shapeRepeat?.repeatCount ?? 1)}
                      onChange={(e) => {
                        const next = Number.parseInt(e.target.value, 10);
                        if (!Number.isFinite(next)) return;
                        const clamped = Math.max(1, Math.min(1000, next));
                        onLayerChange(activeLayer.id, {
                          shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), repeatCount: clamped },
                        });
                      }}
                    />
                  </div>
                  {(activeLayer.shapeRepeat?.repeatCount ?? 1) > 1 && (
                    <>
                      <SliderSelect
                        label={t('shapeLayout')}
                        value={activeLayer.shapeRepeat?.layout ?? 'grid'}
                        onChange={(value) => onLayerChange(activeLayer.id, {
                          shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), layout: value as NonNullable<Layer['shapeRepeat']>['layout'] },
                        })}
                        options={[
                          { value: 'grid', label: t('shapeGrid') },
                          { value: 'radial', label: t('shapeRadial') },
                        ]}
                      />
                      {(activeLayer.shapeRepeat?.layout ?? 'grid') === 'grid' ? (
                        <>
                          <SliderRange
                            label={t('shapeGapX')}
                            valueDisplay={
                              <SliderValueWithReset
                                value={`${Math.round(activeLayer.shapeRepeat?.gapX ?? 12)}`}
                                title={t('resetTransform')}
                                onReset={() => onLayerChange(activeLayer.id, {
                                  shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapX: 12 },
                                })}
                              />
                            }
                            min={0}
                            max={200}
                            step={1}
                            value={activeLayer.shapeRepeat?.gapX ?? 12}
                            onChange={(value) => onLayerChange(activeLayer.id, {
                              shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapX: value },
                            })}
                          />
                          <SliderRange
                            label={t('shapeGapY')}
                            valueDisplay={
                              <SliderValueWithReset
                                value={`${Math.round(activeLayer.shapeRepeat?.gapY ?? 12)}`}
                                title={t('resetTransform')}
                                onReset={() => onLayerChange(activeLayer.id, {
                                  shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapY: 12 },
                                })}
                              />
                            }
                            min={0}
                            max={200}
                            step={1}
                            value={activeLayer.shapeRepeat?.gapY ?? 12}
                            onChange={(value) => onLayerChange(activeLayer.id, {
                              shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapY: value },
                            })}
                          />
                        </>
                      ) : (
                        <>
                          <SliderRange
                            label={t('shapeRadialRadius')}
                            valueDisplay={
                              <SliderValueWithReset
                                value={`${Math.round(activeLayer.shapeRepeat?.radialRadius ?? 25)}`}
                                title={t('resetTransform')}
                                onReset={() => onLayerChange(activeLayer.id, {
                                  shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialRadius: 25 },
                                })}
                              />
                            }
                            min={0}
                            max={300}
                            step={1}
                            value={activeLayer.shapeRepeat?.radialRadius ?? 25}
                            onChange={(value) => onLayerChange(activeLayer.id, {
                              shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialRadius: value },
                            })}
                          />
                          <SliderRange
                            label={t('shapeRadialStartAngle')}
                            valueDisplay={
                              <SliderValueWithReset
                                value={`${Math.round(activeLayer.shapeRepeat?.radialStartAngle ?? 0)}°`}
                                title={t('resetTransform')}
                                onReset={() => onLayerChange(activeLayer.id, {
                                  shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialStartAngle: 0 },
                                })}
                              />
                            }
                            min={-360}
                            max={360}
                            step={1}
                            value={activeLayer.shapeRepeat?.radialStartAngle ?? 0}
                            onChange={(value) => onLayerChange(activeLayer.id, {
                              shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialStartAngle: value },
                            })}
                          />
                        </>
                      )}
                    </>
                  )}
                </SidebarSection>
                <SidebarSection title={t('layerAnimation')}>
                  <SliderSelect
                    label={t('shapePulseMode')}
                    value={activeLayer.shapeAudio?.pulseMode ?? 'scale'}
                    onChange={(value) => onLayerChange(activeLayer.id, {
                      shapeAudio: { ...(activeLayer.shapeAudio ?? {}), pulseMode: value as NonNullable<Layer['shapeAudio']>['pulseMode'] },
                    })}
                    options={[
                      { value: 'none', label: t('shapePulseNone') },
                      { value: 'scale', label: t('shapePulseScale') },
                      { value: 'strokeWidth', label: t('shapePulseStrokeWidth') },
                      { value: 'fillOpacity', label: t('shapePulseFillOpacity') },
                    ]}
                  />
                  {(activeLayer.shapeAudio?.pulseMode ?? 'scale') !== 'none' && (
                    <SliderRange
                      label={t('shapePulseAmount')}
                      valueDisplay={
                        <SliderValueWithReset
                          value={`${Math.round((activeLayer.shapeAudio?.pulseAmount ?? 0.3) * 100)}%`}
                          title={t('resetTransform')}
                          onReset={() => onLayerChange(activeLayer.id, {
                            shapeAudio: { ...(activeLayer.shapeAudio ?? {}), pulseAmount: 0.3 },
                          })}
                        />
                      }
                      min={0}
                      max={1}
                      step={0.05}
                      value={activeLayer.shapeAudio?.pulseAmount ?? 0.3}
                      onChange={(value) => onLayerChange(activeLayer.id, {
                        shapeAudio: { ...(activeLayer.shapeAudio ?? {}), pulseAmount: value },
                      })}
                    />
                  )}
                </SidebarSection>
              </>
            ) : activeLayer.layerType === 'spectrum' ? (
              <>
                <button className="effect-trigger-btn" onClick={() => setSpectrumPickerLayerId(activeLayer.id)}>
                  <span className="effect-trigger-btn-icon">{spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.icon}</span>
                  <span className="effect-trigger-btn-name">{spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.label[lang]}</span>
                  <span className="effect-trigger-btn-chevron">в–ѕ</span>
                </button>
              </>
            ) : (
              <>
                <button className="effect-trigger-btn" onClick={() => setEffectPickerLayerId(activeLayer.id)}>
                  <span className="effect-trigger-btn-icon">{effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.icon}</span>
                  <span className="effect-trigger-btn-name">{effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.label[lang]}</span>
                  <span className="effect-trigger-btn-chevron">▾</span>
                </button>
              </>
            )}

            <SidebarSection title={t('layerAppearance')}>
              {(activeLayer.layerType === 'effect' || activeLayer.layerType === 'spectrum') && (
                <>
                  <select value={activeLayer.palette ?? 'neon'} onChange={(e) => {
                    const value = e.target.value;
                    if (value === 'custom') {
                      const seeded = (activeLayer.customPalette && activeLayer.customPalette.length > 0)
                        ? activeLayer.customPalette
                        : getPalette(activeLayer.palette === 'custom' ? DEFAULT_PALETTE : (activeLayer.palette ?? DEFAULT_PALETTE));
                      onLayerChange(activeLayer.id, { palette: 'custom', customPalette: seeded });
                    } else {
                      onLayerChange(activeLayer.id, { palette: value });
                    }
                  }}>
                    {getPaletteNames().map(name => (
                      <option key={name} value={name}>{name.charAt(0).toUpperCase() + name.slice(1)}</option>
                    ))}
                    <option value="custom">{t('customPalette')}</option>
                  </select>
                  {activeLayer.palette === 'custom' && (
                    <div className="custom-palette">
                      <div className="custom-palette-row">
                        {(activeLayer.customPalette && activeLayer.customPalette.length > 0
                          ? activeLayer.customPalette
                          : getPalette(DEFAULT_PALETTE)
                        ).map((color, colorIdx) => (
                          <div key={`${activeLayer.id}-color-${colorIdx}`} className="custom-color">
                            <input type="color" value={color} title={color}
                              onChange={(e) => {
                                const base = (activeLayer.customPalette && activeLayer.customPalette.length > 0) ? activeLayer.customPalette : getPalette(DEFAULT_PALETTE);
                                const next = [...base];
                                next[colorIdx] = e.target.value;
                                onLayerChange(activeLayer.id, { customPalette: next });
                              }}
                            />
                            <button className="color-remove" disabled={(activeLayer.customPalette?.length ?? 0) <= 1}
                              onClick={() => {
                                const base = activeLayer.customPalette ?? getPalette(DEFAULT_PALETTE);
                                if (base.length <= 1) return;
                                onLayerChange(activeLayer.id, { customPalette: base.filter((_, i) => i !== colorIdx) });
                              }}
                            >×</button>
                          </div>
                        ))}
                        <button className="color-add" onClick={() => {
                          const base = activeLayer.customPalette ?? getPalette(DEFAULT_PALETTE);
                          onLayerChange(activeLayer.id, { customPalette: [...base, '#ffffff'] });
                        }}>+ {t('addColor')}</button>
                      </div>
                    </div>
                  )}
                </>
              )}
              <SliderRange label={t('opacity')} valueDisplay={
                <SliderValueWithReset
                  value={`${Math.round(activeLayer.opacity * 100)}%`}
                  title={t('resetTransform')}
                  onReset={() => onLayerChange(activeLayer.id, { opacity: 1 })}
                />
              }
                min={0} max={1} step={0.05} value={activeLayer.opacity}
                onChange={(value) => onLayerChange(activeLayer.id, { opacity: value })}
              />
              <SliderSelect label={t('blendMode')} value={activeLayer.blendMode}
                onChange={(value) => onLayerChange(activeLayer.id, { blendMode: value })}
                options={BLEND_MODES.map(m => ({ value: m.value, label: t(m.labelKey) }))}
              />
            </SidebarSection>

            <SidebarSection title={t('layerPostFx')}>
              <SliderRange
                label={t('postFxBlur')}
                valueDisplay={
                  <SliderValueWithReset
                    value={`${(activeLayer.postFx?.blurPx ?? 0).toFixed(1)}px`}
                    title={t('resetTransform')}
                    onReset={() =>
                      onLayerChange(activeLayer.id, {
                        postFx: { ...(activeLayer.postFx ?? {}), blurPx: 0 },
                      })
                    }
                  />
                }
                min={0}
                max={64}
                step={0.5}
                value={activeLayer.postFx?.blurPx ?? 0}
                onChange={(value) =>
                  onLayerChange(activeLayer.id, {
                    postFx: { ...(activeLayer.postFx ?? {}), blurPx: value },
                  })
                }
              />
              <SliderRange
                label={t('postFxBrightness')}
                valueDisplay={
                  <SliderValueWithReset
                    value={`${Math.round((activeLayer.postFx?.brightness ?? 1) * 100)}%`}
                    title={t('resetTransform')}
                    onReset={() =>
                      onLayerChange(activeLayer.id, {
                        postFx: { ...(activeLayer.postFx ?? {}), brightness: 1 },
                      })
                    }
                  />
                }
                min={0}
                max={3}
                step={0.05}
                value={activeLayer.postFx?.brightness ?? 1}
                onChange={(value) =>
                  onLayerChange(activeLayer.id, {
                    postFx: { ...(activeLayer.postFx ?? {}), brightness: value },
                  })
                }
              />
            </SidebarSection>

            {activeLayer.layerType === 'effect' && (
              effectUsesSpectrum((activeLayer.effect ?? 'waveform') as EffectName) && (
                <EffectSpectrumCommonPanel
                  layer={activeLayer}
                  onChange={(params) => onLayerChange(activeLayer.id, { effectSpectrumCommon: params })}
                />
              )
            )}

            {activeLayer.layerType === 'effect' && (
              <EffectParamsPanel
                layer={activeLayer}
                onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })}
              />
            )}

            {activeLayer.layerType === 'spectrum' && (
              <SpectrumCommonPanel
                layer={activeLayer}
                onChange={(params) => onLayerChange(activeLayer.id, { spectrumCommon: params })}
              />
            )}

            {activeLayer.layerType === 'spectrum' && (
              <SpectrumParamsPanel
                layer={activeLayer}
                onChange={(params) => onLayerChange(activeLayer.id, { spectrumParams: params })}
              />
            )}

            <AudioSidebarSection
              sensitivity={activeLayer.layerSensitivity ?? globalSensitivity}
              smoothing={activeLayer.layerSmoothing ?? globalSmoothing}
              defaultSensitivity={globalSensitivity}
              defaultSmoothing={globalSmoothing}
              onSensitivityChange={(value) => onLayerChange(activeLayer.id, {
                layerSensitivity: Math.abs(value - globalSensitivity) <= 1e-6 ? undefined : value,
              })}
              onSmoothingChange={(value) => onLayerChange(activeLayer.id, {
                layerSmoothing: Math.abs(value - globalSmoothing) <= 1e-6 ? undefined : value,
              })}
            />

            <TransformSidebarSection
              transform={activeLayer.transform ?? DEFAULT_TRANSFORM}
              onChange={(patch) => onLayerChange(activeLayer.id, { transform: { ...patch } })}
              label='layerTransform'
            />

            <CropSidebarSection
              crop={activeLayer}
              onChange={(patch) => onLayerChange(activeLayer.id, { ...patch })}
              label='layerCrop'
            />
          </div>
        ) : (
          <div className="layers-empty-state">{t('selectLayerToEdit')}</div>
        )}
      </div>

      {/* ── Effect picker modal ── */}
      {effectPickerLayerId !== null && (() => {
        const pickerLayer = layers.find(l => l.id === effectPickerLayerId);
        if (!pickerLayer) return null;
        return (
          <EffectPickerModal
            current={pickerLayer.effect ?? 'waveform'}
            paletteName={pickerLayer.palette ?? 'neon'}
            customPalette={pickerLayer.customPalette}
            effectNames={visibleEffectNames}
            onSelect={name => onLayerChange(effectPickerLayerId, {
              effect: name,
              effectSpectrumCommon: effectUsesSpectrum(name) ? getEffectSpectrumCommonDefaults(name) : undefined,
              effectParams: getEffectDefaults(name),
            })}
            onClose={() => setEffectPickerLayerId(null)}
            effectLayerPreviewData={effectLayerPreviewData}
          />
        );
      })()}
      {spectrumPickerLayerId !== null && (() => {
        const pickerLayer = layers.find(l => l.id === spectrumPickerLayerId);
        if (!pickerLayer) return null;
        return (
          <SpectrumPickerModal
            current={pickerLayer.spectrumStyle ?? 'bars'}
            paletteName={pickerLayer.palette ?? 'neon'}
            customPalette={pickerLayer.customPalette}
            spectrumStyles={spectrumStyles}
            onSelect={style => onLayerChange(spectrumPickerLayerId, {
              spectrumStyle: style,
              spectrumCommon: getSpectrumStyleCommonDefaults(style),
              spectrumParams: getSpectrumDefaults(style),
            })}
            onClose={() => setSpectrumPickerLayerId(null)}
            spectrumPreviewData={spectrumStylePreviewData}
          />
        );
      })()}
    </div>
  );
}

import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import imageCompression from 'browser-image-compression';
import { FONTS } from '../visualizer/fonts.js';
import { ensureFont } from '../visualizer/fontLoader.js';
import { getPaletteNames, getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import SidebarSection from './SidebarSection.js';
import SchemaParamsPanel from './SchemaParamsPanel.js';
import EffectPickerModal from './EffectPickerModal.js';
import SpectrumPickerModal, { type SpectrumStylePreviewData } from './SpectrumPickerModal.js';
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
import LayersListSection from './layersSidebar/LayersListSection.js';
import SpectrumProcessingPanel from './layersSidebar/SpectrumProcessingPanel.js';
import LayerSpecificEditor from './layersSidebar/LayerSpecificEditor.js';
import ShapeLayerEditor from './layersSidebar/ShapeLayerEditor.js';
import { getLayerDisplayName, getLayerTypeLabel } from './layersSidebar/layerPresentation.js';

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
        <span className="font-select-chevron">?</span>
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
  const { t } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const schema = getEffectSchema(effectName);
  if (!schema || Object.keys(schema).length === 0) return null;

  const current = { ...getEffectDefaults(effectName), ...layer.effectParams };
  return <SchemaParamsPanel title={t('effectParameters')} schema={schema} current={current} onChange={onChange} resetTitle={t('resetTransform')} />;
}

function SpectrumParamsPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: Record<string, unknown>) => void;
}) {
  const { t } = useT();
  const style = (layer.spectrumStyle ?? 'bars') as SpectrumStyle;
  const schema = getSpectrumSchema(style);
  if (!schema || Object.keys(schema).length === 0) return null;

  const current = { ...getSpectrumDefaults(style), ...layer.spectrumParams };
  return <SchemaParamsPanel title={t('spectrumParameters')} schema={schema} current={current} onChange={onChange} resetTitle={t('resetTransform')} />;
}

function EffectSpectrumCommonPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['effectSpectrumCommon']>) => void;
}) {
  const { lang, t } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const schema = getEffectSpectrumCommonSchema(effectName);
  if (!schema) return null;

  const current = { ...getEffectSpectrumCommonDefaults(effectName), ...(layer.effectSpectrumCommon ?? {}) };
  return (
    <SpectrumProcessingPanel
      lang={lang}
      title={t('spectrumProcessing')}
      resetTitle={t('resetTransform')}
      schema={schema}
      current={current}
      onResetParam={(key, defaultValue) => onChange({ ...current, [key]: defaultValue })}
      onChangeParam={(key, value) => onChange({ ...current, [key]: value })}
    />
  );
}

function SpectrumCommonPanel({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['spectrumCommon']>) => void;
}) {
  const { lang, t } = useT();
  const style = (layer.spectrumStyle ?? 'bars') as SpectrumStyle;
  const schema = getSpectrumCommonSchema();
  const current = { ...getSpectrumStyleCommonDefaults(style), ...(layer.spectrumCommon ?? {}) };
  return (
    <SpectrumProcessingPanel
      lang={lang}
      title={t('spectrumProcessing')}
      resetTitle={t('resetTransform')}
      schema={schema}
      current={current}
      onResetParam={(key, defaultValue) => onChange({ ...current, [key]: defaultValue })}
      onChangeParam={(key, value) => onChange({ ...current, [key]: value })}
    />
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

  const handleImageLayerFileInputChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeLayer || activeLayer.layerType !== 'image') return;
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
  }, [activeLayer, onImageUpload, showToast, t]);

  return (
    <div id="right-sidebar" ref={containerRef} onMouseDown={e => e.stopPropagation()}>

      {/* -- Top panel: layer list -- */}
      <div className="scroll-pane scroll-pane--top" style={{ height: `${splitPercent}%` }}>
        <LayersListSection
          layers={layers}
          reversedLayers={reversedLayers}
          activeLayerId={activeLayerId}
          dragOverIdx={dragOverIdx}
          lang={lang}
          t={t}
          effectLayerPreviewData={effectLayerPreviewData}
          spectrumStylePreviewData={spectrumStylePreviewData}
          resolvePalette={(layer) => layer.palette === 'custom' && layer.customPalette?.length
            ? layer.customPalette
            : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE))}
          onLayerAdd={onLayerAdd}
          onLayerSelect={onLayerSelect}
          onLayerChange={(id, patch) => onLayerChange(id, patch)}
          onLayerCopy={onLayerCopy}
          onLayerRemove={onLayerRemove}
          onLayerReorder={onLayerReorder}
          dragIdxRef={dragIdxRef}
          setDragOverIdx={setDragOverIdx}
          markAddPending={() => { addPendingRef.current = true; }}
        />
      </div>
      <div className="layers-divider" onMouseDown={handleDividerMouseDown} />

      {/* -- Bottom panel: layer settings -- */}
      <div className="scroll-pane scroll-pane--bottom">
        <div className="layers-bottom-header">
          {activeLayer && (
            <span className="layers-bottom-type">
              {getLayerTypeLabel(activeLayer, t)}
            </span>
          )}
          <span className="sb-label">
            {activeLayer ? getLayerDisplayName(activeLayer, t, lang, effectLayerPreviewData, spectrumStylePreviewData, 24) : '—'}
          </span>
        </div>
        {activeLayer ? (
          <div className="layer-body">
            {activeLayer.layerType === 'shape' ? (
              <ShapeLayerEditor
                activeLayer={activeLayer}
                t={t}
                defaultShapeSize={DEFAULT_SHAPE_SIZE}
                shapeAspectLocked={shapeAspectLocked}
                onToggleShapeAspectLock={(checked) => setShapeAspectLocks(prev => ({ ...prev, [activeLayer.id]: checked }))}
                onShapeSizeChange={handleShapeSizeChange}
                onShapeSizeReset={handleShapeSizeReset}
                onLayerChange={(id, patch) => onLayerChange(id, patch)}
              />
            ) : (
              <LayerSpecificEditor
                activeLayer={activeLayer}
                lang={lang}
                t={t}
                effectLayerPreviewData={effectLayerPreviewData}
                spectrumStylePreviewData={spectrumStylePreviewData}
                imageFitOptions={IMAGE_FIT_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
                onLayerChange={(id, patch) => onLayerChange(id, patch)}
                onImageFileInputChange={handleImageLayerFileInputChange}
                showImageCompressedNote={compressNoticeLayerId === activeLayer.id}
                onOpenSpectrumPicker={() => setSpectrumPickerLayerId(activeLayer.id)}
                onOpenEffectPicker={() => setEffectPickerLayerId(activeLayer.id)}
                FontSelectComponent={({ value, onChange }) => <FontSelect value={value} onChange={onChange} />}
              />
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
                            >?</button>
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

      {/* -- Effect picker modal -- */}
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




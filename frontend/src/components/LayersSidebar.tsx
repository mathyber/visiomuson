import { useRef, useState, useCallback, useEffect } from 'react';
import {
  BarChart2, ImagePlus, Type, Copy, X, RotateCcw,
  FlipHorizontal, FlipVertical, Eye, EyeOff,
  AlignLeft, AlignCenter, AlignRight,
} from 'lucide-react';
import { IconWithPlus } from './IconWithPlus.js';
import imageCompression from 'browser-image-compression';
import { FONTS } from '../visualizer/fonts.js';
import { getPaletteNames, getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import SidebarSection from './SidebarSection.js';
import EffectPickerModal from './EffectPickerModal.js';
import ToggleSwitch from './ToggleSwitch.js';
import type { Layer } from '../api/client.js';
import { EFFECT_REGISTRY, effectNames, getEffectDefaults, getEffectSchema, type EffectName } from '@shared/effects/registry.js';
import { SliderRange, SliderSelect, SliderValueWithReset } from './Sidebar.js';
import type { Bias, EffectLayerPreviewData } from './Sidebar.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MAX_SIZES = [4096, 3072, 2560, 2048, 1536, 1024];
const SPLIT_KEY = 'layers-split-percent';

export type { Bias, EffectLayerPreviewData };

const effectLayerPreviewData: EffectLayerPreviewData = Object.fromEntries(
  effectNames.map(n => [n, {
    label: EFFECT_REGISTRY[n].label,
    icon: EFFECT_REGISTRY[n].icon,
    audioBias: EFFECT_REGISTRY[n].audioBias,
  }]),
) as EffectLayerPreviewData;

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

function FontItems({ label, typeName }: { label: string; typeName: string }) {
  const { t } = useT();
  const fontsArray = FONTS.filter(f => f.source === typeName);
  return (
    !!fontsArray.length && <optgroup label={t(label as Parameters<typeof t>[0])}>
      {fontsArray.map(f => (
        <option key={f.family} value={f.family}>{f.label}</option>
      ))}
    </optgroup>
  );
}

function EffectParamsPanel({
  layer, lang, onChange,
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
    <div className="effect-params-panel">
      {Object.entries(schema).map(([key, def]) => {
        const value = current[key];
        if (def.type === 'number') {
          return (
            <SliderRange key={key} label={def.label[lang]} valueDisplay={String(value)}
              min={def.min} max={def.max} step={def.step ?? 1}
              value={value as number} onChange={(v) => set(key, v)}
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
            <SliderSelect key={key} label={def.label[lang]} value={value as string} onChange={(v) => set(key, v)}>
              {def.options.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label[lang]}</option>
              ))}
            </SliderSelect>
          );
        }
        return null;
      })}
    </div>
  );
}

interface Props {
  layers: Layer[];
  activeLayerId?: string | null;
  onLayerSelect?: (id: string) => void;
  onLayerAdd: (type: 'effect' | 'image' | 'text') => void;
  onLayerRemove: (id: string) => void;
  onLayerCopy: (layer: Layer) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  onLayerReorder: (from: number, to: number) => void;
  onImageUpload: (layerId: string, file: File, originalName: string) => Promise<void>;
}

export default function LayersSidebar({
  layers, activeLayerId, onLayerSelect,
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

  return (
    <div id="right-sidebar" ref={containerRef} onMouseDown={e => e.stopPropagation()}>

      {/* ── Top panel: layer list ── */}
      <div className="layers-panel layers-panel--top" style={{ height: `${splitPercent}%` }}>
        <SidebarSection title={t('layers')} noCollapse actions={
          <div className="sb-section-actions">
            <button className="sb-reset-btn btn-icon" title={t('addEffectLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('effect'); }}>
              <IconWithPlus icon={<BarChart2 size={13} />} />
            </button>
            <button className="sb-reset-btn btn-icon" title={t('addImageLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('image'); }}>
              <ImagePlus size={13} />
            </button>
            <button className="sb-reset-btn btn-icon" title={t('addTextLayer')} onClick={() => { addPendingRef.current = true; onLayerAdd('text'); }}>
              <IconWithPlus icon={<Type size={13} />} />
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
      <div className="layers-panel layers-panel--bottom">
        <div className="layers-bottom-header">
          {activeLayer && (
            <span className="layers-bottom-type">
              {activeLayer.layerType === 'image' ? t('imageLayer') : activeLayer.layerType === 'text' ? t('textLayer') : t('effectLayer')}
            </span>
          )}
          <span className="sb-label">
            {activeLayer
              ? activeLayer.layerType === 'image'
                ? (activeLayer.imageName ?? t('imageLayer'))
                : activeLayer.layerType === 'text'
                ? (activeLayer.text?.split('\n')[0].slice(0, 24) || t('textLayer'))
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
                <div className="sb-slider-row">
                  <span className="sb-slider-label"><span>{t('textFont')}</span></span>
                  <span className="sb-font-preview" style={{ fontFamily: activeLayer.fontFamily ?? 'Arial' }}>Aa</span>
                  <select value={activeLayer.fontFamily ?? 'Arial'} onChange={e => onLayerChange(activeLayer.id, { fontFamily: e.target.value })}>
                    <FontItems label="fontGroupSystem" typeName="system" />
                    <FontItems label="fontGroupBuiltin" typeName="builtin" />
                    <FontItems label="fontGroupGoogle" typeName="google" />
                  </select>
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
                <div className="sb-row">
                  {(['left', 'center', 'right'] as const).map(align => (
                    <button key={align} className={`btn-full${(activeLayer.textAlign ?? 'center') === align ? ' active' : ''}`}
                      title={align} onClick={() => onLayerChange(activeLayer.id, { textAlign: align })}
                    >
                      {align === 'left' ? <AlignLeft size={14} /> : align === 'center' ? <AlignCenter size={14} /> : <AlignRight size={14} />}
                    </button>
                  ))}
                </div>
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
                <SliderSelect label={t('imageFit')} value={activeLayer.fit ?? 'contain'}
                  onChange={(value) => onLayerChange(activeLayer.id, { fit: value as Layer['fit'] })}
                >
                  <option value="contain">{t('fitContain')}</option>
                  <option value="cover">{t('fitCover')}</option>
                  <option value="fill">{t('fitFill')}</option>
                  <option value="none">{t('fitNone')}</option>
                </SliderSelect>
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
              </>
            ) : (
              <>
                <button className="effect-trigger-btn" onClick={() => setEffectPickerLayerId(activeLayer.id)}>
                  <span className="effect-trigger-btn-icon">{effectLayerPreviewData[activeLayer.effect ?? 'spectrum']?.icon}</span>
                  <span className="effect-trigger-btn-name">{effectLayerPreviewData[activeLayer.effect ?? 'spectrum']?.label[lang]}</span>
                  <span className="effect-trigger-btn-chevron">▾</span>
                </button>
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
                <EffectParamsPanel layer={activeLayer} lang={lang}
                  onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })}
                />
              </>
            )}

            <SliderRange label={t('opacity')} valueDisplay={`${Math.round(activeLayer.opacity * 100)}%`}
              min={0} max={1} step={0.05} value={activeLayer.opacity}
              onChange={(value) => onLayerChange(activeLayer.id, { opacity: value })}
            />
            <SliderSelect label={t('blendMode')} value={activeLayer.blendMode}
              onChange={(value) => onLayerChange(activeLayer.id, { blendMode: value })}
            >
              <option value="source-over">{t('blendNormal')}</option>
              <option value="screen">{t('blendScreen')}</option>
              <option value="lighter">{t('blendLighter')}</option>
              <option value="multiply">{t('blendMultiply')}</option>
            </SliderSelect>
            <SliderRange label={t('layerSensitivity')}
              valueDisplay={(
                <SliderValueWithReset
                  value={activeLayer.layerSensitivity !== undefined ? activeLayer.layerSensitivity.toFixed(2) : t('layerAudioGlobal')}
                  title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { layerSensitivity: undefined })}
                />
              )}
              min={0.2} max={3} step={0.05} value={activeLayer.layerSensitivity ?? 1}
              onChange={(value) => onLayerChange(activeLayer.id, { layerSensitivity: value })}
            />
            <SliderRange label={t('layerSmoothing')}
              valueDisplay={(
                <SliderValueWithReset
                  value={activeLayer.layerSmoothing !== undefined ? activeLayer.layerSmoothing.toFixed(2) : t('layerAudioGlobal')}
                  title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { layerSmoothing: undefined })}
                />
              )}
              min={0} max={0.99} step={0.01} value={activeLayer.layerSmoothing ?? 0.8}
              onChange={(value) => onLayerChange(activeLayer.id, { layerSmoothing: value })}
            />

            <div className="layer-transform">
              <div className="layer-transform-header">
                <span className="layer-transform-title">{t('layerTransform')}</span>
                <button className="sb-reset-btn btn-icon" title={t('resetTransform')}
                  onClick={() => onLayerChange(activeLayer.id, { transform: { ...DEFAULT_TRANSFORM } })}>
                  <RotateCcw size={12} />
                </button>
              </div>
              <SliderRange label={t('rotation')}
                valueDisplay={<SliderValueWithReset value={`${(activeLayer.transform ?? DEFAULT_TRANSFORM).rotation}°`} title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { transform: { rotation: DEFAULT_TRANSFORM.rotation } })} />}
                min={-180} max={180} step={1} value={(activeLayer.transform ?? DEFAULT_TRANSFORM).rotation}
                onChange={(value) => onLayerChange(activeLayer.id, { transform: { rotation: value } })}
              />
              <SliderRange label={t('scale')}
                valueDisplay={<SliderValueWithReset value={`${(activeLayer.transform ?? DEFAULT_TRANSFORM).scale.toFixed(2)}×`} title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { transform: { scale: DEFAULT_TRANSFORM.scale } })} />}
                min={0.01} max={4} step={0.01} value={(activeLayer.transform ?? DEFAULT_TRANSFORM).scale}
                onChange={(value) => onLayerChange(activeLayer.id, { transform: { scale: value } })}
              />
              <SliderRange label={t('scaleX')}
                valueDisplay={<SliderValueWithReset value={`${(activeLayer.transform ?? DEFAULT_TRANSFORM).scaleX.toFixed(2)}x`} title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { transform: { scaleX: DEFAULT_TRANSFORM.scaleX } })} />}
                min={0.01} max={4} step={0.01} value={(activeLayer.transform ?? DEFAULT_TRANSFORM).scaleX}
                onChange={(value) => onLayerChange(activeLayer.id, { transform: { scaleX: value } })}
              />
              <SliderRange label={t('scaleY')}
                valueDisplay={<SliderValueWithReset value={`${(activeLayer.transform ?? DEFAULT_TRANSFORM).scaleY.toFixed(2)}x`} title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { transform: { scaleY: DEFAULT_TRANSFORM.scaleY } })} />}
                min={0.01} max={4} step={0.01} value={(activeLayer.transform ?? DEFAULT_TRANSFORM).scaleY}
                onChange={(value) => onLayerChange(activeLayer.id, { transform: { scaleY: value } })}
              />
              <SliderRange label={t('offsetX')}
                valueDisplay={<SliderValueWithReset value={(activeLayer.transform ?? DEFAULT_TRANSFORM).offsetX.toFixed(2)} title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { transform: { offsetX: DEFAULT_TRANSFORM.offsetX } })} />}
                min={-100} max={100} step={1} value={(activeLayer.transform ?? DEFAULT_TRANSFORM).offsetX}
                onChange={(value) => onLayerChange(activeLayer.id, { transform: { offsetX: value } })}
              />
              <SliderRange label={t('offsetY')}
                valueDisplay={<SliderValueWithReset value={(activeLayer.transform ?? DEFAULT_TRANSFORM).offsetY.toFixed(2)} title={t('resetTransform')} onReset={() => onLayerChange(activeLayer.id, { transform: { offsetY: DEFAULT_TRANSFORM.offsetY } })} />}
                min={-100} max={100} step={1} value={(activeLayer.transform ?? DEFAULT_TRANSFORM).offsetY}
                onChange={(value) => onLayerChange(activeLayer.id, { transform: { offsetY: value } })}
              />
              {(['cropLeft', 'cropRight', 'cropTop', 'cropBottom'] as const).map((key) => (
                <SliderRange key={key} label={t(key)}
                  valueDisplay={<SliderValueWithReset value={Math.round((activeLayer[key] ?? 0) * 100)} title={t('resetCrop')} onReset={() => onLayerChange(activeLayer.id, { [key]: 0 })} />}
                  min={0} max={99} step={1} value={Math.round((activeLayer[key] ?? 0) * 100)}
                  onChange={(value) => onLayerChange(activeLayer.id, { [key]: value / 100 })}
                />
              ))}
              <div className="sb-row">
                <button className={`btn-full${(activeLayer.transform ?? DEFAULT_TRANSFORM).mirrorX ? ' active' : ''}`}
                  title={t('mirrorH')}
                  onClick={() => onLayerChange(activeLayer.id, { transform: { mirrorX: !(activeLayer.transform ?? DEFAULT_TRANSFORM).mirrorX } })}>
                  <FlipHorizontal size={15} />
                </button>
                <button className={`btn-full${(activeLayer.transform ?? DEFAULT_TRANSFORM).mirrorY ? ' active' : ''}`}
                  title={t('mirrorV')}
                  onClick={() => onLayerChange(activeLayer.id, { transform: { mirrorY: !(activeLayer.transform ?? DEFAULT_TRANSFORM).mirrorY } })}>
                  <FlipVertical size={15} />
                </button>
              </div>
            </div>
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

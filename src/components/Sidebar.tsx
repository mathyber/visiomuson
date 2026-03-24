import { useRef, useState, useEffect, useCallback } from 'react';
import { getPaletteNames, getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import type { AudioSourceType } from '../audio/types.js';
import { useT } from '../i18n/index.js';
import { ASPECT_RATIOS, parseRatio, type AspectRatio } from './CanvasArea.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import type { ExportResolution, RecordFps, RecordQuality, RenderJobState } from '../App.js';
import ExportPanel from './ExportPanel.js';
import type { RenderSettings, Layer } from '../api/client.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

const EXPORT_RESOLUTIONS: ExportResolution[] = ['screen', '720p', '1080p', '1440p', '4k'];
const RECORD_FPS_OPTIONS: RecordFps[] = [30, 60];

export type AppMode = 'live' | 'project';

interface Props {
  // State
  sourceType: AudioSourceType;
  isMicActive: boolean;
  isRecording: boolean;
  recDurationMs: number;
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
  onLayerAdd: (type: 'effect' | 'image') => void;
  onLayerRemove: (id: string) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  onLayerReorder: (from: number, to: number) => void;
  onAspectRatioChange: (ar: AspectRatio) => void;
  onTransformChange: (t: Partial<EffectTransform>) => void;
  exportResolution: ExportResolution;
  onExportResolutionChange: (r: ExportResolution) => void;
  recordFps: RecordFps;
  onRecordFpsChange: (fps: RecordFps) => void;
  recordQuality: RecordQuality;
  onRecordQualityChange: (q: RecordQuality) => void;
  onRecordToggle: () => void;
  isOfflineRendering: boolean;
  onOfflineExport: () => void;
  // Mode
  mode: AppMode;
  // Project mode
  renderSettings: RenderSettings;
  renderState: RenderJobState;
  onExport: (settings: RenderSettings) => void;
  onRenderReset: () => void;
}

function formatRecDuration(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

export default function Sidebar({
  sourceType, isMicActive, isRecording, recDurationMs,
  layers, sensitivity, smoothing, backgroundColor, aspectRatio, transform,
  exportResolution, onExportResolutionChange,
  recordFps, onRecordFpsChange, recordQuality, onRecordQualityChange,
  onFileLoad, onMicToggle, onDisplayToggle, onSensitivityChange, onSmoothingChange,
  onBackgroundColorChange,
  onLayerAdd, onLayerRemove, onLayerChange, onLayerReorder, onAspectRatioChange, onTransformChange,
  onRecordToggle,
  mode,
  renderSettings,
  renderState,
  onExport,
  onRenderReset,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t } = useT();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const dragIdxRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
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

  return (
    <div id="sidebar">

      {/* ── Track / rec status ── */}
      {(isMicActive || isDisplayActive || isRecording) && (
        <div className="sb-section">
          {isMicActive && <div id="track-name">{t('microphone')}</div>}
          {isDisplayActive && <div id="track-name">{t('displayAudio')}</div>}
          {isRecording && (
            <div id="rec-badge">
              <span id="rec-indicator" />
              <span>REC</span>
              {recDurationMs > 0 && <span>{formatRecDuration(recDurationMs)}</span>}
            </div>
          )}
        </div>
      )}

      {/* ── Source ── */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionSource')}</div>
        <div className="sb-row">
          <button className="btn-full" onClick={() => fileInputRef.current?.click()}>
            {t('loadFile')}
          </button>
          {mode === 'live' && (
            <button
              className={isMicActive ? 'active' : ''}
              style={{ flexShrink: 0 }}
              onClick={onMicToggle}
            >
              {isMicActive ? t('micOn') : t('mic')}
            </button>
          )}
          {mode === 'live' && (
            <button
              className={isDisplayActive ? 'active' : ''}
              style={{ flexShrink: 0 }}
              disabled={displayUnsupportedReason !== null}
              title={displayUnsupportedReason ?? undefined}
              onClick={onDisplayToggle}
            >
              {isDisplayActive ? t('displayAudioOn') : t('displayAudio')}
            </button>
          )}
        </div>
        <input
          id="file-input"
          type="file"
          accept="audio/*"
          ref={fileInputRef}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) { onFileLoad(file); e.target.value = ''; }
          }}
        />
      </div>

      {/* Audio */}
      <div className="sb-section">
        <div className="sb-label">{t('sectionAudio')}</div>
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('sensitivity')}</span>
            <span>{sensitivity.toFixed(2)}</span>
          </span>
          <input
            type="range" min="0.2" max="3" step="0.05" value={sensitivity}
            onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
          />
        </div>
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('smoothing')}</span>
            <span>{smoothing.toFixed(2)}</span>
          </span>
          <input
            type="range" min="0" max="0.99" step="0.01" value={smoothing}
            onChange={(e) => onSmoothingChange(parseFloat(e.target.value))}
          />
        </div>
      </div>

      {/* ── Layers ── */}
      <div className="sb-section">
        <div className="sb-label sb-label--with-action">
          <span>{t('layers')}</span>
          <div style={{ display: 'flex', gap: '4px' }}>
            <button
              className="sb-reset-btn"
              onClick={() => onLayerAdd('effect')}
              disabled={layers.length >= 4}
            >
              {t('addEffectLayer')}
            </button>
            <button
              className="sb-reset-btn"
              onClick={() => onLayerAdd('image')}
              disabled={layers.length >= 4}
            >
              {t('addImageLayer')}
            </button>
          </div>
        </div>

        {layers.map((layer, idx) => (
          <div
            key={layer.id}
            className={`layer-item${dragOverIdx === idx ? ' layer-drag-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOverIdx(idx); }}
            onDrop={(e) => { e.preventDefault(); if (dragIdxRef.current !== null && dragIdxRef.current !== idx) { onLayerReorder(dragIdxRef.current, idx); } dragIdxRef.current = null; setDragOverIdx(null); }}
            onDragEnd={() => { dragIdxRef.current = null; setDragOverIdx(null); }}
          >
            {/* Compact header row — only this is draggable */}
            <div
              className="layer-row"
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdxRef.current = idx; }}
              onClick={() => toggleExpand(layer.id)}
            >
              <div className="layer-drag-handle" onClick={e => e.stopPropagation()}>⠿</div>

              {/* Mini preview */}
              {layer.layerType === 'image' ? (
                layer.imageDataUrl
                  ? <img className="layer-preview" src={layer.imageDataUrl} alt="" />
                  : <div className="layer-preview layer-preview--empty">?</div>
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
                    {layer.effect === 'waveform' ? '〜' : layer.effect === 'circular' ? '◎' : '▌'}
                  </span>
                </div>
              )}

              {/* Info */}
              <div className="layer-info">
                <span className="layer-name">
                  {layer.layerType === 'image'
                    ? (layer.imageName ?? t('imageLayer'))
                    : (layer.effect === 'waveform' ? t('waveform') : layer.effect === 'circular' ? t('circularSpectrum') : t('spectrumBars'))}
                </span>
                <span className="layer-meta">{Math.round(layer.opacity * 100)}%</span>
              </div>

              <span className="layer-chevron">{expandedIds.has(layer.id) ? '▾' : '▸'}</span>

              {layers.length > 1 && (
                <button
                  className="layer-remove"
                  onClick={(e) => { e.stopPropagation(); onLayerRemove(layer.id); }}
                >
                  ×
                </button>
              )}
            </div>

            {/* Collapsible settings body */}
            {expandedIds.has(layer.id) && (
              <div className="layer-body">
                {layer.layerType === 'image' ? (
                  <>
                    <input
                      type="file"
                      accept="image/*"
                      id={`img-upload-${layer.id}`}
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 5 * 1024 * 1024) {
                          alert('Image too large (max 5MB)');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = (ev) => {
                          onLayerChange(layer.id, {
                            imageDataUrl: ev.target?.result as string,
                            imageName: file.name,
                          });
                          e.target.value = '';
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                    {layer.imageDataUrl && (
                      <div style={{ marginBottom: '4px' }}>
                        <img
                          src={layer.imageDataUrl}
                          alt={layer.imageName ?? ''}
                          style={{ width: '100%', maxHeight: '80px', objectFit: 'cover', borderRadius: '4px', display: 'block' }}
                        />
                      </div>
                    )}
                    <label htmlFor={`img-upload-${layer.id}`} className="btn-full" style={{ cursor: 'pointer', display: 'block', textAlign: 'center' }}>
                      {layer.imageName ?? t('uploadImage')}
                    </label>
                    <div className="sb-slider-row">
                      <span className="sb-slider-label"><span>{t('imageFit')}</span></span>
                      <select
                        value={layer.fit ?? 'contain'}
                        onChange={e => onLayerChange(layer.id, { fit: e.target.value as Layer['fit'] })}
                      >
                        <option value="contain">{t('fitContain')}</option>
                        <option value="cover">{t('fitCover')}</option>
                        <option value="fill">{t('fitFill')}</option>
                        <option value="none">{t('fitNone')}</option>
                      </select>
                    </div>
                    <div className="sb-row" style={{ alignItems: 'center' }}>
                      <span className="sb-slider-label" style={{ flex: 1 }}><span>{t('imagePulse')}</span></span>
                      <button
                        className={layer.pulse ? 'active' : ''}
                        onClick={() => onLayerChange(layer.id, { pulse: !layer.pulse })}
                      >
                        {layer.pulse ? 'ON' : 'OFF'}
                      </button>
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
                ) : (
                  <>
                    <select
                      value={layer.effect ?? 'spectrum'}
                      onChange={e => onLayerChange(layer.id, { effect: e.target.value })}
                    >
                      <option value="spectrum">{t('spectrumBars')}</option>
                      <option value="waveform">{t('waveform')}</option>
                      <option value="circular">{t('circularSpectrum')}</option>
                    </select>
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
                  </>
                )}
                <div className="sb-slider-row">
                  <span className="sb-slider-label">
                    <span>{t('opacity')}</span>
                    <span>{Math.round(layer.opacity * 100)}%</span>
                  </span>
                  <input
                    type="range" min="0" max="1" step="0.05"
                    value={layer.opacity}
                    onChange={e => onLayerChange(layer.id, { opacity: parseFloat(e.target.value) })}
                  />
                </div>
                <div className="sb-slider-row">
                  <span className="sb-slider-label"><span>{t('blendMode')}</span></span>
                  <select
                    value={layer.blendMode}
                    onChange={e => onLayerChange(layer.id, { blendMode: e.target.value })}
                  >
                    <option value="source-over">{t('blendNormal')}</option>
                    <option value="screen">{t('blendScreen')}</option>
                    <option value="lighter">{t('blendLighter')}</option>
                    <option value="multiply">{t('blendMultiply')}</option>
                  </select>
                </div>

                <div className="layer-transform">
                  <div className="layer-transform-header">
                    <span className="layer-transform-title">{t('layerTransform')}</span>
                    <button
                      className="sb-reset-btn"
                      onClick={() => onLayerChange(layer.id, { transform: { ...DEFAULT_TRANSFORM } })}
                    >
                      {t('resetTransform')}
                    </button>
                  </div>

                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('rotation')}</span>
                      <span>{(layer.transform ?? DEFAULT_TRANSFORM).rotation}°</span>
                    </span>
                    <input
                      type="range" min="-180" max="180" step="1"
                      value={(layer.transform ?? DEFAULT_TRANSFORM).rotation}
                      onChange={(e) => onLayerChange(layer.id, { transform: { rotation: parseInt(e.target.value) } })}
                    />
                  </div>

                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('scale')}</span>
                      <span>{(layer.transform ?? DEFAULT_TRANSFORM).scale.toFixed(2)}×</span>
                    </span>
                    <input
                      type="range" min="0.25" max="4" step="0.05"
                      value={(layer.transform ?? DEFAULT_TRANSFORM).scale}
                      onChange={(e) => onLayerChange(layer.id, { transform: { scale: parseFloat(e.target.value) } })}
                    />
                  </div>

                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('scaleX')}</span>
                      <span>{(layer.transform ?? DEFAULT_TRANSFORM).scaleX.toFixed(2)}x</span>
                    </span>
                    <input
                      type="range" min="0.25" max="4" step="0.05"
                      value={(layer.transform ?? DEFAULT_TRANSFORM).scaleX}
                      onChange={(e) => onLayerChange(layer.id, { transform: { scaleX: parseFloat(e.target.value) } })}
                    />
                  </div>

                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('scaleY')}</span>
                      <span>{(layer.transform ?? DEFAULT_TRANSFORM).scaleY.toFixed(2)}x</span>
                    </span>
                    <input
                      type="range" min="0.25" max="4" step="0.05"
                      value={(layer.transform ?? DEFAULT_TRANSFORM).scaleY}
                      onChange={(e) => onLayerChange(layer.id, { transform: { scaleY: parseFloat(e.target.value) } })}
                    />
                  </div>

                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('offsetX')}</span>
                      <span>{(layer.transform ?? DEFAULT_TRANSFORM).offsetX}</span>
                    </span>
                    <input
                      type="range" min="-100" max="100" step="1"
                      value={(layer.transform ?? DEFAULT_TRANSFORM).offsetX}
                      onChange={(e) => onLayerChange(layer.id, { transform: { offsetX: parseInt(e.target.value) } })}
                    />
                  </div>

                  <div className="sb-slider-row">
                    <span className="sb-slider-label">
                      <span>{t('offsetY')}</span>
                      <span>{(layer.transform ?? DEFAULT_TRANSFORM).offsetY}</span>
                    </span>
                    <input
                      type="range" min="-100" max="100" step="1"
                      value={(layer.transform ?? DEFAULT_TRANSFORM).offsetY}
                      onChange={(e) => onLayerChange(layer.id, { transform: { offsetY: parseInt(e.target.value) } })}
                    />
                  </div>

                  <div className="sb-row">
                    <button
                      className={`btn-full${(layer.transform ?? DEFAULT_TRANSFORM).mirrorX ? ' active' : ''}`}
                      onClick={() => onLayerChange(layer.id, { transform: { mirrorX: !(layer.transform ?? DEFAULT_TRANSFORM).mirrorX } })}
                    >
                      {t('mirrorH')}
                    </button>
                    <button
                      className={`btn-full${(layer.transform ?? DEFAULT_TRANSFORM).mirrorY ? ' active' : ''}`}
                      onClick={() => onLayerChange(layer.id, { transform: { mirrorY: !(layer.transform ?? DEFAULT_TRANSFORM).mirrorY } })}
                    >
                      {t('mirrorV')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ── Transform ── */}
      <div className="sb-section">
        <div className="sb-label sb-label--with-action">
          <span>{t('sectionTransform')}</span>
          <button
            className="sb-reset-btn"
            onClick={() => onTransformChange({ ...DEFAULT_TRANSFORM })}
          >
            {t('resetTransform')}
          </button>
        </div>

        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('rotation')}</span>
            <span>{transform.rotation}°</span>
          </span>
          <input
            type="range" min="-180" max="180" step="1"
            value={transform.rotation}
            onChange={(e) => onTransformChange({ rotation: parseInt(e.target.value) })}
          />
        </div>

        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('scale')}</span>
            <span>{transform.scale.toFixed(2)}×</span>
          </span>
          <input
            type="range" min="0.25" max="4" step="0.05"
            value={transform.scale}
            onChange={(e) => onTransformChange({ scale: parseFloat(e.target.value) })}
          />
        </div>

        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('scaleX')}</span>
            <span>{transform.scaleX.toFixed(2)}x</span>
          </span>
          <input
            type="range" min="0.25" max="4" step="0.05"
            value={transform.scaleX}
            onChange={(e) => onTransformChange({ scaleX: parseFloat(e.target.value) })}
          />
        </div>

        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('scaleY')}</span>
            <span>{transform.scaleY.toFixed(2)}x</span>
          </span>
          <input
            type="range" min="0.25" max="4" step="0.05"
            value={transform.scaleY}
            onChange={(e) => onTransformChange({ scaleY: parseFloat(e.target.value) })}
          />
        </div>

        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('offsetX')}</span>
            <span>{transform.offsetX}</span>
          </span>
          <input
            type="range" min="-100" max="100" step="1"
            value={transform.offsetX}
            onChange={(e) => onTransformChange({ offsetX: parseInt(e.target.value) })}
          />
        </div>

        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('offsetY')}</span>
            <span>{transform.offsetY}</span>
          </span>
          <input
            type="range" min="-100" max="100" step="1"
            value={transform.offsetY}
            onChange={(e) => onTransformChange({ offsetY: parseInt(e.target.value) })}
          />
        </div>

        <div className="sb-row">
          <button
            className={`btn-full${transform.mirrorX ? ' active' : ''}`}
            onClick={() => onTransformChange({ mirrorX: !transform.mirrorX })}
          >
            {t('mirrorH')}
          </button>
          <button
            className={`btn-full${transform.mirrorY ? ' active' : ''}`}
            onClick={() => onTransformChange({ mirrorY: !transform.mirrorY })}
          >
            {t('mirrorV')}
          </button>
        </div>
      </div>

      {/* Background */}
      <div className="sb-section">
        <div className="sb-label">{t('background')}</div>
        <div className="sb-row" style={{ gap: '8px' }}>
          <input
            type="color"
            value={backgroundColor}
            onChange={(e) => onBackgroundColorChange(e.target.value)}
            title={backgroundColor}
          />
          <span className="sb-slider-label" style={{ minWidth: '70px' }}>
            {backgroundColor.toUpperCase()}
          </span>
        </div>
      </div>

      {/* ── Aspect ratio (both modes) ── */}
      <div className="sb-section">
        <div className="sb-slider-row">
          <span className="sb-slider-label"><span>{t('aspectRatio')}</span></span>
          <div className="sb-row" style={{ flexWrap: 'wrap' }}>
            {ASPECT_RATIOS.map((ar) => (
              <button
                key={ar}
                className={aspectRatio === ar ? 'active' : ''}
                style={{ flex: '1', padding: '0 6px', fontSize: '11px' }}
                onClick={() => onAspectRatioChange(ar)}
              >
                {ar}
              </button>
            ))}
          </div>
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
        </div>
      </div>

      {/* ── Output (live mode only) ── */}
      {mode === 'live' && (
        <div className="sb-section">
          <div className="sb-label">{t('sectionOutput')}</div>
          <div className="sb-slider-row">
            <span className="sb-slider-label"><span>{t('exportResolution')}</span></span>
            <select
              value={exportResolution}
              disabled={isRecording}
              onChange={(e) => onExportResolutionChange(e.target.value as ExportResolution)}
            >
              {EXPORT_RESOLUTIONS.map((r) => (
                <option key={r} value={r}>
                  {r === 'screen' ? 'Screen' : r.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="sb-slider-row">
            <span className="sb-slider-label"><span>{t('recordFps')}</span></span>
            <div className="sb-row">
              {RECORD_FPS_OPTIONS.map((f) => (
                <button
                  key={f}
                  className={`btn-full${recordFps === f ? ' active' : ''}`}
                  disabled={isRecording}
                  onClick={() => onRecordFpsChange(f)}
                >
                  {f}fps
                </button>
              ))}
            </div>
          </div>
          <div className="sb-slider-row">
            <span className="sb-slider-label"><span>{t('recordQuality')}</span></span>
            <select
              value={recordQuality}
              disabled={isRecording}
              onChange={(e) => onRecordQualityChange(e.target.value as RecordQuality)}
            >
              <option value="auto">{t('qualityAuto')}</option>
              <option value="high">{t('qualityHigh')}</option>
              <option value="ultra">{t('qualityUltra')}</option>
            </select>
          </div>
          <div className="sb-row">
            <button
              className={`btn-full${isRecording ? ' recording' : ''}`}
              onClick={onRecordToggle}
            >
              {isRecording ? t('stopRec') : t('record')}
            </button>
          </div>
        </div>
      )}

      {/* ── Project mode panels ── */}
      {mode === 'project' && (
        <>
          <div className="sb-section">
            <ExportPanel
              disabled={!isFileLoaded}
              currentSettings={renderSettings}
              resolution={projectResolution}
              fps={recordFps}
              quality={recordQuality}
              onResolutionChange={(value) => onExportResolutionChange(value)}
              onFpsChange={(value) => onRecordFpsChange(value)}
              onQualityChange={(value) => onRecordQualityChange(value)}
              renderState={renderState}
              onExport={onExport}
              onReset={onRenderReset}
            />
          </div>
        </>
      )}

      {/* ── Hotkeys ── */}
      <div id="sb-hotkeys">{t('hotkeys')}</div>

    </div>
  );
}

import { useRef, useState, useEffect } from 'react';
import {
  FolderOpen, Mic, Monitor,
  RotateCcw,
  FlipHorizontal, FlipVertical, Circle, Square,
} from 'lucide-react';
import type { AudioSourceType } from '../audio/types.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import { ASPECT_RATIOS, parseRatio, type AspectRatio } from './CanvasArea.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import type { ExportResolution, RecordFps, ServerExportFps, RecordQuality, RenderJobState, LocalRenderState } from '../App.js';
import ExportPanel from './ExportPanel.js';
import VideoSettingsControls from './VideoSettingsControls.js';
import SidebarSection from './SidebarSection.js';
import type { RenderSettings } from '../api/client.js';
import type { EffectName } from '@shared/effects/registry.js';

const EXPORT_RESOLUTIONS: ExportResolution[] = ['screen', '720p', '1080p', '1440p', '4k'];
const RECORD_FPS_OPTIONS: RecordFps[] = [30, 60];
const SLIDER_RESET_ICON_SIZE = 10;

export type Bias = { bassBoost: number; trebleBoost: number; speed: number };
export type EffectLayerPreviewData = Record<EffectName, { label: { en: string; ru: string }; icon: string; audioBias: Bias }>;


function SliderResetButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button className="slider-reset" title={title} onClick={onClick}>
      <RotateCcw size={SLIDER_RESET_ICON_SIZE} />
    </button>
  );
}

export function SliderValueWithReset({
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

export function SliderRow({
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

export function SliderRange({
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

export function SliderSelect({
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

interface Props {
  // State
  sourceType: AudioSourceType;
  isMicActive: boolean;
  isRecording: boolean;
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

export default function Sidebar({
  sourceType, isMicActive, isRecording,
  sensitivity, smoothing, backgroundColor, aspectRatio, transform,
  exportResolution, onExportResolutionChange,
  recordFps, onRecordFpsChange, serverExportFps, onServerExportFpsChange, recordQuality, onRecordQualityChange,
  onFileLoad, onMicToggle, onDisplayToggle, onSensitivityChange, onSmoothingChange,
  onBackgroundColorChange, onAspectRatioChange, onTransformChange,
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
  const { t } = useT();
  const { showToast } = useToast();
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


    </div>
  );
}



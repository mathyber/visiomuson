import { useId, useRef, useState, useEffect, useLayoutEffect } from 'react';
import {
  FolderOpen, Mic, Monitor,
  RotateCcw, Circle, Square,
} from 'lucide-react';
import type { AudioSourceType } from '../audio/types.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import Loader from './Loader.js';
import { ASPECT_RATIOS, parseRatio, type AspectRatio } from './CanvasArea.js';
import type { ExportResolution, RecordFps, ServerExportFps, RecordQuality } from '../render/exportOptions.js';
import ExportPanel from './ExportPanel.js';
import VideoSettingsControls from './VideoSettingsControls.js';
import LabeledToggle from './LabeledToggle.js';
import SidebarSection from './SidebarSection.js';
import type { Layer, RenderSettings, UserAudioListItem } from '../api/client.js';
import ProjectLayerColorsSection from './ProjectLayerColorsSection.js';
import type { EffectName } from '@shared/effects/registry.js';
import { TransformSidebarSection } from './Transform.js';
import { AudioSidebarSection } from './AudioSettings.js';
import { EffectTransform } from '../visualizer/transform.js';
import type { RenderPreflightCapabilities } from '@shared/renderPreflight.js';

const EXPORT_RESOLUTIONS: ExportResolution[] = ['screen', '720p', '1080p', '1440p', '4k'];
const RECORD_FPS_OPTIONS: RecordFps[] = [30, 60];
const SLIDER_RESET_ICON_SIZE = 10;

export type Bias = { bassBoost: number; trebleBoost: number; speed: number };
export type EffectLayerPreviewData = Record<EffectName, { label: { en: string; ru: string }; icon: string; audioBias: Bias; adminOnly?: true }>;


function SliderResetButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      className="slider-reset"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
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
  const [isEditing, setIsEditing] = useState(false);
  const [draftValue, setDraftValue] = useState(String(value));
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!isEditing) setDraftValue(String(value));
  }, [isEditing, value]);

  useLayoutEffect(() => {
    if (!isEditing) return;

    const updatePopupPosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popupWidth = 70;
      const viewportPadding = 8;
      const targetTop = rect.top + (rect.height - 25) / 2;
      const targetLeft = rect.right - popupWidth;
      setPopupPos({
        top: Math.max(viewportPadding, targetTop),
        left: Math.max(
          viewportPadding,
          Math.min(window.innerWidth - popupWidth - viewportPadding, targetLeft),
        ),
      });
    };

    updatePopupPosition();
    window.addEventListener('resize', updatePopupPosition);
    window.addEventListener('scroll', updatePopupPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopupPosition);
      window.removeEventListener('scroll', updatePopupPosition, true);
    };
  }, [isEditing]);

  const getStepPrecision = (stepValue: number) => {
    const stepText = String(stepValue);
    if (stepText.includes('e-')) {
      const [, exponent = '0'] = stepText.split('e-');
      return Number.parseInt(exponent, 10) || 0;
    }
    const [, decimals = ''] = stepText.split('.');
    return decimals.length;
  };

  const normalizeValue = (nextValue: number) => {
    const clamped = Math.max(min, Math.min(max, nextValue));
    if (step <= 0) return clamped;
    const snapped = min + Math.round((clamped - min) / step) * step;
    const precision = getStepPrecision(step);
    return Number(snapped.toFixed(precision));
  };

  const commitDraft = () => {
    const parsed = Number.parseFloat(draftValue);
    if (Number.isFinite(parsed)) onChange(normalizeValue(parsed));
    setIsEditing(false);
  };

  const cancelDraft = () => {
    setDraftValue(String(value));
    setIsEditing(false);
  };

  const valueNode = (
    <span
      ref={triggerRef}
      className="slider-value-click-target"
      role="button"
      tabIndex={0}
      onClick={() => setIsEditing(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setIsEditing(true);
        }
      }}
    >
      {valueDisplay ?? value}
    </span>
  );

  return (
    <>
      <SliderRow label={label} value={valueNode}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
      </SliderRow>
      {isEditing && popupPos && (
        <div
          className="slider-value-popup"
          style={{ top: popupPos.top, left: popupPos.left }}
        >
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={draftValue}
            autoFocus
            className="sb-param-number-input"
            onChange={(e) => setDraftValue(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDraft();
              if (e.key === 'Escape') cancelDraft();
            }}
          />
        </div>
      )}
    </>
  );
}

export function SliderSelect({
  label,
  value,
  onChange,
  disabled,
  options,
  children,
}: {
  label: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  options?: { value: string; label: React.ReactNode }[];
  children?: React.ReactNode;
}) {
  return (
    <div className="sb-ctrl-row sb-layer-inline-select-row">
      <span className="sb-ctrl-label">{label}</span>
      <select
        className="sb-inline-select"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options
          ? options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)
          : children}
      </select>
    </div>
  );
}

interface Props {
  // State
  sourceType: AudioSourceType;
  isMicActive: boolean;
  isRecording: boolean;
  sensitivity: number;
  smoothing: number;
  beatMinLevel: number;
  backgroundColor: string;
  aspectRatio: AspectRatio;
  transform: EffectTransform;
  // Handlers
  onFileLoad: (file: File) => void;
  onMicToggle: () => void;
  onDisplayToggle: () => void;
  onSensitivityChange: (v: number) => void;
  onSmoothingChange: (v: number) => void;
  onBeatMinLevelChange: (v: number) => void;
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
  duration: number;
  renderPreflightCapabilities?: RenderPreflightCapabilities | null;
  onExport: (settings: RenderSettings) => void;
  onLocalExport: (
    fps: number,
    removeWatermark: boolean,
    range?: { renderStartSec?: number | null; renderEndSec?: number | null },
  ) => void;
  timelineMode: boolean;
  onTimelineModeChange: (v: boolean) => void;
  /** Logged-in editor: list of account / legacy project audio to attach to the current project */
  accountAudioItems?: UserAudioListItem[];
  accountAudioListLoading?: boolean;
  /** Fetches `accountAudioItems` once per session (lazy, e.g. on hover over File). */
  onRequestAccountAudioList?: () => void;
  selectedAccountAudioKey?: string | null;
  onSelectAccountAudio?: (item: UserAudioListItem) => void;
  accountAudioPickerEnabled?: boolean;
  /** Project / library audio is decoding — block recent-audio row clicks (same UX as main play). */
  accountAudioDecodeLoading?: boolean;
  /** Clear project / editor audio (popover footer; only wired when account library hover is enabled). */
  onRemoveProjectAudio?: () => void | Promise<void>;
  /** Whether the footer action is shown (parent derives from project + pending + local file). */
  showRemoveProjectAudio?: boolean;
  layers: Layer[];
  onProjectLayerColorChange: (index: number, newHex: string) => void;
  onProjectLayerColorRemove: (index: number) => void;
  onProjectLayerColorAdd: () => void;
  onProjectPalettePresetSelect: (presetName: string) => void;
}

function Sidebar({
  sourceType, isMicActive, isRecording,
  sensitivity, smoothing, beatMinLevel, backgroundColor, aspectRatio, transform,
  exportResolution, onExportResolutionChange,
  recordFps, onRecordFpsChange, serverExportFps, onServerExportFpsChange, recordQuality, onRecordQualityChange,
  onFileLoad, onMicToggle, onDisplayToggle, onSensitivityChange, onSmoothingChange, onBeatMinLevelChange,
  onBackgroundColorChange, onAspectRatioChange, onTransformChange,
  onRecordToggle,
  renderSettings,
  duration,
  renderPreflightCapabilities,
  onExport,
  onLocalExport,
  timelineMode,
  onTimelineModeChange,
  accountAudioItems = [],
  accountAudioListLoading = false,
  onRequestAccountAudioList,
  selectedAccountAudioKey = null,
  onSelectAccountAudio,
  accountAudioPickerEnabled = false,
  accountAudioDecodeLoading = false,
  onRemoveProjectAudio,
  showRemoveProjectAudio = false,
  layers,
  onProjectLayerColorChange,
  onProjectLayerColorRemove,
  onProjectLayerColorAdd,
  onProjectPalettePresetSelect,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recentAudioTitleId = useId();
  const enterPopoverTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leavePopoverTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fileLibraryPopoverOpen, setFileLibraryPopoverOpen] = useState(false);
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

  const clearFileLibraryPopoverTimers = () => {
    if (enterPopoverTRef.current) {
      clearTimeout(enterPopoverTRef.current);
      enterPopoverTRef.current = null;
    }
    if (leavePopoverTRef.current) {
      clearTimeout(leavePopoverTRef.current);
      leavePopoverTRef.current = null;
    }
  };

  useEffect(() => () => clearFileLibraryPopoverTimers(), []);

  const fileLibraryHoverEnabled =
    Boolean(accountAudioPickerEnabled && onSelectAccountAudio && onRequestAccountAudioList);

  const onFileLibraryAreaEnter = () => {
    clearFileLibraryPopoverTimers();
    if (!fileLibraryHoverEnabled) return;
    onRequestAccountAudioList!();
    enterPopoverTRef.current = setTimeout(() => setFileLibraryPopoverOpen(true), 48);
  };

  const onFileLibraryAreaLeave = () => {
    if (enterPopoverTRef.current) {
      clearTimeout(enterPopoverTRef.current);
      enterPopoverTRef.current = null;
    }
    leavePopoverTRef.current = setTimeout(() => setFileLibraryPopoverOpen(false), 180);
  };

  return (
    <div id="sidebar">
      {/* ── Source ── */}
      <SidebarSection title={t('sectionSource')}>
        <div className="sb-row">
          <div
            className={`sb-file-source-hover${fileLibraryPopoverOpen ? ' sb-file-source-hover--open' : ''}`}
            onMouseEnter={onFileLibraryAreaEnter}
            onMouseLeave={onFileLibraryAreaLeave}
          >
            <button
              type="button"
              className="sb-source-btn"
              aria-label={t('loadFile')}
              title={fileLibraryHoverEnabled ? undefined : t('loadFile')}
              onClick={() => fileInputRef.current?.click()}
            >
              <FolderOpen size={14} />{t('loadFile')}
            </button>
            {fileLibraryHoverEnabled && (
              <div
                className={`topbar-dropdown scroll-pane sb-account-audio-popover${fileLibraryPopoverOpen ? ' is-open' : ''}`}
                role="region"
                aria-labelledby={recentAudioTitleId}
              >
                <div id={recentAudioTitleId} className="sb-file-audio-dropdown-title">
                  {t('sidebarRecentAudio')}
                </div>
                {accountAudioListLoading && (
                  <div className="topbar-dropdown-empty">
                    <Loader compact label={t('loading')} />
                  </div>
                )}
                {!accountAudioListLoading && accountAudioItems.length === 0 && (
                  <div className="topbar-dropdown-empty">{t('sidebarRecentAudioEmpty')}</div>
                )}
                {!accountAudioListLoading &&
                  accountAudioItems.map((item) => {
                    const rowKey = `asset:${item.id}`;
                    return (
                      <div
                        key={rowKey}
                        className={`topbar-dropdown-item${selectedAccountAudioKey === rowKey ? ' active' : ''}`}
                      >
                        <button
                          type="button"
                          className="topbar-dropdown-item-load"
                          title={item.fileName}
                          disabled={accountAudioDecodeLoading}
                          onClick={() => {
                            onSelectAccountAudio!(item);
                            setFileLibraryPopoverOpen(false);
                          }}
                        >
                          <span className="topbar-dropdown-item-name">{item.fileName}</span>
                          <span className="topbar-dropdown-item-date">
                            {new Date(item.createdAt).toLocaleDateString()}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                {onRemoveProjectAudio && showRemoveProjectAudio && (
                  <div className="sb-file-audio-popover-footer">
                    <button
                      type="button"
                      className="sb-remove-project-audio-btn"
                      disabled={accountAudioDecodeLoading}
                      onClick={() => {
                        setFileLibraryPopoverOpen(false);
                        void onRemoveProjectAudio();
                      }}
                    >
                      {t('sidebarRemoveProjectAudio')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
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
      <AudioSidebarSection
        sensitivity={sensitivity}
        smoothing={smoothing}
        beatMinLevel={beatMinLevel}
        onSensitivityChange={onSensitivityChange}
        onSmoothingChange={onSmoothingChange}
        onBeatMinLevelChange={onBeatMinLevelChange}
      />

      {/* ── Project settings ── */}
      <SidebarSection title={t('sectionProject')}>
        <LabeledToggle
          label={t('timelineMode')}
          checked={timelineMode}
          onChange={onTimelineModeChange}
          disabled={sourceType !== 'file'}
          hint={sourceType !== 'file' ? t('timelineModeHint') : undefined}
        />
        
        <ProjectLayerColorsSection
          layers={layers}
          onProjectLayerColorChange={onProjectLayerColorChange}
          onProjectLayerColorRemove={onProjectLayerColorRemove}
          onProjectLayerColorAdd={onProjectLayerColorAdd}
          onProjectPalettePresetSelect={onProjectPalettePresetSelect}
        />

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
      <TransformSidebarSection
        onChange={onTransformChange}
        transform={transform}
        label='sectionTransform'
      />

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
          durationSec={duration}
          renderPreflightCapabilities={renderPreflightCapabilities}
          resolution={projectResolution}
          fps={serverExportFps}
          quality={recordQuality}
          onResolutionChange={(value) => onExportResolutionChange(value)}
          onFpsChange={onServerExportFpsChange}
          onQualityChange={(value) => onRecordQualityChange(value)}
          onExport={onExport}
          onLocalExport={onLocalExport}
          disabled={!isFileLoaded}
        />
      </SidebarSection>


    </div>
  );
}

export default Sidebar;



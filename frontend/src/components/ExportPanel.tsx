import { useEffect, useState } from 'react';
import { useT } from '../i18n/index.js';
import RenderModePanel from './RenderModePanel.js';
import { useRenderStatus } from './RenderStatusContext.js';
import type { AudioSourceType } from '../audio/types.js';
import { QUALITY_BITRATES } from '../render/exportOptions.js';
import type { RecordFps } from '../render/exportOptions.js';
import { normalizeRenderRange } from '@shared/renderRange.js';
import {
  estimateOutputSizeBytes,
  probeExportFormat,
} from '../offline/OfflineRenderer.js';

/** Approximate byte threshold above which we surface the "big file" hint. */
const LOCAL_EXPORT_LARGE_FILE_BYTES = 1.5 * 1024 * 1024 * 1024; // 1.5 GB

function formatExportSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

const RESOLUTIONS = ['720p', '1080p', '1440p', '4k'] as const;
type ExportResolution = typeof RESOLUTIONS[number];
const RESOLUTION_DIMENSIONS: Record<ExportResolution, { width: number; height: number }> = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '1440p': { width: 2560, height: 1440 },
  '4k': { width: 3840, height: 2160 },
};

const LOCAL_FPS_OPTIONS = [30, 60, 120] as const;
type LocalFps = typeof LOCAL_FPS_OPTIONS[number];

type ExportQuality = 'auto' | 'high' | 'ultra';

interface Props {
  durationSec: number;
  resolution: ExportResolution;
  quality: ExportQuality;
  onResolutionChange: (value: ExportResolution) => void;
  onQualityChange: (value: ExportQuality) => void;
  onLocalExport: (
    fps: number,
    removeWatermark: boolean,
    range?: { renderStartSec?: number | null; renderEndSec?: number | null },
    exportAsGif?: boolean,
    accuratePreroll?: boolean,
  ) => void;
  sourceType: AudioSourceType;
  isRecording: boolean;
  onRecordToggle: (fps: RecordFps, removeWatermark: boolean) => void;
  disabled?: boolean;
}

function parseOptionalSeconds(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!trimmed.includes(':')) {
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0) return 'invalid';
    return value;
  }

  const parts = trimmed.split(':').map((part) => part.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => part === '')) return 'invalid';
  if (parts.slice(0, -1).some((part) => !/^\d+$/.test(part))) return 'invalid';
  if (!/^\d+(?:\.\d+)?$/.test(parts[parts.length - 1] ?? '')) return 'invalid';

  const last = Number(parts[parts.length - 1]);
  if (!Number.isFinite(last) || last < 0 || last >= 60) return 'invalid';

  let total = last;
  if (parts.length >= 2) total += Number(parts[parts.length - 2]) * 60;
  if (parts.length === 3) total += Number(parts[0]) * 3600;
  return total;
}

function formatSecondsForInput(value: number | null | 'invalid'): string {
  if (value === null || value === 'invalid' || !Number.isFinite(value)) return '';
  const safe = Math.max(0, value);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const secondsString = Number.isInteger(seconds)
    ? String(seconds).padStart(2, '0')
    : seconds.toFixed(1).padStart(4, '0').replace(/\.0$/, '');

  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${secondsString}`;
  return `${minutes}:${secondsString}`;
}

function sanitizeRangeInputOnBlur({
  rawValue,
  otherRawValue,
  durationSec,
  field,
}: {
  rawValue: string;
  otherRawValue: string;
  durationSec: number;
  field: 'start' | 'end';
}): string {
  const parsedValue = parseOptionalSeconds(rawValue);
  if (parsedValue === null || parsedValue === 'invalid') return '';
  if (durationSec > 0 && parsedValue > durationSec) return '';

  const parsedOtherValue = parseOptionalSeconds(otherRawValue);
  if (parsedOtherValue !== null && parsedOtherValue !== 'invalid') {
    if (field === 'start' && parsedValue >= parsedOtherValue) return '';
    if (field === 'end' && parsedValue <= parsedOtherValue) return '';
  }

  return formatSecondsForInput(parsedValue);
}

function getBitrateHint(resolution: ExportResolution, quality: Exclude<ExportQuality, 'auto'>): string {
  return `~${QUALITY_BITRATES[resolution][quality] / 1_000_000} Mbps`;
}

export default function ExportPanel({
  durationSec,
  resolution,
  quality,
  onResolutionChange,
  onQualityChange,
  onLocalExport,
  sourceType,
  isRecording,
  onRecordToggle,
  disabled,
}: Props) {
  const { t } = useT();
  const { localRenderState } = useRenderStatus();
  const webCodecsSupported = typeof VideoEncoder !== 'undefined';
  const [localFps, setLocalFps] = useState<LocalFps>(60);
  const [removeWatermark, setRemoveWatermark] = useState(false);
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [exportAsGif, setExportAsGif] = useState(false);
  const [accuratePreroll, setAccuratePreroll] = useState(false);
  const isLiveSource = sourceType === 'microphone' || sourceType === 'display';
  const localExportDisabled = Boolean(disabled) || localRenderState.phase === 'rendering';
  const localQualityForBitrate: Exclude<ExportQuality, 'auto'> = quality === 'auto' ? 'high' : quality;
  const localVideoBitrate = QUALITY_BITRATES[resolution][localQualityForBitrate];
  const [localOutputFormat, setLocalOutputFormat] = useState<'mp4' | 'webm' | null>(null);

  useEffect(() => {
    if (!webCodecsSupported) {
      setLocalOutputFormat(null);
      return;
    }
    let cancelled = false;
    const dims = RESOLUTION_DIMENSIONS[resolution];
    void probeExportFormat(dims.width, dims.height, localFps, localVideoBitrate, 2)
      .then((fmt) => { if (!cancelled) setLocalOutputFormat(fmt); })
      .catch(() => { if (!cancelled) setLocalOutputFormat(null); });
    return () => { cancelled = true; };
  }, [webCodecsSupported, resolution, localFps, localVideoBitrate]);

  const parsedRangeFrom = parseOptionalSeconds(rangeFrom);
  const parsedRangeTo = parseOptionalSeconds(rangeTo);
  const hasRangeParseError = parsedRangeFrom === 'invalid' || parsedRangeTo === 'invalid';
  const requestedRenderStartSec = parsedRangeFrom === 'invalid' ? null : parsedRangeFrom;
  const requestedRenderEndSec = parsedRangeTo === 'invalid' ? null : parsedRangeTo;
  const normalizedLocalRange = !hasRangeParseError && durationSec > 0
    ? normalizeRenderRange({
        requestedStartSec: requestedRenderStartSec,
        requestedEndSec: requestedRenderEndSec,
        durationSec,
        fps: localFps,
      })
    : null;
  const hasNonZeroLocalStart = (normalizedLocalRange?.startSec ?? 0) > 0;
  const effectiveLocalDurationSec = normalizedLocalRange?.durationSec ?? durationSec;
  const localEstimatedBytes = effectiveLocalDurationSec > 0
    ? estimateOutputSizeBytes(localVideoBitrate, effectiveLocalDurationSec)
    : 0;
  const localShowLargeFileHint = !isLiveSource && !exportAsGif && localEstimatedBytes >= LOCAL_EXPORT_LARGE_FILE_BYTES;
  const localRangeErrorText = hasRangeParseError
    ? t('exportRangeInvalid')
    : (durationSec > 0 && !normalizedLocalRange ? t('exportRangeTooShort') : '');
  const localPhase = localRenderState.phase === 'rendering'
    || localRenderState.phase === 'done'
    || localRenderState.phase === 'error'
    ? localRenderState.phase
    : 'idle';
  const localExportActionDisabled = isLiveSource
    ? localRenderState.phase === 'rendering'
    : localExportDisabled || Boolean(localRangeErrorText);
  const localBitrateHint = (() => {
    if (exportAsGif) return 'GIF';
    const bitratePart = quality !== 'auto'
      ? getBitrateHint(resolution, quality as Exclude<ExportQuality, 'auto'>)
      : null;
    const formatPart = localOutputFormat ? localOutputFormat.toUpperCase() : null;
    if (formatPart && bitratePart) return `${formatPart} ${bitratePart}`;
    return formatPart ?? bitratePart;
  })();

  const handleRangeFromBlur = () => {
    setRangeFrom(sanitizeRangeInputOnBlur({
      rawValue: rangeFrom,
      otherRawValue: rangeTo,
      durationSec,
      field: 'start',
    }));
  };
  const handleRangeToBlur = () => {
    setRangeTo(sanitizeRangeInputOnBlur({
      rawValue: rangeTo,
      otherRawValue: rangeFrom,
      durationSec,
      field: 'end',
    }));
  };

  return (
    <div className="export-panel">
      <p className="export-hint" style={{ margin: '4px 0 8px' }}>
        {t('exportModeLocalDesc')}
      </p>
      {webCodecsSupported && localShowLargeFileHint && (
        <p className="export-hint export-hint--warning">
          {t('localExportLargeFileHint').replace('{size}', formatExportSize(localEstimatedBytes))}
        </p>
      )}
      {webCodecsSupported && !exportAsGif && localOutputFormat === 'webm' && (
        <p className="export-hint export-hint--danger">
          {t('localExportChromiumRecommended')}
        </p>
      )}
      {!webCodecsSupported ? (
        <div className="export-progress">
          <div className="export-status export-status--error">{t('localExportUnsupported')}</div>
        </div>
      ) : (
        <RenderModePanel
          resolution={resolution}
          resolutionOptions={RESOLUTIONS}
          onResolutionChange={onResolutionChange}
          fps={localFps}
          fpsOptions={LOCAL_FPS_OPTIONS}
          onFpsChange={setLocalFps}
          quality={quality}
          onQualityChange={onQualityChange}
          hideQuality={exportAsGif}
          bitrateHint={localBitrateHint}
          disabled={localExportActionDisabled}
          controlsDisabled={isRecording}
          exportLabel={isLiveSource ? (isRecording ? t('stopRec') : t('record')) : t('localExportBtn')}
          rangeFromValue={rangeFrom}
          rangeToValue={rangeTo}
          onRangeFromChange={setRangeFrom}
          onRangeToChange={setRangeTo}
          onRangeFromBlur={handleRangeFromBlur}
          onRangeToBlur={handleRangeToBlur}
          rangeErrorText={localRangeErrorText || undefined}
          rangeHintText={t('exportRangeHint')}
          rangeToPlaceholder={durationSec > 0 ? formatSecondsForInput(durationSec) : undefined}
          showRange={!isLiveSource}
          onExport={() => {
            if (isLiveSource) {
              onRecordToggle(localFps as RecordFps, removeWatermark);
              return;
            }
            onLocalExport(localFps, removeWatermark, {
              renderStartSec: normalizedLocalRange?.startSec ?? null,
              renderEndSec: normalizedLocalRange?.endSec ?? null,
            }, exportAsGif, accuratePreroll);
          }}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          showGifToggle={!isLiveSource}
          exportAsGif={exportAsGif}
          onExportAsGifChange={setExportAsGif}
          gifHintText={t('exportAsGifHint')}
          showAccuratePrerollToggle={!isLiveSource && hasNonZeroLocalStart}
          accuratePreroll={accuratePreroll}
          onAccuratePrerollChange={setAccuratePreroll}
          accuratePrerollHintText={t('accuratePrerollHint')}
          phase={localPhase}
        />
      )}
    </div>
  );
}

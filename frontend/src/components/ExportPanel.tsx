import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n/index.js';
import RenderModePanel from './RenderModePanel.js';
import LabeledToggle from './LabeledToggle.js';
import type { RenderSettings } from '../api/client.js';
import { useRenderStatus } from './RenderStatusContext.js';
import { QUALITY_BITRATES } from '../render/exportOptions.js';
import {
  evaluateServerRenderPreflight,
  RENDER_PREFLIGHT_CAPABILITIES,
  type RenderPreflightCapabilities,
} from '@shared/renderPreflight.js';
import { normalizeRenderRange } from '@shared/renderRange.js';
import {
  estimateOutputSizeBytes,
  isShowSaveFilePickerSupported,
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

const SERVER_FPS_OPTIONS = [30, 60, 120] as const;
type ServerFps = typeof SERVER_FPS_OPTIONS[number];

const LOCAL_FPS_OPTIONS = [30, 60, 120] as const;
type LocalFps = typeof LOCAL_FPS_OPTIONS[number];

type ExportQuality = 'auto' | 'high' | 'ultra';

interface Props {
  currentSettings: RenderSettings;
  durationSec: number;
  renderPreflightCapabilities?: RenderPreflightCapabilities | null;
  canUseServerRender?: boolean;
  resolution: ExportResolution;
  fps: ServerFps;
  quality: ExportQuality;
  onResolutionChange: (value: ExportResolution) => void;
  onFpsChange: (value: ServerFps) => void;
  onQualityChange: (value: ExportQuality) => void;
  onExport: (settings: RenderSettings) => void;
  onLocalExport: (
    fps: number,
    removeWatermark: boolean,
    range?: { renderStartSec?: number | null; renderEndSec?: number | null },
  ) => void;
  userRole?: 'user' | 'admin';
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

function getSafeServerBitrate(
  resolution: ExportResolution,
  quality: ExportQuality,
  maxVideoBitrate: number,
): number {
  const safeCap = Math.max(1, Math.round(maxVideoBitrate));
  const highBitrate = QUALITY_BITRATES[resolution].high;
  if (quality === 'ultra') return Math.min(QUALITY_BITRATES[resolution].ultra, safeCap);
  if (quality === 'high') return Math.min(highBitrate, safeCap);
  return Math.min(highBitrate, safeCap);
}

export default function ExportPanel({
  currentSettings,
  durationSec,
  renderPreflightCapabilities,
  canUseServerRender = true,
  resolution,
  fps,
  quality,
  onResolutionChange,
  onFpsChange,
  onQualityChange,
  onExport,
  onLocalExport,
  userRole = 'user',
  disabled,
}: Props) {
  const { t } = useT();
  const { renderState, localRenderState } = useRenderStatus();
  const webCodecsSupported = typeof VideoEncoder !== 'undefined';
  // Optimistic default: assume local works for anyone with WebCodecs. If the
  // first format probe later returns 'webm' (Firefox / Safari / very weak HW),
  // we auto-flip to 'server' — but only if the user hasn't picked manually.
  const [mode, setMode] = useState<'local' | 'server'>(webCodecsSupported ? 'local' : 'server');
  const userPickedModeRef = useRef(false);
  const handleModeChange = (next: 'local' | 'server') => {
    userPickedModeRef.current = true;
    setMode(next);
  };
  const [localFps, setLocalFps] = useState<LocalFps>(60);
  const [removeWatermark, setRemoveWatermark] = useState(false);
  const [browserRender, setBrowserRender] = useState(false);
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const hasActiveServerRender = renderState.phase === 'queued' || renderState.phase === 'rendering';
  const hasActiveLocalRender = localRenderState.phase === 'rendering';
  const serverExportDisabled = Boolean(disabled) || hasActiveServerRender;
  const localExportDisabled = Boolean(disabled) || hasActiveLocalRender;
  useEffect(() => {
    if (!canUseServerRender && mode === 'server') {
      setMode('local');
    }
  }, [canUseServerRender, mode]);
  const effectiveCapabilities = renderPreflightCapabilities ?? RENDER_PREFLIGHT_CAPABILITIES.baseline;
  const serverResolutionOptions = useMemo(() => {
    const filtered = RESOLUTIONS.filter((res) => {
      const dims = RESOLUTION_DIMENSIONS[res];
      return dims.width <= effectiveCapabilities.maxWidth && dims.height <= effectiveCapabilities.maxHeight;
    });
    return (filtered.length > 0 ? filtered : ['720p']) as ExportResolution[];
  }, [effectiveCapabilities.maxHeight, effectiveCapabilities.maxWidth]);
  const serverFpsOptions = useMemo(() => {
    const fpsCap = Math.max(1, Math.round(effectiveCapabilities.maxFps));
    const filtered = SERVER_FPS_OPTIONS.filter((value) => {
      return value <= fpsCap;
    });
    return (filtered.length > 0 ? filtered : [30]) as ServerFps[];
  }, [effectiveCapabilities.maxFps]);
  const serverQualityOptions = useMemo(() => {
    const options: Array<{ value: ExportQuality; label: string }> = [
      { value: 'auto', label: t('qualityAuto') },
    ];
    if (QUALITY_BITRATES[resolution].high <= effectiveCapabilities.maxVideoBitrate) {
      options.push({ value: 'high', label: t('qualityHigh') });
    }
    if (
      effectiveCapabilities.allowUltraQuality &&
      QUALITY_BITRATES[resolution].ultra <= effectiveCapabilities.maxVideoBitrate
    ) {
      options.push({ value: 'ultra', label: t('qualityUltra') });
    }
    return options;
  }, [effectiveCapabilities.allowUltraQuality, effectiveCapabilities.maxVideoBitrate, resolution, t]);

  const serverSelectedQuality = useMemo(() => {
    const allowed = serverQualityOptions.map((opt) => opt.value);
    if (allowed.includes(quality)) return quality;
    if (allowed.includes('high')) return 'high';
    return allowed[0] ?? 'auto';
  }, [quality, serverQualityOptions]);

  const serverBitrateHint = serverSelectedQuality !== 'auto'
    ? getBitrateHint(resolution, serverSelectedQuality as Exclude<ExportQuality, 'auto'>)
    : null;
  const localQualityForBitrate: Exclude<ExportQuality, 'auto'> =
    quality === 'auto' ? 'high' : quality;
  const localVideoBitrate = QUALITY_BITRATES[resolution][localQualityForBitrate];
  // Probe the actual container the worker will end up using ('mp4' or 'webm')
  // for the given target settings. WebCodecs may fall back to WebM when the
  // selected resolution/fps exceeds the AVC/HEVC/AV1 levels supported by the
  // local hardware encoder, and we want to surface that *before* the user
  // hits Export.
  const [localOutputFormat, setLocalOutputFormat] = useState<'mp4' | 'webm' | null>(null);
  useEffect(() => {
    if (mode !== 'local' || !webCodecsSupported) {
      setLocalOutputFormat(null);
      return;
    }
    let cancelled = false;
    const dims = RESOLUTION_DIMENSIONS[resolution];
    void probeExportFormat(dims.width, dims.height, localFps, localVideoBitrate, 2)
      .then((fmt) => { if (!cancelled) setLocalOutputFormat(fmt); })
      .catch(() => { if (!cancelled) setLocalOutputFormat(null); });
    return () => { cancelled = true; };
  }, [mode, webCodecsSupported, resolution, localFps, localVideoBitrate]);

  // One-time auto-flip: if local probe came back as WebM and the user hasn't
  // touched the mode toggle, switch to server. Local + WebM is functional but
  // slow (software VP9) and incompatible with most players — server-side AVC
  // is a strictly better default in that case.
  const autoFlipDoneRef = useRef(false);
  useEffect(() => {
    if (autoFlipDoneRef.current) return;
    if (userPickedModeRef.current) return;
    if (!webCodecsSupported) return;
    if (localOutputFormat === null) return; // still probing
    autoFlipDoneRef.current = true;
    if (localOutputFormat === 'webm') setMode('server');
  }, [localOutputFormat, webCodecsSupported]);
  const localBitrateHint = (() => {
    const bitratePart = quality !== 'auto'
      ? getBitrateHint(resolution, quality as Exclude<ExportQuality, 'auto'>)
      : null;
    const formatPart = localOutputFormat ? localOutputFormat.toUpperCase() : null;
    if (formatPart && bitratePart) return `${formatPart} ${bitratePart}`;
    return formatPart ?? bitratePart;
  })();
  const serverVideoBitrate = useMemo(() => {
    return getSafeServerBitrate(resolution, serverSelectedQuality, effectiveCapabilities.maxVideoBitrate);
  }, [effectiveCapabilities.maxVideoBitrate, resolution, serverSelectedQuality]);
  const parsedRangeFrom = parseOptionalSeconds(rangeFrom);
  const parsedRangeTo = parseOptionalSeconds(rangeTo);
  const hasRangeParseError = parsedRangeFrom === 'invalid' || parsedRangeTo === 'invalid';
  const requestedRenderStartSec = parsedRangeFrom === 'invalid' ? null : parsedRangeFrom;
  const requestedRenderEndSec = parsedRangeTo === 'invalid' ? null : parsedRangeTo;
  const normalizedServerRange = !hasRangeParseError && durationSec > 0
    ? normalizeRenderRange({
        requestedStartSec: requestedRenderStartSec,
        requestedEndSec: requestedRenderEndSec,
        durationSec,
        fps,
      })
    : null;
  const normalizedLocalRange = !hasRangeParseError && durationSec > 0
    ? normalizeRenderRange({
        requestedStartSec: requestedRenderStartSec,
        requestedEndSec: requestedRenderEndSec,
        durationSec,
        fps: localFps,
      })
    : null;
  const effectiveLocalDurationSec = normalizedLocalRange?.durationSec ?? durationSec;
  const localEstimatedBytes = effectiveLocalDurationSec > 0
    ? estimateOutputSizeBytes(localVideoBitrate, effectiveLocalDurationSec)
    : 0;
  const localShowLargeFileHint = localEstimatedBytes >= LOCAL_EXPORT_LARGE_FILE_BYTES;
  const localSaveAsSupported = isShowSaveFilePickerSupported();
  const serverRangeErrorText = hasRangeParseError
    ? t('exportRangeInvalid')
    : (durationSec > 0 && !normalizedServerRange ? t('exportRangeTooShort') : '');
  const localRangeErrorText = hasRangeParseError
    ? t('exportRangeInvalid')
    : (durationSec > 0 && !normalizedLocalRange ? t('exportRangeTooShort') : '');
  const effectiveServerDurationSec = normalizedServerRange?.durationSec ?? durationSec;

  // Server-tier capability caps must NOT clamp local-export selections.
  // Local export runs entirely in the user's browser via WebCodecs and is
  // limited by the user's hardware, not by `RENDER_PREFLIGHT_CAPABILITIES`.
  useEffect(() => {
    if (mode !== 'server') return;
    if (!serverResolutionOptions.includes(resolution)) {
      onResolutionChange(serverResolutionOptions[serverResolutionOptions.length - 1] ?? '720p');
    }
  }, [mode, onResolutionChange, resolution, serverResolutionOptions]);

  useEffect(() => {
    if (mode !== 'server') return;
    if (!serverFpsOptions.includes(fps)) {
      onFpsChange(serverFpsOptions[serverFpsOptions.length - 1] ?? 30);
    }
  }, [mode, fps, onFpsChange, serverFpsOptions]);

  useEffect(() => {
    if (mode !== 'server') return;
    const allowed = serverQualityOptions.map((opt) => opt.value);
    if (!allowed.includes(quality)) {
      onQualityChange(allowed.includes('high') ? 'high' : allowed[0] ?? 'auto');
    }
  }, [mode, onQualityChange, quality, serverQualityOptions]);

  const serverPreflight = evaluateServerRenderPreflight({
    width: currentSettings.width,
    height: currentSettings.height,
    fps,
    quality: serverSelectedQuality,
    durationSec: effectiveServerDurationSec,
    layers: currentSettings.layers,
  }, effectiveCapabilities);
  const serverPreflightText = (() => {
    switch (serverPreflight.reason) {
      case 'fps120Disabled':
        return t('exportServerPreflightFps120Disabled');
      case 'fps120Complex':
        return t('exportServerPreflightFps120');
      case 'fpsAboveRecommended':
        return t('exportServerPreflightFpsAboveRecommended');
      case 'highComplexity':
        return t('exportServerPreflightHighComplexity');
      case 'veryHighComplexity':
        return t('exportServerPreflightVeryHighComplexity');
      case 'ultraDisabled':
        return t('exportServerPreflightUltraDisabled');
      case 'durationTooLong':
        return t('exportServerPreflightDurationTooLong');
      case 'durationWarning':
        return t('exportServerPreflightDurationWarning');
      case 'resolutionTooHigh':
        return t('exportServerPreflightResolutionTooHigh');
      default:
        return '';
    }
  })();

  const serverPhase = renderState.phase === 'rendering' || renderState.phase === 'queued' || renderState.phase === 'done' || renderState.phase === 'error'
    ? renderState.phase
    : 'idle';
  const localPhase = localRenderState.phase === 'rendering'
    || localRenderState.phase === 'done'
    || localRenderState.phase === 'error'
    ? localRenderState.phase
    : 'idle';
  const serverExportActionDisabled = serverExportDisabled || Boolean(serverRangeErrorText);
  const localExportActionDisabled = localExportDisabled || Boolean(localRangeErrorText);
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
      {canUseServerRender ? (
        <>
          <div className="btn-group">
            <button className={mode === 'local' ? 'active' : ''} onClick={() => handleModeChange('local')}>
              {t('exportModeLocal')}
            </button>
            <button className={mode === 'server' ? 'active' : ''} onClick={() => handleModeChange('server')}>
              {t('exportModeServer')}
            </button>
          </div>
          <p className="export-hint" style={{ margin: '4px 0 8px' }}>
            {mode === 'local' ? t('exportModeLocalDesc') : t('exportModeServerDesc')}
          </p>
        </>
      ) : null}
      {canUseServerRender && mode === 'server' && serverPreflight.reason && (
        <p className={`export-hint ${serverPreflight.level === 'blocked' ? 'export-hint--danger' : 'export-hint--warning'}`}>
          {serverPreflightText}
        </p>
      )}
      {mode === 'local' && webCodecsSupported && localShowLargeFileHint && (
        <p className="export-hint export-hint--warning">
          {t('localExportLargeFileHint').replace('{size}', formatExportSize(localEstimatedBytes))}
        </p>
      )}
      {mode === 'local' && webCodecsSupported && localOutputFormat === 'webm' && (
        <p className="export-hint export-hint--danger">
          {t('localExportChromiumRecommended')}
        </p>
      )}
      {mode === 'local' && webCodecsSupported && localSaveAsSupported && (
        <p className="export-hint">
          {t('localExportSaveAsHint')}
        </p>
      )}
      {canUseServerRender && mode === 'server' && userRole === 'admin' && (
        <LabeledToggle
          label={t('serverBrowserRender')}
          checked={browserRender}
          onChange={setBrowserRender}
          disabled={hasActiveServerRender}
        />
      )}
      {canUseServerRender && mode === 'server' && userRole === 'admin' && browserRender && (
        <p className="export-hint export-hint--warning">
          {t('serverBrowserRenderHint')}
        </p>
      )}

      {canUseServerRender && mode === 'server' ? (
        <RenderModePanel
          resolution={resolution}
          resolutionOptions={serverResolutionOptions}
          onResolutionChange={onResolutionChange}
          fps={fps}
          fpsOptions={serverFpsOptions}
          onFpsChange={onFpsChange}
          quality={serverSelectedQuality}
          qualityOptions={serverQualityOptions}
          onQualityChange={onQualityChange}
          bitrateHint={serverBitrateHint}
          disabled={serverExportActionDisabled}
          exportLabel={t('exportVideo')}
          rangeFromValue={rangeFrom}
          rangeToValue={rangeTo}
          onRangeFromChange={setRangeFrom}
          onRangeToChange={setRangeTo}
          onRangeFromBlur={handleRangeFromBlur}
          onRangeToBlur={handleRangeToBlur}
          rangeErrorText={serverRangeErrorText || undefined}
          rangeHintText={serverRangeErrorText ? undefined : t('exportRangeHint')}
          onExport={() => onExport({
            ...currentSettings,
            resolution,
            fps,
            quality: serverSelectedQuality,
            videoBitrate: serverVideoBitrate,
            removeWatermark,
            browserRender,
            renderStartSec: normalizedServerRange?.startSec ?? null,
            renderEndSec: normalizedServerRange?.endSec ?? null,
          })}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          phase={serverPhase}
        />
      ) : !webCodecsSupported ? (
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
          bitrateHint={localBitrateHint}
          disabled={localExportActionDisabled}
          exportLabel={t('localExportBtn')}
          rangeFromValue={rangeFrom}
          rangeToValue={rangeTo}
          onRangeFromChange={setRangeFrom}
          onRangeToChange={setRangeTo}
          onRangeFromBlur={handleRangeFromBlur}
          onRangeToBlur={handleRangeToBlur}
          rangeErrorText={localRangeErrorText || undefined}
          rangeHintText={localRangeErrorText ? undefined : t('exportRangeHint')}
          onExport={() => onLocalExport(localFps, removeWatermark, {
            renderStartSec: normalizedLocalRange?.startSec ?? null,
            renderEndSec: normalizedLocalRange?.endSec ?? null,
          })}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          phase={localPhase}
        />
      )}
    </div>
  );
}

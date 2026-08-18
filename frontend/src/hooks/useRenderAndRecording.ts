import { useCallback, useRef, useState, type RefObject } from 'react';
import type { Layer, ProcessorChainFields } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';
import type { AudioSourceManager } from '../audio/AudioSourceManager.js';
import { parseRatio } from '../components/CanvasArea.js';
import {
  startOfflineRender,
  pickSaveLocation,
  isShowSaveFilePickerSupported,
  probeExportFormat,
  type OfflineRenderHandle,
} from '../offline/OfflineRenderer.js';
import { triggerDownload } from '../utils/download.js';
import { buildBrandSuffixFromUrl, buildExportFilename } from '@shared/exportFilename.js';
import { LiveAudioRecorder } from '../recorder/LiveAudioRecorder.js';
import type { LocalRenderState } from '../components/RenderStatusContext.js';
import { toFriendlyRenderErrorSummary } from '../offline/friendlyRenderError.js';
import { useT } from '../i18n/index.js';
import {
  QUALITY_BITRATES,
  RESOLUTION_HEIGHTS,
  type ExportResolution,
  type RecordQuality,
} from '../render/exportOptions.js';

interface Params {
  projectName: string;
  untitledProjectName: string;
  showToast: (message: string) => void;
  setLocalRenderState: (state: LocalRenderState) => void;
  registerLocalCancel: (cancel: (() => void) | null) => void;
  registerLocalRetry: (retry: (() => void) | null) => void;
  resolveAudioFile: () => Promise<File | null>;
  layers: Layer[];
  transform: EffectTransform;
  processing: ProcessorChainFields;
  cropToDefaultRatio: boolean;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  crossingDetectors?: CrossingConfig[];
  timelineMode: boolean;
  aspectRatio: string;
  exportResolution: ExportResolution;
  recordQuality: RecordQuality;
  audioManagerRef: RefObject<AudioSourceManager | null>;
}

function buildRenderSize(aspectRatio: string, exportResolution: ExportResolution) {
  const resPx = RESOLUTION_HEIGHTS[exportResolution] ?? 1080;
  const [arW, arH] = parseRatio(aspectRatio) ?? [16, 9];
  // Anchor the resolution tier to the SHORT side (portrait: width, landscape/square: height) so
  // the long side comes out an exact multiple — e.g. 9:16 @ "1080p" is 1080x1920, not 608x1080.
  const portrait = arW < arH;
  const shortSide = resPx;
  const longSide = Math.round(shortSide * Math.max(arW, arH) / Math.min(arW, arH));
  const rawWidth = portrait ? shortSide : longSide;
  const rawHeight = portrait ? longSide : shortSide;
  const width = rawWidth % 2 === 0 ? rawWidth : rawWidth - 1;
  const height = rawHeight % 2 === 0 ? rawHeight : rawHeight - 1;
  return { width, height };
}

export function useRenderAndRecording(params: Params) {
  const {
    projectName,
    untitledProjectName,
    showToast,
    setLocalRenderState,
    registerLocalCancel,
    registerLocalRetry,
    resolveAudioFile,
    layers,
    transform,
    processing,
    cropToDefaultRatio,
    backgroundColor,
    sensitivity,
    smoothing,
    crossingDetectors,
    timelineMode,
    aspectRatio,
    exportResolution,
    recordQuality,
    audioManagerRef,
  } = params;

  const { t } = useT();
  const [isRecording, setIsRecording] = useState(false);
  const [recDurationMs, setRecDurationMs] = useState(0);

  const activeRecorderRef = useRef<LiveAudioRecorder | null>(null);
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const brandSuffix = buildBrandSuffixFromUrl(window.location.host);

  const renderSource = useCallback(async (
    source: File | AudioBuffer,
    fps: number,
    removeWatermark: boolean,
    range?: { renderStartSec?: number | null; renderEndSec?: number | null },
    fileKind: 'local' | 'recording' = 'local',
    cleanup?: () => Promise<void>,
    exportAsGif = false,
    accuratePreroll = false,
  ) => {
    const bitrate = recordQuality === 'ultra'
      ? (QUALITY_BITRATES[exportResolution]?.ultra ?? 16_000_000)
      : (QUALITY_BITRATES[exportResolution]?.high ?? 8_000_000);
    const { width, height } = buildRenderSize(aspectRatio, exportResolution);
    const visibleLayers = layers.filter((l) => l.visible !== false);

    const runCleanup = () => {
      if (cleanup) void cleanup();
    };

    let userOutput: { handle: FileSystemFileHandle; name: string } | null = null;
    if (isShowSaveFilePickerSupported()) {
      try {
        const format = exportAsGif
          ? 'gif'
          : await probeExportFormat(
              width,
              height,
              fps,
              bitrate,
              source instanceof AudioBuffer ? Math.min(2, source.numberOfChannels) : 2,
            );
        const suggestedName = buildExportFilename(
          projectName || untitledProjectName,
          Date.now(),
          fileKind,
          format,
          {
            technical: [`${width}x${height}`, `${fps}fps`, recordQuality],
            brandSuffix,
          },
        );
        const picked = await pickSaveLocation(suggestedName, format);
        if (picked) userOutput = { handle: picked.handle, name: picked.fileName };
      } catch (err) {
        console.warn('[renderSource] showSaveFilePicker failed, using fallback:', err);
      }
    }

    setLocalRenderState({
      phase: 'rendering',
      framesEncoded: 0,
      totalFrames: 0,
      stage: 'preparing',
    });

    let handle: OfflineRenderHandle | null = null;
    registerLocalCancel(() => { handle?.cancel(); });

    // Retry only for a plain local export: `cleanup` (e.g. revoking a temp recording blob)
    // has already run by the time an error reaches the user (see onError below), so a
    // 'recording' source may no longer be valid to re-render from.
    registerLocalRetry(
      fileKind === 'local'
        ? () => { void renderSource(source, fps, removeWatermark, range, fileKind, undefined, exportAsGif, accuratePreroll); }
        : null,
    );

    handle = await startOfflineRender(
      source,
      {
        layers: visibleLayers,
        transform,
        processing,
        cropToDefaultRatio,
        backgroundColor,
        sensitivity,
        smoothing,
        crossingDetectors,
        width,
        height,
        fps,
        videoBitrate: bitrate,
        exportAsGif,
        removeWatermark,
        timelineMode,
        accuratePreroll,
        renderStartSec: range?.renderStartSec ?? null,
        renderEndSec: range?.renderEndSec ?? null,
        userOutputHandle: userOutput?.handle ?? null,
        userOutputName: userOutput?.name,
      },
      {
        onProgress: (progress) => {
          setLocalRenderState({
            phase: 'rendering',
            framesEncoded: progress.framesEncoded,
            totalFrames: progress.totalFrames,
            stage: progress.phase,
            etaSec: progress.etaSec,
          });
        },
        onWarning: (message) => {
          showToast(message);
        },
        onComplete: (result) => {
          registerLocalCancel(null);
          registerLocalRetry(null);
          if (result.kind === 'saved') {
            setLocalRenderState({
              phase: 'done',
              result: { kind: 'saved', fileName: result.fileName },
            });
            runCleanup();
            return;
          }

          const url = URL.createObjectURL(result.blob);
          const ext = result.mime.includes('mp4') ? 'mp4' : result.mime.includes('gif') ? 'gif' : 'webm';
          const downloadName = buildExportFilename(
            projectName || untitledProjectName,
            Date.now(),
            fileKind,
            ext,
            {
              technical: [`${width}x${height}`, `${fps}fps`, recordQuality],
              brandSuffix,
            },
          );
          triggerDownload(url, downloadName);
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          setLocalRenderState({
            phase: 'done',
            result: { kind: 'downloaded', fileName: downloadName },
          });
          runCleanup();
        },
        onError: (message) => {
          registerLocalCancel(null);
          // Retry stays registered (if set above) so the user can re-run the same export.
          setLocalRenderState({
            phase: 'error',
            message: toFriendlyRenderErrorSummary(message, t),
            detail: message,
          });
          runCleanup();
        },
        onCancelled: () => {
          registerLocalCancel(null);
          registerLocalRetry(null);
          setLocalRenderState({ phase: 'cancelled' });
          runCleanup();
          setTimeout(() => setLocalRenderState({ phase: 'idle' }), 4000);
        },
      },
    );
  }, [
    recordQuality,
    exportResolution,
    aspectRatio,
    layers,
    transform,
    processing,
    backgroundColor,
    sensitivity,
    smoothing,
    timelineMode,
    setLocalRenderState,
    registerLocalCancel,
    registerLocalRetry,
    t,
    brandSuffix,
    projectName,
    untitledProjectName,
    showToast,
  ]);

  const handleLocalExport = useCallback(async (
    fps: number,
    removeWatermark: boolean,
    range?: { renderStartSec?: number | null; renderEndSec?: number | null },
    exportAsGif = false,
    accuratePreroll = false,
  ) => {
    const am = audioManagerRef.current;
    let source: File | AudioBuffer | null = am?.getAudioBufferSnapshot() ?? null;
    if (!source) {
      const file = await resolveAudioFile();
      if (!file) return;
      source = file;
    }
    await renderSource(source, fps, removeWatermark, range, 'local', undefined, exportAsGif, accuratePreroll);
  }, [audioManagerRef, renderSource, resolveAudioFile]);

  const disconnectRecordingTap = useCallback(() => {
    if (!recordAudioDestRef.current) return;
    try {
      audioManagerRef.current?.getAnalyser()?.analyser.disconnect(recordAudioDestRef.current);
    } catch {
      /* already disconnected */
    }
    recordAudioDestRef.current = null;
  }, [audioManagerRef]);

  const startRecording = useCallback(async () => {
    const am = audioManagerRef.current;
    const ctx = am?.getContext();
    const analyser = am?.getAnalyser();
    if (!ctx || !analyser) return;

    const recorder = new LiveAudioRecorder();
    const dest = recorder.createAudioDestination(ctx);
    analyser.analyser.connect(dest);
    recordAudioDestRef.current = dest;
    activeRecorderRef.current = recorder;

    try {
      await recorder.start(dest);
    } catch (err) {
      activeRecorderRef.current = null;
      disconnectRecordingTap();
      throw err;
    }

    setIsRecording(true);
    recTimerRef.current = setInterval(() => {
      setRecDurationMs(recorder.getDurationMs());
    }, 500);
  }, [audioManagerRef, disconnectRecordingTap]);

  const stopRecording = useCallback(async (
    fps: number,
    removeWatermark: boolean,
  ) => {
    const recorder = activeRecorderRef.current;
    if (!recorder) return;
    if (recTimerRef.current !== null) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }

    try {
      const result = await recorder.stop();
      setIsRecording(false);
      setRecDurationMs(0);
      disconnectRecordingTap();
      activeRecorderRef.current = null;
      await renderSource(result.file, fps, removeWatermark, undefined, 'recording', result.cleanup);
    } catch (err) {
      console.error('Recording failed:', err);
      setIsRecording(false);
      setRecDurationMs(0);
      disconnectRecordingTap();
      activeRecorderRef.current = null;
    }
  }, [disconnectRecordingTap, renderSource]);

  const handleRecordToggle = useCallback((fps: number, removeWatermark: boolean) => {
    const active = activeRecorderRef.current;
    if (active?.getState() === 'recording') {
      void stopRecording(fps, removeWatermark);
    } else {
      void startRecording().catch((err) => {
        console.error('Recording failed:', err);
        showToast(err instanceof Error ? err.message : String(err));
      });
    }
  }, [stopRecording, startRecording, showToast]);

  return {
    isRecording,
    recDurationMs,
    handleLocalExport,
    handleRecordToggle,
  };
}

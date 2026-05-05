import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import type { Layer, RenderSettings, User } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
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
import { api } from '../api/client.js';
import { VideoRecorder } from '../recorder/VideoRecorder.js';
import VisualizerWorkerCtor from '../visualizer/VisualizerWorker?worker';
import type { LocalRenderState } from '../components/RenderStatusContext.js';
import {
  QUALITY_BITRATES,
  RESOLUTION_HEIGHTS,
  type ExportResolution,
  type RecordFps,
  type RecordQuality,
  type ServerExportFps,
} from '../render/exportOptions.js';
import { useT } from '../i18n/index.js';

interface Params {
  user: User | null;
  projectId: string | null;
  canUseProjectAudioForRender: boolean;
  projectName: string;
  untitledProjectName: string;
  loginRequiredMessage: string;
  showToast: (message: string) => void;
  notifyRenderStarted: (jobId: string, projectName: string) => void;
  notifyRenderFailed: (message: string) => void;
  setLocalRenderState: (state: LocalRenderState) => void;
  registerLocalCancel: (cancel: (() => void) | null) => void;
  resolveAudioFile: () => Promise<File | null>;
  layers: Layer[];
  transform: EffectTransform;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  beatMinLevel: number;
  timelineMode: boolean;
  aspectRatio: string;
  exportResolution: ExportResolution;
  recordQuality: RecordQuality;
  recordFps: RecordFps;
  serverExportFps: ServerExportFps;
  audioManagerRef: RefObject<AudioSourceManager | null>;
  visualSettingsRef: RefObject<{ layers: Layer[]; transform: EffectTransform; backgroundColor: string }>;
  timelineModeRef: RefObject<boolean>;
  currentTimeRef: RefObject<number>;
  recorderRef: RefObject<VideoRecorder | null>;
  recordingWorkerRef: RefObject<Worker | null>;
}

function buildRenderSize(aspectRatio: string, exportResolution: ExportResolution) {
  const renderResH = RESOLUTION_HEIGHTS[exportResolution] ?? 1080;
  const renderAr = parseRatio(aspectRatio) ?? [16, 9];
  const renderResW = Math.round(renderResH * renderAr[0] / renderAr[1]);
  const width = renderResW % 2 === 0 ? renderResW : renderResW - 1;
  const height = renderResH % 2 === 0 ? renderResH : renderResH - 1;
  return { width, height };
}

export function useRenderAndRecording(params: Params) {
  const { t } = useT();
  const {
    user,
    projectId,
    canUseProjectAudioForRender,
    projectName,
    untitledProjectName,
    loginRequiredMessage,
    showToast,
    notifyRenderStarted,
    notifyRenderFailed,
    setLocalRenderState,
    registerLocalCancel,
    resolveAudioFile,
    layers,
    transform,
    backgroundColor,
    sensitivity,
    smoothing,
    beatMinLevel,
    timelineMode,
    aspectRatio,
    exportResolution,
    recordQuality,
    recordFps,
    serverExportFps,
    audioManagerRef,
    visualSettingsRef,
    timelineModeRef,
    currentTimeRef,
    recorderRef,
    recordingWorkerRef,
  } = params;

  const [isRecording, setIsRecording] = useState(false);
  const [recDurationMs, setRecDurationMs] = useState(0);

  const activeRecorderRef = useRef<VideoRecorder | null>(null);
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recAudioIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const brandSuffix = buildBrandSuffixFromUrl(window.location.host);

  const handleExport = useCallback(async (settings: RenderSettings) => {
    if (!user) {
      showToast(loginRequiredMessage);
      return;
    }
    const canRenderByProjectAudio = !!projectId && canUseProjectAudioForRender;
    const file = canRenderByProjectAudio ? null : await resolveAudioFile();
    if (!file && !canRenderByProjectAudio) return;
    try {
      const { jobId } = await api.render.start(file, settings, { projectId });
      notifyRenderStarted(jobId, projectName || untitledProjectName);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export failed';
      const uiMessage = message === 'emailVerificationRequired' ? t('emailVerificationRequired') : message;
      notifyRenderFailed(uiMessage);
      showToast(uiMessage);
    }
  }, [user, loginRequiredMessage, resolveAudioFile, projectId, canUseProjectAudioForRender, notifyRenderStarted, projectName, untitledProjectName, notifyRenderFailed, showToast, t]);

  const handleLocalExport = useCallback(async (
    fps: number,
    removeWatermark: boolean,
    range?: { renderStartSec?: number | null; renderEndSec?: number | null },
  ) => {
    const am = audioManagerRef.current;
    let source: File | AudioBuffer | null = am?.getAudioBufferSnapshot() ?? null;
    if (!source) {
      const file = await resolveAudioFile();
      if (!file) return;
      source = file;
    }
    const bitrate = recordQuality === 'ultra'
      ? (QUALITY_BITRATES[exportResolution]?.ultra ?? 16_000_000)
      : (QUALITY_BITRATES[exportResolution]?.high ?? 8_000_000);
    const { width, height } = buildRenderSize(aspectRatio, exportResolution);
    const visibleLayers = layers.filter((l) => l.visible !== false);

    // Ask the user where to save the file before starting the render. Doing it
    // up-front avoids a 25-minute wait followed by a "where do I put this 3 GB
    // blob" download — and removes the OPFS scratch copy entirely, which is
    // critical for ultra-quality 4K renders that can produce 5+ GB outputs.
    let userOutput: { handle: FileSystemFileHandle; name: string } | null = null;
    if (isShowSaveFilePickerSupported()) {
      try {
        const audioChannels = source instanceof AudioBuffer ? Math.min(2, source.numberOfChannels) : 2;
        const format = await probeExportFormat(width, height, fps, bitrate, audioChannels);
        const suggestedName = buildExportFilename(
          projectName || untitledProjectName,
          Date.now(),
          'local',
          format,
          {
            technical: [`${width}x${height}`, `${fps}fps`, recordQuality],
            brandSuffix,
          },
        );
        const picked = await pickSaveLocation(suggestedName, format);
        if (picked) userOutput = { handle: picked.handle, name: picked.fileName };
      } catch (err) {
        // Permission or unexpected picker error — fall back to OPFS+download.
        // eslint-disable-next-line no-console
        console.warn('[handleLocalExport] showSaveFilePicker failed, using fallback:', err);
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

    handle = await startOfflineRender(
      source,
      {
        layers: visibleLayers,
        transform,
        backgroundColor,
        sensitivity,
        smoothing,
        beatMinLevel,
        width,
        height,
        fps,
        videoBitrate: bitrate,
        removeWatermark,
        timelineMode,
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
          let finalState: LocalRenderState;
          if (result.kind === 'saved') {
            finalState = {
              phase: 'done',
              result: { kind: 'saved', fileName: result.fileName },
            };
          } else {
            const url = URL.createObjectURL(result.blob);
            const ext = result.mime.includes('mp4') ? 'mp4' : 'webm';
            const downloadName = buildExportFilename(
              projectName || untitledProjectName,
              Date.now(),
              'local',
              ext,
              {
                technical: [`${width}x${height}`, `${fps}fps`, recordQuality],
                brandSuffix,
              },
            );
            triggerDownload(url, downloadName);
            // Keep the URL alive long enough for the browser to start streaming
            // the file (especially when the source is a multi-GB OPFS file).
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
            finalState = {
              phase: 'done',
              result: { kind: 'downloaded', fileName: downloadName },
            };
          }
          // Persistent "done" state — the user dismisses it via the OK button
          // in the badge popover. Critical for long renders where the user
          // walks away and otherwise has no idea if the export succeeded.
          setLocalRenderState(finalState);
        },
        onError: (message) => {
          registerLocalCancel(null);
          setLocalRenderState({ phase: 'error', message });
        },
        onCancelled: () => {
          registerLocalCancel(null);
          setLocalRenderState({ phase: 'cancelled' });
          setTimeout(() => setLocalRenderState({ phase: 'idle' }), 4000);
        },
      },
    );
  }, [
    resolveAudioFile,
    audioManagerRef,
    recordQuality,
    exportResolution,
    aspectRatio,
    layers,
    transform,
    backgroundColor,
    sensitivity,
    smoothing,
    beatMinLevel,
    timelineMode,
    setLocalRenderState,
    registerLocalCancel,
    brandSuffix,
    projectName,
    untitledProjectName,
    showToast,
    t,
  ]);

  const startRecording = useCallback(() => {
    const am = audioManagerRef.current;
    const targetH = RESOLUTION_HEIGHTS[exportResolution];
    const bitrate = recordQuality !== 'auto'
      ? QUALITY_BITRATES[exportResolution][recordQuality]
      : undefined;

    let recorder: VideoRecorder;
    let videoStream: MediaStream | undefined;

    if (targetH) {
      const ar = parseRatio(aspectRatio) ?? [16, 9];
      const targetW = Math.round(targetH * ar[0] / ar[1]);
      const offCanvas = document.createElement('canvas');
      offCanvas.width = targetW;
      offCanvas.height = targetH;
      videoStream = offCanvas.captureStream(recordFps);

      const offscreen = offCanvas.transferControlToOffscreen();
      const worker = new VisualizerWorkerCtor();
      const s = visualSettingsRef.current;
      worker.postMessage(
        {
          type: 'init',
          canvas: offscreen,
          width: targetW,
          height: targetH,
          fps: recordFps,
          layers: s.layers,
          transform: s.transform,
          backgroundColor: s.backgroundColor,
          sensitivity,
          smoothing,
          timelineMode: timelineModeRef.current,
        },
        [offscreen],
      );
      recordingWorkerRef.current = worker;

      const interval = setInterval(() => {
        const data = audioManagerRef.current?.getAnalyser()?.getRawAudioData(recordFps);
        if (data) {
          recordingWorkerRef.current?.postMessage({ type: 'audioData', data, currentTime: currentTimeRef.current });
        }
      }, Math.floor(1000 / recordFps));
      recAudioIntervalRef.current = interval;

      recorder = new VideoRecorder(offCanvas);
    } else {
      if (!recorderRef.current) return;
      recorder = recorderRef.current;
    }
    activeRecorderRef.current = recorder;

    const ctx = am?.getContext();
    const analyser = am?.getAnalyser();
    if (ctx && analyser) {
      const dest = recorder.createAudioDestination(ctx);
      recordAudioDestRef.current = dest;
      analyser.analyser.connect(dest);
    } else {
      recordAudioDestRef.current = null;
    }

    recorder.start(recordAudioDestRef.current, videoStream, bitrate, recordFps);
    setIsRecording(true);
    recTimerRef.current = setInterval(() => {
      setRecDurationMs(recorder.getDurationMs());
    }, 500);
  }, [
    audioManagerRef,
    exportResolution,
    recordQuality,
    aspectRatio,
    recordFps,
    visualSettingsRef,
    sensitivity,
    smoothing,
    timelineModeRef,
    currentTimeRef,
    recorderRef,
  ]);

  const stopRecording = useCallback(async () => {
    const recorder = activeRecorderRef.current ?? recorderRef.current;
    if (!recorder) return;
    if (recTimerRef.current !== null) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    try {
      const result = await recorder.stop();
      setIsRecording(false);
      setRecDurationMs(0);
      if (recordAudioDestRef.current) {
        audioManagerRef.current?.getAnalyser()?.analyser.disconnect(recordAudioDestRef.current);
        recordAudioDestRef.current = null;
      }
      if (recAudioIntervalRef.current !== null) {
        clearInterval(recAudioIntervalRef.current);
        recAudioIntervalRef.current = null;
      }
      recordingWorkerRef.current?.postMessage({ type: 'stop' });
      recordingWorkerRef.current?.terminate();
      recordingWorkerRef.current = null;
      activeRecorderRef.current = null;
      const ext = result.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(result.blob);
      const recSize = buildRenderSize(aspectRatio, exportResolution);
      triggerDownload(
        url,
        buildExportFilename(projectName || untitledProjectName, Date.now(), 'recording', ext, {
          technical: [`${recSize.width}x${recSize.height}`, `${recordFps}fps`, recordQuality],
          brandSuffix,
        }),
      );
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      console.error('Recording failed:', err);
    }
  }, [recorderRef, audioManagerRef, projectName, untitledProjectName, aspectRatio, exportResolution, recordFps, recordQuality, brandSuffix]);

  const handleRecordToggle = useCallback(() => {
    const active = activeRecorderRef.current ?? recorderRef.current;
    if (active?.getState() === 'recording') {
      void stopRecording();
    } else {
      startRecording();
    }
  }, [stopRecording, startRecording, recorderRef]);

  const renderSettings: RenderSettings = useMemo(() => {
    const { width, height } = buildRenderSize(aspectRatio, exportResolution);
    const renderLayers = layers.filter((layer) => layer.visible !== false);
    const serverVideoBitrate = recordQuality !== 'auto'
      ? (QUALITY_BITRATES[exportResolution]?.[recordQuality] ?? 8_000_000)
      : 8_000_000;

    return {
      layers: renderLayers,
      transform: transform as unknown as Record<string, unknown>,
      backgroundColor,
      sensitivity,
      smoothing,
      beatMinLevel,
      resolution: exportResolution,
      fps: serverExportFps,
      quality: recordQuality,
      videoBitrate: serverVideoBitrate,
      width,
      height,
      timelineMode,
    };
  }, [
    aspectRatio,
    exportResolution,
    layers,
    transform,
    backgroundColor,
    sensitivity,
    smoothing,
    beatMinLevel,
    serverExportFps,
    recordQuality,
    timelineMode,
  ]);

  return {
    isRecording,
    recDurationMs,
    handleExport,
    handleLocalExport,
    handleRecordToggle,
    renderSettings,
    recordingWorkerRef,
  };
}

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AudioSourceManager } from './audio/AudioSourceManager.js';
import type { RenderPreflightCapabilities } from '@shared/renderPreflight.js';
import { VisualizerEngine } from './visualizer/VisualizerEngine.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './visualizer/transform.js';
import { initPalettes } from './visualizer/palettes.js';
import { VideoRecorder } from './recorder/VideoRecorder.js';
import type { AudioSourceType } from './audio/types.js';
import { useT } from './i18n/index.js';
import VisualizerWorkerCtor from './visualizer/VisualizerWorker?worker';
import Sidebar from './components/Sidebar.js';
import LayersSidebar from './components/LayersSidebar.js';
import CanvasArea, { type AspectRatio, type PreviewWidth } from './components/CanvasArea.js';
import { useAuth } from './auth/AuthContext.js';
import { api, type Project, type Layer, type AiProjectGenerationDebugReport, type AiProjectGenerationUsage } from './api/client.js';
import { useToast } from './components/Toast.js';
import ProjectTopBarActions from './components/ProjectTopBarActions.js';
import { TopBarSlot } from './components/TopBarSlotContext.js';
import { useRenderStatus } from './components/RenderStatusContext.js';
import PlaybackPanels from './components/PlaybackPanels.js';
import SidebarToggle from './components/SidebarToggle.js';
import Loader from './components/Loader.js';
import Modal from './components/Modal.js';
import LayerTemplatePickerModal from './components/LayerTemplatePickerModal.js';
import { usePersistentSidebarState } from './hooks/usePersistentSidebarState.js';
import { useEditorHotkeys } from './hooks/useEditorHotkeys.js';
import { useAudioFileDrop } from './hooks/useAudioFileDrop.js';
import { useProjectRouting } from './hooks/useProjectRouting.js';
import { useInlineImageUpload } from './hooks/useInlineImageUpload.js';
import { useRenderAndRecording } from './hooks/useRenderAndRecording.js';
import { useVisualHistory, type VisualSnapshot } from './hooks/useVisualHistory.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BEAT_MIN_LEVEL } from '@shared/audioDefaults.js';
import {
  type ExportResolution,
  type RecordFps,
  type ServerExportFps,
  type RecordQuality,
} from './render/exportOptions.js';
import { createDefaultSpectrumLayer, createLayerByType, type LayerKind } from './layers/layerFactories.js';

const HISTORY_MAX = 50;

function computePreviewBufferSize(canvas: HTMLCanvasElement, previewWidth: number): { width: number; height: number } {
  const parent = canvas.parentElement;
  if (!parent) return { width: previewWidth, height: Math.round(previewWidth * 9 / 16) };
  const { width, height } = parent.getBoundingClientRect();
  const physDpr = window.devicePixelRatio || 1;
  const bufW = Math.max(1, Math.min(Math.floor(width * physDpr), previewWidth));
  const dpr = bufW / Math.max(1, width);
  return {
    width: bufW,
    height: Math.max(1, Math.floor(height * dpr)),
  };
}

function canvasSnapshot(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas snapshot failed'));
    }, 'image/jpeg', 0.82);
  });
}

// Bitrates in bps per resolution × quality

function audioExtensionFromMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('aac')) return 'aac';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  return 'mp3';
}

function compactAiDebugReport(report: AiProjectGenerationDebugReport): Record<string, unknown> {
  const track = report.trackAnalysis as {
    durationSec?: number;
    global?: unknown;
    timeline?: { sections?: unknown[]; beats?: unknown[]; downbeats?: unknown[]; events?: unknown[] };
    quality?: unknown;
  };
  return {
    trackSummary: {
      durationSec: track.durationSec,
      global: track.global,
      sectionCount: track.timeline?.sections?.length ?? 0,
      beatCount: track.timeline?.beats?.length ?? 0,
      downbeatCount: track.timeline?.downbeats?.length ?? 0,
      eventCount: track.timeline?.events?.length ?? 0,
      quality: track.quality,
    },
    llm: {
      endpoint: report.llm.endpoint,
      model: report.llm.model,
      startedAt: report.llm.startedAt,
      completedAt: report.llm.completedAt,
      durationMs: report.llm.durationMs,
      responseStatus: report.llm.responseStatus,
      requestBody: report.llm.requestBody,
      rawContentPreview: report.llm.rawContent.slice(0, 8000),
    },
    parsedResponse: report.parsedResponse,
    normalizedSettings: report.normalizedSettings,
  };
}

export default function App() {
  const { showToast } = useToast();
  const { projectId, demoProjectId } = useParams<{ projectId: string; demoProjectId: string }>();
  const navigate = useNavigate();
  // Imperative refs — audio engine lives outside React
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedFileRef = useRef<File | null>(null);
  const loadedUrlRef = useRef<string | null>(null);   // URL for server-loaded project audio
  const loadedUrlTrackNameRef = useRef<string>('');
  const pendingAudioUploadRef = useRef<File | null>(null);
  const demoAudioUrl = useRef<string | null>(null);
  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const visualizerRef = useRef<VisualizerEngine | null>(null);  // fallback (Safari)
  const previewWorkerRef = useRef<Worker | null>(null);
  const previewAudioRafRef = useRef<number | null>(null);
  const previewRunningRef = useRef(false);
  const recWorkerRef = useRef<Worker | null>(null);
  const recorderRef = useRef<VideoRecorder | null>(null);         // display canvas recorder (screen mode)
  const loopRef = useRef(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioManager, setAudioManager] = useState<AudioSourceManager | null>(null);
  const [renderPreflightCapabilities, setRenderPreflightCapabilities] = useState<RenderPreflightCapabilities | null>(null);
  const [trackName, setTrackName] = useState('');
  const [sourceType, setSourceType] = useState<AudioSourceType>('none');
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const { isOpen: leftSidebarOpen, toggle: toggleLeftSidebar } = usePersistentSidebarState('sidebar-left');
  const { isOpen: rightSidebarOpen, toggle: toggleRightSidebar } = usePersistentSidebarState('sidebar-right');
  // Visual settings
  const [layers, setLayers] = useState<Layer[]>([createDefaultSpectrumLayer()]);
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('ml_volume');
    return saved !== null ? parseFloat(saved) : 1;
  });
  const [isMuted, setIsMuted] = useState(false);
  const [sensitivity, setSensitivity] = useState(DEFAULT_AUDIO_SENSITIVITY);
  const [smoothing, setSmoothing] = useState(DEFAULT_AUDIO_SMOOTHING);
  const [beatMinLevel, setBeatMinLevel] = useState(DEFAULT_BEAT_MIN_LEVEL);
  const [backgroundColor, setBackgroundColor] = useState('#0a0a0f');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>(1280);
  const previewWidthRef = useRef<PreviewWidth>(1280);
  const [transform, setTransform] = useState<EffectTransform>({ ...DEFAULT_TRANSFORM });
  const [exportResolution, setExportResolution] = useState<ExportResolution>('1080p');
  const [recordFps, setRecordFps] = useState<RecordFps>(60);
  const [serverExportFps, setServerExportFps] = useState<ServerExportFps>(60);
  const [recordQuality, setRecordQuality] = useState<RecordQuality>('high');
  const [loop, setLoop] = useState(false);
  const [timelineMode, setTimelineMode] = useState(false);
  const timelineModeRef = useRef(false);
  const currentTimeRef = useRef(0);
  useEffect(() => { timelineModeRef.current = timelineMode; }, [timelineMode]);
  // keep ref in sync so the ended handler (created once) reads current value
  useEffect(() => { loopRef.current = loop; }, [loop]);

  // Deselect active layer on any mousedown outside the layer overlay / sidebar row
  useEffect(() => {
    if (!activeLayerId) return;
    const handler = () => setActiveLayerId(null);
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [activeLayerId]);

  // Project
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [projectName, setProjectName] = useState<string>('');
  const [isProjectLoading, setIsProjectLoading] = useState(false);
  const [isProjectAudioLoading, setIsProjectAudioLoading] = useState(false);
  const [aiGenerationUsage, setAiGenerationUsage] = useState<AiProjectGenerationUsage | null>(null);
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const [aiGenerationDebugReport, setAiGenerationDebugReport] = useState<AiProjectGenerationDebugReport | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [layerTemplatePickerOpen, setLayerTemplatePickerOpen] = useState(false);
  const isDemoModeRef = useRef(false);
  useEffect(() => { isDemoModeRef.current = isDemoMode; }, [isDemoMode]);

  // Handle ?verifyToken= and ?resetToken= from email links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verifyToken');
    const resetToken = params.get('resetToken');

    if (verifyToken) {
      window.history.replaceState({}, '', window.location.pathname);
      api.auth.verifyEmail(verifyToken)
        .then(() => showToast(t('emailVerifiedSuccess'), 'success'))
        .catch(() => showToast(t('emailVerifyFailed')));
    }

    if (resetToken) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    debounceTimerRef,
    isDirtyRef,
    markDirty,
    markPristine,
    resetForExternalState,
    undo,
    redo,
  } = useVisualHistory({
    snapshot: { layers, backgroundColor, sensitivity, smoothing, beatMinLevel, aspectRatio, transform },
    historyMax: HISTORY_MAX,
  });

  // Server-side render job — state lives in RenderStatusContext
  const {
    notifyRenderStarted,
    notifyRenderFailed,
    setLocalRenderState,
  } = useRenderStatus();

  const { user, loading: authLoading } = useAuth();
  const canEditDemoProject = user?.role === 'admin';

  useEffect(() => {
    if (!user || user.emailVerified === false) {
      setAiGenerationUsage(null);
      return;
    }
    api.aiProjectGeneration.usage()
      .then(setAiGenerationUsage)
      .catch(() => setAiGenerationUsage(null));
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (user?.emailVerified === false && user.role !== 'admin') {
      navigate('/app?tab=profile', { replace: true });
    }
  }, [authLoading, navigate, user]);

  // Snapshot of current visual settings for offscreen engine initialization
  const visualSettingsRef = useRef({
    layers: [...layers],
    transform: { ...DEFAULT_TRANSFORM },
    backgroundColor,
  });
  useEffect(() => {
    visualSettingsRef.current = { layers, transform, backgroundColor };
  }, [layers, transform, backgroundColor]);

  const { t } = useT();

  // Fetch server config once on mount to hydrate palette definitions
  useEffect(() => {
    api.config.get()
      .then(cfg => {
        initPalettes(cfg.palettes);
        setRenderPreflightCapabilities(cfg.renderPreflight);
      })
      .catch(() => {}); // silently use fallback
  }, []);

  useEffect(() => {
    if (!renderPreflightCapabilities) return;
    const maxFps = Math.max(1, Math.round(renderPreflightCapabilities.maxFps));
    if (serverExportFps > maxFps) {
      if (maxFps >= 120) setServerExportFps(120);
      else if (maxFps >= 60) setServerExportFps(60);
      else setServerExportFps(30);
    }
  }, [renderPreflightCapabilities, serverExportFps]);

  // Init audio manager
  useEffect(() => {
    const am = new AudioSourceManager();
    audioManagerRef.current = am;
    setAudioManager(am);

    const savedVolume = localStorage.getItem('ml_volume');
    if (savedVolume !== null) am.setVolume(parseFloat(savedVolume));

    am.on('statechange', (state) => {
      previewRunningRef.current = state.isPlaying;
      if (state.isPlaying) visualizerRef.current?.start();
      else visualizerRef.current?.stop();
      previewWorkerRef.current?.postMessage({ type: 'setRunning', running: state.isPlaying });
      setIsPlaying(state.isPlaying);
      currentTimeRef.current = state.currentTime;
      setDuration(state.duration);
      setSourceType(prev => {
        if (prev !== state.sourceType && state.sourceType !== 'file') {
          setTimelineMode(false);
        }
        return state.sourceType;
      });
    });
    am.on('timeupdate', (state) => {
      currentTimeRef.current = state.currentTime;
      visualizerRef.current?.setCurrentTime(state.currentTime);
    });
    am.on('ended', () => {
      if (loopRef.current) {
        am.seek(0);
        am.play();
      } else {
        setIsPlaying(false);
      }
    });

    return () => {
      am.destroy();
      audioManagerRef.current = null;
    };
  }, []);

  // Init visualizer once canvas is mounted
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    recorderRef.current = new VideoRecorder(canvas);

    const canUseWorkerPreview =
      typeof OffscreenCanvas !== 'undefined'
      && typeof createImageBitmap !== 'undefined'
      && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function';

    if (canUseWorkerPreview) {
      const displayCtx = canvas.getContext('2d');
      if (displayCtx) {
        displayCtx.imageSmoothingEnabled = true;
        displayCtx.imageSmoothingQuality = 'high';

        const worker = new VisualizerWorkerCtor();
        previewWorkerRef.current = worker;
        worker.onmessage = (event: MessageEvent<{ type: 'frame'; bitmap: ImageBitmap }>) => {
          if (event.data.type !== 'frame') return;
          const bitmap = event.data.bitmap;
          displayCtx.clearRect(0, 0, canvas.width, canvas.height);
          displayCtx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          worker.postMessage({ type: 'frameAck' });
        };

        const resize = () => {
          const size = computePreviewBufferSize(canvas, previewWidthRef.current);
          canvas.width = size.width;
          canvas.height = size.height;
          displayCtx.imageSmoothingEnabled = true;
          displayCtx.imageSmoothingQuality = 'high';
          canvas.style.width = `${canvas.parentElement?.getBoundingClientRect().width ?? size.width}px`;
          canvas.style.height = `${canvas.parentElement?.getBoundingClientRect().height ?? size.height}px`;
          worker.postMessage({ type: 'resize', ...size });
        };

        const size = computePreviewBufferSize(canvas, previewWidthRef.current);
        canvas.width = size.width;
        canvas.height = size.height;
        worker.postMessage({
          type: 'init',
          width: size.width,
          height: size.height,
          fps: 30,
          layers,
          transform,
          backgroundColor,
          sensitivity,
          smoothing,
          timelineMode,
          running: audioManagerRef.current?.getState().isPlaying ?? false,
        });
        resize();

        const ro = new ResizeObserver(resize);
        if (canvas.parentElement) ro.observe(canvas.parentElement);
        let lastAudioPost = 0;
        const pumpAudio = (timestamp: number) => {
          if (previewRunningRef.current && timestamp - lastAudioPost >= 1000 / 30) {
            lastAudioPost = timestamp;
            const data = audioManagerRef.current?.getAnalyser()?.getRawAudioData(30) ?? null;
            if (data) worker.postMessage({ type: 'audioData', data, currentTime: currentTimeRef.current });
          }
          previewAudioRafRef.current = requestAnimationFrame(pumpAudio);
        };
        previewAudioRafRef.current = requestAnimationFrame(pumpAudio);

        return () => {
          ro.disconnect();
          if (previewAudioRafRef.current !== null) cancelAnimationFrame(previewAudioRafRef.current);
          previewAudioRafRef.current = null;
          worker.postMessage({ type: 'stop' });
          worker.terminate();
          previewWorkerRef.current = null;
        };
      }
    }

    const viz = new VisualizerEngine(canvas);
    visualizerRef.current = viz;
    viz.setAudioDataSource(() => audioManagerRef.current?.getAnalyser()?.getRawAudioData(30) ?? null);
    viz.setAudioSettings(sensitivity, smoothing);
    viz.setRealtime(false);
    return () => { viz.destroy(); visualizerRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const liveInput = sourceType === 'microphone' || sourceType === 'display';
    visualizerRef.current?.setRealtime(isPlaying || liveInput);
  }, [isPlaying, sourceType]);

  // Sync visual settings to preview (worker or fallback engine) + recording worker
  useEffect(() => {
    visualizerRef.current?.setLayers(layers);
    previewWorkerRef.current?.postMessage({ type: 'setLayers', layers });
    recWorkerRef.current?.postMessage({ type: 'setLayers', layers });
  }, [layers]);
  useEffect(() => {
    visualizerRef.current?.setTransform(transform);
    previewWorkerRef.current?.postMessage({ type: 'setTransform', transform });
    recWorkerRef.current?.postMessage({ type: 'setTransform', transform });
  }, [transform]);
  useEffect(() => {
    visualizerRef.current?.setBackgroundColor(backgroundColor);
    previewWorkerRef.current?.postMessage({ type: 'setBackground', backgroundColor });
    recWorkerRef.current?.postMessage({ type: 'setBackground', backgroundColor });
  }, [backgroundColor]);
  useEffect(() => {
    previewWidthRef.current = previewWidth;
    visualizerRef.current?.setPreviewWidth(previewWidth);
    const canvas = canvasRef.current;
    if (canvas && previewWorkerRef.current) {
      const displayCtx = canvas.getContext('2d');
      const size = computePreviewBufferSize(canvas, previewWidth);
      canvas.width = size.width;
      canvas.height = size.height;
      if (displayCtx) {
        displayCtx.imageSmoothingEnabled = true;
        displayCtx.imageSmoothingQuality = 'high';
      }
      canvas.style.width = `${canvas.parentElement?.getBoundingClientRect().width ?? size.width}px`;
      canvas.style.height = `${canvas.parentElement?.getBoundingClientRect().height ?? size.height}px`;
      previewWorkerRef.current.postMessage({ type: 'resize', ...size });
    }
  }, [previewWidth]);
  useEffect(() => {
    visualizerRef.current?.setAudioSettings(sensitivity, smoothing);
    previewWorkerRef.current?.postMessage({ type: 'setAudioSettings', sensitivity, smoothing });
    recWorkerRef.current?.postMessage({ type: 'setAudioSettings', sensitivity, smoothing });
  }, [sensitivity, smoothing]);
  useEffect(() => {
    audioManagerRef.current?.setBeatMinLevel(beatMinLevel);
  }, [beatMinLevel]);
  useEffect(() => {
    visualizerRef.current?.setTimelineMode(timelineMode);
    previewWorkerRef.current?.postMessage({ type: 'setTimelineMode', timelineMode });
    recWorkerRef.current?.postMessage({ type: 'setTimelineMode', timelineMode });
  }, [timelineMode]);

  // ── Handlers ──────────────────────────────────────────────

  const handleFileLoad = useCallback(async (file: File) => {
    const am = audioManagerRef.current;
    if (!am) return;
    try {
      setIsMicActive(false);
      await am.loadFile(file);
      loadedFileRef.current = file;
      loadedUrlRef.current = null;
      loadedUrlTrackNameRef.current = '';
      pendingAudioUploadRef.current = file;
      markDirty();
      demoAudioUrl.current = null;
      setTrackName(file.name.replace(/\.[^/.]+$/, ''));
      setIsPlaying(false);
    } catch {
      showToast(t('failedToLoadAudio'));
    }
  }, [t, showToast, markDirty]);

  const restorePrimaryAudioSource = useCallback(async (
    am: AudioSourceManager,
    options?: { setTrackNameFromFile?: boolean; clearTrackNameIfNone?: boolean },
  ) => {
    const setTrackFromFile = options?.setTrackNameFromFile ?? false;
    const clearTrackNameIfNone = options?.clearTrackNameIfNone ?? false;
    if (loadedFileRef.current) {
      await am.loadFile(loadedFileRef.current);
      if (setTrackFromFile) {
        setTrackName(loadedFileRef.current.name.replace(/\.[^/.]+$/, ''));
      }
      return;
    }
    if (loadedUrlRef.current) {
      await am.loadUrl(loadedUrlRef.current);
      setTrackName(loadedUrlTrackNameRef.current);
      return;
    }
    const demoUrl = demoAudioUrl.current;
    if (demoUrl) {
      await am.loadUrl(demoUrl);
      setTrackName(t('demoTrackName'));
      return;
    }
    if (clearTrackNameIfNone) {
      setTrackName('');
    }
  }, [t]);

  const handleDisplayToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (sourceType === 'display') {
      await am.stopAll();
      const hadSourceBefore = Boolean(loadedFileRef.current || loadedUrlRef.current || demoAudioUrl.current);
      if (!hadSourceBefore) {
        const demoUrl = '/demo.mp3';
        demoAudioUrl.current = demoUrl;
        await am.loadUrl(demoUrl);
        if (!trackName) setTrackName(t('demoTrackName'));
        return;
      }
      await restorePrimaryAudioSource(am);
    } else {
      try {
        await am.startDisplayAudio();
      } catch (err: unknown) {
        if (err instanceof Error) {
          if (err.message === 'no_audio') {
            showToast(t('displayAudioNoTracks'));
          } else if (err.name !== 'NotAllowedError') {
            // NotAllowedError = user cancelled the dialog, no need for toast
            showToast(t('displayAudioFailed'));
          }
        }
      }
    }
  }, [sourceType, t, trackName, showToast, restorePrimaryAudioSource]);

  const handleMicToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (isMicActive) {
      await am.stopAll();
      setIsMicActive(false);
      await restorePrimaryAudioSource(am, { setTrackNameFromFile: true, clearTrackNameIfNone: true });
    } else {
      try {
        await am.startMicrophone();
        setIsMicActive(true);
      } catch {
        showToast(t('micDenied'));
      }
    }
  }, [isMicActive, t, showToast, restorePrimaryAudioSource]);

  const handlePlayPause = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (am.getState().isPlaying) {
      am.pause();
    } else if (am.getState().sourceType === 'none') {
      try {
        await am.loadUrl('/demo.mp3');
        demoAudioUrl.current = '/demo.mp3';
        setTrackName(t('demoTrackName'));
        am.play();
      } catch {
        // demo not available
      }
    } else {
      am.play();
    }
  }, [t]);

  const handleVolumeChange = useCallback((v: number) => {
    setIsMuted(false);
    audioManagerRef.current?.setVolume(v);
    setVolume(v);
    localStorage.setItem('ml_volume', String(v));
  }, []);

  const handleMuteToggle = useCallback(() => {
    setIsMuted(prev => {
      const nowMuted = !prev;
      audioManagerRef.current?.setVolume(nowMuted ? 0 : volume);
      return nowMuted;
    });
  }, [volume]);

  const handleLoopToggle = useCallback(() => {
    setLoop(l => !l);
  }, []);

  const handleSensitivityChange = useCallback((v: number) => {
    audioManagerRef.current?.setSensitivity(v);
    setSensitivity(v);
  }, []);

  const handleSmoothingChange = useCallback((v: number) => {
    audioManagerRef.current?.setSmoothing(v);
    setSmoothing(v);
  }, []);

  const handleBeatMinLevelChange = useCallback((v: number) => {
    audioManagerRef.current?.setBeatMinLevel(v);
    setBeatMinLevel(v);
  }, []);

  const handleTransformChange = useCallback((patch: Partial<EffectTransform>) => {
    setTransform(prev => ({ ...prev, ...patch }));
  }, []);

  const handleSeek = useCallback((time: number) => {
    audioManagerRef.current?.seek(time);
  }, []);

  const handleLayerAdd = useCallback((type: LayerKind = 'effect') => {
    setLayers(prev => [...prev, createLayerByType(type)]);
  }, []);

  const handleLayerTemplateApply = useCallback(async (templateSummary: { id: string }) => {
    try {
      const template = await api.layerTemplates.get(templateSummary.id);
      const clonedLayers = template.layers.map((layer) => {
        const next: Layer = {
          ...layer,
          id: crypto.randomUUID(),
          transform: layer.transform ?? { ...DEFAULT_TRANSFORM },
          visible: layer.visible ?? true,
          opacity: typeof layer.opacity === 'number' ? layer.opacity : 1,
          blendMode: layer.blendMode ?? 'source-over',
        };
        delete next.startTime;
        delete next.endTime;
        return next;
      });
      if (clonedLayers.length === 0) return;
      setLayers(prev => [...prev, ...clonedLayers]);
      setActiveLayerId(clonedLayers[clonedLayers.length - 1]?.id ?? null);
      markDirty();
    } catch {
      showToast(t('layerTemplateLoadFailed'), 'error');
    }
  }, [markDirty, showToast, t]);

  const handleLayerRemove = useCallback((id: string) => {
    setLayers(prev => prev.length > 1 ? prev.filter(l => l.id !== id) : prev);
  }, []);

  const handleLayerCopy = useCallback((layer: Layer) => {
    const layerCopy = { ...layer, id: crypto.randomUUID() };
    setLayers(prev => [...prev, layerCopy]);
  }, []);

  const handleLayerReorder = useCallback((from: number, to: number) => {
    setLayers(prev => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }, []);

  const handleLayerChange = useCallback((id: string, patch: Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> }) => {
    setLayers(prev => prev.map((l): Layer => {
      if (l.id !== id) return l;
      const next = { ...l, ...patch } as Layer;
      if (patch.transform) {
        next.transform = { ...(l.transform ?? DEFAULT_TRANSFORM), ...patch.transform };
      }
      return next;
    }));
  }, []);

  const activeLayer = useMemo(
    () => layers.find(l => l.id === activeLayerId) ?? null,
    [layers, activeLayerId],
  );

  const handleActiveLayerTransformChange = useCallback((patch: Partial<EffectTransform>) => {
    if (activeLayerId) handleLayerChange(activeLayerId, { transform: patch });
  }, [activeLayerId, handleLayerChange]);

  const handleActiveLayerChange = useCallback((patch: Partial<Layer>) => {
    if (activeLayerId) {
      handleLayerChange(activeLayerId, patch as Parameters<typeof handleLayerChange>[1]);
    }
  }, [activeLayerId, handleLayerChange]);

  const buildProjectSettings = useCallback((layersOverride?: Layer[]) => {
    const s = visualSettingsRef.current;
    return {
      layers: layersOverride ?? s.layers,
      transform: s.transform as Record<string, unknown>,
      backgroundColor,
      sensitivity,
      smoothing,
      beatMinLevel,
      aspectRatio,
      timelineMode,
    };
  }, [backgroundColor, sensitivity, smoothing, beatMinLevel, aspectRatio, timelineMode]);

  const stripInlineImages = useCallback((layersInput: Layer[]) => {
    return layersInput.map((layer) => {
      if (layer.layerType !== 'image') return layer;
      const url = typeof layer.imageDataUrl === 'string' ? layer.imageDataUrl : '';
      if (url.startsWith('data:') || url.startsWith('blob:')) {
        return { ...layer, imageDataUrl: undefined };
      }
      return layer;
    });
  }, []);

  const ensureProjectForSave = useCallback(async (name: string, settings: ReturnType<typeof buildProjectSettings>) => {
    if (currentProject?.id && !isDemoMode) return currentProject;
    const stripped = { ...settings, layers: stripInlineImages(settings.layers) };
    const created = await api.projects.create({ name, settings: stripped });
    setCurrentProject(created);
    setIsDemoMode(false);
    return created;
  }, [currentProject, isDemoMode, stripInlineImages]);

  const fileToDataUrl = useCallback((file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read_failed'));
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.readAsDataURL(file);
    });
  }, []);

  const handleImageUpload = useCallback(async (layerId: string, file: File, originalName: string) => {
    if (!user) {
      const dataUrl = await fileToDataUrl(file);
      handleLayerChange(layerId, {
        imageDataUrl: dataUrl,
        imageName: originalName,
      });
      return;
    }
    const baseSettings = buildProjectSettings();
    const project = await ensureProjectForSave(currentProject?.name ?? t('untitledProject'), baseSettings);
    const uploaded = await api.projects.uploadImage(project.id, file);
    handleLayerChange(layerId, {
      imageDataUrl: uploaded.imageUrl,
      imageName: uploaded.imageName ?? originalName,
    });
  }, [user, fileToDataUrl, buildProjectSettings, ensureProjectForSave, currentProject, t, handleLayerChange]);

  const resolveAudioFile = useCallback(async (): Promise<File | null> => {
    if (loadedFileRef.current) return loadedFileRef.current;
    if (loadedUrlRef.current) {
      const resp = await fetch(loadedUrlRef.current, { credentials: 'include' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      const name = loadedUrlTrackNameRef.current || 'audio';
      const mimeType = blob.type || resp.headers.get('content-type') || 'audio/mpeg';
      const ext = audioExtensionFromMime(mimeType);
      return new File([blob], `${name}.${ext}`, { type: mimeType });
    }
    if (demoAudioUrl.current) {
      const resp = await fetch(demoAudioUrl.current);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      return new File([blob], 'demo.mp3', { type: 'audio/mpeg' });
    }
    return null;
  }, []);

  const {
    isRecording,
    recDurationMs,
    handleExport,
    handleLocalExport,
    handleRecordToggle,
    renderSettings,
  } = useRenderAndRecording({
    user,
    projectId: currentProject?.id ?? null,
    canUseProjectAudioForRender: Boolean(
      currentProject?.id &&
      currentProject.audioFileName &&
      !pendingAudioUploadRef.current &&
      !demoAudioUrl.current
    ),
    projectName,
    untitledProjectName: t('untitledProject'),
    loginRequiredMessage: t('loginToSave'),
    showToast,
    notifyRenderStarted,
    notifyRenderFailed,
    setLocalRenderState,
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
    recordingWorkerRef: recWorkerRef,
  });

  const handleFullscreen = useCallback(() => {
    const wrapper = canvasRef.current?.parentElement;
    if (!document.fullscreenElement) {
      wrapper?.requestFullscreen().catch(err => console.error('Fullscreen failed:', err));
    } else {
      document.exitFullscreen();
    }
  }, []);

  const applyVisualSnapshot = useCallback((snapshot: VisualSnapshot) => {
    setLayers(snapshot.layers);
    setBackgroundColor(snapshot.backgroundColor);
    setSensitivity(snapshot.sensitivity);
    setSmoothing(snapshot.smoothing);
    setBeatMinLevel(snapshot.beatMinLevel);
    setAspectRatio(snapshot.aspectRatio);
    setTransform(snapshot.transform);
    audioManagerRef.current?.setSensitivity(snapshot.sensitivity);
    audioManagerRef.current?.setSmoothing(snapshot.smoothing);
    audioManagerRef.current?.setBeatMinLevel(snapshot.beatMinLevel);
  }, []);

  // Apply all settings from a loaded project to the visualizer
  const handleProjectLoad = useCallback(async (project: Project) => {
    const s = project.settings;
    if (Array.isArray(s.layers)) {
      const normalized = (s.layers as Layer[]).map((layer) => ({
        ...layer,
        transform: layer.transform ?? { ...DEFAULT_TRANSFORM },
        visible: layer.visible ?? true,
      }));
      applyVisualSnapshot({
        layers: normalized,
        backgroundColor: typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f',
        sensitivity: typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY,
        smoothing: typeof s.smoothing === 'number' && Number.isFinite(s.smoothing) ? s.smoothing : DEFAULT_AUDIO_SMOOTHING,
        beatMinLevel: typeof s.beatMinLevel === 'number' && Number.isFinite(s.beatMinLevel) ? s.beatMinLevel : DEFAULT_BEAT_MIN_LEVEL,
        aspectRatio: typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9',
        transform: { ...DEFAULT_TRANSFORM, ...(s.transform as Partial<EffectTransform>) },
      });
    } else {
      const loadedSensitivity = typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY;
      const loadedSmoothing = typeof s.smoothing === 'number' && Number.isFinite(s.smoothing) ? s.smoothing : DEFAULT_AUDIO_SMOOTHING;
      const loadedBeatMinLevel = typeof s.beatMinLevel === 'number' && Number.isFinite(s.beatMinLevel) ? s.beatMinLevel : DEFAULT_BEAT_MIN_LEVEL;
      setBackgroundColor(typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f');
      setSensitivity(loadedSensitivity);
      setSmoothing(loadedSmoothing);
      setBeatMinLevel(loadedBeatMinLevel);
      setAspectRatio(typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9');
      setTransform(prev => ({ ...prev, ...(s.transform as Partial<EffectTransform>) }));
      audioManagerRef.current?.setSensitivity(loadedSensitivity);
      audioManagerRef.current?.setSmoothing(loadedSmoothing);
      audioManagerRef.current?.setBeatMinLevel(loadedBeatMinLevel);
    }
    setTimelineMode(typeof s.timelineMode === 'boolean' ? s.timelineMode : false);
    setCurrentProject(project);
    resetForExternalState();
    // Restore audio from server if available
    pendingAudioUploadRef.current = null;
    loadedFileRef.current = null;
    loadedUrlRef.current = null;
    loadedUrlTrackNameRef.current = '';
    setIsProjectAudioLoading(false);
    if (project.audioFileName) {
      const am = audioManagerRef.current;
      if (am) {
        const url = project.audioUrl ?? `/api/projects/${project.id}/audio`;
        const name = project.audioFileName.replace(/\.[^/.]+$/, '');
        loadedUrlRef.current = url;
        loadedUrlTrackNameRef.current = name;
        setTrackName('');
        setIsProjectAudioLoading(true);
        void am.loadUrl(url)
          .then(() => {
            setTrackName(name);
            setIsPlaying(false);
          })
          .catch(() => {
            // Audio file unavailable - non-fatal
          })
          .finally(() => {
            setIsProjectAudioLoading(false);
          });
      }
    } else {
      demoAudioUrl.current = null;
      setTrackName('');
      setIsProjectAudioLoading(false);
    }
  }, [applyVisualSnapshot, resetForExternalState]);

  const handleProjectNavigate = useCallback(async (id: string) => {
    navigate(`/projects/${id}`);
    setIsProjectLoading(true);
    try {
      const project = await api.projects.get(id);
      await handleProjectLoad(project);
    } catch {
      navigate('/new', { replace: true });
    } finally {
      setIsProjectLoading(false);
    }
  }, [handleProjectLoad, navigate]);

  useProjectRouting({
    projectId,
    demoProjectId,
    authLoading,
    canEditDemoProject,
    user,
    currentProject,
    onProjectLoad: handleProjectLoad,
    onProjectLoadingChange: setIsProjectLoading,
    onDemoModeChange: setIsDemoMode,
    onProjectNameChange: setProjectName,
    navigate,
  });

  const uploadInlineImages = useInlineImageUpload(api.projects.uploadImage);

  const handleProjectSave = useCallback(async (name: string, options?: { awaitThumbnail?: boolean }): Promise<Project | null> => {
    if (!user) {
      showToast(t('loginToSave'));
      return null;
    }
    const baseSettings = buildProjectSettings();
    const project = await ensureProjectForSave(name, baseSettings);
    if (pendingAudioUploadRef.current) {
      await api.projects.uploadAudio(project.id, pendingAudioUploadRef.current);
      pendingAudioUploadRef.current = null;
    }
    const { layers: uploadedLayers, changed } = await uploadInlineImages(project.id, baseSettings.layers);
    if (changed) setLayers(uploadedLayers);
    const settings = buildProjectSettings(uploadedLayers);
    const updated = await api.projects.update(project.id, { name, settings });
    setCurrentProject(updated);
    markPristine();

    // Fire-and-forget thumbnail upload — non-blocking
    const snapshotPromise = visualizerRef.current?.snapshotAsync()
      ?? (canvasRef.current ? canvasSnapshot(canvasRef.current) : null);
    const thumbnailUpload = snapshotPromise
      ?.then(blob => api.projects.uploadThumbnail(project.id, blob))
      .catch(() => {});
    if (options?.awaitThumbnail && thumbnailUpload) {
      await thumbnailUpload;
    }
    return updated;
  }, [user, buildProjectSettings, ensureProjectForSave, uploadInlineImages, showToast, t, markPristine]);

  const handleAiProjectGenerate = useCallback(async () => {
    if (!user) {
      showToast(t('aiGenerationLoginRequired'), 'error');
      return;
    }
    if (sourceType !== 'file') {
      showToast(t('aiGenerationAudioRequired'), 'error');
      return;
    }
    if (aiGenerationUsage && (!aiGenerationUsage.configured || aiGenerationUsage.remaining <= 0)) {
      showToast(aiGenerationUsage.configured ? t('aiGenerationLimitExceeded') : t('aiGenerationUnavailable'), 'error');
      return;
    }
    if (layers.length > 0 && !window.confirm(t('aiGenerationConfirmReplace'))) return;

    setIsAiGenerating(true);
    setAiGenerationDebugReport(null);
    try {
      const baseSettings = buildProjectSettings();
      const project = await ensureProjectForSave(projectName || currentProject?.name || trackName || t('untitledProject'), baseSettings);
      if (pendingAudioUploadRef.current) {
        await api.projects.uploadAudio(project.id, pendingAudioUploadRef.current);
        pendingAudioUploadRef.current = null;
      }
      const result = await api.aiProjectGeneration.generate(project.id, 'Auto');
      const s = result.project.settings;
      applyVisualSnapshot({
        layers: Array.isArray(s.layers) ? s.layers : [],
        backgroundColor: typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f',
        sensitivity: typeof s.sensitivity === 'number' ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY,
        smoothing: typeof s.smoothing === 'number' ? s.smoothing : DEFAULT_AUDIO_SMOOTHING,
        beatMinLevel: typeof s.beatMinLevel === 'number' ? s.beatMinLevel : DEFAULT_BEAT_MIN_LEVEL,
        aspectRatio: typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9',
        transform: { ...DEFAULT_TRANSFORM, ...(s.transform as Partial<EffectTransform>) },
      });
      setTimelineMode(typeof s.timelineMode === 'boolean' ? s.timelineMode : true);
      setCurrentProject(result.project);
      setProjectName(result.project.name);
      setAiGenerationUsage(result.usage);
      setActiveLayerId(null);
      resetForExternalState();
      markPristine();
      if (user.role === 'admin' && result.debugReport) {
        setAiGenerationDebugReport(result.debugReport);
      }
      showToast(t('aiGenerationDone'), 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'AI_LLM_NOT_CONFIGURED' || message.includes('not configured')) {
        showToast(t('aiGenerationUnavailable'), 'error');
      } else if (message === 'AI_GENERATION_DAILY_LIMIT_EXCEEDED' || message.includes('limit')) {
        showToast(t('aiGenerationLimitExceeded'), 'error');
        api.aiProjectGeneration.usage().then(setAiGenerationUsage).catch(() => {});
      } else {
        showToast(t('aiGenerationFailed'), 'error');
      }
    } finally {
      setIsAiGenerating(false);
    }
  }, [
    aiGenerationUsage,
    applyVisualSnapshot,
    buildProjectSettings,
    currentProject?.name,
    ensureProjectForSave,
    layers.length,
    markPristine,
    projectName,
    resetForExternalState,
    showToast,
    sourceType,
    t,
    trackName,
    user,
  ]);

  const handleCreateLayerTemplate = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    try {
      const name = projectName || currentProject?.name || t('untitledProject');
      const saved = await handleProjectSave(name, { awaitThumbnail: true });
      const projectIdForTemplate = saved?.id ?? currentProject?.id;
      if (!projectIdForTemplate) return;
      await api.layerTemplates.createFromProject(projectIdForTemplate, saved?.name ?? name);
      showToast(t('layerTemplateSaved'), 'success');
    } catch {
      showToast(t('layerTemplateSaveFailed'), 'error');
    }
  }, [currentProject, handleProjectSave, projectName, showToast, t, user]);

  const handleToggleDemoProject = useCallback(async () => {
    if (!user || user.role !== 'admin' || !currentProject?.id) return;
    const updated = await api.projects.update(currentProject.id, {
      isDemoProject: !Boolean(currentProject.isDemoProject),
    });
    setCurrentProject(updated);
  }, [user, currentProject]);

  const handleAutoSave = useCallback(async () => {
    if (!isDirtyRef.current || !currentProject || !user || isDemoModeRef.current) return;
    if (debounceTimerRef.current) return; // user is still actively changing
    await handleProjectSave(projectName || currentProject.name);
  }, [currentProject, user, projectName, handleProjectSave]);

  const handleUndo = useCallback(() => {
    undo(applyVisualSnapshot);
  }, [undo, applyVisualSnapshot]);

  const handleRedo = useCallback(() => {
    redo(applyVisualSnapshot);
  }, [redo, applyVisualSnapshot]);

  const handleGlobalSave = useCallback(async () => {
    if (!user) return;
    await handleProjectSave(projectName || t('untitledProject'));
  }, [user, projectName, handleProjectSave, t]);

  const handleInvalidDrop = useCallback(() => {
    showToast(t('pleaseDropAudio'));
  }, [showToast, t]);

  const { isDragOver } = useAudioFileDrop({
    onAudioFileDrop: handleFileLoad,
    onInvalidFileDrop: handleInvalidDrop,
  });

  useEditorHotkeys({
    handlers: {
      handlePlayPause,
      handleFullscreen,
      handleRecordToggle,
      handleUndo,
      handleRedo,
      handleGlobalSave,
      handleAutoSave,
      handleLayerCopy,
      handleLayerRemove,
    },
    layers,
    activeLayerId,
    isDirtyRef,
  });

  const resetProjectContext = useCallback((options?: { navigateToNew?: boolean; replace?: boolean }) => {
    const stopAllPromise = audioManagerRef.current?.stopAll();
    if (stopAllPromise) {
      void stopAllPromise.catch(() => {});
    }
    loadedFileRef.current = null;
    loadedUrlRef.current = null;
    loadedUrlTrackNameRef.current = '';
    pendingAudioUploadRef.current = null;
    demoAudioUrl.current = null;
    setTrackName('');
    setIsPlaying(false);
    setIsMicActive(false);
    currentTimeRef.current = 0;
    setCurrentProject(null);
    setProjectName('');
    setIsDemoMode(false);
    setLayers([createDefaultSpectrumLayer()]);
    setBackgroundColor('#0a0a0f');
    setSensitivity(DEFAULT_AUDIO_SENSITIVITY);
    setSmoothing(DEFAULT_AUDIO_SMOOTHING);
    setBeatMinLevel(DEFAULT_BEAT_MIN_LEVEL);
    setAspectRatio('16:9');
    setTimelineMode(false);
    setTransform({ ...DEFAULT_TRANSFORM });
    setIsProjectAudioLoading(false);
    audioManagerRef.current?.setSensitivity(DEFAULT_AUDIO_SENSITIVITY);
    audioManagerRef.current?.setSmoothing(DEFAULT_AUDIO_SMOOTHING);
    audioManagerRef.current?.setBeatMinLevel(DEFAULT_BEAT_MIN_LEVEL);
    resetForExternalState();
    if (options?.navigateToNew) {
      navigate('/new', { replace: options.replace ?? false });
    }
  }, [navigate, resetForExternalState]);

  const handleProjectClear = useCallback(() => {
    resetProjectContext({ navigateToNew: true });
  }, [resetProjectContext]);

  useEffect(() => {
    if (authLoading || user || demoProjectId) return;
    if (projectId) {
      resetProjectContext({ navigateToNew: true, replace: true });
      return;
    }
    if (currentProject) {
      resetProjectContext();
    }
  }, [authLoading, user, projectId, demoProjectId, currentProject, resetProjectContext]);

  return (
    <div id="app">
      <TopBarSlot>
        <ProjectTopBarActions
          currentProject={currentProject}
          projectName={projectName}
          onProjectNameChange={setProjectName}
          onProjectNavigate={handleProjectNavigate}
          onProjectSave={handleProjectSave}
          onProjectClear={handleProjectClear}
          isDemo={isDemoMode}
          isRecording={isRecording}
          recDurationMs={recDurationMs}
          canToggleDemoProject={Boolean(user && user.role === 'admin' && currentProject?.id)}
          isPublishedDemo={Boolean(currentProject?.isDemoProject)}
          onToggleDemoProject={handleToggleDemoProject}
          canCreateLayerTemplate={Boolean(user && user.role === 'admin')}
          onCreateLayerTemplate={handleCreateLayerTemplate}
        />
      </TopBarSlot>
      <div id="main">
        <div className={`sidebar-wrapper sidebar-wrapper--left${leftSidebarOpen ? '' : ' closed'}`}>
          <Sidebar
            sourceType={sourceType}
            isMicActive={isMicActive}
            isRecording={isRecording}
            sensitivity={sensitivity}
            smoothing={smoothing}
            beatMinLevel={beatMinLevel}
            aspectRatio={aspectRatio}
            onFileLoad={handleFileLoad}
            onAiProjectGenerate={handleAiProjectGenerate}
            onMicToggle={handleMicToggle}
            onDisplayToggle={handleDisplayToggle}
            onSensitivityChange={handleSensitivityChange}
            onSmoothingChange={handleSmoothingChange}
            onBeatMinLevelChange={handleBeatMinLevelChange}
            backgroundColor={backgroundColor}
            onBackgroundColorChange={setBackgroundColor}
            onAspectRatioChange={setAspectRatio}
            transform={transform}
            onTransformChange={handleTransformChange}
            exportResolution={exportResolution}
            onExportResolutionChange={setExportResolution}
            recordFps={recordFps}
            onRecordFpsChange={setRecordFps}
            serverExportFps={serverExportFps}
            onServerExportFpsChange={setServerExportFps}
            recordQuality={recordQuality}
            onRecordQualityChange={setRecordQuality}
            onRecordToggle={handleRecordToggle}
            renderSettings={renderSettings}
            duration={duration}
            renderPreflightCapabilities={renderPreflightCapabilities}
            onExport={handleExport}
            onLocalExport={handleLocalExport}
            timelineMode={timelineMode}
            onTimelineModeChange={setTimelineMode}
            aiGenerationUsage={aiGenerationUsage}
            aiGenerationLoading={isAiGenerating}
            aiGenerationDisabledReason={
              !user
                ? t('aiGenerationLoginRequired')
                : sourceType !== 'file'
                  ? t('aiGenerationAudioRequired')
                  : aiGenerationUsage && !aiGenerationUsage.configured
                    ? t('aiGenerationUnavailable')
                    : aiGenerationUsage && aiGenerationUsage.remaining <= 0
                      ? t('aiGenerationLimitExceeded')
                      : null
            }
          />
        </div>
        <SidebarToggle
          side="left"
          isOpen={leftSidebarOpen}
          onToggle={toggleLeftSidebar}
          titleWhenOpen={t('hideLeftPanel')}
          titleWhenClosed={t('showLeftPanel')}
        />
        <div id="canvas-column">
          <CanvasArea
            canvasRef={canvasRef}
            isDragOver={isDragOver}
            aspectRatio={aspectRatio}
            globalTransform={transform}
            activeLayer={activeLayer}
            onActiveLayerTransformChange={handleActiveLayerTransformChange}
            onActiveLayerChange={handleActiveLayerChange}
          />
          <PlaybackPanels
            audioManager={audioManager}
            timelineMode={timelineMode}
            sourceType={sourceType}
            layers={layers}
            activeLayerId={activeLayerId}
            onLayerSelect={setActiveLayerId}
            onLayerChange={handleLayerChange}
            isPlaying={isPlaying}
            isAudioLoading={isProjectAudioLoading}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            loop={loop}
            trackName={trackName}
            previewWidth={previewWidth}
            onPlayPause={handlePlayPause}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onMuteToggle={handleMuteToggle}
            onLoopToggle={handleLoopToggle}
            onFullscreen={handleFullscreen}
            onPreviewWidthChange={setPreviewWidth}
          />
        </div>
        <SidebarToggle
          side="right"
          isOpen={rightSidebarOpen}
          onToggle={toggleRightSidebar}
          titleWhenOpen={t('hideRightPanel')}
          titleWhenClosed={t('showRightPanel')}
        />
        <div className={`sidebar-wrapper sidebar-wrapper--right${rightSidebarOpen ? '' : ' closed'}`}>
          <LayersSidebar
            layers={layers}
            globalSensitivity={sensitivity}
            globalSmoothing={smoothing}
            userRole={user?.role ?? 'user'}
            activeLayerId={activeLayerId}
            onLayerSelect={setActiveLayerId}
            onLayerAdd={handleLayerAdd}
            onLayerTemplateAdd={() => setLayerTemplatePickerOpen(true)}
            onLayerRemove={handleLayerRemove}
            onLayerCopy={handleLayerCopy}
            onLayerChange={handleLayerChange}
            onLayerReorder={handleLayerReorder}
            onImageUpload={handleImageUpload}
          />
        </div>
        {isProjectLoading && (
          <Loader variant="overlay" label={t('loading')} />
        )}
        {layerTemplatePickerOpen && (
          <LayerTemplatePickerModal
            onClose={() => setLayerTemplatePickerOpen(false)}
            onSelect={handleLayerTemplateApply}
          />
        )}
        {aiGenerationDebugReport && user?.role === 'admin' && (
          <Modal
            title="AI generation debug report"
            className="ai-debug-modal"
            onClose={() => setAiGenerationDebugReport(null)}
          >
            <div className="ai-debug-summary">
              <span>Model: {aiGenerationDebugReport.llm.model}</span>
              <span>Status: {aiGenerationDebugReport.llm.responseStatus}</span>
              <span>Duration: {aiGenerationDebugReport.llm.durationMs} ms</span>
            </div>
            <button
              type="button"
              className="btn-right ai-debug-copy"
              onClick={() => {
                navigator.clipboard
                  .writeText(JSON.stringify(aiGenerationDebugReport, null, 2))
                  .then(() => showToast('AI debug report copied', 'success'))
                  .catch(() => showToast('Could not copy AI debug report', 'error'));
              }}
            >
              Copy JSON
            </button>
            <pre className="ai-debug-pre">
              {JSON.stringify(compactAiDebugReport(aiGenerationDebugReport), null, 2)}
            </pre>
          </Modal>
        )}
      </div>
    </div>
  );
}


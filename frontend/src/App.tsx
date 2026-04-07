import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { triggerDownload } from './utils/download.js';
import { AudioSourceManager } from './audio/AudioSourceManager.js';
import { VisualizerEngine } from './visualizer/VisualizerEngine.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './visualizer/transform.js';
import { initPalettes } from './visualizer/palettes.js';
import { VideoRecorder } from './recorder/VideoRecorder.js';
import type { AudioSourceType } from './audio/types.js';
import { useT } from './i18n/index.js';
import Sidebar from './components/Sidebar.js';
import LayersSidebar from './components/LayersSidebar.js';
import PlayerBar from './components/PlayerBar.js';
import CanvasArea, { parseRatio, type AspectRatio, type PreviewWidth } from './components/CanvasArea.js';
import VisualizerWorkerCtor from './visualizer/VisualizerWorker?worker';
import { useAuth } from './auth/AuthContext.js';
import { api, type Project, type RenderSettings, type Layer } from './api/client.js';
import { startOfflineRender } from './offline/OfflineRenderer.js';
import HotkeysModal from './components/HotkeysModal.js';
import { useToast } from './components/Toast.js';
import ProjectTopBarActions from './components/ProjectTopBarActions.js';
import { TopBarSlot } from './components/TopBarSlotContext.js';
import LayerTimeline from './components/LayerTimeline.js';

export type ExportResolution = 'screen' | '720p' | '1080p' | '1440p' | '4k';
export type RecordFps = 30 | 60;
export type ServerExportFps = 30 | 60 | 120;
export type RecordQuality = 'auto' | 'high' | 'ultra';

type VisualSnapshot = {
  layers: Layer[];
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  aspectRatio: AspectRatio;
  transform: EffectTransform;
};

const HISTORY_MAX = 50;
export type RenderJobState =
  | { phase: 'idle' }
  | { phase: 'queued'; jobId: string; queuePosition: number }
  | { phase: 'rendering'; jobId: string; progress: number }
  | { phase: 'done'; jobId: string }
  | { phase: 'error'; jobId: string; message: string };

export type LocalRenderState =
  | { phase: 'idle' }
  | { phase: 'rendering'; framesEncoded: number; totalFrames: number }
  | { phase: 'done' }
  | { phase: 'error'; message: string };

const RESOLUTION_HEIGHTS: Partial<Record<ExportResolution, number>> = {
  '720p': 720, '1080p': 1080, '1440p': 1440, '4k': 2160,
};
// Bitrates in bps per resolution × quality
const QUALITY_BITRATES: Record<ExportResolution, Record<Exclude<RecordQuality, 'auto'>, number>> = {
  'screen': { high: 8_000_000,  ultra: 16_000_000 },
  '720p':   { high: 8_000_000,  ultra: 16_000_000 },
  '1080p':  { high: 16_000_000, ultra: 32_000_000 },
  '1440p':  { high: 24_000_000, ultra: 48_000_000 },
  '4k':     { high: 40_000_000, ultra: 80_000_000 },
};

export default function App() {
  const { showToast } = useToast();
  const { projectId } = useParams<{ projectId: string }>();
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
  const recorderRef = useRef<VideoRecorder | null>(null);         // display canvas recorder (screen mode)
  const activeRecorderRef = useRef<VideoRecorder | null>(null);   // whichever recorder is active
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recWorkerRef = useRef<Worker | null>(null);
  const recAudioIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const renderPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const loopRef = useRef(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recDurationMs, setRecDurationMs] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [trackName, setTrackName] = useState('');
  const [sourceType, setSourceType] = useState<AudioSourceType>('none');
  const [isDragOver, setIsDragOver] = useState(false);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(() => localStorage.getItem('sidebar-left') !== 'false');
  const [rightSidebarOpen, setRightSidebarOpen] = useState(() => localStorage.getItem('sidebar-right') !== 'false');
  // Visual settings
  const [layers, setLayers] = useState<Layer[]>([
    { id: 'default', layerType: 'effect', effect: 'spectrum', palette: 'neon', opacity: 1, blendMode: 'source-over', transform: { ...DEFAULT_TRANSFORM }, visible: true },
  ]);
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('ml_volume');
    return saved !== null ? parseFloat(saved) : 1;
  });
  const [sensitivity, setSensitivity] = useState(1);
  const [smoothing, setSmoothing] = useState(0.8);
  const [backgroundColor, setBackgroundColor] = useState('#0a0a0f');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>(1280);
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
  const [showHotkeysModal, setShowHotkeysModal] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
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

  const urlProjectAttemptedRef = useRef(false);

  // Undo history
  const historyRef = useRef<VisualSnapshot[]>([
    { layers, backgroundColor, sensitivity, smoothing, aspectRatio, transform },
  ]);
  const historyIdxRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDirtyRef = useRef(false);
  const isFirstDebounceRef = useRef(true);

  // Server-side render job (survives mode switches)
  const [renderState, setRenderState] = useState<RenderJobState>({ phase: 'idle' });
  const [localRenderState, setLocalRenderState] = useState<LocalRenderState>({ phase: 'idle' });

  const { user, loading: authLoading } = useAuth();

  // Snapshot of current visual settings for offscreen engine initialization
  const visualSettingsRef = useRef({
    layers: [...layers],
    transform: { ...DEFAULT_TRANSFORM },
    backgroundColor,
  });
  useEffect(() => {
    visualSettingsRef.current = { layers, transform, backgroundColor };
  }, [layers, transform, backgroundColor]);

  // Push a debounced snapshot to undo history on every visual change
  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const snapshot: VisualSnapshot = { layers, backgroundColor, sensitivity, smoothing, aspectRatio, transform };
      const h = historyRef.current;
      const idx = historyIdxRef.current;
      const last = h[idx];
      if (!(last &&
        last.layers === snapshot.layers &&
        last.backgroundColor === snapshot.backgroundColor &&
        last.sensitivity === snapshot.sensitivity &&
        last.smoothing === snapshot.smoothing &&
        last.aspectRatio === snapshot.aspectRatio &&
        last.transform === snapshot.transform
      )) {
        h.splice(idx + 1);
        h.push(snapshot);
        if (h.length > HISTORY_MAX) h.splice(0, h.length - HISTORY_MAX);
        historyIdxRef.current = h.length - 1;
      }
      if (!isFirstDebounceRef.current) {
        isDirtyRef.current = true;
      } else {
        isFirstDebounceRef.current = false;
      }
    }, 400);
  }, [layers, backgroundColor, sensitivity, smoothing, aspectRatio, transform]);

  const { t } = useT();

  // Fetch server config once on mount to hydrate palette definitions
  useEffect(() => {
    api.config.get()
      .then(cfg => initPalettes(cfg.palettes))
      .catch(() => {}); // silently use fallback
  }, []);

  // Init audio manager
  useEffect(() => {
    const am = new AudioSourceManager();
    audioManagerRef.current = am;

    const savedVolume = localStorage.getItem('ml_volume');
    if (savedVolume !== null) am.setVolume(parseFloat(savedVolume));

    am.on('statechange', (state) => {
      setIsPlaying(state.isPlaying);
      setCurrentTime(state.currentTime);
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
      setCurrentTime(state.currentTime);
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

    return () => { am.destroy(); };
  }, []);

  // Init visualizer once canvas is mounted
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    recorderRef.current = new VideoRecorder(canvas);

    const viz = new VisualizerEngine(canvas);
    visualizerRef.current = viz;
    viz.setAudioDataSource(() => audioManagerRef.current?.getAnalyser()?.getAudioData(30) ?? null);
    viz.start();
    return () => { viz.destroy(); visualizerRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    visualizerRef.current?.setPreviewWidth(previewWidth);
  }, [previewWidth]);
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
      isDirtyRef.current = true;
      demoAudioUrl.current = null;
      setTrackName(file.name.replace(/\.[^/.]+$/, ''));
      setIsPlaying(false);
    } catch {
      showToast(t('failedToLoadAudio'));
    }
  }, [t, showToast]);

  const handleDisplayToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (sourceType === 'display') {
      await am.stopAll();
      if (loadedFileRef.current) {
        await am.loadFile(loadedFileRef.current);
      } else if (loadedUrlRef.current) {
        await am.loadUrl(loadedUrlRef.current);
        setTrackName(loadedUrlTrackNameRef.current);
      } else {
        const demoUrl = demoAudioUrl.current ?? '/demo.mp3';
        demoAudioUrl.current = demoUrl;
        await am.loadUrl(demoUrl);
        if (!trackName) setTrackName(t('demoTrackName'));
      }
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
  }, [sourceType, t, trackName]);

  const handleMicToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (isMicActive) {
      await am.stopAll();
      setIsMicActive(false);
      if (loadedFileRef.current) {
        await am.loadFile(loadedFileRef.current);
        setTrackName(loadedFileRef.current.name.replace(/\.[^/.]+$/, ''));
      } else if (loadedUrlRef.current) {
        await am.loadUrl(loadedUrlRef.current);
        setTrackName(loadedUrlTrackNameRef.current);
      } else if (demoAudioUrl.current) {
        await am.loadUrl(demoAudioUrl.current);
        setTrackName(t('demoTrackName'));
      } else {
        setTrackName('');
      }
    } else {
      try {
        await am.startMicrophone();
        setIsMicActive(true);
      } catch {
        showToast(t('micDenied'));
      }
    }
  }, [isMicActive, t, showToast]);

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
    audioManagerRef.current?.setVolume(v);
    setVolume(v);
    localStorage.setItem('ml_volume', String(v));
  }, []);

  const handleSensitivityChange = useCallback((v: number) => {
    audioManagerRef.current?.setSensitivity(v);
    setSensitivity(v);
  }, []);

  const handleSmoothingChange = useCallback((v: number) => {
    audioManagerRef.current?.setSmoothing(v);
    setSmoothing(v);
  }, []);

  const handleSeek = useCallback((time: number) => {
    audioManagerRef.current?.seek(time);
  }, []);

  const handleLayerAdd = useCallback((type: 'effect' | 'image' | 'text' = 'effect') => {
    setLayers(prev => {
            const base = { id: crypto.randomUUID(), opacity: 1, transform: { ...DEFAULT_TRANSFORM }, visible: true };
      if (type === 'image') {
        return [...prev, { ...base, layerType: 'image' as const, blendMode: 'source-over', fit: 'contain' as const, pulse: false, pulseIntensity: 0.3 }];
      }
      if (type === 'text') {
        return [...prev, { ...base, layerType: 'text' as const, blendMode: 'source-over', text: 'Text', fontFamily: 'Arial', fontSize: 64, fontWeight: 'normal' as const, textColor: '#ffffff', textAlign: 'center' as const, pulse: false, pulseIntensity: 0.3 }];
      }
      return [...prev, { ...base, layerType: 'effect' as const, blendMode: 'source-over', effect: 'spectrum', palette: 'neon' }];
    });
  }, []);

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

  const buildProjectSettings = useCallback((layersOverride?: Layer[]) => {
    const s = visualSettingsRef.current;
    return {
      layers: layersOverride ?? s.layers,
      transform: s.transform as Record<string, unknown>,
      backgroundColor,
      sensitivity,
      smoothing,
      aspectRatio,
      timelineMode,
    };
  }, [backgroundColor, sensitivity, smoothing, aspectRatio, timelineMode]);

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
      return new File([blob], `${name}.mp3`, { type: blob.type || 'audio/mpeg' });
    }
    if (demoAudioUrl.current) {
      const resp = await fetch(demoAudioUrl.current);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      return new File([blob], 'demo.mp3', { type: 'audio/mpeg' });
    }
    return null;
  }, []);

  const startRenderPolling = useCallback((jobId: string) => {
    const poll = async () => {
      if (renderPollRef.current === null) return;
      try {
        const result = await api.render.status(jobId);
        if (renderPollRef.current === null) return;
        if (result.status === 'done') {
          renderPollRef.current = null;
          localStorage.setItem('ml_render_job', `done:${jobId}`);
          triggerDownload(api.render.downloadUrl(jobId), `visiomuson-export-${Date.now()}.mp4`);
          setRenderState({ phase: 'done', jobId });
          setTimeout(() => {
            localStorage.removeItem('ml_render_job');
            setRenderState(prev => prev.phase === 'done' ? { phase: 'idle' } : prev);
          }, 10_000);
        } else if (result.status === 'error') {
          renderPollRef.current = null;
          localStorage.removeItem('ml_render_job');
          setRenderState({ phase: 'error', jobId, message: result.error ?? 'Export failed' });
        } else if (result.status === 'queued') {
          setRenderState({ phase: 'queued', jobId, queuePosition: result.queuePosition ?? 1 });
          renderPollRef.current = setTimeout(poll, 2000) as unknown as ReturnType<typeof setInterval>;
        } else {
          setRenderState({ phase: 'rendering', jobId, progress: result.progress ?? 0 });
          renderPollRef.current = setTimeout(poll, 1000) as unknown as ReturnType<typeof setInterval>;
        }
      } catch (err) {
        if (renderPollRef.current === null) return;
        // Job not found on server → terminal, clear state
        if (err instanceof Error && err.message === 'Job not found') {
          renderPollRef.current = null;
          localStorage.removeItem('ml_render_job');
          setRenderState({ phase: 'error', jobId, message: 'Export failed' });
        } else {
          // Transient network error → retry in 3s, keep localStorage
          renderPollRef.current = setTimeout(poll, 3000) as unknown as ReturnType<typeof setInterval>;
        }
      }
    };
    renderPollRef.current = setTimeout(poll, 1000) as unknown as ReturnType<typeof setInterval>;
  }, []);

  const handleExport = useCallback(async (settings: RenderSettings) => {
    if (!user) {
      showToast(t('loginToSave'));
      return;
    }
    const file = await resolveAudioFile();
    if (!file) return;
    if (renderPollRef.current !== null) clearTimeout(renderPollRef.current);
    setRenderState({ phase: 'rendering', jobId: '', progress: 0 });
    try {
      const { jobId } = await api.render.start(file, settings);
      localStorage.setItem('ml_render_job', jobId);
      setRenderState({ phase: 'rendering', jobId, progress: 0 });
      startRenderPolling(jobId);
    } catch (err) {
      setRenderState({ phase: 'error', jobId: '', message: err instanceof Error ? err.message : 'Export failed' });
    }
  }, [user, resolveAudioFile, startRenderPolling, showToast, t]);

  const handleRenderReset = useCallback(() => {
    if (renderPollRef.current !== null) { clearTimeout(renderPollRef.current); renderPollRef.current = null; }
    localStorage.removeItem('ml_render_job');
    setRenderState({ phase: 'idle' });
  }, []);

  const handleCancelRender = useCallback(() => {
    const state = renderState;
    if (state.phase !== 'queued' && state.phase !== 'rendering') return;
    if (renderPollRef.current !== null) { clearTimeout(renderPollRef.current); renderPollRef.current = null; }
    localStorage.removeItem('ml_render_job');
    setRenderState({ phase: 'idle' });
    api.render.cancel(state.jobId).catch(() => {});
  }, [renderState]);

  // Restore in-progress render job after page refresh
  useEffect(() => {
    const saved = localStorage.getItem('ml_render_job');
    if (!saved) return;

    // Already downloaded — show done banner without re-downloading
    if (saved.startsWith('done:')) {
      const jobId = saved.slice(5);
      setRenderState({ phase: 'done', jobId });
      setTimeout(() => {
        localStorage.removeItem('ml_render_job');
        setRenderState(prev => prev.phase === 'done' ? { phase: 'idle' } : prev);
      }, 10_000);
      return;
    }

    // Cancellation token: Strict Mode runs this effect twice; the first run is
    // cancelled by its cleanup, only the second (real) run proceeds.
    let cancelled = false;
    const savedJobId = saved;
    api.render.status(savedJobId).then(result => {
      if (cancelled) return;
      if (result.status === 'done') {
        localStorage.setItem('ml_render_job', `done:${savedJobId}`);
        triggerDownload(api.render.downloadUrl(savedJobId), `visiomuson-export-${Date.now()}.mp4`);
        setRenderState({ phase: 'done', jobId: savedJobId });
        setTimeout(() => {
          localStorage.removeItem('ml_render_job');
          setRenderState(prev => prev.phase === 'done' ? { phase: 'idle' } : prev);
        }, 10_000);
      } else if (result.status === 'error') {
        localStorage.removeItem('ml_render_job');
      } else if (result.status === 'queued') {
        setRenderState({ phase: 'queued', jobId: savedJobId, queuePosition: result.queuePosition ?? 1 });
        startRenderPolling(savedJobId);
      } else {
        setRenderState({ phase: 'rendering', jobId: savedJobId, progress: result.progress ?? 0 });
        startRenderPolling(savedJobId);
      }
    }).catch((err) => {
      if (cancelled) return;
      if (err instanceof Error && err.message === 'Job not found') {
        localStorage.removeItem('ml_render_job');
      }
    });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLocalExport = useCallback(async (fps: number, removeWatermark: boolean) => {
    const file = await resolveAudioFile();
    if (!file) return;
    const bitrate = recordQuality === 'ultra'
      ? (QUALITY_BITRATES[exportResolution]?.ultra ?? 16_000_000)
      : (QUALITY_BITRATES[exportResolution]?.high ?? 8_000_000);
    const resH = RESOLUTION_HEIGHTS[exportResolution] ?? 1080;
    const ar = parseRatio(aspectRatio) ?? [16, 9];
    const resW = Math.round(resH * ar[0] / ar[1]);
    const w = resW % 2 === 0 ? resW : resW - 1;
    const h = resH % 2 === 0 ? resH : resH - 1;
    const visibleLayers = layers.filter(l => l.visible !== false);
    setLocalRenderState({ phase: 'rendering', framesEncoded: 0, totalFrames: 0 });
    startOfflineRender(
      file,
      { layers: visibleLayers, transform, backgroundColor, sensitivity, smoothing, width: w, height: h, fps, videoBitrate: bitrate, removeWatermark, timelineMode },
      {
        onProgress: (framesEncoded, totalFrames) => {
          setLocalRenderState({ phase: 'rendering', framesEncoded, totalFrames });
        },
        onComplete: (blob) => {
          const url = URL.createObjectURL(blob);
          triggerDownload(url, `visiomuson-${Date.now()}.webm`);
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          setLocalRenderState({ phase: 'done' });
          setTimeout(() => setLocalRenderState({ phase: 'idle' }), 8000);
        },
        onError: (message) => {
          setLocalRenderState({ phase: 'error', message });
        },
      },
    );
  }, [resolveAudioFile, layers, transform, backgroundColor, sensitivity, smoothing, exportResolution, aspectRatio, recordQuality, timelineMode]);

  const startRecording = useCallback(() => {
    const am = audioManagerRef.current;
    const targetH = RESOLUTION_HEIGHTS[exportResolution];
    const bitrate = recordQuality !== 'auto'
      ? QUALITY_BITRATES[exportResolution][recordQuality]
      : undefined;

    let recorder: VideoRecorder;
    let videoStream: MediaStream | undefined;

    if (targetH) {
      // High-res: render in Web Worker with OffscreenCanvas — display canvas untouched
      const ar = parseRatio(aspectRatio) ?? [16, 9];
      const targetW = Math.round(targetH * ar[0] / ar[1]);
      const offCanvas = document.createElement('canvas');
      offCanvas.width = targetW;
      offCanvas.height = targetH;

      // Must capture stream BEFORE transferring canvas control to worker
      videoStream = offCanvas.captureStream(recordFps);

      const offscreen = offCanvas.transferControlToOffscreen();
      const worker = new VisualizerWorkerCtor();
      const s = visualSettingsRef.current;
      worker.postMessage(
        { type: 'init', canvas: offscreen, width: targetW, height: targetH,
          fps: recordFps, layers: s.layers, transform: s.transform, backgroundColor: s.backgroundColor,
          timelineMode: timelineModeRef.current },
        [offscreen],
      );
      recWorkerRef.current = worker;

      // Forward audio data to worker at recording fps
      const interval = setInterval(() => {
        const data = audioManagerRef.current?.getAnalyser()?.getAudioData(recordFps);
        if (data) recWorkerRef.current?.postMessage({ type: 'audioData', data, currentTime: currentTimeRef.current });
      }, Math.floor(1000 / recordFps));
      recAudioIntervalRef.current = interval;

      recorder = new VideoRecorder(offCanvas);
    } else {
      // Screen resolution: capture from display canvas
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
  }, [exportResolution, aspectRatio, recordFps, recordQuality]);

  const stopRecording = useCallback(async () => {
    const recorder = activeRecorderRef.current ?? recorderRef.current;
    if (!recorder) return;
    if (recTimerRef.current !== null) { clearInterval(recTimerRef.current); recTimerRef.current = null; }
    try {
      const result = await recorder.stop();
      setIsRecording(false);
      setRecDurationMs(0);
      if (recordAudioDestRef.current) {
        audioManagerRef.current?.getAnalyser()?.analyser.disconnect(recordAudioDestRef.current);
        recordAudioDestRef.current = null;
      }
      // Clean up worker and audio forwarding interval
      if (recAudioIntervalRef.current !== null) {
        clearInterval(recAudioIntervalRef.current);
        recAudioIntervalRef.current = null;
      }
      recWorkerRef.current?.postMessage({ type: 'stop' });
      recWorkerRef.current?.terminate();
      recWorkerRef.current = null;
      activeRecorderRef.current = null;
      const ext = result.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(result.blob);
      triggerDownload(url, `visiomuson-${Date.now()}.${ext}`);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) { console.error('Recording failed:', err); }
  }, []);

  const handleRecordToggle = useCallback(() => {
    const active = activeRecorderRef.current ?? recorderRef.current;
    if (active?.getState() === 'recording') { stopRecording(); } else { startRecording(); }
  }, [startRecording, stopRecording]);

  const handleFullscreen = useCallback(() => {
    const wrapper = canvasRef.current?.parentElement;
    if (!document.fullscreenElement) {
      wrapper?.requestFullscreen().catch(err => console.error('Fullscreen failed:', err));
    } else {
      document.exitFullscreen();
    }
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
      setLayers(normalized);
    }
    setBackgroundColor(typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f');
    setSensitivity(s.sensitivity);
    setSmoothing(s.smoothing);
    // Merge transform fields safely — unknown keys are ignored
    setTransform(prev => ({ ...prev, ...(s.transform as Partial<EffectTransform>) }));
    setAspectRatio(typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9');
    setTimelineMode(typeof s.timelineMode === 'boolean' ? s.timelineMode : false);
    audioManagerRef.current?.setSensitivity(s.sensitivity);
    audioManagerRef.current?.setSmoothing(s.smoothing);
    setCurrentProject(project);
    historyRef.current = [];
    historyIdxRef.current = 0;
    isDirtyRef.current = false;
    isFirstDebounceRef.current = true;
    // Restore audio from server if available
    pendingAudioUploadRef.current = null;
    loadedFileRef.current = null;
    loadedUrlRef.current = null;
    loadedUrlTrackNameRef.current = '';
    if (project.audioFileName) {
      try {
        const am = audioManagerRef.current;
        if (am) {
          const url = `/api/projects/${project.id}/audio`;
          const name = project.audioFileName.replace(/\.[^/.]+$/, '');
          await am.loadUrl(url);
          loadedUrlRef.current = url;
          loadedUrlTrackNameRef.current = name;
          setTrackName(name);
          setIsPlaying(false);
        }
      } catch {
        // Audio file unavailable — non-fatal
      }
    } else {
      demoAudioUrl.current = null;
      setTrackName('');
    }
  }, []);

  const handleProjectNavigate = useCallback(async (id: string) => {
    navigate(`/projects/${id}`);
    try {
      const project = await api.projects.get(id);
      await handleProjectLoad(project);
    } catch {
      navigate('/new', { replace: true });
    }
  }, [handleProjectLoad, navigate]);

  // Keep projectName in sync when project loads/clears externally
  useEffect(() => {
    setProjectName(currentProject?.name ?? '');
  }, [currentProject]);

  // Keep browser URL in sync with the currently open project
  useEffect(() => {
    if (!currentProject) return;
    const path = `/projects/${currentProject.id}`;
    if (window.location.pathname !== path) {
      navigate(path, { replace: true });
    }
  }, [currentProject, navigate]);

  // Auto-load project from URL after auth resolves
  useEffect(() => {
    if (!projectId || urlProjectAttemptedRef.current) return;

    // Demo is public — load immediately, no auth needed
    if (projectId === 'demo') {
      urlProjectAttemptedRef.current = true;
      api.projects.get('demo')
        .then(project => { handleProjectLoad(project); setIsDemoMode(true); })
        .catch(() => navigate('/new', { replace: true }));
      return;
    }

    if (authLoading) return;
    if (!user) return;
    urlProjectAttemptedRef.current = true;
    api.projects.get(projectId)
      .then(project => handleProjectLoad(project))
      .catch(() => navigate('/new', { replace: true }));
  }, [authLoading, user, projectId, handleProjectLoad, navigate]);

  const dataUrlToFile = useCallback(async (dataUrl: string, name: string) => {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || 'application/octet-stream' });
  }, []);

  const uploadInlineImages = useCallback(async (projectId: string, layersInput: Layer[]) => {
    let changed = false;
    const next: Layer[] = [];
    for (const layer of layersInput) {
      if (layer.layerType !== 'image' || !layer.imageDataUrl) {
        next.push(layer);
        continue;
      }
      const url = layer.imageDataUrl;
      if (!url.startsWith('data:') && !url.startsWith('blob:')) {
        next.push(layer);
        continue;
      }
      const fileName = layer.imageName ?? `image-${layer.id}.png`;
      const file = await dataUrlToFile(url, fileName);
      const uploaded = await api.projects.uploadImage(projectId, file);
      next.push({
        ...layer,
        imageDataUrl: uploaded.imageUrl,
        imageName: uploaded.imageName ?? layer.imageName,
      });
      changed = true;
    }
    return { layers: next, changed };
  }, [dataUrlToFile]);

  const handleProjectSave = useCallback(async (name: string) => {
    if (!user) {
      showToast(t('loginToSave'));
      return;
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
    isDirtyRef.current = false;

    // Fire-and-forget thumbnail upload — non-blocking
    visualizerRef.current?.snapshotAsync()
      .then(blob => api.projects.uploadThumbnail(project.id, blob))
      .catch(() => {});
  }, [user, buildProjectSettings, ensureProjectForSave, uploadInlineImages, showToast, t]);

  const handleAutoSave = useCallback(async () => {
    if (!isDirtyRef.current || !currentProject || !user || isDemoModeRef.current) return;
    if (debounceTimerRef.current) return; // user is still actively changing
    await handleProjectSave(projectName || currentProject.name);
  }, [currentProject, user, projectName, handleProjectSave]);

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    const idx = historyIdxRef.current;
    if (idx < 1) return;
    historyIdxRef.current = idx - 1;
    const prev = h[idx - 1];
    setLayers(prev.layers);
    setBackgroundColor(prev.backgroundColor);
    setSensitivity(prev.sensitivity);
    setSmoothing(prev.smoothing);
    setAspectRatio(prev.aspectRatio);
    setTransform(prev.transform);
    audioManagerRef.current?.setSensitivity(prev.sensitivity);
    audioManagerRef.current?.setSmoothing(prev.smoothing);
  }, []);

  const handleRedo = useCallback(() => {
    const h = historyRef.current;
    const idx = historyIdxRef.current;
    if (idx >= h.length - 1) return;
    historyIdxRef.current = idx + 1;
    const next = h[idx + 1];
    setLayers(next.layers);
    setBackgroundColor(next.backgroundColor);
    setSensitivity(next.sensitivity);
    setSmoothing(next.smoothing);
    setAspectRatio(next.aspectRatio);
    setTransform(next.transform);
    audioManagerRef.current?.setSensitivity(next.sensitivity);
    audioManagerRef.current?.setSmoothing(next.smoothing);
  }, []);

  const handleGlobalSave = useCallback(async () => {
    if (!user) return;
    await handleProjectSave(projectName || t('untitledProject'));
  }, [user, projectName, handleProjectSave, t]);

  // Stable ref trick for keyboard handler (avoids stale closures)
  const handlersRef = useRef({ handlePlayPause, handleFullscreen, handleRecordToggle, handleUndo, handleRedo, handleGlobalSave, handleAutoSave, handleLayerCopy, handleLayerRemove });
  const activeLayerRef = useRef<{ layers: Layer[]; activeLayerId: string | null }>({ layers, activeLayerId });
  useEffect(() => {
    handlersRef.current = { handlePlayPause, handleFullscreen, handleRecordToggle, handleUndo, handleRedo, handleGlobalSave, handleAutoSave, handleLayerCopy, handleLayerRemove };
  });
  useEffect(() => {
    activeLayerRef.current = { layers, activeLayerId };
  }, [layers, activeLayerId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isInputFocused = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
      const h = handlersRef.current;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault();
        h.handleGlobalSave();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        h.handleUndo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
        e.preventDefault();
        h.handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
        e.preventDefault();
        const { layers: ls, activeLayerId: aid } = activeLayerRef.current;
        const layer = ls.find(l => l.id === aid);
        if (layer) h.handleLayerCopy(layer);
        return;
      }

      if (isInputFocused) return;

      switch (e.code) {
        case 'Space': e.preventDefault(); h.handlePlayPause(); break;
        case 'KeyF': h.handleFullscreen(); break;
        case 'KeyR': h.handleRecordToggle(); break;
        case 'Delete': {
          const { layers: ls, activeLayerId: aid } = activeLayerRef.current;
          if (aid && ls.length > 1) h.handleLayerRemove(aid);
          break;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-save every 3s if dirty and project exists
  useEffect(() => {
    const interval = setInterval(() => {
      handlersRef.current.handleAutoSave();
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Block page unload if there are unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Drag and drop
  useEffect(() => {
    let dragCounter = 0;
    const isFileDrag = (e: DragEvent) => {
      const types = Array.from(e.dataTransfer?.types ?? []);
      return types.includes('Files');
    };
    const onDragEnter = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragCounter++;
      setIsDragOver(true);
    };
    const onDragLeave = () => {
      if (dragCounter <= 0) return;
      dragCounter--;
      if (dragCounter <= 0) { dragCounter = 0; setIsDragOver(false); }
    };
    const onDragOver = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      e.preventDefault(); dragCounter = 0; setIsDragOver(false);
      const file = e.dataTransfer?.files[0];
      if (file?.type.startsWith('audio/')) { handleFileLoad(file); }
      else if (file) { showToast(t('pleaseDropAudio')); }
    };
    document.addEventListener('dragenter', onDragEnter);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragenter', onDragEnter);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [handleFileLoad, t]);

  const renderResH = RESOLUTION_HEIGHTS[exportResolution] ?? 1080;
  const renderAr = parseRatio(aspectRatio) ?? [16, 9];
  const renderResW = Math.round(renderResH * renderAr[0] / renderAr[1]);
  const renderW = renderResW % 2 === 0 ? renderResW : renderResW - 1;
  const renderH = renderResH % 2 === 0 ? renderResH : renderResH - 1;
  const renderLayers = layers.filter(layer => layer.visible !== false);

  const serverVideoBitrate = recordQuality !== 'auto'
    ? (QUALITY_BITRATES[exportResolution]?.[recordQuality] ?? 8_000_000)
    : 8_000_000;

  const renderSettings: RenderSettings = {
    layers: renderLayers,
    transform: transform as unknown as Record<string, unknown>,
    backgroundColor,
    sensitivity,
    smoothing,
    resolution: exportResolution,
    fps: serverExportFps,
    quality: recordQuality,
    videoBitrate: serverVideoBitrate,
    width: renderW,
    height: renderH,
    timelineMode,
  };

  const handleProjectClear = () => {
    setCurrentProject(null);
    setProjectName('');
    setIsDemoMode(false);
    setLayers([{ id: 'default', layerType: 'effect', effect: 'spectrum', palette: 'neon', opacity: 1, blendMode: 'source-over', transform: { ...DEFAULT_TRANSFORM }, visible: true }]);
    setBackgroundColor('#0a0a0f');
    setSensitivity(1);
    setSmoothing(0.8);
    setAspectRatio('16:9');
    setTimelineMode(false);
    setTransform({ ...DEFAULT_TRANSFORM });
    audioManagerRef.current?.setSensitivity(1);
    audioManagerRef.current?.setSmoothing(0.8);
    historyRef.current = [];
    isDirtyRef.current = false;
    isFirstDebounceRef.current = true;
    navigate('/new');
  };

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
          renderState={renderState}
          isDemo={isDemoMode}
          isRecording={isRecording}
          recDurationMs={recDurationMs}
        />
      </TopBarSlot>
      {showHotkeysModal && (
        <HotkeysModal onClose={() => setShowHotkeysModal(false)} />
      )}
      <div id="main">
        <div className={`sidebar-wrapper sidebar-wrapper--left${leftSidebarOpen ? '' : ' closed'}`}>
          <Sidebar
            sourceType={sourceType}
            isMicActive={isMicActive}
            isRecording={isRecording}
            sensitivity={sensitivity}
            smoothing={smoothing}
            aspectRatio={aspectRatio}
            onFileLoad={handleFileLoad}
            onMicToggle={handleMicToggle}
            onDisplayToggle={handleDisplayToggle}
            onSensitivityChange={handleSensitivityChange}
            onSmoothingChange={handleSmoothingChange}
            backgroundColor={backgroundColor}
            onBackgroundColorChange={setBackgroundColor}
            onAspectRatioChange={setAspectRatio}
            transform={transform}
            onTransformChange={(t) => setTransform(prev => ({ ...prev, ...t }))}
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
            renderState={renderState}
            onExport={handleExport}
            onRenderReset={handleRenderReset}
            onCancelRender={handleCancelRender}
            localRenderState={localRenderState}
            onLocalExport={handleLocalExport}
            timelineMode={timelineMode}
            onTimelineModeChange={setTimelineMode}
          />
        </div>
        <button
          className="sidebar-toggle sidebar-toggle--left"
          onClick={() => setLeftSidebarOpen(o => { const n = !o; localStorage.setItem('sidebar-left', String(n)); return n; })}
          title={leftSidebarOpen ? t('hideLeftPanel') : t('showLeftPanel')}
        >
          {leftSidebarOpen ? <ChevronLeft size={11} /> : <ChevronRight size={11} />}
        </button>
        <div id="canvas-column">
          <CanvasArea
            canvasRef={canvasRef}
            isDragOver={isDragOver}
            aspectRatio={aspectRatio}
            globalTransform={transform}
            activeLayer={layers.find(l => l.id === activeLayerId) ?? null}
            onActiveLayerTransformChange={(patch) => activeLayerId && handleLayerChange(activeLayerId, { transform: patch })}
            onActiveLayerChange={(patch) => activeLayerId && handleLayerChange(activeLayerId, patch as Parameters<typeof handleLayerChange>[1])}
          />
          {timelineMode && sourceType === 'file' && (
            <LayerTimeline
              layers={layers}
              activeLayerId={activeLayerId}
              onLayerSelect={setActiveLayerId}
              onLayerChange={(id, patch) => handleLayerChange(id, patch)}
              currentTime={currentTime}
              duration={duration}
              onSeek={handleSeek}
            />
          )}
          <PlayerBar
            isPlaying={isPlaying}
            isFileLoaded={sourceType === 'file' || sourceType === 'none'}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            loop={loop}
            trackName={trackName}
            previewWidth={previewWidth}
            onPlayPause={handlePlayPause}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onLoopToggle={() => setLoop(l => !l)}
            onFullscreen={handleFullscreen}
            onPreviewWidthChange={setPreviewWidth}
            onShowHotkeys={() => setShowHotkeysModal(true)}
          />
        </div>
        <button
          className="sidebar-toggle sidebar-toggle--right"
          onClick={() => setRightSidebarOpen(o => { const n = !o; localStorage.setItem('sidebar-right', String(n)); return n; })}
          title={rightSidebarOpen ? t('hideRightPanel') : t('showRightPanel')}
        >
          {rightSidebarOpen ? <ChevronRight size={11} /> : <ChevronLeft size={11} />}
        </button>
        <div className={`sidebar-wrapper sidebar-wrapper--right${rightSidebarOpen ? '' : ' closed'}`}>
          <LayersSidebar
            layers={layers}
            activeLayerId={activeLayerId}
            onLayerSelect={setActiveLayerId}
            onLayerAdd={handleLayerAdd}
            onLayerRemove={handleLayerRemove}
            onLayerCopy={handleLayerCopy}
            onLayerChange={handleLayerChange}
            onLayerReorder={handleLayerReorder}
            onImageUpload={handleImageUpload}
          />
        </div>
      </div>
    </div>
  );
}



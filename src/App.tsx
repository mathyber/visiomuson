import { useState, useEffect, useRef, useCallback } from 'react';
import { AudioSourceManager } from './audio/AudioSourceManager.js';
import { VisualizerEngine } from './visualizer/VisualizerEngine.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './visualizer/transform.js';
import { initPalettes } from './visualizer/palettes.js';
import { VideoRecorder } from './recorder/VideoRecorder.js';
import type { AudioSourceType } from './audio/types.js';
import { useT } from './i18n/index.js';
import Sidebar, { type AppMode } from './components/Sidebar.js';
import TopBar from './components/TopBar.js';
import PlayerBar from './components/PlayerBar.js';
import CanvasArea, { parseRatio, type AspectRatio } from './components/CanvasArea.js';
import VisualizerWorkerCtor from './visualizer/VisualizerWorker?worker';
import { startOfflineRender } from './offline/OfflineRenderer.js';
import { useAuth } from './auth/AuthContext.js';
import { api, type Project, type RenderSettings, type Layer } from './api/client.js';
import AuthModal from './components/AuthModal.js';

export type ExportResolution = 'screen' | '720p' | '1080p' | '1440p' | '4k';
export type RecordFps = 30 | 60;
export type RecordQuality = 'auto' | 'high' | 'ultra';
export type RenderJobState =
  | { phase: 'idle' }
  | { phase: 'rendering'; jobId: string; progress: number }
  | { phase: 'done'; jobId: string }
  | { phase: 'error'; jobId: string; message: string };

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
  // Imperative refs — audio engine lives outside React
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedFileRef = useRef<File | null>(null);
  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const visualizerRef = useRef<VisualizerEngine | null>(null);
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
  // Visual settings
  const [layers, setLayers] = useState<Layer[]>([
    { id: 'default', layerType: 'effect', effect: 'spectrum', palette: 'neon', opacity: 1, blendMode: 'source-over', transform: { ...DEFAULT_TRANSFORM } },
  ]);
  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('ml_volume');
    return saved !== null ? parseFloat(saved) : 1;
  });
  const [sensitivity, setSensitivity] = useState(1);
  const [smoothing, setSmoothing] = useState(0.8);
  const [backgroundColor, setBackgroundColor] = useState('#0a0a0f');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [transform, setTransform] = useState<EffectTransform>({ ...DEFAULT_TRANSFORM });
  const [exportResolution, setExportResolution] = useState<ExportResolution>('1080p');
  const [recordFps, setRecordFps] = useState<RecordFps>(60);
  const [recordQuality, setRecordQuality] = useState<RecordQuality>('high');
  const [loop, setLoop] = useState(false);
  // keep ref in sync so the ended handler (created once) reads current value
  useEffect(() => { loopRef.current = loop; }, [loop]);

  // Mode
  const [mode, setMode] = useState<AppMode>('live');

  // Project mode
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Server-side render job (survives mode switches)
  const [renderState, setRenderState] = useState<RenderJobState>({ phase: 'idle' });

  const { user } = useAuth();

  type OfflineState =
    | { status: 'rendering'; framesEncoded: number; totalFrames: number }
    | { status: 'complete' }
    | { status: 'error'; message: string };
  const [offlineState, setOfflineState] = useState<OfflineState | null>(null);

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
      setDuration(state.duration);
      setSourceType(state.sourceType);
    });
    am.on('timeupdate', (state) => { setCurrentTime(state.currentTime); });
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

    const viz = new VisualizerEngine(canvas);
    visualizerRef.current = viz;
    viz.setAudioDataSource(() => {
      const analyser = audioManagerRef.current?.getAnalyser();
      return analyser ? analyser.getAudioData() : null;
    });
    viz.start();
    recorderRef.current = new VideoRecorder(canvas);

    return () => { viz.destroy(); };
  }, []);

  // Sync visual settings to display engine + worker (if active)
  useEffect(() => {
    visualizerRef.current?.setLayers(layers);
    recWorkerRef.current?.postMessage({ type: 'setLayers', layers });
  }, [layers]);
  useEffect(() => {
    visualizerRef.current?.setTransform(transform);
    recWorkerRef.current?.postMessage({ type: 'setTransform', transform });
  }, [transform]);
  useEffect(() => {
    visualizerRef.current?.setBackgroundColor(backgroundColor);
    recWorkerRef.current?.postMessage({ type: 'setBackground', backgroundColor });
  }, [backgroundColor]);

  // ── Handlers ──────────────────────────────────────────────

  const handleFileLoad = useCallback(async (file: File) => {
    const am = audioManagerRef.current;
    if (!am) return;
    try {
      setIsMicActive(false);
      await am.loadFile(file);
      loadedFileRef.current = file;
      setTrackName(file.name.replace(/\.[^/.]+$/, ''));
      setIsPlaying(false);
    } catch {
      alert(t('failedToLoadAudio'));
    }
  }, [t]);

  const handleDisplayToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (sourceType === 'display') {
      await am.stopAll();
    } else {
      try {
        await am.startDisplayAudio();
      } catch (err: unknown) {
        if (err instanceof Error) {
          if (err.message === 'no_audio') {
            alert(t('displayAudioNoTracks'));
          } else if (err.name !== 'NotAllowedError') {
            // NotAllowedError = user cancelled the dialog, no need for alert
            alert(t('displayAudioFailed'));
          }
        }
      }
    }
  }, [sourceType, t]);

  const handleMicToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (isMicActive) {
      await am.stopAll();
      setIsMicActive(false);
      setTrackName('');
    } else {
      try {
        await am.startMicrophone();
        setIsMicActive(true);
      } catch {
        alert(t('micDenied'));
      }
    }
  }, [isMicActive, t]);

  const handlePlayPause = useCallback(() => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (am.getState().isPlaying) { am.pause(); } else { am.play(); }
  }, []);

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

  const handleLayerAdd = useCallback((type: 'effect' | 'image' = 'effect') => {
    setLayers(prev => {
      if (prev.length >= 4) return prev;
      const base = { id: crypto.randomUUID(), opacity: 0.8, transform: { ...DEFAULT_TRANSFORM } };
      if (type === 'image') {
        return [...prev, { ...base, layerType: 'image' as const, blendMode: 'source-over', fit: 'contain' as const, pulse: false, pulseIntensity: 0.3 }];
      }
      return [...prev, { ...base, layerType: 'effect' as const, blendMode: 'screen', effect: 'spectrum', palette: 'neon' }];
    });
  }, []);

  const handleLayerRemove = useCallback((id: string) => {
    setLayers(prev => prev.length > 1 ? prev.filter(l => l.id !== id) : prev);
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

  const handleExport = useCallback(async (settings: RenderSettings) => {
    const file = loadedFileRef.current;
    if (!file) return;
    if (renderPollRef.current !== null) clearInterval(renderPollRef.current);
    setRenderState({ phase: 'rendering', jobId: '', progress: 0 });
    try {
      const { jobId } = await api.render.start(file, settings);
      setRenderState({ phase: 'rendering', jobId, progress: 0 });
      renderPollRef.current = setInterval(async () => {
        try {
          const result = await api.render.status(jobId);
          if (result.status === 'done') {
            clearInterval(renderPollRef.current!);
            renderPollRef.current = null;
            const a = document.createElement('a');
            a.href = api.render.downloadUrl(jobId);
            a.download = `musiclights-export-${Date.now()}.webm`;
            a.click();
            setRenderState({ phase: 'done', jobId });
            setTimeout(() => setRenderState({ phase: 'idle' }), 10_000);
          } else if (result.status === 'error') {
            clearInterval(renderPollRef.current!);
            renderPollRef.current = null;
            setRenderState({ phase: 'error', jobId, message: result.error ?? 'Export failed' });
          } else {
            setRenderState({ phase: 'rendering', jobId, progress: result.progress ?? 0 });
          }
        } catch {
          clearInterval(renderPollRef.current!);
          renderPollRef.current = null;
          setRenderState({ phase: 'error', jobId, message: 'Export failed' });
        }
      }, 1000);
    } catch (err) {
      setRenderState({ phase: 'error', jobId: '', message: err instanceof Error ? err.message : 'Export failed' });
    }
  }, []);

  const handleRenderReset = useCallback(() => {
    if (renderPollRef.current !== null) { clearInterval(renderPollRef.current); renderPollRef.current = null; }
    setRenderState({ phase: 'idle' });
  }, []);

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
          fps: recordFps, layers: s.layers, transform: s.transform, backgroundColor: s.backgroundColor },
        [offscreen],
      );
      recWorkerRef.current = worker;

      // Forward audio data to worker at recording fps
      const interval = setInterval(() => {
        const data = audioManagerRef.current?.getAnalyser()?.getAudioData();
        if (data) recWorkerRef.current?.postMessage({ type: 'audioData', data });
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
      const a = document.createElement('a');
      a.href = url;
      a.download = `musiclights-${Date.now()}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) { console.error('Recording failed:', err); }
  }, []);

  const handleOfflineExport = useCallback(() => {
    const file = loadedFileRef.current;
    if (!file) return;
    const ar = parseRatio(aspectRatio) ?? [16, 9];
    const canvas = canvasRef.current;
    const rawH = RESOLUTION_HEIGHTS[exportResolution] ?? canvas?.height ?? 1080;
    const rawW = RESOLUTION_HEIGHTS[exportResolution]
      ? Math.round(rawH * ar[0] / ar[1])
      : (canvas?.width ?? Math.round(rawH * ar[0] / ar[1]));
    // Video codecs require even dimensions
    const targetW = rawW % 2 === 0 ? rawW : rawW - 1;
    const targetH = rawH % 2 === 0 ? rawH : rawH - 1;
    const bitrate = recordQuality !== 'auto'
      ? QUALITY_BITRATES[exportResolution][recordQuality]
      : QUALITY_BITRATES[exportResolution]['high'];
    const s = visualSettingsRef.current;

    setOfflineState({ status: 'rendering', framesEncoded: 0, totalFrames: 0 });

    startOfflineRender(file, {
      layers: s.layers, transform: s.transform,
      backgroundColor,
      sensitivity, smoothing,
      width: targetW, height: targetH,
      fps: recordFps, videoBitrate: bitrate,
    }, {
      onProgress: (framesEncoded, totalFrames) => {
        setOfflineState({ status: 'rendering', framesEncoded, totalFrames });
      },
      onComplete: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `musiclights-export-${Date.now()}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        setOfflineState({ status: 'complete' });
      },
      onError: (message) => {
        setOfflineState({ status: 'error', message });
      },
    });
  }, [aspectRatio, exportResolution, recordFps, recordQuality, sensitivity, smoothing]);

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
  const handleProjectLoad = useCallback((project: Project) => {
    const s = project.settings;
    if (Array.isArray(s.layers)) {
      const normalized = (s.layers as Layer[]).map((layer) => ({
        ...layer,
        transform: layer.transform ?? { ...DEFAULT_TRANSFORM },
      }));
      setLayers(normalized);
    }
    setBackgroundColor(typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f');
    setSensitivity(s.sensitivity);
    setSmoothing(s.smoothing);
    // Merge transform fields safely — unknown keys are ignored
    setTransform(prev => ({ ...prev, ...(s.transform as Partial<EffectTransform>) }));
    setAspectRatio(typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9');
    audioManagerRef.current?.setSensitivity(s.sensitivity);
    audioManagerRef.current?.setSmoothing(s.smoothing);
    setCurrentProject(project);
  }, []);

  const handleProjectSave = useCallback(async (name: string) => {
    const s = visualSettingsRef.current;
    const settings = {
      layers: s.layers,
      transform: s.transform as Record<string, unknown>,
      backgroundColor,
      sensitivity,
      smoothing,
      aspectRatio,
    };
    if (currentProject?.id) {
      const updated = await api.projects.update(currentProject.id, { name, settings });
      setCurrentProject(updated);
    } else {
      const created = await api.projects.create({ name, settings });
      setCurrentProject(created);
    }
  }, [currentProject, sensitivity, smoothing, aspectRatio, backgroundColor]);

  // Opens the auth modal — only called when the user is a guest and wants to log in
  const handleAuthRequest = useCallback(() => {
    setShowAuthModal(true);
  }, []);

  // Ensure project-mode export never uses "screen" resolution
  useEffect(() => {
    if (mode === 'project' && exportResolution === 'screen') {
      setExportResolution('1080p');
    }
  }, [mode, exportResolution]);

  // Stable ref trick for keyboard handler (avoids stale closures)
  const handlersRef = useRef({ handlePlayPause, handleFullscreen, handleRecordToggle, layers, handleLayerChange });
  useEffect(() => {
    handlersRef.current = { handlePlayPause, handleFullscreen, handleRecordToggle, layers, handleLayerChange };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const h = handlersRef.current;
      switch (e.code) {
        case 'Space': e.preventDefault(); h.handlePlayPause(); break;
        case 'KeyF': h.handleFullscreen(); break;
        case 'KeyR': h.handleRecordToggle(); break;
        case 'Digit1': h.handleLayerChange(h.layers[0]?.id ?? '', { effect: 'spectrum' }); break;
        case 'Digit2': h.handleLayerChange(h.layers[0]?.id ?? '', { effect: 'waveform' }); break;
        case 'Digit3': h.handleLayerChange(h.layers[0]?.id ?? '', { effect: 'circular' }); break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Drag and drop
  useEffect(() => {
    let dragCounter = 0;
    const onDragEnter = (e: DragEvent) => { e.preventDefault(); dragCounter++; setIsDragOver(true); };
    const onDragLeave = () => { dragCounter--; if (dragCounter <= 0) { dragCounter = 0; setIsDragOver(false); } };
    const onDragOver = (e: DragEvent) => { e.preventDefault(); };
    const onDrop = (e: DragEvent) => {
      e.preventDefault(); dragCounter = 0; setIsDragOver(false);
      const file = e.dataTransfer?.files[0];
      if (file?.type.startsWith('audio/')) { handleFileLoad(file); }
      else if (file) { alert(t('pleaseDropAudio')); }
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

  const renderSettings: RenderSettings = {
    layers,
    transform: transform as unknown as Record<string, unknown>,
    backgroundColor,
    sensitivity,
    smoothing,
    resolution: exportResolution,
    fps: recordFps,
    quality: recordQuality,
    width: renderW,
    height: renderH,
  };

  // Match preview render resolution to export settings in project mode
  useEffect(() => {
    const viz = visualizerRef.current;
    if (!viz) return;
    if (mode === 'project') {
      viz.setFixedSize({ width: renderW, height: renderH });
    } else {
      viz.setFixedSize(null);
    }
  }, [mode, renderW, renderH]);

  return (
    <div id="app">
      {offlineState && (

        <div className="offline-overlay">
          <div className="offline-modal">
            <div className="offline-modal-title">{t('exportOffline')}</div>
            {offlineState.status === 'rendering' && (
              <>
                <div className="offline-modal-info">
                  {t('exportRendering')} {offlineState.framesEncoded} / {offlineState.totalFrames}
                </div>
                {offlineState.totalFrames > 0 && (
                  <div className="offline-progress-bar">
                    <div
                      className="offline-progress-fill"
                      style={{ width: `${Math.round(offlineState.framesEncoded / offlineState.totalFrames * 100)}%` }}
                    />
                  </div>
                )}
              </>
            )}
            {offlineState.status === 'complete' && (
              <div className="offline-modal-info">{t('exportComplete')}</div>
            )}
            {offlineState.status === 'error' && (
              <>
                <div className="offline-modal-error">{t('exportFailed')}</div>
                <div className="offline-modal-error-msg">{offlineState.message}</div>
              </>
            )}
            {offlineState.status !== 'rendering' && (
              <button className="btn-full" onClick={() => setOfflineState(null)}>{t('exportClose')}</button>
            )}
          </div>
        </div>
      )}

      {showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}

      <TopBar
        mode={mode}
        onModeChange={setMode}
        user={user}
        onAuthRequest={handleAuthRequest}
        currentProject={currentProject}
        onProjectLoad={handleProjectLoad}
        onProjectSave={handleProjectSave}
        onProjectClear={() => {
          setCurrentProject(null);
          setLayers([{ id: 'default', layerType: 'effect', effect: 'spectrum', palette: 'neon', opacity: 1, blendMode: 'source-over', transform: { ...DEFAULT_TRANSFORM } }]);
          setBackgroundColor('#0a0a0f');
          setSensitivity(1);
          setSmoothing(0.8);
          setAspectRatio('16:9');
          setTransform({ ...DEFAULT_TRANSFORM });
          audioManagerRef.current?.setSensitivity(1);
          audioManagerRef.current?.setSmoothing(0.8);
        }}
        renderState={renderState}
      />
      <div id="main">
        <Sidebar
          sourceType={sourceType}
          isMicActive={isMicActive}
          isRecording={isRecording}
          recDurationMs={recDurationMs}
          layers={layers}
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
          onLayerAdd={handleLayerAdd}
          onLayerRemove={handleLayerRemove}
          onLayerChange={handleLayerChange}
          onLayerReorder={handleLayerReorder}
          onAspectRatioChange={setAspectRatio}
          transform={transform}
          onTransformChange={(t) => setTransform(prev => ({ ...prev, ...t }))}
          exportResolution={exportResolution}
          onExportResolutionChange={setExportResolution}
          recordFps={recordFps}
          onRecordFpsChange={setRecordFps}
          recordQuality={recordQuality}
          onRecordQualityChange={setRecordQuality}
          onRecordToggle={handleRecordToggle}
          isOfflineRendering={offlineState?.status === 'rendering'}
          onOfflineExport={handleOfflineExport}
          mode={mode}
          renderSettings={renderSettings}
          renderState={renderState}
          onExport={handleExport}
          onRenderReset={handleRenderReset}
        />
        <div id="canvas-column">
          <CanvasArea
            canvasRef={canvasRef}
            isDragOver={isDragOver}
            aspectRatio={aspectRatio}
          />
          <PlayerBar
            isPlaying={isPlaying}
            isFileLoaded={sourceType === 'file'}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            loop={loop}
            trackName={trackName}
            onPlayPause={handlePlayPause}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onLoopToggle={() => setLoop(l => !l)}
            onFullscreen={handleFullscreen}
          />
        </div>
      </div>
    </div>
  );
}

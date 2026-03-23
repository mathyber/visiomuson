import { useState, useEffect, useRef, useCallback } from 'react';
import { AudioSourceManager } from './audio/AudioSourceManager.js';
import { VisualizerEngine, DEFAULT_TRANSFORM, type EffectName, type EffectTransform } from './visualizer/VisualizerEngine.js';
import type { PaletteName } from './visualizer/palettes.js';
import { VideoRecorder } from './recorder/VideoRecorder.js';
import type { AudioSourceType } from './audio/types.js';
import { useT } from './i18n/index.js';
import Sidebar from './components/Sidebar.js';
import CanvasArea, { parseRatio, type AspectRatio } from './components/CanvasArea.js';

export type ExportResolution = 'screen' | '720p' | '1080p' | '1440p' | '4k';
const RESOLUTION_HEIGHTS: Partial<Record<ExportResolution, number>> = {
  '720p': 720, '1080p': 1080, '1440p': 1440, '4k': 2160,
};

export default function App() {
  // Imperative refs — audio engine lives outside React
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const visualizerRef = useRef<VisualizerEngine | null>(null);
  const recorderRef = useRef<VideoRecorder | null>(null);         // display canvas recorder (screen mode)
  const recVisualizerRef = useRef<VisualizerEngine | null>(null); // offscreen engine (high-res mode)
  const activeRecorderRef = useRef<VideoRecorder | null>(null);   // whichever recorder is active
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
  const [effect, setEffect] = useState<EffectName>('spectrum');
  const [palette, setPalette] = useState<PaletteName>('neon');
  const [volume, setVolume] = useState(1);
  const [sensitivity, setSensitivity] = useState(1);
  const [smoothing, setSmoothing] = useState(0.8);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [transform, setTransform] = useState<EffectTransform>({ ...DEFAULT_TRANSFORM });
  const [exportResolution, setExportResolution] = useState<ExportResolution>('1080p');

  // Snapshot of current visual settings for offscreen engine initialization
  const visualSettingsRef = useRef({ effect: 'spectrum' as EffectName, palette: 'neon' as PaletteName, transform: { ...DEFAULT_TRANSFORM } });
  useEffect(() => {
    visualSettingsRef.current = { effect, palette, transform };
  }, [effect, palette, transform]);

  const { t } = useT();

  // Init audio manager
  useEffect(() => {
    const am = new AudioSourceManager();
    audioManagerRef.current = am;

    am.on('statechange', (state) => {
      setIsPlaying(state.isPlaying);
      setCurrentTime(state.currentTime);
      setDuration(state.duration);
      setSourceType(state.sourceType);
    });
    am.on('timeupdate', (state) => { setCurrentTime(state.currentTime); });
    am.on('ended', () => { setIsPlaying(false); });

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

  // Sync visual settings to display engine + offscreen recording engine (if active)
  useEffect(() => { visualizerRef.current?.setEffect(effect); recVisualizerRef.current?.setEffect(effect); }, [effect]);
  useEffect(() => { visualizerRef.current?.setPalette(palette); recVisualizerRef.current?.setPalette(palette); }, [palette]);
  useEffect(() => { visualizerRef.current?.setTransform(transform); recVisualizerRef.current?.setTransform(transform); }, [transform]);

  // ── Handlers ──────────────────────────────────────────────

  const handleFileLoad = useCallback(async (file: File) => {
    const am = audioManagerRef.current;
    if (!am) return;
    try {
      setIsMicActive(false);
      await am.loadFile(file);
      setTrackName(file.name.replace(/\.[^/.]+$/, ''));
      setIsPlaying(false);
    } catch {
      alert(t('failedToLoadAudio'));
    }
  }, [t]);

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

  const startRecording = useCallback(() => {
    const am = audioManagerRef.current;
    const targetH = RESOLUTION_HEIGHTS[exportResolution];

    let recorder: VideoRecorder;
    if (targetH) {
      // High-res: render into a detached offscreen canvas, display canvas is untouched
      const ar = parseRatio(aspectRatio) ?? [16, 9];
      const targetW = Math.round(targetH * ar[0] / ar[1]);
      const offCanvas = document.createElement('canvas');
      offCanvas.width = targetW;
      offCanvas.height = targetH;
      const recViz = new VisualizerEngine(offCanvas);
      const s = visualSettingsRef.current;
      recViz.setEffect(s.effect);
      recViz.setPalette(s.palette);
      recViz.setTransform(s.transform);
      recViz.setAudioDataSource(() => {
        const analyser = audioManagerRef.current?.getAnalyser();
        return analyser ? analyser.getAudioData() : null;
      });
      recViz.start();
      recVisualizerRef.current = recViz;
      recorder = new VideoRecorder(offCanvas);
    } else {
      // Screen resolution: use existing display canvas recorder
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

    recorder.start(recordAudioDestRef.current);
    setIsRecording(true);
    recTimerRef.current = setInterval(() => {
      setRecDurationMs(recorder.getDurationMs());
    }, 500);
  }, [exportResolution, aspectRatio]);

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
      recVisualizerRef.current?.destroy();
      recVisualizerRef.current = null;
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

  // Stable ref trick for keyboard handler (avoids stale closures)
  const handlersRef = useRef({ handlePlayPause, handleFullscreen, handleRecordToggle, setEffect });
  useEffect(() => {
    handlersRef.current = { handlePlayPause, handleFullscreen, handleRecordToggle, setEffect };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const h = handlersRef.current;
      switch (e.code) {
        case 'Space': e.preventDefault(); h.handlePlayPause(); break;
        case 'KeyF': h.handleFullscreen(); break;
        case 'KeyR': h.handleRecordToggle(); break;
        case 'Digit1': h.setEffect('spectrum'); break;
        case 'Digit2': h.setEffect('waveform'); break;
        case 'Digit3': h.setEffect('circular'); break;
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

  return (
    <div id="app">
      <Sidebar
        sourceType={sourceType}
        isPlaying={isPlaying}
        isMicActive={isMicActive}
        isRecording={isRecording}
        recDurationMs={recDurationMs}
        currentTime={currentTime}
        duration={duration}
        trackName={trackName}
        effect={effect}
        palette={palette}
        volume={volume}
        sensitivity={sensitivity}
        smoothing={smoothing}
        aspectRatio={aspectRatio}
        onFileLoad={handleFileLoad}
        onMicToggle={handleMicToggle}
        onPlayPause={handlePlayPause}
        onVolumeChange={handleVolumeChange}
        onSensitivityChange={handleSensitivityChange}
        onSmoothingChange={handleSmoothingChange}
        onEffectChange={setEffect}
        onPaletteChange={setPalette}
        onAspectRatioChange={setAspectRatio}
        transform={transform}
        onTransformChange={(t) => setTransform(prev => ({ ...prev, ...t }))}
        exportResolution={exportResolution}
        onExportResolutionChange={setExportResolution}
        onRecordToggle={handleRecordToggle}
        onFullscreen={handleFullscreen}
        onSeek={handleSeek}
      />
      <CanvasArea
        canvasRef={canvasRef}
        isDragOver={isDragOver}
        aspectRatio={aspectRatio}
      />
    </div>
  );
}

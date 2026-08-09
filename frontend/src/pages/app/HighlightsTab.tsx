import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Upload } from 'lucide-react';
import { useT, type TranslationKey } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AccountAudioTabPlayer from '../../components/AccountAudioTabPlayer.js';
import { AudioSourceManager } from '../../audio/AudioSourceManager.js';
import { readMlVolume, writeMlVolume } from '../../utils/mlVolumeStorage.js';
import { downmixToMono, type HighlightCandidate } from '../../analysis/highlightDetection.js';
import type { HighlightEngine, HighlightWorkerInMsg, HighlightWorkerOutMsg } from '../../analysis/HighlightAnalysisWorker.js';
import HighlightAnalysisWorkerCtor from '../../analysis/HighlightAnalysisWorker?worker';

const WINDOW_OPTIONS_SEC = [15, 30, 60, 90] as const;
const ENGINE_OPTIONS: readonly HighlightEngine[] = ['builtin', 'essentia', 'meyda'] as const;

const ENGINE_LABEL_KEYS: Record<HighlightEngine, TranslationKey> = {
  builtin: 'highlightsEngineBuiltin',
  essentia: 'highlightsEngineEssentia',
  meyda: 'highlightsEngineMeyda',
};
const ENGINE_HINT_KEYS: Record<HighlightEngine, TranslationKey> = {
  builtin: 'highlightsEngineBuiltinHint',
  essentia: 'highlightsEngineEssentiaHint',
  meyda: 'highlightsEngineMeydaHint',
};
const STRUCTURAL_HINT_KEYS: Record<HighlightEngine, TranslationKey> = {
  builtin: 'highlightsStructuralHint',
  essentia: 'highlightsStructuralHintEssentia',
  meyda: 'highlightsStructuralHintMeyda',
};

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

type Status = 'idle' | 'decoding' | 'analyzing' | 'done' | 'error';

export default function HighlightsTab() {
  const { t } = useT();
  const { showToast } = useToast();

  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const previewLoopIdRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [windowSec, setWindowSec] = useState<number>(30);
  const [engine, setEngine] = useState<HighlightEngine>('builtin');
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState(0);
  const [candidates, setCandidates] = useState<HighlightCandidate[]>([]);
  const [structuralSegments, setStructuralSegments] = useState<HighlightCandidate[]>([]);
  const [curve, setCurve] = useState<{ dt: number; energy: Float32Array } | null>(null);
  const [resultEngine, setResultEngine] = useState<HighlightEngine>('builtin');

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeSegmentKey, setActiveSegmentKey] = useState<string | null>(null);
  const [volume, setVolume] = useState(() => Math.min(1, readMlVolume()));
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    const am = new AudioSourceManager();
    am.setVolume(Math.min(1, readMlVolume()));
    audioManagerRef.current = am;

    const sync = () => {
      const s = am.getState();
      setCurrentTime(s.currentTime);
      setIsPlaying(s.isPlaying);
      if (!s.isPlaying) setActiveSegmentKey(null);
    };
    am.on('statechange', sync);
    am.on('timeupdate', sync);
    am.on('ended', sync);

    return () => {
      am.destroy();
      audioManagerRef.current = null;
      workerRef.current?.terminate();
      workerRef.current = null;
      if (previewLoopIdRef.current !== null) cancelAnimationFrame(previewLoopIdRef.current);
    };
  }, []);

  useEffect(() => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (am.getState().sourceType !== 'file') return;
    am.setVolume(isMuted ? 0 : Math.min(1, volume));
  }, [isMuted, volume]);

  const resetResults = useCallback(() => {
    setCandidates([]);
    setStructuralSegments([]);
    setCurve(null);
    setProgress(0);
  }, []);

  const onFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      showToast(t('errorNotAudio'), 'error');
      return;
    }
    const am = audioManagerRef.current;
    if (!am) return;

    resetResults();
    setStatus('decoding');
    setFileName(file.name);
    try {
      await am.unlockAudio();
      await am.loadFile(file);
      audioBufferRef.current = am.getAudioBufferSnapshot();
      setDurationSec(am.getState().duration);
      setStatus('idle');
    } catch {
      audioBufferRef.current = null;
      setStatus('error');
      showToast(t('highlightsDecodeFailed'), 'error');
    }
  }, [resetResults, showToast, t]);

  const runAnalysis = useCallback(() => {
    const buffer = audioBufferRef.current;
    if (!buffer) return;

    workerRef.current?.terminate();
    const worker = new HighlightAnalysisWorkerCtor();
    workerRef.current = worker;

    resetResults();
    setStatus('analyzing');

    worker.onmessage = (e: MessageEvent<HighlightWorkerOutMsg>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        setProgress(msg.ratio);
      } else if (msg.type === 'result') {
        setCandidates(msg.candidates);
        setStructuralSegments(msg.structuralSegments);
        setCurve({ dt: msg.curveDt, energy: msg.curveEnergy });
        setResultEngine(engine);
        setStatus('done');
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      } else if (msg.type === 'error') {
        setStatus('error');
        showToast(t('highlightsAnalyzeFailed'), 'error');
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
    };
    worker.onerror = () => {
      setStatus('error');
      showToast(t('highlightsAnalyzeFailed'), 'error');
    };

    const mono = downmixToMono(buffer);
    const req: HighlightWorkerInMsg = { type: 'analyze', mono, sampleRate: buffer.sampleRate, windowSec, engine };
    worker.postMessage(req, [mono.buffer]);
  }, [resetResults, showToast, t, windowSec, engine]);

  const stopPreviewLoop = useCallback(() => {
    if (previewLoopIdRef.current !== null) {
      cancelAnimationFrame(previewLoopIdRef.current);
      previewLoopIdRef.current = null;
    }
  }, []);

  const onPlaySegment = useCallback((key: string, candidate: HighlightCandidate) => {
    const am = audioManagerRef.current;
    if (!am) return;
    void (async () => {
      if (activeSegmentKey === key && am.getState().isPlaying) {
        stopPreviewLoop();
        am.pause();
        return;
      }
      stopPreviewLoop();
      am.seek(candidate.startSec);
      am.setVolume(isMuted ? 0 : Math.min(1, volume));
      await am.unlockAudio();
      await am.play();
      setActiveSegmentKey(key);

      // Direct RAF poll, independent of AudioSourceManager's internal event timing —
      // seek() can fire an internal fire-and-forget play() before this promise resolves,
      // which raced with (and clobbered) an end-time stored via statechange/timeupdate listeners.
      const tick = () => {
        const s = am.getState();
        if (!s.isPlaying) {
          previewLoopIdRef.current = null;
          return;
        }
        if (s.currentTime >= candidate.endSec) {
          am.pause();
          previewLoopIdRef.current = null;
          return;
        }
        previewLoopIdRef.current = requestAnimationFrame(tick);
      };
      previewLoopIdRef.current = requestAnimationFrame(tick);
    })();
  }, [activeSegmentKey, isMuted, volume, stopPreviewLoop]);

  const onTogglePlay = useCallback(() => {
    const run = async () => {
      const am = audioManagerRef.current;
      if (!am) return;
      const st = am.getState();
      if (st.isPlaying) {
        am.pause();
        return;
      }
      if (st.sourceType !== 'file') return;
      am.setVolume(isMuted ? 0 : Math.min(1, volume));
      await am.unlockAudio();
      await am.play();
    };
    void run().catch(() => showToast(t('failedToLoadAudio'), 'error'));
  }, [isMuted, volume, showToast, t]);

  const onSeek = useCallback((timeSec: number) => {
    stopPreviewLoop();
    setActiveSegmentKey(null);
    audioManagerRef.current?.seek(timeSec);
  }, [stopPreviewLoop]);

  const onVolumeChange = useCallback((v: number) => {
    const next = Math.max(0, Math.min(1, v));
    setVolume(next);
    writeMlVolume(next);
    const am = audioManagerRef.current;
    if (am) am.setVolume(isMuted ? 0 : next);
  }, [isMuted]);

  const onMuteToggle = useCallback(() => setIsMuted((m) => !m), []);

  const maxCurveValue = useMemo(() => {
    if (!curve) return 1;
    let max = 0;
    for (let i = 0; i < curve.energy.length; i++) if (curve.energy[i] > max) max = curve.energy[i];
    return Math.max(1e-6, max);
  }, [curve]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !curve) return;
    const width = canvas.clientWidth || 600;
    const height = canvas.clientHeight || 120;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);

    const trackDuration = curve.energy.length * curve.dt;
    for (const c of [...candidates, ...structuralSegments]) {
      const x0 = (c.startSec / trackDuration) * width;
      const x1 = (c.endSec / trackDuration) * width;
      ctx.fillStyle = 'rgba(120, 170, 255, 0.18)';
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
    }

    ctx.beginPath();
    ctx.strokeStyle = 'rgba(140, 190, 255, 0.9)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < curve.energy.length; i++) {
      const x = (i / curve.energy.length) * width;
      const y = height - (curve.energy[i] / maxCurveValue) * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [curve, candidates, structuralSegments, maxCurveValue]);

  const hasFile = fileName !== null && status !== 'decoding';
  const hasTrack = hasFile && durationSec > 0;

  const renderSegmentList = (list: HighlightCandidate[], keyPrefix: string) => (
    <div className="highlights-candidates">
      {list.map((c, i) => {
        const key = `${keyPrefix}-${i}`;
        const showPause = activeSegmentKey === key && isPlaying;
        return (
          <div key={key} className={`highlights-candidate${activeSegmentKey === key ? ' highlights-candidate--active' : ''}`}>
            <span className="highlights-candidate-rank">#{i + 1}</span>
            <span className="highlights-candidate-range">{formatTime(c.startSec)} – {formatTime(c.endSec)}</span>
            <span className="highlights-candidate-score">{c.score}%</span>
            <button
              type="button"
              className="player-btn"
              onClick={() => onPlaySegment(key, c)}
              title={showPause ? t('pause') : t('highlightsPreview')}
              aria-label={showPause ? t('pause') : t('highlightsPreview')}
            >
              {showPause ? <Pause size={16} /> : <Play size={16} />}
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <TabContentBlock label="tabHighlights" description={t('highlightsHint')}>
      <div className="highlights-tab">
        <div className="highlights-upload-row">
          <button className="btn" onClick={() => fileInputRef.current?.click()} disabled={status === 'decoding' || status === 'analyzing'}>
            <Upload size={14} /> {fileName ? t('highlightsChangeFile') : t('highlightsPickFile')}
          </button>
          <input
            type="file"
            accept="audio/*"
            ref={fileInputRef}
            style={{ display: 'none' }}
            onChange={(e) => void onFileChange(e)}
          />
        </div>

        {status === 'decoding' && <p className="highlights-status">{t('highlightsDecoding')}</p>}

        {hasFile && (
          <AccountAudioTabPlayer
            renderAudioElement={false}
            activeFileName={fileName}
            currentTime={currentTime}
            duration={durationSec}
            isPlaying={isPlaying}
            hasTrack={hasTrack}
            volume={volume}
            volumeRangeMax={1}
            isMuted={isMuted}
            onTogglePlay={onTogglePlay}
            onVolumeChange={onVolumeChange}
            onMuteToggle={onMuteToggle}
            onSeek={onSeek}
          />
        )}

        {hasFile && (
          <div className="highlights-window-row">
            <span className="highlights-window-label">{t('highlightsEngineLabel')}</span>
            <div className="highlights-window-options">
              {ENGINE_OPTIONS.map((eng) => (
                <button
                  key={eng}
                  type="button"
                  className={`highlights-window-btn${engine === eng ? ' active' : ''}`}
                  onClick={() => setEngine(eng)}
                  disabled={status === 'analyzing'}
                >
                  {t(ENGINE_LABEL_KEYS[eng])}
                </button>
              ))}
            </div>
          </div>
        )}
        {hasFile && <p className="highlights-window-hint">{t(ENGINE_HINT_KEYS[engine])}</p>}

        {hasFile && (
          <div className="highlights-window-row">
            <span className="highlights-window-label">{t('highlightsWindowLabel')}</span>
            <div className="highlights-window-options">
              {WINDOW_OPTIONS_SEC.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`highlights-window-btn${windowSec === sec ? ' active' : ''}`}
                  onClick={() => setWindowSec(sec)}
                  disabled={status === 'analyzing'}
                >
                  {sec}s
                </button>
              ))}
            </div>
            <button className="btn" onClick={runAnalysis} disabled={status === 'analyzing'}>
              {t('highlightsAnalyzeButton')}
            </button>
          </div>
        )}
        {hasFile && <p className="highlights-window-hint">{t('highlightsWindowHint')}</p>}

        {status === 'analyzing' && (
          <div className="export-progress">
            <div className="export-status">
              <div>{t('highlightsAnalyzing')}</div>
              <div>{Math.round(progress * 100)}%</div>
            </div>
            <div className="export-progress-bar">
              <div className="export-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}

        {status === 'done' && curve && (
          <>
            <canvas ref={canvasRef} className="highlights-curve-canvas" />

            <div className="highlights-section">
              <h2 className="highlights-section-title">{t('highlightsEnergeticTitle')}</h2>
              <p className="highlights-section-hint">{t('highlightsEnergeticHint')}</p>
              {renderSegmentList(candidates, 'energetic')}
            </div>

            <div className="highlights-section">
              <h2 className="highlights-section-title">{t('highlightsStructuralTitle')}</h2>
              <p className="highlights-section-hint">{t(STRUCTURAL_HINT_KEYS[resultEngine])}</p>
              {structuralSegments.length === 0 ? (
                <p className="highlights-status">{t('highlightsStructuralEmpty')}</p>
              ) : (
                renderSegmentList(structuralSegments, 'structural')
              )}
            </div>
          </>
        )}
      </div>
    </TabContentBlock>
  );
}

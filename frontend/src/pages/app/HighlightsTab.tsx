import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crosshair, FolderPlus, Pause, Play, Upload } from 'lucide-react';
import { useT, type TranslationKey } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AccountAudioTabPlayer from '../../components/AccountAudioTabPlayer.js';
import { AudioSourceManager } from '../../audio/AudioSourceManager.js';
import { readMlVolume, writeMlVolume } from '../../utils/mlVolumeStorage.js';
import { createDefaultSpectrumLayer } from '../../layers/layerFactories.js';
import { downmixToMono, type HighlightCandidate } from '../../analysis/highlightDetection.js';
import type { HighlightWorkerInMsg, HighlightWorkerOutMsg } from '../../analysis/HighlightAnalysisWorker.js';
import HighlightAnalysisWorkerCtor from '../../analysis/HighlightAnalysisWorker?worker';
import { createProjectFromCandidate, formatTime } from '../../analysis/highlightProjectPipeline.js';

const LENGTH_OPTIONS: ReadonlyArray<{ sec: number; labelKey: TranslationKey }> = [
  { sec: 15, labelKey: 'highlightsLengthShort' },
  { sec: 30, labelKey: 'highlightsLengthMedium' },
  { sec: 60, labelKey: 'highlightsLengthLong' },
];

type Status = 'idle' | 'decoding' | 'analyzing' | 'done' | 'error';

/** Preview/create key for the hand-picked range, kept out of the `energetic-N`/`structural-N` namespace. */
const MANUAL_SEGMENT_KEY = 'manual';
const MIN_MANUAL_SEGMENT_SEC = 1;
const DEFAULT_MANUAL_SEGMENT_SEC = 30;

function formatManualTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = clamped - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

/** Keeps only digits plus a single ':' and a single '.', in that order — mirrors SubtitleLayerEditor's cue inputs. */
function sanitizeManualTimeText(raw: string): string {
  let out = '';
  let hasColon = false;
  let hasDot = false;
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if (ch === ':' && !hasColon && !hasDot) { out += ch; hasColon = true; }
    else if (ch === '.' && !hasDot) { out += ch; hasDot = true; }
  }
  return out.slice(0, 9);
}

/** Accepts `mm:ss(.ms)` (seconds 0-59) or a plain seconds number; anything else is rejected. */
function parseManualTime(raw: string): number | null {
  const trimmed = raw.trim();
  const mmss = /^(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/.exec(trimmed);
  if (mmss) {
    const minutes = parseInt(mmss[1], 10);
    const seconds = parseInt(mmss[2], 10);
    const frac = mmss[3] ? parseFloat(`0.${mmss[3]}`) : 0;
    return minutes * 60 + seconds + frac;
  }
  const plain = /^\d+(?:\.\d{1,3})?$/.exec(trimmed);
  return plain ? parseFloat(trimmed) : null;
}

/**
 * Text field holding one edge of the manual range. Local text state while typing, committed on
 * blur/Enter — unparseable input reverts to the last committed value instead of clearing it.
 */
function ManualTimeInput({ value, disabled, onCommit }: { value: number; disabled?: boolean; onCommit: (next: number) => void }) {
  const [text, setText] = useState(() => formatManualTime(value));
  const [editing, setEditing] = useState(false);

  const commit = () => {
    setEditing(false);
    const parsed = parseManualTime(text);
    if (parsed == null) { setText(formatManualTime(value)); return; }
    onCommit(Math.max(0, parsed));
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      maxLength={9}
      className="highlights-manual-input"
      disabled={disabled}
      value={editing ? text : formatManualTime(value)}
      onFocus={() => { setText(formatManualTime(value)); setEditing(true); }}
      onChange={(e) => setText(sanitizeManualTimeText(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}

export default function HighlightsTab() {
  const { t } = useT();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const previewLoopIdRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [windowSec, setWindowSec] = useState<number>(30);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState(0);
  const [candidates, setCandidates] = useState<HighlightCandidate[]>([]);
  const [structuralSegments, setStructuralSegments] = useState<HighlightCandidate[]>([]);
  const [curve, setCurve] = useState<{ dt: number; energy: Float32Array } | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeSegmentKey, setActiveSegmentKey] = useState<string | null>(null);
  const [volume, setVolume] = useState(() => Math.min(1, readMlVolume()));
  const [isMuted, setIsMuted] = useState(false);
  const [creatingProjectKey, setCreatingProjectKey] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [manualStartSec, setManualStartSec] = useState(0);
  const [manualEndSec, setManualEndSec] = useState(DEFAULT_MANUAL_SEGMENT_SEC);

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
      const decodedDuration = am.getState().duration;
      setDurationSec(decodedDuration);
      setManualStartSec(0);
      setManualEndSec(Math.min(DEFAULT_MANUAL_SEGMENT_SEC, decodedDuration));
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
    const req: HighlightWorkerInMsg = { type: 'analyze', mono, sampleRate: buffer.sampleRate, windowSec };
    worker.postMessage(req, [mono.buffer]);
  }, [resetResults, showToast, t, windowSec]);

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

  const onUseInNewProject = useCallback((key: string, candidate: HighlightCandidate) => {
    const buffer = audioBufferRef.current;
    if (!buffer || creatingProjectKey || batchProgress) return;
    void (async () => {
      setCreatingProjectKey(key);
      try {
        const baseName = (fileName ?? 'Track').replace(/\.[^./]+$/, '');
        const project = await createProjectFromCandidate(buffer, baseName, candidate, () => [createDefaultSpectrumLayer()]);
        navigate(`/projects/${project.id}`);
      } catch {
        showToast(t('highlightsCreateProjectFailed'), 'error');
      } finally {
        setCreatingProjectKey(null);
      }
    })();
  }, [creatingProjectKey, batchProgress, fileName, navigate, showToast, t]);

  const onCreateAllProjects = useCallback(() => {
    const buffer = audioBufferRef.current;
    const all = [...candidates, ...structuralSegments];
    if (!buffer || creatingProjectKey || batchProgress || all.length === 0) return;
    void (async () => {
      const baseName = (fileName ?? 'Track').replace(/\.[^./]+$/, '');
      setBatchProgress({ done: 0, total: all.length });
      let successCount = 0;
      for (const candidate of all) {
        try {
          await createProjectFromCandidate(buffer, baseName, candidate, () => [createDefaultSpectrumLayer()]);
          successCount++;
        } catch {
          // keep going — report the partial result at the end rather than aborting the batch
        }
        setBatchProgress((p) => (p ? { done: p.done + 1, total: p.total } : p));
      }
      setBatchProgress(null);
      if (successCount === all.length) {
        showToast(t('highlightsCreateAllSuccess').replace('{n}', String(successCount)), 'success');
      } else {
        showToast(
          t('highlightsCreateAllPartial').replace('{count}', String(successCount)).replace('{total}', String(all.length)),
          successCount > 0 ? 'success' : 'error',
        );
      }
    })();
  }, [candidates, structuralSegments, creatingProjectKey, batchProgress, fileName, showToast, t]);

  // Each edge is only clamped into [0, duration] — a start past the end is left as typed and
  // reported via `manualRangeValid` instead of silently dragging the other edge along, so the
  // field the user just filled in keeps the value they gave it.
  const commitManualStart = useCallback((next: number) => {
    setManualStartSec(Math.max(0, Math.min(next, durationSec)));
  }, [durationSec]);

  const commitManualEnd = useCallback((next: number) => {
    setManualEndSec(Math.max(0, Math.min(next, durationSec)));
  }, [durationSec]);

  const manualRangeValid = manualEndSec - manualStartSec >= MIN_MANUAL_SEGMENT_SEC;
  const manualCandidate = useMemo<HighlightCandidate>(
    () => ({ startSec: manualStartSec, endSec: manualEndSec, score: 0 }),
    [manualStartSec, manualEndSec],
  );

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

    // The hand-picked range on top of the detected ones, so it's clear where a manual cut lands
    // relative to what the analysis found. Drawn last and outlined rather than filled, so it stays
    // readable where it overlaps a candidate's fill.
    if (manualEndSec - manualStartSec >= MIN_MANUAL_SEGMENT_SEC) {
      const mx0 = (manualStartSec / trackDuration) * width;
      const mx1 = (manualEndSec / trackDuration) * width;
      ctx.fillStyle = 'rgba(110, 231, 183, 0.14)';
      ctx.fillRect(mx0, 0, Math.max(1, mx1 - mx0), height);
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.85)';
      ctx.lineWidth = 1;
      ctx.strokeRect(mx0 + 0.5, 0.5, Math.max(1, mx1 - mx0) - 1, height - 1);
    }
  }, [curve, candidates, structuralSegments, maxCurveValue, manualStartSec, manualEndSec]);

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
            <span className="highlights-candidate-score" title={t('highlightsScoreHint')}>{c.score}%</span>
            <button
              type="button"
              className="player-btn"
              onClick={() => onPlaySegment(key, c)}
              title={showPause ? t('pause') : t('highlightsPreview')}
              aria-label={showPause ? t('pause') : t('highlightsPreview')}
            >
              {showPause ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              type="button"
              className="player-btn"
              onClick={() => onUseInNewProject(key, c)}
              disabled={creatingProjectKey !== null || batchProgress !== null}
              title={t('highlightsUseInNewProject')}
              aria-label={t('highlightsUseInNewProject')}
              aria-busy={creatingProjectKey === key}
            >
              {creatingProjectKey === key ? <span className="player-btn-spinner" aria-hidden="true" /> : <FolderPlus size={16} />}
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
            <span className="highlights-window-label">{t('highlightsWindowLabel')}</span>
            <div className="highlights-window-options">
              {LENGTH_OPTIONS.map(({ sec, labelKey }) => (
                <button
                  key={sec}
                  type="button"
                  className={`highlights-window-btn${windowSec === sec ? ' active' : ''}`}
                  onClick={() => setWindowSec(sec)}
                  disabled={status === 'analyzing'}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
            <button className="btn" onClick={runAnalysis} disabled={status === 'analyzing'}>
              {t('highlightsAnalyzeButton')}
            </button>
          </div>
        )}
        {hasFile && <p className="highlights-window-hint">{t('highlightsWindowHint')}</p>}

        {hasTrack && (
          <div className="highlights-section">
            <h2 className="highlights-section-title">{t('highlightsManualTitle')}</h2>
            <p className="highlights-section-hint">{t('highlightsManualHint')}</p>
            <div
              className={`highlights-candidate${activeSegmentKey === MANUAL_SEGMENT_KEY ? ' highlights-candidate--active' : ''}`}
            >
              <div className="highlights-manual-field">
                <span className="highlights-window-label">{t('highlightsManualStart')}</span>
                <ManualTimeInput value={manualStartSec} onCommit={commitManualStart} />
                <button
                  type="button"
                  className="player-btn"
                  onClick={() => commitManualStart(currentTime)}
                  title={t('highlightsManualFromPlayhead')}
                  aria-label={t('highlightsManualFromPlayhead')}
                >
                  <Crosshair size={14} />
                </button>
              </div>
              <div className="highlights-manual-field">
                <span className="highlights-window-label">{t('highlightsManualEnd')}</span>
                <ManualTimeInput value={manualEndSec} onCommit={commitManualEnd} />
                <button
                  type="button"
                  className="player-btn"
                  onClick={() => commitManualEnd(currentTime)}
                  title={t('highlightsManualFromPlayhead')}
                  aria-label={t('highlightsManualFromPlayhead')}
                >
                  <Crosshair size={14} />
                </button>
              </div>
              <span className="highlights-candidate-range">
                {manualRangeValid ? formatTime(manualEndSec - manualStartSec) : '—'}
              </span>
              <button
                type="button"
                className="player-btn"
                onClick={() => onPlaySegment(MANUAL_SEGMENT_KEY, manualCandidate)}
                disabled={!manualRangeValid}
                title={activeSegmentKey === MANUAL_SEGMENT_KEY && isPlaying ? t('pause') : t('highlightsPreview')}
                aria-label={activeSegmentKey === MANUAL_SEGMENT_KEY && isPlaying ? t('pause') : t('highlightsPreview')}
              >
                {activeSegmentKey === MANUAL_SEGMENT_KEY && isPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button
                type="button"
                className="player-btn"
                onClick={() => onUseInNewProject(MANUAL_SEGMENT_KEY, manualCandidate)}
                disabled={!manualRangeValid || creatingProjectKey !== null || batchProgress !== null}
                title={t('highlightsUseInNewProject')}
                aria-label={t('highlightsUseInNewProject')}
                aria-busy={creatingProjectKey === MANUAL_SEGMENT_KEY}
              >
                {creatingProjectKey === MANUAL_SEGMENT_KEY
                  ? <span className="player-btn-spinner" aria-hidden="true" />
                  : <FolderPlus size={16} />}
              </button>
            </div>
            {!manualRangeValid && <p className="highlights-status">{t('highlightsManualInvalid')}</p>}
          </div>
        )}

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
            <p className="highlights-score-hint">{t('highlightsScoreHint')}</p>

            <div className="highlights-batch-row">
              <button
                type="button"
                className="btn"
                onClick={onCreateAllProjects}
                disabled={creatingProjectKey !== null || batchProgress !== null || candidates.length + structuralSegments.length === 0}
              >
                <FolderPlus size={14} /> {t('highlightsCreateAllButton')}
              </button>
            </div>
            {batchProgress && (
              <div className="export-progress">
                <div className="export-status">
                  <div>{t('highlightsCreateAllProgress')}</div>
                  <div>{batchProgress.done} / {batchProgress.total}</div>
                </div>
                <div className="export-progress-bar">
                  <div
                    className="export-progress-fill"
                    style={{ width: `${Math.round((batchProgress.done / batchProgress.total) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="highlights-section">
              <h2 className="highlights-section-title">{t('highlightsEnergeticTitle')}</h2>
              <p className="highlights-section-hint">{t('highlightsEnergeticHint')}</p>
              {renderSegmentList(candidates, 'energetic')}
            </div>

            <div className="highlights-section">
              <h2 className="highlights-section-title">{t('highlightsStructuralTitle')}</h2>
              <p className="highlights-section-hint">{t('highlightsStructuralHint')}</p>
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

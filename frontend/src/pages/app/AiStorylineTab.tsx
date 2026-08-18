import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pause, Play, Sparkles, Upload } from 'lucide-react';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import Loader from '../../components/Loader.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AccountAudioTabPlayer from '../../components/AccountAudioTabPlayer.js';
import { AudioSourceManager } from '../../audio/AudioSourceManager.js';
import { readMlVolume, writeMlVolume } from '../../utils/mlVolumeStorage.js';
import type { HighlightCandidate } from '../../analysis/highlightDetection.js';
import { runFullTrackSegmentation, formatTime } from '../../analysis/highlightProjectPipeline.js';
import { generateStorylineProject, segmentEnergyFeatures, type StorylineProgress } from '../../analysis/storylineGeneration.js';

type Status = 'idle' | 'decoding' | 'analyzing' | 'done' | 'error';

/**
 * Experimental: audio in, an LLM-authored "story" out — a full-track timeline of AI-generated
 * effect layers, one per structurally-segmented scene. Deliberately its own tab rather than a
 * section of HighlightsTab: that tab's segment-length picker is for highlight clip length, a
 * different concept, and coupling this feature to it was confusing (see
 * analysis/highlightProjectPipeline.ts's runFullTrackSegmentation doc comment for how the two
 * are kept independent).
 */
export default function AiStorylineTab() {
  const { t } = useT();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const previewLoopIdRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState(0);
  const [segments, setSegments] = useState<HighlightCandidate[]>([]);
  const [curve, setCurve] = useState<{ dt: number; energy: Float32Array } | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeSegmentKey, setActiveSegmentKey] = useState<string | null>(null);
  const [volume, setVolume] = useState(() => Math.min(1, readMlVolume()));
  const [isMuted, setIsMuted] = useState(false);
  const [mood, setMood] = useState('');
  const [storylineProgress, setStorylineProgress] = useState<StorylineProgress | null>(null);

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
    setSegments([]);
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

    resetResults();
    setStatus('analyzing');

    void runFullTrackSegmentation(buffer, (ratio) => setProgress(ratio))
      .then((result) => {
        setSegments(result.fullSegments);
        setCurve({ dt: result.curveDt, energy: result.curveEnergy });
        setStatus('done');
      })
      .catch(() => {
        setStatus('error');
        showToast(t('highlightsAnalyzeFailed'), 'error');
      });
  }, [resetResults, showToast, t]);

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

  const onGenerateStoryline = useCallback(() => {
    const buffer = audioBufferRef.current;
    if (!buffer || !curve || segments.length === 0 || storylineProgress) return;
    void (async () => {
      setStorylineProgress({ phase: 'planning' });
      try {
        const baseName = (fileName ?? 'Track').replace(/\.[^./]+$/, '');
        const segmentInputs = segmentEnergyFeatures(segments, curve);
        const { project, failedSceneIndices } = await generateStorylineProject(
          buffer,
          baseName,
          segmentInputs,
          mood.trim() || undefined,
          setStorylineProgress,
        );
        if (failedSceneIndices.length > 0) {
          showToast(t('aiStorylinePartial').replace('{count}', String(failedSceneIndices.length)), 'success');
        }
        navigate(`/projects/${project.id}`);
      } catch {
        showToast(t('aiStorylineFailed'), 'error');
      } finally {
        setStorylineProgress(null);
      }
    })();
  }, [curve, segments, storylineProgress, fileName, mood, navigate, showToast, t]);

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
    segments.forEach((c, i) => {
      const x0 = (c.startSec / trackDuration) * width;
      const x1 = (c.endSec / trackDuration) * width;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(120, 170, 255, 0.14)' : 'rgba(180, 140, 255, 0.14)';
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
    });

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
  }, [curve, segments, maxCurveValue]);

  const hasFile = fileName !== null && status !== 'decoding';
  const hasTrack = hasFile && durationSec > 0;

  return (
    <TabContentBlock label="tabAiStoryline" description={t('aiStorylineHint')}>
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

        {hasFile && status !== 'analyzing' && (
          <div className="highlights-window-row">
            <button className="btn" onClick={runAnalysis}>
              {t('highlightsAnalyzeButton')}
            </button>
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

            <div className="highlights-section">
              <h2 className="highlights-section-title">{t('aiStorylineSegmentsTitle')}</h2>
              <p className="highlights-section-hint">{t('aiStorylineSegmentsHint')}</p>
              <div className="highlights-candidates">
                {segments.map((c, i) => {
                  const key = `full-${i}`;
                  const showPause = activeSegmentKey === key && isPlaying;
                  return (
                    <div key={key} className={`highlights-candidate${activeSegmentKey === key ? ' highlights-candidate--active' : ''}`}>
                      <span className="highlights-candidate-rank">#{i + 1}</span>
                      <span className="highlights-candidate-range">{formatTime(c.startSec)} – {formatTime(c.endSec)}</span>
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

              <div className="highlights-storyline-row">
                <input
                  className="auth-input"
                  type="text"
                  placeholder={t('aiStorylineMoodPlaceholder')}
                  value={mood}
                  onChange={(e) => setMood(e.target.value)}
                  maxLength={300}
                  disabled={storylineProgress !== null}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={onGenerateStoryline}
                  disabled={storylineProgress !== null || segments.length === 0}
                >
                  {storylineProgress ? <Loader compact /> : <Sparkles size={14} />} {t('aiStorylineButton')}
                </button>
              </div>
              {storylineProgress && (
                <div className="export-progress">
                  <div className="export-status">
                    <div>
                      {storylineProgress.phase === 'planning'
                        ? t('aiStorylinePlanning')
                        : t('aiStorylineGenerating')
                            .replace('{i}', String(storylineProgress.sceneIndex + 1))
                            .replace('{n}', String(storylineProgress.sceneCount))}
                    </div>
                  </div>
                  {storylineProgress.phase === 'generating' && (
                    <div className="export-progress-bar">
                      <div
                        className="export-progress-fill"
                        style={{ width: `${Math.round(((storylineProgress.sceneIndex + 1) / storylineProgress.sceneCount) * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </TabContentBlock>
  );
}

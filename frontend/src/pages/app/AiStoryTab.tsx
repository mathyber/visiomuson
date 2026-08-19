import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clapperboard, Upload } from 'lucide-react';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { AudioSourceManager } from '../../audio/AudioSourceManager.js';
import type { StoryScene } from '../../api/client.js';
import { formatTime } from '../../analysis/highlightProjectPipeline.js';
import type { StorySegmentSummary } from '../../analysis/highlightDetection.js';
import {
  assembleStoryLayers,
  createProjectFromStory,
  generateStoryEffects,
  requestStory,
  runStorySegmentation,
} from '../../analysis/storyPipeline.js';

type Phase = 'idle' | 'decoding' | 'analyzing' | 'building-story' | 'reviewing' | 'generating' | 'creating-project';

export default function AiStoryTab() {
  const { t } = useT();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [segments, setSegments] = useState<StorySegmentSummary[] | null>(null);
  const [scenes, setScenes] = useState<StoryScene[] | null>(null);
  const [genProgress, setGenProgress] = useState<{ done: number; total: number } | null>(null);

  const resetResults = useCallback(() => {
    setSegments(null);
    setScenes(null);
    setGenProgress(null);
  }, []);

  const onFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      showToast(t('errorNotAudio'), 'error');
      return;
    }
    if (!audioManagerRef.current) audioManagerRef.current = new AudioSourceManager();
    const am = audioManagerRef.current;

    resetResults();
    setPhase('decoding');
    setFileName(file.name);
    try {
      await am.unlockAudio();
      await am.loadFile(file);
      audioBufferRef.current = am.getAudioBufferSnapshot();
      setPhase('idle');
    } catch {
      audioBufferRef.current = null;
      setPhase('idle');
      setFileName(null);
      showToast(t('highlightsDecodeFailed'), 'error');
    }
  }, [resetResults, showToast, t]);

  const runAnalysis = useCallback(() => {
    const buffer = audioBufferRef.current;
    if (!buffer) return;
    void (async () => {
      resetResults();
      setPhase('analyzing');
      try {
        const result = await runStorySegmentation(buffer);
        setSegments(result.segments);
        setPhase('idle');
      } catch {
        setPhase('idle');
        showToast(t('aiStoryAnalyzeFailed'), 'error');
      }
    })();
  }, [resetResults, showToast, t]);

  const buildStory = useCallback(() => {
    const buffer = audioBufferRef.current;
    if (!buffer || !segments) return;
    void (async () => {
      setScenes(null);
      setPhase('building-story');
      try {
        const trackName = (fileName ?? undefined)?.replace(/\.[^./]+$/, '');
        const built = await requestStory(trackName, buffer.duration, segments);
        setScenes(built);
        setPhase('reviewing');
      } catch {
        setPhase('idle');
        showToast(t('aiStoryBuildFailed'), 'error');
      }
    })();
  }, [segments, fileName, showToast, t]);

  const updateScenePrompt = useCallback((index: number, effectPrompt: string) => {
    setScenes((prev) => prev && prev.map((s, i) => (i === index ? { ...s, effectPrompt } : s)));
  }, []);

  const createProject = useCallback(() => {
    const buffer = audioBufferRef.current;
    if (!buffer || !scenes || !segments) return;
    void (async () => {
      setPhase('generating');
      setGenProgress({ done: 0, total: scenes.length });
      try {
        const generated = await generateStoryEffects(scenes, (p) => {
          setGenProgress({ done: p.sceneIndex, total: p.totalScenes });
        });
        setPhase('creating-project');
        const layers = assembleStoryLayers(scenes, segments, generated);
        const baseName = (fileName ?? 'Track').replace(/\.[^./]+$/, '');
        const project = await createProjectFromStory(buffer, baseName, layers);
        navigate(`/projects/${project.id}`);
      } catch {
        setPhase('reviewing');
        setGenProgress(null);
        showToast(t('aiStoryGenerateFailed'), 'error');
      }
    })();
  }, [scenes, segments, fileName, navigate, showToast, t]);

  const isBusy = phase === 'decoding' || phase === 'analyzing' || phase === 'building-story' || phase === 'generating' || phase === 'creating-project';
  const hasFile = fileName !== null && phase !== 'decoding';

  // Which scene index first introduced each motifId — a later scene reusing that motifId shows a
  // "reuses scene N" badge instead of its own editable prompt (see storyPipeline.ts's
  // assembleStoryLayers, which groups scenes by this same motifId matching).
  const firstSceneIndexByMotif = useMemo(() => {
    const map = new Map<string, number>();
    scenes?.forEach((s, i) => {
      if (!map.has(s.motifId)) map.set(s.motifId, i);
    });
    return map;
  }, [scenes]);

  return (
    <TabContentBlock label="tabAiStory" description={t('aiStoryHint')}>
      <div className="highlights-tab">
        <div className="highlights-upload-row">
          <button className="btn" onClick={() => fileInputRef.current?.click()} disabled={isBusy}>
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

        {phase === 'decoding' && <p className="highlights-status">{t('highlightsDecoding')}</p>}

        {hasFile && !segments && (
          <div className="highlights-batch-row">
            <button className="btn" onClick={runAnalysis} disabled={isBusy}>
              {t('aiStoryAnalyzeButton')}
            </button>
          </div>
        )}
        {phase === 'analyzing' && <p className="highlights-status">{t('aiStoryAnalyzing')}</p>}

        {segments && !scenes && (
          <div className="highlights-batch-row">
            <button className="btn" onClick={buildStory} disabled={isBusy}>
              <Clapperboard size={14} /> {t('aiStoryBuildButton')}
            </button>
          </div>
        )}
        {phase === 'building-story' && <p className="highlights-status">{t('aiStoryBuilding')}</p>}

        {scenes && (phase === 'reviewing' || phase === 'generating' || phase === 'creating-project') && (
          <>
            <div className="highlights-section">
              <h2 className="highlights-section-title">{t('aiStoryScenesTitle')}</h2>
              <div className="highlights-candidates">
                {scenes.map((scene, i) => {
                  const first = segments![scene.segmentIndices[0]];
                  const last = segments![scene.segmentIndices[scene.segmentIndices.length - 1]];
                  const isFirstOccurrence = firstSceneIndexByMotif.get(scene.motifId) === i;
                  return (
                    <div key={i} className="ai-story-scene">
                      <div className="ai-story-scene-header">
                        <span className="highlights-candidate-rank">#{i + 1}</span>
                        <span className="highlights-candidate-range">{formatTime(first.startSec)} – {formatTime(last.endSec)}</span>
                        <span className="ai-story-scene-mood">{scene.mood} · {scene.sectionLabel}</span>
                        {!isFirstOccurrence && (
                          <span className="ai-story-reuse-badge">
                            {t('aiStoryReuseBadge').replace('{n}', String((firstSceneIndexByMotif.get(scene.motifId) ?? i) + 1))}
                          </span>
                        )}
                      </div>
                      <p className="highlights-section-hint">{scene.narrative}</p>
                      {isFirstOccurrence && (
                        <label className="ai-story-prompt-field">
                          <span>{t('aiStoryEffectPromptLabel')}</span>
                          <textarea
                            value={scene.effectPrompt}
                            onChange={(e) => updateScenePrompt(i, e.target.value)}
                            disabled={isBusy}
                            rows={2}
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="highlights-batch-row">
              <button className="btn" onClick={buildStory} disabled={isBusy}>
                {t('aiStoryRebuildButton')}
              </button>
              <button className="btn" onClick={createProject} disabled={isBusy}>
                {t('aiStoryCreateProjectButton')}
              </button>
            </div>

            {(phase === 'generating' || phase === 'creating-project') && genProgress && (
              <div className="export-progress">
                <div className="export-status">
                  <div>{phase === 'creating-project' ? t('aiStoryCreatingProject') : t('aiStoryGeneratingScenes')}</div>
                  <div>{genProgress.done} / {genProgress.total}</div>
                </div>
                <div className="export-progress-bar">
                  <div
                    className="export-progress-fill"
                    style={{ width: `${Math.round((genProgress.done / genProgress.total) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </TabContentBlock>
  );
}

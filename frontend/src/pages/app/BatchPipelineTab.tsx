import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Upload } from 'lucide-react';
import { useT, type TranslationKey } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import VideoSettingsControls from '../../components/VideoSettingsControls.js';
import LabeledToggle from '../../components/LabeledToggle.js';
import { ASPECT_RATIOS, parseRatio } from '../../components/CanvasArea.js';
import { AudioSourceManager } from '../../audio/AudioSourceManager.js';
import { sliceAudioBufferToWav } from '../../audio/wavEncode.js';
import { DEFAULT_TRANSFORM } from '../../visualizer/transform.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR, DEFAULT_CROSSING_DETECTORS } from '@shared/audioDefaults.js';
import { createRandomLayerSet } from '../../layers/randomizeLayers.js';
import { type HighlightCandidate } from '../../analysis/highlightDetection.js';
import { createProjectFromCandidate, runHighlightDetection } from '../../analysis/highlightProjectPipeline.js';
import { startOfflineRender, type OfflineRenderResult } from '../../offline/OfflineRenderer.js';
import { QUALITY_BITRATES, RESOLUTION_HEIGHTS, type RecordFps, type RecordQuality } from '../../render/exportOptions.js';
import { triggerDownload } from '../../utils/download.js';
import { buildBrandSuffixFromUrl, buildExportFilename } from '@shared/exportFilename.js';
import { createZipBlob, type ZipEntryInput } from '../../utils/zipEncode.js';

const LENGTH_OPTIONS: ReadonlyArray<{ sec: number; labelKey: TranslationKey }> = [
  { sec: 15, labelKey: 'highlightsLengthShort' },
  { sec: 30, labelKey: 'highlightsLengthMedium' },
  { sec: 60, labelKey: 'highlightsLengthLong' },
];

type BatchResolution = '720p' | '1080p' | '1440p' | '4k';
const RESOLUTION_OPTIONS: readonly BatchResolution[] = ['720p', '1080p', '1440p', '4k'];
const FPS_OPTIONS: readonly RecordFps[] = [30, 60];

/** Mirrors `buildRenderSize` in useRenderAndRecording.ts — even width/height for the video encoder. */
function buildRenderSize(aspectRatio: string, resolution: BatchResolution): { width: number; height: number } {
  const resPx = RESOLUTION_HEIGHTS[resolution] ?? 1080;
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

type RowStatus = 'pending' | 'creating-project' | 'rendering' | 'done' | 'error';

interface PipelineRow {
  key: string;
  candidate: HighlightCandidate;
  status: RowStatus;
}

type PipelinePhase = 'idle' | 'decoding' | 'analyzing' | 'running' | 'packaging';

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function BatchPipelineTab() {
  const { t } = useT();
  const { showToast } = useToast();

  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [windowSec, setWindowSec] = useState<number>(30);
  const [aspectRatio, setAspectRatio] = useState<string>('16:9');
  const [resolution, setResolution] = useState<BatchResolution>('1080p');
  const [fps, setFps] = useState<RecordFps>(30);
  const [quality, setQuality] = useState<RecordQuality>('auto');
  const [removeWatermark, setRemoveWatermark] = useState(false);
  const [cropToDefaultRatio, setCropToDefaultRatio] = useState(false);
  const [phase, setPhase] = useState<PipelinePhase>('idle');
  const [rows, setRows] = useState<PipelineRow[]>([]);
  const [doneCount, setDoneCount] = useState(0);

  const { width: renderWidth, height: renderHeight } = useMemo(
    () => buildRenderSize(aspectRatio, resolution),
    [aspectRatio, resolution],
  );
  const renderBitrate = QUALITY_BITRATES[resolution][quality === 'auto' ? 'high' : quality];

  useEffect(() => {
    const am = new AudioSourceManager();
    audioManagerRef.current = am;
    return () => {
      am.destroy();
      audioManagerRef.current = null;
    };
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

    setRows([]);
    setDoneCount(0);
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
  }, [showToast, t]);

  const updateRow = useCallback((key: string, status: RowStatus) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, status } : r)));
  }, []);

  const runPipeline = useCallback(() => {
    const buffer = audioBufferRef.current;
    if (!buffer || phase === 'analyzing' || phase === 'running' || phase === 'packaging') return;
    void (async () => {
      setPhase('analyzing');
      setRows([]);
      setDoneCount(0);
      try {
        const { candidates, structuralSegments } = await runHighlightDetection(buffer, windowSec);
        const all = [...candidates, ...structuralSegments];
        if (all.length === 0) {
          setPhase('idle');
          showToast(t('batchPipelineNoSegments'), 'error');
          return;
        }

        const initialRows: PipelineRow[] = all.map((candidate, i) => ({
          key: `seg-${i}`,
          candidate,
          status: 'pending',
        }));
        setRows(initialRows);
        setPhase('running');

        const baseName = (fileName ?? 'Track').replace(/\.[^./]+$/, '');
        const zipEntries: ZipEntryInput[] = [];

        for (const row of initialRows) {
          try {
            updateRow(row.key, 'creating-project');
            const layers = createRandomLayerSet();
            const project = await createProjectFromCandidate(buffer, baseName, row.candidate, () => layers, {
              aspectRatio,
              cropToDefaultRatio,
            });

            updateRow(row.key, 'rendering');
            const wav = sliceAudioBufferToWav(buffer, row.candidate.startSec, row.candidate.endSec);
            const renderSource = new File([wav], 'segment.wav', { type: 'audio/wav' });

            const result = await new Promise<OfflineRenderResult>((resolve, reject) => {
              void startOfflineRender(
                renderSource,
                {
                  layers,
                  transform: { ...DEFAULT_TRANSFORM },
                  backgroundColor: DEFAULT_BACKGROUND_COLOR,
                  sensitivity: DEFAULT_AUDIO_SENSITIVITY,
                  smoothing: DEFAULT_AUDIO_SMOOTHING,
                  crossingDetectors: DEFAULT_CROSSING_DETECTORS.map((d) => ({ ...d })),
                  width: renderWidth,
                  height: renderHeight,
                  fps,
                  videoBitrate: renderBitrate,
                  cropToDefaultRatio,
                  removeWatermark,
                },
                {
                  onProgress: () => {},
                  onComplete: resolve,
                  onError: (message) => reject(new Error(message)),
                  onCancelled: () => reject(new Error('Render cancelled')),
                },
              );
            });

            if (result.kind === 'download') {
              const ext = result.mime.includes('mp4') ? 'mp4' : result.mime.includes('gif') ? 'gif' : 'webm';
              const entryName = buildExportFilename(project.name, Date.now(), 'local', ext, {
                technical: [`${renderWidth}x${renderHeight}`, `${fps}fps`],
              });
              zipEntries.push({ name: entryName, data: result.blob });
            }
            updateRow(row.key, 'done');
          } catch {
            updateRow(row.key, 'error');
          }
          setDoneCount((n) => n + 1);
        }

        if (zipEntries.length > 0) {
          setPhase('packaging');
          try {
            const zipBlob = await createZipBlob(zipEntries);
            const url = URL.createObjectURL(zipBlob);
            const brandSuffix = buildBrandSuffixFromUrl(window.location.host);
            const zipName = buildExportFilename(baseName, Date.now(), 'local', 'zip', {
              technical: [`${zipEntries.length}-clips`],
              brandSuffix,
            });
            triggerDownload(url, zipName);
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
          } catch {
            showToast(t('batchPipelineZipFailed'), 'error');
          }
        }
      } finally {
        setPhase('idle');
      }
    })();
  }, [phase, windowSec, fileName, aspectRatio, renderWidth, renderHeight, fps, renderBitrate, cropToDefaultRatio, removeWatermark, showToast, t, updateRow]);

  const isBusy = phase === 'decoding' || phase === 'analyzing' || phase === 'running' || phase === 'packaging';
  const hasFile = fileName !== null && phase !== 'decoding';

  const statusLabel = (status: RowStatus): string => {
    switch (status) {
      case 'pending': return t('batchPipelineStatusPending');
      case 'creating-project': return t('batchPipelineStatusCreatingProject');
      case 'rendering': return t('batchPipelineStatusRendering');
      case 'done': return t('batchPipelineStatusDone');
      case 'error': return t('batchPipelineStatusError');
    }
  };

  return (
    <TabContentBlock label="tabBatchPipeline" description={t('batchPipelineHint')}>
      <div className="highlights-tab">
        <div className="highlights-upload-row">
          <button className="btn" onClick={() => fileInputRef.current?.click()} disabled={isBusy}>
            <Upload size={14} /> {fileName ? t('batchPipelineChangeFile') : t('batchPipelinePickFile')}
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
                  disabled={isBusy}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          </div>
        )}

        {hasFile && (
          <div className="highlights-section">
            <h2 className="highlights-section-title">{t('batchPipelineExportSettingsTitle')}</h2>

            <div className="highlights-window-row">
              <span className="highlights-window-label">{t('aspectRatio')}</span>
              <div className="highlights-window-options">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    className={`highlights-window-btn${aspectRatio === ar ? ' active' : ''}`}
                    onClick={() => setAspectRatio(ar)}
                    disabled={isBusy}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>

            <div className="batch-pipeline-video-settings">
              <VideoSettingsControls
                resolution={resolution}
                resolutionOptions={RESOLUTION_OPTIONS}
                onResolutionChange={setResolution}
                fps={fps}
                fpsOptions={FPS_OPTIONS}
                onFpsChange={setFps}
                quality={quality}
                onQualityChange={setQuality}
                disabled={isBusy}
              />

              <LabeledToggle
                label={t('removeWatermark')}
                checked={removeWatermark}
                onChange={setRemoveWatermark}
                disabled={isBusy}
              />
              <LabeledToggle
                label={t('cropToDefaultRatio')}
                checked={cropToDefaultRatio}
                onChange={setCropToDefaultRatio}
                disabled={isBusy}
                hint={t('cropToDefaultRatioHint')}
              />
            </div>
          </div>
        )}

        {hasFile && (
          <div className="highlights-batch-row">
            <button className="btn" onClick={runPipeline} disabled={isBusy}>
              <Sparkles size={14} /> {t('batchPipelineRunButton')}
            </button>
          </div>
        )}
        {hasFile && <p className="highlights-window-hint">{t('batchPipelineDownloadHint')}</p>}

        {phase === 'analyzing' && <p className="highlights-status">{t('highlightsAnalyzing')}</p>}
        {phase === 'packaging' && <p className="highlights-status">{t('batchPipelinePackaging')}</p>}

        {rows.length > 0 && (
          <>
            <div className="export-progress">
              <div className="export-status">
                <div>{t('batchPipelineProgress')}</div>
                <div>{doneCount} / {rows.length}</div>
              </div>
              <div className="export-progress-bar">
                <div
                  className="export-progress-fill"
                  style={{ width: `${Math.round((doneCount / rows.length) * 100)}%` }}
                />
              </div>
            </div>

            <div className="highlights-candidates">
              {rows.map((row, i) => (
                <div key={row.key} className="highlights-candidate">
                  <span className="highlights-candidate-rank">#{i + 1}</span>
                  <span className="highlights-candidate-range">
                    {formatTime(row.candidate.startSec)} – {formatTime(row.candidate.endSec)}
                  </span>
                  <span className={`batch-pipeline-row-status batch-pipeline-row-status--${row.status}`}>
                    {statusLabel(row.status)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </TabContentBlock>
  );
}

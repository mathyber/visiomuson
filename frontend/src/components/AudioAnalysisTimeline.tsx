import { useState, type MouseEvent } from 'react';
import type { AudioAnalysisTimeline } from '@shared/audioTimelineAnalysis.js';
import { useT } from '../i18n/index.js';

interface Props {
  analysis: AudioAnalysisTimeline | null;
  currentTime: number;
  duration: number;
  isAnalyzing: boolean;
  canAnalyze: boolean;
  onAnalyze: () => void;
  onSeek: (time: number) => void;
}

const WIDTH = 1000;
const HEIGHT = 138;
const PLOT_TOP = 20;
const PLOT_HEIGHT = 92;

type FeatureKey = 'rms' | 'spectralFlux' | 'spectralCentroid' | 'spectralFlatness' | 'zcr';

const FEATURE_META: Array<{
  key: FeatureKey;
  shortLabel: string;
  labelKey: 'audioAnalysisRms' | 'audioAnalysisFlux' | 'audioAnalysisCentroid' | 'audioAnalysisFlatness' | 'audioAnalysisZcr';
  lineClass?: string;
  area?: boolean;
}> = [
  { key: 'rms', shortLabel: 'RMS', labelKey: 'audioAnalysisRms', area: true },
  { key: 'spectralFlux', shortLabel: 'Flux', labelKey: 'audioAnalysisFlux', lineClass: 'analysis-timeline__line--flux' },
  { key: 'spectralCentroid', shortLabel: 'Centroid', labelKey: 'audioAnalysisCentroid', lineClass: 'analysis-timeline__line--centroid' },
  { key: 'spectralFlatness', shortLabel: 'Flatness', labelKey: 'audioAnalysisFlatness', lineClass: 'analysis-timeline__line--flatness' },
  { key: 'zcr', shortLabel: 'ZCR', labelKey: 'audioAnalysisZcr', lineClass: 'analysis-timeline__line--zcr' },
];

function linePath(values: number[], width: number, top: number, height: number): string {
  if (values.length === 0) return '';
  return values
    .map((value, index) => {
      const x = values.length <= 1 ? 0 : (index / (values.length - 1)) * width;
      const y = top + (1 - value) * height;
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

function areaPath(values: number[], width: number, top: number, height: number): string {
  if (values.length === 0) return '';
  const line = linePath(values, width, top, height);
  return `${line} L ${width} ${(top + height).toFixed(2)} L 0 ${(top + height).toFixed(2)} Z`;
}

export default function AudioAnalysisTimeline({
  analysis,
  currentTime,
  duration,
  isAnalyzing,
  canAnalyze,
  onAnalyze,
  onSeek,
}: Props) {
  const { t } = useT();
  const [visibleFeatures, setVisibleFeatures] = useState<Record<FeatureKey, boolean>>({
    rms: true,
    spectralFlux: true,
    spectralCentroid: false,
    spectralFlatness: false,
    zcr: false,
  });
  const effectiveDuration = duration > 0 ? duration : analysis?.durationSec ?? 0;
  const playheadLeft = effectiveDuration > 0 ? Math.max(0, Math.min(100, (currentTime / effectiveDuration) * 100)) : 0;

  const handleSeek = (event: MouseEvent<HTMLDivElement>) => {
    if (!(effectiveDuration > 0)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onSeek(ratio * effectiveDuration);
  };

  const rms = analysis?.features.rms ?? [];
  const flux = analysis?.features.spectralFlux ?? [];
  const centroid = analysis?.features.spectralCentroid ?? [];
  const flatness = analysis?.features.spectralFlatness ?? [];
  const zcr = analysis?.features.zcr ?? [];
  const featureValues: Record<FeatureKey, number[]> = {
    rms,
    spectralFlux: flux,
    spectralCentroid: centroid,
    spectralFlatness: flatness,
    zcr,
  };

  const toggleFeature = (key: FeatureKey) => {
    setVisibleFeatures(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section className="analysis-timeline">
      <div className="analysis-timeline__header">
        <div>
          <div className="analysis-timeline__title">{t('audioAnalysisTitle')}</div>
          <div className="analysis-timeline__hint">
            {analysis ? `${analysis.library} | ${analysis.frameCount}` : t('audioAnalysisEmpty')}
          </div>
        </div>
        <button
          type="button"
          className="analysis-timeline__button"
          onClick={onAnalyze}
          disabled={!canAnalyze || isAnalyzing}
        >
          {isAnalyzing ? t('audioAnalysisRunning') : t('audioAnalysisAction')}
        </button>
      </div>

      <div className="analysis-timeline__toggles">
        {FEATURE_META.map((feature) => (
          <button
            key={feature.key}
            type="button"
            className={`analysis-timeline__toggle${visibleFeatures[feature.key] ? ' analysis-timeline__toggle--active' : ''}`}
            onClick={() => toggleFeature(feature.key)}
          >
            {t(feature.labelKey)}
          </button>
        ))}
      </div>

      <div className={`analysis-timeline__plot${analysis ? '' : ' analysis-timeline__plot--empty'}`} onClick={handleSeek} role="presentation">
        {analysis ? (
          <>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="analysis-timeline__svg" aria-hidden>
              {FEATURE_META.map((feature) => {
                if (!visibleFeatures[feature.key]) return null;
                const values = featureValues[feature.key];
                if (feature.area) {
                  return (
                    <path
                      key={feature.key}
                      d={areaPath(values, WIDTH, PLOT_TOP, PLOT_HEIGHT)}
                      className="analysis-timeline__area"
                    />
                  );
                }
                return (
                  <path
                    key={feature.key}
                    d={linePath(values, WIDTH, PLOT_TOP, PLOT_HEIGHT)}
                    className={`analysis-timeline__line ${feature.lineClass ?? ''}`}
                  />
                );
              })}
            </svg>
            <div className="analysis-timeline__legend">
              {FEATURE_META.filter((feature) => visibleFeatures[feature.key]).map((feature) => (
                <span key={feature.key}>{feature.shortLabel}</span>
              ))}
            </div>
            <div className="analysis-timeline__playhead" style={{ left: `${playheadLeft}%` }} />
          </>
        ) : (
          <div className="analysis-timeline__empty">{t('audioAnalysisEmpty')}</div>
        )}
      </div>
    </section>
  );
}

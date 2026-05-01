import { useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import type { AudioData } from '@shared/audioData.js';
import type { Ctx2D } from '@shared/canvas.js';
import { getPalette } from '../visualizer/palettes.js';
import type { Bias } from './Sidebar.js';

const CARD_W = 180;
const CARD_H = 100;
const PREVIEW_W = 854;
const PREVIEW_H = 480;
const FREQ_BINS = 128;
const WAVE_BINS = 256;
const STATIC_T = 1.8;

export type PickerPreviewData<T extends string> = Record<T, {
  label: { en: string; ru: string };
  icon: string;
  audioBias: Bias;
}>;

type PreviewRenderer = {
  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void;
};

function makeFakeAudioData(t: number, bias: Bias): AudioData {
  const st = t * bias.speed;
  const frequencies = new Float32Array(FREQ_BINS);
  for (let i = 0; i < FREQ_BINS; i++) {
    const norm = i / FREQ_BINS;
    const baseShape = (1 - norm) * bias.bassBoost + norm * bias.trebleBoost;
    const wave1 = 0.5 + 0.5 * Math.sin(st * 2.1 + norm * 6.28);
    const wave2 = 0.5 + 0.5 * Math.sin(st * 3.7 + norm * 12.56 + 1.2);
    const beat = 0.5 + 0.5 * Math.sin(st * 8.0);
    frequencies[i] = Math.min(1, Math.max(0, baseShape * (wave1 * 0.5 + wave2 * 0.3 + beat * 0.2)));
  }

  const octaveBands = new Float32Array(30);
  for (let i = 0; i < octaveBands.length; i++) {
    const bandPos = (i / Math.max(1, octaveBands.length - 1)) * (FREQ_BINS - 1);
    const idx0 = Math.floor(bandPos);
    const idx1 = Math.min(FREQ_BINS - 1, idx0 + 1);
    const frac = bandPos - idx0;
    octaveBands[i] = frequencies[idx0] * (1 - frac) + frequencies[idx1] * frac;
  }

  const waveform = new Float32Array(WAVE_BINS);
  for (let i = 0; i < WAVE_BINS; i++) {
    const norm = i / WAVE_BINS;
    waveform[i] = Math.sin(st * 4.0 + norm * 25.13) * 0.6
      + Math.sin(st * 7.3 + norm * 12.57) * 0.25
      + Math.sin(st * 13.1 + norm * 6.28) * 0.15;
  }

  const bass = (0.5 + 0.5 * Math.sin(st * 2.0)) * bias.bassBoost;
  const mid = 0.4 + 0.4 * Math.sin(st * 3.1 + 1.0);
  const treble = (0.3 + 0.3 * Math.sin(st * 5.7 + 2.0)) * bias.trebleBoost;
  const energy = (bass + mid + treble) / 3;
  const isBeat = Math.sin(st * 8.0) > 0.85;
  const beatPhase = (Math.sin(st * 8.0) + 1) / 2;

  return {
    frequencies, waveform, octaveBands,
    bass: Math.min(1, bass), mid, treble: Math.min(1, treble),
    subBass: Math.min(1, bass * 1.1),
    presence: 0.3 + 0.3 * Math.sin(st * 4.3 + 1.5),
    air: 0.2 + 0.2 * Math.sin(st * 6.1 + 3.0),
    spectralCentroid: 0.3 + 0.2 * Math.sin(st * 1.7),
    spectralFlux: Math.sin(st * 8.0) > 0.8 ? 0.6 : 0.1,
    energy, energySmoothed: energy * 0.85,
    isBeat, bpm: 128,
    beatStrength: isBeat ? 0.8 : 0.4,
    timeSinceLastBeat: ((1 - beatPhase) / 8) * 1000,
    beatPhase,
    deltaTime: 1 / 60,
    onsetStrength: Math.sin(st * 8.0) > 0.8 ? 0.7 : 0.1,
    kick: Math.min(1, bass * 0.9),
    snare: 0.2 + 0.2 * Math.sin(st * 4.1 + 1.0),
    hat: 0.15 + 0.15 * Math.sin(st * 7.3 + 2.0),
    beatConfidence: 0.7,
    tempoStability: 0.8,
    transientRate: 0.2 + 0.15 * Math.sin(st * 3.1),
    pitchHz: 220 * Math.pow(2, Math.sin(st * 0.5) * 0.5),
    pitchClass: Math.floor(Math.abs(Math.sin(st * 0.3)) * 12),
    pitchConfidence: 0.6,
    tonalRatio: 0.5 + 0.3 * Math.sin(st * 0.7),
    noiseRatio: 0.3 + 0.2 * Math.sin(st * 1.1),
    spectralRolloff: 0.4 + 0.2 * Math.sin(st * 1.3),
    spectralRolloffHz: 4000 + 2000 * Math.sin(st * 1.3),
    spectralFlatness: 0.2 + 0.1 * Math.sin(st * 2.1),
    spectralSpread: 0.3 + 0.2 * Math.sin(st * 1.7),
    spectralSkewness: 0.1 * Math.sin(st * 2.3),
    spectralKurtosis: 2 + Math.sin(st * 1.9),
    crestFactor: 3 + Math.abs(Math.sin(st * 2.5)),
    loudnessDb: -18 + energy * 12,
    dynamicRangeDb: 6 + Math.abs(Math.sin(st * 1.1)) * 6,
    energySlope: Math.sin(st * 4.0) * 0.1,
    novelty: Math.abs(Math.sin(st * 0.3)) * 0.5,
    feltImpact: Math.max(0, Math.sin(st * 8.0)) ** 1.6,
    feltHit: Math.sin(st * 8.0) > 0.92,
    feltHitStrength: Math.sin(st * 8.0) > 0.92 ? 0.9 : 0,
    rawImpact: Math.max(0, Math.sin(st * 8.0)) * 0.75,
    impactFloor: 0.14 + Math.max(0, Math.sin(st * 2.1)) * 0.08,
    impactPeak: 0.42 + Math.max(0, Math.sin(st * 8.0)) * 0.4,
    impactEventCandidate: Math.max(0, Math.sin(st * 8.0)) * 0.82,
    freshAttack: Math.sin(st * 8.0) > 0.88 ? 0.78 : 0.08,
  };
}

function PickerCard<T extends string>({
  item,
  palette,
  selected,
  label,
  onClick,
  bias,
  createRenderer,
}: {
  item: T;
  palette: string[];
  selected: boolean;
  label: string;
  onClick: () => void;
  bias: Bias;
  createRenderer: (item: T) => PreviewRenderer;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const startRef = useRef<number>(0);
  const hoveredRef = useRef(false);
  const rendererRef = useRef(createRenderer(item));
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const drawFrame = (time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!previewCanvasRef.current) {
      const preview = document.createElement('canvas');
      preview.width = PREVIEW_W;
      preview.height = PREVIEW_H;
      previewCanvasRef.current = preview;
    }
    const previewCanvas = previewCanvasRef.current;
    const previewCtx = previewCanvas.getContext('2d');
    if (!previewCtx) return;
    const data = makeFakeAudioData(time, bias);
    previewCtx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    rendererRef.current.draw(previewCtx as unknown as Ctx2D, data, PREVIEW_W, PREVIEW_H, palette);
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(previewCanvas, 0, 0, CARD_W, CARD_H);
  };

  useEffect(() => {
    rendererRef.current = createRenderer(item);
    if (!hoveredRef.current) drawFrame(STATIC_T);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, palette, bias, createRenderer]);

  useEffect(() => { drawFrame(STATIC_T); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startAnimation = () => {
    if (hoveredRef.current) return;
    hoveredRef.current = true;
    startRef.current = 0;
    const tick = (now: number) => {
      if (!hoveredRef.current) return;
      if (!startRef.current) startRef.current = now;
      drawFrame((now - startRef.current) / 1000);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const stopAnimation = () => {
    hoveredRef.current = false;
    cancelAnimationFrame(rafRef.current);
    drawFrame(STATIC_T);
  };

  return (
    <button
      className={`effect-card${selected ? ' effect-card--selected' : ''}`}
      onClick={onClick}
      title={label}
      onMouseEnter={startAnimation}
      onMouseLeave={stopAnimation}
    >
      <canvas ref={canvasRef} width={CARD_W} height={CARD_H} className="effect-card-canvas" />
      <span className="effect-card-label">{label}</span>
    </button>
  );
}

interface Props<T extends string> {
  title: string;
  current: T;
  paletteName: string;
  customPalette?: string[];
  items: T[];
  onSelect: (item: T) => void;
  onClose: () => void;
  previewData: PickerPreviewData<T>;
  lang: 'en' | 'ru';
  createRenderer: (item: T) => PreviewRenderer;
  isSecondaryItem?: (item: T) => boolean;
  secondarySectionTitle?: string;
}

export default function VisualPickerModal<T extends string>({
  title,
  current,
  paletteName,
  customPalette,
  items,
  onSelect,
  onClose,
  previewData,
  lang,
  createRenderer,
  isSecondaryItem,
  secondarySectionTitle,
}: Props<T>) {
  const palette = useMemo(
    () => paletteName === 'custom' && customPalette?.length ? customPalette : getPalette(paletteName),
    [paletteName, customPalette],
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const primaryItems = useMemo(
    () => items.filter((item) => !(isSecondaryItem?.(item) ?? false)),
    [items, isSecondaryItem],
  );
  const secondaryItems = useMemo(
    () => items.filter((item) => isSecondaryItem?.(item) ?? false),
    [items, isSecondaryItem],
  );

  const renderCards = (list: T[]) => list.map((item) => (
    <PickerCard
      key={item}
      item={item}
      palette={palette}
      selected={item === current}
      label={previewData[item].label[lang]}
      bias={previewData[item].audioBias}
      createRenderer={createRenderer}
      onClick={() => { onSelect(item); onClose(); }}
    />
  ));

  return (
    <div className="effect-picker-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="effect-picker-modal">
        <div className="effect-picker-header">
          <span className="effect-picker-title">{title}</span>
          <button className="effect-picker-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="effect-picker-content">
          <div className="effect-picker-grid">
            {renderCards(primaryItems)}
          </div>
          {secondaryItems.length > 0 && (
            <div className="effect-picker-secondary">
              <div className="effect-picker-section-title">{secondarySectionTitle ?? 'Admin'}</div>
              <div className="effect-picker-grid effect-picker-grid--secondary">
                {renderCards(secondaryItems)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

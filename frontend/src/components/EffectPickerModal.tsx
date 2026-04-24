import { useRef, useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { createEffectInstance } from '@shared/effects/registry.js';
import type { EffectName } from '@shared/effects/registry.js';
import type { AudioData } from '@shared/audioData.js';
import { getPalette } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import { Bias, EffectLayerPreviewData } from './Sidebar.js';

const CARD_W = 180;
const CARD_H = 100;
const FREQ_BINS = 128;
const WAVE_BINS = 256;

function makeFakeAudioData(t: number, bias: Bias): AudioData {
  const st = t * bias.speed;
  const frequencies = new Float32Array(FREQ_BINS);
  for (let i = 0; i < FREQ_BINS; i++) {
    const norm = i / FREQ_BINS;
    // Low freq boost + sinusoidal movement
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

  const bass   = (0.5 + 0.5 * Math.sin(st * 2.0)) * bias.bassBoost;
  const mid    = 0.4 + 0.4 * Math.sin(st * 3.1 + 1.0);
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

// ─── Single effect preview card ───────────────────────────────────────────────

interface CardProps {
  effectName: EffectName;
  palette: string[];
  selected: boolean;
  label: string;
  onClick: () => void;
  bias: Bias;
}

// Static timestamp used for the idle snapshot (mid-cycle so it looks lively)
const STATIC_T = 1.8;

function EffectCard({ effectName, palette, selected, label, onClick, bias }: CardProps) {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const rafRef     = useRef<number>(0);
  const startRef   = useRef<number>(0);
  const hoveredRef = useRef(false);
  // Fresh instance so preview never mutates the shared singleton
  const effectRef  = useRef(createEffectInstance(effectName));

  // Draw a single static frame (used on mount and on mouse-leave)
  const drawStatic = useRef(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const data = makeFakeAudioData(STATIC_T, bias);
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    effectRef.current.draw(ctx as unknown as import('@shared/canvas.js').Ctx2D, data, CARD_W, CARD_H, palette);
  });

  // Keep drawStatic in sync with current palette/bias without re-running the effect
  useEffect(() => {
    drawStatic.current = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const data = makeFakeAudioData(STATIC_T, bias);
      ctx.clearRect(0, 0, CARD_W, CARD_H);
      effectRef.current.draw(ctx as unknown as import('@shared/canvas.js').Ctx2D, data, CARD_W, CARD_H, palette);
    };
    // If not hovered, refresh the static frame immediately
    if (!hoveredRef.current) drawStatic.current();
  }, [effectName, palette, bias]);

  // Draw static frame on mount
  useEffect(() => { drawStatic.current(); }, []);

  const startAnimation = () => {
    if (hoveredRef.current) return;
    hoveredRef.current = true;
    startRef.current = 0;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frame = (ts: number) => {
      if (!hoveredRef.current) return;
      if (!startRef.current) startRef.current = ts;
      const t = (ts - startRef.current) / 1000;
      const data = makeFakeAudioData(t, bias);
      ctx.clearRect(0, 0, CARD_W, CARD_H);
      effectRef.current.draw(ctx as unknown as import('@shared/canvas.js').Ctx2D, data, CARD_W, CARD_H, palette);
      rafRef.current = requestAnimationFrame(frame);
    };

    rafRef.current = requestAnimationFrame(frame);
  };

  const stopAnimation = () => {
    hoveredRef.current = false;
    cancelAnimationFrame(rafRef.current);
    drawStatic.current();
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

// ─── Modal ────────────────────────────────────────────────────────────────────

interface Props {
  current: EffectName;
  paletteName: string;
  customPalette?: string[];
  effectNames: EffectName[];
  onSelect: (name: EffectName) => void;
  onClose: () => void;
  effectLayerPreviewData: EffectLayerPreviewData
}

export default function EffectPickerModal({
  current,
  paletteName,
  customPalette,
  effectNames,
  onSelect,
  onClose,
  effectLayerPreviewData,
}: Props) {
  const { t, lang } = useT();
  const palette = useMemo(
    () => paletteName === 'custom' && customPalette?.length ? customPalette : getPalette(paletteName),
    [paletteName, customPalette],
  );

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="effect-picker-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="effect-picker-modal">
        <div className="effect-picker-header">
          <span className="effect-picker-title">{t('chooseEffect')}</span>
          <button className="effect-picker-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="effect-picker-grid">
          {effectNames.map(name => (
            <EffectCard
              key={name}
              effectName={name}
              palette={palette}
              selected={name === current}
              label={effectLayerPreviewData[name].label[lang]}
              bias={effectLayerPreviewData[name].audioBias}
              onClick={() => { onSelect(name); onClose(); }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

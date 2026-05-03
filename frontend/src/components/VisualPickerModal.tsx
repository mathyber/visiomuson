import { useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import type { AudioData } from '@shared/audioData.js';
import type { Ctx2D } from '@shared/canvas.js';
import { scaleAudioData } from '@shared/renderUtils.js';
import { getPalette } from '../visualizer/palettes.js';
import type { Bias } from './Sidebar.js';

const CARD_W = 180;
const CARD_H = 100;
const PREVIEW_W = 854;
const PREVIEW_H = 480;
const FREQ_BINS = 128;
const WAVE_BINS = 256;
// Slower than real EDM so hover-preview kicks/snares/`isBeat` fire less often.
// (Hi-hat grid is derived from the same period — 16ths slow down too.)
const FAKE_BPM = 96;
const BEAT_PERIOD = 60 / FAKE_BPM;
// Lands early on beat 2 (snare backbeat) — same idea as before, retuned for FAKE_BPM.
const STATIC_T = 0.64;
// Preview-only sensitivity multiplier applied to the fake audio data
// before it reaches the renderer. Higher = punchier bars / lines in the
// picker thumbnails. Uses scaleAudioData's soft-saturation so values
// stay in [0, 1] without flat-clipping. Tune this single number to make
// previews more / less aggressive.
//   1.0 — raw fake data
//   1.4 — modest boost
//   1.8 — punchy (default)
//   2.5 — very aggressive (most bands near peak)
const PREVIEW_SENSITIVITY: number = 1.8;

export type PickerPreviewData<T extends string> = Record<T, {
  label: { en: string; ru: string };
  icon: string;
  audioBias: Bias;
}>;

type PreviewRenderer = {
  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void;
};

// Deterministic per-bin noise so the spectrum has organic FFT-like
// jaggedness instead of a perfectly smooth ridge.
function pseudoNoise(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function makeFakeAudioData(t: number, bias: Bias): AudioData {
  const st = t * bias.speed;

  // ── beat clock (4/4 at FAKE_BPM) ───────────────────────────────────────
  const beatIndex = Math.floor(st / BEAT_PERIOD);
  const beatPhase = (st / BEAT_PERIOD) % 1;

  // Sharp attack, exponential-ish decay — typical kick envelope.
  const kickEnv = Math.pow(Math.max(0, 1 - beatPhase), 3.5);
  // Snare on backbeats (2 & 4): every other beat.
  const isSnareBeat = beatIndex % 2 === 1;
  const snareEnv = isSnareBeat ? Math.pow(Math.max(0, 1 - beatPhase), 4) : 0;
  // 16th-note hi-hat ticks.
  const hatPhase16 = (st * 4 / BEAT_PERIOD) % 1;
  const hatEnv = Math.pow(Math.max(0, 1 - hatPhase16), 2.5) * 0.7;

  // Slow synth modulation that sweeps over time — gives the mid/high
  // bands movement that's independent of the beat grid.
  const synthMod = 0.55 + 0.25 * Math.sin(st * 0.7) + 0.2 * Math.sin(st * 1.3 + 1);
  const leadActive = 0.65 + 0.35 * Math.sin(st * 0.4);

  // Sidechain ducking — non-bass content briefly dips on each kick,
  // a defining EDM feel.
  const sidechain = 1 - kickEnv * 0.28;

  const frequencies = new Float32Array(FREQ_BINS);
  for (let i = 0; i < FREQ_BINS; i++) {
    const norm = i / (FREQ_BINS - 1);

    // Sub-bass mountain (~20-60 Hz region of the spectrum).
    const subShape = Math.exp(-Math.pow(norm / 0.04, 2));
    const sub = subShape * (0.55 + 0.45 * kickEnv) * bias.bassBoost;

    // Bass body (~60-200 Hz).
    const bassShape = Math.exp(-Math.pow((norm - 0.08) / 0.08, 2));
    const bass = bassShape * (0.45 + 0.4 * kickEnv) * bias.bassBoost * sidechain;

    // Snare crack body (~200-500 Hz).
    const snareShape = Math.exp(-Math.pow((norm - 0.16) / 0.06, 2));
    const snareBand = snareShape * (0.25 + 0.7 * snareEnv) * sidechain;

    // Synth body (~500 Hz – 2 kHz) with per-bin movement.
    const synthShape = Math.exp(-Math.pow((norm - 0.35) / 0.16, 2));
    const synthMovement = 0.55 + 0.4 * Math.sin(st * 2.4 + norm * 16);
    const synth = synthShape * synthMovement * leadActive * sidechain;

    // Lead presence (~2-6 kHz).
    const presShape = Math.exp(-Math.pow((norm - 0.6) / 0.12, 2));
    const presMovement = 0.45 + 0.35 * Math.sin(st * 3.1 + norm * 22);
    const pres = presShape * presMovement * synthMod * sidechain;

    // Hi-hat shimmer ramp (~6 kHz+).
    const hatShape = Math.max(0, (norm - 0.65) / 0.35);
    const hat = hatShape * (0.35 + 0.45 * hatEnv) * bias.trebleBoost * sidechain;

    // Air sparkle (~12 kHz+).
    const airShape = Math.max(0, (norm - 0.85) / 0.15);
    const air = airShape * (0.2 + 0.35 * hatEnv + 0.15 * Math.sin(st * 6.7 + i * 0.3))
      * bias.trebleBoost;

    // Bin-static FFT-like grain + a touch of slow time jitter.
    const grainBase = pseudoNoise(i * 1.7) * 0.55 + 0.45;
    const grainTime = pseudoNoise(i * 0.31 + Math.floor(st * 12) * 0.13) * 0.5 + 0.5;
    const grain = grainBase * 0.85 + grainTime * 0.15;

    const total = (sub + bass + snareBand + synth + pres + hat + air) * grain;
    frequencies[i] = Math.min(1, Math.max(0, total));
  }

  // Resample to 30 1/3-octave bands the renderers actually consume.
  // Linear mapping — the frequencies array is already shaped for the
  // visualizer's "linear" view (bass-on-left, treble-on-right).
  const octaveBands = new Float32Array(30);
  for (let i = 0; i < octaveBands.length; i++) {
    const bandPos = (i / Math.max(1, octaveBands.length - 1)) * (FREQ_BINS - 1);
    const idx0 = Math.floor(bandPos);
    const idx1 = Math.min(FREQ_BINS - 1, idx0 + 1);
    const frac = bandPos - idx0;
    octaveBands[i] = frequencies[idx0] * (1 - frac) + frequencies[idx1] * frac;
  }

  // Waveform: kick-shaped 240 Hz fundamental + harmonics + a little noise.
  const waveform = new Float32Array(WAVE_BINS);
  for (let i = 0; i < WAVE_BINS; i++) {
    const norm = i / WAVE_BINS;
    const wt = st + norm * 0.02;
    const wPhase = (wt / BEAT_PERIOD) % 1;
    const wKick = Math.pow(Math.max(0, 1 - wPhase), 2.5);
    waveform[i] = (
      Math.sin(wt * 2 * Math.PI * 60) * 0.55 * wKick * bias.bassBoost
      + Math.sin(wt * 2 * Math.PI * 220 + 0.3) * 0.18 * sidechain
      + Math.sin(wt * 2 * Math.PI * 880) * 0.12 * (0.5 + 0.5 * Math.sin(wt * 4)) * sidechain
      + (pseudoNoise(i + Math.floor(st * 80)) - 0.5) * 0.15 * (0.4 + hatEnv)
    );
  }

  const bassLevel = Math.min(1, (0.4 + 0.6 * kickEnv) * bias.bassBoost);
  const midLevel = Math.min(1, 0.3 + 0.3 * synthMod * leadActive + snareEnv * 0.4);
  const trebleLevel = Math.min(1, (0.25 + 0.5 * hatEnv) * bias.trebleBoost);
  const energy = (bassLevel + midLevel + trebleLevel) / 3;
  const isBeat = beatPhase < 0.08;

  return {
    frequencies, waveform, octaveBands,
    bass: bassLevel, mid: midLevel, treble: trebleLevel,
    subBass: Math.min(1, (0.5 + 0.5 * kickEnv) * bias.bassBoost),
    presence: Math.min(1, 0.3 + 0.35 * synthMod * leadActive),
    air: Math.min(1, (0.2 + 0.4 * hatEnv) * bias.trebleBoost),
    spectralCentroid: 0.28 + 0.12 * Math.sin(st * 1.1) + 0.15 * hatEnv,
    spectralFlux: Math.min(1, kickEnv * 0.6 + snareEnv * 0.5 + hatEnv * 0.2),
    energy, energySmoothed: energy * 0.85,
    isBeat, bpm: FAKE_BPM,
    beatStrength: kickEnv * 0.9,
    timeSinceLastBeat: beatPhase * BEAT_PERIOD * 1000,
    beatPhase,
    deltaTime: 1 / 60,
    onsetStrength: Math.min(1, kickEnv * 0.7 + snareEnv * 0.5 + hatEnv * 0.3),
    kick: Math.min(1, kickEnv * bias.bassBoost),
    snare: snareEnv * 0.8,
    hat: Math.min(1, hatEnv * bias.trebleBoost),
    beatConfidence: 0.85,
    tempoStability: 0.9,
    transientRate: 0.3 + 0.2 * Math.sin(st * 0.7),
    pitchHz: 220 * Math.pow(2, Math.sin(st * 0.5) * 0.5),
    pitchClass: Math.floor(Math.abs(Math.sin(st * 0.3)) * 12),
    pitchConfidence: 0.6,
    tonalRatio: 0.55 + 0.25 * Math.sin(st * 0.7),
    noiseRatio: 0.3 + 0.2 * hatEnv,
    spectralRolloff: 0.4 + 0.2 * Math.sin(st * 1.3) + 0.1 * hatEnv,
    spectralRolloffHz: 4000 + 2000 * Math.sin(st * 1.3) + 2000 * hatEnv,
    spectralFlatness: 0.2 + 0.1 * Math.sin(st * 2.1),
    spectralSpread: 0.3 + 0.2 * Math.sin(st * 1.7),
    spectralSkewness: 0.1 * Math.sin(st * 2.3),
    spectralKurtosis: 2 + Math.sin(st * 1.9),
    crestFactor: 3 + kickEnv * 2,
    loudnessDb: -18 + energy * 12,
    dynamicRangeDb: 6 + kickEnv * 4,
    energySlope: kickEnv > 0.7 ? 0.3 : (kickEnv > 0.2 ? -0.05 : 0),
    novelty: Math.abs(Math.sin(st * 0.3)) * 0.5,
    feltImpact: Math.pow(kickEnv, 1.4),
    feltHit: beatPhase < 0.05,
    feltHitStrength: beatPhase < 0.05 ? 0.9 : 0,
    rawImpact: kickEnv * 0.85,
    impactFloor: 0.14,
    impactPeak: 0.42 + kickEnv * 0.4,
    impactEventCandidate: kickEnv * 0.85,
    freshAttack: beatPhase < 0.05 ? 0.85 : 0.08,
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
  sensitivity,
}: {
  item: T;
  palette: string[];
  selected: boolean;
  label: string;
  onClick: () => void;
  bias: Bias;
  createRenderer: (item: T) => PreviewRenderer;
  sensitivity?: number;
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
    const rawData = makeFakeAudioData(time, { speed: 1, bassBoost: 0.3, trebleBoost: 0 });
    const data = sensitivity === 1
      ? rawData
      : scaleAudioData(rawData, sensitivity ?? PREVIEW_SENSITIVITY);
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
  sensitivity?: number;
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
  sensitivity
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
      sensitivity={sensitivity}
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

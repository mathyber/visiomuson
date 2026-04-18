import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

type Field = {
  label: string;
  value: number;
  bar?: boolean;
  invertBar?: boolean;
  format?: 'float' | 'int' | 'ms';
};

export class RenderDiagnostics extends BaseEffect {
  readonly name = 'Render Diagnostics';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    const pad = Math.round(Math.min(width, height) * 0.02);
    const fontSize = Math.max(9, Math.round(Math.min(width, height) * 0.016));
    const lineH = Math.round(fontSize * 1.4);
    const left = pad;
    const top = pad;
    const boxW = width - pad * 2;
    const boxH = height - pad * 2;
    const colSplit = Math.round(boxW * 0.32);

    // Background panel
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(left, top, boxW, boxH);

    // Border
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, boxW, boxH);

    // Header
    const fps = data.deltaTime > 0 ? 1 / data.deltaTime : 0;
    ctx.font = `${fontSize + 2}px monospace`;
    ctx.fillStyle = palette[0] ?? '#ffffff';
    ctx.textBaseline = 'top';
    ctx.fillText('Render Diagnostics', left + pad, top + pad);
    ctx.font = `${fontSize}px monospace`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`fps: ${fps.toFixed(1)}`, left + pad + colSplit, top + pad);

    // Derived stats
    const freq = data.frequencies;
    const wave = data.waveform;
    let freqPeak = 0;
    let freqSum = 0;
    let freqSumSq = 0;
    for (let i = 0; i < freq.length; i++) {
      const v = freq[i];
      freqSum += v;
      freqSumSq += v * v;
      if (v > freqPeak) freqPeak = v;
    }
    const freqMean = freq.length > 0 ? freqSum / freq.length : 0;
    const freqRms = freq.length > 0 ? Math.sqrt(freqSumSq / freq.length) : 0;

    let wavePeak = 0;
    let waveSumSq = 0;
    for (let i = 0; i < wave.length; i++) {
      const v = wave[i];
      const a = Math.abs(v);
      if (a > wavePeak) wavePeak = a;
      waveSumSq += v * v;
    }
    const waveRms = wave.length > 0 ? Math.sqrt(waveSumSq / wave.length) : 0;

    const fields: Field[] = [
      { label: 'bass', value: data.bass, bar: true },
      { label: 'mid', value: data.mid, bar: true },
      { label: 'treble', value: data.treble, bar: true },
      { label: 'subBass', value: data.subBass, bar: true },
      { label: 'presence', value: data.presence, bar: true },
      { label: 'air', value: data.air, bar: true },
      { label: 'spectralCentroid', value: data.spectralCentroid, bar: true },
      { label: 'spectralFlux', value: data.spectralFlux, bar: true },
      { label: 'energy', value: data.energy, bar: true },
      { label: 'energySmoothed', value: data.energySmoothed, bar: true },
      { label: 'beatStrength', value: data.beatStrength, bar: true },
      { label: 'beatPhase', value: data.beatPhase, bar: true },
      { label: 'isBeat', value: data.isBeat ? 1 : 0, format: 'int' },
      { label: 'bpm', value: data.bpm, format: 'int' },
      { label: 'timeSinceBeat', value: data.timeSinceLastBeat, format: 'ms', bar: true, invertBar: true },
      { label: 'freqPeak', value: freqPeak, bar: true },
      { label: 'freqMean', value: freqMean, bar: true },
      { label: 'freqRms', value: freqRms, bar: true },
      { label: 'wavePeak', value: wavePeak, bar: true },
      { label: 'waveRms', value: waveRms, bar: true },
      { label: 'freqBins', value: freq.length, format: 'int' },
      { label: 'waveBins', value: wave.length, format: 'int' },
      { label: 'onsetStrength', value: data.onsetStrength, bar: true },
      { label: 'kick', value: data.kick, bar: true },
      { label: 'snare', value: data.snare, bar: true },
      { label: 'hat', value: data.hat, bar: true },
      { label: 'beatConfidence', value: data.beatConfidence, bar: true },
      { label: 'tempoStability', value: data.tempoStability, bar: true },
      { label: 'transientRate', value: data.transientRate, bar: true },
      { label: 'pitchHz', value: data.pitchHz, format: 'float' },
      { label: 'pitchClass', value: data.pitchClass, format: 'int' },
      { label: 'pitchConfidence', value: data.pitchConfidence, bar: true },
      { label: 'tonalRatio', value: data.tonalRatio, bar: true },
      { label: 'noiseRatio', value: data.noiseRatio, bar: true },
      { label: 'spectralRolloff', value: data.spectralRolloff, bar: true },
      { label: 'spectralRolloffHz', value: data.spectralRolloffHz, format: 'int' },
      { label: 'spectralFlatness', value: data.spectralFlatness, bar: true },
      { label: 'spectralSpread', value: data.spectralSpread, bar: true },
      { label: 'spectralSkewness', value: data.spectralSkewness },
      { label: 'spectralKurtosis', value: data.spectralKurtosis },
      { label: 'crestFactor', value: data.crestFactor },
      { label: 'loudnessDb', value: data.loudnessDb },
      { label: 'dynamicRangeDb', value: data.dynamicRangeDb },
      { label: 'energySlope', value: data.energySlope },
      { label: 'novelty', value: data.novelty, bar: true },
      { label: 'feltImpact', value: data.feltImpact, bar: true },
      { label: 'feltHit', value: data.feltHit ? 1 : 0, format: 'int' },
      { label: 'feltHitStrength', value: data.feltHitStrength, bar: true },
      { label: 'rawImpact', value: data.rawImpact, bar: true },
      { label: 'impactFloor', value: data.impactFloor, bar: true },
      { label: 'impactPeak', value: data.impactPeak, bar: true },
      { label: 'impactEventCand', value: data.impactEventCandidate, bar: true },
      { label: 'freshAttack', value: data.freshAttack, bar: true },
    ];

    const panelZoneW = Math.round(boxW * 0.40);
    const panelZoneX = left + boxW - pad - panelZoneW;
    const tableRight = panelZoneX - Math.round(pad * 1.2);

    const contentTop = top + pad + lineH * 1.6;
    const contentBottom = top + boxH - pad - lineH * 2;
    const maxRows = Math.max(1, Math.floor((contentBottom - contentTop) / lineH));
    const tableWidth = Math.max(200, tableRight - (left + pad));
    const minSafeColW = Math.max(220, Math.round(boxW * 0.14));
    const maxColsByWidth = Math.max(1, Math.floor(tableWidth / minSafeColW));
    const desiredCols = Math.max(2, Math.min(4, Math.ceil(fields.length / maxRows)));
    const cols = Math.max(1, Math.min(desiredCols, maxColsByWidth));
    const colW = Math.floor(tableWidth / cols);
    const valueOffset = Math.round(colW * 0.46);
    const barOffset = Math.round(colW * 0.7);
    const barMaxW = Math.max(36, Math.round(colW * 0.24));

    for (let i = 0; i < fields.length; i++) {
      const col = Math.floor(i / maxRows);
      const row = i % maxRows;
      const xBase = left + pad + col * colW;
      const y = contentTop + row * lineH;
      if (xBase + colW > tableRight) break;

      const f = fields[i];
      const raw = f.value;
      const display =
        f.format === 'int' ? Math.round(raw).toString()
        : f.format === 'ms' ? `${Math.round(raw)} ms`
        : raw.toFixed(3);

      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(f.label, xBase, y);
      ctx.fillText(display, xBase + valueOffset, y);

      if (f.bar) {
        const norm = f.invertBar
          ? Math.max(0, 1 - raw / 1000)
          : Math.max(0, Math.min(1, raw));
        const bx = xBase + barOffset;
        const by = y + Math.round(lineH * 0.2);
        const bh = Math.round(lineH * 0.55);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(bx, by, barMaxW, bh);
        ctx.fillStyle = palette[0] ?? '#ffffff';
        ctx.fillRect(bx, by, barMaxW * norm, bh);
      }
    }

    // Mini spectrum + waveform panels (right column)
    const panelX = panelZoneX;
    const panelY = top + pad + lineH * 2.2;
    const panelW = panelZoneW;
    const panelH = Math.round(boxH * 0.22);

    // Spectrum
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(panelX, panelY, panelW, panelH);
    const bars = 48;
    for (let i = 0; i < bars; i++) {
      const idx = Math.floor((i / bars) * freq.length);
      const v = freq[idx] ?? 0;
      const h = Math.max(1, Math.round(panelH * v));
      const x = panelX + Math.round((i / bars) * panelW);
      ctx.fillStyle = palette[0] ?? '#ffffff';
      ctx.fillRect(x, panelY + panelH - h, Math.max(1, Math.floor(panelW / bars) - 1), h);
    }

    // Waveform
    const waveY = panelY + panelH + Math.round(pad * 1.2);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(panelX, waveY, panelW, panelH);
    ctx.strokeStyle = palette[1] ?? palette[0] ?? '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < wave.length; i++) {
      const x = panelX + (i / (wave.length - 1)) * panelW;
      const yy = waveY + panelH / 2 + wave[i] * (panelH * 0.42);
      if (i === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

export const renderDiagnosticsEffectDefinition = {
  ctor: RenderDiagnostics,
  icon: '?',
  label: { en: 'Render Diagnostics', ru: 'Диагностика' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  adminOnly: true,
} satisfies EffectDefinition;

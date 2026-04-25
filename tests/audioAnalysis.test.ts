import test from 'node:test';
import assert from 'node:assert/strict';

import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from '../shared/audioAnalysis.ts';
import { applyAudioSettings, applySpectrumFloorCut } from '../shared/renderUtils.ts';

const SAMPLE_RATE = 48_000;
const FPS = 30;

function makeSine(freq: number, amp = 1, n = FFT_SIZE): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE);
  }
  return out;
}

function makeMix(parts: Array<[number, number]>, n = FFT_SIZE): Float32Array {
  const out = new Float32Array(n);
  for (const [freq, amp] of parts) {
    for (let i = 0; i < n; i++) {
      out[i] += amp * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE);
    }
  }
  return out;
}

function maxValue(values: Float32Array): number {
  let max = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > max) max = values[i];
  }
  return max;
}

function countValuesAtCeiling(values: Float32Array): number {
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] === 1) count++;
  }
  return count;
}

function maxValueInHzRange(values: Float32Array, startHz: number, endHz: number): number {
  const binHz = SAMPLE_RATE / FFT_SIZE;
  const start = Math.max(0, Math.floor(startHz / binHz));
  const end = Math.min(values.length, Math.ceil(endHz / binHz));
  let max = 0;
  for (let i = start; i < end; i++) {
    if (values[i] > max) max = values[i];
  }
  return max;
}

test('pitch detection is accurate for in-range tones', () => {
  for (const freq of [55, 110, 445.3125, 880]) {
    const data = analyzeFrameFromSamples(makeSine(freq), SAMPLE_RATE, FPS, 1, 0, createAnalyzerState());
    assert.ok(Math.abs(data.pitchHz - freq) < freq * 0.01, `expected ${freq}, got ${data.pitchHz}`);
    assert.ok(data.pitchConfidence > 0.95, `expected high confidence for ${freq}, got ${data.pitchConfidence}`);
  }
});

test('pitch detection rejects out-of-range tones instead of aliasing them downward', () => {
  for (const freq of [1200, 2000, 4000]) {
    const data = analyzeFrameFromSamples(makeSine(freq), SAMPLE_RATE, FPS, 1, 0, createAnalyzerState());
    assert.equal(data.pitchHz, 0, `expected no pitch for ${freq}, got ${data.pitchHz}`);
    assert.equal(data.pitchConfidence, 0, `expected no confidence for ${freq}, got ${data.pitchConfidence}`);
  }
});

test('spectral centroid and rolloff are weighted by linear power, not visual dB bins', () => {
  const data = analyzeFrameFromSamples(
    makeMix([[200, 1], [4000, 0.1]]),
    SAMPLE_RATE,
    FPS,
    1,
    0,
    createAnalyzerState(),
  );

  const centroidHz = data.spectralCentroid * (SAMPLE_RATE / 2);
  assert.ok(centroidHz < 400, `expected low centroid, got ${centroidHz}`);
  assert.ok(data.spectralRolloffHz < 500, `expected low rolloff, got ${data.spectralRolloffHz}`);
});

test('octave bands follow sensitivity and smoothing settings', () => {
  const quietTone = makeSine(200, 0.3);

  const base = analyzeFrameFromSamples(quietTone, SAMPLE_RATE, FPS, 1, 0, createAnalyzerState());
  const boosted = analyzeFrameFromSamples(quietTone, SAMPLE_RATE, FPS, 2, 0, createAnalyzerState());
  assert.ok(
    maxValue(boosted.octaveBands) > maxValue(base.octaveBands),
    'expected sensitivity to boost octave band levels',
  );

  const smoothedState = createAnalyzerState();
  analyzeFrameFromSamples(quietTone, SAMPLE_RATE, FPS, 1, 0.9, smoothedState);
  const smoothedDecay = analyzeFrameFromSamples(new Float32Array(FFT_SIZE), SAMPLE_RATE, FPS, 1, 0.9, smoothedState);

  const unsmoothedState = createAnalyzerState();
  analyzeFrameFromSamples(quietTone, SAMPLE_RATE, FPS, 1, 0, unsmoothedState);
  const unsmoothedDecay = analyzeFrameFromSamples(new Float32Array(FFT_SIZE), SAMPLE_RATE, FPS, 1, 0, unsmoothedState);

  assert.ok(maxValue(smoothedDecay.octaveBands) > 0, 'expected octave bands to retain smoothing tail');
  assert.ok(maxValue(unsmoothedDecay.octaveBands) < 1e-6, 'expected no tail without smoothing');
});

test('spectrum floor cut removes quiet spectral bed while keeping peaks visible', () => {
  const raw = analyzeFrameFromSamples(
    makeMix([[220, 0.02], [1400, 0.45]]),
    SAMPLE_RATE,
    FPS,
    1,
    0,
    createAnalyzerState(),
  );
  const data = applySpectrumFloorCut(raw, 0.6);

  assert.ok(
    maxValueInHzRange(data.frequencies, 180, 260) < 0.15,
    'expected quiet low band to be trimmed near zero',
  );
  assert.ok(
    maxValueInHzRange(data.frequencies, 1300, 1500) > 0.35,
    'expected stronger spectral peak to survive floor trimming',
  );
});

test('audio settings boost spectrum without flattening it into a hard ceiling', () => {
  const raw = analyzeFrameFromSamples(
    makeMix([[220, 0.45], [660, 0.32], [1400, 0.24]]),
    SAMPLE_RATE,
    FPS,
    1,
    0,
    createAnalyzerState(),
  );
  const boosted = applyAudioSettings(raw, 3, 0);

  assert.ok(
    maxValue(boosted.octaveBands) > maxValue(raw.octaveBands),
    'expected high sensitivity to boost octave band levels',
  );
  assert.equal(
    countValuesAtCeiling(boosted.frequencies),
    0,
    'expected high sensitivity to preserve spectral headroom instead of clipping bins to 1',
  );
});

test('beat detection locks onto a simple 120 BPM kick pattern', () => {
  const durationSec = 6;
  const totalSamples = SAMPLE_RATE * durationSec;
  const audio = new Float32Array(totalSamples);

  for (let t = 0; t < durationSec; t += 0.5) {
    const idx = Math.round(t * SAMPLE_RATE);
    for (let k = 0; k < 200 && idx + k < audio.length; k++) {
      audio[idx + k] = Math.exp(-k / 40) * Math.sin((2 * Math.PI * 80 * k) / SAMPLE_RATE);
    }
  }

  const totalFrames = Math.ceil((audio.length / SAMPLE_RATE) * FPS);
  const frameSamples = new Float32Array(FFT_SIZE);
  const state = createAnalyzerState();
  let beatCount = 0;
  let lastBpm = 0;

  for (let i = 0; i < totalFrames; i++) {
    const centerSample = Math.round(((i + 0.5) / FPS) * SAMPLE_RATE);
    const start = centerSample - FFT_SIZE / 2;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < audio.length ? audio[idx] : 0;
    }

    const data = analyzeFrameFromSamples(frameSamples, SAMPLE_RATE, FPS, 1, 0, state);
    if (data.isBeat) {
      beatCount += 1;
      lastBpm = data.bpm;
    }
  }

  assert.ok(beatCount >= 8, `expected repeated beats, got ${beatCount}`);
  assert.equal(lastBpm, 120);
});

test('beat detection ignores sustained bass without fresh attacks', () => {
  const totalFrames = 90;
  const state = createAnalyzerState();
  let beatCount = 0;

  for (let i = 0; i < totalFrames; i++) {
    const data = analyzeFrameFromSamples(makeSine(80, 0.65), SAMPLE_RATE, FPS, 1, 0, state);
    if (data.isBeat) beatCount += 1;
  }

  assert.equal(beatCount, 0);
});

test('beat detection picks up moderate kicks over a sustained low tone', () => {
  const durationSec = 5;
  const totalSamples = SAMPLE_RATE * durationSec;
  const audio = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    audio[i] = 0.16 * Math.sin((2 * Math.PI * 95 * i) / SAMPLE_RATE);
  }

  for (let t = 0; t < durationSec; t += 0.5) {
    const idx = Math.round(t * SAMPLE_RATE);
    for (let k = 0; k < 260 && idx + k < audio.length; k++) {
      audio[idx + k] += 0.42 * Math.exp(-k / 48) * Math.sin((2 * Math.PI * 72 * k) / SAMPLE_RATE);
    }
  }

  const totalFrames = Math.ceil((audio.length / SAMPLE_RATE) * FPS);
  const frameSamples = new Float32Array(FFT_SIZE);
  const state = createAnalyzerState();
  let beatCount = 0;

  for (let i = 0; i < totalFrames; i++) {
    const centerSample = Math.round(((i + 0.5) / FPS) * SAMPLE_RATE);
    const start = centerSample - FFT_SIZE / 2;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < audio.length ? audio[idx] : 0;
    }

    const data = analyzeFrameFromSamples(frameSamples, SAMPLE_RATE, FPS, 1, 0, state);
    if (data.isBeat) beatCount += 1;
  }

  assert.ok(beatCount >= 7, `expected repeated moderate kicks, got ${beatCount}`);
});

test('beat minimum level gates otherwise valid low-frequency attacks', () => {
  const durationSec = 5;
  const totalSamples = SAMPLE_RATE * durationSec;
  const audio = new Float32Array(totalSamples);

  for (let t = 0; t < durationSec; t += 0.5) {
    const idx = Math.round(t * SAMPLE_RATE);
    for (let k = 0; k < 260 && idx + k < audio.length; k++) {
      audio[idx + k] += 0.42 * Math.exp(-k / 48) * Math.sin((2 * Math.PI * 72 * k) / SAMPLE_RATE);
    }
  }

  const countBeats = (beatMinLevel: number) => {
    const totalFrames = Math.ceil((audio.length / SAMPLE_RATE) * FPS);
    const frameSamples = new Float32Array(FFT_SIZE);
    const state = createAnalyzerState();
    let beatCount = 0;

    for (let i = 0; i < totalFrames; i++) {
      const centerSample = Math.round(((i + 0.5) / FPS) * SAMPLE_RATE);
      const start = centerSample - FFT_SIZE / 2;
      for (let k = 0; k < FFT_SIZE; k++) {
        const idx = start + k;
        frameSamples[k] = idx >= 0 && idx < audio.length ? audio[idx] : 0;
      }

      const data = analyzeFrameFromSamples(frameSamples, SAMPLE_RATE, FPS, 1, 0, state, beatMinLevel);
      if (data.isBeat) beatCount += 1;
    }
    return beatCount;
  };

  assert.ok(countBeats(0.02) >= 7, 'expected low threshold to keep valid kicks');
  assert.equal(countBeats(0.95), 0, 'expected high threshold to reject valid but lower columns');
});

test('beat detection ignores extremely quiet kick-like transients', () => {
  const durationSec = 5;
  const totalSamples = SAMPLE_RATE * durationSec;
  const audio = new Float32Array(totalSamples);

  for (let t = 0; t < durationSec; t += 0.5) {
    const idx = Math.round(t * SAMPLE_RATE);
    for (let k = 0; k < 260 && idx + k < audio.length; k++) {
      audio[idx + k] += 0.006 * Math.exp(-k / 48) * Math.sin((2 * Math.PI * 72 * k) / SAMPLE_RATE);
    }
  }

  const totalFrames = Math.ceil((audio.length / SAMPLE_RATE) * FPS);
  const frameSamples = new Float32Array(FFT_SIZE);
  const state = createAnalyzerState();
  let beatCount = 0;

  for (let i = 0; i < totalFrames; i++) {
    const centerSample = Math.round(((i + 0.5) / FPS) * SAMPLE_RATE);
    const start = centerSample - FFT_SIZE / 2;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < audio.length ? audio[idx] : 0;
    }

    const data = analyzeFrameFromSamples(frameSamples, SAMPLE_RATE, FPS, 3, 0, state);
    if (data.isBeat) beatCount += 1;
  }

  assert.equal(beatCount, 0);
});

test('beat detection ignores mid-band swells over sustained low body', () => {
  const durationSec = 5;
  const totalSamples = SAMPLE_RATE * durationSec;
  const audio = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    audio[i] = 0.16 * Math.sin((2 * Math.PI * 90 * i) / SAMPLE_RATE);
  }

  for (let t = 0.7; t < durationSec; t += 0.5) {
    const idx = Math.round(t * SAMPLE_RATE);
    for (let k = 0; k < 900 && idx + k < audio.length; k++) {
      audio[idx + k] += 0.52 * Math.exp(-k / 180) * Math.sin((2 * Math.PI * 900 * k) / SAMPLE_RATE);
    }
  }

  const totalFrames = Math.ceil((audio.length / SAMPLE_RATE) * FPS);
  const frameSamples = new Float32Array(FFT_SIZE);
  const state = createAnalyzerState();
  let beatCount = 0;

  for (let i = 0; i < totalFrames; i++) {
    const centerSample = Math.round(((i + 0.5) / FPS) * SAMPLE_RATE);
    const start = centerSample - FFT_SIZE / 2;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < audio.length ? audio[idx] : 0;
    }

    const data = analyzeFrameFromSamples(frameSamples, SAMPLE_RATE, FPS, 1, 0, state);
    if (data.isBeat) beatCount += 1;
  }

  assert.equal(beatCount, 0);
});

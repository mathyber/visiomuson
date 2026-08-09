import type { TrackCurve } from './highlightDetection.js';
import { checkerboardNovelty, DEFAULT_NOVELTY_RADIUS_SEC } from './selfSimilarity.js';

const FRAME_SEC = 0.5;
const HOP_SEC = 0.25;

let essentiaPromise: Promise<any> | null = null;

/**
 * essentia.js's "web" WASM build is compiled with `ENVIRONMENT_IS_WEB` hardcoded true, so its
 * one-time init path unconditionally touches `document`/`window` (script-dir/title lookups) —
 * neither exists in a module Worker (and module workers also lack `importScripts`, so the
 * alternative .es/.umd builds' own runtime environment detection misclassifies them too, falling
 * through to an unsupported "shell" mode). None of this is load-bearing for us — we already
 * override `locateFile` ourselves — so stub just enough to survive init; the actual per-frame
 * algorithm calls below are pure WASM/embind and never touch these.
 */
function polyfillBrowserGlobalsForInit(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  if (typeof g.document === 'undefined') {
    g.document = { title: '', currentScript: null };
  }
  if (typeof g.window === 'undefined') {
    g.window = globalThis;
  }
}

/** Lazy — the WASM binary is ~2MB, only fetched when the essentia engine is actually picked. */
function loadEssentia(): Promise<any> {
  if (!essentiaPromise) {
    essentiaPromise = (async () => {
      polyfillBrowserGlobalsForInit();
      const [{ default: EssentiaWASMFactory }, { default: Essentia }, wasmUrlModule] = await Promise.all([
        import('essentia.js/dist/essentia-wasm.web.js'),
        import('essentia.js/dist/essentia.js-core.es.js'),
        import('essentia.js/dist/essentia-wasm.web.wasm?url'),
      ]);
      const wasmUrl = (wasmUrlModule as unknown as { default: string }).default;
      // Emscripten's default locateFile resolves relative to document.currentScript, which
      // doesn't exist in a Worker — point it at the Vite-hashed asset URL explicitly.
      const wasmModule = await EssentiaWASMFactory({ locateFile: () => wasmUrl });
      return new Essentia(wasmModule);
    })();
  }
  return essentiaPromise;
}

/** Embind-bound VectorFloat instances hold WASM heap memory that JS GC can't reach. */
function safeDelete(value: unknown): void {
  if (value && typeof (value as { delete?: unknown }).delete === 'function') {
    (value as { delete: () => void }).delete();
  }
}

/**
 * Same `TrackCurve` shape as `computeTrackCurve` (highlightDetection.ts), computed via
 * essentia.js instead of our hand-rolled FFT: RMS/OnsetDetection for energy+onset, and an
 * HPCP (harmonic pitch-class / chroma) self-similarity checkerboard novelty in place of our
 * flux-based `novelty` proxy — a genuinely different, harmony-aware signal for
 * `findStructuralSegments` to key off of, not just a re-implementation of the same math.
 */
export async function computeTrackCurveEssentia(
  mono: Float32Array,
  sampleRate: number,
  onProgress?: (ratio: number) => void,
): Promise<TrackCurve> {
  const essentia = await loadEssentia();

  const frameSize = Math.max(256, Math.round(sampleRate * FRAME_SEC));
  const hopSize = Math.max(128, Math.round(sampleRate * HOP_SEC));
  const totalHops = Math.max(1, Math.floor((mono.length - frameSize) / hopSize) + 1);

  const energy = new Float32Array(totalHops);
  const onset = new Float32Array(totalHops);
  const hpcpMatrix: Float32Array[] = new Array(totalHops);

  const specSize = Math.floor(frameSize / 2) + 1;
  const zeroPhaseVec = essentia.arrayToVector(new Float32Array(specSize));
  const progressStep = Math.max(1, Math.floor(totalHops / 50));

  for (let i = 0; i < totalHops; i++) {
    const start = i * hopSize;
    const slice = mono.subarray(start, start + frameSize);
    let frameSamples = slice;
    if (slice.length !== frameSize) {
      const padded = new Float32Array(frameSize);
      padded.set(slice);
      frameSamples = padded;
    }

    const signalFrame = essentia.arrayToVector(frameSamples);
    const rmsOut = essentia.RMS(signalFrame);
    const windowOut = essentia.Windowing(signalFrame, true, frameSize, 'hann', 0, true);
    const spectrumOut = essentia.Spectrum(windowOut.frame, frameSize);
    const onsetOut = essentia.OnsetDetection(spectrumOut.spectrum, zeroPhaseVec, 'hfc', sampleRate);
    const peaksOut = essentia.SpectralPeaks(spectrumOut.spectrum, 0, 5000, 100, 40, 'frequency', sampleRate);
    const hpcpOut = essentia.HPCP(
      peaksOut.frequencies, peaksOut.magnitudes,
      true, 500, 0, 5000, false, 40, false, 'unitMax', 440, sampleRate, 12, 'squaredCosine', 1,
    );

    energy[i] = rmsOut.rms as number;
    onset[i] = onsetOut.onsetDetection as number;
    hpcpMatrix[i] = essentia.vectorToArray(hpcpOut.hpcp);

    safeDelete(signalFrame);
    safeDelete(windowOut.frame);
    safeDelete(spectrumOut.spectrum);
    safeDelete(peaksOut.frequencies);
    safeDelete(peaksOut.magnitudes);
    safeDelete(hpcpOut.hpcp);

    if (onProgress && i % progressStep === 0) onProgress(i / totalHops);
  }
  safeDelete(zeroPhaseVec);
  onProgress?.(1);

  const radiusFrames = Math.max(1, Math.round(DEFAULT_NOVELTY_RADIUS_SEC / HOP_SEC));
  const novelty = checkerboardNovelty(hpcpMatrix, radiusFrames);

  return { dt: HOP_SEC, energy, onset, novelty };
}

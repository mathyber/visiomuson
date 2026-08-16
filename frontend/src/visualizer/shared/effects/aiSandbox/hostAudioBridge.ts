import type { QuickJSContext, QuickJSHandle } from 'quickjs-emscripten-core';
import type { AudioData } from '../../audioData.js';

// Kept in sync BY HAND with backend/src/aiEffects/systemPrompt.ts.
const SCALAR_FIELDS = [
  'bass', 'mid', 'treble', 'subBass', 'presence', 'air',
  'spectralCentroid', 'spectralFlux', 'energy', 'energySmoothed', 'deltaTime',
  'onsetStrength', 'kick', 'snare', 'hat', 'transientRate',
  'pitchHz', 'pitchClass', 'pitchConfidence', 'tonalRatio', 'noiseRatio',
  'spectralRolloff', 'spectralRolloffHz', 'spectralFlatness', 'spectralSpread', 'spectralSkewness', 'spectralKurtosis',
  'crestFactor', 'loudnessDb', 'dynamicRangeDb', 'energySlope', 'novelty',
] as const satisfies readonly (keyof AudioData)[];

export interface HostAudioBridge {
  /** Persistent VM-side `data` object, built once per compile and updated in place every frame. */
  dataHandle: QuickJSHandle;
  /**
   * `elapsedSec` is `data.time` inside the sandbox — seconds since this generated source became
   * active, accumulated from `AudioData.deltaTime` by the caller (`AiCustomEffect`). This is the
   * only animation clock generated effects should use: there's no `Date`/`performance` inside the
   * sandbox (and even if there were, wall-clock time would desync from video time during offline
   * export, which doesn't render in real time).
   *
   * `crossing` is `data.crossing` inside the sandbox — `resolveCrossings(data, params.crossingSources)`
   * already resolved by the caller, i.e. the same per-layer "which detector(s) does this layer
   * listen to" the layer's Crossing Sources UI control sets for every other effect type
   * (`shared/renderUtils.ts`'s `resolveCrossings`). Exposed alongside the raw `data.crossings`
   * array (every detector, unfiltered) for effects that want to react to a specific one by index.
   */
  updateFrame(data: AudioData, elapsedSec: number, crossing: { active: boolean; level: number }): void;
  dispose(): void;
}

/** Whether `source` references any field the "Spectrum processing" panel (floorCut/power/
 * amplitude — see applySpectrumAmplitude/applySpectrumFloorCut/applySpectrumPower in
 * shared/renderUtils.ts) actually reshapes: `octaveBands` and `frequencies`. `rawOctaveBands`
 * deliberately does not count — it stays untouched by that panel by design (it's the raw feed for
 * crossing-detector visualization). Used to decide whether to even show that panel for a given
 * generated effect, since unlike hand-written effects (which either always or never read the
 * spectrum), each AI effect's own source is the only way to know. */
export function aiSourceUsesSpectrum(source: string): boolean {
  return /\boctaveBands\b/.test(source) || /\bfrequencies\b/.test(source);
}

export function buildHostAudioBridge(context: QuickJSContext, source: string): HostAudioBridge {
  // `frequencies`/`waveform` are 4096-element Float32Arrays — real per-frame marshalling cost at
  // 60fps if done unconditionally. Scan once at compile time and only pay for the ones the
  // generated effect actually references; octaveBands/rawOctaveBands (30 elements) are cheap
  // either way and always marshalled.
  const usesFrequencies = /\bfrequencies\b/.test(source);
  const usesWaveform = /\bwaveform\b/.test(source);
  // The raw per-detector array is the advanced/rare case (system prompt steers effects toward
  // the already-resolved `data.crossing` singular instead) — skip building N small objects a
  // frame for effects that never look at it.
  const usesCrossingsArray = /\bcrossings\b/.test(source);

  const dataHandle = context.newObject();
  const float32Wrapper = context.unwrapResult(context.evalCode('(buf) => new Float32Array(buf)'));

  function setNumber(key: string, value: number): void {
    const h = context.newNumber(value);
    context.setProp(dataHandle, key, h);
    h.dispose();
  }

  function setFloat32Array(key: string, arr: Float32Array): void {
    // .slice() so the transferred ArrayBuffer is exactly this view's bytes, not the whole
    // underlying pool the Float32Array might be a window into.
    const copy = arr.slice();
    const bufHandle = context.newArrayBuffer(copy.buffer);
    const value = context.unwrapResult(context.callFunction(float32Wrapper, context.undefined, bufHandle));
    bufHandle.dispose();
    context.setProp(dataHandle, key, value);
    value.dispose();
  }

  function fillCrossingLike(target: QuickJSHandle, c: { active: boolean; level: number }): void {
    const activeHandle = c.active ? context.true : context.false;
    context.setProp(target, 'active', activeHandle);
    activeHandle.dispose();
    const levelHandle = context.newNumber(c.level);
    context.setProp(target, 'level', levelHandle);
    levelHandle.dispose();
  }

  function setCrossings(crossings: AudioData['crossings']): void {
    const arrHandle = context.newArray();
    crossings.forEach((c, i) => {
      const item = context.newObject();
      fillCrossingLike(item, c);
      context.setProp(arrHandle, i, item);
      item.dispose();
    });
    context.setProp(dataHandle, 'crossings', arrHandle);
    arrHandle.dispose();
  }

  function setCrossing(crossing: { active: boolean; level: number }): void {
    const obj = context.newObject();
    fillCrossingLike(obj, crossing);
    context.setProp(dataHandle, 'crossing', obj);
    obj.dispose();
  }

  return {
    dataHandle,
    updateFrame(data: AudioData, elapsedSec: number, crossing: { active: boolean; level: number }) {
      for (const key of SCALAR_FIELDS) setNumber(key, data[key]);
      setNumber('time', elapsedSec);
      setFloat32Array('octaveBands', data.octaveBands);
      setFloat32Array('rawOctaveBands', data.rawOctaveBands);
      if (usesFrequencies) setFloat32Array('frequencies', data.frequencies);
      if (usesWaveform) setFloat32Array('waveform', data.waveform);
      if (usesCrossingsArray) setCrossings(data.crossings);
      setCrossing(crossing);
    },
    dispose() {
      // Defensive: a handle may already be disposed if dispose() somehow gets invoked twice for
      // the same compile generation — re-disposing an already-dead Lifetime throws
      // QuickJSUseAfterFree, so check `.alive` first (the library's own code uses this exact
      // guard, e.g. QuickJSDeferredPromise.disposeResolvers).
      if (float32Wrapper.alive) float32Wrapper.dispose();
      if (dataHandle.alive) dataHandle.dispose();
    },
  };
}

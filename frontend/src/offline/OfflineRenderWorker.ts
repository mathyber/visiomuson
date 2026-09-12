import {
  Muxer as WebmMuxer,
  ArrayBufferTarget as WebmBufferTarget,
  FileSystemWritableFileStreamTarget as WebmFsTarget,
} from 'webm-muxer';
import {
  Muxer as Mp4Muxer,
  ArrayBufferTarget as Mp4BufferTarget,
  FileSystemWritableFileStreamTarget as Mp4FsTarget,
} from 'mp4-muxer';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { getPalette } from '../visualizer/palettes.js';
import type { BaseEffect } from '@shared/effects/BaseEffect.js';
import { effectUsesFont, getEffectDefaults, getEffectSpectrumCommonDefaults, STATEFUL_EFFECT_NAMES, type EffectName } from '@shared/effects/registry.js';
import { pruneStatefulEffectCache, resolveEffectInstanceForDraw, warmUpStatefulEffects, layerDrawsAudioEffect } from '@shared/effects/perLayerStatefulEffects.js';
import type { ProcessorModule } from '@shared/modules/types.js';
import { resolvePluginProcessorInstance, resolvePluginPalette, prunePluginProcessorCache, warmUpPluginProcessors, PROJECT_PLUGIN_SCOPE, type PluginProcessorCache } from '@shared/modules/processors/resolvePluginProcessor.js';
import { collectOrderedUniqueLayerColors, resolveLayerPaletteColors } from '../layerColorRemap.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import type { BaseSpectrumRenderer } from '@shared/spectrum/BaseSpectrumRenderer.js';
import {
  DEFAULT_SPECTRUM_STYLE,
  pruneStatefulSpectrumCache,
  renderSpectrum,
  spectrumStyleUsesStatefulRenderer,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer, LayerProcessorInstance, ProcessorChainFields } from '../api/client.js';
import { buildGoogleFontCssRequestUrl, collectLayerText, getFontDef, parseWoff2Url, RENDER_FALLBACK_FONTS, resolveCustomFontUrl } from '../visualizer/fonts.js';
import { buildFontTextHint } from '@shared/fontTextHint.js';
import { type GifFrameData, decodeGifFrames, gifFrameAtTime, closeGifFrames } from '../visualizer/gifUtils.js';
import {
  loadThreeModule,
  buildTest3dLayerState,
  disposeTest3dLayerState,
  renderTest3dLayer,
  test3dStateNeedsRebuild,
  type Test3dLayerState,
} from '../visualizer/test3dLayer.js';
import { DEFAULT_THREE_D_EFFECT, getThreeDEffectDefaults, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import {
  toRgba,
  trailAlpha,
  computeDrawRect,
  drawText,
  drawShape,
  applyTransform,
  transformPoint,
  applyAudioSettings,
  applySpectrumCommonSettings,
  hasDistinctLayerAudioSettings,
  applyImageShapeClip,
  isImageClipMaskActive,
  computeImageClipPanPixelShift,
  isLayerActiveAtTime,
  resolveActiveSubtitleCueText,
  resolveKaraokeWordStates,
  scaleAudioData,
  generatorResScale,
  applyGeneratorContentScale,
  resolveLayerOpacity,
} from '@shared/renderUtils.js';
import { warpProcessor, layerMotionProcessor, transformProcessor, pulseProcessor, cropProcessor } from '@shared/modules/processors/index.js';
import { resolveProcessorChain } from '@shared/modules/resolveProcessorChain.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR } from '@shared/audioDefaults.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';
import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { DEFAULT_VISUAL_PREVIEW_BIAS, makeVisualPreviewAudioData, VISUAL_PREVIEW_SENSITIVITY } from '../visualizer/previewFakeAudio.js';

// ── Types ────────────────────────────────────────────────────

const WATERMARK_PATHS = [
  'M228.472 451.389L0 13.8888H134.028L199.306 147.917C205.324 159.491 210.88 171.065 215.972 182.639C221.065 193.75 226.157 206.482 231.25 220.833C236.343 206.482 241.435 193.75 246.528 182.639C251.62 171.065 257.176 159.491 263.194 147.917L328.472 13.8888H456.944L228.472 451.389Z',
  'M507.899 430.556V13.8888H628.733V430.556H507.899Z',
  'M858.16 444.444C829.919 444.444 801.215 439.815 772.049 430.556C743.345 421.296 720.891 408.796 704.688 393.056L734.549 279.167C747.975 297.685 766.493 313.889 790.104 327.778C814.178 341.667 838.947 348.611 864.41 348.611C881.539 348.611 893.808 345.37 901.215 338.889C909.086 332.407 913.021 324.537 913.021 315.278C913.021 304.63 909.086 296.991 901.215 292.361C893.345 287.268 885.243 283.102 876.91 279.861L818.576 257.639C805.613 252.546 790.799 245.602 774.132 236.806C757.465 228.009 742.882 215.509 730.382 199.306C718.345 183.102 712.326 161.806 712.326 135.417C712.326 111.343 718.345 89.1204 730.382 68.75C742.419 48.3796 759.78 31.9444 782.465 19.4445C805.613 6.4815 833.391 0 865.799 0C895.891 0 923.9 5.09253 949.826 15.2777C976.215 25.4629 995.428 36.8056 1007.47 49.3055L979.688 159.028C963.947 138.657 945.197 123.148 923.438 112.5C902.141 101.389 881.771 95.8334 862.326 95.8334C847.512 95.8334 836.632 98.8426 829.688 104.861C822.743 110.88 819.271 117.824 819.271 125.694C819.271 131.713 821.586 137.731 826.215 143.75C831.308 149.306 839.641 154.398 851.215 159.028L905.382 179.167C921.123 184.722 937.789 192.13 955.382 201.389C973.438 210.648 988.715 223.611 1001.22 240.278C1013.72 256.481 1019.97 278.935 1019.97 307.639C1019.97 347.917 1004.92 380.787 974.826 406.25C945.197 431.713 906.308 444.444 858.16 444.444Z',
  'M1090.91 430.556V13.8888H1211.74V430.556H1090.91Z',
  'M1508.53 444.444C1467.32 444.444 1429.59 434.491 1395.33 414.583C1361.07 394.676 1333.76 367.824 1313.39 334.028C1293.48 300.231 1283.53 262.963 1283.53 222.222C1283.53 181.019 1293.48 143.75 1313.39 110.417C1333.76 76.6203 1361.07 49.7685 1395.33 29.8611C1429.59 9.95369 1467.32 0 1508.53 0C1550.2 0 1587.93 9.95369 1621.72 29.8611C1655.98 49.7685 1683.07 76.6203 1702.97 110.417C1723.34 143.75 1733.53 181.019 1733.53 222.222C1733.53 262.963 1723.34 300.231 1702.97 334.028C1683.07 367.824 1655.98 394.676 1621.72 414.583C1587.93 434.491 1550.2 444.444 1508.53 444.444ZM1508.53 336.111C1529.36 336.111 1548.11 331.019 1564.78 320.833C1581.91 310.648 1595.33 296.991 1605.06 279.861C1615.24 262.268 1620.33 243.056 1620.33 222.222C1620.33 200.926 1615.24 181.713 1605.06 164.583C1595.33 147.454 1581.91 133.796 1564.78 123.611C1548.11 113.426 1529.36 108.333 1508.53 108.333C1487.7 108.333 1468.71 113.426 1451.58 123.611C1434.92 133.796 1421.49 147.454 1411.31 164.583C1401.58 181.713 1396.72 200.926 1396.72 222.222C1396.72 243.056 1401.58 262.268 1411.31 279.861C1421.49 296.991 1434.92 310.648 1451.58 320.833C1468.71 331.019 1487.7 336.111 1508.53 336.111Z',
  'M2636.84 448.445C2607.67 448.445 2580.13 441.5 2554.2 427.611C2528.28 413.26 2507.21 392.658 2491.01 365.806C2475.27 338.491 2467.4 305.621 2467.4 267.195V17.889H2588.23V251.223C2588.23 274.371 2595.17 294.972 2609.06 313.028C2623.42 331.084 2643.32 340.111 2668.79 340.111C2689.62 340.111 2708.14 332.704 2724.34 317.889C2741.01 302.611 2749.34 280.852 2749.34 252.611V17.889H2870.17V434.556H2760.45V390.806C2745.64 409.324 2727.35 423.676 2705.59 433.861C2684.3 443.584 2661.38 448.445 2636.84 448.445Z',
  'M3098.86 448.445C3070.62 448.445 3041.92 443.815 3012.75 434.556C2984.05 425.297 2961.6 412.797 2945.39 397.056L2975.25 283.167C2988.68 301.685 3007.2 317.889 3030.81 331.778C3054.88 345.667 3079.65 352.611 3105.11 352.611C3122.24 352.611 3134.51 349.371 3141.92 342.889C3149.79 336.408 3153.72 328.537 3153.72 319.278C3153.72 308.63 3149.79 300.991 3141.92 296.361C3134.05 291.269 3125.95 287.102 3117.61 283.861L3059.28 261.639C3046.32 256.546 3031.5 249.602 3014.84 240.806C2998.17 232.009 2983.59 219.509 2971.09 203.306C2959.05 187.102 2953.03 165.806 2953.03 139.417C2953.03 115.343 2959.05 93.1206 2971.09 72.7502C2983.12 52.3799 3000.48 35.9447 3023.17 23.4447C3046.32 10.4817 3074.1 4.00024 3106.5 4.00024C3136.6 4.00024 3164.6 9.09277 3190.53 19.278C3216.92 29.4631 3236.13 40.8058 3248.17 53.3058L3220.39 163.028C3204.65 142.658 3185.9 127.148 3164.14 116.5C3142.85 105.389 3122.47 99.8336 3103.03 99.8336C3088.22 99.8336 3077.34 102.843 3070.39 108.861C3063.45 114.88 3059.97 121.824 3059.97 129.695C3059.97 135.713 3062.29 141.732 3066.92 147.75C3072.01 153.306 3080.35 158.398 3091.92 163.028L3146.09 183.167C3161.83 188.722 3178.49 196.13 3196.09 205.389C3214.14 214.648 3229.42 227.611 3241.92 244.278C3254.42 260.482 3260.67 282.935 3260.67 311.639C3260.67 351.917 3245.62 384.787 3215.53 410.25C3185.9 435.713 3147.01 448.445 3098.86 448.445Z',
  'M3534.39 448.445C3493.19 448.445 3455.45 438.491 3421.19 418.584C3386.94 398.676 3359.62 371.824 3339.25 338.028C3319.34 304.232 3309.39 266.963 3309.39 226.223C3309.39 185.019 3319.34 147.75 3339.25 114.417C3359.62 80.6206 3386.94 53.7687 3421.19 33.8613C3455.45 13.9539 3493.19 4.00024 3534.39 4.00024C3576.06 4.00024 3613.79 13.9539 3647.58 33.8613C3681.84 53.7687 3708.93 80.6206 3728.83 114.417C3749.2 147.75 3759.39 185.019 3759.39 226.223C3759.39 266.963 3749.2 304.232 3728.83 338.028C3708.93 371.824 3681.84 398.676 3647.58 418.584C3613.79 438.491 3576.06 448.445 3534.39 448.445ZM3534.39 340.111C3555.22 340.111 3573.97 335.019 3590.64 324.834C3607.77 314.648 3621.19 300.991 3630.92 283.861C3641.1 266.269 3646.19 247.056 3646.19 226.223C3646.19 204.926 3641.1 185.713 3630.92 168.584C3621.19 151.454 3607.77 137.797 3590.64 127.611C3573.97 117.426 3555.22 112.334 3534.39 112.334C3513.56 112.334 3494.57 117.426 3477.44 127.611C3460.78 137.797 3447.35 151.454 3437.17 168.584C3427.44 185.713 3422.58 204.926 3422.58 226.223C3422.58 247.056 3427.44 266.269 3437.17 283.861C3447.35 300.991 3460.78 314.648 3477.44 324.834C3494.57 335.019 3513.56 340.111 3534.39 340.111Z',
  'M2238.25 10.5565L2457 429.557H2328.67L2266.17 301.196C2260.41 290.111 2255.09 279.027 2250.22 267.942C2245.34 257.301 2240.46 245.108 2235.59 231.363C2230.71 245.108 2225.84 257.301 2220.96 267.942C2216.09 279.027 2210.77 290.111 2205 301.196L2142.5 429.557H2019.5L2238.25 10.5565Z',
  'M1923.75 10.5565L2142.5 429.557H2014.18L1951.68 301.196C1945.91 290.111 1940.6 279.027 1935.72 267.942C1930.84 257.301 1925.97 245.108 1921.09 231.363C1916.22 245.108 1911.34 257.301 1906.46 267.942C1901.59 279.027 1896.27 290.111 1890.51 301.196L1828.01 429.557H1705L1923.75 10.5565Z',
  'M2019.5 429.557H2142.5L2081 311.753L2019.5 429.557Z',
  'M4137 455L3876 190L3915 200V440.906H3805V4L4033 213.5V18.0938H4137V455Z',
];

type InitMsg = {
  type: 'init';
  canvas: OffscreenCanvas;
  width: number;
  height: number;
  fps: number;

  /** Absolute frame index of the first encoded frame in the source track. */
  startFrame: number;
  /** Number of frames to encode (length of the export range). */
  totalFrames: number;
  /** See `OfflineRenderSettings.accuratePreroll` doc comment (OfflineRenderer.ts) — off by
   *  default, always uses the cheap bounded preroll window in `prerollRealRenderFrameCount`. */
  accuratePreroll?: boolean;

  /** Resampled-to-48 kHz audio (transferred). `right === left` for mono. */
  audioLeft: Float32Array;
  audioRight: Float32Array;
  audioSampleRate: number;
  audioChannels: number;
  /** Sample range in the resampled buffer that corresponds to the export range. */
  audioStartSample: number;
  audioEndSample: number;
  /**
   * Skips the real-audio analyzer/PCM pipeline entirely: each frame is driven by
   * `makeVisualPreviewAudioData` (the same synthetic beat used for hover-preview
   * canvases) instead of `audioLeft`/`audioRight`, no audio track is muxed in, and
   * `startFrame` must be 0 (there is no analyzer state to preroll/warm up).
   * Used to generate silent demo-catalog hover-preview clips.
   */
  useFakeAudio?: boolean;
  layers: Layer[];
  transform: EffectTransform;
  /** Project-level processor chain (crop/pulse/warp/motion/postFx on the whole scene) — `transform`
   * itself stays the separate field above, see `ProcessorChainFields`'s doc comment in `api/client.ts`. */
  processing?: ProcessorChainFields;
  cropToDefaultRatio?: boolean;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  crossingDetectors?: CrossingConfig[];
  removeWatermark?: boolean;
  timelineMode?: boolean;

  videoBitrate: number;
  /**
   * `'gif'` skips the VideoEncoder/AudioEncoder/muxer pipeline entirely:
   * frames are quantized and written with `gifenc`, the background fill is
   * skipped (see `isGifExport` in `renderScene`) so the canvas alpha channel
   * drives GIF transparency, and there is no audio track.
   */
  format: 'mp4' | 'webm' | 'gif';
  /**
   * Encoder codec string for `VideoEncoder.configure({ codec })`. Required
   * when `format === 'mp4'`. Examples: `avc1.640034`, `hvc1.1.6.L156.B0`,
   * `av01.0.13M.08`.
   */
  encoderCodec?: string;
  /**
   * Muxer-level codec name for `mp4-muxer`. Required when `format === 'mp4'`.
   * Determines how the video track is described in the MP4 metadata.
   */
  mp4MuxerCodec?: 'avc' | 'hevc' | 'av1';

  /**
   * Optional streaming output target. When provided, the worker calls
   * `createWritable()` on the handle and writes encoded data straight to disk
   * (OPFS) so the file never accumulates in RAM.  When `null`, the muxer
   * falls back to an in-memory `ArrayBufferTarget` and the final buffer is
   * posted back to the main thread.
   *
   * IMPORTANT: We pass the handle (cloneable across `postMessage`), not a
   * `FileSystemWritableFileStream` — the stream object is neither
   * structured-cloneable nor reliably transferable in current browsers.
   */
  fileHandle: FileSystemFileHandle | null;

  /**
   * Image bitmaps already decoded on the main thread (off the UI critical
   * path, on the browser's bitmap thread pool). The worker drops them into
   * its bitmap cache so `syncImageBitmaps` doesn't re-decode them.
   */
  preloadedBitmaps?: Array<{ id: string; url: string; bitmap: ImageBitmap }>;
};

type CancelMsg = { type: 'cancel' };
type WorkerInMsg = InitMsg | CancelMsg;

// ── Tunables ──────────────────────────────────────────────────

/** Cap the WebCodecs video encoder queue to keep memory bounded. */
const MAX_VIDEO_QUEUE = 8;
/** Audio encoder queue can be deeper (chunks are smaller). */
const MAX_AUDIO_QUEUE = 32;
/** Throttle progress messages to ≤10 Hz. */
const PROGRESS_THROTTLE_MS = 100;
/** Minimum wall-clock gap between event-loop yields inside long synchronous-ish frame loops.
 *  Time-based rather than a fixed frame count so heavy frames (3D scenes, dense processor
 *  chains) still yield often enough to keep the tab responsive — a frame-count gate lets any
 *  number of expensive frames run back-to-back before ever handing control back. */
const YIELD_INTERVAL_MS = 16;

// ── Render state (module-scoped — single render per worker) ──

const statefulEffectCache = new Map<string, BaseEffect>();
const statefulSpectrumCache = new Map<string, BaseSpectrumRenderer>();
/** Every repeatable 'plugin' processor instance (built-in kinds + 'aiCustom'), across both the
 * per-layer chains and the project-level chain — one shared cache keyed by
 * `${scopeId}:${instance.id}`, see `resolvePluginProcessor.ts`. */
const pluginProcessorCache: PluginProcessorCache = new Map<string, ProcessorModule>();

/**
 * Checked after every rendered frame (cheap — reads two already-set fields per stateful effect
 * instance, no real cost) for any instance reporting a permanent fault (e.g. an AI-generated
 * effect whose circuit breaker tripped). A layer that's actually broken must never be allowed to
 * render out the rest of the timeline blank/broken and still produce a file that looks like a
 * successful export — silently degrading is worse than failing outright, since the user has no
 * reason to suspect anything's wrong until they watch the result. Returns a message describing
 * the first faulted layer found, or null if everything's still healthy — the caller aborts the
 * render entirely on a non-null result rather than continuing.
 */
function findLayerFault(): string | null {
  for (const [key, effect] of statefulEffectCache) {
    const issue = effect.getRuntimeIssue?.();
    if (!issue) continue;
    const layerId = key.slice(0, key.lastIndexOf(':'));
    return `Layer ${layerId}: ${issue.message}`;
  }
  for (const [key, processor] of pluginProcessorCache) {
    const issue = processor.getRuntimeIssue?.();
    if (!issue) continue;
    const scopeId = key.slice(0, key.lastIndexOf(':'));
    if (scopeId === PROJECT_PLUGIN_SCOPE) return `Project processing: ${issue.message}`;
    return `Layer ${scopeId}: ${issue.message}`;
  }
  return null;
}

let ctx: OffscreenCanvasRenderingContext2D | null = null;
let canvas: OffscreenCanvas | null = null;
let width = 0, height = 0, fps = 30, totalFrames = 0;
let showWatermark = true;
let bgAlpha = trailAlpha(30);
let layers: Layer[] = [];
let globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
let globalProcessing: ProcessorChainFields = {};
let cropToDefaultRatio = false;
let backgroundColor = DEFAULT_BACKGROUND_COLOR;
let globalSensitivity = DEFAULT_AUDIO_SENSITIVITY;
let globalSmoothing = DEFAULT_AUDIO_SMOOTHING;
let globalCrossingDetectors: CrossingConfig[] = [];
let workingCanvas: OffscreenCanvas | null = null;
let workingCtx: OffscreenCanvasRenderingContext2D | null = null;
/** Generic 2-buffer ping-pong pool every layer's processor chain reads/writes through (migration
 * phase 6) — replaces the old named `postFxCanvas`/`warpCanvas`, see `VisualizerEngine.ts`'s
 * matching fields for the full rationale. */
let bufferA: OffscreenCanvas | null = null;
let bufferACtx: OffscreenCanvasRenderingContext2D | null = null;
let bufferB: OffscreenCanvas | null = null;
let bufferBCtx: OffscreenCanvasRenderingContext2D | null = null;
/** Same ping-pong pair as bufferA/B, but sized above LW×lh for a layer whose `transform.scale`
 * zooms in — see renderScene()'s `layerScaleUp` comment (VisualizerEngine.ts has the matching
 * fields/rationale). Only one pair: layers run sequentially. */
let bufferScaledA: OffscreenCanvas | null = null;
let bufferScaledACtx: OffscreenCanvasRenderingContext2D | null = null;
let bufferScaledB: OffscreenCanvas | null = null;
let bufferScaledBCtx: OffscreenCanvasRenderingContext2D | null = null;
let watermarkCanvas: OffscreenCanvas | null = null;
let timelineMode = false;
/** When true, the background fill is skipped so the canvas alpha channel can drive GIF transparency. */
let isGifExport = false;
/** When true, per-layer audio data is pre-boosted before the (clamped) sensitivity pipeline — see fakeAudioPrescaleForLayer(). */
let useFakeAudio = false;

/**
 * Fake preview data reads much "quieter" than real audio at the sensitivity values users
 * actually dial in for real tracks, so the effect/spectrum picker modals pre-boost the
 * synthetic signal itself before rendering (see VisualPickerPreviewCanvas.tsx) rather than
 * relying on layer/global sensitivity — which is clamped to [0.2, 3] in applyAudioSettings()
 * and can't reach the boost spectrum bars in particular need to look full. Mirrors those same
 * picker values so a project's fake-audio preview clip reads the same as its layers do there.
 */
function fakeAudioPrescaleForLayer(layer: Layer): number {
  const type = resolveGeneratorType(layer);
  if (type === 'spectrum') return 6;
  if (type === 'effect' || type === '3d') return VISUAL_PREVIEW_SENSITIVITY;
  return 1;
}

const imageBitmapCache = new Map<string, ImageBitmap>();
const gifFrameCache = new Map<string, GifFrameData>();
const loadedFonts = new Set<string>();
const loadedCharsByFamily = new Map<string, Set<string>>();
const layerPrevAudio = new Map<string, AudioData>();
let globalPrevAudio: AudioData | null = null;

// Diagnostic prototype ("3d" test layer) — see visualizer/test3dLayer.ts.
// Loaded up front (before the frame loop starts) rather than lazily, so exported
// frames stay deterministic instead of silently skipping the layer while it loads.
let threeModule: typeof import('three') | null = null;
const test3dStates = new Map<string, Test3dLayerState>();

async function ensureTest3dReady(currentLayers: Layer[]): Promise<void> {
  if (threeModule || !currentLayers.some(l => resolveGeneratorType(l) === '3d')) return;
  threeModule = await loadThreeModule();
}

function getTest3dCanvas(layer: Layer, w: number, h: number, audioData: AudioData | null, currentTimeSec: number): OffscreenCanvas | null {
  if (!threeModule) return null;
  const effectName = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
  const params = { ...getThreeDEffectDefaults(effectName), ...layer.threeDParams };
  let state = test3dStates.get(layer.id);
  if (!state || test3dStateNeedsRebuild(state, effectName, params)) {
    if (state) disposeTest3dLayerState(state);
    state = buildTest3dLayerState(threeModule, effectName, w, h, params);
    test3dStates.set(layer.id, state);
  }
  const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
    ? layer.customPalette
    : getPalette(layer.palette ?? 'neon');
  return renderTest3dLayer(state, w, h, currentTimeSec, audioData, palette, params, layer.generatorContentScale ?? 1);
}

let cancelled = false;
let lastProgressPostMs = 0;

// ── Helpers ───────────────────────────────────────────────────

function postProgress(framesEncoded: number, total: number, force = false): void {
  const now = Date.now();
  if (!force && now - lastProgressPostMs < PROGRESS_THROTTLE_MS) return;
  lastProgressPostMs = now;
  self.postMessage({ type: 'progress', framesEncoded, totalFrames: total });
}

async function yieldMicro(ms = 0): Promise<void> {
  await new Promise<void>((r) => setTimeout(r, ms));
}

async function waitEncoderDrain(encoder: VideoEncoder | AudioEncoder, max: number): Promise<void> {
  while (encoder.encodeQueueSize > max && !cancelled) {
    await yieldMicro(2);
  }
}

const imageLoadedUrlById = new Map<string, string>();

async function syncImageBitmaps(newLayers: Layer[]): Promise<void> {
  const activeIds = new Set(newLayers.map(l => l.id));
  for (const [id, bmp] of imageBitmapCache) {
    if (!activeIds.has(id)) {
      bmp.close();
      imageBitmapCache.delete(id);
      imageLoadedUrlById.delete(id);
    }
  }
  for (const [id, gif] of gifFrameCache) {
    if (!activeIds.has(id)) {
      closeGifFrames(gif);
      gifFrameCache.delete(id);
    }
  }
  for (const layer of newLayers) {
    const imageDataUrl = layer.imageParams?.imageDataUrl as string | undefined;
    if (resolveGeneratorType(layer) !== 'image' || !imageDataUrl) {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) { bmp.close(); imageBitmapCache.delete(layer.id); }
      const gif = gifFrameCache.get(layer.id);
      if (gif) { closeGifFrames(gif); gifFrameCache.delete(layer.id); }
      imageLoadedUrlById.delete(layer.id);
      continue;
    }
    const isAnimatedGif = !!layer.imageParams?.isAnimatedGif;
    const alreadyLoaded = imageLoadedUrlById.get(layer.id) === imageDataUrl
      && (isAnimatedGif ? gifFrameCache.has(layer.id) : imageBitmapCache.has(layer.id));
    if (alreadyLoaded) continue;

    // Evict stale cache entries when the URL changes.
    const oldBmp = imageBitmapCache.get(layer.id);
    if (oldBmp) { oldBmp.close(); imageBitmapCache.delete(layer.id); }
    const oldGif = gifFrameCache.get(layer.id);
    if (oldGif) { closeGifFrames(oldGif); gifFrameCache.delete(layer.id); }

    try {
      const resp = await fetch(imageDataUrl);
      const blob = await resp.blob();
      if (isAnimatedGif) {
        const gifData = await decodeGifFrames(blob);
        if (gifData) {
          gifFrameCache.set(layer.id, gifData);
          imageLoadedUrlById.set(layer.id, imageDataUrl);
          continue;
        }
        // ImageDecoder unavailable or single-frame GIF — fall through to static bitmap.
      }
      const bmp = await createImageBitmap(blob);
      imageBitmapCache.set(layer.id, bmp);
      imageLoadedUrlById.set(layer.id, imageDataUrl);
    } catch { /* skip if image fails to load */ }
  }
}

// Safari (all iOS browsers run WebKit) resolves `new FontFace(family, \`url(${src})\`)` inside a
// Worker with fetch mode "same-origin" regardless of the URL's actual origin, so it silently
// fails to even request cross-origin font files (e.g. fonts.gstatic.com) even though they send
// proper CORS headers — see https://developer.apple.com/forums/thread/744099. Fetching the bytes
// ourselves (a normal cross-document fetch(), unaffected by that bug) and constructing the
// FontFace from the ArrayBuffer works around it on every engine.
async function loadFontFaceFromUrl(family: string, src: string): Promise<FontFace> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`font fetch failed: ${res.status}`);
  const buf = await res.arrayBuffer();
  const face = new FontFace(family, buf);
  await face.load();
  return face;
}

async function syncFonts(newLayers: Layer[]): Promise<void> {
  const textHint = buildFontTextHint(collectLayerText(newLayers));
  const families = new Set<string>(RENDER_FALLBACK_FONTS);
  for (const layer of newLayers) {
    const layerFontFamily = layer.textParams?.fontFamily;
    const gt = resolveGeneratorType(layer);
    if ((gt === 'text' || gt === 'subtitles') && typeof layerFontFamily === 'string') families.add(layerFontFamily);
    if (gt === 'effect' && layer.effect === 'aicustom' && typeof layer.effectParams?.aiSource === 'string'
      && aiSourceUsesFont(layer.effectParams.aiSource) && typeof layer.effectParams?.aiFont === 'string') {
      families.add(layer.effectParams.aiFont);
    }
    if (gt === 'effect' && layer.effect && effectUsesFont(layer.effect as EffectName)
      && typeof layer.effectParams?.aiFont === 'string') {
      families.add(layer.effectParams.aiFont);
    }
    // See VisualizerEngine.ts's matching comment: every 'aiCustom' plugin processor instance's
    // own font, missed here before (nothing else in this pass ever looked at it), left it always
    // falling back.
    for (const inst of layer.processors ?? []) {
      if (inst.type !== 'plugin' || inst.kind !== 'aiCustom') continue;
      const source = typeof inst.params.source === 'string' ? inst.params.source : '';
      const font = inst.params.font;
      if (aiSourceUsesFont(source) && typeof font === 'string') families.add(font);
    }
  }
  for (const inst of globalProcessing.processors ?? []) {
    if (inst.type !== 'plugin' || inst.kind !== 'aiCustom') continue;
    const source = typeof inst.params.source === 'string' ? inst.params.source : '';
    const font = inst.params.font;
    if (aiSourceUsesFont(source) && typeof font === 'string') families.add(font);
  }

  const hasAllChars = (family: string): boolean => {
    const set = loadedCharsByFamily.get(family);
    if (!set) return false;
    for (const ch of textHint) {
      if (!set.has(ch)) return false;
    }
    return true;
  };

  const markCharsLoaded = (family: string): void => {
    let set = loadedCharsByFamily.get(family);
    if (!set) {
      set = new Set<string>();
      loadedCharsByFamily.set(family, set);
    }
    for (const ch of textHint) set.add(ch);
  };

  for (const family of families) {
    if (loadedFonts.has(family) && hasAllChars(family)) continue;
    const font = getFontDef(family);
    if (!font) {
      const customUrl = await resolveCustomFontUrl(family);
      if (!customUrl) {
        loadedFonts.add(family);
        markCharsLoaded(family);
        continue;
      }
      try {
        const face = await loadFontFaceFromUrl(family, customUrl);
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
        loadedFonts.add(family);
        markCharsLoaded(family);
      } catch {
        loadedFonts.add(family);
        markCharsLoaded(family);
      }
      continue;
    }
    try {
      let src: string | null = null;
      if (font.source === 'builtin' && font.builtinFile) {
        src = `/fonts/${font.builtinFile}`;
      } else if (font.source === 'google' && font.googleCssUrl) {
        const cssUrl = buildGoogleFontCssRequestUrl(font.googleCssUrl, textHint);
        const css = await fetch(cssUrl).then(r => r.text());
        src = parseWoff2Url(css, family);
      }
      if (src) {
        const face = await loadFontFaceFromUrl(family, src);
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      }
      loadedFonts.add(family);
      markCharsLoaded(family);
    } catch {
      loadedFonts.add(family);
      markCharsLoaded(family);
    }
  }
}

function prepareWatermark(): void {
  const base = Math.max(width, height);
  const wmW = Math.round(Math.min(base * 0.2, width * 0.8));
  const wmH = Math.round(wmW * (455 / 4137));
  const s = wmW / 4137;
  watermarkCanvas = new OffscreenCanvas(wmW, wmH);
  const wmCtx = watermarkCanvas.getContext('2d')!;
  wmCtx.scale(s, s);
  wmCtx.fillStyle = 'white';
  for (const d of WATERMARK_PATHS) {
    wmCtx.fill(new Path2D(d));
  }
}

function drawWatermark(): void {
  if (!ctx || !watermarkCanvas) return;
  const wmW = watermarkCanvas.width;
  const wmH = watermarkCanvas.height;
  const pad = Math.round(Math.max(width, height) * 0.015);
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.drawImage(watermarkCanvas, width - wmW - pad, height - wmH - pad);
  ctx.restore();
}

function renderScene(data: AudioData, currentTimeSec: number): void {
  if (!ctx) return;
  // Authoring resolution tracks the selected export quality instead of a fixed 1920x1080 —
  // otherwise every export (720p through 4k alike) composes at 1080p and gets stretched up or
  // down to the requested size, and any Transform zoom compounds that with a second stretch.
  // When cropToDefaultRatio is off, layers compose directly at the real output size. When it's
  // on, layers still compose onto a fixed 16:9 frame (the actual output aspect only crops/zooms
  // into it at the final blit below), but that frame's resolution now follows the chosen quality
  // tier's pixel count instead of always being 1920x1080 — `Math.min(width, height)` recovers it
  // regardless of aspect ratio/orientation, since `buildRenderSize` (useRenderAndRecording.ts)
  // anchors the tier to whichever of width/height is the short side.
  const qualityPx = Math.min(width, height);
  const LW = cropToDefaultRatio ? Math.round(qualityPx * 16 / 9) : width;
  const scale = width / LW;
  const outLh = Math.round(height / scale);
  const lh = cropToDefaultRatio ? qualityPx : outLh;

  if (!workingCanvas || workingCanvas.width !== LW || workingCanvas.height !== lh) {
    workingCanvas = new OffscreenCanvas(LW, lh);
    workingCtx = workingCanvas.getContext('2d')!;
    workingCtx.imageSmoothingQuality = 'high';
  }
  const wCtx = workingCtx!;
  if (!bufferA || bufferA.width !== LW || bufferA.height !== lh) {
    bufferA = new OffscreenCanvas(LW, lh);
    bufferACtx = bufferA.getContext('2d')!;
    bufferACtx.imageSmoothingQuality = 'high';
  }
  if (!bufferB || bufferB.width !== LW || bufferB.height !== lh) {
    bufferB = new OffscreenCanvas(LW, lh);
    bufferBCtx = bufferB.getContext('2d')!;
    bufferBCtx.imageSmoothingQuality = 'high';
  }

  pruneStatefulEffectCache(statefulEffectCache, layers);
  pruneStatefulSpectrumCache(statefulSpectrumCache, layers);
  prunePluginProcessorCache(pluginProcessorCache, layers, globalProcessing.processors);

  if (isGifExport) {
    // Leave the working canvas fully transparent instead of painting the
    // project background — GIF's 1-bit transparency then maps cleanly onto
    // alpha=0 pixels without any background color to key/fringe against.
    wCtx.clearRect(0, 0, LW, lh);
  } else {
    wCtx.fillStyle = toRgba(backgroundColor, bgAlpha);
    wCtx.fillRect(0, 0, LW, lh);
  }
  const globalData = applyAudioSettings(data, globalSensitivity, globalSmoothing, globalPrevAudio ?? undefined);
  globalPrevAudio = globalData;
  // Computed once per frame (not per 'aiCustom' step) — shared fallback palette for any layer/the
  // project scene that has no real palette of its own (image/text/shape/subtitles layers, and the
  // project-level step): the same derived color list the "Палитра цветов" project sidebar section
  // shows, instead of a hardcoded default.
  const projectColorsFallback = collectOrderedUniqueLayerColors(layers);
  for (const layer of layers) {
    if (layer.visible === false || resolveLayerOpacity(layer) === 0) continue;
    if (timelineMode && !isLayerActiveAtTime(layer, currentTimeSec)) continue;

    let layerData = globalData;
    if (useFakeAudio) {
      const boost = fakeAudioPrescaleForLayer(layer);
      layerData = applyAudioSettings(
        boost === 1 ? data : scaleAudioData(data, boost),
        layer.layerSensitivity ?? globalSensitivity,
        layer.layerSmoothing ?? globalSmoothing,
        layerPrevAudio.get(layer.id),
      );
      layerPrevAudio.set(layer.id, layerData);
    } else if (hasDistinctLayerAudioSettings(layer, globalSensitivity, globalSmoothing)) {
      layerData = applyAudioSettings(
        data,
        layer.layerSensitivity ?? globalSensitivity,
        layer.layerSmoothing ?? globalSmoothing,
        layerPrevAudio.get(layer.id),
      );
      layerPrevAudio.set(layer.id, layerData);
    } else {
      layerPrevAudio.delete(layer.id);
    }

    const generatorType = resolveGeneratorType(layer);
    const textRenderLayer: Layer & { karaokeWords?: { text: string; sung: boolean }[] } = generatorType === 'subtitles'
      ? {
          ...layer,
          text: resolveActiveSubtitleCueText(layer, currentTimeSec) ?? '',
          karaokeWords: resolveKaraokeWordStates(layer, currentTimeSec),
        }
      : layer;

    // 1. Draw the generator into buffer A — see `VisualizerEngine.ts`'s matching comment
    // (migration phase 6) for why this is always a fresh isolated buffer now, and why per-
    // generator "builtin" pulse (old image/text handling) is gone in favor of the generic chain
    // step below (every generator except shape, which keeps its own independent pulse).
    const chain = resolveProcessorChain(layer.processors);
    // A layer whose `transform` step zooms in would otherwise draw into the shared LW×lh buffer
    // and have Transform stretch that already-rasterized content — a real resolution loss, not
    // just the effect-proportions issue generatorResScale() above handles. When `transform` is
    // actually in this layer's chain and its scale zooms in, give this layer's whole chain
    // (generator through the last step) a bigger buffer up front instead, so the zoom draws from
    // real pixels; downscaled back to LW×lh only once, at the final composite below. Bucketed to
    // 0.5 steps and capped at 2x to bound how many distinct sizes bufferScaledA/B reallocate
    // between and how much extra work a zoomed layer costs. Static `transform.scale` only —
    // panZoom/spin (`layerMotion`) is time-varying and not accounted for here. Mirrors
    // VisualizerEngine.ts's matching comment.
    let layerScaleUp = 1;
    if (chain.some(inst => inst.type === 'transform')) {
      const t0 = { ...DEFAULT_TRANSFORM, ...(layer.transform ?? {}) };
      const rawScale = Math.max(t0.scale * t0.scaleX, t0.scale * t0.scaleY);
      if (rawScale > 1.1) layerScaleUp = Math.min(2, Math.ceil(rawScale * 2) / 2);
    }
    const layerLW = layerScaleUp > 1 ? Math.round(LW * layerScaleUp) : LW;
    const layerLh = layerScaleUp > 1 ? Math.round(lh * layerScaleUp) : lh;

    let srcCanvas: OffscreenCanvas;
    let srcCtx: OffscreenCanvasRenderingContext2D;
    let dstCanvas: OffscreenCanvas;
    let dstCtx: OffscreenCanvasRenderingContext2D;
    if (layerScaleUp > 1) {
      if (!bufferScaledA || bufferScaledA.width !== layerLW || bufferScaledA.height !== layerLh) {
        bufferScaledA = new OffscreenCanvas(layerLW, layerLh);
        bufferScaledACtx = bufferScaledA.getContext('2d')!;
        bufferScaledACtx.imageSmoothingQuality = 'high';
      }
      if (!bufferScaledB || bufferScaledB.width !== layerLW || bufferScaledB.height !== layerLh) {
        bufferScaledB = new OffscreenCanvas(layerLW, layerLh);
        bufferScaledBCtx = bufferScaledB.getContext('2d')!;
        bufferScaledBCtx.imageSmoothingQuality = 'high';
      }
      srcCanvas = bufferScaledA!; srcCtx = bufferScaledACtx!;
      dstCanvas = bufferScaledB!; dstCtx = bufferScaledBCtx!;
    } else {
      srcCanvas = bufferA!; srcCtx = bufferACtx!;
      dstCanvas = bufferB!; dstCtx = bufferBCtx!;
    }
    srcCtx.clearRect(0, 0, layerLW, layerLh);
    srcCtx.save();
    // Normalizes pixel-constant generators (spectrum/effect) against a logical 1080p-equivalent
    // frame — see generatorResScale()'s doc comment (VisualizerEngine.ts has the matching wrap).
    const resScale = generatorResScale(layerLW, layerLh);
    const generatorContentScale = layer.generatorContentScale ?? 1;
    if (generatorType === 'spectrum') {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      srcCtx.save();
      srcCtx.scale(resScale, resScale);
      applyGeneratorContentScale(srcCtx as unknown as Ctx2D, generatorContentScale, layerLW / resScale, layerLh / resScale);
      renderSpectrum(
        srcCtx as unknown as Ctx2D,
        layerData,
        layerLW / resScale,
        layerLh / resScale,
        palette,
        (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
        layer.spectrumCommon,
        { ...(layer.spectrumParams ?? {}), crossingSources: layer.crossingSources ?? [], __resScale: resScale },
        { cache: statefulSpectrumCache, layerId: layer.id },
        globalCrossingDetectors,
      );
      srcCtx.restore();
    } else if (generatorType === 'shape') {
      drawShape(srcCtx as unknown as Ctx2D, layer, layerLW, layerLh, layerData);
    } else if (generatorType === '3d') {
      const canvas3d = getTest3dCanvas(layer, layerLW, layerLh, layerData, currentTimeSec);
      if (canvas3d) srcCtx.drawImage(canvas3d, 0, 0, layerLW, layerLh);
    } else if (generatorType === 'image') {
      const gifData = gifFrameCache.get(layer.id);
      const bmp = gifData
        ? gifFrameAtTime(gifData, currentTimeSec * 1000)
        : imageBitmapCache.get(layer.id);
      if (bmp) {
        if (isImageClipMaskActive(layer)) {
          applyImageShapeClip(srcCtx as unknown as Ctx2D, layer, layerLW, layerLh, layerData);
        }
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, layerLW, layerLh, layer.imageParams?.fit as 'contain' | 'cover' | 'fill' | 'none' | undefined);
        const { px, py } = computeImageClipPanPixelShift(layer, layerLW, layerLh, dx, dy, dw, dh);
        srcCtx.drawImage(bmp, dx + px, dy + py, dw, dh);
      }
    } else if (generatorType === 'text' || generatorType === 'subtitles' || layer.text !== undefined) {
      drawText(srcCtx as unknown as Ctx2D, textRenderLayer, layerLW, layerLh);
    } else {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      const effectName = (layer.effect ?? 'waveform') as EffectName;
      const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams, crossingSources: layer.crossingSources ?? [], __resScale: resScale };
      const tunedData = applySpectrumCommonSettings(
        layerData,
        { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
      );
      srcCtx.save();
      srcCtx.scale(resScale, resScale);
      applyGeneratorContentScale(srcCtx as unknown as Ctx2D, generatorContentScale, layerLW / resScale, layerLh / resScale);
      resolveEffectInstanceForDraw(statefulEffectCache, layer.id, effectName).draw(
        srcCtx as unknown as Ctx2D,
        tunedData,
        layerLW / resScale,
        layerLh / resScale,
        palette,
        effectParams,
      );
      srcCtx.restore();
    }
    srcCtx.restore();

    // 2. Run this layer's processor chain — see `VisualizerEngine.ts`'s matching comment
    // (migration phase 6) for the default order and why it replaces the old pulseAfterWarp/
    // needsPulseCrop/usesBuiltinPulse special-casing.
    const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
    const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
    // Pulse pivots on the crop rect's center as it currently sits in the buffer, tracked forward
    // through any `transform` step that ran between Crop and Pulse (the common Crop→Transform→
    // Pulse case), not Crop's raw pre-transform position or the plain buffer center. `layerMotion`/
    // `warp` between them aren't tracked (motion is time-varying, warp is non-linear — not worth
    // the complexity here), so the pivot can still be slightly off if either sits between Crop and
    // Pulse in the chain.
    let pulsePivotX = layerLW / 2, pulsePivotY = layerLh / 2;

    const runStep = (step: (input: CanvasImageSource, output: Ctx2D) => void) => {
      dstCtx.clearRect(0, 0, layerLW, layerLh);
      step(srcCanvas, dstCtx as unknown as Ctx2D);
      const nc = srcCanvas, ncx = srcCtx;
      srcCanvas = dstCanvas; srcCtx = dstCtx;
      dstCanvas = nc; dstCtx = ncx;
    };

    const runProcessorStep = (inst: LayerProcessorInstance) => {
      switch (inst.type) {
        case 'crop':
          pulsePivotX = ((cl + (1 - cr)) / 2) * layerLW;
          pulsePivotY = ((ct + (1 - cb)) / 2) * layerLh;
          runStep((input, output) => cropProcessor.process(input, output, layerLW, layerLh, layerData, currentTimeSec, { left: cl, right: cr, top: ct, bottom: cb }));
          break;
        case 'pulse':
          runStep((input, output) => pulseProcessor.process(input, output, layerLW, layerLh, layerData, currentTimeSec, { intensity: layer.pulseIntensity ?? 0.3, pivot: { x: pulsePivotX, y: pulsePivotY } }));
          break;
        case 'warp':
          runStep((input, output) => warpProcessor.process(input, output, layerLW, layerLh, layerData, currentTimeSec, { warp: layer.warp }));
          break;
        case 'transform': {
          const t = { ...DEFAULT_TRANSFORM, ...(layer.transform ?? {}) };
          ({ x: pulsePivotX, y: pulsePivotY } = transformPoint(pulsePivotX, pulsePivotY, t, layerLW, layerLh));
          runStep((input, output) => transformProcessor.process(input, output, layerLW, layerLh, layerData, currentTimeSec, { layer }));
          break;
        }
        case 'layerMotion':
          runStep((input, output) => layerMotionProcessor.process(input, output, layerLW, layerLh, layerData, currentTimeSec, { layer }));
          break;
        case 'plugin': {
          // Image/text/shape/subtitles layers have no palette concept of their own
          // (resolveLayerPaletteColors returns [] for them) — fall back to the project-wide color
          // list instead of a hardcoded default, same as the project-level step below. Palette/
          // crossingSources are read by 'aiCustom' and by several built-ins too (NeonEdge's glow
          // tint, ChromaticAberration/ZoomBlast/Strobe's reactivity) — passed unconditionally to
          // every plugin instance since resolvePluginProcessorInstance has no per-kind branching.
          const ownColors = resolveLayerPaletteColors(layer);
          const aiPalette = ownColors.length > 0 ? ownColors
            : projectColorsFallback.length > 0 ? projectColorsFallback
            : getPalette('neon');
          const pluginPalette = resolvePluginPalette(inst.params, aiPalette);
          const instance = resolvePluginProcessorInstance(pluginProcessorCache, layer.id, inst.kind, inst.id);
          runStep((input, output) => instance.process(input, output, layerLW, layerLh, layerData, currentTimeSec, {
            palette: pluginPalette,
            crossingSources: layer.crossingSources ?? [],
            ...inst.params,
          }));
          break;
        }
      }
    };

    for (const inst of chain) {
      runProcessorStep(inst);
    }

    // 3. Composite the finished chain onto the working canvas — blendMode still applies here,
    // uniformly, since it needs the layers already on this shared canvas (see ColorGradeProcessor.ts's
    // doc comment). Opacity applies via its own 'opacity' plugin step if one's in the chain —
    // already baked into srcCanvas if present, otherwise this layer never had one and defaults to
    // fully opaque.
    // Explicit destination size (not srcCanvas's own natural size) downscales a `layerScaleUp`
    // buffer back to LW×lh here — the one and only downscale, for zoomed layers.
    wCtx.save();
    wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    wCtx.drawImage(srcCanvas, 0, 0, LW, lh);
    wCtx.restore();
  }

  // Project-level processor chain (crop/pulse/warp/transform/motion/postFx) on the fully-
  // composited working canvas — mirrors `VisualizerEngine.ts`'s matching comment (migration:
  // project-level processing) for why `transform` is consumed *inside* this chain now instead of
  // combined with the cropToDefaultRatio cover-scale in one blit, and the one disclosed edge-case
  // difference that causes (offsetY reads relative to the fixed 16:9 authoring frame's height
  // instead of the true export height, only when cropToDefaultRatio is on AND offsetY is nonzero
  // AND the output aspect differs from 16:9). `bufferA`/`bufferB` are free at this point.
  const gcl = globalProcessing.cropLeft ?? 0, gcr = globalProcessing.cropRight ?? 0;
  const gct = globalProcessing.cropTop ?? 0, gcb = globalProcessing.cropBottom ?? 0;
  const globalChain = resolveProcessorChain(globalProcessing.processors);
  // See the per-layer loop's matching comment: tracks the crop rect's center forward through any
  // `transform` step before Pulse, instead of pivoting on the raw pre-transform position.
  let globalPulsePivotX = LW / 2, globalPulsePivotY = lh / 2;

  let sceneCanvas: OffscreenCanvas = workingCanvas;
  if (globalChain.length > 0) {
    // See VisualizerEngine.ts's matching comment: never let the global chain's ping-pong land
    // its output back in `workingCanvas` (the persistent trail accumulator) — copy into bufferA
    // first and ping-pong exclusively between bufferA/bufferB instead.
    bufferACtx!.clearRect(0, 0, LW, lh);
    bufferACtx!.drawImage(workingCanvas, 0, 0);
    let gSrcCanvas: OffscreenCanvas = bufferA!;
    let gSrcCtx = bufferACtx!;
    let gDstCanvas = bufferB!;
    let gDstCtx = bufferBCtx!;
    const runGlobalStep = (step: (input: CanvasImageSource, output: Ctx2D) => void) => {
      gDstCtx.clearRect(0, 0, LW, lh);
      step(gSrcCanvas, gDstCtx as unknown as Ctx2D);
      const nc = gSrcCanvas, ncx = gSrcCtx;
      gSrcCanvas = gDstCanvas; gSrcCtx = gDstCtx;
      gDstCanvas = nc; gDstCtx = ncx;
    };
    for (const inst of globalChain) {
      switch (inst.type) {
        case 'crop':
          globalPulsePivotX = ((gcl + (1 - gcr)) / 2) * LW;
          globalPulsePivotY = ((gct + (1 - gcb)) / 2) * lh;
          runGlobalStep((input, output) => cropProcessor.process(input, output, LW, lh, globalData, currentTimeSec, { left: gcl, right: gcr, top: gct, bottom: gcb }));
          break;
        case 'pulse':
          runGlobalStep((input, output) => pulseProcessor.process(input, output, LW, lh, globalData, currentTimeSec, { intensity: globalProcessing.pulseIntensity ?? 0.3, pivot: { x: globalPulsePivotX, y: globalPulsePivotY } }));
          break;
        case 'warp':
          runGlobalStep((input, output) => warpProcessor.process(input, output, LW, lh, globalData, currentTimeSec, { warp: globalProcessing.warp }));
          break;
        case 'transform':
          ({ x: globalPulsePivotX, y: globalPulsePivotY } = transformPoint(globalPulsePivotX, globalPulsePivotY, globalTransform, LW, lh));
          runGlobalStep((input, output) => transformProcessor.process(input, output, LW, lh, globalData, currentTimeSec, { layer: { transform: globalTransform } }));
          break;
        case 'layerMotion':
          runGlobalStep((input, output) => layerMotionProcessor.process(input, output, LW, lh, globalData, currentTimeSec, { layer: globalProcessing }));
          break;
        case 'plugin': {
          const instance = resolvePluginProcessorInstance(pluginProcessorCache, PROJECT_PLUGIN_SCOPE, inst.kind, inst.id);
          const aiPalette = projectColorsFallback.length > 0 ? projectColorsFallback : getPalette('neon');
          const pluginPalette = resolvePluginPalette(inst.params, aiPalette);
          runGlobalStep((input, output) => instance.process(input, output, LW, lh, globalData, currentTimeSec, {
            palette: pluginPalette,
            crossingSources: [],
            ...inst.params,
          }));
          break;
        }
      }
    }
    sceneCanvas = gSrcCanvas;
  }

  ctx.save();
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, LW, outLh);
  const coverScale = Math.max(1, outLh / lh);
  applyTransform(ctx as unknown as Ctx2D, { ...DEFAULT_TRANSFORM, scale: coverScale }, LW, outLh, LW, lh);
  ctx.drawImage(sceneCanvas, 0, 0);
  ctx.restore();

  if (showWatermark) drawWatermark();
}

// ── Streaming audio analyser ─────────────────────────────────
//
// Mirrors the historical backend analyzer:
//   1) FFT/beat-detection runs at PREVIEW_ANALYSIS_FPS (30 Hz), with a
//      *trailing* FFT window that ends at the analysis frame's timestamp.
//   2) Render frames sample the latest analysis frame and suppress one-shot
//      events (`isBeat`, `feltHit`) on duplicates.
//
// Why 30 Hz: the live preview's WebAudio AnalyserNode produces trailing FFT
// windows at ~30 Hz, and the beat-detector's adaptive thresholds
// (`impactFloor`, `impactPeak`, `energyHistory[43]`, etc.) are calibrated for
// that update rate. Running analyze at the render fps (60 / 120 Hz) shrinks
// the effective history window 2-4× and silently breaks beat detection —
// `isBeat` never fires, dependent effects (Heart Pulse, etc.) never pulse.

const PREVIEW_ANALYSIS_FPS = 30;

interface AudioSourceWindow {
  /** Mono PCM (mixed from stereo) at `sampleRate`. */
  mono: Float32Array;
  sampleRate: number;
}

function mixToMonoFromChannels(left: Float32Array, right: Float32Array): Float32Array {
  if (left === right) {
    return left;
  }
  const out = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) {
    out[i] = (left[i] + right[i]) * 0.5;
  }
  return out;
}

interface StreamingAnalyzer {
  /** Render a single render-fps frame. Internally advances the underlying
   *  30-Hz analyzer state to catch up to (and not past) the requested
   *  render time, then maps the latest analysis frame onto the render fps. */
  forRenderFrame(absRenderFrame: number): AudioData;
  /** Reset the mapping cursor (does NOT reset the analyzer state). Use this
   *  between phases (e.g. preroll → encoding) so duplicate-frame suppression
   *  doesn't accidentally swallow the very first beat of the encoded range. */
  resetMappingCursor(): void;
}

function createStreamingAnalyzer(
  source: AudioSourceWindow,
  renderFps: number,
): StreamingAnalyzer {
  const state = createAnalyzerState();
  const scratch = new Float32Array(FFT_SIZE);
  let nextAnalysisIndex = 0;
  let lastAnalysisData: AudioData | null = null;
  let lastAnalysisIndex = -1;
  let prevMappedAnalysisIndex = -1;

  const advance = (targetIndex: number): void => {
    while (nextAnalysisIndex <= targetIndex) {
      const i = nextAnalysisIndex;
      // Window ends at i/fps (the frame's own virtual timestamp), matching the
      // live-preview path where getFloatTimeDomainData is called at time i*33ms
      // and returns samples up to that moment.  Using (i+1) would shift the
      // window 33 ms forward, causing isBeat to fire one analysis frame early.
      const endSample = Math.round((i / PREVIEW_ANALYSIS_FPS) * source.sampleRate);
      const start = endSample - FFT_SIZE;
      for (let k = 0; k < FFT_SIZE; k++) {
        const idx = start + k;
        scratch[k] = idx >= 0 && idx < source.mono.length ? source.mono[idx] : 0;
      }
      lastAnalysisData = analyzeFrameFromSamples(
        scratch,
        source.sampleRate,
        PREVIEW_ANALYSIS_FPS,
        1,
        0,
        state,
        globalCrossingDetectors,
      );
      lastAnalysisIndex = i;
      nextAnalysisIndex++;
    }
  };

  const cloneForRenderFrame = (src: AudioData, _renderTimeMs: number, _analysisTimeMs: number, _repeat: boolean): AudioData => {
    return { ...src, deltaTime: 1 / renderFps };
  };

  return {
    forRenderFrame(absRenderFrame: number): AudioData {
      const renderTimeSec = absRenderFrame / renderFps;
      const wantedIndex = Math.max(0, Math.floor(renderTimeSec * PREVIEW_ANALYSIS_FPS));
      advance(wantedIndex);
      // `lastAnalysisData` is non-null after advance() when sampleRate > 0.
      const src = lastAnalysisData!;
      const repeat = wantedIndex === prevMappedAnalysisIndex;
      prevMappedAnalysisIndex = wantedIndex;
      // analysisTimeMs is the virtual clock time of the last processed analysis
      // frame (lastAnalysisIndex / fps).  Using (lastAnalysisIndex + 1) would
      // introduce a 33 ms error in timeSinceLastBeat / beatPhase interpolation.
      return cloneForRenderFrame(
        src,
        renderTimeSec * 1000,
        (lastAnalysisIndex / PREVIEW_ANALYSIS_FPS) * 1000,
        repeat,
      );
    },
    resetMappingCursor(): void {
      prevMappedAnalysisIndex = -1;
    },
  };
}

// ── Output target setup ──────────────────────────────────────

type TargetSetup =
  | {
      kind: 'fs';
      mp4Target?: Mp4FsTarget;
      webmTarget?: WebmFsTarget;
      writable: FileSystemWritableFileStream;
    }
  | {
      kind: 'memory';
      mp4Target?: Mp4BufferTarget;
      webmTarget?: WebmBufferTarget;
    };

async function buildMuxer(
  format: 'mp4' | 'webm',
  fileHandle: FileSystemFileHandle | null,
  videoWidth: number,
  videoHeight: number,
  videoFps: number,
  /** `null` omits the audio track entirely (fake-audio hover-preview clips). */
  audio: { channels: number; sampleRate: number } | null,
  mp4MuxerCodec: 'avc' | 'hevc' | 'av1',
): Promise<{ muxer: Mp4Muxer<Mp4FsTarget | Mp4BufferTarget> | WebmMuxer<WebmFsTarget | WebmBufferTarget>; setup: TargetSetup }> {
  // Open the writable stream INSIDE the worker — the stream is not
  // postMessage-cloneable, so the main thread can only ship the handle.
  let writable: FileSystemWritableFileStream | null = null;
  if (fileHandle) {
    try {
      writable = await fileHandle.createWritable();
    } catch (err) {
      // OPFS unavailable in this worker context — fall back to in-memory.
      writable = null;
      self.postMessage({
        type: 'warning',
        message: `OPFS createWritable failed, falling back to in-memory buffer: ${err}`,
      });
    }
  }

  if (format === 'mp4') {
    const mp4Audio = audio ? { codec: 'aac' as const, numberOfChannels: audio.channels, sampleRate: audio.sampleRate } : undefined;
    if (writable) {
      const target = new Mp4FsTarget(writable, { chunkSize: 16 * 1024 * 1024 });
      const muxer = new Mp4Muxer({
        target,
        // `fastStart: false` writes metadata at the end of the file:
        //  - append-only stream (perfect for FileSystemWritableFileStream),
        //  - minimal memory footprint,
        //  - no interleaving requirement (we encode all video first, then audio).
        // Fragmented MP4 looks attractive for streaming, but it groups chunks
        // into time-aligned fragments and gets confused when the input is not
        // strictly interleaved — producing visible decoding artifacts.
        fastStart: false,
        firstTimestampBehavior: 'offset',
        video: { codec: mp4MuxerCodec, width: videoWidth, height: videoHeight, frameRate: videoFps },
        audio: mp4Audio,
      });
      return { muxer, setup: { kind: 'fs', mp4Target: target, writable } };
    }
    const target = new Mp4BufferTarget();
    const muxer = new Mp4Muxer({
      target,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
      video: { codec: mp4MuxerCodec, width: videoWidth, height: videoHeight, frameRate: videoFps },
      audio: mp4Audio,
    });
    return { muxer, setup: { kind: 'memory', mp4Target: target } };
  }

  const webmAudio = audio ? { codec: 'A_OPUS' as const, numberOfChannels: audio.channels, sampleRate: audio.sampleRate } : undefined;
  if (writable) {
    const target = new WebmFsTarget(writable, { chunkSize: 16 * 1024 * 1024 });
    const muxer = new WebmMuxer({
      target,
      video: { codec: 'V_VP9', width: videoWidth, height: videoHeight, frameRate: videoFps },
      audio: webmAudio,
      firstTimestampBehavior: 'offset',
    });
    return { muxer, setup: { kind: 'fs', webmTarget: target, writable } };
  }
  const target = new WebmBufferTarget();
  const muxer = new WebmMuxer({
    target,
    video: { codec: 'V_VP9', width: videoWidth, height: videoHeight, frameRate: videoFps },
    audio: webmAudio,
    firstTimestampBehavior: 'offset',
  });
  return { muxer, setup: { kind: 'memory', webmTarget: target } };
}

// ── Shared preroll ────────────────────────────────────────────

/** True if this layer carries real per-render-frame state (particle sim, rotation, physics)
 *  that can only be reached by actually stepping through every preceding frame — see
 *  `STATEFUL_EFFECT_NAMES` / `spectrumStyleUsesStatefulRenderer`'s doc comments. */
function layerNeedsFullVisualPreroll(layer: Layer): boolean {
  const type = resolveGeneratorType(layer);
  if (type === '3d') return true;
  if (type === 'spectrum') {
    return spectrumStyleUsesStatefulRenderer((layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle);
  }
  if (layerDrawsAudioEffect(layer)) {
    return STATEFUL_EFFECT_NAMES.has((layer.effect ?? 'waveform') as EffectName);
  }
  return false;
}

/**
 * How many of the frames immediately before the seek point actually need a full `renderScene()`
 * call during preroll, vs. just advancing the analyzer (cheap FFT bookkeeping, no canvas/WebGL
 * work). Two kinds of cross-frame memory matter here, and both have bounded, computable horizons:
 *  - the persistent background trail (`bgAlpha` = `trailAlpha(fps)`) decays below 8-bit color
 *    quantization within ~2-3 frames, regardless of fps (it's a fixed decay ratio per tick);
 *  - audio smoothing (`globalSmoothing`/`layer.layerSmoothing`, up to 0.99) is a linear EMA
 *    (`smoothAudioData`), so a "cold" start's error decays geometrically as `smoothing^n` —
 *    solved below for the n where that drops under the same quantization floor.
 * Layers with actual iterative state (3D, stateful effects/spectrum — see
 * `layerNeedsFullVisualPreroll`) opt out of the shortcut entirely and get every frame rendered,
 * exactly as before — but only when `accuratePreroll` is on. It's off by default (see
 * `OfflineRenderSettings.accuratePreroll`'s doc comment): the bounded window applies
 * unconditionally, trading a "colder" start for such layers for a much faster export.
 */
function prerollRealRenderFrameCount(startFrame: number, accuratePreroll: boolean): number {
  if (accuratePreroll && layers.some(layerNeedsFullVisualPreroll)) return startFrame;
  const QUANT_EPS = 1 / 4096; // well under 1/255 (8-bit), leaves margin for accumulated float error
  const TRAIL_SETTLE_FRAMES = 4;
  let maxSmoothing = Math.max(0, Math.min(0.99, globalSmoothing));
  for (const layer of layers) {
    if (layer.visible === false || resolveLayerOpacity(layer) === 0) continue;
    if (typeof layer.layerSmoothing === 'number') {
      maxSmoothing = Math.max(maxSmoothing, Math.min(0.99, layer.layerSmoothing));
    }
  }
  const smoothingSettleFrames = maxSmoothing > 0 ? Math.ceil(Math.log(QUANT_EPS) / Math.log(maxSmoothing)) : 0;
  return Math.min(startFrame, Math.max(TRAIL_SETTLE_FRAMES, smoothingSettleFrames));
}

/**
 * Warms up the analyzer state, canvas trail, and stateful effects by rendering (but not
 * encoding) `msg.startFrame` frames. Shared by both the video (mp4/webm) and GIF pipelines.
 * Returns false if cancelled mid-preroll.
 */
async function runPrerollFrames(msg: InitMsg, analyzer: StreamingAnalyzer): Promise<boolean> {
  if (msg.startFrame > 0) {
    self.postMessage({ type: 'phase', phase: 'preroll', total: msg.startFrame });
    const realRenderFrames = prerollRealRenderFrameCount(msg.startFrame, !!msg.accuratePreroll);
    const firstRealRenderFrame = msg.startFrame - realRenderFrames;
    let lastYieldMs = Date.now();
    for (let absFrame = 0; absFrame < msg.startFrame; absFrame++) {
      if (cancelled) return false;
      const audioData = analyzer.forRenderFrame(absFrame);
      if (absFrame >= firstRealRenderFrame) {
        renderScene(audioData, absFrame / fps);
      }
      const now = Date.now();
      if (now - lastYieldMs >= YIELD_INTERVAL_MS) {
        lastYieldMs = now;
        if (now - lastProgressPostMs >= PROGRESS_THROTTLE_MS) {
          lastProgressPostMs = now;
          self.postMessage({ type: 'preroll', framesPrerolled: absFrame + 1, totalPreroll: msg.startFrame });
        }
        await yieldMicro(0);
      }
    }
    // After preroll the duplicate-mapping cursor would treat the very first
    // encoded frame as a "duplicate" and swallow its `isBeat` if it lands in
    // the same 30 Hz analysis bucket as the last preroll frame. Reset so the
    // first encoded frame is treated as fresh.
    analyzer.resetMappingCursor();
  }
  return !cancelled;
}

// ── GIF pipeline ─────────────────────────────────────────────

/** Alpha values below this (0-255) are treated as fully transparent in the GIF's 1-bit alpha channel. */
const GIF_ALPHA_THRESHOLD = 128;

async function runGifRender(msg: InitMsg): Promise<void> {
  await Promise.all([
    syncImageBitmaps(layers),
    syncFonts(layers),
    ensureTest3dReady(layers),
    warmUpStatefulEffects(statefulEffectCache, layers),
    warmUpPluginProcessors(pluginProcessorCache, layers, globalProcessing.processors),
  ]);
  if (cancelled) {
    self.postMessage({ type: 'cancelled' });
    return;
  }
  self.postMessage({ type: 'ready' });

  const monoBuf = mixToMonoFromChannels(msg.audioLeft, msg.audioRight);
  const audioSource: AudioSourceWindow = { mono: monoBuf, sampleRate: msg.audioSampleRate };
  const analyzer = createStreamingAnalyzer(audioSource, fps);

  if (!(await runPrerollFrames(msg, analyzer))) {
    self.postMessage({ type: 'cancelled' });
    return;
  }

  self.postMessage({ type: 'phase', phase: 'rendering', total: totalFrames });

  const gif = GIFEncoder();
  const delayMs = Math.max(1, Math.round(1000 / fps));
  let framesEncoded = 0;
  let lastYieldMs = Date.now();

  for (let i = 0; i < totalFrames; i++) {
    if (cancelled) {
      self.postMessage({ type: 'cancelled' });
      return;
    }
    const absFrame = msg.startFrame + i;
    const audioData = analyzer.forRenderFrame(absFrame);
    renderScene(audioData, absFrame / fps);

    const fault = findLayerFault();
    if (fault) {
      self.postMessage({ type: 'error', message: `Render stopped — an effect failed and would have produced a broken result: ${fault}` });
      return;
    }

    const { data } = ctx!.getImageData(0, 0, width, height);
    // Quantize opaque colors only (format ignores the alpha byte); pixels
    // below the alpha threshold are remapped to a dedicated transparent
    // index below rather than being clustered by color, so there is always
    // exactly one transparent palette entry per frame.
    const palette = quantize(data, 255);
    const index = applyPalette(data, palette, 'rgb565');
    const transparentIndex = palette.length;
    for (let p = 0; p < index.length; p++) {
      if (data[p * 4 + 3] < GIF_ALPHA_THRESHOLD) index[p] = transparentIndex;
    }

    gif.writeFrame(index, width, height, {
      palette: [...palette, [0, 0, 0]],
      transparent: true,
      transparentIndex,
      delay: delayMs,
      repeat: 0,
    });

    framesEncoded++;
    postProgress(framesEncoded, totalFrames);
    const now = Date.now();
    if (now - lastYieldMs >= YIELD_INTERVAL_MS) {
      lastYieldMs = now;
      await yieldMicro(0);
    }
  }
  postProgress(framesEncoded, totalFrames, /*force*/ true);

  self.postMessage({ type: 'phase', phase: 'finalizing' });
  gif.finish();
  const bytes = gif.bytes();

  if (msg.fileHandle) {
    try {
      const writable = await msg.fileHandle.createWritable();
      // `gif.bytes()` always allocates a fresh, exactly-sized ArrayBuffer (via
      // TypedArray#slice), never a SharedArrayBuffer.
      await writable.write(bytes.buffer as ArrayBuffer);
      await writable.close();
    } catch (err) {
      self.postMessage({ type: 'error', message: `File write failed: ${err}` });
      return;
    }
    self.postMessage({ type: 'complete', via: 'fs', format: 'gif' });
    return;
  }
  self.postMessage({ type: 'complete', via: 'memory', buffer: bytes.buffer, format: 'gif' }, { transfer: [bytes.buffer] });
}

// ── Main pipeline ────────────────────────────────────────────

async function runRender(msg: InitMsg): Promise<void> {
  // Codec requires even dimensions
  width = msg.width % 2 === 0 ? msg.width : msg.width - 1;
  height = msg.height % 2 === 0 ? msg.height : msg.height - 1;
  fps = msg.fps;
  totalFrames = msg.totalFrames;
  bgAlpha = trailAlpha(fps);
  layers = msg.layers;
  globalTransform = msg.transform;
  globalProcessing = msg.processing ?? {};
  cropToDefaultRatio = !!msg.cropToDefaultRatio;
  backgroundColor = msg.backgroundColor;
  globalSensitivity = msg.sensitivity;
  globalSmoothing = msg.smoothing;
  globalCrossingDetectors = msg.crossingDetectors ?? [];
  canvas = msg.canvas;
  ctx = canvas.getContext('2d');
  if (ctx) ctx.imageSmoothingQuality = 'high';
  showWatermark = !msg.removeWatermark;
  timelineMode = !!msg.timelineMode;
  isGifExport = msg.format === 'gif';
  useFakeAudio = !!msg.useFakeAudio;
  globalPrevAudio = null;
  layerPrevAudio.clear();
  bufferA = null;
  bufferACtx = null;
  bufferB = null;
  bufferBCtx = null;

  if (showWatermark) prepareWatermark();

  // Pre-decoded bitmaps from the main thread — drop them into our cache so
  // `syncImageBitmaps` skips them.
  if (msg.preloadedBitmaps && msg.preloadedBitmaps.length > 0) {
    for (const p of msg.preloadedBitmaps) {
      const old = imageBitmapCache.get(p.id);
      if (old) old.close();
      imageBitmapCache.set(p.id, p.bitmap);
      imageLoadedUrlById.set(p.id, p.url);
    }
  }

  if (msg.format === 'gif') {
    await runGifRender(msg);
    return;
  }

  // `useFakeAudio` (module-level) was already set above, before the gif early-return.
  const muxerCodec: 'avc' | 'hevc' | 'av1' = msg.format === 'mp4'
    ? (msg.mp4MuxerCodec ?? 'avc')
    : 'avc'; // unused for webm
  const { muxer, setup } = await buildMuxer(
    msg.format,
    msg.fileHandle,
    width,
    height,
    msg.fps,
    useFakeAudio ? null : { channels: msg.audioChannels, sampleRate: msg.audioSampleRate },
    muxerCodec,
  );

  const audioPcmChunkSamples = msg.format === 'mp4'
    ? 1024
    : Math.round(msg.audioSampleRate * 0.02);

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try { muxer.addVideoChunk(chunk, meta); } catch (err) {
        cancelled = true;
        self.postMessage({ type: 'error', message: `Muxer addVideoChunk failed: ${err}` });
      }
    },
    error: (err) => {
      cancelled = true;
      self.postMessage({ type: 'error', message: `VideoEncoder error: ${err}` });
    },
  });
  if (msg.format === 'mp4') {
    videoEncoder.configure({
      codec: msg.encoderCodec ?? 'avc1.42001E',
      width,
      height,
      bitrate: msg.videoBitrate,
      framerate: msg.fps,
    });
  } else {
    videoEncoder.configure({
      codec: 'vp09.00.10.08',
      width,
      height,
      bitrate: msg.videoBitrate,
      framerate: msg.fps,
      hardwareAcceleration: 'prefer-software',
    });
  }

  let audioEncoder: AudioEncoder | null = null;
  if (!useFakeAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        try { muxer.addAudioChunk(chunk, meta); } catch (err) {
          cancelled = true;
          self.postMessage({ type: 'error', message: `Muxer addAudioChunk failed: ${err}` });
        }
      },
      error: (err) => {
        cancelled = true;
        self.postMessage({ type: 'error', message: `AudioEncoder error: ${err}` });
      },
    });
    if (msg.format === 'mp4') {
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        numberOfChannels: msg.audioChannels,
        sampleRate: msg.audioSampleRate,
        bitrate: 192_000,
      });
    } else {
      audioEncoder.configure({
        codec: 'opus',
        numberOfChannels: msg.audioChannels,
        sampleRate: msg.audioSampleRate,
        bitrate: 192_000,
      });
    }
  }

  // Load images and fonts before signalling ready so frames render correctly
  await Promise.all([
    syncImageBitmaps(layers),
    syncFonts(layers),
    ensureTest3dReady(layers),
    warmUpStatefulEffects(statefulEffectCache, layers),
    warmUpPluginProcessors(pluginProcessorCache, layers, globalProcessing.processors),
  ]);
  if (cancelled) {
    await teardown(videoEncoder, audioEncoder, setup, /*aborted*/ true);
    self.postMessage({ type: 'cancelled' });
    return;
  }
  self.postMessage({ type: 'ready' });

  // Phases 1-3 render/encode frames without their own try/catch around each awaited step —
  // a thrown exception (e.g. a broken effect mid-frame) must still close the encoders and
  // the output file stream instead of leaking them, so the whole block is one try/catch.
  try {
    // ── Phase 1: preroll (warmup analyzer state, canvas trail, stateful effects) ──
    // Fake-audio clips have no analyzer to warm up and always start at frame 0.
    let analyzer: StreamingAnalyzer | null = null;
    if (!useFakeAudio) {
      // Build mono buffer once for analysis (does NOT free original L/R — encoder still needs them).
      const monoBuf = mixToMonoFromChannels(msg.audioLeft, msg.audioRight);
      const audioSource: AudioSourceWindow = { mono: monoBuf, sampleRate: msg.audioSampleRate };
      analyzer = createStreamingAnalyzer(audioSource, fps);

      if (!(await runPrerollFrames(msg, analyzer))) {
        await teardown(videoEncoder, audioEncoder, setup, true);
        self.postMessage({ type: 'cancelled' });
        return;
      }
    }

    // ── Phase 2: encode video frames ──
    self.postMessage({ type: 'phase', phase: 'rendering', total: totalFrames });
    let framesEncoded = 0;
    let lastYieldMs = Date.now();
    const keyEvery = Math.max(1, fps * 2);

    for (let i = 0; i < totalFrames; i++) {
      if (cancelled) {
        await teardown(videoEncoder, audioEncoder, setup, true);
        self.postMessage({ type: 'cancelled' });
        return;
      }
      const absFrame = msg.startFrame + i;
      const audioData = useFakeAudio
        ? makeVisualPreviewAudioData(absFrame / fps, DEFAULT_VISUAL_PREVIEW_BIAS)
        : analyzer!.forRenderFrame(absFrame);
      renderScene(audioData, absFrame / fps);

      const fault = findLayerFault();
      if (fault) {
        await teardown(videoEncoder, audioEncoder, setup, true);
        self.postMessage({ type: 'error', message: `Render stopped — an effect failed and would have produced a broken result: ${fault}` });
        return;
      }

      await waitEncoderDrain(videoEncoder, MAX_VIDEO_QUEUE);
      if (cancelled) {
        await teardown(videoEncoder, audioEncoder, setup, true);
        self.postMessage({ type: 'cancelled' });
        return;
      }

      const timestampUs = Math.round((i / fps) * 1_000_000);
      const durationUs = Math.round((1 / fps) * 1_000_000);
      const frame = new VideoFrame(canvas!, { timestamp: timestampUs, duration: durationUs });
      videoEncoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();

      framesEncoded++;
      postProgress(framesEncoded, totalFrames);

      // Yield occasionally so other tasks (cancel message, encoder output callbacks) can run.
      const now = Date.now();
      if (now - lastYieldMs >= YIELD_INTERVAL_MS) {
        lastYieldMs = now;
        await yieldMicro(0);
      }
    }
    postProgress(framesEncoded, totalFrames, /*force*/ true);

    // ── Phase 3: encode audio (chunked, with backpressure) ──
    if (audioEncoder) {
      self.postMessage({ type: 'phase', phase: 'audio' });
      await encodeAudioChunked(
        audioEncoder,
        msg.audioLeft,
        msg.audioRight,
        msg.audioStartSample,
        msg.audioEndSample,
        msg.audioSampleRate,
        msg.format,
        audioPcmChunkSamples,
      );
      if (cancelled) {
        await teardown(videoEncoder, audioEncoder, setup, true);
        self.postMessage({ type: 'cancelled' });
        return;
      }
    }
  } catch (err) {
    await teardown(videoEncoder, audioEncoder, setup, true);
    self.postMessage({ type: 'error', message: `Render failed: ${err instanceof Error ? err.message : String(err)}` });
    return;
  }

  // ── Phase 4: finalize ── (any layer fault would already have aborted the render above, before
  // any frame reached this point, so there's nothing left to check here.)
  self.postMessage({ type: 'phase', phase: 'finalizing' });
  try {
    await videoEncoder.flush();
    if (audioEncoder) await audioEncoder.flush();
    muxer.finalize();
  } catch (err) {
    await teardown(videoEncoder, audioEncoder, setup, true);
    self.postMessage({ type: 'error', message: `Finalize failed: ${err}` });
    return;
  }

  // Close encoders (idempotent if already closed).
  try { videoEncoder.close(); } catch { /* ignore */ }
  if (audioEncoder) { try { audioEncoder.close(); } catch { /* ignore */ } }

  if (setup.kind === 'fs') {
    try { await setup.writable.close(); } catch (err) {
      self.postMessage({ type: 'error', message: `File close failed: ${err}` });
      return;
    }
    self.postMessage({ type: 'complete', via: 'fs', format: msg.format });
  } else {
    const buffer = setup.mp4Target?.buffer ?? setup.webmTarget!.buffer;
    self.postMessage({ type: 'complete', via: 'memory', buffer, format: msg.format }, { transfer: [buffer] });
  }
}

async function encodeAudioChunked(
  audioEncoder: AudioEncoder,
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  endSample: number,
  sampleRate: number,
  format: 'mp4' | 'webm',
  chunkSize: number,
): Promise<void> {
  const channels = 2;
  const totalFrames = Math.max(0, endSample - startSample);
  const samePtr = left === right;

  for (let i = 0; i < totalFrames; i += chunkSize) {
    if (cancelled) return;
    await waitEncoderDrain(audioEncoder, MAX_AUDIO_QUEUE);
    if (cancelled) return;

    const end = Math.min(i + chunkSize, totalFrames);
    let frames = end - i;
    if (frames === 0) continue;

    const srcL = left.subarray(startSample + i, startSample + end);
    const srcR = samePtr ? srcL : right.subarray(startSample + i, startSample + end);
    const timestampUs = Math.round((i / sampleRate) * 1_000_000);

    let data: Float32Array;
    if (format === 'mp4' && frames < chunkSize) {
      // AAC requires a full sample frame (1024). Pad the trailing partial chunk with silence.
      data = new Float32Array(chunkSize * channels);
      data.set(srcL, 0);
      data.set(srcR, chunkSize);
      frames = chunkSize;
    } else {
      data = new Float32Array(frames * channels);
      data.set(srcL, 0);
      data.set(srcR, frames);
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: channels,
      timestamp: timestampUs,
      data: data as BufferSource,
    });
    audioEncoder.encode(audioData);
    audioData.close();
  }
}

async function teardown(
  videoEncoder: VideoEncoder,
  audioEncoder: AudioEncoder | null,
  setup: TargetSetup,
  aborted: boolean,
): Promise<void> {
  try { videoEncoder.close(); } catch { /* ignore */ }
  if (audioEncoder) { try { audioEncoder.close(); } catch { /* ignore */ } }
  if (setup.kind === 'fs') {
    try {
      if (aborted && typeof (setup.writable as unknown as { abort?: () => Promise<void> }).abort === 'function') {
        await (setup.writable as unknown as { abort: () => Promise<void> }).abort();
      } else {
        await setup.writable.close();
      }
    } catch { /* ignore */ }
  }
}

// ── Message handler ──────────────────────────────────────────

self.onmessage = (e: MessageEvent<WorkerInMsg>) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    cancelled = true;
    return;
  }
  if (msg.type === 'init') {
    runRender(msg).catch((err) => {
      self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    });
  }
};

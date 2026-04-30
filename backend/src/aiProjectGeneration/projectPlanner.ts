import { nanoid } from 'nanoid';
import {
  EFFECT_REGISTRY,
  effectNames,
  getEffectDefaults,
  getEffectSchema,
  type EffectName,
} from '@shared/effects/registry.js';
import {
  SPECTRUM_REGISTRY,
  spectrumStyles,
  getSpectrumDefaults,
  getSpectrumSchema,
  getSpectrumStyleCommonDefaults,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import type { TrackAnalysis } from './audioAnalysis.js';
import { PALETTES, type PaletteName } from '../render/palettes.js';
import { config } from '../config.js';

type LayerType = 'effect' | 'spectrum' | 'text' | 'shape';

interface GeneratedProject {
  layers?: unknown;
  backgroundColor?: unknown;
  sensitivity?: unknown;
  smoothing?: unknown;
  beatMinLevel?: unknown;
  aspectRatio?: unknown;
  transform?: unknown;
  timelineMode?: unknown;
}

interface GeneratedLayer {
  id?: unknown;
  layerType?: unknown;
  effect?: unknown;
  spectrumStyle?: unknown;
  palette?: unknown;
  customPalette?: unknown;
  opacity?: unknown;
  blendMode?: unknown;
  transform?: unknown;
  cropLeft?: unknown;
  cropRight?: unknown;
  cropTop?: unknown;
  cropBottom?: unknown;
  visible?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  effectParams?: unknown;
  spectrumParams?: unknown;
  spectrumCommon?: unknown;
  text?: unknown;
  fontFamily?: unknown;
  fontSize?: unknown;
  fontWeight?: unknown;
  textColor?: unknown;
  textAlign?: unknown;
  pulse?: unknown;
  pulseIntensity?: unknown;
  shapeKind?: unknown;
  shapeStyle?: unknown;
  shapeGeometry?: unknown;
  shapeRepeat?: unknown;
  shapeAudio?: unknown;
}

export interface ProjectSettings {
  layers: Array<Record<string, unknown>>;
  transform: Record<string, unknown>;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  beatMinLevel: number;
  aspectRatio: string;
  timelineMode: boolean;
}

export interface GenerateProjectOptions {
  trackName?: string | null;
  styleIntent?: string | null;
}

export interface AiProjectGenerationDebugReport {
  trackAnalysis: TrackAnalysis;
  llm: {
    endpoint: string;
    model: string;
    startedAt: string;
    completedAt: string;
    durationMs: number;
    requestBody: Record<string, unknown>;
    responseStatus: number;
    responseBody: unknown;
    rawContent: string;
  };
  parsedResponse: unknown;
  normalizedSettings: ProjectSettings;
}

export interface ProjectPlanResult {
  settings: ProjectSettings;
  debugReport: AiProjectGenerationDebugReport;
}

const allowedLayerTypes = new Set<LayerType>(['effect', 'spectrum', 'text', 'shape']);
const allowedBlendModes = new Set(['source-over', 'screen', 'lighter', 'multiply']);
const allowedPalettes = new Set(Object.keys(PALETTES));
const aiEffectNames = effectNames.filter((name) => !EFFECT_REGISTRY[name].adminOnly);
const allowedEffects = new Set<string>(aiEffectNames);
const allowedSpectrumStyles = new Set<string>(spectrumStyles);
const MAX_AI_LAYERS = 5;
const MAX_AI_SHAPE_REPEATS = 32;
const REFERENCE_CANVAS_WIDTH = 1920;
const REFERENCE_CANVAS_HEIGHT = 1080;
const SAFE_AREA_RATIO = 0.07;

const effectVisualDescriptions: Partial<Record<EffectName, string>> = {
  waveform: 'audio waveform lines and oscilloscopes; good as thin structural detail or foreground accent',
  neongrid: 'perspective neon grid / retro floor; good for depth, horizon, cyber/club scenes',
  hypnovortex: 'radial hypnotic spiral vortex; good for intros, build-ups, tunnel motion',
  colorsmoke: 'soft drifting smoke clouds; good for atmosphere, background haze, calm sections',
  fire: 'flame-like turbulent energy; intense and warm, use sparingly for drops',
  tunnelribbons: 'moving ribbon tunnel; good for forward motion and high-energy transitions',
  pulseprism: 'geometric prism pulses; sharp synthetic accents and rhythmic flashes',
  aurorabloom: 'large soft aurora ribbons and bloom; cinematic atmospheric background',
  neonorbital: 'glowing orbital rings / sci-fi planet; central hero visual',
  heartpulse: 'heart-shaped pulse visual; melodic, romantic, emotional tracks',
  pulsehalo: 'circular halo ripples reacting to beats; strong centered drop accent',
  beatgradientmirror: 'mirrored beat-driven gradient flashes; good for wide symmetrical layouts',
  kineticsigil: 'animated geometric sigil / symbol; good for mystical or techno identity',
  paletteblink: 'full-frame palette color flashes and patterns; good for short beat hits only',
};

const spectrumVisualDescriptions: Partial<Record<SpectrumStyle, string>> = {
  bars: 'classic horizontal/vertical spectrum bars; cheap, clear, reliable foreground',
  circular: 'circular radial spectrum around the center; good for logos and central compositions',
  studioOrbit: 'advanced radial/linear studio spectrum with bars, line, glow, motion and peak options; expressive but more expensive',
};

export async function planProjectWithLlm(
  analysis: TrackAnalysis,
  options: GenerateProjectOptions,
): Promise<ProjectPlanResult> {
  const llm = await callChatCompletions([
    { role: 'system', content: buildSystemPrompt() },
    { role: 'user', content: buildUserPrompt(analysis, options) },
  ]);
  const parsed = parseJsonObject(llm.rawContent);
  const settings = normalizeGeneratedProject(parsed, analysis);
  return {
    settings,
    debugReport: {
      trackAnalysis: analysis,
      llm,
      parsedResponse: parsed,
      normalizedSettings: settings,
    },
  };
}

export function normalizeGeneratedProject(input: unknown, analysis: TrackAnalysis): ProjectSettings {
  const raw = isRecord(input) ? input as GeneratedProject : {};
  const layersInput = Array.isArray(raw.layers) ? raw.layers.slice(0, MAX_AI_LAYERS) : [];
  const layers = layersInput
    .map((layer) => normalizeLayer(layer, analysis.durationSec))
    .filter((layer): layer is Record<string, unknown> => Boolean(layer));

  if (layers.length === 0) {
    layers.push(...fallbackLayers(analysis));
  }

  return {
    layers,
    transform: normalizeTransform(isRecord(raw) ? raw.transform : undefined),
    backgroundColor: normalizeHex(raw.backgroundColor, '#050712'),
    sensitivity: clampNumber(raw.sensitivity, 0.2, 3, 1),
    smoothing: clampNumber(raw.smoothing, 0, 0.99, 0.72),
    beatMinLevel: clampNumber(raw.beatMinLevel, 0.02, 0.9, 0.18),
    aspectRatio: typeof raw.aspectRatio === 'string' && /^[1-9][0-9]?:[1-9][0-9]?$/.test(raw.aspectRatio)
      ? raw.aspectRatio
      : '16:9',
    timelineMode: typeof raw.timelineMode === 'boolean' ? raw.timelineMode : true,
  };
}

function buildSystemPrompt(): string {
  return [
    'You are a visual project planner for Visiomuson.',
    'Return valid JSON only. No markdown, no prose.',
    'Do not invent unavailable effects, spectrum styles, palettes, fields, or asset URLs.',
    'The audio file is not available to you. Use only the supplied track_analysis JSON.',
    'Major changes should align to section starts and downbeats. Beats are for short accents.',
    'Be a creative visual director, not a preset picker. Use custom palettes, asymmetry, cropping, transforms, timeline changes, and negative space.',
    'Prefer customPalette over stock palettes when it improves the mood. A custom palette is 2 to 8 hex colors with palette set to "custom".',
    'Do not stack every layer centered full-screen. Use scale, offsetX/offsetY, rotation, mirrorX/mirrorY, crop fields, blend modes, and section timing to compose depth.',
    'Treat composition as intentional, not random. First decide roles: background base, primary focal layer, and supporting accent layers.',
    'Use a safe layout area. Keep all layer centers inside a 7% inset frame from each canvas edge unless crop is deliberately used for strip/panel framing.',
    'Avoid chaotic transforms. Keep most rotations moderate, avoid extreme offset jumps, and keep offsets coherent across sections.',
    'Before returning JSON, run a strict self-check: no layer should be accidentally out of frame, no unreadable text placement, and no full overlap of all layers in the same center.',
    'Keep the project renderable: 3 to 5 layers, no images, no external assets.',
    'Use a conservative realtime performance budget: avoid dense shape repeats, post-processing blur, and multiple full-screen heavy layers.',
    'For studioOrbit spectrum, prefer sampleCount <= 48, renderMode "bars", low glow, no peak hold, no inertia, and no spatial smoothing.',
  ].join('\n');
}

function buildUserPrompt(analysis: TrackAnalysis, options: GenerateProjectOptions): string {
  const effectCatalog = aiEffectNames.map((name) => ({
    name,
    label: EFFECT_REGISTRY[name].label.en,
    visual: effectVisualDescriptions[name] ?? EFFECT_REGISTRY[name].label.en,
    goodFor: EFFECT_REGISTRY[name].audioBias,
  }));
  const spectrumCatalog = spectrumStyles.map((name) => ({
    name,
    label: SPECTRUM_REGISTRY[name].label.en,
    visual: spectrumVisualDescriptions[name] ?? SPECTRUM_REGISTRY[name].label.en,
  }));
  const stockPalettes = Object.entries(PALETTES).map(([name, colors]) => ({ name, colors }));
  const schemaHint = {
    backgroundColor: '#050712',
    aspectRatio: '16:9',
    timelineMode: true,
    sensitivity: 1,
    smoothing: 0.72,
    beatMinLevel: 0.18,
    layers: [
      {
        id: 'short-stable-id',
        layerType: 'spectrum | effect | text | shape',
        effect: 'only for effect layers',
        spectrumStyle: 'only for spectrum layers',
        palette: 'custom | neon | ocean | fire | forest | synthwave | mono',
        customPalette: ['#050712', '#f72585', '#4cc9f0', '#f9c74f'],
        opacity: 0.85,
        blendMode: 'source-over | screen | lighter | multiply',
        startTime: 0,
        endTime: null,
        transform: { scale: 1, scaleX: 1, scaleY: 1, rotation: 0, offsetX: 0, offsetY: 0, mirrorX: false, mirrorY: false },
        cropLeft: 0,
        cropRight: 0,
        cropTop: 0,
        cropBottom: 0,
      },
    ],
    performanceBudget: {
      maxLayers: MAX_AI_LAYERS,
      maxShapeRepeatCount: MAX_AI_SHAPE_REPEATS,
      avoidPostFxBlur: true,
    },
  };

  return JSON.stringify({
    task: 'Generate a complete Visiomuson project settings object.',
    trackName: options.trackName ?? null,
    styleIntent: options.styleIntent || 'Auto',
    allowed: {
      effects: effectCatalog,
      spectrumStyles: spectrumCatalog,
      stockPalettes,
      customPalette: {
        supported: true,
        instruction: 'Set palette to "custom" and provide customPalette hex colors. Prefer this for distinctive generated projects.',
        minColors: 2,
        maxColors: 8,
      },
      layerTypes: [...allowedLayerTypes],
      blendModes: [...allowedBlendModes],
      layoutFields: {
        transform: 'scale, scaleX, scaleY, rotation degrees, offsetX/offsetY pixels in 1080p canvas coordinates, mirrorX, mirrorY',
        crop: 'cropLeft/cropRight/cropTop/cropBottom are 0..0.85 fractions of canvas; use to reveal partial strips/panels and avoid all layers covering the full frame',
        timeline: 'startTime/endTime can activate layers for sections; leave null for full track',
      },
    },
    outputShape: schemaHint,
    track_analysis: trimAnalysisForPrompt(analysis),
  });
}

async function callChatCompletions(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
): Promise<AiProjectGenerationDebugReport['llm']> {
  if (!config.aiLlmApiKey) {
    const err = new Error('AI project generation is not configured');
    (err as Error & { code?: string }).code = 'AI_LLM_NOT_CONFIGURED';
    throw err;
  }

  const endpoint = `${config.aiLlmBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const requestBody = {
    model: config.aiLlmModel,
    messages,
    temperature: 0.55,
    max_tokens: config.aiLlmMaxTokens,
    stream: false,
    response_format: { type: 'json_object' },
  };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.aiLlmTimeoutMs);
  const startedAtDate = new Date();
  const startedAtMs = Date.now();
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.aiLlmApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const responseText = await response.text();
    if (!response.ok) {
      const err = new Error(`LLM request failed: ${response.status}`);
      (err as Error & { code?: string; details?: string }).code = 'AI_LLM_REQUEST_FAILED';
      (err as Error & { code?: string; details?: string }).details = responseText.slice(0, 1000);
      throw err;
    }

    const data = JSON.parse(responseText) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      const err = new Error('LLM returned an empty response');
      (err as Error & { code?: string }).code = 'AI_LLM_EMPTY_RESPONSE';
      throw err;
    }
    return {
      endpoint,
      model: config.aiLlmModel,
      startedAt: startedAtDate.toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAtMs,
      requestBody,
      responseStatus: response.status,
      responseBody: data,
      rawContent: content,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function parseJsonObject(content: string): unknown {
  const trimmed = content.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('LLM response is not valid JSON');
  }
}

function trimAnalysisForPrompt(analysis: TrackAnalysis): TrackAnalysis {
  return {
    ...analysis,
    timeline: {
      ...analysis.timeline,
      beats: analysis.timeline.beats.slice(0, 180),
      downbeats: analysis.timeline.downbeats.slice(0, 80),
      events: analysis.timeline.events.slice(0, 40),
    },
    curves: {
      resolutionSec: analysis.curves.resolutionSec,
      energy: downsampleArray(analysis.curves.energy, 120),
      brightness: downsampleArray(analysis.curves.brightness, 120),
      novelty: downsampleArray(analysis.curves.novelty, 120),
    },
  };
}

function normalizeLayer(input: unknown, durationSec: number): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  const raw = input as GeneratedLayer;
  const requestedType = typeof raw.layerType === 'string' && allowedLayerTypes.has(raw.layerType as LayerType)
    ? raw.layerType as LayerType
    : 'effect';
  const base: Record<string, unknown> = {
    id: typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 64 ? raw.id : nanoid(10),
    layerType: requestedType,
    visible: typeof raw.visible === 'boolean' ? raw.visible : true,
    opacity: clampNumber(raw.opacity, 0, 1, 1),
    blendMode: typeof raw.blendMode === 'string' && allowedBlendModes.has(raw.blendMode) ? raw.blendMode : 'source-over',
    transform: normalizeTransform(raw.transform),
  };
  applyCrop(base, raw);

  const startTime = raw.startTime === null ? null : clampNullableNumber(raw.startTime, 0, durationSec);
  const endTime = raw.endTime === null ? null : clampNullableNumber(raw.endTime, 0, durationSec);
  if (startTime !== null) base.startTime = startTime;
  if (endTime !== null && (startTime === null || endTime > startTime + 0.5)) base.endTime = endTime;

  if (requestedType === 'spectrum') {
    const style = typeof raw.spectrumStyle === 'string' && allowedSpectrumStyles.has(raw.spectrumStyle)
      ? raw.spectrumStyle as SpectrumStyle
      : 'studioOrbit';
    base.spectrumStyle = style;
    base.spectrumCommon = sanitizeSpectrumCommon(raw.spectrumCommon, style);
    base.spectrumParams = sanitizeSpectrumParams(raw.spectrumParams, style);
    applyPalette(base, raw.palette, raw.customPalette);
    return base;
  }

  if (requestedType === 'text') {
    base.text = typeof raw.text === 'string' ? raw.text.slice(0, 120) : 'VISIOMUSON';
    base.fontFamily = typeof raw.fontFamily === 'string' ? raw.fontFamily.slice(0, 80) : 'Orbitron';
    base.fontSize = clampNumber(raw.fontSize, 16, 220, 72);
    base.fontWeight = raw.fontWeight === 'bold' ? 'bold' : 'normal';
    base.textColor = normalizeHex(raw.textColor, '#ffffff');
    base.textAlign = raw.textAlign === 'left' || raw.textAlign === 'right' ? raw.textAlign : 'center';
    base.pulse = typeof raw.pulse === 'boolean' ? raw.pulse : true;
    base.pulseIntensity = clampNumber(raw.pulseIntensity, 0, 1, 0.25);
    return base;
  }

  if (requestedType === 'shape') {
    base.shapeKind = normalizeEnum(raw.shapeKind, ['rect', 'ellipse', 'line', 'polygon', 'heart', 'star'], 'ellipse');
    base.shapeStyle = sanitizeShapeStyle(raw.shapeStyle);
    base.shapeGeometry = sanitizeShapeGeometry(raw.shapeGeometry);
    base.shapeRepeat = sanitizeShapeRepeat(raw.shapeRepeat);
    base.shapeAudio = sanitizeShapeAudio(raw.shapeAudio);
    return base;
  }

  const effect = typeof raw.effect === 'string' && allowedEffects.has(raw.effect)
    ? raw.effect as EffectName
    : pickDefaultEffect();
  base.effect = effect;
  applyPalette(base, raw.palette, raw.customPalette);
  base.effectParams = sanitizeParams(raw.effectParams, getEffectDefaults(effect), getEffectSchema(effect));
  return base;
}

function fallbackLayers(analysis: TrackAnalysis): Array<Record<string, unknown>> {
  const palette = analysis.global.brightness > 0.58 ? 'synthwave' : analysis.global.aggressiveness > 0.6 ? 'fire' : 'neon';
  return [
    {
      id: 'ai-bg',
      layerType: 'effect',
      effect: analysis.global.calmness > 0.55 ? 'aurorabloom' : 'hypnovortex',
      palette,
      opacity: 0.75,
      blendMode: 'source-over',
      transform: normalizeTransform(undefined),
      visible: true,
    },
    {
      id: 'ai-spectrum',
      layerType: 'spectrum',
      spectrumStyle: 'studioOrbit',
      spectrumCommon: getSpectrumStyleCommonDefaults('studioOrbit'),
      spectrumParams: {},
      palette,
      opacity: 0.92,
      blendMode: 'screen',
      transform: normalizeTransform({ scale: 1.02 }),
      visible: true,
    },
    {
      id: 'ai-accent',
      layerType: 'effect',
      effect: 'pulsehalo',
      palette,
      opacity: 0.52,
      blendMode: 'lighter',
      transform: normalizeTransform({ scale: 1.08 }),
      visible: true,
    },
  ];
}

function pickDefaultEffect(): EffectName {
  return effectNames.includes('pulsehalo' as EffectName) ? 'pulsehalo' as EffectName : effectNames[0];
}

function normalizeTransform(input: unknown): Record<string, unknown> {
  const raw = isRecord(input) ? input : {};
  const baseScale = clampNumber(raw.scale, 0.1, 5, 1);
  const scaleX = clampNumber(raw.scaleX, 0.1, 5, 1);
  const scaleY = clampNumber(raw.scaleY, 0.1, 5, 1);
  const effectiveScaleX = Math.max(1, baseScale * scaleX);
  const effectiveScaleY = Math.max(1, baseScale * scaleY);
  const safeHalfWidth = REFERENCE_CANVAS_WIDTH * (0.5 - SAFE_AREA_RATIO);
  const safeHalfHeight = REFERENCE_CANVAS_HEIGHT * (0.5 - SAFE_AREA_RATIO);
  const offsetXLimit = Math.max(80, safeHalfWidth / effectiveScaleX);
  const offsetYLimit = Math.max(60, safeHalfHeight / effectiveScaleY);

  return {
    scale: baseScale,
    scaleX,
    scaleY,
    rotation: clampNumber(raw.rotation, -120, 120, 0),
    offsetX: clampNumber(raw.offsetX, -offsetXLimit, offsetXLimit, 0),
    offsetY: clampNumber(raw.offsetY, -offsetYLimit, offsetYLimit, 0),
    mirrorX: typeof raw.mirrorX === 'boolean' ? raw.mirrorX : false,
    mirrorY: typeof raw.mirrorY === 'boolean' ? raw.mirrorY : false,
  };
}

function normalizePalette(value: unknown): PaletteName {
  return typeof value === 'string' && allowedPalettes.has(value) ? value as PaletteName : 'neon';
}

function applyPalette(base: Record<string, unknown>, palette: unknown, customPalette: unknown): void {
  const colors = normalizeCustomPalette(customPalette);
  if ((palette === 'custom' || colors.length >= 2) && colors.length >= 2) {
    base.palette = 'custom';
    base.customPalette = colors;
    return;
  }
  base.palette = normalizePalette(palette);
}

function normalizeCustomPalette(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const colors = value
    .filter((color): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
    .slice(0, 8);
  return colors.length >= 2 ? colors : [];
}

function applyCrop(base: Record<string, unknown>, raw: GeneratedLayer): void {
  const cropLeft = clampNumber(raw.cropLeft, 0, 0.85, 0);
  const cropRight = clampNumber(raw.cropRight, 0, 0.85, 0);
  const cropTop = clampNumber(raw.cropTop, 0, 0.85, 0);
  const cropBottom = clampNumber(raw.cropBottom, 0, 0.85, 0);
  if (cropLeft + cropRight < 0.95) {
    if (cropLeft > 0) base.cropLeft = cropLeft;
    if (cropRight > 0) base.cropRight = cropRight;
  }
  if (cropTop + cropBottom < 0.95) {
    if (cropTop > 0) base.cropTop = cropTop;
    if (cropBottom > 0) base.cropBottom = cropBottom;
  }
}

function sanitizeSpectrumCommon(input: unknown, style: SpectrumStyle): Record<string, unknown> {
  const defaults = getSpectrumStyleCommonDefaults(style);
  const raw = isRecord(input) ? input : {};
  return {
    floorCut: clampNumber(raw.floorCut, 0, 0.85, defaults.floorCut),
    power: clampNumber(raw.power, 1, 3.2, defaults.power),
    amplitude: clampNumber(raw.amplitude, 0.1, 2, defaults.amplitude),
  };
}

function sanitizeSpectrumParams(input: unknown, style: SpectrumStyle): Record<string, unknown> {
  const params = sanitizeParams(input, getSpectrumDefaults(style), getSpectrumSchema(style));
  if (style === 'studioOrbit') {
    return {
      ...params,
      sampleCount: clampNumber(params.sampleCount, 16, 48, 48),
      renderMode: params.renderMode === 'area' || params.renderMode === 'line' || params.renderMode === 'dots'
        ? params.renderMode
        : 'bars',
      glow: clampNumber(params.glow, 0, 0.25, 0.15),
      peakHoldEnabled: false,
      inertiaEnabled: false,
      spatialSmoothingEnabled: false,
      spatialSmoothingPasses: 0,
    };
  }
  return params;
}

function sanitizeParams(input: unknown, defaults: Record<string, unknown>, schema?: ParamSchema): Record<string, unknown> {
  if (!schema) return {};
  const raw = isRecord(input) ? input : {};
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(schema)) {
    const value = raw[key];
    const fallback = defaults[key] ?? def.default;
    if (def.type === 'number') {
      const max = Math.min(def.max, softAiParamMax(key, def.max));
      out[key] = clampNumber(value, def.min, max, typeof fallback === 'number' ? fallback : def.default);
    } else if (def.type === 'boolean') {
      out[key] = typeof value === 'boolean' ? value : fallback === true;
    } else if (def.type === 'select') {
      const allowed = def.options.map((option) => option.value);
      out[key] = typeof value === 'string' && allowed.includes(value)
        ? value
        : typeof fallback === 'string' && allowed.includes(fallback)
          ? fallback
          : def.default;
    } else if (def.type === 'color') {
      out[key] = normalizeHex(value, typeof fallback === 'string' ? fallback : def.default);
    }
  }
  return out;
}

function softAiParamMax(key: string, schemaMax: number): number {
  const lower = key.toLowerCase();
  if (lower.includes('glow')) return Math.min(schemaMax, 1.2);
  if (lower.includes('count') || lower.includes('density')) return Math.min(schemaMax, 64);
  if (lower.includes('blur')) return Math.min(schemaMax, 4);
  return schemaMax;
}

function sanitizeShapeStyle(input: unknown): Record<string, unknown> {
  const raw = isRecord(input) ? input : {};
  return {
    renderMode: normalizeEnum(raw.renderMode, ['fill', 'stroke', 'fill+stroke'], 'fill+stroke'),
    fillColor: normalizeHex(raw.fillColor, '#ffffff'),
    fillOpacity: clampNumber(raw.fillOpacity, 0, 0.45, 0.12),
    strokeColor: normalizeHex(raw.strokeColor, '#ffffff'),
    strokeOpacity: clampNumber(raw.strokeOpacity, 0, 1, 0.72),
    strokeWidth: clampNumber(raw.strokeWidth, 0, 16, 4),
  };
}

function sanitizeShapeGeometry(input: unknown): Record<string, unknown> {
  const raw = isRecord(input) ? input : {};
  return {
    width: clampNumber(raw.width, 8, 720, 300),
    height: clampNumber(raw.height, 8, 720, 300),
    cornerRadius: clampNumber(raw.cornerRadius, 0, 240, 0),
    sides: Math.round(clampNumber(raw.sides, 3, 12, 6)),
    lineCap: normalizeEnum(raw.lineCap, ['butt', 'round', 'square'], 'round'),
  };
}

function sanitizeShapeRepeat(input: unknown): Record<string, unknown> {
  const raw = isRecord(input) ? input : {};
  const repeatCount = Math.round(clampNumber(raw.repeatCount, 1, MAX_AI_SHAPE_REPEATS, 1));
  return {
    distributionMode: repeatCount > 1 ? 'repeat' : 'single',
    repeatCount,
    layout: normalizeEnum(raw.layout, ['grid', 'radial'], 'grid'),
    gapX: clampNumber(raw.gapX, 0, 160, 12),
    gapY: clampNumber(raw.gapY, 0, 160, 12),
    radialRadius: clampNumber(raw.radialRadius, 0, 420, 25),
    radialStartAngle: clampNumber(raw.radialStartAngle, -360, 360, 0),
    jitter: clampNumber(raw.jitter, 0, 80, 0),
    autoFitToCanvas: raw.autoFitToCanvas === true,
    seed: Math.round(clampNumber(raw.seed, 1, 9999, 1)),
  };
}

function sanitizeShapeAudio(input: unknown): Record<string, unknown> {
  const raw = isRecord(input) ? input : {};
  return {
    pulseMode: normalizeEnum(raw.pulseMode, ['none', 'scale', 'strokeWidth', 'fillOpacity'], 'scale'),
    pulseAmount: clampNumber(raw.pulseAmount, 0, 0.8, 0.35),
  };
}

function normalizeHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function clampNullableNumber(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined) return null;
  return clampNumber(value, min, max, min);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback;
}

function downsampleArray(values: number[], maxLength: number): number[] {
  if (values.length <= maxLength) return values;
  const out: number[] = [];
  const step = values.length / maxLength;
  for (let i = 0; i < maxLength; i++) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    const slice = values.slice(start, end);
    out.push(Math.round((slice.reduce((sum, v) => sum + v, 0) / slice.length) * 1000) / 1000);
  }
  return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

import { nanoid } from 'nanoid';
import { EFFECT_REGISTRY, effectNames, type EffectName } from '@shared/effects/registry.js';
import { SPECTRUM_REGISTRY, spectrumStyles, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { getSpectrumStyleCommonDefaults } from '@shared/spectrum/registry.js';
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

const allowedLayerTypes = new Set<LayerType>(['effect', 'spectrum', 'text', 'shape']);
const allowedBlendModes = new Set(['source-over', 'screen', 'lighter', 'multiply']);
const allowedPalettes = new Set(Object.keys(PALETTES));
const allowedEffects = new Set<string>(effectNames);
const allowedSpectrumStyles = new Set<string>(spectrumStyles);

export async function planProjectWithLlm(
  analysis: TrackAnalysis,
  options: GenerateProjectOptions,
): Promise<ProjectSettings> {
  const content = await callChatCompletions([
    { role: 'system', content: buildSystemPrompt() },
    { role: 'user', content: buildUserPrompt(analysis, options) },
  ]);
  const parsed = parseJsonObject(content);
  return normalizeGeneratedProject(parsed, analysis);
}

export function normalizeGeneratedProject(input: unknown, analysis: TrackAnalysis): ProjectSettings {
  const raw = isRecord(input) ? input as GeneratedProject : {};
  const layersInput = Array.isArray(raw.layers) ? raw.layers.slice(0, 8) : [];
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
    'Keep the project renderable: 3 to 7 layers, no images, no external assets.',
  ].join('\n');
}

function buildUserPrompt(analysis: TrackAnalysis, options: GenerateProjectOptions): string {
  const effectCatalog = effectNames.map((name) => ({
    name,
    label: EFFECT_REGISTRY[name].label.en,
    goodFor: EFFECT_REGISTRY[name].audioBias,
  }));
  const spectrumCatalog = spectrumStyles.map((name) => ({
    name,
    label: SPECTRUM_REGISTRY[name].label.en,
  }));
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
        palette: 'neon | ocean | fire | forest | synthwave | mono',
        opacity: 0.85,
        blendMode: 'source-over | screen | lighter | multiply',
        startTime: 0,
        endTime: null,
        transform: { scale: 1, scaleX: 1, scaleY: 1, rotation: 0, offsetX: 0, offsetY: 0, mirrorX: false, mirrorY: false },
      },
    ],
  };

  return JSON.stringify({
    task: 'Generate a complete Visiomuson project settings object.',
    trackName: options.trackName ?? null,
    styleIntent: options.styleIntent || 'Auto',
    allowed: {
      effects: effectCatalog,
      spectrumStyles: spectrumCatalog,
      palettes: Object.keys(PALETTES),
      layerTypes: [...allowedLayerTypes],
      blendModes: [...allowedBlendModes],
    },
    outputShape: schemaHint,
    track_analysis: trimAnalysisForPrompt(analysis),
  });
}

async function callChatCompletions(messages: Array<{ role: 'system' | 'user'; content: string }>): Promise<string> {
  if (!config.aiLlmApiKey) {
    const err = new Error('AI project generation is not configured');
    (err as Error & { code?: string }).code = 'AI_LLM_NOT_CONFIGURED';
    throw err;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.aiLlmTimeoutMs);
  try {
    const response = await fetch(`${config.aiLlmBaseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.aiLlmApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.aiLlmModel,
        messages,
        temperature: 0.55,
        max_tokens: config.aiLlmMaxTokens,
        stream: false,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const err = new Error(`LLM request failed: ${response.status}`);
      (err as Error & { code?: string; details?: string }).code = 'AI_LLM_REQUEST_FAILED';
      (err as Error & { code?: string; details?: string }).details = body.slice(0, 1000);
      throw err;
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      const err = new Error('LLM returned an empty response');
      (err as Error & { code?: string }).code = 'AI_LLM_EMPTY_RESPONSE';
      throw err;
    }
    return content;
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

  const startTime = raw.startTime === null ? null : clampNullableNumber(raw.startTime, 0, durationSec);
  const endTime = raw.endTime === null ? null : clampNullableNumber(raw.endTime, 0, durationSec);
  if (startTime !== null) base.startTime = startTime;
  if (endTime !== null && (startTime === null || endTime > startTime + 0.5)) base.endTime = endTime;

  if (requestedType === 'spectrum') {
    const style = typeof raw.spectrumStyle === 'string' && allowedSpectrumStyles.has(raw.spectrumStyle)
      ? raw.spectrumStyle as SpectrumStyle
      : 'studioOrbit';
    base.spectrumStyle = style;
    base.spectrumCommon = isRecord(raw.spectrumCommon)
      ? sanitizeNumberRecord(raw.spectrumCommon, 0, 4)
      : getSpectrumStyleCommonDefaults(style);
    base.spectrumParams = isRecord(raw.spectrumParams) ? sanitizeNumberRecord(raw.spectrumParams, -360, 360) : {};
    base.palette = normalizePalette(raw.palette);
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
    base.shapeStyle = isRecord(raw.shapeStyle) ? raw.shapeStyle : {
      renderMode: 'fill+stroke',
      fillColor: '#ffffff',
      fillOpacity: 0.12,
      strokeColor: '#ffffff',
      strokeOpacity: 0.72,
      strokeWidth: 4,
    };
    base.shapeGeometry = isRecord(raw.shapeGeometry) ? raw.shapeGeometry : { width: 300, height: 300, sides: 6 };
    base.shapeRepeat = isRecord(raw.shapeRepeat) ? raw.shapeRepeat : { distributionMode: 'single', repeatCount: 1 };
    base.shapeAudio = isRecord(raw.shapeAudio) ? raw.shapeAudio : { pulseMode: 'scale', pulseAmount: 0.35 };
    return base;
  }

  const effect = typeof raw.effect === 'string' && allowedEffects.has(raw.effect)
    ? raw.effect as EffectName
    : pickDefaultEffect();
  base.effect = effect;
  base.palette = normalizePalette(raw.palette);
  base.effectParams = isRecord(raw.effectParams) ? sanitizeNumberRecord(raw.effectParams, -360, 360) : {};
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
  return {
    scale: clampNumber(raw.scale, 0.1, 5, 1),
    scaleX: clampNumber(raw.scaleX, 0.1, 5, 1),
    scaleY: clampNumber(raw.scaleY, 0.1, 5, 1),
    rotation: clampNumber(raw.rotation, -360, 360, 0),
    offsetX: clampNumber(raw.offsetX, -1000, 1000, 0),
    offsetY: clampNumber(raw.offsetY, -1000, 1000, 0),
    mirrorX: typeof raw.mirrorX === 'boolean' ? raw.mirrorX : false,
    mirrorY: typeof raw.mirrorY === 'boolean' ? raw.mirrorY : false,
  };
}

function normalizePalette(value: unknown): PaletteName {
  return typeof value === 'string' && allowedPalettes.has(value) ? value as PaletteName : 'neon';
}

function sanitizeNumberRecord(input: Record<string, unknown>, min: number, max: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (typeof value === 'number') out[key] = clampNumber(value, min, max, value);
    else if (typeof value === 'boolean' || typeof value === 'string') out[key] = value;
  }
  return out;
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

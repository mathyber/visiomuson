import { SpectrumBars } from './SpectrumBars.js';
import { Waveform } from './Waveform.js';
import { CircularSpectrum } from './CircularSpectrum.js';
import { NeonGridEffect } from './NeonGridEffect.js';
import { HypnoVortex } from './HypnoVortex.js';
import type { BaseEffect } from './BaseEffect.js';
export type { EffectParams } from './BaseEffect.js';
import { ColorSmokeEffect } from './ColorSmokeEffect.js';
import { FireEffect } from './FireEffect.js';
import { TunnelRibbons } from './TunnelRibbons.js';
import { TestEffect } from './TestEffect.js';
import { AudioFieldsDemoEffect } from './AudioFieldsDemoEffect.js';
import { RenderDiagnostics } from './RenderDiagnostics.js';
import { PulsePrism } from './PulsePrism.js';
import { AuroraBloom } from './AuroraBloom.js';
import { NeonOrbitalEffect } from './NeonOrbitalEffect.js';

export type Bias = { bassBoost: number; trebleBoost: number; speed: number };

/** Localised label for a param or select option. */
type L10n = { en: string; ru: string };

/** Definition of a single configurable param for an effect. */
export type ParamDef =
  | { type: 'number';  label: L10n; default: number;  min: number; max: number; step?: number; ui?: 'slider' | 'input' }
  | { type: 'boolean'; label: L10n; default: boolean }
  | { type: 'color';   label: L10n; default: string }
  | { type: 'select';  label: L10n; default: string; options: { value: string; label: L10n }[] };

/** Map of param key → ParamDef. Defined once per effect in the registry entry. */
export type ParamSchema = Record<string, ParamDef>;

type EffectEntry = {
  ctor: new () => BaseEffect;
  icon: string;
  label: { en: string; ru: string };
  audioBias: Bias;
  /** Hide in regular UI, keep visible for admins. */
  adminOnly?: true;
  stateful?: true;
  /** Effect-specific configurable params. If absent, the effect has no custom settings. */
  params?: ParamSchema;
};

/**
 * Single source of truth for all effects.
 *
 * To add a new effect:
 *   1. Create the class in shared/effects/MyEffect.ts
 *   2. Add one entry here
 *
 * Everything else is derived automatically:
 *   - EffectName union type
 *   - effectInstances / createEffectInstance
 *   - Backend validation list (routes.ts)
 *   - /api/config effects list (index.ts)
 *   - STATEFUL_EFFECT_NAMES for server pre-simulation (worker.ts)
 *   - UI effect picker with icons, labels, audio biasing (Sidebar/EffectPickerModal)
 *
 * Mark stateful effects (those that implement tick/getState/setState) with `stateful: true`.
 */
function reg<T extends Record<string, EffectEntry>>(r: T): T { return r; }

export const EFFECT_REGISTRY = reg({
  spectrum:          { ctor: SpectrumBars,         icon: '▌',  label: { en: 'Spectrum Bars',      ru: 'Спектр (столбцы)'   }, audioBias: { bassBoost: 1.0, trebleBoost: 0.6, speed: 1.0 }, params: {
    barDensity:   { type: 'number',  label: { en: 'Bar density',   ru: 'Плотность столбцов' }, default: 10,    min: 4,  max: 40, step: 1 },
    mirrorBars:   { type: 'boolean', label: { en: 'Mirror bars',   ru: 'Зеркало'            }, default: false },
    cornerRadius: { type: 'number',  label: { en: 'Corner radius', ru: 'Скругление'         }, default: 3,     min: 0,  max: 20, step: 1 },
  } },
  waveform:          { ctor: Waveform,              icon: '▁',  label: { en: 'Waveform',           ru: 'Волновая форма'     }, audioBias: { bassBoost: 0.5, trebleBoost: 0.5, speed: 1.2 }, params: {
    lineWidth: { type: 'number', label: { en: 'Line width', ru: 'Толщина линии' }, default: 3, min: 1, max: 20, step: 0.5 },
  } },
  circular:          { ctor: CircularSpectrum,      icon: '●',  label: { en: 'Circular',           ru: 'Круговой спектр'   }, audioBias: { bassBoost: 0.8, trebleBoost: 0.8, speed: 0.9 } },
  neongrid:          { ctor: NeonGridEffect,        icon: '█',  label: { en: 'Neon Grid',          ru: 'Неоновая сетка'    }, audioBias: { bassBoost: 1.2, trebleBoost: 0.4, speed: 0.7 } },
  hypnovortex:       { ctor: HypnoVortex,           icon: '🌀', label: { en: 'Hypno Vortex',       ru: 'Гипно-вихрь'       }, audioBias: { bassBoost: 0.6, trebleBoost: 0.6, speed: 0.5 }, stateful: true, params: {
    rotationSpeed: { type: 'number', label: { en: 'Rotation speed', ru: 'Скорость вращения' }, default: 1, min: 0, max: 5, step: 0.1 },
  } },
  colorsmoke:        { ctor: ColorSmokeEffect,      icon: '💨', label: { en: 'Color Smoke',        ru: 'Цветной дым'       }, audioBias: { bassBoost: 0.7, trebleBoost: 0.3, speed: 0.6 }, stateful: true, params: {
    seed: { type: 'number', label: { en: 'Seed', ru: 'Сид' }, default: 1337, min: 0, max: 9999, step: 1, ui: 'input' },
  } },
  fire:              { ctor: FireEffect,            icon: '🔥', label: { en: 'Fire',               ru: 'Огонь'             }, audioBias: { bassBoost: 1.4, trebleBoost: 0.3, speed: 1.0 }, stateful: true },
  tunnelribbons:     { ctor: TunnelRibbons,         icon: '⊞',  label: { en: 'Tunnel Ribbons',     ru: 'Тоннель-лента'     }, audioBias: { bassBoost: 0.8, trebleBoost: 0.9, speed: 0.8 }, stateful: true },
  testeffect:        { ctor: TestEffect,            icon: '🧪', label: { en: 'Test Effect',        ru: 'Тест-эффект'       }, audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 }, adminOnly: true },
  audiofields:       { ctor: AudioFieldsDemoEffect, icon: '📊', label: { en: 'Audio Fields Demo',  ru: 'Аудио-поля (демо)' }, audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 }, adminOnly: true },
  renderdiagnostics: { ctor: RenderDiagnostics,     icon: '?',  label: { en: 'Render Diagnostics', ru: 'Диагностика'       }, audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 }, adminOnly: true },
  pulseprism:        { ctor: PulsePrism,            icon: '?',  label: { en: 'Pulse Prism',        ru: 'Пульс-призма'      }, audioBias: { bassBoost: 0.9, trebleBoost: 0.9, speed: 0.8 } },
  aurorabloom:       { ctor: AuroraBloom,           icon: '✶',  label: { en: 'Aurora Bloom',       ru: 'Aurora Bloom'      }, audioBias: { bassBoost: 0.7, trebleBoost: 1.1, speed: 0.7 }, stateful: true },
  neonorbital:       { ctor: NeonOrbitalEffect,     icon: '⬭',  label: { en: 'Neon Orbital',       ru: 'Неон-орбита'       }, audioBias: { bassBoost: 1.3, trebleBoost: 0.5, speed: 0.6 }, stateful: true },
});

export type EffectName = keyof typeof EFFECT_REGISTRY;

/** Ordered list of all effect names — order determines display order in the UI. */
export const effectNames = Object.keys(EFFECT_REGISTRY) as EffectName[];

/** Ordered list of effects visible for the provided UI role. */
export function getEffectNamesForRole(role: 'user' | 'admin' | null | undefined): EffectName[] {
  if (role === 'admin') return [...effectNames];
  return effectNames.filter((name) => !(EFFECT_REGISTRY[name] as EffectEntry).adminOnly);
}

/** Effects with internal state that need pre-simulation on the server. */
export const STATEFUL_EFFECT_NAMES: ReadonlySet<EffectName> = new Set(
  effectNames.filter(n => (EFFECT_REGISTRY[n] as EffectEntry).stateful),
);

/** Single instances per runtime (main thread / worker / server process). */
export const effectInstances: Record<EffectName, BaseEffect> = Object.fromEntries(
  effectNames.map(n => [n, new (EFFECT_REGISTRY[n] as EffectEntry).ctor()]),
) as Record<EffectName, BaseEffect>;

/** Creates a fresh, isolated effect instance (for previews that must not share state). */
export function createEffectInstance(name: EffectName): BaseEffect {
  return new (EFFECT_REGISTRY[name] as EffectEntry).ctor();
}

/**
 * Returns the default param values for an effect, derived from its ParamSchema.
 * Call this in render contexts and merge with layer.effectParams to get the final params.
 *
 * @example
 *   const params = { ...getEffectDefaults(effectName), ...layer.effectParams };
 *   effect.draw(ctx, data, w, h, palette, params);
 */
export function getEffectDefaults(name: EffectName): Record<string, unknown> {
  const schema = (EFFECT_REGISTRY[name] as EffectEntry).params;
  if (!schema) return {};
  return Object.fromEntries(Object.entries(schema).map(([k, def]) => [k, def.default]));
}

/** Returns the ParamSchema for an effect, or undefined if it has no custom params. */
export function getEffectSchema(name: EffectName): ParamSchema | undefined {
  return (EFFECT_REGISTRY[name] as EffectEntry).params;
}

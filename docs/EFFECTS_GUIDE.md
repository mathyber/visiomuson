# Р“Р°Р№Рґ РїРѕ СЌС„С„РµРєС‚Р°Рј Рё СЃРїРµРєС‚СЂР°Рј

Р­С„С„РµРєС‚С‹ Рё СЃРїРµРєС‚СЂС‹ СЂРµР°Р»РёР·СѓСЋС‚СЃСЏ РІ `shared/` Рё РёСЃРїРѕР»СЊР·СѓСЋС‚СЃСЏ РІРѕ РІСЃРµС… СЃСЂРµРґР°С… СЂРµРЅРґРµСЂР°:

- live preview: `frontend/src/visualizer/VisualizerEngine.ts`
- preview/recording workers: `frontend/src/visualizer/VisualizerWorker.ts`, `frontend/src/offline/OfflineRenderWorker.ts`


- `shared/effects/*` Рё `shared/effects/registry.ts` РґР»СЏ `layerType: 'effect'`
- `shared/spectrum/*` Рё `shared/spectrum/registry.ts` РґР»СЏ `layerType: 'spectrum'`

## Р§С‚Рѕ РќР°Р·С‹РІР°РµС‚СЃСЏ Р­С„С„РµРєС‚РѕРј, РЎРїРµРєС‚СЂРѕРј Р РџСЂРµСЃРµС‚РѕРј

Р’ РїСЂРѕРµРєС‚Рµ РµСЃС‚СЊ С‚СЂРё СЂР°Р·РЅС‹С… РІРёРґР° СЂР°Р±РѕС‚С‹, РєРѕС‚РѕСЂС‹Рµ РЅРµР»СЊР·СЏ СЃРјРµС€РёРІР°С‚СЊ.

**РќРѕРІС‹Р№ effect** вЂ” РѕС‚РґРµР»СЊРЅР°СЏ Р°СѓРґРёРѕ-СЂРµР°РєС‚РёРІРЅР°СЏ РІРёР·СѓР°Р»СЊРЅР°СЏ СЃС†РµРЅР° РёР»Рё РѕР±СЂР°Р·. РћРЅ Р¶РёРІС‘С‚ РІ `shared/effects/MyEffect.ts`, СЂРµРіРёСЃС‚СЂРёСЂСѓРµС‚СЃСЏ РІ `EFFECT_REGISTRY` Рё РІС‹Р±РёСЂР°РµС‚СЃСЏ РІ СЃР»РѕРµ `layerType: 'effect'`.

РџСЂРёРјРµСЂС‹: `heartpulse`, `fire`, `colorsmoke`, `hypnovortex`, `neonorbital`.

**РќРѕРІС‹Р№ spectrum renderer** вЂ” РЅРѕРІР°СЏ TypeScript-СЂРµР°Р»РёР·Р°С†РёСЏ РѕС‚СЂРёСЃРѕРІРєРё С‡Р°СЃС‚РѕС‚РЅРѕРіРѕ СЃРїРµРєС‚СЂР°. Р­С‚Рѕ РёРјРµРЅРЅРѕ РЅРѕРІС‹Р№ `.ts` С„Р°Р№Р» РІ `shared/spectrum/` СЃ РєР»Р°СЃСЃРѕРј renderer-Р° Рё СЃРѕР±СЃС‚РІРµРЅРЅРѕР№ `SpectrumDefinition`, Р° РЅРµ РЅР°Р±РѕСЂ РЅР°СЃС‚СЂРѕРµРє РґР»СЏ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РµРіРѕ Studio Spectrum. РћРЅ СЂРµРіРёСЃС‚СЂРёСЂСѓРµС‚СЃСЏ РІ `SPECTRUM_REGISTRY` Рё РІС‹Р±РёСЂР°РµС‚СЃСЏ РІ СЃР»РѕРµ `layerType: 'spectrum'`.

РџСЂРёРјРµСЂС‹ Р±Р°Р·РѕРІС‹С… renderer-РѕРІ: `bars`, `circular`, `studio`.

**РќРѕРІС‹Р№ spectrum preset** вЂ” СЃРѕС…СЂР°РЅС‘РЅРЅР°СЏ РєРѕРЅС„РёРіСѓСЂР°С†РёСЏ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РµРіРѕ renderer-Р°, С‡Р°С‰Рµ РІСЃРµРіРѕ `studio`. РџСЂРµСЃРµС‚ РЅРµ РґРѕР±Р°РІР»СЏРµС‚ РЅРѕРІСѓСЋ СЂРµР°Р»РёР·Р°С†РёСЋ РѕС‚СЂРёСЃРѕРІРєРё. РћРЅ СЃРѕР·РґР°С‘С‚ РѕС‚РґРµР»СЊРЅС‹Р№ РїСѓРЅРєС‚ РІС‹Р±РѕСЂР° СЃРїРµРєС‚СЂР° С‡РµСЂРµР· Р·Р°РїРёСЃСЊ РІ `SPECTRUM_REGISTRY`, РєРѕС‚РѕСЂР°СЏ РЅР°СЃР»РµРґСѓРµС‚ СЃСѓС‰РµСЃС‚РІСѓСЋС‰СѓСЋ СЂРµР°Р»РёР·Р°С†РёСЋ С‡РµСЂРµР· `baseStyle` Рё Р·Р°РґР°С‘С‚ `spectrumCommonDefaults`, `paramsDefaults`, `hiddenParams`.

РџСЂРёРјРµСЂС‹ preset-Р·Р°РїРёСЃРµР№: `radialLineSpectrum`, `radialAreaSpectrum`, `radialPointSpectrum`.

Р•СЃР»Рё Р·Р°РґР°С‡Р° Р·РІСѓС‡РёС‚ РєР°Рє "СЃРґРµР»Р°С‚СЊ РЅРѕРІС‹Р№ РІРёРґ СЃРїРµРєС‚СЂР°" РёР»Рё "СЃРѕР·РґР°С‚СЊ СЃРїРµРєС‚СЂ", СЃРЅР°С‡Р°Р»Р° СѓС‚РѕС‡РЅРё СЃРјС‹СЃР»:

- РЅСѓР¶РЅР° РЅРѕРІР°СЏ РіРµРѕРјРµС‚СЂРёСЏ/Р°Р»РіРѕСЂРёС‚Рј РѕС‚СЂРёСЃРѕРІРєРё, РєРѕС‚РѕСЂРѕРіРѕ РЅРµС‚ РІ `StudioSpectrum` вЂ” РґРµР»Р°Р№ РЅРѕРІС‹Р№ spectrum renderer;
- РЅСѓР¶РЅРѕ СЃРѕС…СЂР°РЅРёС‚СЊ СѓРґР°С‡РЅС‹Рµ РЅР°СЃС‚СЂРѕР№РєРё `StudioSpectrum` РєР°Рє РѕС‚РґРµР»СЊРЅС‹Р№ РїСѓРЅРєС‚ РІ СЃРїРёСЃРєРµ вЂ” РґРµР»Р°Р№ spectrum preset;
- РЅСѓР¶РµРЅ РІРёР·СѓР°Р»СЊРЅС‹Р№ РѕР±СЂР°Р·, РіРґРµ СЃРїРµРєС‚СЂ С‚РѕР»СЊРєРѕ СѓРїСЂР°РІР»СЏРµС‚ РїРѕРІРµРґРµРЅРёРµРј вЂ” РґРµР»Р°Р№ effect.

## РЎС‚СЂСѓРєС‚СѓСЂР° РЎР»РѕСЏ

`layerType: 'spectrum'` РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ, РєРѕРіРґР° РіР»Р°РІРЅС‹Рј РІРёР·СѓР°Р»СЊРЅС‹Рј РѕР±СЉРµРєС‚РѕРј СЏРІР»СЏРµС‚СЃСЏ С‡Р°СЃС‚РѕС‚РЅР°СЏ С„РѕСЂРјР° РјСѓР·С‹РєРё.

```ts
type SpectrumLayer = {
  layerType: 'spectrum';
  spectrumStyle: SpectrumStyle;
  spectrumCommon?: SpectrumCommonSettings;
  spectrumParams?: Record<string, unknown>;
};
```

`layerType: 'effect'` РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ, РєРѕРіРґР° РіР»Р°РІРЅС‹Рј РѕР±СЉРµРєС‚РѕРј СЏРІР»СЏРµС‚СЃСЏ СЃР°РјРѕСЃС‚РѕСЏС‚РµР»СЊРЅР°СЏ СЃС†РµРЅР°, С„РѕСЂРјР° РёР»Рё РјРѕС‚РёРІ, Р° Р°СѓРґРёРѕ СѓРїСЂР°РІР»СЏРµС‚ РёРјРё.

```ts
type EffectLayer = {
  layerType: 'effect';
  effect: EffectName;
  effectSpectrumCommon?: SpectrumCommonSettings;
  effectParams?: Record<string, unknown>;
};
```

РџСЂР°РІРёР»Рѕ РІС‹Р±РѕСЂР°:

- РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ РІС‹Р±РёСЂР°РµС‚ СЃС‚РёР»СЊ РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ С‡Р°СЃС‚РѕС‚ вЂ” `spectrum`;
- РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ РІС‹Р±РёСЂР°РµС‚ РІРёР·СѓР°Р»СЊРЅС‹Р№ РѕР±СЂР°Р· вЂ” `effect`;
- РЅР°Р»РёС‡РёРµ `octaveBands` РІРЅСѓС‚СЂРё РєРѕРґР° СЃР°РјРѕ РїРѕ СЃРµР±Рµ РЅРµ РґРµР»Р°РµС‚ СЃР»РѕР№ СЃРїРµРєС‚СЂРѕРј.

## AudioData

РљР°Р¶РґС‹Р№ `draw()` Рё `tick()` РїРѕР»СѓС‡Р°РµС‚ `AudioData`.

```ts
interface AudioData {
  frequencies: Float32Array;
  octaveBands: Float32Array;
  waveform: Float32Array;

  bass: number;
  mid: number;
  treble: number;
  subBass: number;
  presence: number;
  air: number;

  spectralCentroid: number;
  spectralFlux: number;
  spectralRolloff: number;
  spectralRolloffHz: number;
  spectralFlatness: number;
  spectralSpread: number;
  spectralSkewness: number;
  spectralKurtosis: number;

  energy: number;
  energySmoothed: number;
  energySlope: number;
  crestFactor: number;
  loudnessDb: number;
  dynamicRangeDb: number;

  isBeat: boolean;
  bpm: number;
  beatStrength: number;
  timeSinceLastBeat: number;
  beatPhase: number;
  deltaTime: number;
  beatConfidence: number;
  tempoStability: number;

  onsetStrength: number;
  kick: number;
  snare: number;
  hat: number;
  transientRate: number;
  novelty: number;
  feltImpact: number;
  feltHit: boolean;
  feltHitStrength: number;
  rawImpact: number;
  impactFloor: number;
  impactPeak: number;
  impactEventCandidate: number;
  freshAttack: number;

  pitchHz: number;
  pitchClass: number;
  pitchConfidence: number;
  tonalRatio: number;
  noiseRatio: number;
}
```

РџСЂР°РєС‚РёРєР°:

- `octaveBands` вЂ” РѕСЃРЅРѕРІРЅРѕР№ РІС‹Р±РѕСЂ РґР»СЏ РјСѓР·С‹РєР°Р»СЊРЅС‹С… СЃРїРµРєС‚СЂРѕРІ, СЃС‚РѕР»Р±С†РѕРІ, СЂР°РґРёР°Р»СЊРЅС‹С… С„РѕСЂРј Рё halo-РіРµРѕРјРµС‚СЂРёРё;
- `frequencies` вЂ” РЅРёР·РєРѕСѓСЂРѕРІРЅРµРІС‹Р№ FFT-РјР°СЃСЃРёРІ, РЅСѓР¶РµРЅ С‚РѕР»СЊРєРѕ РґР»СЏ РЅРµСЃС‚Р°РЅРґР°СЂС‚РЅРѕР№ СЃРїРµРєС‚СЂР°Р»СЊРЅРѕР№ РѕР±СЂР°Р±РѕС‚РєРё;
- `waveform` вЂ” РІСЂРµРјРµРЅРЅР°СЏ С„РѕСЂРјР° СЃРёРіРЅР°Р»Р°, РїРѕРґС…РѕРґРёС‚ РґР»СЏ РѕСЃС†РёР»Р»РѕРіСЂР°РјРј;
- `energySmoothed` вЂ” РїР»Р°РІРЅР°СЏ РіСЂРѕРјРєРѕСЃС‚СЊ, СѓРґРѕР±РЅР° РґР»СЏ РјР°СЃС€С‚Р°Р±Р° Рё С„РѕРЅР°;
- `feltImpact`, `onsetStrength`, `spectralFlux` вЂ” РєРѕСЂРѕС‚РєРёРµ Р°РєС†РµРЅС‚С‹ Рё РІСЃРїС‹С€РєРё;
- `feltHit` Рё `feltHitStrength` вЂ” СѓР¶Рµ РІС‹РґРµР»РµРЅРЅРѕРµ СЃРѕР±С‹С‚РёРµ СѓРґР°СЂР°, РµСЃР»Рё РЅСѓР¶РµРЅ РґРёСЃРєСЂРµС‚РЅС‹Р№ trigger;
- `deltaTime` вЂ” РЅРѕСЂРјР°Р»РёР·Р°С†РёСЏ РґРІРёР¶РµРЅРёСЏ, РµСЃР»Рё СЃРєРѕСЂРѕСЃС‚СЊ РЅРµ РґРѕР»Р¶РЅР° Р·Р°РІРёСЃРµС‚СЊ РѕС‚ FPS;
- `beatPhase`, `timeSinceLastBeat`, `beatStrength` вЂ” СЃРёРЅС…СЂРѕРЅРЅС‹Рµ СЃ Р±РёС‚РѕРј С†РёРєР»С‹ Рё decay.

## РћР±С‰РёРµ РќР°СЃС‚СЂРѕР№РєРё РЎРїРµРєС‚СЂР°

РћР±С‰РёРµ РЅР°СЃС‚СЂРѕР№РєРё СЃРїРµРєС‚СЂР°Р»СЊРЅРѕР№ РѕР±СЂР°Р±РѕС‚РєРё РѕРїРёСЃР°РЅС‹ РІ `shared/spectrum/common.ts`:

```ts
type SpectrumCommonSettings = {
  floorCut?: number;
  power?: number;
  amplitude?: number;
};
```

РћРЅРё РїСЂРёРјРµРЅСЏСЋС‚СЃСЏ РґРѕ РІС‹Р·РѕРІР° renderer-Р° РёР»Рё effect-Р° С‡РµСЂРµР· `applySpectrumCommonSettings(...)`.

РќРµ РґРѕР±Р°РІР»СЏР№ `spectrumFloorCut`, `spectrumPower` РёР»Рё РїРѕС…РѕР¶РёРµ РѕР±С‰РёРµ РїРѕР»СЏ РІ `effectParams` Рё `spectrumParams`. Р”Р»СЏ РЅРёС… РµСЃС‚СЊ РѕС‚РґРµР»СЊРЅС‹Рµ РїРѕР»СЏ:

- `layer.spectrumCommon` Сѓ spectrum-СЃР»РѕСЏ;
- `layer.effectSpectrumCommon` Сѓ effect-СЃР»РѕСЏ СЃ `usesSpectrum: true`.

`spectrumParams` Рё `effectParams` РїСЂРµРґРЅР°Р·РЅР°С‡РµРЅС‹ С‚РѕР»СЊРєРѕ РґР»СЏ РїР°СЂР°РјРµС‚СЂРѕРІ РєРѕРЅРєСЂРµС‚РЅРѕР№ СЂРµР°Р»РёР·Р°С†РёРё: РіРµРѕРјРµС‚СЂРёРё, СЂРµР¶РёРјР° РѕС‚СЂРёСЃРѕРІРєРё, С†РІРµС‚Р°, РёРЅРµСЂС†РёРё, РїРѕРІРµРґРµРЅРёСЏ С‡Р°СЃС‚РёС† Рё С‚.Рї.

## РќРѕРІС‹Р№ Effect

РЎРѕР·РґР°Р№ С„Р°Р№Р» `shared/effects/MyEffect.ts`.

```ts
import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const radiusScale = typeof params.radiusScale === 'number' ? params.radiusScale : 1;
    ctx.fillStyle = palette[0] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, (40 + data.energy * 120) * radiusScale, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const myEffectDefinition = {
  ctor: MyEffect,
  icon: 'o',
  label: { en: 'My Effect', ru: 'РњРѕР№ СЌС„С„РµРєС‚' },
  audioBias: { bassBoost: 1.0, trebleBoost: 0.8, speed: 1.0 },
  params: {
    radiusScale: {
      type: 'number',
      label: { en: 'Radius', ru: 'Р Р°РґРёСѓСЃ' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
```

Р—Р°СЂРµРіРёСЃС‚СЂРёСЂСѓР№ definition РІ `shared/effects/registry.ts`:

```ts
import { myEffectDefinition } from './MyEffect.js';

export const EFFECT_REGISTRY = reg({
  // ...
  myeffect: myEffectDefinition,
});
```

РџРѕСЃР»Рµ СЌС‚РѕРіРѕ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё СЂР°Р±РѕС‚Р°СЋС‚:

- С‚РёРї `EffectName`;
- СЃРѕР·РґР°РЅРёРµ instance С‡РµСЂРµР· `createEffectInstance`;
- СЃРїРёСЃРѕРє СЌС„С„РµРєС‚РѕРІ РІ `/api/config`;
- СЃРµСЂРІРµСЂРЅР°СЏ РІР°Р»РёРґР°С†РёСЏ;
- picker РІ UI;
- РїРµСЂРµРґР°С‡Р° `effectParams` РІРѕ РІСЃРµ render-РєРѕРЅС‚РµРєСЃС‚С‹.

Р§РµРєР»РёСЃС‚:

```txt
[ ] shared/effects/MyEffect.ts
[ ] shared/effects/registry.ts
```

### Effect РЎ Р’РЅСѓС‚СЂРµРЅРЅРёРј РЎРѕСЃС‚РѕСЏРЅРёРµРј

Р•СЃР»Рё effect С…СЂР°РЅРёС‚ С‡Р°СЃС‚РёС†С‹, СЃРµС‚РєСѓ, С„Р°Р·С‹ РёР»Рё РґСЂСѓРіРёРµ РґР°РЅРЅС‹Рµ РјРµР¶РґСѓ РєР°РґСЂР°РјРё, РґРѕР±Р°РІСЊ РІ definition `stateful: true` Рё СЂРµР°Р»РёР·СѓР№:

- `tick()` вЂ” РѕР±РЅРѕРІР»СЏРµС‚ СЃРѕСЃС‚РѕСЏРЅРёРµ Р±РµР· canvas;
- `getState()` вЂ” РѕС‚РґР°С‘С‚ JSON-СЃРѕРІРјРµСЃС‚РёРјС‹Р№ СЃРЅРёРјРѕРє СЃРѕСЃС‚РѕСЏРЅРёСЏ;
- `setState()` вЂ” РІРѕСЃСЃС‚Р°РЅР°РІР»РёРІР°РµС‚ СЃРЅРёРјРѕРє СЃРѕСЃС‚РѕСЏРЅРёСЏ.

РЎРµСЂРІРµСЂ РёСЃРїРѕР»СЊР·СѓРµС‚ СЌС‚Рё РјРµС‚РѕРґС‹ РґР»СЏ РїСЂРµ-СЃРёРјСѓР»СЏС†РёРё stateful-СЌС„С„РµРєС‚РѕРІ РїСЂРё РїР°СЂР°Р»Р»РµР»СЊРЅРѕРј СЂРµРЅРґРµСЂРµ.

Р’ `tick()` РЅРµР»СЊР·СЏ РѕР±СЂР°С‰Р°С‚СЊСЃСЏ Рє canvas. Р”Р°РЅРЅС‹Рµ РІСЂРѕРґРµ `Uint8Array` РЅСѓР¶РЅРѕ СЃРµСЂРёР°Р»РёР·РѕРІР°С‚СЊ С‡РµСЂРµР· `Array.from()`.

### Effect, РљРѕС‚РѕСЂС‹Р№ РСЃРїРѕР»СЊР·СѓРµС‚ РЎРїРµРєС‚СЂ

Р•СЃР»Рё effect РѕСЃС‚Р°С‘С‚СЃСЏ РІРёР·СѓР°Р»СЊРЅС‹Рј РѕР±СЂР°Р·РѕРј, РЅРѕ РІРЅСѓС‚СЂРё РёСЃРїРѕР»СЊР·СѓРµС‚ `octaveBands` РёР»Рё `frequencies`, РґРѕР±Р°РІСЊ РІ definition:

```ts
export const myEffectDefinition = {
  // ...
  usesSpectrum: true,
  spectrumCommonDefaults: {
    floorCut: 0.45,
    power: 2.1,
    amplitude: 1,
  },
  params: {
    // С‚РѕР»СЊРєРѕ РїР°СЂР°РјРµС‚СЂС‹ СЃР°РјРѕРіРѕ СЌС„С„РµРєС‚Р°
  },
} satisfies EffectDefinition;
```

Р­С‚Рѕ РІРєР»СЋС‡Р°РµС‚ РѕС‚РґРµР»СЊРЅС‹Р№ Р±Р»РѕРє `effectSpectrumCommon` РІ UI Рё РїСЂРёРјРµРЅСЏРµС‚ РѕР±С‰РёР№ spectrum preprocessing РґРѕ `draw()` / `tick()`.

Р§РµРєР»РёСЃС‚ РѕСЃС‚Р°С‘С‚СЃСЏ С‚РµРј Р¶Рµ:

```txt
[ ] shared/effects/MyEffect.ts
[ ] shared/effects/registry.ts
```

Р•СЃР»Рё РґР»СЏ `usesSpectrum` РїРѕРЅР°РґРѕР±РёР»РёСЃСЊ РїСЂР°РІРєРё РІ `VisualizerEngine`, workers, backend renderer РёР»Рё `routes.ts`, СЃРЅР°С‡Р°Р»Р° РїСЂРѕРІРµСЂСЊ С‚РµРєСѓС‰РёРµ СѓРЅРёРІРµСЂСЃР°Р»СЊРЅС‹Рµ РІРµС‚РєРё СЂРµРЅРґРµСЂР°: РїРѕРґРґРµСЂР¶РєР° `effectSpectrumCommon` СѓР¶Рµ РїСЂРѕС…РѕРґРёС‚ С‡РµСЂРµР· РѕР±С‰СѓСЋ РјРѕРґРµР»СЊ СЃР»РѕСЏ.

## РќРѕРІС‹Р№ Spectrum Renderer

РќРѕРІС‹Р№ renderer РЅСѓР¶РµРЅ, РєРѕРіРґР° СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёР№ `StudioSpectrum` РЅРµ РјРѕР¶РµС‚ РІС‹СЂР°Р·РёС‚СЊ С‚СЂРµР±СѓРµРјСѓСЋ РіРµРѕРјРµС‚СЂРёСЋ РёР»Рё Р°Р»РіРѕСЂРёС‚Рј.

РЎРѕР·РґР°Р№ С„Р°Р№Р» `shared/spectrum/MySpectrum.ts`.

```ts
import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class MySpectrum extends BaseSpectrumRenderer {
  readonly name = 'My Spectrum';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    const lineWidth = typeof params.lineWidth === 'number' ? params.lineWidth : 4;
    const spectrum = data.octaveBands;
    const step = width / Math.max(1, spectrum.length);

    ctx.strokeStyle = palette[0] ?? '#ffffff';
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (let i = 0; i < spectrum.length; i++) {
      const x = i * step;
      const y = height * (1 - (spectrum[i] ?? 0));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export const mySpectrumDefinition = {
  ctor: MySpectrum,
  icon: '~',
  label: { en: 'My Spectrum', ru: 'РњРѕР№ СЃРїРµРєС‚СЂ' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  spectrumCommonDefaults: {
    floorCut: 0.5,
    power: 2.2,
    amplitude: 1,
  },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'РўРѕР»С‰РёРЅР° Р»РёРЅРёРё' },
      default: 4,
      min: 1,
      max: 24,
      step: 1,
    },
  },
} satisfies SpectrumDefinition;
```

Р—Р°СЂРµРіРёСЃС‚СЂРёСЂСѓР№ renderer РІ `shared/spectrum/registry.ts`:

```ts
import { mySpectrumDefinition } from './MySpectrum.js';

export const SPECTRUM_REGISTRY = reg({
  // ...
  mySpectrum: mySpectrumDefinition,
});
```

РџРѕСЃР»Рµ СЌС‚РѕРіРѕ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё СЂР°Р±РѕС‚Р°СЋС‚:

- С‚РёРї `SpectrumStyle`;
- СЃРїРёСЃРѕРє `spectrumStyles`;
- picker СЃРїРµРєС‚СЂРѕРІ;
- `/api/config`;
- `renderSpectrum(...)` РІРѕ frontend, workers Рё backend;
- UI РґР»СЏ `spectrumCommon` Рё `spectrumParams`.

Р§РµРєР»РёСЃС‚:

```txt
[ ] shared/spectrum/MySpectrum.ts
[ ] shared/spectrum/registry.ts
```

РќРѕРІС‹Р№ renderer РїРѕР»СѓС‡Р°РµС‚ РґР°РЅРЅС‹Рµ СѓР¶Рµ РїРѕСЃР»Рµ `spectrumCommon` preprocessing. РќРµ С‡РёС‚Р°Р№ РёР· `params` РѕР±С‰РёРµ РїРѕР»СЏ `floorCut`, `power`, `amplitude`. `amplitude` РїРµСЂРµРґР°С‘С‚СЃСЏ renderer-Сѓ РєР°Рє СЃР»СѓР¶РµР±РЅС‹Р№ РјР°СЃС€С‚Р°Р± `__amplitudeScale`, РµСЃР»Рё renderer РёСЃРїРѕР»СЊР·СѓРµС‚ СЌС‚Сѓ РґРѕРіРѕРІРѕСЂС‘РЅРЅРѕСЃС‚СЊ.

## РќРѕРІС‹Р№ Spectrum Preset

Preset РЅСѓР¶РµРЅ, РєРѕРіРґР° СЂРµР°Р»РёР·Р°С†РёСЏ СѓР¶Рµ РµСЃС‚СЊ, Р° РѕС‚Р»РёС‡Р°РµС‚СЃСЏ С‚РѕР»СЊРєРѕ РЅР°Р±РѕСЂ РЅР°СЃС‚СЂРѕРµРє. Р­С‚Рѕ РЅРµ РЅРѕРІС‹Р№ renderer Рё РЅРµ РЅРѕРІС‹Р№ С„Р°Р№Р» РІ `shared/spectrum/`.

РћР±С‹С‡РЅС‹Р№ РїСѓС‚СЊ РґР»СЏ Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂР°:

1. РЎРѕР·РґР°С‚СЊ РёР»Рё РІС‹Р±СЂР°С‚СЊ spectrum-СЃР»РѕР№ РІ UI.
2. Р’С‹Р±СЂР°С‚СЊ `Studio Spectrum`.
3. РќР°СЃС‚СЂРѕРёС‚СЊ `spectrumCommon` Рё `spectrumParams`.
4. Р’ Р°РґРјРёРЅСЃРєРѕРј Р±Р»РѕРєРµ `Spectrum preset` РѕС‚РєСЂС‹С‚СЊ СЌРєСЃРїРѕСЂС‚.
5. РЎРєРѕРїРёСЂРѕРІР°С‚СЊ СЃРіРµРЅРµСЂРёСЂРѕРІР°РЅРЅСѓСЋ Р·Р°РїРёСЃСЊ РІ `SPECTRUM_REGISTRY`.

Р СѓС‡РЅР°СЏ С„РѕСЂРјР° Р·Р°РїРёСЃРё РІС‹РіР»СЏРґРёС‚ С‚Р°Рє:

```ts
radialLineSpectrum: {
  ...studioSpectrumDefinition,
  baseStyle: 'studio',
  icon: '*',
  label: { en: 'Radial Line Spectrum', ru: 'Radial Line Spectrum' },
  spectrumCommonDefaults: {
    amplitude: 1.75,
    floorCut: 0.35,
    power: 4,
  },
  paramsDefaults: {
    layout: 'radial',
    renderMode: 'line',
    sampleCount: 256,
    mirror: true,
  },
  hiddenParams: [
    'layout',
    'renderMode',
    'sampleCount',
    'mirror',
  ],
},
```

РџРѕР»СЏ preset-Р°:

- `...studioSpectrumDefinition` вЂ” Р±РµСЂС‘С‚ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёР№ renderer Рё schema;
- `baseStyle: 'studio'` вЂ” РіРѕРІРѕСЂРёС‚ СЂРµРµСЃС‚СЂСѓ, С‡С‚Рѕ СЌС‚Рѕ РІР°СЂРёР°РЅС‚ `studio`, Р° РЅРµ РЅРѕРІР°СЏ СЂРµР°Р»РёР·Р°С†РёСЏ;
- `spectrumCommonDefaults` вЂ” РґРµС„РѕР»С‚С‹ РѕР±С‰РёС… РЅР°СЃС‚СЂРѕРµРє СЃРїРµРєС‚СЂР°;
- `paramsDefaults` вЂ” РґРµС„РѕР»С‚С‹ РїР°СЂР°РјРµС‚СЂРѕРІ `StudioSpectrum`;
- `hiddenParams` вЂ” РїР°СЂР°РјРµС‚СЂС‹, РєРѕС‚РѕСЂС‹Рµ Р·Р°С„РёРєСЃРёСЂРѕРІР°РЅС‹ preset-РѕРј Рё РЅРµ РґРѕР»Р¶РЅС‹ СЂРµРґР°РєС‚РёСЂРѕРІР°С‚СЊСЃСЏ РІ UI;
- `hiddenCommonParams` вЂ” РѕР±С‰РёРµ spectrum-РїРѕР»СЏ, РєРѕС‚РѕСЂС‹Рµ РЅСѓР¶РЅРѕ СЃРєСЂС‹С‚СЊ РґР»СЏ preset-Р°.

Р§РµРєР»РёСЃС‚:

```txt
[ ] shared/spectrum/registry.ts
```

Р•СЃР»Рё С‚С‹ РїСЂРѕСЃС‚Рѕ С„РёРєСЃРёСЂСѓРµС€СЊ РЅР°СЃС‚СЂРѕР№РєРё `StudioSpectrum` РєР°Рє РѕС‚РґРµР»СЊРЅС‹Р№ РїСѓРЅРєС‚ РІС‹Р±РѕСЂР°, РЅРµ СЃРѕР·РґР°РІР°Р№ `shared/spectrum/MySpectrum.ts`.

## РџР°СЂР°РјРµС‚СЂС‹ Р Schema

`params` РІ effect Рё spectrum definition РѕРїРёСЃС‹РІР°СЋС‚ UI Рё РґРµС„РѕР»С‚С‹.

РџРѕРґРґРµСЂР¶РёРІР°РµРјС‹Рµ С‚РёРїС‹:

| `type` | РџРѕР»СЏ | UI |
|---|---|---|
| `number` | `default`, `min`, `max`, `step?`, `ui?`, `visibleWhen?`, `hidden?` | slider/input |
| `boolean` | `default`, `visibleWhen?`, `hidden?` | toggle |
| `color` | `default`, `visibleWhen?`, `hidden?` | color picker |
| `select` | `default`, `options`, `visibleWhen?`, `hidden?` | select |

Р’ renderer/effect РєРѕРґРµ С‡РёС‚Р°Р№ `params` СЃ РїСЂРѕРІРµСЂРєРѕР№ С‚РёРїР°:

```ts
const speed = typeof params.speed === 'number' ? params.speed : 1;
const enabled = typeof params.enabled === 'boolean' ? params.enabled : false;
const mode = typeof params.mode === 'string' ? params.mode : 'normal';
```

`params` РёРјРµРµС‚ С‚РёРї `Record<string, unknown>`, РїРѕСЌС‚РѕРјСѓ РїСЂРёРІРµРґРµРЅРёРµ `as number` Р±РµР· РїСЂРѕРІРµСЂРєРё РјРѕР¶РµС‚ СЃР»РѕРјР°С‚СЊ СЃС‚Р°СЂС‹Рµ РёР»Рё РїРѕРІСЂРµР¶РґС‘РЅРЅС‹Рµ РїСЂРѕРµРєС‚С‹.

## Р“РґРµ РџРѕР»СЏ РњРѕРіСѓС‚ РџРѕС‚РµСЂСЏС‚СЊСЃСЏ


Р”Р»СЏ РЅРѕРІС‹С… effect, spectrum renderer Рё spectrum preset СЌС‚Рѕ РѕР±С‹С‡РЅРѕ РЅРµ С‚СЂРµР±СѓРµС‚СЃСЏ: `effectParams`, `effectSpectrumCommon`, `spectrumCommon` Рё `spectrumParams` СѓР¶Рµ РїРѕРґРґРµСЂР¶Р°РЅС‹.

## Р РµС†РµРїС‚С‹

Р—Р°С‚СѓС…Р°СЋС‰Р°СЏ РІСЃРїС‹С€РєР° РїРѕСЃР»Рµ Р±РёС‚Р°:

```ts
const flash = data.beatStrength * Math.exp(-data.timeSinceLastBeat / 200);
ctx.fillStyle = `rgba(255,255,255,${flash * 0.5})`;
ctx.fillRect(0, 0, width, height);
```

Р”СѓРіР° РїРѕ `beatPhase`:

```ts
ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + data.beatPhase * Math.PI * 2);
```

Р¦РІРµС‚ РїРѕ С‚РµРјР±СЂСѓ:

```ts
const hue = 240 - data.spectralCentroid * 180;
ctx.fillStyle = `hsl(${hue}, 80%, ${5 + data.energySmoothed * 20}%)`;
```

РЎСЌРјРїР»РёСЂРѕРІР°РЅРёРµ `octaveBands` РІ РїСЂРѕРёР·РІРѕР»СЊРЅРѕР№ С‚РѕС‡РєРµ:

```ts
function sampleSpectrum(spectrum: Float32Array, t: number): number {
  const scaled = Math.max(0, Math.min(1, t)) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return (spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac;
}
```

РџСѓР»СЊСЃ РїРѕ РѕС‰СѓС‰Р°РµРјРѕРјСѓ СѓРґР°СЂСѓ:

```ts
const impact = data.feltImpact;
const rise = Math.max(0, impact - this.prevImpact);
this.prevImpact = impact;

if (impact > 0.58 && rise > 0.025) {
  this.pulse = 1;
}
this.pulse *= 0.72;

const scale = 1 + this.pulse * 0.55;
```

Р–РёРІРѕР№ РїСЂРёРјРµСЂ РґРёР°РіРЅРѕСЃС‚РёС‡РµСЃРєРёС… РїРѕР»РµР№: `shared/effects/AudioFieldsDemoEffect.ts`.

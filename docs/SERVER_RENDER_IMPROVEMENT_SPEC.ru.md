# РўР—: РЈР»СѓС‡С€РµРЅРёРµ СЃРµСЂРІРµСЂРЅРѕРіРѕ СЂРµРЅРґРµСЂР°

**Р”Р°С‚Р°:** 2026-04-09  
**РЎРµСЂРІРµСЂ:** Xeon 4Г—2.60 GHz В· 8 GB RAM В· 50 GB NVMe  
**РџСЂРёРѕСЂРёС‚РµС‚:** РєСЂРёС‚РёС‡РµСЃРєРёР№ вЂ” С‚РµРєСѓС‰РёР№ pipeline СЃС‚Р°Р±РёР»СЊРЅРѕ РїР°РґР°Р» РїРѕ OOM

**РЎС‚Р°С‚СѓСЃ СЂРµР°Р»РёР·Р°С†РёРё:** Р­С‚Р°РїС‹ 1, 2, 3, 4, 5 вЂ” вњ… СЂРµР°Р»РёР·РѕРІР°РЅС‹ (2026-04-09).  
РќРµ СЂРµР°Р»РёР·РѕРІР°РЅРѕ: Р·Р°РґР°С‡Р° 3.2 (Р»РµРЅРёРІС‹Р№ Р°СѓРґРёРѕР°РЅР°Р»РёР· вЂ” `AudioData[]` РІСЃРµРіРѕ С‚СЂРµРєР° РїРѕ-РїСЂРµР¶РЅРµРјСѓ РІ RAM).  
РђРєС‚СѓР°Р»СЊРЅР°СЏ Р°СЂС…РёС‚РµРєС‚СѓСЂР°: `docs/RENDER_PIPELINE.md`.

---

## 1. РСЃС…РѕРґРЅРѕРµ СЃРѕСЃС‚РѕСЏРЅРёРµ: С„Р°РєС‚С‹ РёР· РєРѕРґР°

### 1.1. РўРµРєСѓС‰РёР№ pipeline СЂРµРЅРґРµСЂР°

```
              в””в”Ђ childProcess.ts (fork)
                    в””в”Ђ childRunner.ts
                          в””в”Ђ worker.ts (runRenderJob)
                                в”њв”Ђ decodeAudioFile в†’ РІРµСЃСЊ PCM РІ РїР°РјСЏС‚Рё
                                в”њв”Ђ analyzeAudio в†’ AudioData[] РЅР° РєР°Р¶РґС‹Р№ РєР°РґСЂ
                                в”њв”Ђ spawn ffmpeg (pipe stdin)
                                в”њв”Ђ numWorkers = min(cpus-1, 6) в†’ 3 РІРѕСЂРєРµСЂР° РЅР° Xeon 4-core
                                в”‚    в”њв”Ђ ThreadWorker[0] в†’ chunk 0..1199
                                в”‚    в”њв”Ђ ThreadWorker[1] в†’ chunk 1200..2399
                                в”‚    в””в”Ђ ThreadWorker[2] в†’ chunk 2400..3599
                                в”‚         в†“ postMessage(ArrayBuffer) Р±РµР· РѕРіСЂР°РЅРёС‡РµРЅРёСЏ
                                в””в”Ђ reorderBuffer: Map<frameIndex, Uint8Array>  в†ђ NO LIMIT
                                      в†“ nextToWrite order
                                   ffmpeg stdin в†’ MP4
```

### 1.2. РљРѕРЅРєСЂРµС‚РЅС‹Рµ РїСЂРѕР±Р»РµРјРЅС‹Рµ РјРµСЃС‚Р° РІ РєРѕРґРµ

| Р¤Р°Р№Р» | РЎС‚СЂРѕРєР° | РџСЂРѕР±Р»РµРјР° |
|---|---|---|

### 1.3. РњР°С‚РµРјР°С‚РёРєР° OOM РїСЂРё С‚РµРєСѓС‰РµР№ СЃС…РµРјРµ

**720p, 2 РјРёРЅ, 30fps, 3 РІРѕСЂРєРµСЂР°:**

```
Р Р°Р·РјРµСЂ РѕРґРЅРѕРіРѕ raw RGBA-РєР°РґСЂР°: 1280 Г— 720 Г— 4 = 3.5 MB
Р’СЃРµРіРѕ РєР°РґСЂРѕРІ: 3600
РЎРёС‚СѓР°С†РёСЏ: РІРѕСЂРєРµСЂ 0 СЂРµРЅРґРµСЂРёС‚ chunk 0..1199 (СЃР°РјС‹Р№ РјРµРґР»РµРЅРЅС‹Р№ СЃС‚Р°СЂС‚)
          РІРѕСЂРєРµСЂС‹ 1 Рё 2 Р·Р°РІРµСЂС€РёР»Рё СЃРІРѕРё chunks Рё Р¶РґСѓС‚ СЃР»РёРІР°

reorderBuffer РІ РїРёРєРµ:
  РІРѕСЂРєРµСЂ 1: 1200 Г— 3.5 MB = 4.2 GB
  РІРѕСЂРєРµСЂ 2: 1200 Г— 3.5 MB = 4.2 GB
  РРўРћР“Рћ: ~8.4 GB в†’ СѓР±РёРІР°РµС‚ РїСЂРѕС†РµСЃСЃ (8 GB VPS)
```

**1080p вЂ” РЅРµ Р·Р°РїСѓСЃРєР°РµС‚СЃСЏ РІРѕРѕР±С‰Рµ:**
```
1 РєР°РґСЂ = 1920 Г— 1080 Г— 4 = 8.3 MB
РџРёРєРѕРІС‹Р№ Р±СѓС„РµСЂ: 1200 Г— 8.3 Г— 2 = ~20 GB  (>8 GB РґРѕСЃС‚СѓРїРЅРѕ)
```

---

## 2. Р¦РµР»СЊ СѓР»СѓС‡С€РµРЅРёР№

**РќРµ** В«СЃРґРµР»Р°С‚СЊ СЂРµРЅРґРµСЂ Р±С‹СЃС‚СЂРµРµВ».  
**Р”Р°** вЂ” В«СЃРґРµР»Р°С‚СЊ СЂРµРЅРґРµСЂ СЃС‚Р°Р±РёР»СЊРЅС‹Рј, РїСЂРµРґСЃРєР°Р·СѓРµРјС‹Рј, СЃ РёР·РІРµСЃС‚РЅС‹Рј РїРѕС‚РѕР»РєРѕРј RAMВ».

Р¦РµР»РµРІС‹Рµ СЃРІРѕР№СЃС‚РІР° РїРѕСЃР»Рµ РІСЃРµС… РёР·РјРµРЅРµРЅРёР№:
- Р РµРЅРґРµСЂ 720p30 РґР»РёРЅРѕР№ РґРѕ 5 РјРёРЅСѓС‚ РЅРµ РїР°РґР°РµС‚ РїРѕ OOM
- РџРѕС‚СЂРµР±Р»РµРЅРёРµ RAM job-РѕРј РѕРіСЂР°РЅРёС‡РµРЅРѕ: **PCM (~55 MB) + РѕРєРЅРѕ Р°РєС‚РёРІРЅРѕРіРѕ СЃРµРіРјРµРЅС‚Р°** РІРјРµСЃС‚Рѕ PCM + AudioData[] РІСЃРµРіРѕ С‚СЂРµРєР° + Р±РµР·Р»РёРјРёС‚РЅС‹Р№ reorderBuffer
- PCM РѕСЃС‚Р°С‘С‚СЃСЏ РІ РїР°РјСЏС‚Рё С†РµР»РёРєРѕРј (mono 48kHz, 4 bytes/sample) вЂ” СЌС‚Рѕ ~11 MB/РјРёРЅ, СѓСЃС‚СЂР°РЅРёРјРѕ С‚РѕР»СЊРєРѕ С‡РµСЂРµР· streaming decode, С‡С‚Рѕ РІС‹С…РѕРґРёС‚ Р·Р° СЂР°РјРєРё РґР°РЅРЅРѕРіРѕ РўР—
- API РѕСЃС‚Р°С‘С‚СЃСЏ РѕС‚Р·С‹РІС‡РёРІС‹Рј РІРѕ РІСЂРµРјСЏ СЂРµРЅРґРµСЂР°
- РўСЏР¶С‘Р»С‹Рµ РїСЂРѕРµРєС‚С‹ СЂРµР¶СѓС‚СЃСЏ preflight-РѕРј РґРѕ РїРѕСЃС‚Р°РЅРѕРІРєРё РІ РѕС‡РµСЂРµРґСЊ
- Retry РїСЂРѕРёСЃС…РѕРґРёС‚ С‚РѕР»СЊРєРѕ РґР»СЏ СЂРµР°Р»СЊРЅРѕ РІСЂРµРјРµРЅРЅС‹С… РѕС€РёР±РѕРє

---

## 3. Р­С‚Р°РїС‹ СЂР°Р±РѕС‚

---

## Р­РўРђРџ 1: Р‘С‹СЃС‚СЂР°СЏ СЃС‚Р°Р±РёР»РёР·Р°С†РёСЏ (Р±РµР· РїРµСЂРµСЂР°Р±РѕС‚РєРё pipeline)

**Р¦РµР»СЊ СЌС‚Р°РїР°:** РїРµСЂРµСЃС‚Р°С‚СЊ РїР°РґР°С‚СЊ. РњРёРЅРёРјР°Р»СЊРЅС‹Рµ РёР·РјРµРЅРµРЅРёСЏ СЃ РјР°РєСЃРёРјР°Р»СЊРЅС‹Рј СЌС„С„РµРєС‚РѕРј.  

---

### Р—Р°РґР°С‡Р° 1.1. РЈР¶РµСЃС‚РѕС‡РёС‚СЊ РєРѕРЅС„РёРіСѓСЂР°С†РёРѕРЅРЅС‹Рµ Р»РёРјРёС‚С‹

**Р¤Р°Р№Р»:** `backend/src/config.ts`

РР·РјРµРЅРёС‚СЊ Р·РЅР°С‡РµРЅРёСЏ РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ:

```typescript
// Р‘Р«Р›Рћ:

// РЎРўРђР›Рћ:
```

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- РЎРµСЂРІРµСЂ РѕС‚РєР»РѕРЅСЏРµС‚ Р·Р°РїСЂРѕСЃС‹ РЅР° 1080p, 4K, 60fps Р±РµР· СЏРІРЅРѕР№ РїРµСЂРµРјРµРЅРЅРѕР№ РѕРєСЂСѓР¶РµРЅРёСЏ (С‡РµСЂРµР· config-Р»РёРјРёС‚С‹ РІ routes.ts)
- Р‘Р»РѕРєРёСЂРѕРІРєР° ultra вЂ” РѕС‚РґРµР»СЊРЅРѕ, РІ Р·Р°РґР°С‡Рµ 1.2 С‡РµСЂРµР· preflight
- `.env.example` РѕР±РЅРѕРІР»С‘РЅ СЃ РґРѕРєСѓРјРµРЅС‚Р°С†РёРµР№ РЅРѕРІС‹С… РїРµСЂРµРјРµРЅРЅС‹С…

---

### Р—Р°РґР°С‡Р° 1.2. РЈР¶РµСЃС‚РѕС‡РёС‚СЊ preflight-Р»РёРјРёС‚С‹ РґР»СЏ baseline-tier Рё РґРѕР±Р°РІРёС‚СЊ Р±Р»РѕРє ultra


#### 1.2.1. РЈР¶РµСЃС‚РѕС‡РёС‚СЊ С‡РёСЃР»РѕРІС‹Рµ Р»РёРјРёС‚С‹ baseline


```typescript
// Р‘Р«Р›Рћ:
baseline: {
  maxRecommendedFps: 60,
  warnComplexityScore: 12,
  blockComplexityScore: 20,
  ...
}

// РЎРўРђР›Рћ:
baseline: {
  maxRecommendedFps: 30,
  warnComplexityScore: 6,    // РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ СЂР°РЅСЊС€Рµ
  blockComplexityScore: 10,  // Р±Р»РѕРє СЂР°РЅСЊС€Рµ
  ...
}
```

#### 1.2.2. Р”РѕР±Р°РІРёС‚СЊ РїРѕР»Рµ allowUltraQuality РІ shared capabilities


```typescript
  // ... СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёРµ РїРѕР»СЏ ...
  allowUltraQuality: boolean;  // в†ђ РґРѕР±Р°РІРёС‚СЊ
}
```


```typescript
baseline:  { ..., allowUltraQuality: false },
standard:  { ..., allowUltraQuality: false },
high:      { ..., allowUltraQuality: true  },
```



```typescript
// Р”Рѕ РїСЂРѕРІРµСЂРєРё fps:
if (input.quality === 'ultra' && !capabilities.allowUltraQuality) {
  return { level: 'blocked', reason: 'ultraDisabled', complexityScore };
}
```


#### 1.2.4. РџСЂРѕР±СЂРѕСЃРёС‚СЊ allowUltraQuality РёР· env С‡РµСЂРµР· backend capabilities


```typescript
  return {
    ...base,
    allow120Fps: base.allow120Fps && config.maxRenderFps >= 120,
    maxRecommendedFps: Math.min(base.maxRecommendedFps, config.maxRenderFps),
    allowUltraQuality: base.allowUltraQuality && (process.env.ALLOW_ULTRA_QUALITY === 'true'),
  };
}
```

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- РЎСЂРµРґРЅРёР№ РїСЂРѕРµРєС‚ (2 РјРёРЅ, 720p30, 3 СЃР»РѕСЏ) РїСЂРѕС…РѕРґРёС‚ preflight СЃРѕ СЃС‚Р°С‚СѓСЃРѕРј `ok`
- РџСЂРѕРµРєС‚ 1080p30, 2 РјРёРЅ Р±Р»РѕРєРёСЂСѓРµС‚СЃСЏ РЅР° baseline tier
- Ultra РєР°С‡РµСЃС‚РІРѕ Р±Р»РѕРєРёСЂСѓРµС‚СЃСЏ Р±РµР· `ALLOW_ULTRA_QUALITY=true` РІ env
- `ALLOW_ULTRA_QUALITY=true` РЅР° high tier СЂР°Р·Р±Р»РѕРєРёСЂСѓРµС‚ ultra

---

### Р—Р°РґР°С‡Р° 1.3. РћРіСЂР°РЅРёС‡РёС‚СЊ РїР°СЂР°Р»Р»РµР»РёР·Рј: 1 job РЅР° СЃРµСЂРІРµСЂ


```typescript
// Р‘Р«Р›Рћ:
const DEFAULT_CONCURRENCY = 2;

// РЎРўРђР›Рћ:
const DEFAULT_CONCURRENCY = 1;
```

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- РџСЂРё РґРІСѓС… РѕРґРЅРѕРІСЂРµРјРµРЅРЅС‹С… Р·Р°РїСЂРѕСЃР°С… РІС‚РѕСЂРѕР№ РѕР¶РёРґР°РµС‚ РІ РѕС‡РµСЂРµРґРё

---

### Р—Р°РґР°С‡Р° 1.4. РћС‚РєР»СЋС‡РёС‚СЊ retry РґР»СЏ РґРµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅРЅС‹С… РѕС€РёР±РѕРє


Р Р°СЃС€РёСЂРёС‚СЊ `classifyErrorCode` Рё `handleJobFailure`:

```typescript
// РљРѕРґС‹, РєРѕС‚РѕСЂС‹Рµ РќР• РЅР°РґРѕ СЂРµС‚СЂР°РёС‚СЊ вЂ” СЂРµР·СѓР»СЊС‚Р°С‚ РѕРґРёРЅР°РєРѕРІ РїСЂРё Р»СЋР±РѕР№ РїРѕРїС‹С‚РєРµ
const NON_RETRIABLE_CODES = new Set([
  'RENDER_OOM',
  'RENDER_IMAGE_NOT_FOUND',
]);

function handleJobFailure(jobId: string, err: unknown): void {
  const reason = String(err);
  const errorCode = classifyErrorCode(reason);

  // Р”РµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅРЅС‹Рµ РѕС€РёР±РєРё вЂ” СЃСЂР°Р·Сѓ РІ terminal Р±РµР· retry
  if (NON_RETRIABLE_CODES.has(errorCode)) {
    persistPatch(jobId, {
      status: 'error',
      error: reason,
      errorCode,
    });
    return;
  }

  // РћСЃС‚Р°Р»СЊРЅРѕРµ вЂ” Р»РѕРіРёРєР° retry Р±РµР· РёР·РјРµРЅРµРЅРёР№
  ...
}
```

Р”РѕР±Р°РІРёС‚СЊ РїСЂРѕРІРµСЂРєСѓ РЅР° SIGKILL РІ `classifyErrorCode`:

```typescript
if (t.includes('sigkill') || t.includes('killed')) return 'RENDER_KILLED';
```

`RENDER_KILLED` С‚РѕР¶Рµ РґРѕР±Р°РІРёС‚СЊ РІ `NON_RETRIABLE_CODES`.

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- Job СЃ OOM РїРµСЂРµС…РѕРґРёС‚ СЃСЂР°Р·Сѓ РІ `error` Р±РµР· РїРѕРІС‚РѕСЂРЅС‹С… РїРѕРїС‹С‚РѕРє
- Job СЃ `RENDER_IMAGE_NOT_FOUND` РЅРµ СЂРµС‚СЂР°РёС‚СЃСЏ
- РЎРµС‚РµРІС‹Рµ РѕС€РёР±РєРё Рё РІСЂРµРјРµРЅРЅС‹Рµ СЃР±РѕРё ffmpeg РїРѕ-РїСЂРµР¶РЅРµРјСѓ СЂРµС‚СЂР°СЏС‚СЃСЏ

---



Р•РґРёРЅСЃС‚РІРµРЅРЅС‹Р№ РёСЃС‚РѕС‡РЅРёРє РїСЂР°РІРґС‹ вЂ” `config.ts`. Worker.ts С‡РёС‚Р°РµС‚ С‚РѕР»СЊРєРѕ С‡РµСЂРµР· `config`.

**РЁР°Рі 1** вЂ” РґРѕР±Р°РІРёС‚СЊ РІ `config.ts`:
```typescript
renderFrameWorkers: Number(process.env.RENDER_FRAME_WORKERS ?? 1),
```

**РЁР°Рі 2** вЂ” РёР·РјРµРЅРёС‚СЊ РІ `worker.ts:156`:
```typescript
// Р‘Р«Р›Рћ:
const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, 6));

// РЎРўРђР›Рћ:
const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, config.renderFrameWorkers));
```

Р”РµС„РѕР»С‚ `1` РѕР·РЅР°С‡Р°РµС‚ РѕРґРЅРѕРїРѕС‚РѕС‡РЅС‹Р№ СЂРµРЅРґРµСЂ. `process.env.RENDER_FRAME_WORKERS` РІ `worker.ts` РЅР°РїСЂСЏРјСѓСЋ РЅРµ С‡РёС‚Р°С‚СЊ.

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- РџРѕ СѓРјРѕР»С‡Р°РЅРёСЋ СЂРµРЅРґРµСЂРёС‚СЃСЏ РѕРґРёРЅ frame worker
- `RENDER_FRAME_WORKERS=3` РІ env РІРѕР·РІСЂР°С‰Р°РµС‚ СЃС‚Р°СЂРѕРµ РїРѕРІРµРґРµРЅРёРµ
- `.env.example` РґРѕРєСѓРјРµРЅС‚РёСЂСѓРµС‚ РїРµСЂРµРјРµРЅРЅСѓСЋ

---

## Р­РўРђРџ 2: Backpressure вЂ” РіР»Р°РІРЅС‹Р№ engineering fix

**Р¦РµР»СЊ СЌС‚Р°РїР°:** СѓСЃС‚СЂР°РЅРёС‚СЊ РєРѕСЂРµРЅСЊ РїСЂРѕР±Р»РµРјС‹ вЂ” РЅРµРѕРіСЂР°РЅРёС‡РµРЅРЅС‹Р№ `reorderBuffer`.  

---

### Р—Р°РґР°С‡Р° 2.1. Р РµР°Р»РёР·РѕРІР°С‚СЊ bounded reorder buffer СЃ backpressure


**РњРµС…Р°РЅРёР·Рј:** СЃРµРјР°С„РѕСЂ РЅР° N С‚РѕРєРµРЅРѕРІ. РџРµСЂРµРґ РѕС‚РїСЂР°РІРєРѕР№ РєР°РґСЂР° worker Р·Р°Р±РёСЂР°РµС‚ С‚РѕРєРµРЅ. Р“Р»Р°РІРЅС‹Р№ РїРѕС‚РѕРє РІРѕР·РІСЂР°С‰Р°РµС‚ С‚РѕРєРµРЅ РїРѕСЃР»Рµ Р·Р°РїРёСЃРё РєР°РґСЂР° РІ ffmpeg.

#### 2.1.1. РљРѕРЅСЃС‚Р°РЅС‚С‹

```typescript
// 1 РєР°РґСЂ 720p RGBA = 3.5 MB. 60 РєР°РґСЂРѕРІ = 210 MB вЂ” РїСЂРёРµРјР»РµРјРѕ.
// РџСЂРё 1080p 1 РєР°РґСЂ = 8.3 MB, 60 РєР°РґСЂРѕРІ = 500 MB вЂ” С‚РѕР¶Рµ РїСЂРёРµРјР»РµРјРѕ.
const MAX_INFLIGHT_FRAMES = Number(process.env.MAX_INFLIGHT_FRAMES ?? 60);
```

#### 2.1.2. РЎРµРјР°С„РѕСЂ (РґРѕР±Р°РІРёС‚СЊ РїРµСЂРµРґ СЃРѕР·РґР°РЅРёРµРј workers)

```typescript
let inflightTokens = MAX_INFLIGHT_FRAMES;
const tokenEmitter = new EventEmitter();
tokenEmitter.setMaxListeners(0);

function acquireToken(): Promise<void> {
  if (inflightTokens > 0) {
    inflightTokens--;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    tokenEmitter.once('release', function retry() {
      if (inflightTokens > 0) {
        inflightTokens--;
        resolve();
      } else {
        tokenEmitter.once('release', retry);
      }
    });
  });
}

function releaseToken(): void {
  inflightTokens++;
  tokenEmitter.emit('release');
}
```

#### 2.1.3. Worker СЃР»СѓС€Р°РµС‚ `acquireToken` РїРµСЂРµРґ РѕС‚РїСЂР°РІРєРѕР№ РєР°РґСЂР°

Р’ `frameWorker.ts` вЂ” РґРѕР±Р°РІРёС‚СЊ round-trip:  
Worker РѕС‚РїСЂР°РІР»СЏРµС‚ `{ type: 'requestToken', frameIndex }`.  
Р“Р»Р°РІРЅС‹Р№ РїРѕС‚РѕРє РѕС‚РІРµС‡Р°РµС‚ `{ type: 'tokenGranted' }`.  
Worker СЂРµРЅРґРµСЂРёС‚ РєР°РґСЂ Рё РѕС‚РїСЂР°РІР»СЏРµС‚ `{ type: 'frame', ... }`.

```typescript
// frameWorker.ts вЂ” РїРµСЂРµРґ renderFrame():
function waitForToken(frameIndex: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const onMsg = (m: { type: string }) => {
      if (m.type === 'tokenGranted') {
        parentPort!.off('message', onMsg);
        resolve();
      }
    };
    parentPort!.on('message', onMsg);
    parentPort!.postMessage({ type: 'requestToken', frameIndex });
  });
}
```

#### 2.1.4. Р“Р»Р°РІРЅС‹Р№ РїРѕС‚РѕРє вЂ” РѕР±СЂР°Р±РѕС‚РєР° `requestToken`

```typescript
w.on('message', (m) => {
  if (m.type === 'requestToken') {
    void acquireToken().then(() => {
      w.postMessage({ type: 'tokenGranted' });
    });
  } else if (m.type === 'frame') {
    reorderBuffer.set(m.frameIndex!, new Uint8Array(m.buffer!));
    frameEmitter.emit('frame');
  }
});
```

#### 2.1.5. РџРѕСЃР»Рµ Р·Р°РїРёСЃРё РєР°РґСЂР° РІ ffmpeg вЂ” РІРѕР·РІСЂР°С‰Р°С‚СЊ С‚РѕРєРµРЅ

```typescript
// Р’РЅСѓС‚СЂРё drain loop, РїРѕСЃР»Рµ ffmpeg.stdin!.write(frame):
reorderBuffer.delete(nextToWrite);
nextToWrite++;
releaseToken();  // в†ђ РґРѕР±Р°РІРёС‚СЊ
```

#### 2.1.6. РџСЂРё cancel/error вЂ” СЂР°Р·Р±Р»РѕРєРёСЂРѕРІР°С‚СЊ РІСЃРµ РѕР¶РёРґР°СЋС‰РёРµ workers

```typescript
// Р’ finally/catch Р±Р»РѕРєРµ:
inflightTokens = MAX_INFLIGHT_FRAMES;
tokenEmitter.emit('release');  // СЂР°Р·Р±СѓРґРёС‚СЊ РІСЃРµС… РѕР¶РёРґР°СЋС‰РёС…
```

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- Р РµРЅРґРµСЂ 720p 5 РјРёРЅ РЅРµ РїСЂРµРІС‹С€Р°РµС‚ `MAX_INFLIGHT_FRAMES Г— frameSize` RAM РЅР° reorderBuffer
- `ps aux` РІРѕ РІСЂРµРјСЏ СЂРµРЅРґРµСЂР° РїРѕРєР°Р·С‹РІР°РµС‚ СЃС‚Р°Р±РёР»СЊРЅРѕРµ РїРѕС‚СЂРµР±Р»РµРЅРёРµ РїР°РјСЏС‚Рё Р±РµР· СЂРѕСЃС‚Р°
- Р РµРЅРґРµСЂ Р·Р°РІРµСЂС€Р°РµС‚СЃСЏ СѓСЃРїРµС€РЅРѕ (С‚РѕС‚ Р¶Рµ РёС‚РѕРіРѕРІС‹Р№ С„Р°Р№Р», С‡С‚Рѕ Р±РµР· backpressure)
- РћС‚РјРµРЅР° (cancel) РЅРµ Р·Р°РІРёСЃР°РµС‚

---

## Р­РўРђРџ 3: РЎРµРіРјРµРЅС‚РЅС‹Р№ СЂРµРЅРґРµСЂ (low-memory СЂРµР¶РёРј)

**Р¦РµР»СЊ СЌС‚Р°РїР°:** Р·Р°С„РёРєСЃРёСЂРѕРІР°С‚СЊ РїРѕС‚РѕР»РѕРє RAM РЅРµР·Р°РІРёСЃРёРјРѕ РѕС‚ РґР»РёРЅС‹ С‚СЂРµРєР°. РЈСЃС‚СЂР°РЅРёС‚СЊ РЅР°РєРѕРїР»РµРЅРёРµ AudioData[] РІ РїР°РјСЏС‚Рё.  

Р­С‚РѕС‚ СЌС‚Р°Рї СЂРµР°Р»РёР·СѓРµС‚ **Р’Р°СЂРёР°РЅС‚ E** РёР· `render-oom-analysis.md`.

---

### Р—Р°РґР°С‡Р° 3.1. Р Р°Р·Р±РёС‚СЊ СЂРµРЅРґРµСЂ РЅР° СЃРµРіРјРµРЅС‚С‹ СЃ РѕС‚РґРµР»СЊРЅС‹РјРё ffmpeg-РїСЂРѕС†РµСЃСЃР°РјРё

**РљРѕРЅС†РµРїС†РёСЏ:**

```
РўСЂРµРє 4 РјРёРЅ (7200 РєР°РґСЂРѕРІ, 30 fps)
в†’ РЎРµРіРјРµРЅС‚ 1: РєР°РґСЂС‹   0..899  (30 СЃРµРє) в†’ /tmp/job_xyz/seg_000.mp4 (Р±РµР· Р°СѓРґРёРѕ)
в†’ РЎРµРіРјРµРЅС‚ 2: РєР°РґСЂС‹ 900..1799            в†’ /tmp/job_xyz/seg_001.mp4
...
в†’ РЎРµРіРјРµРЅС‚ 8: РєР°РґСЂС‹ 6300..7199           в†’ /tmp/job_xyz/seg_007.mp4
в†’ Р¤РёРЅР°Р»: ffmpeg concat + audio mux      в†’ output.mp4
```

#### 3.1.1. РљРѕРЅСЃС‚Р°РЅС‚С‹ СЃРµРіРјРµРЅС‚Р°С†РёРё

```typescript
// Р’ worker.ts РёР»Рё config.ts:
const SEGMENT_DURATION_SEC = Number(process.env.RENDER_SEGMENT_DURATION_SEC ?? 30);
const SEGMENT_WARMUP_SEC   = Number(process.env.RENDER_SEGMENT_WARMUP_SEC   ?? 2);
```

Р”РѕР±Р°РІРёС‚СЊ РІ `config.ts`:
```typescript
renderSegmentDurationSec: Number(process.env.RENDER_SEGMENT_DURATION_SEC ?? 30),
renderSegmentWarmupSec:   Number(process.env.RENDER_SEGMENT_WARMUP_SEC   ?? 2),
```

#### 3.1.2. РЎС‚СЂСѓРєС‚СѓСЂР° СЃРµРіРјРµРЅС‚Р°

```typescript
interface RenderSegment {
  index: number;
  startFrame: number;       // РїРµСЂРІС‹Р№ РїРѕР»РµР·РЅС‹Р№ РєР°РґСЂ
  endFrame: number;         // РїРѕСЃР»РµРґРЅРёР№ РїРѕР»РµР·РЅС‹Р№ РєР°РґСЂ (РЅРµ РІРєР»СЋС‡РёС‚РµР»СЊРЅРѕ)
  warmupStartFrame: number; // РѕС‚РєСѓРґР° РЅР°С‡РёРЅР°С‚СЊ СЂРµРЅРґРµСЂ (РІРєР»СЋС‡Р°СЏ warmup)
  outputPath: string;       // /tmp/job_xyz/seg_000.mp4
}

function buildSegments(
  totalFrames: number,
  fps: number,
  segmentDurationSec: number,
  warmupSec: number,
  tmpDir: string,
): RenderSegment[]
```

#### 3.1.3. Р РµРЅРґРµСЂ РєР°Р¶РґРѕРіРѕ СЃРµРіРјРµРЅС‚Р°

РљР°Р¶РґС‹Р№ СЃРµРіРјРµРЅС‚ СЂРµРЅРґРµСЂРёС‚СЃСЏ РєР°Рє РѕС‚РґРµР»СЊРЅС‹Р№ РІС‹Р·РѕРІ `renderSegment(segment, frameDataList, ...)`:

```typescript
async function renderSegment(
  segment: RenderSegment,
  frameDataList: AudioData[],  // РІРµСЃСЊ СЃРїРёСЃРѕРє, РЅРѕ С‡РёС‚Р°РµРј С‚РѕР»СЊРєРѕ РЅСѓР¶РЅС‹Р№ РґРёР°РїР°Р·РѕРЅ
  settings: RenderSettings,
  signal?: AbortSignal,
): Promise<void>
```

Р’РЅСѓС‚СЂРё вЂ” С‚РѕС‚ Р¶Рµ ffmpeg spawn, РЅРѕ:
- Р±РµР· `-i audioFilePath` (Р°СѓРґРёРѕ РЅРµ РґРѕР±Р°РІР»СЏРµРј РІ СЃРµРіРјРµРЅС‚)
- Р±РµР· `-c:a` Рё `-b:a`
- РІС‹С…РѕРґ РІ `segment.outputPath`

Warmup-РєР°РґСЂС‹ СЂРµРЅРґРµСЂСЏС‚СЃСЏ, РЅРѕ РІ ffmpeg **РЅРµ РѕС‚РїСЂР°РІР»СЏСЋС‚СЃСЏ** (РїСЂРѕРїСѓСЃРєР°СЋС‚СЃСЏ РїРѕСЃР»Рµ СЂРµРЅРґРµСЂР°).

#### 3.1.4. РџРµСЂРµРґР°С‡Р° СЃРѕСЃС‚РѕСЏРЅРёСЏ СЌС„С„РµРєС‚РѕРІ РјРµР¶РґСѓ СЃРµРіРјРµРЅС‚Р°РјРё

**Р’Р°Р¶РЅРѕ:** РЅРµР»СЊР·СЏ Р·Р°С…РІР°С‚С‹РІР°С‚СЊ state РІРѕ РІСЂРµРјСЏ СЂРµРЅРґРµСЂР° Рё РїРµСЂРµРґР°РІР°С‚СЊ РµРіРѕ В«РЅР° Р»РµС‚СѓВ» СЃР»РµРґСѓСЋС‰РµРјСѓ СЃРµРіРјРµРЅС‚Сѓ вЂ” СЌС‚Рѕ РЅРµ РѕР±РµСЃРїРµС‡РёРІР°РµС‚ РєРѕСЂСЂРµРєС‚РЅРѕРіРѕ continuity. РЎР»РµРґСѓРµС‚ РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ С‚РѕС‚ Р¶Рµ РїРѕРґС…РѕРґ, С‡С‚Рѕ СѓР¶Рµ СЂРµР°Р»РёР·РѕРІР°РЅ РІ `worker.ts:209-340` РґР»СЏ chunk-РѕРІ: **РїСЂРµРґРІР°СЂРёС‚РµР»СЊРЅР°СЏ СЃРёРјСѓР»СЏС†РёСЏ РІСЃРµРіРѕ С‚СЂРµРєР° Р±РµР· canvas, РґРѕ РЅР°С‡Р°Р»Р° СЂРµРЅРґРµСЂР°**.

РђР»РіРѕСЂРёС‚Рј:

**РЁР°Рі 1 вЂ” pre-simulation pass (РґРѕ Р·Р°РїСѓСЃРєР° Р»СЋР±РѕРіРѕ ffmpeg)**

```typescript
// РђРЅР°Р»РѕРі chunkBoundaryStates / chunkWarmupStartStates РёР· worker.ts
const segmentBoundaryStates: Array<Record<string, EffectState>> = [];
const segmentWarmupStartStates: Array<Record<string, EffectState>> = [];

// РџСЂРѕРіРЅР°С‚СЊ РІСЃРµ totalFrames С‡РµСЂРµР· inst.tick() Р±РµР· canvas (С‚РѕР»СЊРєРѕ РјР°С‚РµРјР°С‚РёРєР°)
// Р—Р°С…РІР°С‚РёС‚СЊ СЃРѕСЃС‚РѕСЏРЅРёСЏ РЅР°:
//   - warmupStartFrame РєР°Р¶РґРѕРіРѕ СЃРµРіРјРµРЅС‚Р° в†’ segmentWarmupStartStates[k]
//   - РїРµСЂРІРѕРј СЂРµР°Р»СЊРЅРѕРј РєР°РґСЂРµ РєР°Р¶РґРѕРіРѕ СЃРµРіРјРµРЅС‚Р° в†’ segmentBoundaryStates[k]
```

Р­С‚Рѕ СЃС‚СЂРѕРіРѕ РїРѕРІС‚РѕСЂСЏРµС‚ РїР°С‚С‚РµСЂРЅ РёР· СЃСѓС‰РµСЃС‚РІСѓСЋС‰РµРіРѕ `worker.ts`. РџРµСЂРµРёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ С„СѓРЅРєС†РёСЋ `createEffectInstance` Рё `inst.tick(frameData, ...)`.

**РЁР°Рі 2 вЂ” СЂРµРЅРґРµСЂ СЃРµРіРјРµРЅС‚Р°**

Р”Р»СЏ РєР°Р¶РґРѕРіРѕ СЃРµРіРјРµРЅС‚Р°:
1. Р’РѕСЃСЃС‚Р°РЅРѕРІРёС‚СЊ `segmentWarmupStartStates[k]` в†’ Р·Р°РїСѓСЃС‚РёС‚СЊ warmup-РєР°РґСЂС‹ (РІ ffmpeg РЅРµ РїРёС€РµРј)
2. Р’РѕСЃСЃС‚Р°РЅРѕРІРёС‚СЊ `segmentBoundaryStates[k]` в†’ Р·Р°РїСѓСЃС‚РёС‚СЊ РїРѕР»РµР·РЅС‹Рµ РєР°РґСЂС‹ в†’ РїРёС€РµРј РІ ffmpeg

Р­С‚Рѕ РіР°СЂР°РЅС‚РёСЂСѓРµС‚, С‡С‚Рѕ С‡Р°СЃС‚РёС†С‹ РЅР° СЃС‚С‹РєРµ СЃРµРіРјРµРЅС‚Р° РЅР°С…РѕРґСЏС‚СЃСЏ РІ С‚РѕР№ Р¶Рµ РїРѕР·РёС†РёРё, С‡С‚Рѕ Рё РІ СЃРїР»РѕС€РЅРѕРј СЂРµРЅРґРµСЂРµ.

**РџСЂРёРјРµС‡Р°РЅРёРµ:** РµСЃР»Рё `hasStatefulEffects = false` вЂ” pre-simulation pass РїСЂРѕРїСѓСЃРєР°РµС‚СЃСЏ С†РµР»РёРєРѕРј, РґРѕСЃС‚Р°С‚РѕС‡РЅРѕ СЃС‚Р°РЅРґР°СЂС‚РЅРѕРіРѕ `WARMUP_FRAMES`.

#### 3.1.5. Р¤РёРЅР°Р»СЊРЅР°СЏ СЃРєР»РµР№РєР° С‡РµСЂРµР· ffmpeg concat

```typescript
async function concatSegmentsWithAudio(
  segments: RenderSegment[],
  audioPath: string,
  outputPath: string,
  settings: Pick<RenderSettings, 'videoBitrate'>,
): Promise<void> {
  // 1. Р—Р°РїРёСЃР°С‚СЊ concat.txt:
  //    file '/abs/path/to/seg_000.mp4'
  //    file '/abs/path/to/seg_001.mp4'
  //    ...
  // 2. Р—Р°РїСѓСЃС‚РёС‚СЊ ffmpeg:
  //    ffmpeg -f concat -safe 0 -i concat.txt
  //           -i audioPath
  //           -c:v copy        в†ђ Р±РµР· РїРµСЂРµРєРѕРґРёСЂРѕРІР°РЅРёСЏ!
  //           -c:a aac -b:a 192k
  //           -shortest
  //           outputPath
}
```

**Р’Р°Р¶РЅРѕ:** `-c:v copy` СЂР°Р±РѕС‚Р°РµС‚ С‚РѕР»СЊРєРѕ РµСЃР»Рё РІСЃРµ СЃРµРіРјРµРЅС‚С‹ РєРѕРґРёСЂСѓСЋС‚СЃСЏ СЃ РѕРґРёРЅР°РєРѕРІС‹РјРё РїР°СЂР°РјРµС‚СЂР°РјРё: `libx264`, РѕРґРёРЅР°РєРѕРІС‹Р№ `-preset`, РѕРґРёРЅР°РєРѕРІС‹Р№ `-pix_fmt yuv420p`, РѕРґРёРЅР°РєРѕРІС‹Р№ timebase.

#### 3.1.6. РћС‡РёСЃС‚РєР° РІСЂРµРјРµРЅРЅС‹С… С„Р°Р№Р»РѕРІ

```typescript
async function cleanupSegments(tmpDir: string): Promise<void>
```

Р’С‹Р·С‹РІР°РµС‚СЃСЏ:
- РїРѕСЃР»Рµ СѓСЃРїРµС€РЅРѕР№ СЃРєР»РµР№РєРё
- РІ `finally`/`catch` Р±Р»РѕРєРµ РїСЂРё РѕС€РёР±РєРµ РёР»Рё РѕС‚РјРµРЅРµ

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- Р РµРЅРґРµСЂ 720p 5 РјРёРЅ Р·Р°РІРµСЂС€Р°РµС‚СЃСЏ Р±РµР· OOM (РїСЂРё РЅР°Р»РёС‡РёРё backpressure РёР· СЌС‚Р°РїР° 2)
- РС‚РѕРіРѕРІРѕРµ РІРёРґРµРѕ РёРґРµРЅС‚РёС‡РЅРѕ РїРѕ РґР»РёРЅРµ Рё РєРѕРЅС‚РµРЅС‚Сѓ
- РЁРІС‹ РјРµР¶РґСѓ СЃРµРіРјРµРЅС‚Р°РјРё РІРёР·СѓР°Р»СЊРЅРѕ РЅРµР·Р°РјРµС‚РЅС‹ (stateful effects РїР»Р°РІРЅРѕ РїРµСЂРµС…РѕРґСЏС‚)
- Р’СЂРµРјРµРЅРЅС‹Рµ С„Р°Р№Р»С‹ СѓРґР°Р»СЏСЋС‚СЃСЏ РїСЂРё cancel Рё РїСЂРё РѕС€РёР±РєРµ
- `ffmpeg -f concat` РЅРµ РїРµСЂРµРєРѕРґРёСЂСѓРµС‚ РІРёРґРµРѕ (`-c:v copy`)

---

### Р—Р°РґР°С‡Р° 3.2. РђСѓРґРёРѕ Р°РЅР°Р»РёР·РёСЂРѕРІР°С‚СЊ РїРѕСЂС†РёСЏРјРё, Р° РЅРµ РІРµСЃСЊ СЃСЂР°Р·Сѓ


РЎРµР№С‡Р°СЃ:
```typescript
// worker.ts:83-93 вЂ” РІРµСЃСЊ PCM в†’ РІРµСЃСЊ AudioData[] СЃСЂР°Р·Сѓ
const { pcm, sampleRate } = await decodeAudioFile(audioFilePath);
const frameDataList = analyzeAudio(pcm, sampleRate, fps, ...);
```

РџСЂРѕР±Р»РµРјР°: РґР»СЏ 5-РјРёРЅСѓС‚РЅРѕРіРѕ С‚СЂРµРєР° (decode: mono 48 kHz, f32le вЂ” СЃРј. `analyzer.ts:43-48`):
- PCM: 5 Г— 60 Г— 48000 Г— 4 bytes = **~55 MB** вЂ” РѕСЃС‚Р°С‘С‚СЃСЏ РІ РїР°РјСЏС‚Рё, СЌС‚Рѕ РЅРµРёР·Р±РµР¶РЅРѕ Р±РµР· streaming decode
- AudioData[]: 9000 РєР°РґСЂРѕРІ Г— (Float32Array frequencies + Float32Array waveform) в†’ **СЃРѕС‚РЅРё MB** вЂ” СЌС‚Рѕ Рё РµСЃС‚СЊ РѕСЃРЅРѕРІРЅР°СЏ С†РµР»СЊ Р·Р°РґР°С‡Рё

Р РµС€РµРЅРёРµ: **Р»РµРЅРёРІС‹Р№ Р°РЅР°Р»РёР· РїРѕ СЃРµРіРјРµРЅС‚Р°Рј**.

```typescript
// РќРµ С…СЂР°РЅРёС‚СЊ РІРµСЃСЊ frameDataList РІ РїР°РјСЏС‚Рё
// Р”Р»СЏ РєР°Р¶РґРѕРіРѕ СЃРµРіРјРµРЅС‚Р° Р°РЅР°Р»РёР·РёСЂРѕРІР°С‚СЊ С‚РѕР»СЊРєРѕ РЅСѓР¶РЅС‹Р№ РґРёР°РїР°Р·РѕРЅ

interface AudioAnalyzer {
  getFrameData(frameIndex: number): AudioData;
  dispose(): void;
}

function createStreamingAudioAnalyzer(
  pcm: Float32Array,
  sampleRate: number,
  fps: number,
  sensitivity: number,
  smoothing: number,
): AudioAnalyzer
```

Р РµР°Р»РёР·Р°С†РёСЏ: С…СЂР°РЅРёС‚СЊ PCM (СЌС‚Рѕ РЅРµРёР·Р±РµР¶РЅРѕ), РІС‹С‡РёСЃР»СЏС‚СЊ AudioData РїРѕ Р·Р°РїСЂРѕСЃСѓ Рё РєСЌС€РёСЂРѕРІР°С‚СЊ С‚РѕР»СЊРєРѕ РѕРєРЅРѕ С‚РµРєСѓС‰РµРіРѕ СЃРµРіРјРµРЅС‚Р°. РџРѕСЃР»Рµ Р·Р°РІРµСЂС€РµРЅРёСЏ СЃРµРіРјРµРЅС‚Р° вЂ” РІС‹С‡РёС‰Р°С‚СЊ РєСЌС€.

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- РџРёРєРѕРІРѕРµ РїРѕС‚СЂРµР±Р»РµРЅРёРµ RAM РїРѕ AudioData = СЂР°Р·РјРµСЂ РѕРґРЅРѕРіРѕ СЃРµРіРјРµРЅС‚Р° Г— sizeof(AudioData)
- РџРѕРІРµРґРµРЅРёРµ СЂРµРЅРґРµСЂР° РЅРµ РјРµРЅСЏРµС‚СЃСЏ (С‚Рµ Р¶Рµ С‡Р°СЃС‚РѕС‚С‹, С‚РѕС‚ Р¶Рµ СЂРµР·СѓР»СЊС‚Р°С‚)
- РЎРѕРІРјРµСЃС‚РЅРѕ СЃ СЌС‚Р°РїР°РјРё 2 Рё 3.1: РїРёРєРѕРІРѕРµ RAM worker-РїСЂРѕС†РµСЃСЃР° < 600 MB РїСЂРё 720p, 5 РјРёРЅ (PCM ~55 MB + СЃРµРіРјРµРЅС‚РЅРѕРµ РѕРєРЅРѕ AudioData + reorderBuffer СЃ backpressure)

---

## Р­РўРђРџ 4: Preflight вЂ” Р¶С‘СЃС‚РєРѕРµ Р±Р»РѕРєРёСЂРѕРІР°РЅРёРµ РґРѕ РѕС‡РµСЂРµРґРё

**Р¦РµР»СЊ СЌС‚Р°РїР°:** С‚СЏР¶С‘Р»С‹Рµ jobs РЅРµ РїРѕРїР°РґР°СЋС‚ РІ РѕС‡РµСЂРµРґСЊ РІРѕРѕР±С‰Рµ.  

---

### Р—Р°РґР°С‡Р° 4.1. Р”РѕР±Р°РІРёС‚СЊ Р»РёРјРёС‚С‹ РїРѕ РґР»РёС‚РµР»СЊРЅРѕСЃС‚Рё РІ preflight



```typescript
maxDurationSec: number;       // РјР°РєСЃРёРјР°Р»СЊРЅРѕ РґРѕРїСѓСЃС‚РёРјР°СЏ РґР»РёРЅР°
warnDurationSec: number;      // РґР»РёРЅР°, РїСЂРё РєРѕС‚РѕСЂРѕР№ РІС‹РґР°С‘С‚СЃСЏ РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ
```


```typescript
baseline: {
  ...
  maxDurationSec: 300,    // 5 РјРёРЅСѓС‚ вЂ” hard block
  warnDurationSec: 120,   // 2 РјРёРЅСѓС‚С‹ вЂ” РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ
},
standard: {
  ...
  maxDurationSec: 600,    // 10 РјРёРЅСѓС‚
  warnDurationSec: 300,   // 5 РјРёРЅСѓС‚
},
high: {
  ...
  maxDurationSec: 1800,   // 30 РјРёРЅСѓС‚
  warnDurationSec: 600,   // 10 РјРёРЅСѓС‚
},
```

```typescript
| 'durationWarning'   // РґР»РёС‚РµР»СЊРЅРѕСЃС‚СЊ РІС‹С€Рµ warnDurationSec, РЅРѕ РЅРёР¶Рµ maxDurationSec
```


```typescript
if (input.durationSec > capabilities.maxDurationSec) {
  return { level: 'blocked', reason: 'durationTooLong', complexityScore };
}
// warning РїРѕ РґР»РёС‚РµР»СЊРЅРѕСЃС‚Рё РЅР°РєР°РїР»РёРІР°РµС‚СЃСЏ, РЅРѕ РЅРµ РїРµСЂРµРєСЂС‹РІР°РµС‚ СѓР¶Рµ РЅР°Р№РґРµРЅРЅС‹Р№ blocked
if (input.durationSec > capabilities.warnDurationSec) {
  durationWarning = { level: 'warning', reason: 'durationWarning', complexityScore };
}
// ...РІ РєРѕРЅС†Рµ, РІРјРµСЃС‚Рѕ return { level: 'ok' }:
if (durationWarning) return durationWarning;
return { level: 'ok', reason: null, complexityScore };
```

---

### Р—Р°РґР°С‡Р° 4.2. Р”РѕР±Р°РІРёС‚СЊ preflight-РїСЂРѕРІРµСЂРєСѓ СЂР°Р·СЂРµС€РµРЅРёСЏ


```typescript
maxWidth: number;
maxHeight: number;
```


```typescript
baseline: {
  maxWidth: 1280,
  maxHeight: 720,
},
standard: {
  maxWidth: 1920,
  maxHeight: 1080,
},
high: {
  maxWidth: 3840,
  maxHeight: 2160,
},
```


```typescript
if (input.width > capabilities.maxWidth || input.height > capabilities.maxHeight) {
  return { level: 'blocked', reason: 'resolutionTooHigh', complexityScore };
}
```


```typescript
  return {
    ...base,
    allow120Fps:        base.allow120Fps && config.maxRenderFps >= 120,
    maxRecommendedFps:  Math.min(base.maxRecommendedFps, config.maxRenderFps),
    allowUltraQuality:  base.allowUltraQuality && (process.env.ALLOW_ULTRA_QUALITY === 'true'),
    maxWidth:           Math.min(base.maxWidth,  config.maxRenderWidth),   // в†ђ РґРѕР±Р°РІРёС‚СЊ
    maxHeight:          Math.min(base.maxHeight, config.maxRenderHeight),  // в†ђ РґРѕР±Р°РІРёС‚СЊ
  };
}
```

Р­С‚Рѕ РіР°СЂР°РЅС‚РёСЂСѓРµС‚, С‡С‚Рѕ preflight Рё route-РІР°Р»РёРґР°С†РёСЏ РёР· config РІСЃРµРіРґР° СЃРѕРіР»Р°СЃРѕРІР°РЅС‹ РїСЂРё env override.

---

### Р—Р°РґР°С‡Р° 4.3. Р Р°СЃС€РёСЂРёС‚СЊ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёР№ preflight РІ routes.ts РїРѕРґ РЅРѕРІС‹Рµ РїСЂРѕРІРµСЂРєРё



Р§С‚Рѕ СЂР°СЃС€РёСЂРёС‚СЊ:
- РќРѕРІС‹Рµ РїСЂРёС‡РёРЅС‹ Р±Р»РѕРєРёСЂРѕРІРєРё (`ultraDisabled`, `durationTooLong`, `resolutionTooHigh`) Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё РѕР±СЂР°Р±Р°С‚С‹РІР°СЋС‚СЃСЏ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёРј `if (preflight.level === 'blocked')` вЂ” РѕС‚РґРµР»СЊРЅРѕРіРѕ РєРѕРґР° РґР»СЏ РЅРёС… РЅРµ С‚СЂРµР±СѓРµС‚СЃСЏ
- Р”РѕР±Р°РІРёС‚СЊ РЅРѕРІС‹Рµ i18n-РєР»СЋС‡Рё РґР»СЏ РєР»РёРµРЅС‚СЃРєРѕРіРѕ РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ

**Fail-closed РґР»СЏ durationSec:** РЎРµР№С‡Р°СЃ `routes.ts:461` РїРµСЂРµРґР°С‘С‚ `durationSec ?? 0` РІ preflight вЂ” РµСЃР»Рё `probeAudioDurationSeconds` РІРµСЂРЅСѓР» `null`, РїСЂРѕРІРµСЂРєР° РїРѕ `maxDurationSec` РјРѕР»С‡Р° РѕС‚РєР»СЋС‡Р°РµС‚СЃСЏ.

РР·РјРµРЅРёС‚СЊ РїРѕРІРµРґРµРЅРёРµ РЅР° fail-closed:

```typescript
const durationSec = await probeAudioDurationSeconds(config.ffmpegPath, audioFilePath);
if (durationSec === null) {
  return reply.status(422).send({
    error: 'Cannot determine audio duration',
    errorCode: 'RENDER_AUDIO_DURATION_UNKNOWN',
  });
}
// РґР°Р»СЊС€Рµ РїРµСЂРµРґР°РІР°С‚СЊ durationSec Р±РµР· ?? 0
```

**РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё:**
- 1080p РїСЂРѕРµРєС‚ РЅРµ СЃРѕР·РґР°С‘С‚ Р·Р°РїРёСЃСЊ РІ DB, СЃСЂР°Р·Сѓ РїРѕР»СѓС‡Р°РµС‚ 422 (СѓР¶Рµ СЂР°Р±РѕС‚Р°РµС‚ вЂ” РЅРµ СЂРµРіСЂРµСЃСЃРёСЂРѕРІР°С‚СЊ)
- РќРѕРІС‹Рµ РїСЂРёС‡РёРЅС‹ Р±Р»РѕРєРёСЂРѕРІРєРё РІРѕР·РІСЂР°С‰Р°СЋС‚ РїРѕРЅСЏС‚РЅРѕРµ СЃРѕРѕР±С‰РµРЅРёРµ РІ С‚РµР»Рµ РѕС‚РІРµС‚Р°
- 6-РјРёРЅСѓС‚РЅС‹Р№ С‚СЂРµРє РЅР° baseline tier РЅРµ РїРѕРїР°РґР°РµС‚ РІ РѕС‡РµСЂРµРґСЊ РїРѕСЃР»Рµ РґРѕР±Р°РІР»РµРЅРёСЏ `maxDurationSec`

---

## Р­РўРђРџ 5: UI Рё РїРѕР»СЊР·РѕРІР°С‚РµР»СЊСЃРєРёР№ РѕРїС‹С‚

**Р¦РµР»СЊ СЌС‚Р°РїР°:** РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ РїРѕРЅРёРјР°РµС‚ РѕРіСЂР°РЅРёС‡РµРЅРёСЏ РґРѕ РїРѕРїС‹С‚РєРё СЂРµРЅРґРµСЂР°.  
**Р¤Р°Р№Р»С‹:** `frontend/src/components/ExportPanel.tsx`, `frontend/src/i18n/index.tsx`

---

### Р—Р°РґР°С‡Р° 5.1. Р Р°СЃС€РёСЂРёС‚СЊ preflight РІ ExportPanel РїРѕРґ РЅРѕРІС‹Рµ РїСЂРёС‡РёРЅС‹ Р±Р»РѕРєРёСЂРѕРІРєРё

**Р¤Р°Р№Р»:** `frontend/src/components/ExportPanel.tsx`


Р§С‚Рѕ РґРѕР±Р°РІРёС‚СЊ:
- РЈР±РµРґРёС‚СЊСЃСЏ, С‡С‚Рѕ `serverPreflight.reason` `'ultraDisabled'`, `'durationTooLong'`, `'resolutionTooHigh'` РѕС‚РѕР±СЂР°Р¶Р°СЋС‚СЃСЏ РІ UI (Р±Р»РѕРєРёСЂСѓСЋС‚ РєРЅРѕРїРєСѓ Export Рё РїРѕРєР°Р·С‹РІР°СЋС‚ РїРѕРЅСЏС‚РЅРѕРµ СЃРѕРѕР±С‰РµРЅРёРµ)
- РќРµ С‚СЂРѕРіР°С‚СЊ Sidebar.tsx вЂ” preflight-Р»РѕРіРёРєР° СЌРєСЃРїРѕСЂС‚Р° С‚Р°Рј РѕС‚СЃСѓС‚СЃС‚РІСѓРµС‚

РџРѕРІРµРґРµРЅРёРµ:
- РЎС‚Р°С‚СѓСЃ `ok` в†’ РєРЅРѕРїРєР° Р°РєС‚РёРІРЅР°
- РЎС‚Р°С‚СѓСЃ `warning` в†’ РєРЅРѕРїРєР° Р°РєС‚РёРІРЅР°, РїРѕРєР°Р·С‹РІР°С‚СЊ РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ
- РЎС‚Р°С‚СѓСЃ `blocked` в†’ РєРЅРѕРїРєР° РЅРµР°РєС‚РёРІРЅР°, РїРѕРєР°Р·С‹РІР°С‚СЊ РїСЂРёС‡РёРЅСѓ РЅР° РїРѕРЅСЏС‚РЅРѕРј СЏР·С‹РєРµ (С‡РµСЂРµР· i18n)

---

### Р—Р°РґР°С‡Р° 5.2. Р”РѕР±Р°РІРёС‚СЊ i18n-РєР»СЋС‡Рё РґР»СЏ РЅРѕРІС‹С… РїСЂРёС‡РёРЅ Р±Р»РѕРєРёСЂРѕРІРєРё

**Р¤Р°Р№Р»:** `frontend/src/i18n/index.tsx`

- `ultraDisabled`
- `durationTooLong`
- `durationWarning`
- `resolutionTooHigh`

---

## 4. РЎРІРѕРґРЅР°СЏ С‚Р°Р±Р»РёС†Р° С„Р°Р№Р»РѕРІ Рё Р·Р°РґР°С‡

| Р¤Р°Р№Р» | Р—Р°С‚СЂРѕРЅСѓС‚ Р·Р°РґР°С‡Р°РјРё |
|---|---|
| `backend/src/config.ts` | 1.1, 1.5, 3.1 |
| `frontend/src/components/ExportPanel.tsx` | 5.1 (СЂР°СЃС€РёСЂРµРЅРёРµ) |
| `frontend/src/i18n/index.tsx` | 5.2 |

---

## 5. РџРѕСЂСЏРґРѕРє СЂРµР°Р»РёР·Р°С†РёРё Рё РїСЂРёРѕСЂРёС‚РµС‚С‹

```
РЎР•Р™Р§РђРЎ РџРђР”РђР•Рў в†’ Р­С‚Р°Рї 1 (1 РґРµРЅСЊ, РјРёРЅРёРјСѓРј РєРѕРґР°)
                  в””в”Ђ 1.1 + 1.3 + 1.4 + 1.5 РґР°СЋС‚ 80% СЃС‚Р°Р±РёР»СЊРЅРѕСЃС‚Рё

Р—РђРљР Р«РўР¬ РљРћР Р•РќР¬ в†’ Р­С‚Р°Рї 2 (1-2 РґРЅСЏ)
                  в””в”Ђ backpressure РЅР°РІСЃРµРіРґР° СѓР±РёСЂР°РµС‚ OOM РѕС‚ reorderBuffer

Р”РћР›Р“РћРЎР РћР§РќРћ    в†’ Р­С‚Р°Рї 3 (3-5 РґРЅРµР№)
                  в””в”Ђ СЃРµРіРјРµРЅС‚РЅС‹Р№ СЂРµРЅРґРµСЂ + Р»РµРЅРёРІС‹Р№ Р°СѓРґРёРѕР°РЅР°Р»РёР· = RAM-bounded РїСЂРё Р»СЋР±РѕР№ РґР»РёРЅРµ

PREVРЃРќР¦РРЇ      в†’ Р­С‚Р°Рї 4 + 5 (1-2 РґРЅСЏ)
                  в””в”Ђ С‚СЏР¶С‘Р»С‹Рµ jobs СЂРµР¶СѓС‚СЃСЏ РґРѕ РѕС‡РµСЂРµРґРё + UI informing
```

---

## 6. Р§С‚Рѕ РЅРµ РґРµР»Р°С‚СЊ

- **РќРµ СѓРІРµР»РёС‡РёРІР°С‚СЊ retry** РІ РЅР°РґРµР¶РґРµ, С‡С‚Рѕ OOM РїСЂРѕР№РґС‘С‚ вЂ” РЅРµ РїСЂРѕР№РґС‘С‚, СЌС‚Рѕ РґРµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅРЅР°СЏ РѕС€РёР±РєР°.
- **РќРµ РїРѕРІС‹С€Р°С‚СЊ РїР°СЂР°Р»Р»РµР»РёР·Рј** (Р±РѕР»СЊС€Рµ РІРѕСЂРєРµСЂРѕРІ) РІ РЅР°РґРµР¶РґРµ СѓСЃРєРѕСЂРёС‚СЊСЃСЏ вЂ” С‚РѕР»СЊРєРѕ С…СѓР¶Рµ RAM.
- **РќРµ РѕСЃС‚Р°РІР»СЏС‚СЊ 1080p/4K/ultra** РєР°Рє РѕР±С‹С‡РЅС‹Рµ РѕРїС†РёРё РЅР° СЌС‚РѕРј СЃРµСЂРІРµСЂРµ вЂ” РѕРЅРё РјР°С‚РµРјР°С‚РёС‡РµСЃРєРё РЅРµ РїРѕРјРµС‰Р°СЋС‚СЃСЏ.
- **РќРµ РґРµР»Р°С‚СЊ СЃРµРіРјРµРЅС‚С‹ РїРѕ 2 СЃРµРєСѓРЅРґС‹** вЂ” СЃР»РёС€РєРѕРј РјРЅРѕРіРѕ ffmpeg-РїСЂРѕС†РµСЃСЃРѕРІ, Р»СѓС‡С€Рµ 20-30 СЃРµРє.
- **РќРµ РєРѕРґРёСЂРѕРІР°С‚СЊ Р°СѓРґРёРѕ РІ РєР°Р¶РґС‹Р№ СЃРµРіРјРµРЅС‚** вЂ” С‚РѕР»СЊРєРѕ РІ С„РёРЅР°Р»СЊРЅС‹Р№ concat.
- **РќРµ РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ `ffmpeg -f concat` СЃ `-c:v libx264`** РїСЂРё СЃРєР»РµР№РєРµ вЂ” СЌС‚Рѕ РїРµСЂРµРєРѕРґРёСЂСѓРµС‚ РІРёРґРµРѕ Р·Р°РЅРѕРІРѕ. РќСѓР¶РµРЅ СЃС‚СЂРѕРіРѕ `-c:v copy`.

---

## 7. РџРµСЂРµРјРµРЅРЅС‹Рµ РѕРєСЂСѓР¶РµРЅРёСЏ РїРѕСЃР»Рµ РІСЃРµС… РёР·РјРµРЅРµРЅРёР№

```dotenv
# РЎРµСЂРІРµСЂРЅС‹Р№ СЂРµРЅРґРµСЂ вЂ” РєРѕРЅС„РёРіСѓСЂР°С†РёСЏ РґР»СЏ СЃР»Р°Р±РѕРіРѕ VPS (8 GB / 4 CPU)

# Р›РёРјРёС‚С‹ СЂР°Р·СЂРµС€РµРЅРёСЏ Рё FPS

# РџР°СЂР°Р»Р»РµР»РёР·Рј
RENDER_FRAME_WORKERS=1          # render threads РІРЅСѓС‚СЂРё РѕРґРЅРѕРіРѕ job

# Backpressure
MAX_INFLIGHT_FRAMES=60          # РїРѕС‚РѕР»РѕРє reorderBuffer (~210 MB РїСЂРё 720p)

# РЎРµРіРјРµРЅС‚РЅС‹Р№ СЂРµРЅРґРµСЂ
RENDER_SEGMENT_DURATION_SEC=30  # РґР»РёРЅР° РѕРґРЅРѕРіРѕ СЃРµРіРјРµРЅС‚Р°
RENDER_SEGMENT_WARMUP_SEC=2     # warmup РїРµСЂРµРґ РєР°Р¶РґС‹Рј СЃРµРіРјРµРЅС‚РѕРј

# РљР°С‡РµСЃС‚РІРѕ
ALLOW_ULTRA_QUALITY=false       # ultra С‚СЂРµР±СѓРµС‚ РѕС‚РґРµР»СЊРЅРѕРіРѕ render-node

# Preflight tier (Р°РІС‚РѕРґРµС‚РµРєС‚ РµСЃР»Рё РЅРµ Р·Р°РґР°РЅ)

# Retry
```

---

## 8. РљСЂРёС‚РµСЂРёРё РїСЂРёС‘РјРєРё РІСЃРµРіРѕ РўР—

- [ ] Р РµРЅРґРµСЂ 720p30, 4 РјРёРЅ, stateful effect РЅРµ РІС‹Р·С‹РІР°РµС‚ OOM
- [ ] РџРёРєРѕРІРѕРµ RAM worker-РїСЂРѕС†РµСЃСЃР° < 800 MB РїСЂРё Р»СЋР±РѕР№ РґР»РёРЅРµ С‚СЂРµРєР° РґРѕ 5 РјРёРЅ  
  *(AudioData[] РІСЃРµРіРѕ С‚СЂРµРєР° РїРѕРєР° РІ РїР°РјСЏС‚Рё вЂ” Р·Р°РґР°С‡Р° 3.2 РЅРµ СЂРµР°Р»РёР·РѕРІР°РЅР°)*
- [x] РџРѕРїС‹С‚РєР° Р·Р°РїСѓСЃС‚РёС‚СЊ 1080p в†’ HTTP 422 Р±РµР· СЃРѕР·РґР°РЅРёСЏ job
- [x] Р”РІР° РѕРґРЅРѕРІСЂРµРјРµРЅРЅС‹С… Р·Р°РїСЂРѕСЃР° в†’ РІС‚РѕСЂРѕР№ РІ РѕС‡РµСЂРµРґРё, РЅРµ РїР°СЂР°Р»Р»РµР»СЊРЅРѕ
- [x] OOM РЅРµ РїСЂРёРІРѕРґРёС‚ Рє retry
- [ ] Р¤РёРЅР°Р»СЊРЅРѕРµ РІРёРґРµРѕ: Р°СѓРґРёРѕ СЃРёРЅС…СЂРѕРЅРёР·РёСЂРѕРІР°РЅРѕ, РЅРµС‚ РІРёРґРёРјС‹С… С€РІРѕРІ РјРµР¶РґСѓ СЃРµРіРјРµРЅС‚Р°РјРё
- [x] Р’СЂРµРјРµРЅРЅС‹Рµ С„Р°Р№Р»С‹ СЃРµРіРјРµРЅС‚РѕРІ СѓРґР°Р»СЏСЋС‚СЃСЏ РїСЂРё cancel Рё РїСЂРё СѓСЃРїРµС…Рµ

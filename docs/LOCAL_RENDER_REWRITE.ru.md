# РџРµСЂРµРґРµР»РєР° Р»РѕРєР°Р»СЊРЅРѕРіРѕ СЂРµРЅРґРµСЂР° (offline export) вЂ” РїР»Р°РЅ

Last updated: 2026-05-05

## РљРѕРЅС‚РµРєСЃС‚

Р›РѕРєР°Р»СЊРЅС‹Р№ СЂРµРЅРґРµСЂ РІРёРґРµРѕ (РєРЅРѕРїРєР° **Local export** РІ `ExportPanel`) вЂ” СЌС‚Рѕ offline-pipeline РЅР° Р±Р°Р·Рµ **WebCodecs**: РґРµРєРѕРґРёСЂСѓРµРј Р°СѓРґРёРѕ, РїСЂРѕРіРѕРЅСЏРµРј С‡РµСЂРµР· Р°РЅР°Р»РёР·, РѕС‚СЂРёСЃРѕРІС‹РІР°РµРј РєР°РґСЂС‹ РЅР° `OffscreenCanvas`, РєРѕРґРёСЂСѓРµРј `VideoEncoder` + `AudioEncoder`, РјСѓРєСЃРёСЂСѓРµРј С‡РµСЂРµР· `mp4-muxer` / `webm-muxer`, РѕС‚РґР°С‘Рј РіРѕС‚РѕРІС‹Р№ `Blob`.

РЎРµР№С‡Р°СЃ СЌС‚РѕС‚ pipeline:

- **Р—Р°РІРёСЃР°РµС‚ СЃС‚СЂР°РЅРёС†Сѓ** вЂ” РіР»Р°РІРЅС‹Р№ РїРѕС‚РѕРє РЅРµСЃРєРѕР»СЊРєРѕ СЃРµРєСѓРЅРґ Р·Р°РЅСЏС‚ Р°РЅР°Р»РёР·РѕРј Р°СѓРґРёРѕ Рё РєРѕРїРёСЏРјРё Р±СѓС„РµСЂРѕРІ.
- **РџР°РґР°РµС‚ Р±СЂР°СѓР·РµСЂ** РЅР° РґР»РёРЅРЅС‹С… С‚СЂРµРєР°С… (>3вЂ“4 РјРёРЅ) Рё/РёР»Рё Р±РѕР»СЊС€РёС… СЂР°Р·СЂРµС€РµРЅРёСЏС…/РєР°С‡РµСЃС‚РІРµ вЂ” СѓРїРёСЂР°РµРјСЃСЏ РІ RAM.

Р¦РµР»СЊ: СЂРµРЅРґРµСЂРёС‚СЊ Р»РѕРєР°Р»СЊРЅРѕ **РјРёРЅРёРјСѓРј 5 РјРёРЅСѓС‚ РІРёРґРµРѕ РЅР° Р»СЋР±РѕРј Р°РґРµРєРІР°С‚РЅРѕРј Р¶РµР»РµР·Рµ**, РЅРµ Р±Р»РѕРєРёСЂСѓСЏ UI Рё РЅРµ РїР°РґР°СЏ.

> **Р§С‚Рѕ РќР• С‚СЂРѕРіР°РµРј:** С„СѓРЅРєС†РёСЏ **В«Р—Р°РїРёСЃСЊВ»** (`startRecording`/`stopRecording` РІ `useRenderAndRecording.ts`, `VideoRecorder.ts`, `MediaRecorder` С‡РµСЂРµР· `canvas.captureStream`) вЂ” СЌС‚Рѕ **РѕС‚РґРµР»СЊРЅР°СЏ С„РёС‡Р° РґР»СЏ Р·Р°РїРёСЃРё РјРёРєСЂРѕС„РѕРЅР° / СЃРёСЃС‚РµРјРЅРѕРіРѕ Р·РІСѓРєР° / live-РёСЃРїРѕР»РЅРµРЅРёСЏ**, РЅРµ СЃРІСЏР·Р°РЅРЅР°СЏ СЃ offline-СЌРєСЃРїРѕСЂС‚РѕРј. Р’ СЌС‚РѕРј РґРѕРєСѓРјРµРЅС‚Рµ РѕРЅР° РЅРµ Р·Р°С‚СЂР°РіРёРІР°РµС‚СЃСЏ.

---

## 1. РўРµРєСѓС‰Р°СЏ Р°СЂС…РёС‚РµРєС‚СѓСЂР° (С‡С‚Рѕ РµСЃС‚СЊ СЃРµР№С‡Р°СЃ)

```
[Main thread вЂ” OfflineRenderer.ts в†’ startOfflineRender]
  decodeAudioData (СЃРёРЅС…СЂРѕРЅРЅРѕ Р±Р»РѕРєРёСЂСѓРµС‚)
  в†“
  resampleTo48k С‡РµСЂРµР· OfflineAudioContext (Р±Р»РѕРєРёСЂСѓРµС‚)
  в†“
  mixToMono (РєРѕРїРёСЏ)
  в†“
  analyzeFrames вЂ” FFT_SIZE Г— totalFrames РІ main thread
                  (yield РєР°Р¶РґС‹Рµ 200 РєР°РґСЂРѕРІ вЂ” РЅРµРґРѕСЃС‚Р°С‚РѕС‡РЅРѕ)
  в†“
  pickMp4ExportCodecs (Р±С‹СЃС‚СЂРѕ)
  в†“
  spawn OfflineRenderWorker, postMessage('init', OffscreenCanvas)
  в†“
  await 'ready'
  в†“
  С†РёРєР» preroll вЂ” postMessage('preroll') Г— range.startFrame
  в†“
  postMessage('audioPCM', left, right)  в†ђ РІСЃС‘ Р°СѓРґРёРѕ С†РµР»РёРєРѕРј, transferable
  в†“
  С†РёРєР» frame вЂ” postMessage('frame', frameIndex, audioData) Г— range.totalFrames
                (yield РєР°Р¶РґС‹Рµ 120 вЂ” main thread, РЅРѕ РІРѕСЂРєРµСЂ РѕС‚СЃС‚Р°С‘С‚ в†’ РѕС‡РµСЂРµРґСЊ postMessage СЂР°СЃС‚С‘С‚)

[OfflineRenderWorker.ts]
  init в†’ СЃРѕР·РґР°С‘С‚ VideoEncoder, AudioEncoder, ArrayBufferTarget, Mp4Muxer/WebmMuxer
  в†“
  Р¶РґС‘С‚ 'frame' / 'audioPCM' / 'preroll' С‡РµСЂРµР· self.onmessage
  в†“
  РЅР° РєР°Р¶РґС‹Р№ 'frame': renderScene в†’ new VideoFrame в†’ videoEncoder.encode (Р±РµР· backpressure)
  в†“
  РЅР° 'audioPCM': encode СЃСЂР°Р·Сѓ РІСЃС‘ Р°СѓРґРёРѕ, audioReady = true
  в†“
  РєРѕРіРґР° framesEncoded === totalFrames: videoEncoder.flush, tryFinalize
  в†“
  muxer.finalize в†’ muxer.target.buffer (РІСЃСЏ РІРёРґРµРѕРґРѕСЂРѕР¶РєР° РІ RAM)
  в†“
  postMessage('complete', buffer transferable)

[Main thread СЃРЅРѕРІР°]
  new Blob([buffer]) в†’ URL.createObjectURL в†’ triggerDownload
```

### 1.1. Memory hotspots (РіСЂСѓР±С‹Рµ РѕС†РµРЅРєРё РЅР° 5 РјРёРЅ СЃС‚РµСЂРµРѕ 60 fps)

| РСЃС‚РѕС‡РЅРёРє | 1080p high | 4K ultra |
|---|---|---|
| `getAudioBufferSnapshot` РєРѕРїРёСЏ `AudioBuffer` (`AudioSourceManager.ts:53`) | ~115 РњР‘ | ~115 РњР‘ |
| `Float32Array(getChannelData(ch))` РІРЅСѓС‚СЂРё snapshot | +115 РњР‘ | +115 РњР‘ |
| `resampleTo48k` С‡РµСЂРµР· `OfflineAudioContext` | +115 РњР‘ | +115 РњР‘ |
| `mixToMono` (`OfflineRenderer.ts:80`) | +57 РњР‘ | +57 РњР‘ |
| `frameDataList: AudioData[]` (FFT/spectrum/waveform РґР»СЏ РІСЃРµС… РєР°РґСЂРѕРІ) | ~80вЂ“150 РњР‘ | ~150вЂ“250 РњР‘ |
| РћС‡РµСЂРµРґСЊ `postMessage('frame')` Г— 18 000 | СЃРѕС‚РЅРё РњР‘ | РґРѕ 1+ Р“Р‘ |
| `ArrayBufferTarget` muxer.target.buffer | ~300 РњР‘ | ~600вЂ“1500 РњР‘ |
| `fastStart: 'in-memory'` mp4-muxer (`OfflineRenderWorker.ts:485`) | +РёРЅРґРµРєСЃС‹ | +РёРЅРґРµРєСЃС‹ |
| `videoEncoder.encodeQueueSize` Р±РµР· РєРѕРЅС‚СЂРѕР»СЏ | РїРµСЂРµРјРµРЅРЅРѕ | РїРµСЂРµРјРµРЅРЅРѕ |
| **Peak RSS РІРєР»Р°РґРєРё (РіСЂСѓР±Рѕ)** | **~1 Р“Р‘** | **2вЂ“4+ Р“Р‘** |

Р›РёРјРёС‚ РІРєР»Р°РґРєРё РІ Chromium в‰€ 4 Р“Р‘ в†’ РЅР° 4K ultra РјС‹ СЃС‚Р°Р±РёР»СЊРЅРѕ СѓРїРёСЂР°РµРјСЃСЏ, РЅР° 1080p Р±Р»РёР·РєРё Рє Р»РёРјРёС‚Сѓ в†’ GC-stalls Рё РїР°РґРµРЅРёРµ.

### 1.2. CPU/UI-Р±Р»РѕРєРёСЂРѕРІРєРё РІ main thread

Р’ `OfflineRenderer.ts в†’ startOfflineRender()` РІСЃС‘ СЌС‚Рѕ РїСЂРѕРёСЃС…РѕРґРёС‚ **РґРѕ** С‚РѕРіРѕ, РєР°Рє РІРѕСЂРєРµСЂ С…РѕС‚СЊ СЂР°Р· РѕС‚СЂРёСЃСѓРµС‚ РєР°РґСЂ:

```typescript
// 1. decode в†’ 2. resample в†’ 3. analyzeFrames(...) вЂ” 18 000 РёС‚РµСЂР°С†РёР№ FFT
// Р·Р°С‚РµРј С†РёРєР» postMessage('frame') Г— 18 000 Р±РµР· backpressure
```

- `analyzeFrames` yield'РёС‚ СЂР°Р· РІ 200 РєР°РґСЂРѕРІ в†’ ~90 yields РЅР° 5 РјРёРЅ, РјРµР¶РґСѓ РЅРёРјРё С‚СЏР¶С‘Р»Р°СЏ FFT-СЂР°Р±РѕС‚Р° в†’ РјРёРєСЂРѕ-Р·Р°РІРёСЃР°РЅРёСЏ UI 50вЂ“200 РјСЃ.
- `OfflineAudioContext.startRendering()` вЂ” РґР»РёС‚РµР»СЊРЅР°СЏ Р±Р»РѕРєРёСЂСѓСЋС‰Р°СЏ РѕРїРµСЂР°С†РёСЏ (РЅР° 5 РјРёРЅ СЃС‚РµСЂРµРѕ вЂ” СЃРµРєСѓРЅРґС‹ CPU Р±РµР· yield).
- Р¦РёРєР» `worker.postMessage` РѕС‚СЂР°Р±Р°С‚С‹РІР°РµС‚ Р·Р° ~СЃРµРєСѓРЅРґСѓ; РІРѕСЂРєРµСЂ С„РёР·РёС‡РµСЃРєРё РЅРµ СѓСЃРїРµРІР°РµС‚ РѕР±СЂР°Р±Р°С‚С‹РІР°С‚СЊ в†’ СЃРѕРѕР±С‰РµРЅРёСЏ РєРѕРїСЏС‚СЃСЏ РІ V8 message-loop'Рµ (РґРµСЃСЏС‚РєРёвЂ“СЃРѕС‚РЅРё РњР‘ РЅР°РєР»Р°РґРЅС‹С…).
- `setLocalRenderState({ ... framesEncoded ... })` вЂ” React-render РЅР° РєР°Р¶РґС‹Р№ РєР°РґСЂ (18 000 СЂР°Р·).

### 1.3. UX-РїСЂРѕР±Р»РµРјС‹

- **РќРµР»СЊР·СЏ РѕС‚РјРµРЅРёС‚СЊ** Р»РѕРєР°Р»СЊРЅС‹Р№ СЂРµРЅРґРµСЂ. Р•СЃР»Рё РїРѕС€Р»Рѕ В«РЅРµ С‚СѓРґР°В» вЂ” Р·Р°РєСЂС‹С‚РёРµ РІРєР»Р°РґРєРё.
- РџСЂРѕРіСЂРµСЃСЃ В«N/TotalВ» Р±РµР· ETA, Р±РµР· РїРѕРґСЃРєР°Р·РєРё В«РјРѕР¶РЅРѕ Р»Рё СЂР°Р±РѕС‚Р°С‚СЊ СЃ РґСЂСѓРіРёРјРё РІРєР»Р°РґРєР°РјРёВ».
- РџСЂРё OOM-РїР°РґРµРЅРёРё РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ РЅРµ РїРѕРЅРёРјР°РµС‚, С‡С‚Рѕ РїСЂРѕРёР·РѕС€Р»Рѕ.

---

## 2. Р¦РµР»РµРІР°СЏ Р°СЂС…РёС‚РµРєС‚СѓСЂР°

РџРµСЂРµРЅРµСЃС‚Рё РІ Р±СЂР°СѓР·РµСЂ СЃРµСЂРІРµСЂРЅС‹Р№ pattern (`docs/RENDER_PIPELINE.md`), РїР»СЋСЃ РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ FSA API РґР»СЏ РїСЂСЏРјРѕР№ Р·Р°РїРёСЃРё РЅР° РґРёСЃРє.

```
[Main thread вЂ” OfflineRenderer.ts]
  resolveAudioFile / pick AudioBuffer
  в†“
  (РѕРїС†.) window.showSaveFilePicker() в†’ FileSystemWritableFileStream
  в†“
  spawn 1 OfflineRenderWorker:
    postMessage('init', {
      sourceArrayBuffer | audioBufferTransferables,
      settings, range, fileStream?,   в†ђ РІСЃС‘ transferable
    })
  в†“
  Р¶РґС‘С‚ 'progress' / 'finalizing' / 'complete' / 'cancelled' / 'error'
  в†“
  РїСЂРё 'cancel' РѕС‚ UI в†’ postMessage('cancel')

[OfflineRenderWorker вЂ” РµРґРёРЅСЃС‚РІРµРЅРЅС‹Р№ РІРѕСЂРєРµСЂ, РґРµР»Р°РµС‚ РІСЃС‘]
  decode (AudioContext) в†’ resample в†’ free decoded
  в†“
  warmup stateful effects (РµСЃР»Рё range.startFrame > 0)
  в†“
  StreamingAudioAnalyzer (stateful, frame-by-frame, NO РїСЂРµРґРІС‹С‡РёСЃР»РµРЅРёСЏ)
  в†“
  per-frame loop:
    1. analyze(frameIdx) вЂ” РѕРґРёРЅ РєР°РґСЂ FFT, РЅРµ С…СЂР°РЅРёС‚
    2. renderScene(audioData) РЅР° OffscreenCanvas
    3. videoEncoder.encode(VideoFrame) + frame.close()
    4. while (videoEncoder.encodeQueueSize > MAX) await microtask drain
    5. emit progress (throttled в‰¤10 Hz)
    6. РїРµСЂРёРѕРґРёС‡РµСЃРєРё: encode audio chunk РЅР° С‚РµРєСѓС‰РёР№ N-СЃРµРєСѓРЅРґРЅС‹Р№ РѕРєРЅРѕ
    7. checkCancelled()
  в†“
  finalize: videoEncoder.flush, audioEncoder.flush, muxer.finalize
  в†“
  muxer.target вЂ” СЌС‚Рѕ FileSystemWritableFileStreamTarget РёР»Рё buffered StreamTarget
  в†“
  close FileSystemWritableFileStream в†’ С„Р°Р№Р» РіРѕС‚РѕРІ РЅР° РґРёСЃРєРµ
```

Р“Р»Р°РІРЅР°СЏ РёРґРµСЏ: **РЅРёРєР°РєРёС… Р±РѕР»СЊС€РёС… Р±СѓС„РµСЂРѕРІ РІ RAM**, РІСЃС‘ С‚РµС‡С‘С‚.

---

## 3. РџР»Р°РЅ РёР·РјРµРЅРµРЅРёР№ РїРѕ С„Р°Р№Р»Р°Рј

Р Р°Р·Р±РёС‚ РЅР° P0 / P1 / P2.

### P0 вЂ” РѕР±СЏР·Р°С‚РµР»СЊРЅС‹Рµ РёР·РјРµРЅРµРЅРёСЏ, СЂРµС€Р°СЋС‰РёРµ РѕСЃРЅРѕРІРЅСѓСЋ РїСЂРѕР±Р»РµРјСѓ

#### 3.1. `frontend/src/offline/OfflineRenderWorker.ts` вЂ” РїРµСЂРµРїРёСЃР°С‚СЊ Р°СЂС…РёС‚РµРєС‚СѓСЂСѓ РІРѕСЂРєРµСЂР°

**Р¦РµР»СЊ:** РІРѕСЂРєРµСЂ РґРµР»Р°РµС‚ РІСЃС‘ СЃР°Рј (decode в†’ resample в†’ analyze в†’ render в†’ encode в†’ write). Main thread СЃС‚Р°РЅРѕРІРёС‚СЃСЏ С‚РѕРЅРєРёРј.

**РљРѕРЅРєСЂРµС‚РЅС‹Рµ РёР·РјРµРЅРµРЅРёСЏ:**

1. **Р—Р°РјРµРЅРёС‚СЊ `ArrayBufferTarget` РЅР° РіРёР±СЂРёРґРЅС‹Р№ target.**
   - Р•СЃР»Рё РІ `init` РїСЂРёС€С‘Р» `FileSystemWritableFileStream` в†’ РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ `FileSystemWritableFileStreamTarget` (`mp4-muxer` 5.2.2 / `webm-muxer` 5.1.4 РїРѕРґРґРµСЂР¶РёРІР°СЋС‚ вњ…).
   - РРЅР°С‡Рµ в†’ `StreamTarget({ chunked: true, chunkSize: 16 * 1024 * 1024, onData(data, position) })` СЃРѕ СЃР±РѕСЂРєРѕР№ `Uint8Array`-С‡Р°РЅРєРѕРІ РІ РјР°СЃСЃРёРІ, РІ РєРѕРЅС†Рµ СЃРєР»РµРёРІР°РµРј РІ `Blob`.
   - РџРѕРјРµРЅСЏС‚СЊ `fastStart: 'in-memory'` в†’ **`fastStart: 'fragmented'`** РґР»СЏ FSA-stream (fragmented MP4 РЅРµ РЅР°РєР°РїР»РёРІР°РµС‚ РёРЅРґРµРєСЃС‹ РІ RAM, РІР°Р»РёРґРµРЅ, РѕС‚РєСЂС‹РІР°РµС‚СЃСЏ РІРѕ РІСЃРµС… СЃРѕРІСЂРµРјРµРЅРЅС‹С… РїР»РµРµСЂР°С…). Р”Р»СЏ Blob-fallback РјРѕР¶РЅРѕ РѕСЃС‚Р°РІРёС‚СЊ `'in-memory'`, РµСЃР»Рё С„Р°Р№Р» РЅРµР±РѕР»СЊС€РѕР№; РґР»СЏ РґР»РёРЅРЅС‹С… С‚СЂРµРєРѕРІ Р»СѓС‡С€Рµ `'fragmented'`.

2. **Р’РЅСѓС‚СЂРµРЅРЅРёР№ backpressure encoder'РѕРІ** РїРµСЂРµРґ `videoEncoder.encode()`:
   ```typescript
   const MAX_VIDEO_QUEUE = 8;
   while (videoEncoder.encodeQueueSize > MAX_VIDEO_QUEUE) {
     await new Promise<void>(r => setTimeout(r, 0));
   }
   videoEncoder.encode(frame, { keyFrame });
   frame.close();
   ```
   РђРЅР°Р»РѕРіРёС‡РЅРѕ РґР»СЏ `audioEncoder` (РїРѕСЂРѕРі РјРѕР¶РЅРѕ РІС‹С€Рµ, ~32).

3. **РџРµСЂРµРІРµСЃС‚Рё pipeline РІ pull-СЂРµР¶РёРј РІРЅСѓС‚СЂРё РІРѕСЂРєРµСЂР°:**
   - Р’ `init` РїСЂРёС…РѕРґРёС‚ `audioSource: ArrayBuffer | AudioBufferTransferable` + `range`.
   - Р’РѕСЂРєРµСЂ СЃР°Рј РґРµР»Р°РµС‚ `decodeAudioData` в†’ `resampleTo48k` в†’ `mixToMono` в†’ РѕСЃРІРѕР±РѕР¶РґР°РµС‚ РѕСЂРёРіРёРЅР°Р»С‹.
   - Р’РѕСЂРєРµСЂ Р·Р°РїСѓСЃРєР°РµС‚ СЃРІРѕР№ СЃРѕР±СЃС‚РІРµРЅРЅС‹Р№ С†РёРєР»: `for (let i = range.startFrame; i < range.endFrame; i++) { analyze(i); render(); encode(); }`.
   - Main thread **Р±РѕР»СЊС€Рµ РЅРµ С€Р»С‘С‚ РєР°РґСЂС‹**, С‚РѕР»СЊРєРѕ РїРѕР»СѓС‡Р°РµС‚ `progress` / `complete` / `error` / `cancelled`.
   - Р­С‚Рѕ **СЃСЂР°Р·Сѓ СѓР±РёРІР°РµС‚** РїСЂРѕР±Р»РµРјСѓ В«postMessage РѕС‡РµСЂРµРґСЊВ» вЂ” РµС‘ РїСЂРѕСЃС‚Рѕ РЅРµС‚.

4. **`StreamingAudioAnalyzer` вЂ” РїРѕСЃС‚СЂРѕС‡РЅС‹Р№ Р°РЅР°Р»РёР·:**
   - РСЃРїРѕР»СЊР·СѓРµС‚ `createAnalyzerState()` + `analyzeFrameFromSamples()` РёР· `shared/audioAnalysis.ts` (СѓР¶Рµ СЃСѓС‰РµСЃС‚РІСѓРµС‚, РЅРёС‡РµРіРѕ РЅРѕРІРѕРіРѕ РґРµР»Р°С‚СЊ РЅРµ РЅСѓР¶РЅРѕ).
   - РќР° РєР°Р¶РґС‹Р№ `i` Р±РµСЂС‘С‚ РѕРєРЅРѕ РёР· `mono` Р±СѓС„РµСЂР°, РіРѕРЅРёС‚ С‡РµСЂРµР· `analyzeFrameFromSamples` в†’ РІРѕР·РІСЂР°С‰Р°РµС‚ РѕРґРёРЅ `AudioData`. РџРѕСЃР»Рµ РёСЃРїРѕР»СЊР·РѕРІР°РЅРёСЏ вЂ” **РЅРµ С…СЂР°РЅРёС‚**.
   - РќРёРєР°РєРѕРіРѕ `frameDataList: AudioData[]` Р±РѕР»СЊС€Рµ РЅРµС‚.

5. **РЎРµРіРјРµРЅС‚Р°С†РёСЏ preroll:** РґР»СЏ preroll-РєР°РґСЂРѕРІ (РµСЃР»Рё `range.startFrame > 0`) РґРµР»Р°С‚СЊ С‚РѕС‚ Р¶Рµ `analyze + renderScene`, РЅРѕ **Р±РµР·** `videoEncoder.encode`. Р“Р»Р°РІРЅРѕРµ вЂ” С‡Р°СЃС‚Р°СЏ РїСЂРѕРІРµСЂРєР° cancellation.

6. **Cancellation С‡РµСЂРµР· С„Р»Р°Рі:**
   - Main thread С€Р»С‘С‚ `{ type: 'cancel' }`.
   - Р’РѕСЂРєРµСЂ СЃС‚Р°РІРёС‚ `cancelled = true`, РІС‹С…РѕРґРёС‚ РёР· С†РёРєР»Р°, РЅРёС‡РµРіРѕ РЅРµ С„РёРЅР°Р»РёР·РёСЂСѓРµС‚, Р·Р°РєСЂС‹РІР°РµС‚ FSA-stream С‡РµСЂРµР· `.abort()` (РёР»Рё `.close()` + СѓРґР°Р»РµРЅРёРµ С„Р°Р№Р»Р°), РїРѕСЃС‚РёС‚ `{ type: 'cancelled' }`.
   - Р§РµРє РґРµР»Р°РµС‚СЃСЏ РєР°Р¶РґС‹Рµ ~30вЂ“60 РєР°РґСЂРѕРІ Рё РІ РЅР°С‡Р°Р»Рµ РєР°Р¶РґРѕР№ await-С‚РѕС‡РєРё.

7. **Throttle РїСЂРѕРіСЂРµСЃСЃР°:** РІРјРµСЃС‚Рѕ `postMessage('progress')` РЅР° РєР°Р¶РґС‹Р№ РєР°РґСЂ вЂ” СЂР°Р· РІ **100 РјСЃ** (`if (now - lastProgressMs >= 100) postMessage(...)`).

8. **Watermark canvas СЃРѕР·РґР°С‘С‚СЃСЏ РѕРґРёРЅ СЂР°Р·** РІ `init` (СЃРµР№С‡Р°СЃ СЃРѕР·РґР°С‘С‚СЃСЏ РєР°Р¶РґС‹Р№ РєР°РґСЂ РІ `renderScene` вЂ” РјРµР»РѕС‡СЊ, РЅРѕ 60 СЂР°Р· РІ СЃРµРєСѓРЅРґСѓ `new OffscreenCanvas` + 12 `new Path2D` Р»РёС€РЅРёРµ GC).

#### 3.2. `frontend/src/offline/OfflineRenderer.ts` вЂ” СѓРїСЂРѕСЃС‚РёС‚СЊ РґРѕ С‚РѕРЅРєРѕРіРѕ РєРѕРѕСЂРґРёРЅР°С‚РѕСЂР°

**Р¦РµР»СЊ:** 90% Р»РѕРіРёРєРё СѓРµС…Р°Р»Рѕ РІ РІРѕСЂРєРµСЂ. Р—РґРµСЃСЊ РѕСЃС‚Р°С‘С‚СЃСЏ:

1. РџРѕР»СѓС‡РёС‚СЊ `source: File | AudioBuffer` (РєР°Рє СЃРµР№С‡Р°СЃ).
   - Р•СЃР»Рё `AudioBuffer` в†’ РєРѕРЅРІРµСЂС‚РёСЂРѕРІР°С‚СЊ РІ transferable: РґР»СЏ РєР°Р¶РґРѕРіРѕ РєР°РЅР°Р»Р° `getChannelData(ch).buffer.slice()` (РѕРґРёРЅ СЂР°Р·).
   - Р•СЃР»Рё `File` в†’ `await source.arrayBuffer()` РєР°Рє transferable.
2. *(РЅРѕРІРѕРµ, РѕРїС†РёРѕРЅР°Р»СЊРЅРѕ)* Р—Р°РїСЂРѕСЃРёС‚СЊ `FileSystemFileHandle` С‡РµСЂРµР· `window.showSaveFilePicker(...)`. РџРѕР»СѓС‡РёС‚СЊ `FileSystemWritableFileStream`. РџРµСЂРµРґР°С‚СЊ РІ РІРѕСЂРєРµСЂ РєР°Рє transferable.
3. РџРѕРґРѕР±СЂР°С‚СЊ MP4 codec (РєР°Рє СЃРµР№С‡Р°СЃ, С‡РµСЂРµР· `pickMp4ExportCodecs`).
4. РЎРїР°РІРЅРёС‚СЊ РІРѕСЂРєРµСЂ, РїРѕСЃС‚РёС‚СЊ **РѕРґРёРЅ** `init` СЃРѕ РІСЃРµРј РЅСѓР¶РЅС‹Рј. Р–РґР°С‚СЊ `complete`/`cancelled`/`error`.
5. Р’РµСЂРЅСѓС‚СЊ `cancel()` РІС‹Р·С‹РІР°СЋС‰РµР№ СЃС‚РѕСЂРѕРЅРµ вЂ” РґР»СЏ UI.

**РЈРґР°Р»РёС‚СЊ РёР· main thread:** `analyzeFrames`, `resampleTo48k`, `mixToMono`, С†РёРєР» `postMessage('frame')`, С†РёРєР» `postMessage('preroll')`, `postMessage('audioPCM')`. Р­С‚Рё ~150 СЃС‚СЂРѕРє СѓРµР·Р¶Р°СЋС‚ РІ РІРѕСЂРєРµСЂ.

#### 3.3. `frontend/src/components/ExportPanel.tsx` + `RenderModePanel.tsx` вЂ” UI

1. **Р§РµРєР±РѕРєСЃ В«РЎРѕС…СЂР°РЅРёС‚СЊ РїСЂСЏРјРѕ РЅР° РґРёСЃРєВ»** (РёР»Рё РїСЂРѕСЃС‚Рѕ РІСЃРµРіРґР° РїС‹С‚Р°С‚СЊСЃСЏ FSA, РµСЃР»Рё РїРѕРґРґРµСЂР¶РёРІР°РµС‚СЃСЏ):
   - РџРѕРєР°Р·С‹РІР°РµС‚СЃСЏ С‚РѕР»СЊРєРѕ РµСЃР»Рё `'showSaveFilePicker' in window`.
   - РџСЂРё РєР»РёРєРµ Export вЂ” СЃРЅР°С‡Р°Р»Р° РґРёР°Р»РѕРі СЃРѕС…СЂР°РЅРµРЅРёСЏ С„Р°Р№Р»Р°, РїРѕС‚РѕРј СЂРµРЅРґРµСЂ.
   - Р•СЃР»Рё FSA РЅРµ РґРѕСЃС‚СѓРїРµРЅ (Firefox, Safari) вЂ” РѕР±С‹С‡РЅРѕРµ РїРѕРІРµРґРµРЅРёРµ (Blob в†’ `triggerDownload` РІ РєРѕРЅС†Рµ).
2. **РљРЅРѕРїРєР° В«РћС‚РјРµРЅРёС‚СЊВ»** РІРѕ РІСЂРµРјСЏ `localRenderState.phase === 'rendering' | 'finalizing'`. РЎРµР№С‡Р°СЃ РµС‘ РїСЂРѕСЃС‚Рѕ РЅРµС‚.
3. **РџСЂРѕРіСЂРµСЃСЃ СЃ ETA:** `framesEncoded / totalFrames` + РІСЂРµРјСЏ РЅР°С‡Р°Р»Р° в†’ `(remaining / fps_actual)` СЃРµРє. РЎРёР»СЊРЅРѕ СѓРїСЂРѕС‰Р°РµС‚ РѕР¶РёРґР°РЅРёРµ.
4. **РџРѕРґСЃРєР°Р·РєР°** РїСЂРё РІС‹Р±РѕСЂРµ 4K + ultra + РґР»РёРЅРЅС‹Р№ С‚СЂРµРє: В«Р­С‚Рѕ РїРѕС‚СЂРµР±СѓРµС‚ ~X Р“Р‘ СЃРІРѕР±РѕРґРЅРѕРіРѕ РјРµСЃС‚Р°. Р РµРєРѕРјРµРЅРґСѓРµРј РІРєР»СЋС‡РёС‚СЊ Р·Р°РїРёСЃСЊ РЅР° РґРёСЃРєВ».

#### 3.4. `frontend/src/hooks/useRenderAndRecording.ts`

1. Р’ `handleLocalExport` РґРѕР±Р°РІРёС‚СЊ С€Р°Рі `showSaveFilePicker()` (РµСЃР»Рё РґРѕСЃС‚СѓРїРµРЅ) Рё РїРµСЂРµРґР°РІР°С‚СЊ `FileSystemWritableFileStream` РІ `startOfflineRender`.
2. РџРµСЂРµРґР°С‚СЊ РЅР°СЂСѓР¶Сѓ `cancelLocalExport` (РІС‹Р·С‹РІР°РµС‚ `worker.postMessage({ type: 'cancel' })`, РїРѕС‚РѕРј С‡РµСЂРµР· С‚Р°Р№РјР°СѓС‚ `worker.terminate()`).
3. **РќРµ РїРµСЂРµРґР°РІР°С‚СЊ `getAudioBufferSnapshot()` С†РµР»РёРєРѕРј** вЂ” РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ СЃСЃС‹Р»РєСѓ РЅР° `AudioBuffer` РЅР°РїСЂСЏРјСѓСЋ, Рё РїСѓСЃС‚СЊ РІРѕСЂРєРµСЂ СЃР°Рј С‡РµСЂРµР· `audioBuffer.getChannelData(0).buffer.slice(...)` РїРѕР»СѓС‡Р°РµС‚ transferable. Р­С‚Рѕ СѓР±РёСЂР°РµС‚ РѕРґРёРЅ РёР· РґСѓР±Р»РµР№ РїР°РјСЏС‚Рё. РђР»СЊС‚РµСЂРЅР°С‚РёРІР°: Р·Р°РІРµСЃС‚Рё Сѓ `AudioSourceManager` РјРµС‚РѕРґ `acquireAudioBufferTransferable()`, РєРѕС‚РѕСЂС‹Р№ РѕС‚РґР°С‘С‚ РєР°РЅР°Р»С‹ РєР°Рє `Float32Array` Р±РµР· РїРѕР»РЅРѕР№ РєРѕРїРёРё (РµСЃР»Рё СЂРµРґР°РєС‚РѕСЂ РіР°СЂР°РЅС‚РёСЂСѓРµС‚, С‡С‚Рѕ РЅРµ Р±СѓРґРµС‚ РјРµРЅСЏС‚СЊ Р±СѓС„РµСЂ РІРѕ РІСЂРµРјСЏ СЂРµРЅРґРµСЂР°).

#### 3.5. `frontend/src/components/RenderStatusContext.tsx`

Р Р°СЃС€РёСЂРёС‚СЊ `LocalRenderState`:

```typescript
export type LocalRenderState =
  | { phase: 'idle' }
  | { phase: 'preparing' }                                             // РЅРѕРІРѕРµ
  | { phase: 'rendering'; framesEncoded: number; totalFrames: number; etaSec?: number }
  | { phase: 'finalizing' }                                            // РЅРѕРІРѕРµ (flush+muxer)
  | { phase: 'done' }
  | { phase: 'cancelled' }                                             // РЅРѕРІРѕРµ
  | { phase: 'error'; message: string };
```

Р РґРѕР±Р°РІРёС‚СЊ `cancelLocalRender: () => void` РІ РєРѕРЅС‚РµРєСЃС‚.

#### 3.6. i18n (`frontend/src/i18n/index.tsx`)

Р”РѕР±Р°РІРёС‚СЊ РєР»СЋС‡Рё EN + RU:

- `localExportSaveToDisk` вЂ” В«РЎРѕС…СЂР°РЅРёС‚СЊ РЅР° РґРёСЃРєВ» / В«Save to diskВ»
- `localExportCancel` вЂ” В«РћС‚РјРµРЅРёС‚СЊВ» / В«CancelВ»
- `localExportEta` вЂ” В«РћСЃС‚Р°Р»РѕСЃСЊ ~{eta}В» / В«~{eta} leftВ»
- `localExportFinalizing` вЂ” В«Р¤РёРЅР°Р»РёР·Р°С†РёСЏвЂ¦В» / В«FinalizingвЂ¦В»
- `localExportCancelled` вЂ” В«РћС‚РјРµРЅРµРЅРѕВ» / В«CancelledВ»
- `localExportLargeFileHint` вЂ” В«Р”Р»РёРЅРЅС‹Р№ 4K-СЂРµРЅРґРµСЂ РїРѕС‚СЂРµР±СѓРµС‚ РјРЅРѕРіРѕ RAM. Р РµРєРѕРјРµРЅРґСѓРµРј РІРєР»СЋС‡РёС‚СЊ Р·Р°РїРёСЃСЊ РЅР° РґРёСЃРє.В» / В«Long 4K renders need a lot of RAM. We recommend enabling save-to-disk.В»

---

### P1 вЂ” СѓР»СѓС‡С€РµРЅРёСЏ РґР»СЏ СЃРѕРІСЃРµРј РґР»РёРЅРЅС‹С… С‚СЂРµРєРѕРІ Рё РґР»СЏ UX

#### 3.7. РЎРµРіРјРµРЅС‚РёСЂРѕРІР°РЅРЅС‹Р№ output

Р”Р»СЏ С‚СЂРµРєРѕРІ >10 РјРёРЅ РїРѕРІС‚РѕСЂРёС‚СЊ СЃРµСЂРІРµСЂРЅС‹Р№ pattern:
- Р”РµР»РёС‚СЊ РЅР° 60-СЃРµРєСѓРЅРґРЅС‹Рµ СЃРµРіРјРµРЅС‚С‹.
- РљР°Р¶РґС‹Р№ вЂ” РѕС‚РґРµР»СЊРЅС‹Р№ С„СЂР°РіРјРµРЅС‚ РІ **fragmented MP4**.
- РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ РјРѕР¶РµС‚ РїСЂРµСЂРІР°С‚СЊ СЂРµРЅРґРµСЂ Рё РїРѕР»СѓС‡РёС‚СЊ СѓР¶Рµ РіРѕС‚РѕРІСѓСЋ С‡Р°СЃС‚СЊ (fragmented MP4 РІР°Р»РёРґРµРЅ РЅР° Р»СЋР±РѕР№ РіСЂР°РЅРёС†Рµ С„СЂР°РіРјРµРЅС‚Р°).

Р‘РµР· РїРѕР»РЅРѕС†РµРЅРЅРѕРіРѕ СЃРµРіРјРµРЅС‚РёСЂРѕРІР°РЅРЅРѕРіРѕ flow СЌС‚Рѕ РјРѕР¶РЅРѕ РїРѕР»СѓС‡РёС‚СЊ В«Р±РµСЃРїР»Р°С‚РЅРѕВ», РїСЂРѕСЃС‚Рѕ РІРєР»СЋС‡РёРІ `fastStart: 'fragmented'` (СЃРј. 3.1). Pause/resume вЂ” РѕС‚РґРµР»СЊРЅР°СЏ Р·Р°РґР°С‡Р°.

#### 3.8. Pre-decoded `ImageBitmap` РІ transferable

РЎРµР№С‡Р°СЃ РІРѕСЂРєРµСЂ СЃР°Рј fetch'РёС‚ data URL СЃР»РѕС‘РІ-РєР°СЂС‚РёРЅРѕРє (`syncImageBitmaps`). РќР° Р±РѕР»СЊС€РёС… РёР·РѕР±СЂР°Р¶РµРЅРёСЏС… СЌС‚Рѕ Р±Р»РѕРєРёСЂСѓРµС‚ РІРѕСЂРєРµСЂ РЅР° РґРµСЃСЏС‚РєРё РјСЃ. Р’С‹РЅРµСЃС‚Рё РІ main thread `createImageBitmap(blob)` Рё РїРµСЂРµРґР°С‚СЊ РіРѕС‚РѕРІС‹Р№ `ImageBitmap` РІ РІРѕСЂРєРµСЂ (transferable). РќРµ РєСЂРёС‚РёС‡РЅРѕ, РЅРѕ СѓСЃРєРѕСЂСЏРµС‚ СЃС‚Р°СЂС‚ СЂРµРЅРґРµСЂР°.

#### 3.9. Multi-thread render РґР»СЏ РјРѕС‰РЅС‹С… РјР°С€РёРЅ


**РќРµ РґРµР»Р°С‚СЊ СЃСЂР°Р·Сѓ** вЂ” СЌС‚Рѕ 200+ СЃС‚СЂРѕРє СЃР»РѕР¶РЅРѕРіРѕ РєРѕРґР° (pre-simulation, reorder buffer). РЎРЅР°С‡Р°Р»Р° P0, РёР·РјРµСЂРёС‚СЊ, РїРѕС‚РѕРј СЂРµС€Р°С‚СЊ.

---

### P2 вЂ” РѕРїС‚РёРјРёР·Р°С†РёСЏ-РїРѕР»РёСЂРѕРІРєР°

- РћСЃРІРѕР±РѕРґРёС‚СЊ watermark `OffscreenCanvas` (СЃРѕР·РґР°РІР°С‚СЊ 1 СЂР°Р·).
- Р’ `renderScene` `pulseCropCache` СѓР¶Рµ СЂР°Р±РѕС‚Р°РµС‚; `postFxCanvas` / `workingCanvas` РїРµСЂРµСЃРѕР·РґР°СЋС‚СЃСЏ С‚РѕР»СЊРєРѕ РїСЂРё РёР·РјРµРЅРµРЅРёРё resolution вЂ” РЅР° РѕРґРЅРѕРј РїСЂРѕРµРєС‚Рµ РЅРёРєРѕРіРґР°. РћРє.
- РџСЂРѕРіСЂРµРІ `videoEncoder.configure(...)` вЂ” СЂР°СЃСЃРјРѕС‚СЂРµС‚СЊ `hardwareAcceleration: 'prefer-hardware'` РґР»СЏ AVC fallback (СЃРµР№С‡Р°СЃ VP9 РІ `prefer-software`).
- Persisted resume С‡РµСЂРµР· **OPFS** (`navigator.storage.getDirectory()`): РїСЂРё РЅРµРѕР¶РёРґР°РЅРЅРѕРј РїР°РґРµРЅРёРё/РїРµСЂРµР·Р°РіСЂСѓР·РєРµ РІРєР»Р°РґРєРё СЃРѕС…СЂР°РЅСЏС‚СЊ РїСЂРѕРјРµР¶СѓС‚РѕС‡РЅС‹Рµ СЃРµРіРјРµРЅС‚С‹, РїСЂРѕРґРѕР»Р¶Р°С‚СЊ СЃ РїРѕСЃР»РµРґРЅРµРіРѕ. РЎР»РѕР¶РЅРѕ, РЅРѕ РґР»СЏ РѕС‡РµРЅСЊ РґР»РёРЅРЅС‹С… С‚СЂРµРєРѕРІ (>15 РјРёРЅ 4K) вЂ” РµРґРёРЅСЃС‚РІРµРЅРЅС‹Р№ РЅР°РґС‘Р¶РЅС‹Р№ СЃРїРѕСЃРѕР±.

---

## 4. Р­С„С„РµРєС‚ (РіСЂСѓР±Рѕ, РЅР° 5 РјРёРЅ 1080p60 high)

| РњРµС‚СЂРёРєР° | РЎРµР№С‡Р°СЃ | РџРѕСЃР»Рµ P0 |
|---|---|---|
| Peak RAM main thread | 300вЂ“600 РњР‘ | <50 РњР‘ |
| Peak RAM worker | 600вЂ“1500 РњР‘ | ~150вЂ“250 РњР‘ (rolling buffer 8 frames + Р°СѓРґРёРѕ + canvas) |
| Р Р°Р·РјРµСЂ РІС‹С…РѕРґРЅРѕРіРѕ С„Р°Р№Р»Р°, РєРѕС‚РѕСЂС‹Р№ РґРµСЂР¶РёС‚СЃСЏ РІ RAM | 100% | 0 (FSA) РёР»Рё ~16 РњР‘ chunk (StreamTarget) |
| UI Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ | РґР°, РЅР° 1вЂ“3 СЃРµРє Г— РЅРµСЃРєРѕР»СЊРєРѕ СЂР°Р· | РЅРµС‚ (РІСЃС‘ РІ РІРѕСЂРєРµСЂРµ) |
| Р’РѕР·РјРѕР¶РЅРѕСЃС‚СЊ РѕС‚РјРµРЅС‹ | РЅРµС‚ | РµСЃС‚СЊ |
| Р›РёРјРёС‚ РґР»РёС‚РµР»СЊРЅРѕСЃС‚Рё | ~3вЂ“4 РјРёРЅ 1080p60 РЅР° 8 Р“Р‘ РЅРѕСѓС‚Рµ | 30+ РјРёРЅ 4K@60 РїСЂРё FSA, РѕРіСЂР°РЅРёС‡РµРЅ С‚РѕР»СЊРєРѕ РјРµСЃС‚РѕРј РЅР° РґРёСЃРєРµ |

---

## 5. РџРѕСЂСЏРґРѕРє РёРјРїР»РµРјРµРЅС‚Р°С†РёРё

| PR | РЈСЂРѕРІРµРЅСЊ | РЎРѕРґРµСЂР¶Р°РЅРёРµ |
|---|---|---|
| **PR1** | P0 | РџРµСЂРµРґРµР»Р°С‚СЊ `OfflineRenderWorker.ts` + `OfflineRenderer.ts`: pull-pipeline РІ РІРѕСЂРєРµСЂРµ, decode/resample/analyze РІРЅСѓС‚СЂРё РІРѕСЂРєРµСЂР°, `StreamTarget` СЃР±РѕСЂРєР° С‡Р°РЅРєРѕРІ РІ Blob, `fastStart: 'fragmented'`, throttled progress, queue backpressure С‡РµСЂРµР· `videoEncoder.encodeQueueSize`. UI РїРѕРєР° Р±РµР· РёР·РјРµРЅРµРЅРёР№ (download Blob РєР°Рє СЂР°РЅСЊС€Рµ). Р­С‚Рѕ СѓР¶Рµ РґР°С‘С‚ ~90% СЌС„С„РµРєС‚Р°. |
| **PR2** | P0 | РћРїС†РёРѕРЅР°Р»СЊРЅС‹Р№ `showSaveFilePicker` в†’ `FileSystemWritableFileStreamTarget` РІ РІРѕСЂРєРµСЂРµ. Feature-detect РґР»СЏ Safari/Firefox. |
| **PR3** | P0 | Cancel-РєРЅРѕРїРєР° + СЂР°СЃС€РёСЂРµРЅРЅС‹Р№ `LocalRenderState` + ETA + РІРѕСЂРЅРёРЅРіРё РґР»СЏ С‚СЏР¶С‘Р»С‹С… РїСЂРµСЃРµС‚РѕРІ. i18n EN+RU. |
| **PR4** | P1 | Pre-decoded `ImageBitmap` РІ transferable; warmup РґР»СЏ stateful-СЌС„С„РµРєС‚РѕРІ РІ РЅР°С‡Р°Р»Рµ range (РµСЃР»Рё СЃС‚Р°СЂС‚СѓРµРј РЅРµ СЃ 0); СЃРµРіРјРµРЅС‚РёСЂРѕРІР°РЅРЅС‹Р№ output. |
| **PR5** | P2 | Multi-worker СЂРµРЅРґРµСЂ РґР»СЏ РјРѕС‰РЅС‹С… РјР°С€РёРЅ; OPFS-resume. |

---

## 6. Р§С‚Рѕ РѕР±СЏР·Р°С‚РµР»СЊРЅРѕ РїСЂРѕРІРµСЂРёС‚СЊ РїРµСЂРµРґ РјРµСЂРґР¶РµРј

- **РљСЂРѕСЃСЃ-Р±СЂР°СѓР·РµСЂ:**
  - Chrome/Edge desktop: FSA + WebCodecs вњ…
  - Firefox 138+: WebCodecs вњ…, FSA вќЊ в†’ fallback РЅР° Blob
  - Safari 17+: WebCodecs С‡Р°СЃС‚РёС‡РЅРѕ вњ… вЂ” РЅСѓР¶РЅРѕ С‚РµСЃС‚РёС‚СЊ codec config (РѕСЃРѕР±РµРЅРЅРѕ AAC + AVC). РЈ `OfflineRenderer.ts` СѓР¶Рµ РµСЃС‚СЊ feature-detect С‡РµСЂРµР· `pickMp4ExportCodecs` в†’ СЂР°СЃС€РёСЂРёС‚СЊ.
- **Р”РЅРµРІРЅРёРє РїР°РјСЏС‚Рё:** Р·Р°РїСѓСЃРєР°С‚СЊ РЅР° РґР»РёРЅРЅРѕРј С‚СЂРµРєРµ (5/10/15 РјРёРЅ) Рё СЃРЅРёРјР°С‚СЊ `performance.memory.usedJSHeapSize` РІ РІРѕСЂРєРµСЂРµ СЂР°Р· РІ СЃРµРєСѓРЅРґСѓ; СѓР±РµРґРёС‚СЊСЃСЏ, С‡С‚Рѕ РЅРµ СЂР°СЃС‚С‘С‚ Р»РёРЅРµР№РЅРѕ.
- **РЎРѕРІРјРµСЃС‚РёРјРѕСЃС‚СЊ fragmented MP4:** РїСЂРѕРІРµСЂРёС‚СЊ, С‡С‚Рѕ РІС‹С…РѕРґРЅРѕР№ mp4 РѕС‚РєСЂС‹РІР°РµС‚СЃСЏ РІ QuickTime / VLC / Premiere / DaVinci Resolve / РјРµРґРёР°-РїСЂРѕСЃРјРѕС‚СЂС‰РёРєРµ Windows. Fragmented MP4 вЂ” СЃС‚Р°РЅРґР°СЂС‚, РЅРѕ РґР»СЏ СЃРѕРІРјРµСЃС‚РёРјРѕСЃС‚Рё РІ Blob-fallback РјРѕР¶РЅРѕ РѕСЃС‚Р°РІРёС‚СЊ `fastStart: 'in-memory'`, Р° РІ FSA вЂ” `'fragmented'`.
- **Cancel mid-flight:** РїСЂРѕРІРµСЂРёС‚СЊ, С‡С‚Рѕ РїРѕСЃР»Рµ `cancel` РЅРµС‚ СѓС‚РµС‡РµРє: РІРѕСЂРєРµСЂ terminate'РёС‚СЃСЏ, FSA stream `.abort()` РёР»Рё СѓРґР°Р»РµРЅРёРµ С„Р°Р№Р»Р°, РјСѓРєСЃРµСЂ РЅРµ РїР°РґР°РµС‚ СЃ unhandled rejection.
- **`MAX_VIDEO_QUEUE`:** РїРѕРґРѕР±СЂР°С‚СЊ РѕРїС‹С‚РЅРѕ. `videoEncoder.encodeQueueSize` Р»СѓС‡С€Рµ РґРµСЂР¶Р°С‚СЊ в‰¤8. РЎРµСЂРІРµСЂРЅС‹Р№ default `MAX_INFLIGHT_FRAMES=60` вЂ” СЌС‚Рѕ РїСЂРѕ raw RGBA РІ reorder buffer, Сѓ РЅР°СЃ РґСЂСѓРіРѕР№ РєРѕРЅС‚РµРєСЃС‚ (VideoFrame'С‹ GPU-side, РґС‘С€РµРІРѕ).
- **Fragmented MP4 + AAC sample alignment:** РїСЂРѕРІРµСЂРёС‚СЊ, С‡С‚Рѕ AAC chunks (1024 samples) РєРѕСЂСЂРµРєС‚РЅРѕ Р»РѕР¶Р°С‚СЃСЏ РІ timestamp grid. `firstTimestampBehavior: 'offset'` СЃРµР№С‡Р°СЃ СѓР¶Рµ СЃС‚РѕРёС‚ вЂ” РѕСЃС‚Р°РІРёС‚СЊ.
- **Р”Р»РёС‚РµР»СЊРЅРѕСЃС‚СЊ РѕС‚ end-frame:** РІ РЅРѕРІРѕРј С†РёРєР»Рµ С„РёРЅР°Р»РёР·Р°С†РёСЏ вЂ” СЌС‚Рѕ РїСЂРѕСЃС‚Рѕ `await videoEncoder.flush()` РїРѕСЃР»Рµ РїРѕСЃР»РµРґРЅРµР№ РёС‚РµСЂР°С†РёРё, Р±РµР· `if (framesEncoded === totalFrames) flush()` Р»РѕРіРёРєРё.
- **Warmup РґР»СЏ stateful-СЌС„С„РµРєС‚РѕРІ** (smoke, fire, particles): РµСЃР»Рё `range.startFrame > 0`, РЅСѓР¶РЅРѕ РѕС‚СЂРёСЃРѕРІР°С‚СЊ N preroll-РєР°РґСЂРѕРІ РґРѕ start, С‡С‚РѕР±С‹ trail Рё particles Р±С‹Р»Рё РІ РїСЂР°РІРёР»СЊРЅРѕРј СЃРѕСЃС‚РѕСЏРЅРёРё. Р­С‚Рѕ СѓР¶Рµ С‡Р°СЃС‚РёС‡РЅРѕ РµСЃС‚СЊ РІ `OfflineRenderer.ts` С‡РµСЂРµР· `'preroll'`, РЅСѓР¶РЅРѕ РїРµСЂРµРЅРµСЃС‚Рё РІ РІРѕСЂРєРµСЂ.

---

## 7. Р§С‚Рѕ **РЅРµ** РґРµР»Р°РµС‚СЃСЏ РІ СЌС‚РѕР№ РїРµСЂРµРґРµР»РєРµ

- **Р¤СѓРЅРєС†РёСЏ В«Р—Р°РїРёСЃСЊВ»** (`VideoRecorder` + `MediaRecorder` + `canvas.captureStream` РІ `useRenderAndRecording.ts в†’ startRecording/stopRecording`) вЂ” РѕС‚РґРµР»СЊРЅР°СЏ С„РёС‡Р° РґР»СЏ Р·Р°РїРёСЃРё РјРёРєСЂРѕС„РѕРЅР° / СЃРёСЃС‚РµРјРЅРѕРіРѕ Р·РІСѓРєР° / live-РёСЃРїРѕР»РЅРµРЅРёСЏ. РРјРµРµС‚ РґСЂСѓРіСѓСЋ РјРѕРґРµР»СЊ (real-time, drop-РєР°РґСЂС‹ РґРѕРїСѓСЃС‚РёРјС‹, РЅРµС‚ offline-Р°РЅР°Р»РёР·Р° Р°СѓРґРёРѕ). РќРµ СЃРІСЏР·Р°РЅР° СЃ offline export'РѕРј Рё РІ РґР°РЅРЅРѕР№ РїРµСЂРµРґРµР»РєРµ РЅРµ Р·Р°С‚СЂР°РіРёРІР°РµС‚СЃСЏ.
- **РљРѕРґРµРєРё**: РѕСЃС‚Р°С‘РјСЃСЏ РЅР° С‚РµРєСѓС‰РёС… H.264 (AVC) + AAC РґР»СЏ MP4 Рё VP9 + Opus РґР»СЏ WebM-fallback. AV1 / HEVC вЂ” РїРѕС‚РµРЅС†РёР°Р»СЊРЅР°СЏ P2-Р·Р°РґР°С‡Р°, РЅРµ РІ СЃРєРѕСѓРїРµ.

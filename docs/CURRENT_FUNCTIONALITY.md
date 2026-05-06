# Visiomuson вЂ” РџРѕР»РЅС‹Р№ СЃРїРёСЃРѕРє С„СѓРЅРєС†РёРѕРЅР°Р»Р° (РґР»СЏ С‚РµСЃС‚РёСЂРѕРІР°РЅРёСЏ)

> Р”РѕРєСѓРјРµРЅС‚ РѕРїРёСЃС‹РІР°РµС‚ **С‚РµРєСѓС‰РµРµ СЃРѕСЃС‚РѕСЏРЅРёРµ** РїСЂРёР»РѕР¶РµРЅРёСЏ РЅР° РґР°С‚Сѓ 2026-05-03.
> РСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ РєР°Рє РѕСЃРЅРѕРІР° РґР»СЏ СЂРµРіСЂРµСЃСЃРёРѕРЅРЅРѕРіРѕ С‚РµСЃС‚РёСЂРѕРІР°РЅРёСЏ РїРµСЂРµРґ РІРЅРµСЃРµРЅРёРµРј РЅРѕРІС‹С… РёР·РјРµРЅРµРЅРёР№.

---

## 1. РћР±С‰РµРµ РѕРїРёСЃР°РЅРёРµ

Visiomuson вЂ” РІРµР±-РїСЂРёР»РѕР¶РµРЅРёРµ РґР»СЏ СЃРѕР·РґР°РЅРёСЏ Р°СѓРґРёРѕСЂРµР°РєС‚РёРІРЅРѕР№ РІРёР·СѓР°Р»РёР·Р°С†РёРё Рё СЌРєСЃРїРѕСЂС‚Р° РІРёРґРµРѕ.

**РЎС‚РµРє:**
- Frontend: React + TypeScript (Vite)
- Backend: Fastify + SQLite
- Shared: СЌС„С„РµРєС‚С‹ Рё СѓС‚РёР»РёС‚С‹, РёСЃРїРѕР»СЊР·СѓСЋС‚СЃСЏ РЅР° РєР»РёРµРЅС‚Рµ Рё СЃРµСЂРІРµСЂРµ

**РљРѕРЅС‚РµРєСЃС‚С‹ СЂРµРЅРґРµСЂРёРЅРіР° (РІРёР·СѓР°Р» РґРѕР»Р¶РµРЅ СЃРѕРІРїР°РґР°С‚СЊ РјРµР¶РґСѓ СЂРµР¶РёРјР°РјРё):**
| РљРѕРЅС‚РµРєСЃС‚ | Р¤Р°Р№Р» |
|---|---|
| Live preview (RAF, main thread) | `frontend/src/visualizer/VisualizerEngine.ts` |
| Local recording (Web Worker) | `frontend/src/visualizer/VisualizerWorker.ts` |
| Local WebCodecs export | `frontend/src/offline/OfflineRenderWorker.ts` |

---

## 2. UI вЂ” РљРѕРјРїРѕРЅРµРЅС‚С‹ Рё РєРѕРЅС‚СЂРѕР»С‹

### 2.1 TopBar
- РќР°Р·РІР°РЅРёРµ РїСЂРѕРµРєС‚Р° (СЂРµРґР°РєС‚РёСЂСѓРµРјРѕРµ)
- РљРЅРѕРїРєРё: New, Save, Load
- РЎРїРёСЃРѕРє РїСЂРѕРµРєС‚РѕРІ (dropdown СЃ СѓРґР°Р»РµРЅРёРµРј)
- РРЅРґРёРєР°С‚РѕСЂ Р°РєС‚РёРІРЅРѕРіРѕ СЂРµРЅРґРµСЂР° РІ С€Р°РїРєРµ (server/local)
- Popover РїРѕ РєР»РёРєСѓ РЅР° РёРЅРґРёРєР°С‚РѕСЂ: РїСЂРѕРіСЂРµСЃСЃ, РѕС‡РµСЂРµРґСЊ, cancel server job, РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ РґР»СЏ local render
- РљРЅРѕРїРєРё auth: Login / Register / Logout
- Р’С‹Р±РѕСЂ С‚РµРјС‹: `standard`, `light`, `blue`, `ultra-black`
- Р’С‹Р±РѕСЂ СЏР·С‹РєР°: `EN` / `RU`
- Р‘Р°РЅРЅРµСЂ demo-СЂРµР¶РёРјР° + РєРЅРѕРїРєР° "Save as my copy" РґР»СЏ РЅРµ-admin РЅР° `/demo-projects/:id`
- РљРЅРѕРїРєР° `D+ / D-` РґР»СЏ admin РІ TopBar: РїСѓР±Р»РёРєР°С†РёСЏ/СЃРЅСЏС‚РёРµ РїСЂРѕРµРєС‚Р° РІ РєР°С‚Р°Р»РѕРіРµ `/demo-projects`
- Р’РёРґРёРјС‹Р№ storage-warning Р±Р°РЅРЅРµСЂ РґР»СЏ Р°РІС‚РѕСЂРёР·РѕРІР°РЅРЅРѕРіРѕ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ РїСЂРё РїСЂРёР±Р»РёР¶РµРЅРёРё/РїСЂРµРІС‹С€РµРЅРёРё Р»РёРјРёС‚Р° С…СЂР°РЅРёР»РёС‰Р°

### 2.2 Sidebar
**РСЃС‚РѕС‡РЅРёРє Р°СѓРґРёРѕ:**
- Р—Р°РіСЂСѓР·РєР° С„Р°Р№Р»Р° (drag & drop Рё РєРЅРѕРїРєР°)
- РњРёРєСЂРѕС„РѕРЅ (toggle)
- РЎРёСЃС‚РµРјРЅС‹Р№ Р·РІСѓРє вЂ” Display Audio (toggle, С‚РѕР»СЊРєРѕ Chrome/Edge)

**Р’РѕСЃРїСЂРѕРёР·РІРµРґРµРЅРёРµ:**
- Play / Pause
- Timeline seek bar
- РўРµРєСѓС‰РµРµ РІСЂРµРјСЏ / РѕР±С‰Р°СЏ РґР»РёС‚РµР»СЊРЅРѕСЃС‚СЊ

**РњР°СЃС‚РµСЂ-Р°СѓРґРёРѕ:**
- Sensitivity: 0вЂ“3 (РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ 1)
- Smoothing: 0вЂ“1 (РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ 0.8)
- Master Volume: 0вЂ“1.5

**Р’РёР·СѓР°Р»СЊРЅС‹Рµ РЅР°СЃС‚СЂРѕР№РєРё:**
- Background color picker
- Aspect ratio: `16:9`, `4:3`, `1:1`, `21:9`, `9:16`
- Р“Р»РѕР±Р°Р»СЊРЅС‹Р№ transform canvas

**РЎР»РѕРё:**
- РџР°РЅРµР»СЊ СЃР»РѕС‘РІ СЃ drag-and-drop СЃРѕСЂС‚РёСЂРѕРІРєРѕР№
- Р”РѕР±Р°РІР»РµРЅРёРµ СЃР»РѕС‘РІ: Effect / Image / Text / Shape / Spectrum; С€Р°Р±Р»РѕРЅС‹ РєРѕРјРїРѕР·РёС†РёР№ СЃР»РѕС‘РІ (РµСЃР»Рё РЅР°СЃС‚СЂРѕРµРЅС‹)
- Р РµРґР°РєС‚РёСЂРѕРІР°РЅРёРµ РєР°Р¶РґРѕРіРѕ СЃР»РѕСЏ

**Р—Р°РїРёСЃСЊ:**
- РљРЅРѕРїРєР° Start/Stop recording
- РЎС‡С‘С‚С‡РёРє РґР»РёС‚РµР»СЊРЅРѕСЃС‚Рё (MM:SS)

### 2.3 PlayerBar
- Play / Pause
- РќР°Р·РІР°РЅРёРµ С‚СЂРµРєР°
- Timeline seek
- Loop toggle
- Volume (0вЂ“1.5)
- Preview resolution selector
- Fullscreen
- РљРЅРѕРїРєР° `?` (HotkeysModal)

### 2.4 CanvasArea
- Canvas visualizer
- Drag-over overlay ("Drop audio file here")
- LayerOverlay РґР»СЏ РёРЅС‚РµСЂР°РєС‚РёРІРЅРѕРіРѕ transform/crop Р°РєС‚РёРІРЅРѕРіРѕ СЃР»РѕСЏ

### 2.5 HotkeysModal
- РўР°Р±Р»РёС†Р° РіРѕСЂСЏС‡РёС… РєР»Р°РІРёС€ (EN + RU)
- Р—Р°РєСЂС‹С‚РёРµ: РєРЅРѕРїРєР° РёР»Рё `Escape`

### 2.6 AuthModal
- Р’РєР»Р°РґРєРё Login / Register
- Р’Р°Р»РёРґР°С†РёСЏ email Рё РїР°СЂРѕР»СЏ (min 8 СЃРёРјРІРѕР»РѕРІ)

### 2.7 ExportPanel
- РџРµСЂРµРєР»СЋС‡Р°С‚РµР»СЊ СЂРµР¶РёРјР°: "On This Device" / "Via Server"
- РќР°СЃС‚СЂРѕР№РєРё СЂР°Р·СЂРµС€РµРЅРёСЏ, FPS, РєР°С‡РµСЃС‚РІР°
- Р§РµРєР±РѕРєСЃ "Remove watermark"
- РџРѕРґСЃРєР°Р·РєР° Рѕ Р±Р»РѕРєРёСЂРѕРІРєРµ Р·Р°РїСѓСЃРєР° РЅРѕРІРѕРіРѕ СЌРєСЃРїРѕСЂС‚Р°
- Preflight РІ UI РЅРѕСЃРёС‚ РїСЂРµРґСѓРїСЂРµРґРёС‚РµР»СЊРЅС‹Р№ С…Р°СЂР°РєС‚РµСЂ Рё РЅРµ Р±Р»РѕРєРёСЂСѓРµС‚ РєРЅРѕРїРєСѓ СЃС‚Р°СЂС‚Р° СЃР°Рј РїРѕ СЃРµР±Рµ

### 2.8 EffectPickerModal
- РљР°СЂС‚РѕС‡РєРё СЌС„С„РµРєС‚РѕРІ РёР· `getEffectNamesForRole(role)`: **16** РёРјС‘РЅ РІ `GET /api/config` в†’ `effects`; РІ UI РґР»СЏ РѕР±С‹С‡РЅРѕРіРѕ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ **13** РєР°СЂС‚РѕС‡РµРє (Р±РµР· `adminOnly`), РґР»СЏ admin вЂ” РІСЃРµ 16; Р°РЅРёРјРёСЂРѕРІР°РЅРЅРѕРµ РїСЂРµРІСЊСЋ
- Selector palette РїСЂРё СЃРѕР·РґР°РЅРёРё
- РћРїРёСЃР°РЅРёРµ РєР°Р¶РґРѕРіРѕ СЌС„С„РµРєС‚Р°

### 2.9 LayerOverlay
- Bounding box Р°РєС‚РёРІРЅРѕРіРѕ СЃР»РѕСЏ
- Handles РґР»СЏ crop (left, right, top, bottom)
- Drag-to-move
- Р’РёР·СѓР°Р»СЊРЅС‹Р№ С„РёРґР±СЌРє РІ СЂРµР°Р»СЊРЅРѕРј РІСЂРµРјРµРЅРё

### 2.10 App `/app` tabs
- `РњРѕРё РїСЂРѕРµРєС‚С‹` (`projects`)
- `My audio` / `РњРѕРё Р°СѓРґРёРѕ` (`my-audio`, РєР»СЋС‡ `tabMyAudio`)
- `Р РµРЅРґРµСЂС‹` (`renders`)
- `РџСЂРѕС„РёР»СЊ` (`profile`)

РђРґРјРёРЅ-РїР°РЅРµР»СЊ: РѕС‚РґРµР»СЊРЅС‹Р№ РјР°СЂС€СЂСѓС‚ **`/admin`** (С‚РѕР»СЊРєРѕ `role = admin`), РЅРµ РІРєР»Р°РґРєР° РІРЅСѓС‚СЂРё `/app`.

### 2.11 Renders page (`/app?tab=renders`)
- РЎРїРёСЃРѕРє Р°РєС‚РёРІРЅС‹С… (`queued`/`processing`) Рё РіРѕС‚РѕРІС‹С… (`done + hasOutput`) СЂРµРЅРґРµСЂРѕРІ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
- РљРѕРјРїР°РєС‚РЅС‹Рµ РєР°СЂС‚РѕС‡РєРё: РјРёРЅРёР°С‚СЋСЂР° СЃР»РµРІР°, РјРµС‚Р°РґР°РЅРЅС‹Рµ Рё РґРµР№СЃС‚РІРёСЏ СЃРїСЂР°РІР°
- РџР»РµР№СЃС…РѕР»РґРµСЂ СЃ РёРєРѕРЅРєРѕР№ РґР»СЏ СЂРµРЅРґРµСЂРѕРІ Р±РµР· РјРёРЅРёР°С‚СЋСЂС‹
- Р”Р»СЏ Р°РєС‚РёРІРЅС‹С…: СЃС‚Р°С‚СѓСЃ + progress bar
- Р”Р»СЏ РіРѕС‚РѕРІС‹С…: Download + Delete file (С‡РµСЂРµР· confirm modal)
- РџРѕРєР°Р· РѕСЃС‚Р°РІС€РµРіРѕСЃСЏ СЃСЂРѕРєР° С…СЂР°РЅРµРЅРёСЏ С„Р°Р№Р»Р°
- РРЅС„Рѕ-Р±Р»РѕРє РЅР°Рґ СЃРїРёСЃРєРѕРј: СЃСЂРѕРє С…СЂР°РЅРµРЅРёСЏ, Р°РІС‚РѕРѕР±РЅРѕРІР»РµРЅРёРµ, РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ РїСЂРѕ СѓРґР°Р»РµРЅРёРµ
- РђРІС‚РѕРѕР±РЅРѕРІР»РµРЅРёРµ СЃРїРёСЃРєР° (polling)

### 2.12 Profile page (`/app?tab=profile`) вЂ” Storage block
- РћС‚РѕР±СЂР°Р¶РµРЅРёРµ usage РІ РїСЂРѕС†РµРЅС‚Р°С… + progress bar
- РћС‚РѕР±СЂР°Р¶РµРЅРёРµ СЃСѓРјРјР°СЂРЅРѕРіРѕ РѕР±СЉС‘РјР°: `used / max`
- Р”РµС‚Р°Р»РёР·Р°С†РёСЏ РїРѕ РєР°С‚РµРіРѕСЂРёСЏРј:
  - Project media (audio, images, project thumbnails)
  - Rendered files (output MP4 + render thumbnails)
  - Reserved for queued renders (Р·Р°СЂРµР·РµСЂРІРёСЂРѕРІР°РЅРЅС‹Р№ РѕР±СЉС‘Рј)
- РџСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ near-limit Рё РѕС‚РґРµР»СЊРЅРѕРµ СЃРѕРѕР±С‰РµРЅРёРµ РїСЂРё exceeded

---

## 3. РЎР»РѕРё вЂ” С‚РёРїС‹ Рё РїРѕР»СЏ

### 3.1 РћР±С‰РёРµ РїРѕР»СЏ (РІСЃРµ СЃР»РѕРё)
| РџРѕР»Рµ | РўРёРї | Р”РёР°РїР°Р·РѕРЅ |
|---|---|---|
| `id` | string | вЂ” |
| `layerType` | enum | `effect`, `image`, `text`, `shape` |
| `visible` | boolean | вЂ” |
| `opacity` | number | 0вЂ“1 |
| `blendMode` | enum | `source-over`, `screen`, `lighter`, `multiply` |
| `transform` | EffectTransform | СЃРј. 3.6 |
| `cropLeft` | number | 0вЂ“1 |
| `cropRight` | number | 0вЂ“1 |
| `cropTop` | number | 0вЂ“1 |
| `cropBottom` | number | 0вЂ“1 |
| `layerSensitivity` | number? | 0.2вЂ“3 (РµСЃР»Рё РЅРµ Р·Р°РґР°РЅ вЂ” РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ РіР»РѕР±Р°Р»СЊРЅС‹Р№) |
| `layerSmoothing` | number? | 0вЂ“0.99 (РµСЃР»Рё РЅРµ Р·Р°РґР°РЅ вЂ” РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ РіР»РѕР±Р°Р»СЊРЅС‹Р№) |
| `startTime` | number? | СЃРµРєСѓРЅРґС‹ РѕС‚ РЅР°С‡Р°Р»Р° Р°СѓРґРёРѕ (null = Р±РµР· РѕРіСЂР°РЅРёС‡РµРЅРёСЏ) |
| `endTime` | number? | СЃРµРєСѓРЅРґС‹ (null = Р±РµР· РѕРіСЂР°РЅРёС‡РµРЅРёСЏ) |

### 3.2 Effect layer (`layerType: 'effect'`)
| РџРѕР»Рµ | РўРёРї |
|---|---|
| `effect` | EffectName (Р±РµСЂС‘С‚СЃСЏ РёР· `shared/effects/registry.ts`) |
| `palette` | string |
| `customPalette` | string[] (hex) |
| `effectParams` | Record<string, unknown> (РїР°СЂР°РјРµС‚СЂС‹ РєРѕРЅРєСЂРµС‚РЅРѕРіРѕ СЌС„С„РµРєС‚Р°) |

### 3.3 Image layer (`layerType: 'image'`)
| РџРѕР»Рµ | РўРёРї | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `imageDataUrl` | string | data URL (base64) РёР»Рё `/api/projects/:id/images/:file` |
| `imageName` | string | РёРјСЏ С„Р°Р№Р»Р° |
| `fit` | enum | `contain`, `cover`, `fill`, `none` |
| `pulse` | boolean | РїСѓР»СЊСЃР°С†РёСЏ СЃ СЌРЅРµСЂРіРёРµР№ |
| `pulseIntensity` | number | 0вЂ“1 |

РћРіСЂР°РЅРёС‡РµРЅРёСЏ РёР·РѕР±СЂР°Р¶РµРЅРёР№:
- РњР°РєСЃ. СЂР°Р·РјРµСЂ: 5 MB
- РђРІС‚РѕРјР°С‚РёС‡РµСЃРєРѕРµ СЃР¶Р°С‚РёРµ (WebP в†’ PNG), РЅРµСЃРєРѕР»СЊРєРѕ РёС‚РµСЂР°С†РёР№
- РњР°РєСЃ. СЂР°Р·СЂРµС€РµРЅРёРµ РїРѕСЃР»Рµ СЃР¶Р°С‚РёСЏ: 4096 в†’ 1024px

### 3.4 Text layer (`layerType: 'text'`)
| РџРѕР»Рµ | РўРёРї | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `text` | string | СЃРѕРґРµСЂР¶РёРјРѕРµ |
| `fontFamily` | string | С€СЂРёС„С‚ |
| `fontSize` | number | РІ "1080p units" |
| `fontWeight` | enum | `normal`, `bold` |
| `fontStyle` | enum | `normal`, `italic` |
| `textColor` | string | hex |
| `textDecoration` | enum | `none`, `underline`, `line-through` |
| `textStrokeEnabled` | boolean | вЂ” |
| `textStrokeColor` | string | hex |
| `textStrokeOpacity` | number | 0вЂ“1 |
| `textStrokeWidth` | number | px РІ 1080p units |
| `textAlign` | enum | `left`, `center`, `right` |
| `pulse` | boolean | РїСѓР»СЊСЃР°С†РёСЏ СЃ СЌРЅРµСЂРіРёРµР№ |
| `pulseIntensity` | number | 0вЂ“1 |

### 3.5 Shape layer (`layerType: 'shape'`)
| РџРѕР»Рµ | РўРёРї | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `shapeKind` | enum | `rect`, `ellipse`, `line`, `polygon` |
| `shapeStyle.renderMode` | enum | `fill`, `stroke`, `fill+stroke` |
| `shapeStyle.fillColor` | string | hex |
| `shapeStyle.fillOpacity` | number | 0вЂ“1 |
| `shapeStyle.strokeColor` | string | hex |
| `shapeStyle.strokeOpacity` | number | 0вЂ“1 |
| `shapeStyle.strokeWidth` | number | px РІ 1080p units |
| `shapeGeometry.width` | number | РІ % РѕС‚ РєР°РЅРІР°СЃР° |
| `shapeGeometry.height` | number | РІ % РѕС‚ РєР°РЅРІР°СЃР° |
| `shapeGeometry.cornerRadius` | number | РІ % РѕС‚ РјРёРЅРёРјР°Р»СЊРЅРѕР№ СЃС‚РѕСЂРѕРЅС‹ |
| `shapeGeometry.sides` | number | 3вЂ“12 (РґР»СЏ polygon) |
| `shapeGeometry.lineCap` | enum | `butt`, `round`, `square` |
| `shapeRepeat.distributionMode` | enum | `single`, `repeat` |
| `shapeRepeat.repeatCount` | number | 1вЂ“200 |
| `shapeRepeat.layout` | enum | `grid`, `radial` |
| `shapeRepeat.gapX` / `shapeRepeat.gapY` | number | С€Р°Рі СЃРµС‚РєРё, % |
| `shapeRepeat.radialRadius` | number | СЂР°РґРёСѓСЃ, % |
| `shapeRepeat.radialStartAngle` | number | СѓРіРѕР» РІ РіСЂР°РґСѓСЃР°С… |
| `shapeRepeat.jitter` | number | 0вЂ“1 |
| `shapeRepeat.autoFitToCanvas` | boolean | Р°РІС‚Рѕ-РІРїРёСЃС‹РІР°РЅРёРµ РїРѕРІС‚РѕСЂРѕРІ |
| `shapeRepeat.seed` | number | seed РґР»СЏ РґРµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅРЅРѕРіРѕ jitter |
| `shapeAudio.pulseMode` | enum | `none`, `scale`, `strokeWidth`, `fillOpacity` |
| `shapeAudio.pulseAmount` | number | 0вЂ“2 |

### 3.6 Transform (РЅР° РєР°Р¶РґС‹Р№ СЃР»РѕР№ Рё РіР»РѕР±Р°Р»СЊРЅРѕ)
| РџРѕР»Рµ | Р”РёР°РїР°Р·РѕРЅ |
|---|---|
| `rotation` | 0вЂ“360В° |
| `mirrorX` | boolean |
| `mirrorY` | boolean |
| `offsetX` | в€’100 вЂ¦ +100 (% half-width) |
| `offsetY` | в€’100 вЂ¦ +100 (% half-height) |
| `scale` | 0.25вЂ“4 |
| `scaleX` | 0.25вЂ“4 |
| `scaleY` | 0.25вЂ“4 |

---

## 4. Р’РёР·СѓР°Р»СЊРЅС‹Рµ СЃР»РѕРё: СЌС„С„РµРєС‚С‹ Рё СЃРїРµРєС‚СЂС‹

РЎРїРµРєС‚СЂС‹ (`layerType: 'spectrum'`) РІС‹РЅРµСЃРµРЅС‹ РѕС‚РґРµР»СЊРЅРѕ РѕС‚ СЌС„С„РµРєС‚РѕРІ (`layerType: 'effect'`). РћР±С‰РёРµ РЅР°СЃС‚СЂРѕР№РєРё С‡Р°СЃС‚РѕС‚РЅРѕР№ РѕР±СЂР°Р±РѕС‚РєРё Р¶РёРІСѓС‚ РІ `spectrumCommon` / `effectSpectrumCommon`, Р° РїР°СЂР°РјРµС‚СЂС‹ РєРѕРЅРєСЂРµС‚РЅРѕР№ СЂРµР°Р»РёР·Р°С†РёРё вЂ” РІ `spectrumParams` / `effectParams`.

### 4.1 Spectrum styles

| ID | РќР°Р·РІР°РЅРёРµ | Р РµР°РіРёСЂСѓРµС‚ РЅР° | Stateful | РџР°СЂР°РјРµС‚СЂС‹ |
|---|---|---|---|---|
| `bars` | Spectrum Bars | octaveBands, bass/mid/treble | РЅРµС‚ | `spectrumCommon`; `spectrumParams`: barDensity, mirrorBars, cornerRadius |
| `circular` | Circular Spectrum | octaveBands (radial, mirrored) | РЅРµС‚ | `spectrumCommon`; `spectrumParams`: rotate |
| `studio` | Spectrum | octaveBands, spectralCentroid, energy, beat | С‡Р°СЃС‚РёС‡РЅРѕ stateful РІРЅСѓС‚СЂРё renderer instance | `spectrumCommon`; `spectrumParams`: layout, renderMode, sampleCount, mirror, glow, peak hold, smoothing, color mapping |
| `radialLineSpectrum` | Radial Line Spectrum | octaveBands | С‡Р°СЃС‚РёС‡РЅРѕ stateful С‡РµСЂРµР· `studio` | preset РЅР° Р±Р°Р·Рµ `studio`: РЅР°СЃС‚СЂРѕР№РєРё Р·Р°С„РёРєСЃРёСЂРѕРІР°РЅС‹ С‡РµСЂРµР· `paramsDefaults` / `hiddenParams` |
| `radialAreaSpectrum` | Radial Area Spectrum | octaveBands | С‡Р°СЃС‚РёС‡РЅРѕ stateful С‡РµСЂРµР· `studio` | preset РЅР° Р±Р°Р·Рµ `studio`: РЅР°СЃС‚СЂРѕР№РєРё Р·Р°С„РёРєСЃРёСЂРѕРІР°РЅС‹ С‡РµСЂРµР· `paramsDefaults` / `hiddenParams` |
| `radialPointSpectrum` | Radial Point Spectrum | octaveBands | С‡Р°СЃС‚РёС‡РЅРѕ stateful С‡РµСЂРµР· `studio` | preset РЅР° Р±Р°Р·Рµ `studio`: РЅР°СЃС‚СЂРѕР№РєРё Р·Р°С„РёРєСЃРёСЂРѕРІР°РЅС‹ С‡РµСЂРµР· `paramsDefaults` / `hiddenParams` |

### 4.2 Effects

| ID | РќР°Р·РІР°РЅРёРµ | Р РµР°РіРёСЂСѓРµС‚ РЅР° | Stateful | РџР°СЂР°РјРµС‚СЂС‹ |
|---|---|---|---|---|
| `waveform` | Waveform | waveform array | РЅРµС‚ | lineWidth |
| `neongrid` | Neon Grid | energy, beat | РЅРµС‚ | вЂ” |
| `hypnovortex` | Hypno Vortex | spectralCentroid, beatStrength | РґР° | rotationSpeed |
| `colorsmoke` | Color Glints | spectralFlux, energy | РґР° | seed |
| `fire` | Fire | energy, bass | РґР° | вЂ” |
| `tunnelribbons` | Tunnel Ribbons | energy, presence | РґР° | вЂ” |
| `aurorabloom` | Aurora Bloom | energy, spectral | РґР° | вЂ” |
| `neonorbital` | Neon Orbital | energy, beat | РґР° | ringsCount |
| `heartpulse` | Heart Pulse | feltImpact, beat/front impulse, octaveBands | РґР° | `effectSpectrumCommon`; `effectParams`: lineWidth, glowStrength, minSize, spectrumMass, beatStrength |
| `pulsehalo` | Pulse Halo | octaveBands (mirrored radial halo) | РґР° | `effectSpectrumCommon`; `effectParams`: diskSize, glowStrength, colorSplit |
| `beatgradientmirror` | Beat Gradient Mirror | beatStrength, beatPhase | РґР° | angle |
| `paletteblink` | Palette Blink | beat / hit events | РґР° | style, angle, flashDurationMs, cycleColors |
| `randomshapes` | Random Shapes | energy, beat, onset / СЃРїРµРєС‚СЂР°Р»СЊРЅС‹Рµ РїРѕР»СЏ (РїР°СЂР°РјРµС‚СЂРёР·СѓРµС‚СЃСЏ) | РґР° | `effectParams` (СЃРј. СЃС…РµРјСѓ РІ СЂРµРµСЃС‚СЂРµ) |
| `renderdiagnostics` | Render Diagnostics | РІСЃРµ РїРѕР»СЏ | РЅРµС‚ | вЂ” (`adminOnly`) |
| `testeffect` | Test Effect | РІСЃРµ РїРѕР»СЏ | РЅРµС‚ | вЂ” (`adminOnly`) |
| `audiofields` | Audio Fields Demo | РІСЃРµ РїРѕР»СЏ (РѕС‚Р»Р°РґРѕС‡РЅС‹Р№) | РЅРµС‚ | вЂ” (`adminOnly`) |

---

## 5. РџР°Р»РёС‚СЂС‹

**6 РІСЃС‚СЂРѕРµРЅРЅС‹С…:**
- `neon`, `ocean`, `fire`, `forest`, `synthwave`, `mono`

**РљР°СЃС‚РѕРјРЅР°СЏ РїР°Р»РёС‚СЂР°:** РїСЂРѕРёР·РІРѕР»СЊРЅС‹Р№ РјР°СЃСЃРёРІ hex-С†РІРµС‚РѕРІ (СЃРѕР·РґР°С‘С‚СЃСЏ РІ UI).

**РЎРµСЂРІРµСЂ** РјРѕР¶РµС‚ РїСЂРµРґРѕСЃС‚Р°РІР»СЏС‚СЊ РґРѕРїРѕР»РЅРёС‚РµР»СЊРЅС‹Рµ РїР°Р»РёС‚СЂС‹ С‡РµСЂРµР· `GET /api/config`.

---

## 6. РђСѓРґРёРѕ РґР°РЅРЅС‹Рµ (AudioData)

### Р§Р°СЃС‚РѕС‚РЅС‹Р№ Р°РЅР°Р»РёР·
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `frequencies` | FFT-СЃРїРµРєС‚СЂ РїРѕ bin-Р°Рј, 0вЂ“1; СЃС‹СЂРѕР№ СЃРїРµРєС‚СЂР°Р»СЊРЅС‹Р№ РјР°СЃСЃРёРІ РґР»СЏ С‚РµС…РЅРёС‡РµСЃРєРёС… Рё РєР°СЃС‚РѕРјРЅС‹С… СЌС„С„РµРєС‚РѕРІ |
| `octaveBands` | 30 РїРѕР»РѕСЃ 1/3 РѕРєС‚Р°РІС‹, 20 Hz вЂ“ 20 kHz; РјСѓР·С‹РєР°Р»СЊРЅРѕ СЃРіСЂСѓРїРїРёСЂРѕРІР°РЅРЅС‹Р№ СЃРїРµРєС‚СЂ РїРѕ РјРѕС‚РёРІР°Рј audioMotion |
| `waveform` | 256 samples |
| `bass`, `mid`, `treble` | С‡Р°СЃС‚РѕС‚РЅС‹Рµ РїРѕР»РѕСЃС‹ 0вЂ“1 |
| `subBass` | 20вЂ“60 Hz (kick drum) |
| `presence` | 2вЂ“5 kHz (РІРѕРєР°Р»/РіРёС‚Р°СЂР°) |
| `air` | 10+ kHz (С‚Р°СЂРµР»РєРё) |

**Р—Р°РјРµС‡Р°РЅРёРµ РїРѕ СЃРїРµРєС‚СЂСѓ:** `frequencies` Рё `octaveBands` СЃСѓС‰РµСЃС‚РІСѓСЋС‚ РїР°СЂР°Р»Р»РµР»СЊРЅРѕ.
- `frequencies` Р»СѓС‡С€Рµ РїРѕРґС…РѕРґРёС‚ РґР»СЏ РЅРёР·РєРѕСѓСЂРѕРІРЅРµРІС‹С… FFT-СЌС„С„РµРєС‚РѕРІ, РіРґРµ РЅСѓР¶РЅР° РґРµС‚Р°Р»РёР·Р°С†РёСЏ РїРѕ bin-Р°Рј.
- `octaveBands` Р»СѓС‡С€Рµ РїРѕРґС…РѕРґРёС‚ РґР»СЏ РјСѓР·С‹РєР°Р»СЊРЅС‹С… РІРёР·СѓР°Р»РёР·Р°С†РёР№: СЃС‚РѕР»Р±С†С‹, СЂР°РґРёР°Р»СЊРЅС‹Рµ СЃРїРµРєС‚СЂС‹, halo-С„РѕСЂРјС‹.
- РќРѕРІС‹Рµ СЃРїРµРєС‚СЂР°Р»СЊРЅС‹Рµ СЌС„С„РµРєС‚С‹ РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ РґРѕР»Р¶РЅС‹ РѕРїРёСЂР°С‚СЊСЃСЏ РЅР° `octaveBands`, Р° `frequencies` РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ С‚РѕР»СЊРєРѕ РєРѕРіРґР° РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ РЅСѓР¶РЅР° Р±РѕР»РµРµ вЂњСЃС‹СЂР°СЏвЂќ РіРµРѕРјРµС‚СЂРёСЏ.

### РЎРїРµРєС‚СЂР°Р»СЊРЅС‹Рµ РґРµСЃРєСЂРёРїС‚РѕСЂС‹
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `spectralCentroid` | С†РµРЅС‚СЂ С‚СЏР¶РµСЃС‚Рё СЃРїРµРєС‚СЂР° 0вЂ“1 |
| `spectralFlux` | СЃРєРѕСЂРѕСЃС‚СЊ РёР·РјРµРЅРµРЅРёСЏ СЃРїРµРєС‚СЂР° 0вЂ“1 |
| `spectralRolloff` | РїРѕСЂРѕРі 85% СЌРЅРµСЂРіРёРё СЃРїРµРєС‚СЂР° 0вЂ“1 |
| `spectralRolloffHz` | С‚Рѕ Р¶Рµ РІ Hz |
| `spectralFlatness` | РїР»РѕСЃРєРѕСЃС‚СЊ СЃРїРµРєС‚СЂР° 0вЂ“1 |
| `spectralSpread` | С€РёСЂРёРЅР° СЂР°СЃРїСЂРµРґРµР»РµРЅРёСЏ 0вЂ“1 |
| `spectralSkewness` | Р°СЃРёРјРјРµС‚СЂРёСЏ СЃРїРµРєС‚СЂР° |
| `spectralKurtosis` | СЌРєСЃС†РµСЃСЃ (РѕСЃС‚СЂРѕРєРѕРЅРµС‡РЅРѕСЃС‚СЊ) СЃРїРµРєС‚СЂР° |

### Р”РёРЅР°РјРёРєР°
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `energy` | RMS 0вЂ“1 |
| `energySmoothed` | РјРµРґР»РµРЅРЅС‹Р№ RMS ~200ms |
| `energySlope` | РґРµР»СЊС‚Р° СЃРіР»Р°Р¶РµРЅРЅРѕР№ СЌРЅРµСЂРіРёРё |
| `crestFactor` | peak / RMS |
| `loudnessDb` | RMS РІ dBFS |
| `dynamicRangeDb` | crest factor РІ dB |

### Р РёС‚Рј Рё Р±РёС‚С‹
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `isBeat` | boolean |
| `bpm` | РѕС†РµРЅРѕС‡РЅС‹Р№ BPM |
| `beatStrength` | 0вЂ“1 |
| `timeSinceLastBeat` | ms |
| `beatPhase` | 0вЂ“1 (С„Р°Р·Р° РІРЅСѓС‚СЂРё СѓРґР°СЂР°) |
| `beatConfidence` | СѓРІРµСЂРµРЅРЅРѕСЃС‚СЊ РґРµС‚РµРєС‚РѕСЂР° 0вЂ“1 |
| `tempoStability` | СЃС‚Р°Р±РёР»СЊРЅРѕСЃС‚СЊ С‚РµРјРїР° 0вЂ“1 |
| `transientRate` | С‡Р°СЃС‚РѕС‚Р° С‚СЂР°РЅР·РёРµРЅС‚РѕРІ 0вЂ“1 |

### Р’С‹СЃРѕС‚Р° С‚РѕРЅР°
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `pitchHz` | РѕСЃРЅРѕРІРЅР°СЏ С‡Р°СЃС‚РѕС‚Р° РІ Hz (0 = РЅРµРёР·РІРµСЃС‚РЅРѕ) |
| `pitchClass` | 0вЂ“11 (C..B), в€’1 = РЅРµРёР·РІРµСЃС‚РЅРѕ |
| `pitchConfidence` | 0вЂ“1 (РїРёРє Р°РІС‚РѕРєРѕСЂСЂРµР»СЏС†РёРё) |
| `tonalRatio` | С‚РѕРЅР°Р»СЊРЅРѕСЃС‚СЊ 0вЂ“1 |
| `noiseRatio` | С€СѓРјРѕРІР°СЏ СЃРѕСЃС‚Р°РІР»СЏСЋС‰Р°СЏ 0вЂ“1 |

### РРЅСЃС‚СЂСѓРјРµРЅС‚Р°Р»СЊРЅС‹Рµ РїРѕР»РѕСЃС‹
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `kick` | 40вЂ“120 Hz |
| `snare` | ~180вЂ“2500 Hz |
| `hat` | ~6вЂ“12 kHz |
| `onsetStrength` | СЃРёР»Р° Р°С‚Р°РєРё 0вЂ“1 |

### РџСЂРѕС‡РµРµ
| РџРѕР»Рµ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `novelty` | 0вЂ“1 (РїСЂРёР·РЅР°Рє СЃРјРµРЅС‹ СЃРµРєС†РёРё) |
| `deltaTime` | СЃРµРєСѓРЅРґ РЅР° РєР°РґСЂ (1/fps) |

---

## 7. Р’РѕСЃРїСЂРѕРёР·РІРµРґРµРЅРёРµ Р°СѓРґРёРѕ

| Р¤СѓРЅРєС†РёСЏ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| Р—Р°РіСЂСѓР·РєР° С„Р°Р№Р»Р° | mp3, wav, flac, ogg Рё РґСЂ. |
| РњРёРєСЂРѕС„РѕРЅ | getUserMedia, echo cancellation |
| Display audio | Screen Capture API (С‚РѕР»СЊРєРѕ Chrome/Edge) |
| Play / Pause | Web Audio API |
| Seek | РїСЂРѕРёР·РІРѕР»СЊРЅР°СЏ РїРѕР·РёС†РёСЏ |
| Volume | 0вЂ“1.5 |
| Loop | toggle |

---

## 8. Р—Р°РїРёСЃСЊ Рё СЌРєСЃРїРѕСЂС‚

### 8.1 Live Recording
- Р—Р°РїРёСЃС‹РІР°РµС‚ canvas + Р°СѓРґРёРѕ С‡РµСЂРµР· MediaRecorder
- РЎС‚Р°СЂС‚/СЃС‚РѕРї: РєРЅРѕРїРєР° РІ UI РёР»Рё РєР»Р°РІРёС€Р° `R`
- РЎРєР°С‡РёРІР°РµС‚СЃСЏ РєР°Рє РІРёРґРµРѕС„Р°Р№Р»

### 8.2 Local Export (WebCodecs)
- РўРѕР»СЊРєРѕ Chrome 94+ / Edge
- FPS: 30, 60, 120
- Р Р°Р·СЂРµС€РµРЅРёСЏ: screen, 720p, 1080p, 1440p, 4K
- Quality: auto, high, ultra
- РќРµРѕР±СЏР·Р°С‚РµР»СЊРЅС‹Р№ export range: РїРѕР»СЏ `РћС‚` / `Р”Рѕ`
- Р¤РѕСЂРјР°С‚ РІРІРѕРґР° РґРёР°РїР°Р·РѕРЅР°: `m:ss`, `h:mm:ss` РёР»Рё РїСЂРѕСЃС‚Рѕ СЃРµРєСѓРЅРґС‹
- РџСѓСЃС‚РѕРµ `РћС‚` = СЃ РЅР°С‡Р°Р»Р° С‚СЂРµРєР°; РїСѓСЃС‚РѕРµ `Р”Рѕ` = РґРѕ РєРѕРЅС†Р° С‚СЂРµРєР°
- Range РїСЂРёРјРµРЅСЏРµС‚СЃСЏ С‚РѕР»СЊРєРѕ Рє export, РЅРµ РІР»РёСЏРµС‚ РЅР° live preview Рё manual recording
- Р”Р»СЏ stateful-СЌС„С„РµРєС‚РѕРІ local export РґРµР»Р°РµС‚ context-preserving preroll РґРѕ `РћС‚`, С‡С‚РѕР±С‹ С…РІРѕСЃС‚С‹/trail/РґС‹Рј/РѕРіРѕРЅСЊ СЃС‚Р°СЂС‚РѕРІР°Р»Рё Р±РµР· "С…РѕР»РѕРґРЅРѕРіРѕ" РєР°РґСЂР°
- РџСЂРѕРіСЂРµСЃСЃ: frames encoded
- Р’СЃС‘ РЅР° СѓСЃС‚СЂРѕР№СЃС‚РІРµ, Р±РµР· СЃРµСЂРІРµСЂР°

- Р Р°Р±РѕС‚Р°РµС‚ РІ Р»СЋР±РѕРј Р±СЂР°СѓР·РµСЂРµ
- Р—Р°РіСЂСѓР¶Р°РµС‚ Р°СѓРґРёРѕ + РЅР°СЃС‚СЂРѕР№РєРё РЅР° СЃРµСЂРІРµСЂ
- РќРµРѕР±СЏР·Р°С‚РµР»СЊРЅС‹Р№ export range: РїРѕР»СЏ `РћС‚` / `Р”Рѕ`
- Р¤РѕСЂРјР°С‚ РІРІРѕРґР° РґРёР°РїР°Р·РѕРЅР°: `m:ss`, `h:mm:ss` РёР»Рё РїСЂРѕСЃС‚Рѕ СЃРµРєСѓРЅРґС‹
- РџСѓСЃС‚РѕРµ `РћС‚` = СЃ РЅР°С‡Р°Р»Р° С‚СЂРµРєР°; РїСѓСЃС‚РѕРµ `Р”Рѕ` = РґРѕ РєРѕРЅС†Р° С‚СЂРµРєР°
- Backend РЅРѕСЂРјР°Р»РёР·СѓРµС‚ РґРёР°РїР°Р·РѕРЅ РїРѕРґ frame grid С‚РµРєСѓС‰РµРіРѕ FPS Рё СЃРѕС…СЂР°РЅСЏРµС‚ СѓР¶Рµ РЅРѕСЂРјР°Р»РёР·РѕРІР°РЅРЅС‹Рµ `renderStartSec` / `renderEndSec` РІ job settings
- Preflight, storage estimate Рё duration summary СЃС‡РёС‚Р°СЋС‚СЃСЏ РїРѕ РґР»РёС‚РµР»СЊРЅРѕСЃС‚Рё РІС‹Р±СЂР°РЅРЅРѕРіРѕ РґРёР°РїР°Р·РѕРЅР°, Р° РЅРµ РїРѕ РґР»РёРЅРµ РІСЃРµРіРѕ С‚СЂРµРєР°
- Audio РІ РёС‚РѕРіРѕРІРѕРј MP4 mux'РёС‚СЃСЏ С‚РѕР»СЊРєРѕ РґР»СЏ РІС‹Р±СЂР°РЅРЅРѕРіРѕ РґРёР°РїР°Р·РѕРЅР°
- `timelineMode` РїСЂРё export РїСЂРѕРґРѕР»Р¶Р°РµС‚ СЂР°Р±РѕС‚Р°С‚СЊ РїРѕ Р°Р±СЃРѕР»СЋС‚РЅРѕРјСѓ РІСЂРµРјРµРЅРё РёСЃС…РѕРґРЅРѕРіРѕ С‚СЂРµРєР°, Р° РЅРµ РїРѕ Р»РѕРєР°Р»СЊРЅРѕРјСѓ РІСЂРµРјРµРЅРё РєСѓСЃРєР°
  - frontend РїРѕР»СѓС‡Р°РµС‚ coarse capabilities С‡РµСЂРµР· `GET /api/config`
  - backend СЃР°Рј СЃС‡РёС‚Р°РµС‚ С„РёРЅР°Р»СЊРЅС‹Р№ preflight РїРѕ РґР»РёС‚РµР»СЊРЅРѕСЃС‚Рё РІС‹Р±СЂР°РЅРЅРѕРіРѕ РґРёР°РїР°Р·РѕРЅР° (РёР»Рё РІСЃРµРіРѕ С‚СЂРµРєР°, РµСЃР»Рё range РЅРµ Р·Р°РґР°РЅ) + РЅР°СЃС‚СЂРѕР№РєР°Рј СЂРµРЅРґРµСЂР°
  - preflight РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ РєР°Рє advisory-СЃРёРіРЅР°Р» (warning), Р° РЅРµ РєР°Рє РѕС‚РґРµР»СЊРЅР°СЏ Р±Р»РѕРєРёСЂРѕРІРєР° РїРѕСЃС‚Р°РЅРѕРІРєРё job РІ РѕС‡РµСЂРµРґСЊ
- Web API СЃС‚Р°РІРёС‚ job РІ Р‘Р” (`queued`)
- РџСЂРѕРіСЂРµСЃСЃ: polling API (`queuePosition` РµСЃР»Рё РІ РѕС‡РµСЂРµРґРё)
- Р§РµРєР±РѕРєСЃ "Remove watermark" (С‚СЂРµР±СѓРµС‚ auth)
- РџРµСЂРµРґ РїРѕСЃС‚Р°РЅРѕРІРєРѕР№ job РѕС†РµРЅРёРІР°РµС‚СЃСЏ СЂР°Р·РјРµСЂ Р±СѓРґСѓС‰РµРіРѕ output (`estimatedOutputBytes`) Рё СЂРµР·РµСЂРІРёСЂСѓРµС‚СЃСЏ РІ user quota
- РџСЂРё РЅРµС…РІР°С‚РєРµ РґРѕСЃС‚СѓРїРЅРѕРіРѕ РјРµСЃС‚Р° backend РІРѕР·РІСЂР°С‰Р°РµС‚ `429` + `errorCode: STORAGE_QUOTA_EXCEEDED` (РЅРѕРІС‹Р№ СЂРµРЅРґРµСЂ РЅРµ СЃС‚Р°РІРёС‚СЃСЏ РІ РѕС‡РµСЂРµРґСЊ)
- Р—Р°СЂРµР·РµСЂРІРёСЂРѕРІР°РЅРЅС‹Р№ РѕР±СЉС‘Рј СЃРЅРёРјР°РµС‚СЃСЏ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё РїРѕСЃР»Рµ Р·Р°РІРµСЂС€РµРЅРёСЏ/РѕС€РёР±РєРё/РѕС‚РјРµРЅС‹ job; С„Р°РєС‚РёС‡РµСЃРєРё Р·Р°РЅСЏС‚С‹Р№ РѕР±СЉС‘Рј РїРµСЂРµСЃС‡РёС‚С‹РІР°РµС‚СЃСЏ РїРѕ output/thumbnail
- РСЃС‚РѕСЂРёСЏ Рё С„Р°Р№Р»С‹ РґРѕСЃС‚СѓРїРЅС‹ РЅР° СЃС‚СЂР°РЅРёС†Рµ `/app?tab=renders`
- Р”Р»СЏ РєР°Р¶РґРѕРіРѕ РіРѕС‚РѕРІРѕРіРѕ СЂРµРЅРґРµСЂР° РјРѕР¶РµС‚ Р±С‹С‚СЊ thumbnail (small jpeg)
- TTL С…СЂР°РЅРµРЅРёСЏ output-С„Р°Р№Р»РѕРІ: РґРѕ 24 С‡Р°СЃРѕРІ РїРѕСЃР»Рµ Р·Р°РІРµСЂС€РµРЅРёСЏ

### 8.4 Р‘РёС‚СЂРµР№С‚С‹ РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ
| Р Р°Р·СЂРµС€РµРЅРёРµ | high | ultra |
|---|---|---|
| 720p | 8 Mbps | 16 Mbps |
| 1080p | 16 Mbps | 32 Mbps |
| 1440p | 24 Mbps | 48 Mbps |
| 4K | 40 Mbps | 80 Mbps |

---

### 8.5 Email verification gate
- Regular users (`role = user`) must verify email before they can use projects, renders, and editor routes.
- While `emailVerified = false`, only profile and account-related actions remain available.
- Protected backend features return `403` with `errorCode: EMAIL_NOT_VERIFIED`.
- Admin users (`role = admin`) are not blocked by unverified email status.
- Production email provider: **Resend** (configured and used for verification/reset flows).

---
## 9. Backend API

### Auth (`/api/auth/*`)
| Endpoint | РњРµС‚РѕРґ | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `/register` | POST | email + password в†’ user + tokens |
| `/login` | POST | email + password в†’ user + tokens |
| `/logout` | POST | РѕС‡РёС‰Р°РµС‚ refreshToken cookie |
| `/refresh` | POST | refreshToken в†’ РЅРѕРІС‹Р№ accessToken |
| `/me` | GET | С‚РµРєСѓС‰РёР№ РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ (С‚СЂРµР±СѓРµС‚ auth) |
| `/send-verification` | POST | РѕС‚РїСЂР°РІРёС‚СЊ РїРёСЃСЊРјРѕ РІРµСЂРёС„РёРєР°С†РёРё |
| `/verify-email` | POST | РІРµСЂРёС„РёС†РёСЂРѕРІР°С‚СЊ email РїРѕ С‚РѕРєРµРЅСѓ |
| `/forgot-password` | POST | Р·Р°РїСЂРѕСЃРёС‚СЊ СЃР±СЂРѕСЃ РїР°СЂРѕР»СЏ |
| `/reset-password` | POST | СЃР±СЂРѕСЃРёС‚СЊ РїР°СЂРѕР»СЊ РїРѕ С‚РѕРєРµРЅСѓ |
| `/change-password` | POST | СЃРјРµРЅРёС‚СЊ РїР°СЂРѕР»СЊ (С‚СЂРµР±СѓРµС‚ auth) |
| `/account` | DELETE | СѓРґР°Р»РёС‚СЊ Р°РєРєР°СѓРЅС‚ (С‚СЂРµР±СѓРµС‚ auth) |

### Projects (`/api/projects/*`, РІСЃРµ С‚СЂРµР±СѓСЋС‚ auth)
| Endpoint | РњРµС‚РѕРґ | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `/` | GET | СЃРїРёСЃРѕРє РїСЂРѕРµРєС‚РѕРІ |
| `/` | POST | СЃРѕР·РґР°С‚СЊ РїСЂРѕРµРєС‚ |
| `/:id` | GET | РїРѕР»СѓС‡РёС‚СЊ РїСЂРѕРµРєС‚ |
| `/:id` | PUT | РѕР±РЅРѕРІРёС‚СЊ РїСЂРѕРµРєС‚ |
| `/:id` | DELETE | СѓРґР°Р»РёС‚СЊ РїСЂРѕРµРєС‚ + Р°СѓРґРёРѕС„Р°Р№Р» |
| `/:id/audio` | POST | Р·Р°РіСЂСѓР·РёС‚СЊ Р°СѓРґРёРѕ (multipart, max 500 MB; СЃ РїСЂРѕРІРµСЂРєРѕР№ user storage quota) |
| `/:id/images` | POST | Р·Р°РіСЂСѓР·РёС‚СЊ РёР·РѕР±СЂР°Р¶РµРЅРёРµ в†’ `{ imageUrl, imageName }` (СЃ РїСЂРѕРІРµСЂРєРѕР№ user storage quota) |
| `/:id/images/:file` | GET | СЃРєР°С‡Р°С‚СЊ Р·Р°РіСЂСѓР¶РµРЅРЅРѕРµ РёР·РѕР±СЂР°Р¶РµРЅРёРµ |
| `/:id/thumbnail` | POST | Р·Р°РіСЂСѓР·РёС‚СЊ РјРёРЅРёР°С‚СЋСЂСѓ (СЃ РїСЂРѕРІРµСЂРєРѕР№ user storage quota) |
| `/:id/thumbnail` | GET | СЃРєР°С‡Р°С‚СЊ РјРёРЅРёР°С‚СЋСЂСѓ |

### Demo Projects (`/api/demo-projects/*`, public read-only)
| Endpoint | РњРµС‚РѕРґ | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `/` | GET | РїСѓР±Р»РёС‡РЅС‹Р№ СЃРїРёСЃРѕРє demo-РїСЂРѕРµРєС‚РѕРІ, РєРѕС‚РѕСЂС‹Рµ РѕРїСѓР±Р»РёРєРѕРІР°Р» admin |
| `/:id` | GET | РїРѕР»СѓС‡РёС‚СЊ demo-РїСЂРѕРµРєС‚ |
| `/:id/audio` | GET | Р°СѓРґРёРѕ demo-РїСЂРѕРµРєС‚Р° |
| `/:id/images/:file` | GET | РёР·РѕР±СЂР°Р¶РµРЅРёРµ demo-РїСЂРѕРµРєС‚Р° |
| `/:id/thumbnail` | GET | РјРёРЅРёР°С‚СЋСЂР° demo-РїСЂРѕРµРєС‚Р° |

| Endpoint | РњРµС‚РѕРґ | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `/` | POST | СЃРѕР·РґР°С‚СЊ Р·Р°РґР°РЅРёРµ СЂРµРЅРґРµСЂР° (multipart: `audio`, `settings`, optional `projectId`) |
| `/:jobId` | GET | СЃС‚Р°С‚СѓСЃ (queued/processing/done/error/cancelled, 0вЂ“100%, queuePosition) |
| `/:jobId/download` | GET | СЃРєР°С‡Р°С‚СЊ РіРѕС‚РѕРІРѕРµ РІРёРґРµРѕ |
| `/:jobId/thumbnail` | GET | СЃРєР°С‡Р°С‚СЊ РјРёРЅРёР°С‚СЋСЂСѓ СЂРµРЅРґРµСЂР° (jpeg) |
| `/:jobId/output` | DELETE | СѓРґР°Р»РёС‚СЊ output-С„Р°Р№Р» СЂРµРЅРґРµСЂР° (Р±РµР· СѓРґР°Р»РµРЅРёСЏ job Р·Р°РїРёСЃРё) |
| `/:jobId` | DELETE | РѕС‚РјРµРЅРёС‚СЊ Р·Р°РґР°РЅРёРµ |

### Admin (`/api/admin/*`, С‚СЂРµР±СѓРµС‚ `auth + role=admin`)
| Endpoint | РњРµС‚РѕРґ | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `/users` | GET | СЃРїРёСЃРѕРє РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№ |
| `/users/:userId/ban` | PATCH | Р±Р°РЅ/СЂР°Р·Р±Р°РЅ |
| `/users/:userId` | DELETE | СѓРґР°Р»РёС‚СЊ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ |
| `/storage-policy` | GET/PUT | РїРѕР»СѓС‡РёС‚СЊ/РёР·РјРµРЅРёС‚СЊ storage policy (`maxStorageBytesPerUser`, `warnAtPercent`) |
| `/storage-policy/rollback` | POST | РѕС‚РєР°С‚ storage policy РїРѕ `historyId` |
| `/users/:userId/storage/recalculate` | POST | С„РѕСЂСЃ-РїРµСЂРµСЃС‡С‘С‚ storage usage РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ |
| `/backup/request` | POST | РѕС‚РїСЂР°РІРёС‚СЊ РѕРґРЅРѕСЂР°Р·РѕРІС‹Р№ РєРѕРґ РїРѕРґС‚РІРµСЂР¶РґРµРЅРёСЏ backup РЅР° email Р°РґРјРёРЅР° |
| `/backup/create` | POST | СЃРѕР·РґР°С‚СЊ backup snapshot (`db.sqlite + uploads`, Р±РµР· `outputs`) РїРѕ РєРѕРґСѓ |

### Storage (`/api/storage/*`, С‚СЂРµР±СѓРµС‚ auth)
| Endpoint | РњРµС‚РѕРґ | РћРїРёСЃР°РЅРёРµ |
|---|---|---|
| `/me` | GET | С‚РµРєСѓС‰РµРµ usage РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ (`total`, `projectMedia`, `renderOutputs`, `reserved`, `%`, nearLimit/exceeded) |

### РџСЂРѕС‡РµРµ
| Endpoint | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `GET /api/health` | `{ ok: true }` |
| `GET /api/readiness` | readiness-РїСЂРѕРІРµСЂРєРё: DB, writable dirs, ffmpeg, worker heartbeat |

### Security headers (backend)
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` (РѕРіСЂР°РЅРёС‡РµРЅРёСЏ capability; СЂР°Р·СЂРµС€РµРЅС‹ С‚РѕР»СЊРєРѕ РЅРµРѕР±С…РѕРґРёРјС‹Рµ РґР»СЏ РїСЂРёР»РѕР¶РµРЅРёСЏ РЅР° `self`)
- `Content-Security-Policy` РІРєР»СЋС‡С‘РЅ РІ production (РІ dev РѕС‚РєР»СЋС‡С‘РЅ РґР»СЏ СѓРґРѕР±СЃС‚РІР° СЂР°Р·СЂР°Р±РѕС‚РєРё)

---

## 10. Р“РѕСЂСЏС‡РёРµ РєР»Р°РІРёС€Рё

| РљР»Р°РІРёС€Р° | Р”РµР№СЃС‚РІРёРµ |
|---|---|
| `Space` | Play / Pause |
| `F` | Fullscreen |
| `R` | Start / Stop recording |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` | Redo |
| `Ctrl+D` | Р”СѓР±Р»РёСЂРѕРІР°С‚СЊ Р°РєС‚РёРІРЅС‹Р№ СЃР»РѕР№ |
| `Delete` | РЈРґР°Р»РёС‚СЊ Р°РєС‚РёРІРЅС‹Р№ СЃР»РѕР№ |
| `Ctrl+S` | РЎРѕС…СЂР°РЅРёС‚СЊ РїСЂРѕРµРєС‚ |

---

## 11. РЁСЂРёС„С‚С‹

### РЎРёСЃС‚РµРјРЅС‹Рµ (7)
Arial, Impact, Georgia, Times New Roman, Courier New, Verdana, Trebuchet MS

### Google Fonts (12)
Roboto, Open Sans, Lato, Poppins, Raleway, Playfair Display, Quicksand, Abril Fatface, Pacifico, Orbitron, Press Start 2P, Dancing Script

Р—Р°РіСЂСѓР·РєР° РґРёРЅР°РјРёС‡РµСЃРєР°СЏ РїСЂРё СЃРѕР·РґР°РЅРёРё С‚РµРєСЃС‚РѕРІРѕРіРѕ СЃР»РѕСЏ. РљСЌС€ РіРѕС‚РѕРІРЅРѕСЃС‚Рё С€СЂРёС„С‚Р° С‡РµСЂРµР· `document.fonts.check()`.

---

## 12. РўРµРјС‹ (4)

| ID | РћРїРёСЃР°РЅРёРµ |
|---|---|
| `standard` | РўС‘РјРЅР°СЏ С‚РµРјР° РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ |
| `light` | РЎРІРµС‚Р»Р°СЏ |
| `blue` | РЎРёРЅРёРµ Р°РєС†РµРЅС‚С‹ |
| `ultra-black` | Р’С‹СЃРѕРєРѕРєРѕРЅС‚СЂР°СЃС‚РЅР°СЏ С‚С‘РјРЅР°СЏ |

РҐСЂР°РЅРёС‚СЃСЏ РІ `localStorage` (`ml_theme`), РїСЂРёРјРµРЅСЏРµС‚СЃСЏ С‡РµСЂРµР· `data-theme` Р°С‚СЂРёР±СѓС‚ РЅР° `<html>`.

---

## 13. Р›РѕРєР°Р»РёР·Р°С†РёСЏ

- РЇР·С‹РєРё: **EN**, **RU** (РїРѕ **543** РєР»СЋС‡РµР№ РІ `translations.en` / `translations.ru`, РЅР°Р±РѕСЂ СЃРѕРІРїР°РґР°РµС‚)
- РђРІС‚РѕРґРµС‚РµРєС‚: `navigator.language.startsWith('ru')`
- РҐСЂР°РЅРёС‚СЃСЏ РІ `localStorage` (`ml_lang`)
- РџРµСЂРµРєР»СЋС‡РµРЅРёРµ РІ TopBar

---

## 14. Undo / Redo

- Max 50 СЃРЅРёРјРєРѕРІ СЃРѕСЃС‚РѕСЏРЅРёСЏ
- Snapshot СЃРѕРґРµСЂР¶РёС‚: `layers`, `backgroundColor`, `sensitivity`, `smoothing`, `aspectRatio`, `transform`
- Р”РµР±Р°СѓРЅСЃ 400ms РЅР° РІРёР·СѓР°Р»СЊРЅС‹Рµ РёР·РјРµРЅРµРЅРёСЏ
- `Ctrl+Z` / `Ctrl+Y`

---

## 15. РџСЂРѕС‡РёРµ С„СѓРЅРєС†РёРё

| Р¤СѓРЅРєС†РёСЏ | РћРїРёСЃР°РЅРёРµ |
|---|---|
| Drag & drop Р°СѓРґРёРѕ | РЅР° Canvas РёР»Рё РІ Sidebar |
| Fullscreen | С‡РµСЂРµР· Browser API |
| Auto-save | РїСЂРё РёР·РјРµРЅРµРЅРёСЏС… (debounced 400ms), С‚РѕР»СЊРєРѕ РїСЂРё РѕС‚РєСЂС‹С‚РѕРј РїСЂРѕРµРєС‚Рµ Рё auth |
| Demo СЂРµР¶РёРј | РїСѓР±Р»РёС‡РЅС‹Рµ РґРµРјРѕ-РїСЂРѕРµРєС‚С‹ РЅР° `/demo-projects`; РЅРµ-admin СЃРѕС…СЂР°РЅСЏРµС‚ С‚РѕР»СЊРєРѕ РІ РєРѕРїРёСЋ, admin РјРѕР¶РµС‚ СЃРѕС…СЂР°РЅСЏС‚СЊ РІ РёСЃС…РѕРґРЅРёРє |
| Loop playback | РїРѕРІС‚РѕСЂ С‚СЂРµРєР° |
| Toast СѓРІРµРґРѕРјР»РµРЅРёСЏ | Р°РІС‚РѕСЃРєСЂС‹С‚РёРµ ~3 СЃРµРє |
| Layer drag-and-drop | СЃРѕСЂС‚РёСЂРѕРІРєР° РІ Sidebar |
| Aspect ratios | 5 РїСЂРµСЃРµС‚РѕРІ: 16:9, 4:3, 1:1, 21:9, 9:16 |
| Preview resolutions | 360p, 480p, 720p, 1080p, 4K |
| Image auto-compress | РїСЂРё Р·Р°РіСЂСѓР·РєРµ > 5 MB (WebP/PNG, РЅРµСЃРєРѕР»СЊРєРѕ РёС‚РµСЂР°С†РёР№) |
| Crop С‡РµСЂРµР· overlay | drag handles РІ LayerOverlay |
| Per-layer audio | РѕС‚РґРµР»СЊРЅС‹Рµ sensitivity/smoothing РЅР° СЃР»РѕР№ |
| Layer timeline | startTime/endTime РґР»СЏ РІРєР»СЋС‡РµРЅРёСЏ СЃР»РѕСЏ РІ РЅСѓР¶РЅС‹Р№ РјРѕРјРµРЅС‚ |

---

## 16. Р‘Р°Р·Р° РґР°РЅРЅС‹С… (SQLite)

| РўР°Р±Р»РёС†Р° | РџРѕР»СЏ |
|---|---|
| `users` | id, email, passwordHash, role, banPermanent, bannedUntil, emailVerified, verification/reset fields, createdAt |
| `projects` | id, userId, isDemoProject, name, settings (JSON), audioPath, audioFileName, thumbnailPath, createdAt, updatedAt |
| `storagePolicy` + `storagePolicyHistory` | Р°РєС‚РёРІРЅР°СЏ storage policy + РёСЃС‚РѕСЂРёСЏ РІРµСЂСЃРёР№ (rollback) |
| `userStorageStats` | Р°РіСЂРµРіРёСЂРѕРІР°РЅРЅС‹Рµ Р±Р°Р№С‚С‹ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ: projectMedia, renderOutputs, total, updated/recalculated |

---

*Р”РѕРєСѓРјРµРЅС‚ РѕР±РЅРѕРІР»С‘РЅ 2026-05-03 РЅР° РѕСЃРЅРѕРІРµ Р°РЅР°Р»РёР·Р° РєРѕРґР°. РџСЂРё РёР·РјРµРЅРµРЅРёРё С„СѓРЅРєС†РёРѕРЅР°Р»Р° вЂ” РѕР±РЅРѕРІР»СЏС‚СЊ Р·РґРµСЃСЊ.*

---

## 17. Roles, Bans, Admin Panel (2026-05-03)

РљСЂР°С‚РєРѕ:
- Р”РѕР±Р°РІР»РµРЅС‹ СЂРѕР»Рё `user` Рё `admin`.
- Р”РѕР±Р°РІР»РµРЅС‹ РІСЂРµРјРµРЅРЅС‹Рµ Рё РІРµС‡РЅС‹Рµ Р±Р°РЅС‹ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ.
- Р”Р»СЏ admin РґРѕР±Р°РІР»РµРЅ РјР°СЂС€СЂСѓС‚ **`/admin`** СЃРѕ СЃРїРёСЃРєРѕРј РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№, Р±Р°РЅРѕРј (РІСЂРµРјСЏ/РЅР°РІСЃРµРіРґР°), СЂР°Р·Р±Р°РЅРѕРј Рё СѓРґР°Р»РµРЅРёРµРј РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ.
- Р”Р»СЏ admin РґРѕР±Р°РІР»РµРЅР° СЃРµРєС†РёСЏ СѓРїСЂР°РІР»РµРЅРёСЏ storage policy: `maxStorageBytesPerUser` + `warnAtPercent`, РёСЃС‚РѕСЂРёСЏ РІРµСЂСЃРёР№ Рё rollback.
- Р”Р»СЏ admin РґРѕР±Р°РІР»РµРЅР° СЃРµРєС†РёСЏ backup: Р·Р°РїСЂРѕСЃ OTP-РєРѕРґР° РЅР° email Рё СЂСѓС‡РЅРѕР№ Р·Р°РїСѓСЃРє backup snapshot (`db.sqlite + uploads`, Р±РµР· `outputs`).
- Р’ РїРѕР»Рµ storage policy (bytes) РІ UI РїРѕРєР°Р·С‹РІР°РµС‚СЃСЏ РїРѕРґСЃРєР°Р·РєР° РїРµСЂРµРІРѕРґР° РІРІРµРґС‘РЅРЅРѕРіРѕ Р·РЅР°С‡РµРЅРёСЏ РІ `GB` Рё `MB`.
- Р”Р»СЏ admin РЅРµС‚ bypass-СЂРµР¶РёРјР° СЂРµРЅРґРµСЂР°: РґРµР№СЃС‚РІСѓСЋС‚ С‚Рµ Р¶Рµ РѕРіСЂР°РЅРёС‡РµРЅРёСЏ policy, С‡С‚Рѕ Рё РґР»СЏ РѕСЃС‚Р°Р»СЊРЅС‹С… РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№.

РџРѕРґСЂРѕР±РЅРѕ:
- СЃРј. `docs/ADMIN_ROLES_AND_BANS.md`.

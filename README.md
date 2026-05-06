# visiomuson

## Email Verification Requirement

- While `emailVerified = false`, a regular user is limited to profile and account actions (including resend verification email).
- Admin users (`role = admin`) are not blocked by unverified email status.
- Enforcement is done on backend via `requireVerifiedEmail` and mirrored on frontend via route/tab guards.

## Storage Quota Policy

- Per-user media quota includes:
  - project media (`audio`, uploaded images, project thumbnails)
- Quota is configured by admin in `Admin -> Storage Policy` (API: `GET/PUT/POST rollback /api/admin/storage-policy`).
- ENV cap for maximum value: `MAX_STORAGE_BYTES_PER_USER`.
- User-facing visibility:
  - profile storage block (`/app?tab=profile`) with usage breakdown
  - top warning banner when usage is near/exceeds configured threshold

## Demo Projects (Admin-curated)

- Legacy public demo route `/projects/demo` is removed.
- Public demo catalog is available at `/demo-projects`.
- Admin can publish/unpublish any project to this catalog from editor top bar (`D+` / `D-`).
- Any user (including guest) can open demo project via `/demo-projects/:demoProjectId` and edit it.
- Save behavior:
  - non-admin: save creates personal copy (same UX as former demo flow),
  - admin: save updates the source demo project directly.


## Р—Р°РїСѓСЃРє

### Р’ СЂРµР¶РёРјРµ СЂР°Р·СЂР°Р±РѕС‚РєРё (HMR)
1. РЈСЃС‚Р°РЅРѕРІРёС‚СЊ Р·Р°РІРёСЃРёРјРѕСЃС‚Рё:
   - РІ РєРѕСЂРЅРµ: `npm install`
   - РІРѕ С„СЂРѕРЅС‚Рµ: `npm --prefix frontend install`
   - РІ Р±СЌРєРµРЅРґРµ: `npm --prefix backend install`
2. Р—Р°РїСѓСЃС‚РёС‚СЊ С„СЂРѕРЅС‚:
   - `npm run dev`
3. Р’ РѕС‚РґРµР»СЊРЅРѕРј С‚РµСЂРјРёРЅР°Р»Рµ Р·Р°РїСѓСЃС‚РёС‚СЊ API (web):
   - `npm run dev:backend`

Р¤СЂРѕРЅС‚ Р±СѓРґРµС‚ РЅР° `http://localhost:43117`, API РЅР° `http://localhost:43119`.


- `npm run dev:all`

### Р’ РѕРґРЅРѕРј РґРѕРјРµРЅРµ (РїСЂРѕРґ/РїСЂРѕРІРµСЂРєР° Р°РІС‚РѕСЂРёР·Р°С†РёРё)
1. РЎРѕР±СЂР°С‚СЊ С„СЂРѕРЅС‚ Рё Р±СЌРєРµРЅРґ:
   - `npm run build:all`
2. Р—Р°РїСѓСЃС‚РёС‚СЊ СЃРµСЂРІРёСЃС‹:
   - `npm run start`

РћС‚РєСЂС‹С‚СЊ `http://localhost:43119`. Р¤СЂРѕРЅС‚ Рё API Р±СѓРґСѓС‚ РЅР° РѕРґРЅРѕРј origin, refresh-cookie СЂР°Р±РѕС‚Р°РµС‚ РєРѕСЂСЂРµРєС‚РЅРѕ.

`npm run start` Р·Р°РїСѓСЃРєР°РµС‚ РґРІР° backend-РїСЂРѕС†РµСЃСЃР°:
- web API/server



РћРїС†РёРѕРЅР°Р»СЊРЅС‹Р№ partial render:
- РїРѕР»СЏ `РћС‚` / `Р”Рѕ` РЅР°С…РѕРґСЏС‚СЃСЏ РІ Р±Р»РѕРєРµ export Рё РїСЂРёРЅРёРјР°СЋС‚ РїСѓСЃС‚РѕРµ Р·РЅР°С‡РµРЅРёРµ, СЃРµРєСѓРЅРґС‹ (`75`), `m:ss` Рё `h:mm:ss`
- РїСѓСЃС‚РѕРµ `РћС‚` РѕР·РЅР°С‡Р°РµС‚ "СЃ РЅР°С‡Р°Р»Р°", РїСѓСЃС‚РѕРµ `Р”Рѕ` вЂ” "РґРѕ РєРѕРЅС†Р°"
- РґР»СЏ `timelineMode` СЌС‚Рѕ РЅРµ РѕС‚РґРµР»СЊРЅР°СЏ РІСЂРµРјРµРЅРЅР°СЏ С€РєР°Р»Р°: С„РёР»СЊС‚СЂР°С†РёСЏ СЃР»РѕС‘РІ РѕСЃС‚Р°С‘С‚СЃСЏ РІ Р°Р±СЃРѕР»СЋС‚РЅРѕРј РІСЂРµРјРµРЅРё РёСЃС…РѕРґРЅРѕРіРѕ С‚СЂРµРєР°


## Frontend РґРµРєРѕРјРїРѕР·РёС†РёСЏ (Р°РєС‚СѓР°Р»СЊРЅРѕ)

РљСЂСѓРїРЅР°СЏ Р»РѕРіРёРєР° СЌРєСЃРїРѕСЂС‚Р°/Р·Р°РїРёСЃРё РІС‹РЅРµСЃРµРЅР° РёР· `App.tsx` РІ РѕС‚РґРµР»СЊРЅС‹Рµ РјРѕРґСѓР»Рё:
- `frontend/src/render/exportOptions.ts` вЂ” С‚РёРїС‹ Рё С‚Р°Р±Р»РёС†С‹ resolution/bitrate/fps
- `shared/renderRange.ts` вЂ” РѕР±С‰Р°СЏ РЅРѕСЂРјР°Р»РёР·Р°С†РёСЏ РґРёР°РїР°Р·РѕРЅР° `РћС‚` / `Р”Рѕ` РґР»СЏ frontend Рё backend
- `frontend/src/layers/layerFactories.ts` вЂ” С„Р°Р±СЂРёРєРё СЃР»РѕС‘РІ (`effect`/`image`/`text`/`shape`)

Р›РѕРєР°Р»СЊРЅС‹Р№ WebCodecs export РґРµР»Р°РµС‚ context-preserving preroll РґРѕ `РћС‚`, РїРѕСЌС‚РѕРјСѓ stateful-СЌС„С„РµРєС‚С‹ Рё С‚СЂРµР№Р»С‹ РЅР° РїРµСЂРІРѕРј СЌРєСЃРїРѕСЂС‚РёСЂСѓРµРјРѕРј РєР°РґСЂРµ РЅРµ РѕР±РЅСѓР»СЏСЋС‚СЃСЏ.

Р­С‚Рѕ СѓРїСЂРѕС‰Р°РµС‚ РґР°Р»СЊРЅРµР№С€СѓСЋ РґРµРєРѕРјРїРѕР·РёС†РёСЋ `App` Р±РµР· РёР·РјРµРЅРµРЅРёСЏ РїРѕРІРµРґРµРЅРёСЏ UI.
